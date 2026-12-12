import { randomInt } from "node:crypto";
import { describe, expect, it } from "vitest";
import { describe as describeBrute } from "@mybrute/engine";
import { CLASSIC } from "../src/classic-config";
import { bracketTypes, mixFor, npcChoices } from "../src/npcs";
import { TOP_RANK } from "../src/rules";

const rand = (n: number) => randomInt(n);
const tierWeapons = (tiers: string[]) => new Set(tiers.flatMap((t) => CLASSIC.weaponTiers[t]));

describe("npcChoices", () => {
  it("first choice always takes option 0", () => {
    expect(npcChoices("first_choice", 4242, 30, rand)).toEqual(Array(30).fill(0));
  });

  it("strong and elite never take a refused weapon or skill at a level-up", () => {
    for (const type of ["strong", "elite"] as const) {
      const t = CLASSIC.npcTypes[type];
      const allowed = tierWeapons(t.allowedTiers!);
      for (let seed = 1000; seed < 1040; seed++) {
        const choices = npcChoices(type, seed, 80, rand);
        describeBrute(seed, 80, choices).levels.forEach((lv, i) => {
          const taken = lv.opts[choices[i]];
          if (taken.t !== "b") return;
          if (taken.kind === "Weapons") expect(allowed.has(taken.id), `${type} took ${taken.id}`).toBe(true);
          expect(t.refuseSkills).not.toContain(taken.id);
        });
      }
    }
  });

  it("builds a full top-rank bracket of elites fast enough", () => {
    const start = performance.now();
    for (let i = 0; i < 255; i++) npcChoices("elite", 5000 + i, 229, rand);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("bracketTypes", () => {
  const count = (types: string[], t: string) => types.filter((x) => x === t).length;

  it("uses fixed counts from the rank's band", () => {
    const types = bracketTypes(8, 63, rand); // band 6–11: 50% easy, 35% strong, 15% elite
    expect(types).toHaveLength(63);
    expect(count(types, "elite")).toBe(Math.round(0.15 * 63));
    expect(count(types, "strong")).toBe(Math.round(0.35 * 63));
    expect(count(types, "random") + count(types, "first_choice")).toBe(63 - Math.round(0.15 * 63) - Math.round(0.35 * 63));
  });

  it("puts at least one elite in a 16 bracket", () => {
    expect(count(bracketTypes(0, 15, rand), "elite")).toBe(1);
  });

  it("is all elite at the top rank", () => {
    expect(new Set(bracketTypes(TOP_RANK, 255, rand))).toEqual(new Set(["elite"]));
  });
});
