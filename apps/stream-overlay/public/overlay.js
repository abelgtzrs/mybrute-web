// Draws the overlay. The server sends the full state on every change; each part below is only redrawn when
// its own data changed, so animations and bars move smoothly instead of restarting.
import { displayName, el, hasNickname, itemUrl, listen, spriteUrl } from "./shared.js";

const $ = (selector) => document.querySelector(selector);
const STATUS_LABELS = { sleep: "SLP", poison: "PSN", burn: "BRN", freeze: "FRZ", paralysis: "PAR" };
const ALERT_MS = 6000;

const lastDrawn = {};
/** Runs `draw` only if `data` is different from last time. */
function whenChanged(name, data, draw) {
  const json = JSON.stringify(data);
  if (lastDrawn[name] === json) return;
  lastDrawn[name] = json;
  draw(data);
}

const hpPercent = (mon) => (mon.maxHp ? (mon.hp / mon.maxHp) * 100 : 0);
// The same limits the games use: green above half, yellow above a fifth, then red.
const hpColour = (mon) => (hpPercent(mon) > 50 ? "#3fae49" : hpPercent(mon) > 20 ? "#e0a81c" : "#d63b2f");
const genderMark = (mon) => (mon.gender && !mon.egg ? el("span", { class: `gender-${mon.gender}` }, mon.gender === "male" ? "♂" : "♀") : null);
const statusMark = (mon) => (mon.status && mon.hp > 0 ? el("span", { class: "status", "data-status": mon.status }, STATUS_LABELS[mon.status]) : null);
const typeTags = (mon) => mon.types.map((t) => el("span", { class: "type", "data-type": t }, t));
const picture = (mon) => el("img", { src: spriteUrl(mon), alt: "" });

/** Restarts a one-off CSS animation. */
function play(node, name) {
  node.classList.remove(name);
  void node.offsetWidth; // makes the browser notice the class was gone
  node.classList.add(name);
}

// ---- team cards ----

const cards = Array.from({ length: 6 }, () => ({ node: el("div", { class: "card box empty" }), mon: null }));
$("#team").append(...cards.map((c) => c.node));

function buildCard(mon) {
  const item = mon.item && !mon.egg ? el("img", { class: "item", src: itemUrl(mon.item), alt: "", onerror: (e) => e.target.remove() }) : null;
  return [
    el("div", { class: "art" }, picture(mon)),
    item,
    el("div", { class: "info" },
      el("div", { class: "name" }, displayName(mon)),
      mon.egg ? null : el("div", { class: "level" }, `Lv ${mon.level}`, genderMark(mon), mon.shiny && el("span", { class: "shiny" }, "★"), mon.hp === 0 ? el("span", { class: "status" }, "FNT") : statusMark(mon)),
      mon.egg ? null : el("div", { class: "types" }, ...typeTags(mon))),
    mon.egg ? null : el("div", { class: "bars" },
      el("div", { class: "bar" }, el("i")),
      el("span", { class: "hp" }),
      el("div", { class: "bar exp", hidden: mon.exp === null }, el("i"))),
  ];
}

function drawCard(card, mon, active) {
  const before = card.mon;
  const same = before && mon && before.id === mon.id;
  card.mon = mon;
  card.node.className = `card box${mon ? "" : " empty"}${active ? " active" : ""}${mon && !mon.egg && mon.hp === 0 ? " fainted" : ""}`;
  if (!mon) return card.node.replaceChildren();

  // Rebuild the card only when something other than the two bars changed.
  const fixed = ({ hp, exp, moves, ...rest }) => JSON.stringify([rest, hp === 0]);
  if (!same || fixed(before) !== fixed(mon)) {
    card.node.replaceChildren(...buildCard(mon).filter(Boolean));
    // start the bars where they were, so they slide from the old value
    if (same && !mon.egg) setBars(card.node, before);
    void card.node.offsetWidth;
  }
  if (mon.egg) return;
  setBars(card.node, mon);
  if (same && mon.level > before.level) play(card.node, "level-up");
  if (same && mon.hp < before.hp) play(card.node, "hurt");
}

function setBars(node, mon) {
  const [hp, exp] = node.querySelectorAll(".bar i");
  if (!hp) return;
  hp.style.width = `${hpPercent(mon)}%`;
  hp.style.background = hpColour(mon);
  exp.style.width = `${mon.exp ?? 0}%`;
  node.querySelector(".hp").textContent = `${mon.hp}/${mon.maxHp}`;
}

// ---- the other panels ----

