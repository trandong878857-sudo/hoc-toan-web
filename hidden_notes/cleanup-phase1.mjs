// Dọn dữ liệu kiểm thử Giai đoạn 1 (email @example.com) khỏi DB live.
// Chạy trong container: bun /tmp/cleanup-phase1.mjs
import { Database } from "bun:sqlite";

const db = new Database(process.env.APP_DB || "/app/app.db");
const teacherIds = db.query("SELECT id FROM teachers WHERE email LIKE '%@example.com'").all().map((r) => r.id);
const studentIds = db.query("SELECT id FROM students WHERE email LIKE '%@example.com'").all().map((r) => r.id);
const courseIds = teacherIds.length
  ? db.query(`SELECT id FROM courses WHERE owner_id IN (${teacherIds.map(() => "?").join(",")})`).all(...teacherIds).map((r) => r.id)
  : [];
const del = (sql, ...params) => db.query(sql).run(...params).changes;
let n = 0;
for (const id of courseIds) n += del("DELETE FROM class_memberships WHERE course_id = ?", id);
for (const id of studentIds) n += del("DELETE FROM class_memberships WHERE student_id = ?", id);
for (const id of courseIds) n += del("DELETE FROM courses WHERE id = ?", id);
for (const id of teacherIds) n += del("DELETE FROM teacher_sessions WHERE teacher_id = ?", id);
for (const id of teacherIds) n += del("DELETE FROM teacher_login_codes WHERE teacher_id = ?", id);
for (const id of teacherIds) n += del("DELETE FROM teachers WHERE id = ?", id);
for (const id of studentIds) n += del("DELETE FROM student_sessions WHERE student_id = ?", id);
n += del("DELETE FROM student_login_codes WHERE email LIKE '%@example.com'");
for (const id of studentIds) n += del("DELETE FROM students WHERE id = ?", id);
console.log(`cleaned teachers=${teacherIds.length} students=${studentIds.length} courses=${courseIds.length} rows=${n}`);
console.log("teachers now:", db.query("SELECT count(*) AS c FROM teachers").get().c,
  "students now:", db.query("SELECT count(*) AS c FROM students").get().c,
  "courses now:", db.query("SELECT count(*) AS c FROM courses").get().c);
