import { memo, useEffect, useRef, useState } from "react";
import { persoParams } from "@mybrute/engine";
import { portraitSnapshot } from "./portraitSnapshot";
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
  if (still && !failed) return <StillPortrait params={params} name={name} className={className} onFail={() => setFailed(true)} />;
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

/** The still picture: asked for once the element is near the screen, empty until it arrives. */
function StillPortrait({ params, name, className, onFail }: { params: string; name: string; className?: string; onFail: () => void }) {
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
    portraitSnapshot(params).then((url) => !cancelled && setSrc(url), () => !cancelled && onFail());
    return () => { cancelled = true; };
  }, [near, params]); // eslint-disable-line react-hooks/exhaustive-deps -- onFail is a fresh arrow each render
  return (
    <div ref={box} className={"swf portrait " + (className ?? "")} role="img" aria-label={`Portrait of ${name}`}>
      {src && <img src={src} alt="" className="portrait-still" />}
    </div>
  );
}
