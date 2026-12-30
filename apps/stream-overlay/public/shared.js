// Small helpers used by both pages.

/** Makes an element: el("p", { class: "x" }, "text", otherElement). Text is never treated as HTML, so chat can't inject anything. */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, "");
    else if (value !== false && value !== null && value !== undefined) node.setAttribute(name, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const spriteUrl = (mon) => `/sprites/pokemon/${mon.egg ? 0 : mon.dex}${mon.shiny && !mon.egg ? "?shiny=1" : ""}`;

/** "King's Rock" -> "/sprites/item/kings-rock" */
export const itemUrl = (item) => `/sprites/item/${item.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-")}`;

/** Without a nickname, the games store the species name in capitals ("TREECKO"), so that counts as not having one. */
export const hasNickname = (mon) => mon.nickname !== "" && mon.nickname.toLowerCase() !== mon.species.toLowerCase();
export const displayName = (mon) => (mon.egg ? "Egg" : hasNickname(mon) ? mon.nickname : mon.species);

/** The browser reconnects by itself if the overlay server restarts. */
export function listen(onState, onAlert = () => {}, onConnection = () => {}) {
  const events = new EventSource("/events");
  events.addEventListener("state", (e) => onState(JSON.parse(e.data)));
  events.addEventListener("alert", (e) => onAlert(JSON.parse(e.data)));
  events.addEventListener("open", () => onConnection(true));
  events.addEventListener("error", () => onConnection(false));
}
