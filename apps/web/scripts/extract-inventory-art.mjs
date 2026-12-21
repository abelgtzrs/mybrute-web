// Converts the vector art in the original inventory.swf into SVG fragments (src/inventory/art.generated.ts), so the
// inventory can be drawn in the browser without Flash. The SWF holds no bitmaps: every icon, weapon, pet and the wooden
// board is a vector shape, so the conversion is exact apart from Flash's blur filters, which SVG approximates.
//
// Run: npm run art -w @mybrute/web      (the output is committed; this only needs re-running if the SWF changes)
//
// swf-parser (a devDependency, AGPL-3.0) is used only to read the SWF's tags while this script runs. Nothing from it
// is part of the generated file or the app.
//
// Where the pieces come from in the SWF (found by reading its structure and checking against Ruffle's rendering):
//   sprite 154  "mcIcons": one icon per frame, in enum order (27 permanent bonuses, 10 supers, 5 talents)
//   sprite 270  "mcWeapons": the board plus one instance per weapon, named _w<n> where n is the weapon's enum index
//   sprite 43   "pets": the dog, the panther/bear (frame 1/2) and the "x2"/"x3" labels, anchored to the stage bottom
// Positions of the three groups on the 330x600 stage and the look of the icon shadow were measured against Ruffle
// (see LAYOUT in src/ui/InventoryBoard.tsx).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSwf } from "swf-parser";

const here = dirname(fileURLToPath(import.meta.url));
const swfPath = join(here, "../public/swf/inventory.swf");
const outPath = join(here, "../src/inventory/art.generated.ts");

const ORIGINAL = "4472050814fe6b7e1b05f21cc9da2b5e27958c0744056e1c93737e4bab39caac";
const bytes = readFileSync(swfPath);
const sha = createHash("sha256").update(bytes).digest("hex");
if (sha !== ORIGINAL) throw new Error(`inventory.swf is not the expected original (${sha}); refusing to convert it`);
const movie = parseSwf(bytes);
const byId = new Map();
for (const t of movie.tags) if (t.id !== undefined) byId.set(t.id, t);

// SWF tag type numbers as swf-parser reports them
const T = { Shape: 22, Sprite: 24, Place: 49, Remove: 54, ShowFrame: 58 };
// swf-parser fixed-point numbers
const fx = (n) => n.epsilons / 65536;
const TWIPS = 20; // the SWF's units: 20 per pixel. Everything below stays in twips and the viewBox is 6600x12000.
const num = (n) => String(Math.round(n * 1e5) / 1e5);
const rgb = (c) => `rgb(${c.r},${c.g},${c.b})`;

const matrix = (m) => (m ? `matrix(${num(fx(m.scaleX))} ${num(fx(m.rotateSkew0))} ${num(fx(m.rotateSkew1))} ${num(fx(m.scaleY))} ${m.translateX} ${m.translateY})` : "");

// ---- shapes: edge records -> one SVG path per fill style --------------------------------------------------------
// In swf-parser's edge records `delta` is measured from the edge's start point (not from its control point).
function stitch(edges) {
  const starts = new Map();
  edges.forEach((e, i) => {
    const k = e.x1 + "," + e.y1;
    if (!starts.has(k)) starts.set(k, []);
    starts.get(k).push(i);
  });
  const used = new Array(edges.length).fill(false);
  let d = "";
  for (let i = 0; i < edges.length; i++) {
    if (used[i]) continue;
    let e = edges[i];
    used[i] = true;
    d += `M${e.x1} ${e.y1}`;
    const sx = e.x1, sy = e.y1;
    for (;;) {
      d += e.cx !== undefined ? `Q${e.cx} ${e.cy} ${e.x2} ${e.y2}` : `L${e.x2} ${e.y2}`;
      if (e.x2 === sx && e.y2 === sy) { d += "Z"; break; }
      const next = (starts.get(e.x2 + "," + e.y2) || []).find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = true;
      e = edges[next];
    }
  }
  return d;
}

