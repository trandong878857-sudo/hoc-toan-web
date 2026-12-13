// Kiểm action getPublicLibraryStats (mục 3 lộ trình) trên DB giả lập:
// chỉ đếm đề đã xuất bản + câu ngân hàng đã duyệt/công khai; "đề có lời
// giải chi tiết" = đề có ít nhất 1 câu và mọi câu đều có lời giải.
// Chạy: bun test server/src/libraryStats.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE library_exams (id INTEGER PRIMARY KEY, exam_type TEXT, status TEXT, visibility TEXT)`);
  sqlite.exec(`CREATE TABLE library_exam_questions (id INTEGER PRIMARY KEY, exam_id INTEGER, explanation_tex TEXT)`);
  sqlite.exec(`CREATE TABLE bank_questions (id INTEGER PRIMARY KEY, status TEXT, visibility TEXT)`);
  return drizzle(sqlite, { schema });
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
    const sqlite = (db as unknown as { $client: Database }).$client;
    sqlite.exec(`INSERT INTO library_exams VALUES
      (1, 'Thi thử tốt nghiệp THPT', 'published', 'public'),
      (2, 'V-ACT', 'published', 'public'),
      (3, 'Rèn luyện theo bài', 'published', 'public'),
      (4, 'HK1', 'draft', 'private'),
      (5, 'HK2', 'published', 'private')`);
    sqlite.exec(`INSERT INTO library_exam_questions VALUES
      (1, 1, 'Lời giải câu 1'), (2, 1, 'Lời giải câu 2'), (3, 1, 'Lời giải câu 3'),
      (4, 2, 'Lời giải câu 4'), (5, 2, 'Lời giải câu 5'), (6, 2, '   '),
      (7, 4, 'Lời giải đề nháp 1'), (8, 4, 'Lời giải đề nháp 2')`);
    sqlite.exec(`INSERT INTO bank_questions VALUES
      (1, 'approved', 'public'), (2, 'approved', 'public'),
      (3, 'approved', 'public'), (4, 'approved', 'public'),
      (5, 'approved', 'private'), (6, 'draft', 'public'), (7, 'draft', 'private')`);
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
