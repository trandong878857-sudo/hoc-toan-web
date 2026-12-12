// Kiểm tra (chỉ đọc) nội dung lời giải của câu nguồn trước nhóm đề chung.
// Dùng để xem khối đề chung dính trong explanation_tex ở dạng đã lưu nào.
import { Database } from "bun:sqlite";

const db = new Database("/app/app.db", { readonly: true });
const q = (sql, ...args) => db.query(sql).all(...args);

const exams = q("SELECT id, title FROM library_exams WHERE title LIKE '%KTTTL5%'");
console.log("EXAMS KTTTL5:", JSON.stringify(exams));

for (const exam of exams) {
  const rows = q(
    `SELECT id, position, bank_question_id, substr(prompt_tex,1,120) AS prompt_head,
            explanation_tex, shared_stem_tex
     FROM library_exam_questions WHERE exam_id = ? AND position IN (71,72,73,74,20,21,75,76)
     ORDER BY position`,
    exam.id,
  );
  for (const r of rows) {
    console.log(`\n=== exam ${exam.id} position ${r.position} lib_id ${r.id} bank_id ${r.bank_question_id} ===`);
    console.log("PROMPT_HEAD:", r.prompt_head);
    console.log("SHARED_STEM_TEX:", JSON.stringify(r.shared_stem_tex ?? ""));
    console.log("EXPLANATION_TEX:", JSON.stringify(r.explanation_tex ?? ""));
    if (r.bank_question_id) {
      const b = q(
        "SELECT id, substr(prompt_tex,1,120) AS prompt_head, explanation_tex, shared_stem_tex FROM bank_questions WHERE id = ?",
        r.bank_question_id,
      );
      console.log("BANK:", JSON.stringify(b, null, 1));
    }
  }
}