function shapeMarkup(shape, defs) {
  const sh = shape.shape;
  let x = 0, y = 0, left = 0, right = 0, line = 0;
  let group = { fills: sh.initialStyles.fill, lines: sh.initialStyles.line, edges: [] };
  const groups = [group];
  for (const r of sh.records) {
    if (r.type === 1) {
      if (r.newStyles) { group = { fills: r.newStyles.fill, lines: r.newStyles.line, edges: [] }; groups.push(group); left = right = line = 0; }
      if (r.moveTo) { x = r.moveTo.x; y = r.moveTo.y; }
      if (r.leftFill !== undefined) left = r.leftFill;
      if (r.rightFill !== undefined) right = r.rightFill;
      if (r.lineStyle !== undefined) line = r.lineStyle;
    } else {
      const e = { x1: x, y1: y, l: left, r: right, line, x2: x + r.delta.x, y2: y + r.delta.y };
      if (r.controlDelta) { e.cx = x + r.controlDelta.x; e.cy = y + r.controlDelta.y; }
      x = e.x2; y = e.y2;
      group.edges.push(e);
    }
  }
  let out = "";
  for (const g of groups) {
    g.fills.forEach((fill, idx) => {
      const i = idx + 1;
      const edges = [];
      for (const e of g.edges) {
        if (e.r === i) edges.push(e);
        if (e.l === i) edges.push({ x1: e.x2, y1: e.y2, x2: e.x1, y2: e.y1, cx: e.cx, cy: e.cy });
      }
      if (!edges.length) return;
      let paint, opacity = 1;
      if (fill.type === 4) { paint = rgb(fill.color); opacity = fill.color.a / 255; }
      else if (fill.type === 1 || fill.type === 2 || fill.type === 3) { // focal, linear, radial gradient
        const id = defs.id("g");
        const stops = fill.gradient.colors.map((c) => `<stop offset="${num(c.ratio / 255)}" stop-color="${rgb(c.color)}"${c.color.a < 255 ? ` stop-opacity="${num(c.color.a / 255)}"` : ""}/>`).join("");
        // gradients live in a 32768-unit square centred on the origin, placed by the fill's matrix
        defs.add(fill.type === 2
          ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="-16384" x2="16384" y1="0" y2="0" gradientTransform="${matrix(fill.matrix)}">${stops}</linearGradient>`
          : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="16384"${fill.type === 1 ? ` fx="${num((fill.focalPoint.epsilons / 256) * 16384)}" fy="0"` : ""} gradientTransform="${matrix(fill.matrix)}">${stops}</radialGradient>`);
        paint = `url(#${id})`;
      } else throw new Error(`unsupported fill type ${fill.type} in shape ${shape.id}`);
      // a hairline of the same colour hides the anti-aliasing seams between neighbouring fills (not used on the icons)
      const seam = defs.seam && opacity === 1 ? ` stroke="${paint}" stroke-width="${defs.seam}" stroke-linejoin="round"` : "";
      out += `<path d="${stitch(edges)}" fill="${paint}"${opacity < 1 ? ` fill-opacity="${num(opacity)}"` : ""} fill-rule="evenodd"${seam}/>`;
    });
    g.lines.forEach((style, idx) => {
      const edges = g.edges.filter((e) => e.line === idx + 1);
      if (!edges.length) return;
      let d = "", px = null, py = null;
      for (const e of edges) {
        if (e.x1 !== px || e.y1 !== py) d += `M${e.x1} ${e.y1}`;
        d += e.cx !== undefined ? `Q${e.cx} ${e.cy} ${e.x2} ${e.y2}` : `L${e.x2} ${e.y2}`;
        px = e.x2; py = e.y2;
      }
      const c = style.fill && style.fill.color ? style.fill.color : { r: 0, g: 0, b: 0, a: 255 };
      out += `<path d="${d}" fill="none" stroke="${rgb(c)}"${c.a < 255 ? ` stroke-opacity="${num(c.a / 255)}"` : ""} stroke-width="${Math.max(style.width, 20)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    });
  }
  return out;
}

// ---- Flash filters -> SVG filters (units: twips, in the coordinate system of the object's parent) -------------------
const BLUR_SIGMA = 0.2887; // a box blur of width B has a standard deviation of about B * 0.2887
function filterMarkup(filters, defs) {
  if (!filters || !filters.length) return "";
  let body = "", current = "SourceGraphic", n = 0;
  for (const f of filters) {
    const out = "r" + n++;
    if (f.filter === 0 || f.filter === 2) { // drop shadow (0), glow (2)
      const strength = f.strength.epsilons / 256;
      const sx = fx(f.blurX) * TWIPS * BLUR_SIGMA * Math.sqrt(f.passes || 1);
      const sy = fx(f.blurY) * TWIPS * BLUR_SIGMA * Math.sqrt(f.passes || 1);
      const dx = f.filter === 0 ? Math.cos(fx(f.angle)) * fx(f.distance) * TWIPS : 0;
      const dy = f.filter === 0 ? Math.sin(fx(f.angle)) * fx(f.distance) * TWIPS : 0;
      const alphaSource = f.inner ? `${out}i` : "SourceAlpha";
      if (f.inner) body += `<feComponentTransfer in="SourceAlpha" result="${out}i"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>`;
      body += `<feGaussianBlur in="${alphaSource}" stdDeviation="${num(sx)} ${num(sy)}" result="${out}b"/>`;
      if (dx || dy) body += `<feOffset in="${out}b" dx="${num(dx)}" dy="${num(dy)}" result="${out}o"/>`;
      body += `<feColorMatrix in="${out}${dx || dy ? "o" : "b"}" type="matrix" values="0 0 0 0 ${num(f.color.r / 255)} 0 0 0 0 ${num(f.color.g / 255)} 0 0 0 0 ${num(f.color.b / 255)} 0 0 0 ${num(Math.min(1, f.color.a / 255) * strength)} 0" result="${out}c"/>`;
      if (f.inner) body += `<feComposite in="${out}c" in2="SourceAlpha" operator="in" result="${out}d"/><feMerge result="${out}"><feMergeNode in="${current}"/><feMergeNode in="${out}d"/></feMerge>`;
      else if (f.knockout) body += `<feComposite in="${out}c" in2="SourceAlpha" operator="out" result="${out}"/>`;
      else body += `<feMerge result="${out}"><feMergeNode in="${out}c"/><feMergeNode in="${current}"/></feMerge>`;
    } else if (f.filter === 6) { // colour matrix: the offsets are in 0..255
      const m = f.matrix.slice();
      for (const i of [4, 9, 14, 19]) m[i] /= 255;
      body += `<feColorMatrix in="${current}" type="matrix" values="${m.map(num).join(" ")}" result="${out}"/>`;
    } else throw new Error(`unsupported filter type ${f.filter}`);
    current = out;
  }
  const id = defs.id("f");
  defs.add(`<filter id="${id}" filterUnits="userSpaceOnUse" x="-60000" y="-60000" width="120000" height="120000" color-interpolation-filters="sRGB">${body}</filter>`);
  return id;
}

// ---- sprites ----------------------------------------------------------------------------------------------------
// The objects on the display list at the end of frame n (1-based).
function displayList(sprite, n) {
  const list = new Map();
  let frame = 1;
  for (const t of sprite.tags) {
    if (t.type === T.Place) {
      const cur = t.isUpdate ? list.get(t.depth) || {} : {};
      if (t.characterId !== undefined) cur.id = t.characterId;
      for (const k of ["matrix", "colorTransform", "blendMode", "filters", "clipDepth", "name"]) if (t[k] !== undefined) cur[k] = t[k];
      list.set(t.depth, cur);
    } else if (t.type === T.Remove) list.delete(t.depth);
    else if (t.type === T.ShowFrame) { if (frame === n) break; frame++; }
  }
  return [...list.entries()].sort((a, b) => a[0] - b[0]).map(([depth, v]) => ({ depth, ...v }));
}

const BLEND_OVERLAY = 12;
function render(id, frame, defs, opts = {}) {
  const t = byId.get(id);
  if (!t) throw new Error(`missing character ${id}`);
  if (t.type === T.Shape) return shapeMarkup(t, defs);
  if (t.type !== T.Sprite) throw new Error(`unsupported character ${id} (tag ${t.type})`);

  const one = (o) => {
    let attrs = o.matrix ? ` transform="${matrix(o.matrix)}"` : "";
    const c = o.colorTransform;
    if (c) {
      const k = (v) => v.epsilons / 256;
      const m = [k(c.redMult), k(c.greenMult), k(c.blueMult), k(c.alphaMult)];
      if (m.some((v) => v !== 1) || c.redAdd || c.greenAdd || c.blueAdd || c.alphaAdd) {
        const id2 = defs.id("c");
        defs.add(`<filter id="${id2}" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%"><feColorMatrix type="matrix" values="${num(m[0])} 0 0 0 ${num(c.redAdd / 255)} 0 ${num(m[1])} 0 0 ${num(c.greenAdd / 255)} 0 0 ${num(m[2])} 0 ${num(c.blueAdd / 255)} 0 0 0 ${num(m[3])} ${num(c.alphaAdd / 255)}"/></filter>`);
        attrs += ` filter="url(#${id2})"`;
      }
    }
    let g = `<g${attrs}>${render(o.id, opts.frameOf ? opts.frameOf(o) : 1, defs)}</g>`;
    const f = filterMarkup(o.filters, defs);
    if (f) g = `<g filter="url(#${f})">${g}</g>`;
    return o.blendMode === BLEND_OVERLAY ? `<g style="mix-blend-mode:overlay">${g}</g>` : g;
  };

  const list = displayList(t, frame).filter((o) => o.id !== undefined && (!opts.include || opts.include(o)));
  let out = "";
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o.clipDepth === undefined) { out += one(o); continue; }
    // a clipping layer: the objects above it, up to clipDepth, are masked by its shape
    const masked = [];
    while (i + 1 < list.length && list[i + 1].depth <= o.clipDepth) masked.push(list[++i]);
    const id2 = defs.id("m"), white = defs.id("w");
    defs.add(`<filter id="${white}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>` +
      `<mask id="${id2}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><g filter="url(#${white})">${one(o)}</g></mask>`);
    out += `<g mask="url(#${id2})">${masked.map(one).join("")}</g>`;
  }
  return out;
}

