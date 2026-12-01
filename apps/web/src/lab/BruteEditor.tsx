import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import {
  bitsToB64,
  bitsToHex,
  destiny,
  nearestIdWithStance,
  displayLevel,
  hexToChoices,
  isValidSeedId,
  levelUpsFor,
  MAX_LAB_LEVEL,
  randomChoices,
  randomLabId,
  BONUSES,
  bonusKey,
  isAvoided,
  type BonusKind,
  type Choice,
  type Description,
  type SpecBrute,
  WEAPON_IDS,
} from "@mybrute/engine";
import { MiniPortrait, Portrait } from "../swf/Portrait";
import { BruteSizeControl } from "../ui/BruteSize";
import {
  InventoryPanel,
  useInventorySettings,
} from "../ui/InventoryPanel";
import { LookEditor } from "./LookEditor";
import { CommitInput, parseIntStrict } from "../ui/CommitInput";
import { useNames } from "../ui/language";
import { exportBrute } from "./bruteCode";

export const STANCES: [number | null, string][] = [
  [null, "Normal stance"],
  [0, "Stance 0"],
  [1, "Stance 1"],
];

/** Where the editor can save a brute: back where it came from, the bench, a team, or a team's support slot. */
export type SaveTarget =
  | "origin"
  | "bench"
  | "team:0"
  | "team:1"
  | "support:0"
  | "support:1";

interface Props {
  brute: SpecBrute;
  original: SpecBrute | undefined;
  desc: Description | null;
  lang: string;
  /** what is being edited, when it isn't a brute in the fight (e.g. "Bench: Axe tank") */
  source?: string;
  /** ids the brute must not take */
  takenIds: number[];
  update: (patch: Partial<SpecBrute>) => void;
  onReset: () => void;
  /** fight brutes only: switching teams; teamCount is how many brutes share its team */
  teamCount?: number;
  /** fight brutes: remove from the fight; drafts: close the editor */
  onRemove?: () => void;
  onClose?: () => void;
  saveTargets: [SaveTarget, string][];
  onSaveTo: (target: SaveTarget, b: SpecBrute) => void;
}

