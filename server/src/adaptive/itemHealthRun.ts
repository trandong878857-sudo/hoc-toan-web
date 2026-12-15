// Chạy kiểm tra sức khỏe + hiệu chuẩn expected_time/difficulty từ
// lượt làm thật. Dùng chung cho action admin và script cron hằng đêm.
// Chỉ ghi health/irt/expected_time/difficulty vào question_adaptive_meta;
// tuyệt đối không sửa knowledge_codes, distractor, grade, question_type, term.
import { and, count, desc, eq, gt, inArray, or } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "../schema";
import { assessItemHealth, calibrateExpectedTimeAndDifficulty, ITEM_HEALTH_MIN_ATTEMPTS } from "./itemHealth";
import { calibrateItemParams } from "./irt";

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
  const [bankLevels, libraryLevels, metaRows] = await Promise.all([
    bankIds.length ? db.select({ id: schema.bankQuestions.id, level: schema.bankQuestions.level })
      .from(schema.bankQuestions).where(inArray(schema.bankQuestions.id, bankIds)) : [],
    libraryIds.length ? db.select({ id: schema.libraryExamQuestions.id, level: schema.libraryExamQuestions.level })
      .from(schema.libraryExamQuestions).where(inArray(schema.libraryExamQuestions.id, libraryIds)) : [],
    db.select().from(schema.questionAdaptiveMeta).where(or(...candidates.map((row) => and(
      eq(schema.questionAdaptiveMeta.questionSource, row.questionSource),
      eq(schema.questionAdaptiveMeta.questionId, row.questionId),
    )))),
  ]);
  const levelByKey = new Map<string, number>();
  for (const row of bankLevels) levelByKey.set(`bank:${row.id}`, row.level);
  for (const row of libraryLevels) levelByKey.set(`library:${row.id}`, row.level);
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
    const originalLevel = levelByKey.get(key) ?? existing?.difficultyLevel ?? 2;
    const calibration = calibrateExpectedTimeAndDifficulty({
      samples,
      currentExpectedMs: existing?.expectedTimeMs ?? 60000,
      originalLevel,
      irtB: irt?.b ?? existing?.irtB ?? null,
    });
    if (calibration.calibrated) calibratedCount += 1;
    const patch = {
      expectedTimeMs: calibration.expectedTimeMs,
      difficultyLevel: calibration.difficultyLevel,
      ...(irt ? { irtA: irt.a, irtB: irt.b, irtC: irt.c } : {}),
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
