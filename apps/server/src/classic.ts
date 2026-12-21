// Classic Mode: the authoritative game state. Every mutation runs in one transaction that locks the brute row,
// so concurrent requests for the same brute are serialised and XP can never be awarded twice.
// What a brute IS (stats, weapons, skills, pets, offers at level-up, fight outcomes) always comes from the
// original engine via @mybrute/engine; this file only adds the Classic rules on top.
import { randomInt } from "node:crypto";
import {
  bitsToHex, describe, displayLevel, extractStats, hexToChoices, isValidGfx, isValidSeedId, pendingOptions,
  randomGfx, randomLabId, rankArena, runFight, withArmorGfx, type Choice, type Description, type FighterStats, type FightSpec,
} from "@mybrute/engine";
import { isUniqueViolation, withTx, type Db, type Tx } from "./db";
import { badRequest, conflict, notFound } from "./errors";
import {
  boosted, bruteNameProblem, CAPSULE, capsuleMaxLevels, classicDay, DAILY_TIME_ZONE, fightsUsedToday, gateLevel, isWaiting, rankInfo, RANKS,
  requiredXp, xpFor, type FightResult,
} from "./rules";
import { CLASSIC, type OfferCategory } from "./classic-config";
import { npcChoices } from "./npcs";
import { bruteLimit } from "./feed";

const TRAINING = CLASSIC.training;
/** The list's slots, in order: each slot's usual category (real players, first choice, strong, elite). */
const SLOTS = (["real", "first_choice", "strong", "elite"] as const).flatMap((c) => Array<OfferCategory>(TRAINING.listShown[c]).fill(c));
const HISTORY_PAGE = 20;

export interface BruteRow {
  id: string; owner_id: string; name: string; seed_id: number; gfx: string; level_ups: number; bits: string;
  xp: number; pending_level_up: boolean; fights_day: string | null; fights_used: number; created_at: Date; appearance_changes: number; renames: number;
  rank: number; rank_titles: number; admin_brute: boolean; rank_up_pending: boolean;
  gate_open: boolean; capsule_charges: number; boost_until_level: number | null; capsule_hold_day: string | Date | null; capsule_clock_at: Date;
  boss_streak: number; boss_day: string | Date | null; boss_attempts: number;
}

export interface Settings { maxBrutesDefault: number; dailyFights: number }
export async function getSettings(db: Db | Tx): Promise<Settings> {
  const rows = (await db.query<{ key: string; value: number }>("select key, value from settings")).rows;
  const get = (k: string, d: number) => Number(rows.find((r) => r.key === k)?.value ?? d);
  return { maxBrutesDefault: get("max_brutes_default", 5), dailyFights: get("daily_fights", 10) };
}

export const kit = (d: Description) => ({ weapons: d.fin.weapons, supers: d.fin.supers, followers: d.fin.followers, perms: d.fin.perms, talents: d.fin.talents });
export const attributes = (d: Description) => ({ strength: d.fin.force, agility: d.fin.agility, speed: d.fin.speed, life: d.fin.life });
const choicesOf = (b: Pick<BruteRow, "bits" | "level_ups">) => hexToChoices(b.bits, b.level_ups);
// pg returns DATE columns as local-midnight Date objects; compare by calendar day string
export const dayString = (d: string | Date | null) => (d == null ? null : typeof d === "string" ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);

/** True while today's rewind can still be undone: level-ups wait until the daily reset or a tournament entry. */
export const capsuleHeld = (b: Pick<BruteRow, "capsule_hold_day">) => dayString(b.capsule_hold_day) === classicDay();

/**
 * Brings the time capsule up to date when a brute is loaded: a past day's undo window closes (its waiting level-up
 * is released), and a brute with no charge whose clock is 14 days old gets one. Changes are saved and applied to b.
 */
async function settleCapsule(db: Db | Tx, b: BruteRow) {
  const closeHold = b.capsule_hold_day !== null && !capsuleHeld(b);
  const gift = b.capsule_charges === 0 && Date.now() - new Date(b.capsule_clock_at).getTime() >= CAPSULE.safetyNetDays * 86_400_000;
  if (!closeHold && !gift) return;
  if (closeHold) { b.capsule_hold_day = null; b.pending_level_up = isWaiting(b.xp, displayLevel(b.level_ups)); }
  if (gift) { b.capsule_charges = 1; b.capsule_clock_at = new Date(); }
  await db.query("update brutes set capsule_hold_day = $2, pending_level_up = $3, capsule_charges = $4, capsule_clock_at = $5 where id = $1",
    [b.id, b.capsule_hold_day, b.pending_level_up, b.capsule_charges, b.capsule_clock_at]);
}

