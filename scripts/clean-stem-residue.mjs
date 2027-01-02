const safeParseJsonV605 = (raw, fb) => { try { return JSON.parse(raw); } catch (e) { if (fb !== undefined) return fb; throw e; } };
import { readFileSync } from "node:fs"; import { Database } from "bun:sqlite"; const SHARED_STEM_HEADER_PATTERN =
  /(?:^|\s)(?:\\noindent\s*)?(?:\\textbf\s*\{|\\textit\s*\{|\*+)?\s*Dựa vào [^\n]*?để trả lời (?:các câu(?:\s+hỏi)?\s+)?từ\s+(?:câu\s+)?(\d+)\s+(?:đến|tới)\s+(?:câu\s+)?(\d+)/i;
function argValue(name) { const index = process.argv.indexOf(name); return index >= 0 ? process.argv[index + 1] : undefined; }
function normExamTitle(value) { return String(value ?? "") .normalize("NFD") .replace(/[̀-ͯ]/g, "") .replace(/đ/g, "d") .replace(/Đ/g, "D") .toLowerCase()
    .replace(/[-_]/g, " ") .replace(/\s+/g, " ") .trim(); }
const dbPath = argValue("--db") ?? "/app/app.db"; const mapPath = argValue("--map") ?? "/app/scripts/shared-stem-map.json";
const write = process.argv.includes("--write"); if (!write && !process.argv.includes("--dry-run")) {
  console.error("Hãy chọn --dry-run (chỉ báo cáo) hoặc --write (ghi thật)."); process.exit(2); }
const db = new Database(dbPath, { readonly: !write }); const fkBefore = db.query("PRAGMA foreign_key_check").all(); if (fkBefore.length) {
  console.error("foreign_key_check KHÔNG trống trước khi làm — dừng:", JSON.stringify(fkBefore)); process.exit(3); }
const map = safeParseJsonV605(readFileSync(mapPath, "utf8")); const exams = db.query("SELECT id, title FROM library_exams").all(); const byNormTitle = new Map();
for (const exam of exams) { const key = normExamTitle(exam.title); if (!byNormTitle.has(key)) byNormTitle.set(key, []); byNormTitle.get(key).push(exam); }
const libRows = db.query("SELECT id, exam_id, position, bank_question_id, prompt_tex, explanation_tex, shared_stem_tex FROM library_exam_questions").all();
const libByExamPos = new Map(libRows.map((row) => [`${row.exam_id}\u0000${row.position}`, row]));
const bankRows = new Map(db.query("SELECT id, prompt_tex, explanation_tex, shared_stem_tex FROM bank_questions").all().map((row) => [row.id, row]));
const updateLib = write ? db.prepare("UPDATE library_exam_questions SET explanation_tex = ?, prompt_tex = ? WHERE id = ?") : null;
const updateBank = write ? db.prepare("UPDATE bank_questions SET explanation_tex = ?, prompt_tex = ? WHERE id = ?") : null; function stripHeaderPunct(s) {
  return s.replace(/^[\s*}:]+/, "").replace(/^\.(?=\s|$)/, "").trim(); }
function stripTrailingPlaceholders(s) { const lines = s.split("\n"); while (lines.length > 0) { const last = (lines[lines.length - 1] ?? "").trim();
    if (last === "") { lines.pop(); continue; }
    if (/Chưa có.*trong file gốc/.test(last)) { lines.pop(); continue; }
    break; }
  return lines.join("\n").trim(); }
function stemAfterHeader(block, matchLength) { const after = block.slice(matchLength); const newlineAt = after.indexOf("\n"); let stem; if (newlineAt >= 0) {
    const sameLine = stripHeaderPunct(after.slice(0, newlineAt));
    if (sameLine) stem = `${sameLine}\n${after.slice(newlineAt + 1)}`.replace(/\\vspace\{[^}]*\}\s*$/, "").trim();
    else stem = after.slice(newlineAt + 1).replace(/\\vspace\{[^}]*\}\s*$/, "").trim(); } else {
    stem = stripHeaderPunct(after).replace(/\\vspace\{[^}]*\}\s*$/, "").trim(); }
  return stripTrailingPlaceholders(stem); }
function stripTexComment(line) { for (let i = 0; i < line.length; i += 1) { if (line[i] === "%" && (i === 0 || line[i - 1] !== "\\")) return line.slice(0, i); }
  return line; }
function stripEmphasisMarkers(text) { let out = ""; for (let i = 0; i < text.length; i += 1) { const ch = text[i]; if (ch === "*") {
      const prev = i > 0 ? text[i - 1] : ""; if (/[A-Za-z0-9\\]/.test(prev)) { out += ch; continue; }
      continue; }
    out += ch; }
  return out; }
