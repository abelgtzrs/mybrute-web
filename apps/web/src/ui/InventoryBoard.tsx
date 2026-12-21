import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type FocusEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { ENUM_ORDER } from "@mybrute/engine";
import { composeInventory, iconIndex, LAYOUT, ICON_COUNT, parseTip, tipId, type InventoryArt, type Kit, type Tip } from "../inventory/compose";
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
  const show = (e: ReactPointerEvent | FocusEvent | ReactMouseEvent) => {
    const el = (e.target as Element).closest?.("[data-tip]");
    const tip = parseTip(el?.getAttribute("data-tip"));
    setShown(tip && el ? { tip, rect: el.getBoundingClientRect() } : null);
  };
  useEffect(() => {
    if (!shown) return;
    const hide = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setShown(null); };
    // a tap shows a touch tooltip and nothing lifts the finger off it, so a press anywhere else closes it
    const away = (e: PointerEvent) => { if (!svg.current?.contains(e.target as Node)) setShown(null); };
    window.addEventListener("keydown", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("pointerdown", away);
    return () => { window.removeEventListener("keydown", hide); window.removeEventListener("scroll", hide, true); window.removeEventListener("pointerdown", away); };
  }, [shown]);
  const svg = useRef<SVGSVGElement>(null);

  const tipText = shown ? content(shown.tip) : null;
  return (
    <>
      <svg
        className="inventory-art inventory-swf"
        viewBox={`0 0 ${LAYOUT.width * 20} ${LAYOUT.height * 20}`}
        preserveAspectRatio="xMidYMin meet"
        role="group"
        aria-label={label}
        ref={svg}
        // touch: a finger put down to scroll would pop the tooltip open and shut as the page moves; a tap (click) shows it instead
        onPointerOver={(e) => e.pointerType !== "touch" && show(e)}
        onPointerLeave={(e) => e.pointerType !== "touch" && setShown(null)}
        onClick={show}
        onFocus={show}
        onBlur={() => setShown(null)}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
      {shown && tipText && loaded && createPortal(<InventoryTip rect={shown.rect} content={tipText} art={<TipArt key={tipId(shown.tip)} tip={shown.tip} art={loaded.art} />} />, document.body)}
    </>
  );
}

const ICON_BOX = 34 * 20; // twips