function summary(b: BruteRow, s: Settings, record: { fights: number; wins: number; losses: number; draws: number }) {
  const level = displayLevel(b.level_ups);
  const used = fightsUsedToday(dayString(b.fights_day), b.fights_used);
  return {
    id: b.id, name: b.name, seedId: b.seed_id, gfx: b.gfx, level, levelUps: b.level_ups,
    xp: b.xp, xpRequired: requiredXp(level), pendingLevelUp: b.pending_level_up,
    adminBrute: b.admin_brute, rank: rankInfo(b.rank, b.rank_titles), rankUpPending: b.rank_up_pending,
    capsuleCharges: b.capsule_charges, boostUntilLevel: b.boost_until_level,
    fightsLeft: Math.max(0, s.dailyFights - used), dailyFights: s.dailyFights, record, createdAt: b.created_at,
    // boss: null below its unlock level, else whether today's attempt is still there
    bossAttemptLeft: level < CLASSIC.boss.unlockLevel ? null
      : (dayString(b.boss_day) === classicDay() ? b.boss_attempts : 0) < CLASSIC.boss.attemptsPerDay,
  };
}

// Records, lifetime stats and history count training fights only (offer_id set); tournament fights are left out.
async function records(db: Db | Tx, bruteIds: string[]) {
  const out = new Map<string, { fights: number; wins: number; losses: number; draws: number }>();
  if (!bruteIds.length) return out;
  const r = await db.query<{ brute_id: string; fights: string; wins: string; losses: string; draws: string }>(
    `select brute_id, count(*) fights, count(*) filter (where result = 'win') wins,
            count(*) filter (where result = 'loss') losses, count(*) filter (where result = 'draw') draws
       from fights where brute_id = any($1::bigint[]) and offer_id is not null group by brute_id`, [bruteIds]);
  for (const row of r.rows) out.set(row.brute_id, { fights: +row.fights, wins: +row.wins, losses: +row.losses, draws: +row.draws });
  return out;
}
const emptyRecord = { fights: 0, wins: 0, losses: 0, draws: 0 };

/** Loads a brute the user owns, optionally locking it. Someone else's brute looks exactly like a missing one. */
export async function ownedBrute(db: Db | Tx, userId: string, bruteId: string, lock = false): Promise<BruteRow> {
  if (!/^\d{1,18}$/.test(bruteId)) throw notFound("That brute doesn't exist.");
  const r = await db.query<BruteRow>(`select * from brutes where id = $1 and owner_id = $2${lock ? " for update" : ""}`, [bruteId, userId]);
  if (!r.rows[0]) throw notFound("That brute doesn't exist.");
  await settleCapsule(db, r.rows[0]);
  return r.rows[0];
}

// ---------------------------------------------------------------- brutes

// admin brutes may start at any level up to the game's maximum
export const ADMIN_MAX_LEVEL = 500;

export async function listBrutes(db: Db, userId: string) {
  const s = await getSettings(db);
  // the picker's order: dragged brutes first in their order, then the rest in creation order
  const rows = (await db.query<BruteRow>("select * from brutes where owner_id = $1 order by sort_order nulls last, created_at, id", [userId])).rows;
  for (const b of rows) await settleCapsule(db, b);
  const rec = await records(db, rows.map((r) => r.id));
  const limit = await bruteLimit(db, userId);
  // tournament to-do per brute, for the "something to do" indicators: entered today? rounds still unopened (any day)?
  // Only counts leave the server, never results.
  const todoRows = (await db.query<{ brute_id: string; entered: boolean; unopened: number }>(
    `select brute_id, bool_or(day = $2) entered, sum(jsonb_array_length(rounds) - rounds_opened)::int unopened
       from classic_tournaments where brute_id = any($1::bigint[]) group by brute_id`, [rows.map((r) => r.id), classicDay()])).rows;
  const todo = new Map(todoRows.map((t) => [t.brute_id, t]));
  return {
    brutes: rows.map((b) => ({
      ...summary(b, s, rec.get(b.id) ?? emptyRecord),
      attributes: attributes(describe(b.seed_id, b.level_ups, choicesOf(b))),
      bits: b.bits, // the roster draws each brute's inventory from its level-up picks
      enteredToday: todo.get(b.id)?.entered ?? false,
      roundsToOpen: todo.get(b.id)?.unopened ?? 0,
      tournamentUnlockLevel: CLASSIC.tournament.unlockLevel,
    })),
    maxBrutes: limit,
  };
}

