// Profiles and challenges (config/classic-mode-decisions-2026-12-07.md, "Profiles" and "Challenges").
// A profile shows any brute to logged-in players; a challenge pits one of your brutes against it, for no XP.
import { randomInt } from "node:crypto";
import { displayLevel, extractStats, hexToChoices, rankArena, runFight, type FightSpec } from "@mybrute/engine";
import { CLASSIC } from "./classic-config";
import { historyOf, ownedBrute, type BruteRow } from "./classic";
import { withTx, type Db, type Tx } from "./db";
import { badRequest, conflict, notFound } from "./errors";
import { addEvent } from "./feed";
import { towerProfile } from "./tower";
import { classicDay, DAILY_TIME_ZONE, rankInfo, RANKS, type FightResult } from "./rules";

const CH = CLASSIC.challenges;
const TODAY = `(f.created_at at time zone '${DAILY_TIME_ZONE}')::date = $2`;

/** Challenges this account started today. */
async function challengesToday(db: Db | Tx, userId: string): Promise<number> {
  return (await db.query<{ n: number }>(
    `select count(*)::int n from fights f join brutes b on b.id = f.brute_id where f.challenge and b.owner_id = $1 and ${TODAY}`,
    [userId, classicDay()])).rows[0].n;
}

/** A brute's profile: look, level, rank, record (training, and challenges with defences), recent fights, rewinds. */
export async function getProfile(db: Db, userId: string, bruteId: string) {
  if (!/^\d{1,18}$/.test(bruteId)) throw notFound("That brute doesn't exist.");
  const b = (await db.query<BruteRow>("select * from brutes where id = $1", [bruteId])).rows[0];
  if (!b) throw notFound("That brute doesn't exist.");
  const record = (await db.query<{ wins: number; losses: number; draws: number }>(
    `select count(*) filter (where result = 'win')::int wins, count(*) filter (where result = 'loss')::int losses,
            count(*) filter (where result = 'draw')::int draws
       from fights where brute_id = $1 and offer_id is not null`, [b.id])).rows[0];
  // challenges it started and challenges it defended, each counted from its own side
  const challenges = (await db.query<{ wins: number; losses: number; draws: number }>(
    `select count(*) filter (where (brute_id = $1 and result = 'win') or (defender_id = $1 and result = 'loss'))::int wins,
            count(*) filter (where (brute_id = $1 and result = 'loss') or (defender_id = $1 and result = 'win'))::int losses,
            count(*) filter (where result = 'draw')::int draws
       from fights where challenge and (brute_id = $1 or defender_id = $1)`, [b.id])).rows[0];
  const rewinds = (await db.query<{ n: number }>("select count(*)::int n from capsule_rewinds where brute_id = $1 and undone_at is null", [b.id])).rows[0].n;
  const mine = b.owner_id === userId;
  // the viewer's brutes that could challenge this one, with today's per-target limit already applied
  const challengers = mine || b.admin_brute ? [] : (await db.query<{ id: string; name: string; level_ups: number; pending_level_up: boolean; done: boolean }>(
    `select b.id, b.name, b.level_ups, b.pending_level_up,
            (select count(*) from fights f where f.challenge and f.brute_id = b.id and f.defender_id = $3 and ${TODAY}) >= $4 done
       from brutes b where b.owner_id = $1 order by b.rank desc, b.level_ups desc, b.id`,
    [userId, classicDay(), b.id, CH.perTargetPerDay])).rows;
  return {
    brute: {
      id: b.id, name: b.name, gfx: b.gfx, level: displayLevel(b.level_ups), rank: rankInfo(b.rank, b.rank_titles),
      adminBrute: b.admin_brute, mine, record, challenges, rewinds,
    },
    recentFights: (await historyOf(db, b.id, { page: 1, pageSize: 10 })).fights,
    tower: await towerProfile(db, b.id),
    challenge: {
      left: Math.max(0, CH.perAccountPerDay - await challengesToday(db, userId)), perDay: CH.perAccountPerDay,
      // why this brute can't be challenged at all, if it can't
      blocked: mine ? "own" : b.admin_brute ? "admin" : null,
      brutes: challengers.map((c) => ({ id: c.id, name: c.name, level: displayLevel(c.level_ups), pendingLevelUp: c.pending_level_up, done: c.done })),
    },
  };
}

/**
 * Whether a challenge counts on the "challenges won" board: the loser is at most 10 levels below the winner, the
 * loser's account has a brute at level 10 or more, and the winner hasn't already scored against that account today.
 */
