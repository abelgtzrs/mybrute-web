import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { hexToChoices } from "@mybrute/engine";
import { api, type Attributes, type Kit } from "../api";
import { Portrait } from "../swf/Portrait";
import { KitList } from "../ui/BruteKit";
import { InventoryControls, InventoryPanel, useInventorySettings, type InventorySettings } from "../ui/InventoryPanel";
import { useApi } from "../useApi";
import { Stats } from "./Opponents";

interface Side { name: string; level: number; gfx: string; seedId: number; levelUps: number; choices: number[]; attributes: Attributes; kit: Kit }

/**
 * One fighter of the face-off: the inventory on the outer edge, then portrait, level, stats and kit.
 * The boss card is mirrored (CSS row-reverse) so its inventory sits on the far right.
 */
function Fighter({ who, boss, settings }: { who: Side; boss?: boolean; settings: InventorySettings }) {
  return (
    <section className={"panel faceoff-side" + (boss ? " boss" : "")} aria-label={boss ? `The boss, ${who.name}` : who.name}>
      <InventoryPanel brute={{ id: who.seedId, levelUps: who.levelUps, choices: who.choices, name: who.name }} settings={settings} />
      <div className="faceoff-info">
        <Portrait gfx={who.gfx} name={who.name} flip={!boss} lazy={false} className="faceoff-portrait" />
        <h2 className="faceoff-name">{who.name}</h2>
        <p className="faceoff-level">Level {who.level}{boss && " · Boss"}</p>
        <Stats attributes={who.attributes} />
        {Object.values(who.kit).some((k) => k.length) && <KitList kit={who.kit} hideEmpty />}
      </div>
    </section>
  );
}

/**
 * The boss page: the brute facing its boss, both inventories shown. One attempt a day, separate from training;
 * "Challenge" runs the fight and opens it.
 */
export function BossPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const cell = useApi(() => api.cell(id), [id]);
  const view = useApi(() => api.boss(id), [id]);
  const inventory = useInventorySettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const challenge = async () => {
    setBusy(true); setError(null);
    try { nav(`/fights/${(await api.fightBoss(id)).fightId}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const c = cell.data;
  const v = view.data;
  const loadError = cell.error ?? view.error;
  return (
    <div className="page boss-page">
      <header className="page-head">
        <div>
          <h1>{v?.boss ? `${v.boss.name} awaits` : "The boss"}</h1>
          {v?.boss && <span className="muted">Win {v.winXp} XP, lose {v.lossXp}. One attempt a day.</span>}
        </div>
        <div className="row">
          <InventoryControls {...inventory} />
          <Link to={`/brutes/${id}`} className="btn ghost light">Back to the cell</Link>
        </div>
      </header>
      {loadError && <p className="page-status error" role="alert">{loadError.message}</p>}
      {v && !v.boss && <p className="page-status">The boss unlocks at level {v.unlockLevel}.</p>}
      {c && v?.boss && (
        <div className="faceoff">
          <Fighter settings={inventory} who={{
            name: c.brute.name, level: c.brute.level, gfx: c.brute.gfx, seedId: c.brute.seedId, levelUps: c.brute.levelUps,
            choices: hexToChoices(c.bits, c.brute.levelUps), attributes: c.attributes, kit: c.kit,
          }} />
          <div className="faceoff-middle">
            <span className="faceoff-vs" aria-hidden="true">VS</span>
            <p className="small">
              {v.boss.lossesToDrop !== null
                ? `It loses 2 levels after ${v.boss.lossesToDrop} more ${v.boss.lossesToDrop === 1 ? "defeat" : "defeats"} of yours.`
                : "It can't get any weaker."}
              {v.streak > 0 && ` You've beaten ${v.streak} ${v.streak === 1 ? "boss" : "bosses"} in a row.`}
            </p>
            {c.brute.pendingLevelUp ? (
              <p className="small">Choose your level-up first. <Link to={`/brutes/${id}/level-up`}>Choose now</Link></p>
            ) : v.attemptsLeft > 0 ? (
              <button type="button" className="btn play faceoff-challenge" disabled={busy} onClick={challenge}>{busy ? "Fighting…" : "Challenge"}</button>
            ) : <p className="small">You've tried today. Come back after midnight, Bordeaux time.</p>}
            {error && <p className="field-error" role="alert">{error}</p>}
          </div>
          <Fighter boss settings={inventory} who={v.boss} />
        </div>
      )}
    </div>
  );
}
