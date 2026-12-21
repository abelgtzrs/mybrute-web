// Typed client for the MyBrute++ server. The server is authoritative; nothing here decides game outcomes.
import type { FighterStats, FightSpec, LevelOption, SpecBrute } from "@mybrute/engine";
import type { Tournament } from "./tournaments/model";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

/** Builds a query string, leaving out empty values. */
const qs = (q: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

async function request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? { "x-mybrute": "1" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "offline", "Couldn't reach the server. Check your connection and try again.");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "error", data?.message ?? `The server answered ${res.status}.`);
  return data as T;
}

export type Role = "player" | "admin";
export interface User { id: string; username: string; role: Role; bruteCount?: number; maxBrutes?: number }
export interface Attributes { strength: number; agility: number; speed: number; life: number }
export interface BossView {
  unlockLevel: number; attemptsLeft: number; attemptsPerDay: number; streak: number; winXp: number; lossXp: number;
  boss: null | {
    name: string; seedId: number; gfx: string; level: number; levelUps: number; choices: number[]; baseLevel: number; minLevel: number;
    losses: number; lossesToDrop: number | null; attributes: Attributes; kit: Kit;
  };
}
export interface Profile {
  brute: {
    id: string; name: string; gfx: string; level: number; rank: RankInfo; adminBrute: boolean; mine: boolean; rewinds: number;
    record: { wins: number; losses: number; draws: number }; challenges: { wins: number; losses: number; draws: number };
  };
  recentFights: FightListItem[];
  tower: { medals: { gold: number; silver: number; bronze: number }; best: { rank: number; rankName: string; best: number; floors: number }[] };
  challenge: { left: number; perDay: number; blocked: "own" | "admin" | null; brutes: { id: string; name: string; level: number; pendingLevelUp: boolean; done: boolean }[] };
}
export interface TowerTry {
  id: string; bruteId: string; bruteName: string; week: string; rank: number; rankName: string; tryNo: number;
  shown: number; fought: number; done: boolean; floors: number | null; bestLevel: number | null; // null until watched
}
export interface TowerStanding { place: number; bruteId: string; name: string; mine: boolean; best: number; bestFloor: number; triesToBest: number; floors: number }
export interface Tower {
  enabled: boolean; week: string; closesOn: string; rank: number; rankName: string; entryLevel: number; step: number; maxFloors: number; triesPerWeek: number;
  rankNames: string[]; rankIcons: string[]; standings: TowerStanding[];
  lastWeek: { week: string; podium: { medal: number; bruteId: string; name: string; best: number }[] } | null;
  record: { bruteId: string; name: string; best: number; week: string } | null;
  brutes: { id: string; name: string; gfx: string; level: number; towerRank: number; rankName: string; triesLeft: number; tries: TowerTry[]; blocked: string | null; blockedMessage: string | null }[];
}
export interface TowerFloor { floor: number; last: boolean; level: number; spec: FightSpec; result: "win" | "loss"; try: TowerTry }
export type FeedKind = "challenge_received" | "rank_up" | "division" | "boss_win" | "legend_tier" | "new_slot" | "monthly_placement" | "hall_of_fame_leader" | "monthly_winner";
export interface FeedEntry { id: string; at: string; bruteId: string | null; kind: FeedKind; data: Record<string, string | number | null>; unread: boolean }
export interface NewsPost { id: string; at: string; title: string; body: string; unread: boolean }
export interface HomeSummary { news: NewsPost | null; newsPosts: number; feedUnread: number; bruteLimit: number }
export interface Kit { weapons: string[]; supers: string[]; followers: string[]; perms: string[]; talents: string[] }
export type FightResult = "win" | "loss" | "draw";
/** A place on the ladder: division 0 = I. At the top rank, divisions count within the legend tier. */
export interface RankPosition { name: string; division: number; tier: number | null; arena: number }
/** Where a brute stands in the ranked ladder. */
export interface RankInfo extends RankPosition {
  rank: number; icon: string; titles: number; titlesNeeded: number | null; bracketSize: number;
  gate: number; // the level that opens this rank's tournaments (it stays open once reached)
  next: RankPosition; // where a rank up leads
}
/** One rank's list as of the last scheduled rebuild (GET /api/rankings). */
export interface HofEntry { place: number; tied: boolean; bruteId: string; name: string; gfx: string; level: number; value: number; mine: boolean }
export interface HofBoard { board: string; group: string; monthly: boolean; month: string; total: number; entries: HofEntry[]; moreTied: number; mine: HofEntry | null }
export interface HallOfFame { boards: HofBoard[]; months: string[]; rebuiltAt: string | null; rankNames: string[] }
export interface HofList extends Omit<HofBoard, "moreTied"> { months: string[]; rebuiltAt: string | null; rankNames: string[]; page: number; pages: number; pageSize: number }
export interface Rankings {
  rank: RankInfo; ranks: { rank: number; name: string; icon: string; brutes: number }[];
  rebuiltAt: string | null; rebuildTimes: string[]; total: number; page: number; pages: number; pageSize: number;
  highlight: string | null; // the viewer's best brute in this list
  entries: {
    place: number; moved: number | null; // places gained since the previous rebuild; null when new to the list
    bruteId: string; name: string; gfx: string; level: number; mine: boolean; titles: number; division: number; tier: number | null;
  }[];
}
export interface LevelPick { level: number; before: LevelOption; now: LevelOption | null }
export interface CapsuleJournal {
  attributesNow: Attributes;
  rewinds: { id: string; at: string; fromLevel: number; toLevel: number; charges: number; attributesBefore: Attributes; levels: LevelPick[] }[];
}
export interface BruteSummary {
  adminBrute: boolean; rank: RankInfo;
  capsuleCharges: number; boostUntilLevel: number | null; // double XP while the level is below boostUntilLevel
  rankUpPending: boolean; // won the rank's last title: waits for the player to accept the rank up
  id: string; name: string; seedId: number; gfx: string; level: number; levelUps: number;
  xp: number; xpRequired: number; pendingLevelUp: boolean; fightsLeft: number; dailyFights: number;
  record: { fights: number; wins: number; losses: number; draws: number }; createdAt: string; attributes?: Attributes;
  // only in the brute list (GET /api/brutes): today's tournament entered? unopened rounds from any day?
  enteredToday?: boolean; roundsToOpen?: number; bits?: string;
  bossAttemptLeft: boolean | null; // boss attempt still there today (null below the boss's unlock level)
  tournamentUnlockLevel?: number; // only in the brute list
}

