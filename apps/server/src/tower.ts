// Weekly battle tower (config/classic-mode-decisions-2026-12-07.md, "Weekly battle tower"; classic.toml [tower]).
//  - One tower per rank each week (Monday 00:00 Paris). A brute climbs the tower of the rank it held at its first try.
//  - Floor 1 is the rank's entry level; each floor adds 4% of it (at least 1). Elite NPCs, at most 200 floors.
//  - A try fights floor after floor until the first loss (a draw is a loss), with the brute as it was at the start.
//  - Try N's floors are the same for everyone at the rank: each floor comes from a seed made of (week, rank, try,
//    floor). So a try stores only the brute's snapshot, and a floor's fight is rebuilt when it's watched.
//  - Score: highest floor level beaten, then fewest tries to reach it, then most floors over all tries. No XP.
//  - Standings count a try once its owner has watched (or skipped) it; when the week closes every try counts and
//    the podium gets gold, silver and bronze (full ties share a medal).
import { createHash } from "node:crypto";
import { displayLevel, extractStats, rankArena, runFight, type FightSpec } from "@mybrute/engine";
import { fighter, makeNpcs, type Snapshot } from "./bracket";
import { ownedBrute, type BruteRow } from "./classic";
import { CLASSIC } from "./classic-config";
import { withTx, type Db, type Tx } from "./db";
import { badRequest, conflict, notFound } from "./errors";
import { classicDay, gateLevel, RANKS, TOP_RANK } from "./rules";

const T = CLASSIC.tower;
const SEED_LIMIT = 2 ** 30;

// ---------------------------------------------------------------- pure parts

/** The Monday (Paris time) of the week a moment falls in, as "YYYY-MM-DD". */
export function towerWeek(at: Date = new Date()): string {
  const d = new Date(`${classicDay(at)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const nextWeek = (week: string) => { const d = new Date(`${week}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10); };

/** Level of floor 1 at a rank, and how many levels each floor adds. */
export const entryLevel = (rank: number) => gateLevel(rank);
export const floorStep = (rank: number) => Math.max(T.floorStepMin, Math.round(entryLevel(rank) * T.floorStep));
export const floorLevel = (rank: number, floor: number) => entryLevel(rank) + (floor - 1) * floorStep(rank);

