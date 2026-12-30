// Turns raw FireRed/LeafGreen memory into a team and run info.
// The layouts follow the pret/pokefirered project: include/pokemon.h and include/global.h.
import { gen3 } from "./names.js";
import type { GameSnapshot, Mon, Move, Run, Status } from "./types.js";

const MON_SIZE = 100;
const NATURES = [
  "Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax", "Timid", "Hasty", "Serious",
  "Jolly", "Naive", "Modest", "Mild", "Quiet", "Bashful", "Rash", "Calm", "Gentle", "Sassy", "Careful", "Quirky",
];

/** Each boss and the level of their strongest Pokémon (src/data/trainer_parties.h), in badge order. */
const BOSSES: [string, number][] = [
  ["Brock", 14], ["Misty", 21], ["Lt. Surge", 24], ["Erika", 29], ["Koga", 43], ["Sabrina", 43], ["Blaine", 47], ["Giovanni", 50],
];
const CHAMPION: [string, number] = ["Champion", 63];

// A Pokémon's data is split into 4 blocks that are stored in a shuffled order. For each of the 24
// possible orders, this says where to find blocks 0 (growth), 1 (moves), 2 (training) and 3 (misc).
const BLOCK_ORDERS = [
  "0123", "0132", "0213", "0312", "0231", "0321", "1023", "1032", "2013", "3012", "2031", "3021",
  "1203", "1302", "2103", "3102", "2301", "3201", "1230", "1320", "2130", "3120", "2310", "3210",
];

/** The game doesn't store text as ASCII; it has its own character table. */
export function decodeText(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) {
    if (b === 0xff) break; // end of text
    if (b >= 0xbb && b <= 0xd4) out += String.fromCharCode(65 + b - 0xbb); // A-Z
    else if (b >= 0xd5 && b <= 0xee) out += String.fromCharCode(97 + b - 0xd5); // a-z
    else if (b >= 0xa1 && b <= 0xaa) out += String.fromCharCode(48 + b - 0xa1); // 0-9
    else out += ({ 0x00: " ", 0x1b: "é", 0x2d: "&", 0xab: "!", 0xac: "?", 0xad: ".", 0xae: "-", 0xb0: "…", 0xb1: "“", 0xb2: "”", 0xb3: "‘", 0xb4: "’", 0xb5: "♂", 0xb6: "♀", 0xb8: ",", 0xba: "/" } as Record<number, string>)[b] ?? "";
  }
  return out.trim();
}

function decodeStatus(value: number): Status {
  if (value & 0b111) return "sleep"; // these 3 bits count the turns left asleep
  if (value & 0x88) return "poison"; // normal or bad poison
  if (value & 0x10) return "burn";
  if (value & 0x20) return "freeze";
  if (value & 0x40) return "paralysis";
  return "";
}

