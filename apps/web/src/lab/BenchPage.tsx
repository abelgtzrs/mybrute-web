// The Bench page: every saved Lab brute in one place, to search, sort and file into collections.
// A save can be in any number of collections. Collections aren't stored on their own: one exists
// while at least one save is in it. Editing and fighting happen in the Lab, which these buttons open.
import { useCallback, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { displayLevel, type SpecBrute } from "@mybrute/engine";
import { Portrait } from "../swf/Portrait";
import { BenchStats } from "./Bench";
import { exportBrute, exportBrutes, importBrutes } from "./bruteCode";
import { useLabStore, type SavedBrute } from "./storage";
import { useBench } from "./useBench";
import "./bench.css";

/** which saves the list shows: all of them, the ones in no collection, or one collection */
type View = "all" | "unfiled" | { collection: string };
type Sort = "date" | "level" | "id" | "name";
/** the "New collection…" option's value: names come from a one-line prompt, so no collection is called this */
const NEW = "\n";

const sorters: Record<Sort, (a: SavedBrute, b: SavedBrute) => number> = {
  date: (a, b) => b.savedAt.localeCompare(a.savedAt), // newest first
  level: (a, b) => b.brute.levelUps - a.brute.levelUps, // highest first
  id: (a, b) => a.brute.id - b.brute.id,
  name: (a, b) => a.brute.name.localeCompare(b.brute.name),
};

export function BenchPage() {
  const store = useLabStore();
  const nav = useNavigate();
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number>();
  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);
  const { bench, importToBench, deleteFromBench, editCollections } = useBench(store, notify);

  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("date");
  const [search, setSearch] = useState("");

  // every collection with how many saves are in it, A to Z
  const counts = new Map<string, number>();
  for (const s of bench) for (const c of s.collections) counts.set(c, (counts.get(c) ?? 0) + 1);
  const collections = [...counts.keys()].sort((a, b) => a.localeCompare(b));
  const viewName = view === "all" ? "All saves" : view === "unfiled" ? "Not in a collection" : view.collection;

  const query = search.trim().toLowerCase();
  const shown = bench
    .filter((s) => (view === "all" ? true : view === "unfiled" ? !s.collections.length : s.collections.includes(view.collection)))
    .filter((s) => !query || s.brute.name.toLowerCase().includes(query) || s.label.toLowerCase().includes(query) || String(s.brute.id).includes(query))
    .sort(sorters[sort]);
  // saves of the same brute id sit together; groups keep the order of their first save
  const sections = new Map<string, SavedBrute[]>();
  for (const s of shown) {
    const key = `Id ${s.brute.id}`;
    sections.set(key, [...(sections.get(key) ?? []), s]);
  }

  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(() => notify(`${what} copied.`), () => notify("Couldn't reach the clipboard."));

  const addTo = (items: SavedBrute[], name: string) => editCollections(items, (l) => [...l, name], `Added to ${name}.`);
  const removeFrom = (item: SavedBrute, name: string) => editCollections([item], (l) => l.filter((c) => c !== name), `Removed from ${name}.`);
  const askNewCollection = (items: SavedBrute[]) => {
    const name = window.prompt("Name the new collection")?.trim();
    if (name) addTo(items, name);
  };
  const members = (name: string) => bench.filter((s) => s.collections.includes(name));
  const renameCollection = (name: string) => {
    const next = window.prompt(`Rename the collection "${name}"`, name)?.trim();
    if (!next || next === name) return;
    editCollections(members(name), (l) => l.map((c) => (c === name ? next : c)), `Renamed ${name} to ${next}.`);
    setView({ collection: next });
  };
  const deleteCollection = (name: string) => {
    if (!window.confirm(`Delete the collection "${name}"? Its saves stay on the bench.`)) return;
    editCollections(members(name), (l) => l.filter((c) => c !== name), `Deleted the collection ${name}.`);
    setView("all");
  };
  const deleteSave = (item: SavedBrute) => {
    if (window.confirm(`Delete ${item.label} from the bench?`)) deleteFromBench(item.key);
  };

  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const doImport = () => {
    const { brutes, errors } = importBrutes(code);
    // imports land in the collection being viewed
    if (brutes.length) void importToBench(brutes, typeof view === "object" ? [view.collection] : []);
    // keep the text when something failed, so it can be fixed and imported again
    if (!errors.length) setCode("");
    setCodeError(errors.join("\n"));
  };

  const pick = (v: View, label: string, count: number) => {
    const active = typeof v === "object" ? typeof view === "object" && view.collection === v.collection : view === v;
    return (
      <button type="button" className="benchp-pick" aria-current={active || undefined} onClick={() => setView(v)}>
        <span>{label}</span> <span className="muted">{count}</span>
      </button>
    );
  };

  return (
    <div className="benchp">
      <header className="benchp-header">
        <div>
          <p className="eyebrow">MYBRUTE++ · LABORATORY</p>
          <h1>Bench</h1>
          <p>{store.where === "account" ? "Saved to your account." : "Saved in this browser. Sign in to keep Lab saves in your account."}</p>
        </div>
        <Link className="btn ghost" to="/lab">Open Laboratory</Link>
      </header>

      <div className="benchp-layout">
        <aside className="panel benchp-side" aria-label="Collections">
          <h2>Collections</h2>
          <ul className="benchp-picks">
            <li>{pick("all", "All saves", bench.length)}</li>
            <li>{pick("unfiled", "Not in a collection", bench.filter((s) => !s.collections.length).length)}</li>
            {collections.map((c) => (
              <li key={c}>{pick({ collection: c }, c, counts.get(c) ?? 0)}</li>
            ))}
          </ul>
          {!collections.length && <p className="hint">Use "Add to collection" on a save to start one.</p>}
          {typeof view === "object" && (
            <div className="row">
              <button type="button" className="btn small ghost" onClick={() => renameCollection(view.collection)}>Rename</button>
              <button type="button" className="btn small ghost" onClick={() => deleteCollection(view.collection)}>Delete collection</button>
            </div>
          )}
          <div className="bench-import">
            <label>
              Import brutes <span className="muted">(JSON: one brute or a list{typeof view === "object" ? `, into ${view.collection}` : ""})</span>
              <textarea rows={1} value={code} placeholder={'[{ "name": "Axe tank", "id": 12345, ... }]'} onChange={(e) => setCode(e.target.value)} />
            </label>
            <button type="button" className="btn small" disabled={!code.trim()} onClick={doImport}>Import to bench</button>
            {codeError && <p className="field-error" role="alert" style={{ whiteSpace: "pre-line" }}>{codeError}</p>}
          </div>
        </aside>

        <section className="panel benchp-main" aria-labelledby="benchp-view">
          <div className="row benchp-tools">
            <h2 id="benchp-view">{viewName} <span className="muted">{shown.length}</span></h2>
            <input type="search" placeholder="Search name or id" aria-label="Search saves by name or id" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="row">
              Sort by{" "}
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="date">Date added (newest)</option>
                <option value="level">Level (highest)</option>
                <option value="id">Id</option>
                <option value="name">Name</option>
              </select>
            </label>
            {shown.length > 1 && (
              <button type="button" className="btn small ghost" title="Copy every save shown as one JSON list" onClick={() => copy(exportBrutes(shown.map((s) => s.brute)), `${shown.length} brutes as JSON`)}>Export shown</button>
            )}
          </div>
          {!bench.length ? (
            <p className="muted">Nothing saved yet. Save a brute from the Lab's editor, or import brute JSON here.</p>
          ) : !shown.length ? (
            <p className="muted">No saves match.</p>
          ) : (
            [...sections].map(([title, list]) => (
              <div key={title} className="benchp-section">
                <h3>{title} <span className="muted">{list.length} saved</span></h3>
                <ul className="benchp-grid">
                  {list.map((s) => (
                    <BenchCard
                      key={s.key}
                      item={s}
                      collections={collections}
                      onOpen={() => nav("/lab", { state: { benchKey: s.key } })}
                      onFight={() => nav("/lab", { state: { brute: s.brute, label: `Bench: ${s.label}` } })}
                      onAdd={(name) => addTo([s], name)}
                      onNew={() => askNewCollection([s])}
                      onRemove={(name) => removeFrom(s, name)}
                      onExport={() => copy(exportBrute(s.brute), "Brute JSON")}
                      onDelete={() => deleteSave(s)}
                    />
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </div>

      <div className="toast" role="status" aria-live="polite">{toast}</div>
    </div>
  );
}

interface CardProps {
  item: SavedBrute;
  /** every collection, to offer the ones this save isn't in yet */
  collections: string[];
  onOpen: () => void;
  onFight: () => void;
  onAdd: (name: string) => void;
  onNew: () => void;
  onRemove: (name: string) => void;
  onExport: () => void;
  onDelete: () => void;
}

/** One save: portrait, level, stats, its collections, and what can be done with it. */
function BenchCard({ item, collections, onOpen, onFight, onAdd, onNew, onRemove, onExport, onDelete }: CardProps) {
  const b: SpecBrute = item.brute;
  const others = collections.filter((c) => !item.collections.includes(c));
  return (
    <li className="benchp-card">
      <div className="benchp-card-head">
        <Portrait gfx={b.gfx} name={b.name} className="benchp-portrait" still />
        <div>
          <strong>{b.name}</strong> <span className="muted">Lv {displayLevel(b.levelUps)} · Id {b.id}</span>
          {item.label !== b.name && <div className="muted benchp-label" title={item.label}>{item.label}</div>}
        </div>
      </div>
      <BenchStats brute={b} />
      <div className="benchp-chips">
        {item.collections.map((c) => (
          <span key={c} className="chip">
            {c}
            <button type="button" className="link" aria-label={`Remove ${item.label} from ${c}`} onClick={() => onRemove(c)}>×</button>
          </span>
        ))}
        <select
          aria-label={`Add ${item.label} to a collection`}
          value=""
          onChange={(e) => (e.target.value === NEW ? onNew() : onAdd(e.target.value))}
        >
          <option value="" disabled>Add to collection…</option>
          {others.map((c) => <option key={c} value={c}>{c}</option>)}
          <option value={NEW}>New collection…</option>
        </select>
      </div>
      <div className="row">
        <button type="button" className="btn small" title="Open this save in the Lab's editor" onClick={onOpen}>Open in Lab</button>
        <button type="button" className="btn small" title="Start a Lab fight with this brute against a random one" onClick={onFight}>Fight</button>
        <button type="button" className="btn small ghost" aria-label={`Copy JSON for ${item.label}`} onClick={onExport}>Export</button>
        <button type="button" className="btn small ghost" aria-label={`Delete ${item.label}`} onClick={onDelete}>Delete</button>
      </div>
    </li>
  );
}
