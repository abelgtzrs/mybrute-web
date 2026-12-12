// Hall of Fame (config/classic.toml [hall_of_fame]): per-brute boards, rebuilt with the rankings at the scheduled
// times (rankings.ts calls rebuildHallOfFame inside its transaction). Admin brutes never appear; deleted brutes are
// gone with their fights; inactive brutes stay.
//  - Single-fight records count every fight a brute fought: training, boss, challenge, opened tournament rounds (a
//    round is only stored once opened), and defences, where its stats are the fight's opponent_stats.
//  - Career totals, wins, win rate and the best streak count only training and boss fights the brute started.
import { describe, displayLevel, hexToChoices } from "@mybrute/engine";
import type { Db, Tx } from "./db";
import { addEvent, pruneFeed } from "./feed";
import { badRequest } from "./errors";
import { classicDay, legendTier, RANKS, TOP_RANK } from "./rules";

/** Rank names by rank number, so the rank board can show a name rather than a number. */
const rankNames = () => RANKS.map((r) => r.name);

const TOP = 10;
const PAGE_SIZE = 50;
const WIN_RATE_MIN_FIGHTS = 100;

/** Every board, in page order, with its group. Monthly boards also get one list per month. */
export const BOARDS = [
  ["progress", "rank"], ["progress", "level"], ["progress", "legend_tier"], ["progress", "titles"], ["progress", "bosses_beaten"],
  ["attributes", "hp"], ["attributes", "strength"], ["attributes", "agility"], ["attributes", "speed"],
  ["single", "hardest_hit"], ["single", "most_damage_one_fight"],
  ["career", "damage_dealt"], ["career", "damage_taken"], ["career", "dodges"], ["career", "blocks"], ["career", "disarms"],
  ["career", "weapons_thrown"], ["career", "pets_killed"], ["career", "life_restored"],
  ["fighting", "wins"], ["fighting", "win_rate"], ["fighting", "best_win_streak"], ["fighting", "challenges_won"],
  ["tower", "highest_floor"], ["tower", "tower_medals"],
] as const;
export type Board = (typeof BOARDS)[number][1];
const MONTHLY = new Set<Board>(["wins", "bosses_beaten", "challenges_won"]);
const isBoard = (x: unknown): x is Board => BOARDS.some(([, b]) => b === x);

type Row = { brute_id: string; value: number };

// "a fight this brute started, training or boss" / "every fight it fought, with its own stats as s"
const OWN = "(f.offer_id is not null or f.boss_id is not null)";
const SIDES = `(select f.brute_id bid, f.player_stats s, f.created_at from fights f
                union all select f.defender_id, f.opponent_stats, f.created_at from fights f where f.defender_id is not null) x`;
// career totals: stats field → board
const CAREER: [Board, string][] = [
  ["damage_dealt", "totalDamageDealt"], ["damage_taken", "damageReceived"], ["dodges", "dodges"], ["blocks", "blocks"],
  ["disarms", "disarms"], ["weapons_thrown", "weaponsThrown"], ["pets_killed", "petsKilled"], ["life_restored", "lifeRestored"],
];

/** The month a moment falls in, Paris time: "2026-12". */
const monthOf = (at: Date) => classicDay(at).slice(0, 7);
function previousMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
}
/** Paris-month filter on a timestamp column, for $1 = 'YYYY-MM'. */
const inMonth = (col: string) => `to_char(${col} at time zone 'Europe/Paris', 'YYYY-MM') = $1`;

