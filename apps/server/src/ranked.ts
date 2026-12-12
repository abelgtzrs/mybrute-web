// Daily ranked tournaments. The whole bracket is simulated when the brute enters and stored hidden in
// classic_tournaments; each round's fight is written to `fights` (and paid) only when the player opens it.
// Because unopened results never reach `fights`, no other read path can leak them.
import { randomInt } from "node:crypto";
import { bitsToHex, describe, displayLevel, hexToChoices, withArmorGfx, type Choice } from "@mybrute/engine";
import { simulateBracket, type BracketRound, type Entrant, type Npc, type Snapshot } from "./bracket";
import { attributes, capsuleHeld, ownedBrute, type BruteRow } from "./classic";
import { isUniqueViolation, withTx, type Db, type Tx } from "./db";
import { badRequest, conflict, notFound } from "./errors";
import { addEvent, reachRank } from "./feed";
import { CLASSIC } from "./classic-config";
import {
  boosted, bracketSize, CAPSULE, capsuleChargesFor, capsuleMaxLevels, classicDay, gateLevel, isWaiting, legendTier, nextStep, rankInfo, RANKS,
  TITLE_XP, TOP_RANK, TOURNAMENT_UNLOCK_LEVEL, TOURNAMENT_WIN_XP,
} from "./rules";

const LIST_PAGE = 20;

interface TournamentRow {
  id: string; brute_id: string; day: string; rank: number; titles_before: number; size: number;
  snapshot: Snapshot; rounds: BracketRound[]; rounds_opened: number; champion: boolean;
  entrants: Entrant[] | null; brute_slot: number | null; winners: number[][] | null; // null on rows from before the full bracket
}

type Opponent = { name: string; level: number; gfx: string };
export interface OpenedRound { round: number; fightId: string; result: "win" | "loss"; opponent: Opponent }
export interface TournamentView {
  id: string; day: string; rank: number; rankName: string; rankIcon: string; size: number; totalRounds: number; roundsOpened: number;
  finished: boolean; champion: boolean | null; placing: string | null; rounds: OpenedRound[]; next: { opponent: Opponent } | null;
  bracket: { entrants: (Opponent & { isBrute: boolean })[]; winners: number[][] } | null;
}
export interface TournamentListItem {
  id: string; day: string; rank: number; rankName: string; rankIcon: string; size: number; roundsOpened: number; finished: boolean; placing: string | null;
}

const opponentOf = (n: Pick<Npc, "name" | "levelUps" | "gfx">): Opponent => ({ name: n.name, level: displayLevel(n.levelUps), gfx: n.gfx });
const alreadyEntered = () => conflict("This brute already entered today's tournament.", "already_entered");

/**
 * What the player may see: the opened rounds and the next opponent only. Built field by field from the row so
 * later opponents, the round count and the champion flag never leave the server before every round is open.
 */
async function view(db: Db | Tx, t: TournamentRow): Promise<TournamentView> {
  const fightIds = (await db.query<{ id: string }>(
    "select id from fights where tournament_id = $1 order by tournament_round", [t.id])).rows.map((r) => r.id);
  const finished = t.rounds_opened === t.rounds.length;
  const next = t.rounds[t.rounds_opened]; // undefined once everything is open
  return {
    id: t.id, day: t.day, rank: t.rank, rankName: RANKS[t.rank].name, rankIcon: RANKS[t.rank].icon, size: t.size,
    totalRounds: Math.log2(t.size), roundsOpened: t.rounds_opened, finished,
    champion: finished ? t.champion : null,
    placing: placingOf(finished, t.champion, t.size, t.rounds.length),
    rounds: t.rounds.slice(0, t.rounds_opened).map((r, i) => ({ round: i + 1, fightId: fightIds[i], result: r.result, opponent: opponentOf(r.opponent) })),
    next: next ? { opponent: opponentOf(next.opponent) } : null,
    bracket: bracketOf(t, finished),
  };
}

/** The whole bracket, with winners only for revealed rounds: all of them once finished, else the opened ones. */
function bracketOf(t: TournamentRow, finished: boolean): TournamentView["bracket"] {
  if (!t.entrants || !t.winners) return null;
  const revealed = finished ? t.winners.length : t.rounds_opened;
  return {
    entrants: t.entrants.map((e, i) => ({ ...opponentOf(e), isBrute: i === t.brute_slot })),
    winners: t.winners.slice(0, revealed),
  };
}

