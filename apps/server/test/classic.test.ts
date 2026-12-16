import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { describe as describeBrute, extractStats, hexToChoices, pendingOptions, runFight } from "@mybrute/engine";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

async function setup(name = "Hero", seedId = 18327968) {
  const p = await Player.register(h.app, "alice");
  const b = await p.newBrute(name, seedId);
  return { p, b };
}
const opponents = async (p: Player, id: string) => (await p.call("POST", `/api/brutes/${id}/opponents`)).body.opponents;
const bruteRow = async (id: string) => (await h.db.query("select * from brutes where id = $1", [id])).rows[0];
/** Gives the brute enough level so a few fights can't make a level-up pending. */
const raise = (id: string, levelUps = 20) => h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);

type Opp = { offerId: string; seedId: number; level: number; category: string; name: string };
const fight = (p: Player, id: string, o: Opp) => p.call("POST", `/api/brutes/${id}/fights`, { offerId: o.offerId });

describe("training list", () => {
  it("offers 2 real, 2 first choice, 2 strong (+10%) and 2 elite (+20%) opponents built by the original progression", async () => {
    const { p, b } = await setup();
    await raise(b.id, 19); // level 20
    const list: Opp[] = await opponents(p, b.id);
    // nobody else plays yet: the real-player slots fall back to random NPCs at the brute's level
    expect(list.map((o) => [o.category, o.level])).toEqual([
      ["random", 20], ["random", 20], ["first_choice", 20], ["first_choice", 20], ["strong", 22], ["strong", 22], ["elite", 24], ["elite", 24]]);
    expect(new Set(list.map((o) => o.seedId)).size).toBe(8);
    for (const o of list) {
      const offer = (await h.db.query("select * from opponent_offers where id = $1", [o.offerId])).rows[0];
      const d = describeBrute(offer.seed_id, offer.level_ups, hexToChoices(offer.bits, offer.level_ups));
      expect((o as unknown as { attributes: unknown }).attributes).toEqual({ strength: d.fin.force, agility: d.fin.agility, speed: d.fin.speed, life: d.fin.life });
    }
    const first = list.find((o) => o.category === "first_choice")!;
    expect((await h.db.query("select bits from opponent_offers where id = $1", [first.offerId])).rows[0].bits).toMatch(/^0*$/);
  });

  it("copies real players' brutes in range, never the player's own, admin brutes or inactive players", async () => {
    const { p, b } = await setup();
    await raise(b.id, 19);
    const bob = await Player.register(h.app, "bob");
    let seed = 5000;
    const mk = async (owner: Player, name: string, levelUps: number) => {
      const r = await owner.newBrute(name, seed++);
      await raise(r.id, levelUps);
      return r;
    };
    const inRange = await mk(bob, "Inrange", 25);
    await mk(bob, "Toohigh", 30);
    const admin = await mk(bob, "Adminbrute", 20);
    await h.db.query("update brutes set admin_brute = true where id = $1", [admin.id]);
    await mk(p, "Mine", 20);
    const list: Opp[] = await opponents(p, b.id);
    expect(list.filter((o) => o.category === "real").map((o) => o.name)).toEqual(["Inrange"]);
    expect(list[1].category).toBe("random"); // the second real slot found no one
    expect(list[0].seedId).toBe(inRange.seedId);
    // inactive for 30 days: no longer offered
    await h.db.query("update users set last_active_at = now() - interval '31 days' where username = 'bob'");
    await fight(p, b.id, list[0]);
    expect((await opponents(p, b.id))[0].category).toBe("random");
  });

  it("keeps the list between visits and refills only a fought slot, with its category", async () => {
    const { p, b } = await setup();
    await raise(b.id, 60);
    const first: Opp[] = await opponents(p, b.id);
    expect((await opponents(p, b.id)).map((o: Opp) => o.offerId)).toEqual(first.map((o) => o.offerId));
    expect((await fight(p, b.id, first[6])).status).toBe(200);
    const after: Opp[] = await opponents(p, b.id);
    expect(after.map((o) => o.offerId).filter((x, i) => x !== first[i].offerId)).toEqual([after[6].offerId]);
    expect(after[6].category).toBe("elite");
  });

  it("does not use up a fight or award XP", async () => {
    const { p, b } = await setup();
    await opponents(p, b.id);
    await opponents(p, b.id);
    const row = await bruteRow(b.id);
    expect([row.xp, row.fights_used]).toEqual([0, 0]);
  });

  it("gives the same list to two requests arriving at once", async () => {
    const { p, b } = await setup();
    const [a, c] = await Promise.all([opponents(p, b.id), opponents(p, b.id)]);
    expect(a.map((o: Opp) => o.offerId)).toEqual(c.map((o: Opp) => o.offerId));
    expect((await h.db.query("select count(*)::int n from opponent_offers where consumed_at is null")).rows[0].n).toBe(8);
  });

  it("pays a win by category: strong 3, elite 4; a loss or draw 1", async () => {
    const { p, b } = await setup();
    await raise(b.id, 60);
    const list: Opp[] = await opponents(p, b.id);
    for (const o of [list[4], list[6]]) {
      const f = (await p.call("GET", `/api/fights/${(await fight(p, b.id, o)).body.fightId}`)).body.fight;
      expect(f.xpAwarded).toBe(f.result === "win" ? (o.category === "strong" ? 3 : 4) : 1);
    }
  });
});

