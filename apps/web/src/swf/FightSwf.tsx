import { useMemo } from "react";
import { arenaRank, importPayload } from "@mybrute/engine";
import { SwfPlayer } from "./SwfPlayer";

/**
 * client.swf playing a fight. Rank arenas (arena 3 and up) have no background inside the patched client.swf,
 * so the player is made transparent and the rank's image (public/arenas/rank-N.png, 500x300 like the stage)
 * is drawn behind it. Older fights (arenas 0-2) keep the SWF's own background.
 */
export function FightSwf({ params, label, swf = "client.swf" }: { params: string; label: string; /** client file under /swf */ swf?: string }) {
  const rank = useMemo(() => {
    try { return arenaRank(importPayload(params).spec.arena); } catch { return null; } // unreadable payload: let the SWF show its own error
  }, [params]);
  return (
    <SwfPlayer
      swf={swf} params={params} label={label} allowScript className="fight-swf"
      transparent={rank !== null}
      style={rank === null ? undefined : { backgroundImage: `url(/arenas/rank-${rank}.png)` }}
    />
  );
}
