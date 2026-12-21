import { describe, expect, it } from "vitest";
import type { BruteSummary } from "../src/api";
import { bossStatus, primaryAction, tournamentStatus } from "../src/classic/cellActions";

type B = Pick<BruteSummary, "pendingLevelUp" | "rankUpPending" | "fightsLeft" | "bossAttemptLeft">;
const cell = (b: Partial<B> = {}, ids: { rankUpTournamentId?: string | null; todayTournamentId?: string | null } = {}) => ({
  brute: { pendingLevelUp: false, rankUpPending: false, fightsLeft: 3, bossAttemptLeft: null, ...b } as BruteSummary,
  rankUpTournamentId: ids.rankUpTournamentId ?? null,
  todayTournamentId: ids.todayTournamentId ?? null,
});

describe("primaryAction", () => {
  it("puts a pending level-up first", () => expect(primaryAction(cell({ pendingLevelUp: true, rankUpPending: true }, { rankUpTournamentId: "t1" }))).toEqual({ kind: "levelUp" }));
  it("puts a waiting rank up before fighting", () => expect(primaryAction(cell({ rankUpPending: true }, { rankUpTournamentId: "t1" }))).toEqual({ kind: "rankUp", tournamentId: "t1" }));
  it("needs the tournament id for a rank up", () => expect(primaryAction(cell({ rankUpPending: true }))).toEqual({ kind: "fight" }));
  it("has nothing once the fights are gone", () => expect(primaryAction(cell({ fightsLeft: 0 }))).toEqual({ kind: "none" }));
});

describe("bossStatus", () => {
  it("says ready", () => expect(bossStatus({ bossAttemptLeft: true })).toBe("Ready"));
  it("says tried today", () => expect(bossStatus({ bossAttemptLeft: false })).toBe("Tried today"));
  it("says not open below the unlock level", () => expect(bossStatus({ bossAttemptLeft: null })).toBe("Not open at this level yet"));
});

describe("tournamentStatus", () => {
  it("says entered", () => expect(tournamentStatus(cell({ pendingLevelUp: true }, { todayTournamentId: "t2" }))).toBe("Entered · watch"));
  it("asks for the level-up first", () => expect(tournamentStatus(cell({ pendingLevelUp: true }))).toBe("Finish your level-up first"));
  it("says open", () => expect(tournamentStatus(cell())).toBe("Open today"));
});
