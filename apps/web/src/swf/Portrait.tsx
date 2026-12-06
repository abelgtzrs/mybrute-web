import { memo, useEffect, useRef, useState } from "react";
import { persoParams, WEAPON_IDS } from "@mybrute/engine";
import { swfSnapshot } from "./portraitSnapshot";
import { swfUrl } from "./ruffle";
import { SwfPlayer } from "./SwfPlayer";

interface Props {
  gfx: string;
  name: string;
  flip?: boolean;
  lazy?: boolean;
  className?: string;
  /** show a cached still picture instead of a live player (long lists); falls back to the player if that fails */
  still?: boolean;
}

/** A brute drawn by the original perso.swf, frozen on its idle frame. */
export const Portrait = memo(function Portrait({ gfx, name, flip, lazy = true, className, still }: Props) {
  const params = persoParams(gfx, { stop: true, flip });
  const [failed, setFailed] = useState(false);
  if (still && !failed) return <StillSwf swf="perso.swf" params={params} label={`Portrait of ${name}`} className={"portrait " + (className ?? "")} onFail={() => setFailed(true)} />;
  return (
    <SwfPlayer
      swf="perso.swf"
      params={params}
      label={`Portrait of ${name}`}
      lazy={lazy}
      transparent
      className={"portrait " + (className ?? "")}
    />
  );
});

/** A brute as the fight client draws it: the original mini_perso.swf, hosted by miniview.swf (tools/miniview), standing idle.
 *  flip mirrors the player (the SWF draws it one way only). */
export function MiniPortrait({ gfx, name, flip, anim = "normal", brute, loop = true, speed = 1, weapon = "HANDS", shield, className }: {
  gfx: string; name: string; flip?: boolean; anim?: string; brute?: boolean; loop?: boolean; speed?: number;
  /** a _Weapons id (WEAPON_IDS); HANDS = none */
  weapon?: string; shield?: boolean; className?: string;
}) {
  // anim "train" plays train0 + train1; brute draws the fierce brute shade; loop off holds the last frame (see tools/miniview)
  const params = new URLSearchParams({
    gfx, mini: swfUrl("mini_perso.swf"), anim, brute: brute ? "1" : "0", loop: loop ? "1" : "0", speed: String(speed),
    wid: String(Math.max(0, WEAPON_IDS.indexOf(weapon))), shield: shield ? "1" : "0",
  }).toString();
  return (
    <div className={"mini-portrait " + (className ?? "")} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <SwfPlayer swf="miniview.swf" params={params} label={`Fight sprite of ${name}`} lazy={false} transparent className="mini-portrait-swf" />
    </div>
  );
}

/** A still picture of a SWF: asked for once the element is near the screen, empty until it arrives. */
export function StillSwf({ swf, params, label, className, onFail }: { swf: string; params: string; label: string; className?: string; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    setSrc(null);
    swfSnapshot(swf, params).then((url) => !cancelled && setSrc(url), () => !cancelled && onFail());
    return () => { cancelled = true; };
  }, [near, swf, params]); // eslint-disable-line react-hooks/exhaustive-deps -- onFail is a fresh arrow each render
  return (
    <div ref={box} className={"swf " + (className ?? "")} role="img" aria-label={label}>
      {src && <img src={src} alt="" className="portrait-still" />}
    </div>
  );
}
