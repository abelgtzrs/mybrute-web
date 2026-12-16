import { Link } from "react-router-dom";
import { hexToChoices } from "@mybrute/engine";
import { api, type BruteSummary } from "../api";
import { InventoryPanel, useInventorySettings } from "../ui/InventoryPanel";
import { rankLabel } from "./roman";
import { Portrait } from "../swf/Portrait";
import { RankIcon } from "./Rank";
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
          <p>Pick a name and a look. Everything else comes from the original game's progression.</p>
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
 * The player's brutes, one card each: rank and name, level, today's tournament (T) and boss (B), the portrait with
 * XP, fights left and what's waiting, then the inventory. Used on My brutes and on the home page.
 * The inventory sits outside the card's link: its items are focusable for their tooltips.
 */
export function Roster({ brutes }: { brutes: BruteSummary[] }) {
  const inventory = useInventorySettings();
  return (
    <ul className="roster">
      {brutes.map((b) => {
        // tournament: unwatched rounds count as pending too, since they're still to do
        const tournament = b.level < (b.tournamentUnlockLevel ?? 0) ? null : (b.roundsToOpen ?? 0) > 0 || b.enteredToday === false;
        return (
          <li key={b.id} className={"roster-card" + (b.pendingLevelUp || b.rankUpPending ? " pending" : "")}>
            <Link to={`/brutes/${b.id}`} className="roster-main">
              <span className="roster-head">
                <RankIcon rank={b.rank} />
                <span className="roster-name">{b.name}</span>
                {b.adminBrute && <span className="roster-admin" title="Admin brute">admin</span>}
                <span className="roster-level" title={`Level ${b.level}`}>LV {b.level}</span>
              </span>
              <span className="roster-body">
                <span className="roster-stage"><Portrait gfx={b.gfx} name={b.name} className="roster-portrait" /></span>
                <span className="roster-text">
                  <span className="roster-rank">{rankLabel(b.rank)}</span>
                  <span className="roster-todo">
                    {tournament !== null && <TodoDot letter="T" pending={tournament} label={(b.roundsToOpen ?? 0) > 0 ? `${b.roundsToOpen} tournament ${b.roundsToOpen === 1 ? "round" : "rounds"} to watch` : tournament ? "Tournament open" : "Tournament done today"} />}
                    {b.bossAttemptLeft !== null && <TodoDot letter="B" pending={b.bossAttemptLeft} label={b.bossAttemptLeft ? "Boss attempt ready" : "Boss tried today"} />}
                  </span>
                  <XpBar xp={b.xp} required={b.xpRequired} boost={b.boostUntilLevel !== null && b.level < b.boostUntilLevel} />
                  {b.pendingLevelUp
                    ? <span className="badge gold">Level-up waiting</span>
                    : <FightPips left={b.fightsLeft} total={b.dailyFights} />}
                  {b.rankUpPending && <span className="badge gold">Rank up waiting</span>}
                  {b.capsuleCharges > 0 && <span className="muted small">{b.capsuleCharges} capsule {b.capsuleCharges === 1 ? "charge" : "charges"}</span>}
                  <span className="roster-record">{b.record.wins}W · {b.record.losses}L{b.record.draws ? ` · ${b.record.draws}D` : ""}</span>
                </span>
              </span>
            </Link>
            {b.bits !== undefined && (
              <div className="roster-inventory">
                <InventoryPanel brute={{ id: b.seedId, levelUps: b.levelUps, choices: hexToChoices(b.bits, b.levelUps), name: b.name }} settings={inventory} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A to-do of the day as a lettered circle: green while it's still to do, grey once done. */
function TodoDot({ letter, pending, label }: { letter: string; pending: boolean; label: string }) {
  return <span className={"todo-dot" + (pending ? " on" : "")} role="img" aria-label={label} title={label}>{letter}</span>;
}
