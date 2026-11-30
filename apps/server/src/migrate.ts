// Applies migrations/*.sql in name order, each once, each in its own transaction,
// then the code migrations below (data changes SQL can't compute), also once each.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hexToChoices, withArmorGfx } from "@mybrute/engine";
import { config } from "./config";
import { withTx, type Db, type Tx } from "./db";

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

const CODE_MIGRATIONS: [string, (tx: Tx) => Promise<void>][] = [
  ["code_010_armor_gfx", armorGfx],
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
