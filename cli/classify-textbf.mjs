import { Database } from "bun:sqlite";
const db = new Database(process.env.APP_DB || "/app/app.db", { readonly: true });

// classify one string: find \textbf{ / \textit{ / \emph{ occurrences
// returns {dangling: [...], nested: [...], ok: n}
function classify(text, where) {
  const out = { dangling: [], nested: [], ok: 0 };
  const re = /\\(textbf|textit|emph)\{/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const cmd = m[1];
    const openIdx = m.index + m[0].length - 1; // index of '{'
    let depth = 1, maxDepth = 1, i = openIdx + 1, closed = false;
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\\" && i + 1 < text.length && (text[i+1] === "{" || text[i+1] === "}" || text[i+1] === "\\")) { i += 2; continue; }
      if (ch === "{") { depth++; if (depth > maxDepth) maxDepth = depth; }
      else if (ch === "}") { depth--; if (depth === 0) { closed = true; break; } }
      i++;
    }
    if (!closed) {
      out.dangling.push({ cmd, at: m.index, tail: JSON.stringify(text.slice(m.index, m.index + 40)), restAfter: JSON.stringify(text.slice(m.index + m[0].length)) });
    } else if (maxDepth > 1) {
      out.nested.push({ cmd, at: m.index, snippet: text.slice(Math.max(0, m.index - 20), Math.min(text.length, i + 20)).replace(/\n/g, " ") });
    } else {
      out.ok++;
    }
  }
  return out;
}

const totals = { dangling: 0, nested: 0, ok: 0 };
const details = [];
function scanField(table, id, field, text) {
  if (!text) return;
  const r = classify(text, `${table}#${id}.${field}`);
  totals.dangling += r.dangling.length;
  totals.nested += r.nested.length;
  totals.ok += r.ok;
  for (const d of r.dangling) details.push({ kind: "DANGLING", table, id, field, ...d });
  for (const n of r.nested) details.push({ kind: "NESTED", table, id, field, ...n });
}

const lib = db.query("SELECT id, exam_id, prompt_tex, options_json, explanation_tex FROM library_exam_questions").all();
for (const row of lib) {
  scanField("library_exam_questions", row.id, "prompt_tex", row.prompt_tex);
  scanField("library_exam_questions", row.id, "explanation_tex", row.explanation_tex);
  if (row.options_json) {
    try {
      const opts = JSON.parse(row.options_json);
      if (Array.isArray(opts)) opts.forEach((o, i) => scanField("library_exam_questions", row.id, `options_json[${i}]`, typeof o === "string" ? o : ""));
    } catch (e) { /* ignore */ }
  }
}
const bankCols = db.query("PRAGMA table_info(bank_questions)").all().map(c => c.name);
console.log("bank_questions columns:", bankCols.join(","));
const bank = db.query("SELECT id, prompt_tex, explanation_tex FROM bank_questions").all();
for (const row of bank) {
  scanField("bank_questions", row.id, "prompt_tex", row.prompt_tex);
  scanField("bank_questions", row.id, "explanation_tex", row.explanation_tex);
}

console.log("TOTALS:", JSON.stringify(totals));
// breakdown by table/field/kind
const byKey = {};
for (const d of details) {
  const k = `${d.kind} | ${d.table} | ${d.field.split("[")[0]}`;
  byKey[k] = (byKey[k] || 0) + 1;
}
console.log("BREAKDOWN:");
for (const [k, v] of Object.entries(byKey)) console.log(" ", k, "=", v);
console.log("--- DANGLING details (first 20) ---");
for (const d of details.filter(x => x.kind === "DANGLING").slice(0, 20)) console.log(` ${d.table}#${d.id} ${d.field} cmd=${d.cmd} tail=${d.tail} restAfter=${d.restAfter}`);
console.log("--- NESTED details (all) ---");
for (const d of details.filter(x => x.kind === "NESTED")) console.log(` ${d.table}#${d.id} ${d.field} cmd=${d.cmd} :: ${d.snippet}`);
// save full details for the fix script
import { writeFileSync } from "node:fs";
writeFileSync("/tmp/textbf-details.json", JSON.stringify(details, null, 1));
console.log("details written:", details.length);
