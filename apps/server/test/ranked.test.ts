import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bitsToHex, hexToChoices, type Choice } from "@mybrute/engine";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

const raise = (id: string, levelUps: number) => h.db.query("update brutes set level_ups = $2, bits = $3 where id = $1", [id, levelUps, "00".repeat(Math.ceil(levelUps / 8))]);
const TOURNAMENT_LEVEL_UPS = 9; // level 10: tournaments open there

/** A player with one brute at level 10, so it can enter tournaments. */
async function setup(name = "Hero", seedId = 18327968) {
  const p = await Player.register(h.app, "alice");
  const b = await p.newBrute(name, seedId);
  await raise(b.id, TOURNAMENT_LEVEL_UPS);
  return { p, b };
}
const bruteRow = async (id: string) => (await h.db.query("select * from brutes where id = $1", [id])).rows[0];
/** A level-10 brute in rank 22 (NPCs level 192–200, gate open): it loses its first round. */
const sureLoser = (id: string) => h.db.query("update brutes set rank = 22, gate_open = true where id = $1", [id]);
const enter = (p: Player, id: string) => p.call("POST", `/api/brutes/${id}/tournament`);
const open = (p: Player, id: string, tid: string, body: unknown = {}) => p.call("POST", `/api/brutes/${id}/tournaments/${tid}/open`, body);
const list = async (p: Player, id: string) => (await p.call("GET", `/api/brutes/${id}/tournaments`)).body;
const tournamentFights = async () => Number((await h.db.query("select count(*) c from fights where tournament_id is not null")).rows[0].c);
const SURE_WIN = 499; // a level-500 brute against level 10–200 NPCs

describe("to-do status in the brute list", () => {
  it("shows whether today's tournament is entered and how many rounds are left to open", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN); // a sure champion: 4 rounds in a 16 bracket
    const mine = async () => (await p.call("GET", "/api/brutes")).body.brutes[0];
    expect(await mine()).toMatchObject({ enteredToday: false, roundsToOpen: 0 });

    const t = (await enter(p, b.id)).body.tournament;
    expect(await mine()).toMatchObject({ enteredToday: true, roundsToOpen: 4 });
    await open(p, b.id, t.id, { round: 1 });
    expect(await mine()).toMatchObject({ roundsToOpen: 3 });
    await open(p, b.id, t.id, { all: true });
    expect(await mine()).toMatchObject({ enteredToday: true, roundsToOpen: 0 });
  });
});

