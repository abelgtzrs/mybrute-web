// "npm run overlay:demo": fake but realistic data, so you can set up OBS without running a game.
import type { Store } from "./store.js";
import type { GameSnapshot, Mon, Status } from "./types.js";
import { findMove } from "./names.js";

function mon(dex: number, nickname: string, level: number, hp: number, maxHp: number, item: string, ability: string, nature: string, moves: string[], extra: Partial<Mon> = {}): Mon {
  return {
    id: `demo-${dex}`, dex, nickname, level, hp, maxHp, item, ability, nature, status: "" as Status, gender: "male", shiny: false, egg: false, exp: 40,
    moves: moves.map((n) => { const m = findMove(n)!; return { name: m.name, type: m.type, pp: m.pp - 2, maxPp: m.pp }; }),
    ...extra,
  };
}

export function startDemo(store: Store) {
  const team = [
    mon(6, "Ember", 44, 131, 138, "Charcoal", "Blaze", "Adamant", ["Flamethrower", "Fly", "Slash", "Dragon Claw"]),
    mon(131, "Nessie", 42, 171, 189, "Mystic Water", "Shell Armor", "Modest", ["Surf", "Ice Beam", "Body Slam", "Perish Song"], { gender: "female", exp: 80 }),
    mon(26, "", 41, 34, 101, "Magnet", "Static", "Timid", ["Thunderbolt", "Quick Attack", "Double Team", "Thunder Wave"], { status: "paralysis" }),
    mon(143, "Tank", 43, 0, 221, "Leftovers", "Thick Fat", "Careful", ["Body Slam", "Rest", "Shadow Ball", "Yawn"]),
    mon(130, "Goldfish", 40, 88, 142, "", "Intimidate", "Jolly", ["Waterfall", "Dragon Rage", "Bite", "Thrash"], { shiny: true, exp: 12 }),
    mon(94, "", 41, 104, 104, "Spell Tag", "Levitate", "Naive", ["Shadow Ball", "Psychic", "Hypnosis", "Thunderbolt"], { exp: 65 }),
  ];
  const game: GameSnapshot = {
    team,
    run: { game: "FireRed", trainer: "Red", badges: [true, true, true, true, true, true, false, false], location: "Seafoam Islands", playtime: "23:41", money: 48210, caught: 67, nextFight: "Blaine", levelCap: 47 },
    activeId: "demo-6",
  };
  store.setConnected(true);
  store.setGame(game);
  store.setYoutube({ status: "Demo data", viewers: 42, likes: 31, subscribers: 74 });
  const lines = [["Misty", "that Charizard is carrying"], ["Brock", "rock slide would end this run"], ["Bill", "did you grab the Leftovers?"], ["Daisy", "Tank nooooo"], ["Lt. Surge", "Raichu needs a Paralyze Heal"]];
  let n = 0;
  const chat = () => { const [author, text] = lines[n % lines.length]; store.addChat([{ id: `demo-${n++}`, authorId: author, author, role: author === "Bill" ? "mod" : author === "Daisy" ? "member" : "", text }]); };
  for (let i = 0; i < lines.length; i++) chat();

  // Charizard takes a hit every few seconds and heals up when it gets low.
  const timer = setInterval(() => {
    const [lead, ...rest] = game.team;
    const hp = lead.hp < 40 ? lead.maxHp : lead.hp - 25;
    game.team = [{ ...lead, hp }, ...rest];
    store.setGame({ ...game });
    chat();
  }, 4000);
  return () => clearInterval(timer);
}
