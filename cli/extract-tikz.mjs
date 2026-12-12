// Read-only: extract the TikZ code of one library question and print it.
// Usage: bun extract-tikz.mjs <questionId>  (writes /tmp/q<id>-tikz.txt in container)
import { Database } from "bun:sqlite";
import { writeFileSync } from "node:fs";

const id = Number(process.argv[2]);
const db = new Database(process.env.APP_DB || "/app/app.db");
const row = db.query("SELECT prompt_tex FROM library_exam_questions WHERE id = ?").get(id);
if (!row) {
  console.log(JSON.stringify({ ok: false, error: "not found" }));
  process.exit(1);
}
const m = /@@TIKZ@@([\s\S]*?)@@\/TIKZ@@/.exec(row.prompt_tex);
const code = m ? m[1].trim() : "";
writeFileSync(`/tmp/q${id}-tikz.txt`, code);
console.log(JSON.stringify({ ok: true, id, chars: code.length }));
