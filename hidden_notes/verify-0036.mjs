// Kiểm chứng migration 0036 + chế độ đối tượng dự thi (open/registered).
// Chạy trong container: bun /tmp/verify-0036.mjs — thoát 1 nếu có lỗi.
// Dữ liệu kiểm thử dùng email @example.com, dọn bằng cleanup-0036.mjs sau.
import { Database } from "bun:sqlite";

const BASE = "http://localhost:3000/actions";
const db = new Database(process.env.APP_DB || "/app/app.db");
let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}
async function call(action, args = {}) {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ...body };
}
const teacherCode = (teacherId) =>
  db.query("SELECT code_plain AS c FROM teacher_login_codes WHERE teacher_id = ? ORDER BY created_at DESC LIMIT 1").get(teacherId)?.c;
const studentCode = (email) =>
  db.query("SELECT code_plain AS c FROM student_login_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1").get(email)?.c;

// 1. Giáo viên test T đăng ký + OTP + đăng nhập
const regT = await call("registerTeacher", { name: "GV Kiểm thử 0036", email: "gv-kiem-thu-0036@example.com", phone: "0900000036", subject: "Toán", school: "THPT Kiểm thử" });
check("1. registerTeacher T", regT.status === 200 && regT.data?.teacherId > 0, JSON.stringify(regT.data ?? regT));
const teacherId = regT.data?.teacherId;
const verT = await call("verifyTeacherLoginCode", { email: "gv-kiem-thu-0036@example.com", code: teacherCode(teacherId) });
check("1b. verifyTeacherLoginCode T", verT.status === 200 && typeof verT.data?.sessionToken === "string");
const tokenT = verT.data?.sessionToken ?? "";

// 2. Giáo viên T tạo bài học trong danh mục + 1 câu hỏi + ma trận + sinh đề (publish)
const bl = await call("saveBankLesson", { teacherToken: tokenT, grade: "Lớp 10", chapter: "Chương kiểm thử 0036", title: "Bài kiểm thử 0036" });
check("2. saveBankLesson T", bl.status === 200 && bl.data?.id > 0, JSON.stringify(bl.data ?? bl));
const q = await call("saveBankQuestion", { teacherToken: tokenT, grade: "Lớp 10", lesson: "Bài kiểm thử 0036", questionType: "multiple_choice", level: 1, promptTex: "Tính $1+1$ bằng bao nhiêu? (câu thử 0036)", options: ["$1$", "$2$", "$3$", "$4$"], answerTex: "B", explanationTex: "Đáp án đúng là B.", tags: "KT0036", status: "approved" });
check("2b. saveBankQuestion T", q.status === 200 && q.data?.id > 0, JSON.stringify(q.data ?? q));
const m = await call("saveExamMatrix", { teacherToken: tokenT, title: "Ma trận kiểm thử 0036", grade: "Lớp 10", durationMinutes: 15, shuffleQuestions: true, shuffleOptions: true, rows: [{ lesson: "Bài kiểm thử 0036", questionType: "multiple_choice", level: 1, quantity: 1 }] });
check("2c. saveExamMatrix T", m.status === 200 && m.data?.id > 0, JSON.stringify(m.data ?? m));
const g = await call("generateExam", { teacherToken: tokenT, matrixId: m.data?.id, publish: true, versionCount: 1 });
check("2d. generateExam T", g.status === 200 && g.data?.ok === true && (g.data?.id ?? 0) > 0, JSON.stringify(g.data ?? g));
const examId = g.data?.id ?? g.data?.ids?.[0];

// 3. Giáo viên T tạo học sinh test + lấy phiên OTP
const st = await call("createStudent", { teacherToken: tokenT, name: "HS Kiểm thử 0036", className: "10A1", email: "hs-kiem-thu-0036@example.com", accessCode: "KT36-0001" });
check("3. createStudent T", st.status === 200 && st.data?.id > 0, JSON.stringify(st.data ?? st));
const studentId = st.data?.id;
const reqS = await call("requestEmailLoginCode", { email: "hs-kiem-thu-0036@example.com" });
check("3b. requestEmailLoginCode HS", reqS.status === 200, JSON.stringify(reqS.data ?? reqS));
const verS = await call("verifyEmailLoginCode", { email: "hs-kiem-thu-0036@example.com", code: studentCode("hs-kiem-thu-0036@example.com") });
check("3c. verifyEmailLoginCode HS", verS.status === 200 && typeof verS.data?.sessionToken === "string");
const tokenS = verS.data?.sessionToken ?? "";

