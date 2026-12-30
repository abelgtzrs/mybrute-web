// The control panel. Every change is sent straight to the server, which updates the overlay and this page.
import { displayName, el, listen, spriteUrl } from "./shared.js";

const $ = (selector) => document.querySelector(selector);
const PANELS = { spotlight: "Spotlight", run: "Run info", goal: "Goal", chat: "Chat", alerts: "Alerts" };
const STATUSES = [["", "Healthy"], ["sleep", "Asleep"], ["poison", "Poisoned"], ["burn", "Burned"], ["freeze", "Frozen"], ["paralysis", "Paralyzed"]];
const GENDERS = [["", "None"], ["male", "Male"], ["female", "Female"]];

let state = null;
let pokemon = [];

function say(text) { $("#message").textContent = text; }

async function send(path, body = {}) {
  try {
    const res = await fetch(`/api/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    say(res.ok ? "" : ((await res.json()).error ?? "That didn't work"));
    if (!res.ok) draw(true); // put the old value back on screen
  } catch {
    say("The overlay isn't answering. Is its window still open?");
  }
}

// ---- form fields. Each one sends its value when you leave it or press Enter. ----

function field(label, input, { pinned = false, className = "" } = {}) {
  return el("label", { class: `${className}${pinned ? " pinned" : ""}` }, pinned ? `${label} (pinned)` : label, input);
}
const textInput = (value, onChange, extra = {}) => el("input", { type: "text", value, onchange: (e) => onChange(e.target.value), ...extra });
const numberInput = (value, onChange, { empty = false, ...extra } = {}) =>
  el("input", {
    type: "number", value: value ?? "",
    onchange: (e) => {
      if (e.target.value === "") return empty ? onChange(null) : draw(true);
      onChange(Number(e.target.value));
    },
    ...extra,
  });
function select(value, options, onChange) {
  const node = el("select", { onchange: () => onChange(node.value) }, ...options.map(([v, name]) => el("option", { value: v }, name)));
  node.value = value;
  return node;
}
const check = (label, value, onChange) => el("label", { class: "check" }, el("input", { type: "checkbox", checked: value, onchange: (e) => onChange(e.target.checked) }), label);
const button = (label, onclick, extra = {}) => el("button", { type: "button", onclick, ...extra }, label);

function findPokemon(text) {
  const wanted = text.trim().toLowerCase();
  return pokemon.find((p) => p.name.toLowerCase() === wanted || String(p.id) === wanted);
}

// ---- sections ----

function drawSettings() {
  const set = (change) => send("settings", change);
  return [
    el("div", { class: "fields" },
      field("Team comes from", select(state.source, [["auto", "Auto: read from BizHawk"], ["manual", "Manual: typed in below"]], (source) => set({ source }))),
      field("Layout", select(state.layout, [["gba", "GBA: one screen"], ["ds", "DS: two screens"]], (layout) => set({ layout }))),
      field("Colours", select(state.themeSetting, [["auto", "Match the game"], ["fire", "Fire"], ["leaf", "Leaf"], ["ocean", "Ocean"], ["night", "Night"]], (theme) => set({ theme })))),
    el("div", { class: "fields group" }, ...Object.entries(PANELS).map(([name, label]) => check(label, state.panels[name], (on) => set({ panels: { [name]: on } })))),
  ];
}

function drawMon(mon, index) {
  const manual = state.source === "manual";
  const change = (change) => send("mon", { id: mon.id, change });
  const pin = (...names) => ({ pinned: names.some((n) => mon.pinned.includes(n)) });
  const move = (i) => textInput(mon.moves[i]?.name ?? "", (name) => {
    const names = Array.from({ length: 4 }, (_, n) => mon.moves[n]?.name ?? "");
    names[i] = name;
    change({ moves: names });
  }, { list: "move-names", "aria-label": `Move ${i + 1}` });
  const fighting = state.activeId === mon.id;

  return el("article", { class: "mon" },
    el("div", { class: "mon-head" }, el("img", { src: spriteUrl(mon), alt: "" }), el("strong", {}, displayName(mon)),
      button(mon.hp === 0 ? "Heal" : "Faint", () => change({ hp: mon.hp === 0 ? mon.maxHp : 0 }))),
    el("div", { class: "fields" },
      field("Pokémon", textInput(mon.species, (v) => {
        const found = findPokemon(v);
        if (found) change({ dex: found.id });
        else { say(`There's no Pokémon called "${v}" up to generation 5`); draw(true); }
      }, { list: "pokemon-names" }), pin("dex")),
      field("Nickname", textInput(mon.nickname, (nickname) => change({ nickname }), { maxlength: 12 }), pin("nickname")),
      field("Level", numberInput(mon.level, (level) => change({ level }), { min: 1, max: 100 }), { ...pin("level"), className: "small" }),
      field("HP", numberInput(mon.hp, (hp) => change({ hp }), { min: 0, max: 999 }), { ...pin("hp"), className: "small" }),
      field("Max HP", numberInput(mon.maxHp, (maxHp) => change({ maxHp }), { min: 1, max: 999 }), { ...pin("maxHp"), className: "small" }),
      field("Status", select(mon.status, STATUSES, (status) => change({ status })), pin("status")),
      field("Item", textInput(mon.item, (item) => change({ item }), { list: "item-names" }), pin("item")),
      field("Ability", textInput(mon.ability, (ability) => change({ ability })), pin("ability")),
      field("Nature", textInput(mon.nature, (nature) => change({ nature })), pin("nature")),
      field("Gender", select(mon.gender, GENDERS, (gender) => change({ gender })), pin("gender")),
      check("Shiny", mon.shiny, (shiny) => change({ shiny })),
      el("div", { class: "moves", role: "group", "aria-label": "Moves" }, ...[0, 1, 2, 3].map(move))),
    el("div", { class: "actions" },
      mon.pinned.length > 0 && button("Use the game's values again", () => send("unpin", { id: mon.id })),
      manual && button(fighting ? "Stop fighting" : "Fighting now", () => send("mon/active", { id: fighting ? null : mon.id })),
      manual && index > 0 && button("Move left", () => send("mon/move", { id: mon.id, by: -1 })),
      manual && index < state.team.length - 1 && button("Move right", () => send("mon/move", { id: mon.id, by: 1 })),
      manual && button("Remove", () => send("mon/remove", { id: mon.id }))));
}

