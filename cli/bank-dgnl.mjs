// Đưa câu Toán của đề thi ĐGNL trong thư viện vào ngân hàng câu hỏi.
// Chỉ phần Toán (theo đúng chốt của Alpha 03/12): PHẦN 2. TOÁN HỌC +
// mục 2.1. LOGIC, PHÂN TÍCH SỐ LIỆU (máy chủ tự chặn câu phi Toán).
// Chạy: node bank-dgnl.mjs [--dry-run]
// Dùng phiên owner của CLI (ht dang-nhap). Mỗi câu: addLibraryQuestionToBank.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HT = fileURLToPath(new URL("./ht.mjs", import.meta.url));
const NODE = process.execPath;
const DRY = process.argv.includes("--dry-run");

const MATH = ["TOÁN", "MATH", "LOGIC", "PHÂN TÍCH SỐ LIỆU", "ĐỊNH LƯỢNG", "ĐẠI SỐ", "HÌNH HỌC", "GIẢI TÍCH", "XÁC SUẤT", "THỐNG KÊ"];
const NONMATH = ["NGỮ VĂN", "TIẾNG VIỆT", "TIẾNG ANH", "NGÔN NGỮ", "LỊCH SỬ", "ĐỊA", "SUY LUẬN", "VẬT LÝ", "HÓA HỌC", "SINH HỌC", "KHOA HỌC"];

function isNonMath(section) {
  if (!section) return false;
  const parts = section.split(" › ").map((p) => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const upper = (parts[i] ?? "").toLocaleUpperCase("vi");
    if (MATH.some((m) => upper.includes(m))) return false;
    if (NONMATH.some((m) => upper.includes(m))) return true;
  }
  return false;
}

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

const GRADE = "Ôn thi ĐGNL";
const LESSON_MATH = "Toán học";
const LESSON_LOGIC = "Logic, phân tích số liệu";

const lib = await runHt(["goi", "listExamLibrary", "--json", "-"], "{}");
const exams = (lib.exams ?? []).filter((e) => e.examType === "ĐGNL");
console.log(`Đề ĐGNL trong thư viện: ${exams.length}`);

let total = 0, banked = 0, already = 0, failed = 0;
const failReasons = new Map();
const failSamples = [];
for (const exam of exams) {
  const detail = await runHt(["goi", "getExamLibraryItem", "--json", "-"], JSON.stringify({ id: exam.id }));
  const questions = detail.questions ?? [];
  for (const q of questions) {
    if (q.bankQuestionId) { already++; continue; }
    if (isNonMath(q.section)) continue;
    total++;
    const lesson = (q.section ?? "").includes("2.1. LOGIC") ? LESSON_LOGIC : LESSON_MATH;
    if (DRY) { banked++; continue; }
    try {
      const res = await runHt(["goi", "addLibraryQuestionToBank", "--json", "-"], JSON.stringify({
        libraryQuestionId: q.id, grade: GRADE, lesson, level: q.level,
      }));
      if (res.alreadyAdded) already++;
      else banked++;
    } catch (e) {
      failed++;
      const msg = String(e.message ?? e).slice(0, 160);
      failReasons.set(msg, (failReasons.get(msg) ?? 0) + 1);
      if (failSamples.length < 15) failSamples.push(`đề ${exam.id} câu id ${q.id} [${q.section ?? "?"}]: ${msg}`);
    }
  }
  console.log(`- ${exam.title}: ${questions.length} câu (đã xử lý tới đây: đưa ${banked}, có sẵn ${already}, lỗi ${failed})`);
}
console.log(`\nKẾT QUẢ: ứng viên Toán ${total} | đưa vào ngân hàng ${banked} | đã có sẵn ${already} | lỗi ${failed}`);
if (failReasons.size) {
  console.log("Lý do lỗi:");
  for (const [msg, n] of [...failReasons.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${n}× ${msg}`);
  console.log("Ví dụ:");
  for (const s of failSamples) console.log("  - " + s);
}
