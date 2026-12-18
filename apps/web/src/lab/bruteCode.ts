import {
  bitsToHex,
  hexToChoices,
  isValidGfx,
  isValidSeedId,
  MAX_LAB_LEVEL,
  type Choice,
  type SpecBrute,
} from "@mybrute/engine";

// Brutes are exported as JSON: everything needed to rebuild one (its id seeds the destiny; level-ups and choices
// replay its progression; gfx is its look). "level" is there for people reading it; levelUps is what counts.
// The older one-line "MYBRUTE1:" codes still import.

export const FORMAT = "mybrute-brute";

/** A brute as plain JSON data (the team is not included). */
export function bruteToJson(b: SpecBrute) {
  return {
    format: FORMAT,
    version: 1,
    name: b.name,
    id: b.id,
    level: b.levelUps + 1,
    levelUps: b.levelUps,
    gfx: b.gfx,
    choices: b.choices.slice(0, b.levelUps),
    ...(b.avoid?.length ? { avoid: b.avoid } : {}),
  };
}

/** One brute as pretty-printed JSON text. */
export const exportBrute = (b: SpecBrute) => JSON.stringify(bruteToJson(b), null, 2);

/** Several brutes as one JSON array. */
export const exportBrutes = (brutes: SpecBrute[]) => JSON.stringify(brutes.map(bruteToJson), null, 2);

/** Reads one brute from parsed JSON. Throws an Error with a readable message when it can't. */
export function bruteFromJson(d: unknown, team: 0 | 1 = 0): SpecBrute {
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("That isn't a brute.");
  const o = d as Record<string, unknown>;
  if (o.format !== undefined && o.format !== FORMAT) throw new Error(`Unknown format "${String(o.format)}".`);
  const { name, id, gfx, choices, avoid } = o;
  // levelUps wins; a hand-written file may give only the level
  const levelUps = o.levelUps ?? (Number.isInteger(o.level) ? (o.level as number) - 1 : undefined);
  if (typeof name !== "string" || !name.trim()) throw new Error("The brute has no name.");
  if (!isValidSeedId(id)) throw new Error("The brute has an invalid id.");
  if (!Number.isInteger(levelUps) || (levelUps as number) < 0 || (levelUps as number) >= MAX_LAB_LEVEL)
    throw new Error("The brute has an invalid level.");
  if (typeof gfx !== "string" || !isValidGfx(gfx)) throw new Error("The brute has an invalid gfx (appearance).");
  const n = levelUps as number;
  if (choices !== undefined && !(Array.isArray(choices) && choices.every((c) => c === 0 || c === 1)))
    throw new Error("The brute's choices must be a list of 0 and 1.");
  // missing choices are first options, as in the game; extra ones beyond levelUps are dropped
  const picks: Choice[] = Array.from({ length: n }, (_, i) => ((choices as Choice[] | undefined)?.[i] ?? 0));
  const brute: SpecBrute = { name: name.slice(0, 40), id: id as number, team, levelUps: n, gfx, choices: picks };
  if (Array.isArray(avoid) && avoid.length && avoid.every((x) => typeof x === "string")) brute.avoid = avoid as string[];
  return brute;
}

const PREFIX = "MYBRUTE1:";

const fromB64 = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** Reads an old one-line "MYBRUTE1:" code. Throws an Error with a readable message when it isn't one. */
export function importBrute(text: string, team: 0 | 1 = 0): SpecBrute {
  const t = text.trim().replace(/\s+/g, "");
  if (!t.startsWith(PREFIX)) throw new Error("That isn't a brute code.");
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(fromB64(t.slice(PREFIX.length)));
  } catch {
    throw new Error("That brute code is damaged.");
  }
  if (!d || typeof d !== "object") throw new Error("That brute code is damaged.");
  const { n, i, l, g, c, a } = d;
  if (typeof n !== "string" || !n.trim()) throw new Error("The brute code has no name.");
  if (!isValidSeedId(i)) throw new Error("The brute code has an invalid id.");
  if (!Number.isInteger(l) || (l as number) < 0 || (l as number) >= MAX_LAB_LEVEL)
    throw new Error("The brute code has an invalid level.");
  if (typeof g !== "string" || typeof c !== "string")
    throw new Error("The brute code is incomplete.");
  const brute: SpecBrute = {
    name: n.slice(0, 40),
    id: i,
    team,
    levelUps: l as number,
    gfx: g,
    choices: hexToChoices(c, l as number),
  };
  if (Array.isArray(a) && a.every((x) => typeof x === "string") && a.length)
    brute.avoid = a as string[];
  return brute;
}

/**
 * Reads pasted brutes: a JSON brute, a JSON list of brutes, or any number of old "MYBRUTE1:" codes.
 * Every brute that reads fine is returned; each broken one gives an error naming its position.
 */
export function importBrutes(text: string, team: 0 | 1 = 0): { brutes: SpecBrute[]; errors: string[] } {
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    let data: unknown;
    try {
      data = JSON.parse(t);
    } catch {
      return { brutes: [], errors: ["That JSON is damaged (it doesn't parse)."] };
    }
    const list = Array.isArray(data) ? data : [data];
    const brutes: SpecBrute[] = [];
    const errors: string[] = [];
    list.forEach((d, n) => {
      try {
        brutes.push(bruteFromJson(d, team));
      } catch (e) {
        errors.push(list.length > 1 ? `Brute ${n + 1}: ${(e as Error).message}` : (e as Error).message);
      }
    });
    if (!list.length) errors.push("The list is empty.");
    return { brutes, errors };
  }
  // codes are base64url after the prefix, so they never contain ":" or spaces: cutting at each prefix finds them
  const [junk, ...codes] = text.replace(/\s+/g, "").split(PREFIX);
  if (!codes.length) return { brutes: [], errors: [t ? "That isn't brute JSON (or an old brute code)." : "Paste brute JSON."] };
  const brutes: SpecBrute[] = [];
  const errors: string[] = junk ? ["Text before the first code was ignored."] : [];
  codes.forEach((c, n) => {
    try {
      brutes.push(importBrute(PREFIX + c, team));
    } catch (e) {
      errors.push(codes.length > 1 ? `Code ${n + 1}: ${(e as Error).message}` : (e as Error).message);
    }
  });
  return { brutes, errors };
}
