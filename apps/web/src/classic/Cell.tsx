import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { hexToChoices } from "@mybrute/engine";
import { api, type CapsuleJournal, type Cell } from "../api";
import { useAuth } from "../auth";
import { Portrait } from "../swf/Portrait";
import { AttributeRow, FightPips, KitList, XpBar } from "../ui/BruteKit";
import { InventoryPanel } from "../ui/InventoryPanel";
import { BruteSizeControl, portraitScale, useBruteSize } from "../ui/BruteSize";
import { GfxEditor } from "../ui/GfxEditor";
import { useApi } from "../useApi";
import { useNames } from "../ui/language";
import { AdminBruteLabel, RankIcon } from "./Rank";
import { FightRow, ResultBadge } from "./FightRow";
import { AdminCellDrawer } from "../admin/CellDrawer";
import { rankLabel } from "./roman";

/** Narrow screens show one part at a time: the brute, its kit and level-ups, or its record. */
type Panel = "brute" | "kit" | "record";
const PHONE = "(max-width: 699px)";

export function CellPage() {
  const { id = "" } = useParams();
  const { data, error, reload } = useApi(() => api.cell(id), [id]);
  const { option, lang } = useNames();
  const [panel, setPanel] = useState<Panel>(() => (window.matchMedia(PHONE).matches ? "brute" : "kit"));
  const [size] = useBruteSize();
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  // the rank up greeting arrives in navigation state; keep it here and clear it from history at once,
  // so a reload or coming Back doesn't show it again
  const [rankedUp, setRankedUp] = useState(() => (loc.state as { rankedUp?: string } | null)?.rankedUp);
  useEffect(() => { if (loc.state) nav(loc.pathname, { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on arrival
  if (error) return <div className="page"><p className="page-status error" role="alert">{error.message} <Link to="/brutes">Back to my brutes</Link></p></div>;
  if (!data) return <div className="page"><p className="page-status">Loading the cell…</p></div>;
  const b = data.brute;
  const labBrute = { name: b.name, id: b.seedId, team: 0 as const, levelUps: b.levelUps, gfx: b.gfx, choices: hexToChoices(data.bits, b.levelUps) };

  return (
    <div className={"page cell" + (rankedUp ? " has-banner" : "")} style={portraitScale(size)}>
      {rankedUp && (
        <div className="rank-banner" role="status">
          <span>Congratulations! You've reached <strong>{rankedUp}</strong>!</span>
          <button type="button" className="rank-banner-close" aria-label="Close" onClick={() => setRankedUp(undefined)}>×</button>
        </div>
      )}
      <div className="cell-grid" data-panel={panel}>
        <section className="panel cell-identity" aria-label={`${b.name}`}>
          <Portrait gfx={b.gfx} name={b.name} lazy={false} className="cell-portrait" />
          <h1 className="cell-name">{b.name}</h1>
          {b.adminBrute && <AdminBruteLabel />}
          <p className="cell-level">Level {b.level}</p>
          <XpBar xp={b.xp} required={b.xpRequired} boost={b.boostUntilLevel !== null && b.level < b.boostUntilLevel} />
          <div className="cell-action">
            {b.pendingLevelUp ? (
              <Link to={`/brutes/${b.id}/level-up`} className="btn play gold">Choose your level-up</Link>
            ) : b.fightsLeft > 0 ? (
              <Link to={`/brutes/${b.id}/fight`} className="btn play">Fight</Link>
            ) : (
              <p className="muted">No fights left today. They come back at midnight, Bordeaux time.</p>
            )}
            <FightPips left={b.fightsLeft} total={b.dailyFights} />
            <span className="muted small">{b.fightsLeft} of {b.dailyFights} fights left today</span>
            {/* the boss: its own page, from the boss's unlock level (null below it) */}
            {b.bossAttemptLeft !== null && (
              <Link to={`/brutes/${b.id}/boss`} className="btn boss-btn">
                Fight boss{!b.bossAttemptLeft && <span className="small"> (tried today)</span>}
              </Link>
            )}
          </div>
          <RankPanel cell={data} onChanged={reload} />
          <dl className="record">
            <div><dt>Wins</dt><dd>{b.record.wins}</dd></div>
            <div><dt>Losses</dt><dd>{b.record.losses}</dd></div>
            <div><dt>Draws</dt><dd>{b.record.draws}</dd></div>
            <div><dt>Win rate</dt><dd>{b.record.fights ? `${Math.round((b.record.wins / b.record.fights) * 100)}%` : "–"}</dd></div>
          </dl>
          <EditBrute cell={data} onChanged={reload} />
          <BruteSizeControl />
        </section>

        <div className="col cell-main">
          {/* one section: attributes, kit and level-up log on the left; the inventory fills the right side */}
          <section className="panel cell-card" aria-label="Attributes, level-ups and inventory">
            <div className="cell-card-info">
              <h2>Attributes</h2>
              <AttributeRow a={data.attributes} />
              <KitList kit={data.kit} />
              {!data.check && <p className="warning">The progression check failed for this brute. Please report it.</p>}
              <h2 id="levels-title" className="cell-levels-title">Level-ups</h2>
              {data.levelUps.length === 0 ? <p className="muted">No level-ups yet. Win fights to earn experience.</p> : (
                <ol className="levelup-log" aria-labelledby="levels-title">
                  {[...data.levelUps].reverse().map((l) => (
                    <li key={l.index}>
                      <span className="lv">Lv {l.level}</span>
                      <span className={"opt-pill" + (l.chosen.t === "b" ? ` kind-${l.chosen.kind}` : "")}>{option(l.chosen)}</span>
                      <span className="muted small">instead of {option(l.other)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <InventoryPanel brute={labBrute} defaultLang={lang} />
          </section>
        </div>

        <div className="col cell-side">
          <section className="panel cell-stats" aria-labelledby="stats-title">
            <h2 id="stats-title">Statistics</h2>
            <LifetimeStats l={data.lifetime} />
          </section>
          <section className="panel cell-recent" aria-labelledby="recent-title">
            <div className="section-head">
              <h2 id="recent-title">Recent fights</h2>
              <Link to={`/brutes/${b.id}/history`} className="small">All fights</Link>
            </div>
            {data.recentFights.length === 0 ? <p className="muted">No fights yet.</p> : (
              <ul className="fight-list">{data.recentFights.map((f) => <FightRow key={f.id} f={f} />)}</ul>
            )}
          </section>
        </div>
      </div>
      <nav className="panel-tabs cell-tabs" aria-label="Cell sections">
        {([["brute", "Brute"], ["kit", "Kit"], ["record", "Record"]] as [Panel, string][]).map(([k, label]) => (
          <button key={k} type="button" data-for={k} aria-pressed={panel === k} onClick={() => setPanel(k)}>{label}</button>
        ))}
      </nav>
      {user?.role === "admin" && <AdminCellDrawer cell={data} labBrute={labBrute} onChanged={reload} />}
    </div>
  );
}

const STAT_GROUPS: [string, [string, string][]][] = [
  ["Damage", [["damageDealt", "Damage dealt"], ["petDamageDealt", "Damage dealt by pets"], ["totalDamageDealt", "Total damage dealt"],
    ["avgDealt", "Average dealt per fight"], ["bestFightDamage", "Most dealt in one fight"], ["highestHit", "Best single hit"],
    ["damageReceived", "Damage taken"], ["avgReceived", "Average taken per fight"]]],
  ["Defence", [["dodges", "Dodges"], ["blocks", "Blocks"], ["counter", "Counter-attacks"], ["riposte", "Ripostes"], ["lifeRestored", "Life restored"]]],
  ["Weapons", [["weaponsDrawn", "Weapons drawn"], ["weaponsThrown", "Weapons thrown"], ["disarms", "Disarms"], ["timesDisarmed", "Times disarmed"],
    ["weaponsDestroyed", "Weapons destroyed"], ["shieldsBroken", "Shields broken"], ["steals", "Weapons stolen"]]],
  ["Specials", [["nets", "Nets thrown"], ["grabs", "Grabs"], ["hypnosis", "Hypnosis"], ["bombs", "Bombs"], ["downpours", "Downpours"], ["potions", "Potions"]]],
  ["Opponents", [["enemyBrutesDown", "Opponents defeated"], ["petsKilled", "Pets killed"], ["petsLost", "Pets lost"], ["xpFromFights", "Experience earned"]]],
];

function LifetimeStats({ l }: { l: Record<string, number> }) {
  if (!l.fights) return <p className="muted">Statistics appear after the first fight.</p>;
  const v: Record<string, number> = { ...l, avgDealt: Math.round(l.totalDamageDealt / l.fights), avgReceived: Math.round(l.damageReceived / l.fights) };
  return (
    <div className="lifetime">
      {STAT_GROUPS.map(([title, rows]) => (
        <table key={title} className="lifetime-table">
          <caption>{title}</caption>
          <tbody>{rows.map(([k, label]) => <tr key={k}><th scope="row">{label}</th><td>{(v[k] ?? 0).toLocaleString()}</td></tr>)}</tbody>
        </table>
      ))}
      <p className="hint">Bomb and downpour damage isn't included: the original fight log doesn't say whom they hit.</p>
    </div>
  );
}

/** Rank, today's tournament entry and the time capsule. */
function RankPanel({ cell, onChanged }: { cell: Cell; onChanged: () => void }) {
  const b = cell.brute;
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const todayId = cell.todayTournamentId;
  const enter = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.enterTournament(b.id);
      nav(`/brutes/${b.id}/tournaments/${r.tournament.id}`);
    } catch (e) {
      setError((e as Error).message);
      onChanged(); // a refused entry may still have opened and paid a past tournament
    } finally { setBusy(false); }
  };
  return (
    <div className="rank-panel">
      <div className="rank-head">
        <RankIcon rank={b.rank} />
        <strong>{rankLabel(b.rank)}</strong>
      </div>
      <p className="muted small">
        {b.rank.titlesNeeded === null ? `Legend tier ${b.rank.tier}, ${b.rank.titles} titles` : `Division ${b.rank.division + 1} of ${b.rank.titlesNeeded}`}. Today's bracket: {b.rank.bracketSize} brutes.
      </p>
      {b.rankUpPending && cell.rankUpTournamentId ? (
        <Link to={`/brutes/${b.id}/tournaments/${cell.rankUpTournamentId}`} className="btn play gold">Rank up waiting</Link>
      ) : todayId ? (
        <Link to={`/brutes/${b.id}/tournaments/${todayId}`} className="btn play">Go to today's tournament</Link>
      ) : (
        <button type="button" className="btn play" disabled={busy || b.pendingLevelUp} onClick={enter}>Enter today's tournament</button>
      )}
      {b.pendingLevelUp && !b.rankUpPending && <p className="muted small">Choose your level-up first</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <Link to={`/brutes/${b.id}/history?tab=tournaments`} className="small">Tournament history</Link>
      <TimeCapsule cell={cell} onDone={onChanged} />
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
      <h3>Time capsule</h3>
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
  const load = (open: boolean) => {
    if (open && !journal) api.capsuleJournal(id).then(setJournal, (e: Error) => setError(e.message));
  };
  const stats = (a: CapsuleJournal["attributesNow"]) => `HP ${a.life}, strength ${a.strength}, agility ${a.agility}, speed ${a.speed}`;
  return (
    <details onToggle={(e) => load((e.currentTarget as HTMLDetailsElement).open)}>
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

/** The player's own edits: one rename, one appearance change, and deleting (from level 20). Admins aren't limited. */
function EditBrute({ cell, onChanged }: { cell: Cell; onChanged: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="link" onClick={() => ref.current?.showModal()}>Edit brute</button>
      <dialog ref={ref} className="dialog" aria-labelledby="edit-title">
        <div className="dialog-body">
          <h2 id="edit-title">Edit {cell.brute.name}</h2>
          <div className="admin-actions">
            <div className="admin-action">
              <span><strong>Name</strong><span className="muted small">{cell.canRename ? "You can rename a brute once." : "Already renamed once."}</span></span>
              {cell.canRename && <RenameBrute cell={cell} onSaved={onChanged} />}
            </div>
            <div className="admin-action">
              <span><strong>Appearance</strong><span className="muted small">{cell.canChangeAppearance ? "You can change the appearance once." : "Already changed once."}</span></span>
              {cell.canChangeAppearance && <ChangeAppearance cell={cell} onSaved={onChanged} />}
            </div>
            <div className="admin-action">
              <span><strong>Delete</strong><span className="muted small">{cell.canDelete ? "Gone for good, with all its fights." : "Possible from level 20."}</span></span>
              {cell.canDelete && <DeleteBrute cell={cell} />}
            </div>
          </div>
          <div className="row"><button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Close</button></div>
        </div>
      </dialog>
    </>
  );
}

function RenameBrute({ cell, onSaved }: { cell: Cell; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(cell.brute.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await api.renameBrute(cell.brute.id, name.trim()); ref.current?.close(); onSaved(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" className="btn ghost" onClick={() => { setName(cell.brute.name); setError(null); ref.current?.showModal(); }}>Rename</button>
      <dialog ref={ref} className="dialog" aria-labelledby="rename-title">
        <form method="dialog" className="dialog-body" onSubmit={save}>
          <h2 id="rename-title">Rename {cell.brute.name}</h2>
          <p className="muted">{user?.role === "admin" ? "As an admin you can rename as often as you like." : "You can rename a brute once, so choose carefully."}</p>
          <label>New name (2 to 20 letters, numbers, spaces, - or _)
            <input value={name} maxLength={20} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" className="btn play" disabled={busy || name.trim().length < 2 || name.trim() === cell.brute.name}>Save name</button>
            <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function ChangeAppearance({ cell, onSaved }: { cell: Cell; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [gfx, setGfx] = useState(cell.brute.gfx);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await api.changeAppearance(cell.brute.id, gfx); ref.current?.close(); onSaved(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" className="btn ghost" onClick={() => { setGfx(cell.brute.gfx); setError(null); ref.current?.showModal(); }}>Change</button>
      <dialog ref={ref} className="dialog" aria-labelledby="appearance-title">
        <form method="dialog" className="dialog-body" onSubmit={save}>
          <h2 id="appearance-title">Change {cell.brute.name}'s appearance</h2>
          <p className="muted">{isAdmin ? "As an admin you can change this as often as you like." : "You can change the appearance once, so choose carefully."}</p>
          <Portrait gfx={gfx} name={cell.brute.name} lazy={false} className="cell-portrait" />
          <GfxEditor gfx={gfx} onChange={setGfx} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" className="btn play" disabled={busy || gfx === cell.brute.gfx}>Save appearance</button>
            <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function DeleteBrute({ cell }: { cell: Cell }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nav = useNavigate();
  const { refresh } = useAuth();
  const name = cell.brute.name;
  const confirm = async () => {
    try { await api.deleteBrute(cell.brute.id); await refresh(); nav("/brutes", { replace: true }); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <button type="button" className="btn danger" onClick={() => { setTyped(""); setError(null); ref.current?.showModal(); }}>Delete</button>
      <dialog ref={ref} className="dialog" aria-labelledby="delete-title">
        <form method="dialog" className="dialog-body" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
          <h2 id="delete-title">Delete {name}?</h2>
          <p>{name} and all {cell.brute.record.fights} recorded fights will be gone for good. This frees one brute slot.</p>
          <label>Type the brute's name to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" className="btn danger solid" disabled={typed.trim() !== name}>Delete {name}</button>
            <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Keep {name}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export { ResultBadge };
