import { describe as suite, expect, it } from "vitest";
import { BONUSES, ENUM_ORDER, WEAPON_STATS, describe, hexToChoices } from "@mybrute/engine";
import * as art from "../src/inventory/art.generated";
import { composeInventory, ICON_COUNT, iconIndex, LAYOUT, ownedIcons, parseTip, tipId } from "../src/inventory/compose";
import { TEXTS } from "../src/inventory/texts.generated";
import { LANGUAGES, tipContent, type Texts } from "../src/inventory/tooltips";

const kitOf = (id: number, levelUps: number, choices: number[]) => describe(id, levelUps, choices).fin;
// brute 20208 at level 72 (it holds the bear and the panther), as the original inventory.swf draws it
const b20208 = kitOf(20208, 71, hexToChoices("50c59eb252a68b6c2f", 71));

suite("inventory art", () => {
  it("has one icon per permanent bonus, super and talent", () => {
    expect(ICON_COUNT).toBe(42);
    expect(art.ICONS).toHaveLength(42);
  });

  it("has a board slot for every weapon a brute can win", () => {
    const rewards = BONUSES.filter((b) => b.kind === "Weapons").map((b) => ENUM_ORDER.Weapons.indexOf(b.id));
    expect(art.WEAPONS.map((w) => w.id).sort((a, b) => a - b)).toEqual(rewards.sort((a, b) => a - b));
  });

  it("gives every reward icon its own place in the grid", () => {
    const places = BONUSES.filter((b) => b.kind === "Permanent" || b.kind === "Super" || b.kind === "Talent").map((b) => iconIndex(b.kind as "Permanent", b.id));
    expect(places.every((i) => i >= 0 && i < 42)).toBe(true);
    expect(new Set(places).size).toBe(42);
  });
});

suite("composeInventory", () => {
  it("lights the icons the original lit for brute 20208", () => {
    // read off a Ruffle screenshot of inventory.swf: row 1 cols 3, 4, 6; row 2 cols 1, 3, 4, 5, 6; and so on
    expect([...ownedIcons(b20208)].sort((a, b) => a - b)).toEqual([2, 3, 5, 7, 9, 10, 11, 12, 14, 18, 21, 30]);
  });

  it("draws every icon, faded when the brute lacks it, or only the owned ones", () => {
    const all = composeInventory(art, b20208);
    expect(all.match(/opacity="0.196"/g)).toHaveLength(42 - 12);
    const owned = composeInventory(art, b20208, { ownedOnly: true });
    expect(owned).not.toContain('opacity="0.196"');
    expect(owned.length).toBeLessThan(all.length);
  });

  it("draws the panther (not the bear) and a single dog for 20208", () => {
    const svg = composeInventory(art, b20208);
    expect(svg).toContain(art.PETS.panther);
    expect(svg).toContain(art.PETS.dog);
    expect(svg).not.toContain(art.PETS.bear);
    expect(svg).not.toContain(art.PETS.badge2);
  });

  it("labels two and three dogs", () => {
    const kit = (followers: string[]) => ({ ...b20208, followers });
    expect(composeInventory(art, kit(["DOG_0", "DOG_1"]))).toContain(art.PETS.badge2);
    expect(composeInventory(art, kit(["DOG_0", "DOG_1", "DOG_2"]))).toContain(art.PETS.badge3);
    expect(composeInventory(art, kit([]))).not.toContain(art.PETS.dog);
    expect(composeInventory(art, kit(["BEAR"]))).toContain(art.PETS.bear);
  });

  it("draws only the weapons the brute has", () => {
    const svg = composeInventory(art, { ...b20208, weapons: ["SWORD"] });
    const sword = art.WEAPONS.find((w) => w.id === ENUM_ORDER.Weapons.indexOf("SWORD"))!;
    const axe = art.WEAPONS.find((w) => w.id === ENUM_ORDER.Weapons.indexOf("AXE"))!;
    expect(svg).toContain(sword.svg);
    expect(svg).not.toContain(axe.svg);
  });
});