/** A brute still has something to do today: fights left, a level-up, today's tournament, or rounds to watch. */
export const hasSomethingToDo = (b: BruteSummary) =>
  b.pendingLevelUp || b.rankUpPending || b.fightsLeft > 0 || b.bossAttemptLeft === true || (b.roundsToOpen ?? 0) > 0
  || (b.enteredToday === false && b.level >= (b.tournamentUnlockLevel ?? 0));
/** Where a fight came from; a defence is a fight where a player picked this brute (it gets nothing). */
export type FightKind = "training" | "boss" | "challenge" | "tournament";
export interface FightListItem {
  id: string; createdAt: string; result: FightResult; xpAwarded: number; level: number; kind?: FightKind; defence?: boolean;
  opponent: { name: string; level: number; gfx: string }; damageDealt: number; damageReceived: number;
}
export interface LevelUpRecord { index: number; level: number; choice: 0 | 1; chosen: LevelOption; other: LevelOption; at: string | null }
export interface Cell {
  brute: BruteSummary; canChangeAppearance: boolean; canRename: boolean; canDelete: boolean; bits: string; attributes: Attributes; kit: Kit; check: boolean;
  pendingOptions: [LevelOption, LevelOption] | null; lifetime: Record<string, number>;
  recentFights: FightListItem[]; winStreak: number; levelUps: LevelUpRecord[];
  todayTournamentId: string | null; rankUpTournamentId: string | null; // set once the brute has entered today's tournament
  capsule: {
    charges: number; maxCharges: number; levelsPerCharge: number; maxLevels: number; boostUntilLevel: number | null;
    undo: { fromLevel: number; toLevel: number; charges: number } | null; // today's rewind, while it can be undone
  };
}
export type OfferCategory = "real" | "random" | "first_choice" | "strong" | "elite";
export interface Opponent { offerId: string; category: OfferCategory; name: string; seedId: number; level: number; levelUps: number; choices: number[]; gfx: string; attributes: Attributes; kit: Kit }
export interface FightDetail {
  kind?: FightKind; defence?: boolean;
  id: string; createdAt: string; result: FightResult; events: number; xpAwarded: number; level: number;
  xpAfter: number; xpRequired: number; pendingAfter: boolean; spec: FightSpec;
  playerStats: FighterStats; opponentStats: FighterStats;
  player: { name: string; seedId: number; gfx: string; level: number };
  opponent: { name: string; seedId: number; gfx: string; level: number };
  tournament: { id: string; round: number; totalRounds: number } | null;
}
type TournamentOpponent = { name: string; level: number; gfx: string };
export interface TournamentView {
  id: string; day: string; rank: number; rankName: string; rankIcon: string; size: number; totalRounds: number; roundsOpened: number;
  finished: boolean; champion: boolean | null; placing: string | null; next: { opponent: TournamentOpponent } | null;
  rounds: { round: number; fightId: string; result: "win" | "loss"; opponent: TournamentOpponent }[];
  /** Every entrant in slot order; winners[r] (match order) exists only for revealed rounds. Null on old tournaments. */
  bracket: { entrants: (TournamentOpponent & { isBrute: boolean })[]; winners: number[][] } | null;
}
export interface TournamentListItem {
  id: string; day: string; rank: number; rankName: string; rankIcon: string; size: number; roundsOpened: number; finished: boolean; placing: string | null;
}