// A self-contained fragment: its own <defs> (ids prefixed so fragments never clash) followed by the drawing.
function fragment(prefix, seam, draw) {
  const parts = [];
  let n = 0;
  const defs = { seam, add: (s) => parts.push(s), id: (kind) => `inv-${prefix}-${kind}${n++}` };
  const body = draw(defs);
  return (parts.length ? `<defs>${parts.join("")}</defs>` : "") + body;
}

// ---- build ------------------------------------------------------------------------------------------------------
const ICON_COUNT = 42; // 27 permanent + 10 super + 5 talent
const ICONS_SPRITE = 154, WEAPONS_SPRITE = 270, PETS_SPRITE = 43;
const SEAM = 6; // twips

const icons = Array.from({ length: ICON_COUNT }, (_, i) => fragment(`i${i}`, 0, (defs) => render(ICONS_SPRITE, i + 1, defs)));

const weaponSprite = byId.get(WEAPONS_SPRITE);
const board = fragment("b", SEAM, (defs) => render(WEAPONS_SPRITE, 1, defs, { include: (o) => !o.name }));
const weapons = displayList(weaponSprite, 1)
  .filter((o) => /^_w\d+$/.test(o.name || ""))
  .map((o) => ({ id: Number(o.name.slice(2)), svg: fragment(`w${o.name.slice(2)}`, SEAM, (defs) => render(WEAPONS_SPRITE, 1, defs, { include: (p) => p.name === o.name })) }));