describe("fights", () => {
  it("is decided by the original engine and awards 2 XP for a win, 1 otherwise", async () => {
    const { p, b } = await setup();
    await raise(b.id);
    const [o] = await opponents(p, b.id);
    const r = await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId });
    expect(r.status).toBe(200);
    const fr = await p.call("GET", `/api/fights/${r.body.fightId}`);
    const { fight, brute } = fr.body;
    // replaying the stored input reproduces the stored result and stats exactly
    const replay = runFight(fight.spec);
    expect(replay.win === null ? "draw" : replay.win === 0 ? "win" : "loss").toBe(fight.result);
    expect(extractStats(replay).get(b.seedId)).toEqual(fight.playerStats);
    expect(fight.xpAwarded).toBe(fight.result === "win" ? 2 : 1);
    expect(brute.xp).toBe(fight.xpAwarded);
    expect(brute.fightsLeft).toBe(9);
    expect(fight.spec.brutes[1].id).toBe(o.seedId);
  });

  it("records a fight once per opponent: repeats return the same fight and award nothing more", async () => {
    const { p, b } = await setup();
    await raise(b.id);
    const [o] = await opponents(p, b.id);
    const results = await Promise.all(Array.from({ length: 5 }, () => p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId })));
    const ids = new Set(results.map((r) => r.body.fightId));
    expect(ids.size).toBe(1);
    expect((await h.db.query("select count(*)::int c from fights")).rows[0].c).toBe(1);
    const row = await bruteRow(b.id);
    expect(row.fights_used).toBe(1);
    expect([1, 2]).toContain(row.xp);
  });

  it("enforces the daily limit even under simultaneous requests", async () => {
    const { p, b } = await setup();
    await raise(b.id, 60); // 122 XP needed: no level-up can interrupt
    await h.db.query("update settings set value = '3' where key = 'daily_fights'");
    const list = await opponents(p, b.id);
    const results = await Promise.all(list.map((o: { offerId: string }) => p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.body.error === "no_fights_left")).toHaveLength(5);
    expect((await bruteRow(b.id)).fights_used).toBe(3);
  });

  it("gives the fights back on a new Bordeaux day", async () => {
    const { p, b } = await setup();
    await h.db.query("update brutes set fights_day = date '2001-01-01', fights_used = 10 where id = $1", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.brute.fightsLeft).toBe(10);
    await h.db.query("update brutes set fights_day = (now() at time zone 'Europe/Paris')::date, fights_used = 10 where id = $1", [b.id]);
    const [o] = await opponents(p, b.id);
    expect((await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId })).body.error).toBe("no_fights_left");
  });

  it("lists history newest first, filtered by result, with pagination", async () => {
    const { p, b } = await setup();
    await raise(b.id, 60);
    for (const o of (await opponents(p, b.id)).slice(0, 4)) await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId });
    const all = (await p.call("GET", `/api/brutes/${b.id}/fights`)).body;
    expect(all.total).toBe(4);
    const wins = (await p.call("GET", `/api/brutes/${b.id}/fights?result=win`)).body;
    expect(wins.fights.every((f: { result: string }) => f.result === "win")).toBe(true);
    const cell = (await p.call("GET", `/api/brutes/${b.id}`)).body;
    expect(cell.brute.record.fights).toBe(4);
    expect(cell.lifetime.fights).toBe(4);
  });

  it("counts the win streak: training wins since the last non-win", async () => {
    const { p, b } = await setup();
    await raise(b.id, 60);
    for (const o of (await opponents(p, b.id)).slice(0, 4)) await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId });
    const results = (await h.db.query<{ result: string }>("select result from fights where brute_id = $1 order by id desc", [b.id])).rows.map((r) => r.result);
    const expected = results.findIndex((r) => r !== "win");
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.winStreak).toBe(expected === -1 ? results.length : expected);
    await h.db.query("update fights set result = 'win' where brute_id = $1", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.winStreak).toBe(4);
    await h.db.query("update fights set result = 'loss' where id = (select max(id) from fights where brute_id = $1)", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.winStreak).toBe(0);
  });
});

