// Builds the large-team fight client from the original Flash files (which stay unchanged):
//
//   public/swf/team/client-team.swf     client.swf, with the HUD panels' size and spacing read from a `hud` FlashVar
//   public/swf/team/mini_perso_<n>.swf  mini_perso.swf (the fighters' art) drawn at n percent
//
// Why: with 3 or more brutes a side, client.swf stacks one full-size HUD panel per brute (64 px apart, 500x300 stage),
// which covers most of the arena, and the fighters are full size. The team client shrinks the panels and the fighters.
//
// What changes (everything else is byte for byte the original):
//  1. client.swf, class Game, the function that creates one brute's HUD panel (addInterGlad). It placed the panel at
//       _y = 4 + (panels already on that side) * 64,   _xscale = -100 * (2 * team - 1)
//     and now also multiplies the step and the scale by `_root.hud` (a number from the page's FlashVars, default 1,
//     so without it the client behaves exactly as before) and sets _yscale too. 3 small insertions, no jumps involved.
//  2. mini_perso.swf: the 5 placements on its root timeline (one per animation state, all named "smc") are scaled about
//     the fighter's feet by n percent. The client and the HUD portraits read the same file.
//
// Run: node scripts/make-team-swf.mjs      (also part of `npm run dev` and `npm run build`)
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const swfDir = join(here, "../public/swf");
const outDir = join(swfDir, "team");

/** Fighter sizes (percent) the web app can ask for; see teamLayout in src/lab/teamLayout.ts. */
export const MINI_SIZES = [85, 70, 60, 50];

const ORIGINALS = {
  // the repository's client.swf: the original with the N-brute Arena.checkDeaths patch and the rank-arena changes
  "client.swf": "c30592255a8a72474556a87706f8016940afc6cc437d0fbc873da3fa6de9e848",
  "mini_perso.swf": "bf4a3ac17e3e70f5c4e0d88bbf93dad1ccb2162b680f93b98e91ce73ed29c513",
};

// ---- SWF container ------------------------------------------------------------------------------------------------
function read(name) {
  const src = readFileSync(join(swfDir, name));
  const sha = createHash("sha256").update(src).digest("hex");
  if (sha !== ORIGINALS[name]) throw new Error(`${name} is not the expected original (${sha}); refusing to patch it`);
  if (src.toString("latin1", 0, 3) !== "CWS") throw new Error(`${name}: expected a zlib-compressed SWF`);
  const body = inflateSync(src.subarray(8));
  const rectBits = body[0] >> 3;
  let p = Math.ceil((5 + rectBits * 4) / 8) + 4; // frame size, frame rate, frame count
  const tags = [];
  while (p < body.length) {
    const h = body.readUInt16LE(p);
    let len = h & 63, headerLength = 2;
    if (len === 63) { len = body.readUInt32LE(p + 2); headerLength = 6; }
    tags.push({ type: h >> 6, offset: p, start: p + headerLength, len });
    p += headerLength + len;
    if (h >> 6 === 0) break;
  }
  return { src, body, tags, firstTag: tags[0].offset };
}

function write(path, swf, body) {
  const header = Buffer.from(swf.src.subarray(0, 8));
  header.writeUInt32LE(body.length + 8, 4);
  writeFileSync(path, Buffer.concat([header, deflateSync(body, { level: 9 })]));
}

function tag(type, data) {
  const header = data.length < 63 ? Buffer.alloc(2) : Buffer.alloc(6);
  if (data.length < 63) header.writeUInt16LE((type << 6) | data.length, 0);
  else { header.writeUInt16LE((type << 6) | 63, 0); header.writeUInt32LE(data.length, 2); }
  return Buffer.concat([header, data]);
}

// ---- 1. client.swf: HUD size from the `hud` FlashVar --------------------------------------------------------------
const OP = { Mul: 0x0c, Pop: 0x17, GetVar: 0x1c, ToNumber: 0x4a, PushDup: 0x4c, SetMember: 0x4f, Gt: 0x67 };
const ACTION_PUSH = 0x96, ACTION_IF = 0x9d;

const pushItems = (...items) => {
  const data = Buffer.concat(items.map((it) => {
    if (it.reg !== undefined) return Buffer.from([4, it.reg]);
    if (typeof it === "string") return Buffer.concat([Buffer.from([0]), Buffer.from(it + "\0", "latin1")]);
    const n = Buffer.alloc(5); n[0] = 7; n.writeInt32LE(it, 1); return n;
  }));
  return Buffer.concat([Buffer.from([ACTION_PUSH, data.length & 255, data.length >> 8]), data]);
};

/** Leaves `_root.hud` on the stack as a number; 1 when the variable is missing or not above 0. */
function hudValue() {
  const fallback = Buffer.concat([Buffer.from([OP.Pop]), pushItems(1)]);
  return Buffer.concat([
    pushItems("_root"), Buffer.from([OP.GetVar]), pushItems("hud"), Buffer.from([0x4e /* GetMember */, OP.ToNumber, OP.PushDup]),
    pushItems(0), Buffer.from([OP.Gt, ACTION_IF, 2, 0, fallback.length, 0]), fallback,
  ]);
}

