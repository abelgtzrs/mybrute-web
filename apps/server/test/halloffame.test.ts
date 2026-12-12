import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { describe as describeBrute, hexToChoices } from "@mybrute/engine";
import { rebuildRankings } from "../src/rankings";
import { classicDay } from "../src/rules";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

let seed = 9000;
async function brute(p: Player, name: string, levelUps: number) {
  const b = await p.newBrute(name, seed++);
  await h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [b.id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);
  return b;
}
const hof = async (p: Player, q = "") => (await p.call("GET", `/api/hall-of-fame${q}`)).body;
type E = { place: number; tied: boolean; name: string; value: number; mine: boolean };
const board = (data: { boards: { board: string; entries: E[]; moreTied: number; mine: E | null }[] }, name: string) => data.boards.find((b) => b.board === name)!;

describe("hall of fame", () => {
  it("shares places on ties, lower level then older brute first, and leaves admin brutes out", async () => {
    const p = await Player.register(h.app, "alice");
    await brute(p, "Older", 20);
    await brute(p, "Newer", 20);
    await brute(p, "Top", 30);
    const admin = await brute(p, "Adminbrute", 50);
    await h.db.query("update brutes set admin_brute = true where id = $1", [admin.id]);
    await rebuildRankings(h.db);
    const level = board(await hof(p), "level");
    expect(level.entries.map((e) => [e.place, e.tied, e.name, e.value])).toEqual([[1, false, "Top", 31], [2, true, "Older", 21], [2, true, "Newer", 21]]);
    expect(level.mine!.name).toBe("Top");
  });

  it("shows the top 10 and how many more share the 10th place", async () => {
    const p = await Player.register(h.app, "alice");
    await h.db.query("update users set max_brutes = 20 where username = 'alice'");
    for (let i = 0; i < 12; i++) await brute(p, `Twin${i}`, 20);
    await rebuildRankings(h.db);
    const level = board(await hof(p), "level");
    expect([level.entries.length, level.moreTied]).toEqual([10, 2]);
    const all = await hof(p, "?board=level");
    expect([all.total, all.entries.length, all.pages]).toEqual([12, 12, 1]);
  });

  it("counts wins and the best streak from training and boss fights, monthly too; raw attributes from the engine", async () => {
    const p = await Player.register(h.app, "alice");
    const b = await brute(p, "Fighter", 60);
    const list = (await p.call("POST", `/api/brutes/${b.id}/opponents`)).body.opponents;
    for (const o of list.slice(0, 6)) await p.call("POST", `/api/brutes/${b.id}/fights`, { offerId: o.offerId });
    // a fixed run of results: win win loss win win win → best streak 3
    const ids = (await h.db.query<{ id: string }>("select id from fights order by id")).rows.map((r) => r.id);
    const results = ["win", "win", "loss", "win", "win", "win"];
    for (const [i, id] of ids.entries()) await h.db.query("update fights set result = $2 where id = $1", [id, results[i]]);
    await rebuildRankings(h.db);
    const data = await hof(p);
    expect(board(data, "wins").entries[0].value).toBe(5);
    expect(board(data, "best_win_streak").entries[0].value).toBe(3);
    expect(board(data, "win_rate").entries).toEqual([]); // under 100 fights
    const month = classicDay().slice(0, 7);
    expect(data.months).toContain(month);
    expect(board(await hof(p, `?month=${month}`), "wins").entries[0].value).toBe(5);
    const row = (await h.db.query("select seed_id, level_ups, bits from brutes where id = $1", [b.id])).rows[0];
    const fin = describeBrute(row.seed_id, row.level_ups, hexToChoices(row.bits, row.level_ups)).fin;
    expect([board(data, "hp").entries[0].value, board(data, "strength").entries[0].value]).toEqual([fin.life, fin.force]);
  });

  it("counts a defence for single-fight records but not for career totals", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Attacker", 20);
    const d = await brute(bob, "Defender", 20);
    await alice.call("POST", `/api/brutes/${a.id}/challenges`, { targetId: d.id });
    const f = (await h.db.query("select player_stats, opponent_stats from fights")).rows[0];
    await rebuildRankings(h.db);
    const data = await hof(bob);
    const hit = board(data, "hardest_hit").entries.find((e) => e.name === "Defender");
    if (f.opponent_stats.highestHit > 0) expect(hit!.value).toBe(f.opponent_stats.highestHit);
    expect(board(data, "damage_dealt").entries).toEqual([]); // challenges aren't career fights
  });

  it("needs a login and a known board", async () => {
    const p = await Player.register(h.app, "alice");
    expect((await p.call("GET", "/api/hall-of-fame?board=nope")).status).toBe(400);
    expect((await p.call("GET", "/api/hall-of-fame?board=level&month=2026-12")).status).toBe(400);
    await p.call("POST", "/api/auth/logout");
    expect((await p.call("GET", "/api/hall-of-fame")).status).toBe(401);
  });
});