suite("tooltips", () => {
  const texts = TEXTS as Texts;

  it("has a name and a description for every icon in every language", () => {
    for (const { code } of LANGUAGES) for (let i = 0; i < ICON_COUNT; i++) {
      const c = tipContent({ kind: "icon", index: i }, texts, code);
      expect(c?.title.length, `${code} icon ${i}`).toBeGreaterThan(1);
      expect(c?.text?.length, `${code} icon ${i}`).toBeGreaterThan(20);
    }
  });

  it("reads the same names the original showed (checked against Ruffle: Vitality, Net)", () => {
    const vitality = tipContent({ kind: "icon", index: iconIndex("Permanent", "SUPER_LIFE") }, texts, "en");
    expect(vitality?.title).toBe("Vitality");
    expect(vitality?.text).toMatch(/^Your life expectancy has increased!/);
    expect(tipContent({ kind: "icon", index: iconIndex("Super", "NET") }, texts, "en")?.title).toBe("Net");
    expect(tipContent({ kind: "icon", index: iconIndex("Super", "NET") }, texts, "fr")?.title).toBe("Filet");
    expect(tipContent({ kind: "icon", index: iconIndex("Talent", "STRIKER") }, texts, "en")?.title).toBe("Backup");
    expect(tipContent({ kind: "icon", index: iconIndex("Talent", "HYPERACTIVE") }, texts, "de")?.title).toBe("Regeneration");
  });

  it("describes every weapon in every language from the engine's numbers", () => {
    for (const { code } of LANGUAGES) for (let id = 0; id < ENUM_ORDER.Weapons.length; id++) {
      const c = tipContent({ kind: "weapon", id }, texts, code);
      expect(c?.title.length, `${code} weapon ${id}`).toBeGreaterThan(1);
      expect(c?.stats?.[0].value).toBe(String(WEAPON_STATS[ENUM_ORDER.Weapons[id]].damage));
    }
    const hammer = tipContent({ kind: "weapon", id: ENUM_ORDER.Weapons.indexOf("HAMMER") }, texts, "en")!;
    expect(hammer.title).toBe("Hammer");
    expect(hammer.stats).toContainEqual({ label: "Dodge", value: "\u221240%" });
    expect(tipContent({ kind: "weapon", id: ENUM_ORDER.Weapons.indexOf("SHURIKEN") }, texts, "fr")?.note).toMatch(/^Arme de jet\./);
  });

  it("marks what has a tooltip, and only that", () => {
    const svg = composeInventory(art, b20208, { label: (tip) => `tip ${tipId(tip)}` });
    expect(svg.match(/data-tip="i:/g)).toHaveLength(12);
    expect(svg.match(/data-tip="w:/g)).toHaveLength(b20208.weapons.length);
    expect(svg).toContain('aria-label="tip i:3"');
    expect(composeInventory(art, b20208)).not.toContain("tabindex");
  });

  it("reads tip ids back", () => {
    expect(parseTip("i:41")).toEqual({ kind: "icon", index: 41 });
    expect(parseTip(tipId({ kind: "weapon", id: 5 }))).toEqual({ kind: "weapon", id: 5 });
    expect(parseTip("x:1")).toBeNull();
    expect(parseTip(null)).toBeNull();
  });
});

suite("the bear", () => {
  it("is drawn smaller, clear of the icon grid", () => {
    const withBear = composeInventory(art, { ...b20208, followers: ["BEAR"] });
    expect(withBear).toContain(`scale(${LAYOUT.bear.scale})`);
    // the grid ends at y = 220 + 5 * 42 + 34 = 464 (plus its shadow); the scaled bear's paws, 208.2 px above the baseline at full size, stay below
    const gridBottom = LAYOUT.icons.y + 5 * LAYOUT.icons.step + LAYOUT.iconSize + LAYOUT.iconShadow.offset;
    expect(LAYOUT.petsBaseline - 208.2 * LAYOUT.bear.scale).toBeGreaterThan(gridBottom);
  });
});
