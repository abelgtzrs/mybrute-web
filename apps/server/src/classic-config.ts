// Loads apps/server/config/classic.toml: every Classic Mode design number lives there (see the decisions doc next
// to it). Read once when the server starts; anything missing or out of range stops the start with a clear message.
// Only the sections the server already uses are checked here; later stages add theirs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "smol-toml";
import { BONUSES } from "@mybrute/engine";
import { config } from "./config";

export interface RankRow { id: number; name: string; npcLevels: [number, number]; divisions: number; icon: string; arena: number }
export type NpcTypeName = "random" | "first_choice" | "strong" | "elite" | "boss_pool";
/** How an NPC picks level-ups: always option 0 (or at random), taking option 1 when option 0 is a refused reward. */
export interface NpcType { choice: "random" | "first"; allowedTiers: string[] | null; refuseSkills: string[] }
/** What a training opponent is: another player's brute, or an NPC of one of these types. */
export type OfferCategory = "real" | "random" | "first_choice" | "strong" | "elite";
export interface Mix { easy: number; strong: number; elite: number }

export interface ClassicConfig {
  xpCurve: { earlyUntilLevel: number; earlyMultiplier: number; lateBase: number; lateStep: number };
  ranks: RankRow[]; // ranks 0–22, in order
  legend: { rankId: number; name: string; icon: string; arena: number; gateLevel: number; startLevels: [number, number]; stepPerTier: number; titlesPerTier: number; bracketMax: number; npcMix: Mix };
  tournament: {
    unlockLevel: number; xpPerFightWon: number; titleXp: number; bracketStart: number; doubleEvery: number; bracketMax: number;
    mix: { bands: (Mix & { ranks: [number, number] })[]; easySplit: { random: number; firstChoice: number }; minEliteIn16: number };
  };
  npcTypes: Record<NpcTypeName, NpcType>;
  training: {
    listShown: { real: number; first_choice: number; strong: number; elite: number }; // slots, in this order
    winXp: Record<OfferCategory, number>; lossXp: number; strongLevelBonus: number; eliteLevelBonus: number;
    eliteCapEnabled: boolean; eliteCap: number; realLevelRange: [number, number]; realInactiveDays: number;
  };
  weaponTiers: Record<string, string[]>;
  slots: { unlockAtRanks: number[]; max: number };
  feed: { everyoneRankUpMinRank: number; retentionDays: number };
  challenges: { perAccountPerDay: number; perTargetPerDay: number; boardMaxLevelsBelow: number; boardLoserAccountMinLevel: number };
  boss: {
    unlockLevel: number; attemptsPerDay: number; levelBonus: number; winXp: number; lossXp: number;
    streakStep: number; lossesPerDrop: number; dropLevels: number; floorBelowBase: number; bracketSize: number;
  };
  timeCapsule: { maxCharges: number; levelsPerCharge: number; minLevel: number; boostMultiplier: number; chargesPerRankUp: number; chargesPerLegendTier: number; safetyNetDays: number; launchCharges: number };
  rankings: { rebuildTimes: string[]; hideInactiveDays: number }; // rebuildTimes: "HH:MM" Paris time, sorted
  tower: { enabled: boolean; triesPerWeek: number; floorStep: number; floorStepMin: number; maxFloors: number; npcType: NpcTypeName; unlockLevel: number; podium: number };
}

type Table = Record<string, unknown>;