export const api = {
  me: () => request<{ user: User | null }>("GET", "/api/auth/me"),
  register: (username: string, password: string) => request<{ user: User }>("POST", "/api/auth/register", { username, password }),
  login: (username: string, password: string) => request<{ user: User }>("POST", "/api/auth/login", { username, password }),
  logout: () => request<{ ok: true }>("POST", "/api/auth/logout"),

  brutes: () => request<{ brutes: BruteSummary[]; maxBrutes: number }>("GET", "/api/brutes"),
  createBrute: (b: { name: string; gfx: string }) => request<{ brute: BruteSummary }>("POST", "/api/brutes", b),
  cell: (id: string) => request<Cell>("GET", `/api/brutes/${id}`),
  changeAppearance: (id: string, gfx: string) => request<{ ok: true; gfx: string }>("PUT", `/api/brutes/${id}/appearance`, { gfx }),
  acceptRankUp: (id: string) => request<{ ok: true; rank: RankInfo }>("POST", `/api/brutes/${id}/rank-up`),
  renameBrute: (id: string, name: string) => request<{ ok: true; name: string }>("PUT", `/api/brutes/${id}/name`, { name }),
  deleteBrute: (id: string) => request<{ ok: true }>("DELETE", `/api/brutes/${id}`),
  opponents: (id: string) => request<{ opponents: Opponent[] }>("POST", `/api/brutes/${id}/opponents`),
  fight: (id: string, offerId: string) => request<{ fightId: string; repeated: boolean }>("POST", `/api/brutes/${id}/fights`, { offerId }),
  history: (id: string, page: number, result?: string) =>
    request<{ total: number; page: number; pageSize: number; fights: FightListItem[] }>("GET", `/api/brutes/${id}/fights?page=${page}${result ? `&result=${result}` : ""}`),
  levelUp: (id: string, index: number, choice: 0 | 1) => request<{ ok: true; level: number }>("POST", `/api/brutes/${id}/level-up`, { index, choice }),
  // "brute" prefix: the admin Lab already has api.tournaments
  enterTournament: (id: string) => request<{ tournament: TournamentView }>("POST", `/api/brutes/${id}/tournament`),
  bruteTournament: (id: string, tid: string) => request<{ tournament: TournamentView }>("GET", `/api/brutes/${id}/tournaments/${tid}`),
  bruteTournaments: (id: string, page: number) =>
    request<Paged & { items: TournamentListItem[] }>("GET", `/api/brutes/${id}/tournaments?page=${page}`),
  // round: 1-based number of the round to open; asking for one that is already open just returns its fight
  openRounds: (id: string, tid: string, body: { all: true } | { round: number }) =>
    request<{ fightIds: string[]; tournament: TournamentView }>("POST", `/api/brutes/${id}/tournaments/${tid}/open`, body),
  timeCapsule: (id: string, level: number) => request<{ ok: true; level: number }>("POST", `/api/brutes/${id}/time-capsule`, { level }),
  undoTimeCapsule: (id: string) => request<{ ok: true; level: number }>("POST", `/api/brutes/${id}/time-capsule/undo`),
  hallOfFame: (month?: string) => request<HallOfFame>("GET", `/api/hall-of-fame${month ? `?month=${month}` : ""}`),
  hofList: (board: string, month?: string, page?: number) =>
    request<HofList>("GET", `/api/hall-of-fame?${new URLSearchParams({ board, ...(month ? { month } : {}), ...(page ? { page: String(page) } : {}) })}`),
  rankings: (rank?: number, page?: number) =>
    request<Rankings>("GET", `/api/rankings?${new URLSearchParams({ ...(rank === undefined ? {} : { rank: String(rank) }), ...(page === undefined ? {} : { page: String(page) }) })}`),
  home: () => request<HomeSummary>("GET", "/api/home"),
  tower: (rank?: number) => request<Tower>("GET", `/api/tower${rank === undefined ? "" : `?rank=${rank}`}`),
  climbTower: (bruteId: string) => request<{ try: TowerTry }>("POST", `/api/brutes/${bruteId}/tower`),
  towerTry: (id: string) => request<{ try: TowerTry }>("GET", `/api/tower/tries/${id}`),
  towerFloor: (id: string, n: number) => request<TowerFloor>("POST", `/api/tower/tries/${id}/floors/${n}`),
  skipTowerTry: (id: string) => request<{ try: TowerTry }>("POST", `/api/tower/tries/${id}/skip`),
  feed: (tab: "mine" | "everyone") => request<{ tab: string; entries: FeedEntry[] }>("GET", `/api/feed?tab=${tab}`),
  news: () => request<{ posts: NewsPost[] }>("GET", "/api/news"),
  newsSeen: () => request<{ ok: true }>("POST", "/api/news/seen"),
  postNews: (title: string, body: string) => request<{ post: NewsPost }>("POST", "/api/admin/news", { title, body }),
  deleteNews: (id: string) => request<{ ok: true }>("DELETE", `/api/admin/news/${id}`),
  reorderBrutes: (ids: string[]) => request<{ ok: true }>("PUT", "/api/brutes/order", { ids }),
  profile: (id: string) => request<Profile>("GET", `/api/profiles/${id}`),
  challenge: (id: string, targetId: string) => request<{ fightId: string; result: FightResult; counted: boolean }>("POST", `/api/brutes/${id}/challenges`, { targetId }),
  boss: (id: string) => request<BossView>("GET", `/api/brutes/${id}/boss`),
  fightBoss: (id: string) => request<{ fightId: string; result: FightResult }>("POST", `/api/brutes/${id}/boss/fight`),
  capsuleJournal: (id: string) => request<CapsuleJournal>("GET", `/api/brutes/${id}/time-capsule`),
  getFight: (fightId: string) => request<{ fight: FightDetail; brute: BruteSummary }>("GET", `/api/fights/${fightId}`),

  labPayloads: () => request<{ items: { key: string; label: string; params: string; savedAt: string }[] }>("GET", "/api/lab/payloads"),
  saveLabPayload: (label: string, params: string) => request<{ item: { key: string; label: string; params: string; savedAt: string } }>("POST", "/api/lab/payloads", { label, params }),
  deleteLabPayload: (key: string) => request<{ ok: true }>("DELETE", `/api/lab/payloads/${key}`),
  labBrutes: () => request<{ items: { key: string; label: string; brute: SpecBrute; collections: string[]; savedAt: string }[] }>("GET", "/api/lab/brutes"),
  saveLabBrute: (label: string, brute: SpecBrute, collections: string[]) =>
    request<{ item: { key: string; label: string; brute: SpecBrute; collections: string[]; savedAt: string } }>("POST", "/api/lab/brutes", { label, brute, collections }),
  setLabBruteCollections: (key: string, collections: string[]) => request<{ ok: true }>("PUT", `/api/lab/brutes/${key}/collections`, { collections }),
  deleteLabBrute: (key: string) => request<{ ok: true }>("DELETE", `/api/lab/brutes/${key}`),
  tournaments: () => request<{ items: { key: string; label: string; tournament: Tournament; savedAt: string }[] }>("GET", "/api/tournaments"),
  saveTournament: (label: string, tournament: Tournament, key?: string) =>
    request<{ item: { key: string; label: string; tournament: Tournament; savedAt: string } }>("POST", key ? `/api/tournaments/${key}` : "/api/tournaments", { label, tournament }),
  deleteTournament: (key: string) => request<{ ok: true }>("DELETE", `/api/tournaments/${key}`),
};

