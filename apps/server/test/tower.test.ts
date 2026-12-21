import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { rebuildRankings } from "../src/rankings";
import { floorFight, floorLevel, standings, towerWeek } from "../src/tower";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

let seed = 12000;
async function brute(p: Player, name: string, levelUps = 20) {
  const b = await p.newBrute(name, seed++);
  await h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [b.id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);
  return b;
}
const snap = (seedId: number) => ({ seedId, name: "S", gfx: "", levelUps: 20, bits: "00".repeat(3) });

describe("tower rules", () => {
  it("weeks start on Monday, Paris time", () => {
    expect(towerWeek(new Date("2026-12-13T22:30:00Z"))).toBe("2026-12-07"); // Sunday 23:30 in Paris
    expect(towerWeek(new Date("2026-12-13T23:30:00Z"))).toBe("2026-12-14"); // Monday 00:30 in Paris
  });

  it("starts at the rank's entry level and adds 4% of it per floor, at least 1", () => {
    expect([floorLevel(23, 1), floorLevel(23, 2), floorLevel(23, 11)]).toEqual([200, 208, 280]);
    expect(floorLevel(0, 2) - floorLevel(0, 1)).toBe(1);
  });

  it("gives everyone on the same try the same floors", () => {
    const a = floorFight("2026-12-07", 5, 1, 3, snap(101));
    const b = floorFight("2026-12-07", 5, 1, 3, snap(202));
    expect(b.spec.brutes[1]).toEqual(a.spec.brutes[1]);
    expect(b.spec.seed).toBe(a.spec.seed);
    expect(floorFight("2026-12-07", 5, 2, 3, snap(101)).spec.seed).not.toBe(a.spec.seed);
    expect(floorFight("2026-12-07", 5, 1, 3, snap(101))).toEqual(a); // rebuilt identically when watched
  });

  it("ranks by best level, then fewest tries to reach it, then total floors; full ties share a place", () => {
    const t = (bruteId: string, tryNo: number, floors: number, bestLevel: number) => ({ bruteId, name: bruteId, ownerId: "1", tryNo, floors, bestLevel });
    const s = standings(0, [
      t("1", 1, 5, 50), t("2", 2, 5, 50), t("2", 1, 2, 20), t("3", 1, 5, 50), t("4", 1, 9, 90), t("5", 1, 0, 0),
    ]);
    expect(s.map((x) => [x.bruteId, x.place])).toEqual([["4", 1], ["1", 2], ["3", 2], ["2", 4]]);
  });
});

describe("climbing", () => {
  it("allows 3 tries a week, on the rank held at the first try", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await brute(p, "Climber");
    const first = await p.call("POST", `/api/brutes/${b.id}/tower`);
    expect(first.status).toBe(201);
    expect(first.body.try.rank).toBe(0);
    await h.db.query("update brutes set rank = 2 where id = $1", [b.id]);
    expect((await p.call("POST", `/api/brutes/${b.id}/tower`)).body.try.rank).toBe(0);
    expect((await p.call("POST", `/api/brutes/${b.id}/tower`)).status).toBe(201);
    const fourth = await p.call("POST", `/api/brutes/${b.id}/tower`);
    expect([fourth.status, fourth.body.error]).toEqual([409, "no_tries_left"]);
  });

  it("opens at level 10", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await brute(p, "Small", 5);
    const r = await p.call("POST", `/api/brutes/${b.id}/tower`);
    expect([r.status, r.body.error]).toEqual([409, "tower_locked"]);
  });

  it("hides a try's result until its floors are watched in order, or skipped", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await brute(p, "Climber");
    const t = (await p.call("POST", `/api/brutes/${b.id}/tower`)).body.try;
    expect([t.done, t.floors]).toEqual([false, null]);
    expect((await p.call("GET", "/api/tower?rank=0")).body.standings).toEqual([]);
    if (t.fought > 1) expect((await p.call("POST", `/api/tower/tries/${t.id}/floors/2`)).status).toBe(409);
    const f1 = (await p.call("POST", `/api/tower/tries/${t.id}/floors/1`)).body;
    expect([f1.floor, f1.level, f1.try.shown]).toEqual([1, floorLevel(0, 1), 1]);
    const done = (await p.call("POST", `/api/tower/tries/${t.id}/skip`)).body.try;
    expect(done.done).toBe(true);
    const tower = (await p.call("GET", "/api/tower?rank=0")).body;
    if (done.floors > 0) expect(tower.standings.map((s: { name: string; mine: boolean }) => [s.name, s.mine])).toEqual([["Climber", true]]);
    // another player can't watch it
    const bob = await Player.register(h.app, "bob");
    expect((await bob.call("GET", `/api/tower/tries/${t.id}`)).status).toBe(404);
  });

  it("gives medals when the week closes, ties sharing one", async () => {
    const p = await Player.register(h.app, "alice");
    const [a, b, c, d] = [await brute(p, "Aa"), await brute(p, "Bb"), await brute(p, "Cc"), await brute(p, "Dd")];
    const ins = (id: string, floors: number, level: number) => h.db.query(
      `insert into tower_tries (brute_id, week, rank, try_no, snapshot, floors, fought, best_level) values ($1, '2026-01-05', 0, 1, '{}', $2, $2 + 1, $3)`, [id, floors, level]);
    await ins(a.id, 9, 9); await ins(b.id, 7, 7); await ins(c.id, 7, 7); await ins(d.id, 3, 3);
    await rebuildRankings(h.db);
    await rebuildRankings(h.db); // a week closes once
    const medals = (await h.db.query("select b.name, m.medal from tower_medals m join brutes b on b.id = m.brute_id order by m.medal, b.name")).rows;
    expect(medals.map((m) => [m.name, m.medal])).toEqual([["Aa", 1], ["Bb", 2], ["Cc", 2]]);
    const profile = (await p.call("GET", `/api/profiles/${a.id}`)).body.tower;
    expect([profile.medals.gold, profile.best[0].best]).toEqual([1, 9]);
    const hof = (await p.call("GET", "/api/hall-of-fame?board=tower_medals")).body;
    expect(hof.entries.length).toBe(3);
  });
});
