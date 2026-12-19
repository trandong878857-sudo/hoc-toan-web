// Áp một migration SQL lên DB của app (chạy TRONG container).
//
// Đọc file drizzle/<tag>.sql + entry tương ứng trong
// drizzle/meta/_journal.json, chạy từng statement, rồi chèn hash sha256
// của file SQL + `when` trong journal vào __drizzle_migrations (đúng quy
// ước các migration trước đã dùng). Áp lại lần nữa thì báo đã áp, không
// chạy lại. Chỉ dùng cho migration ADD COLUMN / CREATE INDEX — migration
// rebuild bảng bằng RENAME phải đi kèm kiểm tra legacy_alter_table +
// foreign_key_check riêng (xem AGENTS.md, bẫy 0038/0039).
//
// Chạy trong container, sau khi rsync code mới lên server:
//   docker cp /srv/hoc-toan/scripts/apply-migration.mjs hoc-toan-app:/tmp/apply-migration.mjs
//   docker exec hoc-toan-app bun /tmp/apply-migration.mjs 0047_shared_stem_tex
// foreign_keys để OFF khi áp (bun:sqlite mặc định OFF) để PRAGMA
// legacy_alter_table (nếu migration dùng) không bị vô hiệu.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Database } from "bun:sqlite";

const tag = process.argv[2];
if (!tag) {
  console.error("Cách dùng: bun apply-migration.mjs <tag> [db] (vd 0047_shared_stem_tex)");
  process.exit(2);
}
const dbPath = process.argv[3] ?? "/app/app.db";
// Thư mục drizzle: mặc định /app/drizzle (trong container); test local thì
// đặt DRIZZLE_DIR=./drizzle.
const drizzleDir = process.env.DRIZZLE_DIR ?? "/app/drizzle";
const sql = readFileSync(`${drizzleDir}/${tag}.sql`, "utf8");
const journal = JSON.parse(readFileSync(`${drizzleDir}/meta/_journal.json`, "utf8"));
const entry = journal.entries.find((e) => e.tag === tag);
if (!entry) throw new Error(`Không có entry ${tag} trong drizzle/meta/_journal.json`);
const hash = createHash("sha256").update(sql).digest("hex");

const db = new Database(dbPath);
db.exec("PRAGMA foreign_keys=OFF");
const existing = db.query("SELECT hash FROM `__drizzle_migrations` WHERE hash = ?").get(hash);
if (existing) {
  console.log(`Migration ${tag} đã áp rồi (hash ${hash}).`);
  process.exit(0);
}
// Bỏ dòng comment (-- ...) rồi tách theo mốc statement-breakpoint và dấu ";".
const statements = sql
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
const ALTER_ADD_COL_RE =
  /^ALTER\s+TABLE\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\s+ADD\s+COLUMN\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\b/i;
for (const statement of statements) {
  const m = ALTER_ADD_COL_RE.exec(statement);
  if (m) {
    const [, tableName, colName] = m;
    const cols = db.query(`PRAGMA table_info(\`${tableName}\`)`).all();
    if (cols.some((c) => c.name === colName)) {
      console.log(`[idempotent] Cột ${tableName}.${colName} đã tồn tại — bỏ qua ALTER TABLE.`);
      continue;
    }
  }
  try {
    db.exec(statement);
  } catch (err) {
    if (m && err instanceof Error && /duplicate column name/i.test(err.message)) {
      console.log(`[idempotent] Bỏ qua lỗi trùng cột cho ${m[1]}.${m[2]}.`);
      continue;
    }
    throw err;
  }
}
db.prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)").run(hash, entry.when);
// Kiểm tra sau migration: cột mới phải có + foreign_key_check trống.
const fkProblems = db.query("PRAGMA foreign_key_check").all();
if (fkProblems.length) {
  console.error("foreign_key_check CÓ VẤN ĐỀ sau migration:", JSON.stringify(fkProblems));
  process.exit(1);
}
// BẪY LIKE: `_` là wildcard 1 ký tự trong LIKE nên '%__old_%' khớp cả
// 'holder' (h+old+e) — phải escape `_` thì mới chỉ khớp '__old_' thật.
const oldTables = db.query("SELECT name FROM sqlite_master WHERE sql LIKE '%\\_\\_old\\_%' ESCAPE '\\'").all();
if (oldTables.length) {
  console.error("Còn bảng __old_ sau migration:", JSON.stringify(oldTables));
  process.exit(1);
}
console.log(`Đã áp migration ${tag} (hash ${hash}, when ${entry.when}). foreign_key_check trống.`);
