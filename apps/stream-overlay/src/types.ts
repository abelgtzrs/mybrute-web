// The shapes of data passed between the emulator reader, the store and the web pages.

export type Status = "" | "sleep" | "poison" | "burn" | "freeze" | "paralysis";

export interface Move { name: string; type: string; pp: number | null; maxPp: number | null }

export interface Mon {
  /** Stays the same when you reorder your party, so fixes made in the control panel follow the Pokémon. */
  id: string;
  dex: number; // National Dex number
  nickname: string; // empty when it has none
  level: number;
  hp: number;
  maxHp: number;
  status: Status;
  item: string;
  ability: string;
  nature: string;
  gender: "" | "male" | "female";
  shiny: boolean;
  egg: boolean;
  /** Progress towards the next level, 0-100. Null when unknown. */
  exp: number | null;
  moves: Move[];
}

export interface Run {
  game: string;
  trainer: string;
  badges: boolean[]; // always 8
  location: string;
  playtime: string; // "12:34"
  money: number | null;
  caught: number | null;
  /** The next big fight and its highest level, e.g. "Brock", 14. */
  nextFight: string;
  levelCap: number | null;
}

/** What the emulator told us at one moment. */
export interface GameSnapshot { team: Mon[]; run: Run; activeId: string | null }

export interface ChatMessage { id: string; authorId: string; author: string; role: "" | "member" | "mod" | "owner"; text: string }
export interface Alert { title: string; text: string }

export const emptyRun = (): Run => ({
  game: "", trainer: "", badges: Array(8).fill(false), location: "", playtime: "", money: null, caught: null, nextFight: "", levelCap: null,
});