/**
 * A linear scan of an ActionScript 2 block (function bodies sit inline, so no nesting logic is needed): every ActionPush
 * with its items decoded (constants looked up), and every DefineFunction2 with where its code size is stored.
 */
function scanActions(body, from, to) {
  const pushes = [], functions = [];
  let constants = [], p = from;
  while (p < to) {
    const at = p, op = body[p++];
    if (op < 0x80) continue;
    const len = body.readUInt16LE(p);
    p += 2;
    const d = body.subarray(p, p + len);
    if (op === 0x88) {
      constants = [];
      let q = 2;
      for (let i = 0; i < d.readUInt16LE(0); i++) { let e = q; while (d[e]) e++; constants.push(d.toString("utf8", q, e)); q = e + 1; }
    } else if (op === 0x96) {
      const items = [];
      let q = 0;
      while (q < d.length) {
        const type = d[q++];
        if (type === 0) { let e = q; while (d[e]) e++; items.push({ str: d.toString("utf8", q, e) }); q = e + 1; }
        else if (type === 8) items.push({ str: constants[d[q++]] });
        else if (type === 9) { items.push({ str: constants[d.readUInt16LE(q)] }); q += 2; }
        else if (type === 7) { items.push({ int: d.readInt32LE(q) }); q += 4; }
        else if (type === 4) items.push({ reg: d[q++] });
        else if (type === 5) { items.push({}); q += 1; }
        else if (type === 1) { items.push({}); q += 4; }
        else if (type === 6) { items.push({}); q += 8; }
        else items.push({});
      }
      pushes.push({ at, len: 3 + len, items });
    } else if (op === 0x8e) {
      let q = 0;
      while (d[q]) q++;
      q++;
      const params = d.readUInt16LE(q);
      q += 5; // parameter count, register count, flags
      for (let i = 0; i < params; i++) { q++; while (d[q]) q++; q++; }
      functions.push({ at, sizeAt: p + q, size: d.readUInt16LE(q), start: p + len });
    }
    p += len;
  }
  for (const f of functions) f.end = f.start + f.size;
  return { pushes, functions };
}

const sameItems = (items, wanted) => items.length === wanted.length && wanted.every((w, i) => Object.entries(w).every(([k, v]) => items[i][k] === v));

function patchClient() {
  const swf = read("client.swf");
  const doAction = swf.tags.filter((t) => t.type === 12).reduce((a, b) => (a.len > b.len ? a : b));
  let body = Buffer.from(swf.body);
  const { pushes, functions } = scanActions(body, doAction.start, doAction.start + doAction.len);

  // Find the HUD code by what it does (the offsets differ between builds of client.swf): the statement
  //   panel._xscale = -100 * (2 * team - 1)     i.e.  push reg4, "_xscale", -100, reg2, 2 ; Mul ; push 1 ; Sub ; Mul ; SetMember
  // preceded by  panel._y = 4 + count * 64  (a `push 64` just before it, followed by Mul).
  const xscale = pushes.filter((p) => sameItems(p.items, [{ reg: 4 }, { str: "_xscale" }, { int: -100 }, { reg: 2 }, { int: 2 }]));
  if (xscale.length !== 1) throw new Error(`client.swf: expected one HUD _xscale statement, found ${xscale.length}`);
  const x = xscale[0];
  const step = pushes.filter((p) => p.at < x.at && x.at - p.at < 200 && sameItems(p.items, [{ int: 64 }])).pop();
  if (!step || body[step.at + step.len] !== OP.Mul) throw new Error("client.swf: the HUD's `push 64` step isn't where expected");
  const afterMul = x.at + x.len + 1;                                            // after Mul: push 1 ; Sub ; Mul ; SetMember
  const setMember = afterMul + 8 + 2;
  if (body[x.at + x.len] !== OP.Mul || body[afterMul] !== ACTION_PUSH || body.readUInt16LE(afterMul + 1) !== 5 || body[afterMul + 8] !== 0x0b || body[afterMul + 9] !== OP.Mul || body[setMember] !== OP.SetMember) {
    throw new Error("client.swf: the HUD _xscale statement differs from the original");
  }
  // the function2 around it must be a top-level one (so that only its own code size and the tag length change)
  const around = functions.filter((f) => f.start <= x.at && x.at < f.end);
  if (around.length !== 1 || body[around[0].at] !== 0x8e) throw new Error("client.swf: the HUD function is nested or missing");
  const fn = around[0];

  const hud = hudValue();
  const mul = Buffer.from([OP.Mul]);
  // applied from the highest offset down so the earlier offsets stay valid
  const edits = [
    // after the _xscale assignment: _yscale = 100 * _root.hud
    [setMember + 1, Buffer.concat([pushItems({ reg: 4 }, "_yscale", 100), hud, mul, Buffer.from([OP.SetMember])])],
    // _xscale = (-100 * (2 * team - 1)) * _root.hud
    [setMember, Buffer.concat([hud, mul])],
    // _y = 4 + count * (64 * _root.hud)
    [step.at + step.len, Buffer.concat([hud, mul])],
  ];
  let added = 0;
  for (const [at, bytes] of edits) { body = Buffer.concat([body.subarray(0, at), bytes, body.subarray(at)]); added += bytes.length; }
  body.writeUInt16LE(fn.size + added, fn.sizeAt);
  body.writeUInt32LE(doAction.len + added, doAction.offset + 2);
  write(join(outDir, "client-team.swf"), swf, body);
}