// 4. Tạo link A KHÔNG truyền accessMode → máy chủ phải mặc định "open"
const linkA = await call("createExamShareLink", { teacherToken: tokenT, examId, config: { shuffleQuestions: true, shuffleOptions: true, monitorTabSwitch: true, maxTabSwitches: null, openAt: null, closeAt: null, resultVisibility: "immediate", showAnswers: true, hideWrongAnswers: false } });
check("4. createExamShareLink A (không accessMode)", linkA.status === 200 && typeof linkA.data?.token === "string", JSON.stringify(linkA.data ?? linkA));
const tokenA = linkA.data?.token ?? "";
const linkAId = linkA.data?.linkId;
const pubA = await call("getPublicExamByToken", { token: tokenA });
check("4b. link A mặc định accessMode=open", pubA.status === 200 && pubA.data?.accessMode === "open" && pubA.data?.found === true, `accessMode=${pubA.data?.accessMode}`);

// 5. Chế độ OPEN: khách vào bằng họ tên + lớp, không cần OTP
const startG = await call("startExamAttempt", { token: tokenA, guestName: "Nguyễn Văn Khách", guestClass: "12A1" });
check("5. open: start bằng tên+lớp (không OTP)", startG.status === 200 && typeof startG.data?.attemptId === "number" && typeof startG.data?.guestToken === "string" && (startG.data?.questions?.length ?? 0) > 0, JSON.stringify({ attemptId: startG.data?.attemptId, q: startG.data?.questions?.length, hasToken: typeof startG.data?.guestToken }));
const attemptG = startG.data?.attemptId;
const guestToken = startG.data?.guestToken ?? "";
const qid = startG.data?.questions?.[0]?.bankQuestionId;
const saveG = await call("saveExamAnswer", { attemptId: attemptG, bankQuestionId: qid, selectedValue: "1", guestToken });
check("5b. open: saveExamAnswer bằng guestToken", saveG.status === 200 && saveG.data?.ok === true, JSON.stringify(saveG.data ?? saveG));
const tabG = await call("recordTabSwitch", { attemptId: attemptG, guestToken });
check("5c. open: recordTabSwitch bằng guestToken", tabG.status === 200 && tabG.data?.tabSwitchCount === 1, JSON.stringify(tabG.data ?? tabG));
const badSave = await call("saveExamAnswer", { attemptId: attemptG, bankQuestionId: qid, selectedValue: "0", guestToken: "000000000000000000000000000000000000" });
check("5d. open: guestToken sai bị từ chối", badSave.status !== 200 || Boolean(badSave.error), `status=${badSave.status}`);
const noName = await call("startExamAttempt", { token: tokenA, guestClass: "12A1" });
check("5e. open: thiếu họ tên bị từ chối", noName.status !== 200 || Boolean(noName.error), `status=${noName.status}`);
const noClass = await call("startExamAttempt", { token: tokenA, guestName: "Nguyễn Văn Khách" });
check("5f. open: thiếu lớp bị từ chối", noClass.status !== 200 || Boolean(noClass.error), `status=${noClass.status}`);
// Làm tiếp bằng mã khách (tải lại trang): start lại với cùng guestToken.
const resumeG = await call("startExamAttempt", { token: tokenA, guestName: "Nguyễn Văn Khách", guestClass: "12A1", guestToken });
check("5g. open: resume bằng guestToken", resumeG.status === 200 && resumeG.data?.resumed === true && resumeG.data?.attemptId === attemptG, `resumed=${resumeG.data?.resumed} attemptId=${resumeG.data?.attemptId}`);
const subG = await call("submitExamAttempt", { attemptId: attemptG, guestToken });
check("5h. open: submit bằng guestToken", subG.status === 200 && subG.data?.submitted === true && typeof subG.data?.score === "number", `score=${subG.data?.score}`);
const resG = await call("getExamLinkResults", { teacherToken: tokenT, linkId: linkAId });
const rowG = resG.data?.results?.[0];
check("5i. open: kết quả hiện đúng tên+lớp khách", resG.status === 200 && rowG?.studentName === "Nguyễn Văn Khách" && rowG?.studentClass === "12A1" && rowG?.isGuest === true && rowG?.studentId === null && rowG?.status === "submitted", JSON.stringify(rowG ?? resG));
const linksAfterG = await call("listExamShareLinks", { teacherToken: tokenT, examId });
const linkRowG = linksAfterG.data?.links?.find((l) => l.linkId === linkAId);
check("5j. open: bộ đếm link tính bài khách (1 làm · 1 nộp)", linkRowG?.started === 1 && linkRowG?.submitted === 1, `started=${linkRowG?.started} submitted=${linkRowG?.submitted}`);

