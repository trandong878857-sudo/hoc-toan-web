// Điều tra 3 nhóm còn lại sau đợt bổ sung đáp án:
// (a) 3 câu draft vẫn không có đáp án (DĐGVT 05, 13; ĐGNL L4)
// (b) DĐGVT 21: file mới tách 22 câu, thư viện chỉ có 21 câu
// (c) mẫu essay->short_answer (DĐGVT 01 câu 19)
// Chạy trên debian-2: node dieu-tra-thieu-dap-an.mjs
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

const NEW = "/tmp/nhap-de-tex-v2/";
const OLD = "/tmp/nhap-de-tex/";

// (a) câu nào trong file mới vẫn không có đáp án
for (const f of ["DĐGVT 05.GHK1 TTHPT PHAN BỘI CHÂU  năm 2026-2027.tex",
                 "DĐGVT 13.GK1 THPT LINH TRUNG TPHCM  năm 2026-2027.tex",
                 "ĐGNL - DeOnTap - L4 - DACT.tex"]) {
  const drafts = await analyze(NEW + f);
  console.log(`\n== ${f}: ${drafts.length} câu`);
  drafts.forEach((d, i) => {
    if (!String(d.answerTex ?? "").trim()) {
      console.log(`  câu ${i + 1} [${d.questionType}] không đáp án — đề: ${(d.promptTex ?? "").replace(/\s+/g, " ").slice(0, 120)}`);
    }
  });
}

// (b) DĐGVT 21: cũ vs mới
const old21 = await analyze(OLD + "DĐGVT 21.KSCL THCS-THPT NGUYỄN KHUYẾN TPHCM  năm 2026-2027.tex");
const new21 = await analyze(NEW + "DĐGVT 21.KSCL THCS-THPT NGUYỄN KHUYẾN TPHCM  năm 2026-2027.tex");
console.log(`\n== DĐGVT 21: cũ ${old21.length} câu, mới ${new21.length} câu`);
const n = Math.max(old21.length, new21.length);
for (let i = 0; i < n; i++) {
  const o = old21[i], w = new21[i];
  const op = (o?.promptTex ?? "").replace(/\s+/g, " ").slice(0, 70);
  const wp = (w?.promptTex ?? "").replace(/\s+/g, " ").slice(0, 70);
  const mark = op === wp ? "  " : "!!";
  console.log(`${mark} vị trí ${i + 1}: cũ[${o?.questionType ?? "-"}] ${op}`);
  if (op !== wp) console.log(`   mới[${w?.questionType ?? "-"}] ${wp}`);
}

// (c) mẫu essay -> short_answer: DĐGVT 01 câu 19
const lib = await runHt(["goi", "listExamLibrary", "--json", "-"], "{}");
const exam = (lib.exams ?? []).find((e) => e.title.startsWith("DĐGVT 01"));
const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: exam.id }));
const cur = detail.questions.find((q) => q.position === 19);
const drafts01 = await analyze(NEW + "DĐGVT 01.KSCL THCS-THPT NGUYỄN KHUYẾN TPHCM  năm 2026-2027.tex");
const d19 = drafts01[18];
console.log(`\n== DĐGVT 01 câu 19 trong thư viện: type=${cur.questionType}, answer=${JSON.stringify(cur.answerTex)}, đề: ${(cur.promptTex ?? "").replace(/\s+/g, " ").slice(0, 100)}`);
console.log(`   trong file mới: type=${d19.questionType}, answer=${JSON.stringify(d19.answerTex)}, giải thích: ${(d19.explanationTex ?? "").replace(/\s+/g, " ").slice(0, 100)}`);
