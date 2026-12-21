import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { LevelOption } from "@mybrute/engine";
import { api } from "../api";
import { Portrait } from "../swf/Portrait";
import { useApi } from "../useApi";
import { useNames } from "../ui/language";
import { describe, hexToChoices } from "@mybrute/engine";
import { RewardArt, useRewardTip } from "../ui/InventoryBoard";
import { InventoryPanel, useInventorySettings } from "../ui/InventoryPanel";

const KIND_LABEL: Record<string, string> = { Weapons: "Weapon", Super: "Super", Followers: "Pet", Permanent: "Skill", Talent: "Talent" };
const CARACS = ["Strength", "Agility", "Speed", "Life"];

function OptionBody({ o }: { o: LevelOption }) {
  const { name } = useNames();
  if (o.t === "b") {
    return (
      <>
        <RewardArt kind={o.kind} id={o.id} />
        <span className="option-kind">{KIND_LABEL[o.kind] ?? o.kind}</span>
        <span className="option-name">{name(o.kind, o.id)}</span>
      </>
    );
  }
  return (
    <>
      <span className="option-kind">Attributes</span>
      <span className="option-name">{o.c1 === null ? `+3 ${CARACS[o.c0]}` : `+2 ${CARACS[o.c0]}, +1 ${CARACS[o.c1]}`}</span>
    </>
  );
}

/** One reward to pick; a bonus shows its inventory tooltip on hover, focus or tap. */
function OptionCard({ o, picked, onPick }: { o: LevelOption; picked: boolean; onPick: () => void }) {
  const { name, lang } = useNames();
  const bonus = o.t === "b";
  const { on, tip } = useRewardTip(bonus ? o.kind : "", bonus ? o.id : "", lang, {
    title: bonus ? name(o.kind, o.id) : "",
    note: bonus ? KIND_LABEL[o.kind] ?? o.kind : undefined,
  });
  return (
    <>
      <button type="button" role="radio" aria-checked={picked}
        className={"option-card" + (bonus ? ` kind-${o.kind}` : " caracs")}
        {...on} onClick={(e) => { onPick(); on.onClick(e); }}>
        <OptionBody o={o} />
      </button>
      {tip}
    </>
  );
}

/** The two authentic rewards from the original progression; the player must pick one explicitly. */
export function LevelUpPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data, error } = useApi(() => api.cell(id), [id]);
  const [pick, setPick] = useState<0 | 1 | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const { lang } = useNames();
  // no language picker here: the inventory follows the site language
  const inventory = useInventorySettings(lang);

  if (error) return <div className="page"><p className="page-status error" role="alert">{error.message}</p></div>;
  if (!data) return <div className="page"><p className="page-status">Loading…</p></div>;
  const b = data.brute;
  if (!data.pendingOptions) {
    return <div className="page"><p className="page-status">{b.name} has no level-up waiting. <Link to={`/brutes/${b.id}`}>Back to the cell</Link></p></div>;
  }
  // the brute as it would be with the picked reward: the engine replays every level-up, so skills that change stats
  // (Immortality, Armor, the stat boosters...) count the way the original game counts them
  const choices = hexToChoices(data.bits, b.levelUps);
  const preview = pick === null ? null : { levelUps: b.levelUps + 1, choices: [...choices, pick] };
  let after: ReturnType<typeof describe>["fin"] | null = null;
  try { after = preview && describe(b.seedId, preview.levelUps, preview.choices).fin; } catch { after = null; }
  const now = data.attributes;
  const stats: [string, number, number | undefined][] = [
    ["Life", now.life, after?.life], ["Strength", now.strength, after?.force], ["Agility", now.agility, after?.agility], ["Speed", now.speed, after?.speed],
  ];
  const confirm = async () => {
    if (pick === null) return;
    setBusy(true); setFail(null);
    try { await api.levelUp(b.id, b.levelUps, pick); nav(`/brutes/${b.id}`, { replace: true }); }
    catch (e) { setFail((e as Error).message); setBusy(false); }
  };

  return (
    <div className="page levelup">
      <section className="panel levelup-card" aria-labelledby="lu-title">
        {/* portrait, then the stats (one per row, Life first), then the inventory */}
        <div className="levelup-brute">
          <Portrait gfx={b.gfx} name={b.name} lazy={false} className="levelup-portrait" />
          <div className="levelup-side">
            <dl className="levelup-stats">
              {stats.map(([label, cur, next]) => {
                const delta = next === undefined ? 0 : next - cur;
                return (
                  <div key={label} className={delta > 0 ? "up" : delta < 0 ? "down" : undefined}>
                    <dt>{label}</dt>
                    <dd>
                      {delta !== 0 && <span className="stat-delta">({delta > 0 ? `+${delta}` : `−${-delta}`})</span>}
                      {cur + delta}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {/* shows the picked bonus as if already taken */}
            <InventoryPanel brute={{ id: b.seedId, name: b.name, ...(preview ?? { levelUps: b.levelUps, choices }) }} settings={inventory} />
          </div>
        </div>
        <div className="levelup-body">
          <h1 id="lu-title">{b.name} reaches level {b.level + 1}</h1>
          <div className="options" role="radiogroup" aria-label="Rewards">
            {data.pendingOptions.map((o, i) => (
              <OptionCard key={i} o={o} picked={pick === i} onPick={() => setPick(i as 0 | 1)} />
            ))}
          </div>
          {fail && <p className="field-error" role="alert">{fail}</p>}
          <div className="row">
            <button type="button" className="btn play gold" disabled={pick === null || busy} onClick={confirm}>
              {pick === null ? "Pick a reward" : "Take this reward"}
            </button>
            <Link to={`/brutes/${b.id}`} className="btn ghost">Decide later</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