function normalizeListEnv(text) { return text .replace(/\\begin\{center\}|\\end\{center\}/g, "\n") .replace(/\\begin\{itemize\}(?:\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{itemize\}/g, "\n") .replace(/\\begin\{enumerate\}(?:\[[^\]]*\])?/g, "\n") .replace(/\\end\{enumerate\}/g, "\n")
    .replace(/\\begin\{tasks\}(?:\s*\([^)]*\))?(?:\s*\[[^\]]*\])?/g, "\n") .replace(/\\end\{tasks\}/g, "\n") .replace(/\\begin\{ex\}(?:\s*\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{ex\}/g, "\n") .replace(/\\task\b\*?/g, "\n") .replace(/\\item\s*/g, "\n- ") .replace(/\\noindent\s*/g, "")
    .replace(/\\vspace\*?\s*\{[^{}]*\}/g, "\n"); }
function normStem(text) { return stripEmphasisMarkers(normalizeListEnv(text) .split("\n") .map((line) => stripTexComment(line).trim())
      .filter((line) => line !== "") .join("\n"),).trim(); }
function removeStemBlock(text, start, end, stemTex) { if (!text) return null; const stem = stemTex.trim(); if (!stem) return null;
  const re = new RegExp(SHARED_STEM_HEADER_PATTERN.source, "gi"); const candidates = []; for (const m of text.matchAll(re)) {
    if (Number(m[1]) !== start || Number(m[2]) !== end) continue; const blockStart = m.index ?? 0; const tail = text.slice(blockStart).replace(/\s+$/, "");
    const markerMatch = tail.match(/\*\*Chọn [A-D]\.\*\*$/); const marker = markerMatch ? markerMatch[0] : "";
    const tailCore = marker ? tail.slice(0, -marker.length) : tail; const stemPart = stemAfterHeader(tailCore, m[0].length);
    if (normStem(stemPart) !== normStem(stem)) continue; const before = text.slice(0, blockStart).trim(); if (before.length < 10) continue;
    candidates.push({ blockStart, before, marker }); }
  if (candidates.length !== 1) return null; const { before, marker } = candidates[0]; return marker ? `${before}\n\n${marker}` : before; }
function groupStems(stems) { const groups = []; for (const s of [...stems].sort((a, b) => a.number - b.number)) { const last = groups[groups.length - 1];
    const hr = s.headerRange ? [s.headerRange[0], s.headerRange[1]] : null; const sameHr = JSON.stringify(hr) === JSON.stringify(last?.headerRange ?? null);
    if (last && last.stemTex === s.stemTex && last.end === s.number - 1 && sameHr) last.end = s.number;
    else groups.push({ start: s.number, end: s.number, stemTex: s.stemTex, headerRange: hr }); }
  return groups; }
