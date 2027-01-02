const safeParseJsonV605 = (raw, fb) => { try { return JSON.parse(raw); } catch (e) { if (fb !== undefined) return fb; throw e; } };
import { readFileSync } from "node:fs"; import { createHash } from "node:crypto"; import { Database } from "bun:sqlite"; const tag = process.argv[2];
if (!tag) { console.error("Cách dùng: bun apply-migration.mjs <tag> [db] (vd 0047_shared_stem_tex)"); process.exit(2); }
const dbPath = process.argv[3] ?? "/app/app.db"; const drizzleDir = process.env.DRIZZLE_DIR ?? "/app/drizzle";
const sql = readFileSync(`${drizzleDir}/${tag}.sql`, "utf8"); const journal = safeParseJsonV605(readFileSync(`${drizzleDir}/meta/_journal.json`, "utf8"));
const entry = journal.entries.find((e) => e.tag === tag); if (!entry) throw new Error(`Không có entry ${tag} trong drizzle/meta/_journal.json`);
const hash = createHash("sha256").update(sql).digest("hex"); const db = new Database(dbPath); db.exec("PRAGMA foreign_keys=OFF");
const existing = db.query("SELECT hash FROM `__drizzle_migrations` WHERE hash = ?").get(hash); if (existing) {
  console.log(`Migration ${tag} đã áp rồi (hash ${hash}).`); process.exit(0); }
const statements = sql .split("--> statement-breakpoint") .flatMap((chunk) => chunk .split("\n") .filter((line) => !line.trim().startsWith("--")) .join("\n")
      .split(";"),) .map((s) => s.trim()) .filter(Boolean); const ALTER_ADD_COL_RE =
  /^ALTER\s+TABLE\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\s+ADD\s+COLUMN\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\b/i; for (const statement of statements) {
  const m = ALTER_ADD_COL_RE.exec(statement); if (m) { const [, tableName, colName] = m; const cols = db.query(`PRAGMA table_info(\`${tableName}\`)`).all();
    if (cols.some((c) => c.name === colName)) { console.log(`[idempotent] Cột ${tableName}.${colName} đã tồn tại — bỏ qua ALTER TABLE.`); continue; } }
  try { db.exec(statement); } catch (err) { if (m && err instanceof Error && /duplicate column name/i.test(err.message)) {
      console.log(`[idempotent] Bỏ qua lỗi trùng cột cho ${m[1]}.${m[2]}.`); continue; }
    throw err; } }
db.prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)").run(hash, entry.when);
const fkProblems = db.query("PRAGMA foreign_key_check").all(); if (fkProblems.length) {
  console.error("foreign_key_check CÓ VẤN ĐỀ sau migration:", JSON.stringify(fkProblems)); process.exit(1); }
const oldTables = db.query("SELECT name FROM sqlite_master WHERE sql LIKE '%\\_\\_old\\_%' ESCAPE '\\'").all(); if (oldTables.length) {
  console.error("Còn bảng __old_ sau migration:", JSON.stringify(oldTables)); process.exit(1); }
console.log(`Đã áp migration ${tag} (hash ${hash}, when ${entry.when}). foreign_key_check trống.`);
