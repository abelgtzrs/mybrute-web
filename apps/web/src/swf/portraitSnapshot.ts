// Still pictures of SWFs (perso.swf portraits, inventory.swf), so long lists (the Bench, opponents) show
// <img>s instead of one Flash player each. Looks are drawn one at a time in a short-lived hidden player and cached by their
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

/** stage size of each SWF we take stills of */
const STAGES: Record<string, [number, number]> = { "perso.swf": [90, 175], "inventory-transparent.swf": [330, 600] };

/** A PNG data URL of this SWF with these FlashVars. Rejects if Ruffle can't draw it. */
export function swfSnapshot(swf: string, params: string): Promise<string> {
  const key = swf + "?" + params;
  let shot = cache.get(key);
  if (!shot) {
    shot = queue.then(() => draw(swf, params));
    queue = shot.catch(() => {});
    // a failed look can be tried again later
    shot.catch(() => cache.delete(key));
    cache.set(key, shot);
  }
  return shot;
}

async function draw(swf: string, params: string): Promise<string> {
  const player = (await ruffleReady()).createPlayer();
  const [w, h] = STAGES[swf];
  // twice the stage size, off screen but still rendered (display: none would stop it drawing)
  player.style.cssText = `position:fixed;left:-${w * 2 + 100}px;top:0;width:${w * 2}px;height:${h * 2}px;pointer-events:none`;
  player.setAttribute("aria-hidden", "true");
  document.body.append(player);
  try {
    await player.load({
      url: SWF_BASE + swf, parameters: params, base: SWF_BASE, autoplay: "on", letterbox: "on",
      contextMenu: "off", unmuteOverlay: "hidden", splashScreen: false, logLevel: "warn", wmode: "transparent", backgroundColor: null,
    });
    // the first frame with anything drawn is the finished picture; take the second such frame to be safe
    let drawnFrames = 0;
    for (let i = 0; i < 180; i++) {
      await frame();
      const canvas = player.shadowRoot?.querySelector("canvas");
      const copy = canvas?.width ? inkedCopy(canvas) : null;
      drawnFrames = copy ? drawnFrames + 1 : 0;
      if (copy && drawnFrames === 2) return copy.toDataURL();
    }
    throw new Error(swf + " drew nothing");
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