let groupsTotal = 0; let groupsGuardSkipped = 0; let libExplCleaned = 0; let libPromptCleaned = 0; let bankExplCleaned = 0; let bankPromptCleaned = 0;
let sourceMissing = 0; let preambleGroups = 0; const problems = []; const cleaned = []; const apply = () => { for (const file of map.files ?? []) {
    const matches = byNormTitle.get(file.examTitleNorm) ?? []; if (!matches.length || (file.stems ?? []).length === 0) {
      if ((file.stems ?? []).length && matches.length !== 1) {
        problems.push(`${file.file}: khớp được ${matches.length} đề với tên "${file.examTitleNorm}" — bỏ qua file này.`); }
      continue; }
    if (matches.length !== 1) { problems.push(`${file.file}: khớp được ${matches.length} đề với tên "${file.examTitleNorm}" — bỏ qua file này.`); continue; }
    const exam = matches[0]; for (const group of groupStems(file.stems ?? [])) { groupsTotal += 1;
      const label = `${file.file} nhóm ${group.start}–${group.end}`; if (group.start <= 1) { preambleGroups += 1;
        problems.push(`${label}: khối nằm trước câu đầu đề (preamble) — không có câu nguồn để dọn.`); continue; }
      const sourceNumber = group.start - 1; const src = libByExamPos.get(`${exam.id}\u0000${sourceNumber}`); if (!src) { sourceMissing += 1;
        problems.push(`${label}: không có câu thư viện ở vị trí ${sourceNumber} trong đề "${exam.title}" (id ${exam.id}) — bỏ qua.`); continue; }
      let guardOk = true; for (let n = group.start; n <= group.end; n += 1) { const q = libByExamPos.get(`${exam.id}\u0000${n}`);
        if (!q || (q.shared_stem_tex ?? "") !== group.stemTex) { guardOk = false;
          problems.push(`${label}: câu ${n} trong đề chưa có đề chung đúng trong DB (shared_stem_tex trống/khác) — KHÔNG xóa khối ở câu nguồn ${sourceNumber}, xóa sẽ mất đề chung.`);
          break; } }
      if (!guardOk) { groupsGuardSkipped += 1; continue; }
      const hStart = group.headerRange ? group.headerRange[0] : group.start; const hEnd = group.headerRange ? group.headerRange[1] : group.end;
      const newExpl = removeStemBlock(src.explanation_tex ?? "", hStart, hEnd, group.stemTex);
      const newPrompt = newExpl === null ? removeStemBlock(src.prompt_tex ?? "", hStart, hEnd, group.stemTex) : null; const fields = []; if (newExpl !== null) {
        fields.push("explanation_tex"); if (write) updateLib.run(newExpl, src.prompt_tex, src.id); src.explanation_tex = newExpl; libExplCleaned += 1;
      } else if (newPrompt !== null) { fields.push("prompt_tex"); if (write) updateLib.run(src.explanation_tex, newPrompt, src.id); src.prompt_tex = newPrompt;
        libPromptCleaned += 1; } else {
        problems.push(`${label}: câu nguồn ${sourceNumber} (lib id ${src.id}) không chứa khối đề chung khớp chính xác trong lời giải/đề bài — bỏ qua (có thể đã sạch hoặc khối nằm chỗ khác).`);
      }
      let bankId = null; if (src.bank_question_id !== null && src.bank_question_id !== undefined) { bankId = src.bank_question_id;
        const bank = bankRows.get(bankId); if (!bank) {
          problems.push(`${label}: câu ngân hàng #${bankId} (liên kết từ câu nguồn ${sourceNumber}) không tìm thấy — chỉ dọn bảng thư viện.`); } else {
          const bExpl = removeStemBlock(bank.explanation_tex ?? "", hStart, hEnd, group.stemTex);
          const bPrompt = bExpl === null ? removeStemBlock(bank.prompt_tex ?? "", hStart, hEnd, group.stemTex) : null; if (bExpl !== null) {
            fields.push("bank:explanation_tex"); if (write) updateBank.run(bExpl, bank.prompt_tex, bankId); bank.explanation_tex = bExpl; bankExplCleaned += 1;
          } else if (bPrompt !== null) { fields.push("bank:prompt_tex"); if (write) updateBank.run(bank.explanation_tex, bPrompt, bankId);
            bank.prompt_tex = bPrompt; bankPromptCleaned += 1; } else {
            problems.push(`${label}: câu ngân hàng #${bankId} không chứa khối đề chung khớp chính xác — bỏ qua bản ngân hàng (bảng thư viện vẫn dọn nếu khớp).`);
          } } }
      if (fields.length) cleaned.push({ file: file.file, group: `${group.start}–${group.end}`, source: sourceNumber, libId: src.id, bankId, fields }); } } };
if (write) { const tx = db.transaction(apply); tx(); db.query("PRAGMA wal_checkpoint(TRUNCATE)").get(); } else { apply(); }
const fkAfter = db.query("PRAGMA foreign_key_check").all(); console.log(write ? "ĐÃ GHI:" : "CHẾ ĐỘ KHÔ (chưa ghi gì):");
console.log(`- Tổng nhóm đề chung trong bản đồ: ${groupsTotal}`);
console.log(`- Nhóm bỏ qua vì câu trong nhóm chưa có đề chung trong DB (giữ khối để khỏi mất): ${groupsGuardSkipped}`);
console.log(`- Nhóm preamble (không có câu nguồn): ${preambleGroups}`); console.log(`- Nhóm không tìm thấy câu nguồn trong đề: ${sourceMissing}`);
console.log(`- Câu thư viện đã dọn: lời giải ${libExplCleaned}, đề bài ${libPromptCleaned}`);
console.log(`- Câu ngân hàng đã dọn: lời giải ${bankExplCleaned}, đề bài ${bankPromptCleaned}`);
console.log(`- foreign_key_check sau khi làm: ${fkAfter.length ? `KHÔNG TRỐNG: ${JSON.stringify(fkAfter)}` : "trống"}`); if (cleaned.length) {
  console.log(`\nĐã dọn (${cleaned.length} câu nguồn):`);
  for (const c of cleaned) console.log(`- ${c.file} nhóm ${c.group}, câu nguồn ${c.source} (lib ${c.libId}${c.bankId ? `, bank #${c.bankId}` : ", không có bank"}): ${c.fields.join(", ")}`);
}
if (problems.length) { console.log(`\nCần xem lại / bỏ qua (${problems.length}):`); for (const p of problems) console.log(`- ${p}`); } else {
  console.log("\nKhông có vấn đề nào cần xem lại."); }
