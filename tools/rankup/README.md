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

One load plays the whole sequence: stand idle at the left side (0.5 s), run across and off to the right at fight speed (20 px per
frame, `st/Leave.hx`), stay hidden 0.8 s, jump in like a fight start (`st/ComeIn.hx`), land in the middle, hold 0.5 s.

- `gfx`: the brute's 16-part look.
- `mini`: absolute URL of `mini_perso.swf`.
- `black`: URL opened when the brute has left (the page cuts to black).
- `arena`: URL opened when the jump starts (the page shows the new arena).
- `end`: URL opened when it's over.

The page passes `javascript:` callbacks for the three cues, as fights do for their end.

The brute carries no weapon, no shield and no pets. Loading and drawing follow Motion Twin's fight client
(`LaBrute/fla/client/src/Fighter.hx`): load `mini_perso.swf`, pick the body frame (`gfx[0] % 2 + 1`), and on every
animation change `smc.gotoAndStop(anim)`, `smc.smc.gotoAndPlay(1)`, then `_init(gfx, chk)` again: the new frame's parts
start unpainted, and without the repaint they cycle through every variant. Runs at the client's 40 fps.

## Credits and licence

`mini_perso.swf` and the drawing recipe come from Motion Twin's La Brute, licensed
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). MyBrute++ is non-commercial.
