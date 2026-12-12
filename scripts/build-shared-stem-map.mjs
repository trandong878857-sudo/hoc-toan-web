// Build bản đồ đề chung (shared stem) từ file .tex gốc.
//
// Chạy lại bộ tách đã sửa đề chung (splitTexQuestionsWithStems) trên từng
// file .tex ĐGNL/VACT + tốt nghiệp, ghi ra shared-stem-map.json:
//   { file, examTitleNorm, questionCount, stems: [{number, stemTex}],
//     uncertain: [{start, end, reason}] }
// Bản đồ này key theo TÊN ĐỀ đã chuẩn hoá (không gắn exam id) — bước áp
// vào DB (apply-shared-stem-map.mjs) mới tra tên đề ra exam id trên DB
// live, để bước build không cần đụng DB.
//
// Chạy ở máy local (không đụng DB):
//   bun run scripts/build-shared-stem-map.mjs [--out <đường dẫn json>]
// Mặc định đọc:
//   ~/workspace/nhap-de-tex/dgnl/*.tex
//   ~/workspace/nhap-de-tex/tot-nghiep/*.tex
//   ~/workspace/user/files/de_thi_thu_vact_lan_1.tex
// In tóm tắt + liệt kê khối đề chung không dám chắc để duyệt tay.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { splitTexQuestionsWithStems } from "../server/src/actions.ts";

const HOME = process.env.HOME ?? "/home/hatch";
const SOURCE_DIRS = [
  join(HOME, "workspace/nhap-de-tex/dgnl"),
  join(HOME, "workspace/nhap-de-tex/tot-nghiep"),
];
const EXTRA_FILES = [join(HOME, "workspace/user/files/de_thi_thu_vact_lan_1.tex")];

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

// Chuẩn hoá tên đề để khớp file .tex với title trong DB: bỏ dấu, thường
// hoá, gạch nối/gạch dưới thành khoảng trắng, gộp khoảng trắng. Cùng hàm
// này dùng ở bước áp (apply-shared-stem-map.mjs) nên hai phía khớp nhau.
export function normExamTitle(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function listTexFiles() {
  const files = [];
  for (const dir of SOURCE_DIRS) {
    for (const name of readdirSync(dir).sort()) {
      if (/\.tex$/i.test(name)) files.push(join(dir, name));
    }
  }
  for (const file of EXTRA_FILES) files.push(file);
  return files;
}

const outPath = argValue("--out") ?? join(new URL(".", import.meta.url).pathname, "shared-stem-map.json");
const result = { generatedAt: new Date().toISOString(), files: [] };
let totalStems = 0;
let totalUncertain = 0;

// Ánh xạ tay cho khối đề chung bị lệch số (shared-stem-remaps.json,
// Alpha duyệt từng mục): khối tiêu đề ghi khoảng `from` nhưng đoạn văn
// thực tế thuộc khoảng `to`. Build dùng stemTex của khối `from` để gắn
// cho các câu `to`, ghi `headerRange` vào từng mục stem để bước dọn biết
// tiêu đề gốc ghi khoảng nào, và bỏ khối khỏi danh sách không chắc.
let remaps = [];
try {
  const raw = JSON.parse(readFileSync(join(new URL(".", import.meta.url).pathname, "shared-stem-remaps.json"), "utf8"));
  remaps = raw.remaps ?? [];
} catch { remaps = []; }

for (const file of listTexFiles()) {
  const name = file.split("/").pop() ?? file;
  const source = readFileSync(file, "utf8");
  const { questions, blocks } = splitTexQuestionsWithStems(source);
  // Áp ánh xạ tay (nếu file này có mục remap): gắn stem của khối `from`
  // cho các câu `to`, ghi lại để bước áp + bước dọn dùng đúng khoảng.
  const remapped = [];
  const headerRangeByNumber = new Map();
  for (const remap of remaps.filter((r) => r.file === name)) {
    const block = blocks.find((b) => b.start === remap.from[0] && b.end === remap.from[1]);
    if (!block) {
      console.log(`  REMAP KHÔNG TÌM THẤY KHỐI: ${name} ${remap.from[0]}–${remap.from[1]} — bỏ qua, giữ nguyên khối không chắc (nếu có).`);
      continue;
    }
    const targets = [];
    let ok = true;
    for (let n = remap.to[0]; n <= remap.to[1]; n += 1) {
      const q = questions.find((qq) => qq.number === n);
      if (!q) { console.log(`  REMAP THIẾU CÂU: ${name} câu ${n} không có trong đề — bỏ qua remap.`); ok = false; break; }
      if (q.sharedStemTex && q.sharedStemTex !== block.stemTex) { console.log(`  REMAP CONFLICT: ${name} câu ${n} đã có đề chung khác — bỏ qua remap.`); ok = false; break; }
      targets.push(q);
    }
    if (!ok) continue;
    for (const q of targets) {
      q.sharedStemTex = block.stemTex;
      headerRangeByNumber.set(q.number, [remap.from[0], remap.from[1]]);
    }
    block.remapped = true;
    remapped.push({ from: remap.from, to: remap.to, reason: remap.reason });
    console.log(`  REMAP: ${name} khối ${remap.from[0]}–${remap.from[1]} -> câu ${remap.to[0]}–${remap.to[1]} (${targets.length} câu)`);
  }
  const stems = questions
    .filter((q) => q.sharedStemTex.trim())
    .map((q) => {
      const entry = { number: q.number, stemTex: q.sharedStemTex };
      const hr = headerRangeByNumber.get(q.number);
      if (hr) entry.headerRange = hr;
      return entry;
    });
  const uncertain = blocks
    .filter((b) => b.uncertain && !b.remapped)
    .map((b) => ({ start: b.start, end: b.end, reason: b.uncertain, stemPreview: b.stemTex.slice(0, 120) }));
  totalStems += stems.length;
  totalUncertain += uncertain.length;
  const examTitleNorm = normExamTitle(name.replace(/\.tex$/i, ""));
  result.files.push({ file: name, examTitleNorm, questionCount: questions.length, stems, uncertain, remapped });
  console.log(`${name}: ${questions.length} câu, ${stems.length} câu có đề chung, ${uncertain.length} khối không chắc`);
  for (const u of uncertain) {
    console.log(`  KHÔNG CHẮC: ${name} — khối ${u.start}–${u.end}: ${u.reason}`);
  }
}

writeFileSync(outPath, JSON.stringify(result, null, 2), "utf8");
console.log(`\nTổng: ${result.files.length} file, ${totalStems} câu có đề chung, ${totalUncertain} khối không chắc.`);
console.log(`Đã ghi ${outPath}`);
