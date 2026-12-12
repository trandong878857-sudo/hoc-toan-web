// Kiểm chứng sửa lỗ hổng: lượt làm qua link thi "open" của học sinh ĐÃ
// đăng nhập phải gắn studentId vào attempt (trước đây luôn null).
//
// Chạy cục bộ, KHÔNG deploy, KHÔNG chạm DB thật:
//   bun hidden_notes/verify-open-link-student.mjs
// DB chạy là /tmp/open-link-verify/run.db (dựng từ migration 0001-0042 +
// dữ liệu kiểm thử tự seed); dữ liệu kiểm thử được dọn sạch cuối script.
import { createHash, randomBytes } from "node:crypto";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "../server/src/schema.ts";
import { Actions } from "../server/src/actions.ts";

const RUN_DB = "/tmp/open-link-verify/run.db";
const sqlite = new Database(RUN_DB);
sqlite.exec("PRAGMA foreign_keys=ON");
const db = drizzle(sqlite, { schema });

function fakeCtx(viewer) {
  return {
    slug: "verify-open-link-student",
    invocationId: "verify",
    spaceDir: "/tmp",
    db: (() => db),
    viewer,
    blobs: {},
    agent: {},
    inference: {},
    tool: {},
    emit: () => {},
    invalidateQueries: () => {},
    executePrivileged: (async () => { throw new Error("privileged not used"); }),
  };
}
const ownerCtx = () => fakeCtx({ kind: "local", isOwner: true });
const anonCtx = () => fakeCtx(undefined);

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const now = Date.now();
let pass = 0, fail = 0;
function check(name, ok, detail) {
  console.log((ok ? "PASS" : "FAIL") + " " + name + (detail !== undefined ? " — " + detail : ""));
  if (ok) pass++; else fail++;
}

// ---------- Seed dữ liệu kiểm thử ----------
const bank = [];
const bankSeed = [
  { level: 1, prompt: "Câu kiểm thử 1: 1 + 1 = ?", options: ["2", "3", "4", "5"], answer: "A" },
  { level: 1, prompt: "Câu kiểm thử 2: 2^2 = ?", options: ["1", "4", "9", "16"], answer: "B" },
  { level: 2, prompt: "Câu kiểm thử 3: 3! = ?", options: ["1", "2", "6", "8"], answer: "C" },
  { level: 2, prompt: "Câu kiểm thử 4: 5 × 2 = ?", options: ["1", "2", "3", "10"], answer: "D" },
];
for (const q of bankSeed) {
  const [row] = await db.insert(schema.bankQuestions).values({
    grade: "12", lesson: "Bài kiểm thử liên kết", questionType: "multiple_choice",
    level: q.level, promptTex: q.prompt, optionsJson: JSON.stringify(q.options),
    answerTex: q.answer, explanationTex: "Lời giải kiểm thử.", status: "approved",
    isDemo: false, ownerId: 0, createdAt: new Date(now), updatedAt: new Date(now),
  }).returning({ id: schema.bankQuestions.id });
  bank.push(row.id);
}
const [libExam] = await db.insert(schema.libraryExams).values({
  title: "Đề kiểm thử liên kết", examType: "Thi tốt nghiệp THPT", school: "", province: "",
  schoolYear: "2026-2027", status: "published", isDemo: false, ownerId: 0,
  createdAt: new Date(now), updatedAt: new Date(now),
}).returning({ id: schema.libraryExams.id });
const libQs = [];
for (let i = 0; i < 4; i++) {
  const q = bankSeed[i];
  const [row] = await db.insert(schema.libraryExamQuestions).values({
    examId: libExam.id, position: i + 1, questionType: "multiple_choice", level: q.level,
    promptTex: q.prompt, optionsJson: JSON.stringify(q.options), answerTex: q.answer,
    explanationTex: "Lời giải kiểm thử.", bankQuestionId: bank[i], section: "PHẦN 2. TOÁN HỌC",
  }).returning({ id: schema.libraryExamQuestions.id });
  libQs.push(row.id);
}
const LINK_TOKEN = randomBytes(18).toString("hex");
const [link] = await db.insert(schema.examShareLinks).values({
  examId: null, libraryExamId: libExam.id, token: LINK_TOKEN, enabled: true,
  shuffleQuestions: false, shuffleOptions: false, monitorTabSwitch: false,
  resultVisibility: "immediate", showAnswers: true, hideWrongAnswers: false,
  accessMode: "open", durationMinutes: 90, ownerId: 0, createdAt: new Date(now),
}).returning({ id: schema.examShareLinks.id });

