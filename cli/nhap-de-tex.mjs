// Nhập hàng loạt file .tex (đề thi đã viết theo form mau-de-thi-chuan.tex)
// vào Thư viện đề thi của app Học Toán Online — dạng BẢN NHÁP chờ duyệt.
//   node nhap-de-tex.mjs [--loai "Thi tốt nghiệp THPT"] [--nam-hoc 2026-2027] <file.tex>...
// Mỗi file: tách câu thuần code (analyzeQuestionSource, parseMode=code,
// keepAllQuestions=true — không gọi AI, không tốn lượt) rồi lưu bằng
// createExamLibraryItem với publish=false. Không bao giờ đăng công khai.
// Tên đề lấy từ tên file (bỏ .tex, gạch nối/gạch dưới thành khoảng trắng);
// anh đổi tên lại trong app sau khi duyệt bản nháp cũng được.
import { spawn } from "node:child_process";

// Gọi ht và trả JSON stdout. Dữ liệu lớn (file .tex dài) đi qua stdin
// (--json "-") thay vì dòng lệnh để tránh giới hạn 128KB/đối số của hệ
// thống (spawn E2BIG). Dùng spawn + ghi stdin trực tiếp: execFile với
// tùy chọn input đã từng treo ở bước này.
function runHt(args, stdinText) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(NODE, [HT, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error((stderr || stdout || `ht thoát mã ${code}`).trim().split("\n").slice(-3).join(" ")));
        return;
      }
      try {
        resolvePromise(JSON.parse(stdout));
      } catch {
        reject(new Error("Kết quả từ ht không phải JSON: " + stdout.slice(0, 200)));
      }
    });
    if (stdinText !== undefined) child.stdin.end(stdinText);
    else child.stdin.end();
  });
}
import { readFileSync, existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HT = fileURLToPath(new URL("./ht.mjs", import.meta.url));
const NODE = process.execPath;

function titleFromFile(file) {
  const name = basename(file).replace(/\.tex$/i, "");
  const words = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().split(" ");
  return words.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ") || name;
}

function parseArgs(argv) {
  const flags = { loai: "Thi tốt nghiệp THPT", namHoc: "2026-2027" };
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--loai") flags.loai = argv[++i] ?? flags.loai;
    else if (a === "--nam-hoc") flags.namHoc = argv[++i] ?? flags.namHoc;
    else if (a.startsWith("--")) { console.error("Cờ không biết: " + a); process.exit(2); }
    else files.push(a);
  }
  return { flags, files };
}

const { flags, files } = parseArgs(process.argv.slice(2));
if (!files.length) {
  console.error("Dùng: node nhap-de-tex.mjs [--loai \"Thi tốt nghiệp THPT\"] [--nam-hoc 2026-2027] <file.tex>...");
  process.exit(2);
}

let ok = 0, failCount = 0;
for (const file of files) {
  const path = resolve(file);
  const label = basename(file);
  try {
    if (!existsSync(path)) throw new Error("Không thấy file.");
    const tex = readFileSync(path, "utf8");
    if (tex.trim().length < 10) throw new Error("File TeX quá ngắn/trống.");
    if (tex.length > 200_000) throw new Error(`File dài ${tex.length} ký tự, vượt trần 200.000 của action tách câu — tách làm 2 file nhỏ hơn.`);
    const parsed = await runHt(["goi", "analyzeQuestionSource", "--json", "-", ], JSON.stringify({
      sourceKind: "tex", texSource: tex, parseMode: "code", keepAllQuestions: true,
    }));
    const drafts = parsed?.drafts ?? [];
    if (!drafts.length) throw new Error("Không tách được câu hỏi nào — kiểm tra file có đúng form mẫu (Câu N., đáp án, lời giải) không.");
    const questions = drafts.map((d) => ({
      questionType: d.questionType,
      level: d.level,
      promptTex: d.promptTex,
      options: d.options ?? [],
      answerTex: d.answerTex ?? "",
      explanationTex: d.explanationTex ?? "",
      notes: d.notes ?? "",
      section: d.section ?? "",
    }));
    const title = titleFromFile(file);
    const saved = await runHt(["goi", "createExamLibraryItem", "--json", "-", ], JSON.stringify({
      title, examType: flags.loai, school: "", province: "",
      schoolYear: flags.namHoc, publish: false, questions,
    }));
    ok++;
    console.log(`OK  ${label} -> "${title}" — ${questions.length} câu, id thư viện ${saved.id} (bản nháp)`);
  } catch (e) {
    failCount++;
    console.log(`LOI ${label} — ${e.message}`);
  }
}
console.log(`\nXong: ${ok} đề vào thư viện (bản nháp), ${failCount} file lỗi.`);
process.exit(failCount ? 1 : 0);