/** Saves the picker's order: the player's brute ids, in the order they dragged them. */
export async function reorderBrutes(db: Db, userId: string, body: unknown) {
  const ids = (body as Record<string, unknown> | null)?.ids;
  if (!Array.isArray(ids) || !ids.every((x) => typeof x === "string" && /^\d{1,18}$/.test(x))) throw badRequest("ids lists your brutes in order.");
  return withTx(db, async (tx) => {
    const mine = (await tx.query<{ id: string }>("select id from brutes where owner_id = $1 for update", [userId])).rows.map((r) => r.id);
    if (ids.length !== mine.length || !mine.every((id) => ids.includes(id))) throw badRequest("ids must list each of your brutes once.");
    await tx.query("update brutes b set sort_order = x.i from unnest($1::bigint[]) with ordinality x(id, i) where b.id = x.id", [ids]);
    return { ok: true };
  });
}

/** A regular brute, for anyone: a name and a look with no -1 colours. The server picks its id; it starts at level 1. */
export async function createBrute(db: Db, userId: string, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!isValidGfx(b.gfx) || b.gfx.split(";").includes("-1")) throw badRequest("The appearance needs 16 numbers from 0 up, separated by semicolons.");
  return insertBrute(db, userId, { name: b.name, seedId: randomLabId(), gfx: b.gfx, levelUps: 0, choices: [], admin: false });
}

/** An admin brute (admin pages only): any id, look, level and level-up choices, flagged so it stays out of rankings and matchmaking. */
export async function createAdminBrute(db: Db, userId: string, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!isValidSeedId(b.seedId)) throw badRequest("The id is a whole number from 1 to 2147483647.");
  if (!isValidGfx(b.gfx)) throw badRequest("The appearance needs 16 numbers separated by semicolons.");
  const levelUps = b.levelUps ?? 0;
  if (!Number.isInteger(levelUps) || (levelUps as number) < 0 || (levelUps as number) >= ADMIN_MAX_LEVEL) throw badRequest(`The level is a whole number from 1 to ${ADMIN_MAX_LEVEL}.`);
  const choices = b.choices ?? [];
  if (!Array.isArray(choices) || choices.length < (levelUps as number) || !choices.every((c) => c === 0 || c === 1)) throw badRequest("Send one level-up choice (0 or 1) per level.");
  return insertBrute(db, userId, { name: b.name, seedId: b.seedId, gfx: b.gfx, levelUps: levelUps as number, choices: choices as Choice[], admin: true });
}

async function insertBrute(db: Db, userId: string, b: { name: unknown; seedId: number; gfx: string; levelUps: number; choices: Choice[]; admin: boolean }) {
  const nameProblem = bruteNameProblem(b.name);
  if (nameProblem) throw badRequest(nameProblem);
  const name = (b.name as string).trim();
  try {
    return await withTx(db, async (tx) => {
      // lock the account row so two creations at once can't both slip under the limit
      await tx.query("select 1 from users where id = $1 for update", [userId]);
      const settings = await getSettings(tx);
      const limit = await bruteLimit(tx, userId);
      const count = Number((await tx.query<{ c: string }>("select count(*) c from brutes where owner_id = $1", [userId])).rows[0].c);
      if (count >= limit) throw conflict(`You already have ${count} of ${limit} brutes. Delete one to make room.`, "brute_limit");
      const row = (await tx.query<BruteRow>(
        "insert into brutes (owner_id, name, seed_id, gfx, level_ups, bits, admin_brute) values ($1, $2, $3, $4, $5, $6, $7) returning *",
        [userId, name, b.seedId, withArmorGfx(b.gfx, b.seedId, b.levelUps, b.choices), b.levelUps, bitsToHex(b.choices, b.levelUps), b.admin])).rows[0];
      return { brute: summary(row, settings, emptyRecord) };
    });
  } catch (e) {
    if (isUniqueViolation(e, "brutes_name_unique")) throw conflict("Another brute already has that name.", "name_taken");
    throw e;
  }
}

// Players may rename a brute once; admins may rename it any time without using up that one rename.
export async function renameBrute(db: Db, userId: string, bruteId: string, body: unknown, role: string = "player") {
  const raw = ((body ?? {}) as Record<string, unknown>).name;
  const problem = bruteNameProblem(raw);
  if (problem) throw badRequest(problem);
  const name = (raw as string).trim();
  try {
    return await withTx(db, async (tx) => {
      const b = await ownedBrute(tx, userId, bruteId, true);
      const admin = role === "admin";
      if (!admin && b.renames >= 1) throw conflict("You can rename a brute only once.", "rename_used");
      if (b.name === name) return { ok: true, name };
      await tx.query("update brutes set name = $2, renames = renames + $3 where id = $1", [b.id, name, admin ? 0 : 1]);
      return { ok: true, name };
    });
  } catch (e) {
    if (isUniqueViolation(e, "brutes_name_unique")) throw conflict("Another brute already has that name.", "name_taken");
    throw e;
  }
}

