// Watches the small file that bizhawk/overlay.lua writes and turns it into game snapshots.
import { readFile, stat } from "node:fs/promises";
import { decodeFireRedLeafGreen } from "./gen3.js";
import type { GameSnapshot } from "./types.js";

/** Which decoder understands which game code, and how many bytes it needs. Add DS games here later. */
const FRLG = {
  decode: decodeFireRedLeafGreen,
  sizes: { partyCount: 1, party: 600, mapSection: 1, battle: 1, battlerIndex: 2, trainer: 0x90, secretKey: 4, money: 4, badges: 2 } as Record<string, number>,
};
const GAMES: Record<string, typeof FRLG> = { BPRE: FRLG, BPGE: FRLG };

/** Returns null for unfinished, damaged or unknown files. */
export function parseGameFile(text: string): GameSnapshot | null {
  const lines = text.trim().split(/\r?\n/);
  if (lines[0] !== "overlay 1" || lines.at(-1) !== "end") return null;
  const values = Object.fromEntries(lines.slice(1, -1).map((l) => l.split(" ") as [string, string]));
  const game = GAMES[values.game];
  if (!game) return null;
  const data: Record<string, Buffer> = {};
  for (const [name, size] of Object.entries(game.sizes)) {
    data[name] = Buffer.from(values[name] ?? "", "hex");
    if (data[name].length !== size) return null;
  }
  return game.decode(values.game, data);
}

/** The script writes at least every 2 seconds, so this much silence means it is paused or closed. */
const SILENCE_MS = 6000;

/**
 * Checks the file 5 times a second. (Node's built-in file watching is unreliable on Windows.)
 * Calls `onSnapshot` for new game data and `onConnected` when the script starts or stops.
 */
export function watchGameFile(path: string, onSnapshot: (s: GameSnapshot) => void, onConnected: (connected: boolean) => void): () => void {
  let lastWrite = 0;
  let connected = false;
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const written = (await stat(path).catch(() => null))?.mtimeMs ?? 0;
      const fresh = Date.now() - written < SILENCE_MS;
      if (fresh !== connected) onConnected((connected = fresh));
      if (!fresh || written === lastWrite) return;
      const snapshot = parseGameFile(await readFile(path, "utf8"));
      if (!snapshot) return; // try again on the next check
      lastWrite = written;
      onSnapshot(snapshot);
    } catch {
      // The script may be writing right now; the next check will get it.
    } finally {
      busy = false;
    }
  }, 200);
  return () => clearInterval(timer);
}
