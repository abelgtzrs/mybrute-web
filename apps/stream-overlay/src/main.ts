// Starts the overlay. Run it with "npm run overlay" from the top folder of the repository.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";
import { startDemo } from "./demo.js";
import { watchGameFile } from "./emulator.js";
import { Sprites } from "./sprites.js";
import { Store } from "./store.js";
import { YouTube } from "./youtube.js";

const here = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
if (existsSync(here(".env"))) process.loadEnvFile(here(".env"));

const port = Number(process.env.OVERLAY_PORT) || 4455;
const pollSeconds = Math.max(3, Number(process.env.YOUTUBE_POLL_SECONDS) || 10);
const demo = process.argv.includes("--demo");

const store = new Store(demo ? undefined : here(".state/overlay.json")); // the demo never touches your settings
const youtube = new YouTube(store, process.env.YOUTUBE_API_KEY ?? "", pollSeconds);

if (demo) startDemo(store);
else {
  watchGameFile(here("bizhawk/live/game.txt"), (s) => store.setGame(s), (c) => store.setConnected(c));
  if (store.video) youtube.start(store.video);
}

// 127.0.0.1 means only this computer can open the pages.
try {
  await buildApp(store, youtube, new Sprites(here(".cache"))).listen({ host: "127.0.0.1", port });
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e;
  console.error(`Port ${port} is already in use. Is the overlay already running? You can change OVERLAY_PORT in .env.`);
  process.exit(1);
}

console.log(`Stream overlay is running${demo ? " with demo data" : ""}.

  Control panel (open in your browser):  http://127.0.0.1:${port}/
  Overlay (add to OBS, 1920 x 1080):     http://127.0.0.1:${port}/overlay.html
`);