// Players may change a brute's appearance once; admins may change it any time and their changes don't use up that one change.
export async function changeAppearance(db: Db, userId: string, bruteId: string, body: unknown, role: string = "player") {
  const req = (body ?? {}) as Record<string, unknown>;
  if (!isValidGfx(req.gfx)) throw badRequest("The appearance needs 16 numbers separated by semicolons.");
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const admin = role === "admin";
    if (!admin && b.appearance_changes >= 1) throw conflict("You can change a brute's appearance only once.", "appearance_used");
    const gfx = withArmorGfx(req.gfx as string, b.seed_id, b.level_ups, choicesOf(b));
    await tx.query("update brutes set gfx = $2, appearance_changes = appearance_changes + $3 where id = $1",
      [b.id, gfx, admin ? 0 : 1]);
    return { ok: true, gfx };
  });
}

// players may delete a brute only from this level on (admins any time, also from the admin pages)
export const DELETE_MIN_LEVEL = 20;

export async function deleteBrute(db: Db, userId: string, bruteId: string, role: string = "player") {
  await withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    if (role !== "admin" && displayLevel(b.level_ups) < DELETE_MIN_LEVEL) throw conflict(`A brute can be deleted from level ${DELETE_MIN_LEVEL}.`, "delete_too_early");
    await tx.query("delete from brutes where id = $1", [bruteId]);
  });
  return { ok: true };
}

const STAT_KEYS = [
  "damageDealt", "petDamageDealt", "totalDamageDealt", "damageReceived", "poisonDamageReceived", "petDamageReceived",
  "attacks", "hits", "dodges", "blocks", "attacksDodgedByOpponent", "attacksBlockedByOpponent", "weaponsDrawn",
  "weaponsThrown", "disarms", "timesDisarmed", "weaponsDestroyed", "shieldsBroken", "steals", "nets", "grabs",
  "hypnosis", "bombs", "downpours", "potions", "meals", "lifeRestored", "petsKilled", "petsLost", "enemyBrutesDown",
] as const;
const COUNTER_KEYS = ["COUNTER", "RIPOSTE", "DISARM", "STRIKE", "MISSILE_LIGHT"] as const;

/** Lifetime statistics, summed from the stored per-fight results. */
async function lifetime(db: Db | Tx, bruteId: string) {
  const sums = STAT_KEYS.map((k) => `coalesce(sum((player_stats->>'${k}')::int), 0) as "${k}"`).join(", ");
  const counters = COUNTER_KEYS.map((k) => `coalesce(sum((player_stats->'teamCounters'->>'${k}')::int), 0) as "c_${k}"`).join(", ");
  const r = await db.query(
    `select count(*)::int fights, coalesce(max((player_stats->>'highestHit')::int), 0) as "highestHit",
            coalesce(max((player_stats->>'totalDamageDealt')::int), 0) as "bestFightDamage",
            coalesce(sum(xp_awarded), 0)::int as "xpFromFights", ${sums}, ${counters}
       from fights where brute_id = $1 and offer_id is not null`, [bruteId]);
  const row = r.rows[0] as Record<string, string | number>;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(row)) out[k.startsWith("c_") ? k.slice(2).toLowerCase() : k] = Number(v);
  return out;
}

