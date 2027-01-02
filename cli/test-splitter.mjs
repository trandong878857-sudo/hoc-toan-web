const safeParseJsonV605 = (raw, fb) => { try { return JSON.parse(raw); } catch (e) { if (fb !== undefined) return fb; throw e; } };
import { readFileSync } from "node:fs"; import { spawn } from "node:child_process"; const tex = readFileSync("/tmp/test-splitter.tex", "utf8");
const child = spawn("/home/lap/bin/ht", ["goi", "analyzeQuestionSource", "--json", "-"], { stdio: ["pipe", "pipe", "pipe"] }); let out = ""; let err = "";
child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { err += d; }); child.on("close", (code) => {
  if (code !== 0) { console.log("HT-FAIL", code, err.slice(0, 500)); process.exit(1); }
  const parsed = safeParseJsonV605(out); const drafts = parsed?.drafts ?? []; console.log("questions:", drafts.length); for (const d of drafts) {
    const p = d.promptTex ?? ""; const hasTextbf = p.includes("\\textbf"); const hasDapAn = p.includes("\\dapAn");
    console.log("---", "type:", d.questionType, "answer:", JSON.stringify(d.answerTex)); console.log("prompt tail:", JSON.stringify(p.slice(-90)));
    console.log("LEAK textbf:", hasTextbf, "| LEAK dapAn:", hasDapAn); } });
child.stdin.end(JSON.stringify({ sourceKind: "tex", texSource: tex, parseMode: "code", keepAllQuestions: true }));
