// Applies migrations/*.sql in name order, each once, each in its own transaction,
// then the code migrations below (data changes SQL can't compute), also once each.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { displayLevel, hexToChoices, withArmorGfx } from "@mybrute/engine";
import { config } from "./config";
import { withTx, type Db, type Tx } from "./db";
import { CAPSULE, gateLevel, isWaiting, RANKS } from "./rules";

/** Sets every brute's armor slot (gfx[1]) from its progression: 1 with the ARMOR skill, else 0. Open opponent offers too. */
async function armorGfx(tx: Tx) {
  for (const table of ["brutes", "opponent_offers"] as const) {
    const rows = (await tx.query<{ id: string; gfx: string; seed_id: number; level_ups: number; bits: string }>(
      `select id, gfx, seed_id, level_ups, bits from ${table}${table === "opponent_offers" ? " where consumed_at is null" : ""}`)).rows;
    for (const r of rows) {
      const gfx = withArmorGfx(r.gfx, r.seed_id, r.level_ups, hexToChoices(r.bits, r.level_ups));
      if (gfx !== r.gfx) await tx.query(`update ${table} set gfx = $2 where id = $1`, [r.id, gfx]);
    }
  }
}

/**
 * Classic stage 1, once at launch: ranks stay; old titles become divisions at the same rank, at most one below the
 * rank's count (so every brute needs one more win); levels and XP stay, with the waiting level-up recomputed on the
 * new curve now that no cap banks XP; the entry gate opens if the brute is already past it; one capsule charge each.
 */
export async function classicProgression(tx: Tx) {
  const rows = (await tx.query<{ id: string; rank: number; rank_titles: number; level_ups: number; xp: number }>(
    "select id, rank, rank_titles, level_ups, xp from brutes")).rows;
  for (const b of rows) {
    const divisions = RANKS[b.rank].divisions;
    const titles = divisions === null ? b.rank_titles : Math.min(b.rank_titles, divisions - 1);
    const level = displayLevel(b.level_ups);
    await tx.query("update brutes set rank_titles = $2, pending_level_up = $3, gate_open = $4, capsule_charges = $5 where id = $1",
      [b.id, titles, isWaiting(b.xp, level), level >= gateLevel(b.rank), CAPSULE.launchCharges]);
  }
}

const CODE_MIGRATIONS: [string, (tx: Tx) => Promise<void>][] = [
  ["code_010_armor_gfx", armorGfx],
  ["code_011_classic_progression", classicProgression],
];

export async function migrate(db: Db, dir = config.migrationsDir): Promise<string[]> {
  await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
  const applied: string[] = [];
  const steps: [string, (tx: Tx) => Promise<unknown>][] = [
    ...readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((file): [string, (tx: Tx) => Promise<unknown>] => [file, (tx) => tx.query(readFileSync(join(dir, file), "utf8"))]),
    ...CODE_MIGRATIONS,
  ];
  for (const [name, run] of steps) {
    if (done.has(name)) continue;
    await withTx(db, async (tx) => {
      await run(tx);
      await tx.query("insert into schema_migrations (name) values ($1)", [name]);
    });
    applied.push(name);
  }
  return applied;
}
