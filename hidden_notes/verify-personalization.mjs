// Kiểm chứng cá nhân hóa học sinh + tối ưu giao diện học sinh (migration 0042).
// Chạy trong container: bun /tmp/verify-personalization.mjs — thoát 1 nếu có lỗi.
// Toàn bộ dữ liệu kiểm thử ở phạm vi DEMO (demo: true) — không đụng dữ liệu thật.
// Phần giao diện tab (client) kiểm bằng đọc mã nguồn đã deploy + cờ enrolled
// từ server (tab suy trực tiếp từ cờ này trong App.tsx); phần server kiểm
// đầy đủ qua /actions. Dọn bằng các action delete (demo) + xóa trực tiếp
// hàng test ở cuối script.
import { Database } from "bun:sqlite";

const BASE = "http://localhost:3000/actions";
const db = new Database(process.env.APP_DB || "/app/app.db");
let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}
async function call(action, args = {}) {
  const res = await fetch(BASE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, args }) });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ...body };
}
const isErr = (r) => r.status !== 200 || Boolean(r.error);
const now = Date.now();
const TAG = "KT-PERSO";

// 0. Snapshot dữ liệu thật (chỉ đọc)
const snapRealStudents = db.query("SELECT COUNT(*) c FROM students WHERE is_demo=0").get().c;
const snapRealLib = db.query("SELECT COUNT(*) c FROM library_exams WHERE is_demo=0").get().c;
const snapLinks = db.query("SELECT COUNT(*) c FROM exam_share_links").get().c;
const snapAttempts = db.query("SELECT COUNT(*) c FROM exam_attempts").get().c;
const snap821 = JSON.stringify(db.query("SELECT geq.position, geq.bank_question_id AS qid FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position").all());
console.log("snapshot: realStudents", snapRealStudents, "| realLib", snapRealLib, "| links", snapLinks, "| attempts", snapAttempts, "| 821 rows", JSON.parse(snap821).length);

// 1. Seed ngân hàng Demo: 2 bài (Lớp 12 + Lớp 10), câu L1/L2/L4
const bl12 = await call("saveBankLesson", { demo: true, grade: "Lớp 12", chapter: "Chương kiểm thử cá nhân hóa", title: "Bài kiểm thử cá nhân hóa" });
const bl10 = await call("saveBankLesson", { demo: true, grade: "Lớp 10", chapter: "Chương kiểm thử cá nhân hóa", title: "Bài kiểm thử cá nhân hóa 10" });
check("1. 2 bài ngân hàng Demo", bl12.status === 200 && bl12.data?.id > 0 && bl10.status === 200 && bl10.data?.id > 0);
const mkQ = (lesson, grade, n, level) => call("saveBankQuestion", { demo: true, grade, lesson, questionType: "multiple_choice", level, promptTex: `Tính $${n}+${n}$ bằng bao nhiêu? (câu perso ${n})`, options: [`$${n}$`, `$${2 * n}$`, `$${3 * n}$`, `$${4 * n}$`], answerTex: "B", explanationTex: "Đáp án đúng là B.", tags: TAG, status: "approved" });
const qL1 = [], qL2 = [], qL4 = [];
for (let n = 1; n <= 6; n += 1) qL1.push((await mkQ("Bài kiểm thử cá nhân hóa", "Lớp 12", n, 1)).data?.id);
for (let n = 11; n <= 16; n += 1) qL2.push((await mkQ("Bài kiểm thử cá nhân hóa", "Lớp 12", n, 2)).data?.id);
for (let n = 21; n <= 26; n += 1) qL4.push((await mkQ("Bài kiểm thử cá nhân hóa", "Lớp 12", n, 4)).data?.id);
const q10 = [];
for (let n = 31; n <= 32; n += 1) q10.push((await mkQ("Bài kiểm thử cá nhân hóa 10", "Lớp 10", n, 1)).data?.id);
const allSeedQ = [...qL1, ...qL2, ...qL4, ...q10];
check("1b. 20 câu ngân hàng Demo (L1x6, L2x6, L4x6, Lớp 10 x2)", allSeedQ.every((id) => id > 0), `ids=${allSeedQ.length}`);

