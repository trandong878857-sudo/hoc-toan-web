// Kiểm chứng thuật toán phân tích chỗ yếu + đề luyện gợi ý.
// Chạy trong container: bun /tmp/verify-practice.mjs — thoát 1 nếu có lỗi.
// Toàn bộ dữ liệu kiểm thử ở phạm vi DEMO (demo: true) — không đụng dữ liệu thật.
// Dọn bằng các action delete (demo) + xóa trực tiếp hàng test ở cuối script.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";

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
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const now = Date.now();
const today = new Date().toISOString().slice(0, 10);

// 0. Snapshot dữ liệu thật (chỉ đọc) + đề luyện đã có trước khi chạy
const snap821 = JSON.stringify(db.query("SELECT geq.position, geq.bank_question_id AS qid FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position").all());
const snapLinks = JSON.stringify(db.query("SELECT id, exam_id, library_exam_id, token, access_mode FROM exam_share_links ORDER BY id").all());
const snapAttempts = db.query("SELECT COUNT(*) c FROM exam_attempts").get().c;
const snapPracticeIds = new Set(db.query("SELECT id FROM generated_exams WHERE practice_student_id IS NOT NULL").all().map((r) => r.id));
console.log("snapshot 821 rows:", JSON.parse(snap821).length, "| links:", JSON.parse(snapLinks).length, "| attempts:", snapAttempts);

// 1. Seed: 2 bài ngân hàng Demo
const blA = await call("saveBankLesson", { demo: true, grade: "Lớp 10", chapter: "Chương kiểm thử đề luyện", title: "Bài kiểm thử yếu A" });
const blB = await call("saveBankLesson", { demo: true, grade: "Lớp 10", chapter: "Chương kiểm thử đề luyện", title: "Bài kiểm thử yếu B" });
check("1. saveBankLesson A/B demo", blA.status === 200 && blA.data?.id > 0 && blB.status === 200 && blB.data?.id > 0);
const mkQ = (lesson, n, level) => call("saveBankQuestion", { demo: true, grade: "Lớp 10", lesson, questionType: "multiple_choice", level, promptTex: `Tính $${n}+${n}$ bằng bao nhiêu? (câu luyện ${n})`, options: [`$${n}$`, `$${2 * n}$`, `$${3 * n}$`, `$${4 * n}$`], answerTex: "B", explanationTex: "Đáp án đúng là B.", tags: "KT-PRACTICE", status: "approved" });
const qA = {};
for (let n = 1; n <= 10; n += 1) qA[`L1_${n}`] = (await mkQ("Bài kiểm thử yếu A", n, 1)).data?.id;
for (let n = 11; n <= 20; n += 1) qA[`L2_${n}`] = (await mkQ("Bài kiểm thử yếu A", n, 2)).data?.id;
for (let n = 21; n <= 24; n += 1) qA[`L3_${n}`] = (await mkQ("Bài kiểm thử yếu A", n, 3)).data?.id;
const qB = {};
for (let n = 101; n <= 106; n += 1) qB[`L1_${n}`] = (await mkQ("Bài kiểm thử yếu B", n, 1)).data?.id;
const allSeedQ = [...Object.values(qA), ...Object.values(qB)];
check("1b. 30 câu Demo đã tạo (A: 10xL1+10xL2+4xL3, B: 6xL1)", allSeedQ.every((id) => id > 0), `ids=${allSeedQ.length}`);

// 2. Seed: 3 học sinh Demo
const stuA = (await call("createStudent", { demo: true, name: "Em Kiểm Thử Yếu A", className: "10A1", email: "kt-practice-a@example.com" })).data?.id;
const stuB = (await call("createStudent", { demo: true, name: "Em Kiểm Thử Xuất Sắc", className: "10A1", email: "kt-practice-b@example.com" })).data?.id;
const stuC = (await call("createStudent", { demo: true, name: "Em Kiểm Thử Thư Viện", className: "10A1", email: "kt-practice-c@example.com" })).data?.id;
check("2. 3 học sinh Demo đã tạo", [stuA, stuB, stuC].every((id) => id > 0), `A=${stuA} B=${stuB} C=${stuC}`);

