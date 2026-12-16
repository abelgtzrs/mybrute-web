import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { arenaRank, buildParams, describe, runFight, type FighterStats, type SpecBrute } from "@mybrute/engine";
import { admin as adminApi, api } from "../api";
import { swfUrl } from "../swf/ruffle";
import { FightSwf } from "../swf/FightSwf";
import { useSwfEnd } from "../swf/useSwfEnd";
import { FightPips, XpBar } from "../ui/BruteKit";
import { Portrait } from "../swf/Portrait";
import { InventoryPanel } from "../ui/InventoryPanel";
import { useNames } from "../ui/language";
import { Achievements, ActionLog } from "../lab/ArenaPanel";
import { useApi } from "../useApi";
import { Stats } from "./Opponents";

/**
 * Plays a recorded fight in the original client.swf. The result was decided and saved by the server
 * before this page opened; it stays hidden until playback ends (or the player skips).
 * In admin mode it plays anyone's fight, and links lead back to the admin pages instead of the player's cell.
 */
export function FightPage({ admin = false }: { admin?: boolean }) {
  const { fightId = "" } = useParams();
  const { data, error } = useApi<FightData>(() => (admin ? adminApi.fight(fightId) : api.getFight(fightId)), [fightId, admin]);
  const [revealed, setRevealed] = useState(false);
  const [take, setTake] = useState(0);
  const endUrl = useSwfEnd(() => setRevealed(true));
  const params = useMemo(
    () => (data ? buildParams(data.fight.spec, { mini: swfUrl("mini_perso.swf"), end: endUrl }) : null),
    [data, endUrl],
  );

  if (error) return <div className="page"><p className="page-status error" role="alert">{error.message} <Link to="/brutes">Back to my brutes</Link></p></div>;
  if (!data || !params) return <div className="page"><p className="page-status">Loading the fight…</p></div>;
  const { fight: f, brute: b } = data;
  const tour = f.tournament;
  const back = admin ? `/admin/brutes/${b.id}` : tour ? `/brutes/${b.id}/tournaments/${tour.id}` : `/brutes/${b.id}`;
  const backLabel = admin ? "Back to the brute" : tour ? "Back to the tournament" : "Back to the cell";

  return (
    <div className="page fight-page">
      <header className="page-head">
        <div>
          <h1 className="fight-title">{f.player.name} <small>(LV {f.player.level})</small> vs {f.opponent.name} <small>(LV {f.opponent.level})</small></h1>
          {data.owner && <span className="muted">Owned by {data.owner.username}</span>}
        </div>
      </header>
      <div className="fight-layout" style={rankBackdrop(f.spec.arena)}>
        <FighterSide brute={f.spec.brutes[0]} team={0} />
        <div className="fight-center">
          <div className="fight-stage">
            <FightSwf key={take} params={params} label="Fight playback" />
          </div>
          <section className="panel fight-details" aria-live="polite">
            {!revealed ? (
              <div className="fight-waiting">
                <p>The fight is on. The result appears when it ends.</p>
                <button type="button" className="btn ghost" onClick={() => setRevealed(true)}>Skip to the result</button>
              </div>
            ) : (
              <FightDetails data={data} admin={admin} onReplay={() => { setRevealed(false); setTake((t) => t + 1); }} />
            )}
            {/* always here, during playback too */}
            <Link to={back} className="btn ghost fight-back">{backLabel}</Link>
          </section>
        </div>
        <FighterSide brute={f.spec.brutes[1]} team={1} />
      </div>
    </div>
  );
}

/** Rank arenas (3+) have an image; it sits dimmed behind the whole fight. Older arenas keep the plain backdrop. */
function rankBackdrop(arena: number) {
  const rank = arenaRank(arena);
  return rank === null ? undefined : { backgroundImage: `linear-gradient(rgb(20 12 6 / 0.72), rgb(20 12 6 / 0.88)), url(/arenas/rank-${rank}.png)` };
}

/** One fighter beside the stage: full body with its attributes under it, then the original inventory. */
function FighterSide({ brute, team }: { brute: SpecBrute; team: 0 | 1 }) {
  const { lang } = useNames();
  const fin = useMemo(() => { try { return describe(brute.id, brute.levelUps, brute.choices).fin; } catch { return null; } }, [brute]);
  return (
    <aside className={`fight-fighter team-${team}`} aria-label={brute.name}>
      <div className="fight-brute">
        <Portrait gfx={brute.gfx} name={brute.name} flip={team === 0} lazy={false} className="fight-portrait" />
        {fin && <Stats attributes={{ life: fin.life, strength: fin.force, agility: fin.agility, speed: fin.speed }} />}
      </div>
      <InventoryPanel brute={brute} defaultLang={lang} />
    </aside>
  );
}

type Tab = "result" | "achievements" | "log";
const TABS: [Tab, string][] = [["result", "Result"], ["achievements", "Achievements"], ["log", "Fight log"]];

