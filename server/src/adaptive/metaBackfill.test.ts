import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "../schema";
import { seedKnowledge } from "./seedKnowledge";
import {
  aiEnrichPatch, clampDifficultyLevel, expectedTimeMsFor, inferKnowledgeCodes,
  metaBackfillPatch, runAdaptiveMetaBackfill, termFromExamTitle,
} from "./metaBackfill";

function makeDb() {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "..", "drizzle");
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, name), "utf8"));
  }
  return drizzle(sqlite, { schema });
}

describe("metaBackfill thuần", () => {
  test("expected_time_ms đúng bảng theo dạng thức và mức 1-4", () => {
    expect([1, 2, 3, 4].map((level) => expectedTimeMsFor("multiple_choice", level)))
      .toEqual([35000, 60000, 105000, 150000]);
    expect([1, 2, 3, 4].map((level) => expectedTimeMsFor("short_answer", level)))
      .toEqual([45000, 75000, 120000, 165000]);
    expect([1, 2, 3, 4].map((level) => expectedTimeMsFor("true_false", level)))
      .toEqual([90000, 120000, 150000, 180000]);
    expect(expectedTimeMsFor("essay", 1)).toBe(240000);
    expect(clampDifficultyLevel(undefined)).toBe(2);
    expect(clampDifficultyLevel(0)).toBe(1);
    expect(clampDifficultyLevel(9)).toBe(4);
  });

  test("chỉ gắn mã kiến thức tồn tại; kỳ thi suy từ tiêu đề", () => {
    const valid = new Set(["12.9", "12.C3"]);
    expect(inferKnowledgeCodes({ grade: "Lớp 12", lesson: "Bài 9: Khoảng biến thiên" }, valid))
      .toEqual(["12.9"]);
    expect(inferKnowledgeCodes({ grade: "Lớp 12", lesson: "Bài 99: Không có" }, valid)).toEqual([]);
    expect(termFromExamTitle("Đề GK2 Toán 12")).toBe("GK2");
    expect(termFromExamTitle("Thi thử V-ACT đợt 1")).toBe("V-ACT");
    expect(termFromExamTitle("Đề rèn luyện")).toBeNull();
  });

  test("không ghi đè dữ liệu hợp lệ trừ force; tầng AI chỉ điền chỗ trống", () => {
    const existing = {
      knowledgeCodesJson: JSON.stringify(["12.9"]),
      difficultyLevel: 3,
      expectedTimeMs: 99999,
    };
    const computed = { knowledgeCodes: ["12.10"], difficultyLevel: 1, expectedTimeMs: 35000 };
    expect(metaBackfillPatch(existing, computed)).toBeNull();
    expect(metaBackfillPatch(existing, computed, true)).toEqual({
      knowledgeCodesJson: JSON.stringify(["12.10"]),
      difficultyLevel: 1,
      expectedTimeMs: 35000,
    });
    expect(metaBackfillPatch(
      { knowledgeCodesJson: "[]", difficultyLevel: 0, expectedTimeMs: 0 }, computed,
    )).toEqual({
      knowledgeCodesJson: JSON.stringify(["12.10"]),
      difficultyLevel: 1,
      expectedTimeMs: 35000,
    });
    const meta = {
      distractorReasonsJson: JSON.stringify([{ option: "A", reason: "Đã có." }]),
      formulaSummaryTex: "$x^2$",
    };
    expect(aiEnrichPatch(meta, {
      distractorReasonsJson: JSON.stringify([{ option: "B", reason: "Mới." }]),
      formulaSummaryTex: "$y^2$",
    })).toBeNull();
  });
});

