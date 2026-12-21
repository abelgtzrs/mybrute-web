import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { hexToChoices } from "@mybrute/engine";
import { api, type Opponent } from "../api";
import { Portrait } from "../swf/Portrait";
import { FightPips, XpBar } from "../ui/BruteKit";
import { FightRow } from "./FightRow";
import { InventoryPanel, useInventorySettings } from "../ui/InventoryPanel";
import { useApi } from "../useApi";

// small line icons for the stat rows (24x24, drawn with the text colour)
const icon = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);
const STATS: [keyof Opponent["attributes"], string, ReactNode][] = [
  ["life", "Life (HP)", icon("M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z")],
  ["strength", "Strength", icon("M12.4 13A5 5 0 0 1 22 15c0 3.9-4 7-9 7-4 0-8.2-.8-10.4-2.5-.4-.3-.6-.8-.6-1.4C2.1 12.7 2.6 2 10 2a3 3 0 0 1 3 2c0 1.1-.9 2-2 2H9M15 14a5 5 0 0 0-7.6 2M10 6.8C8 8 9.5 13 8 15")],
  ["agility", "Agility", icon("M15 4.5a1.5 1.5 0 1 0 0-.01M7 21l3-6 3 2.5V22M5 12l3-3.5h5l2.5 4 3.5 1M10.5 15 9 9")],
  ["speed", "Speed", icon("M3 7h9M2 12h7M4 17h5M13 5h8l-8 14h8")],
];

const SKIP_KEY = "mybrute.skipFights";
// what each slot holds; a real-player slot with nobody in range shows a random brute
const CATEGORY: Record<Opponent["category"], string> = { real: "Real player", random: "Random", first_choice: "First choice", strong: "Strong", elite: "Elite" };

/** The four attributes with their icons; the boss page uses it too. */
export function Stats({ attributes }: { attributes: Opponent["attributes"] }) {
  return (
    <dl className="opponent-stats">
      {STATS.map(([key, label, icon]) => (
        <div key={key} title={label}><dt>{icon}<span className="stat-label">{label}</span></dt><dd>{attributes[key]}</dd></div>
      ))}
    </dl>
  );
}

/**
 * Lets a mouse drag a sideways-scrolling list the way a finger does (touch already scrolls natively).
 * A press that moved more than a few pixels is a drag, so the click it ends in doesn't fight anyone.
 */
function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; left: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || el.scrollWidth <= el.clientWidth) return;
      start = { x: e.clientX, left: el.scrollLeft };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) { moved = true; el.classList.add("dragging"); }
      el.scrollLeft = start.left - dx;
    };
    const up = () => {
      if (!start) return;
      start = null;
      el.classList.remove("dragging");
    };
    // runs before the card's own handlers: swallow the click that ends a drag
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };
    // pictures inside would otherwise start the browser's own image drag
    const noImageDrag = (e: DragEvent) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.addEventListener("click", click, true);
    el.addEventListener("dragstart", noImageDrag);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("dragstart", noImageDrag);
    };
  }, []);
  return ref;
}

