// Batch simulator: runs the current two teams many times, each with a new random seed, and sums up the results.
// Every fight is the real engine (runFight), so opening a seed from the log replays exactly that fight.
import { useEffect, useRef, useState } from "react";
import { extractStats, randomSeed, runFight, type FighterStats, type FightSpec } from "@mybrute/engine";
import { GROUPS } from "./StatsPanel";

/** One fight of the batch, kept small: the full history is not stored (open the seed to see it). */
interface BatchFight {
  seed: number;
  win: 0 | 1 | null;
  events: number;
  /** per brute, in the spec's order */
  dealt: number[];
  ko: boolean[];
}
interface Batch {
  /** the teams this batch ran with (the spec without its seed), to tell when they have changed */
  key: string;
  target: number;
  fights: BatchFight[];
  /** per brute: every number of FighterStats added up over the fights, plus the best single hit */
  sums: Record<string, number>[];
  best: number[];
  wins: [number, number, number]; // team 0, team 1, draws
  events: number;
  done: boolean;
  error: string | null;
}

const MAX_FIGHTS = 10000;
const LOG_PAGE = 200;
const teamsKey = (spec: FightSpec) => JSON.stringify({ ...spec, seed: 0, lang: "" });

/** FighterStats as plain numbers, so a batch can add them up (yes/no becomes 1/0, lists their length). */
function flatten(s: FighterStats): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, v] of Object.entries(s)) if (typeof v === "number" && k !== "id" && k !== "team") o[k] = v;
  for (const [k, v] of Object.entries(s.teamCounters)) o[`tc.${k}`] = v;
  o.weaponsUsed = s.weaponsUsed.length;
  o.died = s.died ? 1 : 0;
  o.won = s.result === "win" ? 1 : 0;
  return o;
}

/** Back into the FighterStats shape (sums divided by `n`), so the Statistics tab's rows can read it. */
function unflatten(sum: Record<string, number>, n: number): FighterStats {
  const o: Record<string, unknown> = { teamCounters: {} };
  for (const [k, v] of Object.entries(sum)) {
    if (k.startsWith("tc.")) (o.teamCounters as Record<string, number>)[k.slice(3)] = v / n;
    else o[k] = v / n;
  }
  o.weaponsUsed = { length: sum.weaponsUsed / n };
  return o as unknown as FighterStats;
}

const fmtTotal = (v: number | string) => (typeof v === "number" ? Math.round(v).toLocaleString() : v);
const fmtAvg = (v: number | string) => (typeof v === "number" ? (Math.round(v * 10) / 10).toLocaleString() : v);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "–");

interface Props {
  spec: FightSpec;
  errors: string[];
  /** load this seed into the lab and show it in the Fight tab */
  onOpen: (seed: number) => void;
  notify: (msg: string) => void;
  hidden?: boolean;
}

