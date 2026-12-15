// Nhập dữ liệu chẩn đoán Gemini trả về (JSONL từng lô) vào
// question_adaptive_meta. Mặc định chỉ điền chỗ trống, không ghi đè.
//   bun run scripts/import-diagnosis-package.ts --in=diagnoses-0001.jsonl [--dry-run] [--force]
// Mỗi dòng: {questionSource,questionId,questionType,formulaSummaryTex,diagnoses:[...]}
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseWrongDiagnoses, validateDiagnosisEntries, type DiagnosisQuestionType } from "../server/src/adaptive/wrongDiagnosis";

const inArg = process.argv.find((a) => a.startsWith("--in="));
if (!inArg) { console.error("Thiếu --in=<file|thư mục JSONL>"); process.exit(2); }
const inputPath = inArg.split("=").slice(1).join("=");
const dryRun = process.argv.includes("--dry-run");
const force = process.argv.includes("--force");
const dbPath = process.env.APP_DB_PATH || "./app.db";
const files = statSync(inputPath).isDirectory()
  ? readdirSync(inputPath).filter((f) => f.endsWith(".jsonl")).sort().map((f) => join(inputPath, f))
  : [inputPath];
const db = new Database(dbPath);
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
const safeOptions = (json: string | null) => {
  try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
function loadQuestion(source: string, id: number) {
  if (source === "bank") return db.query("SELECT question_type,options_json,answer_tex FROM bank_questions WHERE id=?").get(id) as any;
  if (source === "library") return db.query("SELECT question_type,options_json,answer_tex FROM library_exam_questions WHERE id=?").get(id) as any;
  if (source === "lesson") {
    const row = db.query("SELECT correct_index FROM questions WHERE id=?").get(id) as any;
    return row ? { question_type: "multiple_choice", options_json: '["A","B","C","D"]',
      answer_tex: String.fromCharCode(65 + Math.max(0, Math.min(3, Number(row.correct_index) || 0))) } : null;
  }
  return null;
}
let scanned = 0, valid = 0, updated = 0, skippedExisting = 0, skippedBenchmark = 0, skippedNoData = 0;
const errors: Array<{ file: string; line: number; key: string; errors: string[] }> = [];
const update = db.query(`UPDATE question_adaptive_meta
  SET distractor_reasons_json=?, formula_summary_tex=CASE WHEN ?<>'' AND (formula_summary_tex='' OR ? = 1) THEN ? ELSE formula_summary_tex END
  WHERE question_source=? AND question_id=?`);
const insert = db.query(`INSERT INTO question_adaptive_meta
  (question_source,question_id,distractor_reasons_json,formula_summary_tex) VALUES (?,?,?,?)
  ON CONFLICT(question_source,question_id) DO NOTHING`);
for (const file of files) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim());
  lines.forEach((line, index) => {
    scanned += 1;
    let record: any;
    try { record = JSON.parse(line); } catch {
      errors.push({ file, line: index + 1, key: "?", errors: ["JSON hỏng"] }); return;
    }
    if (record.benchmark === true && !process.argv.includes("--include-benchmark")) { skippedBenchmark += 1; return; }
    const source = String(record.questionSource ?? ""), id = Number(record.questionId);
    const key = `${source}:${id}`;
    const question = loadQuestion(source, id);
    if (!question) { errors.push({ file, line: index + 1, key, errors: ["không tìm thấy câu hỏi"] }); return; }
    const questionType = question.question_type as DiagnosisQuestionType;
    if (record.questionType && record.questionType !== questionType) {
      errors.push({ file, line: index + 1, key, errors: [`questionType lệch: file=${record.questionType} db=${questionType}`] }); return;
    }
    const diagnoses = Array.isArray(record.diagnoses) ? record.diagnoses : [];
    // Essay: diagnoses rỗng là đúng hướng dẫn; không có formula thì không có gì để nhập.
    if (questionType === "essay" && diagnoses.length === 0 && !String(record.formulaSummaryTex ?? "").trim()) {
      valid += 1; skippedNoData += 1; return;
    }
    const validation = questionType === "essay" && diagnoses.length === 0
      ? { ok: true, errors: [] as string[] }
      : validateDiagnosisEntries({
        questionType, entries: diagnoses,
        options: safeOptions(question.options_json), correctAnswer: question.answer_tex,
      });
    if (!validation.ok) { errors.push({ file, line: index + 1, key, errors: validation.errors }); return; }
    valid += 1;
    const meta = db.query("SELECT distractor_reasons_json,formula_summary_tex FROM question_adaptive_meta WHERE question_source=? AND question_id=?")
      .get(source, id) as any;
    const hasExisting = meta && parseWrongDiagnoses(meta.distractor_reasons_json).length > 0;
    if (hasExisting && !force) { skippedExisting += 1; return; }
    if (!dryRun) {
      const formula = String(record.formulaSummaryTex ?? "").trim().slice(0, 2000);
      if (meta) update.run(JSON.stringify(diagnoses), formula, force ? 1 : 0, formula, source, id);
      else insert.run(source, id, JSON.stringify(diagnoses), formula);
    }
    updated += 1;
  });
}
db.close();
console.log(JSON.stringify({ files: files.length, scanned, valid, updated, skippedExisting, skippedBenchmark, skippedNoData, dryRun, force, errorCount: errors.length, errors: errors.slice(0, 50) }, null, 2));
if (errors.length) process.exitCode = 1;