describe("entering", () => {
  it("enters once a day and refuses a second entry without opening anything", async () => {
    const { p, b } = await setup();
    const first = await enter(p, b.id);
    expect(first.status).toBe(200);
    expect(first.body.tournament.roundsOpened).toBe(0);
    expect(first.body.tournament.rounds).toEqual([]);

    const second = await enter(p, b.id);
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("already_entered");
    expect(await tournamentFights()).toBe(0);
    const view = await p.call("GET", `/api/brutes/${b.id}/tournaments/${first.body.tournament.id}`);
    expect(view.body.tournament.roundsOpened).toBe(0);

    // two requests at once: exactly one gets in
    const other = await p.newBrute("Other");
    await raise(other.id, TOURNAMENT_LEVEL_UPS);
    const both = await Promise.all([enter(p, other.id), enter(p, other.id)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("opens at level 10, and only once the rank's gate is reached", async () => {
    const { p, b } = await setup();
    await raise(b.id, 8); // level 9
    expect((await enter(p, b.id)).body.error).toBe("tournament_locked");
    await raise(b.id, 60); // level 61
    await h.db.query("update brutes set rank = 7 where id = $1", [b.id]); // Haemogoblin: gate 66
    const closed = await enter(p, b.id);
    expect([closed.status, closed.body.error, closed.body.message]).toEqual([409, "gate_closed", "Reach level 66 to enter Haemogoblin tournaments."]);
    await raise(b.id, 65); // level 66
    expect((await enter(p, b.id)).status).toBe(200);
    expect((await bruteRow(b.id)).gate_open).toBe(true);
  });

  it("refuses entry while a level-up is waiting", async () => {
    const { p, b } = await setup();
    await h.db.query("update brutes set pending_level_up = true where id = $1", [b.id]);
    const r = await enter(p, b.id);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("level_up_pending");
  });

  it("opening a past day's unopened tournament happens before a new entry", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const old = (await enter(p, b.id)).body.tournament;
    await h.db.query("update classic_tournaments set day = day - 1 where id = $1", [old.id]);

    // entering opens (and pays) yesterday's rounds first; that win leaves a rank up waiting, so this entry is refused
    expect((await enter(p, b.id)).body.error).toBe("rank_up_pending");
    const oldRow = (await h.db.query("select rounds_opened from classic_tournaments where id = $1", [old.id])).rows[0];
    expect(oldRow.rounds_opened).toBe(4);
    expect(await tournamentFights()).toBe(4);
    const row = await bruteRow(b.id);
    expect([row.xp, row.rank_titles, row.rank_up_pending]).toEqual([3 * 2 + 10, 0, true]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.rankUpTournamentId).toBe(old.id);
    expect((await p.call("POST", `/api/brutes/${b.id}/rank-up`)).status).toBe(200);
    const fresh = await enter(p, b.id);
    expect(fresh.status).toBe(200);
    // the new tournament uses the division the rank up gave (division II still has 16 brutes)
    expect(fresh.body.tournament.size).toBe(16);
    expect(fresh.body.tournament.roundsOpened).toBe(0);
  });
});

describe("hiding and opening", () => {
  it("hides results until rounds are opened", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const r = await enter(p, b.id);
    const t = r.body.tournament;
    expect(t.rounds).toEqual([]);
    expect(t.champion).toBeNull();
    expect(t.finished).toBe(false);
    expect(t.totalRounds).toBe(4);
    expect(t.next.opponent.name).toBeTruthy();
    expect((await list(p, b.id)).items[0].placing).toBeNull();

    const stored = (await h.db.query("select rounds from classic_tournaments where id = $1", [t.id])).rows[0].rounds;
    expect(t.next.opponent.name).toBe(stored[0].opponent.name);
    // no fight internals anywhere in the enter, GET or list responses, and no winners before anything is opened
    const noInternals = (value: unknown) => {
      const keys: string[] = [];
      JSON.stringify(value, (k, v) => { keys.push(k); return v; });
      expect(keys.filter((k) => ["spec", "events", "bits", "seed"].includes(k))).toEqual([]);
    };
    noInternals(r.body);
    noInternals((await p.call("GET", `/api/brutes/${b.id}/tournaments/${t.id}`)).body);
    noInternals(await list(p, b.id));
    expect(t.bracket.winners).toEqual([]);
  });

  it("opens rounds in order and pays each once", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.todayTournamentId).toBeNull();
    const t = (await enter(p, b.id)).body.tournament;
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.todayTournamentId).toBe(t.id);

    const one = await open(p, b.id, t.id);
    expect(one.status).toBe(200);
    expect(one.body.fightIds).toHaveLength(1);
    expect((await bruteRow(b.id)).xp).toBe(2);
    const fight = (await h.db.query("select * from fights where id = $1", [one.body.fightIds[0]])).rows[0];
    expect([fight.tournament_round, fight.offer_id, fight.xp_awarded, fight.xp_after]).toEqual([1, null, 2, 2]);
    expect(one.body.tournament.rounds).toHaveLength(1);
    expect(one.body.tournament.rounds[0]).toMatchObject({ round: 1, fightId: one.body.fightIds[0], result: "win" });

    const rest = await open(p, b.id, t.id, { all: true });
    expect(rest.body.fightIds).toHaveLength(3);
    expect(rest.body.tournament).toMatchObject({ finished: true, champion: true, roundsOpened: 4, next: null });
    const row = await bruteRow(b.id);
    // three rounds at 2 XP, then the final pays the 10 XP title instead of its 2
    expect([row.xp, row.rank_titles, row.rank_up_pending]).toEqual([16, 0, true]);
    expect((await list(p, b.id)).items[0].placing).toBe("Champion");
    expect(rest.body.tournament.placing).toBe("Champion"); // the view and the list share one wording

    const again = await open(p, b.id, t.id, { all: true });
    expect(again.status).toBe(200);
    expect(again.body.fightIds).toEqual([]);
    expect((await bruteRow(b.id)).xp).toBe(16);
    expect(await tournamentFights()).toBe(4);
  });

  it("two concurrent opens pay once", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const t = (await enter(p, b.id)).body.tournament;
    const both = await Promise.all([open(p, b.id, t.id, { all: true }), open(p, b.id, t.id, { all: true })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both.map((r) => r.body.fightIds.length).sort()).toEqual([0, 4]);
    expect((await bruteRow(b.id)).xp).toBe(16);
    expect(await tournamentFights()).toBe(4);
  });

  it("opening by round number is idempotent and in order", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const t = (await enter(p, b.id)).body.tournament;
    const both = await Promise.all([open(p, b.id, t.id, { round: 1 }), open(p, b.id, t.id, { round: 1 })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both[0].body.fightIds).toHaveLength(1);
    expect(both[1].body.fightIds).toEqual(both[0].body.fightIds);
    expect((await bruteRow(b.id)).xp).toBe(2);
    expect(await tournamentFights()).toBe(1);
    expect(both[0].body.tournament.roundsOpened).toBe(1);

    const later = await open(p, b.id, t.id, { round: 1 });
    expect(later.body.fightIds).toEqual(both[0].body.fightIds);
    const skip = await open(p, b.id, t.id, { round: 3 });
    expect([skip.status, skip.body.error]).toEqual([409, "round_out_of_order"]);
    expect((await open(p, b.id, t.id, { round: 0 })).status).toBe(400);
  });

  it("opening works while a level-up is waiting", async () => {
    const { p, b } = await setup();
    const t = (await enter(p, b.id)).body.tournament;
    await h.db.query("update brutes set pending_level_up = true where id = $1", [b.id]);
    expect((await open(p, b.id, t.id)).status).toBe(200);
  });

  it("fights use the snapshot taken at entry", async () => {
    const { p, b } = await setup();
    await raise(b.id, 30);
    const t = (await enter(p, b.id)).body.tournament;
    await raise(b.id, 60);
    await open(p, b.id, t.id, { all: true });
    const fights = (await h.db.query("select spec, level_ups from fights where tournament_id = $1", [t.id])).rows;
    expect(fights.length).toBeGreaterThan(0);
    for (const f of fights) expect([f.spec.brutes[0].levelUps, f.level_ups]).toEqual([30, 30]);
  });
});

