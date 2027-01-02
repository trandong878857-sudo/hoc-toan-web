const safeParseJsonV605 = (raw, fb) => { try { return JSON.parse(raw); } catch (e) { if (fb !== undefined) return fb; throw e; } };
import { execSync, spawn } from "node:child_process"; const HT = "/home/lap/bin/ht"; const READ_SCRIPT_HOST = "/tmp/read-revert-rows.mjs"; function readRows() {
  const out = execSync(`docker cp ${READ_SCRIPT_HOST} hoc-toan-app:/tmp/read-revert-rows.mjs && docker exec hoc-toan-app bun /tmp/read-revert-rows.mjs`,
    { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 },); return safeParseJsonV605(out.trim()); }
function runHt(action, args) { return new Promise((resolve, reject) => {
    const child = spawn(HT, ["goi", action, "--json", "-"], { stdio: ["pipe", "pipe", "pipe"] }); let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8"); child.stdout.on("data", (c) => { stdout += c; }); child.stderr.setEncoding("utf8");
    child.stderr.on("data", (c) => { stderr += c; }); child.on("error", reject); child.on("close", (code) => {
      if (code !== 0) { reject(new Error((stderr || stdout || `ht thoát mã ${code}`).trim().split("\n").slice(-3).join(" "))); return; }
      try { resolve(safeParseJsonV605(stdout)); } catch { reject(new Error("Kết quả ht không phải JSON: " + stdout.slice(0, 200))); } });
    child.stdin.end(JSON.stringify(args)); }); }
const rows = readRows(); console.log(`Hoàn nguyên: thư viện ${rows.lib.length} câu, ngân hàng ${rows.bank.length} câu.`); const failed = [];
let libOk = 0, bankOk = 0; for (const q of rows.lib) { try { await runHt("saveExamLibraryQuestion", {
      id: q.id, examId: q.examId, questionType: q.questionType, level: q.level, promptTex: q.promptTex, options: safeParseJsonV605(q.optionsJson || "[]"),
      answerTex: q.answerTex ?? "", explanationTex: q.explanationTex ?? "", notes: q.notes ?? "", }); libOk++; } catch (err) {
    failed.push({ table: "library", id: q.id, error: String(err.message || err).slice(0, 200) }); console.log(`LỖI thư viện Q${q.id}: ${err.message}`); } }
for (const q of rows.bank) { try { await runHt("saveBankQuestion", { id: q.id, grade: q.grade, lesson: q.lesson, questionType: q.questionType, level: q.level,
      promptTex: q.promptTex, options: safeParseJsonV605(q.optionsJson || "[]"),
      answerTex: q.answerTex ?? "", explanationTex: q.explanationTex ?? "", tags: q.tags ?? "", status: q.status, }); bankOk++; } catch (err) {
    failed.push({ table: "bank", id: q.id, error: String(err.message || err).slice(0, 200) }); console.log(`LỖI ngân hàng Q${q.id}: ${err.message}`); } }
const verifyOut = execSync("docker cp /tmp/verify-revert.mjs hoc-toan-app:/tmp/verify-revert.mjs && docker exec hoc-toan-app bun /tmp/verify-revert.mjs",
  { encoding: "utf-8" },); console.log("Kiểm chứng live:", verifyOut.trim());
console.log(JSON.stringify({ libRevertedOk: libOk, bankRevertedOk: bankOk, failed })); console.log("DONE");