/** A repeatable random source for one key (mulberry32 seeded from a hash): rand(n) is 0 to n-1. */
function seeded(key: string): (n: number) => number {
  let a = createHash("sha256").update(key).digest().readUInt32LE(0);
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

/** One floor's fight: the same opponent and fight seed for every brute on this try of this week's tower. */
export function floorFight(week: string, rank: number, tryNo: number, floor: number, snap: Snapshot) {
  const rand = seeded(`tower:${week}:${rank}:${tryNo}:${floor}`);
  const level = floorLevel(rank, floor);
  const [npc] = makeNpcs(snap.seedId, { min: level, max: level }, [T.npcType], rand);
  const spec: FightSpec = { seed: rand(SEED_LIMIT), arena: rankArena(RANKS[rank].arena), lang: "en", p0: null, p1: null, brutes: [fighter(snap, 0), fighter(npc, 1)] };
  const r = runFight(spec);
  const stats = extractStats(r);
  return { level, spec, result: r.win === 0 ? "win" as const : "loss" as const, events: r.history.length, playerStats: stats.get(snap.seedId)!, opponentStats: stats.get(npc.seedId)! };
}

/** A whole try: floors beaten, fights run, and the level of the highest floor beaten (0 for none). */
export function climb(week: string, rank: number, tryNo: number, snap: Snapshot) {
  let floors = 0;
  while (floors < T.maxFloors && floorFight(week, rank, tryNo, floors + 1, snap).result === "win") floors++;
  return { floors, fought: Math.min(floors + 1, T.maxFloors), bestLevel: floors ? floorLevel(rank, floors) : 0 };
}

export interface TryScore { bruteId: string; name: string; ownerId: string; tryNo: number; floors: number; bestLevel: number }
export interface Standing { place: number; bruteId: string; name: string; ownerId: string; best: number; bestFloor: number; triesToBest: number; floors: number }

/** Orders brutes by best level, then fewest tries to reach it, then total floors. Full ties share a place (=1, =1, 3). */
export function standings(rank: number, tries: TryScore[]): Standing[] {
  const by = new Map<string, Standing>();
  for (const t of tries) {
    const s = by.get(t.bruteId) ?? { place: 0, bruteId: t.bruteId, name: t.name, ownerId: t.ownerId, best: 0, bestFloor: 0, triesToBest: 0, floors: 0 };
    s.floors += t.floors;
    if (t.bestLevel > s.best || (t.bestLevel === s.best && t.bestLevel > 0 && t.tryNo < s.triesToBest)) {
      s.best = t.bestLevel; s.bestFloor = t.floors; s.triesToBest = t.tryNo;
    }
    by.set(t.bruteId, s);
  }
  const key = (s: Standing) => [s.best, -s.triesToBest, s.floors];
  const list = [...by.values()].filter((s) => s.best > 0)
    .sort((a, b) => b.best - a.best || a.triesToBest - b.triesToBest || b.floors - a.floors || Number(a.bruteId) - Number(b.bruteId));
  list.forEach((s, i) => { s.place = i > 0 && key(s).join() === key(list[i - 1]).join() ? list[i - 1].place : i + 1; });
  return list;
}

// ---------------------------------------------------------------- database

interface TryRow { id: string; brute_id: string; week: string; rank: number; try_no: number; snapshot: Snapshot; floors: number; fought: number; best_level: number; shown: number }
const WEEK = "to_char(week, 'YYYY-MM-DD') week";

async function weekTries(db: Db | Tx, week: string, rank: number, onlyShown: boolean): Promise<TryScore[]> {
  return (await db.query<{ brute_id: string; name: string; owner_id: string; try_no: number; floors: number; best_level: number }>(
    `select t.brute_id, b.name, b.owner_id, t.try_no, t.floors, t.best_level from tower_tries t join brutes b on b.id = t.brute_id
      where t.week = $1 and t.rank = $2 and not b.admin_brute ${onlyShown ? "and t.shown >= t.fought" : ""}`, [week, rank])).rows
    .map((r) => ({ bruteId: r.brute_id, name: r.name, ownerId: r.owner_id, tryNo: r.try_no, floors: r.floors, bestLevel: r.best_level }));
}

/** Closes every finished week: all its tries count (and become visible), and each rank's podium gets its medals. */
export async function closeTowerWeeks(tx: Tx, now = new Date()) {
  const weeks = (await tx.query<{ week: string }>(
    `select distinct ${WEEK} from tower_tries where week < $1 and week not in (select week from tower_weeks_closed) order by 1`, [towerWeek(now)])).rows;
  for (const { week } of weeks) {
    await tx.query("update tower_tries set shown = fought where week = $1", [week]);
    const ranks = (await tx.query<{ rank: number }>("select distinct rank from tower_tries where week = $1", [week])).rows;
    for (const { rank } of ranks) {
      for (const s of standings(rank, await weekTries(tx, week, rank, false)).filter((x) => x.place <= T.podium)) {
        await tx.query("insert into tower_medals (week, rank, brute_id, medal, best_level) values ($1, $2, $3, $4, $5)", [week, rank, s.bruteId, s.place, s.best]);
      }
    }
    await tx.query("insert into tower_weeks_closed (week) values ($1)", [week]);
  }
}

/** The rank whose tower a brute climbs this week: the one locked at its first try, else its current rank. */
async function lockedRank(db: Db | Tx, b: BruteRow, week: string): Promise<{ rank: number; used: number }> {
  const r = (await db.query<{ rank: number; used: number }>(
    "select min(rank) rank, count(*)::int used from tower_tries where brute_id = $1 and week = $2", [b.id, week])).rows[0];
  return { rank: r.used ? r.rank : b.rank, used: r.used };
}

/** Why a brute can't start a try now, or null. */
function blocked(b: BruteRow, used: number): { code: string; message: string } | null {
  const level = displayLevel(b.level_ups);
  if (!T.enabled) return { code: "tower_closed", message: "The tower is closed." };
  if (used >= T.triesPerWeek) return { code: "no_tries_left", message: `All ${T.triesPerWeek} tries are used this week.` };
  if (b.pending_level_up) return { code: "level_up_pending", message: "Choose this brute's level-up before climbing." };
  if (b.rank_up_pending) return { code: "rank_up_pending", message: "Accept this brute's rank up before climbing." };
  if (level < T.unlockLevel) return { code: "tower_locked", message: `The tower opens at level ${T.unlockLevel}.` };
  // the same gate as tournaments, checked at the first try (later tries keep that week's tower)
  if (used === 0 && !b.gate_open && level < gateLevel(b.rank)) return { code: "gate_closed", message: `Reach level ${gateLevel(b.rank)} to climb the ${RANKS[b.rank].name} tower.` };
  return null;
}

function tryView(t: TryRow, b: { name: string }) {
  const done = t.shown >= t.fought;
  return {
    id: t.id, bruteId: t.brute_id, bruteName: b.name, week: t.week, rank: t.rank, rankName: RANKS[t.rank].name, tryNo: t.try_no,
    shown: t.shown, fought: t.fought, done,
    // hidden until watched, like a tournament round
    floors: done ? t.floors : null, bestLevel: done ? t.best_level : null,
  };
}

/** Starts a try: the whole climb is decided now, then watched floor by floor. */
export async function startTry(db: Db, userId: string, bruteId: string) {
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const week = towerWeek();
    const { rank, used } = await lockedRank(tx, b, week);
    const why = blocked(b, used);
    if (why) throw conflict(why.message, why.code);
    const snapshot: Snapshot = { seedId: b.seed_id, name: b.name, gfx: b.gfx, levelUps: b.level_ups, bits: b.bits };
    const c = climb(week, rank, used + 1, snapshot);
    const t = (await tx.query<TryRow>(
      `insert into tower_tries (brute_id, week, rank, try_no, snapshot, floors, fought, best_level) values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning id, brute_id, ${WEEK}, rank, try_no, snapshot, floors, fought, best_level, shown`,
      [b.id, week, rank, used + 1, JSON.stringify(snapshot), c.floors, c.fought, c.bestLevel])).rows[0];
    await tx.query("update users set last_active_at = now() where id = $1", [userId]);
    return { try: tryView(t, b) };
  });
}

