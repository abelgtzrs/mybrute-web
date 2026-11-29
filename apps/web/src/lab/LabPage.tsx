import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  INVENTORY_LANGS, buildParams, describe, extractStats, importPayload, newLabFight, randomSeed, runFight, validateSpec,
  type Description, type FightSpec, type SpecBrute,
} from "@mybrute/engine";
import { registerEnd, swfUrl } from "../swf/ruffle";
import { fightLayout } from "./teamLayout";
import { CommitInput, parseIntStrict } from "../ui/CommitInput";
import { ArenaPanel, type Playback } from "./ArenaPanel";
import { Bench } from "./Bench";
import { BruteEditor } from "./BruteEditor";
import { PayloadDialog } from "./PayloadDialog";
import { initLab, labReducer } from "./state";
import { useLabStore, type SavedBrute } from "./storage";
import { VersusBoard } from "./VersusBoard";

/** Params meant to leave the app (copy/save) use the same conventions as the original lab folder. */
const portable = (spec: FightSpec) => buildParams(spec, { mini: "mini_perso.swf", end: "javascript:()" });
const fightLabel = (spec: FightSpec) => spec.brutes.map((b) => b.name).join(" vs ");

/** On narrow screens only one section shows at a time; wide screens show all three and ignore this. */
type Panel = "teams" | "editor" | "arena";
const PANELS: [Panel, string][] = [["teams", "Teams"], ["editor", "Brute"], ["arena", "Arena"]];
const PHONE = "(max-width: 699px)";

