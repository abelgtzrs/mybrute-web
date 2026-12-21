import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { hexToChoices } from "@mybrute/engine";
import { api, type Cell } from "../api";
import { useAuth } from "../auth";
import { Portrait } from "../swf/Portrait";
import { AttributeRow, FightPips, KitList, XpBar } from "../ui/BruteKit";
import { InventoryPanel, useInventorySettings } from "../ui/InventoryPanel";
import { BruteSizeControl, portraitScale, useBruteSize } from "../ui/BruteSize";
import { GfxEditor } from "../ui/GfxEditor";
import { useApi } from "../useApi";
import { useNames } from "../ui/language";
import { AdminBruteLabel, RankIcon } from "./Rank";
import { FightRow, ResultBadge } from "./FightRow";
import { AdminCellDrawer } from "../admin/CellDrawer";
import { rankLabel } from "./roman";
import { bossStatus, primaryAction, tournamentStatus } from "./cellActions";

/** Narrow screens show one part at a time: the brute, its kit and level-ups, or its record. */
type Panel = "brute" | "kit" | "record";
const PHONE = "(max-width: 699px)";

export function CellPage() {
  const { id = "" } = useParams();
  const { data, error, reload } = useApi(() => api.cell(id), [id]);
  const { option, name, lang } = useNames();
  const [panel, setPanel] = useState<Panel>(() => (window.matchMedia(PHONE).matches ? "brute" : "kit"));
  const [size] = useBruteSize();
  const invSettings = useInventorySettings(lang);
  const [invOpen, setInvOpen] = useState(false);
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
  const primary = primaryAction(data);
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
          {/* top row: portrait, then name, level, experience and attributes, then the rank in the corner */}
          <div className="cell-top">
            <Portrait gfx={b.gfx} name={b.name} lazy={false} className="cell-portrait" />
            <div className="cell-headline">
              <h1 className="cell-name">{b.name}</h1>
              <p className="cell-level">Level {b.level}{b.adminBrute && <> <AdminBruteLabel /></>}</p>
              <XpBar xp={b.xp} required={b.xpRequired} boost={b.boostUntilLevel !== null && b.level < b.boostUntilLevel} />
              <dl className="cell-attrs">
                <div><dt>HP</dt><dd>{data.attributes.life}</dd></div>
                <div><dt>STR</dt><dd>{data.attributes.strength}</dd></div>
                <div><dt>AGI</dt><dd>{data.attributes.agility}</dd></div>
                <div><dt>SPD</dt><dd>{data.attributes.speed}</dd></div>
              </dl>
            </div>
            <div className="cell-rank" title={b.rank.titlesNeeded === null ? `Legend tier ${b.rank.tier}, ${b.rank.titles} titles` : `Division ${b.rank.division + 1} of ${b.rank.titlesNeeded}. Today's bracket: ${b.rank.bracketSize} brutes.`}>
              <RankIcon rank={b.rank} />
              <span>{rankLabel(b.rank)}</span>
            </div>
          </div>
          {/* today: the one big button for what to do next, then the fights left */}
          <div className="cell-today">
            {primary.kind === "levelUp" ? <Link to={`/brutes/${b.id}/level-up`} className="btn play gold">Level up</Link>
              : primary.kind === "rankUp" ? <Link to={`/brutes/${b.id}/tournaments/${primary.tournamentId}`} className="btn play gold">Rank up</Link>
              : primary.kind === "fight" ? <Link to={`/brutes/${b.id}/fight`} className="btn play">Fight</Link>
              : <button type="button" className="btn play" disabled>Come back at midnight</button>}
            {/* a waiting rank up doesn't block fights: keep them one tap away */}
            {primary.kind === "rankUp" && b.fightsLeft > 0 && <Link to={`/brutes/${b.id}/fight`} className="btn ghost">Fight</Link>}
            <div className="cell-fights">
              <FightPips left={b.fightsLeft} total={b.dailyFights} />
              <span className="muted small">{b.fightsLeft} of {b.dailyFights} fights left today</span>
            </div>
            {primary.kind === "levelUp" && <p className="muted small">Choose your level-up before fighting or entering the tournament.</p>}
          </div>
          {/* the boss and the tournament, each with why it is or isn't open, in words (no hover on phones) */}
          <div className="cell-secondary">
            <div className="cell-slot">
              {b.bossAttemptLeft !== null ? (
                <Link to={`/brutes/${b.id}/boss`} className={"btn boss-btn" + (b.bossAttemptLeft ? "" : " done")}>Fight boss</Link>
              ) : (
                <button type="button" className="btn boss-btn" disabled>Fight boss</button>
              )}
              <span className="cell-status">{bossStatus(b)}</span>
            </div>
            <div className="cell-slot">
              <TournamentEntry cell={data} onChanged={reload} />
            </div>
          </div>
          <dl className="record">
            <div><dt>Wins</dt><dd>{b.record.wins}</dd></div>
            <div><dt>Losses</dt><dd>{b.record.losses}</dd></div>
            <div><dt>Draws</dt><dd>{b.record.draws}</dd></div>
            <div><dt>Win rate</dt><dd>{b.record.fights ? `${Math.round((b.record.wins / b.record.fights) * 100)}%` : "–"}</dd></div>
          </dl>
          {/* the things used now and then */}
          <div className="cell-footer">
            <Link to={`/brutes/${b.id}/capsule`}>Time capsule ({data.capsule.charges}/{data.capsule.maxCharges})</Link>
            <Link to={`/brutes/${b.id}/history?tab=tournaments`}>Tournament history</Link>
            <EditBrute cell={data} onChanged={reload} />
          </div>
          <BruteSizeControl />
        </section>

        <div className="col cell-main">
          {/* one section: attributes and kit beside the inventory, level-ups underneath
              (on wide screens the inventory runs the full height, beside both) */}
          <section className="panel cell-card" data-inv={invOpen ? "open" : undefined} aria-label="Attributes, level-ups and inventory">
            <div className="cell-card-info">
              <h2>Attributes</h2>
              <AttributeRow a={data.attributes} />
              <KitList kit={data.kit} />
              {!data.check && <p className="warning">The progression check failed for this brute. Please report it.</p>}
            </div>
            <div className="cell-card-levels">
              <h2 id="levels-title" className="cell-levels-title">Level-ups</h2>
              {data.levelUps.length === 0 ? <p className="muted">No level-ups yet. Win fights to earn experience.</p> : (
                // a table, newest first: level, then both options in the order they were offered, the chosen one highlighted
                <div className="levelup-log">
                  <table className="levelup-table" aria-labelledby="levels-title">
                    <thead><tr><th scope="col">Level</th><th scope="col">Option 1</th><th scope="col">Option 2</th></tr></thead>
                    <tbody>
                      {[...data.levelUps].reverse().map((l) => (
                        <tr key={l.index}>
                          <th scope="row">{l.level}</th>
                          {(l.choice === 0 ? [l.chosen, l.other] : [l.other, l.chosen]).map((o, i) => {
                            const picked = i === l.choice;
                            return (
                              <td key={i} className={(picked ? "picked" : "") + (o.t === "b" ? ` kind-${o.kind}` : "")}>
                                {picked && <span className="sr-only">Chosen: </span>}
                                {/* the category ("Weapon: ") is its own span so phones can drop it and keep the colour bar */}
                                {o.t === "b" ? <><span className="levelup-kind">{o.text.split(": ")[0]}: </span>{name(o.kind, o.id)}</> : option(o)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {/* settings passed in: no language list or "Owned only" box here; the inventory follows the site language */}
            <InventoryPanel brute={labBrute} settings={invSettings} />
            <button type="button" className="btn ghost small cell-inv-toggle" aria-expanded={invOpen} onClick={() => setInvOpen((o) => !o)}>
              {invOpen ? "Shrink" : "Expand"}
            </button>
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

/** Today's tournament: enter it or go to it (a waiting rank up is the cell's big button). */
function TournamentEntry({ cell, onChanged }: { cell: Cell; onChanged: () => void }) {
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
    <>
      {todayId ? (
        <Link to={`/brutes/${b.id}/tournaments/${todayId}`} className="btn ghost">Tournament</Link>
      ) : (
        <button type="button" className="btn play" disabled={busy || b.pendingLevelUp} onClick={enter}>Enter tournament</button>
      )}
      <span className="cell-status">{tournamentStatus(cell)}</span>
      {error && <p className="field-error cell-error" role="alert">{error}</p>}
    </>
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
