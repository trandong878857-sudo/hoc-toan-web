// Read-only: dump the TikZ blocks that currently hit the browser fallback
// (published library questions whose prompt contains a TikZ block
// using ellipse / scope / arc / tkz) plus the spot-check questions, as JSON.
// Usage: bun dump-warm-tikz.mjs  (writes /tmp/warm-tikz-list.json in container)
import { Database } from "bun:sqlite";
import { writeFileSync } from "node:fs";

const db = new Database(process.env.APP_DB || "/app/app.db");
const rows = db
  .query(
    `SELECT q.id AS id, q.prompt_tex AS promptTex
     FROM library_exam_questions q
     JOIN library_exams e ON e.id = q.exam_id
     WHERE e.status = 'published'
       AND q.prompt_tex LIKE '%@@TIKZ@@%'
       AND (q.prompt_tex LIKE '%ellipse%'
         OR q.prompt_tex LIKE '%\\begin{scope}%'
         OR q.prompt_tex LIKE '%arc%'
         OR q.prompt_tex LIKE '%tkz%')
     ORDER BY q.id`,
  )
  .all();

const BLOCK = /@@TIKZ@@([\s\S]*?)@@\/TIKZ@@/g;
const out = [];
for (const row of rows) {
  let n = 0;
  for (const m of row.promptTex.matchAll(BLOCK)) {
    const code = m[1].trim();
    if (code) out.push({ id: row.id, block: n, code });
    n++;
  }
}
// Spot-check: 2 figures that already render fine in the browser (sin graph
// Q2878, stats table Q2877 in exam 46) — the image path must not regress them.
for (const spotId of [2878, 2877]) {
  const row = db.query("SELECT prompt_tex FROM library_exam_questions WHERE id = ?").get(spotId);
  if (!row) continue;
  let n = 0;
  for (const m of row.prompt_tex.matchAll(BLOCK)) {
    const code = m[1].trim();
    if (code) out.push({ id: spotId, block: n, code, spotCheck: true });
    n++;
  }
}
writeFileSync("/tmp/warm-tikz-list.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ questions: new Set(out.map((o) => o.id)).size, blocks: out.length, spotCheckBlocks: out.filter((o) => o.spotCheck).length }));
