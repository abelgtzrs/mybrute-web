// Holds everything the overlay shows, and decides what wins when the game and the control panel disagree:
//
//   Auto mode   = what the emulator says, with any fields you "pinned" in the control panel on top.
//   Manual mode = a team and run info you type in yourself (this is how DS games work for now).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { dex, findMove } from "./names.js";
import { emptyRun, type Alert, type ChatMessage, type GameSnapshot, type Mon, type Run, type Status } from "./types.js";

const STATUSES: Status[] = ["", "sleep", "poison", "burn", "freeze", "paralysis"];
export const PANELS = ["spotlight", "run", "goal", "chat", "alerts"] as const;
const CHAT_LENGTH = 30;

/** The parts of a Pokémon you can change by hand. */
type MonEdit = Partial<Pick<Mon, "dex" | "nickname" | "level" | "hp" | "maxHp" | "status" | "item" | "ability" | "nature" | "gender" | "shiny" | "moves">>;

interface Saved {
  source: "auto" | "manual";
  layout: "gba" | "ds";
  theme: "auto" | "fire" | "leaf" | "ocean" | "night";
  panels: Record<(typeof PANELS)[number], boolean>;
  goal: { label: string; source: "subscribers" | "likes" | "manual"; current: number; target: number };
  video: string;
  manual: { team: Mon[]; run: Run; activeId: string | null };
  pinned: { team: Record<string, MonEdit>; run: Partial<Run> };
}

const defaults = (): Saved => ({
  source: "auto",
  layout: "gba",
  theme: "auto",
  panels: { spotlight: true, run: true, goal: true, chat: true, alerts: true },
  goal: { label: "Subscriber goal", source: "subscribers", current: 0, target: 100 },
  video: "",
  manual: { team: [], run: emptyRun(), activeId: null },
  pinned: { team: {}, run: {} },
});

/** Thrown when the control panel sends something that doesn't make sense. */
export class BadInput extends Error {}

// ---- small checks for values coming from the control panel ----
const text = (v: unknown, max = 40) => {
  if (typeof v !== "string") throw new BadInput("Expected text");
  return v.trim().slice(0, max);
};
const whole = (v: unknown, min: number, max: number) => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new BadInput("Expected a number");
  return Math.max(min, Math.min(max, Math.round(v)));
};
const yesNo = (v: unknown) => {
  if (typeof v !== "boolean") throw new BadInput("Expected true or false");
  return v;
};
const oneOf = <T extends string>(v: unknown, options: readonly T[]): T => {
  if (!options.includes(v as T)) throw new BadInput(`Expected one of: ${options.join(", ")}`);
  return v as T;
};
const orNothing = <T>(v: unknown, check: (v: unknown) => T) => (v === null ? null : check(v));
type Input = Record<string, unknown>;

const monChecks: Record<string, (v: unknown) => unknown> = {
  dex: (v) => {
    const id = whole(v, 0, 9999);
    if (!dex[id]) throw new BadInput("Unknown Pokémon");
    return id;
  },
  nickname: (v) => text(v, 12),
  level: (v) => whole(v, 1, 100),
  hp: (v) => whole(v, 0, 999),
  maxHp: (v) => whole(v, 1, 999),
  status: (v) => oneOf(v, STATUSES),
  item: (v) => text(v),
  ability: (v) => text(v),
  nature: (v) => text(v),
  gender: (v) => oneOf(v, ["", "male", "female"] as const),
  shiny: yesNo,
  // Moves are typed as names. Known gen 1-3 moves get their type colour; anything else still shows.
  moves: (v) => {
    if (!Array.isArray(v)) throw new BadInput("Expected a list of moves");
    return v.slice(0, 4).map((name) => text(name)).filter(Boolean).map((name) => {
      const known = findMove(name);
      return { name: known?.name ?? name, type: known?.type ?? "normal", pp: null, maxPp: known?.pp ?? null };
    });
  },
};

