// Classic Mode rules. These are MyBrute++ additions on top of the original mechanics (the XP curve,
// daily limits, pending level-ups). Everything about what a brute IS comes from the original engine.
// The numbers come from config/classic.toml (see classic-config.ts).
import { CLASSIC, type OfferCategory } from "./classic-config";

export type FightResult = "win" | "loss" | "draw";

/** XP needed to advance from a displayed level: level × 2 up to level 30, then 60 plus one more every 2 levels. */
export function requiredXp(displayLevel: number): number {
  if (!Number.isInteger(displayLevel) || displayLevel < 1) throw new Error("level must be a whole number of 1 or more");
  const c = CLASSIC.xpCurve;
  return displayLevel <= c.earlyUntilLevel
    ? displayLevel * c.earlyMultiplier
    : c.lateBase + Math.floor((displayLevel - c.earlyUntilLevel) / c.lateStep);
}

/** XP for a finished training fight. A draw (the arena's 1000-action limit) counts like a defeat. */
/** Training XP: a win pays by the opponent's category (classic.toml [training] win_xp); a loss or draw pays loss_xp. */
export function xpFor(result: FightResult, category: OfferCategory): number {
  return result === "win" ? CLASSIC.training.winXp[category] : CLASSIC.training.lossXp;
}

export interface Rank {
  name: string;
  npcMin: number; // NPC level range of this rank's tournaments; npcMin is also the entry gate
  npcMax: number;
  divisions: number | null; // tournament wins needed to rank up; null on the top rank (legend tiers instead)
  icon: string; // image path under the web app's public folder
  arena: number; // which rank's arena art its fights use
}

const { legend, tournament, timeCapsule } = CLASSIC;

/** Every rank in order (index = rank number stored on the brute). The last one is the top rank with legend tiers. */
export const RANKS: readonly Rank[] = [
  ...CLASSIC.ranks.map((r) => ({ name: r.name, npcMin: r.npcLevels[0], npcMax: r.npcLevels[1], divisions: r.divisions, icon: r.icon, arena: r.arena })),
  { name: legend.name, npcMin: legend.startLevels[0], npcMax: legend.startLevels[1], divisions: null, icon: legend.icon, arena: legend.arena },
];

export const TOP_RANK = legend.rankId;
export const TITLE_XP = tournament.titleXp;
export const TOURNAMENT_WIN_XP = tournament.xpPerFightWon;
export const TOURNAMENT_UNLOCK_LEVEL = tournament.unlockLevel;

/** Legend tier at the top rank: every titles_per_tier titles there is one permanent tier. */
export const legendTier = (titles: number) => Math.floor(titles / legend.titlesPerTier);

/** NPC levels of a tournament. At the top rank they rise with the legend tier. */
export function npcRange(rank: number, titles: number): { min: number; max: number } {
  const r = RANKS[rank];
  const rise = rank === TOP_RANK ? legendTier(titles) * legend.stepPerTier : 0;
  return { min: r.npcMin + rise, max: r.npcMax + rise };
}

/** The level that opens a rank's tournaments (once reached, it stays open for the rest of the rank). */
export const gateLevel = (rank: number) => (rank === TOP_RANK ? legend.gateLevel : RANKS[rank].npcMin);

/** Tournament bracket size: 16, doubling every 2 divisions, up to 128. At the top rank it restarts with each tier, up to 256. */
export function bracketSize(rank: number, titles: number): number {
  const top = rank === TOP_RANK;
  const step = top ? titles % legend.titlesPerTier : titles;
  return Math.min(top ? legend.bracketMax : tournament.bracketMax, tournament.bracketStart * 2 ** Math.floor(step / tournament.doubleEvery));
}

/** A level-up waits when the brute has enough XP, unless the time capsule's undo window is holding level-ups back. */
export function isWaiting(xp: number, displayLevel: number, held = false): boolean {
  return !held && xp >= requiredXp(displayLevel);
}

/**
 * Where a rank up leads, and the time capsule charges it earns: the next division, or division I of the next rank
 * from the last division (+1 charge). The top rank keeps counting titles, and each full tier earns a charge.
 */
export function nextStep(rank: number, titles: number): { rank: number; titles: number; charges: number } {
  const needed = RANKS[rank].divisions;
  if (needed === null) {
    const newTier = (titles + 1) % legend.titlesPerTier === 0;
    return { rank, titles: titles + 1, charges: newTier ? timeCapsule.chargesPerLegendTier : 0 };
  }
  return titles + 1 >= needed ? { rank: rank + 1, titles: 0, charges: timeCapsule.chargesPerRankUp } : { rank, titles: titles + 1, charges: 0 };
}

/** What the app shows of a rank position: division (0 = I) within the rank, or within the tier at the top rank. */
function position(rank: number, titles: number) {
  const top = rank === TOP_RANK;
  return { name: RANKS[rank].name, division: top ? titles % legend.titlesPerTier : titles, tier: top ? legendTier(titles) : null };
}

/** Everything the app shows about a brute's rank. */
export function rankInfo(rank: number, rankTitles: number) {
  const row = RANKS[rank];
  const n = nextStep(rank, rankTitles);
  return {
    rank, ...position(rank, rankTitles), icon: row.icon, arena: row.arena,
    titles: rankTitles, titlesNeeded: row.divisions,
    bracketSize: bracketSize(rank, rankTitles),
    gate: gateLevel(rank),
    next: { ...position(n.rank, n.titles), arena: RANKS[n.rank].arena },
  };
}

// ---------------------------------------------------------------- time capsule

export const CAPSULE = timeCapsule;

/** Most levels a rewind may remove right now: 10 per charge, never below the lowest level. */
export const capsuleMaxLevels = (displayLevel: number, charges: number) =>
  Math.max(0, Math.min(displayLevel - timeCapsule.minLevel, charges * timeCapsule.levelsPerCharge));

/** Charges a rewind of this many levels uses. */
export const capsuleChargesFor = (levels: number) => Math.ceil(levels / timeCapsule.levelsPerCharge);

/** XP after the capsule's boost: doubled while the brute is below the level it rewound from. */
export const boosted = (xp: number, displayLevel: number, boostUntilLevel: number | null) =>
  boostUntilLevel !== null && displayLevel < boostUntilLevel ? Math.round(xp * timeCapsule.boostMultiplier) : xp;

export const DAILY_TIME_ZONE = "Europe/Paris";

/** The Classic "day" (YYYY-MM-DD) in Bordeaux time; daily fights reset at local midnight. */
export function classicDay(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DAILY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Fights used today, given what's stored (a stored day other than today means none used yet). */
export function fightsUsedToday(storedDay: string | null, storedUsed: number, today = classicDay()): number {
  return storedDay === today ? storedUsed : 0;
}

export const NAME_RULES = { min: 2, max: 20, pattern: /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u } as const;
export const USERNAME_RULES = { min: 3, max: 24, pattern: /^[A-Za-z0-9_-]+$/ } as const;
export const PASSWORD_RULES = { min: 8, max: 200 } as const;

export function bruteNameProblem(name: unknown): string | null {
  if (typeof name !== "string") return "Give your brute a name.";
  const n = name.trim();
  if (n.length < NAME_RULES.min || n.length > NAME_RULES.max) return `Names are ${NAME_RULES.min} to ${NAME_RULES.max} characters.`;
  if (!NAME_RULES.pattern.test(n)) return "Use letters, numbers, spaces, - and _. Start with a letter or number.";
  return null;
}
