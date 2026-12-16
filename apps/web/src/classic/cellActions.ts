import type { Cell } from "../api";

/** The cell's one big button: what the player should do next. */
export type Primary = { kind: "levelUp" } | { kind: "rankUp"; tournamentId: string } | { kind: "fight" } | { kind: "none" };

// a level-up blocks fights and the tournament, so it comes first; then a waiting rank up, then fighting
export function primaryAction(c: Pick<Cell, "brute" | "rankUpTournamentId">): Primary {
  const b = c.brute;
  if (b.pendingLevelUp) return { kind: "levelUp" };
  if (b.rankUpPending && c.rankUpTournamentId) return { kind: "rankUp", tournamentId: c.rankUpTournamentId };
  return b.fightsLeft > 0 ? { kind: "fight" } : { kind: "none" };
}

/** The line under the boss button. bossAttemptLeft is null below the boss's unlock level. */
export function bossStatus(b: Pick<Cell["brute"], "bossAttemptLeft">): string {
  return b.bossAttemptLeft === null ? "Not open at this level yet" : b.bossAttemptLeft ? "Ready" : "Tried today";
}

/** The line under the tournament button. */
export function tournamentStatus(c: Pick<Cell, "brute" | "todayTournamentId">): string {
  if (c.todayTournamentId) return "Entered · watch";
  return c.brute.pendingLevelUp ? "Finish your level-up first" : "Open today";
}