// 3. Đề gốc để ghi studentExamAnswers (ma trận 1 câu bài A mức 1)
const mx = await call("saveExamMatrix", { demo: true, title: "Ma trận kiểm thử đề luyện", grade: "Lớp 10", durationMinutes: 15, shuffleQuestions: false, shuffleOptions: false, rows: [{ lesson: "Bài kiểm thử yếu A", questionType: "multiple_choice", level: 1, quantity: 1 }] });
const gen = await call("generateExam", { demo: true, matrixId: mx.data?.id, publish: false, versionCount: 1 });
const examSeed = gen.data?.id;
check("3. đề gốc Demo để ghi bài nộp", gen.status === 200 && gen.data?.ok === true && examSeed > 0, `examSeed=${examSeed}`);
const insAns = db.prepare("INSERT INTO student_exam_answers (student_id, exam_id, bank_question_id, correct, created_at) VALUES (?, ?, ?, ?, ?)");
const seedAnswers = (studentId, pairs) => { for (const [qid, correct] of pairs) insAns.run(studentId, examSeed, qid, correct ? 1 : 0, now); };
// Em A: bài A L1 1 sai/4, L2 1 sai/4, L3 4 sai/4 → 6/12 = 50% (yếu, mức yếu nhất 3); bài B 1 sai/4 = 25% (không yếu)
seedAnswers(stuA, [[qA.L1_1, 0], [qA.L1_2, 1], [qA.L1_3, 1], [qA.L1_4, 1], [qA.L2_11, 0], [qA.L2_12, 1], [qA.L2_13, 1], [qA.L2_14, 1], [qA.L3_21, 0], [qA.L3_22, 0], [qA.L3_23, 0], [qA.L3_24, 0], [qB.L1_101, 0], [qB.L1_102, 1], [qB.L1_103, 1], [qB.L1_104, 1]]);
// Em B: bài B 3 sai/4 = 75% (yếu) + điểm ghi 9.5/10 → mức Xuất sắc
seedAnswers(stuB, [[qB.L1_101, 0], [qB.L1_102, 0], [qB.L1_103, 0], [qB.L1_104, 1]]);
const recB = await call("recordExamScore", { demo: true, studentId: stuB, testName: "Kiểm tra thử", score: 9.5, maxScore: 10, weakTopic: "", takenOn: today });
check("3b. điểm ghi 9.5/10 cho em B", recB.status === 200 && recB.data?.id > 0);

// 4. Em C: đề thư viện Demo (4 câu, mục PHẦN 2. TOÁN HỌC) + lượt nộp qua link (3 sai/4)
const libQs = [201, 202, 203, 204].map((n) => ({ questionType: "multiple_choice", level: 2, promptTex: `Tính $${n}+${n}$ bằng bao nhiêu? (câu thư viện ${n})`, options: [`$${n}$`, `$${2 * n}$`, `$${3 * n}$`, `$${4 * n}$`], answerTex: "B", explanationTex: "Đáp án đúng là B.", section: "PHẦN 2. TOÁN HỌC" }));
const lib = await call("createExamLibraryItem", { demo: true, title: "Đề thư viện kiểm thử yếu", examType: "Thi tốt nghiệp THPT", schoolYear: "2026-2027", questions: libQs });
const libId = lib.data?.id;
check("4. đề thư viện Demo đã tạo", lib.status === 200 && libId > 0, `libId=${libId}`);
const libQ = db.query("SELECT id FROM library_exam_questions WHERE exam_id=? ORDER BY position").all(libId).map((r) => r.id);
check("4b. 4 câu thư viện đã tạo", libQ.every((id) => id > 0), JSON.stringify(libQ));
const tokenC = `verify-practice-lib-${Math.random().toString(36).slice(2, 10)}`;
const linkC = db.prepare("INSERT INTO exam_share_links (exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options, monitor_tab_switch, result_visibility, show_answers, hide_wrong_answers, access_mode, owner_id, created_at) VALUES (NULL, ?, ?, 1, 0, 0, 0, 'immediate', 1, 0, 'open', 0, ?)").run(libId, tokenC, now).lastInsertRowid;
const resultsC = libQ.map((qid, i) => ({ questionId: qid, correct: i === 3, answerTex: "B", explanationTex: "" }));
db.prepare("INSERT INTO exam_attempts (link_id, student_id, question_order_json, option_order_json, started_at, deadline_at, submitted_at, tab_switch_count, status, score_hundredths, total_hundredths, results_json, result_visibility, show_answers, hide_wrong_answers, created_at) VALUES (?, ?, ?, '{}', ?, ?, ?, 0, 'submitted', 250, 1000, ?, 'immediate', 1, 0, ?)").run(linkC, stuC, JSON.stringify(libQ), now - 60000, now + 3600000, now, JSON.stringify(resultsC), now);
check("4c. lượt nộp thư viện của em C (3 sai/4)", true);

