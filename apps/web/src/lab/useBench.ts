// The bench's saved brutes and what can be done to them. The Lab (drawer and mobile tab) and the
// Bench page both use this, so saves, imports and collections behave the same everywhere.
import { useCallback, useEffect, useState } from "react";
import type { SpecBrute } from "@mybrute/engine";
import type { LabStore, SavedBrute } from "./storage";

export function useBench(store: LabStore, notify: (msg: string) => void) {
  const [bench, setBench] = useState<SavedBrute[]>([]);
  const reloadBench = useCallback(() => store.listBrutes().then(setBench, () => setBench([])), [store]);
  useEffect(() => {
    void reloadBench();
  }, [reloadBench]);

  // saves arrive one at a time, last first: the bench lists newest first, so it ends up in the pasted order
  const importToBench = async (brutes: SpecBrute[], collections: string[] = []) => {
    let saved = 0;
    try {
      for (const b of [...brutes].reverse()) {
        await store.saveBrute(b.name, b, collections);
        saved++;
      }
      notify(brutes.length === 1 ? `Imported ${brutes[0].name} to the bench.` : `Imported ${saved} brutes to the bench.`);
    } catch (e) {
      notify(`Imported ${saved} of ${brutes.length}: ${(e as Error).message}`);
    }
    void reloadBench();
  };

  const deleteFromBench = (key: string) => {
    store.deleteBrute(key).then(reloadBench, (e: Error) => notify(e.message));
  };

  /** add, remove or rename collections on some saves; `change` gets each save's list and returns the new one */
  const editCollections = (items: SavedBrute[], change: (list: string[]) => string[], done: string) => {
    Promise.all(items.map((s) => store.setCollections(s.key, [...new Set(change(s.collections))])))
      .then(() => notify(done), (e: Error) => notify(e.message))
      .finally(() => void reloadBench());
  };

  return { bench, reloadBench, importToBench, deleteFromBench, editCollections };
}
