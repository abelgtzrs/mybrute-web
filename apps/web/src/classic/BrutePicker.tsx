import { useEffect, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, hasSomethingToDo, type BruteSummary } from "../api";
import { Portrait } from "../swf/Portrait";
import { useApi } from "../useApi";

/**
 * A strip of the player's brutes on every Classic page: each portrait opens its cell and is marked "to do" or "done
 * for today". Drag a portrait (or focus it and press Alt + left/right arrow) to reorder; the order is saved.
 */
export function BrutePicker() {
  const { pathname } = useLocation();
  const { data } = useApi(() => api.brutes(), [pathname]);
  const [order, setOrder] = useState<BruteSummary[]>([]);
  const [dragged, setDragged] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  useEffect(() => { if (data) setOrder(data.brutes); }, [data]);
  if (order.length < 2) return null; // one brute needs no picker

  const save = (next: BruteSummary[]) => {
    setOrder(next);
    void api.reorderBrutes(next.map((b) => b.id)).catch(() => setStatus("Couldn't save the new order."));
  };
  const move = (id: string, to: number) => {
    const from = order.findIndex((b) => b.id === id);
    if (from < 0 || to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [b] = next.splice(from, 1);
    next.splice(to, 0, b);
    save(next);
    setStatus(`${b.name} moved to position ${to + 1} of ${next.length}.`);
  };
  const onKey = (e: KeyboardEvent, id: string, i: number) => {
    if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    move(id, i + (e.key === "ArrowLeft" ? -1 : 1));
    // keep focus on the moved brute
    requestAnimationFrame(() => document.getElementById(`picker-${id}`)?.focus());
  };
  return (
    <nav className="brute-picker" aria-label="Your brutes (Alt + arrow keys to reorder)">
      <ul>
        {order.map((b, i) => {
          const todo = hasSomethingToDo(b);
          return (
            <li key={b.id} draggable onDragStart={() => setDragged(b.id)} onDragEnd={() => setDragged(null)}
              onDragOver={(e) => e.preventDefault()} onDrop={() => dragged && move(dragged, i)}
              className={(pathname.startsWith(`/brutes/${b.id}`) ? "current " : "") + (dragged === b.id ? "dragging" : "")}>
              <Link id={`picker-${b.id}`} to={`/brutes/${b.id}`} onKeyDown={(e) => onKey(e, b.id, i)} draggable={false}
                aria-label={`${b.name}, level ${b.level}, ${todo ? "something to do" : "done for today"}`}>
                <span className="picker-face"><Portrait gfx={b.gfx} name={b.name} still /></span>
                <span className="picker-name">{b.name}</span>
                <span className={"picker-mark " + (todo ? "todo" : "done")}>{todo ? "To do" : "Done"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <span className="sr-only" role="status">{status}</span>
    </nav>
  );
}
