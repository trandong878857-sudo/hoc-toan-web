const safeParseJsonV605 = (raw, fb) => { try { return JSON.parse(raw); } catch (e) { if (fb !== undefined) return fb; throw e; } };
import { Database } from "bun:sqlite"; import { readFileSync } from "node:fs"; const MAP_PATH = process.argv[2] || "/app/scripts/shared-stem-map.json";
const DB_PATH = process.argv[3] || "/app/app.db"; const GROUPS = [["ĐGNL - DeOnTap - L10 - DACT.tex", 94, 96], ["ĐGNL - DeOnTap - L11 - DACT.tex", 95, 98],
  ["ĐGNL - DeOnTap - L12 - DACT.tex", 91, 94], ["ĐGNL - DeOnTap - L12 - DACT.tex", 95, 98], ["ĐGNL - DeOnTap - L15 - DACT.tex", 21, 25],
  ["ĐGNL - DeOnTap - L3 - DACT.tex", 18, 20], ["ĐGNL - DeOnTap - L6 - DACT.tex", 26, 30], ["ĐGNL - DeOnTap - L6 - DACT.tex", 91, 94],
  ["ĐGNL - DeOnTap - L6 - DACT.tex", 95, 98], ["ĐGNL - DeOnTap - L7 - DACT.tex", 91, 94], ["ĐGNL - DeOnTap - L8 - DACT.tex", 91, 93],
  ["ĐGNL - DeOnTap - L8 - DACT.tex", 94, 96], ["ĐGNL - DeOnTap - L9 - DACT.tex", 91, 93], ["ĐGNL - DeOnTap - L9 - DACT.tex", 94, 96],];
const norm = (s) => (s || "").replace(/\s+/g, " ").trim(); function normExamTitle(value) { return String(value ?? "") .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") .replace(/đ/g, "d") .replace(/Đ/g, "D") .toLowerCase() .replace(/[-_]/g, " ") .replace(/\s+/g, " ") .trim(); }
const map = safeParseJsonV605(readFileSync(MAP_PATH, "utf-8")); const db = new Database(DB_PATH, { readonly: true });
const exams = db.query("SELECT id, title FROM library_exams").all(); const byNormTitle = new Map(); for (const e of exams) { const k = normExamTitle(e.title);
  if (!byNormTitle.has(k)) byNormTitle.set(k, []); byNormTitle.get(k).push(e); }
for (const [file, start, end] of GROUPS) { const entry = map.files.find((f) => f.file === file);
  if (!entry) { console.log(`${file} ${start}–${end}: KHONG CO TRONG MAP`); continue; }
  const stems = entry.stems.filter((s) => s.number >= start && s.number <= end);
  if (!stems.length) { console.log(`${file} ${start}–${end}: khong co stem`); continue; }
  const stem = stems[0].stemTex; const matches = byNormTitle.get(entry.examTitleNorm) ?? [];
  if (matches.length !== 1) { console.log(`${file} ${start}–${end}: khop duoc ${matches.length} de`); continue; }
  const exam = matches[0]; const probe = norm(stem).slice(0, 60);
  const qs = db.query("SELECT position, id, prompt_tex, explanation_tex, bank_question_id FROM library_exam_questions WHERE exam_id=? ORDER BY position").all(exam.id);
  const hits = []; for (const q of qs) { for (const field of ["prompt_tex", "explanation_tex"]) { if (norm(q[field] || "").includes(probe)) {
        hits.push(`lib pos ${q.position} (id ${q.id}) ${field}${q.bank_question_id ? " bank #" + q.bank_question_id : ""}`); } } }
  const headerProbe = `trả lời từ câu ${start} đến câu ${end}`; const headerHits = []; for (const q of qs) {
    for (const field of ["prompt_tex", "explanation_tex"]) { if ((q[field] || "").includes(headerProbe)) headerHits.push(`lib pos ${q.position} ${field}`); } }
  console.log(`${file} ${start}–${end} (de ${exam.id}): stem o [${hits.join(" | ") || "KHONG TIM THAY"}]; header o [${headerHits.join(" | ") || "khong co"}]`);
}
db.close();