/** Name of the round a brute lost in, from how many brutes were still in: 2 = final, 4 = semi-final, ... */
function placing(size: number, lostInRound: number): string {
  const left = size / 2 ** (lostInRound - 1);
  return left === 2 ? "Final" : left === 4 ? "Semi-final" : left === 8 ? "Quarter-final" : `Round of ${left}`;
}

/** The one place placing text is decided (view and list share it). Null until every round is open. */
function placingOf(finished: boolean, champion: boolean, size: number, played: number): string | null {
  return !finished ? null : champion ? "Champion" : placing(size, played);
}

async function tournamentRow(db: Db | Tx, bruteId: string, tid: string, lock = false): Promise<TournamentRow> {
  if (!/^\d{1,18}$/.test(tid)) throw notFound("That tournament doesn't exist.");
  const r = await db.query<TournamentRow>(
    `select * from classic_tournaments where id = $1 and brute_id = $2${lock ? " for update" : ""}`, [tid, bruteId]);
  if (!r.rows[0]) throw notFound("That tournament doesn't exist.");
  return r.rows[0];
}

/**
 * Opens up to `count` rounds in order: writes each fight and pays its rewards. The caller holds the brute and
 * tournament row locks, so rounds_opened can't move underneath us and nothing is paid twice.
 * `b` and `t` are updated in place to match what was written.
 */
