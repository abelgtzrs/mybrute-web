import { useEffect, useRef, useState } from "react";
import { registerEnd, swfUrl } from "../swf/ruffle";
import { SwfPlayer } from "../swf/SwfPlayer";

type Scene = "old" | "black" | "new";
// if the SWF never finishes (Ruffle missing, file error), move on anyway; the whole sequence takes about 3 s
const TIMEOUT_MS = 10000;

/**
 * A new rank: the brute stands in the old rank's arena, runs off, 0.8 s of black, then jumps into the new rank's arena.
 * rankup.swf plays the whole sequence in one load (original art and fight timing) and cues the page to cut to black
 * and to show the new arena, so nothing reloads in between. Escape or a click skips. onDone runs exactly once.
 */
/** fromArena / toArena: which rank's arena art each scene shows (public/arenas/rank-N.png). */
export function RankUpAnimation({ gfx, fromArena, toArena, onDone }: { gfx: string; fromArena: number; toArena: number; onDone: () => void }) {
  const [scene, setScene] = useState<Scene>("old");
  const finished = useRef(false);
  const finish = useRef(() => {});
  finish.current = () => { if (!finished.current) { finished.current = true; onDone(); } };

  // registered in an effect so React StrictMode's remount registers them again
  const [params, setParams] = useState<string | null>(null);
  useEffect(() => {
    const black = registerEnd(() => setScene("black"));
    const arena = registerEnd(() => setScene("new"));
    const end = registerEnd(() => finish.current());
    setParams(new URLSearchParams({ gfx, mini: swfUrl("mini_perso.swf"), black: black.url, arena: arena.url, end: end.url }).toString());
    const t = setTimeout(() => finish.current(), TIMEOUT_MS);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish.current();
    window.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey); black.dispose(); arena.dispose(); end.dispose(); setParams(null); };
  }, [gfx]);

  const arena = scene === "black" ? undefined : { backgroundImage: `url(/arenas/rank-${scene === "old" ? fromArena : toArena}.png)` };
  return (
    <div className="rankup-overlay" role="dialog" aria-label="Rank up" onClick={() => finish.current()}>
      <div className="rankup-stage" style={arena}>
        {params && <SwfPlayer swf="rankup.swf" params={params} label="Your brute runs to its new arena" allowScript transparent className="rankup-swf" />}
      </div>
      <p className="rankup-hint">Click or press Escape to skip</p>
    </div>
  );
}
