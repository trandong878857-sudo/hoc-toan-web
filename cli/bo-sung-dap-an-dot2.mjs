// Đợt 2 — xử lý các câu còn lại sau đợt 1 (bo-sung-dap-an.mjs):
// (1) câu thư viện đang là essay nhưng bản mới tách đúng là short_answer
//     (câu TLN trước đây thiếu \dapAn{} nên bộ tách gọi nhầm là essay):
//     cập nhật, ĐỔI loại thành short_answer + đáp án + lời giải.
// (2) file mới hơn thư viện đúng 1 câu ở cuối (DĐGVT 21: câu 22 có trong
//     file gốc nhưng lần nhập đầu bộ tách bỏ sót): thêm câu mới vào cuối đề.
// (3) chạy lại các file còn câu thiếu do lỗi mạng nhất thời (KTTTL3).
// Vẫn giữ nguyên tắc đợt 1: câu đã có đáp án thì không chạm vào.
//   node bo-sung-dap-an-dot2.mjs <thư-mục-chứa-.tex>
import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const HT = fileURLToPath(new URL("./ht.mjs", import.meta.url));
const NODE = process.execPath;

function runHt(args, stdinText) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(NODE, [HT, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = ""; let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (c) => { stdout += c; });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (c) => { stderr += c; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) { reject(new Error((stderr || stdout || `ht thoát mã ${code}`).trim().split("\n").slice(-3).join(" "))); return; }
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
function norm(s) {
  return String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

const dir = process.argv[2];
if (!dir) { console.error("Dùng: node bo-sung-dap-an-dot2.mjs <thư-mục-chứa-.tex>"); process.exit(2); }
const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".tex")).sort();

const lib = await runHt(["goi", "listExamLibrary", "--json", "-"], "{}");
const byNorm = new Map();
for (const e of lib.exams ?? []) {
  const k = norm(e.title);
  if (!byNorm.has(k)) byNorm.set(k, []);
  byNorm.get(k).push(e);
}

let added = 0, updated = 0, typeChanged = 0, stillMissing = 0, skipped = 0;
const problems = [];
for (const file of files) {
  const path = join(dir, file);
  const tex = readFileSync(path, "utf8");
  if (tex.length > 200_000) continue;
  const matches = byNorm.get(norm(titleFromFile(file))) ?? [];
  if (matches.length !== 1) continue;
  const exam = matches[0];
  const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: exam.id }));
  const existing = detail.questions ?? [];
  const parsed = await runHt(["goi", "analyzeQuestionSource", "--json", "-"], JSON.stringify({
    sourceKind: "tex", texSource: tex, parseMode: "code", keepAllQuestions: true,
  }));
  const drafts = parsed?.drafts ?? [];
  let fileAdded = 0, fileUpdated = 0, fileTypeChanged = 0, fileMissing = 0, fileSkipped = 0;
  // Trường hợp file mới hơn đúng 1 câu ở cuối: thêm câu đó vào cuối đề.
  if (drafts.length === existing.length + 1) {
    const extra = drafts[drafts.length - 1];
    if (String(extra.answerTex ?? "").trim()) {
      try {
        await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
          examId: exam.id,
          questionType: extra.questionType, level: extra.level,
          promptTex: extra.promptTex, options: extra.options ?? [],
          answerTex: String(extra.answerTex ?? ""),
          explanationTex: String(extra.explanationTex ?? ""),
          notes: String(extra.notes ?? ""),
        }));
        fileAdded++;
      } catch (e) {
        fileSkipped++;
        problems.push(`${file}: thêm câu cuối lỗi — ${String(e.message ?? e).slice(0, 150)}`);
      }
    } else {
      fileMissing++;
      problems.push(`${file}: câu mới ở cuối không có đáp án — chưa thêm`);
    }
  } else if (drafts.length !== existing.length) {
    continue; // lệch số câu kiểu khác — để điều tra riêng, không đoán
  }
  for (let i = 0; i < existing.length; i++) {
    const cur = existing[i];
    const d = drafts[i];
    const curAns = String(cur.answerTex ?? "").trim();
    const newAns = String(d.answerTex ?? "").trim();
    if (curAns) continue;
    if (!newAns) { fileMissing++; continue; }
    if (d.questionType === cur.questionType) {
      try {
        await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
          id: cur.id, examId: exam.id,
          questionType: cur.questionType, level: cur.level,
          promptTex: cur.promptTex, options: cur.options ?? [],
          answerTex: newAns,
          explanationTex: String(d.explanationTex ?? "").trim() || String(cur.explanationTex ?? ""),
          notes: String(cur.notes ?? ""),
        }));
        fileUpdated++;
      } catch (e) {
        fileSkipped++;
        problems.push(`${file} câu ${cur.position}: lỗi lưu — ${String(e.message ?? e).slice(0, 150)}`);
      }
    } else if (cur.questionType === "essay" && d.questionType === "short_answer") {
      // Câu TLN trước đây thiếu \dapAn{} nên bị gọi là essay; nay đã có đáp án.
      try {
        await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
          id: cur.id, examId: exam.id,
          questionType: "short_answer", level: cur.level,
          promptTex: cur.promptTex, options: cur.options ?? [],
          answerTex: newAns,
          explanationTex: String(d.explanationTex ?? "").trim() || String(cur.explanationTex ?? ""),
          notes: String(cur.notes ?? ""),
        }));
        fileTypeChanged++;
      } catch (e) {
        fileSkipped++;
        problems.push(`${file} câu ${cur.position}: lỗi lưu (đổi essay->short_answer) — ${String(e.message ?? e).slice(0, 150)}`);
      }
    } else {
      fileSkipped++;
      problems.push(`${file} câu ${cur.position}: loại câu khác (${cur.questionType} vs ${d.questionType}) — bỏ qua`);
    }
  }
  added += fileAdded; updated += fileUpdated; typeChanged += fileTypeChanged;
  stillMissing += fileMissing; skipped += fileSkipped;
  if (fileAdded || fileUpdated || fileTypeChanged || fileMissing || fileSkipped) {
    console.log(`- ${file} -> id ${exam.id}: thêm mới ${fileAdded}, bổ sung ${fileUpdated}, đổi essay->TLN ${fileTypeChanged}, còn thiếu ${fileMissing}, bỏ qua ${fileSkipped}`);
  }
}
console.log(`\nKẾT QUẢ ĐỢT 2: thêm câu mới ${added} | bổ sung ${updated} | đổi loại ${typeChanged} | còn thiếu ${stillMissing} | bỏ qua/lỗi ${skipped}`);
if (problems.length) {
  console.log("Vấn đề:");
  for (const p of problems.slice(0, 40)) console.log("  - " + p);
}