// 5. analyze em A: chỉ bài A yếu, tỉ lệ 50%, mức yếu nhất 3
const anA = await call("analyzeStudentWeakness", { demo: true, studentId: stuA });
const weakA = anA.data?.weakLessons ?? [];
check("5. analyze A: đúng 1 bài yếu là bài A", anA.status === 200 && weakA.length === 1 && weakA[0]?.lesson === "Bài kiểm thử yếu A", JSON.stringify(weakA.map((w) => [w.lesson, w.wrong, w.total, w.wrongRate, w.weakestLevel])));
check("5b. analyze A: tỉ lệ 6/12=50%, mức yếu nhất 3, tổng 16 câu/7 sai", weakA[0]?.wrong === 6 && weakA[0]?.total === 12 && Math.abs((weakA[0]?.wrongRate ?? 0) - 0.5) < 1e-9 && weakA[0]?.weakestLevel === 3 && anA.data?.totalAnswered === 16 && anA.data?.totalWrong === 7, `band=${anA.data?.band}`);
check("5c. analyze A: bài B 25% không nằm trong danh sách yếu", !(anA.data?.weakLessons ?? []).some((w) => w.lesson === "Bài kiểm thử yếu B"));
const snapA = db.query("SELECT analysis_json FROM student_weakness_snapshots WHERE student_id=?").get(stuA);
check("5d. snapshot phân tích của A đã lưu", Boolean(snapA?.analysis_json?.includes("Bài kiểm thử yếu A")));

// 6. build cho A: đủ 10 câu, đúng bài A mức 1-2, ưu tiên câu sai, loại câu đúng
const buildA = await call("buildPracticeExamForStudent", { demo: true, studentId: stuA });
const examA = buildA.data?.examId;
check("6. build A: ok + đủ 10 câu", buildA.status === 200 && buildA.data?.ok === true && buildA.data?.questionCount === 10, JSON.stringify(buildA.data ?? buildA));
const pickedA = db.query("SELECT bq.id, bq.lesson, bq.level FROM generated_exam_questions geq JOIN bank_questions bq ON bq.id=geq.bank_question_id WHERE geq.exam_id=?").all(examA);
const pickedIds = pickedA.map((r) => r.id);
check("6b. đề A: toàn câu bài A, mức 1-2", pickedA.length === 10 && pickedA.every((r) => r.lesson === "Bài kiểm thử yếu A" && (r.level === 1 || r.level === 2)), JSON.stringify(pickedA.map((r) => r.level)));
check("6c. đề A: chứa cả 2 câu em đã làm sai (làm lại)", pickedIds.includes(qA.L1_1) && pickedIds.includes(qA.L2_11));
check("6d. đề A: loại cả 6 câu em đã trả lời đúng", ![qA.L1_2, qA.L1_3, qA.L1_4, qA.L2_12, qA.L2_13, qA.L2_14].some((id) => pickedIds.includes(id)));
const examARow = db.query("SELECT title, version_code, published, practice_student_id, practice_lesson FROM generated_exams WHERE id=?").get(examA);
check("6e. đề A: tên + mã + nháp + gắn đúng học sinh", examARow?.title === "Luyện: Bài kiểm thử yếu A — Em Kiểm Thử Yếu A" && examARow?.version_code === `LT${examA}` && examARow?.published === 0 && examARow?.practice_student_id === stuA && examARow?.practice_lesson === "Bài kiểm thử yếu A", JSON.stringify(examARow));

