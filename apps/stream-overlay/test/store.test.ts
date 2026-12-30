import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { decodeMon } from "../src/gen3.js";
import { Sprites } from "../src/sprites.js";
import { Store } from "../src/store.js";
import { emptyRun } from "../src/types.js";
import { YouTube } from "../src/youtube.js";
import { charizard, encodeMon, treecko } from "./fake-game.js";

const team = () => [decodeMon(encodeMon(charizard))!, decodeMon(encodeMon(treecko))!];
const snapshot = (t = team()) => ({ team: t, run: { ...emptyRun(), game: "LeafGreen", location: "Route 1" }, activeId: null });

describe("auto mode", () => {
  it("keeps pinned values on top of the game, even after the party is reordered", () => {
    const store = new Store();
    store.setGame(snapshot());
    const id = store.view().team[0].id;
    store.changeMon(id, { nickname: "Boss" });
    store.setGame(snapshot([team()[1], { ...team()[0], hp: 33 }]));
    expect(store.view().team[1]).toMatchObject({ nickname: "Boss", hp: 33, pinned: ["nickname"], species: "Charizard" });
    store.unpin(id);
    expect(store.view().team[1]).toMatchObject({ nickname: "Ember", pinned: [] });
  });
  it("matches the colours to the game", () => {
    const store = new Store();
    store.setGame(snapshot());
    expect(store.view().theme).toBe("leaf");
  });
});

describe("manual mode", () => {
  it("can take over the live team, and the game no longer changes it", () => {
    const store = new Store();
    store.setGame(snapshot());
    store.takeOver();
    store.setGame(snapshot([]));
    expect(store.view().team).toHaveLength(2);
    store.addMon(445); // Garchomp, from the DS games
    const id = store.view().team[2].id;
    store.changeMon(id, { moves: ["surf", "Draco Meteor"], hp: 999 });
    store.moveMon(id, -1);
    expect(store.view().team[1]).toMatchObject({ species: "Garchomp", types: ["dragon", "ground"], hp: 20, moves: [{ name: "Surf", type: "water" }, { name: "Draco Meteor", type: "normal" }] });
    for (let i = 0; i < 3; i++) store.addMon(1);
    expect(() => store.addMon(1)).toThrow("full");
  });
  it("is still there after a restart", () => {
    const file = join(mkdtempSync(join(tmpdir(), "overlay-")), "state", "overlay.json");
    const store = new Store(file);
    store.changeSettings({ source: "manual", panels: { chat: false } });
    store.addMon(25);
    const again = new Store(file).view();
    expect(again.team[0].species).toBe("Pikachu");
    expect(again.panels).toMatchObject({ chat: false, run: true });
  });
});

describe("the web server", () => {
  const setup = () => {
    const store = new Store();
    return { store, app: buildApp(store, new YouTube(store, "", 10), new Sprites("/nowhere")) };
  };
  it("accepts good changes and explains bad ones", async () => {
    const { store, app } = setup();
    const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
    expect((await post("/api/run", { location: "Mt. Moon" })).statusCode).toBe(200);
    expect(store.view().run.location).toBe("Mt. Moon");
    expect((await post("/api/run", { __proto__x: 1 })).statusCode).toBe(400);
    expect((await post("/api/settings", { layout: "3ds" })).json().error).toContain("gba, ds");
  });
  it("serves the pages and fonts", async () => {
    const { app } = setup();
    for (const url of ["/overlay.html", "/control.html", "/fonts/pixel.woff2", "/api/names"]) expect((await app.inject(url)).statusCode, url).toBe(200);
  });
  it("turns away other websites", async () => {
    const { app } = setup();
    expect((await app.inject({ url: "/api/names", headers: { host: "evil.example" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/take-over", headers: { "content-type": "text/plain" }, payload: "{}" })).statusCode).toBe(400);
  });
});
