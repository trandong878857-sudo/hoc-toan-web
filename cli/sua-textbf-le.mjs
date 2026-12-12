// Fix literal \textbf{ / \textit{ / \emph{ leaks in exam text (data only, via app actions).
// Usage: node /tmp/fix-textbf.mjs --dry   (plan only, no saves)
//        node /tmp/fix-textbf.mjs         (apply via ht CLI)
import { readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";

const DRY = process.argv.includes("--dry");
const rows = JSON.parse(readFileSync("/tmp/textbf-rows.json", "utf-8"));

// ---------- classify (same logic as dump) ----------
function tikzSpans(text) {
  const spans = [];
  for (const m of text.matchAll(/@@TIKZ@@[\s\S]*?@@\/TIKZ@@/g)) spans.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g)) spans.push([m.index, m.index + m[0].length]);
  return spans;
}
function inSpans(spans, idx) { return spans.some(([a, b]) => idx >= a && idx < b); }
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
    if (!closed) out.push({ kind: "dangling", cmd, start: cmdStart, restAfter: text.slice(openIdx + 1) });
    else if (maxDepth > 1) out.push({ kind: "nested", cmd, start: cmdStart, innerStart: openIdx + 1, innerEnd: i, closeIdx: i, inner: text.slice(openIdx + 1, i), inTikz: inSpans(spans, cmdStart) });
  }
  return out;
}

// ---------- nested restructure ----------
function splitMathRuns(inner) {
  const runs = [];
  let i = 0, cur = "";
  const pushText = () => { if (cur) { runs.push({ type: "text", value: cur }); cur = ""; } };
  while (i < inner.length) {
    if (inner[i] === "$" && !(i > 0 && inner[i-1] === "\\")) {
      let delim = "$", j = i + 1;
      if (inner[i+1] === "$") { delim = "$$"; j = i + 2; }
      const close = inner.indexOf(delim, j);
      if (close < 0) return null;
      pushText();
      runs.push({ type: "math", value: inner.slice(i, close + delim.length) });
      i = close + delim.length;
    } else { cur += inner[i]; i++; }
  }
  pushText();
  return runs;
}
function restructureNested(cmd, inner) {
  const marker = cmd === "textbf" ? "**" : "*";
  const runs = splitMathRuns(inner);
  if (!runs) return null;
  for (const r of runs) {
    if (r.type !== "text") continue;
    if (r.value.includes("{") || r.value.includes("}") || r.value.includes("\\\\") || r.value.includes("*")) return null;
    if (/\\(textbf|textit|emph)\{/.test(r.value)) return null;
    if (/\\[\(\[]/.test(r.value)) return null;
  }
  let out = "";
  for (const r of runs) {
    if (r.type === "math") out += r.value;
    else if (/\S/.test(r.value)) out += marker + r.value + marker;
    else out += r.value;
  }
  return out;
}

// ---------- transform one field string ----------
function transformField(text, occList) {
  let result = text;
  const skipped = [];
  const nested = occList.filter(o => o.kind === "nested").sort((a, b) => b.start - a.start);
  for (const o of nested) {
    if (o.inTikz) { skipped.push({ kind: "nested-tikz-skip", cmd: o.cmd, start: o.start, snippet: result.slice(Math.max(0, o.start - 30), o.start + 60).replace(/\n/g, " ") }); continue; }
    const replacement = restructureNested(o.cmd, o.inner);
    if (replacement === null) { skipped.push({ kind: "nested-unparseable-skip", cmd: o.cmd, start: o.start, inner: o.inner.slice(0, 120) }); continue; }
    result = result.slice(0, o.start) + replacement + result.slice(o.closeIdx + 1);
  }
  const dangling = occList.filter(o => o.kind === "dangling");
  if (dangling.length) {
    const bad = dangling.filter(o => !/^\s*$/.test(o.restAfter));
    if (bad.length) {
      for (const o of bad) skipped.push({ kind: "dangling-nontrailing-skip", cmd: o.cmd, start: o.start, restAfter: o.restAfter.slice(0, 80) });
    } else {
      result = result.replace(/(?:\s*\\(?:textbf|textit|emph)\{\s*)+$/, "");
    }
  }
  return { text: result, changed: result !== text, skipped };
}

function validateField(text) {
  const occ = classifyOccurrences(text);
  const bad = occ.filter(o => o.kind === "dangling" || (o.kind === "nested" && !o.inTikz));
  return { ok: bad.length === 0, bad };
}

// ---------- ht call (spawn + stdin piping) ----------
function callHt(action, args) {
  return new Promise((resolve) => {
    const argv = ["goi", action, "--json", "-"];
    const child = spawn("/home/lap/bin/ht", argv, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch {} resolve({ ok: false, error: "timeout 90s" }); }, 90000);
    child.stdout.on("data", d => out += d);
    child.stderr.on("data", d => err += d);
    child.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, error: String(e) }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      const body = out + err;
      try {
        const parsed = JSON.parse(out);
        if (parsed && typeof parsed.id === "number") return resolve({ ok: true, id: parsed.id, raw: body.slice(0, 200) });
        return resolve({ ok: false, error: `no id in response (code ${code}): ${body.slice(0, 300)}` });
      } catch { return resolve({ ok: false, error: `unparsable response (code ${code}): ${body.slice(0, 300)}` }); }
    });
    child.stdin.on("error", () => {});
    child.stdin.write(JSON.stringify(args));
    child.stdin.end();
  });
}

