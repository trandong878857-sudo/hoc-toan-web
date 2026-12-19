// Migration helper idempotent cho library_exams.owner_approved (0071)
// Chống sập production SQLite khi DB đã có sẵn cột owner_approved từ runtime
// nhưng bảng __drizzle_migrations mới ghi nhận tới 0070.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type SqliteLike = {
  exec: (sql: string) => unknown;
  query: (sql: string) => {
    all: (...params: (string | number | null)[]) => unknown[];
    get: (...params: (string | number | null)[]) => unknown;
  };
  prepare: (sql: string) => {
    run: (...params: (string | number | null)[]) => unknown;
  };
};

export const MIGRATION_0071_TAG = "0071_library_exam_owner_approved";

function tableHasColumn(sqlite: SqliteLike, tableName: string, colName: string): boolean {
  const safeTable = tableName.replace(/[`"'[\]]/g, "");
  const cols = sqlite.query(`PRAGMA table_info(\`${safeTable}\`)`).all() as Array<{ name?: string }>;
  return cols.some((c) => c.name === colName);
}

function tableExists(sqlite: SqliteLike, tableName: string): boolean {
  const row = sqlite
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
    .get(tableName) as { name?: string } | null;
  return Boolean(row?.name);
}

function readMigrationMeta(
  drizzleDir: string,
  tag: string,
): { sql: string; hash: string; when: number } | null {
  const sqlPath = join(drizzleDir, `${tag}.sql`);
  const journalPath = join(drizzleDir, "meta", "_journal.json");
  if (!existsSync(sqlPath) || !existsSync(journalPath)) return null;
  const sql = readFileSync(sqlPath, "utf8");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries?: Array<{ tag?: string; when?: number }>;
  };
  const entry = journal.entries?.find((e) => e.tag === tag);
  if (!entry || typeof entry.when !== "number") return null;
  const hash = createHash("sha256").update(sql).digest("hex");
  return { sql, hash, when: entry.when };
}

function recordDrizzleMigrationIfNeeded(
  sqlite: SqliteLike,
  drizzleDir: string,
  tag: string,
): { recorded: boolean; hash: string | null } {
  if (!tableExists(sqlite, "__drizzle_migrations")) {
    return { recorded: false, hash: null };
  }
  const meta = readMigrationMeta(drizzleDir, tag);
  if (!meta) return { recorded: false, hash: null };
  const existing = sqlite
    .query("SELECT hash FROM `__drizzle_migrations` WHERE hash = ? LIMIT 1")
    .get(meta.hash) as { hash?: string } | null;
  if (existing?.hash) {
    return { recorded: false, hash: meta.hash };
  }
  sqlite
    .prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)")
    .run(meta.hash, meta.when);
  return { recorded: true, hash: meta.hash };
}

/**
 * Đảm bảo cột `library_exams.owner_approved` tồn tại, backfill an toàn (giữ nguyên toàn bộ
 * đề public của Owner và chuyển đề public chưa duyệt của GV ngoài sang `pending_public`),
 * đồng thời đồng bộ bản ghi 0071 vào `__drizzle_migrations` nếu bảng tồn tại.
 */
