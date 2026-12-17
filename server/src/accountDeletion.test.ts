// Test tự xóa tài khoản (Apple 5.1.1, Alpha 10/12) trên DB giả lập
// (bun:sqlite :memory:, bảng tạo tay không có FK — handler xóa tường minh
// nên không trông chờ cascade). Chạy: bun test server/src/accountDeletion.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE students (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, class_name TEXT NOT NULL DEFAULT '', email TEXT,
    access_code_hash TEXT NOT NULL, password_hash TEXT, owner_id INTEGER NOT NULL DEFAULT 0,
    province TEXT NOT NULL DEFAULT '', ward TEXT NOT NULL DEFAULT '', school_name TEXT NOT NULL DEFAULT '',
    school_id INTEGER, grade TEXT NOT NULL DEFAULT '', latest_math_score REAL, purpose TEXT NOT NULL DEFAULT '',
    exam_interests TEXT NOT NULL DEFAULT '[]', profile_completed INTEGER NOT NULL DEFAULT 0,
    push_reminder_enabled INTEGER NOT NULL DEFAULT 1, push_reminder_time TEXT NOT NULL DEFAULT '19:00',
    push_exam_reminders INTEGER NOT NULL DEFAULT 1, push_announcements INTEGER NOT NULL DEFAULT 1,
    last_push_reminder_date TEXT, theme_mode TEXT NOT NULL DEFAULT 'light', recent_math_score REAL, recent_math_score_label TEXT NOT NULL DEFAULT '', academic_tier TEXT NOT NULL DEFAULT '', strong_domains_json TEXT NOT NULL DEFAULT '[]', weak_domains_json TEXT NOT NULL DEFAULT '[]', intake_completed INTEGER NOT NULL DEFAULT 0, intake_ai_note TEXT NOT NULL DEFAULT '', commitment_completed INTEGER NOT NULL DEFAULT 0, target_math_score REAL, current_algebra_code TEXT NOT NULL DEFAULT '', current_geometry_code TEXT NOT NULL DEFAULT '', progress_anchored_at INTEGER, upcoming_exam_kind TEXT NOT NULL DEFAULT '', upcoming_exam_date TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_sessions (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_login_codes (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, email TEXT NOT NULL, code_hash TEXT NOT NULL, code_plain TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at INTEGER, sent_at INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE push_tokens (id INTEGER PRIMARY KEY, owner_type TEXT NOT NULL, owner_id INTEGER NOT NULL, platform TEXT NOT NULL DEFAULT 'android', token TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE push_exam_reminders_sent (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, exam_id TEXT NOT NULL, days_before INTEGER NOT NULL, sent_date TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE exam_scores (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, test_name TEXT NOT NULL, score_hundredths INTEGER NOT NULL, max_score_hundredths INTEGER NOT NULL, weak_topic TEXT NOT NULL DEFAULT '', taken_on TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE quiz_attempts (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE quiz_attempt_answers (id INTEGER PRIMARY KEY, attempt_id INTEGER NOT NULL, question_id INTEGER NOT NULL, selected_index INTEGER NOT NULL, correct INTEGER NOT NULL DEFAULT 0, topic TEXT NOT NULL)`);
  sqlite.exec(`CREATE TABLE submission_analyses (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, test_name TEXT NOT NULL, image_blob_key TEXT NOT NULL, score_text TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL, overall_advice TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE analysis_findings (id INTEGER PRIMARY KEY, analysis_id INTEGER NOT NULL, question_label TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL, evidence TEXT NOT NULL, advice TEXT NOT NULL, confidence TEXT NOT NULL, recommended_lesson_id INTEGER)`);
  sqlite.exec(`CREATE TABLE student_weakness_snapshots (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, analysis_json TEXT NOT NULL, computed_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_login_events (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'email_code', device_type TEXT NOT NULL DEFAULT 'unknown', device_label TEXT NOT NULL DEFAULT '', user_agent TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT '', location_hint TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_video_progress (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, video_id INTEGER NOT NULL, watch_count INTEGER NOT NULL DEFAULT 1, completed_at INTEGER, last_watched_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_video_marks (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, video_id INTEGER NOT NULL, liked INTEGER NOT NULL DEFAULT 0, saved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE task_assignments (id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL, student_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', completed_at INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_open_events (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_exam_answers (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, exam_id INTEGER NOT NULL, bank_question_id INTEGER NOT NULL, correct INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE class_memberships (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, student_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE course_enrollments (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, course_id INTEGER NOT NULL, activation_code_id INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE activation_codes (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, code_hash TEXT NOT NULL, code_plain TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0, used_by_student_id INTEGER, used_at INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE generated_exams (id INTEGER PRIMARY KEY, matrix_id INTEGER, title TEXT NOT NULL, grade TEXT NOT NULL, duration_minutes INTEGER NOT NULL, version_code TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, owner_id INTEGER NOT NULL DEFAULT 0, share_code TEXT, lineage_kind TEXT, source_exam_id INTEGER, source_version_code TEXT, practice_student_id INTEGER, practice_lesson TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE generated_exam_questions (id INTEGER PRIMARY KEY, exam_id INTEGER NOT NULL, bank_question_id INTEGER NOT NULL, position INTEGER NOT NULL, option_order_json TEXT NOT NULL DEFAULT '[]')`);
  sqlite.exec(`CREATE TABLE exam_attempts (id INTEGER PRIMARY KEY, link_id INTEGER NOT NULL, student_id INTEGER, guest_name TEXT, guest_class TEXT, guest_token_hash TEXT, question_order_json TEXT NOT NULL, option_order_json TEXT NOT NULL, started_at INTEGER NOT NULL, deadline_at INTEGER NOT NULL, submitted_at INTEGER, tab_switch_count INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'in_progress', score_hundredths INTEGER, total_hundredths INTEGER, results_json TEXT, result_visibility TEXT NOT NULL DEFAULT 'immediate', show_answers INTEGER NOT NULL DEFAULT 1, hide_wrong_answers INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE password_login_failures (email TEXT NOT NULL, audience TEXT NOT NULL, failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER, PRIMARY KEY (email, audience))`);
  sqlite.exec(`CREATE TABLE teachers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '', province TEXT NOT NULL DEFAULT '', school TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', reject_reason TEXT NOT NULL DEFAULT '', password_hash TEXT, theme_mode TEXT NOT NULL DEFAULT 'light', recent_math_score REAL, recent_math_score_label TEXT NOT NULL DEFAULT '', academic_tier TEXT NOT NULL DEFAULT '', strong_domains_json TEXT NOT NULL DEFAULT '[]', weak_domains_json TEXT NOT NULL DEFAULT '[]', intake_completed INTEGER NOT NULL DEFAULT 0, intake_ai_note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE teacher_sessions (id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL, token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE teacher_login_codes (id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL, email TEXT NOT NULL, code_hash TEXT NOT NULL, code_plain TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at INTEGER, sent_at INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE teacher_payment_instructions (teacher_id INTEGER PRIMARY KEY, payment_instructions TEXT NOT NULL DEFAULT '', bank_name TEXT NOT NULL DEFAULT '', bank_bin TEXT NOT NULL DEFAULT '', bank_account_number TEXT NOT NULL DEFAULT '', bank_account_holder TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE courses (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, grade TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_vnd INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', class_code TEXT, auto_approve INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE library_exams (id INTEGER PRIMARY KEY, title TEXT NOT NULL, exam_type TEXT NOT NULL, lesson_summary_override TEXT, school TEXT NOT NULL, province TEXT NOT NULL, school_year TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', visibility TEXT NOT NULL DEFAULT 'private', owner_id INTEGER NOT NULL DEFAULT 0, share_code TEXT, forked_from_exam_id INTEGER, forked_from_kind TEXT, inferred_grade TEXT NOT NULL DEFAULT '', inferred_term TEXT NOT NULL DEFAULT '', inferred_difficulty REAL, covered_codes_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE exam_matrices (id INTEGER PRIMARY KEY, title TEXT NOT NULL, grade TEXT NOT NULL, duration_minutes INTEGER NOT NULL, shuffle_questions INTEGER NOT NULL DEFAULT 1, shuffle_options INTEGER NOT NULL DEFAULT 1, section_points_json TEXT NOT NULL DEFAULT '{}', owner_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE bank_lessons (id INTEGER PRIMARY KEY, grade TEXT NOT NULL, chapter TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, owner_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE bank_questions (id INTEGER PRIMARY KEY, grade TEXT NOT NULL, lesson TEXT NOT NULL, question_type TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 1, prompt_tex TEXT NOT NULL, options_json TEXT NOT NULL DEFAULT '[]', answer_tex TEXT NOT NULL DEFAULT '', explanation_tex TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', visibility TEXT NOT NULL DEFAULT 'private', owner_id INTEGER NOT NULL DEFAULT 0, shared_stem_tex TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE exam_share_links (id INTEGER PRIMARY KEY, exam_id INTEGER, library_exam_id INTEGER, token TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, shuffle_questions INTEGER NOT NULL DEFAULT 1, shuffle_options INTEGER NOT NULL DEFAULT 1, monitor_tab_switch INTEGER NOT NULL DEFAULT 1, max_tab_switches INTEGER, open_at INTEGER, close_at INTEGER, duration_minutes INTEGER, password_hash TEXT, result_visibility TEXT NOT NULL DEFAULT 'immediate', show_answers INTEGER NOT NULL DEFAULT 1, hide_wrong_answers INTEGER NOT NULL DEFAULT 0, access_mode TEXT NOT NULL DEFAULT 'open', formula_gate_mode TEXT NOT NULL DEFAULT 'recommended', is_self_service INTEGER NOT NULL DEFAULT 0, owner_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE solution_videos (id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'solution', track TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', question_tex TEXT NOT NULL DEFAULT '', bank_lesson_id INTEGER, bank_question_id INTEGER, video_blob_key TEXT, video_url TEXT, visibility TEXT NOT NULL DEFAULT 'private', owner_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE teacher_work_log (id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL DEFAULT 0, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE site_content (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', visible INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE orders (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, learner_name TEXT NOT NULL, learner_email TEXT NOT NULL, amount_vnd INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', order_code TEXT, expires_at INTEGER, claimed_paid_at INTEGER, sepay_transaction_id TEXT, activation_code_id INTEGER, paid_via TEXT NOT NULL DEFAULT 'manual', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  return drizzle(sqlite, { schema });
}

type TestDb = ReturnType<typeof makeDb>;

function deletedBlobs(): string[] {
  const g = globalThis as unknown as { __accountDeletionBlobs?: string[] };
  g.__accountDeletionBlobs ??= [];
  return g.__accountDeletionBlobs;
}

function fakeCtx(db: TestDb, owner = false): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
    blobs: { delete: async (key: string) => { deletedBlobs().push(key); } },
  } as unknown as Ctx;
}

const FUTURE = new Date(Date.now() + 30 * 24 * 3600 * 1000);
const STUDENT_TOKEN = "student-session-token-0123456789abcdef";
const STUDENT_TOKEN_B = "student-session-token-abcdef0123456789";
const TEACHER_TOKEN = "teacher-session-token-0123456789abcdef";

async function addStudent(db: TestDb, id: number, email: string) {
  await db.insert(schema.students).values({ id, name: `Học sinh ${id}`, className: "12A1", email, accessCodeHash: await sha256Hex(`code-${id}`), ownerId: 0 });
  return id;
}

async function addStudentSession(db: TestDb, studentId: number, token: string) {
  await db.insert(schema.studentSessions).values({ studentId, tokenHash: await sha256Hex(token), expiresAt: FUTURE });
}

async function addTeacher(db: TestDb, id: number, email: string) {
  await db.insert(schema.teachers).values({ id, name: `Giáo viên ${id}`, email, status: "approved" });
  return id;
}

async function addTeacherSession(db: TestDb, teacherId: number, token: string) {
  await db.insert(schema.teacherSessions).values({ teacherId, tokenHash: await sha256Hex(token), expiresAt: FUTURE });
}

describe("deleteStudentAccount", () => {
  test("xóa hết dữ liệu cá nhân, ẩn danh lượt làm bài qua link, vô hiệu hóa mã đã dùng", async () => {
    deletedBlobs().length = 0;
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addStudent(db, 1, "hs1@example.com");
    await addStudentSession(db, 1, STUDENT_TOKEN);
    await db.insert(schema.studentLoginCodes).values({ studentId: 1, email: "hs1@example.com", codeHash: "h", codePlain: "123456", expiresAt: FUTURE });
    await db.insert(schema.pushTokens).values({ ownerType: "student", ownerId: 1, platform: "android", token: "fcm-token-1" });
    await db.insert(schema.pushExamRemindersSent).values({ studentId: 1, examId: "vact-1", daysBefore: 7, sentDate: "2026-12-10" });
    await db.insert(schema.examScores).values({ studentId: 1, testName: "Kiểm tra 1", scoreHundredths: 800, maxScoreHundredths: 1000, takenOn: "2026-12-10" });
    await db.insert(schema.quizAttempts).values({ id: 10, studentId: 1, lessonId: 5, score: 8, total: 10 });
    await db.insert(schema.quizAttemptAnswers).values({ attemptId: 10, questionId: 7, selectedIndex: 1, correct: true, topic: "Hàm số" });
    await db.insert(schema.submissionAnalyses).values({ id: 20, studentId: 1, testName: "Bài 1", imageBlobKey: "blob-anh-bai-lam-1", summary: "tóm tắt", overallAdvice: "lời khuyên", status: "complete" });
    await db.insert(schema.analysisFindings).values({ analysisId: 20, topic: "Hàm số", evidence: "bằng chứng", advice: "lời khuyên", confidence: "high" });
    await db.insert(schema.studentWeaknessSnapshots).values({ studentId: 1, analysisJson: "{}" });
    await db.insert(schema.studentLoginEvents).values({ studentId: 1, method: "password" });
    await db.insert(schema.studentVideoProgress).values({ studentId: 1, videoId: 3 });
    await db.insert(schema.studentVideoMarks).values({ studentId: 1, videoId: 3, liked: true });
    await db.insert(schema.taskAssignments).values({ taskId: 9, studentId: 1 });
    await db.insert(schema.studentOpenEvents).values({ studentId: 1 });
    await db.insert(schema.studentExamAnswers).values({ studentId: 1, examId: 4, bankQuestionId: 8, correct: true });
    await db.insert(schema.classMemberships).values({ courseId: 2, studentId: 1, status: "approved" });
    await db.insert(schema.courseEnrollments).values({ studentId: 1, courseId: 2 });
    await db.insert(schema.activationCodes).values({ id: 30, courseId: 2, codeHash: "h30", codePlain: "HT-AAAAAA-BBBBBB", usedByStudentId: 1, usedAt: new Date() });
    await db.insert(schema.generatedExams).values({ id: 40, title: "Luyện: Hàm số", grade: "12", durationMinutes: 30, versionCode: "L40", published: false, ownerId: 0, practiceStudentId: 1, practiceLesson: "Hàm số" });
    await db.insert(schema.generatedExamQuestions).values({ examId: 40, bankQuestionId: 8, position: 1 });
    await db.insert(schema.generatedExams).values({ id: 41, title: "Luyện đã giao", grade: "12", durationMinutes: 30, versionCode: "L41", published: true, ownerId: 0, practiceStudentId: 1, practiceLesson: "Hàm số" });
    await db.insert(schema.examAttempts).values({ id: 50, linkId: 6, studentId: 1, guestTokenHash: "guest-hash-1", questionOrderJson: "[]", optionOrderJson: "[]", startedAt: new Date(), deadlineAt: FUTURE, submittedAt: new Date(), status: "submitted", scoreHundredths: 750, totalHundredths: 1000 });
    await db.insert(schema.passwordLoginFailures).values({ email: "hs1@example.com", audience: "student", failures: 2 });

    const result = await Actions.deleteStudentAccount.handler(ctx, { sessionToken: STUDENT_TOKEN });
    expect(result.ok).toBe(true);

    // Hàng học sinh + mọi dữ liệu cá nhân đã biến mất.
    expect(await db.select().from(schema.students).where(eq(schema.students.id, 1))).toHaveLength(0);
    for (const table of [schema.studentLoginCodes, schema.studentSessions, schema.pushExamRemindersSent, schema.examScores, schema.quizAttempts, schema.quizAttemptAnswers, schema.submissionAnalyses, schema.analysisFindings, schema.studentWeaknessSnapshots, schema.studentLoginEvents, schema.studentVideoProgress, schema.studentVideoMarks, schema.taskAssignments, schema.studentOpenEvents, schema.studentExamAnswers, schema.classMemberships, schema.courseEnrollments]) {
      expect(await db.select().from(table as never)).toHaveLength(0);
    }
    expect(await db.select().from(schema.pushTokens).where(eq(schema.pushTokens.ownerId, 1))).toHaveLength(0);
    expect(await db.select().from(schema.passwordLoginFailures).where(eq(schema.passwordLoginFailures.email, "hs1@example.com"))).toHaveLength(0);
    // Ảnh bài làm đã được dọn khỏi blob.
    expect(deletedBlobs()).toContain("blob-anh-bai-lam-1");

    // Lượt làm bài qua link THI CÒN LẠI nhưng đã ẩn danh — giữ thống kê lớp.
    const [attempt] = await db.select().from(schema.examAttempts).where(eq(schema.examAttempts.id, 50));
    expect(attempt).toBeDefined();
    expect(attempt!.studentId).toBeNull();
    expect(attempt!.guestName).toBe("Học sinh đã xóa");
    expect(attempt!.guestClass).toBe("");
    expect(attempt!.guestTokenHash).toBeNull();
    expect(attempt!.scoreHundredths).toBe(750);

    // Mã kích hoạt đã dùng bị vô hiệu hóa (không sống lại thành "chưa dùng").
    const [code] = await db.select().from(schema.activationCodes).where(eq(schema.activationCodes.id, 30));
    expect(code!.disabled).toBe(true);

    // Đề luyện nháp riêng cho em đã xóa; đề đã giao còn lại nhưng bỏ liên kết.
    expect(await db.select().from(schema.generatedExams).where(eq(schema.generatedExams.id, 40))).toHaveLength(0);
    expect(await db.select().from(schema.generatedExamQuestions).where(eq(schema.generatedExamQuestions.examId, 40))).toHaveLength(0);
    const [kept] = await db.select().from(schema.generatedExams).where(eq(schema.generatedExams.id, 41));
    expect(kept!.practiceStudentId).toBeNull();
  });

  test("phiên hết hiệu lực sau khi xóa — gọi lại bằng token cũ thì lỗi", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addStudent(db, 1, "hs1@example.com");
    await addStudentSession(db, 1, STUDENT_TOKEN);
    await Actions.deleteStudentAccount.handler(ctx, { sessionToken: STUDENT_TOKEN });
    await expect(Actions.deleteStudentAccount.handler(ctx, { sessionToken: STUDENT_TOKEN })).rejects.toThrow();
  });

  test("không có sessionToken thì từ chối; mã học sinh dự phòng không xóa được tài khoản", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addStudent(db, 1, "hs1@example.com");
    await addStudentSession(db, 1, STUDENT_TOKEN);
    await expect(Actions.deleteStudentAccount.handler(ctx, {} as never)).rejects.toThrow();
    await expect(Actions.deleteStudentAccount.handler(ctx, { sessionToken: "ngan" })).rejects.toThrow();
    // Học sinh vẫn còn nguyên sau các lần gọi lỗi.
    expect(await db.select().from(schema.students).where(eq(schema.students.id, 1))).toHaveLength(1);
  });

  test("chỉ xóa tài khoản của chính mình — học sinh B còn nguyên", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addStudent(db, 1, "hs1@example.com");
    await addStudent(db, 2, "hs2@example.com");
    await addStudentSession(db, 1, STUDENT_TOKEN);
    await addStudentSession(db, 2, STUDENT_TOKEN_B);
    await db.insert(schema.examScores).values({ studentId: 2, testName: "Kiểm tra 1", scoreHundredths: 900, maxScoreHundredths: 1000, takenOn: "2026-12-10" });
    const result = await Actions.deleteStudentAccount.handler(ctx, { sessionToken: STUDENT_TOKEN });
    expect(result.ok).toBe(true);
    expect(await db.select().from(schema.students).where(eq(schema.students.id, 1))).toHaveLength(0);
    expect(await db.select().from(schema.students).where(eq(schema.students.id, 2))).toHaveLength(1);
    expect(await db.select().from(schema.studentSessions).where(eq(schema.studentSessions.studentId, 2))).toHaveLength(1);
    expect(await db.select().from(schema.examScores).where(eq(schema.examScores.studentId, 2))).toHaveLength(1);
  });
});

describe("deleteStudent (phía giáo viên)", () => {
  test("mã kích hoạt học sinh đã dùng vẫn bị vô hiệu hóa — không nhập lại được", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db, true); // chủ sở hữu
    await db.insert(schema.courses).values({ id: 2, ownerId: 0, title: "TOÁN 12 THPT", grade: "12", priceVnd: 399000, status: "published" });
    await addStudent(db, 1, "hs1@example.com");
    await addStudent(db, 2, "hs2@example.com");
    await addStudentSession(db, 2, STUDENT_TOKEN_B);
    await db.insert(schema.activationCodes).values({ id: 30, courseId: 2, codeHash: await sha256Hex("HTAAAAAABBBBBB"), codePlain: "HT-AAAAAA-BBBBBB", usedByStudentId: 1, usedAt: new Date() });

    const result = await Actions.deleteStudent.handler(ctx, { id: 1 });
    expect(result.ok).toBe(true);
    expect(await db.select().from(schema.students).where(eq(schema.students.id, 1))).toHaveLength(0);

    // Mã đã dùng bị vô hiệu hóa, không lật về "chưa dùng".
    const [code] = await db.select().from(schema.activationCodes).where(eq(schema.activationCodes.id, 30));
    expect(code!.disabled).toBe(true);

    // Học sinh khác nhập lại mã đó thì bị từ chối (mã đã vô hiệu hóa).
    await expect(Actions.redeemActivationCode.handler(ctx, { courseId: 2, code: "HT-AAAAAA-BBBBBB", sessionToken: STUDENT_TOKEN_B })).rejects.toThrow("vô hiệu hóa");
    // Học sinh 2 vẫn chưa mở khóa.
    expect(await db.select().from(schema.courseEnrollments).where(eq(schema.courseEnrollments.studentId, 2))).toHaveLength(0);
  });
});

describe("deleteTeacherAccount", () => {
  test("chủ sở hữu không xóa được", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db, true);
    await expect(Actions.deleteTeacherAccount.handler(ctx, {})).rejects.toThrow("Tài khoản chủ sở hữu không thể xóa");
  });

  test("giáo viên còn khóa học thì bị chặn, tài khoản còn nguyên", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addTeacher(db, 5, "gv5@example.com");
    await addTeacherSession(db, 5, TEACHER_TOKEN);
    await db.insert(schema.courses).values({ id: 1, ownerId: 5, title: "Khóa của GV5", grade: "12" });
    const result = await Actions.deleteTeacherAccount.handler(ctx, { teacherToken: TEACHER_TOKEN });
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.courses).toBe(1);
    expect(result.libraryExams).toBe(0);
    expect(result.pendingOrders).toBe(0);
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 5))).toHaveLength(1);
  });

  test("giáo viên còn đề thư viện / đơn chờ thì bị chặn và báo đủ số lượng", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addTeacher(db, 6, "gv6@example.com");
    await addTeacherSession(db, 6, TEACHER_TOKEN);
    await db.insert(schema.courses).values({ id: 2, ownerId: 6, title: "Khóa của GV6", grade: "12" });
    await db.insert(schema.libraryExams).values({ id: 3, title: "Đề thư viện", examType: "GK1", school: "", province: "", schoolYear: "2026-2027", ownerId: 6 });
    await db.insert(schema.orders).values({ courseId: 2, learnerName: "HS", learnerEmail: "hs@example.com", amountVnd: 399000, status: "pending" });
    await db.insert(schema.orders).values({ courseId: 2, learnerName: "HS2", learnerEmail: "hs2@example.com", amountVnd: 399000, status: "paid" });
    const result = await Actions.deleteTeacherAccount.handler(ctx, { teacherToken: TEACHER_TOKEN });
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.libraryExams).toBe(1);
    // Đơn đã thanh toán không tính là chưa xử lý.
    expect(result.pendingOrders).toBe(1);
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 6))).toHaveLength(1);
  });

  test("giáo viên không còn nội dung thì xóa được: tài khoản, phiên, mã, token, thanh toán đều biến mất", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addTeacher(db, 7, "gv7@example.com");
    await addTeacherSession(db, 7, TEACHER_TOKEN);
    await db.insert(schema.teacherLoginCodes).values({ teacherId: 7, email: "gv7@example.com", codeHash: "h", codePlain: "123456", expiresAt: FUTURE });
    await db.insert(schema.teacherPaymentInstructions).values({ teacherId: 7, bankName: "Ngân hàng A", bankBin: "970436", bankAccountNumber: "0123456789", bankAccountHolder: "GV 7" });
    await db.insert(schema.pushTokens).values({ ownerType: "teacher", ownerId: 7, platform: "android", token: "fcm-token-gv7" });
    await db.insert(schema.passwordLoginFailures).values({ email: "gv7@example.com", audience: "teacher", failures: 1 });
    const result = await Actions.deleteTeacherAccount.handler(ctx, { teacherToken: TEACHER_TOKEN });
    expect(result.ok).toBe(true);
    expect(result.blocked).toBe(false);
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 7))).toHaveLength(0);
    expect(await db.select().from(schema.teacherSessions).where(eq(schema.teacherSessions.teacherId, 7))).toHaveLength(0);
    expect(await db.select().from(schema.teacherLoginCodes).where(eq(schema.teacherLoginCodes.teacherId, 7))).toHaveLength(0);
    expect(await db.select().from(schema.teacherPaymentInstructions).where(eq(schema.teacherPaymentInstructions.teacherId, 7))).toHaveLength(0);
    expect(await db.select().from(schema.pushTokens).where(eq(schema.pushTokens.ownerId, 7))).toHaveLength(0);
    expect(await db.select().from(schema.passwordLoginFailures).where(eq(schema.passwordLoginFailures.email, "gv7@example.com"))).toHaveLength(0);
  });

  test("giáo viên A xóa thì giáo viên B còn nguyên", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addTeacher(db, 8, "gv8@example.com");
    await addTeacher(db, 9, "gv9@example.com");
    await addTeacherSession(db, 8, TEACHER_TOKEN);
    await addTeacherSession(db, 9, "teacher-session-token-abcdef0123456789");
    const result = await Actions.deleteTeacherAccount.handler(ctx, { teacherToken: TEACHER_TOKEN });
    expect(result.ok).toBe(true);
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 8))).toHaveLength(0);
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 9))).toHaveLength(1);
    expect(await db.select().from(schema.teacherSessions).where(eq(schema.teacherSessions.teacherId, 9))).toHaveLength(1);
  });

  test("không có phiên giáo viên thì từ chối", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addTeacher(db, 10, "gv10@example.com");
    await expect(Actions.deleteTeacherAccount.handler(ctx, {})).rejects.toThrow();
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 10))).toHaveLength(1);
  });

  test("giáo viên còn đề đã tạo/ma trận/link thi thì bị chặn (nội dung dịch vụ cơ bản)", async () => {
    const db = makeDb();
    const ctx = fakeCtx(db);
    await addTeacher(db, 8, "gv8@example.com");
    await addTeacherSession(db, 8, TEACHER_TOKEN);
    await db.insert(schema.generatedExams).values({ id: 80, title: "Đề GV8", grade: "12", durationMinutes: 90, versionCode: "G80", published: false, ownerId: 8 });
    await db.insert(schema.examMatrices).values({ id: 81, title: "Ma trận GV8", grade: "12", durationMinutes: 90, ownerId: 8 });
    await db.insert(schema.examShareLinks).values({ id: 82, examId: 80, token: "link-token-gv8-123456", ownerId: 8 });
    const result = await Actions.deleteTeacherAccount.handler(ctx, { teacherToken: TEACHER_TOKEN });
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.generatedExams).toBe(1);
    expect(result.examMatrices).toBe(1);
    expect(result.examShareLinks).toBe(1);
    expect(await db.select().from(schema.teachers).where(eq(schema.teachers.id, 8))).toHaveLength(1);
    // Link thi không bị tắt/xóa lén khi tài khoản chưa xóa được.
    expect(await db.select().from(schema.examShareLinks).where(eq(schema.examShareLinks.id, 82))).toHaveLength(1);
  });
});