const STUDENT_TOKEN = randomBytes(32).toString("hex");
const [student] = await db.insert(schema.students).values({
  name: "Kiểm thử link mở", className: "12KT", email: "kiemthu-open@example.com",
  accessCodeHash: sha256("KT-OPEN-01"), isDemo: false, ownerId: 0, grade: "12",
  createdAt: new Date(now),
}).returning({ id: schema.students.id });
await db.insert(schema.studentSessions).values({
  studentId: student.id, tokenHash: sha256(STUDENT_TOKEN),
  expiresAt: new Date(now + 24 * 3600 * 1000),
});
const DEMO_TOKEN = randomBytes(32).toString("hex");
const [demoStudent] = await db.insert(schema.students).values({
  name: "Demo kiểm thử", className: "12KT", email: null,
  accessCodeHash: sha256("KT-DEMO-01"), isDemo: true, ownerId: 0, grade: "12",
  createdAt: new Date(now),
}).returning({ id: schema.students.id });
await db.insert(schema.studentSessions).values({
  studentId: demoStudent.id, tokenHash: sha256(DEMO_TOKEN),
  expiresAt: new Date(now + 24 * 3600 * 1000),
});

const attemptRow = (id) => sqlite.query("SELECT * FROM exam_attempts WHERE id=?").get(id);

// ---------- (b) Khách không đăng nhập → studentId null ----------
const g = await Actions.startExamAttempt.handler(anonCtx(), { token: LINK_TOKEN, guestName: "Khách vãng lai", guestClass: "12A" });
const gRow = attemptRow(g.attemptId);
check("(b) khách không đăng nhập → studentId null", gRow.student_id === null, "student_id=" + gRow.student_id);
check("(b) khách vẫn lưu họ tên/lớp", gRow.guest_name === "Khách vãng lai" && gRow.guest_class === "12A", gRow.guest_name + " / " + gRow.guest_class);

// ---------- (a1) HS đăng nhập, không nhập họ tên/lớp → gắn studentId, lấy tên/lớp từ hồ sơ ----------
const s1 = await Actions.startExamAttempt.handler(anonCtx(), { token: LINK_TOKEN, sessionToken: STUDENT_TOKEN });
const s1Row = attemptRow(s1.attemptId);
check("(a1) HS đăng nhập → studentId đúng", s1Row.student_id === student.id, "student_id=" + s1Row.student_id);
check("(a1) họ tên/lớp lấy từ hồ sơ", s1Row.guest_name === "Kiểm thử link mở" && s1Row.guest_class === "12KT", s1Row.guest_name + " / " + s1Row.guest_class);
check("(a1) vẫn cấp mã khách để làm tiếp", typeof s1.guestToken === "string" && s1.guestToken.length >= 20, "guestToken=" + String(s1.guestToken).slice(0, 8) + "…");

// ---------- (a2) HS đăng nhập + nhập họ tên khác → tên nhập tay được giữ ----------
const s2 = await Actions.startExamAttempt.handler(anonCtx(), { token: LINK_TOKEN, sessionToken: STUDENT_TOKEN, guestName: "Tên khác", guestClass: "11B" });
const s2Row = attemptRow(s2.attemptId);
check("(a2) HS đăng nhập + tên tay → studentId đúng, giữ tên tay", s2Row.student_id === student.id && s2Row.guest_name === "Tên khác" && s2Row.guest_class === "11B", s2Row.guest_name + " / " + s2Row.guest_class);

// ---------- Phiên không hợp lệ / Demo → coi như khách, không chặn ----------
const bad = await Actions.startExamAttempt.handler(anonCtx(), { token: LINK_TOKEN, sessionToken: "00".repeat(32), guestName: "Khách lạ", guestClass: "12A" });
check("phiên sai → coi như khách (studentId null), không chặn", attemptRow(bad.attemptId).student_id === null);
const dem = await Actions.startExamAttempt.handler(anonCtx(), { token: LINK_TOKEN, sessionToken: DEMO_TOKEN, guestName: "Khách demo", guestClass: "12A" });
check("phiên Demo → coi như khách (studentId null)", attemptRow(dem.attemptId).student_id === null);