describe("rewards", () => {
  it("a won final waits for Rank up; it moves up one division", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const t = (await enter(p, b.id)).body.tournament;
    await open(p, b.id, t.id, { all: true });
    let row = await bruteRow(b.id);
    expect([row.rank, row.rank_titles, row.rank_up_pending]).toEqual([0, 0, true]);
    const cell = (await p.call("GET", `/api/brutes/${b.id}`)).body;
    expect(cell.rankUpTournamentId).toBe(t.id);
    expect(cell.brute.rank.next).toMatchObject({ name: "Padawan", division: 1 });
    // no tournament until the rank up is accepted
    await h.db.query("update classic_tournaments set day = day - 1 where id = $1", [t.id]);
    expect((await enter(p, b.id)).body.error).toBe("rank_up_pending");
    const r = await p.call("POST", `/api/brutes/${b.id}/rank-up`);
    expect(r.body.rank).toMatchObject({ name: "Padawan", division: 1 });
    expect((await bruteRow(b.id)).capsule_charges).toBe(0); // a division up earns no charge
    row = await bruteRow(b.id);
    expect([row.rank, row.rank_titles, row.rank_up_pending]).toEqual([0, 1, false]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.rankUpTournamentId).toBeNull();
    expect((await p.call("POST", `/api/brutes/${b.id}/rank-up`)).body.error).toBe("no_rank_up");
  });

  it("Rank up from the last division moves to the next rank's division I and earns a capsule charge", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    await h.db.query("update brutes set rank_titles = 2 where id = $1", [b.id]);
    const t = (await enter(p, b.id)).body.tournament;
    expect([t.size, t.totalRounds]).toEqual([32, 5]);
    await open(p, b.id, t.id, { all: true });
    expect((await bruteRow(b.id)).xp).toBe(4 * 2 + 10);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.brute.rank.next).toMatchObject({ name: "Finger Flicker", division: 0 });
    const r = await p.call("POST", `/api/brutes/${b.id}/rank-up`);
    expect(r.body.rank).toMatchObject({ rank: 1, name: "Finger Flicker", division: 0 });
    const row = await bruteRow(b.id);
    expect([row.rank, row.rank_titles, row.rank_up_pending, row.capsule_charges, row.gate_open]).toEqual([1, 0, false, 1, true]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.brute.rank.bracketSize).toBe(16);
  });

  it("a rank up below the new rank's gate leaves it closed", async () => {
    const { p, b } = await setup();
    await h.db.query("update brutes set rank_titles = 2, rank_up_pending = true where id = $1", [b.id]); // level 10, Finger Flicker gate 15
    await p.call("POST", `/api/brutes/${b.id}/rank-up`);
    expect((await enter(p, b.id)).body.error).toBe("gate_closed");
  });

  it("the top rank counts titles forever; every 10th is a legend tier and a charge, up to 5 charges", async () => {
    const { p, b } = await setup();
    await h.db.query("update brutes set rank = 23, rank_titles = 9, rank_up_pending = true, capsule_charges = 4 where id = $1", [b.id]);
    const r = await p.call("POST", `/api/brutes/${b.id}/rank-up`);
    expect(r.body.rank).toMatchObject({ rank: 23, tier: 1, division: 0, bracketSize: 16 });
    expect([(await bruteRow(b.id)).rank_titles, (await bruteRow(b.id)).capsule_charges]).toEqual([10, 5]);
    await h.db.query("update brutes set rank_titles = 19, rank_up_pending = true where id = $1", [b.id]);
    await p.call("POST", `/api/brutes/${b.id}/rank-up`);
    expect((await bruteRow(b.id)).capsule_charges).toBe(5);
  });

  it("a knocked-out brute keeps XP for its wins and gains no title", async () => {
    const { p, b } = await setup();
    await sureLoser(b.id);
    const t = (await enter(p, b.id)).body.tournament;
    const r = await open(p, b.id, t.id, { all: true });
    expect(r.body.tournament).toMatchObject({ finished: true, champion: false, roundsOpened: 1 });
    expect(r.body.tournament.rounds[0].result).toBe("loss");
    const row = await bruteRow(b.id);
    expect([row.xp, row.rank_titles]).toEqual([0, 0]);
    expect((await list(p, b.id)).items[0].placing).toBe("Round of 16");
  });
});

