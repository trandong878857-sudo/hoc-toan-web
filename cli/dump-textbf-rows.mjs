import { Database } from "bun:sqlite";
import { writeFileSync } from "node:fs";
const db = new Database(process.env.APP_DB || "/app/app.db", { readonly: true });

// TikZ spans in a field: @@TIKZ@@...@@/TIKZ@@ and \begin{tikzpicture}...\end{tikzpicture}
function tikzSpans(text) {
  const spans = [];
  for (const m of text.matchAll(/@@TIKZ@@[\s\S]*?@@\/TIKZ@@/g)) spans.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g)) spans.push([m.index, m.index + m[0].length]);
  return spans;
}
function inSpans(spans, idx) { return spans.some(([a, b]) => idx >= a && idx < b); }

// classify occurrences in one string; returns list of occurrence objects
function classifyOccurrences(text) {
  const out = [];
  const spans = tikzSpans(text);
  const re = /\\(textbf|textit|emph)\{/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const cmd = m[1];
    const cmdStart = m.index;
    const openIdx = m.index + m[0].length - 1;
    let depth = 1, maxDepth = 1, i = openIdx + 1, closed = false;
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\\" && i + 1 < text.length && (text[i+1] === "{" || text[i+1] === "}" || text[i+1] === "\\")) { i += 2; continue; }
      if (ch === "{") { depth++; if (depth > maxDepth) maxDepth = depth; }
      else if (ch === "}") { depth--; if (depth === 0) { closed = true; break; } }
      i++;
    }
    if (!closed) {
      out.push({ kind: "dangling", cmd, start: cmdStart, restAfter: text.slice(openIdx + 1) });
    } else if (maxDepth > 1) {
      out.push({ kind: "nested", cmd, start: cmdStart, innerStart: openIdx + 1, innerEnd: i, closeIdx: i, inner: text.slice(openIdx + 1, i), inTikz: inSpans(spans, cmdStart) });
    }
  }
  return out;
}

const rows = [];
function processRow(table, row, fields) {
  const occ = {}; // field -> occurrences
  let any = false;
  for (const f of fields) {
    const text = row[f.name];
    if (typeof text !== "string" || !text) continue;
    const list = classifyOccurrences(text);
    if (list.length) { occ[f.name] = list; any = true; }
  }
  if (!any) return;
  const entry = { table, id: row.id, occ };
  for (const f of fields) entry[f.name] = row[f.name] ?? null;
  // passthrough columns needed for save actions
  for (const k of ["exam_id", "question_type", "level", "options_json", "answer_tex", "explanation_tex", "notes", "owner_id", "grade", "lesson", "tags", "status"]) {
    if (k in row) entry[k] = row[k];
  }
  rows.push(entry);
}

const lib = db.query("SELECT q.id, q.exam_id, q.question_type, q.level, q.prompt_tex, q.options_json, q.answer_tex, q.explanation_tex, q.notes, e.owner_id FROM library_exam_questions q JOIN library_exams e ON e.id = q.exam_id").all();
for (const row of lib) processRow("library_exam_questions", row, [{ name: "prompt_tex" }, { name: "explanation_tex" }, { name: "options_json" }]);
// options_json is a JSON array; classify each option string separately
for (const entry of rows.filter(r => r.table === "library_exam_questions")) {
  if (entry.occ["options_json"]) {
    // re-do per-option: the field-level scan treated the raw JSON; replace with per-option occurrences
    const opts = JSON.parse(entry.options_json || "[]");
    const perOpt = {};
    opts.forEach((o, i) => {
      if (typeof o !== "string") return;
      const list = classifyOccurrences(o);
      if (list.length) perOpt[i] = list;
    });
    if (Object.keys(perOpt).length) entry.occ["options_json"] = perOpt;
    else delete entry.occ["options_json"];
  }
}
const bank = db.query("SELECT id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, status, owner_id FROM bank_questions").all();
for (const row of bank) processRow("bank_questions", row, [{ name: "prompt_tex" }, { name: "explanation_tex" }, { name: "options_json" }]);
for (const entry of rows.filter(r => r.table === "bank_questions")) {
  if (entry.occ["options_json"]) {
    const opts = JSON.parse(entry.options_json || "[]");
    const perOpt = {};
    opts.forEach((o, i) => {
      if (typeof o !== "string") return;
      const list = classifyOccurrences(o);
      if (list.length) perOpt[i] = list;
    });
    if (Object.keys(perOpt).length) entry.occ["options_json"] = perOpt;
    else delete entry.occ["options_json"];
  }
}

writeFileSync("/tmp/textbf-rows.json", JSON.stringify(rows, null, 1));
console.log("rows with occurrences:", rows.length);
const counts = { dangling: 0, nested: 0, nestedTikz: 0 };
for (const r of rows) for (const [f, list] of Object.entries(r.occ)) {
  const items = Array.isArray(list) ? list : Object.values(list).flat();
  for (const o of items) {
    if (o.kind === "dangling") counts.dangling++;
    else { counts.nested++; if (o.inTikz) counts.nestedTikz++; }
  }
}
console.log("occurrence counts:", JSON.stringify(counts));
for (const r of rows) console.log(` ${r.table}#${r.id} owner=${r.owner_id} fields: ${Object.keys(r.occ).join(",")}`);
