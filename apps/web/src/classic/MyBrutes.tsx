import { Link } from "react-router-dom";
import { api, type BruteSummary } from "../api";
import { rankLabel } from "./roman";
import { Portrait } from "../swf/Portrait";
import { AdminBruteLabel, RankIcon } from "./Rank";
import { FightPips, XpBar } from "../ui/BruteKit";
import { useApi } from "../useApi";

export function MyBrutesPage() {
  const { data, error, loading } = useApi(() => api.brutes(), []);
  const full = data ? data.brutes.length >= data.maxBrutes : false;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>My brutes</h1>
          {data && <span className="muted">{data.brutes.length} of {data.maxBrutes} slots used</span>}
        </div>
        {data && (full
          ? <span className="muted">All slots are in use. Delete a brute from its cell to make room.</span>
          : <Link to="/brutes/new" className="btn play">Create a brute</Link>)}
      </header>
      {error && <p className="page-status error" role="alert">{error.message}</p>}
      {loading && !data && <p className="page-status">Loading your brutes…</p>}
      {data && data.brutes.length === 0 && (
        <section className="panel empty-state">
          <h2>Your first brute is waiting</h2>
          <p>Pick a name, an id and a look. Everything else comes from the original game's progression.</p>
          <Link to="/brutes/new" className="btn play">Create a brute</Link>
        </section>
      )}
      {data && data.brutes.length > 0 && (
        <Roster brutes={data.brutes} />
      )}
    </div>
  );
}

/**
 * The player's brutes, one card each: level and rank, XP, fights left, then what's waiting today (level-up, rank up,
 * tournament, boss) and capsule charges. Used on My brutes and on the home page.
 */
export function Roster({ brutes }: { brutes: BruteSummary[] }) {
  return (
    <ul className="roster">
      {brutes.map((b) => (
        <li key={b.id}>
          <Link to={`/brutes/${b.id}`} className={"roster-card" + (b.pendingLevelUp ? " pending" : "")}>
            <Portrait gfx={b.gfx} name={b.name} className="roster-portrait" />
            <span className="roster-text">
              <span className="roster-name">{b.name} <RankIcon rank={b.rank} />{b.adminBrute && <AdminBruteLabel />}</span>
              <span className="roster-level">Level {b.level} · {rankLabel(b.rank)}</span>
              <XpBar xp={b.xp} required={b.xpRequired} boost={b.boostUntilLevel !== null && b.level < b.boostUntilLevel} />
              {b.pendingLevelUp
                ? <span className="badge gold">Level-up waiting</span>
                : <FightPips left={b.fightsLeft} total={b.dailyFights} />}
              {/* tournament to-do: unwatched rounds first, since entering a new one opens them anyway */}
              {b.rankUpPending && <span className="badge gold">Rank up waiting</span>}
              {(b.roundsToOpen ?? 0) > 0
                ? <span className="badge gold">{b.roundsToOpen} {b.roundsToOpen === 1 ? "round" : "rounds"} to watch</span>
                : b.level < (b.tournamentUnlockLevel ?? 0) ? <span className="muted small">Tournaments at level {b.tournamentUnlockLevel}</span>
                : b.enteredToday === false ? <span className="badge gold">Tournament open</span>
                : <span className="muted small">Tournament done</span>}
              {b.bossAttemptLeft === true && <span className="badge gold">Boss attempt ready</span>}
              {b.bossAttemptLeft === false && <span className="muted small">Boss tried today</span>}
              {b.capsuleCharges > 0 && <span className="muted small">{b.capsuleCharges} capsule {b.capsuleCharges === 1 ? "charge" : "charges"}</span>}
              <span className="roster-record">{b.record.wins} wins, {b.record.losses} losses{b.record.draws ? `, ${b.record.draws} draws` : ""}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
