// Sửa tay 3 câu mà bộ tách thuần code không đọc được đáp án:
// - DĐGVT 05 câu 13 (id 311): câu Đ/S nhưng các ý a)-d) viết trần (không có
//   enumerate) nên bộ tách gọi là essay. Lời giải ghi rõ a) SAI, b) ĐÚNG,
//   c) ĐÚNG, d) SAI -> true_false, đáp án "SĐĐS".
// - DĐGVT 13 câu 8 (id 482): TN dùng \choiceOne{...} (bộ tách chỉ biết
//   \choiceTwo/\choiceFour) nên gọi là essay. Đáp án C. Tách 4 phương án
//   ra khỏi \choiceOne, đề chỉ giữ phần thân câu hỏi.
// - ĐGNL L4 câu 72 (id 1023): như trên, mỗi phương án là một bảng tabular.
//   Đáp án D.
// Chạy trên debian-2: node sua-3-cau-tay.mjs (cần phiên owner).
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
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

async function analyze(path) {
  const tex = readFileSync(path, "utf8");
  const parsed = await runHt(["goi", "analyzeQuestionSource", "--json", "-"],
    JSON.stringify({ sourceKind: "tex", texSource: tex, parseMode: "code", keepAllQuestions: true }));
  return parsed?.drafts ?? [];
}

// Tách 4 nhóm {...} sau \choiceOne{ — đếm độ sâu ngoặc nhọn.
function choiceOneOptions(segment) {
  const start = segment.indexOf("\\choiceOne");
  if (start < 0) return null;
  let i = segment.indexOf("{", start);
  const opts = [];
  while (opts.length < 4 && i >= 0) {
    let depth = 0;
    let j = i;
    for (; j < segment.length; j++) {
      if (segment[j] === "{") depth++;
      else if (segment[j] === "}") { depth--; if (depth === 0) break; }
    }
    if (depth !== 0) return null;
    opts.push(segment.slice(i + 1, j));
    i = segment.indexOf("{", j + 1);
  }
  return opts.length === 4 ? { stem: segment.slice(0, start), options: opts } : null;
}

function cleanPrompt(p) {
  return String(p ?? "").replace(/\\choiceOne[\s\S]*$/, "").replace(/\\textbf\{\s*$/, "").trim();
}

const NEW = "/tmp/nhap-de-tex-v2/";

// --- DĐGVT 05 câu 13 -> true_false "SĐĐS"
{
  const drafts = await analyze(NEW + "DĐGVT 05.GHK1 TTHPT PHAN BỘI CHÂU  năm 2026-2027.tex");
  const d = drafts[12];
  const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: 8 }));
  const cur = detail.questions.find((q) => q.position === 13);
  const r = await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
    id: cur.id, examId: 8, questionType: "true_false", level: cur.level,
    promptTex: cleanPrompt(cur.promptTex), options: [],
    answerTex: "SĐĐS",
    explanationTex: String(d.explanationTex ?? "").trim() || String(cur.explanationTex ?? ""),
    notes: String(cur.notes ?? ""),
  }));
  console.log("DĐGVT 05 câu 13 -> true_false SĐĐS, id", r.id);
}

// --- DĐGVT 13 câu 8 -> multiple_choice, đáp án C
{
  const drafts = await analyze(NEW + "DĐGVT 13.GK1 THPT LINH TRUNG TPHCM  năm 2026-2027.tex");
  const d = drafts[7];
  const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: 16 }));
  const cur = detail.questions.find((q) => q.position === 8);
  const parsed = choiceOneOptions(cur.promptTex);
  if (!parsed) throw new Error("Không tách được \\choiceOne ở DĐGVT 13 câu 8");
  const r = await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
    id: cur.id, examId: 16, questionType: "multiple_choice", level: cur.level,
    promptTex: cleanPrompt(parsed.stem), options: parsed.options.map((s) => s.trim()),
    answerTex: "C",
    explanationTex: String(d.explanationTex ?? "").trim() || String(cur.explanationTex ?? ""),
    notes: String(cur.notes ?? ""),
  }));
  console.log("DĐGVT 13 câu 8 -> multiple_choice C, id", r.id);
}

// --- ĐGNL L4 câu 72 -> multiple_choice, đáp án D
{
  const drafts = await analyze(NEW + "ĐGNL - DeOnTap - L4 - DACT.tex");
  const d = drafts[71];
  const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: 29 }));
  const cur = detail.questions.find((q) => q.position === 72);
  const parsed = choiceOneOptions(cur.promptTex);
  if (!parsed) throw new Error("Không tách được \\choiceOne ở L4 câu 72");
  const r = await runHt(["goi", "saveExamLibraryQuestion", "--json", "-"], JSON.stringify({
    id: cur.id, examId: 29, questionType: "multiple_choice", level: cur.level,
    promptTex: cleanPrompt(parsed.stem), options: parsed.options.map((s) => s.trim()),
    answerTex: "D",
    explanationTex: String(d.explanationTex ?? "").trim() || String(cur.explanationTex ?? ""),
    notes: String(cur.notes ?? ""),
  }));
  console.log("ĐGNL L4 câu 72 -> multiple_choice D, id", r.id);
}
console.log("Xong 3 câu sửa tay.");
