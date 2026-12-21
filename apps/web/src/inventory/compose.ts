// Draws a brute's inventory (what the original inventory.swf shows) as SVG markup, without Flash.
// The art comes from art.generated.ts (converted from the SWF); this file only decides what is shown and where.
import { ENUM_ORDER } from "@mybrute/engine";

/** The part of a brute's kit that the inventory shows (GladAPI.describe(...).fin has these lists). */
export interface Kit { weapons: readonly string[]; supers: readonly string[]; followers: readonly string[]; perms: readonly string[]; talents: readonly string[] }

export interface InventoryArt {
  ICONS: readonly string[];
  BOARD: string;
  WEAPONS: readonly { id: number; svg: string }[];
  PETS: { dog: string; panther: string; bear: string; badge2: string; badge3: string };
}

// The picture is 330 x 600 pixels, drawn in the SWF's own unit (a twip, 1/20 pixel). Everything below was measured
// against Ruffle playing the original (mean difference under 3 of 255 per colour channel over nine brutes).
const TWIP = 20;
const px = (n: number) => n * TWIP;
export const LAYOUT = {
  width: 330,
  height: 600,
  /** the board and its weapons: placed at (10, 8) pixels and drawn at 97% */
  board: { x: 10, y: 8, scale: 0.97 },
  /** the 7 x 6 grid of icons: first icon's corner, and the step between icons */
  icons: { x: 14, y: 220, step: 42, columns: 7 },
  /** the size of one icon */
  iconSize: 34,
  /** icons the brute doesn't have are drawn at this opacity (the original uses _alpha = 20) */
  unownedOpacity: 0.196,
  /** the soft shadow under each icon: offset and blur in pixels, colour, opacity */
  iconShadow: { offset: 3, blur: 3, rgb: [102, 0, 0], opacity: 0.25 },
  /** the pets stand on the bottom edge */
  petsBaseline: 600,
  /**
   * The bear is drawn smaller than in the original, where its raised paws cover two rows of the icon grid.
   * At 60% (about the centre of the panther's place) it stands entirely below the grid.
   */
  bear: { scale: 0.6, centerX: 210 },
} as const;

const PERMANENT = ENUM_ORDER.Permanent.length; // 27
const SUPERS = ENUM_ORDER.Super.length; // 10
const TALENTS = ENUM_ORDER.Talent.length; // 5
export const ICON_COUNT = PERMANENT + SUPERS + TALENTS; // 42

/** Position of a bonus in the icon grid: permanent bonuses, then supers, then talents, each in enum order. */
export function iconIndex(kind: "Permanent" | "Super" | "Talent", id: string): number {
  const at = ENUM_ORDER[kind].indexOf(id);
  if (at < 0) return -1;
  return kind === "Permanent" ? at : kind === "Super" ? PERMANENT + at : PERMANENT + SUPERS + at;
}

/** Grid positions of everything the brute has. */
export function ownedIcons(kit: Kit): Set<number> {
  const owned = new Set<number>();
  for (const id of kit.perms) owned.add(iconIndex("Permanent", id));
  for (const id of kit.supers) owned.add(iconIndex("Super", id));
  for (const id of kit.talents) owned.add(iconIndex("Talent", id));
  owned.delete(-1);
  return owned;
}

/** What a tooltip is about: an icon (by grid position) or a weapon (by index in the engine's Weapons enum). */
export type Tip = { kind: "icon"; index: number } | { kind: "weapon"; id: number };
export const tipId = (t: Tip) => (t.kind === "icon" ? `i:${t.index}` : `w:${t.id}`);
export function parseTip(id: string | null | undefined): Tip | null {
  const m = /^([iw]):(\d+)$/.exec(id ?? "");
  if (!m) return null;
  return m[1] === "i" ? { kind: "icon", index: +m[2] } : { kind: "weapon", id: +m[2] };
}

const shadowFilter = () => {
  const { offset, blur, rgb, opacity } = LAYOUT.iconShadow;
  // a Flash blur of B pixels with 2 passes has a standard deviation of about B * 0.2887 * sqrt(2)
  const deviation = px(blur) * 0.2887 * Math.SQRT2;
  const [r, g, b] = rgb.map((c) => c / 255);
  return `<defs><filter id="inv-icon-shadow" filterUnits="userSpaceOnUse" x="-60000" y="-60000" width="120000" height="120000" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur in="SourceAlpha" stdDeviation="${deviation}" result="b"/><feOffset in="b" dx="${px(offset)}" dy="${px(offset)}" result="o"/>` +
    `<feColorMatrix in="o" type="matrix" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${opacity} 0" result="c"/>` +
    `<feMerge><feMergeNode in="c"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
};

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export interface ComposeOptions {
  /** leave out the icons the brute doesn't have */
  ownedOnly?: boolean;
  /** names for the things that have a tooltip: if given, each of them is focusable and labelled */
  label?: (tip: Tip) => string;
}

/** The inside of the <svg> (viewBox "0 0 6600 12000"). Icons the brute has and its weapons carry a `data-tip` attribute. */
export function composeInventory(art: InventoryArt, kit: Kit, { ownedOnly = false, label }: ComposeOptions = {}): string {
  const weaponIds = new Set(kit.weapons.map((w) => ENUM_ORDER.Weapons.indexOf(w)));
  const { board, icons, iconSize, unownedOpacity, petsBaseline } = LAYOUT;
  const target = (tip: Tip) => ` data-tip="${tipId(tip)}"${label ? ` tabindex="0" role="img" aria-label="${escapeAttr(label(tip))}"` : ""}`;

  let out = `<g transform="translate(${px(board.x)} ${px(board.y)}) scale(${board.scale})">${art.BOARD}` +
    art.WEAPONS.filter((w) => weaponIds.has(w.id)).map((w) => `<g${target({ kind: "weapon", id: w.id })}>${w.svg}</g>`).join("") + `</g>`;

  const owned = ownedIcons(kit);
  out += shadowFilter();
  for (let i = 0; i < ICON_COUNT; i++) {
    const has = owned.has(i);
    if (!has && ownedOnly) continue;
    const x = icons.x + (i % icons.columns) * icons.step, y = icons.y + Math.floor(i / icons.columns) * icons.step;
    // an invisible square makes the whole icon (not just its drawn parts) answer to the pointer
    const hit = has ? `<rect width="${px(iconSize)}" height="${px(iconSize)}" fill="transparent"/>` : "";
    out += `<g${has ? "" : ` opacity="${unownedOpacity}"`}><g filter="url(#inv-icon-shadow)"><g transform="translate(${px(x)} ${px(y)})"${has ? target({ kind: "icon", index: i }) : ""}>${hit}${art.ICONS[i]}</g></g></g>`;
  }

  // the dog (with an "x2"/"x3" label for more than one), and the panther or, failing that, the bear
  const dogs = kit.followers.filter((f) => f.startsWith("DOG")).length;
  const bear = !kit.followers.includes("PANTHER") && kit.followers.includes("BEAR");
  const big = kit.followers.includes("PANTHER") ? art.PETS.panther : bear
    ? `<g transform="translate(${px(LAYOUT.bear.centerX * (1 - LAYOUT.bear.scale))} 0) scale(${LAYOUT.bear.scale})">${art.PETS.bear}</g>` : "";
  const pets = (dogs ? art.PETS.dog : "") + (dogs > 1 ? (dogs === 2 ? art.PETS.badge2 : art.PETS.badge3) : "") + big;
  if (pets) out += `<g transform="translate(0 ${px(petsBaseline)})">${pets}</g>`;
  return out;
}
