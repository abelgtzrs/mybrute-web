// The fight-wide settings (seed, arena, theme; the language is the site's, picked next to the username). The desktop toolbar and the mobile settings sheet both show these.
import { arenaRank, randomSeed, rankArena } from "@mybrute/engine";
import { CommitInput, parseIntStrict } from "../ui/CommitInput";
import { THEMES, type Lab, type Theme } from "./useLab";

/** Arena ids offered in the Arena dropdown: client.swf's own 0-2, then one per rank (12 ranks). */
const ARENA_IDS = [0, 1, 2, ...Array.from({ length: 12 }, (_, r) => rankArena(r))];
const arenaLabel = (id: number) => (arenaRank(id) === null ? String(id) : `${id} (rank ${arenaRank(id)})`);

/** `theme={false}` leaves the theme out (the phone Lab puts it in its menu: see ThemeField). */
export function FightFields({ lab, theme: withTheme = true }: { lab: Lab; theme?: boolean }) {
  const { spec, dispatch, theme, pickTheme } = lab;
  return (
    <>
      <label>
        Seed
        <span className="input-with-btn">
          <CommitInput
            value={spec.seed}
            inputMode="numeric"
            onCommit={(t) => {
              const v = parseIntStrict(t);
              if (v === null) return "The seed is a whole number.";
              dispatch({ type: "setFight", patch: { seed: v } });
            }}
          />
          <button type="button" className="btn small ghost" onClick={() => dispatch({ type: "setFight", patch: { seed: randomSeed() } })}>
            Reroll
          </button>
        </span>
      </label>
      <label>
        Arena
        <select value={spec.arena} onChange={(e) => dispatch({ type: "setFight", patch: { arena: Number(e.target.value) } })}>
          {/* a loaded id outside this list is kept in it */}
          {[...new Set([spec.arena, ...ARENA_IDS])].sort((a, b) => a - b).map((id) => (
            <option key={id} value={id}>{arenaLabel(id)}</option>
          ))}
        </select>
      </label>
      {withTheme && <ThemeField theme={theme} pickTheme={pickTheme} />}
    </>
  );
}

export function ThemeField({ theme, pickTheme, className }: Pick<Lab, "theme" | "pickTheme"> & { className?: string }) {
  return (
    <label className={className}>
      Theme
      <select value={theme} onChange={(e) => pickTheme(e.target.value as Theme)}>
        {THEMES.map(([k, label]) => (
          <option key={k} value={k}>{label}</option>
        ))}
      </select>
    </label>
  );
}