// 6. Đổi link A sang "registered" bằng update (patch)
const upd = await call("updateExamShareLink", { teacherToken: tokenT, linkId: linkAId, config: { accessMode: "registered" } });
check("6. updateExamShareLink accessMode=registered", upd.status === 200 && upd.data?.ok === true, JSON.stringify(upd.data ?? upd));
const pubA2 = await call("getPublicExamByToken", { token: tokenA });
check("6b. link A giờ accessMode=registered", pubA2.data?.accessMode === "registered", `accessMode=${pubA2.data?.accessMode}`);
const startGuestBlocked = await call("startExamAttempt", { token: tokenA, guestName: "Người lạ", guestClass: "11B2" });
check("6c. registered: khách không OTP bị từ chối", startGuestBlocked.status !== 200 || Boolean(startGuestBlocked.error), `status=${startGuestBlocked.status}`);
const reqUnknown = await call("requestEmailLoginCode", { email: "khong-co-trong-he-thong@example.com" });
check("6d. registered: email chưa đăng ký không lấy được mã", reqUnknown.status !== 200 || Boolean(reqUnknown.error), `status=${reqUnknown.status}`);

// 7. Chế độ REGISTERED: học sinh đã đăng ký vào bằng OTP
const startS = await call("startExamAttempt", { token: tokenA, sessionToken: tokenS });
check("7. registered: start bằng phiên OTP", startS.status === 200 && typeof startS.data?.attemptId === "number" && startS.data?.guestToken === null && (startS.data?.questions?.length ?? 0) > 0, JSON.stringify({ attemptId: startS.data?.attemptId, guestToken: startS.data?.guestToken }));
const attemptS = startS.data?.attemptId;
const qidS = startS.data?.questions?.[0]?.bankQuestionId;
const saveS = await call("saveExamAnswer", { attemptId: attemptS, bankQuestionId: qidS, selectedValue: "1", sessionToken: tokenS });
check("7b. registered: saveExamAnswer bằng phiên OTP", saveS.status === 200 && saveS.data?.ok === true);
const subS = await call("submitExamAttempt", { attemptId: attemptS, sessionToken: tokenS });
check("7c. registered: submit bằng phiên OTP", subS.status === 200 && subS.data?.submitted === true && typeof subS.data?.score === "number", `score=${subS.data?.score}`);
const resS = await call("getExamLinkResults", { teacherToken: tokenT, linkId: linkAId });
const rowS = resS.data?.results?.find((r) => r.studentId === studentId);
check("7d. registered: kết quả hiện đúng HS đã đăng ký", rowS?.studentName === "HS Kiểm thử 0036" && rowS?.studentClass === "10A1" && rowS?.isGuest === false && rowS?.status === "submitted", JSON.stringify(rowS ?? resS));
const linksAfterS = await call("listExamShareLinks", { teacherToken: tokenT, examId });
const linkRowS = linksAfterS.data?.links?.find((l) => l.linkId === linkAId);
check("7e. registered: bộ đếm link = 2 làm · 2 nộp", linkRowS?.started === 2 && linkRowS?.submitted === 2, `started=${linkRowS?.started} submitted=${linkRowS?.submitted}`);
// Không tạo hồ sơ HS cho khách: chỉ có 1 HS test trong DB (HS đã đăng ký).
const guestStudents = db.query("SELECT COUNT(*) c FROM students WHERE name = 'Nguyễn Văn Khách'").get().c;
check("7f. không tạo hồ sơ HS cho khách", guestStudents === 0, `count=${guestStudents}`);

// 8. Tạo link B với accessMode=registered ngay từ đầu
const linkB = await call("createExamShareLink", { teacherToken: tokenT, examId, config: { shuffleQuestions: true, shuffleOptions: true, monitorTabSwitch: true, maxTabSwitches: null, openAt: null, closeAt: null, resultVisibility: "immediate", showAnswers: true, hideWrongAnswers: false, accessMode: "registered" } });
check("8. createExamShareLink B accessMode=registered", linkB.status === 200 && typeof linkB.data?.token === "string");
const pubB = await call("getPublicExamByToken", { token: linkB.data?.token });
check("8b. link B accessMode=registered", pubB.data?.accessMode === "registered", `accessMode=${pubB.data?.accessMode}`);

console.log(failures === 0 ? "ALL VERIFY-0036 CHECKS PASSED" : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
