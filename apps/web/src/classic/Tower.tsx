import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { buildParams } from "@mybrute/engine";
import { api, type Tower, type TowerFloor, type TowerTry } from "../api";
import { FightSwf } from "../swf/FightSwf";
import { swfUrl } from "../swf/ruffle";
import { useSwfEnd } from "../swf/useSwfEnd";
import { useApi } from "../useApi";
import { RankIcon } from "./Rank";

const MEDALS = ["", "Gold", "Silver", "Bronze"];
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const place = (p: number, tied: boolean) => (tied ? `=${p}` : String(p));

/** One try in the brute list: its result once watched, or a link to watch it. */
function TryLine({ t }: { t: TowerTry }) {
  return (
    <li>
      Try {t.tryNo}:{" "}
      {t.done
        ? <>{t.floors ? `floor ${t.floors} (level ${t.bestLevel})` : "no floor beaten"} <Link to={`/tower/tries/${t.id}`} className="small">Details</Link></>
        : <Link to={`/tower/tries/${t.id}`}>Watch the climb</Link>}
    </li>
  );
}

/** The player's brutes: which tower each climbs this week, its tries, and a button to start the next one. */
function MyClimbers({ data }: { data: Tower }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const climb = async (id: string) => {
    setBusy(id); setErr(null);
    try { navigate(`/tower/tries/${(await api.climbTower(id)).try.id}`); }
    catch (e) { setErr((e as Error).message); setBusy(null); }
  };
  if (data.brutes.length === 0) return null;
  return (
    <section className="panel tower-mine" aria-labelledby="tower-mine-title">
      <h2 id="tower-mine-title">Your brutes</h2>
      {err && <p className="field-error" role="alert">{err}</p>}
      <ul className="tower-climbers">
        {data.brutes.map((b) => (
          <li key={b.id}>
            <div>
              <strong>{b.name}</strong> <span className="muted small">level {b.level} · {b.rankName} tower · {b.triesLeft} of {data.triesPerWeek} tries left</span>
              {b.tries.length > 0 && <ul className="tower-tries">{b.tries.map((t) => <TryLine key={t.id} t={t} />)}</ul>}
              {b.blocked && b.blocked !== "no_tries_left" && <p className="muted small">{b.blockedMessage}</p>}
            </div>
            {!b.blocked && <button type="button" className="btn play" disabled={busy !== null} onClick={() => climb(b.id)}>{busy === b.id ? "Climbing…" : "Climb"}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The weekly battle tower of one rank: standings, last week's podium, the all-time record, and the player's climbers. */
export function TowerPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("rank");
  const rank = q === null || !/^\d+$/.test(q) ? undefined : Number(q);
  const { data, error } = useApi(() => api.tower(rank), [rank]);
  return (
    <div className="page tower-page">
      <header className="page-head">
        <div>
          <h1>Battle tower</h1>
          {data && <span className="muted">This week's towers close {dayName(data.closesOn)} at 00:00, Paris time. {data.triesPerWeek} tries a week, no XP.</span>}
        </div>
      </header>
      {error && <p className="page-status error" role="alert">{error.message}</p>}
      {data && !data.enabled && <p className="page-status">The tower is closed for now.</p>}
      {data && (
        <>
          <nav className="rank-strip" aria-label="Towers">
            {data.rankNames.map((name, r) => (
              <button key={r} type="button" className={"rank-tab" + (r === data.rank ? " active" : "")} title={name} aria-label={`${name} tower`}
                aria-current={r === data.rank ? "page" : undefined} onClick={() => setParams({ rank: String(r) })}>
                <RankIcon rank={{ name, icon: data.rankIcons[r] }} />
              </button>
            ))}
          </nav>
          <MyClimbers data={data} />
          <section className="panel" aria-labelledby="tower-standings-title">
            <div className="section-head">
              <h2 id="tower-standings-title">{data.rankName} tower</h2>
              <span className="muted small">Floor 1 is level {data.entryLevel}; each floor adds {data.step} {data.step === 1 ? "level" : "levels"}, up to {data.maxFloors} floors.</span>
            </div>
            {data.record && <p className="small">All-time record: <Link to={`/profiles/${data.record.bruteId}`}>{data.record.name}</Link>, level {data.record.best} (week of {dayName(data.record.week)}).</p>}
            {data.lastWeek && data.lastWeek.podium.length > 0 && (
              <p className="small">Last week: {data.lastWeek.podium.map((m) => `${MEDALS[m.medal]} ${m.name} (level ${m.best})`).join(", ")}.</p>
            )}
            {data.standings.length === 0 ? <p className="muted">No watched climbs at this tower this week yet.</p> : (
              <table className="tower-table">
                <thead><tr><th>Place</th><th>Brute</th><th>Best floor</th><th>Tries to reach it</th><th>Floors in all</th></tr></thead>
                <tbody>
                  {data.standings.map((s, i) => {
                    const tied = data.standings.some((o, j) => j !== i && o.place === s.place);
                    return (
                      <tr key={s.bruteId} className={s.mine ? "mine" : undefined}>
                        <td>{place(s.place, tied)}{s.place <= 3 && <span className={`medal medal-${s.place}`} aria-label={`${MEDALS[s.place]} so far`} />}</td>
                        <td><Link to={`/profiles/${s.bruteId}`}>{s.name}</Link></td>
                        <td>Floor {s.bestFloor} (level {s.best})</td>
                        <td>{s.triesToBest}</td>
                        <td>{s.floors}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p className="muted small">A climb counts here once it has been watched or skipped; every climb counts when the week closes.</p>
          </section>
        </>
      )}
    </div>
  );
}

/** Watching a climb: one floor at a time, each result hidden until its fight ends, with a skip to the end. */
export function TowerClimbPage() {
  const { tryId = "" } = useParams();
  const [t, setT] = useState<TowerTry | null>(null);
  const [floor, setFloor] = useState<TowerFloor | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endUrl = useSwfEnd(() => setRevealed(true));

  const open = async (n: number) => {
    setError(null);
    try { const f = await api.towerFloor(tryId, n); setFloor(f); setT(f.try); setRevealed(false); }
    catch (e) { setError((e as Error).message); }
  };
  useEffect(() => {
    let live = true;
    api.towerTry(tryId).then((r) => {
      if (!live) return;
      setT(r.try);
      if (!r.try.done) void open(r.try.shown + 1);
    }, (e) => live && setError((e as Error).message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tryId]);
  const skip = async () => { try { setT((await api.skipTowerTry(tryId)).try); setFloor(null); } catch (e) { setError((e as Error).message); } };
  const params = useMemo(() => (floor ? buildParams(floor.spec, { mini: swfUrl("mini_perso.swf"), end: endUrl }) : null), [floor, endUrl]);

  if (error) return <div className="page"><p className="page-status error" role="alert">{error} <Link to="/tower">Back to the tower</Link></p></div>;
  if (!t) return <div className="page"><p className="page-status">Loading the climb…</p></div>;
  const finished = t.done && (!floor || revealed);
  return (
    <div className="page tower-climb">
      <header className="page-head">
        <div>
          <h1>{t.bruteName} climbs the {t.rankName} tower</h1>
          <span className="muted">Try {t.tryNo}{floor && !finished ? `, floor ${floor.floor} (level ${floor.level})` : ""}</span>
        </div>
        <Link to={`/tower?rank=${t.rank}`} className="btn ghost light">Back to the tower</Link>
      </header>
      {finished ? (
        <section className="panel tower-summary" aria-live="polite">
          <h2>{t.floors ? `Floor ${t.floors} reached` : "No floor beaten"}</h2>
          <p>{t.floors ? `${t.bruteName} beat ${t.floors} ${t.floors === 1 ? "floor" : "floors"}, up to level ${t.bestLevel}.` : `${t.bruteName} lost on the first floor.`}</p>
          <Link to={`/tower?rank=${t.rank}`} className="btn play">See the standings</Link>
        </section>
      ) : floor && params ? (
        <div className="fight-center">
          <div className="fight-stage"><FightSwf key={floor.floor} params={params} label={`Floor ${floor.floor}`} /></div>
          <section className="panel tower-floor" aria-live="polite">
            {!revealed ? (
              <div className="tower-floor-actions">
                <p>Floor {floor.floor} is on. The result appears when the fight ends.</p>
                <button type="button" className="btn ghost" onClick={() => setRevealed(true)}>Skip this fight</button>
                <button type="button" className="btn ghost" onClick={skip}>Skip to the end</button>
              </div>
            ) : (
              <div className="tower-floor-actions">
                <p><strong>{floor.result === "win" ? `Floor ${floor.floor} beaten!` : `Beaten on floor ${floor.floor}.`}</strong></p>
                {!floor.last && <button type="button" className="btn play" onClick={() => open(floor.floor + 1)}>Next floor</button>}
                {!floor.last && <button type="button" className="btn ghost" onClick={skip}>Skip to the end</button>}
              </div>
            )}
          </section>
        </div>
      ) : <p className="page-status">Opening the floor…</p>}
    </div>
  );
}
