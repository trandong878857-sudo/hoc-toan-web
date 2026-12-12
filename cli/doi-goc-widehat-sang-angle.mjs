// Đổi ký hiệu góc \widehat{...} -> \angle ... trong toàn bộ câu thư viện + ngân hàng.
// Lý do (Alpha 04/12 19:23): KaTeX vẽ vòng cung \widehat quá to trên điện thoại.
// Đã kiểm chứng trước: mọi \widehat trong dữ liệu đều là góc (không có cung
// 2 chữ cái), nên thay blanket là an toàn; mẫu regex khớp 150/150 (thư viện)
// và 90/90 (ngân hàng), 0 trường hợp lọt.
// Mọi thay đổi đi qua action của app (saveExamLibraryQuestion / saveBankQuestion),
// KHÔNG sửa DB trực tiếp. Chạy trên debian-2: node doi-goc-widehat-sang-angle.mjs
// Cần phiên owner (ht dang-nhap đã làm 03/12).
import { execSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const HT = "/home/lap/bin/ht";
const READ_SCRIPT_HOST = "/tmp/read-widehat-rows.mjs";
const RE = /\\widehat\{([^{}]+)\}/g;
const HAT = "\\widehat";

function readRows() {
  const out = execSync(
    `docker cp ${READ_SCRIPT_HOST} hoc-toan-app:/tmp/read-widehat-rows.mjs && docker exec hoc-toan-app bun /tmp/read-widehat-rows.mjs`,
    { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out.trim());
}

function runHt(action, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(HT, ["goi", action, "--json", "-"], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (c) => { stdout += c; });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (c) => { stderr += c; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) { reject(new Error((stderr || stdout || `ht thoát mã ${code}`).trim().split("\n").slice(-3).join(" "))); return; }
      try { resolve(JSON.parse(stdout)); }
      catch { reject(new Error("Kết quả ht không phải JSON: " + stdout.slice(0, 200))); }
    });
    child.stdin.end(JSON.stringify(args));
  });
}

// Thay mọi \widehat{X} -> \angle X. Trả {text, changed, leftover}:
// leftover = còn \widehat sau khi thay (mẫu lồng nhau...) -> bỏ qua câu đó.
function swap(s) {
  const text = String(s ?? "").replace(RE, "\\angle $1");
  return { text, changed: text !== String(s ?? ""), leftover: text.includes(HAT) };
}

const before = readRows();
console.log(`Trước: thư viện ${before.lib.length} câu, ngân hàng ${before.bank.length} câu.`);

const leftovers = [];
const failed = [];
let libOk = 0, bankOk = 0, libChanged = 0, bankChanged = 0;

// --- Thư viện ---
for (const q of before.lib) {
  const p = swap(q.promptTex), e = swap(q.explanationTex);
  const opts = JSON.parse(q.optionsJson || "[]").map((o) => swap(o));
  const anyLeftover = p.leftover || e.leftover || opts.some((o) => o.leftover);
  if (anyLeftover) {
    leftovers.push({ table: "library", id: q.id, examId: q.examId });
    console.log(`BỎ QUA thư viện Q${q.id} (còn \\widehat không khớp mẫu)`);
    continue;
  }
  const changed = p.changed || e.changed || opts.some((o) => o.changed);
  if (!changed) continue;
  try {
    await runHt("saveExamLibraryQuestion", {
      id: q.id, examId: q.examId, questionType: q.questionType, level: q.level,
      promptTex: p.text, options: opts.map((o) => o.text),
      answerTex: q.answerTex ?? "", explanationTex: e.text, notes: q.notes ?? "",
    });
    libOk++; libChanged++;
  } catch (err) {
    failed.push({ table: "library", id: q.id, error: String(err.message || err).slice(0, 200) });
    console.log(`LỖI thư viện Q${q.id}: ${err.message}`);
  }
}

// --- Ngân hàng ---
for (const q of before.bank) {
  const p = swap(q.promptTex), e = swap(q.explanationTex);
  const opts = JSON.parse(q.optionsJson || "[]").map((o) => swap(o));
  const anyLeftover = p.leftover || e.leftover || opts.some((o) => o.leftover);
  if (anyLeftover) {
    leftovers.push({ table: "bank", id: q.id });
    console.log(`BỎ QUA ngân hàng Q${q.id} (còn \\widehat không khớp mẫu)`);
    continue;
  }
  const changed = p.changed || e.changed || opts.some((o) => o.changed);
  if (!changed) continue;
  try {
    await runHt("saveBankQuestion", {
      id: q.id, grade: q.grade, lesson: q.lesson, questionType: q.questionType, level: q.level,
      promptTex: p.text, options: opts.map((o) => o.text),
      answerTex: q.answerTex ?? "", explanationTex: e.text, tags: q.tags ?? "", status: q.status,
    });
    bankOk++; bankChanged++;
  } catch (err) {
    failed.push({ table: "bank", id: q.id, error: String(err.message || err).slice(0, 200) });
    console.log(`LỖI ngân hàng Q${q.id}: ${err.message}`);
  }
}

// --- Kiểm chứng lại ---
const after = readRows();
const countHat = (rows) => rows.reduce((n, r) =>
  n + [r.promptTex, r.explanationTex, r.optionsJson].reduce((m, s) => m + String(s ?? "").split(HAT).length - 1, 0), 0);
const libLeft = countHat(after.lib), bankLeft = countHat(after.bank);
console.log(JSON.stringify({
  libChanged, bankChanged, libSavedOk: libOk, bankSavedOk: bankOk,
  leftovers, failed,
  afterLibRows: after.lib.length, afterLibHat: libLeft,
  afterBankRows: after.bank.length, afterBankHat: bankLeft,
}, null, 1));
writeFileSync("/tmp/doi-goc-widehat-ket-qua.json", JSON.stringify({ leftovers, failed, libLeft, bankLeft }, null, 1));
console.log("DONE");
