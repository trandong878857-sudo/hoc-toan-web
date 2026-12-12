// Đổi tên loại kỳ thi cho 42 đề thư viện (theo lệnh Alpha 04/12 17:37):
//   "Thi tốt nghiệp THPT" (22 đề) -> "Thi thử tốt nghiệp THPT"
//   "ĐGNL" (20 đề) -> "V-ACT"  (V-ACT chính là ĐGNL ĐHQG-HCM)
// Đề V-ACT id 3 giữ nguyên. H-SCA chưa thêm (chưa có đề nào).
// Mọi thay đổi đi qua action updateExamLibraryMeta (không sửa DB trực tiếp).
import { execSync, spawnSync } from "node:child_process";

const out = execSync(
  `docker exec hoc-toan-app bun -e 'const {Database} = require("bun:sqlite"); const db = new Database("/app/app.db"); console.log(JSON.stringify(db.query("SELECT id, title, exam_type AS examType, school, province, school_year AS schoolYear FROM library_exams").all()));'`,
  { encoding: "utf-8" },
);
const exams = JSON.parse(out.trim());
const map = { "Thi tốt nghiệp THPT": "Thi thử tốt nghiệp THPT", "ĐGNL": "V-ACT" };
let ok = 0;
const fail = [];
for (const e of exams) {
  const next = map[e.examType];
  if (!next) continue;
  const r = spawnSync("/home/lap/bin/ht", ["goi", "updateExamLibraryMeta", "--json", JSON.stringify({ id: e.id, title: e.title, examType: next, school: e.school ?? "", province: e.province ?? "", schoolYear: e.schoolYear })], { encoding: "utf-8" });
  const body = (r.stdout || "") + (r.stderr || "");
  if (body.includes('"ok": true') || body.includes('"ok":true')) ok += 1;
  else fail.push(`${e.id} ${e.title}: ${body.slice(0, 200)}`);
}
console.log(`doi-ten ok=${ok} fail=${fail.length}`);
for (const f of fail) console.log("FAIL", f);
