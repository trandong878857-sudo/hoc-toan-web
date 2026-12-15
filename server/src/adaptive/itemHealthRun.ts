// Chạy kiểm tra sức khỏe + hiệu chuẩn expected_time/difficulty từ
// lượt làm thật. Dùng chung cho action admin và script cron hằng đêm.
// Chỉ ghi health/irt/expected_time/difficulty (và bổ sung trap short_answer
// mới khi đạt ngưỡng) vào question_adaptive_meta; tuyệt đối không sửa
// knowledge_codes, grade, question_type, term hay xóa bẫy cũ.
import { and, count, desc, eq, gt, inArray, or } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "../schema";
import {
  assessItemHealth,
  calibrateExpectedTimeAndDifficulty,
  ITEM_HEALTH_MIN_ATTEMPTS,
  mergeFrequentShortAnswerTraps,
} from "./itemHealth";
import { calibrateItemParams } from "./irt";
import { parseWrongDiagnoses } from "./wrongDiagnosis";

type Db = BunSQLiteDatabase<typeof schema>;
export type ItemHealthQuestionSource = "bank" | "library" | "lesson";
export interface ItemHealthRunResult {
  questionSource: ItemHealthQuestionSource;
  questionId: number;
  attempts: number;
  validAttempts: number;
  pValue: number | null;
  passRate: number | null;
  correlation: number | null;
  status: "ok" | "flagged";
  irtReady: boolean;
  expectedTimeMs: number;
  difficultyLevel: number;
  calibrated: boolean;
  reason: string;
}
export interface ItemHealthRunStats {
  checked: number;
  flagged: number;
  calibrated: number;
  updated: number;
  dryRun: boolean;
  results: ItemHealthRunResult[];
}