// 1c. Đề gốc để ghi studentExamAnswers (ma trận 1 câu bài Lớp 12 mức 1)
const mx = await call("saveExamMatrix", { demo: true, title: "Ma trận kiểm thử cá nhân hóa", grade: "Lớp 12", durationMinutes: 15, shuffleQuestions: false, shuffleOptions: false, rows: [{ lesson: "Bài kiểm thử cá nhân hóa", questionType: "multiple_choice", level: 1, quantity: 1 }] });
const gen = await call("generateExam", { demo: true, matrixId: mx.data?.id, publish: false, versionCount: 1 });
const examSeed = gen.data?.id;
check("1c. đề gốc Demo để ghi bài nộp", gen.status === 200 && gen.data?.ok === true && examSeed > 0, `examSeed=${examSeed}`);
const insAns = db.prepare("INSERT INTO student_exam_answers (student_id, exam_id, bank_question_id, correct, created_at) VALUES (?, ?, ?, ?, ?)");
const seedAnswers = (studentId, pairs) => { for (const [qid, correct] of pairs) insAns.run(studentId, examSeed, qid, correct ? 1 : 0, now); };

// 2. Học sinh Demo + lưu hồ sơ (band boundaries)
const mkStudent = async (suffix, code) => (await call("createStudent", { demo: true, name: `Em Kiểm Thử Perso ${suffix}`, className: "12A1", email: `kt-perso-${suffix}@example.com`, accessCode: code })).data?.id;
const bandCases = [
  { suffix: "b45", code: "KT-PERSO-01", score: 4.5, band: "Yếu", cap: 2 },
  { suffix: "b50", code: "KT-PERSO-02", score: 5, band: "Trung bình", cap: 3 },
  { suffix: "b649", code: "KT-PERSO-03", score: 6.49, band: "Trung bình", cap: 3 },
  { suffix: "b65", code: "KT-PERSO-04", score: 6.5, band: "Khá", cap: 3 },
  { suffix: "b799", code: "KT-PERSO-05", score: 7.99, band: "Khá", cap: 3 },
  { suffix: "b80", code: "KT-PERSO-06", score: 8, band: "Giỏi", cap: 4 },
  { suffix: "b899", code: "KT-PERSO-07", score: 8.99, band: "Giỏi", cap: 4 },
  { suffix: "b90", code: "KT-PERSO-08", score: 9, band: "Xuất sắc", cap: 4 },
];
const bandIds = {};
for (const c of bandCases) {
  const id = await mkStudent(c.suffix, c.code);
  bandIds[c.suffix] = id;
  const save = await call("saveStudentProfile", { demo: true, accessCode: c.code, grade: "12", latestMathScore: c.score, province: "Tây Ninh", schoolName: "THPT Kiểm thử", purpose: "midterm", examInterests: ["tn"] });
  const okSave = save.status === 200 && save.data?.profile?.latestMathScore === c.score && save.data?.profile?.profileCompleted === true && save.data?.profile?.grade === "12";
  const an = await call("analyzeStudentWeakness", { demo: true, studentId: id });
  const okBand = an.status === 200 && an.data?.band === c.band && an.data?.bandSource === "profile" && an.data?.bandCapLevel === c.cap && an.data?.unlockedMaxLevel === c.cap && an.data?.leveledUp === null;
  check(`2. band ${c.score} → ${c.band} (trần ${c.cap}), nguồn profile`, id > 0 && okSave && okBand, `band=${an.data?.band} cap=${an.data?.bandCapLevel} unlocked=${an.data?.unlockedMaxLevel} src=${an.data?.bandSource}`);
}