describe("runAdaptiveMetaBackfill", () => {
  test("tầng 1 đủ 3 nguồn, idempotent, bảo toàn irt/health/distractor, bổ sung term", async () => {
    const db = makeDb();
    await seedKnowledge(db);
    await db.insert(schema.bankQuestions).values({
      id: 1, grade: "Lớp 12", lesson: "Bài 9: Khoảng biến thiên và khoảng tứ phân vị",
      questionType: "true_false", level: 3, promptTex: "Đúng sai?",
      optionsJson: JSON.stringify(["a", "b", "c", "d"]), answerTex: "ĐSĐS",
      explanationTex: "Giải.", sharedStemTex: "Đề chung giữ nguyên.",
    });
    await db.insert(schema.libraryExams).values({
      id: 1, title: "Đề GK2 Toán 12 TEST", examType: "", school: "", province: "",
      schoolYear: "2026-2027", status: "published", visibility: "public",
    });
    await db.insert(schema.libraryExamQuestions).values({
      id: 1, examId: 1, questionType: "short_answer", level: 4,
      promptTex: "Tính?", optionsJson: "[]", answerTex: "5", explanationTex: "Giải.",
      bankQuestionId: 1, sharedStemTex: "Đề chung thư viện.",
    });
    await db.insert(schema.courses).values({
      id: 1, title: "TOÁN 12", grade: "Lớp 12", status: "published",
    });
    await db.insert(schema.lessons).values({
      id: 1, courseId: 1, title: "C3 · B9 Khoảng biến thiên", summary: "Mã bài 12.9",
    });
    await db.insert(schema.questions).values({
      id: 1, lessonId: 1, prompt: "Chọn?", optionA: "1", optionB: "2",
      optionC: "3", optionD: "4", correctIndex: 0, explanation: "Giải.",
    });
    // Meta sẵn có hợp lệ + irt/health/distractor phải được bảo toàn.
    await db.insert(schema.questionAdaptiveMeta).values({
      questionSource: "bank", questionId: 1,
      knowledgeCodesJson: JSON.stringify(["12.9"]), difficultyLevel: 3,
      expectedTimeMs: 123456, irtA: 1.2, irtB: 0.3, irtC: 0.1,
      healthStatus: "flagged", healthReason: "Giữ nguyên.",
      distractorReasonsJson: JSON.stringify([{ option: "A", reason: "Đã có." }]),
      formulaSummaryTex: "$\\Delta_Q=Q_3-Q_1$",
    });

    const dry = await runAdaptiveMetaBackfill(db, { dryRun: true });
    expect(dry).toMatchObject({ scanned: 3, created: 2, updatedByRules: 0, termUpdated: 1 });
    expect((await db.select().from(schema.questionAdaptiveMeta)).length).toBe(1);

    const first = await runAdaptiveMetaBackfill(db, {});
    expect(first).toMatchObject({ scanned: 3, created: 2, updatedByRules: 0, termUpdated: 1 });
    const second = await runAdaptiveMetaBackfill(db, {});
    expect(second).toMatchObject({ scanned: 3, created: 0, updatedByRules: 0, termUpdated: 0 });

    const meta = await db.select().from(schema.questionAdaptiveMeta);
    expect(meta.length).toBe(3);
    const bank = meta.find((row) => row.questionSource === "bank")!;
    expect(bank.expectedTimeMs).toBe(123456);
    expect(bank.irtA).toBe(1.2);
    expect(bank.healthStatus).toBe("flagged");
    expect(bank.formulaSummaryTex).toContain("Delta_Q");
    const library = meta.find((row) => row.questionSource === "library")!;
    expect(JSON.parse(library.knowledgeCodesJson)).toEqual(["12.9"]);
    expect(library.expectedTimeMs).toBe(165000);
    const lesson = meta.find((row) => row.questionSource === "lesson")!;
    expect(JSON.parse(lesson.knowledgeCodesJson)).toEqual(["12.9"]);
    expect(lesson.expectedTimeMs).toBe(60000);
    const [exam] = await db.select().from(schema.libraryExams);
    expect(exam?.examType).toBe("GK2");
    const [bankQuestion] = await db.select().from(schema.bankQuestions);
    expect(bankQuestion?.sharedStemTex).toBe("Đề chung giữ nguyên.");
  });

  test("tầng 2 theo lô ưu tiên GK2 và không đè distractor đã có", async () => {
    const db = makeDb();
    await seedKnowledge(db);
    await db.insert(schema.libraryExams).values([
      { id: 1, title: "GK2", examType: "GK2", school: "", province: "", schoolYear: "2026-2027" },
      { id: 2, title: "GK1", examType: "GK1", school: "", province: "", schoolYear: "2026-2027" },
    ]);
    await db.insert(schema.libraryExamQuestions).values([
      { id: 1, examId: 2, questionType: "multiple_choice", level: 1, promptTex: "GK1?", optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "A" },
      { id: 2, examId: 1, questionType: "multiple_choice", level: 1, promptTex: "GK2?", optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "A" },
    ]);
    const seen: number[] = [];
    const stats = await runAdaptiveMetaBackfill(db, {
      aiLimit: 1,
      enrich: async (candidate) => {
        seen.push(candidate.questionId);
        return {
          distractorReasonsJson: JSON.stringify([{ option: "B", reason: "Nhầm dấu." }]),
          formulaSummaryTex: "$a+b$",
        };
      },
    });
    expect(seen).toEqual([2]);
    expect(stats.aiEnriched).toBe(1);
    expect(stats.remainingWithoutDistractor).toBe(1);
  });
});
