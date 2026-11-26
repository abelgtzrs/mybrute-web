// Still pictures of perso.swf portraits, so long lists (the Bench) show <img>s instead of one Flash
// player per brute. Looks are drawn one at a time in a short-lived hidden player and cached by their
// FlashVars, so each look is drawn once per visit.
//
// Two Ruffle details this depends on (checked against the pinned 0.7.0 nightly):
// - only the default wgpu-webgl renderer draws brutes right; the "webgl" and "canvas" ones draw them black.
// - wgpu-webgl clears its canvas after each frame, so the picture is read inside requestAnimationFrame,
//   which runs after Ruffle has drawn that frame and before the browser clears it.
import { ruffleReady, SWF_BASE } from "./ruffle";

// shortcut: memory only, so a reload draws them again; move to IndexedDB if that gets slow
const cache = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();
const frame = () => new Promise((r) => requestAnimationFrame(r));

/** A PNG data URL of perso.swf with these FlashVars. Rejects if Ruffle can't draw it. */
export function portraitSnapshot(params: string): Promise<string> {
  let shot = cache.get(params);
  if (!shot) {
    shot = queue.then(() => draw(params));
    queue = shot.catch(() => {});
    // a failed look can be tried again later
    shot.catch(() => cache.delete(params));
    cache.set(params, shot);
  }
  return shot;
}

async function draw(params: string): Promise<string> {
  const player = (await ruffleReady()).createPlayer();
  // twice perso.swf's 90x175 stage, off screen but still rendered (display: none would stop it drawing)
  player.style.cssText = "position:fixed;left:-1000px;top:0;width:180px;height:350px;pointer-events:none";
  player.setAttribute("aria-hidden", "true");
  document.body.append(player);
  try {
    await player.load({
      url: SWF_BASE + "perso.swf", parameters: params, base: SWF_BASE, autoplay: "on", letterbox: "on",
      contextMenu: "off", unmuteOverlay: "hidden", splashScreen: false, logLevel: "warn", wmode: "transparent", backgroundColor: null,
    });
    // the first frame with anything drawn is the finished portrait; take the second such frame to be safe
    let drawnFrames = 0;
    for (let i = 0; i < 180; i++) {
      await frame();
      const canvas = player.shadowRoot?.querySelector("canvas");
      const copy = canvas?.width ? inkedCopy(canvas) : null;
      drawnFrames = copy ? drawnFrames + 1 : 0;
      if (copy && drawnFrames === 2) return copy.toDataURL();
    }
    throw new Error("perso.swf drew nothing");
  } finally {
    player.remove();
  }
}

/** a 2D copy of Ruffle's WebGL canvas if anything is drawn on it, else null */
function inkedCopy(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(canvas, 0, 0);
  const px = ctx.getImageData(0, 0, copy.width, copy.height).data;
  for (let i = 3; i < px.length; i += 4) if (px[i]) return copy;
  return null;
}