/** Reads one 100-byte party slot. Returns null if the bytes don't make sense, e.g. the game was halfway through changing them. */
export function decodeMon(raw: Buffer): Mon | null {
  const personality = raw.readUInt32LE(0);
  const trainerId = raw.readUInt32LE(4);

  // Undo the scrambling: every 4 bytes are XORed with these two numbers combined.
  const secret = Buffer.from(raw.subarray(32, 80));
  const key = (personality ^ trainerId) >>> 0;
  let sum = 0;
  for (let i = 0; i < 48; i += 4) {
    secret.writeUInt32LE((secret.readUInt32LE(i) ^ key) >>> 0, i);
    sum += secret.readUInt16LE(i) + secret.readUInt16LE(i + 2);
  }
  if ((sum & 0xffff) !== raw.readUInt16LE(28)) return null; // the game's own checksum

  const order = BLOCK_ORDERS[personality % 24];
  const block = (n: number) => secret.subarray(Number(order[n]) * 12, Number(order[n]) * 12 + 12);
  const [growth, attacks, , misc] = [block(0), block(1), block(2), block(3)];

  const info = gen3.species[growth.readUInt16LE(0)];
  if (!info) return null;

  const level = raw[84];
  const experience = growth.readUInt32LE(4);
  const curve = gen3.experience[info.growth];
  const exp = level >= 100 ? 100 : ((experience - curve[level]) / (curve[level + 1] - curve[level])) * 100;

  const moves: Move[] = [];
  for (let i = 0; i < 4; i++) {
    const move = gen3.moves[attacks.readUInt16LE(i * 2)];
    if (!move) continue;
    const ppUps = (growth[8] >> (i * 2)) & 3; // each PP Up adds a fifth
    moves.push({ name: move.name, type: move.type, pp: attacks[8 + i], maxPp: move.pp + Math.floor((move.pp * 20 * ppUps) / 100) });
  }

  const flags = misc.readUInt32LE(4); // the last two bits: is it an egg, and which ability it has
  const shinyValue = (trainerId >>> 16) ^ (trainerId & 0xffff) ^ (personality >>> 16) ^ (personality & 0xffff);
  const abilityId = info.abilities[flags >>> 31] ?? info.abilities[0];

  return {
    id: `${personality.toString(16)}-${trainerId.toString(16)}`,
    dex: info.dex,
    nickname: decodeText(raw.subarray(8, 18)),
    level,
    hp: raw.readUInt16LE(86),
    maxHp: raw.readUInt16LE(88),
    status: decodeStatus(raw.readUInt32LE(80)),
    item: gen3.items[growth.readUInt16LE(2)] ?? "",
    ability: gen3.abilities[abilityId] ?? "",
    nature: NATURES[personality % 25],
    gender: info.gender === 255 ? "" : info.gender === 254 ? "female" : info.gender === 0 ? "male" : info.gender > (personality & 0xff) ? "female" : "male",
    shiny: shinyValue < 8,
    egg: ((flags >>> 30) & 1) === 1,
    exp: Math.max(0, Math.min(100, Math.round(exp))),
    moves,
  };
}

/** Decodes everything the emulator script sent. Returns null when there's nothing trustworthy to show yet. */
export function decodeFireRedLeafGreen(code: string, data: Record<string, Buffer>): GameSnapshot | null {
  const { party, partyCount, trainer, badges, money, secretKey, mapSection, battle, battlerIndex } = data;

  // Before a save is loaded the trainer name is blank.
  const trainerName = decodeText(trainer.subarray(0, 8));
  if (!trainerName) return null;

  const count = partyCount[0];
  if (count > 6) return null;
  const team: Mon[] = [];
  for (let i = 0; i < count; i++) {
    const mon = decodeMon(party.subarray(i * MON_SIZE, (i + 1) * MON_SIZE));
    if (!mon) return null; // caught mid-change; the next reading comes a moment later
    team.push(mon);
  }

  const cash = (money.readUInt32LE(0) ^ secretKey.readUInt32LE(0)) >>> 0;
  if (cash > 999_999) return null; // the game's own limit, so this was also mid-change

  let caught = 0;
  for (const byte of trainer.subarray(0x28, 0x28 + 52)) for (let bit = 0; bit < 8; bit++) caught += (byte >> bit) & 1;

  const badgeList = Array.from({ length: 8 }, (_, i) => ((badges[0] >> i) & 1) === 1);
  const beatTheGame = ((badges[1] >> 4) & 1) === 1;
  const nextBadge = badgeList.indexOf(false);
  const [nextFight, levelCap] = beatTheGame ? ["", null] : nextBadge === -1 ? CHAMPION : BOSSES[nextBadge];

  const run: Run = {
    game: code === "BPGE" ? "LeafGreen" : "FireRed",
    trainer: trainerName,
    badges: badgeList,
    location: gen3.places[mapSection[0]] ?? "",
    playtime: `${trainer.readUInt16LE(0x0e)}:${String(trainer[0x10]).padStart(2, "0")}`,
    money: cash,
    caught,
    nextFight,
    levelCap,
  };

  const inBattle = (battle[0] & 0b10) !== 0;
  return { team, run, activeId: inBattle ? (team[battlerIndex.readUInt16LE(0)]?.id ?? null) : null };
}