export function ensureLibraryOwnerApprovedMigration(
  sqlite: SqliteLike,
  drizzleDir?: string,
): { columnExisted: boolean; migrationRecorded: boolean; hash: string | null } {
  const cols = sqlite.query("PRAGMA table_info(library_exams)").all() as Array<{ name?: string }>;
  if (cols.length === 0) {
    return { columnExisted: false, migrationRecorded: false, hash: null };
  }
  const columnExisted = cols.some((c) => c.name === "owner_approved");
  if (!columnExisted) {
    try {
      sqlite.exec("ALTER TABLE `library_exams` ADD COLUMN `owner_approved` integer DEFAULT 0 NOT NULL");
    } catch (err) {
      if (!(err instanceof Error && /duplicate column name/i.test(err.message))) {
        throw err;
      }
    }
  }
  const hasOwnerId = cols.some((c) => c.name === "owner_id");
  const hasVisibility = cols.some((c) => c.name === "visibility");
  if (hasVisibility) {
    if (hasOwnerId) {
      sqlite.exec(
        "UPDATE `library_exams` SET `owner_approved` = 1 WHERE (`owner_id` = 0 OR `owner_id` IS NULL) AND `visibility` = 'public' AND `owner_approved` = 0",
      );
      sqlite.exec(
        "UPDATE `library_exams` SET `visibility` = 'pending_public', `owner_approved` = 0 WHERE `owner_id` > 0 AND `visibility` = 'public' AND `owner_approved` = 0",
      );
    } else {
      sqlite.exec(
        "UPDATE `library_exams` SET `owner_approved` = 1 WHERE `visibility` = 'public' AND `owner_approved` = 0",
      );
    }
  }
  let migrationRecorded = false;
  let hash: string | null = null;
  if (drizzleDir) {
    const rec = recordDrizzleMigrationIfNeeded(sqlite, drizzleDir, MIGRATION_0071_TAG);
    migrationRecorded = rec.recorded;
    hash = rec.hash;
  }
  return { columnExisted, migrationRecorded, hash };
}

const ALTER_ADD_COL_RE =
  /^ALTER\s+TABLE\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\s+ADD\s+COLUMN\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\b/i;

/**
 * Chạy một file migration Drizzle theo chuẩn idempotent trên SQLite:
 * - Nếu hash đã có trong `__drizzle_migrations` -> bỏ qua.
 * - Với mọi lệnh `ALTER TABLE <table> ADD COLUMN <col>`: kiểm tra `PRAGMA table_info(<table>)` trước,
 *   nếu cột đã tồn tại thì bỏ qua êm ái (không văng `SQLITE_ERROR: duplicate column name`),
 *   vẫn chạy các câu `UPDATE` backfill phía sau và ghi nhận vào `__drizzle_migrations`.
 */
export function applyMigrationFileIdempotent(
  sqlite: SqliteLike,
  tag: string,
  drizzleDir: string,
): { alreadyApplied: boolean; skippedAlterCount: number; hash: string } {
  const meta = readMigrationMeta(drizzleDir, tag);
  if (!meta) {
    throw new Error(`Không tìm thấy migration ${tag} trong ${drizzleDir}`);
  }
  const hasMigrationsTable = tableExists(sqlite, "__drizzle_migrations");
  if (hasMigrationsTable) {
    const existing = sqlite
      .query("SELECT hash FROM `__drizzle_migrations` WHERE hash = ? LIMIT 1")
      .get(meta.hash) as { hash?: string } | null;
    if (existing?.hash) {
      return { alreadyApplied: true, skippedAlterCount: 0, hash: meta.hash };
    }
  }

  const statements = meta.sql
    .split("--> statement-breakpoint")
    .flatMap((chunk) =>
      chunk
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .split(";"),
    )
    .map((s) => s.trim())
    .filter(Boolean);

  let skippedAlterCount = 0;
  for (const statement of statements) {
    const addColMatch = ALTER_ADD_COL_RE.exec(statement);
    if (addColMatch) {
      const tableName = addColMatch[1]!;
      const colName = addColMatch[2]!;
      if (tableHasColumn(sqlite, tableName, colName)) {
        skippedAlterCount += 1;
        continue;
      }
    }
    try {
      sqlite.exec(statement);
    } catch (err) {
      if (addColMatch && err instanceof Error && /duplicate column name/i.test(err.message)) {
        skippedAlterCount += 1;
        continue;
      }
      throw err;
    }
  }

  if (hasMigrationsTable) {
    sqlite
      .prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)")
      .run(meta.hash, meta.when);
  }
  return { alreadyApplied: false, skippedAlterCount, hash: meta.hash };
}
