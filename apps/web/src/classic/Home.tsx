import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type FeedEntry } from "../api";
import { useApi } from "../useApi";
import { monthName, NAMES } from "./HallOfFame";
import { Roster } from "./MyBrutes";
import { roman } from "./roman";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
const board = (b: unknown) => NAMES[String(b)] ?? String(b);
const RESULT: Record<string, string> = { win: "won", loss: "lost", draw: "drew" };

/** One feed line, in words. Names are as they were when it happened. */
function FeedLine({ e }: { e: FeedEntry }) {
  const d = e.data;
  const brute = e.bruteId ? <Link to={`/profiles/${e.bruteId}`}>{d.brute}</Link> : <strong>{d.brute}</strong>;
  switch (e.kind) {
    case "challenge_received":
      return <>{d.attacker} challenged {brute}, and {brute} {RESULT[String(d.result)]}. <Link to={`/fights/${d.fightId}`}>Watch</Link></>;
    case "rank_up": return <>{brute} reached {d.rank}.</>;
    case "division": return <>{brute} won a division: now {d.rank} {roman(Number(d.division))}.</>;
    case "legend_tier": return <>{brute} reached legend tier {d.tier}.</>;
    case "boss_win": return <>{brute} beat its boss, {d.boss} (level {d.level}). <Link to={`/fights/${d.fightId}`}>Watch</Link></>;
    case "new_slot": return <>A new brute slot: you can now have {d.slots} brutes. <Link to="/brutes/new">Create a brute</Link></>;
    case "monthly_placement": return <>{brute} placed {d.place === 1 ? "first" : `#${d.place}`} in {board(d.board)} for {monthName(String(d.month))}.</>;
    case "monthly_winner": return <>{brute} won {board(d.board)} for {monthName(String(d.month))}.</>;
    case "hall_of_fame_leader": return <>{brute} now leads the Hall of Fame for {board(d.board)}.</>;
  }
}

/** Mine (with an unread count) and Everyone. Opening Mine marks it read; entries stay a week. */
function Feed({ unread }: { unread: number }) {
  const [tab, setTab] = useState<"mine" | "everyone">("mine");
  const { data, error } = useApi(() => api.feed(tab), [tab]);
  return (
    <section className="panel home-feed" aria-labelledby="feed-title">
      <div className="section-head">
        <h2 id="feed-title">News feed</h2>
        <div className="feed-tabs" role="tablist" aria-label="Feed">
          <button type="button" role="tab" aria-selected={tab === "mine"} aria-pressed={tab === "mine"} onClick={() => setTab("mine")}>
            Mine{unread > 0 && tab !== "mine" && <span className="nav-badge" aria-label={`${unread} unread`}>{unread}</span>}
          </button>
          <button type="button" role="tab" aria-selected={tab === "everyone"} aria-pressed={tab === "everyone"} onClick={() => setTab("everyone")}>Everyone</button>
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error.message}</p>}
      {data && (data.entries.length === 0
        ? <p className="muted">{tab === "mine" ? "Nothing new for your brutes this week." : "Nothing new this week."}</p>
        : (
          <ul className="feed-list">
            {data.entries.map((e) => (
              <li key={e.id} className={e.unread ? "unread" : undefined}>
                <span className="feed-when muted small">{when(e.at)}</span>
                <span><FeedLine e={e} /></span>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

/** The latest news post as one line; it opens in place, with a link to older posts. */
function NewsLine({ post, posts }: { post: NonNullable<Awaited<ReturnType<typeof api.home>>["news"]>; posts: number }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(post.unread);
  const toggle = () => {
    setOpen(!open);
    if (unread) { setUnread(false); void api.newsSeen(); }
  };
  return (
    <section className={"news-line" + (open ? " open" : "")} aria-label="News">
      <button type="button" className="news-toggle" aria-expanded={open} onClick={toggle}>
        {unread && <span className="badge gold">New</span>} <strong>{post.title}</strong>
        <span className="muted small"> · {new Date(post.at).toLocaleDateString()}</span>
      </button>
      {open && <p className="news-body">{post.body}</p>}
      {posts > 1 && <Link to="/news" className="small">Older posts</Link>}
    </section>
  );
}

/** The signed-in home page: news, the player's brutes, then the feed. */
export function HomePage() {
  const home = useApi(() => api.home(), []);
  const brutes = useApi(() => api.brutes(), []);
  const h = home.data;
  const list = brutes.data?.brutes ?? [];
  return (
    <div className="page home-page">
      {h?.news && <NewsLine post={h.news} posts={h.newsPosts} />}
      <section className="home-brutes" aria-labelledby="home-brutes-title">
        <div className="section-head">
          <h2 id="home-brutes-title">Your brutes</h2>
          {brutes.data && (
            <span className="muted small">
              {list.length} of {brutes.data.maxBrutes} slots used.{" "}
              {list.length < brutes.data.maxBrutes && <Link to="/brutes/new">Create a brute</Link>}
            </span>
          )}
        </div>
        {(home.error || brutes.error) && <p className="page-status error" role="alert">{(home.error ?? brutes.error)!.message}</p>}
        {brutes.data && list.length === 0 && <p className="muted">No brutes yet. <Link to="/brutes/new">Create your first</Link>.</p>}
        {list.length > 0 && <Roster brutes={list} />}
      </section>
      {h && <Feed unread={h.feedUnread} />}
    </div>
  );
}
