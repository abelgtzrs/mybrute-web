// Lookup tables. Both files are made by scripts/build-data.mjs.
import dexJson from "../data/dex.json" with { type: "json" };
import gen3Json from "../data/gen3.json" with { type: "json" };

export interface MoveInfo { name: string; type: string; pp: number }
interface Gen3 {
  species: Record<string, { dex: number; growth: string; gender: number; abilities: number[] }>;
  moves: (MoveInfo | null)[];
  abilities: (string | null)[];
  items: string[];
  places: string[];
  experience: Record<string, number[]>;
}

export const dex = dexJson as Record<string, { name: string; types: string[] }>;
export const gen3 = gen3Json as unknown as Gen3;

const moveByName = new Map(gen3.moves.filter((m) => m !== null).map((m) => [m.name.toLowerCase(), m]));
export const findMove = (name: string) => moveByName.get(name.trim().toLowerCase());
