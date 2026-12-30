// Rebuilds data/dex.json and data/gen3.json from public sources. You only need this if the data changes.
//
//  - PokeAPI: nicely written English names, plus types as they were in generation 5 and earlier.
//  - pret/pokefirered: the ID numbers and per-species facts FireRed/LeafGreen really use.
import { writeFile } from "node:fs/promises";

const POKEAPI = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
const PRET = "https://raw.githubusercontent.com/pret/pokefirered/master";
const LAST_DEX = 649; // the last Pokémon that appears in a DS game

async function text(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

/** Good enough for the PokeAPI tables used here: none of their cells contain commas. */
async function csv(name) {
  const [head, ...lines] = (await text(`${POKEAPI}/${name}.csv`)).trim().split(/\r?\n/);
  const keys = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [keys[i], v])));
}

const english = (rows, id) => new Map(rows.filter((r) => r.local_language_id === "9").map((r) => [Number(r[id]), r.name]));

/** Reads "#define PREFIX_NAME 12" lines into { NAME: 12 }. */
function defines(source, prefix) {
  const out = {};
  for (const m of source.matchAll(new RegExp(`#define ${prefix}(\\w+)\\s+(\\d+)\\b`, "g"))) out[m[1]] = Number(m[2]);
  return out;
}

/** "MT. MOON" -> "Mt. Moon", "S.S. ANNE" -> "S.S. Anne" */
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s.])(\p{L})/gu, (_, gap, letter) => gap + letter.toUpperCase());

// ---- dex.json: every Pokémon up to generation 5, by National Dex number ----

const speciesNames = english(await csv("pokemon_species_names"), "pokemon_species_id");
const typeNames = new Map((await csv("types")).map((r) => [r.id, r.identifier]));

function typesByPokemon(rows) {
  const out = new Map();
  for (const r of rows) {
    const list = out.get(Number(r.pokemon_id)) ?? [];
    list[Number(r.slot) - 1] = typeNames.get(r.type_id);
    out.set(Number(r.pokemon_id), list);
  }
  return out;
}
const currentTypes = typesByPokemon(await csv("pokemon_types"));
// Clefairy and friends were Normal type until generation 6 turned them into Fairies.
const oldTypes = typesByPokemon((await csv("pokemon_types_past")).filter((r) => r.generation_id === "5"));

const dex = {};
for (let id = 1; id <= LAST_DEX; id++) dex[id] = { name: speciesNames.get(id), types: oldTypes.get(id) ?? currentTypes.get(id) };

// ---- gen3.json: the ID tables FireRed/LeafGreen use in memory ----

const abilityNames = english(await csv("ability_names"), "ability_id");
const moveNames = english(await csv("move_names"), "move_id");
const itemNames = english(await csv("item_names"), "item_id");

const abilityIds = defines(await text(`${PRET}/include/constants/abilities.h`), "ABILITY_");
const abilityByWord = new Map([...abilityNames.values()].map((n) => [n.toUpperCase().replace(/[^A-Z]/g, ""), n]));
const abilities = [];
for (const [word, id] of Object.entries(abilityIds)) abilities[id] = abilityByWord.get(word.replace(/_/g, "")) ?? (id ? titleCase(word.replace(/_/g, " ")) : "");

// The game numbers its species in its own order, so keep the National Dex number for each.
const speciesIds = defines(await text(`${PRET}/include/constants/species.h`), "SPECIES_");
const gameIndex = new Map((await csv("pokemon_game_indices")).filter((r) => r.version_id === "10").map((r) => [Number(r.game_index), Number(r.pokemon_id)]));
const species = {};
const speciesInfo = await text(`${PRET}/src/data/pokemon/species_info.h`);
for (const m of speciesInfo.matchAll(/\[SPECIES_(\w+)\]\s*=\s*\{\n([\s\S]*?)\n    \}/g)) {
  const id = speciesIds[m[1]];
  const national = gameIndex.get(id);
  if (!national) continue; // unused filler slots
  const info = m[2];
  const gender = info.match(/\.genderRatio = (?:PERCENT_FEMALE\(([\d.]+)\)|MON_(\w+))/);
  species[id] = {
    dex: national,
    growth: info.match(/\.growthRate = GROWTH_(\w+)/)[1].toLowerCase(),
    // The game compares this 0-255 number with the Pokémon's random "personality" value.
    gender: gender[1] ? Math.min(254, Math.floor((Number(gender[1]) * 255) / 100)) : { MALE: 0, FEMALE: 254, GENDERLESS: 255 }[gender[2]],
    abilities: info.match(/\.abilities = \{(.*?)\}/)[1].split(",").map((a) => abilityIds[a.trim().replace("ABILITY_", "")]).filter(Boolean),
  };
}

const moveIds = defines(await text(`${PRET}/include/constants/moves.h`), "MOVE_");
const moves = [];
for (const m of (await text(`${PRET}/src/data/battle_moves.h`)).matchAll(/\[MOVE_(\w+)\]\s*=\s*\{\n([\s\S]*?)\n    \}/g)) {
  const id = moveIds[m[1]];
  if (!id) continue;
  const type = m[2].match(/\.type = TYPE_(\w+)/)[1].toLowerCase();
  moves[id] = { name: moveNames.get(id), type: type === "mystery" ? "normal" : type, pp: Number(m[2].match(/\.pp = (\d+)/)[1]) };
}

const itemIndex = new Map();
for (const r of await csv("item_game_indices")) if (r.generation_id === "3") itemIndex.set(Number(r.game_index), Number(r.item_id));
const items = JSON.parse(await text(`${PRET}/src/data/items.json`)).items.map((it, id) => (it.itemId === "ITEM_NONE" ? "" : (itemNames.get(itemIndex.get(id)) ?? titleCase(it.english))));

const places = JSON.parse(await text(`${PRET}/src/data/region_map/region_map_sections.json`)).map_sections.map((s) => (s.name ? titleCase(s.name) : ""));

// Total experience needed for each level, for the six growth curves.
const GROWTH = { 1: "slow", 2: "medium_fast", 3: "fast", 4: "medium_slow", 5: "erratic", 6: "fluctuating" };
const experience = {};
for (const r of await csv("experience")) (experience[GROWTH[r.growth_rate_id]] ??= [0])[Number(r.level)] = Number(r.experience);

const fill = (list) => Array.from(list, (v) => v ?? null);
if (Object.keys(species).length !== 386) throw new Error(`Expected 386 gen 3 species, found ${Object.keys(species).length}`);
const save = (name, value) => writeFile(new URL(`../data/${name}`, import.meta.url), JSON.stringify(value) + "\n");
await save("dex.json", dex);
await save("gen3.json", { species, moves: fill(moves), abilities: fill(abilities), items, places, experience });
console.log(`${Object.keys(dex).length} Pokémon, ${Object.keys(species).length} gen 3 species, ${moves.length - 1} moves, ${items.length} items, ${places.length} places`);
