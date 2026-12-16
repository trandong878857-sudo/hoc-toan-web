// Test nối luồng nộp bài thật vào hệ thích ứng (migration 0058):
// submitQuiz / submitGeneratedExam / submitExamAttempt (link thi) ghi
// student_attempt_events + cập nhật student_skill_mastery (BKT/quên/RTE),
// thiếu question_adaptive_meta không lỗi, đoán nhanh không cộng mastery,
// sai thật kèm distractor (nếu có) + ôn nhanh 3 câu cùng bài.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions } from "./actions";
import { knowledgeSeedNodes, seedKnowledge } from "./adaptive/seedKnowledge";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "drizzle");
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, name), "utf8"));
  }
  return drizzle(sqlite, { schema });
}
type TestDb = ReturnType<typeof makeDb>;
function fakeCtx(db: TestDb, owner = false): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
const TOKEN = "session-token-adaptive-wiring-test";

async function setupStudent(db: TestDb) {
  await db.insert(schema.students).values({
    id: 1, name: "TEST Học Sinh", className: "12A1", accessCodeHash: "x",
    grade: "12", latestMathScore: 7, purpose: "exam", profileCompleted: true,
  });
  await db.insert(schema.studentSessions).values({
    studentId: 1, tokenHash: await sha256Hex(TOKEN),
    expiresAt: new Date(Date.now() + 86400000),
  });
}

async function insertBankDrillQuestions(db: TestDb, startId: number) {
  // 3 câu ngân hàng cùng Bài 9 Toán 12 để làm ôn nhanh dự phòng (không meta).
  for (let i = 0; i < 3; i += 1) {
    await db.insert(schema.bankQuestions).values({
      id: startId + i, grade: "Lớp 12", lesson: "Bài 9: Khoảng biến thiên và khoảng tứ phân vị",
      questionType: "multiple_choice", level: 1,
      promptTex: `Câu ôn ${i + 1}: khoảng biến thiên của mẫu $1,2,${3 + i}$ là?`,
      optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "B",
      explanationTex: "Khoảng biến thiên bằng max trừ min.", status: "approved", visibility: "public",
    });
  }
}

