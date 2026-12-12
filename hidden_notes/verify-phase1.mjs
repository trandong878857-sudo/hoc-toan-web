// Kiểm chứng Giai đoạn 1 đa giáo viên trên server LIVE (chạy trong container).
// Dùng: bun /tmp/verify-phase1.mjs — in PASS/FAIL từng bước, thoát 1 nếu có lỗi.
// Dữ liệu kiểm thử dùng email @example.com, dọn bằng cleanup-phase1.mjs sau.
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

// 1. Đăng ký giáo viên A (pending) + OTP + đăng nhập
const regA = await call("registerTeacher", { name: "GV Kiểm thử A", email: "gv-kiem-thu-a@example.com", phone: "0900000001", subject: "Toán", school: "THPT Kiểm thử" });
check("1. registerTeacher A", regA.status === 200 && regA.data?.teacherId > 0, JSON.stringify(regA.data ?? regA));
const teacherAId = regA.data?.teacherId;
const codeA = teacherCode(teacherAId);
check("1b. mã OTP giáo viên A đã tạo", typeof codeA === "string" && /^\d{6}$/.test(codeA));
const verA = await call("verifyTeacherLoginCode", { email: "gv-kiem-thu-a@example.com", code: codeA });
check("1c. verifyTeacherLoginCode A", verA.status === 200 && verA.data?.teacher?.status === "pending", JSON.stringify(verA.data?.teacher ?? verA));
const tokenA = verA.data?.sessionToken ?? "";
const sessA = await call("getTeacherSession", { teacherToken: tokenA });
check("1d. getTeacherSession A pending", sessA.status === 200 && sessA.data?.teacher?.status === "pending");

// 2. Workspace giáo viên A: chỉ thấy dữ liệu mình, chưa có lớp
const wsA = await call("getWorkspace", { teacherToken: tokenA });
check("2. getWorkspace A có teacher + 0 lớp", wsA.status === 200 && wsA.data?.teacher?.id === teacherAId && wsA.data?.courses?.length === 0, `courses=${wsA.data?.courses?.length}`);

// 3. Giáo viên A tạo lớp (giá gửi 999000 phải bị ép về 0, sinh mã lớp)
const courseA = await call("saveCourse", { teacherToken: tokenA, title: "Lớp kiểm thử 10A1", grade: "Lớp 10", description: "Lớp kiểm thử GĐ1", priceVnd: 999000, status: "published" });
check("3. saveCourse A", courseA.status === 200 && courseA.data?.id > 0, JSON.stringify(courseA.data ?? courseA));
const courseAId = courseA.data?.id;
const courseARow = db.query("SELECT class_code AS code, price_vnd AS price, owner_id AS ownerId FROM courses WHERE id = ?").get(courseAId);
check("3b. lớp A có mã 6 ký tự + giá 0 + owner_id=A", /^[A-Z0-9]{6}$/.test(courseARow?.code ?? "") && courseARow?.price === 0 && courseARow?.ownerId === teacherAId, JSON.stringify(courseARow));
const byCode = await call("getClassByCode", { classCode: courseARow.code });
check("3c. getClassByCode tìm thấy lớp A", byCode.status === 200 && byCode.data?.found === true && byCode.data?.course?.teacherName === "GV Kiểm thử A", JSON.stringify(byCode.data ?? byCode));

