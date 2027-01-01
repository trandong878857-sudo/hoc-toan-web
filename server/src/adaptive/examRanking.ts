export type LengthLabel = "Ngắn" | "Vừa" | "Chuẩn" | "Đề cương"; export type DifficultyLabel = "Dễ" | "Trung bình" | "Khá" | "Khó";
export type ExamGroup = "standard" | "outline" | "specialized"; export type TermCode = "GK1" | "HK1" | "GK2" | "HK2"; export interface RankableExam {
  id: number; examType: string; questionCount: number; levels?: Array<number | null | undefined>; bestScore?: number | null; attemptCount?: number; }
export interface ExamRanking { difficulty: number; difficultyLabel: DifficultyLabel; lengthRank: number; lengthLabel: LengthLabel; rankScore: number;
  highLevelRatio: number; group: ExamGroup; statusLabel: "Đã đạt" | "Nên làm lại" | null; }
const clampLevel = (value: number | null | undefined): number => value !== null && value !== undefined && Number.isFinite(value)
    ? Math.min(4, Math.max(1, Math.round(value)))
    : 2; export function examDifficulty(levels: Array<number | null | undefined> = []): number { if (!levels.length) return 2;
  const sum = levels.reduce<number>((acc, level) => acc + clampLevel(level), 0); return Math.round((sum / levels.length) * 1000) / 1000; }
export function lengthRankOf(questionCount: number): { rank: number; label: LengthLabel } { if (questionCount <= 6) return { rank: 1, label: "Ngắn" };
  if (questionCount <= 12) return { rank: 2, label: "Vừa" }; if (questionCount <= 22) return { rank: 3, label: "Chuẩn" }; return { rank: 4, label: "Đề cương" };
}
export function difficultyLabelOf(difficulty: number): DifficultyLabel { if (difficulty < 1.8) return "Dễ"; if (difficulty < 2.6) return "Trung bình";
  if (difficulty < 3.2) return "Khá"; return "Khó"; }
export function isSpecializedExamType(examType: string): boolean { const type = examType.toLocaleLowerCase("vi");
  return type.includes("v-act") || type.includes("vact") || type.includes("đgnl") || type.includes("dgnl") || type.includes("h-sca") || type.includes("hsca")
    || type.includes("chuyên biệt") || type.includes("năng lực"); }
export function examGroupOf(exam: Pick<RankableExam, "examType" | "questionCount">): ExamGroup { if (isSpecializedExamType(exam.examType)) return "specialized";
  if (exam.questionCount > 22) return "outline"; return "standard"; }
export function rankExam(exam: RankableExam): ExamRanking { const levels = exam.levels ?? []; const difficulty = examDifficulty(levels);
  const { rank: lengthRank, label: lengthLabel } = lengthRankOf(exam.questionCount); const highLevelRatio = levels.length
    ? levels.filter((level) => clampLevel(level) >= 3).length / levels.length
    : 0; const bestPercent = exam.bestScore === null || exam.bestScore === undefined ? null : exam.bestScore * 10; return { difficulty,
    difficultyLabel: difficultyLabelOf(difficulty), lengthRank, lengthLabel, rankScore: Math.round((0.8 * difficulty + 0.2 * lengthRank) * 1000) / 1000,
    highLevelRatio: Math.round(highLevelRatio * 1000) / 1000, group: examGroupOf(exam), statusLabel: bestPercent !== null && bestPercent >= 80 ? "Đã đạt"
      : bestPercent !== null && bestPercent < 70 && (exam.attemptCount ?? 0) > 0 ? "Nên làm lại"
        : null, }; }
export function sortExamsByRanking<T extends RankableExam>(exams: T[], options: { lengthFilter?: LengthLabel } = {},): Array<T & { ranking: ExamRanking }> {
  const ranked = exams.map((exam) => ({ ...exam, ranking: rankExam(exam) })); const effective = (item: (typeof ranked)[number]) =>
    (options.lengthFilter ? item.ranking.difficulty : item.ranking.rankScore)
    + (item.ranking.statusLabel === "Đã đạt" ? 0.5 : 0); return ranked.sort((a, b) => (effective(a) - effective(b))
    || (a.ranking.highLevelRatio - b.ranking.highLevelRatio) || (a.questionCount - b.questionCount) || (a.id - b.id)); }
