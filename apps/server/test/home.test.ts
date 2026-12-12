import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { slotLimit } from "../src/feed";
import { rebuildRankings } from "../src/rankings";
import { classicDay, RANKS } from "../src/rules";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

let seed = 11000;
async function brute(p: Player, name: string, levelUps = 20) {
  const b = await p.newBrute(name, seed++);
  await h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [b.id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);
  return b;
}
/** Puts the brute one won final away from the next rank, with the rank up waiting. */
const readyToRankUp = (id: string, rank: number) =>
  h.db.query("update brutes set rank = $2, rank_titles = $3, rank_up_pending = true where id = $1", [id, rank, RANKS[rank].divisions! - 1]);
const feed = async (p: Player, tab: "mine" | "everyone") => (await p.call("GET", `/api/feed?tab=${tab}`)).body.entries;

describe("brute slots", () => {
  it("adds one at ranks 4, 8, 12, 16 and 20 on top of the starting count, up to 8", () => {
    expect([slotLimit(3, 0), slotLimit(3, 3), slotLimit(3, 4), slotLimit(3, 11), slotLimit(3, 20), slotLimit(5, 23)]).toEqual([3, 3, 4, 5, 8, 8]);
  });

  it("unlocks a slot the first time a brute reaches rank 4, and keeps it after that brute is deleted", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await brute(p, "Climber");
    expect((await p.call("GET", "/api/auth/me")).body.user.maxBrutes).toBe(5); // the tests' starting count
    await readyToRankUp(b.id, 3);
    expect((await p.call("POST", `/api/brutes/${b.id}/rank-up`)).status).toBe(200);
    expect((await p.call("GET", "/api/auth/me")).body.user.maxBrutes).toBe(6);
    expect((await feed(p, "mine")).map((e: { kind: string }) => e.kind)).toEqual(["new_slot", "rank_up"]);
    await h.db.query("delete from brutes where id = $1", [b.id]);
    expect((await p.call("GET", "/api/brutes")).body.maxBrutes).toBe(6);
  });
});

describe("feed", () => {
  it("puts rank-ups on Mine and Everyone, divisions on Mine only", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const b = await brute(alice, "Climber");
    await readyToRankUp(b.id, 0);
    await alice.call("POST", `/api/brutes/${b.id}/rank-up`);
    await h.db.query("update brutes set rank_up_pending = true where id = $1", [b.id]);
    await alice.call("POST", `/api/brutes/${b.id}/rank-up`); // division II of the new rank
    expect((await feed(alice, "mine")).map((e: { kind: string }) => e.kind)).toEqual(["division", "rank_up"]);
    const everyone = await feed(bob, "everyone");
    expect(everyone.map((e: { kind: string; data: { brute: string; rank: string } }) => [e.kind, e.data.brute, e.data.rank])).toEqual([["rank_up", "Climber", RANKS[1].name]]);
  });

  it("tells the defender about a challenge, with an unread count until Mine is opened", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Attacker");
    const d = await brute(bob, "Defender");
    const r = await alice.call("POST", `/api/brutes/${a.id}/challenges`, { targetId: d.id });
    expect((await bob.call("GET", "/api/home")).body.feedUnread).toBe(1);
    const [e] = await feed(bob, "mine");
    expect([e.kind, e.unread, e.data.attacker, e.data.fightId]).toEqual(["challenge_received", true, "Attacker", r.body.fightId]);
    expect((await bob.call("GET", "/api/home")).body.feedUnread).toBe(0);
  });

  it("announces a new Hall of Fame leader, but not on the first build", async () => {
    const p = await Player.register(h.app, "alice");
    await brute(p, "First", 20);
    const second = await brute(p, "Second", 10);
    await rebuildRankings(h.db);
    expect(await feed(p, "everyone")).toEqual([]);
    await h.db.query("update brutes set level_ups = 30 where id = $1", [second.id]);
    await rebuildRankings(h.db);
    const leads = (await feed(p, "everyone")).filter((e: { kind: string; data: { board: string } }) => e.kind === "hall_of_fame_leader" && e.data.board === "level");
    expect(leads.map((e: { data: { brute: string } }) => e.data.brute)).toEqual(["Second"]);
  });

  it("announces last month's winners once, at the first rebuild after it ends", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await brute(p, "Winner");
    const [y, m] = classicDay().slice(0, 7).split("-").map(Number);
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    // a win last month, and last month's tab as an earlier rebuild left it
    const [o] = (await p.call("POST", `/api/brutes/${b.id}/opponents`)).body.opponents;
    await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId });
    await h.db.query("update fights set result = 'win', created_at = to_date($1, 'YYYY-MM') + interval '10 days'", [prev]);
    await h.db.query("insert into hall_of_fame (board, month, brute_id, value, place, level_ups) values ('wins', $1, $2, 1, 1, 20)", [prev, b.id]);
    await rebuildRankings(h.db);
    await rebuildRankings(h.db);
    const kinds = (await feed(p, "everyone")).map((e: { kind: string }) => e.kind);
    expect(kinds.filter((k: string) => k === "monthly_winner")).toHaveLength(1);
    expect((await feed(p, "mine")).map((e: { kind: string }) => e.kind)).toContain("monthly_placement");
  });
});

describe("news", () => {
  it("lets admins post; players see the latest marked new until they read it", async () => {
    const admin = await Player.register(h.app, "boss");
    await h.db.query("update users set role = 'admin' where username = 'boss'");
    const p = await Player.register(h.app, "alice");
    expect((await p.call("POST", "/api/admin/news", { title: "Hi", body: "Text" })).status).toBe(403);
    expect((await admin.call("POST", "/api/admin/news", { title: "", body: "Text" })).status).toBe(400);
    expect((await admin.call("POST", "/api/admin/news", { title: "Launch", body: "We're open." })).status).toBe(201);
    const home = (await p.call("GET", "/api/home")).body;
    expect([home.news.title, home.news.unread, home.newsPosts]).toEqual(["Launch", true, 1]);
    expect((await p.call("GET", "/api/news")).body.posts).toHaveLength(1);
    expect((await p.call("GET", "/api/home")).body.news.unread).toBe(false);
  });
});

describe("brute picker order", () => {
  it("saves a dragged order and refuses lists that aren't exactly the player's brutes", async () => {
    const p = await Player.register(h.app, "alice");
    const a = await brute(p, "Alpha");
    const b = await brute(p, "Beta");
    const c = await brute(p, "Gamma");
    const names = async () => (await p.call("GET", "/api/brutes")).body.brutes.map((x: { name: string }) => x.name);
    expect(await names()).toEqual(["Alpha", "Beta", "Gamma"]);
    expect((await p.call("PUT", "/api/brutes/order", { ids: [c.id, a.id, b.id] })).status).toBe(200);
    expect(await names()).toEqual(["Gamma", "Alpha", "Beta"]);
    expect((await p.call("PUT", "/api/brutes/order", { ids: [c.id, a.id] })).status).toBe(400);
  });

  it("shows boss and tournament status on each brute", async () => {
    const p = await Player.register(h.app, "alice");
    await brute(p, "Young", 2);
    await brute(p, "Grown", 20);
    const list = (await p.call("GET", "/api/brutes")).body.brutes;
    expect(list.map((x: { bossAttemptLeft: boolean | null; tournamentUnlockLevel: number }) => [x.bossAttemptLeft, x.tournamentUnlockLevel])).toEqual([[null, 10], [true, 10]]);
  });
});