/** Shows the Pokémon that is fighting, or else the first one that can. */
function drawSpotlight(mon) {
  $("#spotlight").replaceChildren(...(!mon ? [] : [
    el("div", { class: "art" }, picture(mon)),
    el("h2", {}, displayName(mon), genderMark(mon) ?? "", el("small", {}, `Lv ${mon.level}`)),
    el("div", { class: "facts" },
      el("p", {}, ...typeTags(mon).flatMap((t) => [t, " "]), hasNickname(mon) ? mon.species : ""),
      (mon.ability || mon.nature) && el("p", {}, [mon.ability, mon.nature && `${mon.nature} nature`].filter(Boolean).join(" · ")),
      mon.item && el("p", { class: "muted" }, `Holding ${mon.item}`)),
    el("ul", { class: "moves" }, ...mon.moves.map((m) => el("li", { "data-type": m.type }, el("span", {}, m.name), m.pp === null ? "" : `${m.pp}/${m.maxPp}`))),
  ].filter(Boolean)));
}

let badgesBefore = null;
function drawRun(run) {
  const facts = [
    ["Time", run.playtime],
    ["Money", run.money === null ? "" : `₽${run.money.toLocaleString("en-US")}`],
    ["Caught", run.caught],
    [run.nextFight || "Next fight", run.levelCap === null ? "" : `Lv ${run.levelCap}`],
  ].filter(([, value]) => value !== "" && value !== null);
  $("#run").replaceChildren(
    el("h2", {}, run.location || run.game || "Getting ready"),
    el("dl", {}, ...facts.map(([name, value]) => el("div", {}, el("dt", {}, name), el("dd", {}, String(value))))),
    el("div", { class: "badges" }, ...run.badges.map((on, i) => el("i", { class: `${on ? "on" : ""}${on && badgesBefore && !badgesBefore[i] ? " new" : ""}` }))),
  );
  badgesBefore = run.badges;
}

function drawGoal(goal) {
  if (!$("#goal .bar")) $("#goal").replaceChildren(el("div", { class: "row" }, el("span"), el("span")), el("div", { class: "bar" }, el("i")));
  const [label, count] = $("#goal .row").children;
  label.textContent = goal.label;
  count.textContent = `${goal.current.toLocaleString("en-US")} / ${goal.target.toLocaleString("en-US")}`;
  $("#goal .bar i").style.width = `${Math.min(100, (goal.current / goal.target) * 100)}%`;
}

const chatLines = new Map(); // message id -> its line on screen
function drawChat(messages) {
  const wanted = new Set(messages.map((m) => m.id));
  for (const [id, node] of chatLines) if (!wanted.has(id)) { node.remove(); chatLines.delete(id); }
  for (const m of messages) {
    if (chatLines.has(m.id)) continue;
    const node = el("li", { "data-role": m.role }, el("b", {}, m.author), m.text);
    chatLines.set(m.id, node);
    $("#chat ul").append(node);
  }
}

// ---- alerts, shown one at a time ----

const waiting = [];
let showing = false;
function nextAlert() {
  const alert = waiting.shift();
  showing = Boolean(alert);
  if (!alert) return;
  $("#alert strong").textContent = alert.title;
  $("#alert span").textContent = alert.text;
  $("#alert").classList.add("show");
  setTimeout(() => $("#alert").classList.remove("show"), ALERT_MS);
  setTimeout(nextAlert, ALERT_MS + 600);
}

let alertsOn = true;
listen((state) => {
  const { panels, team } = state;
  document.body.hidden = false;
  document.body.dataset.layout = state.layout;
  document.documentElement.dataset.theme = state.theme;
  document.body.classList.toggle("no-spotlight", !panels.spotlight);
  for (const name of ["spotlight", "run", "goal", "chat"]) $(`#${name}`).hidden = !panels[name];
  alertsOn = panels.alerts;

  cards.forEach((card, i) => {
    const mon = team[i] ?? null;
    const active = mon !== null && mon.id === state.activeId;
    whenChanged(`card${i}`, [mon, active], () => drawCard(card, mon, active));
  });
  const star = team.find((m) => m.id === state.activeId) ?? team.find((m) => !m.egg && m.hp > 0) ?? null;
  // HP and experience aren't in the spotlight, so changes to them shouldn't redraw it.
  whenChanged("spotlight", star && { ...star, hp: 0, exp: 0, status: "" }, drawSpotlight);
  whenChanged("run", state.run, drawRun);
  whenChanged("goal", state.goal, drawGoal);
  whenChanged("chat", state.chat, drawChat);
  const { viewers } = state.youtube;
  $("#viewers").textContent = viewers === null ? "" : `${viewers.toLocaleString("en-US")} watching`;
  $("#viewers").hidden = viewers === null;
}, (alert) => {
  if (!alertsOn) return;
  waiting.push(alert);
  if (!showing) nextAlert();
});
