// Adds an empty 4th frame to client.swf's background clip (mcArena, sprite 185), so the page can draw arenas.
// client.swf shows background `_arena` with mcArena.gotoAndStop(_arena + 1). The original clip has 3 frames
// (arenas 0-2); Flash clamps a frame past the end to the last one, so after this patch any _arena >= 3 shows no
// background and the page's own image (apps/web/public/arenas/) shows through. Fight code is untouched.
// Run from the repo root:  node tools/client-swf/empty-arena-frame.mjs   (refuses to patch twice)
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";

const FILE = "apps/web/public/swf/client.swf";
const SPRITE = 185;
const swf = readFileSync(FILE);
if (swf.toString("latin1", 0, 3) !== "CWS") throw new Error("expected a zlib-compressed SWF (CWS)");
const body = inflateSync(swf.subarray(8)); // everything after the 8-byte header

// skip the stage rect (variable bit length) + frame rate + frame count to reach the first tag
const rectBits = 5 + 4 * (body[0] >> 3);
let p = Math.ceil(rectBits / 8) + 4;
let found = -1;
while (p < body.length) {
  const head = body.readUInt16LE(p);
  const type = head >> 6;
  let len = head & 63, hdr = 2;
  if (len === 63) { len = body.readUInt32LE(p + 2); hdr = 6; }
  if (type === 39 && body.readUInt16LE(p + hdr) === SPRITE) { found = p; break; } // DefineSprite
  if (type === 0) break;
  p += hdr + len;
}
if (found < 0) throw new Error(`sprite ${SPRITE} (mcArena) not found`);

const head = body.readUInt16LE(found);
const long = (head & 63) === 63;
const hdr = long ? 6 : 2;
const len = long ? body.readUInt32LE(found + 2) : head & 63;
const data = body.subarray(found + hdr, found + hdr + len);
const frames = data.readUInt16LE(2);
if (frames !== 3) throw new Error(`mcArena has ${frames} frames, expected 3 (already patched?)`);

// sprite body ends with End (2 zero bytes); insert RemoveObject2 depth 1 + ShowFrame before it
const removeDepth1 = Buffer.from([(28 << 6 | 2) & 255, (28 << 6 | 2) >> 8, 1, 0]);
const showFrame = Buffer.from([(1 << 6) & 255, (1 << 6) >> 8]);
const newData = Buffer.concat([data.subarray(0, len - 2), removeDepth1, showFrame, data.subarray(len - 2)]);
newData.writeUInt16LE(frames + 1, 2);
const newHead = Buffer.alloc(6); // always the long form: valid for any length
newHead.writeUInt16LE((39 << 6) | 63);
newHead.writeUInt32LE(newData.length, 2);

const newBody = Buffer.concat([body.subarray(0, found), newHead, newData, body.subarray(found + hdr + len)]);
const header = Buffer.from(swf.subarray(0, 8));
header.writeUInt32LE(8 + newBody.length, 4); // uncompressed file length
writeFileSync(FILE, Buffer.concat([header, deflateSync(newBody, { level: 9 })]));
console.log(`patched ${FILE}: mcArena now has ${frames + 1} frames`);
