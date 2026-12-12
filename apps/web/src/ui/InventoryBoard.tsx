import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { composeInventory, LAYOUT, ICON_COUNT, parseTip, tipId, type InventoryArt, type Kit, type Tip } from "../inventory/compose";
import { tipContent, type Lang, type TipContent, type Texts } from "../inventory/tooltips";

// The art and the texts are large (about 175 KB compressed together), so they are fetched the first time an inventory is shown.
interface Loaded { art: InventoryArt; texts: Texts }
let loading: Promise<Loaded> | null = null;
const load = () => (loading ??= Promise.all([import("../inventory/art.generated"), import("../inventory/texts.generated")]).then(([a, t]) => ({ art: a as InventoryArt, texts: t.TEXTS as Texts })));

/**
 * A brute's inventory drawn as SVG, the way the original inventory.swf shows it: the board with the weapons it has,
 * the grid of permanent bonuses, supers and talents (the ones it lacks faded), and its pets. No Flash involved.
 * Pointing at (or focusing) an icon it has, or a weapon, shows a tooltip in the chosen language.
 * Fills the box it is given, keeping the 330 x 600 proportions.
 */
export function InventoryBoard({ kit, label, lang = "en", ownedOnly = false }: { kit: Kit | null; label: string; lang?: Lang; ownedOnly?: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    load().then((l) => live && setLoaded(l), () => {});
    return () => { live = false; };
  }, []);

  const content = (tip: Tip) => (loaded ? tipContent(tip, loaded.texts, lang) : null);
  const markup = useMemo(
    () => (loaded && kit ? composeInventory(loaded.art, kit, { ownedOnly, label: (tip) => tipContent(tip, loaded.texts, lang)?.title ?? "" }) : ""),
    [loaded, kit, ownedOnly, lang],
  );

  const [shown, setShown] = useState<{ tip: Tip; rect: DOMRect } | null>(null);
  const show = (e: ReactPointerEvent | FocusEvent) => {
    const el = (e.target as Element).closest?.("[data-tip]");
    const tip = parseTip(el?.getAttribute("data-tip"));
    setShown(tip && el ? { tip, rect: el.getBoundingClientRect() } : null);
  };
  useEffect(() => {
    if (!shown) return;
    const hide = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setShown(null); };
    window.addEventListener("keydown", hide);
    window.addEventListener("scroll", hide, true);
    return () => { window.removeEventListener("keydown", hide); window.removeEventListener("scroll", hide, true); };
  }, [shown]);

  const tipText = shown ? content(shown.tip) : null;
  return (
    <>
      <svg
        className="inventory-art inventory-swf"
        viewBox={`0 0 ${LAYOUT.width * 20} ${LAYOUT.height * 20}`}
        preserveAspectRatio="xMidYMin meet"
        role="group"
        aria-label={label}
        onPointerOver={show}
        onPointerLeave={() => setShown(null)}
        onFocus={show}
        onBlur={() => setShown(null)}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
      {shown && tipText && loaded && createPortal(<InventoryTip tip={shown.tip} rect={shown.rect} content={tipText} art={loaded.art} />, document.body)}
    </>
  );
}

const ICON_BOX = 34 * 20; // twips

function InventoryTip({ tip, rect, content, art }: { tip: Tip; rect: DOMRect; content: TipContent; art: InventoryArt }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // below the thing pointed at, centred on it, kept inside the window; above it when there's no room below
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight, m = 6;
    const left = Math.min(Math.max(m, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - m);
    const below = rect.bottom + 4;
    const top = below + h + m > window.innerHeight && rect.top - h - 4 >= m ? rect.top - h - 4 : Math.max(m, Math.min(below, window.innerHeight - h - m));
    setAt({ left, top });
  }, [rect, content]);

  return (
    <div ref={box} className="inv-tip" role="tooltip" style={{ left: at?.left ?? 0, top: at?.top ?? 0, visibility: at ? "visible" : "hidden" }}>
      <TipArt key={tipId(tip)} tip={tip} art={art} />
      <div className="inv-tip-body">
        <h4>{content.title}</h4>
        {content.text && <p>{content.text}</p>}
        {content.stats && (
          <dl>
            {content.stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}
          </dl>
        )}
        {content.note && <p className="inv-tip-note">{content.note}</p>}
      </div>
    </div>
  );
}

/** The big picture at the left of a tooltip: the icon, or the weapon fitted into a square. */
function TipArt({ tip, art }: { tip: Tip; art: InventoryArt }) {
  const group = useRef<SVGGElement>(null);
  const [view, setView] = useState(`0 0 ${ICON_BOX} ${ICON_BOX}`);
  useLayoutEffect(() => {
    if (tip.kind !== "weapon" || !group.current) return;
    const b = group.current.getBBox(); // weapons come in all sizes and angles: centre each in a square just big enough
    const side = Math.max(b.width, b.height) * 1.1;
    setView(`${b.x + b.width / 2 - side / 2} ${b.y + b.height / 2 - side / 2} ${side} ${side}`);
  }, [tip]);
  const fragment = tip.kind === "icon" && tip.index < ICON_COUNT ? art.ICONS[tip.index] : art.WEAPONS.find((w) => w.id === (tip as { id: number }).id)?.svg ?? "";
  // the same fragment is already on the page (in the board); give this copy its own ids so the two never get mixed up
  const inner = fragment.replace(/inv-/g, "inv-tip-");
  return (
    <svg className="inv-tip-art" viewBox={view} aria-hidden="true">
      <g ref={group} dangerouslySetInnerHTML={{ __html: inner }} />
    </svg>
  );
}
