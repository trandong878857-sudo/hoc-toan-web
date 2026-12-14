// Kế hoạch gợi ý hôm nay cho học sinh trong Thư viện đề (thuần,
// không DB): actions.ts nạp đề đã chấm D/L/S (examRanking.ts — công
// thức xếp hạng duy nhất, file này KHÔNG chấm lại), mastery đã trừ
// quên (forgetting.ts), frustration (frustration.ts) và lịch sử nộp
// gần nhất rồi gọi buildStudentRecommendationPlan. Không thêm bảng
// DB. Mở khóa là MỀM: readinessCheck chỉ gợi ý ôn nhanh, không bao
// giờ khóa cứng đề chuẩn/V-ACT; đề cương luôn nhảy cóc được.

import {
  difficultyLabelOf, termOfExamType,
  type DifficultyLabel, type ExamGroup, type ExamRanking,
  type LengthLabel, type TermCode,
} from "./examRanking";
import type { FrustrationAssessment } from "./frustration";

export type DifficultyTier = DifficultyLabel;
const TIER_ORDER: DifficultyTier[] = ["Dễ", "Trung bình", "Khá", "Khó"];
const tierIndex = (tier: DifficultyTier) => TIER_ORDER.indexOf(tier);

/** Tiến độ chặng của một đề cương >22 câu (chunkSize mặc định 5). */
export interface OutlineProgress {
  completedCount: number; // câu đã đúng (lượt gần nhất)
  totalCount: number;
  attemptedCount: number; // câu đã từng làm
  progress: number; // completedCount / totalCount
  chunkSize: number;
  totalChunks: number;
  /** Chặng kế tiếp nên làm (1-based). */
  nextChunkIndex: number;
  /** Chặng cao nhất đã mở theo thứ tự (1-based); nhảy cóc vẫn luôn được. */
  unlockedChunkIndex: number;
  allowJumpToAdvanced: true;
}

export interface ChunkResult {
  attempted: number;
  correct: number;
}

/** Hoàn thành một chặng: đúng ≥60% hoặc làm hết số câu của chặng. */
export function chunkCompletion(input: {
  correctCount: number;
  totalCount: number;
  chunkSize?: number;
}): { percent: number; completed: boolean; unlocksNextChunk: boolean } {
  const total = Math.max(0, Math.floor(input.totalCount) || 0);
  const correct = Math.min(total, Math.max(0, Math.floor(input.correctCount) || 0));
  const chunkSize = Math.max(1, Math.floor(input.chunkSize ?? 5) || 5);
  const percent = total ? Math.round((correct / total) * 1000) / 10 : 0;
  const completed = total > 0 && (correct / chunkSize >= 0.6 || total >= chunkSize);
  return { percent, completed, unlocksNextChunk: completed };
}

/**
 * Mở khóa tuần tự: chặng 1 luôn mở; hoàn thành chặng k (≥60% hoặc
 * làm hết) thì mở k+1. Có chunkResults thì tính chính xác từng
 * chặng; chỉ có số tổng (từ student_attempt_events) thì suy gần
 * đúng theo số câu đã làm/đúng. allowJumpToAdvanced luôn true —
 * học sinh thử chặng nâng cao (mức 3–4) bất cứ lúc nào.
 */