async function boardRows(tx: Tx, board: Board, month: string | null): Promise<Row[]> {
  const q = async (sql: string) => (await tx.query<Row>(sql, month ? [month] : [])).rows.map((r) => ({ brute_id: r.brute_id, value: Number(r.value) }));
  const when = (col: string) => (month ? `and ${inMonth(col)}` : "");
  switch (board) {
    case "rank": return q("select id brute_id, rank value from brutes");
    case "level": return q("select id brute_id, level_ups + 1 value from brutes");
    case "legend_tier":
      return (await tx.query<{ id: string; rank_titles: number }>("select id, rank_titles from brutes where rank = $1", [TOP_RANK])).rows
        .map((r) => ({ brute_id: r.id, value: legendTier(r.rank_titles) }));
    case "titles":
      return q("select brute_id, count(*) value from classic_tournaments where champion and rounds_opened = jsonb_array_length(rounds) group by brute_id");
    case "bosses_beaten": return q(`select brute_id, count(*) value from bosses where beaten_at is not null ${when("beaten_at")} group by brute_id`);
    case "hardest_hit": return q(`select bid brute_id, max((s->>'highestHit')::int) value from ${SIDES} group by bid`);
    case "most_damage_one_fight": return q(`select bid brute_id, max((s->>'totalDamageDealt')::int) value from ${SIDES} group by bid`);
    case "wins": return q(`select f.brute_id, count(*) value from fights f where ${OWN} and f.result = 'win' ${when("f.created_at")} group by f.brute_id`);
    case "win_rate":
      return q(`select f.brute_id, round(100.0 * count(*) filter (where f.result = 'win') / count(*), 1) value
                  from fights f where ${OWN} group by f.brute_id having count(*) >= ${WIN_RATE_MIN_FIGHTS}`);
    case "best_win_streak":
      // runs of wins: each non-win starts a new group, the longest group of wins is the best streak
      return q(`select brute_id, max(n) value from (
                  select brute_id, count(*) n from (
                    select f.brute_id, f.result, count(*) filter (where f.result <> 'win') over (partition by f.brute_id order by f.id) grp
                      from fights f where ${OWN}) g
                   where result = 'win' group by brute_id, grp) s group by brute_id`);
    case "challenges_won":
      return q(`select f.board_brute_id brute_id, count(*) value from fights f where f.board_brute_id is not null ${when("f.created_at")} group by f.board_brute_id`);
    // the level of the highest tower floor beaten, from watched tries (a closed week's are all watched)
    case "highest_floor": return q("select brute_id, max(best_level) value from tower_tries where shown >= fought and best_level > 0 group by brute_id");
    case "tower_medals": return q("select brute_id, count(*) value from tower_medals group by brute_id");
    case "hp": case "strength": case "agility": case "speed": return []; // read from the engine in attributeRows
    default: {
      const field = CAREER.find(([b]) => b === board)![1];
      return q(`select f.brute_id, sum((f.player_stats->>'${field}')::int) value from fights f where ${OWN} group by f.brute_id`);
    }
  }
}

/** HP, strength, agility and speed as the original progression gives them (raw values). */
async function attributeRows(tx: Tx): Promise<Record<"hp" | "strength" | "agility" | "speed", Row[]>> {
  const out = { hp: [] as Row[], strength: [] as Row[], agility: [] as Row[], speed: [] as Row[] };
  for (const b of (await tx.query<{ id: string; seed_id: number; level_ups: number; bits: string }>("select id, seed_id, level_ups, bits from brutes where not admin_brute")).rows) {
    const d = describe(b.seed_id, b.level_ups, hexToChoices(b.bits, b.level_ups)).fin;
    out.hp.push({ brute_id: b.id, value: d.life }); // what the cell shows as HP (lifeMax reads 0 for some brutes)
    out.strength.push({ brute_id: b.id, value: d.force });
    out.agility.push({ brute_id: b.id, value: d.agility });
    out.speed.push({ brute_id: b.id, value: d.speed });
  }
  return out;
}

/** Rebuilds all-time boards and the current and previous month's tabs; older months stay as they closed. */
export async function rebuildHallOfFame(tx: Tx, now = new Date()) {
  const month = monthOf(now);
  const months = [month, previousMonth(month)];
  const attrs = await attributeRows(tx);
  const lists: { board: Board; month: string; rows: Row[] }[] = [];
  for (const [, board] of BOARDS) {
    lists.push({ board, month: "", rows: board in attrs ? attrs[board as keyof typeof attrs] : await boardRows(tx, board, null) });
    if (MONTHLY.has(board)) for (const m of months) lists.push({ board, month: m, rows: await boardRows(tx, board, m) });
  }
  // for the feed: who led each all-time board, and whether last month's tabs existed before this rebuild
  const leadersBefore = await leaders(tx);
  const prev = months[1];
  const closing = (await tx.query("select 1 from hall_of_fame where month = $1 limit 1", [prev])).rowCount
    && !(await tx.query("select 1 from hof_months_closed where month = $1", [prev])).rowCount;
  await tx.query("delete from hall_of_fame where month = '' or month = any($1)", [months]);
  const flat = lists.flatMap((l) => l.rows.filter((r) => r.value > 0).map((r) => ({ ...r, board: l.board, month: l.month })));
  await tx.query(
    `insert into hall_of_fame (board, month, brute_id, value, place, level_ups)
     select x.board, x.month, x.brute_id, x.value, rank() over (partition by x.board, x.month order by x.value desc)::int, b.level_ups
       from unnest($1::text[], $2::text[], $3::bigint[], $4::float8[]) x(board, month, brute_id, value)
       join brutes b on b.id = x.brute_id where not b.admin_brute`,
    [flat.map((r) => r.board), flat.map((r) => r.month), flat.map((r) => r.brute_id), flat.map((r) => r.value)]);

  // Everyone: a board with a new sole leader (not on the very first build, when every board would be "new")
  if (leadersBefore.size) {
    for (const [board, now] of await leaders(tx)) {
      const before = leadersBefore.get(board) ?? [];
      if (now.length === 1 && !before.some((l) => l.brute_id === now[0].brute_id)) {
        const l = now[0];
        await addEvent(tx, { userId: null, bruteId: l.brute_id, kind: "hall_of_fame_leader", data: { brute: l.name, board, value: l.value } });
      }
    }
  }
  // a month that just ended: its winners on Everyone, each top-10 place on its owner's Mine tab
  if (closing) {
    const top = (await tx.query<{ board: string; place: number; value: number; brute_id: string; name: string; owner_id: string }>(
      `select h.board, h.place, h.value, h.brute_id, b.name, b.owner_id from hall_of_fame h join brutes b on b.id = h.brute_id
        where h.month = $1 and h.place <= $2 order by h.board, h.place`, [prev, TOP])).rows;
    for (const t of top) {
      const data = { brute: t.name, board: t.board, month: prev, place: t.place, value: t.value };
      if (t.place === 1) await addEvent(tx, { userId: null, bruteId: t.brute_id, kind: "monthly_winner", data });
      await addEvent(tx, { userId: t.owner_id, bruteId: t.brute_id, kind: "monthly_placement", data });
    }
    await tx.query("insert into hof_months_closed (month) values ($1)", [prev]);
  }
  await pruneFeed(tx);
}