// ---------------------------------------------------------------- admin

export interface Paged { total: number; page: number; pageSize: number }
export interface Settings { maxBrutesDefault: number; dailyFights: number }
export interface LogEntry {
  id: string; at: string; admin: { id: string | null; username: string }; action: string;
  target: { kind: "user" | "brute" | "settings"; id: string | null; label: string }; detail: Record<string, unknown>;
}
export interface AdminUser {
  id: string; username: string; role: Role; maxBrutes: number | null; createdAt: string; lastLoginAt: string | null;
  suspended: { at: string; reason: string | null } | null; brutes: number; fights: number;
}
export interface AdminUserDetail extends AdminUser { sessions: number; labPayloads: number; labBrutes: number; effectiveMaxBrutes: number }
export interface AdminBrute {
  id: string; name: string; seedId: number; gfx: string; level: number; xp: number; xpRequired: number; pendingLevelUp: boolean;
  fightsLeft: number; fights: number; createdAt: string; owner: { id: string; username: string };
}
export interface AdminFight {
  id: string; createdAt: string; result: FightResult; xpAwarded: number; events: number; level: number;
  brute: { id: string; name: string }; owner: { id: string; username: string };
  opponent: { name: string; level: number }; damageDealt: number; damageReceived: number;
}
export interface Overview {
  counts: Record<"users" | "admins" | "suspended" | "newUsers" | "brutes" | "pendingLevelUps" | "fights" | "fightsToday" | "levelUps" | "sessions", number>;
  resultsToday: Record<FightResult, number>;
  topBrutes: { id: string; name: string; gfx: string; level: number; xp: number; owner: { id: string; username: string } }[];
  settings: Settings; recentLog: LogEntry[]; day: string;
}
type Ok = { ok: true; changed?: boolean };

