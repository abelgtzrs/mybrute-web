import { Link, useSearchParams } from "react-router-dom";
import { api, type Rankings } from "../api";
import { useApi } from "../useApi";
import { RankIcon } from "./Rank";
import { roman } from "./roman";

const parisTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const optional = (v: string | null) => (v === null ? undefined : Number(v));

/** Places moved since the last rebuild: up, down, unchanged, or new to this list. */
function Moved({ moved }: { moved: number | null }) {
  if (moved === null) return <span className="moved new">new</span>;
  if (moved === 0) return <span className="moved muted" aria-label="no change">–</span>;
  return moved > 0
    ? <span className="moved up" aria-label={`up ${moved}`}>▲{moved}</span>
    : <span className="moved down" aria-label={`down ${-moved}`}>▼{-moved}</span>;
}

/** Every rank's leaderboard, one at a time. Opens on the viewer's best rank and the page holding their brute. */
export function RankingsPage() {
  const [params, setParams] = useSearchParams();
  const rank = optional(params.get("rank"));
  const page = optional(params.get("page"));
  const { data, error } = useApi(() => api.rankings(rank, page), [rank, page]);
  const go = (next: { rank: number; page?: number }) =>
    setParams(next.page === undefined ? { rank: String(next.rank) } : { rank: String(next.rank), page: String(next.page) });

  return (
    <div className="page rankings">
      <header className="page-head">
        <div>
          <h1>Rankings</h1>
          <span className="muted">{updated(data)}</span>
        </div>
      </header>
      {error && <p className="page-status error" role="alert">{error.message}</p>}
      {data && (
        <>
          <nav className="rank-strip" aria-label="Ranks">
            {data.ranks.map((r) => (
              <button key={r.rank} type="button" className={"rank-tab" + (r.rank === data.rank.rank ? " active" : "")} title={r.name}
                aria-label={`${r.name}, ${r.brutes} ${r.brutes === 1 ? "brute" : "brutes"}`}
                aria-current={r.rank === data.rank.rank ? "page" : undefined} onClick={() => go({ rank: r.rank })}>
                <RankIcon rank={r} />
              </button>
            ))}
          </nav>
          <section className="panel">
            <h2><RankIcon rank={data.rank} /> {data.rank.name}</h2>
            {data.entries.length === 0 ? <p className="muted">No brutes in this rank yet.</p> : (
              <table className="rankings-table">
                <thead>
                  <tr><th className="num narrow">#</th><th className="narrow"><span className="sr-only">Moved</span></th><th>Brute</th><th className="num narrow">Level</th>
                    <th className="narrow">{data.rank.titlesNeeded === null ? "Tier" : "Division"}</th></tr>
                </thead>
                <tbody>
                  {data.entries.map((e) => (
                    <tr key={e.bruteId} className={e.bruteId === data.highlight ? "highlight" : e.mine ? "mine" : undefined}>
                      <td className="num">{e.place}</td>
                      <td><Moved moved={e.moved} /></td>
                      <td><Link to={e.mine ? `/brutes/${e.bruteId}` : `/profiles/${e.bruteId}`}>{e.name}</Link>{e.mine && <span className="badge">Yours</span>}</td>
                      <td className="num">{e.level}</td>
                      <td>{e.tier === null ? roman(e.division + 1) : `Tier ${e.tier}, ${roman(e.division + 1)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {data.pages > 1 && (
              <div className="row pager">
                <button type="button" className="btn small ghost" disabled={data.page <= 1} onClick={() => go({ rank: data.rank.rank, page: data.page - 1 })}>Higher</button>
                <span className="muted">Page {data.page} of {data.pages}</span>
                <button type="button" className="btn small ghost" disabled={data.page >= data.pages} onClick={() => go({ rank: data.rank.rank, page: data.page + 1 })}>Lower</button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function updated(data: Rankings | null) {
  if (!data) return "Loading…";
  const when = data.rebuiltAt ? `Last updated ${parisTime.format(new Date(data.rebuiltAt))}` : "Not built yet";
  return `${when}. Lists update at ${data.rebuildTimes.join(" and ")}, Paris time. Players inactive for 30 days are hidden.`;
}
