// NPC brutes (config/classic.toml [npc_types], [weapon_tiers], [tournament.mix]). Every NPC is built by the original
// progression from its id; the type only decides which of the two offered rewards it takes at each level-up.
import { applyAvoid, BONUSES, bonusKey, type Choice } from "@mybrute/engine";
import { CLASSIC, type Mix, type NpcTypeName } from "./classic-config";
import { TOP_RANK } from "./rules";

const kindOf = new Map(BONUSES.map((b) => [b.id, b.kind]));

/** The rewards a type refuses: weapons outside its allowed tiers, and its refused skills. Built once per type. */
const refused = new Map((Object.keys(CLASSIC.npcTypes) as NpcTypeName[]).map((name) => {
  const t = CLASSIC.npcTypes[name];
  const allowed = new Set((t.allowedTiers ?? Object.keys(CLASSIC.weaponTiers)).flatMap((tier) => CLASSIC.weaponTiers[tier]));
  const weapons = t.allowedTiers === null ? [] : BONUSES.filter((b) => b.kind === "Weapons" && !allowed.has(b.id)).map((b) => bonusKey(b.kind, b.id));
  return [name, new Set([...weapons, ...t.refuseSkills.map((id) => bonusKey(kindOf.get(id)!, id))])];
}));

/**
 * The level-up choices of an NPC of this type. "Refusing" a reward means taking option 1, which is always stats when
 * option 0 is a reward, so a refused reward is never taken. Starting weapons aren't level-ups, so they're never filtered.
 */
export function npcChoices(type: NpcTypeName, seedId: number, levelUps: number, rand: (n: number) => number): Choice[] {
  const t = CLASSIC.npcTypes[type];
  const start = Array.from({ length: levelUps }, () => (t.choice === "random" ? rand(2) : 0) as Choice);
  const avoid = refused.get(type)!;
  return avoid.size ? applyAvoid(seedId, levelUps, start, avoid).choices : start;
}

/** The mix for a rank: its band's shares, or the legend mix at the top rank. */
export function mixFor(rank: number): Mix {
  if (rank === TOP_RANK) return CLASSIC.legend.npcMix;
  return CLASSIC.tournament.mix.bands.find((b) => rank >= b.ranks[0] && rank <= b.ranks[1])!;
}

/**
 * The types of a bracket's `count` NPCs: fixed counts from the rank's mix (not a roll per brute), in random order.
 * The easy share is split between random and first choice; a 16 bracket always holds at least one elite.
 */
export function bracketTypes(rank: number, count: number, rand: (n: number) => number): NpcTypeName[] {
  const m = mixFor(rank);
  const { easySplit, minEliteIn16 } = CLASSIC.tournament.mix;
  let elite = Math.round(m.elite * count);
  if (count === 15) elite = Math.max(elite, minEliteIn16); // 15 NPCs + the brute = a 16 bracket
  const strong = Math.min(Math.round(m.strong * count), count - elite);
  const easy = count - elite - strong;
  const random = Math.round(easy * easySplit.random);
  const types: NpcTypeName[] = [
    ...Array<NpcTypeName>(elite).fill("elite"), ...Array<NpcTypeName>(strong).fill("strong"),
    ...Array<NpcTypeName>(random).fill("random"), ...Array<NpcTypeName>(easy - random).fill("first_choice"),
  ];
  for (let i = types.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [types[i], types[j]] = [types[j], types[i]];
  }
  return types;
}