export function buildOutlineProgress(input: {
  totalCount: number;
  completedCount?: number;
  attemptedCount?: number;
  chunkSize?: number;
  chunkResults?: ChunkResult[];
}): OutlineProgress {
  const totalCount = Math.max(0, Math.floor(input.totalCount) || 0);
  const chunkSize = Math.max(1, Math.floor(input.chunkSize ?? 5) || 5);
  const totalChunks = Math.max(1, Math.ceil(totalCount / chunkSize));
  let completedCount = Math.max(0, Math.floor(input.completedCount ?? 0) || 0);
  let attemptedCount = Math.max(0, Math.floor(input.attemptedCount ?? 0) || 0);
  let nextChunkIndex = 1;
  if (input.chunkResults?.length) {
    attemptedCount = input.chunkResults.reduce((sum, item) => sum + Math.max(0, item.attempted), 0);
    completedCount = input.chunkResults.reduce((sum, item) => sum + Math.max(0, item.correct), 0);
    nextChunkIndex = totalChunks;
    for (let index = 0; index < totalChunks; index += 1) {
      const result = input.chunkResults[index];
      if (!result || !chunkCompletion({
        correctCount: result.correct, totalCount: result.attempted, chunkSize,
      }).completed) {
        nextChunkIndex = index + 1;
        break;
      }
      if (index === totalChunks - 1) nextChunkIndex = totalChunks;
    }
  } else if (attemptedCount > 0) {
    const fullChunks = Math.floor(attemptedCount / chunkSize);
    const correctRate = completedCount / attemptedCount;
    // Đã làm hết một số chặng trọn -> chặng kế tiếp đã mở; đang dở
    // chặng mà đúng ≥60% phần đã làm thì cũng mở chặng kế tiếp.
    nextChunkIndex = attemptedCount % chunkSize === 0
      ? Math.min(totalChunks, fullChunks + 1)
      : correctRate >= 0.6
        ? Math.min(totalChunks, fullChunks + 2)
        : Math.min(totalChunks, fullChunks + 1);
  }
  completedCount = Math.min(completedCount, totalCount);
  attemptedCount = Math.min(Math.max(attemptedCount, completedCount), totalCount);
  return {
    completedCount,
    totalCount,
    attemptedCount,
    progress: totalCount ? Math.round((completedCount / totalCount) * 1000) / 1000 : 0,
    chunkSize,
    totalChunks,
    nextChunkIndex,
    unlockedChunkIndex: nextChunkIndex,
    allowJumpToAdvanced: true,
  };
}

/** Đề đã chấm D/L/S ở examRanking, kèm tín hiệu cá nhân của học sinh. */
export interface RecommendableExam {
  id: number;
  title?: string;
  examType: string;
  questionCount: number;
  difficulty?: number;
  difficultyLabel?: DifficultyLabel;
  lengthLabel?: LengthLabel;
  rankScore?: number;
  group?: ExamGroup;
  ranking?: ExamRanking;
  bestScore?: number | null; // thang 10
  attemptCount?: number;
  alreadyPassed?: boolean; // best ≥ 80%
  needsRetry?: boolean; // best < 70% và đã làm
  /** Ưu tiên đầu vào (hợp khối/kỳ thi); đầu ra recommendedForYou = nằm trong 3 thẻ hôm nay. */
  recommendedForYou?: boolean;
  /** pEffective trung bình các chuyên đề của đề; null = chưa có dữ liệu. */
  pEffective?: number | null;
  outlineProgress?: OutlineProgress | null;
}

export interface RecentSubmission {
  examId?: number;
  /** Phần trăm điểm 0–100 của lượt nộp. */
  percent: number;
  difficulty?: number;
  difficultyLabel?: DifficultyLabel;
  submittedAt?: number; // epoch ms, mới nhất thắng
}

export interface ReadinessCheck {
  suggestWarmup: boolean;
  warmupHint: string;
  /** Luôn false: cảnh báo mềm, không khóa cứng bất kỳ đề nào. */
  locked: false;
}

export type RecommendationSlot = "warmup" | "level" | "standard";
export interface RecommendationCard {
  slot: RecommendationSlot;
  kind: "warmup" | "weakness" | "level" | "challenge" | "standard" | "retry" | "specialized";
  title: string;
  reason: string;
  examId: number;
  examTitle: string;
  /** 5/10 = làm theo chặng của đề cương; null = làm cả đề. */
  chunkSize: 5 | 10 | null;
  questionCount: number;
  difficultyLabel: DifficultyLabel;
  lengthLabel: LengthLabel;
  rankScore: number;
  statusLabel: "Đã đạt" | "Nên làm lại" | null;
}

export interface ExamRecommendationAnnotation {
  examId: number;
  alreadyPassed: boolean;
  needsRetry: boolean;
  recommendedForYou: boolean;
  readinessCheck: ReadinessCheck;
  allowJumpToAdvanced: boolean;
  outlineProgress: OutlineProgress | null;
}

export interface StudentRecommendationPlan {
  targetDifficultyTier: DifficultyTier;
  coldStart: boolean;
  frustrated: boolean;
  /** Vừa đạt ≥85% ở đề Dễ/Trung bình -> tier đã nâng một bậc. */
  challengeUp: boolean;
  dailyRecommendations: RecommendationCard[];
  exams: ExamRecommendationAnnotation[];
}