// 2b. Validate hồ sơ: điểm/khối/purpose/interests sai phải bị chặn
const badScore = await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-01", grade: "12", latestMathScore: 11, province: "", schoolName: "", purpose: "midterm", examInterests: [] });
const badGrade = await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-01", grade: "9", latestMathScore: 5, province: "", schoolName: "", purpose: "midterm", examInterests: [] });
const badPurpose = await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-01", grade: "12", latestMathScore: 5, province: "", schoolName: "", purpose: "other", examInterests: [] });
const badInterest = await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-01", grade: "12", latestMathScore: 5, province: "", schoolName: "", purpose: "midterm", examInterests: ["xx"] });
check("2b. validate: điểm 11 / khối 9 / purpose lạ / interest lạ đều bị chặn", isErr(badScore) && isErr(badGrade) && isErr(badPurpose) && isErr(badInterest));

// 2c. Lớp 12 bỏ interests khi lưu khối khác; điểm trống vẫn lưu được
const g10 = await mkStudent("g10", "KT-PERSO-09");
const saveG10 = await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-09", grade: "10", latestMathScore: null, province: "Tây Ninh", schoolName: "THPT Kiểm thử", purpose: "final", examInterests: ["tn", "vact"] });
check("2c. khối 10: interests bị xóa, điểm trống vẫn lưu", saveG10.status === 200 && JSON.stringify(saveG10.data?.profile?.examInterests) === "[]" && saveG10.data?.profile?.latestMathScore === null, JSON.stringify(saveG10.data?.profile ?? saveG10));

// 3. Level-up: Yếu (trần 2) trả lời đúng 5/5 câu mức 2 → mở mức 3
const stuLU = await mkStudent("lu", "KT-PERSO-10");
await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-10", grade: "12", latestMathScore: 4.5, province: "", schoolName: "", purpose: "midterm", examInterests: ["tn"] });
seedAnswers(stuLU, qL2.slice(0, 5).map((qid) => [qid, 1]));
const anLU = await call("analyzeStudentWeakness", { demo: true, studentId: stuLU });
check("3. level-up: Yếu đúng 5/5 mức 2 → mở mức 3", anLU.status === 200 && anLU.data?.unlockedMaxLevel === 3 && anLU.data?.leveledUp?.from === 2 && anLU.data?.leveledUp?.to === 3 && anLU.data?.leveledUp?.total === 5 && anLU.data?.leveledUp?.correctRate === 1, JSON.stringify(anLU.data?.leveledUp ?? anLU));
// 3b. Dính (sticky): thêm 5 câu sai mức 2 (tỉ lệ còn 50%) → vẫn giữ mức 3
seedAnswers(stuLU, qL2.slice(0, 5).map((qid) => [qid, 0]));
const anLU2 = await call("analyzeStudentWeakness", { demo: true, studentId: stuLU });
check("3b. level-up dính: tỉ lệ mức 2 còn 50% vẫn giữ mức 3", anLU2.status === 200 && anLU2.data?.unlockedMaxLevel === 3 && anLU2.data?.leveledUp?.from === 2 && anLU2.data?.leveledUp?.to === 3, `unlocked=${anLU2.data?.unlockedMaxLevel}`);
// 3c. Đối chứng: chỉ đúng 4/4 câu mức 2 (< 5 câu) → không mở
const stuCT = await mkStudent("ct", "KT-PERSO-11");
await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-11", grade: "12", latestMathScore: 4.5, province: "", schoolName: "", purpose: "midterm", examInterests: ["tn"] });
seedAnswers(stuCT, qL2.slice(0, 4).map((qid) => [qid, 1]));
const anCT = await call("analyzeStudentWeakness", { demo: true, studentId: stuCT });
check("3c. đối chứng: đúng 4/4 mức 2 (<5 câu) → không mở mức", anCT.status === 200 && anCT.data?.unlockedMaxLevel === 2 && anCT.data?.leveledUp === null, `unlocked=${anCT.data?.unlockedMaxLevel}`);
// 3d. Xuất sắc đã ở trần 4 → không mở thêm
const stuXS = bandIds.b90;
seedAnswers(stuXS, qL4.slice(0, 5).map((qid) => [qid, 1]));
const anXS = await call("analyzeStudentWeakness", { demo: true, studentId: stuXS });
check("3d. Xuất sắc (trần 4) đúng 5/5 mức 4 → vẫn mức 4, không leveledUp", anXS.status === 200 && anXS.data?.unlockedMaxLevel === 4 && anXS.data?.leveledUp === null, `unlocked=${anXS.data?.unlockedMaxLevel}`);

