import type { FightSpec } from "@mybrute/engine";

/**
 * How a fight is shown. The original client.swf is made for one brute a side: with more, its full-size HUD panels
 * cover most of the arena. The team client (built by scripts/make-team-swf.mjs from the original files) shrinks the
 * panels (the `hud` FlashVar) and the fighters (a smaller copy of mini_perso.swf), more so the bigger the teams.
 */
export interface FightLayout {
  /** client file under /swf */
  swf: string;
  /** fighters' art file under /swf */
  mini: string;
  /** FlashVars to add to the payload's (empty for the original client) */
  extra: string;
}

// tuned by playing 2v2 to 5v5 in Ruffle; fighters' sizes must be among MINI_SIZES in scripts/make-team-swf.mjs
const BY_TEAM_SIZE: { hud: number; mini: number }[] = [
  { hud: 0.7, mini: 85 }, // 2 a side
  { hud: 0.5, mini: 70 }, // 3
  { hud: 0.4, mini: 60 }, // 4
  { hud: 0.33, mini: 50 }, // 5 and more
];

export function fightLayout(spec: Pick<FightSpec, "brutes">): FightLayout {
  const size = Math.max(0, ...[0, 1].map((t) => spec.brutes.filter((b) => b.team === t).length));
  if (size < 2) return { swf: "client.swf", mini: "mini_perso.swf", extra: "" };
  const { hud, mini } = BY_TEAM_SIZE[Math.min(size, 5) - 2];
  return { swf: "team/client-team.swf", mini: `team/mini_perso_${mini}.swf`, extra: `&hud=${hud}` };
}