export async function getCell(db: Db, userId: string, bruteId: string, role: string = "player") {
  const b = await ownedBrute(db, userId, bruteId);
  const s = await getSettings(db);
  const choices = choicesOf(b);
  const d = describe(b.seed_id, b.level_ups, choices);
  const rec = (await records(db, [b.id])).get(b.id) ?? emptyRecord;
  const recent = (await listFights(db, userId, bruteId, { page: 1, pageSize: 5 })).fights;
  // every pick comes from the brute's own choices, so imported brutes (no level_ups rows) get a full history too;
  // the table only adds when each pick was made
  const dates = new Map((await db.query<{ idx: number; created_at: Date }>(
    "select idx, created_at from level_ups where brute_id = $1", [b.id])).rows.map((r) => [r.idx, r.created_at]));
  // training wins since the last loss or draw (tournament fights are left out, like the record)
  const streak = (await db.query<{ n: number }>(
    `select count(*)::int n from fights where brute_id = $1 and offer_id is not null and result = 'win'
       and id > coalesce((select max(id) from fights where brute_id = $1 and offer_id is not null and result <> 'win'), 0)`, [b.id])).rows[0].n;
  const levelUps = d.levels.slice(0, b.level_ups).map((l, i) => {
    const choice = choices[i];
    return { index: i, level: i + 2, choice, chosen: l.opts[choice], other: l.opts[1 - choice], at: dates.get(i) ?? null };
  });
  const level = displayLevel(b.level_ups);
  const lastRewind = (await db.query<{ from_level_ups: number; to_level_ups: number; charges_spent: number }>(
    "select from_level_ups, to_level_ups, charges_spent from capsule_rewinds where brute_id = $1 and undone_at is null order by id desc limit 1", [b.id])).rows[0];
  // today's tournament, so the cell can link to it after entering (a plain query: ranked.ts imports this file)
  const today = (await db.query<{ id: string }>(
    "select id from classic_tournaments where brute_id = $1 and day = $2", [b.id, classicDay()])).rows[0];
  // the won tournament whose page offers the waiting rank up (entry is refused meanwhile, so it's the newest win)
  const rankUpFrom = b.rank_up_pending ? (await db.query<{ id: string }>(
    "select id from classic_tournaments where brute_id = $1 and champion order by day desc, id desc limit 1", [b.id])).rows[0] : undefined;
  return {
    brute: summary(b, s, rec),
    canChangeAppearance: role === "admin" || b.appearance_changes < 1,
    canRename: role === "admin" || b.renames < 1,
    canDelete: role === "admin" || displayLevel(b.level_ups) >= DELETE_MIN_LEVEL,
    bits: b.bits,
    attributes: attributes(d), kit: kit(d), check: d.check,
    pendingOptions: b.pending_level_up ? pendingOptions(b.seed_id, b.level_ups, choices) : null,
    lifetime: await lifetime(db, b.id),
    recentFights: recent,
    winStreak: streak,
    levelUps,
    capsule: {
      charges: b.capsule_charges, maxCharges: CAPSULE.maxCharges, levelsPerCharge: CAPSULE.levelsPerCharge,
      maxLevels: capsuleMaxLevels(level, b.capsule_charges), boostUntilLevel: b.boost_until_level,
      // today's rewind, while it can still be undone
      undo: capsuleHeld(b) && lastRewind
        ? { fromLevel: displayLevel(lastRewind.from_level_ups), toLevel: displayLevel(lastRewind.to_level_ups), charges: lastRewind.charges_spent }
        : null,
    },
    todayTournamentId: today?.id ?? null,
    rankUpTournamentId: rankUpFrom?.id ?? null,
  };
}

// ---------------------------------------------------------------- opponents

const rand = (n: number) => randomInt(n);

interface ListRow { id: string; slot: number; category: OfferCategory; seed_id: number; name: string; gfx: string; level_ups: number; bits: string }

/** Elite training fights this brute had today (Paris day), for the elite cap. */
async function eliteFightsToday(tx: Tx, bruteId: string): Promise<number> {
  return (await tx.query<{ n: number }>(
    `select count(*)::int n from fights f join opponent_offers o on o.id = f.offer_id
      where f.brute_id = $1 and o.category = 'elite' and (f.created_at at time zone '${DAILY_TIME_ZONE}')::date = $2`,
    [bruteId, classicDay()])).rows[0].n;
}

/** An NPC's level-ups: the brute's level, raised by the strong / elite bonus. */
function npcLevelUps(category: OfferCategory, level: number): number {
  const bonus = category === "strong" ? TRAINING.strongLevelBonus : category === "elite" ? TRAINING.eliteLevelBonus : 0;
  return Math.round(level * (1 + bonus)) - 1;
}

/**
 * The brute's training list: eight slots kept between visits. Empty slots (just fought, or the first visit) are
 * filled with a new opponent of the slot's category; a level-up makes the whole list new. Real-player slots copy a
 * random active player's brute in the level range (never the player's own, never admin brutes) as it is now; with
 * none in range they get a random NPC. With the elite cap on and reached, elite slots get strong NPCs.
 */