// 4. Miễn phí vs đã vào lớp (cờ enrolled từ dashboard)
const stuFree = bandIds.b45; // đã có hồ sơ, chưa vào lớp nào
const dashFree = await call("getStudentDashboard", { demo: true, accessCode: "KT-PERSO-01" });
check("4. học sinh miễn phí: enrolled=false + hồ sơ trả về đúng", dashFree.status === 200 && dashFree.data?.enrolled === false && dashFree.data?.profile?.grade === "12" && dashFree.data?.profile?.latestMathScore === 4.5, `enrolled=${dashFree.data?.enrolled}`);
const course = await call("saveCourse", { demo: true, title: "Lớp kiểm thử cá nhân hóa 12", grade: "Lớp 12", description: "Lớp test", priceVnd: 0, status: "draft" });
const courseId = course.data?.id;
const stuEnr = await mkStudent("enr", "KT-PERSO-12");
await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-12", grade: "12", latestMathScore: 7, province: "", schoolName: "", purpose: "midterm", examInterests: ["tn"] });
db.prepare("INSERT INTO class_memberships (course_id, student_id, status, created_at, updated_at) VALUES (?, ?, 'approved', ?, ?)").run(courseId, stuEnr, now, now);
const dashEnr = await call("getStudentDashboard", { demo: true, accessCode: "KT-PERSO-12" });
check("4b. học sinh đã vào lớp: enrolled=true", courseId > 0 && dashEnr.status === 200 && dashEnr.data?.enrolled === true, `enrolled=${dashEnr.data?.enrolled}`);
// 4c. Bộ tab suy từ cờ enrolled (đọc mã nguồn App.tsx đã deploy)
const appSrc = await Bun.file("/app/client/src/App.tsx").text();
const freeTabs = appSrc.includes('const FREE_SECTIONS: StudentSection[] = ["library", "videos", "join"]');
const enrTabs = appSrc.includes('const ENROLLED_SECTIONS: StudentSection[] = ["missions", "overview", "weak", "library", "videos", "courses"]');
const noOldTabs = !appSrc.includes('"exams" | "practice" | "review"') && !appSrc.includes('section === "exams"') && !appSrc.includes('section === "practice"') && !appSrc.includes('section === "review"');
const defaultByType = appSrc.includes('const fallback = isEnrolled ? "missions" : "library"');
check("4c. App.tsx: miễn phí 3 tab, đã vào lớp 6 tab (Nhiệm vụ mặc định), không còn tab cũ", freeTabs && enrTabs && noOldTabs && defaultByType);
check("4d. App.tsx: form hồ sơ + nút Hồ sơ học tập + chip nhắc ở thư viện", appSrc.includes("Hồ sơ học tập của em") && appSrc.includes("Tham khảo tài liệu") && !appSrc.includes("dạo chơi") && appSrc.includes("Hoàn thiện hồ sơ học tập"));

