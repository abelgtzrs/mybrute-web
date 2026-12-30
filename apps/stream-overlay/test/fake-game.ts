// Builds pretend FireRed memory for the tests, scrambling Pokémon the same way the real game does.
export interface FakeMon { personality: number; trainerId: number; species: number; item?: number; experience: number; level: number; hp: number; maxHp: number; status?: number; moves: number[]; pp: number[]; ppUps?: number; egg?: boolean; ability?: 0 | 1; nickname: string }

export function encodeText(text: string, length: number) {
  const out = Buffer.alloc(length, 0xff);
  [...text].forEach((c, i) => {
    const n = c.charCodeAt(0);
    out[i] = c === " " ? 0 : c >= "a" ? 0xd5 + n - 97 : c >= "A" ? 0xbb + n - 65 : 0xa1 + n - 48;
  });
  return out;
}

// Position of blocks 0-3 for each personality % 24, copied from GetSubstruct in pret/pokefirered's src/pokemon.c.
const ORDERS = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,3,1,2],[0,2,3,1],[0,3,2,1],[1,0,2,3],[1,0,3,2],[2,0,1,3],[3,0,1,2],[2,0,3,1],[3,0,2,1],[1,2,0,3],[1,3,0,2],[2,1,0,3],[3,1,0,2],[2,3,0,1],[3,2,0,1],[1,2,3,0],[1,3,2,0],[2,1,3,0],[3,1,2,0],[2,3,1,0],[3,2,1,0]];

export function encodeMon(m: FakeMon): Buffer {
  const raw = Buffer.alloc(100);
  raw.writeUInt32LE(m.personality, 0);
  raw.writeUInt32LE(m.trainerId, 4);
  encodeText(m.nickname, 10).copy(raw, 8);

  const blocks = Array.from({ length: 4 }, () => Buffer.alloc(12));
  blocks[0].writeUInt16LE(m.species, 0);
  blocks[0].writeUInt16LE(m.item ?? 0, 2);
  blocks[0].writeUInt32LE(m.experience, 4);
  blocks[0][8] = m.ppUps ?? 0;
  m.moves.forEach((id, i) => { blocks[1].writeUInt16LE(id, i * 2); blocks[1][8 + i] = m.pp[i]; });
  blocks[3].writeUInt32LE((((m.egg ? 1 : 0) << 30) | ((m.ability ?? 0) << 31)) >>> 0, 4);

  const secret = Buffer.alloc(48);
  blocks.forEach((b, i) => b.copy(secret, ORDERS[m.personality % 24][i] * 12));
  let sum = 0;
  for (let i = 0; i < 48; i += 2) sum += secret.readUInt16LE(i);
  raw.writeUInt16LE(sum & 0xffff, 28);
  const key = (m.personality ^ m.trainerId) >>> 0;
  for (let i = 0; i < 48; i += 4) raw.writeUInt32LE((secret.readUInt32LE(i) ^ key) >>> 0, 32 + i);

  raw.writeUInt32LE(m.status ?? 0, 80);
  raw[84] = m.level;
  raw.writeUInt16LE(m.hp, 86);
  raw.writeUInt16LE(m.maxHp, 88);
  return raw;
}

export const charizard: FakeMon = {
  personality: 0x12345678, trainerId: 0xabcd1234, species: 6, item: 200, experience: 100_000, level: 47, hp: 90, maxHp: 150, status: 0x10,
  moves: [53, 19, 0, 0], pp: [12, 15, 0, 0], ppUps: 0b0011, nickname: "Ember",
};
// Treecko is number 277 inside the game but 252 in the National Dex.
export const treecko: FakeMon = { ...charizard, personality: 0x00000003, species: 277, item: 0, level: 5, experience: 135, hp: 0, maxHp: 20, status: 0, moves: [1], pp: [35], nickname: "TREECKO" };

/** The whole address space the Lua script looks at, as a sparse map of regions. */
export function fakeMemory(code = "BPRE", team = [charizard, treecko]) {
  const memory = new Map<number, number>();
  const put = (at: number, bytes: Buffer) => bytes.forEach((b, i) => memory.set(at + i, b));
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
  const [save1, save2] = [0x02025550, 0x02024590];
  put(0x080000ac, Buffer.from(code));
  put(0x03005008, u32(save1));
  put(0x0300500c, u32(save2));
  put(0x02024029, Buffer.from([team.length]));
  team.forEach((m, i) => put(0x02024284 + i * 100, encodeMon(m)));
  put(0x02036e10, Buffer.from([88])); // Pallet Town
  put(0x03003529, Buffer.from([0b10])); // in a battle
  put(0x02023bce, Buffer.from([0, 0]));
  put(save2, encodeText("RED", 8));
  put(save2 + 0x0e, Buffer.from([12, 0, 7])); // 12 hours, 7 minutes
  put(save2 + 0x28, Buffer.from([0b10101])); // 3 caught
  put(save2 + 0xf20, u32(0xdeadbeef));
  put(save1 + 0x290, u32(3000 ^ 0xdeadbeef));
  put(save1 + 0xfe4, Buffer.from([0b11, 0])); // two badges
  return { memory, put, read: (at: number, n: number) => Array.from({ length: n }, (_, i) => memory.get(at + i) ?? 0) };
}