export const TERM_ORDER: Record<TermCode, number> = { GK1: 1, HK1: 2, GK2: 3, HK2: 4 }; export function termOfExamType(examType: string): TermCode | null {
  const type = examType.trim().toLocaleUpperCase("vi"); if (type.startsWith("GK1") || type.includes("GIỮA KỲ I") || type.includes("GIỮA KÌ 1")) return "GK1";
  if (type.startsWith("HK1") || type.startsWith("CK1") || type.includes("CUỐI KỲ I") || type.includes("HỌC KỲ I")) return "HK1";
  if (type.startsWith("GK2") || type.includes("GIỮA KỲ II") || type.includes("GIỮA KÌ 2")) return "GK2";
  if (type.startsWith("HK2") || type.startsWith("CK2") || type.includes("CUỐI KỲ II") || type.includes("HỌC KỲ II")) return "HK2"; return null; }
export function currentTermFromMilestones(milestones: Array<{ id: string; end: Date }>, now: Date = new Date(),): TermCode { const ordered = milestones
    .filter((item) => item.id === "gk1" || item.id === "ck1" || item.id === "gk2" || item.id === "ck2")
    .map((item) => ({ term: (item.id === "ck1" ? "HK1" : item.id === "ck2" ? "HK2" : item.id.toLocaleUpperCase()) as TermCode, end: item.end }))
    .sort((a, b) => TERM_ORDER[a.term] - TERM_ORDER[b.term]); for (const item of ordered) if (now <= item.end) return item.term;
  return ordered.length ? ordered[ordered.length - 1]!.term : "GK1"; }
export function filterExamsByTerm<T extends Pick<RankableExam, "examType">>(exams: T[],
  options: { currentTerm: TermCode; includePastTerms?: boolean; explicitTerm?: TermCode | null },): T[] { if (options.includePastTerms) return exams;
  if (options.explicitTerm) { return exams.filter((exam) => termOfExamType(exam.examType) === options.explicitTerm); }
  const floor = TERM_ORDER[options.currentTerm]; return exams.filter((exam) => { const term = termOfExamType(exam.examType);
    return term === null || TERM_ORDER[term] >= floor; }); }
export type ChunkQuestionType = "multiple_choice" | "true_false" | "short_answer" | "essay"; export interface ChunkCandidate { id: number;
  questionType: ChunkQuestionType; level: number; knowledgeCode?: string; lessonCode?: string; }
export interface OutlineChunk<T extends ChunkCandidate> { questions: T[]; requestedSize: number; weightedSize: number; completedCount: number;
  totalCount: number; progress: number; frustratedApplied: boolean; wrongReinserted: number; }
export function suggestedChunkSize(frustrated: boolean, requested: 5 | 10 | 22): 5 | 10 | 22 { return frustrated ? 5 : requested; }
type Slot = { type: ChunkQuestionType; level: number };
function slotsFor(size: 5 | 10 | 22, options: { firstChunk?: boolean; advanced?: boolean; frustrated?: boolean }): Slot[] {
  const tn = (level: number): Slot => ({ type: "multiple_choice", level }); const ds = (level: number): Slot => ({ type: "true_false", level });
  const tln = (level: number): Slot => ({ type: "short_answer", level }); if (size === 5) {
    if (options.frustrated || options.firstChunk) return [tn(1), tn(1), tn(1), tn(2), tn(2)]; return [tn(1), tn(1), tn(2), tn(2), tn(3)]; }
  if (size === 10) { const levels = options.advanced ? [1, 1, 2, 2, 2, 2, 3, 3, 3, 4] : [1, 1, 1, 1, 2, 2, 2, 2, 3, 3];
    return levels.map((level, index) => (index < 6 ? tn(level) : index < 8 ? ds(level) : tln(level))); }
  const tnLevels = [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4]; return [...tnLevels.map(tn), ds(2), ds(2), ds(3), ds(3),
    tln(2), tln(2), tln(3), tln(3), tln(3), tln(4),]; }