/** Turns the parsed file into checked, typed settings. Throws naming the first bad key. */
export function readClassicConfig(raw: Table): ClassicConfig {
  const table = (t: Table, key: string): Table => {
    const v = t[key];
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`classic.toml: [${key}] is missing`);
    return v as Table;
  };
  const int = (t: Table, key: string, min = 0): number => {
    const v = t[key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min) throw new Error(`classic.toml: ${key} must be a whole number of at least ${min}`);
    return v;
  };
  const num = (t: Table, key: string, min = 0): number => {
    const v = t[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min) throw new Error(`classic.toml: ${key} must be a number of at least ${min}`);
    return v;
  };
  const text = (t: Table, key: string): string => {
    const v = t[key];
    if (typeof v !== "string" || !v) throw new Error(`classic.toml: ${key} must be text`);
    return v;
  };
  const share = (t: Table, key: string): number => {
    const v = num(t, key);
    if (v > 1) throw new Error(`classic.toml: ${key} is a share from 0 to 1`);
    return v;
  };
  const mix = (t: Table, where: string): Mix => {
    const m = { easy: share(t, "easy"), strong: share(t, "strong"), elite: share(t, "elite") };
    if (Math.abs(m.easy + m.strong + m.elite - 1) > 1e-9) throw new Error(`classic.toml: the ${where} mix must add up to 1`);
    return m;
  };
  const range = (t: Table, key: string): [number, number] => {
    const v = t[key];
    if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => Number.isInteger(n) && n >= 1) || v[0] > v[1]) {
      throw new Error(`classic.toml: ${key} must be [lowest, highest] levels`);
    }
    return [v[0], v[1]];
  };

  const xp = table(raw, "xp_curve");
  const rows = raw.rank;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("classic.toml: no [[rank]] entries");
  const ranks = rows.map((r: Table, i): RankRow => {
    if (r.id !== i) throw new Error(`classic.toml: rank entries must be listed in order from id 0 (entry ${i} has id ${String(r.id)})`);
    return { id: i, name: text(r, "name"), npcLevels: range(r, "npc_levels"), divisions: int(r, "divisions", 1), icon: text(r, "icon"), arena: int(r, "arena") };
  });
  const lg = table(raw, "legend");
  const legend = {
    rankId: int(lg, "rank_id"), name: text(lg, "name"), icon: text(lg, "icon"), arena: int(lg, "arena"), gateLevel: int(lg, "gate_level", 1),
    startLevels: range(lg, "start_levels"), stepPerTier: int(lg, "step_per_tier"), titlesPerTier: int(lg, "titles_per_tier", 1), bracketMax: int(lg, "bracket_max", 2),
    npcMix: mix(table(lg, "npc_mix"), "legend"),
  };
  if (legend.rankId !== ranks.length) throw new Error(`classic.toml: legend rank_id must be ${ranks.length}, right after the last [[rank]]`);
  const t = table(raw, "tournament");
  const tc = table(raw, "time_capsule");
  const tm = table(t, "mix");
  const rawBands = tm.bands;
  if (!Array.isArray(rawBands) || rawBands.length === 0) throw new Error("classic.toml: tournament.mix.bands is missing");
  const bands = rawBands.map((b: Table, i) => {
    const r = b.ranks;
    if (!Array.isArray(r) || r.length !== 2 || !r.every((n) => Number.isInteger(n) && n >= 0) || r[0] > r[1]) throw new Error("classic.toml: each mix band needs ranks = [first, last]");
    return { ranks: [r[0], r[1]] as [number, number], ...mix(b, `band ${i + 1}`) };
  });
  bands.forEach((b, i) => {
    if (b.ranks[0] !== (i === 0 ? 0 : bands[i - 1].ranks[1] + 1)) throw new Error("classic.toml: tournament.mix.bands must cover ranks in order with no gap");
  });
  if (bands.at(-1)!.ranks[1] !== ranks.length - 1) throw new Error(`classic.toml: tournament.mix.bands must end at rank ${ranks.length - 1}`);
  const split = table(tm, "easy_split");
  const easySplit = { random: share(split, "random"), firstChoice: share(split, "first_choice") };
  if (Math.abs(easySplit.random + easySplit.firstChoice - 1) > 1e-9) throw new Error("classic.toml: easy_split must add up to 1");

  const engineIds = new Set(BONUSES.map((b) => b.id));
  const engineWeapons = new Set(BONUSES.filter((b) => b.kind === "Weapons").map((b) => b.id));
  const wt = table(raw, "weapon_tiers");
  const weaponTiers: Record<string, string[]> = {};
  for (const [tier, ids] of Object.entries(wt)) {
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string" && engineWeapons.has(id))) throw new Error(`classic.toml: weapon tier ${tier} lists a weapon the engine doesn't have`);
    weaponTiers[tier] = ids as string[];
  }
  const types = table(raw, "npc_types");
  const npcType = (name: NpcTypeName, seen: string[] = []): NpcType => {
    const t0 = table(types, name);
    if (typeof t0.same_as === "string") {
      if (seen.includes(t0.same_as)) throw new Error(`classic.toml: npc_types.${name} same_as loops`);
      return npcType(t0.same_as as NpcTypeName, [...seen, name]);
    }
    const choice = t0.choice;
    if (choice !== "random" && choice !== "first") throw new Error(`classic.toml: npc_types.${name}.choice is "random" or "first"`);
    const tiers = t0.allowed_tiers === undefined ? null : t0.allowed_tiers;
    if (tiers !== null && (!Array.isArray(tiers) || !tiers.every((x) => typeof x === "string" && x in weaponTiers))) throw new Error(`classic.toml: npc_types.${name}.allowed_tiers names a tier that isn't in [weapon_tiers]`);
    const skills = t0.refuse_skills ?? [];
    if (!Array.isArray(skills) || !skills.every((x) => typeof x === "string" && engineIds.has(x))) throw new Error(`classic.toml: npc_types.${name}.refuse_skills names a skill the engine doesn't have`);
    return { choice, allowedTiers: tiers as string[] | null, refuseSkills: skills as string[] };
  };
  const npcTypes = Object.fromEntries((["random", "first_choice", "strong", "elite", "boss_pool"] as const).map((n) => [n, npcType(n)])) as Record<NpcTypeName, NpcType>;

  const tr = table(raw, "training");
  const shown = table(tr, "list_shown");
  const win = table(tr, "win_xp");
  const real = table(tr, "real_slots");
  const lr = real.level_range;
  if (!Array.isArray(lr) || lr.length !== 2 || !lr.every(Number.isInteger) || lr[0] > lr[1]) throw new Error("classic.toml: training.real_slots.level_range must be [below, above]");
  if (typeof tr.elite_cap_enabled !== "boolean") throw new Error("classic.toml: training.elite_cap_enabled must be true or false");
  const training = {
    listShown: { real: int(shown, "real"), first_choice: int(shown, "first_choice"), strong: int(shown, "strong"), elite: int(shown, "elite") },
    winXp: { real: int(win, "real"), random: int(win, "random"), first_choice: int(win, "first_choice"), strong: int(win, "strong"), elite: int(win, "elite") },
    lossXp: int(tr, "loss_xp"), strongLevelBonus: num(tr, "strong_level_bonus"), eliteLevelBonus: num(tr, "elite_level_bonus"),
    eliteCapEnabled: tr.elite_cap_enabled, eliteCap: int(tr, "elite_cap"),
    realLevelRange: [lr[0], lr[1]] as [number, number], realInactiveDays: int(real, "exclude_inactive_days", 1),
  };

  const sl = table(raw, "slots");
  const unlock = sl.unlock_at_ranks;
  if (!Array.isArray(unlock) || !unlock.every((r) => Number.isInteger(r) && r > 0 && r < ranks.length + 1)) throw new Error("classic.toml: slots.unlock_at_ranks lists rank numbers");
  const slots = { unlockAtRanks: unlock as number[], max: int(sl, "max", 1) };
  const fd = table(table(raw, "home"), "feed");
  const feed = { everyoneRankUpMinRank: int(fd, "everyone_rank_up_min_rank"), retentionDays: int(fd, "retention_days", 1) };
  const tw = table(raw, "tower");
  if (typeof tw.enabled !== "boolean") throw new Error("classic.toml: tower.enabled must be true or false");
  if (typeof tw.npc_type !== "string" || !(tw.npc_type in npcTypes)) throw new Error("classic.toml: tower.npc_type must name an [npc_types] entry");
  const tower = {
    enabled: tw.enabled, triesPerWeek: int(tw, "tries_per_week", 1), floorStep: num(tw, "floor_step"), floorStepMin: int(tw, "floor_step_min", 1),
    maxFloors: int(tw, "max_floors", 1), npcType: tw.npc_type as NpcTypeName, unlockLevel: int(tw, "unlock_level", 1), podium: int(tw, "podium", 1),
  };
  const ch = table(raw, "challenges");
  const chb = table(ch, "board");
  const challenges = {
    perAccountPerDay: int(ch, "per_account_per_day", 1), perTargetPerDay: int(ch, "per_target_per_day", 1),
    boardMaxLevelsBelow: int(chb, "max_levels_below"), boardLoserAccountMinLevel: int(chb, "loser_account_min_level", 1),
  };
  const bs = table(raw, "boss");
  const boss = {
    unlockLevel: int(bs, "unlock_level", 1), attemptsPerDay: int(bs, "attempts_per_day", 1), levelBonus: num(bs, "level_bonus"),
    winXp: int(bs, "win_xp"), lossXp: int(bs, "loss_xp"), streakStep: int(bs, "streak_step"), lossesPerDrop: int(bs, "losses_per_drop", 1),
    dropLevels: int(bs, "drop_levels"), floorBelowBase: share(bs, "floor_below_base"), bracketSize: int(bs, "bracket_size", 2),
  };
  if (boss.bracketSize & (boss.bracketSize - 1)) throw new Error("classic.toml: boss.bracket_size must be a power of 2");

  const rk = table(raw, "rankings");
  const times = rk.rebuild_times;
  if (!Array.isArray(times) || times.length === 0 || !times.every((x) => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x))) {
    throw new Error('classic.toml: rebuild_times must list times like "00:00"');
  }
  return {
    xpCurve: { earlyUntilLevel: int(xp, "early_until_level", 1), earlyMultiplier: int(xp, "early_multiplier", 1), lateBase: int(xp, "late_base", 1), lateStep: int(xp, "late_step", 1) },
    ranks, legend,
    tournament: {
      unlockLevel: int(t, "unlock_level", 1), xpPerFightWon: int(t, "xp_per_fight_won"), titleXp: int(t, "title_xp"),
      bracketStart: int(t, "bracket_start", 2), doubleEvery: int(t, "double_every", 1), bracketMax: int(t, "bracket_max", 2),
      mix: { bands, easySplit, minEliteIn16: int(tm, "min_elite_in_16") },
    },
    npcTypes, weaponTiers, training, boss, challenges, slots, feed, tower,
    timeCapsule: {
      maxCharges: int(tc, "max_charges"), levelsPerCharge: int(tc, "levels_per_charge", 1), minLevel: int(tc, "min_level", 1),
      boostMultiplier: num(tc, "boost_multiplier", 1), chargesPerRankUp: int(tc, "charges_per_rank_up"), chargesPerLegendTier: int(tc, "charges_per_legend_tier"),
      safetyNetDays: int(tc, "safety_net_days", 1), launchCharges: int(tc, "launch_charges"),
    },
    rankings: { rebuildTimes: [...(times as string[])].sort(), hideInactiveDays: int(rk, "hide_inactive_days", 1) },
  };
}

export const CLASSIC: ClassicConfig = readClassicConfig(parse(readFileSync(join(config.serverRoot, "config/classic.toml"), "utf8")) as Table);
