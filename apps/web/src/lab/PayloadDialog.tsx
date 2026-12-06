import { useEffect, useMemo, useRef, useState } from "react";
import { displayLevel, importPayload, supportOf, type FightSpec } from "@mybrute/engine";
import examples from "../data/examples.json";
import type { LabStore, SavedPayload } from "./storage";

interface Props {
  open: boolean;
  store: LabStore;
  onClose: () => void;
  /** throws with a readable message when the text isn't a usable payload */
  onLoad: (params: string, label: string) => void;
}

/** A fight's name in the style of the historical list: "A (Lv 66) vs B (Lv 68)", ", with support" when a team has one. */
function fightName(spec: FightSpec): string {
  const side = (t: 0 | 1) => spec.brutes.filter((b) => b.team === t).map((b) => `${b.name} (Lv ${displayLevel(b.levelUps)})`).join(" & ");
  const support = supportOf(spec, 0) || supportOf(spec, 1);
  return `${side(0)} vs ${side(1)}${support ? ", with support" : ""}`;
}

export function PayloadDialog({ open, store, onClose, onLoad }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPayload[]>([]);
  const [copied, setCopied] = useState("");
  const [savedNote, setSavedNote] = useState("");
  // keeps the pasted payload as it is, under the detected name; it then shows in "Your saved fights" below
  const save = (label: string) =>
    store.savePayload(label, text.trim())
      .then(() => store.listPayloads())
      .then((list) => { setSaved(list); setSavedNote("Saved"); setTimeout(() => setSavedNote(""), 1500); }, (e: Error) => setError(e.message));
  // what the pasted text holds, read as you paste (null until it decodes)
  const preview = useMemo(() => {
    if (!text.trim()) return null;
    try { return importPayload(text).spec; } catch { return null; }
  }, [text]);
  const name = preview ? fightName(preview) : null;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setSaved([]); store.listPayloads().then(setSaved, () => setSaved([])); setError(null); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open, store]);

  const tryLoad = (params: string, label: string) => {
    try { onLoad(params, label); setText(""); onClose(); }
    catch (e) { setError((e as Error).message); }
  };

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="payload-title">
      <form method="dialog" className="dialog-body" onSubmit={(e) => { e.preventDefault(); tryLoad(text, name ?? "Pasted payload"); }}>
        <h2 id="payload-title">Open a fight</h2>
        <label className="wide">Paste a payload
          <textarea value={text} rows={5} spellCheck={false} placeholder="data=…&k=…&lang=… (an embed tag works too)" onChange={(e) => setText(e.target.value)} />
        </label>
        {preview && name && (
          <div className="payload-preview" aria-live="polite">
            <ul>
              {preview.brutes.map((b, i) => (
                <li key={i} className={`team-${b.team}`}>
                  <span className="muted">Team {b.team}</span> <strong>{b.name}</strong> level {displayLevel(b.levelUps)}
                </li>
              ))}
            </ul>
            <div className="payload-name">
              <span className="payload-name-text">{name}</span>
              <button
                type="button"
                className="btn small ghost"
                onClick={() =>
                  navigator.clipboard.writeText(name).then(() => setCopied("Copied"), () => setCopied("Clipboard unavailable"))
                    .then(() => setTimeout(() => setCopied(""), 1500))
                }
              >
                {copied || "Copy name"}
              </button>
              <button type="button" className="btn small ghost" title={store.where === "account" ? "Save to your account" : "Save in this browser"} onClick={() => save(name)}>
                {savedNote || "Save fight"}
              </button>
            </div>
          </div>
        )}
        {text.trim() && !preview && <p className="muted small">Not a readable payload yet.</p>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="row">
          <button type="submit" className="btn" disabled={!text.trim()}>Open pasted fight</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>

        <h3>Historical fights</h3>
        <ul className="pick-list">
          {examples.map((e) => (
            <li key={e.label}><button type="button" className="link" onClick={() => tryLoad(e.params, e.label)}>{e.label}</button></li>
          ))}
        </ul>

        <h3>Your saved fights</h3>
        {saved.length === 0 ? <p className="muted">Fights you save from the Lab show up here.</p> : (
          <ul className="pick-list">
            {saved.map((p) => (
              <li key={p.key}>
                <button type="button" className="link" onClick={() => tryLoad(p.params, p.label)}>{p.label}</button>
                <button type="button" className="btn small ghost" aria-label={`Delete ${p.label}`} onClick={() => { store.deletePayload(p.key).then(() => store.listPayloads()).then(setSaved, (e: Error) => setError(e.message)); }}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </form>
    </dialog>
  );
}