interface NormalizedExam {
  raw: RecommendableExam;
  id: number;
  title: string;
  examType: string;
  questionCount: number;
  difficulty: number;
  difficultyLabel: DifficultyLabel;
  lengthLabel: LengthLabel;
  rankScore: number;
  group: ExamGroup;
  alreadyPassed: boolean;
  needsRetry: boolean;
  recommendedInput: boolean | undefined;
  pEffective: number | null;
  outlineProgress: OutlineProgress | null;
  term: TermCode | null;
}

function normalizeExam(exam: RecommendableExam): NormalizedExam {
  const ranking = exam.ranking;
  const difficulty = exam.difficulty ?? ranking?.difficulty ?? 2;
  const bestPercent = exam.bestScore === null || exam.bestScore === undefined
    ? null : exam.bestScore * 10;
  const group = exam.group ?? ranking?.group
    ?? (exam.questionCount > 22 ? "outline" : "standard");
  return {
    raw: exam,
    id: exam.id,
    title: exam.title ?? "",
    examType: exam.examType,
    questionCount: exam.questionCount,
    difficulty,
    difficultyLabel: exam.difficultyLabel ?? ranking?.difficultyLabel ?? difficultyLabelOf(difficulty),
    lengthLabel: exam.lengthLabel ?? ranking?.lengthLabel
      ?? (exam.questionCount <= 6 ? "Ngắn" : exam.questionCount <= 12 ? "Vừa" : exam.questionCount <= 22 ? "Chuẩn" : "Đề cương"),
    rankScore: exam.rankScore ?? ranking?.rankScore ?? difficulty,
    group,
    alreadyPassed: exam.alreadyPassed ?? (bestPercent !== null && bestPercent >= 80),
    needsRetry: exam.needsRetry
      ?? (bestPercent !== null && bestPercent < 70 && (exam.attemptCount ?? 0) > 0),
    recommendedInput: exam.recommendedForYou,
    pEffective: exam.pEffective ?? null,
    outlineProgress: group === "outline"
      ? exam.outlineProgress ?? buildOutlineProgress({ totalCount: exam.questionCount })
      : null,
    term: termOfExamType(exam.examType),
  };
}

/**
 * Tier đích: chưa có student_skill_mastery (cold-start) = Dễ; có dữ
 * liệu theo pEffective trung bình chuyên đề hiện hành. Vừa đạt
 * ≥85% ở đề Dễ/Trung bình thì nâng một bậc ngay (không hạ tier
 * đang cao hơn).
 */
export function targetDifficultyTierOf(input: {
  hasMasteryData?: boolean;
  averagePEffective?: number | null;
  recentSubmissions?: RecentSubmission[];
}): { tier: DifficultyTier; coldStart: boolean; challengeUp: boolean } {
  const average = input.averagePEffective ?? null;
  const coldStart = !input.hasMasteryData || average === null || !Number.isFinite(average);
  let tier: DifficultyTier = "Dễ";
  if (!coldStart && average !== null) {
    tier = average < 0.45 ? "Dễ" : average < 0.7 ? "Trung bình" : average < 0.85 ? "Khá" : "Khó";
  }
  const recent = [...(input.recentSubmissions ?? [])]
    .sort((a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0))[0];
  let challengeUp = false;
  if (recent && recent.percent >= 85) {
    const label = recent.difficultyLabel
      ?? (recent.difficulty !== undefined ? difficultyLabelOf(recent.difficulty) : null);
    if (label === "Dễ" || label === "Trung bình") {
      const raised = TIER_ORDER[Math.min(TIER_ORDER.length - 1, tierIndex(label) + 1)]!;
      if (tierIndex(raised) > tierIndex(tier)) {
        tier = raised;
        challengeUp = true;
      }
    }
  }
  return { tier, coldStart, challengeUp };
}

/**
 * Cảnh báo mềm trước đề khó: có dữ liệu thì bật khi đề Khá/Khó
 * (D ≥ 2,6) mà pEffective của đề < 0,55 hoặc đang nản; cold-start
 * chỉ bật với đề Khó (D ≥ 3,2). Đề cương luyện theo chặng ngắn nên
 * không cảnh báo. Không bao giờ khóa cứng (locked luôn false).
 */
