import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { describe as describeBrute, runFight } from "@mybrute/engine";
import { bossLevel } from "../src/boss";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

/** A player with one brute at this many level-ups (level = levelUps + 1). */
async function setup(levelUps = 19) {
  const p = await Player.register(h.app, "alice");
  const b = await p.newBrute("Hero", 18327968);
  await h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [b.id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);
  return { p, b };
}
const boss = async (p: Player, id: string) => (await p.call("GET", `/api/brutes/${id}/boss`)).body;
const fight = (p: Player, id: string) => p.call("POST", `/api/brutes/${id}/boss/fight`);
const newDay = (id: string) => h.db.query("update brutes set boss_day = date '2001-01-01' where id = $1", [id]);

describe("boss", () => {
  it("is locked below level 5", async () => {
    const { p, b } = await setup(3);
    expect((await boss(p, b.id)).boss).toBeNull();
    expect((await fight(p, b.id)).body.error).toBe("boss_locked");
  });

  it("is a level +25% boss-pool brute, kept until beaten, with a floor 10% under its base", async () => {
    const { p, b } = await setup(19); // level 20 → boss 25, floor 23
    const first = await boss(p, b.id);
    expect([first.boss.level, first.boss.baseLevel, first.boss.minLevel]).toEqual([25, 25, 23]);
    expect((await boss(p, b.id)).boss.seedId).toBe(first.boss.seedId);
    expect(first.boss.gfx.split(";")[11]).toBe("-1"); // a boss's skin colour is always -1
    // boss pool = strong: never a weapon outside tiers S–C at a level-up
    const d = describeBrute(first.boss.seedId, first.boss.levelUps, first.boss.choices);
    d.levels.forEach((lv, i) => expect(["KEYBOARD", "RACKET", "FAN", "WOOD_CLUB", "NOODLES", "POUSSIN"]).not.toContain((lv.opts[first.boss.choices[i]] as { id?: string }).id));
  });

  it("allows one attempt a day; the fight replays and pays 10 for a win, 1 otherwise", async () => {
    const { p, b } = await setup();
    const r = await fight(p, b.id);
    expect(r.status).toBe(200);
    expect((await fight(p, b.id)).body.error).toBe("no_boss_attempt");
    const { fight: f, brute } = (await p.call("GET", `/api/fights/${r.body.fightId}`)).body;
    const replay = runFight(f.spec);
    expect(replay.win === null ? "draw" : replay.win === 0 ? "win" : "loss").toBe(f.result);
    expect(f.xpAwarded).toBe(f.result === "win" ? 10 : 1);
    expect(brute.xp).toBe(f.xpAwarded);
    expect(brute.fightsLeft).toBe(10); // separate from training
  });

  it("loses 2 levels every 5 straight losses, never under its floor", async () => {
    const { p, b } = await setup(39); // level 40 → boss 50, floor 45
    const before = await boss(p, b.id);
    await h.db.query("update bosses set losses = 4");
    await h.db.query("update brutes set level_ups = 4, bits = '00' where id = $1", [b.id]); // level 5: still unlocked, can't beat a level 50
    for (let i = 0; i < 6; i++) {
      await newDay(b.id);
      expect((await fight(p, b.id)).body.result).not.toBe("win");
    }
    // losses 5 and 10: −2 each
    const after = await boss(p, b.id);
    expect([after.boss.level, after.boss.losses]).toEqual([before.boss.level - 4, 10]);
    expect(after.streak).toBe(0);
    await h.db.query("update bosses set losses = 14, level_ups = min_level_ups");
    await newDay(b.id);
    await fight(p, b.id);
    expect((await boss(p, b.id)).boss.level).toBe(45);
  });

  it("a win makes the next boss 2 levels stronger per boss beaten in a row; a loss resets the streak", async () => {
    expect(bossLevel(20, 0)).toBe(25);
    expect(bossLevel(20, 3)).toBe(31);
    const { p, b } = await setup();
    await boss(p, b.id);
    await h.db.query("update bosses set level_ups = 0"); // a level 1 boss: the brute wins
    expect((await fight(p, b.id)).body.result).toBe("win");
    const next = await boss(p, b.id);
    expect([next.streak, next.boss.level]).toEqual([1, 27]);
  });
});