export async function newOpponents(db: Db, userId: string, bruteId: string) {
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const level = displayLevel(b.level_ups);
    const capped = TRAINING.eliteCapEnabled && await eliteFightsToday(tx, b.id) >= TRAINING.eliteCap;
    // stale: made before a level-up (or before the list existed), or elites once the cap is reached
    await tx.query(
      `delete from opponent_offers where brute_id = $1 and consumed_at is null
         and (slot is null or brute_level_ups <> $2 or ($3 and category = 'elite'))`, [b.id, b.level_ups, capped]);
    const kept = (await tx.query<ListRow>(
      "select * from opponent_offers where brute_id = $1 and consumed_at is null order by slot", [b.id])).rows;
    const empty = SLOTS.map((c, slot) => ({ slot, category: c })).filter(({ slot }) => !kept.some((o) => o.slot === slot));

    const realNeeded = empty.filter((e) => e.category === "real").length;
    const [below, above] = TRAINING.realLevelRange;
    const reals = realNeeded ? (await tx.query<{ id: string; name: string; seed_id: number; gfx: string; level_ups: number; bits: string }>(
      `select b.id, b.name, b.seed_id, b.gfx, b.level_ups, b.bits from brutes b join users u on u.id = b.owner_id
        where b.owner_id <> $1 and not b.admin_brute and u.last_active_at > now() - make_interval(days => $2)
          and b.level_ups between $3 and $4 and b.seed_id <> all($5::int[])
        order by random() limit $6`,
      [userId, TRAINING.realInactiveDays, b.level_ups + below, b.level_ups + above, [b.seed_id, ...kept.map((o) => o.seed_id)], realNeeded])).rows : [];

    const used = new Set([b.seed_id, ...kept.map((o) => o.seed_id), ...reals.map((r) => r.seed_id)]);
    const made: ListRow[] = [];
    for (const e of empty) {
      const real = e.category === "real" ? reals.shift() : undefined;
      let row: Omit<ListRow, "id"> & { source: string | null };
      if (real) {
        row = { slot: e.slot, category: "real", seed_id: real.seed_id, name: real.name, gfx: real.gfx, level_ups: real.level_ups, bits: real.bits, source: real.id };
      } else {
        const category: OfferCategory = e.category === "real" ? "random" : e.category === "elite" && capped ? "strong" : e.category;
        let seedId: number;
        do seedId = randomInt(1, 2147483648); while (used.has(seedId));
        used.add(seedId);
        const levelUps = npcLevelUps(category, level);
        const choices = npcChoices(category, seedId, levelUps, rand);
        row = { slot: e.slot, category, seed_id: seedId, name: String(seedId), gfx: withArmorGfx(randomGfx(rand), seedId, levelUps, choices), level_ups: levelUps, bits: bitsToHex(choices, levelUps), source: null };
      }
      const { id } = (await tx.query<{ id: string }>(
        `insert into opponent_offers (brute_id, level_ups, seed_id, name, gfx, bits, category, slot, brute_level_ups, source_brute_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [b.id, row.level_ups, row.seed_id, row.name, row.gfx, row.bits, row.category, row.slot, b.level_ups, row.source])).rows[0];
      made.push({ id, ...row });
    }
    const opponents = [...kept, ...made].sort((x, y) => x.slot - y.slot).map((o) => {
      const choices = hexToChoices(o.bits, o.level_ups);
      const d = describe(o.seed_id, o.level_ups, choices);
      return { offerId: o.id, category: o.category, name: o.name, seedId: o.seed_id, level: displayLevel(o.level_ups), levelUps: o.level_ups, choices, gfx: o.gfx, attributes: attributes(d), kit: kit(d) };
    });
    return { opponents, eliteCap: TRAINING.eliteCapEnabled ? TRAINING.eliteCap : null };
  });
}

// ---------------------------------------------------------------- fights

interface OfferRow { id: string; brute_id: string; level_ups: number; brute_level_ups: number; category: OfferCategory; source_brute_id: string | null; seed_id: number; name: string; gfx: string; bits: string; consumed_at: Date | null }

/**
 * Runs and records a training fight against one of the brute's current offers. Idempotent per offer:
 * repeating the request returns the fight that was already recorded.
 */
export async function startFight(db: Db, userId: string, bruteId: string, body: unknown) {
  const offerId = String((body as Record<string, unknown> | null)?.offerId ?? "");
  if (!/^\d{1,18}$/.test(offerId)) throw badRequest("Pick an opponent.");
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const offer = (await tx.query<OfferRow>("select * from opponent_offers where id = $1 and brute_id = $2 for update", [offerId, b.id])).rows[0];
    if (!offer) throw notFound("That opponent is no longer available. Pick another.");
    if (offer.consumed_at) {
      const existing = (await tx.query<{ id: string }>("select id from fights where offer_id = $1", [offer.id])).rows[0];
      if (existing) return { fightId: existing.id, repeated: true };
      throw conflict("That opponent is no longer available. Pick another.", "offer_used");
    }
    if (b.pending_level_up) throw conflict("Choose this brute's level-up before fighting again.", "level_up_pending");
    if (offer.brute_level_ups !== b.level_ups) throw conflict("Your brute has levelled up since these opponents were found. Pick from a new list.", "offer_stale");
    const s = await getSettings(tx);
    const today = classicDay();
    const used = fightsUsedToday(dayString(b.fights_day), b.fights_used, today);
    if (used >= s.dailyFights) throw conflict("No fights left today for this brute. They come back at midnight (Bordeaux time).", "no_fights_left");
    if (offer.category === "elite" && TRAINING.eliteCapEnabled && await eliteFightsToday(tx, b.id) >= TRAINING.eliteCap) {
      throw conflict(`No elite fights left today (${TRAINING.eliteCap} a day). Pick another opponent.`, "elite_cap");
    }

    const spec: FightSpec = {
      seed: randomInt(0, 2 ** 30), // chosen only now, after the opponent is picked, so outcomes can't be scouted
      arena: rankArena(RANKS[b.rank].arena), lang: "en", p0: null, p1: null,
      brutes: [
        { name: b.name, id: b.seed_id, team: 0, levelUps: b.level_ups, gfx: b.gfx, choices: choicesOf(b) },
        { name: offer.name, id: offer.seed_id, team: 1, levelUps: offer.level_ups, gfx: offer.gfx, choices: hexToChoices(offer.bits, offer.level_ups) },
      ],
    };
    const r = runFight(spec);
    const stats = extractStats(r);
    const result: FightResult = r.win === null ? "draw" : r.win === 0 ? "win" : "loss";
    const award = boosted(xpFor(result, offer.category), displayLevel(b.level_ups), b.boost_until_level);
    const xpAfter = b.xp + award;
    const pendingAfter = isWaiting(xpAfter, displayLevel(b.level_ups), capsuleHeld(b));

    const fight = (await tx.query<{ id: string }>(
      `insert into fights (brute_id, offer_id, spec, result, events, xp_awarded, level_ups, xp_after, pending_after, player_stats, opponent_stats, defender_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [b.id, offer.id, spec, result, r.history.length, award, b.level_ups, xpAfter, pendingAfter,
        stats.get(b.seed_id), stats.get(offer.seed_id), offer.source_brute_id])).rows[0];
    await tx.query("update brutes set xp = $2, pending_level_up = $3, fights_day = $4, fights_used = $5 where id = $1",
      [b.id, xpAfter, pendingAfter, today, used + 1]);
    await tx.query("update opponent_offers set consumed_at = now() where id = $1", [offer.id]);
    await tx.query("update users set last_active_at = now() where id = $1", [b.owner_id]);
    return { fightId: fight.id, repeated: false };
  });
}

