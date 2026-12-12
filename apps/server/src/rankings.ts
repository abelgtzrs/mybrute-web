// Rankings (and the Hall of Fame, rebuilt in the same transaction): one list per rank of every player brute, rebuilt at the times in classic.toml ([rankings], Paris time),
// so pages are fast and the order only moves at known moments. A rebuild missed while the server was down runs as
// soon as it starts (rebuildIfDue is called at startup and then every minute by main.ts).
import { displayLevel } from "@mybrute/engine";
import { CLASSIC } from "./classic-config";
import { withTx, type Db } from "./db";
import { rebuildHallOfFame } from "./halloffame";
import { closeTowerWeeks } from "./tower";
import { badRequest } from "./errors";
import { classicDay, DAILY_TIME_ZONE, legendTier, rankInfo, RANKS, TOP_RANK } from "./rules";

const PAGE_SIZE = 50;
const hourMinute = new Intl.DateTimeFormat("en-GB", { timeZone: DAILY_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The scheduled rebuild a moment falls after, e.g. "2026-12-07 12:00" (Paris time). Two moments in the same slot need no rebuild between them. */
export function rebuildSlot(at: Date): string {
  const now = hourMinute.format(at);
  const times = CLASSIC.rankings.rebuildTimes;
  const today = times.filter((t) => t <= now).at(-1);
  if (today) return `${classicDay(at)} ${today}`;
  // before the first time of the day: the last slot of yesterday (calendar arithmetic, so summer time can't skew it)
  const yesterday = new Date(`${classicDay(at)}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return `${yesterday.toISOString().slice(0, 10)} ${times.at(-1)}`;
}

async function lastRebuild(db: Db): Promise<Date | null> {
  return (await db.query<{ at: Date | null }>("select max(at) at from ranking_rebuilds")).rows[0].at;
}

/**
 * Rebuilds every list. Order: divisions at the rank, then level, then who reached the rank first; at the top rank,
 * titles (tier, then titles within it), then who reached the tier first. Admin brutes, and brutes whose owner hasn't
 * fought or entered a tournament in 30 days, are left out. Each entry remembers how many places it moved.
 */
export async function rebuildRankings(db: Db): Promise<number> {
  return withTx(db, async (tx) => {
    const rows = (await tx.query<{ id: string; rank: number; place: number; moved: number | null; level_ups: number; rank_titles: number }>(
      `select f.id, f.rank, f.place, r.place - f.place moved, f.level_ups, f.rank_titles
         from (select b.id, b.rank, b.level_ups, b.rank_titles,
                      row_number() over (partition by b.rank order by b.rank_titles desc,
                        case when b.rank = $1 then 0 else b.level_ups end desc, b.rank_reached_at, b.id)::int place
                 from brutes b join users u on u.id = b.owner_id
                where not b.admin_brute and u.last_active_at > now() - make_interval(days => $2)) f
         left join rankings r on r.brute_id = f.id and r.rank = f.rank`,
      [TOP_RANK, CLASSIC.rankings.hideInactiveDays])).rows;
    await tx.query("delete from rankings");
    await tx.query(
      `insert into rankings (brute_id, rank, place, moved, level_ups, rank_titles)
       select * from unnest($1::bigint[], $2::smallint[], $3::int[], $4::int[], $5::int[], $6::int[])`,
      [rows.map((r) => r.id), rows.map((r) => r.rank), rows.map((r) => r.place), rows.map((r) => r.moved), rows.map((r) => r.level_ups), rows.map((r) => r.rank_titles)]);
    await closeTowerWeeks(tx); // before the Hall of Fame, so new medals count there
    await rebuildHallOfFame(tx);
    await tx.query("insert into ranking_rebuilds (at) values (now())");
    return rows.length;
  });
}

/** Rebuilds when the last rebuild was before the latest scheduled time (or there never was one). */
export async function rebuildIfDue(db: Db, now = new Date()): Promise<boolean> {
  const last = await lastRebuild(db);
  if (last && rebuildSlot(last) === rebuildSlot(now)) return false;
  await rebuildRankings(db);
  return true;
}

/**
 * One rank's list, a page at a time. Without a rank it opens on the viewer's best brute's rank, and without a page
 * on the page holding that brute. Brutes are shown by name only: owners stay private until profiles exist.
 */
export async function getRankings(db: Db, userId: string, q: { rank?: string; page?: string }) {
  const mine = (await db.query<{ id: string; rank: number }>(
    "select id, rank from brutes where owner_id = $1 order by rank desc, rank_titles desc, level_ups desc, id", [userId])).rows;
  let rank = mine[0]?.rank ?? 0;
  if (q.rank !== undefined) {
    rank = Number(q.rank);
    if (!Number.isInteger(rank) || rank < 0 || rank > TOP_RANK) throw badRequest(`rank is a whole number from 0 to ${TOP_RANK}.`);
  }
  const counts = new Map((await db.query<{ rank: number; n: number }>("select rank, count(*)::int n from rankings group by rank")).rows.map((r) => [r.rank, r.n]));
  // the viewer's best brute in this rank's list is the one highlighted; their others are marked as theirs
  const highlight = (await db.query<{ brute_id: string; place: number }>(
    "select r.brute_id, r.place from rankings r join brutes b on b.id = r.brute_id where r.rank = $1 and b.owner_id = $2 order by r.place limit 1",
    [rank, userId])).rows[0];
  const total = counts.get(rank) ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  let page = highlight ? Math.ceil(highlight.place / PAGE_SIZE) : 1;
  if (q.page !== undefined) {
    page = Number(q.page);
    if (!Number.isInteger(page) || page < 1) throw badRequest("page is a whole number from 1.");
  }
  const rows = (await db.query<{ brute_id: string; place: number; moved: number | null; level_ups: number; rank_titles: number; name: string; gfx: string; mine: boolean }>(
    `select r.brute_id, r.place, r.moved, r.level_ups, r.rank_titles, b.name, b.gfx, b.owner_id = $2 mine
       from rankings r join brutes b on b.id = r.brute_id where r.rank = $1 order by r.place limit $3 offset $4`,
    [rank, userId, PAGE_SIZE, (page - 1) * PAGE_SIZE])).rows;
  return {
    rank: rankInfo(rank, 0),
    ranks: RANKS.map((r, i) => ({ rank: i, name: r.name, icon: r.icon, brutes: counts.get(i) ?? 0 })),
    rebuiltAt: await lastRebuild(db), rebuildTimes: CLASSIC.rankings.rebuildTimes,
    total, page, pages, pageSize: PAGE_SIZE,
    highlight: highlight?.brute_id ?? null,
    entries: rows.map((r) => ({
      place: r.place, moved: r.moved, bruteId: r.brute_id, name: r.name, gfx: r.gfx, level: displayLevel(r.level_ups), mine: r.mine,
      titles: r.rank_titles,
      // what a list shows: divisions won at ranks 0–22; legend tier and titles within it at the top
      division: rank === TOP_RANK ? r.rank_titles % CLASSIC.legend.titlesPerTier : r.rank_titles,
      tier: rank === TOP_RANK ? legendTier(r.rank_titles) : null,
    })),
  };
}