// ---------- (c) Làm bài + nộp trên lượt của HS → đếm vào hồ sơ ----------
// Đáp án đúng (không xáo phương án): Q1 "0" (A), Q2 "1" (B), Q3 "2" (C), Q4 "3" (D).
// Làm: Q1 đúng, Q2 sai, Q3 sai, Q4 đúng → 2/4 đúng.
const answers = [[libQs[0], "0"], [libQs[1], "0"], [libQs[2], "0"], [libQs[3], "3"]];
for (const [qid, value] of answers) {
  const saved = await Actions.saveExamAnswer.handler(anonCtx(), { attemptId: s1.attemptId, questionId: qid, selectedValue: value, sessionToken: STUDENT_TOKEN });
  if (!saved.ok) throw new Error("saveExamAnswer thất bại ở câu " + qid);
}
const sub = await Actions.submitExamAttempt.handler(anonCtx(), { attemptId: s1.attemptId, sessionToken: STUDENT_TOKEN });
check("(c) nộp bài HS → 500/1000 (2/4 đúng)", sub.submitted === true && sub.score === 500 && sub.total === 1000, "score=" + sub.score + "/" + sub.total);
const lib = await Actions.listExamLibrary.handler(anonCtx(), { sessionToken: STUDENT_TOKEN });
const libRow = lib.exams.find((e) => e.id === libExam.id);
check("(c) attemptCount=1, bestScore=5", libRow && libRow.attemptCount === 1 && libRow.bestScore === 5, JSON.stringify(libRow && { attemptCount: libRow.attemptCount, bestScore: libRow.bestScore }));
const seaCount = sqlite.query("SELECT count(*) c FROM student_exam_answers WHERE student_id=?").get(student.id).c;
// Link đề thư viện KHÔNG ghi studentExamAnswers theo thiết kế có sẵn
// (finalizeExamAttempt: chỉ ghi cho link đề đã tạo có examId; đề thư viện
// được phân tích chỗ yếu qua resultsJson) — nên ở đây phải là 0.
check("(c) link thư viện không ghi studentExamAnswers (theo thiết kế)", seaCount === 0, "count=" + seaCount);
const snap = sqlite.query("SELECT analysis_json FROM student_weakness_snapshots WHERE student_id=?").get(student.id);
const snapData = snap ? JSON.parse(snap.analysis_json) : null;
const snapLesson = snapData?.lessons?.find((l) => l.lesson === "Bài kiểm thử liên kết");
check("(c) snapshot chỗ yếu có bài (sai 2/4)", snapLesson && snapLesson.wrong === 2 && snapLesson.total === 4, JSON.stringify(snapLesson && { wrong: snapLesson.wrong, total: snapLesson.total }));
const weak = await Actions.analyzeStudentWeakness.handler(ownerCtx(), { studentId: student.id });
const weakLesson = weak.weakLessons.find((l) => l.lesson === "Bài kiểm thử liên kết");
check("(c) analyzeStudentWeakness thấy bài yếu 50%", weakLesson && Math.abs(weakLesson.wrongRate - 0.5) < 1e-9, JSON.stringify(weakLesson && { wrongRate: weakLesson.wrongRate }));

// ---------- (d) Làm tiếp bằng mã khách khi phiên đã mất ----------
const resumed = await Actions.startExamAttempt.handler(anonCtx(), { token: LINK_TOKEN, guestToken: s2.guestToken });
check("(d) resume bằng mã khách (không phiên) → đúng lượt S2", resumed.resumed === true && resumed.attemptId === s2.attemptId, "resumed=" + resumed.resumed + " attemptId=" + resumed.attemptId);
const saveGuest = await Actions.saveExamAnswer.handler(anonCtx(), { attemptId: s2.attemptId, questionId: libQs[0], selectedValue: "0", guestToken: s2.guestToken });
check("(d) lưu đáp án bằng mã khách trên lượt đã gắn studentId → ok", saveGuest.ok === true, JSON.stringify(saveGuest));
const subGuest = await Actions.submitExamAttempt.handler(anonCtx(), { attemptId: s2.attemptId, guestToken: s2.guestToken });
check("(d) nộp bài bằng mã khách → submitted", subGuest.submitted === true, "score=" + subGuest.score);