export function BatchPanel({ spec, errors, onOpen, notify, hidden }: Props) {
  const [count, setCount] = useState(100);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [view, setView] = useState<"summary" | "log">("summary");
  const [filter, setFilter] = useState<"all" | 0 | 1 | "draw">("all");
  const [shown, setShown] = useState(LOG_PAGE);
  // each run gets a token; Stop (or leaving the page) drops it and the run's next slice sees that and ends
  const token = useRef<object | null>(null);
  useEffect(() => () => { token.current = null; }, []);

  const running = batch !== null && !batch.done;
  const stale = batch !== null && batch.key !== teamsKey(spec);

  const run = () => {
    const n = Math.min(MAX_FIGHTS, Math.max(1, Math.floor(count) || 1));
    const base = spec;
    const b: Batch = {
      key: teamsKey(spec), target: n, fights: [], sums: spec.brutes.map(() => ({})), best: spec.brutes.map(() => 0),
      wins: [0, 0, 0], events: 0, done: false, error: null,
    };
    const me = {};
    token.current = me;
    setShown(LOG_PAGE);
    // fights run in slices of about 40 ms so the page stays responsive and the progress bar moves
    const slice = () => {
      if (token.current !== me) return;
      const until = performance.now() + 40;
      try {
        while (b.fights.length < n && performance.now() < until) {
          const seed = randomSeed();
          const sim = runFight({ ...base, seed });
          const stats = extractStats(sim);
          const per = base.brutes.map((br) => stats.get(br.id));
          per.forEach((s, i) => {
            if (!s) return;
            const sum = b.sums[i];
            for (const [k, v] of Object.entries(flatten(s))) sum[k] = (sum[k] ?? 0) + v;
            b.best[i] = Math.max(b.best[i], s.highestHit);
          });
          b.wins[sim.win === null ? 2 : sim.win]++;
          b.events += sim.history.length;
          b.fights.push({ seed, win: sim.win, events: sim.history.length, dealt: per.map((s) => s?.totalDamageDealt ?? 0), ko: per.map((s) => s?.died ?? false) });
        }
      } catch (e) {
        b.error = `A fight failed to run: ${(e as Error).message}`;
        b.done = true;
      }
      if (b.fights.length >= n) b.done = true;
      setBatch({ ...b });
      if (!b.done) setTimeout(slice, 0);
      else token.current = null;
    };
    setBatch({ ...b });
    setTimeout(slice, 0);
  };
  const stop = () => {
    token.current = null;
    setBatch((b) => (b ? { ...b, done: true } : b));
  };

  const names = spec.brutes.map((b) => b.name || `Brute ${b.id}`);
  const n = batch?.fights.length ?? 0;
  const teamName = (t: 0 | 1) => spec.brutes.filter((b) => b.team === t).map((b) => b.name).join(", ") || `Team ${t}`;

  return (
    <section className="arena panel batch" aria-label="Batch simulator" hidden={hidden}>
      <div className="batch-controls">
        <label>
          Fights
          <input type="number" min={1} max={MAX_FIGHTS} value={count} disabled={running} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        {running ? (
          <button type="button" className="btn ghost" onClick={stop}>Stop</button>
        ) : (
          <button type="button" className="btn play" disabled={errors.length > 0} onClick={run}>Run {Math.min(MAX_FIGHTS, Math.max(1, Math.floor(count) || 1)).toLocaleString()} fights</button>
        )}
        <span className="muted">Each fight gets a random seed.</span>
      </div>
      {batch && (
        <progress className="batch-progress" max={batch.target} value={n} aria-label="Fights run">{n} of {batch.target}</progress>
      )}
      {errors.length > 0 && <p className="notice" role="alert">Fix the fight's problems (see the Fight tab) before running a batch.</p>}
      {stale && !running && <p className="notice">You've changed the teams since this batch ran. <button type="button" className="link" onClick={run}>Run again</button></p>}
      {batch?.error && <p className="notice" role="alert">{batch.error}</p>}

      {!batch ? (
        <p className="muted">Runs the two teams against each other many times and adds up who wins and how.</p>
      ) : (
        <>
          <p className="verdict-line batch-wins">
            <span className="team-0">{teamName(0)}: <b>{batch.wins[0]}</b> ({pct(batch.wins[0], n)})</span>
            <span className="team-1">{teamName(1)}: <b>{batch.wins[1]}</b> ({pct(batch.wins[1], n)})</span>
            {batch.wins[2] > 0 && <span>Draws: <b>{batch.wins[2]}</b> ({pct(batch.wins[2], n)})</span>}
            <span className="muted">{n.toLocaleString()} fights{running ? " so far" : batch.done && n < batch.target ? " (stopped)" : ""}, {n ? Math.round(batch.events / n) : 0} events on average</span>
          </p>
          <div className="arena-tabs" role="tablist" aria-label="Batch results">
            <button type="button" role="tab" aria-selected={view === "summary"} onClick={() => setView("summary")}>Summary</button>
            <button type="button" role="tab" aria-selected={view === "log"} onClick={() => setView("log")}>Fight log ({n.toLocaleString()})</button>
          </div>
          <div className="arena-view batch-view" role="tabpanel">
            {view === "summary" ? (
              <Summary names={names} teams={spec.brutes.map((b) => b.team)} sums={batch.sums} best={batch.best} n={n} />
            ) : (
              <FightList
                fights={batch.fights} names={names} teams={spec.brutes.map((b) => b.team)} filter={filter} setFilter={setFilter}
                shown={shown} more={() => setShown((s) => s + LOG_PAGE)} onOpen={onOpen} notify={notify} stale={stale}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** One row per statistic (the Statistics tab's rows); per brute, the average per fight and the total over the batch. */
function Summary({ names, teams, sums, best, n }: { names: string[]; teams: number[]; sums: Record<string, number>[]; best: number[]; n: number }) {
  if (!n) return <p className="muted">No fights yet.</p>;
  const avg = sums.map((s) => unflatten(s, n));
  const tot = sums.map((s) => unflatten(s, 1));
  return (
    <div className="stats-scroll">
      <table className="vstats batch-stats">
        <thead>
          <tr>
            <td />
            {names.map((name, i) => <th key={i} scope="colgroup" colSpan={2} className={`team-${teams[i]}`} title={name}>{name}</th>)}
          </tr>
          <tr className="batch-sub">
            <td />
            {names.map((_, i) => [<th key={`a${i}`} scope="col">Avg</th>, <th key={`t${i}`} scope="col">Total</th>])}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Wins</th>
            {sums.map((s, i) => [<td key={`a${i}`}>{pct(s.won ?? 0, n)}</td>, <td key={`t${i}`}>{fmtTotal(s.won ?? 0)}</td>])}
          </tr>
        </tbody>
        {GROUPS.map(([group, rows]) => {
          const shown = rows.filter(([label, f]) => label === "Knocked out" || tot.some((s) => { const v = f(s); return v !== 0 && v !== "–"; }));
          return shown.length > 0 && (
            <tbody key={group}>
              <tr className="vstats-group"><th scope="rowgroup" colSpan={names.length * 2 + 1}>{group}</th></tr>
              {shown.map(([label, f]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {names.map((_, i) => {
                    // a yes/no row becomes "how often"; the best hit's total is the best of the batch, not a sum
                    if (label === "Knocked out") return [<td key={`a${i}`}>{pct(sums[i].died ?? 0, n)}</td>, <td key={`t${i}`}>{fmtTotal(sums[i].died ?? 0)}</td>];
                    if (label === "Best hit") return [<td key={`a${i}`}>{fmtAvg(f(avg[i]))}</td>, <td key={`t${i}`} title="The best single hit of the batch">{fmtTotal(best[i])}</td>];
                    if (label === "Accuracy") return [<td key={`a${i}`} colSpan={2}>{f(tot[i])}</td>];
                    return [<td key={`a${i}`}>{fmtAvg(f(avg[i]))}</td>, <td key={`t${i}`}>{fmtTotal(f(tot[i]))}</td>];
                  })}
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function FightList({ fights, names, teams, filter, setFilter, shown, more, onOpen, notify, stale }: {
  fights: BatchFight[]; names: string[]; teams: number[]; filter: "all" | 0 | 1 | "draw"; setFilter: (f: "all" | 0 | 1 | "draw") => void;
  shown: number; more: () => void; onOpen: (seed: number) => void; notify: (m: string) => void; stale: boolean;
}) {
  const rows = fights.map((f, i) => [f, i + 1] as const).filter(([f]) => filter === "all" || (filter === "draw" ? f.win === null : f.win === filter));
  const copy = () =>
    navigator.clipboard
      .writeText(rows.map(([f, i]) => `${i}\t${f.seed}\t${f.win === null ? "draw" : `team ${f.win}`}\t${f.events}`).join("\n"))
      .then(() => notify("Seeds copied."), () => notify("Couldn't reach the clipboard."));
  return (
    <div className="batch-log">
      <div className="log-head">
        <label>
          Show
          <select value={String(filter)} onChange={(e) => setFilter(e.target.value === "all" || e.target.value === "draw" ? e.target.value : (Number(e.target.value) as 0 | 1))}>
            <option value="all">All fights</option>
            <option value="0">Team 0 wins</option>
            <option value="1">Team 1 wins</option>
            <option value="draw">Draws</option>
          </select>
        </label>
        <button type="button" className="btn small ghost" onClick={copy}>Copy seeds</button>
      </div>
      {stale && <p className="hint">The teams have changed: opening a seed now plays it with the new teams.</p>}
      <div className="stats-scroll">
        <table className="vstats batch-fights">
          <thead>
            <tr>
              <th scope="col">#</th><th scope="col">Seed</th><th scope="col">Winner</th><th scope="col">Events</th>
              {names.map((name, i) => <th key={i} scope="col" className={`team-${teams[i]}`} title={`Damage dealt by ${name}`}>{name}</th>)}
              <td />
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map(([f, i]) => (
              <tr key={i}>
                <td className="muted">{i}</td>
                <td><code>{f.seed}</code></td>
                <td className={f.win === null ? undefined : `team-${f.win}`}>{f.win === null ? "Draw" : `Team ${f.win}`}</td>
                <td>{f.events}</td>
                {f.dealt.map((d, j) => <td key={j}>{d}{f.ko[j] && <span className="muted" title="Knocked out"> KO</span>}</td>)}
                <td><button type="button" className="btn small ghost" onClick={() => onOpen(f.seed)}>Open</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && <button type="button" className="btn small ghost" onClick={more}>Show {Math.min(LOG_PAGE, rows.length - shown)} more of {rows.length - shown}</button>}
    </div>
  );
}
