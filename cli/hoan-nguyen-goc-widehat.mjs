// HOÀN NGUYÊN \widehat sau khi Alpha đổi ý (04/12 19:30): "Thôi kệ nó góc bự
// cũng đc / Cứ để như cũ đi / Tôi quen hơn" — giữ \widehat nguyên như cũ.
// Đã đổi 54 câu thư viện + 32 câu ngân hàng sang \angle (19:25); script này
// trả lại đúng văn bản gốc lấy từ backup 02:00 hôm nay (đã kiểm chứng: live
// hiện tại = backup + đúng phép thay góc, 86/86 pure, 0 câu khác biệt khác,
// 0 \angle có sẵn từ trước). Chỉ 3 trường văn bản (đề/lời giải/phương án)
// được trả về bản gốc; mọi trường khác giữ nguyên như live hiện tại.
// Mọi thay đổi đi qua action của app, KHÔNG sửa DB trực tiếp.
// Chạy trên debian-2: node hoan-nguyen-goc-widehat.mjs (cần phiên owner).
import { execSync, spawn } from "node:child_process";

const HT = "/home/lap/bin/ht";
const READ_SCRIPT_HOST = "/tmp/read-revert-rows.mjs";

function readRows() {
  const out = execSync(
    `docker cp ${READ_SCRIPT_HOST} hoc-toan-app:/tmp/read-revert-rows.mjs && docker exec hoc-toan-app bun /tmp/read-revert-rows.mjs`,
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

const rows = readRows();
console.log(`Hoàn nguyên: thư viện ${rows.lib.length} câu, ngân hàng ${rows.bank.length} câu.`);
const failed = [];
let libOk = 0, bankOk = 0;

for (const q of rows.lib) {
  try {
    await runHt("saveExamLibraryQuestion", {
      id: q.id, examId: q.examId, questionType: q.questionType, level: q.level,
      promptTex: q.promptTex, options: JSON.parse(q.optionsJson || "[]"),
      answerTex: q.answerTex ?? "", explanationTex: q.explanationTex ?? "", notes: q.notes ?? "",
    });
    libOk++;
  } catch (err) {
    failed.push({ table: "library", id: q.id, error: String(err.message || err).slice(0, 200) });
    console.log(`LỖI thư viện Q${q.id}: ${err.message}`);
  }
}

for (const q of rows.bank) {
  try {
    await runHt("saveBankQuestion", {
      id: q.id, grade: q.grade, lesson: q.lesson, questionType: q.questionType, level: q.level,
      promptTex: q.promptTex, options: JSON.parse(q.optionsJson || "[]"),
      answerTex: q.answerTex ?? "", explanationTex: q.explanationTex ?? "", tags: q.tags ?? "", status: q.status,
    });
    bankOk++;
  } catch (err) {
    failed.push({ table: "bank", id: q.id, error: String(err.message || err).slice(0, 200) });
    console.log(`LỖI ngân hàng Q${q.id}: ${err.message}`);
  }
}

// Kiểm chứng lại trên live: đếm \widehat phải về 150 (thư viện) / 90 (ngân hàng),
// \angle phải về 0 (trước lúc đổi không có \angle nào trong 2 bảng).
const verifyOut = execSync(
  "docker cp /tmp/verify-revert.mjs hoc-toan-app:/tmp/verify-revert.mjs && docker exec hoc-toan-app bun /tmp/verify-revert.mjs",
  { encoding: "utf-8" },
);
console.log("Kiểm chứng live:", verifyOut.trim());
console.log(JSON.stringify({ libRevertedOk: libOk, bankRevertedOk: bankOk, failed }));
console.log("DONE");
