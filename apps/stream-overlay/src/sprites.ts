// Pokémon and item pictures. They are downloaded from the PokeAPI sprite collection the first time they're
// needed and kept in .cache, so none of them are stored in this repository.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const SOURCE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";

export class Sprites {
  constructor(private folder: string) {}

  /** Animated gen 5 sprite if there is one, otherwise a still picture. Number 0 is an egg. */
  async pokemon(dex: number, shiny: boolean) {
    if (dex === 0) return this.first(["pokemon/egg.png"]);
    const s = shiny ? "shiny/" : "";
    return this.first([`pokemon/versions/generation-v/black-white/animated/${s}${dex}.gif`, `pokemon/${s}${dex}.png`]);
  }

  /** @param slug an item name in lower case with dashes, e.g. "quick-claw" */
  item(slug: string) { return this.first([`items/${slug}.png`]); }

  private async first(paths: string[]): Promise<{ type: string; data: Buffer } | null> {
    for (const path of paths) {
      const type = path.endsWith(".gif") ? "image/gif" : "image/png";
      const file = join(this.folder, path);
      const cached = await readFile(file).catch(() => null);
      if (cached) return { type, data: cached };
      const res = await fetch(`${SOURCE}/${path}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
      if (!res?.ok) continue;
      const data = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, data);
      return { type, data };
    }
    return null;
  }
}
