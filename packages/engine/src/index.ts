// @mybrute/engine: the original La Brute engine (vendored, unchanged apart from two documented one-line export patches)
// plus thin adapters. Shared by the web app (Laboratory + Classic viewer) and the server (authoritative fights).
export { GladAPI, FightAPI, LaBrute, FightLog, Inventory, TEAM_STATS } from "./vendor";
export type { Description, LevelOption, HistoryEvent, EngineInput, EngineResult, EngineGlad } from "./vendor";
export * from "./progression";
export * from "./gfx";
export * from "./payload";
export * from "./stats";
export * from "./lab";
export { inventoryParams, INVENTORY_LANGS } from "./inventory";
export * from "./avoid";
export { ENUM_ORDER } from "./generated/enums.js";
export { WEAPON_STATS, type WeaponStats } from "./generated/weaponstats.js";
export * from "./names";
export * from "./tournoi";
