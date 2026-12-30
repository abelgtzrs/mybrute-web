// Runs the real Lua script against pretend game memory, then decodes the file it writes.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LuaFactory } from "wasmoon";
import { describe, expect, it } from "vitest";
import { parseGameFile, watchGameFile } from "../src/emulator.js";
import { decodeMon } from "../src/gen3.js";
import { charizard, encodeMon, fakeMemory, treecko } from "./fake-game.js";

/** Runs bizhawk/overlay.lua for a while with stand-ins for BizHawk's functions. */
async function runScript(read: (at: number, n: number) => number[], { frames = 20, system = "GBA" } = {}) {
  const lua = await new LuaFactory().createEngine();
  const writes: string[] = [];
  const log: string[] = [];
  lua.global.set("js_read", (at: number, n: number) => read(at, n).join(","));
  lua.global.set("js_write", (s: string) => { writes.push(s); });
  lua.global.set("js_log", (s: string) => { log.push(s); });
  await lua.doString(`
    local frames = 0
    memory = { read_bytes_as_array = function(at, n, domain)
      assert(domain == "System Bus")
      local t = {} for v in js_read(at, n):gmatch("%d+") do t[#t + 1] = tonumber(v) end return t
    end }
    emu = { getsystemid = function() return "${system}" end, frameadvance = function() frames = frames + 1; if frames > ${frames} then error("STOP") end end }
    console = { log = js_log }
    io = { open = function(path) assert(path == "live/game.txt")
      local parts = {}
      return { write = function(_, ...) for _, p in ipairs({...}) do parts[#parts + 1] = p end end, close = function() js_write(table.concat(parts)) end }
    end }`);
  const script = readFileSync(new URL("../bizhawk/overlay.lua", import.meta.url), "utf8");
  await lua.doString(script).catch((e: Error) => { if (!e.message.includes("STOP")) throw e; });
  lua.global.close();
  return { writes, log };
}

describe("overlay.lua to decoded game", () => {
  it("reads a FireRed team, run info and who is fighting", async () => {
    const { writes } = await runScript(fakeMemory().read);
    expect(writes).toHaveLength(1); // nothing changed, so it wrote only once
    const game = parseGameFile(writes[0])!;
    expect(game.run).toEqual({
      game: "FireRed", trainer: "RED", badges: [true, true, false, false, false, false, false, false],
      location: "Pallet Town", playtime: "12:07", money: 3000, caught: 3, nextFight: "Lt. Surge", levelCap: 24,
    });
    expect(game.team.map((m) => m.dex)).toEqual([6, 252]);
    expect(game.activeId).toBe(game.team[0].id);
    expect(game.team[0]).toMatchObject({
      nickname: "Ember", level: 47, hp: 90, maxHp: 150, status: "burn", item: "Leftovers", ability: "Blaze", egg: false,
      moves: [{ name: "Flamethrower", type: "fire", pp: 12, maxPp: 24 }, { name: "Fly", type: "flying", pp: 15, maxPp: 15 }],
    });
  });

  it("knows LeafGreen, and stays quiet for games it can't read", async () => {
    expect(parseGameFile((await runScript(fakeMemory("BPGE").read)).writes[0])!.run.game).toBe("LeafGreen");
    const emerald = await runScript(fakeMemory("BPEE").read);
    expect(emerald.writes).toEqual([]);
    expect(emerald.log[0]).toContain("BPEE isn't supported");
    const ds = await runScript(fakeMemory().read, { system: "NDS" });
    expect(ds.writes).toEqual([]);
    expect(ds.log[0]).toContain("Manual mode");
  });

  it("keeps writing now and then so the server knows it is alive", async () => {
    expect((await runScript(fakeMemory().read, { frames: 300 })).writes.length).toBe(3);
  });

  it("ignores half-written files, unloaded saves and values caught mid-change", async () => {
    const game = fakeMemory();
    const good = (await runScript(game.read)).writes[0];
    expect(parseGameFile(good.slice(0, 900))).toBeNull();
    game.put(0x02024284 + 40, Buffer.from([1, 2, 3]));
    expect(parseGameFile((await runScript(game.read)).writes[0])).toBeNull();
    const title = fakeMemory();
    title.put(0x02024590, Buffer.alloc(8));
    expect(parseGameFile((await runScript(title.read)).writes[0])).toBeNull();
  });
});

describe("decoding a Pokémon", () => {
  it("handles all 24 block orders", () => {
    for (let personality = 0; personality < 24; personality++) {
      const mon = decodeMon(encodeMon({ ...charizard, personality }))!;
      expect([mon.dex, mon.item, mon.moves[0].name]).toEqual([6, "Leftovers", "Flamethrower"]);
    }
  });
  it("works out shininess, gender, eggs and experience", () => {
    expect(decodeMon(encodeMon({ ...charizard, personality: 0x00010002, trainerId: 0x00030001 }))).toMatchObject({ shiny: true, gender: "female" });
    expect(decodeMon(encodeMon({ ...charizard, personality: 0xff }))).toMatchObject({ shiny: false, gender: "male" });
    expect(decodeMon(encodeMon({ ...treecko, egg: true }))!.egg).toBe(true);
    expect(decodeMon(encodeMon(treecko))!.exp).toBe(0); // 135 is exactly level 5
  });
});

it("notices a new file, and when the script stops", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "overlay-")), "game.txt");
  const { writes } = await runScript(fakeMemory().read);
  const seen: string[] = [];
  const stop = watchGameFile(file, (s) => seen.push(s.run.trainer), (c) => seen.push(`connected ${c}`));
  writeFileSync(file, writes[0]);
  await expect.poll(() => seen).toEqual(["connected true", "RED"]);
  stop();
});
