import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type Profile } from "../api";
import { Portrait } from "../swf/Portrait";
import { useApi } from "../useApi";
import { FightRow } from "./FightRow";
import { AdminBruteLabel, RankIcon } from "./Rank";
import { rankLabel } from "./roman";

/** Any brute, as other players see it, with a Challenge button for the viewer's brutes. */
export function ProfilePage() {
  const { id = "" } = useParams();
  const { data, error, loading } = useApi(() => api.profile(id), [id]);
  if (loading && !data) return <div className="page"><p className="page-status">Loading…</p></div>;
  if (error || !data) return <div className="page"><p className="page-status error" role="alert">{error?.message ?? "That brute doesn't exist."}</p></div>;
  const b = data.brute;
  const pct = (r: { wins: number; losses: number; draws: number }) => {
    const n = r.wins + r.losses + r.draws;
    return n ? `${Math.round((r.wins / n) * 100)}%` : "–";
  };
  return (
    <div className="page profile">
      <header className="page-head">
        <div>
          <h1>{b.name}{b.adminBrute && <> <AdminBruteLabel /></>}</h1>
          <span className="muted"><RankIcon rank={b.rank} /> {rankLabel(b.rank)}, level {b.level}</span>
        </div>
        <div className="row">
          {b.mine && <Link to={`/brutes/${b.id}`} className="btn ghost light">Open the cell</Link>}
          <Link to="/rankings" className="btn ghost light">Rankings</Link>
        </div>
      </header>
      <div className="profile-grid">
        <section className="panel profile-card" aria-label={b.name}>
          <Portrait gfx={b.gfx} name={b.name} lazy={false} className="profile-portrait" />
          <dl className="record">
            <div><dt>Wins</dt><dd>{b.record.wins}</dd></div>
            <div><dt>Losses</dt><dd>{b.record.losses}</dd></div>
            <div><dt>Draws</dt><dd>{b.record.draws}</dd></div>
            <div><dt>Win rate</dt><dd>{pct(b.record)}</dd></div>
          </dl>
          <p className="small">Challenges: {b.challenges.wins} won, {b.challenges.losses} lost{b.challenges.draws ? `, ${b.challenges.draws} drawn` : ""}.</p>
          <TowerLine t={data.tower} />
          <p className="small muted">Time capsule used {b.rewinds} {b.rewinds === 1 ? "time" : "times"}.</p>
          <ChallengeBox target={b.id} c={data.challenge} />
        </section>
        <section className="panel" aria-labelledby="profile-fights">
          <h2 id="profile-fights">Recent fights</h2>
          {data.recentFights.length === 0 ? <p className="muted">No fights yet.</p> : (
            // only the owner can open a fight; others see the list
            <ul className="fight-list">{data.recentFights.map((f) => <FightRow key={f.id} f={f} watch={b.mine ? undefined : null} />)}</ul>
          )}
        </section>
      </div>
    </div>
  );
}

function ChallengeBox({ target, c }: { target: string; c: Profile["challenge"] }) {
  const nav = useNavigate();
  const ready = c.brutes.filter((b) => !b.done && !b.pendingLevelUp);
  const [from, setFrom] = useState(ready[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (c.blocked === "own") return null;
  if (c.blocked === "admin") return <p className="muted small">Admin brutes can't be challenged.</p>;
  const go = async () => {
    setBusy(true); setError(null);
    try { nav(`/fights/${(await api.challenge(from, target)).fightId}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <div className="challenge-box">
      <h3>Challenge</h3>
      <p className="muted small">{c.left} of {c.perDay} challenges left today. No XP: only the challenge record and the "challenges won" board.</p>
      {c.left === 0 ? null : ready.length === 0 ? (
        <p className="muted small">None of your brutes can challenge this one today.</p>
      ) : (
        <div className="row">
          <label className="sr-only" htmlFor="challenger">Your brute</label>
          <select id="challenger" value={from} onChange={(e) => setFrom(e.target.value)}>
            {ready.map((b) => <option key={b.id} value={b.id}>{b.name} (level {b.level})</option>)}
          </select>
          <button type="button" className="btn play" disabled={busy || !from} onClick={go}>Challenge</button>
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/** Tower medals and the best floor reached at each rank's tower. */
function TowerLine({ t }: { t: Profile["tower"] }) {
  const { gold, silver, bronze } = t.medals;
  if (!gold && !silver && !bronze && t.best.length === 0) return null;
  return (
    <p className="small">
      Tower medals: {gold} gold, {silver} silver, {bronze} bronze.
      {t.best.length > 0 && <> Best floors: {t.best.map((b) => `${b.rankName} floor ${b.floors} (level ${b.best})`).join(", ")}.</>}
    </p>
  );
}
