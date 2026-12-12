// Sửa 2 hình TikZ của đề DĐGVT 02 (id 46) theo ảnh chụp của Alpha 04/12 18:49-18:50:
// Q2878 (sin): nguồn vẽ biên độ 1.6 trong khi đề nói y = 2 sin x và lời giải
//   dùng A(0;-2), B(pi/2;2), C(5pi/2;2), đáp án C = 4pi -> sửa hình về biên độ 2.
// Q2877 (bảng thống kê): nhãn "Thời gian học trực tuyến" rộng hơn ô đầu (0-4.2)
//   nên bị cắt/tràn -> nới ô đầu lên 0-5.0, dồn các cột khoảng lại.
// Mọi thay đổi đi qua action saveExamLibraryQuestion (không sửa DB trực tiếp).
import { execSync, spawnSync } from "node:child_process";

function load(id) {
  const out = execSync(
    `docker exec hoc-toan-app bun -e 'const {Database} = require("bun:sqlite"); const db = new Database("/app/app.db"); console.log(JSON.stringify(db.query("SELECT id, exam_id AS examId, question_type AS questionType, level, prompt_tex AS promptTex, options_json AS optionsJson, answer_tex AS answerTex, explanation_tex AS explanationTex, notes FROM library_exam_questions WHERE id = ${id}").get()));'`,
    { encoding: "utf-8" },
  );
  return JSON.parse(out.trim());
}

function replaceAll(s, pairs) {
  // Lũy tiến: mẫu cũ không còn (đã sửa ở lần chạy trước) thì bỏ qua;
  // cuối cùng kiểm tra giá trị mới phải có mặt.
  for (const [from, to] of pairs) {
    if (s.includes(from)) s = s.split(from).join(to);
  }
  return s;
}

function assertHas(s, needles, what) {
  for (const n of needles) {
    if (!s.includes(n)) throw new Error(what + " thieu: " + JSON.stringify(n));
  }
}

function save(q) {
  const args = {
    id: q.id,
    examId: q.examId,
    questionType: q.questionType,
    level: q.level,
    promptTex: q.promptTex,
    options: JSON.parse(q.optionsJson),
    answerTex: q.answerTex ?? "",
    explanationTex: q.explanationTex ?? "",
    notes: q.notes ?? "",
  };
  const r = spawnSync("/home/lap/bin/ht", ["goi", "saveExamLibraryQuestion", "--json", JSON.stringify(args)], { encoding: "utf-8" });
  const body = (r.stdout || "") + (r.stderr || "");
  // saveExamLibraryQuestion trả {"id": <id-câu>} khi thành công (không có "ok").
  if (!body.includes('"id":')) throw new Error("saveExamLibraryQuestion that bai Q" + q.id + ": " + body.slice(0, 300));
  console.log("saved Q" + q.id);
}

// --- Q2878: biên độ 1.6 -> 2 ---
const q2878 = load(2878);
q2878.promptTex = replaceAll(q2878.promptTex, [
  ["plot (\\x, {1.6*sin(\\x r)})", "plot (\\x, {2*sin(\\x r)})"],
  ["\\coordinate (A) at (0,-1.6);", "\\coordinate (A) at (0,-2);"],
  ["\\coordinate (B) at (1.57,1.6);", "\\coordinate (B) at (1.57,2);"],
  ["\\coordinate (C) at (7.85,1.6);", "\\coordinate (C) at (7.85,2);"],
  ["\\draw[dashed] (-0.3,-1.6) -- (8.3,-1.6);", "\\draw[dashed] (-0.3,-2) -- (8.3,-2);"],
]);
save(q2878);
assertHas(q2878.promptTex, ["2*sin(\\x r)", "(A) at (0,-2)", "(B) at (1.57,2)", "(C) at (7.85,2)", "(-0.3,-2) -- (8.3,-2)"], "Q2878");

// --- Q2877: nới ô đầu 4.2 -> 5.0, dồn cột khoảng ---
const q2877 = load(2877);
q2877.promptTex = replaceAll(q2877.promptTex, [
  ["\\foreach \\x in {4.2, 5.6, 7.0, 8.4, 9.8, 11.2}", "\\foreach \\x in {5.0, 6.3, 7.5, 8.8, 10.1, 11.3}"],
  ["\\node at (2.1,1.125) {\\small Thời gian học trực tuyến};", "\\node at (2.5,1.125) {\\small Thời gian học trực tuyến};"],
  ["\\node at (2.1,0.375) {\\small Số học sinh};", "\\node at (2.5,0.375) {\\small Số học sinh};"],
  ["\\node at (4.9,1.125) {\\small $[10;20)$};", "\\node at (5.65,1.125) {\\small $[10;20)$};"],
  ["\\node at (6.3,1.125) {\\small $[20;30)$};", "\\node at (6.9,1.125) {\\small $[20;30)$};"],
  ["\\node at (7.7,1.125) {\\small $[30;40)$};", "\\node at (8.15,1.125) {\\small $[30;40)$};"],
  ["\\node at (9.1,1.125) {\\small $[40;50)$};", "\\node at (9.45,1.125) {\\small $[40;50)$};"],
  ["\\node at (10.5,1.125) {\\small $[50;60)$};", "\\node at (10.7,1.125) {\\small $[50;60)$};"],
  ["\\node at (11.9,1.125) {\\small $[60;70)$};", "\\node at (11.95,1.125) {\\small $[60;70)$};"],
  ["\\node at (4.9,0.375) {\\small $4$};", "\\node at (5.65,0.375) {\\small $4$};"],
  ["\\node at (6.3,0.375) {\\small $8$};", "\\node at (6.9,0.375) {\\small $8$};"],
  ["\\node at (7.7,0.375) {\\small $14$};", "\\node at (8.15,0.375) {\\small $14$};"],
  ["\\node at (9.1,0.375) {\\small $7$};", "\\node at (9.45,0.375) {\\small $7$};"],
  ["\\node at (10.5,0.375) {\\small $4$};", "\\node at (10.7,0.375) {\\small $4$};"],
  ["\\node at (11.9,0.375) {\\small $5$};", "\\node at (11.95,0.375) {\\small $5$};"],
]);
save(q2877);
assertHas(q2877.promptTex, ["{5.0, 6.3, 7.5, 8.8, 10.1, 11.3}", "(2.5,1.125)", "(2.5,0.375)", "(5.65,1.125)", "(11.95,0.375)"], "Q2877");
console.log("DONE");