/** above: put it over the thing pointed at when there is room (phones: a finger and the card below would hide it) */
function InventoryTip({ rect, content, art, above = false }: { rect: DOMRect; content: TipContent; art: ReactNode; above?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // below the thing pointed at, centred on it, kept inside the window; above it when there's no room below
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight, m = 6;
    const left = Math.min(Math.max(m, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - m);
    const below = rect.bottom + 4, over = rect.top - h - 4;
    const top = above && over >= m ? over
      : below + h + m > window.innerHeight && over >= m ? over : Math.max(m, Math.min(below, window.innerHeight - h - m));
    setAt({ left, top });
  }, [rect, content, above]);

  return (
    <div ref={box} className="inv-tip" role="tooltip" style={{ left: at?.left ?? 0, top: at?.top ?? 0, visibility: at ? "visible" : "hidden" }}>
      {art}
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
  const fragment = tip.kind === "icon" && tip.index < ICON_COUNT ? art.ICONS[tip.index] : art.WEAPONS.find((w) => w.id === (tip as { id: number }).id)?.svg ?? "";
  // the same fragment is already on the page (in the board); this copy gets its own ids so the two never get mixed up
  return <FittedArt fragment={fragment} fit={tip.kind === "weapon"} prefix="inv-tip-" className="inv-tip-art" />;
}

/**
 * One piece of inventory art in its own square. Icons already fill a 34px square; weapons and pets come in all sizes,
 * angles and places, so `fit` centres each in a square just big enough. `prefix` renames the fragment's inv- ids.
 */
function FittedArt({ fragment, fit, prefix, className }: { fragment: string; fit: boolean; prefix: string; className: string }) {
  const group = useRef<SVGGElement>(null);
  const [view, setView] = useState(`0 0 ${ICON_BOX} ${ICON_BOX}`);
  useLayoutEffect(() => {
    if (!fit || !group.current) return;
    const b = group.current.getBBox();
    const side = Math.max(b.width, b.height) * 1.1;
    setView(`${b.x + b.width / 2 - side / 2} ${b.y + b.height / 2 - side / 2} ${side} ${side}`);
  }, [fragment, fit]);
  return (
    <svg className={className} viewBox={view} aria-hidden="true">
      <g ref={group} dangerouslySetInnerHTML={{ __html: fragment.replace(/inv-/g, prefix) }} />
    </svg>
  );
}

/** The picture of a level-up reward: a skill's square icon, the weapon, or the pet. Empty for attributes. */
export function RewardArt({ kind, id, className = "reward-art" }: { kind: string; id: string; className?: string }) {
  const [art, setArt] = useState<InventoryArt | null>(null);
  useEffect(() => {
    let live = true;
    load().then((l) => live && setArt(l.art), () => {});
    return () => { live = false; };
  }, []);
  if (!art) return <span className={className} aria-hidden="true" />;
  let fragment = "";
  if (kind === "Permanent" || kind === "Super" || kind === "Talent") fragment = art.ICONS[iconIndex(kind, id)] ?? "";
  else if (kind === "Weapons") fragment = art.WEAPONS.find((w) => w.id === ENUM_ORDER.Weapons.indexOf(id))?.svg ?? "";
  else if (kind === "Followers") fragment = id.startsWith("DOG") ? art.PETS.dog : id === "PANTHER" ? art.PETS.panther : id === "BEAR" ? art.PETS.bear : "";
  if (!fragment) return <span className={className} aria-hidden="true" />;
  return <FittedArt key={`${kind}:${id}`} fragment={fragment} fit={kind === "Weapons" || kind === "Followers"} prefix={`inv-${kind}-${id}-`} className={className} />;
}

/** The inventory's own tooltip entry for a reward: a skill, super or talent's icon text, or a weapon's numbers. Pets have none. */
function rewardTip(kind: string, id: string): Tip | null {
  if (kind === "Weapons") {
    const w = ENUM_ORDER.Weapons.indexOf(id);
    return w < 0 ? null : { kind: "weapon", id: w };
  }
  if (kind === "Permanent" || kind === "Super" || kind === "Talent") {
    const i = iconIndex(kind, id);
    return i < 0 ? null : { kind: "icon", index: i };
  }
  return null;
}

/**
 * The inventory tooltip for one reward, shown on hover, focus or a tap (a press elsewhere, Escape or scrolling closes it).
 * Spread `on` onto the element it describes and render `tip`. `fallback` is shown when the inventory has no entry (pets).
 * An empty kind (an attribute option) shows nothing.
 */
export function useRewardTip(kind: string, id: string, lang: Lang, fallback: TipContent) {
  const [texts, setTexts] = useState<Texts | null>(null);
  const [shown, setShown] = useState<{ el: Element; rect: DOMRect } | null>(null);
  useEffect(() => {
    if (!kind) return;
    let live = true;
    load().then((l) => live && setTexts(l.texts), () => {});
    return () => { live = false; };
  }, [kind]);
  useEffect(() => {
    if (!shown) return;
    const hide = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setShown(null); };
    const away = (e: PointerEvent) => { if (!shown.el.contains(e.target as Node)) setShown(null); };
    window.addEventListener("keydown", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("pointerdown", away);
    return () => { window.removeEventListener("keydown", hide); window.removeEventListener("scroll", hide, true); window.removeEventListener("pointerdown", away); };
  }, [shown]);
  const tip = rewardTip(kind, id);
  const content = (texts && tip && tipContent(tip, texts, lang)) || fallback;
  const show = (e: { currentTarget: Element }) => kind && setShown({ el: e.currentTarget, rect: e.currentTarget.getBoundingClientRect() });
  return {
    on: {
      // touch: a tap (click) shows it, so a finger put down to scroll doesn't flash it open
      onPointerEnter: (e: ReactPointerEvent) => e.pointerType !== "touch" && show(e),
      onPointerLeave: (e: ReactPointerEvent) => e.pointerType !== "touch" && setShown(null),
      onClick: show,
      onFocus: show,
      onBlur: () => setShown(null),
    },
    tip: shown && createPortal(<InventoryTip rect={shown.rect} content={content} above={window.matchMedia("(max-width: 699px)").matches} art={<RewardArt kind={kind} id={id} className="inv-tip-art" />} />, document.body),
  };
}
