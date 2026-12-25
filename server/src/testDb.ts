import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";

let cachedMigrationSqls: string[] | null = null;

function loadAllMigrationSqls(): string[] {
  if (cachedMigrationSqls) return cachedMigrationSqls;
  const dir = join(import.meta.dir, "..", "..", "drizzle");
  const files = readdirSync(dir)
    .filter((item) => item.endsWith(".sql"))
    .sort();
  cachedMigrationSqls = files.map((name) => readFileSync(join(dir, name), "utf8"));
  return cachedMigrationSqls;
}

/**
 * Dựng DB SQLite :memory: từ toàn bộ chuỗi migration drizzle/0000..latest
 * để mọi unit test luôn khớp 100% với Drizzle schema hiện hành, không bị thiếu
 * cột (như commitment_completed, province, owner_approved...) khi schema mở rộng.
 */
export function createMigratedTestDb(opts: { foreignKeys?: boolean } = {}) {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA secure_delete = ON");
  for (const sqlText of loadAllMigrationSqls()) {
    sqlite.exec(sqlText);
  }
  sqlite.exec(opts.foreignKeys ? "PRAGMA foreign_keys = ON" : "PRAGMA foreign_keys = OFF");
  return { sqlite, db: drizzle(sqlite, { schema }) };
}