// 7. build lại cho A: dùng lại đề cũ, không sinh trùng
const buildA2 = await call("buildPracticeExamForStudent", { demo: true, studentId: stuA });
check("7. build lại A: reused + cùng examId", buildA2.status === 200 && buildA2.data?.reused === true && buildA2.data?.examId === examA, JSON.stringify(buildA2.data ?? buildA2));

// 8. listPracticeSuggestions: có A (10 câu, mức 1-2, chưa giao), chưa có B/C
const list1 = await call("listPracticeSuggestions", { demo: true });
const sugA = (list1.data?.suggestions ?? []).find((s) => s.studentId === stuA);
check("8. suggestions: có đề của A (10 câu, mức 1-2, sai 50%, mức yếu nhất 3, chưa giao)", list1.status === 200 && sugA?.questionCount === 10 && JSON.stringify(sugA?.levels) === "[1,2]" && Math.abs((sugA?.wrongRate ?? 0) - 0.5) < 1e-9 && sugA?.weakestLevel === 3 && sugA?.assigned === false, JSON.stringify(sugA ?? list1));
check("8b. suggestions: chưa có đề của B/C", !(list1.data?.suggestions ?? []).some((s) => s.studentId === stuB || s.studentId === stuC));

// 9. Giao đề cho A → assigned=true
const taskA = await call("assignLearningTask", { demo: true, title: examARow.title, instructions: "Đề luyện gợi ý.", kind: "exam", examId: examA, studentIds: [stuA] });
check("9. assignLearningTask cho A", taskA.status === 200 && taskA.data?.assigned === 1, JSON.stringify(taskA.data ?? taskA));
const list2 = await call("listPracticeSuggestions", { demo: true });
check("9b. suggestions: đề A đã chuyển trạng thái Đã giao", (list2.data?.suggestions ?? []).find((s) => s.studentId === stuA)?.assigned === true);

// 10. Em B: Xuất sắc → phân tích vẫn thấy bài yếu nhưng build từ chối
const anB = await call("analyzeStudentWeakness", { demo: true, studentId: stuB });
check("10. analyze B: mức Xuất sắc (9.5/10), bài B yếu 75%", anB.status === 200 && anB.data?.band === "Xuất sắc" && (anB.data?.weakLessons ?? []).some((w) => w.lesson === "Bài kiểm thử yếu B"), `band=${anB.data?.band} score=${anB.data?.bandScore}`);
const buildB = await call("buildPracticeExamForStudent", { demo: true, studentId: stuB });
check("10b. build B: từ chối vì Xuất sắc, không tạo đề", buildB.status === 200 && buildB.data?.ok === false && buildB.data?.reason === "excellent" && buildB.data?.examId === null, JSON.stringify(buildB.data ?? buildB));

// 11. Em C: phân tích đọc được lượt nộp thư viện (gom theo mục)
const anC = await call("analyzeStudentWeakness", { demo: true, studentId: stuC });
const weakC = (anC.data?.weakLessons ?? []).find((w) => w.lesson === "Thư viện · PHẦN 2. TOÁN HỌC");
check("11. analyze C: bài thư viện yếu 3/4=75%, mức yếu nhất 2", anC.status === 200 && weakC?.wrong === 3 && weakC?.total === 4 && Math.abs((weakC?.wrongRate ?? 0) - 0.75) < 1e-9 && weakC?.weakestLevel === 2, JSON.stringify(anC.data?.weakLessons ?? anC));
const buildC = await call("buildPracticeExamForStudent", { demo: true, studentId: stuC });
check("11b. build C: không có câu ngân hàng cho bài thư viện → báo thiếu rõ (10/10)", buildC.status === 200 && buildC.data?.ok === false && buildC.data?.reason === "no-questions" && (buildC.data?.lessons?.[0]?.missing ?? 0) === 10, JSON.stringify(buildC.data ?? buildC));