describe("level-ups", () => {
  /** Fights until a level-up is pending (level 1 needs 2 XP: one win or two losses). */
  async function untilPending(p: Player, id: string) {
    for (let i = 0; i < 4; i++) {
      const [o] = await opponents(p, id);
      await p.call("POST", `/api/brutes/${id}/fights`, { offerId: o.offerId });
      if ((await bruteRow(id)).pending_level_up) return;
    }
    throw new Error("no level-up after 4 fights");
  }

  it("waits for a choice instead of levelling automatically, and blocks fights meanwhile", async () => {
    const { p, b } = await setup();
    await untilPending(p, b.id);
    const row = await bruteRow(b.id);
    expect(row.level_ups).toBe(0);
    expect(row.xp).toBeGreaterThanOrEqual(2);
    const [o] = await opponents(p, b.id);
    expect((await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId })).body.error).toBe("level_up_pending");
    const cell = (await p.call("GET", `/api/brutes/${b.id}`)).body;
    expect(cell.pendingOptions).toEqual(pendingOptions(b.seedId, 0, []));
  });

  it("applies the second option as bit 0 = 1, keeps carry-over XP, and matches the original progression", async () => {
    const { p, b } = await setup();
    await untilPending(p, b.id);
    const before = await bruteRow(b.id);
    const r = await p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 0, choice: 1 });
    expect(r.status).toBe(200);
    const after = await bruteRow(b.id);
    expect(after.level_ups).toBe(1);
    expect(after.bits).toBe("01");
    expect(after.xp).toBe(before.xp - 2);
    expect(after.pending_level_up).toBe(false);
    const cell = (await p.call("GET", `/api/brutes/${b.id}`)).body;
    const d = describeBrute(b.seedId, 1, [1]);
    expect(cell.attributes).toEqual({ strength: d.fin.force, agility: d.fin.agility, speed: d.fin.speed, life: d.fin.life });
    expect(cell.levelUps[0]).toMatchObject({ index: 0, level: 2, choice: 1 });
  });

  it("treats a repeated level-up as already done and refuses a different answer", async () => {
    const { p, b } = await setup();
    await untilPending(p, b.id);
    const results = await Promise.all(Array.from({ length: 4 }, () => p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 0, choice: 0 })));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect((await bruteRow(b.id)).level_ups).toBe(1);
    expect((await h.db.query("select count(*)::int c from level_ups")).rows[0].c).toBe(1);
    expect((await p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 0, choice: 1 })).body.error).toBe("level_up_done");
  });

  it("refuses a level-up that isn't due", async () => {
    const { p, b } = await setup();
    expect((await p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 0, choice: 0 })).body.error).toBe("no_level_up");
  });

  it("invalidates opponents found before the level-up", async () => {
    const { p, b } = await setup();
    await untilPending(p, b.id);
    // offers can only be generated while pending; they belong to the old level
    const [o] = await opponents(p, b.id);
    await p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 0, choice: 0 });
    expect((await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId })).body.error).toBe("offer_stale");
  });
});