/** The brutes in first place on each all-time board. */
async function leaders(tx: Tx) {
  const rows = (await tx.query<{ board: string; brute_id: string; name: string; value: number }>(
    "select h.board, h.brute_id, b.name, h.value from hall_of_fame h join brutes b on b.id = h.brute_id where h.month = '' and h.place = 1")).rows;
  const out = new Map<string, typeof rows>();
  for (const r of rows) out.set(r.board, [...(out.get(r.board) ?? []), r]);
  return out;
}

type Entry = { place: number; tied: boolean; bruteId: string; name: string; gfx: string; level: number; value: number; mine: boolean };
const ENTRY_SQL = `select h.place, h.value, h.brute_id, b.name, b.gfx, h.level_ups, b.owner_id = $3 mine,
                          count(*) over (partition by h.place) > 1 tied
                     from hall_of_fame h join brutes b on b.id = h.brute_id
                    where h.board = $1 and h.month = $2`;
// within a tie: lower level first, then the older brute
const ORDER = "order by h.place, h.level_ups, b.created_at, b.id";
const entry = (r: { place: number; value: number; brute_id: string; name: string; gfx: string; level_ups: number; mine: boolean; tied: boolean }): Entry =>
  ({ place: r.place, tied: r.tied, bruteId: r.brute_id, name: r.name, gfx: r.gfx, level: displayLevel(r.level_ups), value: r.value, mine: r.mine });

/** One board's top 10, how many more share the 10th place, and the viewer's best entry. */
async function top(db: Db, board: Board, month: string, userId: string) {
  const list = (await db.query(`${ENTRY_SQL} ${ORDER}`, [board, month, userId])).rows.map(entry);
  const shown = list.slice(0, TOP);
  const last = shown.at(-1);
  return {
    board, month, total: list.length, entries: shown,
    moreTied: last ? list.slice(TOP).filter((e) => e.place === last.place).length : 0,
    mine: list.find((e) => e.mine) ?? null,
  };
}

/**
 * Without a board: every board's top 10, and the monthly boards' tabs for `month`. With a board: that whole list, a
 * page at a time. `month` is 'YYYY-MM' (only for monthly boards); without it the all-time list.
 */
export async function getHallOfFame(db: Db, userId: string, q: { board?: string; month?: string; page?: string }) {
  const month = q.month ?? "";
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw badRequest("month looks like 2027-01.");
  const months = (await db.query<{ month: string }>("select distinct month from hall_of_fame where month <> '' order by month desc")).rows.map((r) => r.month);
  const rebuiltAt = (await db.query<{ at: Date | null }>("select max(at) at from ranking_rebuilds")).rows[0].at;
  if (q.board === undefined) {
    const boards = [];
    for (const [group, board] of BOARDS) boards.push({ group, monthly: MONTHLY.has(board), ...await top(db, board, MONTHLY.has(board) ? month : "", userId) });
    return { boards, months, rebuiltAt, rankNames: rankNames() };
  }
  if (!isBoard(q.board)) throw badRequest("Unknown board.");
  if (month && !MONTHLY.has(q.board)) throw badRequest("That board has no monthly tabs.");
  const page = q.page === undefined ? 1 : Number(q.page);
  if (!Number.isInteger(page) || page < 1) throw badRequest("page is a whole number from 1.");
  const all = (await db.query(`${ENTRY_SQL} ${ORDER}`, [q.board, month, userId])).rows.map(entry);
  return {
    board: q.board, group: BOARDS.find(([, b]) => b === q.board)![0], monthly: MONTHLY.has(q.board), month, months, rebuiltAt, rankNames: rankNames(),
    total: all.length, page, pages: Math.max(1, Math.ceil(all.length / PAGE_SIZE)), pageSize: PAGE_SIZE,
    entries: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    mine: all.find((e) => e.mine) ?? null,
  };
}