// 12. Hook sau nộp bài: học sinh Demo KHÔNG dùng được luồng link thật
// (studentBySession chặn học sinh Demo theo thiết kế) nên không nộp qua
// submitExamAttempt được. Kiểm chứng bằng 2 phần: (a) mã đã deploy có hook
// trong finalizeExamAttempt; (b) mô phỏng đúng dữ liệu finalize ghi
// (2 câu bài B sai vào studentExamAnswers) rồi phân tích lại → bài B
// thành yếu. Phần kích hoạt tự động đã đọc code: hook nằm sau lệnh ghi
// studentExamAnswers, trước return, chỉ chạy khi lượt nộp được chốt lần đầu.
const mx2 = await call("saveExamMatrix", { demo: true, title: "Ma trận kiểm thử hook nộp bài", grade: "Lớp 10", durationMinutes: 15, shuffleQuestions: false, shuffleOptions: false, rows: [{ lesson: "Bài kiểm thử yếu B", questionType: "multiple_choice", level: 1, quantity: 2 }] });
const gen2 = await call("generateExam", { demo: true, matrixId: mx2.data?.id, publish: false, versionCount: 1 });
const examHook = gen2.data?.id;
const hookQs = db.query("SELECT bank_question_id FROM generated_exam_questions WHERE exam_id=? ORDER BY position").all(examHook).map((r) => r.bank_question_id);
check("12. đề hook 2 câu bài B", gen2.status === 200 && hookQs.length === 2, JSON.stringify(hookQs));
const tokenH = `verify-practice-hook-${Math.random().toString(36).slice(2, 10)}`;
const linkH = db.prepare("INSERT INTO exam_share_links (exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options, monitor_tab_switch, result_visibility, show_answers, hide_wrong_answers, access_mode, owner_id, created_at) VALUES (?, NULL, ?, 1, 0, 0, 0, 'immediate', 1, 0, 'open', 0, ?)").run(examHook, tokenH, now).lastInsertRowid;
const attemptH = db.prepare("INSERT INTO exam_attempts (link_id, student_id, question_order_json, option_order_json, started_at, deadline_at, submitted_at, tab_switch_count, status, score_hundredths, total_hundredths, results_json, result_visibility, show_answers, hide_wrong_answers, created_at) VALUES (?, ?, ?, '{}', ?, ?, NULL, 0, 'in_progress', NULL, NULL, NULL, 'immediate', 1, 0, ?)").run(linkH, stuA, JSON.stringify(hookQs), now - 60000, now + 3600000, now).lastInsertRowid;
const insHookAns = db.prepare("INSERT INTO exam_attempt_answers (attempt_id, bank_question_id, selected_value, updated_at) VALUES (?, ?, '0', ?)");
for (const qid of hookQs) insHookAns.run(attemptH, qid, now);
const snapBefore = JSON.parse(db.query("SELECT analysis_json FROM student_weakness_snapshots WHERE student_id=?").get(stuA)?.analysis_json ?? "{}");
check("12b. trước nộp: bài B chưa yếu trong snapshot", !(snapBefore.weakLessons ?? []).some((w) => w.lesson === "Bài kiểm thử yếu B"));
// (a) mã đã deploy có hook trong finalizeExamAttempt
const deployedSrc = await Bun.file("/app/server/src/actions.ts").text();
const hookIdx = deployedSrc.indexOf("Tính lại phân tích chỗ yếu cho học sinh");
const hookSlice = hookIdx >= 0 ? deployedSrc.slice(hookIdx, hookIdx + 800) : "";
check("12c. mã đã deploy: finalizeExamAttempt có hook tính lại phân tích", hookIdx >= 0 && hookSlice.includes("computeStudentWeakness(ctx, stu)") && hookSlice.includes("storeWeaknessSnapshot(ctx, stu, stu.isDemo"), `hook@${hookIdx}`);
// (b) mô phỏng đúng dữ liệu finalize ghi khi chốt lượt nộp (2 câu sai)
for (const qid of hookQs) insAns.run(stuA, examHook, qid, 0, now);
const anAfter = await call("analyzeStudentWeakness", { demo: true, studentId: stuA });
const weakBAfter = (anAfter.data?.weakLessons ?? []).find((w) => w.lesson === "Bài kiểm thử yếu B");
check("12d. sau khi có thêm 2 câu sai bài B: phân tích lại — bài B thành yếu 3/6=50%", Boolean(weakBAfter) && weakBAfter?.wrong === 3 && weakBAfter?.total === 6, JSON.stringify(anAfter.data?.weakLessons?.map((w) => [w.lesson, w.wrong, w.total])));