// ---------- main ----------
const log = { dry: DRY, saved: [], failed: [], skipped: [], unchanged: [] };
let nDanglingStripped = 0, nNestedRestructured = 0;

for (const row of rows) {
  const newFields = {};
  let rowChanged = false;
  let rowSkipped = [];
  for (const [field, occ] of Object.entries(row.occ)) {
    if (field === "options_json") {
      // per-option occurrences: occ is {index: [occurrences]}
      const opts = JSON.parse(row.options_json || "[]");
      let optsChanged = false;
      for (const [idxStr, list] of Object.entries(occ)) {
        const idx = Number(idxStr);
        const r = transformField(opts[idx], list);
        rowSkipped.push(...r.skipped.map(s => ({ ...s, field: `options_json[${idx}]` })));
        if (r.changed) { opts[idx] = r.text; optsChanged = true; }
      }
      if (optsChanged) { newFields.options_json = JSON.stringify(opts); rowChanged = true; }
      continue;
    }
    const orig = row[field];
    if (typeof orig !== "string") continue;
    const r = transformField(orig, occ);
    rowSkipped.push(...r.skipped.map(s => ({ ...s, field })));
    if (r.changed) {
      const v = validateField(r.text);
      if (!v.ok) {
        rowSkipped.push({ kind: "validation-failed-skip", field, bad: v.bad.map(b => ({ kind: b.kind, cmd: b.cmd, start: b.start })) });
        continue;
      }
      newFields[field] = r.text;
      rowChanged = true;
    }
  }
  // count transforms applied
  for (const [field, occ] of Object.entries(row.occ)) {
    const items = Array.isArray(occ) ? occ : Object.values(occ).flat();
    for (const o of items) {
      const wasSkipped = rowSkipped.some(s => s.start === o.start && (s.field === field || String(s.field || "").startsWith(field)));
      if (wasSkipped) continue;
      if (o.kind === "dangling") nDanglingStripped++;
      if (o.kind === "nested") nNestedRestructured++;
    }
  }
  for (const s of rowSkipped) log.skipped.push({ table: row.table, id: row.id, ...s });

  if (!rowChanged) { log.unchanged.push({ table: row.table, id: row.id }); continue; }
  if (DRY) { log.saved.push({ table: row.table, id: row.id, planned: true, fields: Object.keys(newFields) }); continue; }

  // build save args (all other fields pass through unchanged)
  let res;
  if (row.table === "library_exam_questions") {
    const args = {
      id: row.id, examId: row.exam_id, questionType: row.question_type, level: row.level,
      promptTex: newFields.prompt_tex !== undefined ? newFields.prompt_tex : row.prompt_tex,
      options: newFields.options_json !== undefined ? JSON.parse(newFields.options_json) : JSON.parse(row.options_json || "[]"),
      answerTex: row.answer_tex ?? "", explanationTex: newFields.explanation_tex !== undefined ? newFields.explanation_tex : (row.explanation_tex ?? ""), notes: row.notes ?? "",
    };
    res = await callHt("saveExamLibraryQuestion", args);
  } else {
    const args = {
      id: row.id, grade: row.grade, lesson: row.lesson, questionType: row.question_type, level: row.level,
      promptTex: newFields.prompt_tex !== undefined ? newFields.prompt_tex : row.prompt_tex,
      options: newFields.options_json !== undefined ? JSON.parse(newFields.options_json) : JSON.parse(row.options_json || "[]"),
      answerTex: row.answer_tex ?? "", explanationTex: newFields.explanation_tex !== undefined ? newFields.explanation_tex : (row.explanation_tex ?? ""),
      tags: row.tags ?? "", status: row.status ?? "approved",
    };
    res = await callHt("saveBankQuestion", args);
  }
  if (res.ok && res.id === row.id) log.saved.push({ table: row.table, id: row.id, fields: Object.keys(newFields) });
  else log.failed.push({ table: row.table, id: row.id, error: res.error || JSON.stringify(res).slice(0, 300) });
  if (log.saved.length % 20 === 0) console.log(`progress: saved ${log.saved.length}, failed ${log.failed.length}, skipped ${log.skipped.length}`);
}

log.counts = { danglingStripped: nDanglingStripped, nestedRestructured: nNestedRestructured };
writeFileSync(DRY ? "/tmp/fix-textbf-plan.json" : "/tmp/fix-textbf-log.json", JSON.stringify(log, null, 1));
console.log(DRY ? "DRY-RUN PLAN:" : "APPLY RESULT:");
console.log(JSON.stringify({ counts: log.counts, saved: log.saved.length, failed: log.failed.length, skipped: log.skipped.length, unchanged: log.unchanged.length }, null, 1));
console.log("SKIPPED:");
for (const s of log.skipped) console.log(` - ${s.table}#${s.id} ${s.field} ${s.kind} ${s.snippet || s.inner || s.restAfter || ""}`);
if (log.failed.length) { console.log("FAILED:"); for (const f of log.failed) console.log(` - ${f.table}#${f.id}: ${f.error}`); }