async function ownTry(db: Db | Tx, userId: string, id: string, lock = false) {
  if (!/^\d{1,18}$/.test(id)) throw notFound("That climb doesn't exist.");
  const t = (await db.query<TryRow & { name: string }>(
    `select t.id, t.brute_id, to_char(t.week, 'YYYY-MM-DD') week, t.rank, t.try_no, t.snapshot, t.floors, t.fought, t.best_level, t.shown, b.name
       from tower_tries t join brutes b on b.id = t.brute_id where t.id = $1 and b.owner_id = $2 ${lock ? "for update of t" : ""}`, [id, userId])).rows[0];
  if (!t) throw notFound("That climb doesn't exist.");
  return t;
}

export async function getTry(db: Db, userId: string, id: string) {
  const t = await ownTry(db, userId, id);
  return { try: tryView(t, t) };
}

/** Opens floor n (the next one, or one already watched) and returns its fight. */
export async function openFloor(db: Db, userId: string, id: string, n: string) {
  return withTx(db, async (tx) => {
    const t = await ownTry(tx, userId, id, true);
    const floor = Number(n);
    if (!Number.isInteger(floor) || floor < 1 || floor > t.fought) throw badRequest(`floor is from 1 to ${t.fought}.`);
    if (floor > t.shown + 1) throw conflict("Watch the floors in order.", "floor_locked");
    if (floor > t.shown) await tx.query("update tower_tries set shown = $2 where id = $1", [t.id, floor]);
    const f = floorFight(t.week, t.rank, t.try_no, floor, t.snapshot);
    return { floor, last: floor === t.fought, ...f, try: tryView({ ...t, shown: Math.max(t.shown, floor) }, t) };
  });
}

/** Skips to the end of a climb. */
export async function skipTry(db: Db, userId: string, id: string) {
  const t = await ownTry(db, userId, id);
  await db.query("update tower_tries set shown = fought where id = $1", [t.id]);
  return { try: tryView({ ...t, shown: t.fought }, t) };
}