// 4. Giáo viên A tạo học sinh trực tiếp, rồi học sinh lấy phiên email OTP
// (createRegistrationLink là luồng riêng của chủ sở hữu — giáo viên không
// dùng link đăng ký mà dùng mã lớp, nên bước này dùng createStudent.)
const studentA = await call("createStudent", { teacherToken: tokenA, name: "HS Kiểm thử", className: "10A1", email: "hs-kiem-thu@example.com", accessCode: "HSKT-0001" });
check("4. createStudent (giáo viên A tạo HS)", studentA.status === 200 && studentA.data?.id > 0, JSON.stringify(studentA.data ?? studentA));
const reqCode = await call("requestEmailLoginCode", { email: "hs-kiem-thu@example.com" });
check("4b. requestEmailLoginCode HS", reqCode.status === 200, JSON.stringify(reqCode.data ?? reqCode));
const codeS = studentCode("hs-kiem-thu@example.com");
const verS = await call("verifyEmailLoginCode", { email: "hs-kiem-thu@example.com", code: codeS });
check("4c. verifyEmailLoginCode HS", verS.status === 200 && typeof verS.data?.sessionToken === "string", JSON.stringify(verS.data?.student ?? verS));
const tokenS = verS.data?.sessionToken ?? "";
const dashByCode = await call("getStudentDashboard", { accessCode: "HSKT-0001" });
check("4d. getStudentDashboard bằng mã học sinh", dashByCode.status === 200 && dashByCode.data?.student?.name === "HS Kiểm thử", JSON.stringify(dashByCode.data?.student ?? dashByCode));

// 5. Học sinh xin vào lớp B (lớp thứ hai của A) → chờ duyệt → A duyệt → đã vào
const courseB = await call("saveCourse", { teacherToken: tokenA, title: "Lớp kiểm thử 10A2", grade: "Lớp 10", description: "", priceVnd: 0, status: "published" });
const courseBId = courseB.data?.id;
const codeB = db.query("SELECT class_code AS c FROM courses WHERE id = ?").get(courseBId)?.c;
const join = await call("requestClassJoin", { classCode: codeB, sessionToken: tokenS });
check("5. requestClassJoin lớp B → pending", join.status === 200 && join.data?.status === "pending", JSON.stringify(join.data ?? join));
const members = await call("listClassMembers", { courseId: courseBId, teacherToken: tokenA });
check("5b. listClassMembers B có 1 chờ duyệt", members.status === 200 && members.data?.members?.length === 1 && members.data.members[0].status === "pending", JSON.stringify(members.data ?? members));
const membershipId = members.data?.members?.[0]?.membershipId;
const approve = await call("setClassMemberStatus", { membershipId, action: "approve", teacherToken: tokenA });
check("5c. setClassMemberStatus approve", approve.status === 200 && approve.data?.ok === true, JSON.stringify(approve.data ?? approve));
const myClasses = await call("listMyClasses", { sessionToken: tokenS });
check("5d. listMyClasses HS thấy lớp B đã vào", myClasses.status === 200 && myClasses.data?.classes?.length === 1 && myClasses.data.classes[0].status === "approved" && myClasses.data.classes[0].courseId === courseBId, JSON.stringify(myClasses.data ?? myClasses));

// 6. Mời học sinh bằng email vào lớp A
const invite = await call("inviteStudentToClass", { courseId: courseAId, email: "hs-moi@example.com", name: "HS Được mời", teacherToken: tokenA });
check("6. inviteStudentToClass", invite.status === 200 && invite.data?.ok === true, JSON.stringify(invite.data ?? invite));
const invitedRow = db.query("SELECT status AS s FROM class_memberships WHERE course_id = ? AND student_id = ?").get(courseAId, invite.data?.studentId);
check("6b. học sinh được mời đã vào lớp ngay", invitedRow?.s === "approved");

