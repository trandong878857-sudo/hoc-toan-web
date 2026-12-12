// Sửa 10 câu có shared_stem_tex bị dính dòng giữ chỗ "(Chưa có đáp án/lời
// giải trong file gốc.)" ở cuối (do bộ tách cũ trích thừa; đã sửa bộ tách
// + build lại bản đồ). Chỉ cập nhật khi stem hiện tại trong DB, sau khi gỡ
// các dòng giữ chỗ ở cuối, KHỚP CHÍNH XÁC stem trong bản đồ mới — mọi
// trường hợp khác đều bỏ qua + liệt kê, không đoán.
// Dùng: bun fix-polluted-stems.mjs --db /app/app.db --map /app/scripts/shared-stem-map.json [--dry-run|--write]
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
function normExamTitle(value) {
  return String(value ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase()
    .replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
}
function stripTrailingPlaceholders(s) {
  const lines = String(s ?? "").split("\n");
  while (lines.length > 0) {
    const last = (lines[lines.length - 1] ?? "").trim();
    if (last === "") { lines.pop(); continue; }
    if (/Chưa có.*trong file gốc/.test(last)) { lines.pop(); continue; }
    break;
  }
  return lines.join("\n").trim();
}

const dbPath = argValue("--db") ?? "/app/app.db";
const mapPath = argValue("--map") ?? "/app/scripts/shared-stem-map.json";
const write = process.argv.includes("--write");
if (!write && !process.argv.includes("--dry-run")) {
  console.error("Hãy chọn --dry-run (chỉ báo cáo) hoặc --write (ghi thật).");
  process.exit(2);
}
const map = JSON.parse(readFileSync(mapPath, "utf-8"));
const db = new Database(dbPath, { readonly: !write });
const exams = db.query("SELECT id, title FROM library_exams").all();
const byNormTitle = new Map();
for (const e of exams) {
  const k = normExamTitle(e.title);
  if (!byNormTitle.has(k)) byNormTitle.set(k, []);
  byNormTitle.get(k).push(e);
}

// 2 nhóm bị dính placeholder (xác định từ kiểm tra bản đồ cũ)
const TARGETS = [
  ["ĐGNL - DeOnTap - L15 - DACT.tex", 21, 25],
  ["ĐGNL - DeOnTap - L6 - DACT.tex", 26, 30],
];
let fixedLib = 0, fixedBank = 0, alreadyOk = 0;
const skipped = [];
for (const [file, start, end] of TARGETS) {
  const entry = map.files.find((f) => f.file === file);
  if (!entry) { skipped.push(`${file}: khong co trong ban do`); continue; }
  const matches = byNormTitle.get(entry.examTitleNorm) ?? [];
  if (matches.length !== 1) { skipped.push(`${file}: khop duoc ${matches.length} de`); continue; }
  const exam = matches[0];
  for (let n = start; n <= end; n++) {
    const stem = (entry.stems.find((s) => s.number === n) || {}).stemTex ?? "";
    if (!stem) { skipped.push(`${file} Q${n}: khong co stem trong ban do`); continue; }
    const lib = db.query("SELECT id, bank_question_id, shared_stem_tex FROM library_exam_questions WHERE exam_id=? AND position=?").get(exam.id, n);
    if (!lib) { skipped.push(`${file} Q${n}: khong co cau thu vien`); continue; }
    for (const [label, table, id, current] of [
      ["lib", "library_exam_questions", lib.id, lib.shared_stem_tex ?? ""],
      ...(lib.bank_question_id ? [["bank", "bank_questions", lib.bank_question_id, db.query("SELECT shared_stem_tex FROM bank_questions WHERE id=?").get(lib.bank_question_id)?.shared_stem_tex ?? ""]] : []),
    ]) {
      if (current === stem) { alreadyOk += 1; continue; }
      if (stripTrailingPlaceholders(current) === stem) {
        if (write) db.query(`UPDATE ${table} SET shared_stem_tex = ? WHERE id = ?`).run(stem, id);
        if (label === "lib") fixedLib += 1; else fixedBank += 1;
        console.log(`${write ? "DA SUA" : "SE SUA"} ${label} ${file} Q${n} (id ${id}): gỡ dòng giữ chỗ cuối stem (${current.length} → ${stem.length} ký tự)`);
      } else {
        skipped.push(`${file} Q${n} ${label} id ${id}: stem hien tai khac ban do khong chi o dong giu cho — khong sua`);
      }
    }
  }
}
console.log(write ? "ĐÃ GHI:" : "CHẾ ĐỘ KHÔ (chưa ghi gì):");
console.log(`- Câu thư viện đã sửa: ${fixedLib} (đã đúng sẵn: ${alreadyOk})`);
console.log(`- Câu ngân hàng đã sửa: ${fixedBank}`);
console.log(`- Bỏ qua: ${skipped.length}`);
for (const s of skipped) console.log(`  - ${s}`);
console.log(`- foreign_key_check: ${JSON.stringify(db.query("PRAGMA foreign_key_check").all())}`);
db.close();