export function BruteEditor({
  brute,
  original,
  desc,
  lang,
  source,
  takenIds,
  update,
  onReset,
  teamCount,
  onRemove,
  onClose,
  saveTargets,
  onSaveTo,
}: Props) {
  const [target, setTarget] = useState<SaveTarget>(saveTargets[0][0]);
  const [showLook, setShowLook] = useState(false);
  const [stanceError, setStanceError] = useState("");
  const [copied, setCopied] = useState("");
  // how the editor shows the brute: facing left or right, as the full portrait (perso.swf) or the fight sprite (mini_perso.swf)
  const [view, setView] = useState(readView);
  const changeView = (patch: Partial<typeof view>) => {
    const next = { ...view, ...patch };
    setView(next);
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(next)); } catch { /* still applies for this visit */ }
  };
  const { stance } = destiny(brute.id);
  // the inventory's language is the fight's (= the site's); "owned only" stays off
  const inventory = { ...useInventorySettings(lang), lang };

  return (
    <>
      {/* the brute itself: details on the left, the original inventory on the right, half each */}
      <section
        className="editor-card panel"
        aria-label={`${brute.name}: details and inventory`}
      >
        <div className="editor-info">
          {source && <p className="editor-source">{source}</p>}
          <div className="editor-head">
            <div className="editor-look">
              {view.mini ? (
                // idle uses the brute's own stance (normal1, normal2...), as the fight client does
                <MiniPortrait
                  key={`${brute.gfx}-${view.anim}-${stance ?? ""}-${view.brute}-${view.loop}-${view.speed}-${view.weapon}-${view.shield}`}
                  gfx={brute.gfx}
                  name={brute.name}
                  flip={view.flip}
                  anim={view.anim === "normal" && stance != null ? `normal${stance}` : view.anim}
                  brute={view.brute}
                  loop={view.loop}
                  speed={view.speed}
                  weapon={view.weapon}
                  shield={view.shield}
                  className="editor-portrait"
                />
              ) : (
                <Portrait gfx={brute.gfx} name={brute.name} flip={view.flip} lazy={false} className="editor-portrait" />
              )}
              <ViewOptions view={view} onChange={changeView} />
            </div>
            <div className="editor-fields">
              <label className="name-field">
                <span className="sr-only">Name</span>
                <CommitInput
                  value={brute.name}
                  className="name-input"
                  maxLength={40}
                  onCommit={(t) => {
                    if (!t) return "A brute needs a name.";
                    update({ name: t });
                  }}
                />
              </label>
              <div className="editor-line id-row">
                <label className="level-field">
                  Level
                  <CommitInput
                    value={displayLevel(brute.levelUps)}
                    inputMode="numeric"
                    onCommit={(t) => {
                      const v = parseIntStrict(t);
                      if (v === null || v < 1 || v > MAX_LAB_LEVEL)
                        return `Level is 1 to ${MAX_LAB_LEVEL}.`;
                      update({ levelUps: levelUpsFor(v) });
                    }}
                  />
                </label>
                <label className="id-field">
                  Id
                  <span className="input-with-btn">
                    <CommitInput
                      value={brute.id}
                      inputMode="numeric"
                      onCommit={(t) => {
                        const v = parseIntStrict(t);
                        if (!isValidSeedId(v))
                          return "Id is a whole number from 1 to 2147483647.";
                        if (takenIds.includes(v))
                          return `Id ${v} is already in this fight.`;
                        update({ id: v });
                      }}
                    />
                    <button
                      type="button"
                      className="btn small ghost"
                      title="Pick a random id"
                      onClick={() => update({ id: randomLabId(takenIds) })}
                    >
                      Random
                    </button>
                    <FindIdButton
                      brute={brute}
                      takenIds={takenIds}
                      onPick={(id) => update({ id })}
                    />
                  </span>
                </label>
                {/* team, brute actions, where to keep it and the inventory options, on the id row (wraps when narrow) */}
                <span className="editor-actions">
                  {teamCount !== undefined && (
                    <fieldset className="team-switch">
                      <legend className="sr-only">Team</legend>
                      <span className="action-tag" aria-hidden="true">Team</span>
                      {([0, 1] as const).map((t) => (
                        <label key={t} className={`seg team-${t}`} title={`Team ${t}`}>
                          <input
                            type="radio"
                            name="editor-team"
                            checked={brute.team === t}
                            disabled={brute.team !== t && teamCount < 2}
                            onChange={() => update({ team: t })}
                          />
                          {t}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <span className="action-end">
                    <button type="button" className="btn small ghost" disabled={!original} onClick={onReset}>
                      Reset
                    </button>
                    {onRemove && (
                      <button
                        type="button"
                        className="btn small danger"
                        disabled={teamCount !== undefined && teamCount < 2}
                        title={teamCount !== undefined && teamCount < 2 ? "Each team needs at least one brute." : undefined}
                        onClick={onRemove}
                      >
                        Remove
                      </button>
                    )}
                    {onClose && (
                      <button type="button" className="btn small ghost" onClick={onClose}>
                        Close
                      </button>
                    )}
                  </span>
                  {/* select and Save read as one control: pick a list, save to it */}
                  <span className="joined">
                    <label>
                      <span className="sr-only">Save to</span>
                      <select value={target} onChange={(e) => setTarget(e.target.value as SaveTarget)}>
                        {saveTargets.map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="button" className="btn small" onClick={() => onSaveTo(target, brute)}>
                      Save
                    </button>
                  </span>
                  <button
                    type="button"
                    className="btn small ghost"
                    title="Copy this brute as a text code you can import on the Bench"
                    onClick={() =>
                      navigator.clipboard.writeText(exportBrute(brute)).then(
                        () => setCopied("Copied"),
                        () => setCopied("Clipboard unavailable"),
                      ).then(() => setTimeout(() => setCopied(""), 1500))
                    }
                  >
                    {copied || "Export code"}
                  </button>
                  <span className="sr-only" role="status">{copied}</span>
                </span>
              </div>
              <div className="editor-line extra-toggles">
                <label
                  className="stance-field"
                  title="Rolled from the id (about 1 brute in 1000 has a special idle pose). Picking one moves the brute to the nearest id with it, which changes its stats and rewards."
                >
                  <span className="sr-only">Stance</span>
                  <select
                    value={stance ?? ""}
                    onChange={(e) => {
                      const want =
                        e.target.value === "" ? null : Number(e.target.value);
                      const id = nearestIdWithStance(brute.id, want, takenIds);
                      if (id === null)
                        setStanceError("No free id with that stance nearby.");
                      else {
                        setStanceError("");
                        update({ id });
                      }
                    }}
                  >
                    {STANCES.map(([v, label]) => (
                      <option key={label} value={v ?? ""}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn small ghost"
                  aria-haspopup="dialog"
                  onClick={() => setShowLook(true)}
                >
                  Appearance
                </button>
                <BitsTip brute={brute} update={update} />
              </div>
              {stanceError && (
                <p className="field-error" role="alert">
                  {stanceError}
                </p>
              )}
            </div>
          </div>
          {/* outside the toolbar row above, whose compact control styles would otherwise reach into the dialog */}
          <AppearanceDialog brute={brute} update={update} open={showLook} onClose={() => setShowLook(false)} />
          {desc && <BruteSummary desc={desc} id={brute.id} />}
        </div>
        <InventoryPanel brute={brute} settings={inventory} />
      </section>
    </>
  );
}

const VIEW_KEY = "mybrute.lab.editorView";
type EditorView = { flip: boolean; mini: boolean; anim: string; brute: boolean; loop: boolean; speed: number; weapon: string; shield: boolean };
const SPEEDS = [0.25, 0.5, 1, 2];
/** mini_perso.swf's labels, as the fight client plays them (Fighter.playAnim). Some draw a weapon move with empty hands.
 *  Only labels a brute's body has: a missing one makes the clip run through every frame (and every look).
 *  Left out: "shout" (commented out in st/Escape.hx), "grabbed" (no brute frame), plain "hurt" (the client adds 1-3). */
const MINI_ANIMS: [string, string][] = [
  ["normal", "Idle"], ["train", "Train (loop)"], ["run", "Run"], ["jump", "Jump"], ["land", "Land"], ["win", "Win"],
  ["hurt1", "Hurt (light)"], ["hurt2", "Hurt"], ["hurt3", "Hurt (heavy)"], ["death", "Death"], ["parry", "Parry"], ["fist", "Punch"],
  ["slash", "Slash"], ["estoc", "Thrust"], ["whip", "Whip"], ["prepareThrow", "Prepare throw"], ["throw", "Throw"],
  ["launch", "Launch"], ["grab", "Grab"], ["net", "Net"], ["steal", "Steal"],
  ["stolen", "Stolen"], ["trash", "Throw away"], ["eat", "Eat"], ["drink", "Drink"], ["show", "Show off"], ["brute", "Brute rage"],
];
function readView(): EditorView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}");
    return {
      flip: v.flip === true, mini: v.mini === true, anim: MINI_ANIMS.some(([k]) => k === v.anim) ? v.anim : "normal",
      brute: v.brute === true, loop: v.loop !== false, speed: SPEEDS.includes(v.speed) ? v.speed : 1,
      weapon: WEAPON_IDS.includes(v.weapon) ? v.weapon : "HANDS", shield: v.shield === true,
    };
  } catch {
    return { flip: false, mini: false, anim: "normal", brute: false, loop: true, speed: 1, weapon: "HANDS", shield: false };
  }
}

/** One button under the portrait; its popover holds how the brute is shown: facing, portrait or fight sprite, size, animation. */
function ViewOptions({ view, onChange }: { view: EditorView; onChange: (patch: Partial<EditorView>) => void }) {
  const [open, setOpen] = useState(false);
  const { name } = useNames();
  const box = useRef<HTMLDivElement>(null);
  // a click anywhere else closes it
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div className="view-pop" ref={box} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" className="btn small ghost" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        View
      </button>
      {open && (
        <section className="view-popover" role="dialog" aria-label="How the brute is shown">
          <label className="check">
            <input type="checkbox" checked={view.flip} onChange={(e) => onChange({ flip: e.target.checked })} /> Flip (face the other way)
          </label>
          <label className="check">
            <input type="checkbox" checked={view.mini} onChange={(e) => onChange({ mini: e.target.checked })} /> Fight sprite (mini_perso)
          </label>
          <label className={view.mini ? undefined : "muted"}>
            Animation
            <select value={view.anim} disabled={!view.mini} onChange={(e) => onChange({ anim: e.target.value })}>
              {MINI_ANIMS.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          <div className={"view-play" + (view.mini ? "" : " muted")}>
            <label className="check" title="Off: the animation stops on its last frame">
              <input type="checkbox" checked={view.loop} disabled={!view.mini} onChange={(e) => onChange({ loop: e.target.checked })} /> Loop
            </label>
            <label>
              Speed
              <select value={view.speed} disabled={!view.mini} onChange={(e) => onChange({ speed: Number(e.target.value) })}>
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>{s}×</option>
                ))}
              </select>
            </label>
          </div>
          {/* what the sprite holds: drawn by mini_perso itself, as the fight client sets it (Fighter.setWeapon, initSkin) */}
          <label className={view.mini ? undefined : "muted"}>
            Weapon
            <select value={view.weapon} disabled={!view.mini} onChange={(e) => onChange({ weapon: e.target.value })}>
              {WEAPON_IDS.map((w) => (
                <option key={w} value={w}>{name("Weapons", w)}</option>
              ))}
            </select>
          </label>
          <label className={"check" + (view.mini ? "" : " muted")}>
            <input type="checkbox" checked={view.shield} disabled={!view.mini} onChange={(e) => onChange({ shield: e.target.checked })} /> Shield
          </label>
          <label className={"check" + (view.mini ? "" : " muted")} title="The red-to-blue shade the fight draws while Fierce Brute is active">
            <input type="checkbox" checked={view.brute} disabled={!view.mini} onChange={(e) => onChange({ brute: e.target.checked })} /> Fierce brute
          </label>
          <div className="view-size">
            <span>Size</span>
            <BruteSizeControl />
          </div>
        </section>
      )}
    </div>
  );
}

export function FindIdButton({
  brute,
  takenIds,
  onPick,
}: {
  brute: SpecBrute;
  takenIds: number[];
  onPick: (id: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState(String(brute.id));
  const [limit, setLimit] = useState("50000");
  const [stance, setStance] = useState("any");
  const [banned, setBanned] = useState<string[]>([]);
  const [results, setResults] = useState<number[]>([]);
  const [searched, setSearched] = useState(false);
  const open = () => {
    setStart(String(brute.id));
    setResults([]);
    setSearched(false);
    setBanned([]);
    dialog.current?.showModal();
  };
  const find = () => {
    const from = Math.max(1, Number(start) || 1);
    const count = Math.min(250000, Math.max(1, Number(limit) || 1));
    const found: number[] = [];
    const taken = new Set(takenIds);
    for (let id = from; id <= 2147483647 && id < from + count && found.length < 20; id++) {
      if (taken.has(id) || (stance !== "any" && String(destiny(id).stance) !== stance)) continue;
      const destinyBans = new Set(destiny(id).banned.map((b) => bonusKey(b.kind, b.id)));
      if (banned.some((key) => destinyBans.has(key))) continue;
      found.push(id);
    }
    setResults(found);
    setSearched(true);
  };
  return (
    <>
      <button type="button" className="btn small ghost" onClick={open}>Find ID</button>
      <dialog ref={dialog} className="dialog">
        <form method="dialog" className="dialog-body" onSubmit={(e) => e.preventDefault()}>
          <h2>Find an ID</h2>
          <p className="hint">Search nearby seed IDs using requirements. The current brute’s level and choices are used for reward checks.</p>
          <div className="form-grid">
            <label>Start ID<input value={start} inputMode="numeric" onChange={(e) => setStart(e.target.value)} /></label>
            <label>IDs to check<input value={limit} inputMode="numeric" onChange={(e) => setLimit(e.target.value)} /></label>
            <label>Stance<select value={stance} onChange={(e) => setStance(e.target.value)}><option value="any">Any stance</option><option value="">Normal stance</option><option value="0">Stance 0</option><option value="1">Stance 1</option></select></label>
          </div>
          <fieldset className="avoid-group">
            <legend>Weapons / skills that must not be banned</legend>
            <div className="row">
              {BONUSES.filter((b) => b.kind === "Weapons" || b.kind === "Permanent").map((b) => {
                const key = bonusKey(b.kind, b.id);
                const checked = banned.includes(key);
                return <button key={key} type="button" className="chip toggle" aria-pressed={checked} onClick={() => setBanned((current) => checked ? current.filter((x) => x !== key) : [...current, key])}>{b.kind === "Permanent" ? "Skill" : "Weapon"}: {b.id}</button>;
              })}
            </div>
            <p className="hint">Selected items must be available for the candidate ID.</p>
          </fieldset>
          <div className="row">
            <button type="button" className="btn" onClick={find}>Search</button>
            <button type="button" className="btn ghost" onClick={() => dialog.current?.close()}>Cancel</button>
          </div>
          {searched && <div><h3>{results.length ? "Matching IDs" : "No matches"}</h3>{results.length > 0 && <div className="row">{results.map((id) => <button key={id} type="button" className="btn small ghost" onClick={() => { onPick(id); dialog.current?.close(); }}>{id}</button>)}</div>}</div>}
        </form>
      </dialog>
    </>
  );
}

export function BruteSummary({ desc, id }: { desc: Description; id: number }) {
  const { name } = useNames();
  const f = desc.fin;
  // the category names match the engine's bonus kinds, so chips and level-up options share colours
  const groups: [string, BonusKind, string[]][] = [
    ["Weapons", "Weapons", f.weapons],
    ["Supers", "Super", f.supers],
    ["Pets", "Followers", f.followers],
    ["Skills", "Permanent", f.perms],
    ["Talents", "Talent", f.talents],
  ];
  const { banned } = destiny(id);
  // the first level-up that picked each bonus; anything never picked came with the brute at level 1
  const gotAt = new Map<string, number>();
  desc.levels.forEach((lv, i) => {
    const o = lv.opts[lv.bit];
    if (o.t === "b" && !gotAt.has(bonusKey(o.kind, o.id)))
      gotAt.set(bonusKey(o.kind, o.id), i + 2);
  });
  return (
    <div className="summary">
      <dl className="stat-row">
        <div>
          <dt>HP</dt>
          <dd>{f.life}</dd>
        </div>
        <div>
          <dt><abbr title="Strength">STR</abbr></dt>
          <dd>{f.force}</dd>
        </div>
        <div>
          <dt><abbr title="Agility">AGI</abbr></dt>
          <dd>{f.agility}</dd>
        </div>
        <div>
          <dt><abbr title="Speed">SPD</abbr></dt>
          <dd>{f.speed}</dd>
        </div>
      </dl>
      <dl
        className="kit kit-scroll"
        aria-label="Weapons, supers, pets, skills and talents"
      >
        {groups
          .filter(([, , items]) => items.length)
          .map(([label, kind, items]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {items.map((x) => (
                  <span
                    key={x}
                    className={`chip kind-${kind}`}
                    title={`Obtained at level ${gotAt.get(bonusKey(kind, x)) ?? 1}`}
                  >
                    {name(kind, x)}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        {banned.length > 0 && (
          <div>
            <dt title="Ruled out by this brute's id: it will never be offered these">
              Banned
            </dt>
            <dd>
              {banned.map((b) => (
                <span
                  key={bonusKey(b.kind, b.id)}
                  className={`chip banned kind-${b.kind}`}
                  title="Never offered to this brute"
                >
                  {name(b.kind, b.id)}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>
      {!desc.check && (
        <p className="warning" role="alert">
          The step-by-step replay and the original setLevels disagree for this
          brute. Its stats may be wrong.
        </p>
      )}
    </div>
  );
}

export function LevelUps({
  brute,
  desc,
  originalLevelUps,
  update,
}: {
  brute: SpecBrute;
  desc: Description;
  originalLevelUps: number;
  update: (p: Partial<SpecBrute>) => void;
}) {
  const { option, name } = useNames();
  const avoid = new Set(brute.avoid ?? []);
  // choices for levels up to `lockLevel` are kept by the bulk buttons; 0 means nothing is locked
  const [lockLevel, setLockLevel] = useState(0);
  const locked = Math.min(Math.max(lockLevel - 1, 0), brute.levelUps);
  const setRest = (pick: (n: number) => Choice[]) =>
    update({
      choices: [
        ...brute.choices.slice(0, locked),
        ...pick(brute.levelUps - locked),
      ],
    });
  // the bulk controls stay put above the list; only the list scrolls
  return (
    <>
      {!desc.levels.length ? (
        <div className="tab-panel">
          <p className="muted">
            A level 1 brute has no level-ups yet. Raise its level to choose
            rewards.
          </p>
        </div>
      ) : (
        <>
          <div className="levelups-bar">
            <div className="row">
              <label className="inline lock-level">
                Lock up to
                <select
                  value={lockLevel}
                  onChange={(e) => setLockLevel(Number(e.target.value))}
                >
                  <option value={0}>Nothing</option>
                  {desc.levels.map((_, i) => (
                    <option key={i} value={i + 2}>
                      Level {i + 2}
                    </option>
                  ))}
                </select>
              </label>
              <AvoidRewards
                name={brute.name}
                avoid={brute.avoid ?? []}
                onChange={(list) => update({ avoid: list })}
              />
              <button
                type="button"
                className="btn small ghost"
                disabled={locked >= brute.levelUps}
                onClick={() => setRest((n) => Array(n).fill(0))}
              >
                All first options
              </button>
              <button
                type="button"
                className="btn small ghost"
                disabled={locked >= brute.levelUps}
                onClick={() => setRest((n) => Array(n).fill(1))}
              >
                All second options
              </button>
              <button
                type="button"
                className="btn small ghost"
                disabled={locked >= brute.levelUps}
                onClick={() => setRest(randomChoices)}
              >
                Random choices
              </button>
            </div>
            <p className="hint">
              Picking the second option also changes every later choice, exactly
              as in the original game.
            </p>
          </div>
          <div className="tab-panel">
            <ol className="levels">
              {desc.levels.map((lv, i) => {
                const blocked = isAvoided(lv.opts[0], avoid);
                return (
                  <li
                    key={i}
                    className={
                      (i >= originalLevelUps ? "added" : "") +
                      (blocked ? " blocked" : "") +
                      (i < locked ? " locked" : "")
                    }
                  >
                    <span
                      className="lv"
                      title={
                        i < locked
                          ? "Locked: the bulk buttons keep this choice"
                          : undefined
                      }
                    >
                      Lv {i + 2}
                    </span>
                    {lv.opts.map((o, oi) => (
                      <button
                        key={oi}
                        type="button"
                        aria-pressed={lv.bit === oi}
                        className={
                          "opt" +
                          (o.t === "b" ? ` bonus kind-${o.kind}` : "") +
                          (oi === 0 && blocked ? " avoided" : "")
                        }
                        disabled={oi === 0 && blocked}
                        title={
                          oi === 0 && blocked
                            ? "On your avoid list, so the second option is taken"
                            : undefined
                        }
                        onClick={() => {
                          const c = brute.choices.slice();
                          c[i] = oi as Choice;
                          update({ choices: c });
                        }}
                      >
                        {/* a reward's kind (Weapon, Super, Permanent...) is a small tag in the corner; stat boosts stay plain */}
                        {o.t === "b" ? (
                          <>
                            <span className="opt-tag">{o.text.split(": ")[0]}</span>
                            {name(o.kind, o.id)}
                          </>
                        ) : (
                          option(o)
                        )}
                      </button>
                    ))}
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}
    </>
  );
}

const KIND_GROUPS: [BonusKind, string][] = [
  ["Weapons", "Weapons"],
  ["Super", "Supers"],
  ["Followers", "Pets"],
  ["Permanent", "Skills"],
  ["Talent", "Talents"],
];

// shortcut: presets live in this browser only, move them to the account store if they need to follow the player
const PRESETS_KEY = "mybrute.lab.avoidPresets.v1";
type AvoidPreset = { name: string; avoid: string[] };
function readPresets(): AvoidPreset[] {
  try {
    const v = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Named avoid lists to save and load again. */
function AvoidPresets({
  avoid,
  onChange,
}: {
  avoid: string[];
  onChange: (list: string[]) => void;
}) {
  const [presets, setPresets] = useState(readPresets);
  const [picked, setPicked] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const store = (next: AvoidPreset[]) => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
      setPresets(next);
      setError("");
    } catch {
      setError(
        "This browser won't let the Lab save (storage is full or blocked).",
      );
    }
  };
  const save = () => {
    const n = label.trim();
    if (!n || !avoid.length) return;
    store([{ name: n, avoid }, ...presets.filter((p) => p.name !== n)]);
    setPicked(n);
    setLabel("");
  };
  const preset = presets.find((p) => p.name === picked);
  return (
    <div className="avoid-presets">
      <label>
        <span className="sr-only">Blacklist preset</span>
        <select value={picked} onChange={(e) => setPicked(e.target.value)}>
          <option value="">
            {presets.length ? "Pick a preset" : "No presets yet"}
          </option>
          {presets.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.avoid.length})
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn small ghost"
        disabled={!preset}
        onClick={() => preset && onChange(preset.avoid)}
      >
        Load
      </button>
      <button
        type="button"
        className="btn small ghost"
        disabled={!preset}
        onClick={() => {
          store(presets.filter((p) => p.name !== picked));
          setPicked("");
        }}
      >
        Delete
      </button>
      <input
        value={label}
        maxLength={40}
        placeholder="Preset name"
        aria-label="Preset name"
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
        }}
      />
      <button
        type="button"
        className="btn small"
        disabled={!label.trim() || !avoid.length}
        title={
          !avoid.length
            ? "Add rewards to the list first"
            : "Saving under an existing name replaces it"
        }
        onClick={save}
      >
        Save preset
      </button>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Rewards to steer away from: when one is offered at a level-up, the second option is taken instead. */
export function AvoidRewards({
  name: bruteName,
  avoid,
  onChange,
}: {
  name: string;
  avoid: string[];
  onChange: (list: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  // the popover hangs from the button's bottom-right corner; fixed to the window, since the Lab columns clip overflow
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<CSSProperties>({});
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(440, window.innerWidth * 0.9);
      const left = Math.max(8, Math.min(r.right, window.innerWidth - width - 8));
      const top = r.bottom + 6;
      setPos({ position: "fixed", top, left, width, maxHeight: Math.max(160, window.innerHeight - top - 12) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  // edits stay in this draft until Apply; only then does the brute's avoid list (and its choices) change
  const [draft, setDraft] = useState<string[]>(avoid);
  const [query, setQuery] = useState("");
  const { name } = useNames();
  const toggle = (key: string) =>
    setDraft(
      draft.includes(key) ? draft.filter((k) => k !== key) : [...draft, key],
    );
  const q = query.trim().toLowerCase();
  const changed =
    draft.length !== avoid.length || draft.some((k) => !avoid.includes(k));
  const openPop = () => {
    setDraft(avoid);
    setQuery("");
    setOpen(true);
  };
  const close = () => setOpen(false);
  const apply = () => {
    onChange(draft);
    close();
  };
  return (
    <div
      className="avoid-pop"
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <button
        ref={btn}
        type="button"
        className="btn small ghost"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`Rewards ${bruteName} should avoid`}
        onClick={() => (open ? close() : openPop())}
      >
        Avoid{avoid.length ? ` (${avoid.length})` : ""}
      </button>
      {open && (
    <section
      className="avoid avoid-popover"
      style={pos}
      role="dialog"
      aria-label={`${bruteName}: avoided rewards`}
    >
      <div className="avoid-head">
        <h4>
          Avoid rewards <span className="muted">· {bruteName}</span>
        </h4>
        <span className="muted">
          {draft.length ? `${draft.length} on the list` : "None"}
        </span>
      </div>
      {draft.length > 0 && (
        <div className="avoid-chips">
          {draft.map((key) => {
            const [kind, id] = key.split(":") as [BonusKind, string];
            return (
              <button
                key={key}
                type="button"
                className={`chip removable kind-${kind}`}
                aria-label={`Stop avoiding ${name(kind, id)}`}
                onClick={() => toggle(key)}
              >
                {name(kind, id)} <span aria-hidden="true">×</span>
              </button>
            );
          })}
          <button
            type="button"
            className="link clear-avoid"
            onClick={() => setDraft([])}
          >
            Clear all
          </button>
        </div>
      )}
      <AvoidPresets avoid={draft} onChange={setDraft} />
      <div className="avoid-picker">
          <input
            type="search"
            value={query}
            placeholder="Filter rewards"
            aria-label="Filter rewards"
            onChange={(e) => setQuery(e.target.value)}
          />
          {KIND_GROUPS.map(([kind, label]) => {
            const items = BONUSES.filter(
              (b) =>
                b.kind === kind &&
                (!q || name(kind, b.id).toLowerCase().includes(q)),
            ).sort((a, b) => name(kind, a.id).localeCompare(name(kind, b.id)));
            return (
              items.length > 0 && (
                <fieldset key={kind} className="avoid-group">
                  <legend>{label}</legend>
                  {items.map((b) => {
                    const key = bonusKey(b.kind, b.id);
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={draft.includes(key)}
                        className={`chip toggle kind-${kind}`}
                        onClick={() => toggle(key)}
                      >
                        {name(kind, b.id)}
                      </button>
                    );
                  })}
                </fieldset>
              )
            );
          })}
        </div>
      <p className="hint">
        When an avoided reward is offered, the second option is taken
        automatically. Later offers change as a result, and they are checked
        too. Nothing changes until you apply.
      </p>
      <div className="row avoid-actions">
        <button type="button" className="btn small" disabled={!changed} onClick={apply}>
          Apply
        </button>
        <button type="button" className="btn small ghost" onClick={close}>
          Cancel
        </button>
      </div>
    </section>
      )}
    </div>
  );
}

/** The Appearance dialog: a large portrait that follows every change, beside the look editor. */
function AppearanceDialog({
  brute,
  update,
  open,
  onClose,
}: {
  brute: SpecBrute;
  update: (p: Partial<SpecBrute>) => void;
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog look-dialog"
      aria-labelledby={title}
      onClose={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* the portrait (a Ruffle player) is only mounted while the dialog is open */}
      {open && (
        <section className="dialog-body">
          <div className="row bench-head">
            <h2 id={title}>Appearance: {brute.name}</h2>
            <button type="button" className="btn small ghost" onClick={() => ref.current?.close()}>
              Close
            </button>
          </div>
          <div className="look-dialog-grid">
            <Portrait gfx={brute.gfx} name={brute.name} lazy={false} className="look-dialog-portrait" />
            <LookEditor gfx={brute.gfx} onChange={(gfx) => update({ gfx })} />
          </div>
        </section>
      )}
    </dialog>
  );
}

/** The Bits button: hovering or focusing it shows the bits panel under it, and it stays while the pointer or focus is inside. */
function BitsTip({ brute, update }: { brute: SpecBrute; update: (p: Partial<SpecBrute>) => void }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const id = useId();
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // fixed, not absolute: the editor column scrolls and would clip it. No gap below the button, so moving onto the panel keeps it open
  const show = () => {
    const r = wrap.current!.getBoundingClientRect();
    setPos({ top: r.bottom, left: Math.max(8, Math.min(r.left, window.innerWidth - 440)) });
  };
  const hide = () => {
    if (wrap.current && !wrap.current.matches(":hover, :focus-within")) setPos(null);
  };
  return (
    <span
      ref={wrap}
      className="bits-pop"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={() => setTimeout(hide)} // after focus has moved, so :focus-within is current
      onKeyDown={(e) => e.key === "Escape" && setPos(null)}
    >
      <button type="button" className="btn small ghost" aria-expanded={!!pos} aria-controls={id}>
        Bits
      </button>
      {pos && (
        <div id={id} className="editor-extra bits-tip" style={pos}>
          <Bits brute={brute} update={update} />
        </div>
      )}
    </span>
  );
}

export function Bits({
  brute,
  update,
}: {
  brute: SpecBrute;
  update: (p: Partial<SpecBrute>) => void;
}) {
  return (
    <div className="bits">
      <label className="wide">
        Level-up bits (hex, one byte per 8 level-ups)
        <CommitInput
          value={bitsToHex(brute.choices, brute.levelUps)}
          spellCheck={false}
          onCommit={(t) => {
            if (t && !/^[0-9a-fA-F\s]*$/.test(t)) return "Use hex digits only.";
            update({ choices: hexToChoices(t, brute.levelUps) });
          }}
        />
      </label>
      <dl className="facts">
        <div>
          <dt>Level-ups taken</dt>
          <dd>{brute.levelUps}</dd>
        </div>
        <div>
          <dt>Payload form (base64)</dt>
          <dd>
            <code>{bitsToB64(brute.choices, brute.levelUps) || "None"}</code>
          </dd>
        </div>
        <div>
          <dt>Second options picked</dt>
          <dd>{brute.choices.filter((c) => c === 1).length}</dd>
        </div>
      </dl>
    </div>
  );
}