// ---------- Lượt registered (không mã khách) vẫn bắt buộc phiên ----------
const [regAttempt] = await db.insert(schema.examAttempts).values({
  linkId: link.id, studentId: student.id, guestName: null, guestClass: null, guestTokenHash: null,
  questionOrderJson: JSON.stringify(libQs), optionOrderJson: "{}",
  startedAt: new Date(now), deadlineAt: new Date(now + 90 * 60 * 1000), status: "in_progress",
  resultVisibility: "immediate", showAnswers: true, hideWrongAnswers: false,
}).returning({ id: schema.examAttempts.id });
let regThrew = "";
try {
  await Actions.saveExamAnswer.handler(anonCtx(), { attemptId: regAttempt.id, questionId: libQs[0], selectedValue: "0", guestToken: randomBytes(18).toString("hex") });
} catch (e) { regThrew = String(e?.message ?? e); }
check("lượt không mã khách + chỉ mã khách lạ → chặn (bắt buộc phiên)", regThrew.includes("Phiên đăng nhập"), regThrew.slice(0, 80));

// ---------- Bảng kết quả giáo viên: hàng HS hiện tên/lớp từ hồ sơ ----------
const results = await Actions.getExamLinkResults.handler(ownerCtx(), { linkId: link.id });
const s1Res = results.results.find((r) => r.attemptId === s1.attemptId);
const gRes = results.results.find((r) => r.attemptId === g.attemptId);
check("kết quả GV: hàng HS hiện tên/lớp hồ sơ, isGuest false", s1Res && s1Res.studentName === "Kiểm thử link mở" && s1Res.studentClass === "12KT" && s1Res.isGuest === false, JSON.stringify(s1Res && { studentName: s1Res.studentName, studentClass: s1Res.studentClass, isGuest: s1Res.isGuest }));
check("kết quả GV: hàng khách hiện tên khách, isGuest true", gRes && gRes.studentName === "Khách vãng lai" && gRes.isGuest === true, JSON.stringify(gRes && { studentName: gRes.studentName, isGuest: gRes.isGuest }));

// ---------- Dọn sạch dữ liệu kiểm thử ----------
const myAttemptIds = [g.attemptId, s1.attemptId, s2.attemptId, bad.attemptId, dem.attemptId, regAttempt.id];
for (const id of myAttemptIds) {
  sqlite.query("DELETE FROM exam_attempt_answers WHERE attempt_id=?").run(id);
  sqlite.query("DELETE FROM exam_attempts WHERE id=?").run(id);
}
sqlite.query("DELETE FROM student_exam_answers WHERE student_id=?").run(student.id);
sqlite.query("DELETE FROM student_weakness_snapshots WHERE student_id=?").run(student.id);
sqlite.query("DELETE FROM student_sessions WHERE student_id IN (?,?)").run(student.id, demoStudent.id);
sqlite.query("DELETE FROM students WHERE id IN (?,?)").run(student.id, demoStudent.id);
sqlite.query("DELETE FROM exam_share_links WHERE id=?").run(link.id);
sqlite.query("DELETE FROM library_exam_questions WHERE exam_id=?").run(libExam.id);
sqlite.query("DELETE FROM library_exams WHERE id=?").run(libExam.id);
for (const id of bank) sqlite.query("DELETE FROM bank_questions WHERE id=?").run(id);
const left = {
  students: sqlite.query("SELECT count(*) c FROM students").get().c,
  links: sqlite.query("SELECT count(*) c FROM exam_share_links").get().c,
  attempts: sqlite.query("SELECT count(*) c FROM exam_attempts").get().c,
  libExams: sqlite.query("SELECT count(*) c FROM library_exams").get().c,
  bankQs: sqlite.query("SELECT count(*) c FROM bank_questions").get().c,
  sessions: sqlite.query("SELECT count(*) c FROM student_sessions").get().c,
  snapshots: sqlite.query("SELECT count(*) c FROM student_weakness_snapshots").get().c,
};
check("dọn sạch: DB chạy về 0 ở mọi bảng kiểm thử", Object.values(left).every((v) => v === 0), JSON.stringify(left));

console.log(`\nKết quả: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