describe("the bracket", () => {
  it("reveals the bracket round by round", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const t = (await enter(p, b.id)).body.tournament;
    expect(t.bracket.entrants.length).toBe(16);
    expect(t.bracket.entrants.filter((e: { isBrute: boolean }) => e.isBrute).length).toBe(1);
    expect(t.bracket.winners).toEqual([]);
    const one = (await open(p, b.id, t.id)).body.tournament;
    expect(one.bracket.winners.length).toBe(1);
    expect(one.bracket.winners[0].length).toBe(8);
    const done = (await open(p, b.id, t.id, { all: true })).body.tournament;
    const slot = done.bracket.entrants.findIndex((e: { isBrute: boolean }) => e.isBrute);
    expect(done.bracket.winners.length).toBe(4);
    expect(done.bracket.winners[3][0]).toBe(slot);
  });

  it("a knocked-out brute reveals the rest of the bracket", async () => {
    const { p, b } = await setup();
    await sureLoser(b.id);
    const t = (await enter(p, b.id)).body.tournament;
    const r = (await open(p, b.id, t.id)).body.tournament;
    expect(r.finished).toBe(true);
    expect(r.bracket.winners.length).toBe(4);
  });

  it("old tournaments without bracket data still load", async () => {
    const { p, b } = await setup();
    const t = (await enter(p, b.id)).body.tournament;
    await h.db.query("update classic_tournaments set entrants = null, brute_slot = null, winners = null where id = $1", [t.id]);
    const r = await p.call("GET", `/api/brutes/${b.id}/tournaments/${t.id}`);
    expect(r.status).toBe(200);
    expect(r.body.tournament.bracket).toBeNull();
  });
});