interface FightRow {
  id: string; brute_id: string; created_at: Date; spec: FightSpec; result: FightResult; events: number; xp_awarded: number;
  tournament_id: string | null; tournament_round: number | null; boss_id: string | null; challenge: boolean; defender_id: string | null;
  level_ups: number; xp_after: number; pending_after: boolean; player_stats: FighterStats; opponent_stats: FighterStats;
}

export type FightKind = "training" | "boss" | "challenge" | "tournament";
const kindOf = (f: FightRow): FightKind => (f.tournament_id ? "tournament" : f.boss_id ? "boss" : f.challenge ? "challenge" : "training");
const FLIP = { win: "loss", loss: "win", draw: "draw" } as const;

/**
 * A fight seen from one side. The attacker sees it as recorded; the defender (a player's brute picked as a training
 * opponent, or challenged) sees the result turned around, its own stats first, and no XP.
 */
function sideOf(f: FightRow, defence: boolean) {
  const [att, def] = f.spec.brutes;
  return defence
    ? { result: FLIP[f.result], xpAwarded: 0, me: def, them: att, myStats: f.opponent_stats, theirStats: f.player_stats }
    : { result: f.result, xpAwarded: f.xp_awarded, me: att, them: def, myStats: f.player_stats, theirStats: f.opponent_stats };
}

export async function getFight(db: Db, userId: string, fightId: string) {
  if (!/^\d{1,18}$/.test(fightId)) throw notFound("That fight doesn't exist.");
  const f = (await db.query<FightRow & { owner_id: string; defender_owner: string | null; tournament_size: number | null }>(
    `select f.*, b.owner_id, d.owner_id defender_owner, t.size tournament_size from fights f join brutes b on b.id = f.brute_id
       left join brutes d on d.id = f.defender_id left join classic_tournaments t on t.id = f.tournament_id
      where f.id = $1 and (b.owner_id = $2 or d.owner_id = $2)`, [fightId, userId])).rows[0];
  if (!f) throw notFound("That fight doesn't exist.");
  const defence = f.owner_id !== userId;
  const b = await ownedBrute(db, userId, defence ? f.defender_id! : f.brute_id);
  const s = await getSettings(db);
  const side = sideOf(f, defence);
  const level = displayLevel(side.me.levelUps);
  return {
    fight: {
      // set for tournament fights so the page can label them, e.g. round 2 of 4
      tournament: f.tournament_id ? { id: f.tournament_id, round: f.tournament_round!, totalRounds: Math.log2(f.tournament_size!) } : null,
      kind: kindOf(f), defence,
      id: f.id, createdAt: f.created_at, result: side.result, events: f.events, xpAwarded: side.xpAwarded,
      level, xpAfter: defence ? b.xp : f.xp_after, xpRequired: requiredXp(level), pendingAfter: !defence && f.pending_after,
      spec: f.spec, playerStats: side.myStats, opponentStats: side.theirStats,
      player: { name: side.me.name, seedId: side.me.id, gfx: side.me.gfx, level },
      opponent: { name: side.them.name, seedId: side.them.id, gfx: side.them.gfx, level: displayLevel(side.them.levelUps) },
    },
    brute: summary(b, s, (await records(db, [b.id])).get(b.id) ?? emptyRecord),
  };
}