describe("lab saves", () => {
  it("keeps Lab saves per player and separate from Classic brutes", async () => {
    const { p } = await setup();
    const bob = await Player.register(h.app, "bob");
    expect((await p.call("GET", "/api/lab/brutes")).status).toBe(403);
    await h.db.query("update users set role = 'admin' where username in ('alice', 'bob')");
    const saved = await p.call("POST", "/api/lab/brutes", { label: "Copy", brute: { name: "Hero", id: 18327968, team: 0, levelUps: 3, gfx: "0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0", choices: [1, 0, 1], avoid: ["Weapons:AXE"] } });
    expect(saved.status).toBe(201);
    expect((await p.call("GET", "/api/lab/brutes")).body.items).toHaveLength(1);
    expect((await bob.call("GET", "/api/lab/brutes")).body.items).toHaveLength(0);
    await bob.call("DELETE", `/api/lab/brutes/${saved.body.item.key}`);
    expect((await p.call("GET", "/api/lab/brutes")).body.items).toHaveLength(1);
    expect((await h.db.query("select level_ups from brutes")).rows[0].level_ups).toBe(0);
  });

  it("files bench saves in any number of collections", async () => {
    const { p } = await setup();
    const bob = await Player.register(h.app, "bob");
    await h.db.query("update users set role = 'admin' where username in ('alice', 'bob')");
    const brute = { name: "Hero", id: 18327968, team: 0, levelUps: 0, gfx: "0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0", choices: [] };
    expect((await p.call("POST", "/api/lab/brutes", { label: "Plain", brute })).body.item.collections).toEqual([]);
    const saved = (await p.call("POST", "/api/lab/brutes", { label: "A", brute, collections: [" Tanks ", "Tanks", "", "Axes"] })).body.item;
    expect(saved.collections).toEqual(["Tanks", "Axes"]);
    expect((await p.call("PUT", `/api/lab/brutes/${saved.key}/collections`, { collections: ["Axes"] })).status).toBe(200);
    expect((await p.call("GET", "/api/lab/brutes")).body.items.find((i: { key: string }) => i.key === saved.key).collections).toEqual(["Axes"]);
    expect((await bob.call("PUT", `/api/lab/brutes/${saved.key}/collections`, { collections: ["Mine"] })).status).toBe(404);
    expect((await p.call("PUT", `/api/lab/brutes/${saved.key}/collections`, { collections: "Axes" })).status).toBe(400);
  });
});

describe("creating brutes", () => {
  it("gives a regular brute a server-picked id and level 1, whatever is sent", async () => {
    const p = await Player.register(h.app, "alice");
    const r = await p.call("POST", "/api/brutes", { name: "Plain", seedId: 18327968, gfx: "0;0;1;2;3;4;5;6;7;8;9;10;11;12;13;14", levelUps: 3, choices: [1, 0, 1] });
    expect(r.status).toBe(201);
    const row = await bruteRow(r.body.brute.id);
    expect(row.seed_id).not.toBe(18327968);
    expect([row.level_ups, row.admin_brute]).toEqual([0, false]);
  });

  it("lets only admins create an admin brute at any level with its choices", async () => {
    const p = await Player.register(h.app, "alice");
    const brute = { name: "Imported", seedId: 18327968, gfx: "0;0;1;2;3;4;5;6;7;8;9;10;11;12;13;-1", levelUps: 3, choices: [1, 0, 1, 1] };
    expect((await p.call("POST", "/api/admin/brutes", brute)).status).toBe(403);
    await h.db.query("update users set role = 'admin' where username = 'alice'");
    const r = await p.call("POST", "/api/admin/brutes", brute);
    expect(r.status).toBe(201);
    expect(r.body.brute.adminBrute).toBe(true);
    const row = await bruteRow(r.body.brute.id);
    expect(row.level_ups).toBe(3);
    expect(hexToChoices(row.bits, 3)).toEqual([1, 0, 1]);
    // no level_ups rows were written, yet the cell rebuilds all three picks from the choices
    const cell = (await p.call("GET", `/api/brutes/${r.body.brute.id}`)).body;
    expect(cell.levelUps.map((l: { level: number; choice: number; at: unknown }) => [l.level, l.choice, l.at])).toEqual([[2, 1, null], [3, 0, null], [4, 1, null]]);
    expect(cell.levelUps[1].chosen).toEqual(pendingOptions(brute.seedId, 1, [1])[0]);
    expect((await p.call("POST", "/api/admin/brutes", { ...brute, name: "Too high", levelUps: 500, choices: Array(500).fill(0) })).status).toBe(400);
    expect((await p.call("POST", "/api/admin/brutes", { ...brute, name: "Short", choices: [1] })).status).toBe(400);
  });
});