const runChecks: Record<string, (v: unknown) => unknown> = {
  game: (v) => text(v),
  trainer: (v) => text(v),
  location: (v) => text(v),
  playtime: (v) => text(v, 10),
  nextFight: (v) => text(v),
  money: (v) => orNothing(v, (n) => whole(n, 0, 9_999_999)),
  caught: (v) => orNothing(v, (n) => whole(n, 0, 649)),
  levelCap: (v) => orNothing(v, (n) => whole(n, 1, 100)),
  badges: (v) => {
    if (!Array.isArray(v) || v.length !== 8) throw new BadInput("Expected 8 badges");
    return v.map(yesNo);
  },
};

function checked(input: Input, checks: Record<string, (v: unknown) => unknown>): Input {
  const out: Input = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(checks, key)) throw new BadInput(`Can't change "${key}"`);
    out[key] = checks[key](value);
  }
  return out;
}

export class Store {
  private saved: Saved;
  private game: GameSnapshot | null = null;
  private listeners = new Set<(event: "state" | "alert", json: string) => void>();
  private lastJson = "";
  emulatorConnected = false;
  youtube = { status: "Not connected", viewers: null as number | null, likes: null as number | null, subscribers: null as number | null };
  chat: ChatMessage[] = [];

  /** @param file where settings are kept between streams; leave out to keep them in memory only */
  constructor(private file?: string) {
    this.saved = defaults();
    if (!file) return;
    try {
      const old = JSON.parse(readFileSync(file, "utf8")) as Partial<Saved>;
      // Start from the defaults so a file from an older version still gets any new settings.
      this.saved = { ...this.saved, ...old, panels: { ...this.saved.panels, ...old.panels } };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`Couldn't read ${file}; starting with fresh settings.`);
    }
  }

  get video() { return this.saved.video; }

  /** Everything both pages need, worked out from scratch each time. */
  view() {
    const { source, layout, theme, panels, goal, video, manual, pinned } = this.saved;
    const auto = source === "auto";
    const team = (auto ? (this.game?.team ?? []) : manual.team).map((mon) => {
      const edit = auto ? pinned.team[mon.id] : undefined;
      const m = { ...mon, ...edit };
      const known = dex[m.dex];
      return { ...m, hp: Math.min(m.hp, m.maxHp), species: known?.name ?? "???", types: known?.types ?? [], pinned: Object.keys(edit ?? {}) };
    });
    const run = auto ? { ...(this.game?.run ?? emptyRun()), ...pinned.run } : manual.run;
    const activeId = auto ? (this.game?.activeId ?? null) : manual.activeId;
    const counted = goal.source === "subscribers" ? this.youtube.subscribers : goal.source === "likes" ? this.youtube.likes : null;
    return {
      source, layout, panels, video, team, run, activeId,
      theme: theme === "auto" ? (run.game === "LeafGreen" ? "leaf" : run.game === "FireRed" ? "fire" : "ocean") : theme,
      themeSetting: theme,
      pinnedRun: auto ? Object.keys(pinned.run) : [],
      goal: { ...goal, current: counted ?? goal.current },
      emulatorConnected: this.emulatorConnected,
      youtube: this.youtube,
      chat: this.chat,
    };
  }

  // ---- telling the open pages about changes ----

  subscribe(listener: (event: "state" | "alert", json: string) => void): () => void {
    this.listeners.add(listener);
    listener("state", JSON.stringify(this.view()));
    return () => this.listeners.delete(listener);
  }

  /** Sends the new state to every open page, but only if something visible changed. */
  publish() {
    const json = JSON.stringify(this.view());
    if (json === this.lastJson) return;
    this.lastJson = json;
    for (const l of this.listeners) l("state", json);
  }

  alert(alert: Alert) {
    for (const l of this.listeners) l("alert", JSON.stringify(alert));
  }

  /** Saves to disk, then publishes. Written to a second file first so a crash can't leave half a file. */
  private changed() {
    if (this.file) {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved, null, 2));
      renameSync(`${this.file}.tmp`, this.file);
    }
    this.publish();
  }

  // ---- from the emulator and YouTube ----

  setGame(snapshot: GameSnapshot) { this.game = snapshot; this.publish(); }
  setConnected(connected: boolean) { this.emulatorConnected = connected; this.publish(); }
  setYoutube(change: Partial<Store["youtube"]>) { this.youtube = { ...this.youtube, ...change }; this.publish(); }

  addChat(messages: ChatMessage[]) { this.chat = [...this.chat, ...messages].slice(-CHAT_LENGTH); this.publish(); }
  removeChat(matches: (m: ChatMessage) => boolean) { this.chat = this.chat.filter((m) => !matches(m)); this.publish(); }

  // ---- from the control panel ----

  changeSettings(input: Input) {
    const { panels, ...rest } = input;
    const next = checked(rest, {
      source: (v) => oneOf(v, ["auto", "manual"] as const),
      layout: (v) => oneOf(v, ["gba", "ds"] as const),
      theme: (v) => oneOf(v, ["auto", "fire", "leaf", "ocean", "night"] as const),
      video: (v) => text(v, 200),
    });
    const panelChange = panels === undefined ? {} : checked(panels as Input, Object.fromEntries(PANELS.map((p) => [p, yesNo])));
    this.saved = { ...this.saved, ...next, panels: { ...this.saved.panels, ...panelChange } } as Saved;
    this.changed();
  }

  changeGoal(input: Input) {
    const next = checked(input, {
      label: (v) => text(v),
      source: (v) => oneOf(v, ["subscribers", "likes", "manual"] as const),
      current: (v) => whole(v, 0, 1e9),
      target: (v) => whole(v, 1, 1e9),
    });
    this.saved.goal = { ...this.saved.goal, ...next } as Saved["goal"];
    this.changed();
  }

  /** Auto mode: pins the values on top of the game's. Manual mode: simply sets them. */
  changeRun(input: Input) {
    const next = checked(input, runChecks);
    if (this.saved.source === "auto") Object.assign(this.saved.pinned.run, next);
    else Object.assign(this.saved.manual.run, next);
    this.changed();
  }

  changeMon(id: string, input: Input) {
    const next = checked(input, monChecks) as MonEdit;
    if (this.saved.source === "auto") {
      if (!this.game?.team.some((m) => m.id === id)) throw new BadInput("That Pokémon isn't in the party any more");
      this.saved.pinned.team[id] = { ...this.saved.pinned.team[id], ...next };
    } else Object.assign(this.manualMon(id), next);
    this.changed();
  }

  /** Goes back to the game's own values, for one Pokémon or for the run info. */
  unpin(target: string) {
    if (target === "run") this.saved.pinned.run = {};
    else delete this.saved.pinned.team[target];
    this.changed();
  }

  addMon(dexId: unknown) {
    this.manualOnly();
    if (this.saved.manual.team.length >= 6) throw new BadInput("The team is full");
    this.saved.manual.team.push({
      id: `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      dex: monChecks.dex(dexId) as number,
      nickname: "", level: 5, hp: 20, maxHp: 20, status: "", item: "", ability: "", nature: "", gender: "", shiny: false, egg: false, exp: null, moves: [],
    });
    this.changed();
  }

  removeMon(id: string) {
    this.manualOnly();
    this.manualMon(id);
    this.saved.manual.team = this.saved.manual.team.filter((m) => m.id !== id);
    this.changed();
  }

  /** Swaps a Pokémon with its neighbour: -1 for left, 1 for right. */
  moveMon(id: string, by: number) {
    this.manualOnly();
    const { team } = this.saved.manual;
    const from = team.indexOf(this.manualMon(id));
    const to = from + Math.sign(by);
    if (to < 0 || to >= team.length) return;
    [team[from], team[to]] = [team[to], team[from]];
    this.changed();
  }

  /** Picks which Pokémon the spotlight shows as fighting. Null means nobody is. */
  setActive(id: string | null) {
    this.manualOnly();
    this.saved.manual.activeId = id === null ? null : this.manualMon(id).id;
    this.changed();
  }

  /** Copies what the overlay shows now into Manual mode and switches to it, so you can take over mid-stream. */
  takeOver() {
    const { team, run, activeId } = this.view();
    this.saved.manual = { team: team.map(({ species: _s, types: _t, pinned: _p, ...mon }) => mon), run: structuredClone(run), activeId };
    this.saved.source = "manual";
    this.changed();
  }

  private manualOnly() {
    if (this.saved.source !== "manual") throw new BadInput("Switch to Manual mode first");
  }

  private manualMon(id: string): Mon {
    const mon = this.saved.manual.team.find((m) => m.id === id);
    if (!mon) throw new BadInput("That Pokémon isn't in the team any more");
    return mon;
  }
}
