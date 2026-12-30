// The local web server: serves the two pages, pushes live updates to them, and accepts control panel changes.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { dex, gen3 } from "./names.js";
import type { Sprites } from "./sprites.js";
import { BadInput, type Store } from "./store.js";
import type { YouTube } from "./youtube.js";

const require = createRequire(import.meta.url);
const FONTS: Record<string, string> = {
  "pixel.woff2": "@fontsource/pixelify-sans/files/pixelify-sans-latin-600-normal.woff2",
  "text-500.woff2": "@fontsource/barlow-condensed/files/barlow-condensed-latin-500-normal.woff2",
  "text-700.woff2": "@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
};

export function buildApp(store: Store, youtube: YouTube, sprites: Sprites) {
  const app = Fastify();

  // The control panel has no password, because only this computer can reach it. This check stops other
  // websites you visit from sneaking in by pointing their own domain name at your computer.
  app.addHook("onRequest", async (req, reply) => {
    if (!["localhost", "127.0.0.1"].includes(req.hostname.replace(/:\d+$/, ""))) return reply.code(403).send({ error: "Open this at http://localhost" });
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    const code = err instanceof BadInput ? 400 : (err.statusCode ?? 500);
    if (code >= 500) console.error(err);
    return reply.code(code).send({ error: code >= 500 ? "Something went wrong; see the overlay's window" : err.message });
  });

  app.register(fastifyStatic, { root: fileURLToPath(new URL("../public", import.meta.url)), cacheControl: false });
  app.get("/", (_req, reply) => reply.redirect("/control.html"));

  app.get<{ Params: { file: string } }>("/fonts/:file", async (req, reply) => {
    const font = Object.hasOwn(FONTS, req.params.file) && FONTS[req.params.file];
    if (!font) return reply.code(404).send();
    return reply.type("font/woff2").send(await readFile(require.resolve(font)));
  });

  app.get<{ Params: { dex: string }; Querystring: { shiny?: string } }>("/sprites/pokemon/:dex", async (req, reply) => {
    const id = Number(req.params.dex);
    const sprite = id === 0 || dex[id] ? await sprites.pokemon(id, req.query.shiny === "1") : null;
    if (!sprite) return reply.code(404).send();
    return reply.type(sprite.type).header("cache-control", "max-age=86400").send(sprite.data);
  });
  app.get<{ Params: { slug: string } }>("/sprites/item/:slug", async (req, reply) => {
    const sprite = /^[a-z0-9-]{1,40}$/.test(req.params.slug) ? await sprites.item(req.params.slug) : null;
    if (!sprite) return reply.code(404).send();
    return reply.type(sprite.type).header("cache-control", "max-age=86400").send(sprite.data);
  });

  // Names for the control panel's suggestions.
  app.get("/api/names", async () => ({
    pokemon: Object.entries(dex).map(([id, p]) => ({ id: Number(id), name: p.name })),
    moves: gen3.moves.flatMap((m) => (m ? [m.name] : [])),
    items: [...new Set(gen3.items.filter((n) => n && n !== "????????"))],
  }));

  // A connection that stays open so the server can push changes the moment they happen ("server-sent events").
  app.get("/events", (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    const stop = store.subscribe((event, json) => reply.raw.write(`event: ${event}\ndata: ${json}\n\n`));
    const keepAlive = setInterval(() => reply.raw.write(": still here\n\n"), 20_000);
    req.raw.on("close", () => { stop(); clearInterval(keepAlive); });
  });

  // ---- control panel actions ----
  type Body = Record<string, unknown>;
  const action = (path: string, run: (body: Body) => void) =>
    app.post(`/api/${path}`, async (req) => {
      const body = req.body;
      if (typeof body !== "object" || body === null || Array.isArray(body)) throw new BadInput("Expected JSON data");
      run(body as Body);
      return { ok: true };
    });
  const id = (b: Body) => String(b.id ?? "");
  const change = (b: Body) => {
    if (typeof b.change !== "object" || b.change === null) throw new BadInput("Nothing to change");
    return b.change as Body;
  };

  action("settings", (b) => {
    store.changeSettings(b);
    if ("video" in b) youtube.start(store.video);
  });
  action("goal", (b) => store.changeGoal(b));
  action("run", (b) => store.changeRun(b));
  action("mon", (b) => store.changeMon(id(b), change(b)));
  action("mon/add", (b) => store.addMon(b.dex));
  action("mon/remove", (b) => store.removeMon(id(b)));
  action("mon/move", (b) => store.moveMon(id(b), Number(b.by) || 0));
  action("mon/active", (b) => store.setActive(b.id === null ? null : id(b)));
  action("unpin", (b) => store.unpin(id(b)));
  action("take-over", () => store.takeOver());
  action("test-alert", () => store.alert({ title: "Professor Oak became a member!", text: "This is a test alert" }));

  return app;
}