// 5. Đề thư viện Demo (published) để kiểm thuật toán gợi ý
const libQ = (level, n) => ({ questionType: "multiple_choice", level, promptTex: `Tính $${n}+${n}$ bằng bao nhiêu? (câu thư viện perso ${n})`, options: [`$${n}$`, `$${2 * n}$`, `$${3 * n}$`, `$${4 * n}$`], answerTex: "B", explanationTex: "Đáp án đúng là B.", section: "PHẦN 2. TOÁN HỌC" });
const mkLib = async (title, examType, levels) => (await call("createExamLibraryItem", { demo: true, title, examType, schoolYear: "2026-2027", publish: true, questions: levels.map((lv, i) => libQ(lv, 500 + i)) })).data?.id;
const e1 = await mkLib("Đề TN kiểm thử mức 1-2", "Thi tốt nghiệp THPT", [1, 1, 2, 2]);
const e2 = await mkLib("Đề V-ACT kiểm thử mức 3-4", "V-ACT", [3, 3, 4, 4]);
const e3 = await mkLib("Đề ĐGNL kiểm thử mức 1", "ĐGNL", [1, 1]);
const e4 = await mkLib("Đề GK kiểm thử mức 2", "Kiểm tra giữa kỳ", [2, 2]);
const e5 = await mkLib("Đề lớp 10 kiểm thử mức 2", "Kiểm tra giữa kỳ", [2, 2]);
check("5. 5 đề thư viện Demo đã tạo (published)", [e1, e2, e3, e4, e5].every((id) => id > 0), `ids=${[e1, e2, e3, e4, e5].join(",")}`);
// E5: đưa 1 câu vào ngân hàng lớp 10 → khối của đề thành 10
const e5q = db.query("SELECT id FROM library_exam_questions WHERE exam_id=? ORDER BY position LIMIT 1").get(e5)?.id;
const banked = await call("addLibraryQuestionToBank", { demo: true, libraryQuestionId: e5q, grade: "Lớp 10", lesson: "Bài kiểm thử cá nhân hóa 10", level: 2 });
const bankedQId = banked.data?.bankQuestionId ?? 0;
check("5b. E5 đưa 1 câu vào ngân hàng lớp 10", banked.status === 200 && bankedQId > 0, JSON.stringify(banked.data ?? banked));

const listFor = async (code, extra = {}) => (await call("listExamLibrary", { demo: true, accessCode: code, ...extra })).data;
const testExams = (lib) => (lib?.exams ?? []).filter((e) => e.title.includes("kiểm thử mức"));
const idxOf = (list, id) => list.findIndex((e) => e.id === id);

// 5c. Học sinh lớp 12, quan tâm TN, mục đích giữa kỳ, Yếu (trần 2)
const libF1 = await listFor("KT-PERSO-01");
const tF1 = testExams(libF1);
const byIdF1 = Object.fromEntries(tF1.map((e) => [e.id, e]));
check("5c. khối suy đúng: E1/E2/E3=12 (từ loại kỳ thi), E4=null (chung), E5=10 (từ ngân hàng)", byIdF1[e1]?.grade === "12" && byIdF1[e2]?.grade === "12" && byIdF1[e3]?.grade === "12" && byIdF1[e4]?.grade === null && byIdF1[e5]?.grade === "10", JSON.stringify(tF1.map((e) => [e.title, e.grade, e.levels])));
check("5d. mức câu: E1=[1,2] E2=[3,4] E3=[1] E4=[2] E5=[2]", JSON.stringify(byIdF1[e1]?.levels) === "[1,2]" && JSON.stringify(byIdF1[e2]?.levels) === "[3,4]" && JSON.stringify(byIdF1[e3]?.levels) === "[1]" && JSON.stringify(byIdF1[e4]?.levels) === "[2]" && JSON.stringify(byIdF1[e5]?.levels) === "[2]");
check("5e. thứ tự gợi ý lớp 12/TN: E1 trước E2 (hợp mức), E3 trước E2, E1 trước E5 (hợp khối)", idxOf(tF1, e1) < idxOf(tF1, e2) && idxOf(tF1, e3) < idxOf(tF1, e2) && idxOf(tF1, e1) < idxOf(tF1, e5), `order=${tF1.map((e) => e.title).join(" | ")}`);
check("5f. levelInfo: Yếu, trần 2, nguồn profile", libF1?.levelInfo?.band === "Yếu" && libF1?.levelInfo?.unlockedMaxLevel === 2 && libF1?.levelInfo?.bandSource === "profile", JSON.stringify(libF1?.levelInfo ?? libF1));
// 5g. Mục đích "Tham khảo tài liệu" không thu hẹp theo kỳ thi: E3 (ĐGNL, mức 1) xếp trước E1 (TN)
const stuRef = await mkStudent("ref", "KT-PERSO-13");
await call("saveStudentProfile", { demo: true, accessCode: "KT-PERSO-13", grade: "12", latestMathScore: 4.5, province: "", schoolName: "", purpose: "reference", examInterests: ["tn"] });
const libRef = await listFor("KT-PERSO-13");
const tRef = testExams(libRef);
check("5g. purpose=reference: E3 (ĐGNL) xếp trước E1 (TN) vì không thu hẹp kỳ thi", idxOf(tRef, e3) < idxOf(tRef, e1), `order=${tRef.map((e) => e.title).join(" | ")}`);
// 5h. Học sinh lớp 10: E5 (khối 10) trước E1 (khối 12)
const libG10 = await listFor("KT-PERSO-09");
const tG10 = testExams(libG10);
check("5h. học sinh lớp 10: E5 (khối 10) trước E1 (khối 12)", idxOf(tG10, e5) < idxOf(tG10, e1), `order=${tG10.map((e) => e.title).join(" | ")}`);
// 5i. Tìm kiếm lọc được
const libSearch = await listFor("KT-PERSO-01", { search: "V-ACT" });
const tSearch = testExams(libSearch);
check("5i. tìm kiếm 'V-ACT' chỉ còn E2 trong các đề test", tSearch.length === 1 && tSearch[0]?.id === e2, JSON.stringify(tSearch.map((e) => e.title)));