// 7. Giáo viên B: cô lập dữ liệu
const regB = await call("registerTeacher", { name: "GV Kiểm thử B", email: "gv-kiem-thu-b@example.com", phone: "0900000002", subject: "Toán", school: "THPT Kiểm thử" });
const teacherBId = regB.data?.teacherId;
const verB = await call("verifyTeacherLoginCode", { email: "gv-kiem-thu-b@example.com", code: teacherCode(teacherBId) });
const tokenB = verB.data?.sessionToken ?? "";
const wsB = await call("getWorkspace", { teacherToken: tokenB });
check("7. getWorkspace B không thấy lớp của A", wsB.status === 200 && wsB.data?.courses?.length === 0, `courses=${wsB.data?.courses?.length}`);
const courseAsB = await call("getCourse", { id: courseAId, teacherToken: tokenB });
check("7b. getCourse lớp A bằng token B bị chặn", courseAsB.status !== 200, `status=${courseAsB.status} ${courseAsB.error ?? ""}`);
const membersAsB = await call("listClassMembers", { courseId: courseAId, teacherToken: tokenB });
check("7c. listClassMembers lớp A bằng token B bị chặn", membersAsB.status !== 200, `status=${membersAsB.status}`);
const bankB = await call("listQuestionBank", { teacherToken: tokenB, search: "", limit: 0, offset: 0 });
check("7d. ngân hàng của B trống (không thấy 21 câu của owner)", bankB.status === 200 && bankB.data?.summary?.total === 0, `total=${bankB.data?.summary?.total}`);
const insightsB = await call("listStudentInsights", { teacherToken: tokenB });
check("7e. học sinh của B trống", insightsB.status === 200 && (insightsB.data?.students?.length ?? -1) === 0, `students=${insightsB.data?.students?.length}`);

// 8. Cổng admin không có cookie owner → 403 (cần Alpha kiểm tra bằng trình duyệt)
const listT = await call("listTeachers", {});
check("8. listTeachers không owner → 403", listT.status === 403, `status=${listT.status}`);
const setT = await call("setTeacherStatus", { teacherId: teacherAId, action: "approve" });
check("8b. setTeacherStatus không owner → 403", setT.status === 403, `status=${setT.status}`);

// 9. Luồng cũ không đổi: mặt tiền công khai không lộ lớp giáo viên; link thi cũ còn chạy
const wsAnon = await call("getWorkspace", {});
check("9. getWorkspace ẩn danh không thấy lớp giáo viên", wsAnon.status === 200 && wsAnon.data?.courses?.length === 0, `courses=${wsAnon.data?.courses?.length}`);
const liveToken = db.query("SELECT token AS t FROM exam_share_links ORDER BY id DESC LIMIT 1").get()?.t;
const pubExam = await call("getPublicExamByToken", { token: liveToken });
check("9b. getPublicExamByToken link thi cũ còn chạy", pubExam.status === 200 && pubExam.data?.found === true && pubExam.data?.examTitle === "kiem tra gk1", JSON.stringify(pubExam.data ?? pubExam));

// 10. Tự động duyệt: bật autoApprove ở lớp B rồi HS mới xin vào → vào ngay
const autoOn = await call("setClassAutoApprove", { courseId: courseBId, autoApprove: true, teacherToken: tokenA });
check("10. setClassAutoApprove B = true", autoOn.status === 200 && autoOn.data?.ok === true, JSON.stringify(autoOn.data ?? autoOn));
await call("createStudent", { teacherToken: tokenA, name: "HS Kiểm thử 2", className: "10A1", email: "hs-kiem-thu-2@example.com", accessCode: "HSKT-0002" });
await call("requestEmailLoginCode", { email: "hs-kiem-thu-2@example.com" });
const verS2 = await call("verifyEmailLoginCode", { email: "hs-kiem-thu-2@example.com", code: studentCode("hs-kiem-thu-2@example.com") });
const tokenS2 = verS2.data?.sessionToken ?? "";
// HS2 chưa là thành viên lớp nào; tạo lớp C (auto-approve) để thử xin vào bằng mã lớp
const courseC = await call("saveCourse", { teacherToken: tokenA, title: "Lớp kiểm thử 10A3", grade: "Lớp 10", description: "", priceVnd: 0, status: "published" });
const courseCId = courseC.data?.id;
await call("setClassAutoApprove", { courseId: courseCId, autoApprove: true, teacherToken: tokenA });
const codeC = db.query("SELECT class_code AS c FROM courses WHERE id = ?").get(courseCId)?.c;
const joinC = await call("requestClassJoin", { classCode: codeC, sessionToken: tokenS2 });
check("10b. requestClassJoin lớp auto-approve → approved ngay", joinC.status === 200 && joinC.data?.status === "approved", JSON.stringify(joinC.data ?? joinC));

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
