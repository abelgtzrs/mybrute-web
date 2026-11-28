# rankup.swf (the brute running, for the rank up animation)

A tiny Flash 8 SWF that draws a brute with the original fight graphics (`mini_perso.swf`) and plays its original run
cycle across a transparent 500x300 stage. The page draws the arena behind it and runs the sequence
(`apps/web/src/classic/RankUpAnimation.tsx`). The built file is committed as `apps/web/public/swf/rankup.swf`;
rebuilding is a manual step.

## Rebuild

From the repo root (uses the Haxe 2.10 install from `tools/tournoi/`, see its README):

```sh
sh tools/rankup/build.sh
```

## Flashvars

- `gfx`: the brute's 16-part look.
- `mini`: absolute URL of `mini_perso.swf`.
- `pass`: `out` (runs right from near the left edge until it has left the stage) or `in` (jumps in from off-stage
  left like a fight start, `st/ComeIn.hx`: 10 frames along a falling arc, "land" in the middle, then half a second).
- `end`: a URL opened once when the pass is over (the page passes a `javascript:` callback, as fights do).

The brute carries no weapon, no shield and no pets. Loading and drawing follow Motion Twin's fight client
(`LaBrute/fla/client/src/Fighter.hx`): load `mini_perso.swf`, pick the body frame (`gfx[0] % 2 + 1`), and on every
animation change `smc.gotoAndStop(anim)`, `smc.smc.gotoAndPlay(1)`, then `_init(gfx, chk)` again: the new frame's parts
start unpainted, and without the repaint they cycle through every variant. Runs at the client's 40 fps.

## Credits and licence

`mini_perso.swf` and the drawing recipe come from Motion Twin's La Brute, licensed
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). MyBrute++ is non-commercial.