/**
 * A brute's fights, newest first: the training, boss and challenge fights it started, and its defences (fights where
 * a player picked it), each from its own side. Tournament fights live on the tournament pages.
 */
export async function historyOf(db: Db | Tx, bruteId: string, q: { page?: number; pageSize?: number; result?: string }) {
  const pageSize = Math.min(50, Math.max(1, q.pageSize ?? HISTORY_PAGE));
  const page = Math.max(1, Math.floor(q.page ?? 1));
  const filter = q.result === "win" || q.result === "loss" || q.result === "draw" ? q.result : null;
  const r = await db.query<FightRow & { total: string }>(
    `select *, count(*) over () total from fights
      where ((brute_id = $1 and tournament_id is null) or defender_id = $1)
        and ($2::text is null or (case when defender_id = $1 then (case result when 'win' then 'loss' when 'loss' then 'win' else 'draw' end) else result end) = $2)
      order by created_at desc, id desc limit $3 offset $4`, [bruteId, filter, pageSize, (page - 1) * pageSize]);
  return {
    total: Number(r.rows[0]?.total ?? 0), page, pageSize,
    fights: r.rows.map((f) => {
      const defence = f.defender_id === bruteId;
      const side = sideOf(f, defence);
      return {
        id: f.id, createdAt: f.created_at, result: side.result, xpAwarded: side.xpAwarded, level: displayLevel(side.me.levelUps),
        kind: kindOf(f), defence,
        opponent: { name: side.them.name, level: displayLevel(side.them.levelUps), gfx: side.them.gfx },
        damageDealt: side.myStats.totalDamageDealt, damageReceived: side.myStats.damageReceived,
      };
    }),
  };
}

export async function listFights(db: Db, userId: string, bruteId: string, q: { page?: number; pageSize?: number; result?: string }) {
  const b = await ownedBrute(db, userId, bruteId);
  return historyOf(db, b.id, q);
}

// ---------------------------------------------------------------- level-ups

/**
 * Applies the player's pick between the two authentic options. `index` is the level-up being decided
 * (the brute's current level-up count); repeating a request that already went through returns the same state.
 */
export async function levelUp(db: Db, userId: string, bruteId: string, body: unknown) {
  const b0 = (body ?? {}) as Record<string, unknown>;
  const index = b0.index, choice = b0.choice;
  if (!Number.isInteger(index) || (index as number) < 0) throw badRequest("Missing which level-up this is.");
  if (choice !== 0 && choice !== 1) throw badRequest("Pick one of the two rewards.");
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    if (b.level_ups > (index as number)) {
      const done = (await tx.query<{ choice: number }>("select choice from level_ups where brute_id = $1 and idx = $2", [b.id, index])).rows[0];
      if (done && done.choice === choice) return { ok: true, repeated: true, level: displayLevel(b.level_ups) };
      throw conflict("That level-up was already decided.", "level_up_done");
    }
    if (b.level_ups !== index || !b.pending_level_up) throw conflict("This brute has no level-up waiting.", "no_level_up");

    const choices = choicesOf(b);
    const options = pendingOptions(b.seed_id, b.level_ups, choices);
    const next = [...choices, choice as Choice];
    const levelUps = b.level_ups + 1;
    const check = describe(b.seed_id, levelUps, next);
    if (!check.check) throw new Error(`progression check failed for brute ${b.id}`);
    const spent = requiredXp(displayLevel(b.level_ups));
    const xp = b.xp - spent;
    const level = displayLevel(levelUps);
    const pending = isWaiting(xp, level);
    // reaching the rank's gate opens its tournaments for the rest of the rank; reaching the rewind level ends the boost
    const gateOpen = b.gate_open || level >= gateLevel(b.rank);
    const boost = b.boost_until_level !== null && level < b.boost_until_level ? b.boost_until_level : null;
    await tx.query("insert into level_ups (brute_id, idx, choice, options, xp_spent) values ($1, $2, $3, $4, $5)",
      [b.id, index, choice, JSON.stringify(options), spent]);
    await tx.query("update brutes set level_ups = $2, bits = $3, xp = $4, pending_level_up = $5, gfx = $6, gate_open = $7, boost_until_level = $8 where id = $1",
      [b.id, levelUps, bitsToHex(next, levelUps), xp, pending, withArmorGfx(b.gfx, b.seed_id, levelUps, next), gateOpen, boost]);
    return { ok: true, repeated: false, level: displayLevel(levelUps), chosen: options[choice as number] };
  });
}
