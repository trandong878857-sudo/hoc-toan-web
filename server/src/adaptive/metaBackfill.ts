// Quét/điền metadata thích ứng cho câu hỏi cũ (Alpha 15/12/2026).
//
// Tầng 1 (thuần quy tắc, không AI): mọi câu bank/library/lesson chưa có
// question_adaptive_meta, hoặc đang thiếu knowledge_codes_json /
// expected_time_ms hợp lệ, được điền theo dạng thức + mức độ và mã
// kiến thức suy từ bài học. Tuyệt đối không ghi đè dữ liệu hợp lệ đã
// có (kể cả irt_*, health_status, distractor_reasons_json,
// formula_summary_tex) trừ khi force=true. Chạy lại nhiều lần
// (idempotent) không nhân đôi nhờ unique (question_source, question_id)
// và chỉ ghi khi patch thật sự khác dữ liệu hiện tại.
//
// Tầng 2 (AI, theo lô nhỏ): caller (action admin) truyền callback
// enrich dùng aiRouter + prompt distractor; module này chỉ chọn ứng
// viên ưu tiên (đề GK2/HK2/V-ACT/ĐGNL, câu hay sai nhiều) và ghi kết
// quả vào distractor_reasons_json / formula_summary_tex còn trống.
import { and, eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "../schema";
import { knowledgeCodeFromBankLesson, knowledgeCodeFromCourseLesson } from "./seedKnowledge";
import { parseWrongDiagnoses, selectShortAnswerDiagnosisQueue } from "./wrongDiagnosis";

export type MetaQuestionSource = "bank" | "library" | "lesson";
export type MetaQuestionType = "multiple_choice" | "true_false" | "short_answer" | "essay";

type Db = BunSQLiteDatabase<typeof schema>;
type MetaRow = typeof schema.questionAdaptiveMeta.$inferSelect;

/** Kẹp mức độ về 1–4; thiếu/không phải số hữu hạn thì mặc định 2. */
export function clampDifficultyLevel(level: number | null | undefined): number {
  if (typeof level !== "number" || !Number.isFinite(level)) return 2;
  return Math.min(4, Math.max(1, Math.round(level)));
}

const EXPECTED_TIME_MS: Record<Exclude<MetaQuestionType, "essay">, [number, number, number, number]> = {
  multiple_choice: [35000, 60000, 105000, 150000],
  short_answer: [45000, 75000, 120000, 165000],
  true_false: [90000, 120000, 150000, 180000],
};

/** Thời gian kỳ vọng mặc định theo dạng thức + mức độ 1–4. */
export function expectedTimeMsFor(questionType: MetaQuestionType, level: number | null | undefined): number {
  if (questionType === "essay") return 240000;
  return EXPECTED_TIME_MS[questionType][clampDifficultyLevel(level) - 1]!;
}

export interface KnowledgeCodeHints {
  grade?: string;
  lesson?: string;
  courseLessonTitle?: string;
  courseLessonSummary?: string;
  courseGrade?: string;
  /** Chuỗi phụ có thể chứa "C6 · B15" / "Mã bài 12.9" (vd lesson_summary_override). */
  summaryHint?: string;
}

/**
 * Suy mã kiến thức từ bài học, CHỈ giữ mã tồn tại trong knowledge_nodes
 * (validCodes). Không suy được thì [] — không bịa mã.
 */
export function inferKnowledgeCodes(hints: KnowledgeCodeHints, validCodes: ReadonlySet<string>): string[] {
  const candidates: Array<string | null> = [];
  if (hints.grade || hints.lesson) {
    candidates.push(knowledgeCodeFromBankLesson(hints.grade ?? "", hints.lesson ?? ""));
  }
  if (hints.courseLessonTitle || hints.courseLessonSummary || hints.courseGrade) {
    candidates.push(knowledgeCodeFromCourseLesson(
      hints.courseLessonTitle ?? "", hints.courseLessonSummary ?? "", hints.courseGrade ?? "",
    ));
  }
  if (hints.summaryHint) {
    candidates.push(knowledgeCodeFromCourseLesson(hints.summaryHint, hints.summaryHint, hints.grade ?? hints.courseGrade ?? ""));
    // "Bài 9: ..." nằm trong hint kèm khối đã biết.
    candidates.push(knowledgeCodeFromBankLesson(hints.grade ?? hints.courseGrade ?? "", hints.summaryHint));
  }
  const out: string[] = [];
  for (const code of candidates) {
    if (code && validCodes.has(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** Kỳ thi suy từ tiêu đề đề khi cột exam_type đang trống. */
export function termFromExamTitle(title: string): string | null {
  const text = ` ${(title ?? "").toLocaleUpperCase("vi")} `;
  if (/\bV-?ACT\b/.test(text)) return "V-ACT";
  if (/ĐGNL|ĐÁNH GIÁ NĂNG LỰC/.test(text)) return "ĐGNL";
  for (const term of ["GK1", "HK1", "GK2", "HK2"] as const) {
    if (new RegExp(`\\b${term}\\b`).test(text)) return term;
  }
  if (/GIỮA KỲ I\b|GIỮA KÌ 1\b/.test(text)) return "GK1";
  if (/GIỮA KỲ II\b|GIỮA KÌ 2\b/.test(text)) return "GK2";
  if (/CUỐI KỲ I\b|HỌC KỲ I\b/.test(text)) return "HK1";
  if (/CUỐI KỲ II\b|HỌC KỲ II\b/.test(text)) return "HK2";
  return null;
}

export function parseKnowledgeCodesJson(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim());
  } catch {
    return [];
  }
}

export interface ComputedMeta {
  knowledgeCodes: string[];
  difficultyLevel: number;
  expectedTimeMs: number;
}

export type MetaPatch = Partial<{
  knowledgeCodesJson: string;
  difficultyLevel: number;
  expectedTimeMs: number;
  distractorReasonsJson: string;
  formulaSummaryTex: string;
}>;

/**
 * Patch tầng 1 cho một bản ghi meta đã có: chỉ điền trường thiếu/không
 * hợp lệ; force=true mới ghi đè knowledge/difficulty/expectedTime.
 * Không bao giờ chạm irt_*, health_*, distractor, formula ở tầng này.
 * Trả null khi không cần ghi (idempotent).
 */
export function metaBackfillPatch(
  existing: Pick<MetaRow, "knowledgeCodesJson" | "difficultyLevel" | "expectedTimeMs">,
  computed: ComputedMeta,
  force = false,
): MetaPatch | null {
  const patch: MetaPatch = {};
  const existingCodes = parseKnowledgeCodesJson(existing.knowledgeCodesJson);
  if ((force || existingCodes.length === 0) && computed.knowledgeCodes.length > 0) {
    const next = JSON.stringify(computed.knowledgeCodes);
    if (next !== existing.knowledgeCodesJson) patch.knowledgeCodesJson = next;
  }
  const difficultyValid = Number.isInteger(existing.difficultyLevel)
    && existing.difficultyLevel >= 1 && existing.difficultyLevel <= 4;
  if ((force || !difficultyValid) && existing.difficultyLevel !== computed.difficultyLevel) {
    patch.difficultyLevel = computed.difficultyLevel;
  }
  const timeValid = Number.isFinite(existing.expectedTimeMs) && existing.expectedTimeMs > 0;
  if ((force || !timeValid) && existing.expectedTimeMs !== computed.expectedTimeMs) {
    patch.expectedTimeMs = computed.expectedTimeMs;
  }
  return Object.keys(patch).length ? patch : null;
}

/** Patch tầng 2: chỉ điền distractor/formula còn trống (force mới đè). */
export function aiEnrichPatch(
  existing: Pick<MetaRow, "distractorReasonsJson" | "formulaSummaryTex">,
  enriched: { distractorReasonsJson?: string; formulaSummaryTex?: string },
  force = false,
): MetaPatch | null {
  const patch: MetaPatch = {};
  if (enriched.distractorReasonsJson
    && parseWrongDiagnoses(enriched.distractorReasonsJson).length > 0
    && (force || parseWrongDiagnoses(existing.distractorReasonsJson).length === 0)
    && enriched.distractorReasonsJson !== existing.distractorReasonsJson) {
    patch.distractorReasonsJson = enriched.distractorReasonsJson;
  }
  const formula = enriched.formulaSummaryTex?.trim();
  if (formula && (force || !existing.formulaSummaryTex?.trim())
    && formula !== existing.formulaSummaryTex) {
    patch.formulaSummaryTex = formula;
  }
  return Object.keys(patch).length ? patch : null;
}

export interface MetaBackfillStats {
  scanned: number;
  created: number;
  updatedByRules: number;
  aiEnriched: number;
  remainingWithoutDistractor: number;
  termUpdated: number;
  dryRun: boolean;
}

export interface MetaEnrichCandidate {
  questionSource: MetaQuestionSource;
  questionId: number;
  questionType: MetaQuestionType;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  grade: string;
  lesson: string;
  examType: string;
  wrongCount: number;
  needsDistractor: boolean;
  needsFormula: boolean;
}

export interface MetaBackfillOptions {
  dryRun?: boolean;
  force?: boolean;
  /** Số câu tối đa đưa qua AI tầng 2 (mặc định 0 = chỉ tầng 1). */
  aiLimit?: number;
  enrich?: (candidate: MetaEnrichCandidate) => Promise<{
    distractorReasonsJson?: string;
    formulaSummaryTex?: string;
  } | null>;
}

interface ScannedQuestion extends MetaEnrichCandidate {
  computed: ComputedMeta;
}

function safeOptions(json: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

const PRIORITY_EXAM_TYPES = new Set(["GK2", "HK2", "V-ACT", "ĐGNL"]);

/**
 * Chạy backfill trên DB thật. dryRun chỉ đếm, không ghi. Tầng 2 chỉ
 * chạy khi có enrich callback và aiLimit > 0; lỗi AI từng câu không
 * làm hỏng cả lô (câu đó giữ nguyên, còn lại vẫn ghi).
 */
export async function runAdaptiveMetaBackfill(
  db: Db,
  options: MetaBackfillOptions = {},
): Promise<MetaBackfillStats> {
  const dryRun = options.dryRun ?? false;
  const force = options.force ?? false;
  const aiLimit = Math.max(0, Math.min(100, Math.floor(options.aiLimit ?? 0)));

  const nodes = await db.select({ code: schema.knowledgeNodes.code }).from(schema.knowledgeNodes);
  const validCodes = new Set(nodes.map((node) => node.code));

  const [bankRows, libraryRows, lessonRows, exams, existingMeta, wrongRows] = await Promise.all([
    db.select().from(schema.bankQuestions),
    db.select({
      id: schema.libraryExamQuestions.id,
      examId: schema.libraryExamQuestions.examId,
      questionType: schema.libraryExamQuestions.questionType,
      level: schema.libraryExamQuestions.level,
      promptTex: schema.libraryExamQuestions.promptTex,
      optionsJson: schema.libraryExamQuestions.optionsJson,
      answerTex: schema.libraryExamQuestions.answerTex,
      explanationTex: schema.libraryExamQuestions.explanationTex,
      notes: schema.libraryExamQuestions.notes,
      bankQuestionId: schema.libraryExamQuestions.bankQuestionId,
    }).from(schema.libraryExamQuestions),
    db.select({
      id: schema.questions.id,
      prompt: schema.questions.prompt,
      optionA: schema.questions.optionA,
      optionB: schema.questions.optionB,
      optionC: schema.questions.optionC,
      optionD: schema.questions.optionD,
      correctIndex: schema.questions.correctIndex,
      explanation: schema.questions.explanation,
      topic: schema.questions.topic,
      lessonTitle: schema.lessons.title,
      lessonSummary: schema.lessons.summary,
      courseGrade: schema.courses.grade,
    }).from(schema.questions)
      .innerJoin(schema.lessons, eq(schema.questions.lessonId, schema.lessons.id))
      .innerJoin(schema.courses, eq(schema.lessons.courseId, schema.courses.id)),
    db.select().from(schema.libraryExams),
    db.select().from(schema.questionAdaptiveMeta),
    db.select({
      questionSource: schema.studentAttemptEvents.questionSource,
      questionId: schema.studentAttemptEvents.questionId,
      isCorrect: schema.studentAttemptEvents.isCorrect,
    }).from(schema.studentAttemptEvents),
  ]);

  const examById = new Map(exams.map((exam) => [exam.id, exam]));
  const bankById = new Map(bankRows.map((row) => [row.id, row]));
  const wrongByKey = new Map<string, number>();
  for (const row of wrongRows) {
    if (row.isCorrect) continue;
    const key = `${row.questionSource}:${row.questionId}`;
    wrongByKey.set(key, (wrongByKey.get(key) ?? 0) + 1);
  }

  const scanned: ScannedQuestion[] = [];
  for (const row of bankRows) {
    const difficultyLevel = clampDifficultyLevel(row.level);
    scanned.push({
      questionSource: "bank", questionId: row.id, questionType: row.questionType,
      promptTex: row.promptTex, options: safeOptions(row.optionsJson),
      answerTex: row.answerTex, explanationTex: row.explanationTex,
      grade: row.grade, lesson: row.lesson, examType: "",
      wrongCount: wrongByKey.get(`bank:${row.id}`) ?? 0,
      needsDistractor: true, needsFormula: true,
      computed: {
        knowledgeCodes: inferKnowledgeCodes({ grade: row.grade, lesson: row.lesson }, validCodes),
        difficultyLevel,
        expectedTimeMs: expectedTimeMsFor(row.questionType, difficultyLevel),
      },
    });
  }
  for (const row of libraryRows) {
    const exam = examById.get(row.examId);
    const linkedBank = row.bankQuestionId ? bankById.get(row.bankQuestionId) : undefined;
    const difficultyLevel = clampDifficultyLevel(row.level);
    const gradeHint = linkedBank?.grade
      ?? (/Lớp\s*(10|11|12)/.exec(exam?.title ?? "")?.[0] ?? "");
    scanned.push({
      questionSource: "library", questionId: row.id, questionType: row.questionType,
      promptTex: row.promptTex, options: safeOptions(row.optionsJson),
      answerTex: row.answerTex, explanationTex: row.explanationTex,
      grade: gradeHint, lesson: linkedBank?.lesson ?? "",
      examType: exam?.examType ?? "",
      wrongCount: wrongByKey.get(`library:${row.id}`) ?? 0,
      needsDistractor: true, needsFormula: true,
      computed: {
        knowledgeCodes: inferKnowledgeCodes({
          grade: linkedBank?.grade ?? gradeHint,
          lesson: linkedBank?.lesson ?? "",
          summaryHint: exam?.lessonSummaryOverride ?? row.notes ?? "",
        }, validCodes),
        difficultyLevel,
        expectedTimeMs: expectedTimeMsFor(row.questionType, difficultyLevel),
      },
    });
  }
  for (const row of lessonRows) {
    const difficultyLevel = 2;
    scanned.push({
      questionSource: "lesson", questionId: row.id, questionType: "multiple_choice",
      promptTex: row.prompt,
      options: [row.optionA, row.optionB, row.optionC, row.optionD],
      answerTex: String.fromCharCode(65 + Math.max(0, Math.min(3, row.correctIndex))),
      explanationTex: row.explanation,
      grade: row.courseGrade, lesson: row.lessonTitle, examType: "",
      wrongCount: wrongByKey.get(`lesson:${row.id}`) ?? 0,
      needsDistractor: true, needsFormula: true,
      computed: {
        knowledgeCodes: inferKnowledgeCodes({
          courseLessonTitle: row.lessonTitle,
          courseLessonSummary: row.lessonSummary,
          courseGrade: row.courseGrade,
          summaryHint: row.topic,
          grade: row.courseGrade,
        }, validCodes),
        difficultyLevel,
        expectedTimeMs: expectedTimeMsFor("multiple_choice", difficultyLevel),
      },
    });
  }

  // Bổ sung kỳ thi cho đề thư viện đang trống exam_type mà tiêu đề rõ.
  let termUpdated = 0;
  for (const exam of exams) {
    if (exam.examType.trim()) continue;
    const term = termFromExamTitle(exam.title);
    if (!term) continue;
    termUpdated += 1;
    if (!dryRun) {
      await db.update(schema.libraryExams)
        .set({ examType: term, updatedAt: new Date() })
        .where(eq(schema.libraryExams.id, exam.id));
    }
  }

  const metaByKey = new Map(existingMeta.map((row) => [`${row.questionSource}:${row.questionId}`, row]));
  let created = 0;
  let updatedByRules = 0;
  const inserts: Array<typeof schema.questionAdaptiveMeta.$inferInsert> = [];
  // Bản ghi meta sau tầng 1 (trong bộ nhớ) để tầng 2 + thống kê còn thiếu.
  const effectiveMeta = new Map<string, MetaRow>();

  for (const question of scanned) {
    const key = `${question.questionSource}:${question.questionId}`;
    const existing = metaByKey.get(key);
    if (!existing) {
      created += 1;
      const values = {
        questionSource: question.questionSource,
        questionId: question.questionId,
        knowledgeCodesJson: JSON.stringify(question.computed.knowledgeCodes),
        difficultyLevel: question.computed.difficultyLevel,
        expectedTimeMs: question.computed.expectedTimeMs,
        distractorReasonsJson: "[]",
        formulaSummaryTex: "",
      };
      inserts.push(values);
      effectiveMeta.set(key, {
        id: 0, irtA: null, irtB: null, irtC: null,
        healthStatus: "ok", healthReason: "", ...values,
      } as MetaRow);
      continue;
    }
    const patch = metaBackfillPatch(existing, question.computed, force);
    if (patch) {
      updatedByRules += 1;
      if (!dryRun) {
        await db.update(schema.questionAdaptiveMeta).set(patch)
          .where(eq(schema.questionAdaptiveMeta.id, existing.id));
      }
      effectiveMeta.set(key, { ...existing, ...patch });
    } else {
      effectiveMeta.set(key, existing);
    }
  }
  if (!dryRun) {
    for (let i = 0; i < inserts.length; i += 500) {
      await db.insert(schema.questionAdaptiveMeta)
        .values(inserts.slice(i, i + 500))
        .onConflictDoNothing();
    }
  }

  // Tầng 2: ưu tiên đề GK2/HK2/V-ACT/ĐGNL, rồi câu hay sai nhiều nhất.
  let aiEnriched = 0;
  if (aiLimit > 0 && options.enrich && !dryRun) {
    const candidates = scanned
      .map((question) => {
        const meta = effectiveMeta.get(`${question.questionSource}:${question.questionId}`)!;
        return {
          ...question,
          needsDistractor: parseWrongDiagnoses(meta.distractorReasonsJson).length === 0,
          needsFormula: !meta.formulaSummaryTex?.trim(),
        };
      })
      .filter((question) => force || question.needsDistractor || question.needsFormula)
      .sort((a, b) => {
        const priorityA = PRIORITY_EXAM_TYPES.has(a.examType.trim().toLocaleUpperCase("vi")) ? 0 : 1;
        const priorityB = PRIORITY_EXAM_TYPES.has(b.examType.trim().toLocaleUpperCase("vi")) ? 0 : 1;
        return priorityA - priorityB || b.wrongCount - a.wrongCount || a.questionId - b.questionId;
      })
      ;
    // Vòng lặp TLN: hàng đợi riêng tối đa 8 câu/lượt chạy để không
    // quét hàng loạt; dạng khác lấp phần còn lại của aiLimit.
    const shortAnswerQueue = selectShortAnswerDiagnosisQueue(candidates, 8);
    const shortAnswerKeys = new Set(shortAnswerQueue.map((c) => `${c.questionSource}:${c.questionId}`));
    const queuedCandidates = candidates
      .filter((c) => c.questionType !== "short_answer" || shortAnswerKeys.has(`${c.questionSource}:${c.questionId}`))
      .slice(0, aiLimit);
    for (const candidate of queuedCandidates) {
      try {
        const enriched = await options.enrich(candidate);
        if (!enriched) continue;
        const key = `${candidate.questionSource}:${candidate.questionId}`;
        const meta = effectiveMeta.get(key)!;
        const patch = aiEnrichPatch(meta, enriched, force);
        if (!patch) continue;
        // Bản ghi vừa tạo ở tầng 1 chưa có id trong bộ nhớ: tra lại theo khóa.
        const [target] = await db.select({ id: schema.questionAdaptiveMeta.id })
          .from(schema.questionAdaptiveMeta)
          .where(and(
            eq(schema.questionAdaptiveMeta.questionSource, candidate.questionSource),
            eq(schema.questionAdaptiveMeta.questionId, candidate.questionId),
          )).limit(1);
        if (!target) continue;
        await db.update(schema.questionAdaptiveMeta).set(patch)
          .where(eq(schema.questionAdaptiveMeta.id, target.id));
        effectiveMeta.set(key, { ...meta, ...patch });
        aiEnriched += 1;
      } catch {
        // Lỗi AI từng câu: giữ nguyên câu đó, tiếp tục lô.
      }
    }
  }

  let remainingWithoutDistractor = 0;
  for (const question of scanned) {
    const meta = effectiveMeta.get(`${question.questionSource}:${question.questionId}`);
    if (!meta || parseWrongDiagnoses(meta.distractorReasonsJson).length === 0) {
      remainingWithoutDistractor += 1;
    }
  }

  return {
    scanned: scanned.length,
    created,
    updatedByRules,
    aiEnriched,
    remainingWithoutDistractor,
    termUpdated,
    dryRun,
  };
}