/** One rank's tower: this week's standings, last week's podium, the all-time record, and the viewer's brutes. */
export async function getTower(db: Db, userId: string, q: { rank?: string }) {
  const week = towerWeek();
  const mine = (await db.query<BruteRow>("select * from brutes where owner_id = $1 order by sort_order nulls last, created_at, id", [userId])).rows;
  const brutes = [];
  for (const b of mine) {
    const { rank, used } = await lockedRank(db, b, week);
    const tries = (await db.query<TryRow>(
      `select id, brute_id, ${WEEK}, rank, try_no, snapshot, floors, fought, best_level, shown from tower_tries where brute_id = $1 and week = $2 order by try_no`, [b.id, week])).rows;
    const why = blocked(b, used);
    brutes.push({
      id: b.id, name: b.name, gfx: b.gfx, level: displayLevel(b.level_ups), towerRank: rank, rankName: RANKS[rank].name,
      triesLeft: Math.max(0, T.triesPerWeek - used), tries: tries.map((t) => tryView(t, b)), blocked: why?.code ?? null, blockedMessage: why?.message ?? null,
    });
  }
  let rank = brutes.length ? Math.max(...brutes.map((b) => b.towerRank)) : 0;
  if (q.rank !== undefined) {
    rank = Number(q.rank);
    if (!Number.isInteger(rank) || rank < 0 || rank > TOP_RANK) throw badRequest(`rank is a whole number from 0 to ${TOP_RANK}.`);
  }
  const lastWeek = (await db.query<{ week: string }>(`select ${WEEK} from tower_weeks_closed order by week desc limit 1`)).rows[0]?.week ?? null;
  const podium = lastWeek ? (await db.query<{ medal: number; brute_id: string; name: string; best_level: number }>(
    "select m.medal, m.brute_id, b.name, m.best_level from tower_medals m join brutes b on b.id = m.brute_id where m.week = $1 and m.rank = $2 order by m.medal, b.name",
    [lastWeek, rank])).rows.map((m) => ({ medal: m.medal, bruteId: m.brute_id, name: m.name, best: m.best_level })) : [];
  const rec = (await db.query<{ brute_id: string; name: string; best_level: number; week: string }>(
    `select t.brute_id, b.name, t.best_level, to_char(t.week, 'YYYY-MM-DD') week from tower_tries t join brutes b on b.id = t.brute_id
      where t.rank = $1 and t.shown >= t.fought and t.best_level > 0 and not b.admin_brute order by t.best_level desc, t.created_at limit 1`, [rank])).rows[0];
  return {
    enabled: T.enabled, week, closesOn: nextWeek(week), rank, rankName: RANKS[rank].name, entryLevel: entryLevel(rank), step: floorStep(rank),
    maxFloors: T.maxFloors, triesPerWeek: T.triesPerWeek,
    rankNames: RANKS.map((r) => r.name), rankIcons: RANKS.map((r) => r.icon),
    standings: standings(rank, await weekTries(db, week, rank, true)).map(({ ownerId, ...s }) => ({ ...s, mine: ownerId === userId })),
    lastWeek: lastWeek ? { week: lastWeek, podium } : null,
    record: rec ? { bruteId: rec.brute_id, name: rec.name, best: rec.best_level, week: rec.week } : null,
    brutes,
  };
}

/** For a profile: medals won, and the best floor reached at each rank (watched tries only). */
export async function towerProfile(db: Db, bruteId: string) {
  const medals = (await db.query<{ medal: number; n: number }>("select medal, count(*)::int n from tower_medals where brute_id = $1 group by medal", [bruteId])).rows;
  const best = (await db.query<{ rank: number; best: number; floors: number }>(
    "select rank, max(best_level) best, max(floors) floors from tower_tries where brute_id = $1 and shown >= fought and best_level > 0 group by rank order by rank", [bruteId])).rows;
  const count = (m: number) => medals.find((x) => x.medal === m)?.n ?? 0;
  return { medals: { gold: count(1), silver: count(2), bronze: count(3) }, best: best.map((b) => ({ ...b, rankName: RANKS[b.rank].name })) };
}
