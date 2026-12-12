// Bổ sung đáp án cho các câu đang thiếu trong Thư viện đề thi, từ file .tex
// đã được Gemini điền đủ đáp án (thư mục TEX_DA_BO_SUNG_DAP_AN).
//   node bo-sung-dap-an.mjs <thư-mục-chứa-.tex>
// Nguyên tắc: CHỈ chạm vào câu đang thiếu đáp án; câu đã có đáp án thì giữ
// nguyên toàn bộ (đề bài, phương án, lời giải cũ) — không để bản Gemini ghi
// đè dữ liệu đã đúng. Khớp đề theo tên đã chuẩn hóa; số câu tách được phải
// bằng số câu trong thư viện thì mới cập nhật, khác là bỏ qua file đó.
// Mỗi câu thiếu: tách lại bằng analyzeQuestionSource (thuần code) rồi cập
// nhật answerTex + explanationTex qua saveExamLibraryQuestion (giữ nguyên
// các trường còn lại của câu). Cần phiên owner (ht dang-nhap).
import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const HT = fileURLToPath(new URL("./ht.mjs", import.meta.url));
const NODE = process.execPath;

// Gọi ht, dữ liệu lớn đi qua stdin (--json "-") để tránh giới hạn 128KB/đối
// số (spawn E2BIG). Dùng spawn + ghi stdin trực tiếp: execFile với tùy
// chọn input đã từng treo ở bước này.
function runHt(args, stdinText) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(NODE, [HT, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (c) => { stdout += c; });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (c) => { stderr += c; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error((stderr || stdout || `ht thoát mã ${code}`).trim().split("\n").slice(-3).join(" ")));
        return;
      }
      try { resolvePromise(JSON.parse(stdout)); }
      catch { reject(new Error("Kết quả từ ht không phải JSON: " + stdout.slice(0, 200))); }
    });
    if (stdinText !== undefined) child.stdin.end(stdinText);
    else child.stdin.end();
  });
}

function titleFromFile(file) {
  const name = basename(file).replace(/\.tex$/i, "");
  const words = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().split(" ");
  return words.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ") || name;
}

// Chuẩn hóa để khớp tên đề: bỏ hoa/thường, bỏ mọi ký tự không phải chữ/số.
function norm(s) {
  return String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

const dir = process.argv[2];
if (!dir) { console.error("Dùng: node bo-sung-dap-an.mjs <thư-mục-chứa-.tex>"); process.exit(2); }
const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".tex")).sort();
if (!files.length) { console.error("Không có file .tex nào trong " + dir); process.exit(2); }

const lib = await runHt(["goi", "listExamLibrary", "--json", "-"], "{}");
const exams = lib.exams ?? [];
const byNorm = new Map();
for (const e of exams) {
  const k = norm(e.title);
  if (!byNorm.has(k)) byNorm.set(k, []);
  byNorm.get(k).push(e);
}

let totalUpdated = 0, totalStillMissing = 0, totalSkipped = 0;
const problems = [];
for (const file of files) {
  const path = join(dir, file);
  const tex = readFileSync(path, "utf8");
  if (tex.length > 200_000) { problems.push(`${file}: dài ${tex.length} ký tự, vượt trần 200.000 — bỏ qua`); continue; }
  const matches = byNorm.get(norm(titleFromFile(file))) ?? [];
  if (matches.length !== 1) { problems.push(`${file}: khớp ${matches.length} đề trong thư viện — bỏ qua`); continue; }
  const exam = matches[0];
  const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: exam.id }));
  const existing = detail.questions ?? [];
  const parsed = await runHt(["goi", "analyzeQuestionSource", "--json", "-"], JSON.stringify({
    sourceKind: "tex", texSource: tex, parseMode: "code", keepAllQuestions: true,
  }));
  const drafts = parsed?.drafts ?? [];
  if (drafts.length !== existing.length) {
    problems.push(`${file}: tách được ${drafts.length} câu, thư viện có ${existing.length} câu — bỏ qua`);
    continue;
  }
  let updated = 0, stillMissing = 0, skipped = 0;
  for (let i = 0; i < existing.length; i++) {
    const cur = existing[i];
    const d = drafts[i];
    const curAns = String(cur.answerTex ?? "").trim();
    const newAns = String(d.answerTex ?? "").trim();
    if (curAns) continue; // đã có đáp án — giữ nguyên
    if (!newAns) { stillMissing++; continue; }
    if (d.questionType !== cur.questionType) {
      skipped++;
      problems.push(`${file} câu ${cur.position}: loại câu khác (${cur.questionType} vs ${d.questionType}) — bỏ qua`);
      continue;
    }
    try {
      await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
        id: cur.id, examId: exam.id,
        questionType: cur.questionType, level: cur.level,
        promptTex: cur.promptTex, options: cur.options ?? [],
        answerTex: newAns,
        explanationTex: String(d.explanationTex ?? "").trim() || String(cur.explanationTex ?? ""),
        notes: String(cur.notes ?? ""),
      }));
      updated++;
    } catch (e) {
      skipped++;
      problems.push(`${file} câu ${cur.position}: lỗi lưu — ${String(e.message ?? e).slice(0, 150)}`);
    }
  }
  totalUpdated += updated; totalStillMissing += stillMissing; totalSkipped += skipped;
  console.log(`- ${file} -> "${exam.title}" (id ${exam.id}): bổ sung ${updated} đáp án, còn thiếu ${stillMissing}, bỏ qua ${skipped}`);
}
console.log(`\nKẾT QUẢ: bổ sung ${totalUpdated} đáp án | còn thiếu ${totalStillMissing} | bỏ qua/lỗi ${totalSkipped}`);
if (problems.length) {
  console.log("Vấn đề:");
  for (const p of problems.slice(0, 40)) console.log("  - " + p);
}
