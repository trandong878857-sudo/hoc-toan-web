// Dọn dữ liệu kiểm thử 0036 (email @example.com) khỏi DB live.
// Chạy trong container: bun /tmp/cleanup-0036.mjs
import { Database } from "bun:sqlite";

const db = new Database(process.env.APP_DB || "/app/app.db");
const teacherIds = db.query("SELECT id FROM teachers WHERE email LIKE '%@example.com'").all().map((r) => r.id);
const studentIds = db.query("SELECT id FROM students WHERE email LIKE '%@example.com'").all().map((r) => r.id);
const linkIds = teacherIds.length
  ? db.query(`SELECT id FROM exam_share_links WHERE owner_id IN (${teacherIds.map(() => "?").join(",")})`).all(...teacherIds).map((r) => r.id)
  : [];
const attemptIds = linkIds.length
  ? db.query(`SELECT id FROM exam_attempts WHERE link_id IN (${linkIds.map(() => "?").join(",")})`).all(...linkIds).map((r) => r.id)
  : [];
const examIds = teacherIds.length
  ? db.query(`SELECT id FROM generated_exams WHERE owner_id IN (${teacherIds.map(() => "?").join(",")})`).all(...teacherIds).map((r) => r.id)
  : [];
const matrixIds = teacherIds.length
  ? db.query(`SELECT id FROM exam_matrices WHERE owner_id IN (${teacherIds.map(() => "?").join(",")})`).all(...teacherIds).map((r) => r.id)
  : [];
const del = (sql, ...params) => db.query(sql).run(...params).changes;
let n = 0;
for (const id of attemptIds) n += del("DELETE FROM exam_attempt_answers WHERE attempt_id = ?", id);
for (const id of attemptIds) n += del("DELETE FROM exam_attempts WHERE id = ?", id);
for (const id of studentIds) n += del("DELETE FROM student_exam_answers WHERE student_id = ?", id);
for (const id of linkIds) n += del("DELETE FROM exam_share_links WHERE id = ?", id);
for (const id of examIds) n += del("DELETE FROM generated_exam_questions WHERE exam_id = ?", id);
for (const id of examIds) n += del("DELETE FROM generated_exams WHERE id = ?", id);
for (const id of matrixIds) n += del("DELETE FROM exam_matrix_rows WHERE matrix_id = ?", id);
for (const id of matrixIds) n += del("DELETE FROM exam_matrices WHERE id = ?", id);
if (teacherIds.length) n += del(`DELETE FROM bank_questions WHERE owner_id IN (${teacherIds.map(() => "?").join(",")})`, ...teacherIds);
if (teacherIds.length) n += del(`DELETE FROM bank_lessons WHERE owner_id IN (${teacherIds.map(() => "?").join(",")})`, ...teacherIds);
for (const id of studentIds) n += del("DELETE FROM class_memberships WHERE student_id = ?", id);
for (const id of studentIds) n += del("DELETE FROM student_sessions WHERE student_id = ?", id);
n += del("DELETE FROM student_login_codes WHERE email LIKE '%@example.com'");
for (const id of studentIds) n += del("DELETE FROM students WHERE id = ?", id);
for (const id of teacherIds) n += del("DELETE FROM teacher_sessions WHERE teacher_id = ?", id);
for (const id of teacherIds) n += del("DELETE FROM teacher_login_codes WHERE teacher_id = ?", id);
for (const id of teacherIds) n += del("DELETE FROM teachers WHERE id = ?", id);
console.log(`cleaned teachers=${teacherIds.length} students=${studentIds.length} links=${linkIds.length} attempts=${attemptIds.length} exams=${examIds.length} rows=${n}`);
console.log("teachers now:", db.query("SELECT count(*) AS c FROM teachers").get().c,
  "students now:", db.query("SELECT count(*) AS c FROM students").get().c,
  "links now:", db.query("SELECT count(*) AS c FROM exam_share_links").get().c,
  "attempts now:", db.query("SELECT count(*) AS c FROM exam_attempts").get().c,
  "attempt_answers now:", db.query("SELECT count(*) AS c FROM exam_attempt_answers").get().c);
console.log("fk_check:", JSON.stringify(db.query("PRAGMA foreign_key_check").all()));
