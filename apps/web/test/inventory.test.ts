import { describe as suite, expect, it } from "vitest";
import { BONUSES, ENUM_ORDER, describe, hexToChoices } from "@mybrute/engine";
import * as art from "../src/inventory/art.generated";
import { composeInventory, ICON_COUNT, iconIndex, ownedIcons } from "../src/inventory/compose";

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
