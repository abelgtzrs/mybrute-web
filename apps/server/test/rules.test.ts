import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { readClassicConfig } from "../src/classic-config";
import {
  boosted,
  bracketSize,
  bruteNameProblem,
  capsuleChargesFor,
  capsuleMaxLevels,
  classicDay,
  fightsUsedToday,
  gateLevel,
  isWaiting,
  nextStep,
  npcRange,
  RANKS,
  rankInfo,
  requiredXp,
  TITLE_XP,
  TOP_RANK,
  xpFor,
} from "../src/rules";

describe("Classic rules", () => {
  it("requires level × 2 XP up to level 30, then 60 plus one every 2 levels", () => {
    expect([1, 10, 30, 31, 32, 50, 100, 150, 200, 250].map(requiredXp)).toEqual([2, 20, 60, 60, 61, 70, 95, 120, 145, 170]);
    expect(() => requiredXp(0)).toThrow();
    // the decisions doc's "total XP to reach" column
    const total = (level: number) => Array.from({ length: level - 1 }, (_, i) => requiredXp(i + 1)).reduce((a, b) => a + b, 0);
    expect([10, 30, 50, 100, 150, 200, 250].map(total)).toEqual([90, 870, 2160, 6260, 11610, 18210, 26060]);
  });

  it("awards 2 XP for a win and 1 for a loss or a draw", () => {
    expect([xpFor("win", "real"), xpFor("win", "first_choice"), xpFor("win", "strong"), xpFor("win", "elite"), xpFor("loss", "elite"), xpFor("draw", "strong")]).toEqual([2, 2, 3, 4, 1, 1]);
  });

  it("uses Bordeaux days, including the summer-time offset", () => {
    expect(classicDay(new Date("2026-07-14T21:59:00Z"))).toBe("2026-07-14"); // 23:59 CEST
    expect(classicDay(new Date("2026-07-14T22:00:00Z"))).toBe("2026-07-15"); // 00:00 CEST
    expect(classicDay(new Date("2026-01-10T22:59:00Z"))).toBe("2026-01-10"); // 23:59 CET
    expect(classicDay(new Date("2026-01-10T23:00:00Z"))).toBe("2026-01-11"); // 00:00 CET
  });

  it("resets the daily count on a new day", () => {
    expect(fightsUsedToday("2026-10-18", 7, "2026-10-19")).toBe(0);
    expect(fightsUsedToday("2026-10-19", 7, "2026-10-19")).toBe(7);
    expect(fightsUsedToday(null, 0, "2026-10-19")).toBe(0);
  });

  it("validates brute names", () => {
    expect(bruteNameProblem("Warcott77")).toBeNull();
    expect(bruteNameProblem("Élodie Brûte")).toBeNull();
    expect(bruteNameProblem("x")).not.toBeNull();
    expect(bruteNameProblem("<script>")).not.toBeNull();
    expect(bruteNameProblem(" ")).not.toBeNull();
  });
});

describe("ranks", () => {
  it("has 23 ranks with growing divisions, then the top rank", () => {
    expect(RANKS.length).toBe(24);
    expect(TOP_RANK).toBe(23);
    expect(RANKS.slice(0, 23).map((r) => r.divisions)).toEqual([3, 3, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10, 10]);
    expect(RANKS.slice(0, 23).reduce((n, r) => n + r.divisions!, 0)).toBe(154);
    expect(RANKS[23].divisions).toBeNull();
    // each NPC range starts where the previous one ends
    for (let i = 1; i < RANKS.length; i++) expect(RANKS[i].npcMin).toBe(RANKS[i - 1].npcMax);
    expect([RANKS[11].name, RANKS[11].npcMin, RANKS[23].npcMin]).toEqual(["Brutal Legend", 100, 200]);
  });

  it("gates each rank at the bottom of its NPC range, and the top rank at 200", () => {
    expect([gateLevel(0), gateLevel(11), gateLevel(22), gateLevel(23)]).toEqual([10, 100, 192, 200]);
  });

  it("doubles brackets every two divisions up to 128, and per legend tier up to 256", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 9].map((t) => bracketSize(10, t))).toEqual([16, 16, 32, 32, 64, 64, 128, 128]);
    expect([0, 1, 2, 8, 9, 10, 18].map((t) => bracketSize(23, t))).toEqual([16, 16, 32, 256, 256, 16, 256]);
  });

  it("ranks up from the last division with a capsule charge, and counts legend tiers at the top", () => {
    expect(nextStep(0, 0)).toEqual({ rank: 0, titles: 1, charges: 0 });
    expect(nextStep(0, 2)).toEqual({ rank: 1, titles: 0, charges: 1 });
    expect(nextStep(22, 9)).toEqual({ rank: 23, titles: 0, charges: 1 });
    expect(nextStep(23, 8)).toEqual({ rank: 23, titles: 9, charges: 0 });
    expect(nextStep(23, 9)).toEqual({ rank: 23, titles: 10, charges: 1 });
  });

  it("raises legend NPCs 10 levels per tier", () => {
    expect([0, 9, 10, 50, 100].map((t) => npcRange(23, t))).toEqual([
      { min: 200, max: 230 }, { min: 200, max: 230 }, { min: 210, max: 240 }, { min: 250, max: 280 }, { min: 300, max: 330 },
    ]);
    expect(npcRange(5, 3)).toEqual({ min: 49, max: 58 });
  });

  it("shows legend positions as tier and division", () => {
    expect(rankInfo(23, 23)).toMatchObject({ tier: 2, division: 3, bracketSize: 32, next: { tier: 2, division: 4 } });
    expect(rankInfo(4, 3)).toMatchObject({ tier: null, division: 3, titlesNeeded: 4, gate: 40, next: { name: "Blazing Avenger", division: 0 } });
  });

  it("pays a flat title", () => {
    expect(TITLE_XP).toBe(10);
  });

  it("waits for a level-up unless the capsule holds it", () => {
    expect(isWaiting(40, 19)).toBe(true);
    expect(isWaiting(37, 19)).toBe(false);
    expect(isWaiting(999, 200)).toBe(true); // no cap
    expect(isWaiting(999, 20, true)).toBe(false);
  });
});

describe("time capsule", () => {
  it("rewinds 10 levels per charge, never below level 1", () => {
    expect([capsuleMaxLevels(50, 0), capsuleMaxLevels(50, 1), capsuleMaxLevels(50, 3), capsuleMaxLevels(6, 2)]).toEqual([0, 10, 30, 5]);
    expect([1, 10, 11, 25].map(capsuleChargesFor)).toEqual([1, 1, 2, 3]);
  });

  it("doubles XP only below the return level", () => {
    expect([boosted(2, 40, 50), boosted(2, 50, 50), boosted(2, 40, null)]).toEqual([4, 2, 2]);
  });
});

describe("classic.toml", () => {
  const raw = () => parse(readFileSync(new URL("../config/classic.toml", import.meta.url), "utf8")) as Record<string, unknown>;
  it("refuses a bad file, naming the key", () => {
    const bad = raw();
    (bad.tournament as Record<string, unknown>).title_xp = -1;
    expect(() => readClassicConfig(bad)).toThrow(/title_xp/);
    const unordered = raw();
    (unordered.rank as { id: number }[])[1].id = 5;
    expect(() => readClassicConfig(unordered)).toThrow(/in order/);
  });
});
