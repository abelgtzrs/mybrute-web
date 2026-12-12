import { Link, useSearchParams } from "react-router-dom";
import { api, type HofEntry } from "../api";
import { useApi } from "../useApi";

const GROUPS: Record<string, string> = {
  progress: "Progress", attributes: "Attributes", single: "Single fight", career: "Career totals", fighting: "Fighting", tower: "Tower",
};
export const NAMES: Record<string, string> = {
  rank: "Rank", level: "Level", legend_tier: "Legend tier", titles: "Titles", bosses_beaten: "Bosses beaten",
  hp: "HP", strength: "Strength", agility: "Agility", speed: "Speed",
  hardest_hit: "Hardest hit", most_damage_one_fight: "Most damage in one fight",
  damage_dealt: "Damage dealt", damage_taken: "Damage taken", dodges: "Dodges", blocks: "Blocks", disarms: "Disarms",
  weapons_thrown: "Weapons thrown", pets_killed: "Enemy pets killed", life_restored: "Life restored",
  wins: "Wins", win_rate: "Win rate (100+ fights)", best_win_streak: "Best win streak", challenges_won: "Challenges won",
  highest_floor: "Highest tower floor", tower_medals: "Tower medals",
};
const parisTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** "2027-01" → "January 2027" */
export const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
/** A board's value as shown; the rank board shows rank names, not numbers. */
const value = (board: string, v: number, rankNames: string[]) =>
  board === "win_rate" ? `${v}%` : board === "highest_floor" ? `Level ${v}` : board === "rank" ? rankNames[v] ?? String(v) : v.toLocaleString("en-GB");
const place = (e: HofEntry) => (e.tied ? `=${e.place}` : String(e.place));
const updated = (at: string | null) => `${at ? `Last updated ${parisTime.format(new Date(at))}` : "Not built yet"}. Boards update at 00:00 and 12:00, Paris time.`;

function Name({ e }: { e: HofEntry }) {
  return <Link to={e.mine ? `/brutes/${e.bruteId}` : `/profiles/${e.bruteId}`}>{e.name}</Link>;
}

/**
 * Every board's top 10, grouped. Wins, bosses beaten and challenges won also have a tab per month; a month stays
 * archived under its name once it's over. With ?board= the page shows that whole list instead.
 */
export function HallOfFamePage() {
  const [params, setParams] = useSearchParams();
  const board = params.get("board");
  const month = params.get("month") ?? undefined;
  if (board) return <BoardList board={board} month={month} page={Number(params.get("page") ?? 1)} />;
  return <Overview month={month} setMonth={(m) => setParams(m ? { month: m } : {})} />;
}

function Overview({ month, setMonth }: { month?: string; setMonth: (m?: string) => void }) {
  const { data, error } = useApi(() => api.hallOfFame(month), [month]);
  const groups = [...new Set(data?.boards.map((b) => b.group))];
  return (
    <div className="page hall-of-fame">
      <header className="page-head">
        <div>
          <h1>Hall of Fame</h1>
          <span className="muted">{data ? updated(data.rebuiltAt) : ""}</span>
        </div>
      </header>
      {error && <p className="page-status error" role="alert">{error.message}</p>}
      {data && groups.map((g) => (
        <section key={g} className="hof-group" aria-labelledby={`hof-${g}`}>
          <h2 id={`hof-${g}`}>{GROUPS[g] ?? g}</h2>
          <div className="hof-grid">
            {data.boards.filter((b) => b.group === g).map((b) => (
              <article key={b.board} className="panel hof-board">
                <h3>{NAMES[b.board] ?? b.board}</h3>
                {b.monthly && (
                  <select aria-label={`${NAMES[b.board]}: period`} value={month ?? ""} onChange={(e) => setMonth(e.target.value || undefined)}>
                    <option value="">All time</option>
                    {data.months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
                  </select>
                )}
                {b.entries.length === 0 ? <p className="muted small">No one yet.</p> : (
                  <ol className="hof-list">
                    {b.entries.map((e) => (
                      <li key={e.bruteId} className={e.mine ? "mine" : undefined}>
                        <span className="hof-place">{place(e)}</span> <Name e={e} /> <span className="muted small">lv {e.level}</span>
                        <span className="hof-value">{value(b.board, e.value, data.rankNames)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {b.moreTied > 0 && <p className="muted small">+{b.moreTied} more tied</p>}
                {b.mine && !b.entries.some((e) => e.mine) && (
                  <p className="small hof-you">You: {place(b.mine)} <Name e={b.mine} />, {value(b.board, b.mine.value, data.rankNames)}</p>
                )}
                {b.total > b.entries.length && (
                  <Link className="small" to={`/hall-of-fame?${new URLSearchParams({ board: b.board, ...(b.monthly && month ? { month } : {}) })}`}>See all {b.total}</Link>
                )}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function BoardList({ board, month, page }: { board: string; month?: string; page: number }) {
  const { data, error } = useApi(() => api.hofList(board, month, page), [board, month, page]);
  const link = (p: number) => `/hall-of-fame?${new URLSearchParams({ board, ...(month ? { month } : {}), page: String(p) })}`;
  return (
    <div className="page hall-of-fame">
      <header className="page-head">
        <div>
          <h1>{NAMES[board] ?? board}{month ? `, ${monthName(month)}` : ""}</h1>
          <span className="muted">{data ? updated(data.rebuiltAt) : ""}</span>
        </div>
        <Link to={month ? `/hall-of-fame?month=${month}` : "/hall-of-fame"} className="btn ghost light">All boards</Link>
      </header>
      {error && <p className="page-status error" role="alert">{error.message}</p>}
      {data && (
        <section className="panel">
          {data.mine && <p className="small hof-you">You: {place(data.mine)} <Name e={data.mine} />, {value(board, data.mine.value, data.rankNames)}</p>}
          {data.entries.length === 0 ? <p className="muted">No one yet.</p> : (
            <table className="rankings-table">
              <thead><tr><th className="num narrow">#</th><th>Brute</th><th className="num narrow">Level</th><th className="num narrow">{NAMES[board]}</th></tr></thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.bruteId} className={e.mine ? "mine" : undefined}>
                    <td className="num">{place(e)}</td><td><Name e={e} /></td><td className="num">{e.level}</td><td className="num">{value(board, e.value, data.rankNames)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.pages > 1 && (
            <nav className="row" aria-label="Pages">
              {page > 1 && <Link to={link(page - 1)} className="btn ghost">Higher</Link>}
              <span className="muted small">Page {page} of {data.pages}</span>
              {page < data.pages && <Link to={link(page + 1)} className="btn ghost">Lower</Link>}
            </nav>
          )}
        </section>
      )}
    </div>
  );
}
