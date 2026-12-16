import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bitsToHex, describe as describeBrute, gfxParts } from "@mybrute/engine";
import { migrate } from "../src/migrate";
import { harness, Player, reset, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.app.close(); await h.db.end(); });
beforeEach(async () => { await reset(h.db); });

const LEVEL_UPS = 80;
/** A seed id and choices whose progression does (or doesn't) include the ARMOR skill. */
function find(armor: boolean) {
  for (let id = 1; ; id++) {
    const choices = Array.from({ length: LEVEL_UPS }, (_, i) => (id * 7 + i * 3) % 2);
    if (describeBrute(id, LEVEL_UPS, choices).fin.perms.includes("ARMOR") === armor) return { id, choices };
  }
}
const GFX = (slot: number) => `0;${slot};1;1;1;1;1;1;0;0;0;1;1;1;1;1`;
const slot = async (id: string) => gfxParts((await h.db.query("select gfx from brutes where id = $1", [id])).rows[0].gfx)[1];

async function admin() {
  const p = await Player.register(h.app, "boss");
  await h.db.query("update users set role = 'admin' where username = 'boss'");
  return p;
}

describe("the armor slot of the appearance", () => {
  it("follows the ARMOR skill when a brute is created and when its appearance changes", async () => {
    const p = await admin();
    const yes = find(true), no = find(false);
    const a = (await p.call("POST", "/api/admin/brutes", { name: "Armored", seedId: yes.id, gfx: GFX(0), levelUps: LEVEL_UPS, choices: yes.choices })).body.brute;
    const b = (await p.call("POST", "/api/admin/brutes", { name: "Bare", seedId: no.id, gfx: GFX(1), levelUps: LEVEL_UPS, choices: no.choices })).body.brute;
    expect(await slot(a.id)).toBe(1);
    expect(await slot(b.id)).toBe(0);
    await p.call("PUT", `/api/brutes/${a.id}/appearance`, { gfx: GFX(0) });
    await p.call("PUT", `/api/brutes/${b.id}/appearance`, { gfx: GFX(1) });
    expect(await slot(a.id)).toBe(1);
    expect(await slot(b.id)).toBe(0);
  });

  it("is fixed once for brutes saved before the rule", async () => {
    const p = await admin();
    const yes = find(true);
    const a = (await p.call("POST", "/api/admin/brutes", { name: "Old", seedId: yes.id, gfx: GFX(0), levelUps: LEVEL_UPS, choices: yes.choices })).body.brute;
    await h.db.query("update brutes set gfx = $2, bits = $3 where id = $1", [a.id, GFX(0), bitsToHex(yes.choices, LEVEL_UPS)]);
    await h.db.query("delete from schema_migrations where name = 'code_010_armor_gfx'");
    expect(await migrate(h.db)).toEqual(["code_010_armor_gfx"]);
    expect(await slot(a.id)).toBe(1);
  });
});