export async function runAdaptiveItemHealth(
  db: Db,
  options: { limit?: number; dryRun?: boolean } = {},
): Promise<ItemHealthRunStats> {
  const limit = Math.max(1, Math.min(5000, Math.floor(options.limit ?? 50)));
  const dryRun = options.dryRun ?? false;
  const grouped = await db.select({
    questionSource: schema.studentAttemptEvents.questionSource,
    questionId: schema.studentAttemptEvents.questionId,
    attempts: count(),
  }).from(schema.studentAttemptEvents)
    .where(and(
      eq(schema.studentAttemptEvents.isRapidGuess, false),
      gt(schema.studentAttemptEvents.timeSpentMs, 0),
    ))
    .groupBy(schema.studentAttemptEvents.questionSource, schema.studentAttemptEvents.questionId)
    .orderBy(desc(count()))
    .limit(5000);
  const candidates = grouped
    .filter((row) => row.questionId > 0 && row.attempts >= ITEM_HEALTH_MIN_ATTEMPTS)
    .slice(0, limit);
  if (!candidates.length) return { checked: 0, flagged: 0, calibrated: 0, updated: 0, dryRun, results: [] };

  const candidateEvents = await db.select().from(schema.studentAttemptEvents)
    .where(and(
      eq(schema.studentAttemptEvents.isRapidGuess, false),
      gt(schema.studentAttemptEvents.timeSpentMs, 0),
      or(...candidates.map((row) => and(
        eq(schema.studentAttemptEvents.questionSource, row.questionSource),
        eq(schema.studentAttemptEvents.questionId, row.questionId),
      ))),
    ));
  const studentIds = [...new Set(candidateEvents.map((row) => row.studentId))];
  const allEvents = studentIds.length
    ? await db.select({
      studentId: schema.studentAttemptEvents.studentId,
      isCorrect: schema.studentAttemptEvents.isCorrect,
    }).from(schema.studentAttemptEvents)
      .where(inArray(schema.studentAttemptEvents.studentId, studentIds))
    : [];
  const totals = new Map<number, { correct: number; total: number }>();
  for (const row of allEvents) {
    const entry = totals.get(row.studentId) ?? { correct: 0, total: 0 };
    entry.total += 1;
    if (row.isCorrect) entry.correct += 1;
    totals.set(row.studentId, entry);
  }

  const bankIds = candidates.filter((c) => c.questionSource === "bank").map((c) => c.questionId);
  const libraryIds = candidates.filter((c) => c.questionSource === "library").map((c) => c.questionId);
  const [bankQuestionRows, libraryQuestionRows, metaRows] = await Promise.all([
    bankIds.length ? db.select({
      id: schema.bankQuestions.id,
      level: schema.bankQuestions.level,
      questionType: schema.bankQuestions.questionType,
      answerTex: schema.bankQuestions.answerTex,
    }).from(schema.bankQuestions).where(inArray(schema.bankQuestions.id, bankIds)) : [],
    libraryIds.length ? db.select({
      id: schema.libraryExamQuestions.id,
      level: schema.libraryExamQuestions.level,
      questionType: schema.libraryExamQuestions.questionType,
      answerTex: schema.libraryExamQuestions.answerTex,
    }).from(schema.libraryExamQuestions).where(inArray(schema.libraryExamQuestions.id, libraryIds)) : [],
    db.select().from(schema.questionAdaptiveMeta).where(or(...candidates.map((row) => and(
      eq(schema.questionAdaptiveMeta.questionSource, row.questionSource),
      eq(schema.questionAdaptiveMeta.questionId, row.questionId),
    )))),
  ]);
  const questionInfoByKey = new Map<string, { level: number; questionType: string; answerTex: string }>();
  for (const row of bankQuestionRows) {
    questionInfoByKey.set(`bank:${row.id}`, {
      level: row.level,
      questionType: row.questionType,
      answerTex: row.answerTex,
    });
  }
  for (const row of libraryQuestionRows) {
    questionInfoByKey.set(`library:${row.id}`, {
      level: row.level,
      questionType: row.questionType,
      answerTex: row.answerTex,
    });
  }
  const metaByKey = new Map(metaRows.map((row) => [`${row.questionSource}:${row.questionId}`, row]));
  const eventsByKey = new Map<string, typeof candidateEvents>();
  for (const row of candidateEvents) {
    const key = `${row.questionSource}:${row.questionId}`;
    const list = eventsByKey.get(key) ?? [];
    list.push(row);
    eventsByKey.set(key, list);
  }

  let flagged = 0;
  let calibratedCount = 0;
  let updated = 0;
  const results: ItemHealthRunResult[] = [];
  for (const candidate of candidates) {
    const key = `${candidate.questionSource}:${candidate.questionId}`;
    const events = eventsByKey.get(key) ?? [];
    const samples = events.map((row) => {
      const total = totals.get(row.studentId);
      return {
        correct: row.isCorrect,
        totalScore: total && total.total ? (total.correct / total.total) * 10 : 0,
        timeSpentMs: row.timeSpentMs,
        isRapidGuess: row.isRapidGuess,
      };
    });
    const assessment = assessItemHealth(samples);
    if (assessment.status === "flagged") flagged += 1;
    const irt = calibrateItemParams(samples);
    const existing = metaByKey.get(key);
    const questionInfo = questionInfoByKey.get(key);
    const originalLevel = questionInfo?.level ?? existing?.difficultyLevel ?? 2;
    const lastCalibratedAtMs = (existing as { lastCalibratedAtMs?: number | null } | undefined)?.lastCalibratedAtMs ?? null;
    const calibration = calibrateExpectedTimeAndDifficulty({
      samples,
      currentExpectedMs: existing?.expectedTimeMs ?? 60000,
      originalLevel,
      currentDifficultyLevel: existing?.difficultyLevel ?? originalLevel,
      irtB: irt?.b ?? existing?.irtB ?? null,
      lastCalibratedAtMs,
    });
    if (calibration.calibrated) calibratedCount += 1;

    let nextDistractorReasonsJson: string | undefined;
    if (questionInfo?.questionType === "short_answer") {
      const existingTraps = parseWrongDiagnoses(existing?.distractorReasonsJson);
      const wrongAttempts = events
        .filter((row) => !row.isCorrect)
        .map((row) => ({
          selectedOption: row.selectedOption,
          studentId: row.studentId,
          isRapidGuess: row.isRapidGuess,
          timeSpentMs: row.timeSpentMs,
          correctAnswer: questionInfo.answerTex,
        }));
      const mergedTraps = mergeFrequentShortAnswerTraps(existingTraps, wrongAttempts, {
        correctAnswer: questionInfo.answerTex,
      });
      if (mergedTraps.length > existingTraps.length) {
        nextDistractorReasonsJson = JSON.stringify(mergedTraps);
      }
    }

    const patch = {
      expectedTimeMs: calibration.expectedTimeMs,
      difficultyLevel: calibration.difficultyLevel,
      ...(irt ? { irtA: irt.a, irtB: irt.b, irtC: irt.c } : {}),
      ...(nextDistractorReasonsJson !== undefined ? { distractorReasonsJson: nextDistractorReasonsJson } : {}),
      ...(existing?.healthStatus === "disabled" ? {} : {
        healthStatus: assessment.status,
        healthReason: assessment.reason,
      }),
    };
    if (!dryRun) {
      if (existing) {
        await db.update(schema.questionAdaptiveMeta).set(patch)
          .where(eq(schema.questionAdaptiveMeta.id, existing.id));
      } else {
        await db.insert(schema.questionAdaptiveMeta).values({
          questionSource: candidate.questionSource,
          questionId: candidate.questionId,
          healthStatus: assessment.status,
          healthReason: assessment.reason,
          expectedTimeMs: calibration.expectedTimeMs,
          difficultyLevel: calibration.difficultyLevel,
          ...(irt ? { irtA: irt.a, irtB: irt.b, irtC: irt.c } : {}),
          ...(nextDistractorReasonsJson !== undefined ? { distractorReasonsJson: nextDistractorReasonsJson } : {}),
        });
      }
      updated += 1;
    }
    results.push({
      questionSource: candidate.questionSource,
      questionId: candidate.questionId,
      attempts: assessment.attempts,
      validAttempts: calibration.validAttempts,
      pValue: assessment.pValue,
      passRate: calibration.passRate,
      correlation: assessment.correlation,
      status: assessment.status,
      irtReady: irt !== null,
      expectedTimeMs: calibration.expectedTimeMs,
      difficultyLevel: calibration.difficultyLevel,
      calibrated: calibration.calibrated,
      reason: assessment.reason,
    });
  }
  return { checked: results.length, flagged, calibrated: calibratedCount, updated, dryRun, results };
}