export function readinessCheckFor(
  exam: RecommendableExam,
  context: { coldStart?: boolean; frustrated?: boolean; pEffective?: number | null } = {},
): ReadinessCheck {
  const normalized = normalizeExam(exam);
  const pEffective = context.pEffective ?? normalized.pEffective;
  let suggestWarmup = false;
  if (normalized.group !== "outline") {
    if (context.coldStart) {
      suggestWarmup = normalized.difficulty >= 3.2;
    } else if (normalized.difficulty >= 2.6) {
      suggestWarmup = Boolean(context.frustrated)
        || (pEffective !== null && pEffective !== undefined && pEffective < 0.55);
    }
  }
  return {
    suggestWarmup,
    warmupHint: suggestWarmup
      ? "Đề này hơi khó so với phần em đang vững. Ôn nhanh 5 câu trước sẽ dễ vào bài hơn — hoặc em vào làm ngay cũng được."
      : "",
    locked: false,
  };
}

// ===== Mặc định xem thư viện: GV/Admin thấy đủ, HS phân trang =====

/** GV/Admin mặc định thấy cả kỳ cũ; HS mặc định ẩn kỳ đã qua. */
export function resolveIncludePastTerms(input: {
  isStudent: boolean;
  includePastTerms?: boolean;
}): boolean {
  return input.includePastTerms ?? !input.isStudent;
}

/** HS mặc định 12 đề/trang; GV/Admin không bị cắt danh sách quản lý. */
export function resolveLibraryPagination(input: {
  isStudent: boolean;
  limit?: number;
  offset?: number;
}): { limit: number | null; offset: number } {
  if (!input.isStudent) return { limit: null, offset: 0 };
  const limit = input.limit === undefined || !Number.isFinite(input.limit)
    ? 12
    : Math.min(1000, Math.max(1, Math.floor(input.limit)));
  const offset = input.offset === undefined || !Number.isFinite(input.offset)
    ? 0
    : Math.max(0, Math.floor(input.offset));
  return { limit, offset };
}

export function paginateExams<T>(
  exams: T[],
  pagination: { limit: number | null; offset: number },
): { page: T[]; totalExams: number; hasMore: boolean } {
  const totalExams = exams.length;
  if (pagination.limit === null) return { page: exams, totalExams, hasMore: false };
  const page = exams.slice(pagination.offset, pagination.offset + pagination.limit);
  return {
    page,
    totalExams,
    hasMore: pagination.offset + page.length < totalExams,
  };
}

// ===== Ba thẻ "Gợi ý hôm nay" =====

const recommendedRank = (exam: NormalizedExam) =>
  exam.recommendedInput === true ? 0 : exam.recommendedInput === false ? 2 : 1;
const byRankScore = (a: NormalizedExam, b: NormalizedExam) =>
  (recommendedRank(a) - recommendedRank(b))
  || (a.rankScore - b.rankScore)
  || (a.questionCount - b.questionCount)
  || (a.id - b.id);