export const admin = {
  overview: () => request<Overview>("GET", "/api/admin/overview"),

  users: (q: { q?: string; filter?: string; page?: number }) => request<Paged & { users: AdminUser[] }>("GET", `/api/admin/users${qs(q)}`),
  user: (id: string) => request<{ user: AdminUserDetail; brutes: BruteSummary[]; log: LogEntry[] }>("GET", `/api/admin/users/${id}`),
  setRole: (id: string, role: Role) => request<Ok>("POST", `/api/admin/users/${id}/role`, { role }),
  suspend: (id: string, reason: string) => request<Ok>("POST", `/api/admin/users/${id}/suspend`, { reason }),
  unsuspend: (id: string) => request<Ok>("POST", `/api/admin/users/${id}/unsuspend`),
  setLimit: (id: string, maxBrutes: number | null) => request<Ok>("POST", `/api/admin/users/${id}/limit`, { maxBrutes }),
  resetPassword: (id: string, password: string) => request<Ok>("POST", `/api/admin/users/${id}/password`, { password }),
  signOut: (id: string) => request<Ok & { sessionsEnded: number }>("POST", `/api/admin/users/${id}/sign-out`),
  deleteUser: (id: string) => request<Ok>("DELETE", `/api/admin/users/${id}`),

  brutes: (q: { q?: string; filter?: string; sort?: string; owner?: string; page?: number }) =>
    request<Paged & { brutes: AdminBrute[] }>("GET", `/api/admin/brutes${qs(q)}`),
  brute: (id: string) => request<Cell & { owner: { id: string; username: string }; log: LogEntry[] }>("GET", `/api/admin/brutes/${id}`),
  setXp: (id: string, xp: number) => request<Ok & { pendingLevelUp: boolean }>("POST", `/api/admin/brutes/${id}/xp`, { xp }),
  resetFights: (id: string) => request<Ok>("POST", `/api/admin/brutes/${id}/reset-fights`),
  rename: (id: string, name: string) => request<Ok>("POST", `/api/admin/brutes/${id}/rename`, { name }),
  resetTournament: (id: string) => request<Ok>("POST", `/api/admin/brutes/${id}/reset-tournament`),
  transfer: (id: string, username: string) => request<Ok>("POST", `/api/admin/brutes/${id}/transfer`, { username }),
  undoLevelUp: (id: string) => request<Ok>("POST", `/api/admin/brutes/${id}/undo-level-up`),
  deleteBrute: (id: string) => request<Ok>("DELETE", `/api/admin/brutes/${id}`),
  createBrute: (b: { name: string; seedId: number; gfx: string; levelUps: number; choices: number[] }) => request<{ brute: BruteSummary }>("POST", "/api/admin/brutes", b),

  fights: (q: { q?: string; result?: string; brute?: string; page?: number }) => request<Paged & { fights: AdminFight[] }>("GET", `/api/admin/fights${qs(q)}`),
  fight: (id: string) => request<{ fight: FightDetail; brute: BruteSummary; owner: { id: string; username: string } }>("GET", `/api/admin/fights/${id}`),

  settings: () => request<{ settings: Settings; limits: { maxBrutes: number; dailyFights: number; xp: number; reason: number } }>("GET", "/api/admin/settings"),
  saveSettings: (s: Partial<Settings>) => request<{ settings: Settings }>("POST", "/api/admin/settings", s),

  log: (q: { page?: number; kind?: string }) => request<Paged & { entries: LogEntry[] }>("GET", `/api/admin/log${qs(q)}`),
};
