import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { rebuildIfDue, rebuildRankings, rebuildSlot } from "../src/rankings";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

const set = (id: string, cols: string) => h.db.query(`update brutes set ${cols} where id = $1`, [id]);
const view = async (p: Player, query = "") => (await p.call("GET", `/api/rankings${query}`));

describe("rebuild schedule", () => {
  it("falls in the latest 00:00 or 12:00 slot, Paris time", () => {
    expect(rebuildSlot(new Date("2026-07-14T09:59:00Z"))).toBe("2026-07-14 00:00"); // 11:59 CEST
    expect(rebuildSlot(new Date("2026-07-14T10:00:00Z"))).toBe("2026-07-14 12:00"); // 12:00 CEST
    expect(rebuildSlot(new Date("2026-01-10T23:30:00Z"))).toBe("2026-01-11 00:00"); // 00:30 CET
  });

  it("rebuilds only when a scheduled time has passed since the last rebuild", async () => {
    expect(await rebuildIfDue(h.db)).toBe(true); // never built
    expect(await rebuildIfDue(h.db)).toBe(false);
    await h.db.query("update ranking_rebuilds set at = at - interval '13 hours'");
    expect(await rebuildIfDue(h.db)).toBe(true); // a missed rebuild
  });
});

describe("the lists", () => {
  it("orders by divisions, then level, then who reached the rank first, and leaves out admin and inactive brutes", async () => {
    const p = await Player.register(h.app, "alice");
    const [a, b, c, d] = [await p.newBrute("Alpha"), await p.newBrute("Bravo"), await p.newBrute("Charlie"), await p.newBrute("Delta")];
    await set(a.id, "rank_titles = 1, level_ups = 10");
    await set(b.id, "rank_titles = 2, level_ups = 5");
    await set(c.id, "rank_titles = 1, level_ups = 10, rank_reached_at = now() - interval '1 day'");
    await set(d.id, "admin_brute = true, rank_titles = 2");
    const bob = await Player.register(h.app, "bob");
    const idle = await bob.newBrute("Idle");
    await set(idle.id, "rank_titles = 2");
    await h.db.query("update users set last_active_at = now() - interval '31 days' where username = 'bob'");
    await rebuildRankings(h.db);
    const r = (await view(p, "?rank=0")).body;
    expect(r.entries.map((e: { name: string; place: number }) => [e.place, e.name])).toEqual([[1, "Bravo"], [2, "Charlie"], [3, "Alpha"]]);
    expect(r.ranks).toHaveLength(24);
    expect(r.ranks[0].brutes).toBe(3);
    expect(r.ranks[12].icon).toBe("ranks/11.png"); // ranks after 11 borrow its icon
    expect(r.rebuiltAt).toBeTruthy();
  });

  it("orders the top rank by legend tier and titles, ignoring level", async () => {
    const p = await Player.register(h.app, "alice");
    const [a, b] = [await p.newBrute("Alpha"), await p.newBrute("Bravo")];
    await set(a.id, "rank = 23, rank_titles = 12, level_ups = 300");
    await set(b.id, "rank = 23, rank_titles = 21, level_ups = 200");
    await rebuildRankings(h.db);
    const r = (await view(p, "?rank=23")).body;
    expect(r.entries.map((e: { name: string; tier: number; division: number }) => [e.name, e.tier, e.division])).toEqual([["Bravo", 2, 1], ["Alpha", 1, 2]]);
  });

  it("shows places moved since the last rebuild, and none for a brute new to the list", async () => {
    const p = await Player.register(h.app, "alice");
    const [a, b] = [await p.newBrute("Alpha"), await p.newBrute("Bravo")];
    await set(a.id, "level_ups = 10");
    await rebuildRankings(h.db);
    await set(b.id, "level_ups = 20");
    const c = await p.newBrute("Charlie");
    await rebuildRankings(h.db);
    const moved = Object.fromEntries((await view(p, "?rank=0")).body.entries.map((e: { name: string; moved: number | null }) => [e.name, e.moved]));
    expect(moved).toEqual({ Bravo: 1, Alpha: -1, Charlie: null });
    expect(c).toBeTruthy();
  });

  it("opens on the viewer's best rank, highlights that brute, and marks their others", async () => {
    const p = await Player.register(h.app, "alice");
    const [a, b] = [await p.newBrute("Alpha"), await p.newBrute("Bravo")];
    await set(a.id, "rank = 3");
    const bob = await Player.register(h.app, "bob");
    await bob.newBrute("Rival");
    await rebuildRankings(h.db);
    const r = (await view(p)).body;
    expect([r.rank.rank, r.highlight]).toEqual([3, a.id]);
    const zero = (await view(p, "?rank=0")).body;
    expect(zero.highlight).toBe(b.id);
    expect(zero.entries.map((e: { name: string; mine: boolean }) => [e.name, e.mine]).sort()).toEqual([["Bravo", true], ["Rival", false]]);
  });

  it("is for signed-in players only, and checks the rank", async () => {
    const p = await Player.register(h.app, "alice");
    expect((await view(p, "?rank=24")).status).toBe(400);
    const res = await h.app.inject({ method: "GET", url: "/api/rankings" });
    expect(res.statusCode).toBe(401);
  });
});

describe("activity and arrival dates", () => {
  it("a training fight marks the owner active; a rank up restarts the arrival date", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await p.newBrute("Alpha");
    await h.db.query("update users set last_active_at = now() - interval '40 days'");
    const [o] = (await p.call("POST", `/api/brutes/${b.id}/opponents`)).body.opponents;
    await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId });
    const active = (await h.db.query("select last_active_at > now() - interval '1 minute' ok from users")).rows[0].ok;
    expect(active).toBe(true);

    await set(b.id, "rank_titles = 1, rank_up_pending = true, rank_reached_at = now() - interval '5 days'");
    await p.call("POST", `/api/brutes/${b.id}/rank-up`); // a division: same rank
    const old = (await h.db.query("select rank_reached_at < now() - interval '4 days' ok from brutes")).rows[0].ok;
    expect(old).toBe(true);
    await set(b.id, "rank_up_pending = true");
    await p.call("POST", `/api/brutes/${b.id}/rank-up`); // last division: rank 1
    const fresh = (await h.db.query("select rank, rank_reached_at > now() - interval '1 minute' ok from brutes")).rows[0];
    expect([fresh.rank, fresh.ok]).toEqual([1, true]);
  });
});