export function buildStudentRecommendationPlan(input: {
  exams: RecommendableExam[];
  currentTerm?: TermCode;
  /** Mục tiêu kỳ thi của em, vd "vact" / "dgnl" (rỗng = không ưu tiên đề chuyên biệt). */
  examGoal?: string | null;
  mastery?: {
    hasData?: boolean;
    averagePEffective?: number | null;
    weakestPEffective?: number | null;
  } | null;
  /** pEffective trung bình (đường tắt thay cho mastery.averagePEffective). */
  pEffective?: number | null;
  frustration?: boolean | FrustrationAssessment;
  recentSubmissions?: RecentSubmission[];
}): StudentRecommendationPlan {
  const exams = input.exams.map(normalizeExam);
  const frustrated = typeof input.frustration === "boolean"
    ? input.frustration
    : Boolean(input.frustration?.frustrated);
  const averagePEffective = input.mastery?.averagePEffective ?? input.pEffective ?? null;
  const { tier, coldStart, challengeUp } = targetDifficultyTierOf({
    hasMasteryData: input.mastery?.hasData ?? (averagePEffective !== null),
    averagePEffective,
    recentSubmissions: input.recentSubmissions,
  });
  const used = new Set<number>();
  const cards: RecommendationCard[] = [];
  const pushCard = (
    slot: RecommendationSlot,
    kind: RecommendationCard["kind"],
    title: string,
    reason: string,
    exam: NormalizedExam | undefined,
    chunkSize: 5 | 10 | null,
  ) => {
    if (!exam || used.has(exam.id) || cards.length >= 3) return;
    used.add(exam.id);
    cards.push({
      slot, kind, title, reason,
      examId: exam.id,
      examTitle: exam.title,
      chunkSize,
      questionCount: chunkSize ?? exam.questionCount,
      difficultyLabel: exam.difficultyLabel,
      lengthLabel: exam.lengthLabel,
      rankScore: exam.rankScore,
      statusLabel: exam.alreadyPassed ? "Đã đạt" : exam.needsRetry ? "Nên làm lại" : null,
    });
  };
  const fresh = exams.filter((exam) => !exam.alreadyPassed);

  // Thẻ 1 — Khởi động / Ôn điểm yếu, 5 câu.
  if (frustrated) {
    // Hạ nhiệt: chặng Ngắn 5 câu trắc nghiệm mức 1–2 (D < 1,8),
    // ưu tiên chặng đề cương (cutOutlineChunk cắt đúng dạng đó),
    // không khóa đề khác.
    const pool = fresh.filter((exam) => exam.difficulty < 1.8
      && (exam.group === "outline" || exam.lengthLabel === "Ngắn"));
    const pick = [...pool].sort((a, b) =>
      (Number(b.group === "outline") - Number(a.group === "outline")) || byRankScore(a, b))[0]
      ?? [...exams.filter((exam) => exam.difficulty < 1.8)].sort(byRankScore)[0];
    pushCard("warmup", "warmup", "Khởi động nhẹ nhàng",
      "Mình làm 5 câu dễ trước để lấy lại đà nhé.",
      pick, pick?.group === "outline" ? 5 : null);
  } else {
    const inProgress = fresh.filter((exam) => exam.group === "outline"
      && (exam.outlineProgress?.attemptedCount ?? 0) > 0
      && (exam.outlineProgress?.progress ?? 0) < 1)
      .sort((a, b) => (b.outlineProgress!.progress - a.outlineProgress!.progress) || byRankScore(a, b));
    if (inProgress.length) {
      const pick = inProgress[0]!;
      pushCard("warmup", "weakness", "Ôn điểm yếu",
        `Làm tiếp chặng ${pick.outlineProgress!.nextChunkIndex} của đề cương em đang luyện dở.`,
        pick, 5);
    } else {
      // Chặng 5 từ chuyên đề yếu nhất / sắp quên (pEffective thấp
      // nhất); chưa có dữ liệu thì lấy đề ngắn dễ nhất.
      const pool = fresh.filter((exam) => exam.group === "outline" || exam.lengthLabel === "Ngắn");
      const pick = [...pool].sort((a, b) =>
        ((a.pEffective ?? 0.5) - (b.pEffective ?? 0.5)) || byRankScore(a, b))[0];
      pushCard("warmup", "weakness", "Ôn điểm yếu",
        pick?.pEffective !== null && pick?.pEffective !== undefined
          ? "5 câu ở phần em đang yếu nhất, ôn trước cho chắc."
          : "5 câu ngắn để khởi động hôm nay.",
        pick, pick?.group === "outline" ? 5 : null);
    }
  }

  // Thẻ 2 — Đúng trình độ / Vượt cấp, 7–12 câu, ưu tiên Vừa 10:
  // chưa đạt ≥80%, khớp tier đích, S nhỏ nhất; hết Vừa thì chặng 10
  // đề cương, rồi Ngắn; không có đúng tier thì lấy tier gần nhất.
  {
    const tierDistance = (exam: NormalizedExam) =>
      Math.abs(tierIndex(exam.difficultyLabel) - tierIndex(tier));
    const standard = fresh.filter((exam) => exam.group === "standard" && !used.has(exam.id));
    const outlines = fresh.filter((exam) => exam.group === "outline" && !used.has(exam.id));
    const pickFrom = (pool: NormalizedExam[]) => [...pool].sort((a, b) =>
      (tierDistance(a) - tierDistance(b)) || byRankScore(a, b))[0];
    const vua = pickFrom(standard.filter((exam) => exam.lengthLabel === "Vừa"
      && tierDistance(exam) === 0))
      ?? pickFrom(standard.filter((exam) => exam.lengthLabel === "Vừa"));
    if (vua) {
      pushCard("level", challengeUp ? "challenge" : "level",
        challengeUp ? "Thử vượt cấp" : "Đúng trình độ của em",
        challengeUp
          ? "Em vừa làm rất tốt — thử đề khó hơn một bậc nhé."
          : "Đề vừa sức với em lúc này, làm trọn một lượt nhé.",
        vua, null);
    } else {
      const chunkPick = pickFrom(outlines.filter((exam) => tierDistance(exam) === 0))
        ?? pickFrom(outlines);
      if (chunkPick) {
        pushCard("level", challengeUp ? "challenge" : "level",
          challengeUp ? "Thử vượt cấp" : "Đúng trình độ của em",
          "Một chặng 10 câu vừa sức với em lúc này.",
          chunkPick, 10);
      } else {
        const ngan = pickFrom(standard.filter((exam) => exam.lengthLabel === "Ngắn"));
        pushCard("level", challengeUp ? "challenge" : "level",
          challengeUp ? "Thử vượt cấp" : "Đúng trình độ của em",
          "Đề ngắn vừa sức với em lúc này.",
          ngan, null);
      }
    }
  }

  // Thẻ 3 — Chuẩn / Làm lại ≤22 câu: có đề Nên làm lại kỳ hiện tại
  // thì ưu tiên; mục tiêu V-ACT/ĐGNL thì đề chuyên biệt; còn lại đề
  // Chuẩn 13–22 khớp kỳ hiện tại, độ khó sát tier đích.
  {
    const termRank = (exam: NormalizedExam) =>
      input.currentTerm && exam.term === input.currentTerm ? 0
        : exam.term === null ? 1 : 2;
    const tierDistance = (exam: NormalizedExam) =>
      Math.abs(tierIndex(exam.difficultyLabel) - tierIndex(tier));
    const retry = exams.filter((exam) => exam.needsRetry && !used.has(exam.id))
      .sort((a, b) => (termRank(a) - termRank(b)) || byRankScore(a, b))[0];
    const goal = (input.examGoal ?? "").toLocaleLowerCase("vi");
    const wantsSpecialized = goal.includes("vact") || goal.includes("v-act")
      || goal.includes("dgnl") || goal.includes("đgnl");
    if (retry && (!input.currentTerm || retry.term === input.currentTerm || retry.term === null)) {
      pushCard("standard", "retry", "Làm lại để chắc hơn",
        "Đề này lần trước chưa đạt — làm lại để xem mình tiến bộ thế nào nhé. (Nên làm lại)",
        retry, retry.group === "outline" ? 10 : null);
    } else if (wantsSpecialized) {
      const specialized = fresh.filter((exam) => exam.group === "specialized" && !used.has(exam.id))
        .sort((a, b) => (tierDistance(a) - tierDistance(b)) || byRankScore(a, b))[0];
      if (specialized) {
        pushCard("standard", "specialized", "Đề chuẩn bị kỳ thi của em",
          "Đề đúng dạng kỳ thi em đang hướng tới.",
          specialized, null);
      }
    }
    if (cards.length < 3) {
      const standard = fresh.filter((exam) => exam.group === "standard"
        && exam.lengthLabel === "Chuẩn" && !used.has(exam.id))
        .sort((a, b) => (termRank(a) - termRank(b))
          || (tierDistance(a) - tierDistance(b)) || byRankScore(a, b))[0]
        ?? fresh.filter((exam) => exam.group === "standard" && !used.has(exam.id))
          .sort((a, b) => (termRank(a) - termRank(b))
            || (tierDistance(a) - tierDistance(b)) || byRankScore(a, b))[0]
        ?? fresh.filter((exam) => exam.group === "specialized" && !used.has(exam.id))
          .sort(byRankScore)[0];
      pushCard("standard", "standard", "Đề chuẩn hôm nay",
        "Một đề chuẩn để em luyện như thi thật.",
        standard, null);
    }
  }

  const cardExamIds = new Set(cards.map((card) => card.examId));
  return {
    targetDifficultyTier: tier,
    coldStart,
    frustrated,
    challengeUp,
    dailyRecommendations: cards,
    exams: exams.map((exam) => ({
      examId: exam.id,
      alreadyPassed: exam.alreadyPassed,
      needsRetry: exam.needsRetry,
      recommendedForYou: cardExamIds.has(exam.id),
      readinessCheck: readinessCheckFor(exam.raw, {
        coldStart, frustrated, pEffective: exam.pEffective,
      }),
      allowJumpToAdvanced: exam.group === "outline",
      outlineProgress: exam.outlineProgress,
    })),
  };
}