export function cutOutlineChunk<T extends ChunkCandidate>(questions: T[], options: { size: 5 | 10 | 22; firstChunk?: boolean; advanced?: boolean;
    frustrated?: boolean; history?: Map<number, boolean>; pEffectiveByCode?: Map<string, number>; },): OutlineChunk<T> {
  const history = options.history ?? new Map<number, boolean>(); const pEff = options.pEffectiveByCode ?? new Map<string, number>();
  const frustrated = Boolean(options.frustrated); const size = suggestedChunkSize(frustrated, options.size); const totalCount = questions.length;
  const completedCount = questions.filter((q) => history.get(q.id) === true).length; const pool = questions.filter((q) => history.get(q.id) !== true);
  const wrongIds = new Set(pool.filter((q) => history.get(q.id) === false).map((q) => q.id)); const codeOf = (q: T) => q.knowledgeCode || q.lessonCode || "";
  const weakness = (q: T) => pEff.get(codeOf(q)) ?? 0.5; const byPriority = (a: T, b: T) => (Number(wrongIds.has(a.id)) - Number(wrongIds.has(b.id)))
    || (weakness(a) - weakness(b)) || (clampLevel(a.level) - clampLevel(b.level)) || (a.id - b.id); const picked: T[] = []; const used = new Set<number>();
  let wrongReinserted = 0; const lessonUse = new Map<string, number>(); const take = (candidates: T[]): boolean => {
    const sorted = [...candidates].sort((a, b) => { const base = byPriority(a, b); if (Math.abs(weakness(a) - weakness(b)) < 0.05) {
        const spread = (lessonUse.get(codeOf(a)) ?? 0) - (lessonUse.get(codeOf(b)) ?? 0); if (spread) return spread; }
      return base; }); for (const candidate of sorted) { if (used.has(candidate.id)) continue; if (wrongIds.has(candidate.id) && wrongReinserted >= 1) continue;
      used.add(candidate.id); picked.push(candidate); if (wrongIds.has(candidate.id)) wrongReinserted += 1;
      lessonUse.set(codeOf(candidate), (lessonUse.get(codeOf(candidate)) ?? 0) + 1); return true; }
    return false; }; const onlyTrueFalse = pool.length > 0 && pool.every((q) => q.questionType === "true_false"); if (size === 5 && onlyTrueFalse) {
    while (picked.length < 3 && take(pool)) {   } } else { for (const slot of slotsFor(size, { ...options, frustrated })) {
      const exact = pool.filter((q) => q.questionType === slot.type && clampLevel(q.level) === slot.level); if (take(exact)) continue;
      const sameType = pool.filter((q) => q.questionType === slot.type)
        .sort((a, b) => Math.abs(clampLevel(a.level) - slot.level) - Math.abs(clampLevel(b.level) - slot.level)); if (take(sameType)) continue;
      if (take(pool.filter((q) => q.questionType === "multiple_choice"))) continue;
      if (size === 5 && take(pool.filter((q) => q.questionType === "short_answer" && clampLevel(q.level) <= 2))) continue;
      take(pool.filter((q) => !(size === 5 && q.questionType === "true_false"))); }
    while (picked.length < size && take(pool)) {   } }
  const weightedSize = onlyTrueFalse && size === 5 ? picked.length * 2 : picked.length; return { questions: picked, requestedSize: size, weightedSize,
    completedCount, totalCount, progress: totalCount ? Math.round((completedCount / totalCount) * 1000) / 1000 : 0,
    frustratedApplied: frustrated && options.size !== 5, wrongReinserted, }; }
