# Third-party material and credits

MyBrute++ is an unofficial, non-commercial fan revival of **La Brute** (also known as *MyBrute* and *El Bruto*), a game by
**Motion Twin**. It is not affiliated with or endorsed by Motion Twin. "La Brute", "MyBrute", "El Bruto" and "Muxxu" belong to
Motion Twin; they are used here only to say what this project is a revival of.

This file says what in the repository comes from Motion Twin, where it came from, what we changed, and what is still to be confirmed.

## The source: Motion Twin's Web Games Archives

Motion Twin published the sources and data of several of its web games, La Brute included
("Muxxu La Brute", 2010), at <https://github.com/motion-twin/WebGamesArchives>. Its README and `LICENSE.txt` say:

> This work is licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License.
> <http://creativecommons.org/licenses/by-nc-sa/4.0/>

This file refers to commit `8b8e2f202e1fa8cdf1d96e4140dad0cba458054e` (2 Nov 2023). The La Brute part of the archive (`Muxxu/LaBrute`) holds the
Haxe source of the fight client (`fla/client`), the engine (`src/com`: `Arena.hx`, `Data.hx`, `Gladiator.hx`, `Lang.hx`), the inventory
(`fla/inventory`), the tournament (`fla/tournoi`), the portraits (`fla/perso`, `fla/mini`), and the art libraries and images.

**What that licence asks of us, and what we do**

| Term | In this project |
|---|---|
| Attribution | This file, the README's credits, and the notes in `tools/*/README.md`. |
| Indicate changes | Listed per item below. Changes to Motion Twin code are marked `MyBrute++` in the source. |
| NonCommercial | No ads, payments or paid features. Anyone who wants to use this commercially must ask Motion Twin first. |
| ShareAlike | Material adapted from the archive stays under CC BY-NC-SA 4.0, including our adaptations of it. |
| No endorsement | Nothing here is presented as official. |

## What comes from where

### Taken verbatim from the archive

| Files | Archive path |
|---|---|
| `apps/web/public/ranks/0.png` to `11.png` (rank icons) | `Muxxu/LaBrute/www/img/icons/0.png` to `11.png` (byte-identical) |

### Built by this project from the archive's sources

| Files | How | Changes |
|---|---|---|
| `apps/web/public/swf/tournoi.swf` | `tools/tournoi` (Motion Twin's `Tournoi.hx`, `mt` libraries, `fla/tournoi/gfx.swf`) | extended from 64 to 256 entrants, new flashvars; every change marked `MyBrute++`. A stand-in for Motion Twin's `Codec`, which is not in the archive. |
| `apps/web/public/swf/rankup.swf`, `miniview.swf` | `tools/rankup`, `tools/miniview` | new small movies that load the original `mini_perso.swf` and draw it the way the fight client does. |

### Adapted from Motion Twin's material

| Files | Based on | Changes |
|---|---|---|
| `packages/engine/vendor/glad.js`, `fight.js` | Haxe 4.3.7 builds of the project's `oracle/` harness (`GladAPI`, `FightAPI`) around the engine logic of `src/com` (`Arena.hx`, `Data.hx`, `Gladiator.hx`) | the harness sources are **not yet in this repository** and the exact derivation from the archive's files still has to be written down; `fight.js` has one documented patch (it also returns team counters). Checked so far: the weapon table equals `Data.hx` exactly. |
| `packages/engine/src/generated/*.js` | the files above | wrapped as ES modules, enum order and weapon statistics extracted; no change to the game rules. |
| `apps/web/src/inventory/texts.generated.ts` | `src/com/Lang.hx` (names and descriptions in English, French, Spanish, German) | extracted unchanged except three English weapon names corrected (hammer was "axe", club was "bumps", "halbard" spelled "halberd"). The row labels in `tooltips.ts` are our own translations. |
| `apps/web/src/inventory/art.generated.ts` | the vector art of `inventory.swf` (from `fla/inventory/gfx.fla`) | converted to SVG; the bear is drawn at 60%. |
| `docs/engine/*`, `GAMEPLAY_FACTS.txt` | the Haxe sources and the engine's behaviour | our descriptions. |

### Compiled game files from the live game: needs confirmation

These four files are copies of the game's compiled client files. The **archive holds their sources but not these binaries.**
We would like Motion Twin to confirm that we may redistribute them under the same CC BY-NC-SA 4.0 terms, or to say
that we should rebuild them ourselves from the archive instead.

| File | SHA-256 | Archive source | Changes by us |
|---|---|---|---|
| `apps/web/public/swf/client.swf` | `c30592255a8a72474556a87706f8016940afc6cc437d0fbc873da3fa6de9e848` | `fla/client` | `Arena.checkDeaths` patched so teams of several brutes end correctly; an empty fourth background frame added (`tools/client-swf`). |
| `apps/web/public/swf/mini_perso.swf` | `bf4a3ac17e3e70f5c4e0d88bbf93dad1ccb2162b680f93b98e91ce73ed29c513` | `fla/mini` | none |
| `apps/web/public/swf/perso.swf` | `d51c64b18809293458e6f607d5411c6733e20aab8369fa3314ccc2fc1880db0e` | `fla/perso` | none |
| `apps/web/public/swf/inventory.swf` | `4472050814fe6b7e1b05f21cc9da2b5e27958c0744056e1c93737e4bab39caac` | `fla/inventory` | none |
| `apps/web/public/swf/inventory-transparent.swf` | `db8dd76706f55ce37722c963f521c980cb8b81f98272ef3a32d6184f74ead2b0` | derived from `inventory.swf` | one empty background sprite (`apps/web/scripts/derive-inventory.mjs`); no longer used. |

Not committed, built at install time from the files above: `public/swf/team/client-team.swf` (the HUD panels' size read from a `hud`
flashvar) and `public/swf/team/mini_perso_<n>.swf` (fighters at n percent), by `apps/web/scripts/make-team-swf.mjs`.

### Original to this project

The web app, the server, the engine's TypeScript adapters, the tests, the build tools and `packages/engine/vendor/labrute.js` and
`fightlog.js` (the payload codec, written by observing the client's data format). The licence of this original code is set in
`LICENSE` (to be added).

### Provenance still to be written down

| Files | What is missing |
|---|---|
| `apps/web/public/arenas/rank-0.png` to `rank-11.png`, `apps/web/public/app-icon-*.png` | who made them and under what terms |

## Software we depend on

Production dependencies are under MIT, ISC, BSD-3-Clause, BlueOak-1.0.0 and (MIT OR Apache-2.0) (Ruffle). `swf-parser` (AGPL-3.0-or-later)
is a development tool used only to convert the inventory art; none of it is part of the app or of the generated files.
