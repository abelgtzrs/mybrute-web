import { useEffect, useMemo, useState } from "react";
import { composeInventory, LAYOUT, type InventoryArt, type Kit } from "../inventory/compose";

// The art is large (about 170 KB compressed), so it is fetched the first time an inventory is shown.
let art: Promise<InventoryArt> | null = null;
const loadArt = () => (art ??= import("../inventory/art.generated"));

/**
 * A brute's inventory drawn as SVG, the way the original inventory.swf shows it: the board with the weapons it has,
 * the grid of permanent bonuses, supers and talents (the ones it lacks faded), and its pets. No Flash involved.
 * Fills the box it is given, keeping the 330 x 600 proportions.
 */
export function InventoryBoard({ kit, label, ownedOnly = false }: { kit: Kit | null; label: string; ownedOnly?: boolean }) {
  const [loaded, setLoaded] = useState<InventoryArt | null>(null);
  useEffect(() => {
    let live = true;
    loadArt().then((a) => live && setLoaded(a), () => {});
    return () => { live = false; };
  }, []);
  const markup = useMemo(() => (loaded && kit ? composeInventory(loaded, kit, { ownedOnly }) : ""), [loaded, kit, ownedOnly]);
  return (
    <svg
      className="inventory-art"
      viewBox={`0 0 ${LAYOUT.width * 20} ${LAYOUT.height * 20}`}
      role="img"
      aria-label={label}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