// 13. Phân tích cả lớp (Demo): A dùng lại đề, B bỏ qua vì Xuất sắc, C bỏ qua vì thiếu câu
const cls = await call("analyzeClassWeakness", { demo: true });
const resA = (cls.data?.results ?? []).find((r) => r.studentId === stuA);
const resB = (cls.data?.results ?? []).find((r) => r.studentId === stuB);
const resC = (cls.data?.results ?? []).find((r) => r.studentId === stuC);
check("13. analyzeClass: A dùng lại đề cũ", cls.status === 200 && resA?.builtExamId === examA && resA?.reused === true, JSON.stringify(resA ?? cls));
check("13b. analyzeClass: B bỏ qua vì Xuất sắc", resB?.builtExamId === null && (resB?.skippedReason ?? "").includes("Xuất sắc"), JSON.stringify(resB ?? cls));
check("13c. analyzeClass: C bỏ qua vì thiếu câu ngân hàng", resC?.builtExamId === null && (resC?.skippedReason ?? "").includes("chưa có câu"), JSON.stringify(resC ?? cls));

// 14. Dữ liệu thật nguyên vẹn: đề 821 + link không đổi; attempts chỉ +2 (lượt C + lượt hook A)
const snap821b = JSON.stringify(db.query("SELECT geq.position, geq.bank_question_id AS qid FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position").all());
const snapLinksB = JSON.stringify(db.query("SELECT id, exam_id, library_exam_id, token, access_mode FROM exam_share_links ORDER BY id").all());
const snapAttemptsB = db.query("SELECT COUNT(*) c FROM exam_attempts").get().c;
check("14. đề 821 nguyên vẹn", snap821b === snap821);
check("14b. link thi thật không đổi (chỉ thêm 2 link test sẽ dọn)", JSON.parse(snapLinksB).length === JSON.parse(snapLinks).length + 2);
check("14c. attempts chỉ +2 lượt test", snapAttemptsB === snapAttempts + 2, `${snapAttempts} -> ${snapAttemptsB}`);

// 15. Dọn dữ liệu test
const newPracticeIds = db.query("SELECT id FROM generated_exams WHERE practice_student_id IS NOT NULL").all().map((r) => r.id).filter((id) => !snapPracticeIds.has(id));
for (const id of newPracticeIds) {
  if (id === examA) {
    // Gỡ nhiệm vụ đã giao cho A trước rồi mới xóa đề
    if (taskA.data?.id) await call("deleteLearningTask", { demo: true, id: taskA.data.id });
  }
  const del = await call("deleteGeneratedExam", { demo: true, id });
  if (isErr(del)) console.log(`cleanup: deleteGeneratedExam ${id} lỗi`, JSON.stringify(del));
}
for (const id of [examSeed, examHook]) await call("deleteGeneratedExam", { demo: true, id });
for (const id of [mx.data?.id, mx2.data?.id]) if (id) await call("deleteExamMatrix", { demo: true, id });
await call("deleteExamLibraryItem", { demo: true, id: libId });
for (const id of allSeedQ) await call("deleteBankQuestion", { demo: true, id });
for (const id of [blA.data?.id, blB.data?.id]) if (id) await call("deleteBankLesson", { demo: true, id });
for (const id of [stuA, stuB, stuC]) await call("deleteStudent", { demo: true, id });
db.prepare("DELETE FROM exam_share_links WHERE token LIKE 'verify-practice-%'").run();
const leftPractice = db.query("SELECT COUNT(*) c FROM generated_exams WHERE practice_student_id IS NOT NULL").get().c;
const leftSnap = db.query("SELECT COUNT(*) c FROM student_weakness_snapshots WHERE student_id IN (?,?,?)").get(stuA, stuB, stuC).c;
const leftSeedQ = db.query("SELECT COUNT(*) c FROM bank_questions WHERE tags='KT-PRACTICE'").get().c;
check("15. dọn sạch: không còn đề luyện test", leftPractice === snapPracticeIds.size, `left=${leftPractice}`);
check("15b. dọn sạch: không còn snapshot test", leftSnap === 0, `left=${leftSnap}`);
check("15c. dọn sạch: không còn câu test", leftSeedQ === 0, `left=${leftSeedQ}`);

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