async function openNext(tx: Tx, b: BruteRow, t: TournamentRow, count: number): Promise<string[]> {
  const fightIds: string[] = [];
  while (fightIds.length < count && t.rounds_opened < t.rounds.length) {
    const round = t.rounds[t.rounds_opened];
    const roundNo = t.rounds_opened + 1;
    // winning the last stored round is the title (the bracket stops at the brute's first loss): it pays the
    // title XP instead of the round's, and offers a rank up (one division, or the next rank) via acceptRankUp
    const title = t.champion && roundNo === t.rounds.length;
    const base = round.result === "win" ? (title ? TITLE_XP : TOURNAMENT_WIN_XP) : 0;
    const award = boosted(base, displayLevel(b.level_ups), b.boost_until_level);
    if (title) { b.rank_up_pending = true; b.capsule_clock_at = new Date(); } // a title restarts the capsule's safety-net clock
    b.xp += award;
    b.pending_level_up = isWaiting(b.xp, displayLevel(b.level_ups), capsuleHeld(b));

    const fight = (await tx.query<{ id: string }>(
      `insert into fights (brute_id, tournament_id, tournament_round, spec, result, events, xp_awarded, level_ups,
                           xp_after, pending_after, player_stats, opponent_stats)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [b.id, t.id, roundNo, round.spec, round.result, round.events, award, t.snapshot.levelUps,
        b.xp, b.pending_level_up, round.playerStats, round.opponentStats])).rows[0];
    await tx.query("update brutes set xp = $2, pending_level_up = $3, rank_up_pending = $4, capsule_clock_at = $5 where id = $1",
      [b.id, b.xp, b.pending_level_up, b.rank_up_pending, b.capsule_clock_at]);
    t.rounds_opened = roundNo;
    await tx.query("update classic_tournaments set rounds_opened = $2 where id = $1", [t.id, roundNo]);
    fightIds.push(fight.id);
  }
  return fightIds;
}

async function refuseIfEntered(tx: Tx, bruteId: string, day: string) {
  const r = await tx.query("select 1 from classic_tournaments where brute_id = $1 and day = $2", [bruteId, day]);
  if (r.rows[0]) throw alreadyEntered();
}

/**
 * Accepts the rank up a won final offered: one division up, or division I of the next rank from the last division.
 * A new rank (or a new legend tier) earns a time capsule charge. A new rank's gate is open if the brute is past it.
 */
export async function acceptRankUp(db: Db, userId: string, bruteId: string) {
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    if (!b.rank_up_pending) throw conflict("This brute has no rank up waiting.", "no_rank_up");
    const n = nextStep(b.rank, b.rank_titles);
    const charges = Math.min(CAPSULE.maxCharges, b.capsule_charges + n.charges);
    const gateOpen = n.rank === b.rank ? b.gate_open : displayLevel(b.level_ups) >= gateLevel(n.rank);
    // a new rank, or a new legend tier at the top, restarts "who got there first" in the rankings
    const arrived = n.rank !== b.rank || (n.rank === TOP_RANK && legendTier(n.titles) !== legendTier(b.rank_titles));
    await tx.query(
      `update brutes set rank = $2, rank_titles = $3, rank_up_pending = false, capsule_charges = $4, gate_open = $5,
              rank_reached_at = case when $6 then now() else rank_reached_at end where id = $1`,
      [b.id, n.rank, n.titles, charges, gateOpen, arrived]);
    const info = rankInfo(n.rank, n.titles);
    const data = { brute: b.name, rank: info.name, division: info.division + 1, tier: info.tier };
    const newTier = n.rank === TOP_RANK && legendTier(n.titles) !== legendTier(b.rank_titles);
    if (n.rank !== b.rank) {
      await addEvent(tx, { userId, bruteId: b.id, kind: "rank_up", data });
      if (n.rank >= CLASSIC.feed.everyoneRankUpMinRank) await addEvent(tx, { userId: null, bruteId: b.id, kind: "rank_up", data });
      await reachRank(tx, userId, b.id, n.rank);
    } else if (newTier) {
      await addEvent(tx, { userId, bruteId: b.id, kind: "legend_tier", data });
      await addEvent(tx, { userId: null, bruteId: b.id, kind: "legend_tier", data });
    } else {
      await addEvent(tx, { userId, bruteId: b.id, kind: "division", data });
    }
    return { ok: true, rank: info };
  });
}

export async function enterTournament(db: Db, userId: string, bruteId: string): Promise<{ tournament: TournamentView }> {
  const today = classicDay();
  // A past day's unopened rounds are opened (and paid) first, in their own transaction: the new tournament's
  // rank and size depend on them. The "already entered" check comes first so a double click never opens anything.
  await withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    await refuseIfEntered(tx, b.id, today);
    const old = (await tx.query<TournamentRow>(
      `select * from classic_tournaments where brute_id = $1 and day < $2 and rounds_opened < jsonb_array_length(rounds)
        order by day for update`, [b.id, today])).rows;
    for (const t of old) await openNext(tx, b, t, Infinity);
  });

  try {
    return await withTx(db, async (tx) => {
      const b = await ownedBrute(tx, userId, bruteId, true);
      await refuseIfEntered(tx, b.id, today);
      if (b.pending_level_up) throw conflict("Choose this brute's level-up before entering a tournament.", "level_up_pending");
      if (b.rank_up_pending) throw conflict("Accept this brute's rank up before entering a tournament.", "rank_up_pending");
      const level = displayLevel(b.level_ups);
      if (level < TOURNAMENT_UNLOCK_LEVEL) throw conflict(`Tournaments open at level ${TOURNAMENT_UNLOCK_LEVEL}.`, "tournament_locked");
      // the gate: once reached during this rank it stays open, even after a rewind
      const gate = gateLevel(b.rank);
      if (!b.gate_open && level < gate) throw conflict(`Reach level ${gate} to enter ${RANKS[b.rank].name} tournaments.`, "gate_closed");

      // later training, level-ups or a capsule rewind never change this tournament
      const snapshot: Snapshot = { seedId: b.seed_id, name: b.name, gfx: b.gfx, levelUps: b.level_ups, bits: b.bits };
      const size = bracketSize(b.rank, b.rank_titles);
      const { rounds, entrants, bruteSlot, winners } = simulateBracket(snapshot, b.rank, b.rank_titles, size, (n) => randomInt(n));
      const champion = rounds[rounds.length - 1].result === "win";
      const row = (await tx.query<TournamentRow>(
        `insert into classic_tournaments (brute_id, day, rank, titles_before, size, snapshot, rounds, champion, entrants, brute_slot, winners)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning *`,
        // stringified: pg would turn a JS array into a Postgres array, not JSON
        [b.id, today, b.rank, b.rank_titles, size, JSON.stringify(snapshot), JSON.stringify(rounds), champion,
          JSON.stringify(entrants), bruteSlot, JSON.stringify(winners)])).rows[0];
      // entering ends today's capsule undo window, which releases any level-up it held back
      await tx.query("update brutes set gate_open = true, capsule_hold_day = null, pending_level_up = $2 where id = $1",
        [b.id, isWaiting(b.xp, level)]);
      await tx.query("update users set last_active_at = now() where id = $1", [b.owner_id]);
      return { tournament: await view(tx, row) };
    });
  } catch (e) {
    // the brute lock already serialises entries; the unique key (brute_id, day) is the last line of defence
    if (isUniqueViolation(e, "classic_tournaments_brute_id_day_key")) throw alreadyEntered();
    throw e;
  }
}

/**
 * Opens rounds. `{ all: true }` opens every remaining one. `{ round: n }` opens round n only if it is the next one;
 * asking again for an already-open round returns its fight and changes nothing, so a retry or a stale tab is safe.
 * With neither field it opens the next round.
 */
export async function openRounds(db: Db, userId: string, bruteId: string, tid: string, body: unknown): Promise<{ fightIds: string[]; tournament: TournamentView }> {
  const { all, round } = (body ?? {}) as { all?: unknown; round?: unknown };
  if (round !== undefined && (!Number.isInteger(round) || (round as number) < 1)) throw badRequest("round must be a positive whole number.");
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const t = await tournamentRow(tx, b.id, tid, true);
    let fightIds: string[];
    if (round !== undefined && (round as number) <= t.rounds_opened) {
      fightIds = (await tx.query<{ id: string }>(
        "select id from fights where tournament_id = $1 and tournament_round = $2", [t.id, round])).rows.map((r) => r.id);
    } else if (round !== undefined && round !== t.rounds_opened + 1) {
      throw conflict("Open the rounds in order.", "round_out_of_order");
    } else {
      fightIds = await openNext(tx, b, t, all === true ? Infinity : 1);
    }
    return { fightIds, tournament: await view(tx, t) };
  });
}

export async function getBruteTournament(db: Db, userId: string, bruteId: string, tid: string): Promise<{ tournament: TournamentView }> {
  const b = await ownedBrute(db, userId, bruteId);
  return { tournament: await view(db, await tournamentRow(db, b.id, tid)) };
}

export async function listBruteTournaments(db: Db, userId: string, bruteId: string, page: number) {
  const b = await ownedBrute(db, userId, bruteId);
  const p = Math.max(1, Math.floor(page) || 1);
  // only the round count leaves the database, never the stored rounds themselves
  const r = await db.query<{ id: string; day: string; rank: number; size: number; rounds_opened: number; champion: boolean; played: number; total: string }>(
    `select id, day, rank, size, rounds_opened, champion, jsonb_array_length(rounds) played, count(*) over () total
       from classic_tournaments where brute_id = $1 order by day desc, id desc limit $2 offset $3`,
    [b.id, LIST_PAGE, (p - 1) * LIST_PAGE]);
  const items: TournamentListItem[] = r.rows.map((t) => {
    const finished = t.rounds_opened === t.played;
    return {
      id: t.id, day: t.day, rank: t.rank, rankName: RANKS[t.rank].name, rankIcon: RANKS[t.rank].icon, size: t.size, roundsOpened: t.rounds_opened, finished,
      placing: placingOf(finished, t.champion, t.size, t.played),
    };
  });
  return { total: Number(r.rows[0]?.total ?? 0), page: p, pageSize: LIST_PAGE, items };
}

// ---------------------------------------------------------------- time capsule

interface RewindRow {
  id: string; created_at: Date; from_level_ups: number; to_level_ups: number; charges_spent: number; undone_at: Date | null;
  before: { bits: string; gfx: string; xp: number; charges: number; boostUntilLevel: number | null };
  removed: { idx: number; choice: number; options: unknown; xp_spent: number; created_at: string }[];
}

/**
 * Time capsule: spends charges (10 levels each) to rewind to an earlier level. No XP comes back; instead XP is
 * doubled until the brute is back at the level it left. Rank, divisions, the gate and unopened tournaments
 * (snapshotted at entry) are untouched. The rewind can be undone until the daily reset or a tournament entry;
 * meanwhile level-ups wait. Level-up offers come from the brute's id and path, so a rewind never rerolls them.
 */
export async function useTimeCapsule(db: Db, userId: string, bruteId: string, body: unknown): Promise<{ ok: true; level: number }> {
  const target = (body as Record<string, unknown> | null)?.level;
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    if (capsuleHeld(b)) throw conflict("Undo today's rewind first, or rewind again after the daily reset.", "capsule_held");
    const level = displayLevel(b.level_ups);
    const most = capsuleMaxLevels(level, b.capsule_charges);
    if (most === 0) throw conflict("This brute has no time capsule charge.", "capsule_unavailable");
    if (!Number.isInteger(target) || (target as number) < level - most || (target as number) >= level) {
      throw badRequest(`Pick a level from ${level - most} to ${level - 1}.`);
    }
    const levelUps = (target as number) - 1; // the level-ups that stay
    const spent = capsuleChargesFor(level - (target as number));
    const removed = (await tx.query("select idx, choice, options, xp_spent, created_at from level_ups where brute_id = $1 and idx >= $2 order by idx",
      [b.id, levelUps])).rows;
    const before = { bits: b.bits, gfx: b.gfx, xp: b.xp, charges: b.capsule_charges, boostUntilLevel: b.boost_until_level };
    await tx.query("insert into capsule_rewinds (brute_id, from_level_ups, to_level_ups, charges_spent, before, removed) values ($1, $2, $3, $4, $5, $6)",
      [b.id, b.level_ups, levelUps, spent, JSON.stringify(before), JSON.stringify(removed)]);

    const choices = hexToChoices(b.bits, b.level_ups).slice(0, levelUps);
    // with overlapping rewinds, the higher return level counts
    const boostUntil = Math.max(b.boost_until_level ?? 0, level);
    await tx.query("delete from level_ups where brute_id = $1 and idx >= $2", [b.id, levelUps]);
    await tx.query(
      `update brutes set level_ups = $2, bits = $3, gfx = $4, pending_level_up = false, capsule_charges = capsule_charges - $5,
              boost_until_level = $6, capsule_hold_day = $7 where id = $1`,
      [b.id, levelUps, bitsToHex(choices, levelUps), withArmorGfx(b.gfx, b.seed_id, levelUps, choices), spent, boostUntil, classicDay()]);
    // opponents found at the old level no longer match
    await tx.query("delete from opponent_offers where brute_id = $1 and consumed_at is null", [b.id]);
    return { ok: true, level: target as number };
  });
}

/** Undoes today's rewind: the brute, its charges and its boost come back as they were, and XP earned since is removed. */
export async function undoTimeCapsule(db: Db, userId: string, bruteId: string): Promise<{ ok: true; level: number }> {
  return withTx(db, async (tx) => {
    const b = await ownedBrute(tx, userId, bruteId, true);
    const r = capsuleHeld(b) ? (await tx.query<RewindRow>(
      "select * from capsule_rewinds where brute_id = $1 and undone_at is null order by id desc limit 1", [b.id])).rows[0] : undefined;
    if (!r) throw conflict("There's no rewind to undo. A rewind can be undone until the daily reset or a tournament entry.", "no_rewind");
    const { before } = r;
    for (const row of r.removed) {
      await tx.query("insert into level_ups (brute_id, idx, choice, options, xp_spent, created_at) values ($1, $2, $3, $4, $5, $6) on conflict do nothing",
        [b.id, row.idx, row.choice, JSON.stringify(row.options), row.xp_spent, row.created_at]);
    }
    await tx.query(
      `update brutes set level_ups = $2, bits = $3, gfx = $4, xp = $5, capsule_charges = $6, boost_until_level = $7,
              pending_level_up = $8, capsule_hold_day = null where id = $1`,
      [b.id, r.from_level_ups, before.bits, before.gfx, before.xp, before.charges, before.boostUntilLevel,
        isWaiting(before.xp, displayLevel(r.from_level_ups))]);
    await tx.query("update capsule_rewinds set undone_at = now() where id = $1", [r.id]);
    await tx.query("delete from opponent_offers where brute_id = $1 and consumed_at is null", [b.id]);
    return { ok: true, level: displayLevel(r.from_level_ups) };
  });
}

/**
 * The owner's path journal: every rewind that stood, newest first, with the picks it removed next to the picks
 * the brute has made at those levels since, and the attributes before the rewind next to today's.
 */
export async function capsuleJournal(db: Db, userId: string, bruteId: string) {
  const b = await ownedBrute(db, userId, bruteId);
  const rows = (await db.query<RewindRow>("select * from capsule_rewinds where brute_id = $1 and undone_at is null order by id desc", [b.id])).rows;
  const nowChoices = hexToChoices(b.bits, b.level_ups);
  const now = describe(b.seed_id, b.level_ups, nowChoices);
  return {
    attributesNow: attributes(now),
    rewinds: rows.map((r) => {
      const was = hexToChoices(r.before.bits, r.from_level_ups);
      const d = describe(b.seed_id, r.from_level_ups, was);
      return {
        id: r.id, at: r.created_at, fromLevel: displayLevel(r.from_level_ups), toLevel: displayLevel(r.to_level_ups), charges: r.charges_spent,
        attributesBefore: attributes(d),
        levels: Array.from({ length: r.from_level_ups - r.to_level_ups }, (_, k) => {
          const i = r.to_level_ups + k;
          return { level: i + 2, before: d.levels[i].opts[was[i]], now: i < b.level_ups ? now.levels[i].opts[nowChoices[i] as Choice] : null };
        }),
      };
    }),
  };
}