// the pets sprite: 34 = the dog, 37 = the "x2"/"x3" label (frame 1/2), 42 = panther (frame 1) / bear (frame 2)
const pet = (prefix, characterId, frame) => fragment(prefix, SEAM, (defs) => render(PETS_SPRITE, 1, defs, { include: (o) => o.id === characterId, frameOf: () => frame }));
const pets = { dog: pet("dog", 34, 1), panther: pet("panther", 42, 1), bear: pet("bear", 42, 2), badge2: pet("x2", 37, 1), badge3: pet("x3", 37, 2) };

const lines = [
  `// GENERATED by scripts/extract-inventory-art.mjs from public/swf/inventory.swf (sha256 ${sha}). Do not edit.`,
  `// SVG fragments in the SWF's own units (twips, 20 per pixel): the whole picture is 6600 x 12000.`,
  `// Each fragment carries its own <defs>, so it can be placed anywhere.`,
  ``,
  `/** The 42 icons in grid order: 27 permanent bonuses, 10 supers, 5 talents (the order of the engine's enums). */`,
  `export const ICONS: readonly string[] = [`,
  ...icons.map((s) => `  ${JSON.stringify(s)},`),
  `];`,
  ``,
  `/** The wooden board, without weapons. */`,
  `export const BOARD: string = ${JSON.stringify(board)};`,
  ``,
  `/** One entry per weapon on the board, bottom to top. \`id\` is the weapon's index in the engine's Weapons enum. */`,
  `export const WEAPONS: readonly { id: number; svg: string }[] = [`,
  ...weapons.map((w) => `  { id: ${w.id}, svg: ${JSON.stringify(w.svg)} },`),
  `];`,
  ``,
  `/** The pets. Their positions are part of the fragments; draw them with the origin at the bottom-left of the picture. */`,
  `export const PETS: { dog: string; panther: string; bear: string; badge2: string; badge3: string } = {`,
  ...Object.entries(pets).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`),
  `};`,
  ``,
];
writeFileSync(outPath, lines.join("\n"));

// ---- the tooltips' texts ----------------------------------------------------------------------------------------
// inventory.swf keeps its texts in ActionScript: for each language (fr, es, en, de) one object made of 8 arrays pushed
// in a row, which we find by reading the bytecode (a linear scan is enough: constants and pushes are all we need):
//   stats(4), supers(10), permanent bonuses(27), weapons(28), pets(5), talents(5), interface strings, descriptions(42)
// (their order differs between languages, so they are told apart by their obfuscated property names)
// All of them are listed backwards compared with the enums, and the descriptions run talents, supers, permanent bonuses,
// i.e. the icon grid backwards. (The SWF's texts, including the English ones, are Motion Twin's.)
const LANGS = ["en", "fr", "es", "de"];
function* pushes(code) {
  let constants = [], p = 0;
  while (p < code.length) {
    const op = code[p++];
    if (op < 0x80) continue;
    const len = code.readUInt16LE(p);
    p += 2;
    const d = code.subarray(p, p + len);
    if (op === 0x88) {
      constants = [];
      let q = 2;
      for (let i = 0; i < d.readUInt16LE(0); i++) { let e = q; while (d[e]) e++; constants.push(d.toString("utf8", q, e)); q = e + 1; }
    } else if (op === 0x96) {
      const items = [];
      let q = 0;
      while (q < d.length) {
        const type = d[q++];
        if (type === 0) { let e = q; while (d[e]) e++; items.push(d.toString("utf8", q, e)); q = e + 1; }
        else if (type === 8) items.push(constants[d[q++]]);
        else if (type === 9) { items.push(constants[d.readUInt16LE(q)]); q += 2; }
        else if (type === 7) { items.push(d.readInt32LE(q)); q += 4; }
        else if (type === 4 || type === 5) { items.push(null); q += 1; }
        else if (type === 1) { items.push(null); q += 4; }
        else if (type === 6) { items.push(null); q += 8; }
        else items.push(null); // null / undefined
      }
      yield items;
    }
    p += len;
  }
}
const code = movie.tags.filter((t) => t.type === 31).map((t) => Buffer.from(t.actions)).reduce((a, b) => (a.length > b.length ? a : b));
const all = [...pushes(code)];
const texts = {};
for (let i = 0; i < all.length; i++) {
  const lang = all[i][0];
  if (!LANGS.includes(lang) || typeof all[i][1] !== "string" || typeof all[i].at(-1) !== "number") continue;
  // the 8 arrays come in a different order per language, so they are told apart by their (obfuscated) property names
  const groups = { [all[i][1]]: all[i].slice(2, -1) };
  for (let j = 1; j < 8; j++) groups[all[i + j][0]] = all[i + j].slice(1, -1);
  const part = (key, size) => {
    if (groups[key]?.length !== size) throw new Error(`${lang}: expected ${size} texts under ${JSON.stringify(key)}, found ${groups[key]?.length}`);
    return groups[key];
  };
  const supers = part("}ccy+(", 10), perms = part("=jUe4(", 27), weapons = part(" CPR8(", 28), talents = part("7nNg+(", 5), descriptions = part("3S0YH", 42);
  const iconNames = Array.from({ length: ICON_COUNT }, (_, g) => (g < 27 ? perms[26 - g] : g < 37 ? supers[9 - (g - 27)] : talents[4 - (g - 37)]));
  texts[lang] = {
    icons: iconNames.map((name, g) => ({ name, text: descriptions[ICON_COUNT - 1 - g] })),
    weapons: Array.from({ length: 28 }, (_, w) => weapons[27 - w]),
  };
}
if (LANGS.some((l) => !texts[l])) throw new Error("couldn't find the texts of every language in inventory.swf");
// Mistakes in the SWF's English weapon names (by index in the Weapons enum): the hammer is called "axe" (the hatchet is
// already "hatchet", and French, Spanish and German all say hammer), the wooden club "bumps", and "halberd" is misspelt.
const ENGLISH_FIXES = { 8: ["axe", "hammer"], 13: ["bumps", "club"], 23: ["halbard", "halberd"] };
for (const [index, [was, now]] of Object.entries(ENGLISH_FIXES)) {
  if (texts.en.weapons[index] !== was) throw new Error(`English weapon ${index} is no longer "${was}"; check ENGLISH_FIXES`);
  texts.en.weapons[index] = now;
}
const textLines = [
  `// GENERATED by scripts/extract-inventory-art.mjs from public/swf/inventory.swf (sha256 ${sha}). Do not edit.`,
  `// The inventory's tooltip texts in the four languages of the original game. Icons are in grid order (permanent bonuses,`,
  `// supers, talents: the order of the engine's enums); weapon names are by index in the engine's Weapons enum.`,
  ``,
  `export const LANGS = ${JSON.stringify(LANGS)} as const;`,
  `export type Lang = (typeof LANGS)[number];`,
  ``,
  `export const TEXTS: Record<Lang, { icons: readonly { name: string; text: string }[]; weapons: readonly string[] }> = ${JSON.stringify(texts, null, 1)};`,
  ``,
];
writeFileSync(join(here, "../src/inventory/texts.generated.ts"), textLines.join("\n"));
console.log("tooltip texts:", LANGS.map((l) => `${l} ${texts[l].icons.length} icons ${texts[l].weapons.length} weapons`).join(", "));
const kb = (s) => Math.round(s.length / 1024);
console.log(`inventory art: ${icons.length} icons (${kb(icons.join(""))} KB), board ${kb(board)} KB, ${weapons.length} weapons (${kb(weapons.map((w) => w.svg).join(""))} KB), pets ${kb(Object.values(pets).join(""))} KB`);
console.log("wrote", outPath);
