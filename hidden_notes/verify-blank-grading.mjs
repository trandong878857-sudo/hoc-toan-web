// Kiểm chứng sửa lỗi chấm câu bỏ trống (gradeShareRow + submitGeneratedExam):
// câu không chọn gì trước đây bị tính là chọn phương án đầu (Number("")===0)
// nên đúng nếu đáp án là A. Chạy trong container: bun verify-blank-grading.mjs
// Test 1: nộp trắng 90 câu VACT -> điểm phải 0.
// Test 2: làm đúng 1 câu -> điểm phải 11 (round(1000/90)).
const BASE = "http://127.0.0.1:3000";
const TOKEN = "9941f19dd57dabd9ef2465d649b518b9d95d";
const { Database } = require("bun:sqlite");

async function call(action, args) {
  const r = await fetch(BASE + "/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, args, actionCallId: "verify-blank-" + Date.now() + Math.random() }),
  });
  const j = await r.json();
  if (j.error) throw new Error(action + ": " + JSON.stringify(j.error).slice(0, 300));
  return j.data;
}

let pass = 0, fail = 0;
function check(name, ok, detail) {
  console.log((ok ? "PASS" : "FAIL") + " " + name + (detail !== undefined ? " — " + detail : ""));
  if (ok) pass++; else fail++;
}

// Test 1: nộp trắng
const a = await call("startExamAttempt", { token: TOKEN, guestName: "Kiểm thử trống", guestClass: "Kiểm thử" });
const s1 = await call("submitExamAttempt", { attemptId: a.attemptId, guestToken: a.guestToken });
check("nộp trắng 90 câu -> 0 điểm", s1.score === 0, "score=" + s1.score + ", total=" + s1.total);

// Test 2: làm đúng đúng 1 câu
const b = await call("startExamAttempt", { token: TOKEN, guestName: "Kiểm thử 1 câu", guestClass: "Kiểm thử" });
const db = new Database(process.env.APP_DB || "/app/app.db");
const att = db.query("SELECT option_order_json FROM exam_attempts WHERE id=?").get(b.attemptId);
const orders = JSON.parse(att.option_order_json);
const q0 = b.questions[0];
const q = db.query("SELECT answer_tex FROM library_exam_questions WHERE id=?").get(q0.questionId);
const correctIndex = "ABCD".indexOf(String(q.answer_tex || "").trim().toUpperCase());
const order = orders[String(q0.questionId)] ?? [0, 1, 2, 3];
const displayed = order.indexOf(correctIndex);
const saved = await call("saveExamAnswer", { attemptId: b.attemptId, questionId: q0.questionId, selectedValue: String(displayed), guestToken: b.guestToken });
const s2 = await call("submitExamAttempt", { attemptId: b.attemptId, guestToken: b.guestToken });
check("làm đúng 1/90 câu -> 11 điểm", s2.score === 11, "score=" + s2.score + ", saved=" + JSON.stringify(saved));
console.log(`\nKết quả: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
