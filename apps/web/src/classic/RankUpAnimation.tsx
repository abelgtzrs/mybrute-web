import { useEffect, useRef, useState } from "react";
import { registerEnd, swfUrl } from "../swf/ruffle";
import { SwfPlayer } from "../swf/SwfPlayer";

type Phase = "out" | "black" | "in";
const BLACK_MS = 800;
const PASS_TIMEOUT_MS = 8000; // if the SWF never signals its end (Ruffle missing, file error), move on anyway

/**
 * A new rank: the brute runs out of the old rank's arena, 0.8 s of black, then runs into the new rank's arena.
 * The brute and its run cycle are rankup.swf (original art); the arenas and the timing are drawn here.
 * Escape or a click skips to the end. onDone runs exactly once.
 */
export function RankUpAnimation({ gfx, fromRank, onDone }: { gfx: string; fromRank: number; onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>("out");
  const finished = useRef(false);
  const finish = useRef(() => {});
  finish.current = () => { if (!finished.current) { finished.current = true; onDone(); } };

  // each phase moves to the next on the SWF's end signal, on the black timer, or on the safety timeout
  const [endUrl, setEndUrl] = useState<string | null>(null);
  useEffect(() => {
    const next = () => (phase === "out" ? setPhase("black") : finish.current());
    if (phase === "black") {
      const t = setTimeout(() => setPhase("in"), BLACK_MS);
      return () => clearTimeout(t);
    }
    const end = registerEnd(next);
    setEndUrl(end.url);
    const t = setTimeout(next, PASS_TIMEOUT_MS);
    return () => { clearTimeout(t); end.dispose(); setEndUrl(null); };
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rank = phase === "out" ? fromRank : fromRank + 1;
  const params = endUrl && new URLSearchParams({ gfx, mini: swfUrl("mini_perso.swf"), pass: phase, end: endUrl }).toString();
  return (
    <div className="rankup-overlay" role="dialog" aria-label="Rank up" onClick={() => finish.current()}>
      <div className="rankup-stage" style={phase === "black" ? undefined : { backgroundImage: `url(/arenas/rank-${rank}.png)` }}>
        {phase !== "black" && params && <SwfPlayer key={phase} swf="rankup.swf" params={params} label="Your brute runs to its new arena" allowScript transparent className="rankup-swf" />}
      </div>
      <p className="rankup-hint">Click or press Escape to skip</p>
    </div>
  );
}