export function OpponentsPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const cell = useApi(() => api.cell(id), [id]);
  // the list is kept on the server; a fought slot is refilled the next time it's asked for
  const [round, setRound] = useState(0);
  const list = useApi(() => api.opponents(id), [id, round]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // one language / owned-only setting for all nine inventories (the defaults: the pickers were taken off this page)
  const inventory = useInventorySettings();
  // skip: the fight is still run and logged on the server; the page just stays here instead of playing it
  const [skip, setSkip] = useState(() => localStorage.getItem(SKIP_KEY) === "1");
  const toggleSkip = (on: boolean) => { setSkip(on); localStorage.setItem(SKIP_KEY, on ? "1" : "0"); };
  const [lastFightId, setLastFightId] = useState<string | null>(null);
  // phones show your brute as one line until it's opened, so the opponents come first
  const [expanded, setExpanded] = useState(false);
  const dragRef = useDragScroll<HTMLUListElement>();

  const fight = async (o: Opponent) => {
    setBusy(o.offerId); setError(null);
    try {
      const r = await api.fight(id, o.offerId);
      if (!skip) return nav(`/fights/${r.fightId}`);
      setLastFightId(r.fightId);
      await cell.reload(); // new XP, fights left, streak and the fight at the top of the results
      setRound((n) => n + 1); // the fought slot is refilled
      setBusy(null);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const b = cell.data?.brute;
  const blocked = b && (b.pendingLevelUp || b.fightsLeft === 0);
  const last = cell.data?.recentFights.find((f) => f.id === lastFightId);
  return (
    <div className="page opponents">
      <header className="page-head">
        <h1>Choose an opponent</h1>
        <Link to={`/brutes/${id}`} className="btn ghost light">Back to the cell</Link>
      </header>
      <div className="training">
      {/* left quarter: your brute (look, XP, results, inventory, streak); the rest: the eight opponents */}
      {b && cell.data && (
        <aside className={"panel training-brute" + (expanded ? "" : " collapsed")} aria-label={b.name}>
          <Portrait gfx={b.gfx} name={b.name} lazy={false} className="training-portrait" />
          <h2 className="training-name">{b.name}</h2>
          <p className="training-summary">LV {b.level} · {b.fightsLeft}/{b.dailyFights} fights{skip ? " · skipping" : ""}</p>
          <button type="button" className="btn ghost small training-toggle" aria-expanded={expanded} onClick={() => setExpanded((e) => !e)}>
            {expanded ? "Less" : "More"}
          </button>
          <p className="training-level">Level {b.level} · <strong>{cell.data.winStreak}</strong> win streak</p>
          <XpBar xp={b.xp} required={b.xpRequired} boost={b.boostUntilLevel !== null && b.level < b.boostUntilLevel} />
          <Stats attributes={cell.data.attributes} />
          <div className="training-fights">
            <FightPips left={b.fightsLeft} total={b.dailyFights} />
            <span className="muted small">{b.fightsLeft} of {b.dailyFights} fights left today</span>
          </div>
          <label className="skip-toggle"><input type="checkbox" checked={skip} onChange={(e) => toggleSkip(e.target.checked)} /> Skip fights</label>
          <InventoryPanel brute={{ id: b.seedId, levelUps: b.levelUps, choices: hexToChoices(cell.data.bits, b.levelUps), name: b.name }} settings={inventory} />
        </aside>
      )}
      <div className="training-opponents">
      {(error || list.error || cell.error) && <p className="page-status error" role="alert">{error ?? list.error?.message ?? cell.error?.message}</p>}
      {blocked && (
        <p className="page-status" role="status">
          {b.pendingLevelUp ? <>Choose your level-up before fighting again. <Link to={`/brutes/${id}/level-up`}>Choose now</Link></> : "No fights left today. They come back at midnight, Bordeaux time."}
        </p>
      )}
      <ul className="opponent-grid" aria-busy={list.loading} ref={dragRef}>
        {list.data?.opponents.map((o) => (
          <li key={o.offerId} className="panel opponent">
            {/* left half: portrait + name + stats, then the kit, then Fight; right half: the inventory (inventory.swf). Both are still pictures: eight live players were too heavy */}
            <div className="opponent-left">
              <div className="opponent-title">
                <h2 className="opponent-name" title={o.name}>{o.name}</h2>
                <span className="opponent-level">Lv {o.level} · <span className={`opponent-category ${o.category}`}>{CATEGORY[o.category]}</span></span>
              </div>
              {/* condensed: the portrait with the four stats beside it; the kit is in the inventory on the right */}
              <div className="opponent-box opponent-head">
                <div className="opponent-portrait-box">
                  <Portrait gfx={o.gfx} name={o.name} flip className="opponent-portrait" still />
                </div>
                <Stats attributes={o.attributes} />
              </div>
              <button type="button" className="btn play opponent-fight" disabled={!!busy || !!blocked} onClick={() => fight(o)}>
                {busy === o.offerId ? "Fighting…" : `Fight ${o.name}`}
              </button>
            </div>
            <div className="opponent-box opponent-inv">
              <InventoryPanel brute={{ id: o.seedId, levelUps: o.levelUps, choices: o.choices, name: o.name }} settings={inventory} still />
            </div>
          </li>
        ))}
      </ul>
      {cell.data && (
        <section className="panel training-results" aria-labelledby="training-results-title">
          <div className="section-head">
            <h2 id="training-results-title">Fight results</h2>
            <Link to={`/brutes/${id}/history`} className="small">All fights</Link>
          </div>
          {last && (
            <p className={`training-last ${last.result}`} role="status">
              {last.result === "win" ? "Won against" : last.result === "loss" ? "Lost to" : "Draw with"} <strong>{last.opponent.name}</strong>, +{last.xpAwarded} XP
            </p>
          )}
          {cell.data.recentFights.length === 0 ? <p className="muted">No fights yet.</p> : (
            <ul className="fight-list">{cell.data.recentFights.map((f) => <FightRow key={f.id} f={f} />)}</ul>
          )}
        </section>
      )}
      </div>
      </div>
    </div>
  );
}

