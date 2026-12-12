// Chẩn đoán (chỉ đọc) vì sao khối đề chung không khớp chính xác ở câu nguồn.
// Phân loại từng trường hợp: false positive ("Dựa vào" là lời văn của
// chính câu), lệch TikZ (comment %), khối nằm giữa + "Chọn X." theo sau,
// hay dạng khác. Dùng để quyết định cách xử lý an toàn trước khi ghi.
import { readFileSync } from "node:fs";
import { Database } from "bun:sqlite";

const PAT =
  /(?:^|\s)(?:\\noindent\s*)?(?:\\textbf\s*\{|\\textit\s*\{|\*+)?\s*Dựa vào [^\n]*?để trả lời (?:các câu(?:\s+hỏi)?\s+)?từ\s+(?:câu\s+)?(\d+)\s+(?:đến|tới)\s+(?:câu\s+)?(\d+)/i;

const db = new Database("/app/app.db", { readonly: true });
const map = JSON.parse(readFileSync("/app/scripts/shared-stem-map.json", "utf8"));

function normExamTitle(v) {
  return String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
}
const exams = db.query("SELECT id, title FROM library_exams").all();
const byTitle = new Map();
for (const e of exams) { const k = normExamTitle(e.title); if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(e); }
const lib = db.query("SELECT id, exam_id, position, bank_question_id, prompt_tex, explanation_tex, shared_stem_tex FROM library_exam_questions").all();
const libBy = new Map(lib.map((r) => [`${r.exam_id}\u0000${r.position}`, r]));
const bank = new Map(db.query("SELECT id, prompt_tex, explanation_tex FROM bank_questions").all().map((r) => [r.id, r]));

function groups(stems) {
  const g = [];
  for (const s of [...stems].sort((a, b) => a.number - b.number)) {
    const l = g[g.length - 1];
    if (l && l.stemTex === s.stemTex && l.end === s.number - 1) l.end = s.number;
    else g.push({ start: s.number, end: s.number, stemTex: s.stemTex });
  }
  return g;
}

// Bỏ các dòng comment TeX thuần (dòng mà nội dung sau khoảng trắng đầu
// bắt đầu bằng %) để so sánh đề chung có chứa TikZ.
function stripTexComments(text) {
  return text.split("\n").filter((line) => !/^\s*%/.test(line)).join("\n");
}

function diagnose(text, label, start, end, stemTex) {
  const stem = stemTex.trim();
  if (!text) return `${label}: trường rỗng`;
  const re = new RegExp(PAT.source, "gi");
  const matches = [...text.matchAll(re)];
  if (!matches.length) {
    return text.includes("Dựa vào")
      ? `${label}: có chữ "Dựa vào" nhưng KHÔNG phải dòng tiêu đề đề chung (lời văn của chính câu) — không có khối để dọn`
      : `${label}: không có "Dựa vào" — đã sạch`;
  }
  for (const m of matches) {
    if (Number(m[1]) !== start || Number(m[2]) !== end) continue;
    const afterHeader = (m.index ?? 0) + m[0].length;
    const idx = text.indexOf(stem, afterHeader);
    if (idx < 0) {
      // Thử so khớp sau khi bỏ comment TeX (TikZ trong DB có thêm dòng %).
      const strippedText = stripTexComments(text);
      const strippedStem = stripTexComments(stem);
      const idx2 = strippedText.indexOf(strippedStem, afterHeader);
      if (idx2 >= 0) {
        return `${label}: KHỚP SAU KHI BỎ COMMENT TeX — đề chung trong DB có thêm dòng "%" trong TikZ so với file .tex (cùng nội dung, chỉ khác comment)`;
      }
      const rest = text.slice(afterHeader).replace(/^[\s*}:]+/, "");
      let k = 0;
      while (k < Math.min(rest.length, stem.length) && rest[k] === stem[k]) k++;
      return `${label}: tiêu đề đúng khoảng nhưng NỘI DUNG đề chung lệch tại ký tự ${k} — DB: ${JSON.stringify(rest.slice(Math.max(0, k - 30), k + 60))} | MAP: ${JSON.stringify(stem.slice(Math.max(0, k - 30), k + 60))}`;
    }
    const gap = text.slice(afterHeader, idx);
    if (!/^[\s*}:]*$/.test(gap)) return `${label}: có đề chung nhưng khoảng giữa tiêu đề và đề chung chứa ký tự lạ: ${JSON.stringify(gap)}`;
    const after = text.slice(idx + stem.length);
    if (after.trim() === "") return `${label}: KHỚP CHÍNH XÁC ở cuối trường (lẽ ra đã dọn được — kiểm tra lại)`;
    if (/^\s*\*\*Chọn [A-D]\.\*\*\s*$/.test(after)) return `${label}: KHỚP, nhưng khối nằm GIỮA — sau đề chung còn "**Chọn X.**" (dấu đáp án nằm sau khối)`;
    return `${label}: có đề chung nhưng sau đề chung còn nội dung khác: ${JSON.stringify(after.slice(0, 100))}`;
  }
  return `${label}: có dòng tiêu đề nhưng KHÔNG đúng khoảng ${start}–${end} (khoảng tìm thấy: ${matches.map((m) => `${m[1]}–${m[2]}`).join(", ")})`;
}

for (const f of map.files ?? []) {
  const m = byTitle.get(f.examTitleNorm) ?? [];
  if (m.length !== 1 || !f.stems?.length) continue;
  const exam = m[0];
  for (const g of groups(f.stems)) {
    if (g.start <= 1) continue;
    const src = libBy.get(`${exam.id}\u0000${g.start - 1}`);
    if (!src) continue;
    // Chỉ chẩn đoán những câu nguồn mà bước dọn khô đã bỏ qua: lời giải
    // hoặc đề bài còn chứa "Dựa vào" (các câu đã sạch thì bỏ qua).
    const libHas = (src.explanation_tex ?? "").includes("Dựa vào") || (src.prompt_tex ?? "").includes("Dựa vào");
    const bankRow = src.bank_question_id ? bank.get(src.bank_question_id) : null;
    const bankHas = bankRow ? (bankRow.explanation_tex ?? "").includes("Dựa vào") || (bankRow.prompt_tex ?? "").includes("Dựa vào") : false;
    if (!libHas && !bankHas) continue;
    console.log(`\n### ${f.file} nhóm ${g.start}–${g.end}, câu nguồn ${g.start - 1} (lib ${src.id}${src.bank_question_id ? `, bank #${src.bank_question_id}` : ""})`);
    if (libHas) {
      console.log("  LIB-expl: " + diagnose(src.explanation_tex ?? "", "expl", g.start, g.end, g.stemTex));
      if ((src.prompt_tex ?? "").includes("Dựa vào")) console.log("  LIB-prompt: " + diagnose(src.prompt_tex ?? "", "prompt", g.start, g.end, g.stemTex));
    }
    if (bankHas && bankRow) {
      console.log("  BANK-expl: " + diagnose(bankRow.explanation_tex ?? "", "expl", g.start, g.end, g.stemTex));
      if ((bankRow.prompt_tex ?? "").includes("Dựa vào")) console.log("  BANK-prompt: " + diagnose(bankRow.prompt_tex ?? "", "prompt", g.start, g.end, g.stemTex));
    }
  }
}
console.log("\nHết.");
