// ENUM_ORDER is read from glad.js's own enum lists; the inventory art is laid out in this order.
import { describe, expect, it } from "vitest";
import { BONUSES, ENUM_ORDER, GladAPI, WEAPON_STATS } from "../src";

describe("ENUM_ORDER", () => {
  it("has the sizes the original inventory uses", () => {
    expect(ENUM_ORDER.Permanent).toHaveLength(27);
    expect(ENUM_ORDER.Super).toHaveLength(10);
    expect(ENUM_ORDER.Talent).toHaveLength(5);
    expect(ENUM_ORDER.Followers).toHaveLength(5);
    expect(ENUM_ORDER.Weapons).toHaveLength(28);
    expect(ENUM_ORDER.Weapons.slice(0, 3)).toEqual(["HANDS", "KNIFE", "SWORD"]);
  });

  it("lists every reward the progression can offer", () => {
    for (const b of BONUSES) expect(ENUM_ORDER[b.kind]).toContain(b.id);
    // every reward is in exactly one list; the only enum entries that are never rewards are HANDS and FANGS
    const offered = new Set(BONUSES.map((b) => `${b.kind}:${b.id}`));
    const never = Object.entries(ENUM_ORDER).flatMap(([kind, ids]) => ids.filter((id) => !offered.has(`${kind}:${id}`)).map((id) => `${kind}:${id}`));
    expect(never.sort()).toEqual(["Weapons:FANGS", "Weapons:HANDS"]);
  });

  it("names what GladAPI.describe returns", () => {
    for (let id = 1; id <= 300; id++) {
      const { fin } = GladAPI.describe(id, 60, Array(60).fill(id % 2));
      for (const [list, kind] of [[fin.perms, "Permanent"], [fin.supers, "Super"], [fin.talents, "Talent"], [fin.followers, "Followers"], [fin.weapons, "Weapons"]] as const)
        for (const name of list) expect(ENUM_ORDER[kind]).toContain(name);
    }
  });
});

describe("WEAPON_STATS", () => {
  it("has the numbers of Data.WEAPONS for every weapon", () => {
    expect(Object.keys(WEAPON_STATS).sort()).toEqual([...ENUM_ORDER.Weapons].sort());
    expect(WEAPON_STATS.HAMMER).toMatchObject({ damage: 55, tempo: 230, dodge: -40, parry: -50, combo: -40, thrown: false });
    expect(WEAPON_STATS.POIREAU).toMatchObject({ damage: 5, riposte: 100, accuracy: 100, pierce: 200, combo: 200 });
    expect(WEAPON_STATS.SHURIKEN).toMatchObject({ damage: 3, tempo: 12, thrown: true });
  });
});
