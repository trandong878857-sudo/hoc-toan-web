// Backfill mã lớp 6 ký tự cho các khóa thật chưa có mã (sau migration 0035).
// Chạy trong container: bun /tmp/backfill-class-codes.mjs
import { Database } from "bun:sqlite";

const db = new Database(process.env.APP_DB || "/app/app.db");
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function randomClassCode() {
  let code = "";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
  return code;
}
const rows = db.query("SELECT id, title FROM courses WHERE is_demo = 0 AND (class_code IS NULL OR class_code = '')").all();
for (const row of rows) {
  let code;
  let tries = 0;
  do {
    code = randomClassCode();
    tries += 1;
  } while (db.query("SELECT 1 FROM courses WHERE class_code = ?").get(code) && tries < 10);
  if (tries >= 10) throw new Error(`Không sinh được mã lớp duy nhất cho khóa ${row.id}`);
  db.query("UPDATE courses SET class_code = ? WHERE id = ?").run(code, row.id);
  console.log(`backfilled course ${row.id} (${row.title}) -> ${code}`);
}
console.log(`done: ${rows.length} course(s)`);
console.log("courses:", JSON.stringify(db.query("SELECT id, title, status, owner_id, class_code, auto_approve FROM courses").all()));
console.log("share_links:", db.query("SELECT count(*) AS c FROM exam_share_links").get().c,
  "attempts:", db.query("SELECT count(*) AS c FROM exam_attempts").get().c,
  "bank_q:", db.query("SELECT count(*) AS c FROM bank_questions").get().c,
  "students:", db.query("SELECT count(*) AS c FROM students").get().c,
  "teachers:", db.query("SELECT count(*) AS c FROM teachers").get().c);
