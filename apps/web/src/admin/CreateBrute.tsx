import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { describe, isValidGfx, isValidSeedId, randomChoices, randomGfx, randomizeGfx, randomLabId } from "@mybrute/engine";
import { admin } from "../api";
import { useAuth } from "../auth";
import { Portrait } from "../swf/Portrait";
import { AttributeRow } from "../ui/BruteKit";
import { GfxEditor } from "../ui/GfxEditor";

const MAX_LEVEL = 500;

interface Form { name: string; seedId: string; level: string; gfx: string; choices: string }

/** Admin brutes: any id, look (-1 colours too), level and level-up choices, typed in or pasted as JSON.
 *  They are flagged as admin brutes, so they stay out of rankings, matchmaking and challenges. */
export function AdminCreateBrute() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [f, setF] = useState<Form>(() => ({ name: "", seedId: String(randomLabId()), level: "1", gfx: randomizeGfx(randomGfx()), choices: "" }));
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const [jsonText, setJsonText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const seedId = /^\d+$/.test(f.seedId) ? Number(f.seedId) : NaN;
  const level = /^\d+$/.test(f.level) ? Number(f.level) : NaN;
  const validId = isValidSeedId(seedId);
  const validLevel = level >= 1 && level <= MAX_LEVEL;
  const levelUps = validLevel ? level - 1 : 0;
  // one 0/1 pick per level-up; extra picks are ignored, missing ones block creation
  const picks = f.choices.replace(/[^01]/g, "").split("").map(Number);
  const validChoices = picks.length >= levelUps && !/[^01\s,]/.test(f.choices);
  const choices = picks.slice(0, levelUps);
  const validGfx = isValidGfx(f.gfx);
  const ready = validId && validLevel && validChoices && validGfx && f.name.trim().length >= 2;
  const start = useMemo(() => (validId && validLevel && validChoices ? describe(seedId, levelUps, choices).fin : null),
    [seedId, validId, validLevel, validChoices, levelUps, choices.join("")]);

  const asJson = () => JSON.stringify({ name: f.name.trim(), seedId, level, gfx: f.gfx, choices: choices.join("") }, null, 2);
  // accepts this page's own JSON and the Lab's brute JSON (id, levelUps, choices as an array)
  const applyJson = () => {
    try {
      const d = JSON.parse(jsonText) as Record<string, unknown>;
      const lvl = d.level ?? (typeof d.levelUps === "number" ? d.levelUps + 1 : undefined);
      const ch = Array.isArray(d.choices) ? d.choices.join("") : d.choices;
      set({
        ...(typeof d.name === "string" && { name: d.name.slice(0, 20) }),
        ...((d.seedId ?? d.id) !== undefined && { seedId: String(d.seedId ?? d.id) }),
        ...(lvl !== undefined && { level: String(lvl) }),
        ...(typeof d.gfx === "string" && { gfx: d.gfx }),
        ...(typeof ch === "string" && { choices: ch }),
      });
      setError(null);
    } catch {
      setError("That isn't valid JSON.");
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { brute } = await admin.createBrute({ name: f.name.trim(), seedId, gfx: f.gfx, levelUps, choices });
      await refresh();
      nav(`/admin/brutes/${brute.id}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="create" onSubmit={submit}>
      <div className="create-grid">
        <section className="panel create-preview" aria-label="Preview">
          <Portrait gfx={validGfx ? f.gfx : "0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0"} name={f.name || "admin brute"} lazy={false} className="create-portrait" />
          <p className="create-name">{f.name.trim() || "Unnamed"}</p>
          <p className="muted">Level {validLevel ? level : "?"}, admin brute</p>
          {start && <AttributeRow a={{ strength: start.force, agility: start.agility, speed: start.speed, life: start.life }} compact />}
        </section>
        <section className="panel create-form" aria-label="Details">
          <h2>New admin brute</h2>
          <p className="hint">It goes on your own roster and counts toward your brute limit. Admin brutes never show in rankings, as opponents or in challenges.</p>
          <label>Paste JSON
            <textarea rows={6} spellCheck={false} value={jsonText} placeholder={asJson()} onChange={(e) => setJsonText(e.target.value)} />
          </label>
          <div className="row">
            <button type="button" className="btn small" disabled={!jsonText.trim()} onClick={applyJson}>Fill the form from JSON</button>
            <button type="button" className="btn small ghost" onClick={() => setJsonText(asJson())}>Copy the form into JSON</button>
          </div>
          <label>Name
            <input value={f.name} required minLength={2} maxLength={20} placeholder="2 to 20 characters" onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label>Id
            <span className="input-with-btn">
              <input value={f.seedId} inputMode="numeric" aria-invalid={!validId} className={validId ? "" : "invalid"} onChange={(e) => set({ seedId: e.target.value.trim() })} />
              <button type="button" className="btn small ghost" onClick={() => set({ seedId: String(randomLabId()) })}>Random</button>
            </span>
          </label>
          <label>Level
            <input value={f.level} inputMode="numeric" aria-invalid={!validLevel} className={validLevel ? "" : "invalid"} onChange={(e) => set({ level: e.target.value.trim() })} />
          </label>
          <label>Level-up choices
            <span className="input-with-btn">
              <input value={f.choices} spellCheck={false} aria-invalid={!validChoices} className={validChoices ? "" : "invalid"} placeholder="One 0 or 1 per level-up" onChange={(e) => set({ choices: e.target.value })} />
              <button type="button" className="btn small ghost" onClick={() => set({ choices: randomChoices(levelUps).join("") })}>Random</button>
            </span>
          </label>
          <p className="hint">{levelUps} level-up{levelUps === 1 ? "" : "s"}: one pick each, 0 for the first option the game offers and 1 for the second. {picks.length < levelUps && `${levelUps - picks.length} still missing.`}</p>
          <h2>Appearance</h2>
          <GfxEditor gfx={f.gfx} onChange={(gfx) => set({ gfx })} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" className="btn play" disabled={busy || !ready}>Create admin brute</button>
            <Link to="/admin/brutes" className="btn ghost">Cancel</Link>
          </div>
        </section>
      </div>
    </form>
  );
}
