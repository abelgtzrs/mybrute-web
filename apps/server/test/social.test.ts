import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTx } from "../src/db";
import { boardCredit } from "../src/social";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

let seed = 7000;
async function brute(p: Player, name: string, levelUps: number) {
  const b = await p.newBrute(name, seed++);
  await h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [b.id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);
  return b;
}
const challenge = (p: Player, from: string, to: string) => p.call("POST", `/api/brutes/${from}/challenges`, { targetId: to });
const profile = async (p: Player, id: string) => (await p.call("GET", `/api/profiles/${id}`)).body;

describe("challenges", () => {
  it("fights another player's brute for no XP, without using a training fight, and both histories show it", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Attacker", 20);
    const d = await brute(bob, "Defender", 20);
    const r = await challenge(alice, a.id, d.id);
    expect(r.status).toBe(200);
    const mine = (await alice.call("GET", `/api/brutes/${a.id}`)).body.brute;
    expect([mine.xp, mine.fightsLeft]).toEqual([0, 10]);
    const [attack] = (await alice.call("GET", `/api/brutes/${a.id}/fights`)).body.fights;
    const [defence] = (await bob.call("GET", `/api/brutes/${d.id}/fights`)).body.fights;
    expect([attack.kind, attack.defence, attack.opponent.name]).toEqual(["challenge", false, "Defender"]);
    expect([defence.kind, defence.defence, defence.opponent.name, defence.xpAwarded]).toEqual(["challenge", true, "Attacker", 0]);
    const flip = { win: "loss", loss: "win", draw: "draw" } as Record<string, string>;
    expect(defence.result).toBe(flip[attack.result]);
    // the defender's owner can open the fight, seen from its side
    const view = (await bob.call("GET", `/api/fights/${r.body.fightId}`)).body;
    expect([view.fight.defence, view.fight.player.name, view.fight.result, view.brute.id]).toEqual([true, "Defender", defence.result, d.id]);
  });

  it("never targets your own or admin brutes, and waits for a pending level-up", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Attacker", 20);
    const own = await brute(alice, "Mine", 20);
    const admin = await brute(bob, "Adminbrute", 20);
    await h.db.query("update brutes set admin_brute = true where id = $1", [admin.id]);
    expect((await challenge(alice, a.id, own.id)).body.error).toBe("own_brute");
    expect((await challenge(alice, a.id, admin.id)).body.error).toBe("admin_brute");
    const d = await brute(bob, "Defender", 20);
    await h.db.query("update brutes set pending_level_up = true where id = $1", [a.id]);
    expect((await challenge(alice, a.id, d.id)).body.error).toBe("level_up_pending");
  });

  it("allows 3 a day per account and one per target, even when sent at once", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Attacker", 20);
    const a2 = await brute(alice, "Second", 20);
    const targets = await Promise.all(["One", "Two", "Three", "Four"].map((n) => brute(bob, n, 20)));
    expect((await challenge(alice, a.id, targets[0].id)).status).toBe(200);
    expect((await challenge(alice, a.id, targets[0].id)).body.error).toBe("already_challenged");
    const rest = await Promise.all(targets.slice(1).map((t) => challenge(alice, a2.id, t.id)));
    expect(rest.filter((r) => r.status === 200)).toHaveLength(2);
    expect(rest.filter((r) => r.body.error === "no_challenges_left")).toHaveLength(1);
    expect((await profile(alice, targets[0].id)).challenge.left).toBe(0);
  });

  it("counts for the board only against an account with a level 10 brute, at most 10 levels below, once per account a day", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const winner = await brute(alice, "Winner", 60); // level 61
    const loser = await brute(bob, "Loser", 50);      // level 51: 10 below
    const other = await brute(bob, "Other", 0);       // level 1
    const row = async (id: string) => (await h.db.query("select * from brutes where id = $1", [id])).rows[0];
    const credit = async (w: string, l: string) => withTx(h.db, async (tx) => boardCredit(tx, await row(w), await row(l)));
    expect(await credit(winner.id, loser.id)).toBe(true);
    expect(await credit(winner.id, other.id)).toBe(false); // 60 levels below
    await h.db.query("update brutes set level_ups = 49 where id = $1", [loser.id]); // level 50: 11 below
    expect(await credit(winner.id, loser.id)).toBe(false);
    // the loser's account needs a level 10 brute
    await h.db.query("update brutes set level_ups = 8 where owner_id = (select id from users where username = 'bob')");
    await h.db.query("update brutes set level_ups = 8 where id = $1", [winner.id]); // level 9 winner vs level 9 losers
    expect(await credit(winner.id, loser.id)).toBe(false);
    await h.db.query("update brutes set level_ups = 9 where id = $1", [other.id]); // bob now has a level 10 brute
    expect(await credit(winner.id, loser.id)).toBe(true);
    // once per opposing account a day: a credited challenge against bob's account today blocks the next
    const r = await challenge(alice, winner.id, other.id);
    await h.db.query("update fights set result = 'win', board_brute_id = $2 where id = $1", [r.body.fightId, winner.id]);
    expect(await credit(winner.id, loser.id)).toBe(false);
  });
});

describe("profiles", () => {
  it("shows any brute with its record, challenges, rewinds and recent fights", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Attacker", 20);
    const d = await brute(bob, "Defender", 20);
    await challenge(alice, a.id, d.id);
    const p = await profile(alice, d.id);
    expect([p.brute.name, p.brute.level, p.brute.mine, p.brute.rewinds]).toEqual(["Defender", 21, false, 0]);
    expect(p.brute.challenges.wins + p.brute.challenges.losses + p.brute.challenges.draws).toBe(1);
    expect(p.recentFights).toHaveLength(1);
    expect(p.challenge.brutes.map((b: { name: string; done: boolean }) => [b.name, b.done])).toEqual([["Attacker", true]]);
    expect((await profile(bob, d.id)).challenge.blocked).toBe("own");
    expect((await alice.call("GET", "/api/profiles/999999")).status).toBe(404);
  });

  it("shows a real training opponent's owner the fight as a defence", async () => {
    const alice = await Player.register(h.app, "alice");
    const bob = await Player.register(h.app, "bob");
    const a = await brute(alice, "Trainee", 19);
    const d = await brute(bob, "Sparring", 21);
    const [o] = (await alice.call("POST", `/api/brutes/${a.id}/opponents`)).body.opponents;
    expect(o.category).toBe("real");
    await alice.call("POST", `/api/brutes/${a.id}/fights`, { offerId: o.offerId });
    const [f] = (await bob.call("GET", `/api/brutes/${d.id}/fights`)).body.fights;
    expect([f.kind, f.defence, f.opponent.name, f.xpAwarded]).toEqual(["training", true, "Trainee", 0]);
  });
});