export function LabPage() {
  // "Try a copy in the Lab" from a Classic cell passes the brute in the navigation state; it is only a copy
  const location = useLocation();
  const [state, dispatch] = useReducer(labReducer, (location.state as { brute?: SpecBrute } | null)?.brute, initLab);
  const { spec, selected } = state;
  const store = useLabStore();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [bench, setBench] = useState<SavedBrute[]>([]);
  const reloadBench = useCallback(() => store.listBrutes().then(setBench, () => setBench([])), [store]);
  useEffect(() => { void reloadBench(); }, [reloadBench]);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(() => (window.matchMedia(PHONE).matches ? "teams" : "editor"));
  // picking or adding a brute opens it in the editor (matters when sections are shown one at a time)
  const act = useCallback((a: Parameters<typeof dispatch>[0]) => {
    dispatch(a);
    if (a.type === "select" || a.type === "addBrute") setPanel("editor");
  }, []);
  const toastTimer = useRef<number>();

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  // client.swf opens this URL when the fight animation ends (registered in an effect so StrictMode's remount re-registers it)
  const [endUrl, setEndUrl] = useState("javascript:()");
  useEffect(() => {
    const end = registerEnd(() => setPlayback((p) => (p ? { ...p, ended: true } : p)));
    setEndUrl(end.url);
    return end.dispose;
  }, []);

  const descs = useMemo<(Description | null)[]>(
    () => spec.brutes.map((b) => { try { return describe(b.id, b.levelUps, b.choices); } catch { return null; } }),
    [spec.brutes],
  );
  const errors = useMemo(() => validateSpec(spec), [spec]);
  const sim = useMemo(() => {
    if (errors.length) return null;
    try { return runFight(spec); } catch { return null; }
  }, [spec, errors]);
  const stats = useMemo(() => (sim ? extractStats(sim) : null), [sim]);
  const problems = useMemo(() => {
    const s = new Set<number>();
    spec.brutes.forEach((b, i) => errors.some((e) => e.includes(b.name || `Brute ${b.id}`) || e.includes(String(b.id))) && s.add(i));
    return s;
  }, [spec.brutes, errors]);

  const play = () => {
    if (errors.length) return notify("Fix the problems listed under the arena first.");
    const layout = fightLayout(spec);
    setPlayback({ params: buildParams(spec, { mini: swfUrl(layout.mini), end: endUrl }) + layout.extra, swf: layout.swf, nonce: Date.now(), snapshot: JSON.stringify(spec), ended: false });
    setPanel("arena");
  };

  const loadPayload = (params: string, label: string) => {
    const { spec: loaded } = importPayload(params);
    dispatch({ type: "load", spec: loaded, label });
    setPlayback(null);
    notify(`Opened ${label}.`);
  };

  const copyParams = () => {
    if (errors.length) return notify("Fix the problems listed under the arena first.");
    navigator.clipboard.writeText(portable(spec)).then(() => notify("Payload copied."), () => notify("Couldn't reach the clipboard."));
  };

  const savePayload = () => {
    if (errors.length) return notify("Fix the problems listed under the arena first.");
    const label = window.prompt("Name this fight", fightLabel(spec));
    if (label === null) return;
    store.savePayload(label.trim() || fightLabel(spec), portable(spec))
      .then(() => notify(store.where === "account" ? "Fight saved to your account." : "Fight saved in this browser."), (e: Error) => notify(e.message));
  };

  const saveBrute = (b: SpecBrute) => {
    const label = window.prompt("Name this saved brute", `${b.name}, level ${b.levelUps + 1}`);
    if (label === null) return;
    store.saveBrute(label.trim() || b.name, b)
      .then(() => { void reloadBench(); notify("Brute saved to the bench."); }, (e: Error) => notify(e.message));
  };

  const applyBenchBrute = (b: SpecBrute, team: 0 | 1 | null) => {
    if (team === null) {
      const index = spec.brutes.findIndex((x) => x.id === b.id);
      if (index < 0) return;
      const { team: _keepTeam, ...rest } = structuredClone(b);
      dispatch({ type: "updateBrute", index, patch: rest });
      dispatch({ type: "select", index });
      return notify(`Applied the saved state to ${b.name}.`);
    }
    dispatch({ type: "addBrute", brute: { ...structuredClone(b), team } });
  };

  const sel = selected !== null ? spec.brutes[selected] : undefined;

  return (
    <div className="lab">
      <div className="toolbar" role="toolbar" aria-label="Fight">
        <div className="toolbar-title">
          <h1>Laboratory</h1>
          <span className="muted">{state.sourceLabel}</span>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="btn ghost" onClick={() => { dispatch({ type: "load", spec: newLabFight(), label: "New fight" }); setPlayback(null); }}>New fight</button>
          <button type="button" className="btn ghost" onClick={() => setDialogOpen(true)}>Open fight</button>
          <button type="button" className="btn ghost" onClick={savePayload}>Save fight</button>
          <button type="button" className="btn ghost" onClick={copyParams}>Copy payload</button>
        </div>
        <div className="toolbar-fields">
          <label>Seed
            <span className="input-with-btn">
              <CommitInput value={spec.seed} inputMode="numeric" onCommit={(t) => { const v = parseIntStrict(t); if (v === null) return "The seed is a whole number."; dispatch({ type: "setFight", patch: { seed: v } }); }} />
              <button type="button" className="btn small ghost" onClick={() => dispatch({ type: "setFight", patch: { seed: randomSeed() } })}>Reroll</button>
            </span>
          </label>
          <label>Arena
            <CommitInput value={spec.arena} inputMode="numeric" className="short" onCommit={(t) => { const v = parseIntStrict(t); if (v === null || v < 0) return "Use 0 or more."; dispatch({ type: "setFight", patch: { arena: v } }); }} />
          </label>
          <label>Language
            <select value={spec.lang} onChange={(e) => dispatch({ type: "setFight", patch: { lang: e.target.value } })}>
              {[...new Set([spec.lang, ...INVENTORY_LANGS])].map((l) => <option key={l}>{l}</option>)}
            </select>
          </label>
          <button type="button" className="btn play" onClick={play} disabled={errors.length > 0}>Play fight</button>
        </div>
      </div>

      <div className="workspace" data-panel={panel}>
        <div className="col col-teams">
          <VersusBoard spec={spec} descs={descs} selected={selected} problems={problems} dispatch={act} />
          <Bench items={bench} takenIds={spec.brutes.map((b) => b.id)} onUse={applyBenchBrute}
            where={store.where} onDelete={(key) => { store.deleteBrute(key).then(reloadBench, (e: Error) => notify(e.message)); }} />
        </div>
        <div className="col col-editor">
          {sel && selected !== null ? (
            <BruteEditor key={selected} index={selected} brute={sel} original={state.originals[selected]} desc={descs[selected]} spec={spec} dispatch={dispatch} onSave={saveBrute} />
          ) : (
            <section className="panel editor-empty"><p>Pick a brute to edit its level, choices, look and inventory.</p></section>
          )}
        </div>
        <div className="col col-arena">
          <ArenaPanel spec={spec} descs={descs} sim={sim} stats={stats} errors={errors} playback={playback} onPlay={play} notify={notify} />
        </div>
      </div>

      <nav className="panel-tabs" aria-label="Lab sections">
        {PANELS.map(([key, label]) => (
          <button key={key} type="button" data-for={key} aria-pressed={panel === key} onClick={() => setPanel(key)}>{label}</button>
        ))}
      </nav>

      <PayloadDialog open={dialogOpen} store={store} onClose={() => setDialogOpen(false)} onLoad={loadPayload} />
      <div className="toast" role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
