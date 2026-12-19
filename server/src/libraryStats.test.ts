// Kiểm action getPublicLibraryStats (mục 3 lộ trình) trên DB giả lập:
// chỉ đếm đề đã xuất bản + câu ngân hàng đã duyệt/công khai; "đề có lời
// giải chi tiết" = đề có ít nhất 1 câu và mọi câu đều có lời giải.
// Chạy: bun test server/src/libraryStats.test.ts
import { describe, expect, test } from "bun:test";
import * as schema from "./schema";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  return createMigratedTestDb({ foreignKeys: false }).db;
}

function fakeCtx(db: ReturnType<typeof makeDb>): Ctx {
  return { db: (() => db) as unknown as Ctx["db"] } as unknown as Ctx;
}

describe("getPublicLibraryStats", () => {
  test("DB trống → toàn 0", async () => {
    const db = makeDb();
    const result = await Actions.getPublicLibraryStats.handler(fakeCtx(db), {});
    expect(result).toEqual({
      examCount: 0, questionCount: 0, bankQuestionCount: 0,
      fullyExplainedExamCount: 0, explainedQuestionCount: 0, byType: [],
    });
  });

  test("chỉ đếm đề xuất bản + bank duyệt/công khai; lời giải tính đúng", async () => {
    const db = makeDb();
    await db.insert(schema.libraryExams).values([
      { id: 1, title: "Đề 1", examType: "Thi thử tốt nghiệp THPT", school: "", province: "", schoolYear: "2026-2027", status: "published", visibility: "public", ownerApproved: 1, ownerId: 0 },
      { id: 2, title: "Đề 2", examType: "V-ACT", school: "", province: "", schoolYear: "2026-2027", status: "published", visibility: "public", ownerApproved: 1, ownerId: 0 },
      { id: 3, title: "Đề 3", examType: "Rèn luyện theo bài", school: "", province: "", schoolYear: "2026-2027", status: "published", visibility: "public", ownerApproved: 1, ownerId: 0 },
      { id: 4, title: "Đề 4", examType: "HK1", school: "", province: "", schoolYear: "2026-2027", status: "draft", visibility: "private", ownerApproved: 0, ownerId: 0 },
      { id: 5, title: "Đề 5", examType: "HK2", school: "", province: "", schoolYear: "2026-2027", status: "published", visibility: "private", ownerApproved: 0, ownerId: 0 },
    ]);
    await db.insert(schema.libraryExamQuestions).values([
      { id: 1, examId: 1, position: 1, questionType: "multiple_choice", promptTex: "C1", explanationTex: "Lời giải câu 1" },
      { id: 2, examId: 1, position: 2, questionType: "multiple_choice", promptTex: "C2", explanationTex: "Lời giải câu 2" },
      { id: 3, examId: 1, position: 3, questionType: "multiple_choice", promptTex: "C3", explanationTex: "Lời giải câu 3" },
      { id: 4, examId: 2, position: 1, questionType: "multiple_choice", promptTex: "C4", explanationTex: "Lời giải câu 4" },
      { id: 5, examId: 2, position: 2, questionType: "multiple_choice", promptTex: "C5", explanationTex: "Lời giải câu 5" },
      { id: 6, examId: 2, position: 3, questionType: "multiple_choice", promptTex: "C6", explanationTex: "   " },
      { id: 7, examId: 4, position: 1, questionType: "multiple_choice", promptTex: "C7", explanationTex: "Lời giải đề nháp 1" },
      { id: 8, examId: 4, position: 2, questionType: "multiple_choice", promptTex: "C8", explanationTex: "Lời giải đề nháp 2" },
    ]);
    await db.insert(schema.bankQuestions).values([
      { id: 1, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B1", status: "approved", visibility: "public" },
      { id: 2, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B2", status: "approved", visibility: "public" },
      { id: 3, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B3", status: "approved", visibility: "public" },
      { id: 4, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B4", status: "approved", visibility: "public" },
      { id: 5, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B5", status: "approved", visibility: "private" },
      { id: 6, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B6", status: "draft", visibility: "public" },
      { id: 7, grade: "12", lesson: "Bài 1", questionType: "multiple_choice", level: 1, promptTex: "B7", status: "draft", visibility: "private" },
    ]);
    const result = await Actions.getPublicLibraryStats.handler(fakeCtx(db), {});
    expect(result.examCount).toBe(3);
    expect(result.questionCount).toBe(6);
    expect(result.explainedQuestionCount).toBe(5);
    expect(result.fullyExplainedExamCount).toBe(1);
    expect(result.bankQuestionCount).toBe(4);
    expect([...result.byType].sort((a, b) => a.examType.localeCompare(b.examType, "vi"))).toEqual([
      { examType: "Rèn luyện theo bài", examCount: 1 },
      { examType: "Thi thử tốt nghiệp THPT", examCount: 1 },
      { examType: "V-ACT", examCount: 1 },
    ]);
  });
});