// 6. attemptCount + bestScore: lượt nộp của chính em được đếm, lượt khách không
const tokenL = `verify-perso-${Math.random().toString(36).slice(2, 10)}`;
const linkL = db.prepare("INSERT INTO exam_share_links (exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options, monitor_tab_switch, result_visibility, show_answers, hide_wrong_answers, access_mode, owner_id, created_at) VALUES (NULL, ?, ?, 1, 0, 0, 0, 'immediate', 1, 0, 'open', 0, ?)").run(e1, tokenL, now).lastInsertRowid;
const e1q = db.query("SELECT id FROM library_exam_questions WHERE exam_id=? ORDER BY position").all(e1).map((r) => r.id);
const insAttempt = db.prepare("INSERT INTO exam_attempts (link_id, student_id, question_order_json, option_order_json, started_at, deadline_at, submitted_at, tab_switch_count, status, score_hundredths, total_hundredths, results_json, result_visibility, show_answers, hide_wrong_answers, created_at) VALUES (?, ?, ?, '{}', ?, ?, ?, 0, 'submitted', ?, 1000, '[]', 'immediate', 1, 0, ?)");
insAttempt.run(linkL, stuFree, JSON.stringify(e1q), now - 60000, now + 3600000, now, 800, now); // em F1: 8/10
insAttempt.run(linkL, null, JSON.stringify(e1q), now - 60000, now + 3600000, now, 1000, now); // khách: 10/10 (không gắn hồ sơ)
const libAtt = await listFor("KT-PERSO-01");
const rowE1 = testExams(libAtt).find((e) => e.id === e1);
check("6. E1: attemptCount=1, bestScore=8 (lượt khách 10/10 không đếm)", rowE1?.attemptCount === 1 && rowE1?.bestScore === 8, `attemptCount=${rowE1?.attemptCount} bestScore=${rowE1?.bestScore}`);
check("6b. đề chưa làm: attemptCount=0, bestScore=null", testExams(libAtt).find((e) => e.id === e2)?.attemptCount === 0 && testExams(libAtt).find((e) => e.id === e2)?.bestScore === null);

