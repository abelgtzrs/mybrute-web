// Laboratory helper: steer a brute's level-up choices away from chosen rewards.
// Uses only the original progression (GladAPI.describe). In Gladiator.nextLevel a reward
// (weapon, skill, super, pet, talent) is always option 0 and option 1 is always a stat boost,
// so "avoid this reward" means "take option 1 at that level-up". Taking option 1 reseeds the
// brute's RNG, which changes every later offer, so each choice is made as the offer comes (pickChoices).
import { BONUSES } from "./generated/bonuses.js";
import { normalizeChoices, type Choice } from "./progression";
import { GladAPI, type LevelOption } from "./vendor";

export type BonusKind = (typeof BONUSES)[number]["kind"];
export { BONUSES };

/** Stable key for a reward, e.g. "Weapons:AXE" */
export const bonusKey = (kind: string, id: string) => `${kind}:${id}`;

export function isAvoided(opt: LevelOption, avoid: ReadonlySet<string>): boolean {
  return opt.t === "b" && avoid.has(bonusKey(opt.kind, opt.id));
}

/** Walks the original level-ups once; at each, `pick` sees the two offers and returns the option taken. */
export function pickChoices(id: number, levelUps: number, pick: (opts: [LevelOption, LevelOption], i: number) => Choice): Choice[] {
  const d = GladAPI.describe(id, levelUps, Object.assign([] as number[], { pick: (o0: LevelOption, o1: LevelOption, i: number) => pick([o0, o1], i) }));
  if (!d.check) throw new Error("pickChoices: replay disagrees with Gladiator.setLevels");
  return d.levels.map((l) => l.bit);
}

/**
 * Returns the choices with option 1 taken wherever an avoided reward is offered as option 0.
 * Other choices are kept as they are. `forced` lists the level-up indexes that were changed.
 */
export function applyAvoid(id: number, levelUps: number, choices: readonly number[], avoid: Iterable<string>): { choices: Choice[]; forced: number[] } {
  const set = new Set(avoid);
  const out = normalizeChoices(choices, levelUps);
  const forced: number[] = [];
  if (!set.size || !levelUps) return { choices: out, forced };
  const picked = pickChoices(id, levelUps, (opts, i) => {
    if (out[i] === 1 || !isAvoided(opts[0], set)) return out[i];
    forced.push(i);
    return 1;
  });
  return { choices: picked, forced };
}