export async function boardCredit(tx: Tx, winner: BruteRow, loser: BruteRow): Promise<boolean> {
  if (displayLevel(loser.level_ups) < displayLevel(winner.level_ups) - CH.boardMaxLevelsBelow) return false;
  const strong = (await tx.query("select 1 from brutes where owner_id = $1 and level_ups >= $2 limit 1",
    [loser.owner_id, CH.boardLoserAccountMinLevel - 1])).rowCount;
  if (!strong) return false;
  const already = (await tx.query(
    `select 1 from fights f join brutes l on l.id = (case when f.board_brute_id = f.brute_id then f.defender_id else f.brute_id end)
      where f.challenge and f.board_brute_id = $1 and l.owner_id = $3 and ${TODAY} limit 1`,
    [winner.id, classicDay(), loser.owner_id])).rowCount;
  return !already;
}

/**
 * Challenges another player's brute: 3 a day per account, one per target per day (per challenging brute), never
 * your own or admin brutes, not while a level-up waits. No XP and no training fight used; both histories show it.
 */
export async function challenge(db: Db, userId: string, bruteId: string, body: unknown) {
  const targetId = String((body as Record<string, unknown> | null)?.targetId ?? "");
  if (!/^\d{1,18}$/.test(targetId)) throw badRequest("Pick a brute to challenge.");
  return withTx(db, async (tx) => {
    // the account row serialises one player's challenges, so the daily limit holds under simultaneous requests
    await tx.query("select 1 from users where id = $1 for update", [userId]);
    const a = await ownedBrute(tx, userId, bruteId, true);
    const d = (await tx.query<BruteRow>("select * from brutes where id = $1", [targetId])).rows[0];
    if (!d) throw notFound("That brute doesn't exist.");
    if (d.owner_id === userId) throw conflict("You can't challenge your own brutes.", "own_brute");
    if (d.admin_brute) throw conflict("Admin brutes can't be challenged.", "admin_brute");
    if (a.pending_level_up) throw conflict("Choose this brute's level-up before fighting again.", "level_up_pending");
    if (await challengesToday(tx, userId) >= CH.perAccountPerDay) {
      throw conflict(`No challenges left today (${CH.perAccountPerDay} a day). They come back at midnight (Bordeaux time).`, "no_challenges_left");
    }
    const done = (await tx.query<{ n: number }>(
      `select count(*)::int n from fights f where f.challenge and f.brute_id = $1 and f.defender_id = $3 and ${TODAY}`,
      [a.id, classicDay(), d.id])).rows[0].n;
    if (done >= CH.perTargetPerDay) throw conflict(`${a.name} already challenged ${d.name} today.`, "already_challenged");

    const spec: FightSpec = {
      seed: randomInt(0, 2 ** 30), arena: rankArena(RANKS[a.rank].arena), lang: "en", p0: null, p1: null,
      brutes: [
        { name: a.name, id: a.seed_id, team: 0, levelUps: a.level_ups, gfx: a.gfx, choices: hexToChoices(a.bits, a.level_ups) },
        { name: d.name, id: d.seed_id, team: 1, levelUps: d.level_ups, gfx: d.gfx, choices: hexToChoices(d.bits, d.level_ups) },
      ],
    };
    const r = runFight(spec);
    const stats = extractStats(r);
    const result: FightResult = r.win === null ? "draw" : r.win === 0 ? "win" : "loss";
    const [winner, loser] = result === "win" ? [a, d] : result === "loss" ? [d, a] : [null, null];
    const credit = winner && loser && await boardCredit(tx, winner, loser) ? winner.id : null;
    const fight = (await tx.query<{ id: string }>(
      `insert into fights (brute_id, challenge, defender_id, board_brute_id, spec, result, events, xp_awarded, level_ups, xp_after, pending_after, player_stats, opponent_stats)
       values ($1, true, $2, $3, $4, $5, $6, 0, $7, $8, false, $9, $10) returning id`,
      [a.id, d.id, credit, spec, result, r.history.length, a.level_ups, a.xp, stats.get(a.seed_id), stats.get(d.seed_id)])).rows[0];
    await tx.query("update users set last_active_at = now() where id = $1", [userId]);
    // the defender's side of the result
    const theirs = result === "win" ? "loss" : result === "loss" ? "win" : "draw";
    await addEvent(tx, { userId: d.owner_id, bruteId: d.id, kind: "challenge_received", data: { brute: d.name, attacker: a.name, attackerId: a.id, result: theirs, fightId: fight.id } });
    return { fightId: fight.id, result, counted: credit !== null };
  });
}