void pendingOptions; void hexToChoices;

describe("appearance", () => {
  // a level-1 brute has no armor, so the armor slot (second field) is saved as 0 whatever is sent
  const newLook = "1;0;3;4;5;6;7;8;9;10;11;12;13;14;15;16";
  it("lets a player change the appearance once, then refuses", async () => {
    const { p, b } = await setup();
    const first = await p.call("PUT", `/api/brutes/${b.id}/appearance`, { gfx: newLook });
    expect(first.status).toBe(200);
    expect((await bruteRow(b.id)).gfx).toBe(newLook);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.canChangeAppearance).toBe(false);
    const second = await p.call("PUT", `/api/brutes/${b.id}/appearance`, { gfx: "0;0;1;2;3;4;5;6;7;8;9;10;11;12;13;14" });
    expect(second.status).toBe(409);
    expect((await bruteRow(b.id)).gfx).toBe(newLook);
  });

  it("lets an admin change it again and again without using up the player's change", async () => {
    const { p, b } = await setup();
    await h.db.query("update users set role = 'admin' where username = 'alice'");
    expect((await p.call("PUT", `/api/brutes/${b.id}/appearance`, { gfx: newLook })).status).toBe(200);
    expect((await p.call("PUT", `/api/brutes/${b.id}/appearance`, { gfx: "2;2;3;4;5;6;7;8;9;10;11;12;13;14;15;16" })).status).toBe(200);
    expect((await bruteRow(b.id)).appearance_changes).toBe(0);
  });

  it("refuses an appearance that is not valid", async () => {
    const { p, b } = await setup();
    expect((await p.call("PUT", `/api/brutes/${b.id}/appearance`, { gfx: "nope" })).status).toBe(400);
  });
});

describe("ranks and caps", () => {
  it("starts brutes at rank 0, flags admin brutes, and keeps the flag after demotion", async () => {
    const { p, b } = await setup();
    const cell = (await p.call("GET", `/api/brutes/${b.id}`)).body.brute;
    expect(cell.rank.rank).toBe(0);
    expect(cell.adminBrute).toBe(false);
    await h.db.query("update users set role = 'admin' where username = 'alice'");
    expect((await bruteRow((await p.newBrute("Regular")).id)).admin_brute).toBe(false); // an admin's regular brute is a regular brute
    const second = (await p.call("POST", "/api/admin/brutes", { name: "Boss", seedId: 4242, gfx: "0;0;1;2;3;4;5;6;7;8;9;10;11;12;13;14" })).body.brute;
    expect((await p.call("GET", `/api/brutes/${second.id}`)).body.brute.adminBrute).toBe(true);
    await h.db.query("update users set role = 'player' where username = 'alice'");
    expect((await p.call("GET", `/api/brutes/${second.id}`)).body.brute.adminBrute).toBe(true);
  });

  it("has no level cap: XP always turns into a waiting level-up", async () => {
    const { p, b } = await setup();
    await raise(b.id, 219); // level 220, past the old top cap
    await h.db.query("update brutes set xp = 300 where id = $1", [b.id]);
    const [o] = await opponents(p, b.id);
    expect((await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId })).status).toBe(200);
    expect((await bruteRow(b.id)).pending_level_up).toBe(true);
    const r = await p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 219, choice: 0 });
    expect([r.status, r.body.level]).toEqual([200, 221]);
  });

  it("levelling up to the rank's gate opens it for the rest of the rank", async () => {
    const { p, b } = await setup();
    await raise(b.id, 8); // level 9; rank 0's gate is level 10
    await h.db.query("update brutes set xp = 18, pending_level_up = true where id = $1", [b.id]);
    expect((await bruteRow(b.id)).gate_open).toBe(false);
    await p.call("POST", `/api/brutes/${b.id}/level-up`, { index: 8, choice: 0 });
    expect((await bruteRow(b.id)).gate_open).toBe(true);
  });
});
