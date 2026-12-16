import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type CapsuleJournal, type Cell } from "../api";
import { useApi } from "../useApi";
import { useNames } from "../ui/language";

/** The time capsule on its own page, opened from the cell: pick a rewind level, undo a rewind, read the path journal. */
export function CapsulePage() {
  const { id = "" } = useParams();
  const { data, error, reload } = useApi(() => api.cell(id), [id]);
  if (error) return <div className="page"><p className="page-status error" role="alert">{error.message} <Link to={`/brutes/${id}`}>Back to the cell</Link></p></div>;
  if (!data) return <div className="page"><p className="page-status">Loading…</p></div>;
  return (
    <div className="page capsule-page">
      <header className="page-head">
        <h1>Time capsule</h1>
        <Link to={`/brutes/${id}`} className="btn ghost">Back to {data.brute.name}</Link>
      </header>
      <section className="panel">
        <TimeCapsule cell={data} onDone={reload} />
      </section>
    </div>
  );
}

/**
 * Time capsule: charges come from rank-ups and legend tiers. A rewind removes up to 10 levels per charge, returns no
 * XP, and doubles XP until the brute is back. Until the daily reset or a tournament entry it can be undone.
 */
function TimeCapsule({ cell, onDone }: { cell: Cell; onDone: () => void }) {
  const { brute: b, capsule: c } = cell;
  const [level, setLevel] = useState(b.level - 1);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try { await action(); setConfirming(false); onDone(); }
    catch (e) { setError((e as Error).message); }
  };
  const lowest = b.level - c.maxLevels;
  const target = Math.min(Math.max(level, lowest), b.level - 1);
  const charges = Math.ceil((b.level - target) / c.levelsPerCharge);
  return (
    <div className="capsule">
      <p className="muted small">{c.charges} of {c.maxCharges} charges. Each charge rewinds up to {c.levelsPerCharge} levels.</p>
      {c.boostUntilLevel !== null && b.level < c.boostUntilLevel && <p className="small">Double XP until level {c.boostUntilLevel}.</p>}
      {c.undo ? (
        <div className="row">
          <span className="small">Rewound from level {c.undo.fromLevel} to {c.undo.toLevel} today. Level-ups wait until the daily reset or your next tournament entry.</span>
          <button type="button" className="btn ghost" onClick={() => run(() => api.undoTimeCapsule(b.id))}>Undo rewind</button>
        </div>
      ) : c.maxLevels > 0 && (
        <>
          <label>Rewind to level
            <select value={target} onChange={(e) => { setLevel(Number(e.target.value)); setConfirming(false); }}>
              {Array.from({ length: c.maxLevels }, (_, i) => b.level - 1 - i).map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          {confirming ? (
            <div className="row">
              <span className="small">Uses {charges} {charges === 1 ? "charge" : "charges"}. No XP comes back; XP is doubled until level {b.level}. You can undo it until the daily reset or your next tournament entry.</span>
              <button type="button" className="btn danger solid" onClick={() => run(() => api.timeCapsule(b.id, target))}>Rewind to level {target}</button>
              <button type="button" className="btn ghost" onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          ) : <button type="button" className="btn ghost" onClick={() => setConfirming(true)}>Rewind…</button>}
        </>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <PathJournal id={b.id} />
    </div>
  );
}

/** The owner's record of every rewind: the picks it removed next to the ones made since, and attributes then and now. */
function PathJournal({ id }: { id: string }) {
  const [journal, setJournal] = useState<CapsuleJournal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { option } = useNames();
  useEffect(() => { api.capsuleJournal(id).then(setJournal, (e: Error) => setError(e.message)); }, [id]);
  const stats = (a: CapsuleJournal["attributesNow"]) => `HP ${a.life}, strength ${a.strength}, agility ${a.agility}, speed ${a.speed}`;
  return (
    <details open>
      <summary className="small">Path journal</summary>
      {error && <p className="field-error" role="alert">{error}</p>}
      {journal && (journal.rewinds.length === 0 ? <p className="muted small">No rewinds yet.</p> : journal.rewinds.map((r) => (
        <section key={r.id} className="small">
          <h4>{new Date(r.at).toLocaleDateString()}: level {r.fromLevel} to {r.toLevel} ({r.charges} {r.charges === 1 ? "charge" : "charges"})</h4>
          <table>
            <thead><tr><th>Level</th><th>Before</th><th>Now</th></tr></thead>
            <tbody>{r.levels.map((l) => <tr key={l.level}><td>{l.level}</td><td>{option(l.before)}</td><td>{l.now ? option(l.now) : "not yet"}</td></tr>)}</tbody>
          </table>
          <p className="muted">Before: {stats(r.attributesBefore)}. Now: {stats(journal.attributesNow)}.</p>
        </section>
      )))}
    </details>
  );
}
