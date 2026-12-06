import { useMemo, useState } from "react";
import { INVENTORY_LANGS, describe } from "@mybrute/engine";
import { isLang } from "../inventory/tooltips";
import { InventoryBoard } from "./InventoryBoard";

export interface InventorySettings { lang: string; setLang: (l: string) => void; ownedOnly: boolean; setOwnedOnly: (v: boolean) => void }

export function useInventorySettings(defaultLang = "en"): InventorySettings {
  const [lang, setLang] = useState((INVENTORY_LANGS as readonly string[]).includes(defaultLang) ? defaultLang : "en");
  const [ownedOnly, setOwnedOnly] = useState(false);
  return { lang, setLang, ownedOnly, setOwnedOnly };
}

export function InventoryControls({ lang, setLang, ownedOnly, setOwnedOnly }: InventorySettings) {
  return (
    <div className="inventory-controls">
      <label className="inline" title="Inventory language (the tooltips)">Inventory
        <select value={lang} onChange={(e) => setLang(e.target.value)}>{INVENTORY_LANGS.map((l) => <option key={l}>{l}</option>)}</select>
      </label>
      <label className="check" title="Hide what this brute doesn't have">
        <input type="checkbox" checked={ownedOnly} onChange={(e) => setOwnedOnly(e.target.checked)} /> Owned only
      </label>
    </div>
  );
}

/**
 * A brute's inventory, drawn as SVG (see InventoryBoard); no Flash player. Pass `settings` to show its controls somewhere
 * else; the inventory then fills its box. `still` is accepted for the callers that used it to cache a picture of the
 * old SWF in long lists: the SVG is cheap to draw, so it has no effect.
 */
export function InventoryPanel({ brute, defaultLang = "en", settings }: { brute: { id: number; levelUps: number; choices: readonly number[]; name: string }; defaultLang?: string; settings?: InventorySettings; still?: boolean }) {
  const own = useInventorySettings(defaultLang);
  const s = settings ?? own;
  const choicesKey = brute.choices.slice(0, brute.levelUps).join("");
  const kit = useMemo(() => {
    try { return describe(brute.id, brute.levelUps, brute.choices).fin; } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brute.id, brute.levelUps, choicesKey]);
  return (
    <aside className="editor-inventory" aria-label={`Inventory of ${brute.name}`}>
      {!settings && <InventoryControls {...s} />}
      <InventoryBoard kit={kit} lang={isLang(s.lang) ? s.lang : "en"} ownedOnly={s.ownedOnly} label={`Inventory of ${brute.name}`} />
    </aside>
  );
}
