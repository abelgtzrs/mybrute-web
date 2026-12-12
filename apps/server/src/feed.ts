// The home page's feed and news (config/classic.toml [home], [slots]).
//  - Mine: challenges received, rank-ups, divisions, boss wins, legend tiers, new slots, monthly board placements.
//  - Everyone: rank-ups (from everyone_rank_up_min_rank), legend tiers, new Hall of Fame leaders, monthly winners.
// Entries are written where the thing happens (ranked.ts, boss.ts, social.ts, halloffame.ts) and kept a week.
// Tournament results only reach the feed through acceptRankUp, which runs after the final round was watched.
import { CLASSIC } from "./classic-config";
import { withTx, type Db, type Tx } from "./db";
import { badRequest, notFound } from "./errors";

export type FeedKind =
  | "challenge_received" | "rank_up" | "division" | "boss_win" | "legend_tier" | "new_slot" | "monthly_placement"
  | "hall_of_fame_leader" | "monthly_winner";

/** Adds a feed entry: on one player's Mine tab, or on Everyone when userId is null. */
export async function addEvent(tx: Tx, e: { userId: string | null; bruteId?: string | null; kind: FeedKind; data: Record<string, unknown> }) {
  await tx.query("insert into feed_events (user_id, brute_id, kind, data) values ($1, $2, $3, $4)", [e.userId, e.bruteId ?? null, e.kind, e.data]);
}

/** Brute slots: the starting count (the admin's default limit), plus one per unlock rank the account has reached, up to the cap. */
export function slotLimit(start: number, bestRank: number): number {
  const earned = CLASSIC.slots.unlockAtRanks.filter((r) => bestRank >= r).length;
  return Math.min(start + earned, Math.max(CLASSIC.slots.max, start));
}

/** The account's brute limit: an admin's per-player override, else the slots it has earned. */
export async function bruteLimit(db: Db | Tx, userId: string): Promise<number> {
  const r = (await db.query<{ max_brutes: number | null; best_rank: number; start: number | null }>(
    `select u.max_brutes, u.best_rank, (select (value)::int from settings where key = 'max_brutes_default') start
       from users u where u.id = $1`, [userId])).rows[0];
  return r.max_brutes ?? slotLimit(r.start ?? 3, r.best_rank);
}

/**
 * Records that a brute reached a rank: a new best rank for the account may unlock a slot (once per threshold, kept
 * after the brute is deleted). Returns the new limit when a slot was unlocked.
 */
export async function reachRank(tx: Tx, userId: string, bruteId: string, rank: number) {
  const before = (await tx.query<{ best_rank: number }>("select best_rank from users where id = $1 for update", [userId])).rows[0].best_rank;
  if (rank <= before) return;
  const start = (await tx.query<{ v: number | null }>("select (value)::int v from settings where key = 'max_brutes_default'")).rows[0]?.v ?? 3;
  await tx.query("update users set best_rank = $2 where id = $1", [userId, rank]);
  const gained = slotLimit(start, rank) - slotLimit(start, before);
  if (gained > 0) await addEvent(tx, { userId, bruteId, kind: "new_slot", data: { slots: slotLimit(start, rank), rank: rank + 1 } });
}

/** One tab of the feed, newest first, from the last week. Opening Mine marks it read. */
export async function getFeed(db: Db, userId: string, tab: string | undefined) {
  if (tab !== undefined && tab !== "mine" && tab !== "everyone") throw badRequest("tab is mine or everyone.");
  const mine = tab !== "everyone";
  return withTx(db, async (tx) => {
    const seen = (await tx.query<{ feed_seen_at: Date }>("select feed_seen_at from users where id = $1", [userId])).rows[0].feed_seen_at;
    const rows = (await tx.query<{ id: string; created_at: Date; brute_id: string | null; kind: FeedKind; data: Record<string, unknown> }>(
      `select id, created_at, brute_id, kind, data from feed_events
        where ${mine ? "user_id = $1" : "user_id is null and $1::bigint is not null"} and created_at > now() - make_interval(days => $2)
        order by created_at desc, id desc limit 100`, [userId, CLASSIC.feed.retentionDays])).rows;
    if (mine) await tx.query("update users set feed_seen_at = now() where id = $1", [userId]);
    return {
      tab: mine ? "mine" : "everyone",
      entries: rows.map((r) => ({ id: r.id, at: r.created_at, bruteId: r.brute_id, kind: r.kind, data: r.data, unread: mine && r.created_at > seen })),
    };
  });
}

/** Mine entries the player hasn't seen yet. */
export async function unreadCount(db: Db, userId: string): Promise<number> {
  return (await db.query<{ n: number }>(
    `select count(*)::int n from feed_events e join users u on u.id = e.user_id
      where e.user_id = $1 and e.created_at > u.feed_seen_at and e.created_at > now() - make_interval(days => $2)`,
    [userId, CLASSIC.feed.retentionDays])).rows[0].n;
}

/** Drops entries older than the retention window (run with the scheduled rebuild). */
export async function pruneFeed(tx: Tx) {
  await tx.query("delete from feed_events where created_at < now() - make_interval(days => $1)", [CLASSIC.feed.retentionDays]);
}

// ---------------------------------------------------------------- news

interface NewsRow { id: string; created_at: Date; title: string; body: string }
const newsView = (n: NewsRow, seen: Date) => ({ id: n.id, at: n.created_at, title: n.title, body: n.body, unread: n.created_at > seen });

/** Every post, newest first; reading the list marks them read. */
export async function listNews(db: Db, userId: string) {
  return withTx(db, async (tx) => {
    const seen = (await tx.query<{ news_seen_at: Date }>("select news_seen_at from users where id = $1", [userId])).rows[0].news_seen_at;
    const rows = (await tx.query<NewsRow>("select * from news order by created_at desc, id desc")).rows;
    await tx.query("update users set news_seen_at = now() where id = $1", [userId]);
    return { posts: rows.map((n) => newsView(n, seen)) };
  });
}

export async function markNewsSeen(db: Db, userId: string) {
  await db.query("update users set news_seen_at = now() where id = $1", [userId]);
  return { ok: true };
}

export async function postNews(db: Db, authorId: string, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const text = typeof b.body === "string" ? b.body.trim() : "";
  if (!title || title.length > 120) throw badRequest("A title of 1 to 120 characters is needed.");
  if (!text || text.length > 5000) throw badRequest("A post of 1 to 5000 characters is needed.");
  const n = (await db.query<NewsRow>("insert into news (author_id, title, body) values ($1, $2, $3) returning *", [authorId, title, text])).rows[0];
  return { post: newsView(n, n.created_at) };
}

export async function deleteNews(db: Db, id: string) {
  if (!/^\d{1,18}$/.test(id) || !(await db.query("delete from news where id = $1", [id])).rowCount) throw notFound("That post doesn't exist.");
  return { ok: true };
}

/** What the home page shows above the brutes: the latest post (if any), the number of posts, and Mine's unread count. */
export async function homeSummary(db: Db, userId: string) {
  const seen = (await db.query<{ news_seen_at: Date }>("select news_seen_at from users where id = $1", [userId])).rows[0].news_seen_at;
  const latest = (await db.query<NewsRow>("select * from news order by created_at desc, id desc limit 1")).rows[0];
  const posts = (await db.query<{ n: number }>("select count(*)::int n from news")).rows[0].n;
  return { news: latest ? newsView(latest, seen) : null, newsPosts: posts, feedUnread: await unreadCount(db, userId), bruteLimit: await bruteLimit(db, userId) };
}