function drawRun() {
  const { run } = state;
  const change = (change) => send("run", change);
  const pin = (name) => ({ pinned: state.pinnedRun.includes(name) });
  const words = (label, name) => field(label, textInput(run[name], (v) => change({ [name]: v })), pin(name));
  const number = (label, name, max) => field(label, numberInput(run[name], (v) => change({ [name]: v }), { empty: true, min: 0, max }), pin(name));
  return [
    el("div", { class: "fields" }, words("Game", "game"), words("Location", "location"), words("Play time", "playtime"), number("Money", "money", 9999999), number("Caught", "caught", 649), words("Next fight", "nextFight"), number("Level cap", "levelCap", 100)),
    el("div", { class: "fields group", role: "group", "aria-label": "Badges" }, ...run.badges.map((on, i) => check(`Badge ${i + 1}`, on, (v) => change({ badges: run.badges.map((b, n) => (n === i ? v : b)) })))),
    state.pinnedRun.length > 0 && el("div", { class: "actions" }, button("Use the game's values again", () => send("unpin", { id: "run" }))),
  ].filter(Boolean);
}

function drawStream() {
  const { goal } = state;
  const set = (change) => send("goal", change);
  return [
    el("div", { class: "fields" },
      field("YouTube stream link", textInput(state.video, (video) => send("settings", { video }), { placeholder: "https://youtube.com/live/..." }), { className: "wide" }),
      button("Reconnect", () => send("settings", { video: state.video })),
      button("Show a test alert", () => send("test-alert"))),
    el("div", { class: "fields group" },
      field("Goal text", textInput(goal.label, (label) => set({ label }))),
      field("Counts", select(goal.source, [["subscribers", "Subscribers"], ["likes", "Likes on this stream"], ["manual", "Typed in by hand"]], (source) => set({ source }))),
      goal.source === "manual" && field("Now", numberInput(goal.current, (current) => set({ current }), { min: 0 })),
      field("Target", numberInput(goal.target, (target) => set({ target }), { min: 1 }))),
  ];
}

