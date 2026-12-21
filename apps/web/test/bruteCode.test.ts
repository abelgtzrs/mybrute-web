import { describe, expect, it } from "vitest";
import { bitsToHex, type SpecBrute } from "@mybrute/engine";
import { exportBrute, exportBrutes, importBrutes } from "../src/lab/bruteCode";

const brute: SpecBrute = { name: "Axe tank", id: 12345, team: 0, levelUps: 4, gfx: "0;0;1;2;3;0;1;2;3;4;5;1;2;3;4;5", choices: [0, 1, 1, 0], avoid: ["Weapons:AXE"] };

describe("brute JSON", () => {
  it("round-trips one brute", () => {
    const text = exportBrute(brute);
    expect(JSON.parse(text)).toMatchObject({ format: "mybrute-brute", version: 1, level: 5, levelUps: 4, choices: [0, 1, 1, 0] });
    expect(importBrutes(text, 1)).toEqual({ brutes: [{ ...brute, team: 1 }], errors: [] });
  });
  it("round-trips a list and names the broken entry", () => {
    const list = JSON.parse(exportBrutes([brute, brute]));
    list[1].id = 0;
    const r = importBrutes(JSON.stringify(list));
    expect(r.brutes).toHaveLength(1);
    expect(r.errors).toEqual(["Brute 2: The brute has an invalid id."]);
  });
  it("fills missing choices with first options and accepts level alone", () => {
    const r = importBrutes(JSON.stringify({ name: "B", id: 7, level: 3, gfx: brute.gfx }));
    expect(r.brutes[0]).toMatchObject({ levelUps: 2, choices: [0, 0] });
  });
  it("rejects damaged JSON and a bad gfx", () => {
    expect(importBrutes("{ nope").errors).toEqual(["That JSON is damaged (it doesn't parse)."]);
    expect(importBrutes(JSON.stringify({ ...JSON.parse(exportBrute(brute)), gfx: "x" })).errors[0]).toMatch(/gfx/);
  });
  it("still reads an old MYBRUTE1 code", () => {
    const b64 = btoa(JSON.stringify({ n: "Old", i: 99, l: 2, g: brute.gfx, c: bitsToHex([0, 1], 2) })).replace(/=+$/, "");
    expect(importBrutes("MYBRUTE1:" + b64).brutes[0]).toMatchObject({ name: "Old", id: 99, levelUps: 2, choices: [0, 1] });
  });
});
