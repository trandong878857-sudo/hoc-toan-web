import { Database } from "bun:sqlite"; import { drizzle } from "drizzle-orm/bun-sqlite"; import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path"; import * as schema from "./schema"; import { wrapSqliteTurboV60 } from "./systemTurboKernelV60";
let cachedMigrationSqls: string[] | null = null; let cachedMigratedTemplateBytes: Uint8Array | null = null; function loadAllMigrationSqls(): string[] {
  if (cachedMigrationSqls) return cachedMigrationSqls; const dir = join(import.meta.dir, "..", "..", "drizzle");
  const files = readdirSync(dir).filter((item) => item.endsWith(".sql")).sort();
  cachedMigrationSqls = files.map((name) => readFileSync(join(dir, name), "utf8")); return cachedMigrationSqls; }
function getMigratedTemplateBytes(): Uint8Array { if (cachedMigratedTemplateBytes) return cachedMigratedTemplateBytes; const tpl = new Database(":memory:");
  tpl.exec("PRAGMA secure_delete = ON"); for (const sqlText of loadAllMigrationSqls()) tpl.exec(sqlText); cachedMigratedTemplateBytes = tpl.serialize();
  tpl.close(); return cachedMigratedTemplateBytes; }
export function createMigratedTestDb(opts: { foreignKeys?: boolean; dbRole?: "production_live" | "staging_synthetic" | "legacy_fixture_test" } = {}) {
  let sqlite: Database; try { const bytes = new Uint8Array(getMigratedTemplateBytes()); sqlite = Database.deserialize(bytes); } catch {
    sqlite = new Database(":memory:"); for (const sqlText of loadAllMigrationSqls()) sqlite.exec(sqlText); }
  sqlite.exec("PRAGMA secure_delete = ON"); sqlite.exec(opts.foreignKeys ? "PRAGMA foreign_keys = ON" : "PRAGMA foreign_keys = OFF");
  const role = opts.dbRole ?? "legacy_fixture_test"; sqlite.exec(`UPDATE system_identity SET db_role = '${role}' WHERE id = 1`); wrapSqliteTurboV60(sqlite);
  return { sqlite, db: drizzle(sqlite, { schema }) }; }