describe("privacy", () => {
  it("other players see 404", async () => {
    const { p, b } = await setup();
    const t = (await enter(p, b.id)).body.tournament;
    const fightId = (await open(p, b.id, t.id)).body.fightIds[0];
    const bob = await Player.register(h.app, "bob");
    expect((await bob.call("GET", `/api/brutes/${b.id}/tournaments/${t.id}`)).status).toBe(404);
    expect((await open(bob, b.id, t.id)).status).toBe(404);
    expect((await bob.call("GET", `/api/brutes/${b.id}/tournaments`)).status).toBe(404);
    expect((await bob.call("GET", `/api/fights/${fightId}`)).status).toBe(404);
  });
});

describe("training-only records", () => {
  it("keeps tournament fights out of records, lifetime and fight history, and labels them on the fight page", async () => {
    const { p, b } = await setup();
    await raise(b.id, SURE_WIN);
    const admin = await Player.register(h.app, "root");
    await h.db.query("update users set role = 'admin' where username = 'root'");
    const adminFights = async () => (await admin.call("GET", "/api/admin/overview")).body.counts.fights;
    const cell = async () => (await p.call("GET", `/api/brutes/${b.id}`)).body;
    const history = async () => (await p.call("GET", `/api/brutes/${b.id}/fights`)).body;
    const before = { record: (await cell()).brute.record.fights, lifetime: (await cell()).lifetime.fights, total: (await history()).total, admin: await adminFights() };

    const t = (await enter(p, b.id)).body.tournament;
    const fightId = (await open(p, b.id, t.id, { all: true })).body.fightIds[0];

    const after = await cell();
    expect([after.brute.record.fights, after.lifetime.fights, (await history()).total]).toEqual([before.record, before.lifetime, before.total]);
    expect(after.recentFights ?? []).toHaveLength(0);
    expect(await adminFights()).toBe(before.admin + 4);
    const fight = (await p.call("GET", `/api/fights/${fightId}`)).body.fight;
    expect(fight.tournament).toMatchObject({ round: 1, totalRounds: 4 });
  });
});