// 7. Giao diện hàng ngang: mã ExamLibrary student dùng rows + level line + chip hồ sơ
const libSrc = await Bun.file("/app/client/src/ExamLibrary.tsx").text();
check("7. ExamLibrary student: hàng ngang + dòng mức + chip hồ sơ + tìm kiếm trên cùng", libSrc.includes("library-rows") && libSrc.includes("library-level-line") && libSrc.includes("library-profile-chip") && libSrc.includes("library-search-top") && libSrc.includes("Đã làm") && libSrc.includes("Chưa làm"));
const cssSrc = await Bun.file("/app/client/src/theme.css").text();
check("7b. theme.css: đủ class hàng ngang + form hồ sơ", cssSrc.includes(".library-rows") && cssSrc.includes(".library-row") && cssSrc.includes(".profile-onboarding-panel"));

// 8. Dữ liệu thật nguyên vẹn
const snap821b = JSON.stringify(db.query("SELECT geq.position, geq.bank_question_id AS qid FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position").all());
check("8. đề 821 nguyên vẹn", snap821b === snap821);
check("8b. attempts thật không đổi (chỉ +2 lượt test sẽ dọn)", db.query("SELECT COUNT(*) c FROM exam_attempts").get().c === snapAttempts + 2, `links=${db.query("SELECT COUNT(*) c FROM exam_share_links").get().c - snapLinks}`);

// 9. Dọn dữ liệu test
db.prepare("DELETE FROM exam_attempts WHERE link_id=?").run(linkL);
db.prepare("DELETE FROM exam_share_links WHERE token LIKE 'verify-perso-%'").run();
const allStuIds = [...Object.values(bandIds), g10, stuLU, stuCT, stuEnr, stuRef];
db.prepare(`DELETE FROM student_exam_answers WHERE student_id IN (${allStuIds.map(() => "?").join(",")})`).run(...allStuIds);
db.prepare(`DELETE FROM student_weakness_snapshots WHERE student_id IN (${allStuIds.map(() => "?").join(",")})`).run(...allStuIds);
db.prepare("DELETE FROM class_memberships WHERE course_id=?").run(courseId);
db.prepare("DELETE FROM courses WHERE id=?").run(courseId);
for (const id of [e1, e2, e3, e4, e5]) await call("deleteExamLibraryItem", { demo: true, id });
await call("deleteGeneratedExam", { demo: true, id: examSeed });
await call("deleteExamMatrix", { demo: true, id: mx.data?.id });
for (const id of allSeedQ) await call("deleteBankQuestion", { demo: true, id });
if (bankedQId) await call("deleteBankQuestion", { demo: true, id: bankedQId });
for (const id of [bl12.data?.id, bl10.data?.id]) if (id) await call("deleteBankLesson", { demo: true, id });
for (const id of allStuIds) await call("deleteStudent", { demo: true, id });
const leftQ = db.query("SELECT COUNT(*) c FROM bank_questions WHERE tags=?").get(TAG).c;
const leftSnap = db.query(`SELECT COUNT(*) c FROM student_weakness_snapshots WHERE student_id IN (${allStuIds.map(() => "?").join(",")})`).get(...allStuIds).c;
const leftLib = db.query("SELECT COUNT(*) c FROM library_exams WHERE is_demo=1 AND title LIKE '%kiểm thử mức%'").get().c;
check("9. dọn sạch: không còn câu/bài test", leftQ === 0, `leftQ=${leftQ}`);
check("9b. dọn sạch: không còn snapshot test", leftSnap === 0, `leftSnap=${leftSnap}`);
check("9c. dọn sạch: không còn đề thư viện test", leftLib === 0, `leftLib=${leftLib}`);
check("9d. dữ liệu thật: students/lib/links/attempts về đúng snapshot", db.query("SELECT COUNT(*) c FROM students WHERE is_demo=0").get().c === snapRealStudents && db.query("SELECT COUNT(*) c FROM library_exams WHERE is_demo=0").get().c === snapRealLib && db.query("SELECT COUNT(*) c FROM exam_share_links").get().c === snapLinks && db.query("SELECT COUNT(*) c FROM exam_attempts").get().c === snapAttempts, "counts ok");

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
