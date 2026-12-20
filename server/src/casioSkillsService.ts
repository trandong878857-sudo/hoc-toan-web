// Kỹ năng bấm máy Casio nền SGK Kết nối tri thức (migration 0072).
// Khởi tạo schema additive idempotent lúc server khởi động (CREATE TABLE
// IF NOT EXISTS / ALTER TABLE ADD COLUMN bọc try-catch) để deploy không
// phải ghi trực tiếp app.db bằng sqlite3 trên host; đồng thời ghi nhận
// hash migration 0072 vào __drizzle_migrations nếu bảng đó tồn tại.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";

export const CASIO_MIGRATION_TAG = "0072_casio_skills_kntt";
export const CASIO_MIGRATION_WHEN = 1797575000000;

type AnyDrizzleDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

const initializedDbs = new WeakSet<object>();

function tryRun(d: AnyDrizzleDb, q: ReturnType<typeof sql>): void {
  try {
    d.run(q);
  } catch {
    // Cột/bảng/index đã tồn tại — additive, bỏ qua.
  }
}

export function ensureCasioSkillsSchema(db: unknown, drizzleDir?: string): void {
  if (!db || typeof db !== "object") return;
  if (initializedDbs.has(db)) return;
  const d = db as AnyDrizzleDb;
  if (typeof d.run !== "function") return;
  initializedDbs.add(db);

  for (const alterSql of [
    sql`ALTER TABLE bank_questions ADD COLUMN has_casio_guide integer DEFAULT 0 NOT NULL`,
    sql`ALTER TABLE bank_questions ADD COLUMN casio_skill_code text`,
    sql`ALTER TABLE bank_questions ADD COLUMN storefront_featured integer DEFAULT 0 NOT NULL`,
    sql`ALTER TABLE bank_questions ADD COLUMN certainty_level text`,
    sql`ALTER TABLE bank_questions ADD COLUMN disclaimer_short text DEFAULT '' NOT NULL`,
    sql`ALTER TABLE bank_questions ADD COLUMN disclaimer_tex text DEFAULT '' NOT NULL`,
    sql`ALTER TABLE bank_questions ADD COLUMN external_code text`,
  ]) {
    tryRun(d, alterSql);
  }
  tryRun(d, sql`CREATE UNIQUE INDEX IF NOT EXISTS bank_questions_external_code_unique ON bank_questions (external_code)`);
  tryRun(d, sql`CREATE INDEX IF NOT EXISTS bank_questions_casio_skill_code_idx ON bank_questions (casio_skill_code)`);
  tryRun(
    d,
    sql`
      CREATE TABLE IF NOT EXISTS casio_skills (
        id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        skill_code text NOT NULL,
        slug text DEFAULT '' NOT NULL,
        title text NOT NULL,
        grade integer NOT NULL,
        chapter_title text DEFAULT '' NOT NULL,
        lesson_title text DEFAULT '' NOT NULL,
        showcase_model text DEFAULT '580' NOT NULL,
        certainty_level text DEFAULT 'exact' NOT NULL,
        disclaimer_short text DEFAULT '' NOT NULL,
        disclaimer_tex text DEFAULT '' NOT NULL,
        expected_tex text DEFAULT '' NOT NULL,
        keys580_json text DEFAULT '[]' NOT NULL,
        keys880_json text DEFAULT '[]' NOT NULL,
        steps580_tex text DEFAULT '' NOT NULL,
        steps880_tex text DEFAULT '' NOT NULL,
        tip_tex text DEFAULT '' NOT NULL,
        video_url text DEFAULT '' NOT NULL,
        drive_file_id text DEFAULT '' NOT NULL,
        drive_view_url text DEFAULT '' NOT NULL,
        duration_sec real DEFAULT 0 NOT NULL,
        sample_question_external_code text DEFAULT '' NOT NULL,
        sample_bank_question_id integer REFERENCES bank_questions(id) ON DELETE SET NULL,
        is_active integer DEFAULT 1 NOT NULL,
        storefront_featured integer DEFAULT 0 NOT NULL,
        sort_order integer DEFAULT 0 NOT NULL,
        created_at integer NOT NULL,
        updated_at integer NOT NULL
      )
    `,
  );
  tryRun(d, sql`CREATE UNIQUE INDEX IF NOT EXISTS casio_skills_skill_code_unique ON casio_skills (skill_code)`);

  // Ghi nhận migration vào __drizzle_migrations (hash sha256 của file SQL
  // trong drizzle/ như các migration trước) — chỉ khi đọc được file.
  try {
    if (typeof d.all !== "function") return;
    const hasTable = d.all<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations' LIMIT 1`,
    )[0];
    if (!hasTable) return;
    const dir = drizzleDir ?? join(import.meta.dir, "..", "..", "drizzle");
    const sqlPath = join(dir, `${CASIO_MIGRATION_TAG}.sql`);
    if (!existsSync(sqlPath)) return;
    const hash = createHash("sha256").update(readFileSync(sqlPath, "utf8")).digest("hex");
    const existing = d.all<{ hash: string }>(
      sql`SELECT hash FROM __drizzle_migrations WHERE hash = ${hash} LIMIT 1`,
    )[0];
    if (!existing) {
      d.run(sql`INSERT INTO __drizzle_migrations (hash, created_at) VALUES (${hash}, ${CASIO_MIGRATION_WHEN})`);
    }
  } catch {
    // Không chặn khởi động server vì sổ migration.
  }
}

export function parseCasioKeys(json: string): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}