describe("time capsule", () => {
  const capsule = (p: Player, id: string, level: number) => p.call("POST", `/api/brutes/${id}/time-capsule`, { level });
  const undo = (p: Player, id: string) => p.call("POST", `/api/brutes/${id}/time-capsule/undo`);
  const fight = async (p: Player, id: string) => {
    const offer = (await p.call("POST", `/api/brutes/${id}/opponents`)).body.opponents[0];
    return p.call("POST", `/api/brutes/${id}/fights`, { offerId: offer.offerId });
  };
  // a level-30 brute with known choices and one level_ups row per choice
  async function level30(id: string, charges = 1) {
    const choices = Array.from({ length: 29 }, (_, i) => (i % 3 === 0 ? 1 : 0)) as Choice[];
    await h.db.query("update brutes set level_ups = 29, bits = $2, capsule_charges = $3 where id = $1", [id, bitsToHex(choices, 29), charges]);
    for (let i = 0; i < 29; i++) {
      await h.db.query("insert into level_ups (brute_id, idx, choice, options, xp_spent) values ($1, $2, $3, '[]', 2)", [id, i, choices[i]]);
    }
    return choices;
  }

  it("rewinds up to 10 levels per charge, keeps the choices before, and holds level-ups until the undo window ends", async () => {
    const { p, b } = await setup();
    const choices = await level30(b.id, 2);
    await h.db.query("update brutes set xp = 300, rank_titles = 2 where id = $1", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.capsule).toMatchObject({ charges: 2, maxLevels: 20, undo: null });
    expect((await capsule(p, b.id, 9)).status).toBe(400); // 21 levels needs 3 charges

    expect((await capsule(p, b.id, 15)).status).toBe(200); // 15 levels: 2 charges
    const row = await bruteRow(b.id);
    // no XP refund; rank, divisions and the gate stay; level-ups wait while the rewind can be undone
    expect([row.level_ups, row.xp, row.pending_level_up, row.rank, row.rank_titles, row.capsule_charges, row.boost_until_level])
      .toEqual([14, 300, false, 0, 2, 0, 30]);
    expect(hexToChoices(row.bits, 14)).toEqual(choices.slice(0, 14));
    expect(Number((await h.db.query("select count(*) c from level_ups where brute_id = $1 and idx >= 14", [b.id])).rows[0].c)).toBe(0);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.capsule).toMatchObject({ charges: 0, undo: { fromLevel: 30, toLevel: 15, charges: 2 } });
    expect((await capsule(p, b.id, 10)).body.error).toBe("capsule_held");

    // the next day the window has closed and the held level-up is released
    await h.db.query("update brutes set capsule_hold_day = capsule_hold_day - 1 where id = $1", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.brute.pendingLevelUp).toBe(true);
    expect((await undo(p, b.id)).body.error).toBe("no_rewind");
  });

  it("doubles XP below the return level", async () => {
    const { p, b } = await setup();
    await level30(b.id);
    await capsule(p, b.id, 25);
    await h.db.query("update brutes set capsule_hold_day = null where id = $1", [b.id]); // window closed
    expect((await fight(p, b.id)).status).toBe(200);
    expect([1 * 2, 2 * 2]).toContain((await bruteRow(b.id)).xp); // a loss pays 1, a win 2, both doubled
  });

  it("undo restores the brute, its charges and boost, and removes XP earned meanwhile", async () => {
    const { p, b } = await setup();
    const choices = await level30(b.id);
    await h.db.query("update brutes set xp = 7 where id = $1", [b.id]);
    await capsule(p, b.id, 21);
    expect((await fight(p, b.id)).status).toBe(200); // fights are allowed and their XP counts...
    expect((await bruteRow(b.id)).xp).toBeGreaterThan(7);
    expect((await undo(p, b.id)).body).toEqual({ ok: true, level: 30 });
    const row = await bruteRow(b.id);
    expect([row.level_ups, row.xp, row.capsule_charges, row.boost_until_level, row.capsule_hold_day]).toEqual([29, 7, 1, null, null]);
    expect(hexToChoices(row.bits, 29)).toEqual(choices);
    expect(Number((await h.db.query("select count(*) c from level_ups where brute_id = $1", [b.id])).rows[0].c)).toBe(29);
    expect((await p.call("GET", `/api/brutes/${b.id}/time-capsule`)).body.rewinds).toEqual([]); // undone rewinds leave the journal
    expect((await undo(p, b.id)).body.error).toBe("no_rewind");
  });

  it("entering a tournament ends the undo window, and the gate stays open after a rewind", async () => {
    const { p, b } = await setup();
    await level30(b.id);
    await h.db.query("update brutes set rank = 2, gate_open = true where id = $1", [b.id]); // Plaster Puller: gate 24
    expect((await capsule(p, b.id, 20)).status).toBe(200); // now below the gate
    expect((await enter(p, b.id)).status).toBe(200); // the gate stays open for the rest of the rank
    expect((await undo(p, b.id)).body.error).toBe("no_rewind");
    expect((await bruteRow(b.id)).capsule_hold_day).toBeNull();
  });

  it("the journal shows removed picks next to today's, and attributes before and now", async () => {
    const { p, b } = await setup();
    await level30(b.id);
    await capsule(p, b.id, 28);
    const j = (await p.call("GET", `/api/brutes/${b.id}/time-capsule`)).body;
    expect(j.rewinds).toHaveLength(1);
    expect(j.rewinds[0]).toMatchObject({ fromLevel: 30, toLevel: 28, charges: 1 });
    expect(j.rewinds[0].levels.map((l: { level: number; now: unknown }) => [l.level, l.now])).toEqual([[29, null], [30, null]]);
    expect(j.rewinds[0].levels[0].before).toBeTruthy();
    expect(j.attributesNow.life).toBeLessThanOrEqual(j.rewinds[0].attributesBefore.life);
    const bob = await Player.register(h.app, "bob");
    expect((await bob.call("GET", `/api/brutes/${b.id}/time-capsule`)).status).toBe(404);
  });

  it("refuses without a charge and below level 1", async () => {
    const { p, b } = await setup();
    await level30(b.id, 0);
    expect((await capsule(p, b.id, 25)).body.error).toBe("capsule_unavailable");
    await h.db.query("update brutes set capsule_charges = 5 where id = $1", [b.id]);
    expect((await capsule(p, b.id, 0)).status).toBe(400);
    expect((await capsule(p, b.id, 30)).status).toBe(400);
    expect((await capsule(p, b.id, 1)).status).toBe(200);
  });

  it("gives a brute with no charge one after 14 days without a title", async () => {
    const { p, b } = await setup();
    await h.db.query("update brutes set capsule_clock_at = now() - interval '13 days 23 hours' where id = $1", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.capsule.charges).toBe(0);
    await h.db.query("update brutes set capsule_clock_at = now() - interval '14 days 1 minute' where id = $1", [b.id]);
    expect((await p.call("GET", `/api/brutes/${b.id}`)).body.capsule.charges).toBe(1);
  });

  it("an unopened tournament keeps its snapshot after a rewind", async () => {
    const { p, b } = await setup();
    await raise(b.id, 19);
    await h.db.query("update brutes set capsule_charges = 1 where id = $1", [b.id]);
    const t = (await enter(p, b.id)).body.tournament;
    expect((await capsule(p, b.id, 15)).status).toBe(200);
    await open(p, b.id, t.id, { all: true });
    const fights = (await h.db.query("select spec from fights where tournament_id = $1", [t.id])).rows;
    expect(fights.length).toBeGreaterThan(0);
    for (const f of fights) expect(f.spec.brutes[0].levelUps).toBe(19);
  });
});

describe("launch migration", () => {
  it("keeps ranks, caps old titles one below the rank's divisions, recomputes level-ups and gates, gives one charge", async () => {
    const { classicProgression } = await import("../src/migrate");
    const { withTx } = await import("../src/db");
    const { p, b } = await setup();
    const other = await p.newBrute("Legend");
    // an old Brutal Legend at level 200 with 9 titles and 300 banked XP; the hero is at rank 0 with 2 titles, level 10
    await h.db.query("update brutes set rank = 11, rank_titles = 9, level_ups = 199, bits = $2, xp = 300, pending_level_up = false where id = $1",
      [other.id, "00".repeat(25)]);
    await h.db.query("update brutes set rank_titles = 2 where id = $1", [b.id]);
    await withTx(h.db, classicProgression);
    const legend = await bruteRow(other.id);
    expect([legend.rank, legend.rank_titles, legend.pending_level_up, legend.gate_open, legend.capsule_charges]).toEqual([11, 6, true, true, 1]);
    const hero = await bruteRow(b.id);
    expect([hero.rank, hero.rank_titles, hero.pending_level_up, hero.gate_open, hero.capsule_charges]).toEqual([0, 2, false, true, 1]);
  });
});
