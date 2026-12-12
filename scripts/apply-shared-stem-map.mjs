// Áp bản đồ đề chung (shared-stem-map.json) vào DB.
//
// Điền shared_stem_tex cho câu thư viện (khớp theo đề + số câu) và câu
// ngân hàng liên kết qua library_exam_questions.bank_question_id.
// CHỈ ghi khi ô hiện tại trống hoặc trùng nội dung mới — ô đã có nội dung
// KHÁC thì báo conflict và bỏ qua (không ghi đè sửa tay của giáo viên,
// chạy lại cũng an toàn). Chạy khô (--dry-run) chỉ báo cáo, không ghi.
//
// Chạy trong container, SAU KHI áp migration 0047 (cột shared_stem_tex
// phải tồn tại — script tự kiểm tra và dừng nếu chưa có):
//   docker exec hoc-toan-app bun /app/scripts/apply-shared-stem-map.mjs \
//     --db /app/app.db --map /app/scripts/shared-stem-map.json --dry-run
//   docker exec hoc-toan-app bun /app/scripts/apply-shared-stem-map.mjs \
//     --db /app/app.db --map /app/scripts/shared-stem-map.json --write
import { readFileSync } from "node:fs";
import { Database } from "bun:sqlite";

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function normExamTitle(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const dbPath = argValue("--db") ?? "/app/app.db";
const mapPath = argValue("--map") ?? "/app/scripts/shared-stem-map.json";
const write = process.argv.includes("--write");
if (!write && !process.argv.includes("--dry-run")) {
  console.error("Hãy chọn --dry-run (chỉ báo cáo) hoặc --write (ghi thật).");
  process.exit(2);
}

const db = new Database(dbPath, { readonly: !write });
const hasColumn = (table) => {
  const rows = db.query(`SELECT name FROM pragma_table_info(?)`).all(table);
  return rows.some((row) => row.name === "shared_stem_tex");
};
if (!hasColumn("bank_questions") || !hasColumn("library_exam_questions")) {
  console.error("DB chưa có cột shared_stem_tex — hãy áp migration 0047 trước.");
  process.exit(2);
}

const map = JSON.parse(readFileSync(mapPath, "utf8"));
const exams = db.query("SELECT id, title FROM library_exams").all();
const byNormTitle = new Map();
for (const exam of exams) {
  const key = normExamTitle(exam.title);
  if (!byNormTitle.has(key)) byNormTitle.set(key, []);
  byNormTitle.get(key).push(exam);
}
const libRows = db.query("SELECT id, exam_id, position, bank_question_id, shared_stem_tex FROM library_exam_questions").all();
const libByExamPos = new Map(libRows.map((row) => [`${row.exam_id}\u0000${row.position}`, row]));
const bankStem = new Map(db.query("SELECT id, shared_stem_tex FROM bank_questions").all().map((row) => [row.id, row.shared_stem_tex ?? ""]));

const updateLib = write ? db.prepare("UPDATE library_exam_questions SET shared_stem_tex = ? WHERE id = ?") : null;
const updateBank = write ? db.prepare("UPDATE bank_questions SET shared_stem_tex = ? WHERE id = ?") : null;

let libFilled = 0;
let libAlready = 0;
let bankFilled = 0;
let bankAlready = 0;
let libMissing = 0;
let conflicts = 0;
const problems = [];

const apply = () => {
  for (const file of map.files ?? []) {
    const matches = byNormTitle.get(file.examTitleNorm) ?? [];
    if (matches.length !== 1) {
      problems.push(`${file.file}: khớp được ${matches.length} đề với tên chuẩn hoá "${file.examTitleNorm}" — bỏ qua file này, cần ánh xạ tay.`);
      continue;
    }
    const exam = matches[0];
    for (const stem of file.stems ?? []) {
      const lib = libByExamPos.get(`${exam.id}\u0000${stem.number}`);
      if (!lib) {
        libMissing += 1;
        problems.push(`${file.file} Câu ${stem.number}: không có câu thư viện ở vị trí ${stem.number} trong đề "${exam.title}" (id ${exam.id}).`);
        continue;
      }
      const currentLib = lib.shared_stem_tex ?? "";
      if (currentLib && currentLib !== stem.stemTex) {
        conflicts += 1;
        problems.push(`${file.file} Câu ${stem.number}: câu thư viện id ${lib.id} đã có đề chung khác — giữ nguyên, không ghi đè.`);
      } else if (currentLib === stem.stemTex) {
        libAlready += 1;
      } else {
        if (write) updateLib.run(stem.stemTex, lib.id);
        lib.shared_stem_tex = stem.stemTex;
        libFilled += 1;
      }
      if (lib.bank_question_id !== null && lib.bank_question_id !== undefined) {
        const currentBank = bankStem.get(lib.bank_question_id) ?? "";
        if (currentBank && currentBank !== stem.stemTex) {
          conflicts += 1;
          problems.push(`${file.file} Câu ${stem.number}: câu ngân hàng #${lib.bank_question_id} đã có đề chung khác — giữ nguyên, không ghi đè.`);
        } else if (currentBank === stem.stemTex) {
          bankAlready += 1;
        } else {
          if (write) updateBank.run(stem.stemTex, lib.bank_question_id);
          bankStem.set(lib.bank_question_id, stem.stemTex);
          bankFilled += 1;
        }
      }
    }
    for (const u of file.uncertain ?? []) {
      problems.push(`${file.file}: KHỐI KHÔNG CHẮC ${u.start}–${u.end} — ${u.reason} (chưa điền, cần duyệt tay).`);
    }
  }
};

if (write) {
  const tx = db.transaction(apply);
  tx();
  db.query("PRAGMA wal_checkpoint(TRUNCATE)").get();
} else {
  apply();
}

console.log(write ? "ĐÃ GHI:" : "CHẾ ĐỘ KHÔ (chưa ghi gì):");
console.log(`- Câu thư viện được điền đề chung: ${libFilled} (đã có sẵn đúng nội dung: ${libAlready})`);
console.log(`- Câu ngân hàng được điền đề chung: ${bankFilled} (đã có sẵn đúng nội dung: ${bankAlready})`);
console.log(`- Mục trong bản đồ không có câu thư viện tương ứng: ${libMissing}`);
console.log(`- Conflict (đã có đề chung khác, giữ nguyên): ${conflicts}`);
if (problems.length) {
  console.log(`\nCần xem lại (${problems.length}):`);
  for (const problem of problems) console.log(`- ${problem}`);
} else {
  console.log("\nKhông có vấn đề nào cần xem lại.");
}
