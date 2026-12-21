import type { RankInfo } from "../api";

/** The rank's icon: the path comes from the server's classic.toml (original icons are in /public/ranks). */
export function RankIcon({ rank }: { rank: Pick<RankInfo, "icon" | "name"> }) {
  return <img className="rank-icon" src={`/${rank.icon}`} alt={rank.name} title={rank.name} width={20} height={20} />;
}

/** Marks brutes made by an admin. */
export function AdminBruteLabel() {
  return <span className="badge gold">Admin brute</span>;
}