/** After the fight: the result, achievements and the action log, rebuilt by re-running the saved spec (the engine is deterministic). */
function FightDetails({ data, admin, onReplay }: { data: FightData; admin: boolean; onReplay: () => void }) {
  const spec = data.fight.spec;
  const [tab, setTab] = useState<Tab>("result");
  const sim = useMemo(() => { try { return runFight(spec); } catch { return null; } }, [spec]);
  const descs = useMemo(() => spec.brutes.map((b) => { try { return describe(b.id, b.levelUps, b.choices); } catch { return null; } }), [spec]);
  return (
    <>
      <div className="arena-tabs" role="tablist" aria-label="Fight details">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" id={`fight-tab-${k}`} aria-selected={tab === k} aria-controls={`fight-view-${k}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      <div className="fight-view" role="tabpanel" id="fight-view-result" aria-labelledby="fight-tab-result" hidden={tab !== "result"}>
        <FightResultPanel data={data} admin={admin} onReplay={onReplay} />
      </div>
      <div className="fight-view" role="tabpanel" id="fight-view-achievements" aria-labelledby="fight-tab-achievements" hidden={tab !== "achievements"}>
        {sim ? <Achievements spec={spec} sim={sim} /> : <p className="muted">This fight couldn't be replayed for its achievements.</p>}
      </div>
      <div role="tabpanel" id="fight-view-log" aria-labelledby="fight-tab-log" hidden={tab !== "log"} className="fight-view fight-log">
        {sim ? <ActionLog spec={spec} descs={descs} sim={sim} notify={() => {}} /> : <p className="muted">This fight couldn't be replayed for its log.</p>}
      </div>
    </>
  );
}

const TITLES = { win: "Victory!", loss: "Defeat", draw: "Draw" } as const;
type FightData = Awaited<ReturnType<typeof api.getFight>> & { owner?: { id: string; username: string } };

function FightResultPanel({ data, admin, onReplay }: { data: FightData; admin: boolean; onReplay: () => void }) {
  const { fight: f, brute: b } = data;
  const canFight = !admin && !b.pendingLevelUp && b.fightsLeft > 0;
  return (
    <div className="fight-summary">
      <p className={`fight-verdict ${f.result}`}>{TITLES[f.result]}</p>
      {f.result === "draw" && <p className="muted small">The arena's 1000-action limit was reached.</p>}
      {f.tournament ? (
        <p>Round {f.tournament.round} of {f.tournament.totalRounds}.</p>
      ) : f.defence ? (
        <p className="muted">{f.opponent.name} {f.kind === "challenge" ? "challenged" : "picked"} {f.player.name}. Defences give no XP.</p>
      ) : f.kind === "challenge" ? (
        <p className="muted">Challenges give no XP.</p>
      ) : (
        <>
          <p className="fight-xp">+{f.xpAwarded} XP</p>
          <XpBar xp={f.xpAfter} required={f.xpRequired} />
          {f.pendingAfter && <p className="badge gold">Level-up ready</p>}
        </>
      )}
      <StatCompare you={f.playerStats} them={f.opponentStats} names={[f.player.name, f.opponent.name]} />
      <div className="fight-next">
        {!admin && b.pendingLevelUp && <Link to={`/brutes/${b.id}/level-up`} className="btn play gold">Choose your level-up</Link>}
        {!admin && f.tournament && <Link to={`/brutes/${b.id}/tournaments/${f.tournament.id}`} className="btn play">Continue</Link>}
        {canFight && !f.tournament && <Link to={`/brutes/${b.id}/fight`} className="btn play">Fight again</Link>}
        {!f.tournament && <FightPips left={b.fightsLeft} total={b.dailyFights} />}
        {!f.tournament && <span className="muted small">{b.fightsLeft} of {b.dailyFights} fights left today</span>}
        <div className="row">
          <button type="button" className="btn ghost" onClick={onReplay}>Watch again</button>
        </div>
      </div>
    </div>
  );
}

const ROWS: [keyof FighterStats, string][] = [
  ["totalDamageDealt", "Damage dealt"], ["petDamageDealt", "by pets"], ["highestHit", "Best hit"], ["dodges", "Dodges"],
  ["blocks", "Blocks"], ["weaponsDrawn", "Weapons drawn"], ["disarms", "Disarms"], ["petsKilled", "Pets killed"],
];

function StatCompare({ you, them, names }: { you: FighterStats; them: FighterStats; names: [string, string] }) {
  return (
    <table className="compare">
      <thead><tr><th scope="col"><span className="sr-only">Statistic</span></th><th scope="col">{names[0]}</th><th scope="col">{names[1]}</th></tr></thead>
      <tbody>
        {ROWS.map(([k, label]) => (
          <tr key={k}><th scope="row">{label}</th><td>{String(you[k])}</td><td>{String(them[k])}</td></tr>
        ))}
        <tr><th scope="row">Counters</th><td>{you.teamCounters.COUNTER}</td><td>{them.teamCounters.COUNTER}</td></tr>
      </tbody>
    </table>
  );
}
