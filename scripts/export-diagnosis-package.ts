// Xuất toàn bộ câu hỏi (bank/library/lesson) thành gói JSONL chia lô
// để Gemini sinh chẩn đoán lỗi sai. Không gọi AI, không sửa DB.
//   APP_DB_PATH=/app/app.db bun run scripts/export-diagnosis-package.ts --out=/tmp/goi-chan-doan --chunk=200
import { Database } from "bun:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const outArg = process.argv.find((a) => a.startsWith("--out="));
const chunkArg = process.argv.find((a) => a.startsWith("--chunk="));
const outDir = outArg ? outArg.split("=")[1]! : "/tmp/goi-chan-doan-gemini";
const chunkSize = Math.max(20, Math.min(1000, Number(chunkArg?.split("=")[1] ?? 200) || 200));
const dbPath = process.env.APP_DB_PATH || "./app.db";
const db = new Database(dbPath, { readonly: true });
const safeOptions = (json: string | null) => {
  try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};
type Row = Record<string, unknown>;
const records: Row[] = [];
for (const row of db.query(`SELECT b.id,b.grade,b.lesson,b.question_type,b.level,b.prompt_tex,b.options_json,b.answer_tex,b.explanation_tex,b.shared_stem_tex,
  m.knowledge_codes_json,m.difficulty_level,m.expected_time_ms,m.distractor_reasons_json,m.formula_summary_tex
  FROM bank_questions b LEFT JOIN question_adaptive_meta m ON m.question_source='bank' AND m.question_id=b.id ORDER BY b.id`).all() as Row[]) {
  records.push({ questionSource: "bank", questionId: row.id, questionType: row.question_type,
    grade: row.grade, lesson: row.lesson, level: row.level, sharedStemTex: row.shared_stem_tex,
    promptTex: row.prompt_tex, options: safeOptions(row.options_json as string),
    answerTex: row.answer_tex, explanationTex: row.explanation_tex,
    knowledgeCodesJson: row.knowledge_codes_json ?? "[]", difficultyLevel: row.difficulty_level ?? row.level,
    expectedTimeMs: row.expected_time_ms ?? null,
    existingDiagnosesJson: row.distractor_reasons_json ?? "[]", existingFormulaSummaryTex: row.formula_summary_tex ?? "" });
}
for (const row of db.query(`SELECT q.id,q.exam_id,q.position,q.question_type,q.level,q.prompt_tex,q.options_json,q.answer_tex,q.explanation_tex,q.shared_stem_tex,q.bank_question_id,e.title exam_title,e.exam_type,
  m.knowledge_codes_json,m.difficulty_level,m.expected_time_ms,m.distractor_reasons_json,m.formula_summary_tex
  FROM library_exam_questions q JOIN library_exams e ON e.id=q.exam_id
  LEFT JOIN question_adaptive_meta m ON m.question_source='library' AND m.question_id=q.id ORDER BY q.id`).all() as Row[]) {
  records.push({ questionSource: "library", questionId: row.id, questionType: row.question_type,
    examId: row.exam_id, examTitle: row.exam_title, examType: row.exam_type, position: row.position,
    bankQuestionId: row.bank_question_id, level: row.level, sharedStemTex: row.shared_stem_tex,
    promptTex: row.prompt_tex, options: safeOptions(row.options_json as string),
    answerTex: row.answer_tex, explanationTex: row.explanation_tex,
    knowledgeCodesJson: row.knowledge_codes_json ?? "[]", difficultyLevel: row.difficulty_level ?? row.level,
    expectedTimeMs: row.expected_time_ms ?? null,
    existingDiagnosesJson: row.distractor_reasons_json ?? "[]", existingFormulaSummaryTex: row.formula_summary_tex ?? "" });
}
for (const row of db.query(`SELECT q.id,q.prompt,q.option_a,q.option_b,q.option_c,q.option_d,q.correct_index,q.explanation,q.topic,l.title lesson_title,c.grade,
  m.knowledge_codes_json,m.difficulty_level,m.expected_time_ms,m.distractor_reasons_json,m.formula_summary_tex
  FROM questions q JOIN lessons l ON l.id=q.lesson_id JOIN courses c ON c.id=l.course_id
  LEFT JOIN question_adaptive_meta m ON m.question_source='lesson' AND m.question_id=q.id ORDER BY q.id`).all() as Row[]) {
  records.push({ questionSource: "lesson", questionId: row.id, questionType: "multiple_choice",
    grade: row.grade, lesson: row.lesson_title, topic: row.topic, level: 2, sharedStemTex: "",
    promptTex: row.prompt, options: [row.option_a, row.option_b, row.option_c, row.option_d],
    answerTex: String.fromCharCode(65 + Math.max(0, Math.min(3, Number(row.correct_index) || 0))),
    explanationTex: row.explanation, knowledgeCodesJson: row.knowledge_codes_json ?? "[]",
    difficultyLevel: row.difficulty_level ?? 2, expectedTimeMs: row.expected_time_ms ?? null,
    existingDiagnosesJson: row.distractor_reasons_json ?? "[]", existingFormulaSummaryTex: row.formula_summary_tex ?? "" });
}
db.close();
mkdirSync(outDir, { recursive: true });
const chunks: Array<{ file: string; count: number; firstKey: string; lastKey: string }> = [];
for (let i = 0; i < records.length; i += chunkSize) {
  const part = records.slice(i, i + chunkSize);
  const name = `questions-${String(chunks.length + 1).padStart(4, "0")}.jsonl`;
  writeFileSync(join(outDir, name), part.map((r) => JSON.stringify(r)).join("\n") + "\n");
  chunks.push({ file: name, count: part.length,
    firstKey: `${part[0]!.questionSource}:${part[0]!.questionId}`,
    lastKey: `${part[part.length - 1]!.questionSource}:${part[part.length - 1]!.questionId}` });
}
const byType: Record<string, number> = {};
const bySource: Record<string, number> = {};
for (const r of records) {
  byType[String(r.questionType)] = (byType[String(r.questionType)] ?? 0) + 1;
  bySource[String(r.questionSource)] = (bySource[String(r.questionSource)] ?? 0) + 1;
}
writeFileSync(join(outDir, "manifest.json"), JSON.stringify({
  generatedAt: new Date().toISOString(), total: records.length, chunkSize, byType, bySource, chunks,
}, null, 2));
console.log(JSON.stringify({ outDir, total: records.length, chunks: chunks.length, byType, bySource }));
