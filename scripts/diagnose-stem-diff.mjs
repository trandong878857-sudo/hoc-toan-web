// So sanh stemPart trich tu loi giai cau nguon voi stem trong map (dung dung
// logic normStem + stemAfterHeader cua clean script) de biet vi sao khong khop.
// Chay trong container: bun /app/scripts/diagnose-stem-diff.mjs <examId> <pos> <start> <end>
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const [examId, pos, start, end] = process.argv.slice(2).map(Number);
const map = JSON.parse(readFileSync("/app/scripts/shared-stem-map.json", "utf-8"));
const db = new Database("/app/app.db", { readonly: true });

// Copy y het clean script (pattern + stripEmphasisMarkers + normStem + stemAfterHeader)
const SHARED_STEM_HEADER_PATTERN = /(?:Dựa vào|Căn cứ vào|Dựa trên)\s+(?:thông tin|dữ kiện|dữ liệu|bảng(?:\s+số liệu)?|hình(?:\s+(?:vẽ|ảnh))?|đoạn văn|đoạn trích|thông tin trên|dữ kiện trên|dữ liệu trên)?\s*dưới đây\s+để\s+trả lời(?:\s+các)?\s*(?:câu hỏi\s*)?(?:từ\s+)?câu\s+(\d+)\s+đến\s+câu\s+(\d+)/i;
function stripEmphasisMarkers(s) {
  return s.replace(/(?<![A-Za-z0-9\\])\*\*(?!\s|$)/g, "").replace(/(?<![A-Za-z0-9\\])\*(?!\s|$)/g, "");
}
function stripTexComment(line) {
  let out = "";
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%" && line[i - 1] !== "\\") break;
    out += line[i];
  }
  return out;
}
function normStem(text) {
  return stripEmphasisMarkers(
    normalizeListEnv(text)
      .split("\n").map((l) => stripTexComment(l).trim()).filter((l) => l !== "").join("\n"),
  ).trim();
}
function normalizeListEnv(text) {
  return text
    .replace(/\\begin\{center\}|\\end\{center\}/g, "\n")
    .replace(/\\begin\{itemize\}(?:\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{itemize\}/g, "\n")
    .replace(/\\begin\{enumerate\}(?:\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{enumerate\}/g, "\n")
    .replace(/\\begin\{tasks\}(?:\s*\([^)]*\))?(?:\s*\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{tasks\}/g, "\n")
    .replace(/\\begin\{ex\}(?:\s*\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{ex\}/g, "\n")
    .replace(/\\task\b\*?/g, "\n")
    .replace(/\\item\s*/g, "\n- ")
    .replace(/\\noindent\s*/g, "")
    .replace(/\\vspace\*?\s*\{[^{}]*\}/g, "\n");
}
function stripHeaderPunct(s) {
  return s.replace(/^[\s*}:]+/, "").replace(/^\.(?=\s|$)/, "").trim();
}
function stemAfterHeader(block, matchLength) {
  const after = block.slice(matchLength);
  const newlineAt = after.indexOf("\n");
  if (newlineAt >= 0) {
    const sameLine = stripHeaderPunct(after.slice(0, newlineAt));
    if (sameLine) return `${sameLine}\n${after.slice(newlineAt + 1)}`.replace(/\\vspace\{[^}]*\}\s*$/, "").trim();
    return after.slice(newlineAt + 1).replace(/\\vspace\{[^}]*\}\s*$/, "").trim();
  }
  return stripHeaderPunct(after).replace(/\\vspace\{[^}]*\}\s*$/, "").trim();
}

const q = db.query("SELECT explanation_tex FROM library_exam_questions WHERE exam_id=? AND position=?").get(examId, pos);
const text = q?.explanation_tex || "";
const re = new RegExp(SHARED_STEM_HEADER_PATTERN.source, "gi");
let found = null;
for (const m of text.matchAll(re)) {
  if (Number(m[1]) === start && Number(m[2]) === end) { found = m; break; }
}
if (!found) { console.log("KHONG TIM THAY HEADER", start, end, "trong loi giai"); process.exit(0); }
const tail = text.slice(found.index ?? 0).replace(/\s+$/, "");
const markerMatch = tail.match(/\*\*Chọn [A-D]\.\*\*$/);
const tailCore = markerMatch ? tail.slice(0, -markerMatch[0].length) : tail;
const stemPart = stemAfterHeader(tailCore, found[0].length);
const before = text.slice(0, found.index ?? 0).trim();
console.log("header:", JSON.stringify(found[0]));
console.log("before len:", before.length, "| marker:", markerMatch ? markerMatch[0] : "(khong)");
console.log("stemPart len:", stemPart.length, "| head:", JSON.stringify(stemPart.slice(0, 120)));
console.log("stemPart tail:", JSON.stringify(stemPart.slice(-120)));
// Map stem — khoanh dung file bang examTitleNorm (giong apply script)
const examRow = db.query("SELECT title FROM library_exams WHERE id=?").get(examId);
function normExamTitle(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
}
const wantNorm = normExamTitle((examRow?.title || ""));
let mapStem = null;
for (const f of map.files) {
  if (f.examTitleNorm !== wantNorm) continue;
  const s = (f.stems || []).find((x) => x.number === start);
  if (s) { mapStem = s.stemTex; console.log("map file:", f.file); break; }
}
if (!mapStem) { console.log("KHONG CO STEM TRONG MAP cho cau", start); process.exit(0); }
console.log("mapStem len:", mapStem.length, "| head:", JSON.stringify(mapStem.slice(0, 120)));
console.log("mapStem tail:", JSON.stringify(mapStem.slice(-120)));
const a = normStem(stemPart), b = normStem(mapStem);
console.log("normStem bang nhau?", a === b, "| len a:", a.length, "len b:", b.length);
if (a !== b) {
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  console.log("vi tri khac dau tien:", i);
  console.log("A quanh do:", JSON.stringify(a.slice(Math.max(0, i - 80), i + 120)));
  console.log("B quanh do:", JSON.stringify(b.slice(Math.max(0, i - 80), i + 120)));
}
db.close();