// ---- 2. mini_perso.swf: fighters at n percent ---------------------------------------------------------------------
class Bits {
  constructor(buf, byte) { this.buf = buf; this.pos = byte * 8; }
  u(n) { let v = 0; for (let i = 0; i < n; i++) { v = v * 2 + ((this.buf[this.pos >> 3] >> (7 - (this.pos & 7))) & 1); this.pos++; } return v; }
  s(n) { const v = this.u(n); return n && v >= 2 ** (n - 1) ? v - 2 ** n : v; }
  get end() { return (this.pos + 7) >> 3; }
}
const signedBits = (v) => { let n = 1; while (v >= 2 ** (n - 1) || v < -(2 ** (n - 1))) n++; return n; };

function readMatrix(buf, byte) {
  const r = new Bits(buf, byte);
  const m = { sx: 65536, sy: 65536, r0: 0, r1: 0 };
  if (r.u(1)) { const n = r.u(5); m.sx = r.s(n); m.sy = r.s(n); }   // fixed point 16.16
  if (r.u(1)) { const n = r.u(5); m.r0 = r.s(n); m.r1 = r.s(n); }
  const n = r.u(5);
  m.tx = r.s(n); m.ty = r.s(n);                                      // twips
  return { m, end: r.end };
}

function writeMatrix(m) {
  const bits = [];
  const put = (v, n) => { if (v < 0) v += 2 ** n; for (let i = n - 1; i >= 0; i--) bits.push(Math.floor(v / 2 ** i) % 2); };
  put(1, 1);
  const sn = Math.max(signedBits(m.sx), signedBits(m.sy)); put(sn, 5); put(m.sx, sn); put(m.sy, sn);
  if (m.r0 || m.r1) { put(1, 1); const rn = Math.max(signedBits(m.r0), signedBits(m.r1)); put(rn, 5); put(m.r0, rn); put(m.r1, rn); } else put(0, 1);
  const tn = Math.max(signedBits(m.tx), signedBits(m.ty)); put(tn, 5); put(m.tx, tn); put(m.ty, tn);
  const out = Buffer.alloc(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => { out[i >> 3] |= b << (7 - (i & 7)); });
  return out;
}

function patchMini(percent) {
  const swf = read("mini_perso.swf");
  const k = percent / 100;
  const parts = [swf.body.subarray(0, swf.firstTag)];
  let scaled = 0;
  for (const t of swf.tags) {
    const data = swf.body.subarray(t.start, t.start + t.len);
    // PlaceObject2 (26) / PlaceObject3 (70) on the root timeline; the fighters' sprites are inside DefineSprite tags
    if (t.type === 26 || t.type === 70) {
      let p = 0;
      const flags = data[p++];
      const flags2 = t.type === 70 ? data[p++] : 0;
      p += 2; // depth
      if (flags2 & 0x08 || (flags2 & 0x10 && flags & 0x02)) throw new Error("mini_perso.swf: unexpected class name on a root placement");
      if (flags & 0x02) p += 2; // character id
      if (flags & 0x04) {
        const { m, end } = readMatrix(data, p);
        const scale = (v) => Math.round(v * k);
        const next = { sx: scale(m.sx), sy: scale(m.sy), r0: scale(m.r0), r1: scale(m.r1), tx: scale(m.tx), ty: scale(m.ty) };
        parts.push(tag(t.type, Buffer.concat([data.subarray(0, p), writeMatrix(next), data.subarray(end)])));
        scaled++;
        continue;
      }
    }
    parts.push(swf.body.subarray(t.offset, t.start + t.len));
  }
  if (scaled !== 5) throw new Error(`mini_perso.swf: expected 5 root placements with a matrix, found ${scaled}`);
  write(join(outDir, `mini_perso_${percent}.swf`), swf, Buffer.concat(parts));
}

mkdirSync(outDir, { recursive: true });
patchClient();
for (const p of MINI_SIZES) patchMini(p);
console.log("make-team-swf: client-team.swf and mini_perso", MINI_SIZES.join("/"), "->", outDir);
