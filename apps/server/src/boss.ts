// The boss (config/classic.toml [boss]): each brute has its own, the winner of a bracket of boss-pool NPCs, kept
// until beaten. One attempt a day, separate from training. Losses slowly weaken it; a win streak makes the next one
// stronger. A weaker boss is the same brute with its last level-ups removed: the original progression offers each
// level-up from the choices before it only, so a prefix of its choices is a valid lower-level brute.
import { randomInt } from "node:crypto";
import { describe, displayLevel, extractStats, gfxParts, gfxString, hexToChoices, rankArena, runFight, withArmorGfx, type FightSpec } from "@mybrute/engine";
import { npcChampion } from "./bracket";
import { CLASSIC } from "./classic-config";
import { attributes, capsuleHeld, dayString, kit, ownedBrute, type BruteRow } from "./classic";
import { withTx, type Db, type Tx } from "./db";
import { conflict } from "./errors";
import { addEvent } from "./feed";
import { boosted, classicDay, isWaiting, RANKS, type FightResult } from "./rules";

const BOSS = CLASSIC.boss;
const rand = (n: number) => randomInt(n);

interface BossRow {
  id: string; brute_id: string; base_level_ups: number; level_ups: number; min_level_ups: number;
  seed_id: number; name: string; gfx: string; bits: string; losses: number;
}

const attemptsToday = (b: BruteRow) => (dayString(b.boss_day) === classicDay() ? b.boss_attempts : 0);

/** The boss's level for a new boss: the brute's level +25%, plus the streak step for each boss beaten in a row. */
export function bossLevel(bruteLevel: number, streak: number): number {
  return Math.round(bruteLevel * (1 + BOSS.levelBonus)) + BOSS.streakStep * streak;
}

/** The brute's open boss, made now if it has none (a full boss-pool bracket, like a tournament entry). */
async function openBoss(tx: Tx, b: BruteRow): Promise<BossRow> {
  const open = (await tx.query<BossRow>("select * from bosses where brute_id = $1 and beaten_at is null", [b.id])).rows[0];
  if (open) return open;
  const level = bossLevel(displayLevel(b.level_ups), b.boss_streak);
  const minLevel = Math.ceil(level * (1 - BOSS.floorBelowBase));
  const c = npcChampion("boss_pool", level, BOSS.bracketSize, RANKS[b.rank].arena, b.seed_id, rand);
  return (await tx.query<BossRow>(
    `insert into bosses (brute_id, base_level_ups, level_ups, min_level_ups, seed_id, name, gfx, bits)
     values ($1, $2, $2, $3, $4, $5, $6, $7) returning *`,
    [b.id, c.levelUps, minLevel - 1, c.seedId, c.name, c.gfx, c.bits])).rows[0];
}

/** A boss's look: the armor slot follows its current skills, and its skin colour (gfx[11]) is always -1. */
export function bossGfx(gfx: string, id: number, levelUps: number, choices: readonly number[]): string {
  const p = gfxParts(withArmorGfx(gfx, id, levelUps, choices));
  p[11] = -1;
  return gfxString(p);
}

/** The boss as it is now: its level-ups so far, and its look. */
function bossBrute(boss: BossRow) {
  const choices = hexToChoices(boss.bits, boss.base_level_ups).slice(0, boss.level_ups);
  return { name: boss.name, id: boss.seed_id, levelUps: boss.level_ups, gfx: bossGfx(boss.gfx, boss.seed_id, boss.level_ups, choices), choices };
}

function view(b: BruteRow, boss: BossRow | null) {
  const left = Math.max(0, BOSS.attemptsPerDay - attemptsToday(b));
  const base = { unlockLevel: BOSS.unlockLevel, attemptsLeft: left, attemptsPerDay: BOSS.attemptsPerDay, streak: b.boss_streak, winXp: BOSS.winXp, lossXp: BOSS.lossXp };
  if (!boss) return { ...base, boss: null };
  const x = bossBrute(boss);
  const d = describe(x.id, x.levelUps, x.choices);
  return {
    ...base,
    boss: {
      name: x.name, seedId: x.id, gfx: x.gfx, level: displayLevel(x.levelUps), levelUps: x.levelUps, choices: x.choices,
      baseLevel: displayLevel(boss.base_level_ups), minLevel: displayLevel(boss.min_level_ups),
      losses: boss.losses, lossesToDrop: x.levelUps > boss.min_level_ups ? BOSS.lossesPerDrop - (boss.losses % BOSS.lossesPerDrop) : null,
      attributes: attributes(d), kit: kit(d),
    },
  };
}

