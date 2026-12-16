import { useId, useState } from "react";
import { GFX_COLOURS, GFX_FIELD_OPTIONS, gfxParts, gfxString, isValidGfx, randomizeGfx } from "@mybrute/engine";
import { CommitInput } from "./CommitInput";

/** The perso.swf appearance fields as labelled dropdowns, a randomizer, and the raw string. Used by brute creation and the cell.
 *  The Armor field is locked: the server sets it from the brute's Armor skill (1 with it, 0 without).
 *  allowNone: offer -1 (no colour) in the colour fields; regular brutes can't have it. */
export function GfxEditor({ gfx, onChange, allowNone = true }: { gfx: string; onChange: (gfx: string) => void; allowNone?: boolean }) {
  const parts = gfxParts(gfx);
  const setPart = (i: number, v: number) => { const p = parts.slice(); p[i] = v; onChange(gfxString(p)); };
  const [locked, toggle] = useGfxLocks();
  const id = useId();
  return (
    <div className="gfx-editor">
      <div className="row">
        <button type="button" className="btn small" onClick={() => onChange(randomizeGfx(gfx, locked))}>Randomize look</button>
        <button type="button" className="btn small" onClick={() => { const p = gfxParts(randomizeGfx(gfx, locked)); p[0] = Math.floor(Math.random() * 2); onChange(gfxString(p)); }}>Random male or female</button>
        <span className="hint">Lock a field to keep it when randomizing.</span>
      </div>
      <div className="gfx-grid">
        {GFX_FIELD_OPTIONS.map(([i, label, opts]) => (
          // htmlFor: clicking the label text focuses the dropdown, not the lock button
          <label key={i} htmlFor={id + i}>
            <span className="gfx-head">{label}{i >= 2 && <LockButton label={label} locked={locked.has(i)} onToggle={() => toggle(i)} />}</span>
            <select id={id + i} value={parts[i]} disabled={i === ARMOR} title={i === ARMOR ? "Set by the brute's Armor skill" : undefined} onChange={(e) => setPart(i, Number(e.target.value))}>
              {i >= GFX_COLOURS && (allowNone || parts[i] === -1) && <option value={-1}>-1</option>}
              {opts.map((o, v) => <option key={v} value={v}>{o}</option>)}
              {/* older brutes were randomized 0-99; keep their value selectable */}
              {parts[i] >= opts.length && <option value={parts[i]}>{parts[i]}</option>}
            </select>
          </label>
        ))}
      </div>
      <label className="wide">Appearance string
        <CommitInput value={gfx} spellCheck={false} onCommit={(t) => { const s = t.replace(/\s+/g, ""); if (!isValidGfx(s)) return "Use 16 numbers separated by semicolons (colours may be -1)."; if (!allowNone && s.split(";").includes("-1")) return "This brute's colours can't be -1."; const p = gfxParts(s); p[ARMOR] = parts[ARMOR]; onChange(gfxString(p)); }} />
      </label>
      <p className="hint">Armor is set by the brute's Armor skill and can't be changed here.</p>
    </div>
  );
}

const ARMOR = 1; // gfx[1]

/** Which GFX field indexes "Randomize look" should leave alone. Per editor, not saved. */
export function useGfxLocks() {
  const [locked, setLocked] = useState<ReadonlySet<number>>(new Set());
  const toggle = (i: number) => setLocked((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; });
  return [locked, toggle] as const;
}

export function LockButton({ label, locked, onToggle }: { label: string; locked: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={"gfx-lock" + (locked ? " on" : "")} aria-pressed={locked} aria-label={`Lock ${label}`}
      title={locked ? "Locked: randomize keeps this" : "Lock to keep this when randomizing"} onClick={onToggle}>
      {locked ? "\u{1F512}" : "\u{1F513}"}
    </button>
  );
}
