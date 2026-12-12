import { Link } from "react-router-dom";
import type { FightListItem, FightResult } from "../api";

const LABEL: Record<FightResult, string> = { win: "Victory", loss: "Defeat", draw: "Draw" };

export function ResultBadge({ result }: { result: FightResult }) {
  return <span className={`result-badge ${result}`}>{LABEL[result]}</span>;
}

const KIND = { boss: "Boss", challenge: "Challenge", training: "", tournament: "Tournament" } as const;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** `watch` changes where the Watch link goes (the admin pages play fights from their own address); null hides it. */
export function FightRow({ f, watch = `/fights/${f.id}` }: { f: FightListItem; watch?: string | null }) {
  return (
    <li className="fight-row">
      <ResultBadge result={f.result} />
      <span className="fight-row-main">
        <span>
          {f.defence ? "Defended against" : "vs"} <strong>{f.opponent.name}</strong> <span className="muted">(level {f.opponent.level})</span>
          {f.kind && KIND[f.kind] && <span className="badge">{KIND[f.kind]}</span>}
        </span>
        <span className="muted small">{when(f.createdAt)}, {f.kind === "challenge" || f.defence ? "no XP" : `+${f.xpAwarded} XP`}, dealt {f.damageDealt}, took {f.damageReceived}</span>
      </span>
      {watch && <Link to={watch} className="btn small ghost">Watch</Link>}
    </li>
  );
}