// ---- drawing ----

const drawn = {};
/** True while you're in the middle of something a redraw would wipe out: unsent typing, or a list that may be open. */
function busyIn(node) {
  const active = document.activeElement;
  if (!node.contains(active)) return false;
  return active.matches("select") || (active.matches("input:not([type=checkbox])") && active.value !== active.defaultValue);
}

/** Redraws a section when its data changed, unless you're busy in it. Then it catches up when you're done. */
function section(name, data, build, force) {
  const node = $(`#${name}`);
  const json = JSON.stringify(data);
  if (!force && (drawn[name] === json || busyIn(node))) return;
  drawn[name] = json;

  // Redrawing replaces every field, so put keyboard focus back where it was: same card, same position in it.
  const cardsIn = () => [...node.querySelectorAll("article")];
  const fieldsIn = (card) => [...card.querySelectorAll("input, select, button")];
  const active = node.contains(document.activeElement) ? document.activeElement : null;
  const card = active ? cardsIn().indexOf(active.closest("article")) : -1;
  const position = active ? fieldsIn(active.closest("article") ?? node).indexOf(active) : -1;
  node.replaceChildren(...build());
  if (position >= 0) fieldsIn(cardsIn()[card] ?? node)[position]?.focus();
}

function draw(force = false) {
  if (!state) return;
  const { source, layout, themeSetting, panels, team, activeId, run, pinnedRun, video, goal, emulatorConnected, youtube } = state;
  const auto = source === "auto";
  document.documentElement.dataset.theme = state.theme;
  $("#lights").replaceChildren(
    el("span", { class: emulatorConnected ? "on" : "" }, emulatorConnected ? "BizHawk is connected" : "BizHawk isn't running or is paused"),
    el("span", { class: youtube.status === "Connected" ? "on" : "" }, `YouTube: ${youtube.status}`));

  $("#team-help").replaceChildren(
    auto
      ? team.length ? "These values come from the game. Changing one pins it, so it stays that way until you tell it to use the game's values again. " : "Nothing from the game yet. Open overlay.lua in BizHawk and load your save, or switch to Manual. "
      : "This is your own list. Changes show on the overlay straight away.",
    auto && team.length ? button("Switch to Manual with this team", () => send("take-over")) : "");
  $("#add").hidden = auto || team.length >= 6;

  section("settings", { source, layout, themeSetting, panels }, drawSettings, force);
  section("team", { source, team, activeId }, () => team.map(drawMon), force);
  section("run", { source, run, pinnedRun }, drawRun, force);
  section("stream", { video, goal }, drawStream, force);
}

document.addEventListener("focusout", () => setTimeout(() => draw(), 150)); // catch up on anything held back while typing

const adding = el("input", { type: "text", list: "pokemon-names", required: true });
$("#add").append(field("Add a Pokémon", adding), el("button", { class: "main" }, "Add"));
$("#add").addEventListener("submit", (e) => {
  e.preventDefault();
  const found = findPokemon(adding.value);
  if (!found) return say(`There's no Pokémon called "${adding.value}" up to generation 5`);
  send("mon/add", { dex: found.id });
  adding.value = "";
});

const names = await (await fetch("/api/names")).json();
pokemon = names.pokemon;
$("#pokemon-names").append(...pokemon.map((p) => el("option", { value: p.name })));
$("#move-names").append(...names.moves.map((n) => el("option", { value: n })));
$("#item-names").append(...names.items.map((n) => el("option", { value: n })));

listen((s) => { state = s; draw(); }, undefined, (ok) => { if (!ok) say("Lost the connection to the overlay. Trying again..."); else say(""); });
