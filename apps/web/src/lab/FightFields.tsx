// The fight-wide settings (seed, arena, language, theme). The desktop toolbar and the mobile settings sheet both show these.
import { arenaRank, INVENTORY_LANGS, randomSeed, rankArena } from "@mybrute/engine";
import { CommitInput, parseIntStrict } from "../ui/CommitInput";
import { THEMES, type Lab, type Theme } from "./useLab";

/** Arena ids offered in the Arena dropdown: client.swf's own 0-2, then one per rank (12 ranks). */
const ARENA_IDS = [0, 1, 2, ...Array.from({ length: 12 }, (_, r) => rankArena(r))];
const arenaLabel = (id: number) => (arenaRank(id) === null ? String(id) : `${id} (rank ${arenaRank(id)})`);

export function FightFields({ lab }: { lab: Lab }) {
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
      <label>
        Language
        <select value={spec.lang} onChange={(e) => dispatch({ type: "setFight", patch: { lang: e.target.value } })}>
          {[...new Set([spec.lang, ...INVENTORY_LANGS])].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <label>
        Theme
        <select value={theme} onChange={(e) => pickTheme(e.target.value as Theme)}>
          {THEMES.map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </label>
    </>
  );
}