/** The brute's boss page data. Below the unlock level there is no boss yet. */
export async function getBoss(db: Db, userId: string, bruteId: string) {
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    return view(b, displayLevel(b.level_ups) < BOSS.unlockLevel ? null : await openBoss(tx, b));
  });
}

/**
 * Fights the brute's boss: one attempt a day. A win pays win_xp, beats the boss and adds one to the streak (the next
 * boss is made on the next visit); a loss or draw pays loss_xp, ends the streak, and every losses_per_drop of them
 * take drop_levels off the boss, down to its floor.
 */
export async function fightBoss(db: Db, userId: string, bruteId: string) {
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const level = displayLevel(b.level_ups);
    if (level < BOSS.unlockLevel) throw conflict(`The boss unlocks at level ${BOSS.unlockLevel}.`, "boss_locked");
    if (b.pending_level_up) throw conflict("Choose this brute's level-up before fighting again.", "level_up_pending");
    const used = attemptsToday(b);
    if (used >= BOSS.attemptsPerDay) throw conflict("No boss attempt left today. It comes back at midnight (Bordeaux time).", "no_boss_attempt");
    const boss = await openBoss(tx, b);
    const x = bossBrute(boss);

    const spec: FightSpec = {
      seed: randomInt(0, 2 ** 30), arena: rankArena(RANKS[b.rank].arena), lang: "en", p0: null, p1: null,
      brutes: [
        { name: b.name, id: b.seed_id, team: 0, levelUps: b.level_ups, gfx: b.gfx, choices: hexToChoices(b.bits, b.level_ups) },
        { name: x.name, id: x.id, team: 1, levelUps: x.levelUps, gfx: x.gfx, choices: x.choices },
      ],
    };
    const r = runFight(spec);
    const stats = extractStats(r);
    const result: FightResult = r.win === null ? "draw" : r.win === 0 ? "win" : "loss";
    const award = boosted(result === "win" ? BOSS.winXp : BOSS.lossXp, level, b.boost_until_level);
    const xpAfter = b.xp + award;
    const pendingAfter = isWaiting(xpAfter, level, capsuleHeld(b));

    const fight = (await tx.query<{ id: string }>(
      `insert into fights (brute_id, boss_id, spec, result, events, xp_awarded, level_ups, xp_after, pending_after, player_stats, opponent_stats)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [b.id, boss.id, spec, result, r.history.length, award, b.level_ups, xpAfter, pendingAfter, stats.get(b.seed_id), stats.get(x.id)])).rows[0];
    if (result === "win") {
      await tx.query("update bosses set beaten_at = now() where id = $1", [boss.id]);
      await addEvent(tx, { userId, bruteId: b.id, kind: "boss_win", data: { brute: b.name, boss: x.name, level: displayLevel(x.levelUps), fightId: fight.id } });
    } else {
      const losses = boss.losses + 1;
      const drop = losses % BOSS.lossesPerDrop === 0 ? BOSS.dropLevels : 0;
      await tx.query("update bosses set losses = $2, level_ups = greatest(min_level_ups, level_ups - $3) where id = $1", [boss.id, losses, drop]);
    }
    await tx.query(
      "update brutes set xp = $2, pending_level_up = $3, boss_day = $4, boss_attempts = $5, boss_streak = $6 where id = $1",
      [b.id, xpAfter, pendingAfter, classicDay(), used + 1, result === "win" ? b.boss_streak + 1 : 0]);
    await tx.query("update users set last_active_at = now() where id = $1", [b.owner_id]);
    return { fightId: fight.id, result };
  });
}