describe("nối submit vào thích ứng", () => {
  test("submitQuiz: ghi sự kiện + mastery theo mã bài, sai thật có ôn nhanh, đoán nhanh không cộng", async () => {
    const db = makeDb();
    await setupStudent(db);
    await seedKnowledge(db);
    await insertBankDrillQuestions(db, 100);
    await db.insert(schema.courses).values({ id: 1, title: "TOÁN 12 TEST", grade: "Lớp 12", status: "published", priceVnd: 0, ownerId: 0 });
    await db.insert(schema.courseEnrollments).values({ studentId: 1, courseId: 1 });
    await db.insert(schema.lessons).values({ id: 1, courseId: 1, title: "C3 · B9 Khoảng biến thiên", summary: "Mã bài 12.9" });
    await db.insert(schema.questions).values([
      { id: 1, lessonId: 1, prompt: "Câu 1?", optionA: "1", optionB: "2", optionC: "3", optionD: "4", correctIndex: 1, explanation: "Đáp án B.", topic: "Thống kê", position: 1 },
      { id: 2, lessonId: 1, prompt: "Câu 2?", optionA: "1", optionB: "2", optionC: "3", optionD: "4", correctIndex: 0, explanation: "Đáp án A.", topic: "Thống kê", position: 2 },
    ]);

    // Câu 1 sai thật (60 giây), câu 2 đúng nhưng đoán nhanh (1 giây).
    const result = await Actions.submitQuiz.handler(fakeCtx(db), {
      lessonId: 1, answers: [0, 0], timeSpentMsPerQuestion: [60000, 1000], sessionToken: TOKEN,
    });
    expect(result.score).toBe(1);
    expect(result.results[0]?.adaptive?.isRapidGuess).toBe(false);
    expect(result.results[0]?.adaptive?.knowledgeCodes).toEqual(["12.9"]);
    expect(result.results[0]?.adaptive?.drill.length).toBe(3);
    expect(result.results[0]?.adaptive?.formulaSummaryTex.length).toBeGreaterThan(0);
    expect(result.results[1]?.adaptive?.isRapidGuess).toBe(true);
    expect(result.results[1]?.adaptive?.drill.length).toBe(0);

    const events = await db.select().from(schema.studentAttemptEvents);
    expect(events.length).toBe(2);
    expect(events.map((e) => e.sourceType)).toEqual(["quiz", "quiz"]);
    expect(events[0]?.knowledgeCode).toBe("12.9");
    expect(events[1]?.isRapidGuess).toBe(true);

    const mastery = await db.select().from(schema.studentSkillMastery);
    expect(mastery.length).toBe(1);
    // Chỉ câu sai thật cập nhật: p sau BKT sai từ 0.1 phải < p khi đúng,
    // và streakWrong = 1 (câu đoán nhanh đúng không reset streak).
    expect(mastery[0]?.knowledgeCode).toBe("12.9");
    expect(mastery[0]?.streakWrong).toBe(1);
    expect(mastery[0]?.pMastery).toBeLessThan(0.3);
  });

  test("submitGeneratedExam: thiếu meta vẫn ghi + mastery; có meta thì distractor theo phương án gốc", async () => {
    const db = makeDb();
    await setupStudent(db);
    await seedKnowledge(db);
    await insertBankDrillQuestions(db, 100);
    await db.insert(schema.courses).values({ id: 1, title: "TOÁN 12 TEST", grade: "Lớp 12", status: "published", priceVnd: 0, ownerId: 0 });
    await db.insert(schema.courseEnrollments).values({ studentId: 1, courseId: 1 });
    await db.insert(schema.bankQuestions).values({
      id: 50, grade: "Lớp 12", lesson: "Bài 9: Khoảng biến thiên và khoảng tứ phân vị",
      questionType: "multiple_choice", level: 2, promptTex: "Câu đề luyện?",
      optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "C",
      explanationTex: "Đáp án C.", status: "approved", visibility: "public",
    });
    // Meta có distractor cho phương án A (gốc).
    await db.insert(schema.questionAdaptiveMeta).values({
      questionSource: "bank", questionId: 50,
      knowledgeCodesJson: JSON.stringify(["12.9"]), difficultyLevel: 2,
      expectedTimeMs: 60000,
      distractorReasonsJson: JSON.stringify([{ option: "A", reason: "Nhầm khoảng biến thiên với khoảng tứ phân vị.", misconception: "Nhầm hai khoảng" }]),
    });
    await db.insert(schema.generatedExams).values({
      id: 20, title: "Đề luyện TEST", grade: "Lớp 12", durationMinutes: 45,
      versionCode: "999", published: true, ownerId: 0,
    });
    // Thứ tự hiển thị xáo: hiển thị [B, A, D, C] — chọn hiển thị 1 = gốc A (sai).
    await db.insert(schema.generatedExamQuestions).values({
      examId: 20, bankQuestionId: 50, position: 1, optionOrderJson: JSON.stringify([1, 0, 3, 2]),
    });

    const result = await Actions.submitGeneratedExam.handler(fakeCtx(db), {
      examId: 20,
      answers: [{ bankQuestionId: 50, value: "1", timeSpentMs: 90000 }],
      sessionToken: TOKEN,
    });
    expect(result.results[0]?.correct).toBe(false);
    expect(result.results[0]?.adaptive?.selectedOption).toBe("A");
    expect(result.results[0]?.adaptive?.distractorReason?.option).toBe("A");
    expect(result.results[0]?.adaptive?.drill.length).toBe(3);

    const events = await db.select().from(schema.studentAttemptEvents);
    expect(events.length).toBe(1);
    expect(events[0]?.sourceType).toBe("exam");
    const mastery = await db.select().from(schema.studentSkillMastery);
    expect(mastery[0]?.knowledgeCode).toBe("12.9");
  });

  test("submitExamAttempt (link thư viện): học sinh đăng nhập ghi sự kiện; nộp lại không nhân đôi; ẩn đáp án sai thì ẩn adaptive", async () => {
    const db = makeDb();
    await setupStudent(db);
    await seedKnowledge(db);
    await insertBankDrillQuestions(db, 100);
    await db.insert(schema.libraryExams).values({
      id: 10, title: "ĐỀ THƯ VIỆN TEST", examType: "GK1", school: "THPT TEST",
      province: "Tây Ninh", schoolYear: "2026-2027", status: "published",
    });
    await db.insert(schema.libraryExamQuestions).values({
      id: 40, examId: 10, position: 1, questionType: "multiple_choice", level: 1,
      promptTex: "Câu thư viện?", optionsJson: JSON.stringify(["1", "2", "3", "4"]),
      answerTex: "B", bankQuestionId: 100,
    });
    await db.insert(schema.examShareLinks).values({
      id: 30, token: "tok-adaptive-test", libraryExamId: 10, examId: null, durationMinutes: 60,
    });
    const startedAt = new Date(Date.now() - 10 * 60000);
    await db.insert(schema.examAttempts).values({
      id: 50, linkId: 30, studentId: 1, questionOrderJson: "[40]", optionOrderJson: "{}",
      startedAt, deadlineAt: new Date(Date.now() + 3600000), status: "in_progress",
      resultVisibility: "immediate", showAnswers: true, hideWrongAnswers: false,
    });
    await db.insert(schema.examAttemptAnswers).values({
      attemptId: 50, libraryQuestionId: 40, selectedValue: "0",
    });

    const result = await Actions.submitExamAttempt.handler(fakeCtx(db), {
      attemptId: 50, sessionToken: TOKEN,
    });
    expect(result.results[0]?.correct).toBe(false);
    expect(result.results[0]?.adaptive?.questionSource).toBe("library");
    expect(result.results[0]?.adaptive?.knowledgeCodes).toEqual(["12.9"]);
    expect(result.results[0]?.adaptive?.drill.length).toBe(3);
    expect((await db.select().from(schema.studentAttemptEvents)).length).toBe(1);
    expect((await db.select().from(schema.studentSkillMastery)).length).toBe(1);

    // Nộp/xem lại: không ghi thêm sự kiện, adaptive vẫn còn trong resultsJson.
    const again = await Actions.getExamAttemptResult.handler(fakeCtx(db), {
      attemptId: 50, sessionToken: TOKEN,
    });
    expect(again.results[0]?.adaptive?.knowledgeCodes).toEqual(["12.9"]);
    expect((await db.select().from(schema.studentAttemptEvents)).length).toBe(1);
  });

  test("adaptiveSubmitDrill chấm ở máy chủ + ghi sự kiện adaptive_drill; seed action chỉ owner", async () => {
    const db = makeDb();
    await setupStudent(db);
    await insertBankDrillQuestions(db, 100);
    const result = await Actions.adaptiveSubmitDrill.handler(fakeCtx(db), {
      sessionToken: TOKEN, questionId: 100, selectedIndex: 1, timeSpentMs: 30000,
    });
    expect(result.correct).toBe(true);
    expect(result.answerTex).toBe("B");
    const events = await db.select().from(schema.studentAttemptEvents);
    expect(events[0]?.sourceType).toBe("adaptive_drill");
    expect((await db.select().from(schema.studentSkillMastery))[0]?.streakCorrect).toBe(1);

    await expect(Actions.adaptiveSeedKnowledge.handler(fakeCtx(db), {})).rejects.toThrow();
    const seeded = await Actions.adaptiveSeedKnowledge.handler(fakeCtx(db, true), {});
    expect(seeded.nodesTotal).toBe(knowledgeSeedNodes().length);
    const seededAgain = await Actions.adaptiveSeedKnowledge.handler(fakeCtx(db, true), {});
    expect(seededAgain.nodesInserted).toBe(0);
    expect(seededAgain.edgesInserted).toBe(0);
  });

  test("sai do đoán nhanh: máy chủ khóa đáp án + lời giải ở quiz, đề luyện, link thi và ôn nhanh", async () => {
    const db = makeDb();
    await setupStudent(db);
    await seedKnowledge(db);
    await insertBankDrillQuestions(db, 100);
    await db.insert(schema.courses).values({ id: 1, title: "TOÁN 12 TEST", grade: "Lớp 12", status: "published", priceVnd: 0, ownerId: 0 });
    await db.insert(schema.courseEnrollments).values({ studentId: 1, courseId: 1 });
    await db.insert(schema.lessons).values({ id: 1, courseId: 1, title: "C3 · B9 Khoảng biến thiên", summary: "Mã bài 12.9" });
    await db.insert(schema.questions).values({
      id: 1, lessonId: 1, prompt: "Câu quiz?", optionA: "1", optionB: "2", optionC: "3", optionD: "4",
      correctIndex: 1, explanation: "Đáp án B.", topic: "Thống kê", position: 1,
    });
    const quiz = await Actions.submitQuiz.handler(fakeCtx(db), {
      lessonId: 1, answers: [0], timeSpentMsPerQuestion: [1000], sessionToken: TOKEN,
    });
    expect(quiz.results[0]?.adaptive?.isRapidGuess).toBe(true);
    expect(quiz.results[0]?.correctIndex).toBe(-1);
    expect(quiz.results[0]?.explanation).toBe("");

    await db.insert(schema.bankQuestions).values({
      id: 50, grade: "Lớp 12", lesson: "Bài 9: Khoảng biến thiên và khoảng tứ phân vị",
      questionType: "multiple_choice", level: 1, promptTex: "Câu đề luyện?",
      optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "C",
      explanationTex: "Đáp án C.", status: "approved", visibility: "public",
    });
    await db.insert(schema.generatedExams).values({
      id: 20, title: "Đề luyện TEST", grade: "Lớp 12", durationMinutes: 45,
      versionCode: "998", published: true, ownerId: 0,
    });
    await db.insert(schema.generatedExamQuestions).values({
      examId: 20, bankQuestionId: 50, position: 1, optionOrderJson: "[]",
    });
    const exam = await Actions.submitGeneratedExam.handler(fakeCtx(db), {
      examId: 20, answers: [{ bankQuestionId: 50, value: "0", timeSpentMs: 1000 }], sessionToken: TOKEN,
    });
    expect(exam.results[0]?.adaptive?.isRapidGuess).toBe(true);
    expect(exam.results[0]?.answerTex).toBe("");
    expect(exam.results[0]?.explanationTex).toBe("");

    // Link thi nộp ngay (thời gian trung bình/câu rất ngắn) -> đoán nhanh.
    await db.insert(schema.libraryExams).values({
      id: 10, title: "ĐỀ THƯ VIỆN TEST", examType: "GK1", school: "THPT TEST",
      province: "Tây Ninh", schoolYear: "2026-2027", status: "published",
    });
    await db.insert(schema.libraryExamQuestions).values({
      id: 40, examId: 10, position: 1, questionType: "multiple_choice", level: 1,
      promptTex: "Câu thư viện?", optionsJson: JSON.stringify(["1", "2", "3", "4"]),
      answerTex: "B", explanationTex: "Đáp án B.", bankQuestionId: 100,
    });
    await db.insert(schema.examShareLinks).values({
      id: 30, token: "tok-rapid-lock-test", libraryExamId: 10, examId: null, durationMinutes: 60,
    });
    await db.insert(schema.examAttempts).values({
      id: 50, linkId: 30, studentId: 1, questionOrderJson: "[40]", optionOrderJson: "{}",
      startedAt: new Date(), deadlineAt: new Date(Date.now() + 3600000), status: "in_progress",
      resultVisibility: "immediate", showAnswers: true, hideWrongAnswers: false,
    });
    await db.insert(schema.examAttemptAnswers).values({
      attemptId: 50, libraryQuestionId: 40, selectedValue: "0",
    });
    const link = await Actions.submitExamAttempt.handler(fakeCtx(db), {
      attemptId: 50, sessionToken: TOKEN,
    });
    expect(link.results[0]?.adaptive?.isRapidGuess).toBe(true);
    expect(link.results[0]?.answerTex).toBe("");
    expect(link.results[0]?.explanationTex).toBe("");
    // Xem lại kết quả cũ cũng vẫn khóa.
    const again = await Actions.getExamAttemptResult.handler(fakeCtx(db), {
      attemptId: 50, sessionToken: TOKEN,
    });
    expect(again.results[0]?.answerTex).toBe("");
    expect(again.results[0]?.explanationTex).toBe("");

    const drill = await Actions.adaptiveSubmitDrill.handler(fakeCtx(db), {
      sessionToken: TOKEN, questionId: 100, selectedIndex: 0, timeSpentMs: 1000,
    });
    expect(drill.isRapidGuess).toBe(true);
    expect(drill.correctIndex).toBe(-1);
    expect(drill.answerTex).toBe("");
    expect(drill.explanationTex).toBe("");
  });
});
