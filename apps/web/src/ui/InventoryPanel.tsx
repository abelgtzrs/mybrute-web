import { useMemo, useState } from "react";
import { describe } from "@mybrute/engine";
import { LANGUAGES, isLang, type Lang } from "../inventory/tooltips";
import { InventoryBoard } from "./InventoryBoard";

/** A brute's inventory, always shown beside the editor (between stats and tabs on phones). */
export function InventoryPanel({ brute, defaultLang = "en" }: { brute: { id: number; levelUps: number; choices: readonly number[]; name: string }; defaultLang?: string }) {
  const [lang, setLang] = useState<Lang>(isLang(defaultLang) ? defaultLang : "en");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const choicesKey = brute.choices.slice(0, brute.levelUps).join("");
  const kit = useMemo(() => {
    try { return describe(brute.id, brute.levelUps, brute.choices).fin; } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brute.id, brute.levelUps, choicesKey]);
  return (
    <aside className="editor-inventory" aria-label={`Inventory of ${brute.name}`}>
      <div className="inventory-controls">
        <label className="inline">Language
          <select value={lang} onChange={(e) => isLang(e.target.value) && setLang(e.target.value)}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </label>
        <label className="check" title="Hide what this brute doesn't have">
          <input type="checkbox" checked={ownedOnly} onChange={(e) => setOwnedOnly(e.target.checked)} /> Owned only
        </label>
      </div>
      <InventoryBoard kit={kit} lang={lang} ownedOnly={ownedOnly} label={`Inventory of ${brute.name}`} />
    </aside>
  );
}
