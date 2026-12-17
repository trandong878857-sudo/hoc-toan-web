// Unit + integration tests for the 3 Student Review Hub fixes:
// 1. DĐGVT / KSCL / Thi thử tốt nghiệp THPT locked to Grade 12 even with Grade 11 bank questions
//    and 0% leaked into Grade 11 listExamLibrary, getStudentTodayHub, getStudentReviewHub.
// 2. Chapter practice exams strictly exclude comprehensive exams (THPT/KSCL/GK/HK) and require >=80% chapter match.
// 3. startChapterFocusedPractice({ grade: "11", chapterNo: 3, count: 5 }) returns ONLY Bài 8–9 Lớp 11 questions.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions } from "./actions";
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

function fakeCtx(db: TestDb): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: undefined,
    invalidateQueries: () => {},
    blobs: {
      getUrl: async () => null,
    },
  } as unknown as Ctx;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("Student Review Hub grade firewall & chapter focused practice", () => {
  test("DĐGVT KSCL TN THPT exam never leaks to Grade 11 & startChapterFocusedPractice ch.3 returns only 11.8–11.9", async () => {
    const db = makeDb();
    const sessionToken = "session-token-grade11-firewall-test-001";
    await db.insert(schema.students).values({
      id: 1,
      name: "HS Lớp 11",
      className: "11A1",
      accessCodeHash: "hash11",
      grade: "11",
      province: "Tây Ninh",
      schoolName: "THPT Chuyên Hoàng Lê Kha",
      latestMathScore: 7.2,
      recentMathScore: 7.2,
      targetMathScore: 8.5,
      profileCompleted: true,
      commitmentCompleted: true,
      currentAlgebraCode: "11.8",
      currentGeometryCode: "11.12",
      upcomingExamKind: "HK1",
      upcomingExamDate: "2026-12-28",
    });
    await db.insert(schema.studentSessions).values({
      studentId: 1,
      tokenHash: await sha256Hex(sessionToken),
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    // Seed bank questions across Grade 11 Ch.1 (11.1–11.2), Ch.3 (11.8–11.9), and Grade 12 (12.1)
    await db.insert(schema.bankQuestions).values([
      { id: 101, grade: "Lớp 11", lesson: "Bài 1: Giá trị lượng giác của góc lượng giác", questionType: "multiple_choice", level: 1, promptTex: "Tính $\\sin 30^\\circ$", optionsJson: '["1/2","1","0","-1"]', answerTex: "A", status: "approved", visibility: "public" },
      { id: 102, grade: "Lớp 11", lesson: "Bài 2: Công thức lượng giác", questionType: "multiple_choice", level: 2, promptTex: "Tính $\\sin 2x$", optionsJson: '["A","B","C","D"]', answerTex: "A", status: "approved", visibility: "public" },
      { id: 201, grade: "Lớp 11", lesson: "Bài 8: Mẫu số liệu ghép nhóm", questionType: "multiple_choice", level: 1, promptTex: "Giá trị đại diện nhóm $[10;20)$?", optionsJson: '["15","10","20","30"]', answerTex: "A", status: "approved", visibility: "public" },
      { id: 202, grade: "Lớp 11", lesson: "Bài 8: Mẫu số liệu ghép nhóm", questionType: "multiple_choice", level: 2, promptTex: "Độ dài nhóm $[10;20)$?", optionsJson: '["10","5","20","15"]', answerTex: "A", status: "approved", visibility: "public" },
      { id: 203, grade: "Lớp 11", lesson: "Bài 9: Các số đặc trưng đo xu thế trung tâm", questionType: "multiple_choice", level: 2, promptTex: "Tính số trung bình mẫu ghép nhóm", optionsJson: '["A","B","C","D"]', answerTex: "A", status: "approved", visibility: "public" },
      { id: 204, grade: "Lớp 11", lesson: "Bài 9: Các số đặc trưng đo xu thế trung tâm", questionType: "multiple_choice", level: 2, promptTex: "Tìm nhóm chứa trung vị $M_e$", optionsJson: '["A","B","C","D"]', answerTex: "B", status: "approved", visibility: "public" },
      { id: 205, grade: "Lớp 11", lesson: "Bài 9: Các số đặc trưng đo xu thế trung tâm", questionType: "multiple_choice", level: 3, promptTex: "Tính mốt $M_o$ của mẫu ghép nhóm", optionsJson: '["A","B","C","D"]', answerTex: "C", status: "approved", visibility: "public" },
      { id: 206, grade: "Lớp 11", lesson: "Bài 9: Các số đặc trưng đo xu thế trung tâm", questionType: "short_answer", level: 2, promptTex: "Tính $Q_1$", optionsJson: "[]", answerTex: "12.5", status: "approved", visibility: "public" },
      { id: 301, grade: "Lớp 12", lesson: "Bài 1: Tính đơn điệu và cực trị của hàm số", questionType: "multiple_choice", level: 2, promptTex: "Hàm số $y=x^3-3x$ đồng biến trên?", optionsJson: '["A","B","C","D"]', answerTex: "A", status: "approved", visibility: "public" },
    ]);

    // Exam 1: DĐGVT 20 KSCL Thi thử tốt nghiệp THPT — cố tình gài 2 câu bank Lớp 11 để tái hiện bug cũ!
    await db.insert(schema.libraryExams).values([
      {
        id: 1001,
        title: "DĐGVT 20. KSCL lần 2 - Thi thử tốt nghiệp THPT năm 2026",
        examType: "Thi thử",
        school: "Sở GD&ĐT",
        province: "Tây Ninh",
        schoolYear: "2025-2026",
        status: "published",
        visibility: "public",
      },
      // Exam 2: Đề HK1 Lớp 11 (tổng hợp học kỳ — phải hiện ở Đề thật các năm, KHÔNG được vào Đề rèn chương!)
      {
        id: 1002,
        title: "Đề kiểm tra Cuối học kỳ I Toán 11",
        examType: "HK1",
        school: "THPT Chuyên Hoàng Lê Kha",
        province: "Tây Ninh",
        schoolYear: "2025-2026",
        status: "published",
        visibility: "public",
      },
      // Exam 3: Đề rèn chuyên đề Chương 3 Lớp 11 (5/5 câu thuộc Bài 8–9 = 100% >= 80%)
      {
        id: 1003,
        title: "Phiếu rèn luyện Chương 3 Mẫu số liệu ghép nhóm Lớp 11",
        examType: "Chuyên đề",
        school: "THPT Chuyên Hoàng Lê Kha",
        province: "Tây Ninh",
        schoolYear: "2025-2026",
        status: "published",
        visibility: "public",
      },
    ]);

    await db.insert(schema.libraryExamQuestions).values([
      // DĐGVT 20 linked ONLY to Grade 11 bank questions (bug repro!)
      { id: 1, examId: 1001, position: 1, questionType: "multiple_choice", level: 2, promptTex: "Câu 1", optionsJson: '["A","B","C","D"]', answerTex: "A", bankQuestionId: 201 },
      { id: 2, examId: 1001, position: 2, questionType: "multiple_choice", level: 2, promptTex: "Câu 2", optionsJson: '["A","B","C","D"]', answerTex: "B", bankQuestionId: 203 },
      // HK1 Grade 11 exam
      { id: 3, examId: 1002, position: 1, questionType: "multiple_choice", level: 2, promptTex: "Câu HK1 1", optionsJson: '["A","B","C","D"]', answerTex: "A", bankQuestionId: 101 },
      { id: 4, examId: 1002, position: 2, questionType: "multiple_choice", level: 2, promptTex: "Câu HK1 2", optionsJson: '["A","B","C","D"]', answerTex: "B", bankQuestionId: 201 },
      // Chuyên đề Chương 3 Lớp 11 (100% Bài 8-9)
      { id: 5, examId: 1003, position: 1, questionType: "multiple_choice", level: 1, promptTex: "C3-1", optionsJson: '["A","B","C","D"]', answerTex: "A", bankQuestionId: 201 },
      { id: 6, examId: 1003, position: 2, questionType: "multiple_choice", level: 2, promptTex: "C3-2", optionsJson: '["A","B","C","D"]', answerTex: "A", bankQuestionId: 202 },
      { id: 7, examId: 1003, position: 3, questionType: "multiple_choice", level: 2, promptTex: "C3-3", optionsJson: '["A","B","C","D"]', answerTex: "A", bankQuestionId: 203 },
      { id: 8, examId: 1003, position: 4, questionType: "multiple_choice", level: 2, promptTex: "C3-4", optionsJson: '["A","B","C","D"]', answerTex: "B", bankQuestionId: 204 },
    ]);

    // Seed unpracticed default BKT row (pInit ~16%, lastPracticedAt=null) on Chapter 1
    // and real practiced BKT row on Chapter 3
    await db.insert(schema.studentSkillMastery).values([
      { studentId: 1, knowledgeCode: "11.1", pMastery: 0.16, pInit: 0.16, lastPracticedAt: null, streakCorrect: 0, streakWrong: 0 },
      { studentId: 1, knowledgeCode: "11.8", pMastery: 0.86, pInit: 0.15, lastPracticedAt: new Date(), streakCorrect: 3, streakWrong: 0 },
    ]);

    const ctx = fakeCtx(db);

    // 1) listExamLibrary for Grade 11 MUST NOT contain DĐGVT 20 (1001)
    const lib = await Actions.listExamLibrary.handler(ctx, { sessionToken, includePastTerms: true });
    expect(lib.exams.some((e) => e.id === 1001)).toBe(false);
    expect(lib.exams.some((e) => e.id === 1002)).toBe(true);
    expect(lib.exams.some((e) => e.id === 1003)).toBe(true);

    // 2) getStudentTodayHub MUST NOT contain DĐGVT 20 (1001)
    const today = await Actions.getStudentTodayHub.handler(ctx, { sessionToken });
    expect(today.step2PastSchoolExam?.libraryExamId).not.toBe(1001);
    expect(today.step2PrimaryExam?.examId).not.toBe(1001);

    // 3) getStudentReviewHub MUST NOT contain DĐGVT 20 anywhere, HK1 must NOT enter chapter practiceExams,
    //    and Ch.3 focused exam (1003) MUST appear ONLY in Chapter 3!
    const review = await Actions.getStudentReviewHub.handler(ctx, { sessionToken });
    const allTermExamIds = review.pastSchoolExamsByTerm.flatMap((g) => g.exams.map((e) => e.libraryExamId));
    expect(allTermExamIds).not.toContain(1001);
    expect(allTermExamIds).toContain(1002);

    const allChapterExamIds = review.chapters.flatMap((c) => c.practiceExams.map((e) => e.libraryExamId));
    expect(allChapterExamIds).not.toContain(1001);
    expect(allChapterExamIds).not.toContain(1002); // HK1 is comprehensive -> excluded from chapter drill!

    const ch1 = review.chapters.find((c) => c.chapterNumber === 1)!;
    const ch3 = review.chapters.find((c) => c.chapterNumber === 3)!;
    expect(ch1.masteryPercent).toBeNull();
    expect(ch1.status).toBe("not_started");
    expect(ch3.masteryPercent).not.toBeNull();
    expect(ch3.status).toBe("strong");
    expect(ch1.practiceExams.map((e) => e.libraryExamId)).not.toContain(1003);
    expect(ch3.practiceExams.map((e) => e.libraryExamId)).toContain(1003);
    expect(ch3.bankQuestionCount).toBe(6);

    // Verify formulaRows returned on chapter formulas
    expect(ch3.formulas.some((f) => f.formulaRows.length >= 2)).toBe(true);

    // 4) startChapterFocusedPractice({ grade: "11", chapterNo: 3, count: 5 }) returns ONLY Bài 8–9 Lớp 11!
    const focused = await Actions.startChapterFocusedPractice.handler(ctx, {
      sessionToken,
      grade: "11",
      chapterNo: 3,
      count: 5,
    });
    expect(focused.questionCount).toBe(5);
    expect(focused.grade).toBe("11");
    expect(focused.chapterNumber).toBe(3);
    expect(focused.lessonCodes.length).toBeGreaterThan(0);
    for (const code of focused.lessonCodes) {
      expect(["11.8", "11.9"]).toContain(code);
    }

    const genQs = await db
      .select({
        grade: schema.bankQuestions.grade,
        lesson: schema.bankQuestions.lesson,
      })
      .from(schema.generatedExamQuestions)
      .innerJoin(
        schema.bankQuestions,
        eq(schema.generatedExamQuestions.bankQuestionId, schema.bankQuestions.id),
      )
      .where(eq(schema.generatedExamQuestions.examId, focused.examId));
    expect(genQs.length).toBe(5);
    for (const q of genQs) {
      expect(q.grade).toBe("Lớp 11");
      expect(q.lesson.includes("Bài 8") || q.lesson.includes("Bài 9")).toBe(true);
    }
  });
});
