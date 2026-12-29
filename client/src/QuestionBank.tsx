import { Fragment, useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64, runActionWithTimeout } from "./standalone/client-shim";
import { useVirtualWindow } from "./useVirtualWindow";
import { api, type ApiResponse } from "./api";
import { CasioOpenButton } from "./CasioDrawer";
import { closeHistoryDetail, pushHistoryDetail, readHistoryDetail } from "./historyState";
import { MathText } from "./MathText";
import { ShareFrameButton } from "./ShareFrameButton";
import { SharedStemBlock, stemGroupStarts } from "./SharedStem";
import { TexEditor } from "./TexEditor";
import { renderTikzFiguresPng } from "./tikzjax";
import { MAX_VIDEO_BYTES, uploadVideoFile, VIDEO_FORMAT_MESSAGE, VIDEO_TOO_BIG_MESSAGE } from "./videoUpload";
import { BASIC_CLASS_PRESETS, ClassSelect, mergeClassOptions, OTHER_CLASS_VALUE } from "./ClassSelect";
import { formatActionError, toast } from "./Toast";
import { BundleShareModal, ExamShareCodePanel, ExamShareLinksPanel, fmtShareScore, type BundleShareItem } from "./ExamSharePanels";
import { lessonsForExamPeriod, nextMilestone, type GradeCode } from "./schoolYear";
import { ExamLibrary } from "./ExamLibrary";
import { AdaptiveWrongHelp } from "./AdaptiveWrongHelp"; // Đợt 2 (05/12): tab "Thư viện đề" gộp vào mục Ngân hàng — ExamLibrary ở file riêng nên không tạo vòng import tròn (panel chia sẻ đã tách sang ./ExamSharePanels)
import { SolutionStepTutor, VideoStepTutorTrigger } from "./SolutionStepTutor";
import { StudentFeedbackButton } from "./StudentFeedbackModal";
import {
  CasioSkillReferenceStrip,
  CasioSkillsManagerPanel,
  CasioTwinVideoCard,
  useCasioSkillsCatalog,
  type CasioSkillPrefillQuestion,
} from "./CasioSkillReferenceCard";
import { formatTierBadge, getChapterPresetsForGrade } from "./tierBadge";

type BankData = ApiResponse<typeof api, "listQuestionBank">;
type BankQuestion = BankData["questions"][number];
type QuestionType = BankQuestion["questionType"];
type QuestionStatus = BankQuestion["status"];
type Matrix = BankData["matrices"][number];
type MatrixRow = Omit<Matrix["rows"][number], "id">;
type BankLesson = BankData["lessons"][number];
type ImportDraft = ApiResponse<typeof api, "analyzeQuestionSource">["drafts"][number];
type SolutionVideo = ApiResponse<typeof api, "listSolutionVideos">["videos"][number];

type DraftReview = { draft: ImportDraft; grade: string; lesson: string; source: string };

// ===== Field mới theo hợp đồng với server (đang triển khai song song) =====
// Đọc phòng thủ qua cast để client vẫn biên dịch khi server chưa xong:
// field chưa có thì undefined và giao diện dùng giá trị mặc định bên dưới.
type Visibility = "public" | "public_free" | "enrolled" | "private";
type VideoVisibility = "public" | "private";
type ConsistencyIssue = { id: number; detail: string };
type BankQuestionExt = BankQuestion & {
  visibility?: Visibility;
  casioSkillCodes?: string[];
  consistencyIssue?: string | null;
  attempts?: number;
  correctRate?: number | null;
  difficultyFlag?: "too_easy" | "too_hard" | null;
  hasSolutionVideo?: boolean;
  solutionVideoId?: number | null;
  solutionVideoTitle?: string | null;
  solutionVideoUrl?: string | null;
};
type SolutionVideoExt = SolutionVideo & { visibility?: VideoVisibility; bankQuestionId?: number | null };
type LessonStat = { lessonId: number; publicQuestions: number; enrolledQuestions?: number; privateQuestions: number; publicVideos: number; privateVideos: number };
type BankDataExt = BankData & { lessonStats?: LessonStat[] };
const questionExt = (question: BankQuestion): BankQuestionExt => question as BankQuestionExt;
const videoExt = (video: SolutionVideo): SolutionVideoExt => video as SolutionVideoExt;
// Nháp = chưa hoàn thiện, KHÔNG phải riêng tư: câu Nháp chỉ hiện nhãn
// "Nháp"; duyệt xong Hoàn thiện mới hiện/chọn Công khai / Miễn phí / Học viên khóa học / Riêng tư.
const visibilityLabel = (visibility?: Visibility | VideoVisibility) =>
  visibility === "private"
    ? "🔒 Riêng tư"
    : visibility === "enrolled"
      ? "🎓 Học viên khóa học"
      : visibility === "public_free"
        ? "🌐 Công khai miễn phí"
        : "🌐 Công khai";
// Gửi kèm field mới mà type action phía server chưa kịp có: cast để biên
// dịch được cả trước và sau khi server xong (Zod lược field chưa biết).
const withExtraFields = <T extends object>(args: T, extra: Record<string, unknown>): T => ({ ...args, ...extra }) as T;
const consistencyIssuesOf = (result: unknown): ConsistencyIssue[] => {
  if (!result || typeof result !== "object") return [];
  const issues = (result as { consistencyIssues?: unknown }).consistencyIssues;
  if (!Array.isArray(issues)) return [];
  return issues.filter((item): item is ConsistencyIssue => Boolean(item) && typeof item === "object" && typeof (item as { id?: unknown }).id === "number" && typeof (item as { detail?: unknown }).detail === "string");
};
// ===== Thao tác số lượng lớn kiểu Gmail (contract với server) =====
// api.bulkUpdateBankQuestions({ action, ids? , filter? }) -> { changed,
// skipped, total }. Gửi ids khi chọn từng câu; gửi filter khi chọn tất cả
// kết quả lọc (kể cả câu chưa tải). public/private chỉ áp câu Hoàn thiện,
// câu Nháp bị skipped. Cast qua unknown vì action phía server đang làm
// song song — khi server có type thật, bỏ cast này đi là xong.
type BulkAction = "approve" | "public" | "private" | "delete" | "set_level" | "assign_casio_skills" | "remove_casio_skills";
type BulkFilter = { search?: string; questionType?: QuestionType; level?: number; grade?: string; lesson?: string; status?: QuestionStatus; visibility?: Visibility; sourceTag?: "tu-hoc-sinh-hoi"; hasSolutionVideo?: "all" | "with" | "without" };
type BulkResult = { changed: number; skipped: number; total: number };
type BankViewMode = "table" | "tree";
type BankSortBy = "newest" | "draft_first" | "grade_lesson" | "level";
type BankTablePageData = {
  questions: BankQuestion[];
  total: number;
  page: number;
  pageSize: 30 | 50;
  sortBy: BankSortBy;
  isLoading: boolean;
  isFetching: boolean;
  error?: string;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: 30 | 50) => void;
  onSortChange: (nextSort: BankSortBy) => void;
};
const bulkUpdateBankQuestions = (args: { action: BulkAction; targetLevel?: number; casioSkillCodes?: string[]; ids?: number[]; filter?: BulkFilter }): Promise<BulkResult> =>
  (api as unknown as { bulkUpdateBankQuestions: (a: typeof args) => Promise<BulkResult> }).bulkUpdateBankQuestions(args);
const shortGradeLabel = (grade: string): string => {
  const m = grade.match(/\b(10|11|12)\b/);
  return m ? `K${m[1]}` : grade;
};
const questionHasMedia = (q: BankQuestion): boolean =>
  /!\[[^\]]*\]\(|\\includegraphics|@@TIKZ@@|\\begin\{tikzpicture\}|<img\b/i.test(
    `${q.sharedStemTex ?? ""} ${q.promptTex} ${q.options.join(" ")}`,
  );
const questionIsStudentAsked = (q: BankQuestion): boolean =>
  q.tags.toLocaleLowerCase("vi").includes("tu-hoc-sinh-hoi");
// Lựa chọn đang giữ ở QuestionLibrary, truyền xuống từng danh sách (cây bài
// học / kết quả lọc). scopeKey phân biệt danh sách: chọn-tất-cả-theo-lọc của
// bài này không làm các bài khác hiện đã chọn.
type BulkSelection = {
  isSelected: (id: number, scopeKey: string) => boolean;
  toggle: (question: BankQuestion, shown: BankQuestion[], scopeKey: string) => void;
  selectShown: (shown: BankQuestion[], select: boolean, scopeKey: string) => void;
  selectAllFilter: (filter: BulkFilter, count: number | null, label: string, scopeKey: string) => void;
  allFilterScope: string | null;
  registerKnown: (questions: BankQuestion[]) => void;
};
// Hàng "chọn tất cả đang hiện" + dải Gmail "chọn tất cả kết quả lọc" khi đã
// tick hết phần đang hiện mà vẫn còn câu chưa tải.
function BulkSelectRow({ shown, bulk, scopeKey, allFilter, allFilterCount, allFilterLabel }: { shown: BankQuestion[]; bulk: BulkSelection; scopeKey: string; allFilter: BulkFilter | null; allFilterCount: number | null; allFilterLabel: string }) {
  if (!shown.length) return null;
  const otherScope = bulk.allFilterScope !== null && bulk.allFilterScope !== scopeKey;
  const selectedShown = shown.filter((question) => bulk.isSelected(question.id, scopeKey)).length;
  const allShown = selectedShown === shown.length;
  const showBanner = allShown && !bulk.allFilterScope && allFilter !== null && (allFilterCount === null || allFilterCount > shown.length);
  return <div className="bulk-select-wrap">
    <label className="bulk-select-row" title={otherScope ? "Đang chọn tất cả theo bộ lọc ở danh sách khác — bấm Bỏ chọn trên thanh công cụ trước" : undefined}>
      <input type="checkbox" className="bulk-check-input" checked={allShown} disabled={otherScope}
        ref={(el) => { if (el) el.indeterminate = selectedShown > 0 && !allShown; }}
        onChange={(e) => bulk.selectShown(shown, e.target.checked, scopeKey)}
        aria-label={`Chọn tất cả ${shown.length} câu đang hiện`} />
      <span>Chọn tất cả đang hiện ({shown.length} câu){selectedShown && !allShown ? ` · đã chọn ${selectedShown}` : ""}</span>
    </label>
    {showBanner ? <p className="bulk-all-banner">Đã chọn {shown.length} câu đang hiện. <button type="button" className="text-button" onClick={() => bulk.selectAllFilter(allFilter, allFilterCount, allFilterLabel, scopeKey)}>{allFilterCount !== null ? `Chọn tất cả ${allFilterCount} câu ${allFilterLabel}` : `Chọn tất cả câu ${allFilterLabel} (kể cả câu chưa tải)`}</button></p> : null}
  </div>;
}

const shortPrompt = (promptTex: string) => promptTex.replace(/\s+/g, " ").trim().slice(0, 60);

// Danh sách vấn đề máy phát hiện lúc lưu/nhập — CHỈ BÁO, không tự sửa hay
// tự xóa. Mỗi dòng có nút mở đúng câu đó để sửa tay; câu đang sửa thì ghi
// rõ "Đang sửa câu này" để sửa ngay trong form.
function ConsistencyIssuesNotice({ issues, currentId, onOpenQuestion }: { issues: ConsistencyIssue[]; currentId?: number | null; onOpenQuestion?: (id: number) => void }) {
  const [openingId, setOpeningId] = useState<number | null>(null);
  if (!issues.length) return null;
  const openQuestion = async (id: number) => {
    if (id === currentId) return;
    if (!onOpenQuestion) { toast.info(`Câu #${id} cần xem lại`, "Mở câu đó trong Ngân hàng câu hỏi để sửa."); return; }
    setOpeningId(id);
    try { await onOpenQuestion(id); } finally { setOpeningId(null); }
  };
  return <div className="consistency-group" role="alert">
    <h4>Có {issues.length} vấn đề cần xem lại — máy chỉ báo, không tự sửa</h4>
    <ul>{issues.map((item, index) => <li key={`${item.id}-${index}`}><span><b>Câu #{item.id}</b> — {item.detail}</span>{item.id === currentId ? <span className="form-note">Đang sửa câu này</span> : <button type="button" className="text-button" disabled={openingId === item.id} onClick={() => void openQuestion(item.id)}>{openingId === item.id ? "Đang mở…" : "Sửa câu này"}</button>}</li>)}</ul>
  </div>;
}

const typeLabels: Record<QuestionType, string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
};

const OPTION_LETTERS = ["A", "B", "C", "D"];
const STATEMENT_LETTERS = ["a", "b", "c", "d"];

// Thứ tự ưu tiên khi SẮP XẾP danh sách khối/danh mục — không phải danh sách
// lựa chọn. Các lựa chọn thật luôn dựng từ danh mục bài học đã nhập: khối nào
// chưa có bài học nào thì không xuất hiện trong các ô chọn khối lớp.
const GRADE_ORDER = ["Lớp 10", "Lớp 11", "Lớp 12", "Ôn thi tốt nghiệp"];
const gradeRank = (grade: string) => {
  const index = GRADE_ORDER.indexOf(grade);
  return index === -1 ? GRADE_ORDER.length : index;
};
function gradeOptions(lessons: BankLesson[], extra?: string): string[] {
  const values = new Set<string>();
  for (const lesson of lessons) {
    const grade = lesson.grade.trim();
    if (grade) values.add(grade);
  }
  if (extra?.trim()) values.add(extra);
  return [...values].sort((a, b) => gradeRank(a) - gradeRank(b) || a.localeCompare(b, "vi"));
}

// Tên gọi 4 mức độ theo thang của Bộ — hiện kèm số mức ở mọi ô chọn/huy hiệu
// để giáo viên đối chiếu nhanh thay vì chỉ thấy "Mức 1…4" khô khan.
const LEVEL_NAMES: Record<number, string> = { 1: "Nhận biết", 2: "Thông hiểu", 3: "Vận dụng", 4: "Vận dụng cao" };
const levelLabel = (level: number) => `Mức ${level} · ${LEVEL_NAMES[level] ?? ""}`;

// ===== Bảng đặc tả ma trận (theo mẫu Alpha gửi) =====
// Mỗi dòng của bảng là MỘT BÀI HỌC; mỗi ô là số câu của một cặp
// (dạng thức × mức). Bốn dạng thức theo đúng thứ tự bốn phần của đề.
const TYPE_ORDER: QuestionType[] = ["multiple_choice", "true_false", "short_answer", "essay"];
const TYPE_FULL_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Trắc nghiệm 4 phương án",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
};
const LEVEL_SHORT = ["Biết", "Hiểu", "VDT", "VDC"];
const DEFAULT_SECTION_POINTS: Record<QuestionType, number> = { multiple_choice: 3, true_false: 4, short_answer: 3, essay: 0 };
const SECTION_POINTS_PRESETS: { id: string; label: string; points: Record<QuestionType, number> }[] = [
  { id: "tn2025", label: "Chuẩn TN 2025 (3 - 4 - 3 - 0)", points: { multiple_choice: 3, true_false: 4, short_answer: 3, essay: 0 } },
  { id: "mixed73", label: "Kết hợp Tự luận 7-3 (3 - 2 - 2 - 3)", points: { multiple_choice: 3, true_false: 2, short_answer: 2, essay: 3 } },
];

type SchoolPeriodCode = "GK1" | "HK1" | "GK2" | "HK2" | "TX" | "THPT" | "CUSTOM";

function detectCurrentSchoolPeriod(now = new Date()): {
  code: "GK1" | "HK1" | "GK2" | "HK2";
  label: string;
  defaultTitle: string;
  durationMinutes: number;
  schoolYear: string;
} {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const schoolYear = now.getMonth() >= 7 ? `${year} – ${year + 1}` : `${year - 1} – ${year}`;

  // Trong năm học 2026–2027 (Khung Tây Ninh QĐ 14919/QĐ-UBND), bám đúng mốc trong schoolYear.ts.
  const is20262027 = now >= new Date(2026, 7, 1) && now <= new Date(2027, 6, 31);
  if (is20262027) {
    const upcoming = nextMilestone(null, now);
    const mapped: "GK1" | "HK1" | "GK2" | "HK2" =
      upcoming?.id === "gk1" ? "GK1"
      : upcoming?.id === "ck1" ? "HK1"
      : upcoming?.id === "gk2" ? "GK2"
      : "HK2";
    const meta = {
      GK1: { label: "Kiểm tra Giữa học kỳ I", defaultTitle: `Đề kiểm tra Giữa kỳ I — Năm học ${schoolYear}` },
      HK1: { label: "Kiểm tra Cuối học kỳ I", defaultTitle: `Đề kiểm tra Học kỳ I — Năm học ${schoolYear}` },
      GK2: { label: "Kiểm tra Giữa học kỳ II", defaultTitle: `Đề kiểm tra Giữa kỳ II — Năm học ${schoolYear}` },
      HK2: { label: "Kiểm tra Cuối học kỳ II", defaultTitle: `Đề kiểm tra Học kỳ II — Năm học ${schoolYear}` },
    }[mapped];
    return { code: mapped, label: meta.label, defaultTitle: meta.defaultTitle, durationMinutes: 90, schoolYear };
  }

  if (month >= 8 && (month < 11 || (month === 11 && day <= 15))) {
    return {
      code: "GK1",
      label: "Kiểm tra Giữa học kỳ I",
      defaultTitle: `Đề kiểm tra Giữa kỳ I — Năm học ${schoolYear}`,
      durationMinutes: 90,
      schoolYear,
    };
  }
  if ((month === 11 && day >= 16) || month === 12 || month === 1) {
    return {
      code: "HK1",
      label: "Kiểm tra Cuối học kỳ I",
      defaultTitle: `Đề kiểm tra Học kỳ I — Năm học ${schoolYear}`,
      durationMinutes: 90,
      schoolYear,
    };
  }
  if (month === 2 || month === 3) {
    return {
      code: "GK2",
      label: "Kiểm tra Giữa học kỳ II",
      defaultTitle: `Đề kiểm tra Giữa kỳ II — Năm học ${schoolYear}`,
      durationMinutes: 90,
      schoolYear,
    };
  }
  return {
    code: "HK2",
    label: "Kiểm tra Cuối học kỳ II",
    defaultTitle: `Đề kiểm tra Học kỳ II — Năm học ${schoolYear}`,
    durationMinutes: 90,
    schoolYear,
  };
}

function getPeriodOptionList(schoolYear: string): { code: SchoolPeriodCode; label: string; defaultTitle: string; durationMinutes: number }[] {
  return [
    { code: "GK1", label: `Đề kiểm tra Giữa kỳ I — Năm học ${schoolYear}`, defaultTitle: `Đề kiểm tra Giữa kỳ I — Năm học ${schoolYear}`, durationMinutes: 90 },
    { code: "HK1", label: `Đề kiểm tra Học kỳ I — Năm học ${schoolYear}`, defaultTitle: `Đề kiểm tra Học kỳ I — Năm học ${schoolYear}`, durationMinutes: 90 },
    { code: "GK2", label: `Đề kiểm tra Giữa kỳ II — Năm học ${schoolYear}`, defaultTitle: `Đề kiểm tra Giữa kỳ II — Năm học ${schoolYear}`, durationMinutes: 90 },
    { code: "HK2", label: `Đề kiểm tra Học kỳ II — Năm học ${schoolYear}`, defaultTitle: `Đề kiểm tra Học kỳ II — Năm học ${schoolYear}`, durationMinutes: 90 },
    { code: "TX", label: "Kiểm tra thường xuyên (45 phút)", defaultTitle: "Kiểm tra thường xuyên (45 phút)", durationMinutes: 45 },
    { code: "THPT", label: `Đề thi thử Tốt nghiệp THPT — Năm học ${schoolYear}`, defaultTitle: `Đề thi thử Tốt nghiệp THPT — Năm học ${schoolYear}`, durationMinutes: 90 },
    { code: "CUSTOM", label: "Tự đặt tên đề...", defaultTitle: "", durationMinutes: 90 },
  ];
}

function isChuyenDeLesson(lesson: BankLesson): boolean {
  return /chuyên\s*đề/i.test(lesson.chapter ?? "") || /chuyên\s*đề/i.test(lesson.title ?? "");
}

function parseGradeCodeFromBank(grade: string | undefined): GradeCode | null {
  const m = (grade ?? "").match(/\b(10|11|12)\b/);
  return (m?.[1] as GradeCode | undefined) ?? null;
}

function parseLessonNumberFromTitle(title: string): number | null {
  const m = title.match(/(?:^|\b)(?:Bài|B)\s*(\d+)\b/i);
  return m?.[1] ? Number(m[1]) : null;
}

function selectLessonsForPeriod(gradeLessons: BankLesson[], period: SchoolPeriodCode): BankLesson[] {
  const orderedAll = chapterGroups(gradeLessons).flatMap((g) => g.lessons);
  if (orderedAll.length === 0) return [];
  const effective: SchoolPeriodCode = period === "CUSTOM" ? detectCurrentSchoolPeriod().code : period;

  // Tuyệt đối không đưa bài Chuyên đề vào phạm vi ôn / ma trận GK & CK.
  const isTermExam = effective === "GK1" || effective === "HK1" || effective === "GK2" || effective === "HK2";
  const ordered = isTermExam ? orderedAll.filter((item) => !isChuyenDeLesson(item)) : orderedAll;
  const pool = ordered.length > 0 ? ordered : orderedAll;
  const n = pool.length;

  if (isTermExam) {
    const gradeCode = parseGradeCodeFromBank(pool[0]?.grade);
    if (gradeCode) {
      const ppctRefs = lessonsForExamPeriod(gradeCode, effective);
      const targetNumbers = new Set(ppctRefs.map((ref) => ref.lesson));
      const matched = pool.filter((item) => {
        const num = parseLessonNumberFromTitle(item.title);
        return num !== null && targetNumbers.has(num);
      });
      if (matched.length > 0) return matched;
    }
  }

  if (effective === "GK1") {
    return pool.slice(0, Math.max(2, Math.min(n, Math.ceil(n * 0.28))));
  }
  if (effective === "HK1") {
    return pool.slice(0, Math.max(3, Math.min(n, Math.ceil(n * 0.5))));
  }
  if (effective === "GK2") {
    const start = Math.min(n - 1, Math.floor(n * 0.5));
    const end = Math.max(start + 2, Math.min(n, Math.ceil(n * 0.75)));
    return pool.slice(start, end);
  }
  if (effective === "HK2") {
    const start = Math.min(n - 1, Math.floor(n * 0.5));
    return pool.slice(start);
  }
  if (effective === "TX") {
    return pool.slice(0, Math.min(n, 3));
  }
  // THPT: lấy đại diện toàn khối (tối đa 8 bài rải đều nếu danh mục dài)
  if (n <= 8) return pool;
  const picked: BankLesson[] = [];
  for (let i = 0; i < 8; i += 1) {
    const idx = Math.min(n - 1, Math.round((i * (n - 1)) / 7));
    const item = pool[idx];
    if (item && !picked.some((p) => p.id === item.id)) picked.push(item);
  }
  return picked;
}

function buildSuggestedSpecRows(
  gradeLessons: BankLesson[],
  period: SchoolPeriodCode,
  currentPoints: Record<QuestionType, number>,
): SpecRow[] {
  const chosen = selectLessonsForPeriod(gradeLessons, period);
  if (!chosen.length) return [{ lesson: "", counts: emptySpecCounts() }];
  const rows: SpecRow[] = chosen.map((lesson) => ({ lesson: lesson.title, counts: emptySpecCounts() }));
  const distribute = (type: QuestionType, levelPlan: [number, number][]) => {
    let cursor = 0;
    for (const [levelIdx, qty] of levelPlan) {
      for (let k = 0; k < qty; k += 1) {
        const target = rows[cursor % rows.length];
        if (target) target.counts[type][levelIdx] = (target.counts[type][levelIdx] ?? 0) + 1;
        cursor += 1;
      }
    }
  };
  const isShortTest = period === "TX";
  if ((currentPoints.multiple_choice || 0) > 0) {
    distribute("multiple_choice", isShortTest ? [[0, 4], [1, 3], [2, 1]] : [[0, 6], [1, 4], [2, 2]]);
  }
  if ((currentPoints.true_false || 0) > 0) {
    const tfCount = isShortTest || currentPoints.true_false <= 2 ? 2 : 4;
    distribute("true_false", tfCount === 2 ? [[0, 1], [1, 1]] : [[0, 1], [1, 2], [2, 1]]);
  }
  if ((currentPoints.short_answer || 0) > 0) {
    const saCount = isShortTest || currentPoints.short_answer <= 2 ? 4 : 6;
    distribute("short_answer", saCount === 4 ? [[1, 1], [2, 2], [3, 1]] : [[1, 2], [2, 3], [3, 1]]);
  }
  if ((currentPoints.essay || 0) > 0) {
    distribute("essay", isShortTest ? [[2, 1], [3, 1]] : [[2, 2], [3, 1]]);
  }
  return rows;
}

function pulseHighlightElement(el: HTMLElement | null): void {
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.classList.remove("ht-jump-highlight");
  void el.offsetWidth;
  el.classList.add("ht-jump-highlight");
  window.setTimeout(() => {
    el.classList.remove("ht-jump-highlight");
  }, 1550);
}
// Thang điểm toàn đề (mặc định các phần cộng lại đúng 10): dùng làm mốc
// để hiện "đã phân bổ x/10đ — còn yđ chưa gán" thay vì chỉ hiện tổng điểm
// đã gán, khiến giáo viên mới điền xong phần I tưởng đề chỉ có 3đ.
const FULL_MARKS = 10;

type SpecRow = { lesson: string; counts: Record<QuestionType, number[]> };
const emptySpecCounts = (): Record<QuestionType, number[]> => ({ multiple_choice: [0, 0, 0, 0], true_false: [0, 0, 0, 0], short_answer: [0, 0, 0, 0], essay: [0, 0, 0, 0] });

// Số LỆNH HỎI của một ô: câu Đúng/Sai tính theo số ý (1 câu = 4 ý), các
// dạng còn lại 1 câu = 1 lệnh hỏi — đúng quy ước của bảng đặc tả mẫu.
const commandsOf = (type: QuestionType, questions: number) => (type === "true_false" ? questions * 4 : questions);

type SpecCalc = { countsByLevel: number[]; commandsByLevel: number[]; pointsByLevel: number[]; totalCommands: number; totalPoints: number };

// Tính cột Tổng cho một tập dòng: điểm từng mức = tổng qua các dạng của
// (điểm phần × số lệnh của mức / tổng số lệnh của phần trong TOÀN ma trận),
// nên cộng điểm các dòng con luôn khớp điểm của dòng tổng.
function calcSpec(rows: SpecRow[], points: Record<QuestionType, number>, typeTotals: Record<QuestionType, number>): SpecCalc {
  const countsByLevel = [0, 0, 0, 0];
  const commandsByLevel = [0, 0, 0, 0];
  const pointsByLevel = [0, 0, 0, 0];
  for (const row of rows) {
    for (const type of TYPE_ORDER) {
      for (let level = 0; level < 4; level += 1) {
        const count = row.counts[type][level] ?? 0;
        countsByLevel[level] = (countsByLevel[level] ?? 0) + count;
        const commands = commandsOf(type, count);
        commandsByLevel[level] = (commandsByLevel[level] ?? 0) + commands;
        const total = typeTotals[type];
        if (total > 0) pointsByLevel[level] = (pointsByLevel[level] ?? 0) + (points[type] * commands) / total;
      }
    }
  }
  return {
    countsByLevel,
    commandsByLevel,
    pointsByLevel,
    totalCommands: commandsByLevel.reduce((sum, value) => sum + value, 0),
    totalPoints: pointsByLevel.reduce((sum, value) => sum + value, 0),
  };
}

function specTypeTotals(rows: SpecRow[]): Record<QuestionType, number> {
  const totals: Record<QuestionType, number> = { multiple_choice: 0, true_false: 0, short_answer: 0, essay: 0 };
  for (const row of rows) for (const type of TYPE_ORDER) totals[type] += commandsOf(type, row.counts[type].reduce((sum, value) => sum + value, 0));
  return totals;
}

const fmtPoints = (value: number) => (Math.round(value * 100) / 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 });

// Gộp các dòng ma trận phẳng (bài × dạng × mức × số câu) thành các dòng của
// bảng đặc tả (mỗi bài một dòng, 16 ô dạng × mức).
function rowsToSpec(rows: MatrixRow[]): SpecRow[] {
  const byLesson = new Map<string, SpecRow>();
  for (const row of rows) {
    const spec = byLesson.get(row.lesson) ?? { lesson: row.lesson, counts: emptySpecCounts() };
    const cell = spec.counts[row.questionType];
    cell[row.level - 1] = (cell[row.level - 1] ?? 0) + row.quantity;
    byLesson.set(row.lesson, spec);
  }
  return [...byLesson.values()];
}

const PAGE_SIZE = 30;

function lessonNumberOf(title: string): number | null {
  const match = title.match(/^\s*Bài\s+(\d{1,2})\b/);
  return match?.[1] ? Number(match[1]) : null;
}

// Nhóm bài học theo chương: thứ tự chương theo bài đầu tiên thuộc chương đó,
// bài trong chương xếp theo số bài tăng dần (Bài 2 trước Bài 10). Bài chưa
// rõ chương nằm ở nhóm cuối không tiêu đề.
function chapterGroups(lessons: BankLesson[]): { chapter: string; lessons: BankLesson[] }[] {
  const sorted = [...lessons].sort((a, b) => {
    const na = lessonNumberOf(a.title);
    const nb = lessonNumberOf(b.title);
    if (na !== null && nb !== null) return na - nb;
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return a.title.localeCompare(b.title, "vi");
  });
  const groups: { chapter: string; lessons: BankLesson[] }[] = [];
  for (const lesson of sorted) {
    const key = lesson.chapter.trim();
    const existing = groups.find((group) => group.chapter === key);
    if (existing) existing.lessons.push(lesson);
    else groups.push({ chapter: key, lessons: [lesson] });
  }
  const named = groups.filter((group) => group.chapter);
  const unnamed = groups.filter((group) => !group.chapter);
  return [...named, ...unnamed];
}

// Các <option> của ô chọn bài học, nhóm theo chương bằng <optgroup>: tên
// chương là tiêu đề nhóm, các bài của chương nằm liền bên dưới để chọn —
// dùng cho mọi ô chọn bài học trong ngân hàng đề.
function LessonOptions({ lessons }: { lessons: BankLesson[] }) {
  return <>{chapterGroups(lessons).map((group) => group.chapter
    ? <optgroup key={group.chapter} label={group.chapter}>{group.lessons.map((item) => <option key={item.id} value={item.title}>{item.title}</option>)}</optgroup>
    : group.lessons.map((item) => <option key={item.id} value={item.title}>{item.title}</option>))}</>;
}

function pad4(values: string[]): string[] {
  return [0, 1, 2, 3].map((index) => values[index] ?? "");
}

// Đáp án trắc nghiệm lưu bằng chữ cái A–D; dữ liệu cũ có thể là số thứ tự 0–3.
function letterFromAnswer(answerTex: string): string {
  const normalized = answerTex.trim().replace(/^\$|\$$/g, "").toLocaleUpperCase("vi");
  if (normalized.length === 1 && OPTION_LETTERS.includes(normalized)) return normalized;
  if (/^[0-3]$/.test(normalized)) return OPTION_LETTERS[Number(normalized)] ?? "A";
  return "A";
}

function mcCorrectIndex(answerTex: string): number | null {
  const normalized = answerTex.trim().replace(/^\$|\$$/g, "").toLocaleUpperCase("vi");
  if (normalized.length === 1 && OPTION_LETTERS.includes(normalized)) return OPTION_LETTERS.indexOf(normalized);
  if (/^[0-3]$/.test(normalized)) return Number(normalized);
  return null;
}

// Đáp án Đúng/Sai theo từng ý: null = ý đó chưa chọn Đúng/Sai.
function tfPicks(answerTex: string): (boolean | null)[] {
  const compact = answerTex.replace(/[\s,;./-]+/g, "").toLocaleUpperCase("vi");
  if (/^[ĐS]{4}$/.test(compact)) return compact.split("").map((mark) => mark === "Đ");
  return [null, null, null, null];
}

// 4 dòng phương án A, B, C, D — dòng đúng được tick ✓ và tô nền. Khi có
// onPick (màn hình duyệt bản nháp / soạn câu), bấm vào một dòng là tick
// dòng đó làm đáp án đúng.
function McAnswerRows({ options, correctIndex, onPick }: { options: string[]; correctIndex: number | null; onPick?: (letter: string) => void }) {
  return <div className="answer-rows" role={onPick ? "radiogroup" : undefined} aria-label="Bốn phương án A, B, C, D">
    {pad4(options).map((option, index) => {
      const letter = OPTION_LETTERS[index] ?? "A";
      const correct = correctIndex === index;
      const content = <><span className={`answer-letter-badge${correct ? " correct" : ""}`}>{letter}</span><span className="answer-row-text"><MathText>{option || "—"}</MathText></span>{correct ? <span className="answer-tick" aria-label="Đáp án đúng">✓ Đáp án đúng</span> : null}</>;
      return onPick
        ? <button type="button" key={index} className={`answer-row${correct ? " is-correct" : ""}`} role="radio" aria-checked={correct} aria-label={`Tick phương án ${letter} là đáp án đúng`} onClick={() => onPick(letter)}>{content}</button>
        : <div key={index} className={`answer-row${correct ? " is-correct" : ""}`}>{content}</div>;
    })}
  </div>;
}

// 4 dòng ý a, b, c, d — mỗi dòng có nút chọn Đúng / Sai ngay bên cạnh.
// Không có onPick thì nút chỉ hiện trạng thái đáp án (thư viện câu hỏi).
function TfAnswerRows({ options, answerTex, onPick }: { options: string[]; answerTex: string; onPick?: (index: number, value: boolean) => void }) {
  const picks = tfPicks(answerTex);
  return <div className="answer-rows">
    {pad4(options).map((statement, index) => {
      const letter = STATEMENT_LETTERS[index] ?? "";
      const pick = picks[index] ?? null;
      return <div className="answer-row tf-answer-row" key={index}>
        <span className="answer-letter-badge statement">{letter})</span>
        <span className="answer-row-text"><MathText>{statement || "—"}</MathText></span>
        <span className="tf-toggle" role="radiogroup" aria-label={`Ý ${letter} đúng hay sai`}>
          <button type="button" disabled={!onPick} className={pick === true ? "active-true" : ""} aria-pressed={pick === true} aria-label={`Ý ${letter}: Đúng`} onClick={() => onPick?.(index, true)}>Đúng</button>
          <button type="button" disabled={!onPick} className={pick === false ? "active-false" : ""} aria-pressed={pick === false} aria-label={`Ý ${letter}: Sai`} onClick={() => onPick?.(index, false)}>Sai</button>
        </span>
      </div>;
    })}
  </div>;
}

// Đáp án trả lời ngắn hiện trong 4 ô — mỗi ô một ký tự — như phiếu trả lời
// Phần III (trả lời ngắn) của Bộ: đáp số tối đa 4 ký tự kể cả dấu trừ và
// dấu phẩy thập phân. Có onChange thì kèm ô nhập kết quả ngay phía dưới.
const IS_TOUCH_MOBILE_PICKER =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const TEX_INPUT_ACCEPT = IS_TOUCH_MOBILE_PICKER ? undefined : ".tex,.txt";

export function ShortAnswerBoxes({ value, onChange, disabled, ariaLabel }: { value: string; onChange?: (value: string) => void; disabled?: boolean; ariaLabel: string }) {
  const chars = value.replace(/\$/g, "").replace(/\s+/g, "").split("").slice(0, 4);
  // Bấm vào 4 ô cũng mở bàn phím: 4 ô chỉ là hình hiển thị, ô nhập thật
  // nằm phía dưới — học sinh hay bấm thẳng vào ô nên bấm ô phải focus
  // vào ô nhập (báo 05/12: bấm ô không làm gì, thậm chí làm mất focus).
  const inputRef = useRef<HTMLInputElement>(null);
  return <div className="sa-wrap">
    <div className="sa-boxes" role="img" aria-label={`${ariaLabel}: ${value || "chưa có đáp án"}`} onClick={() => inputRef.current?.focus()}>
      {[0, 1, 2, 3].map((index) => <span key={index} className={`sa-cell${chars[index] ? " filled" : ""}`}>{chars[index] ?? ""}</span>)}
    </div>
    {value.replace(/\$/g, "").replace(/\s+/g, "").length > 4 ? <small className="sa-note">Đáp án dài hơn 4 ký tự — 4 ô chỉ hiện 4 ký tự đầu; khi chấm, hệ thống vẫn đối chiếu toàn bộ đáp án đã nhập.</small> : null}
    {onChange ? <input ref={inputRef} className="sa-input" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value.replace(/\./g, ","))} inputMode="decimal" aria-label={ariaLabel} placeholder="Nhập kết quả — tối đa 4 ký tự như phiếu của Bộ, ví dụ 2026 hoặc 2,4" /> : null}
  </div>;
}

type EmbedKind = "youtube" | "vimeo" | "direct";

function embedKindOf(src: string): EmbedKind {
  try {
    const url = new URL(src);
    if (url.hostname === "youtu.be" || url.hostname === "www.youtube.com" || url.hostname === "youtube.com") return "youtube";
    if (url.hostname === "vimeo.com" || url.hostname === "www.vimeo.com") return "vimeo";
  } catch { /* không phải URL hợp lệ thì coi như tệp trực tiếp */ }
  return "direct";
}

function embedUrlOf(src: string): string | null {
  try {
    const url = new URL(src);
    if (url.hostname === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
    } else if (url.hostname === "www.youtube.com" || url.hostname === "youtube.com") {
      const id = url.searchParams.get("v");
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
    } else if (url.hostname === "vimeo.com" || url.hostname === "www.vimeo.com") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

const fmtClock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${minutes}:${String(secs).padStart(2, "0")}`;
};

// Trình phát tùy biến cho video TẢI TRỰC TIẾP (một tệp duy nhất): kéo tua
// mượt, tăng/giảm âm lượng, tốc độ phát, toàn màn hình, chạm để phát/dừng.
// Độ phân giải hiện đúng theo tệp thật (đọc từ metadata của chính tệp) —
// không có nút chọn chất lượng giả vì chỉ có một bản tệp duy nhất.
// Đợt 5.2 (C1 Hotfix): hiện poster đồ họa sạch kèm nhãn loại video & khối lớp trước khi bấm phát
// (tránh ô đen đặc 0:00), chỉ nạp luồng thật khi bấm Play và tự pause mọi video khác đang phát.
let directPlayerSeq = 0;
function DirectVideoPlayer({
  src,
  title,
  onReach80,
  posterBadges,
  durationSec,
  eager = false,
}: {
  src: string;
  title: string;
  onReach80?: () => void;
  posterBadges?: string[];
  durationSec?: number | null;
  eager?: boolean;
}) {
  const playerIdRef = useRef<number>(++directPlayerSeq);
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reached80Ref = useRef(false);
  const [activated, setActivated] = useState(eager);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(() => (durationSec && durationSec > 0 ? durationSec : 0));
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [resolution, setResolution] = useState("");
  const [mediaError, setMediaError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const baseSrc = retryNonce > 0 ? `${src}${src.includes("?") ? "&" : "?"}r=${retryNonce}` : src;
  const effectiveSrc = baseSrc.includes("#") ? baseSrc : `${baseSrc}#t=0.1`;

  useEffect(() => {
    setMediaError(false);
    setDuration(durationSec && durationSec > 0 ? durationSec : 0);
    setCurrent(0);
    setPlaying(false);
    setActivated(eager);
  }, [src, durationSec, eager]);

  // Đảm bảo chỉ có tối đa 1 video phát cùng lúc trên toàn trang
  useEffect(() => {
    const onOtherPlay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id?: number }>).detail;
      if (detail?.id === playerIdRef.current) return;
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        vid.pause();
      }
    };
    window.addEventListener("ht-video-exclusive-play", onOtherPlay);
    return () => window.removeEventListener("ht-video-exclusive-play", onOtherPlay);
  }, []);

  const activateAndPlay = () => {
    setActivated(true);
    window.dispatchEvent(new CustomEvent("ht-video-exclusive-play", { detail: { id: playerIdRef.current } }));
    window.requestAnimationFrame(() => {
      const v = videoRef.current;
      if (v && v.paused) {
        void v.play().catch(() => undefined);
      }
    });
  };

  const toggle = () => {
    if (!activated) {
      activateAndPlay();
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      window.dispatchEvent(new CustomEvent("ht-video-exclusive-play", { detail: { id: playerIdRef.current } }));
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  };
  const onLoaded = () => {
    const video = videoRef.current;
    if (!video) return;
    setMediaError(false);
    if (Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      const quality = video.videoWidth >= 1920 || video.videoHeight >= 1080 ? "Full HD" : video.videoWidth >= 1280 || video.videoHeight >= 720 ? "HD" : "SD";
      setResolution(`${video.videoWidth}×${video.videoHeight} · ${quality}`);
    }
  };
  const seek = (value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = value;
    setCurrent(value);
  };
  const changeVolume = (value: number) => {
    const video = videoRef.current;
    setVolume(value);
    if (video) video.volume = value;
  };
  const changeRate = (value: number) => {
    const video = videoRef.current;
    setRate(value);
    if (video) video.playbackRate = value;
  };
  const goFullscreen = () => {
    const wrap = wrapRef.current;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    if (video && typeof video.requestFullscreen === "function") {
      void video.requestFullscreen().catch(() => {
        if (typeof video.webkitEnterFullscreen === "function") {
          video.webkitEnterFullscreen();
        } else if (wrap && typeof wrap.requestFullscreen === "function") {
          void wrap.requestFullscreen().catch(() => undefined);
        }
      });
    } else if (video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    } else if (wrap && typeof wrap.requestFullscreen === "function") {
      void wrap.requestFullscreen().catch(() => undefined);
    }
  };

  if (!activated) {
    const cleanBadges = (posterBadges ?? []).filter((b) => Boolean(b && b.trim()));
    return (
      <div className="direct-player" ref={wrapRef} data-poster-placeholder="1">
        <button
          type="button"
          className="direct-player-poster"
          aria-label={`Phát video ${title}`}
          onClick={activateAndPlay}
        >
          {cleanBadges.length > 0 ? (
            <span className="direct-player-poster-badges">
              {cleanBadges.slice(0, 3).map((b, i) => (
                <span key={i} className="direct-player-poster-badge">{b}</span>
              ))}
            </span>
          ) : null}
          <span className="direct-player-poster-play" aria-hidden="true">▶</span>
          <span className="direct-player-poster-title">{title}</span>
          <span className="direct-player-poster-cta">
            Bấm để tải &amp; phát video{duration > 0 ? ` · ${fmtClock(duration)}` : ""}
          </span>
        </button>
      </div>
    );
  }

  return <div className="direct-player" ref={wrapRef}>
    <video ref={videoRef} key={effectiveSrc} src={effectiveSrc} preload="metadata" playsInline onClick={toggle} onPlay={() => { window.dispatchEvent(new CustomEvent("ht-video-exclusive-play", { detail: { id: playerIdRef.current } })); setPlaying(true); }} onPause={() => setPlaying(false)} onTimeUpdate={() => { const video = videoRef.current; const now = video?.currentTime ?? 0; setCurrent(now); if (video && Number.isFinite(video.duration) && video.duration > 0 && duration === 0) setDuration(video.duration); if (video && onReach80 && !reached80Ref.current && video.duration > 0 && now / video.duration >= 0.8) { reached80Ref.current = true; onReach80(); } }} onLoadedMetadata={onLoaded} onDurationChange={onLoaded} onCanPlay={onLoaded} onError={() => setMediaError(true)}>Trình duyệt không hỗ trợ video.</video>
    {mediaError ? (
      <div className="video-error-box" role="alert" style={{ margin: "8px auto" }}>
        <b>Không tải được video lúc này</b>
        <span>Kiểm tra kết nối mạng rồi bấm thử tải lại.</span>
        <button type="button" className="secondary" onClick={() => { setMediaError(false); setRetryNonce((n) => n + 1); }}>↻ Tải lại video</button>
      </div>
    ) : null}
    <div className="player-controls">
      <button type="button" className="player-btn" aria-label={playing ? `Tạm dừng video ${title}` : `Phát video ${title}`} onClick={toggle}>{playing ? "❚❚" : "▶"}</button>
      <input type="range" className="player-seek" min={0} max={Math.max(duration, 0)} step={0.1} value={Math.min(current, duration || 0)} onChange={(e) => seek(Number(e.target.value))} aria-label={`Kéo tua video ${title}`} />
      <span className="player-time">{fmtClock(current)} / {fmtClock(duration)}</span>
      <input type="range" className="player-volume" min={0} max={1} step={0.05} value={volume} onChange={(e) => changeVolume(Number(e.target.value))} aria-label={`Âm lượng video ${title}`} />
      <select className="player-rate" value={rate} onChange={(e) => changeRate(Number(e.target.value))} aria-label={`Tốc độ phát video ${title}`}>
        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => <option key={value} value={value}>{value}×</option>)}
      </select>
      {resolution ? <span className="player-res" aria-label={`Độ phân giải của tệp video: ${resolution}`}>{resolution}</span> : null}
      <button type="button" className="player-btn player-fullscreen-btn" aria-label={`Xem toàn màn hình video ${title}`} title="Xem toàn màn hình" onClick={goFullscreen}>⛶ Toàn màn hình</button>
    </div>
  </div>;
}

// Trình phát theo nguồn: YouTube/Vimeo dùng trình nhúng CHÍNH THỨC của nền
// tảng đó (có sẵn chọn chất lượng HD/Full HD, âm lượng, toàn màn hình, phụ
// đề và dịch phụ đề tự động trong menu của trình phát); tệp tải trực tiếp
// dùng trình phát tùy biến ở trên.
// Trình nhúng có theo dõi tiến độ 80%: chỉ dùng ở trang xem video của
// học sinh (có onReach80). YouTube dùng IFrame API chính thức, Vimeo dùng
// Player SDK chính thức để đọc thời lượng/thời điểm hiện tại; SDK không
// tải được thì vẫn phát như trình nhúng thường (không chặn việc xem).
function TrackedEmbedPlayer({ src, title, onReach80 }: { src: string; title: string; onReach80: () => void }) {
  const kind = embedKindOf(src);
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const firedRef = useRef(false);
  const callbackRef = useRef(onReach80);
  callbackRef.current = onReach80;
  const fire = () => { if (!firedRef.current) { firedRef.current = true; callbackRef.current(); } };
  useEffect(() => {
    firedRef.current = false;
    if (kind === "youtube") {
      let player: { getDuration?: () => number; getCurrentTime?: () => number; destroy?: () => void } | null = null;
      let timer: ReturnType<typeof setInterval> | null = null;
      let cancelled = false;
      const videoId = (() => { try { const url = new URL(src); if (url.hostname === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] ?? ""; return url.searchParams.get("v") ?? ""; } catch { return ""; } })();
      if (!videoId) return;
      const create = () => {
        const w = window as unknown as { YT?: { Player: new (el: HTMLElement, opts: Record<string, unknown>) => typeof player } };
        if (cancelled || !containerRef.current || !w.YT?.Player) return;
        containerRef.current.innerHTML = "";
        const holder = document.createElement("div");
        holder.style.width = "100%"; holder.style.height = "100%";
        containerRef.current.appendChild(holder);
        player = new w.YT.Player(holder, {
          videoId,
          playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
          events: { onReady: () => { timer = setInterval(() => { try { const d = player?.getDuration?.() ?? 0; const c = player?.getCurrentTime?.() ?? 0; if (d > 0 && c / d >= 0.8) fire(); } catch { /* player chưa sẵn sàng */ } }, 600); } },
        });
      };
      const w = window as unknown as { YT?: unknown; onYouTubeIframeAPIReady?: () => void };
      if ((w.YT as { Player?: unknown } | undefined)?.Player) create();
      else {
        const prev = w.onYouTubeIframeAPIReady;
        w.onYouTubeIframeAPIReady = () => { prev?.(); create(); };
        if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) { const sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(sc); }
      }
      return () => { cancelled = true; if (timer) clearInterval(timer); try { player?.destroy?.(); } catch { /* bỏ qua */ } };
    }
    if (kind === "vimeo") {
      let cancelled = false;
      let vimeoPlayer: { on: (e: string, cb: (d: { percent: number }) => void) => void; destroy?: () => void } | null = null;
      const attach = () => {
        const w = window as unknown as { Vimeo?: { Player: new (el: HTMLIFrameElement) => typeof vimeoPlayer } };
        if (cancelled || !iframeRef.current || !w.Vimeo?.Player) return;
        vimeoPlayer = new w.Vimeo.Player(iframeRef.current);
        const attached = vimeoPlayer;
        attached?.on("timeupdate", (data) => { if (data.percent >= 0.8) fire(); });
      };
      const w = window as unknown as { Vimeo?: unknown };
      if ((w.Vimeo as { Player?: unknown } | undefined)?.Player) attach();
      else {
        if (!document.querySelector('script[src="https://player.vimeo.com/api/player.js"]')) { const sc = document.createElement("script"); sc.src = "https://player.vimeo.com/api/player.js"; sc.onload = attach; document.head.appendChild(sc); }
        else { const wait = setInterval(() => { if ((window as unknown as { Vimeo?: { Player?: unknown } }).Vimeo?.Player) { clearInterval(wait); attach(); } }, 500); setTimeout(() => clearInterval(wait), 8000); }
      }
      return () => { cancelled = true; try { vimeoPlayer?.destroy?.(); } catch { /* bỏ qua */ } };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, kind]);
  if (kind === "youtube") return <div className="tracked-embed" ref={containerRef} role="group" aria-label={title}><iframe src={embedUrlOf(src) ?? undefined} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen /></div>;
  const embedUrl = embedUrlOf(src);
  if (embedUrl) return <iframe ref={iframeRef} src={embedUrl} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen />;
  return <DirectVideoPlayer src={src} title={title} onReach80={onReach80} />;
}

function EmbedVideoPlayer({
  src,
  title,
  onReach80,
  posterBadges,
  durationSec,
  eager,
}: {
  src: string;
  title: string;
  onReach80?: () => void;
  posterBadges?: string[];
  durationSec?: number | null;
  eager?: boolean;
}) {
  if (onReach80 && embedKindOf(src) !== "direct") return <TrackedEmbedPlayer src={src} title={title} onReach80={onReach80} />;
  const embedUrl = embedUrlOf(src);
  if (embedUrl) return <iframe src={embedUrl} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen />;
  return <DirectVideoPlayer src={src} title={title} onReach80={onReach80} posterBadges={posterBadges} durationSec={durationSec} eager={eager} />;
}

function PlayerSourceNote({ src }: { src: string }) {
  const kind = embedKindOf(src);
  if (kind === "youtube") return <p className="player-note">Video phát qua trình nhúng YouTube: bấm nút ⚙ trong trình phát để chọn chất lượng HD/Full HD, bật phụ đề và chọn dịch phụ đề tự động; nút toàn màn hình nằm ở góc phải trình phát.</p>;
  if (kind === "vimeo") return <p className="player-note">Video phát qua trình nhúng Vimeo: dùng menu trong trình phát để chọn chất lượng HD/Full HD và phụ đề (nếu video có), nút toàn màn hình nằm ở góc phải trình phát.</p>;
  return <p className="player-note">Video tải trực tiếp: kéo thanh tua để lướt nhanh, chỉnh âm lượng và tốc độ phát ở thanh điều khiển; độ phân giải hiện trên thanh là độ phân giải thật của tệp.</p>;
}

type VideoKind = SolutionVideo["kind"];

const videoKindLabels: Record<VideoKind, string> = {
  solution: "Bài giải một bài toán",
  lesson: "Nội dung bài học",
  exam_prep: "Luyện thi tốt nghiệp",
  vact: "Kỳ thi V-ACT",
};

// Phạm vi/chương trình của video — gợi ý gõ nhanh, người dùng gõ tự do được.
const TRACK_SUGGESTIONS = ["Lớp 10", "Lớp 11", "Lớp 12", "Luyện thi tốt nghiệp", "V-ACT"];

function videoPlaceLabel(video: SolutionVideo): string {
  if (video.lessonTitle) return `${video.grade ?? video.track} · ${video.lessonTitle}`;
  return video.track || videoKindLabels[video.kind];
}

function videoGroupKey(video: SolutionVideo): string {
  return video.lessonTitle ? `${video.grade ?? video.track} · ${video.lessonTitle}` : (video.track || "Chưa phân loại");
}

// Khối thông tin hiện ngay dưới video đang phát: thuộc bài học/chương trình
// nào, tóm tắt nội dung và câu hỏi/bài toán mà video nói tới.
function VideoDetail({ video }: { video: SolutionVideo }) {
  return <div className="video-detail">
    <div className="question-badges">
      <span>{videoKindLabels[video.kind]}</span>
      {video.track ? <span>{video.track}</span> : null}
      {video.lessonTitle ? <span>Bài học: {typeof video.lessonTitle === "string" && (video.lessonTitle.includes("$") || video.lessonTitle.includes("\\")) ? <MathText>{video.lessonTitle}</MathText> : video.lessonTitle}</span> : null}
    </div>
    {video.summary ? <div className="video-summary"><b>Tóm tắt</b><p>{typeof video.summary === "string" && (video.summary.includes("$") || video.summary.includes("\\")) ? <MathText>{video.summary}</MathText> : video.summary}</p></div> : null}
    {video.questionTex ? <div className="video-question"><b>{video.kind === "solution" ? "Bài toán trong video" : "Câu hỏi liên quan"}</b><MathText>{video.questionTex}</MathText></div> : null}
  </div>;
}

// W7-1 (R41-062..064 | Yêu cầu A1): Chuẩn hóa hiển thị Vòng kiểm định (audit_count) & Mã tầng (tier_code).
// Quy tắc bắt buộc: >= 2 -> xanh "KT2 · PASS"; === 1 -> vàng "KT1 · HOLD"; null/0 -> trung tính "Chưa kiểm" (KHÔNG mặc định PASS).
type AuditFilterValue = "" | "kt2_pass" | "kt1_hold" | "unaudited";

function formatAuditBadgeW7(auditCount: number | null | undefined): { label: string; tone: "pass" | "hold" | "unaudited" } {
  if (typeof auditCount === "number" && auditCount >= 2) {
    return { label: "KT2 · PASS", tone: "pass" };
  }
  if (auditCount === 1) {
    return { label: "KT1 · HOLD", tone: "hold" };
  }
  return { label: "Chưa kiểm", tone: "unaudited" };
}

function formatTierBadgeW7(
  tierCode: string | null | undefined,
  tierMetaJson?: string | null,
  auditCount?: number | null,
): { code: string | null; label: string } {
  const decoded = formatTierBadge(tierCode, auditCount, tierMetaJson);
  return { code: decoded.code, label: decoded.shortLabel };
}

function TierBadgeChip({
  tierCode,
  auditCount,
  tierMetaJson,
}: {
  tierCode: string | null | undefined;
  auditCount?: number | null;
  tierMetaJson?: string | null;
}) {
  const decoded = formatTierBadge(tierCode, auditCount, tierMetaJson);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!decoded.code) {
    return (
      <span className="bank-tier-pill" title="Chưa phân tầng câu hỏi">
        {decoded.shortLabel}
      </span>
    );
  }

  const tooltipLines = [
    ...decoded.parts.map((p) => `${p.title}: ${p.label}`),
    `Kiểm toán: ${decoded.auditSummary}`,
    `Mã gốc: ${decoded.code}`,
  ].join("\n");

  return (
    <span className="bank-tier-chip-wrap" ref={wrapRef} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`bank-tier-pill has-tier is-interactive${open ? " is-open" : ""}`}
        title={tooltipLines}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tier-chip="true"
        data-tier-raw={decoded.code}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span className="bank-tier-chip-text">{decoded.shortLabel}</span>
        <span className="bank-tier-chip-info" aria-hidden="true">ⓘ</span>
      </button>
      {open ? (
        <div className="bank-tier-popover" role="dialog" aria-label="Giải nghĩa mã phân tầng câu hỏi" data-tier-popover="true">
          <div className="bank-tier-popover-head">
            <b>Giải nghĩa phân tầng câu hỏi</b>
            <button type="button" className="text-button bank-tier-popover-close" aria-label="Đóng chú thích phân tầng" onClick={() => setOpen(false)}>×</button>
          </div>
          <dl className="bank-tier-popover-list">
            {decoded.parts.map((part) => (
              <div key={part.key} className="bank-tier-popover-row">
                <dt>{part.title}</dt>
                <dd>{part.label} <small>({part.raw})</small></dd>
              </div>
            ))}
            <div className="bank-tier-popover-row is-audit">
              <dt>Vòng kiểm toán</dt>
              <dd><span className={`bank-audit-pill tone-${decoded.auditTone}`}>{decoded.auditSummary}</span></dd>
            </div>
          </dl>
          <div className="bank-tier-popover-raw">
            <span>Mã gốc:</span> <code>{decoded.code}</code>
          </div>
        </div>
      ) : null}
    </span>
  );
}

function BankQuestionForm({ initial, draftReview, lessons, onDone, onClose, onOpenQuestion }: { initial?: BankQuestion; draftReview?: DraftReview; lessons: BankLesson[]; onDone: () => void; onClose?: () => void; onOpenQuestion?: (question: BankQuestion) => void }) {
  const queryClient = useQueryClient();
  const draft = draftReview?.draft;
  const [grade, setGrade] = useState(() => initial?.grade ?? draftReview?.grade ?? gradeOptions(lessons)[0] ?? "");
  const [lesson, setLesson] = useState(initial?.lesson ?? draftReview?.lesson ?? "");
  const [questionType, setQuestionType] = useState<QuestionType>(initial?.questionType ?? draft?.questionType ?? "multiple_choice");
  const [level, setLevel] = useState(initial?.level ?? draft?.level ?? 1);
  // Đề chung của nhóm câu (vd "Cho hàm số $y = x^3 + x^2 + mx + 1$.") —
  // rỗng = câu đứng một mình. Bản nháp từ nguồn TeX mang sẵn đề chung
  // khi bộ tách nhận diện được khối "Dựa vào… từ X đến Y".
  const [sharedStemTex, setSharedStemTex] = useState(initial?.sharedStemTex ?? draft?.sharedStemTex ?? "");
  const [promptTex, setPromptTex] = useState(initial?.promptTex ?? draft?.promptTex ?? "");
  const [options, setOptions] = useState<string[]>(pad4(initial?.options ?? draft?.options ?? []));
  const [correctLetter, setCorrectLetter] = useState(letterFromAnswer(initial?.answerTex ?? draft?.answerTex ?? "A"));
  // Ý Đúng/Sai chưa chọn mang giá trị null (không mặc định là Sai): form chặn
  // lưu và nêu rõ ý nào còn thiếu.
  const [tfAnswers, setTfAnswers] = useState<(boolean | null)[]>(() => tfPicks(initial?.answerTex ?? draft?.answerTex ?? ""));
  const [answerTex, setAnswerTex] = useState(initial?.answerTex ?? draft?.answerTex ?? "");
  const [explanationTex, setExplanationTex] = useState(initial?.explanationTex ?? draft?.explanationTex ?? "");
  const [tags, setTags] = useState(initial?.tags ?? "");
  const [status, setStatus] = useState<QuestionStatus>(initial?.status ?? (draftReview ? "draft" : "approved"));
  // Loại công khai / riêng tư — mặc định Công khai; câu riêng tư chỉ dùng
  // nội bộ, không đưa vào đề chia sẻ. Bản nháp từ nguồn TeX mẫu v2 lấy
  // theo chữ C/R trong dòng meta %[...] của câu.
  const [visibility, setVisibility] = useState<Visibility>(initial ? questionExt(initial).visibility ?? "public" : draft?.visibility ?? "public");
  const initialAuditRaw = (initial as { auditCount?: number | null } | undefined)?.auditCount;
  const [auditCountVal, setAuditCountVal] = useState<string>(
    initialAuditRaw === undefined || initialAuditRaw === null ? "" : String(initialAuditRaw),
  );
  const [tierCodeVal, setTierCodeVal] = useState<string>(
    ((initial as { tierCode?: string | null } | undefined)?.tierCode ?? ""),
  );
  const tierMetaVal = (initial as { tierMetaJson?: string | null } | undefined)?.tierMetaJson ?? "";
  const [casioSkillCodes, setCasioSkillCodes] = useState<string[]>(() => (initial ? questionExt(initial).casioSkillCodes ?? [] : []));
  const casioCatalog = useCasioSkillsCatalog();
  const toggleFormCasioSkill = (code: string) => {
    setCasioSkillCodes((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]));
  };
  // Đợt 2/4: Upload / gắn video bài giải trực tiếp (kéo-thả MP4/WebM, dán link hoặc chọn từ Kho video)
  const initialVideoId = initial ? (questionExt(initial).solutionVideoId ?? null) : null;
  const initialVideoTitle = initial ? (questionExt(initial).solutionVideoTitle ?? null) : null;
  const initialVideoUrl = initial ? (questionExt(initial).solutionVideoUrl ?? null) : null;
  type VideoAttachMode = "upload" | "url" | "existing";
  const [videoPanelOpen, setVideoPanelOpen] = useState(false);
  const [videoMode, setVideoMode] = useState<VideoAttachMode>("upload");
  const [videoUnlinkPending, setVideoUnlinkPending] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoLocalPreviewUrl, setVideoLocalPreviewUrl] = useState<string | null>(null);
  const [videoDragging, setVideoDragging] = useState(false);
  const [videoUrlInput, setVideoUrlInput] = useState("");
  const [videoTitleInput, setVideoTitleInput] = useState("");
  const [videoPickId, setVideoPickId] = useState<number>(0);
  const [videoPickSearch, setVideoPickSearch] = useState("");
  const [videoFileError, setVideoFileError] = useState("");
  const [videoUploadPct, setVideoUploadPct] = useState<number | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!videoFile) {
      setVideoLocalPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);
  const existingVideosQuery = useQuery({
    queryKey: ["solution-videos", "picker-in-question-form"],
    queryFn: () => api.listSolutionVideos({}),
    enabled: videoPanelOpen && videoMode === "existing",
    staleTime: 60_000,
  });
  const pickableVideos = useMemo(() => {
    const all = existingVideosQuery.data?.videos ?? [];
    const q = videoPickSearch.trim().toLocaleLowerCase("vi");
    if (!q) return all;
    return all.filter((v) =>
      `${v.title} ${v.track} ${v.lessonTitle ?? ""}`.toLocaleLowerCase("vi").includes(q),
    );
  }, [existingVideosQuery.data?.videos, videoPickSearch]);
  const selectedExistingVideo = useMemo(
    () => (existingVideosQuery.data?.videos ?? []).find((v) => v.id === videoPickId) ?? null,
    [existingVideosQuery.data?.videos, videoPickId],
  );
  const acceptDroppedVideoFile = (picked: File | null) => {
    if (!picked) return;
    if (picked.size > MAX_VIDEO_BYTES) {
      setVideoFile(null);
      setVideoFileError(VIDEO_TOO_BIG_MESSAGE);
      return;
    }
    const nameLower = picked.name.toLowerCase();
    const mimeOk = picked.type === "video/mp4" || picked.type === "video/webm" || (!picked.type && (nameLower.endsWith(".mp4") || nameLower.endsWith(".webm")));
    if (!mimeOk || /\.(mov|qt)$/i.test(picked.name)) {
      setVideoFile(null);
      setVideoFileError(VIDEO_FORMAT_MESSAGE);
      return;
    }
    setVideoFileError("");
    setVideoFile(picked);
    setVideoUnlinkPending(false);
    if (!videoTitleInput.trim()) {
      const cleanName = picked.name.replace(/\.[^.]+$/, "").trim();
      setVideoTitleInput(cleanName.length >= 3 ? cleanName.slice(0, 150) : "");
    }
  };
  const onVideoDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setVideoDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    acceptDroppedVideoFile(dropped);
  };
  const clearDraftVideo = () => {
    setVideoFile(null);
    setVideoUrlInput("");
    setVideoTitleInput("");
    setVideoPickId(0);
    setVideoFileError("");
    if (videoInputRef.current) videoInputRef.current.value = "";
  };
  const hasDraftVideoChange =
    videoUnlinkPending
    || Boolean(videoFile)
    || Boolean(videoUrlInput.trim())
    || videoPickId > 0;
  // Vấn đề máy báo ngay lúc lưu (chỉ báo, không tự sửa): giữ form mở để
  // sửa ngay thay vì đóng như khi lưu sạch.
  const [savedIssues, setSavedIssues] = useState<ConsistencyIssue[] | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [formError, setFormError] = useState("");
  // Thêm bài học NGAY trong form (giáo viên mới chưa có bài nào thì hai ô
  // Khối lớp / Bài học đều khóa — trước đây chỉ còn đường vòng qua thẻ
  // Bài học). Tạo xong thì tự chọn đúng bài mới vào ô Bài học.
  const [showAddLesson, setShowAddLesson] = useState(false);
  const [newLessonGrade, setNewLessonGrade] = useState("");
  const [newLessonChapter, setNewLessonChapter] = useState("");
  const [newLessonTitle, setNewLessonTitle] = useState("");
  const objective = questionType === "multiple_choice" || questionType === "true_false";
  const payloadOptions = objective ? options : [];
  const payloadAnswer = questionType === "multiple_choice" ? correctLetter
    : questionType === "true_false" ? tfAnswers.map((value) => value === null ? "?" : value ? "Đ" : "S").join("")
    : questionType === "short_answer" ? answerTex : "";
  const availableGrades = gradeOptions(lessons, initial?.grade ?? draftReview?.grade);
  const effectiveGrade = availableGrades.includes(grade) ? grade : (availableGrades[0] ?? "");
  const lessonOptions = lessons.filter((item) => item.grade === effectiveGrade);
  // Bản nháp từ nguồn ngoài thường chưa gắn bài học (hệ thống không đối chiếu
  // trúng danh mục) — trước đây ô bài học để trống khiến cả hai nút Lưu/Duyệt
  // bị khóa mờ mà không có lời giải thích, bấm không được. Nay mặc định chọn
  // sẵn bài đầu tiên của khối để nút luôn bấm được; giáo viên đổi lại nếu cần.
  const effectiveLesson = lessonOptions.some((item) => item.title === lesson) ? lesson : (lessonOptions[0]?.title ?? "");
  // Câu ĐÃ có trong ngân hàng (có initial, không phải bản nháp từ nguồn):
  // luồng sửa riêng — nút chính chỉ là "Lưu thay đổi", lưu tại chỗ với đúng
  // trạng thái duyệt hiện tại (không chốt duyệt, không hạ xuống nháp), và
  // KHÔNG hiện hai nút "Lưu bản nháp" / "Duyệt & đưa vào ngân hàng" — hai
  // nút đó chỉ thuộc luồng bản nháp ở Nhập từ nguồn (draftReview).
  const isExisting = Boolean(initial) && !draftReview;
  // Ảnh chụp nội dung lúc mở form để biết người dùng đã sửa gì chưa: bấm
  // Đóng/Hủy khi nội dung khác ảnh này thì hỏi "Bỏ thay đổi chưa lưu?".
  const snapshotOf = (values: { grade: string; lesson: string; questionType: QuestionType; level: number; sharedStemTex: string; promptTex: string; options: string[]; answer: string; explanationTex: string; tags: string; visibility: Visibility; casioSkillCodes: string[] }) => JSON.stringify(values);
  const [initialSnapshot] = useState(() => {
    const baseType = initial?.questionType ?? draft?.questionType ?? "multiple_choice";
    const baseOptions = baseType === "multiple_choice" || baseType === "true_false" ? pad4(initial?.options ?? draft?.options ?? []) : [];
    const baseAnswer = baseType === "multiple_choice" ? letterFromAnswer(initial?.answerTex ?? draft?.answerTex ?? "A")
      : baseType === "true_false" ? tfPicks(initial?.answerTex ?? draft?.answerTex ?? "").map((value) => value === null ? "?" : value ? "Đ" : "S").join("")
      : baseType === "short_answer" ? (initial?.answerTex ?? draft?.answerTex ?? "") : "";
    return snapshotOf({ grade: effectiveGrade, lesson: effectiveLesson, questionType: baseType, level: initial?.level ?? draft?.level ?? 1, sharedStemTex: initial?.sharedStemTex ?? draft?.sharedStemTex ?? "", promptTex: initial?.promptTex ?? draft?.promptTex ?? "", options: baseOptions, answer: baseAnswer, explanationTex: initial?.explanationTex ?? draft?.explanationTex ?? "", tags: initial?.tags ?? "", visibility: initial ? questionExt(initial).visibility ?? "public" : draft?.visibility ?? "public", casioSkillCodes: initial ? questionExt(initial).casioSkillCodes ?? [] : [] });
  });
  const currentSnapshot = snapshotOf({ grade: effectiveGrade, lesson: effectiveLesson, questionType, level, sharedStemTex, promptTex, options: payloadOptions, answer: payloadAnswer, explanationTex, tags, visibility, casioSkillCodes });
  const isDirty = currentSnapshot !== initialSnapshot || hasDraftVideoChange;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const closeForm = onClose ?? onDone;
  const save = useMutation({
    mutationFn: async (chosenStatus: QuestionStatus) => {
      const saved = await api.saveBankQuestion(
        withExtraFields(
          {
            id: initial?.id,
            grade: effectiveGrade,
            lesson: effectiveLesson,
            questionType,
            level,
            promptTex,
            options: payloadOptions,
            answerTex: payloadAnswer,
            explanationTex,
            tags,
            status: isExisting && initial ? initial.status : chosenStatus,
          },
          {
            visibility,
            sharedStemTex,
            casioSkillCodes,
            auditCount: auditCountVal === "" ? null : Number(auditCountVal),
            tierCode: tierCodeVal.trim() || null,
            tierMetaJson: tierMetaVal.trim() || null,
          },
        ),
      );
      const targetQuestionId = saved.id ?? initial?.id ?? null;
      let videoSyncedNote = "";
      if (targetQuestionId !== null) {
        if (videoUnlinkPending && initialVideoId !== null) {
          await api.linkSolutionVideoToQuestion({ questionId: targetQuestionId, videoId: null });
          videoSyncedNote = "Đã gỡ liên kết video bài giải.";
        } else if (videoPanelOpen && videoMode === "existing" && videoPickId > 0) {
          await api.linkSolutionVideoToQuestion({ questionId: targetQuestionId, videoId: videoPickId });
          videoSyncedNote = "Đã gắn video từ Kho video.";
        } else if (videoPanelOpen && videoMode === "upload" && videoFile) {
          setVideoUploadPct(0);
          let videoUploadId: string;
          try {
            videoUploadId = await uploadVideoFile(videoFile, (sent, total) =>
              setVideoUploadPct(Math.round((sent / total) * 100)),
            );
          } finally {
            setVideoUploadPct(null);
          }
          const matchedLesson = lessonOptions.find((item) => item.title === effectiveLesson) ?? null;
          const fallbackTitle = `Bài giải #${targetQuestionId} · ${effectiveLesson || effectiveGrade}`.slice(0, 155);
          const resolvedTitle = videoTitleInput.trim().length >= 3 ? videoTitleInput.trim().slice(0, 160) : fallbackTitle;
          await api.saveSolutionVideo(
            withExtraFields(
              {
                title: resolvedTitle,
                kind: "solution" as const,
                track: effectiveGrade,
                summary: "",
                questionTex: promptTex.slice(0, 1800),
                bankLessonId: matchedLesson?.id ?? null,
                videoUploadId,
              },
              { visibility, bankQuestionId: targetQuestionId },
            ),
          );
          videoSyncedNote = "Đã tải lên & gắn video bài giải.";
        } else if (videoPanelOpen && videoMode === "url" && videoUrlInput.trim()) {
          const matchedLesson = lessonOptions.find((item) => item.title === effectiveLesson) ?? null;
          const fallbackTitle = `Bài giải #${targetQuestionId} · ${effectiveLesson || effectiveGrade}`.slice(0, 155);
          const resolvedTitle = videoTitleInput.trim().length >= 3 ? videoTitleInput.trim().slice(0, 160) : fallbackTitle;
          await api.saveSolutionVideo(
            withExtraFields(
              {
                title: resolvedTitle,
                kind: "solution" as const,
                track: effectiveGrade,
                summary: "",
                questionTex: promptTex.slice(0, 1800),
                bankLessonId: matchedLesson?.id ?? null,
                videoUrl: videoUrlInput.trim(),
              },
              { visibility, bankQuestionId: targetQuestionId },
            ),
          );
          videoSyncedNote = "Đã gắn liên kết video bài giải.";
        }
      }
      return { saved, videoSyncedNote };
    },
    onSuccess: async ({ saved: result, videoSyncedNote }, chosenStatus) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["question-bank"] }),
        queryClient.invalidateQueries({ queryKey: ["solution-videos"] }),
      ]);
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      const issues = consistencyIssuesOf(result);
      if (issues.length) {
        setSavedIssues(issues);
        setSavedId(result.id ?? initial?.id ?? null);
        toast.info(`Đã lưu nhưng có ${issues.length} vấn đề cần xem lại`, "Xem danh sách bên dưới — máy chỉ báo, không tự sửa; sửa ngay trong form này rồi lưu lại.");
        return;
      }
      const extraVideo = videoSyncedNote ? ` ${videoSyncedNote}` : "";
      if (isExisting) toast.success("Đã lưu thay đổi câu hỏi", `Nội dung mới đã hiện ngay trên ngân hàng, trạng thái duyệt giữ nguyên.${extraVideo}`);
      else toast.success(chosenStatus === "draft" ? "Đã lưu câu Nháp" : initial ? "Đã lưu thay đổi câu hỏi" : "Đã thêm câu hỏi vào ngân hàng", `${chosenStatus === "draft" ? "Câu Nháp chưa hoàn thiện nên chưa dùng để sinh đề — duyệt xong Hoàn thiện mới chọn Công khai / Riêng tư." : "Câu Hoàn thiện sẽ được dùng khi sinh đề theo ma trận."}${extraVideo}`);
      onDone();
    },
    onError: (error) => toast.fromError(error, "Không lưu được câu hỏi hoặc video"),
  });
  // Sổ khối cho ô thêm bài học inline: các lớp cơ bản trước, rồi các khối
  // đã có bài trong danh mục (khối tự điền của bài cũ vẫn giữ được).
  const inlineGradeOptions = [...new Set([...BASIC_CLASS_PRESETS, ...gradeOptions(lessons)])];
  const inlineGrade = newLessonGrade || effectiveGrade || inlineGradeOptions[0] || "Lớp 10";
  const addLessonInline = useMutation({
    mutationFn: () => api.saveBankLesson({ grade: inlineGrade.trim(), chapter: newLessonChapter.trim(), title: newLessonTitle.trim() }),
    onSuccess: async () => {
      const addedTitle = newLessonTitle.trim();
      const addedGrade = inlineGrade.trim();
      setNewLessonTitle(""); setNewLessonChapter(""); setShowAddLesson(false);
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      setGrade(addedGrade); setLesson(addedTitle);
      toast.success("Đã thêm bài học", `“${addedTitle}” đã vào danh mục ${addedGrade} và được chọn cho câu hỏi này.`);
    },
    onError: (error) => toast.fromError(error, "Không thêm được bài học"),
  });
  // Đóng/Hủy khi nội dung đã khác lúc mở form thì hỏi trước khi bỏ.
  const requestClose = () => { if (isDirty && !save.isPending) setConfirmDiscard(true); else closeForm(); };
  const validate = (): string => {
    if (!effectiveLesson) return "Khối lớp này chưa có bài học nào trong danh mục — hãy bấm “+ Thêm bài học” ngay trong form này để tạo bài trước.";
    if (promptTex.trim().length < 3) return "Hãy nhập đề bài cho câu hỏi.";
    if (questionType === "multiple_choice" && options.some((item) => !item.trim())) return "Hãy nhập đủ cả 4 phương án A, B, C, D rồi chọn phương án đúng.";
    if (questionType === "true_false") {
      if (options.some((item) => !item.trim())) return "Hãy nhập đủ cả 4 ý a, b, c, d và chọn Đúng/Sai cho từng ý.";
      const missing = tfAnswers.map((value, index) => value === null ? (STATEMENT_LETTERS[index] ?? "") : "").filter(Boolean);
      if (missing.length) return `Chưa chọn Đúng/Sai cho ý ${missing.join(", ")} — hãy chọn Đúng hoặc Sai cho đủ cả 4 ý trước khi lưu.`;
    }
    if (questionType === "short_answer" && !answerTex.trim()) return "Hãy nhập đáp án đúng cho câu trả lời ngắn để hệ thống tự chấm.";
    if (questionType === "essay" && !explanationTex.trim()) return "Hãy nhập Đáp án & Thang điểm chấm cho câu tự luận.";
    if (videoPanelOpen && videoMode === "url" && videoUrlInput.trim() && !/^https?:\/\//i.test(videoUrlInput.trim())) {
      return "Liên kết video bài giải phải bắt đầu bằng https:// (YouTube, Vimeo hoặc link MP4 trực tiếp).";
    }
    return "";
  };
  const submitWith = (chosenStatus: QuestionStatus) => {
    const error = validate();
    if (error) { setFormError(error); toast.error("Chưa thể lưu câu hỏi", error); return; }
    setFormError("");
    setSavedIssues(null);
    save.mutate(chosenStatus);
  };
  const updateOption = (index: number, value: string) => setOptions((current) => current.map((item, i) => i === index ? value : item));
  const setTfAnswer = (index: number, value: boolean) => setTfAnswers((current) => current.map((item, i) => i === index ? value : item));
  const [optionUploading, setOptionUploading] = useState(false);
  const [optionError, setOptionError] = useState("");
  const onOptionPaste = async (event: ClipboardEvent<HTMLInputElement>, index: number) => {
    const files = Array.from(event.clipboardData.items)
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null && file.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    setOptionError("");
    setOptionUploading(true);
    try {
      for (const file of files) {
        if (file.size > 8 * 1024 * 1024) throw new Error("Hình dán vào phương án vượt quá 8 MB.");
        const encoded = await fileToBase64(file);
        const mime = encoded.mimeType;
        if (mime !== "image/png" && mime !== "image/jpeg" && mime !== "image/webp" && mime !== "image/gif") throw new Error("Chỉ nhận hình PNG, JPG, WebP hoặc GIF.");
        const result = await api.uploadBankImage({ imageDataBase64: encoded.dataBase64, imageMimeType: mime, imageFilename: file.name || undefined });
        setOptions((current) => current.map((item, i) => i === index ? `${item}${item && !item.endsWith(" ") ? " " : ""}![Hình ảnh](${result.url})` : item));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không tải được hình lên.";
      setOptionError(message);
      toast.error("Không tải được hình lên", message);
    } finally {
      setOptionUploading(false);
    }
  };
  return <form className="bank-editor" onSubmit={(event) => { event.preventDefault(); submitWith(isExisting && initial ? initial.status : status); }}>
    <header><div><span>{initial ? `Câu #${initial.id}` : draftReview ? `Bản nháp từ ${draftReview.source}` : "Câu hỏi mới"}</span><h2>{draftReview ? "Kiểm tra & phê duyệt" : isExisting ? "Sửa câu hỏi" : "Soạn câu hỏi"}</h2></div><button type="button" className="text-button" onClick={requestClose}>Đóng</button></header>
    {isExisting ? <p className="form-note">Sửa trực tiếp và bấm <b>Lưu thay đổi</b> (giữ nguyên trạng thái duyệt).</p> : null}
    {draftReview ? <div className="draft-notes"><b>Bản nháp từ {draftReview.source}</b><p>Kiểm tra nhanh nội dung, chọn bài học rồi bấm Duyệt.{draft?.notes ? <span className="draft-note-detail">{" "}<MathText>{draft.notes}</MathText></span> : null}</p></div> : null}
    <div className="bank-form-grid">
      <label><span>Khối lớp</span><select value={effectiveGrade} onChange={(e) => { const nextGrade = e.target.value; setGrade(nextGrade); setLesson(lessons.find((item) => item.grade === nextGrade)?.title ?? ""); }} disabled={!availableGrades.length}>{availableGrades.length ? availableGrades.map((item) => <option key={item} value={item}>{item}</option>) : <option value="">Chưa có khối/danh mục nào — hãy thêm bài học trước</option>}</select></label>
      <label><span>Bài học — sổ theo chương <span className="required-mark" aria-hidden="true">*</span></span><select value={effectiveLesson} onChange={(e) => setLesson(e.target.value)} required disabled={!lessonOptions.length}>{lessonOptions.length ? null : <option value="">Chưa có bài học cho khối này</option>}<LessonOptions lessons={lessonOptions} /></select>{effectiveLesson && lessonOptions.find((item) => item.title === effectiveLesson)?.chapter ? <small className="chapter-hint">Thuộc {lessonOptions.find((item) => item.title === effectiveLesson)?.chapter} · {effectiveGrade}</small> : null}</label>
      <label><span>Dạng câu hỏi</span><select value={questionType} onChange={(e) => { const nextType = e.target.value as QuestionType; setQuestionType(nextType); if (nextType === "essay") { setOptions(["", "", "", ""]); setAnswerTex(""); } }}><option value="multiple_choice">Trắc nghiệm 4 phương án</option><option value="true_false">Đúng / Sai (4 ý)</option><option value="short_answer">Trả lời ngắn</option><option value="essay">Tự luận</option></select></label>
      <label><span>Mức độ</span><select value={level} onChange={(e) => setLevel(Number(e.target.value))}>{[1, 2, 3, 4].map((item) => <option key={item} value={item}>{levelLabel(item)}</option>)}</select></label>
      {isExisting ? <label><span>Trạng thái — giữ nguyên khi lưu</span><select value={status} disabled aria-label="Trạng thái của câu hỏi — giữ nguyên khi lưu thay đổi"><option value={status}>{status === "approved" ? "Hoàn thiện — dùng để sinh đề" : "Nháp — chưa hoàn thiện"}</option></select></label> : <label><span>Trạng thái</span><select value={status} onChange={(e) => setStatus(e.target.value as QuestionStatus)} aria-label="Trạng thái của câu hỏi"><option value="approved">Hoàn thiện — dùng để sinh đề</option><option value="draft">Nháp — chưa hoàn thiện</option></select></label>}
      {/* Nháp chưa hoàn thiện nên chưa có Công khai/Riêng tư: khóa ô chọn,
          duyệt xong Hoàn thiện mới chọn được. */}
      <label><span>Phạm vi hiển thị</span><select value={visibility} disabled={(isExisting && initial ? initial.status : status) !== "approved"} onChange={(e) => setVisibility(e.target.value as Visibility)} aria-label="Phạm vi hiển thị câu hỏi"><option value="public">🌐 Công khai</option><option value="public_free">🌐 Công khai miễn phí</option><option value="enrolled">🎓 Học viên khóa học</option><option value="private">🔒 Riêng tư — chỉ mình bạn thấy</option></select>{(isExisting && initial ? initial.status : status) !== "approved" ? <small>Câu đang Nháp — duyệt xong Hoàn thiện mới chọn phạm vi hiển thị được.</small> : null}</label>
      <label>
        <span>Vòng kiểm định (audit_count)</span>
        <select value={auditCountVal} onChange={(e) => setAuditCountVal(e.target.value)} aria-label="Vòng kiểm định câu hỏi">
          <option value="">Chưa kiểm (0 / null)</option>
          <option value="1">KT1 · HOLD (1 vòng)</option>
          <option value="2">KT2 · PASS (2 vòng — đạt chuẩn)</option>
        </select>
      </label>
      <label>
        <span>Mã tầng (tier_code)</span>
        <input
          value={tierCodeVal}
          onChange={(e) => setTierCodeVal(e.target.value)}
          maxLength={120}
          placeholder="VD: G11|ALL_MODES|THPT_85PLUS|L5_DINH_CAO_95|CORE_A (để trống = Chưa phân tầng)"
          aria-label="Mã tầng câu hỏi"
        />
        <small>{formatTierBadgeW7(tierCodeVal, tierMetaVal, auditCountVal === "" ? null : Number(auditCountVal)).label}</small>
      </label>
    </div>
    {showAddLesson ? <div className="lesson-editor inline-lesson-editor">
      <label><span>Khối / danh mục của bài mới</span><select value={inlineGrade} onChange={(e) => setNewLessonGrade(e.target.value)} aria-label="Khối / danh mục cho bài học mới">{inlineGradeOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label><span>Chương (không bắt buộc)</span><input value={newLessonChapter} onChange={(e) => setNewLessonChapter(e.target.value)} maxLength={140} placeholder="Ví dụ: Chương I: Hàm số lượng giác" /></label>
      <label><span>Tên bài học mới <span className="required-mark" aria-hidden="true">*</span></span><input value={newLessonTitle} onChange={(e) => setNewLessonTitle(e.target.value)} required minLength={2} maxLength={140} placeholder="Ví dụ: Bài 3: Hàm số lượng giác" /></label>
      <div><button type="button" className="primary" disabled={addLessonInline.isPending || newLessonTitle.trim().length < 2} onClick={() => addLessonInline.mutate()}>{addLessonInline.isPending ? "Đang thêm…" : "Lưu bài học"}</button><button type="button" className="text-button" onClick={() => { setShowAddLesson(false); setNewLessonTitle(""); setNewLessonChapter(""); }}>Hủy</button></div>
      {addLessonInline.error ? <p className="error">{String(addLessonInline.error)}</p> : null}
    </div> : <button type="button" className="secondary" onClick={() => setShowAddLesson(true)}>+ Thêm bài học</button>}
    <TexEditor label="Đề chung của nhóm câu (TeX) — không bắt buộc" value={sharedStemTex} onChange={setSharedStemTex} rows={3} placeholder={"Chỉ khi câu này thuộc nhóm có đề chung — vd “Cho hàm số $y = x^3 + x^2 + mx + 1$.” nuôi nhiều câu. Để trống nếu câu đứng một mình."} />
    <TexEditor label="Đề bài TeX" value={promptTex} onChange={setPromptTex} required rows={6} placeholder={"Cho hàm số $y=\\sin x$. Tìm... — copy hình rồi dán thẳng (Ctrl+V) vào ô này nếu câu hỏi có hình vẽ"} />
    {questionType === "multiple_choice" ? <fieldset className="bank-options"><legend>Phương án — bấm nút tròn bên trái để chọn đáp án đúng <span className="required-mark" aria-hidden="true">*</span></legend>{options.map((option, index) => { const letter = OPTION_LETTERS[index] ?? "A"; return <div className={`bank-option-row${correctLetter === letter ? " is-correct" : ""}`} key={index}><label className="correct-pick"><input type="radio" name="mc-correct" checked={correctLetter === letter} onChange={() => setCorrectLetter(letter)} aria-label={`Chọn phương án ${letter} là đáp án đúng`} /><span className={correctLetter === letter ? "picked" : ""}>{letter}</span></label><input value={option} onChange={(e) => updateOption(index, e.target.value)} onPaste={(e) => void onOptionPaste(e, index)} aria-label={`Phương án ${letter}`} placeholder={`Nội dung phương án ${letter}…`} /></div>; })}<small>Phương án được đánh dấu tròn là đáp án đúng — khi sinh đề, thứ tự phương án vẫn hoán vị được mà đáp án bám theo đúng phương án này. Phương án cũng dán hình được bằng Ctrl+V.</small>{optionUploading ? <small>Đang tải hình lên…</small> : null}{optionError ? <p className="error">{optionError}</p> : null}</fieldset> : null}
    {questionType === "true_false" ? <fieldset className="bank-options"><legend>4 ý a, b, c, d — chọn Đúng/Sai cho từng ý <span className="required-mark" aria-hidden="true">*</span></legend>{options.map((statement, index) => { const letter = STATEMENT_LETTERS[index] ?? ""; const pick = tfAnswers[index] ?? null; return <div className="tf-row" key={index}><span className="tf-letter">{letter})</span><input value={statement} onChange={(e) => updateOption(index, e.target.value)} onPaste={(e) => void onOptionPaste(e, index)} aria-label={`Ý ${letter}`} placeholder={`Mệnh đề ý ${letter}…`} /><div className={`tf-toggle${pick === null ? " unpicked" : ""}`} role="radiogroup" aria-label={`Ý ${letter} đúng hay sai`}><button type="button" className={pick === true ? "active-true" : ""} aria-pressed={pick === true} onClick={() => setTfAnswer(index, true)}>Đúng</button><button type="button" className={pick === false ? "active-false" : ""} aria-pressed={pick === false} onClick={() => setTfAnswer(index, false)}>Sai</button></div>{pick === null ? <small className="tf-unpicked-note">Chưa chọn Đúng/Sai cho ý này</small> : null}</div>; })}<small>Chấm lũy tiến chuẩn Bộ GD (4 ý/câu): 1 ý đúng = 0,1đ · 2 ý đúng = 0,25đ · 3 ý đúng = 0,5đ · 4 ý đúng = 1,0đ. Ý cũng dán hình được bằng Ctrl+V.</small>{optionUploading ? <small>Đang tải hình lên…</small> : null}{optionError ? <p className="error">{optionError}</p> : null}</fieldset> : null}
    {questionType === "short_answer" ? <><TexEditor label="Đáp án đúng (để tự chấm)" value={answerTex} onChange={setAnswerTex} required rows={2} placeholder="Ví dụ: $x=2$ hoặc 2026 — học sinh nhập khớp đáp án này (không phân biệt khoảng trắng) là đúng" /><div className="sa-preview"><span>Kết quả hiện trong 4 ô như phiếu trả lời ngắn của Bộ:</span><ShortAnswerBoxes value={answerTex} ariaLabel="Đáp án đúng hiện trong 4 ô" /></div></> : null}
    <TexEditor label={questionType === "essay" ? "Đáp án & Thang điểm chấm" : "Lời giải TeX"} required={questionType === "essay"} value={explanationTex} onChange={setExplanationTex} rows={5} placeholder={questionType === "essay" ? "Vd: Tìm đúng q = 3: 0,5đ · Kết luận đúng: 0,5đ" : "Trình bày lời giải chi tiết…"} />
    {questionType === "essay" ? <p className="form-note" style={{ marginTop: -6 }}>Ghi vắn tắt các ý và thang điểm (vd: Tìm đúng q = 3: 0,5đ) để in lời giải và hỗ trợ AI chấm bài.</p> : null}
    <label className="tex-field"><span>Thẻ tìm kiếm</span><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="hàm số, lượng giác, vận dụng" /></label>
    <fieldset className="bank-video-attach-field">
      <legend>
        <span>🎬 Video bài giải cho câu hỏi này</span>
        {initialVideoId !== null && !videoUnlinkPending && !videoPanelOpen ? (
          <span className="bank-video-status-pill has-video">✓ Đã có video giải</span>
        ) : videoUnlinkPending ? (
          <span className="bank-video-status-pill is-pending">Sẽ gỡ khi lưu</span>
        ) : hasDraftVideoChange ? (
          <span className="bank-video-status-pill has-video">Sẽ gắn khi lưu</span>
        ) : (
          <span className="bank-video-status-pill">Chưa có video giải</span>
        )}
      </legend>

      {initialVideoId !== null && !videoUnlinkPending && !videoPanelOpen ? (
        <div className="bank-video-linked-box">
          <div className="bank-video-linked-head">
            <div>
              <strong>{initialVideoTitle || `Video bài giải #${initialVideoId}`}</strong>
              <small>Video đang gắn trực tiếp với câu hỏi này — học sinh sẽ thấy ngay trong phần lời giải.</small>
            </div>
            <div className="bank-video-linked-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => { setVideoPanelOpen(true); setVideoMode("upload"); }}
              >
                🔄 Đổi video khác
              </button>
              <button
                type="button"
                className="text-button muted"
                onClick={() => { setVideoUnlinkPending(true); clearDraftVideo(); setVideoPanelOpen(false); }}
                title="Chỉ gỡ liên kết khỏi câu hỏi này, vẫn giữ nguyên video gốc trong Kho video"
              >
                ✕ Gỡ liên kết
              </button>
            </div>
          </div>
          {initialVideoUrl ? (
            <div className="bank-video-preview-wrap">
              <div className="video-shell">
                <EmbedVideoPlayer src={initialVideoUrl} title={initialVideoTitle || `Video #${initialVideoId}`} />
              </div>
            </div>
          ) : null}
        </div>
      ) : videoUnlinkPending ? (
        <div className="bank-video-unlink-notice">
          <span>Video <b>{initialVideoTitle || `#${initialVideoId}`}</b> sẽ được gỡ liên kết khỏi câu hỏi này khi bấm Lưu (vẫn giữ nguyên trong Kho video).</span>
          <button type="button" className="secondary" onClick={() => setVideoUnlinkPending(false)}>↩ Giữ lại video</button>
        </div>
      ) : !videoPanelOpen && initialVideoId === null ? (
        <div className="bank-video-empty-bar">
          <span>Chưa gắn video bài giải. Bạn có thể kéo thả tệp MP4/WebM, dán link YouTube hoặc chọn video sẵn có ngay tại đây.</span>
          <div className="bank-video-empty-actions">
            <button type="button" className="secondary" onClick={() => { setVideoPanelOpen(true); setVideoMode("upload"); }}>📤 Kéo thả / Chọn tệp</button>
            <button type="button" className="secondary" onClick={() => { setVideoPanelOpen(true); setVideoMode("url"); }}>🔗 Dán link</button>
            <button type="button" className="secondary" onClick={() => { setVideoPanelOpen(true); setVideoMode("existing"); }}>📚 Chọn từ Kho video</button>
          </div>
        </div>
      ) : (
        <div className="bank-video-editor-box">
          <div className="bank-video-mode-bar">
            <div className="bank-video-mode-tabs" role="tablist" aria-label="Cách gắn video bài giải">
              <button
                type="button"
                role="tab"
                aria-selected={videoMode === "upload"}
                className={videoMode === "upload" ? "active" : ""}
                onClick={() => { setVideoMode("upload"); setVideoFileError(""); }}
              >
                📤 Tải tệp (Kéo-thả)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={videoMode === "url"}
                className={videoMode === "url" ? "active" : ""}
                onClick={() => { setVideoMode("url"); setVideoFileError(""); }}
              >
                🔗 Dán link YouTube / MP4
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={videoMode === "existing"}
                className={videoMode === "existing" ? "active" : ""}
                onClick={() => { setVideoMode("existing"); setVideoFileError(""); }}
              >
                📚 Chọn từ Kho video
              </button>
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => { clearDraftVideo(); setVideoPanelOpen(false); }}
            >
              {initialVideoId !== null ? "Hủy đổi, giữ video cũ" : "Đóng"}
            </button>
          </div>

          {videoMode === "upload" ? (
            <div className="bank-video-upload-pane">
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm"
                style={{ display: "none" }}
                onChange={(e) => acceptDroppedVideoFile(e.target.files?.[0] ?? null)}
              />
              <div
                className={`bank-video-dropzone${videoDragging ? " is-dragging" : ""}${videoFile ? " has-file" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => videoInputRef.current?.click()}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); videoInputRef.current?.click(); } }}
                onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setVideoDragging(true); }}
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setVideoDragging(true); }}
                onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setVideoDragging(false); }}
                onDrop={onVideoDrop}
              >
                <div className="bank-video-dropzone-icon" aria-hidden="true">{videoDragging ? "📥" : videoFile ? "🎬" : "⬆️"}</div>
                {videoFile ? (
                  <div className="bank-video-dropzone-text">
                    <strong>{videoFile.name}</strong>
                    <small>{(videoFile.size / (1024 * 1024)).toFixed(1)} MB · Bấm hoặc kéo thả tệp khác để thay thế</small>
                  </div>
                ) : (
                  <div className="bank-video-dropzone-text">
                    <strong>Kéo thả tệp video bài giải (.mp4, .webm) vào đây hoặc bấm để chọn tệp</strong>
                    <small>Tối đa 90 MB · Tự động tải chia mảnh an toàn khi bạn bấm Lưu câu hỏi</small>
                  </div>
                )}
              </div>
              {videoFile ? (
                <div className="bank-video-picked-details">
                  <div className="bank-video-title-row">
                    <label>
                      <span>Tiêu đề video (tự gợi ý nếu để trống)</span>
                      <input
                        value={videoTitleInput}
                        onChange={(e) => setVideoTitleInput(e.target.value)}
                        maxLength={160}
                        placeholder={`Bài giải · ${effectiveLesson || effectiveGrade}`}
                      />
                    </label>
                    <button type="button" className="text-button muted" onClick={() => { setVideoFile(null); if (videoInputRef.current) videoInputRef.current.value = ""; }}>✕ Bỏ tệp</button>
                  </div>
                  {videoLocalPreviewUrl ? (
                    <div className="bank-video-preview-wrap">
                      <video className="bank-video-local-player" src={videoLocalPreviewUrl} controls preload="metadata" />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {videoUploadPct !== null ? (
                <div className="bank-video-progress" role="progressbar" aria-valuenow={videoUploadPct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="bank-video-progress-bar" style={{ width: `${videoUploadPct}%` }} />
                  <span>Đang tải video bài giải lên máy chủ… {videoUploadPct}%</span>
                </div>
              ) : null}
              {videoFileError ? <p className="error">{videoFileError}</p> : null}
            </div>
          ) : videoMode === "url" ? (
            <div className="bank-video-url-pane">
              <div className="bank-form-grid">
                <label>
                  <span>Liên kết video (YouTube, Vimeo hoặc link MP4)</span>
                  <input
                    type="url"
                    value={videoUrlInput}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=…"
                  />
                </label>
                <label>
                  <span>Tiêu đề video (không bắt buộc)</span>
                  <input
                    value={videoTitleInput}
                    onChange={(e) => setVideoTitleInput(e.target.value)}
                    maxLength={160}
                    placeholder={`Bài giải · ${effectiveLesson || effectiveGrade}`}
                  />
                </label>
              </div>
              {/^https?:\/\/\S+/i.test(videoUrlInput.trim()) ? (
                <div className="bank-video-preview-wrap">
                  <div className="video-shell">
                    <EmbedVideoPlayer src={videoUrlInput.trim()} title={videoTitleInput.trim() || "Xem trước video bài giải"} />
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="bank-video-existing-pane">
              <div className="bank-form-grid">
                <label>
                  <span>Tìm nhanh video trong Kho video</span>
                  <input
                    value={videoPickSearch}
                    onChange={(e) => setVideoPickSearch(e.target.value)}
                    placeholder="Gõ tên video hoặc tên bài học…"
                  />
                </label>
                <label>
                  <span>Chọn video bài giải có sẵn</span>
                  <select
                    value={videoPickId}
                    onChange={(e) => setVideoPickId(Number(e.target.value) || 0)}
                    disabled={existingVideosQuery.isPending}
                  >
                    <option value={0}>
                      {existingVideosQuery.isPending ? "Đang tải Kho video…" : `— Chọn từ ${pickableVideos.length} video —`}
                    </option>
                    {pickableVideos.map((v) => (
                      <option key={v.id} value={v.id}>
                        #{v.id} · {v.title} ({videoPlaceLabel(v)})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {selectedExistingVideo?.url ? (
                <div className="bank-video-preview-wrap">
                  <div className="video-shell">
                    <EmbedVideoPlayer src={selectedExistingVideo.url} title={selectedExistingVideo.title} />
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </fieldset>
    {(casioCatalog.data?.skills?.length ?? 0) > 0 ? (
      <fieldset className="casio-skill-picker-field">
        <legend>🧮 Nhóm cách bấm máy (tham chiếu Bài tập nền SGK — chọn nhiều)</legend>
        <div className="casio-skill-chips">
          {(casioCatalog.data?.skills ?? []).map((skill) => {
            const picked = casioSkillCodes.includes(skill.code);
            return (
              <button
                key={skill.code}
                type="button"
                className={`casio-skill-pick-chip${picked ? " active" : ""}`}
                aria-pressed={picked}
                onClick={() => toggleFormCasioSkill(skill.code)}
                title={`${skill.topic} (${skill.code})`}
              >
                <span>
                  {picked ? "✓ " : ""}
                  <MathText text={skill.title} inline allowTables={false} />
                </span>
              </button>
            );
          })}
        </div>
        <small className="form-note">Học sinh xem lời giải câu này sẽ thấy thẻ tham chiếu nhanh mở bài mẫu bấm máy tương ứng mà không cần viết lại cách bấm.</small>
      </fieldset>
    ) : null}
    {!lessonOptions.length ? <p className="form-note">Chưa có bài học nào cho {effectiveGrade || "khối lớp này"} — bấm “+ Thêm bài học” ở phía trên để tạo bài đầu tiên rồi nhập câu hỏi.</p> : null}
    {formError ? <p className="error">{formError}</p> : null}
    {save.error ? <p className="error">{String(save.error)}</p> : null}
    {savedIssues ? <ConsistencyIssuesNotice issues={savedIssues} currentId={savedId ?? initial?.id ?? null} onOpenQuestion={async (id) => {
      if (!onOpenQuestion) return;
      const result = await api.listQuestionBank({ search: "", id, limit: 1, offset: 0 });
      const question = result.questions[0];
      if (question) onOpenQuestion(question);
      else toast.error("Không mở được câu hỏi", `Không tìm thấy câu #${id} trong ngân hàng.`);
    }} /> : null}
    <div className="form-actions">
      {isExisting ? <>
        {/* Sửa câu đã có trong ngân hàng: MỘT nút chính duy nhất "Lưu thay
            đổi" — lưu tại chỗ, giữ nguyên trạng thái duyệt, đóng khung sửa
            và quay lại đúng vị trí danh sách đang xem. */}
        <button className="primary" disabled={save.isPending}>{videoUploadPct !== null ? `Đang tải video… ${videoUploadPct}%` : save.isPending ? "Đang lưu…" : "Lưu thay đổi"}</button>
        <button type="button" className="secondary" disabled={save.isPending} onClick={requestClose}>Hủy</button>
      </> : <>
        {/* Nút duyệt là hành động chính khi đang kiểm tra bản nháp từ nguồn:
            để kiểu primary nổi bật và KHÔNG khóa theo bài học — thiếu điều
            kiện gì thì bấm vào sẽ hiện thông báo nói rõ, thay vì nút mờ bấm
            không được như trước. Hai nút này chỉ thuộc luồng bản nháp. */}
        {draftReview && status === "draft" ? <button type="button" className="primary" disabled={save.isPending} onClick={() => submitWith("approved")}>{videoUploadPct !== null ? `Đang tải video… ${videoUploadPct}%` : save.isPending ? "Đang lưu…" : "Duyệt & đưa vào ngân hàng"}</button> : null}
        <button className={status === "draft" ? "secondary" : "primary"} disabled={save.isPending}>{videoUploadPct !== null ? `Đang tải video… ${videoUploadPct}%` : save.isPending ? "Đang lưu…" : status === "draft" ? "Lưu bản nháp" : "Thêm vào thư viện"}</button>
        <button type="button" className="text-button" disabled={save.isPending} onClick={requestClose}>Hủy</button>
      </>}
    </div>
    {!isExisting && status === "draft" && !lessonOptions.length ? <p className="form-note">Khối {effectiveGrade || "này"} chưa có bài học nào trong danh mục nên chưa duyệt được — hãy bấm “+ Thêm bài học” trong form này để tạo bài trước.</p> : null}
    {confirmDiscard ? <div className="discard-backdrop"><div className="discard-dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-dialog-title" aria-describedby="discard-dialog-desc">
      <h3 id="discard-dialog-title">Bỏ thay đổi chưa lưu?</h3>
      <p id="discard-dialog-desc">Nội dung bạn vừa sửa chưa được lưu. Bỏ qua là phần sửa này sẽ mất; chọn “Tiếp tục sửa” để quay lại form và bấm “Lưu thay đổi” khi xong.</p>
      <div className="form-actions">
        <button type="button" className="secondary" onClick={() => setConfirmDiscard(false)}>Tiếp tục sửa</button>
        <button type="button" className="danger" onClick={() => { setConfirmDiscard(false); closeForm(); }}>Bỏ thay đổi</button>
      </div>
    </div></div> : null}
  </form>;
}

function LessonLibrary({ lessons, registeredClasses, lessonStats }: { lessons: BankLesson[]; registeredClasses: string[]; lessonStats?: LessonStat[] }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<BankLesson | null>(null);
  const [editChapter, setEditChapter] = useState("");
  const [editTitle, setEditTitle] = useState("");
  // Khối / danh mục của bài học chọn bằng sổ xuống dùng chung ClassSelect:
  // các lớp cơ bản + các lớp đã đăng ký của phạm vi (lớp của các khóa học
  // do máy chủ tính) + "Khác (tự nhập)". Lớp lạ của bài học cũ không nằm
  // trong danh sách thì mở ở chế độ "Khác" với đúng tên cũ — không mất,
  // không ép đổi. Không còn ô gõ tự do với datalist như trước.
  const classOptionsFor = (current?: string) => mergeClassOptions(registeredClasses, current);
  const choiceForGrade = (grade: string): string => {
    const trimmed = grade.trim();
    if (!trimmed) return mergeClassOptions(registeredClasses)[0] ?? "Lớp 10";
    return classOptionsFor(trimmed).includes(trimmed) ? trimmed : OTHER_CLASS_VALUE;
  };
  const [newGradeChoice, setNewGradeChoice] = useState<string>(() => mergeClassOptions(registeredClasses)[0] ?? "Lớp 10");
  const [newCustomGrade, setNewCustomGrade] = useState("");
  const [newGradeError, setNewGradeError] = useState("");
  const newGrade = newGradeChoice === OTHER_CLASS_VALUE ? newCustomGrade.trim() : newGradeChoice;
  const [editGradeChoice, setEditGradeChoice] = useState("");
  const [editCustomGrade, setEditCustomGrade] = useState("");
  const [editGradeError, setEditGradeError] = useState("");
  const editGrade = editGradeChoice === OTHER_CLASS_VALUE ? editCustomGrade.trim() : editGradeChoice;
  const [newChapter, setNewChapter] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); };
  const beginEdit = (lesson: BankLesson) => {
    setEditing(lesson);
    const choice = choiceForGrade(lesson.grade);
    setEditGradeChoice(choice);
    setEditCustomGrade(choice === OTHER_CLASS_VALUE ? lesson.grade : "");
    setEditGradeError("");
    setEditChapter(lesson.chapter);
    setEditTitle(lesson.title);
  };
  const addLesson = useMutation({
    mutationFn: () => api.saveBankLesson({ grade: newGrade.trim(), chapter: newChapter.trim(), title: newTitle.trim() }),
    onSuccess: async () => { const added = newTitle.trim(); const addedGrade = newGrade.trim(); setNewTitle(""); setNewChapter(""); setNewCustomGrade(""); setNewGradeError(""); await refresh(); toast.success("Đã thêm bài học", added ? `“${added}” đã vào danh mục ${addedGrade}.` : "Bài học mới đã vào danh mục."); },
    onError: (error) => toast.fromError(error, "Không thêm được bài học"),
  });
  const saveEdit = useMutation({
    mutationFn: () => api.saveBankLesson({ id: editing?.id, grade: editGrade.trim(), chapter: editChapter.trim(), title: editTitle.trim() }),
    onSuccess: async () => { setEditing(null); await refresh(); toast.success("Đã lưu thay đổi bài học", "Tên, chương và danh mục bài học đã được cập nhật."); },
    onError: (error) => toast.fromError(error, "Không lưu được bài học"),
  });
  const CUSTOM_CHAPTER_VALUE = "__custom_chapter__";
  const chapterPresetsFor = (grade: string) => {
    const existing = lessons
      .filter((item) => item.grade === grade.trim())
      .map((item) => item.chapter)
      .filter(Boolean);
    return getChapterPresetsForGrade(grade, existing);
  };
  const renderChapterField = (
    grade: string,
    value: string,
    onChange: (next: string) => void,
    onPickSuggestedLesson: (lessonTitle: string) => void,
    ariaLabel: string,
  ) => {
    const presets = chapterPresetsFor(grade);
    const presetChapters = presets.map((p) => p.chapter);
    const isCustom = Boolean(value.trim()) && !presetChapters.includes(value);
    const selectVal = isCustom ? CUSTOM_CHAPTER_VALUE : value;
    const regularChapters = presets.filter((p) => !p.isChuyenDe);
    const chuyenDeChapters = presets.filter((p) => p.isChuyenDe);
    const activePreset = presets.find((p) => p.chapter === value);
    const existingLessonsInChapter = value
      ? lessons.filter((item) => item.grade === grade.trim() && item.chapter === value).map((item) => item.title)
      : [];
    const lessonHints = [...new Set([...(activePreset?.sampleLessons ?? []), ...existingLessonsInChapter])].slice(0, 6);
    return (
      <div className="lesson-chapter-combo">
        <select
          aria-label={ariaLabel}
          data-chapter-combo="true"
          value={selectVal}
          onChange={(e) => {
            const picked = e.target.value;
            if (picked === CUSTOM_CHAPTER_VALUE) {
              if (!isCustom) onChange("Chương ");
              return;
            }
            onChange(picked);
          }}
        >
          <option value="">— Tự suy theo số bài / chọn Chương hoặc Chuyên đề —</option>
          {regularChapters.length ? (
            <optgroup label="Chương chính khóa (SGK)">
              {regularChapters.map((p) => (
                <option key={p.chapter} value={p.chapter}>{p.chapter}</option>
              ))}
            </optgroup>
          ) : null}
          {chuyenDeChapters.length ? (
            <optgroup label="Chuyên đề học tập (SGK)">
              {chuyenDeChapters.map((p) => (
                <option key={p.chapter} value={p.chapter}>{p.chapter}</option>
              ))}
            </optgroup>
          ) : null}
          <option value={CUSTOM_CHAPTER_VALUE}>Khác (tự nhập tên chương)…</option>
        </select>
        {isCustom ? (
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            maxLength={140}
            placeholder="Tự nhập tên chương / chuyên đề…"
            aria-label="Tên chương tự nhập"
          />
        ) : null}
        {lessonHints.length > 0 ? (
          <div className="lesson-chapter-suggestions" aria-label="Gợi ý bài học thuộc chương đã chọn">
            <span>Gợi ý bài học:</span>
            {lessonHints.map((hint) => (
              <button
                key={hint}
                type="button"
                className="text-button lesson-hint-chip"
                onClick={() => onPickSuggestedLesson(hint)}
              >
                {hint}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  };
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteBankLesson({ id }),
    onSuccess: async () => { setDeleteId(null); await refresh(); toast.success("Đã xóa bài học", "Bài học đã được gỡ khỏi danh mục."); },
    onError: (error) => toast.fromError(error, "Không xóa được bài học"),
  });
  const hasCustomRegistered = registeredClasses.some((item) => !(BASIC_CLASS_PRESETS as readonly string[]).includes(item));
  // 4 số mỗi bài học (câu công khai · câu riêng · video công khai · video
  // riêng) — khớp theo lessonId, thiếu thì 0.
  const statsByLessonId = new Map((lessonStats ?? []).map((item) => [item.lessonId, item]));
  const statsOfLesson = (lessonId: number) => statsByLessonId.get(lessonId) ?? { publicQuestions: 0, privateQuestions: 0, publicVideos: 0, privateVideos: 0 };
  const groups = Array.from(new Set(lessons.map((item) => item.grade)))
    .sort((a, b) => gradeRank(a) - gradeRank(b) || a.localeCompare(b, "vi"))
    .map((group) => ({ grade: group, lessons: lessons.filter((item) => item.grade === group) }));
  return <section className="lesson-library">
    <header className="bank-section-head"><div><span>{lessons.length} bài đã tạo</span><h2>Danh mục bài học</h2></div></header>
    <p className="section-intro">Mỗi bài học thuộc một khối và một chương hoặc chuyên đề — bấm sổ xuống để chọn qua lại mọi Chương &amp; Chuyên đề 1, 2, 3 (SGK Kết nối tri thức) bất cứ lúc nào.</p>
    <details className="bank-help"><summary>Chọn khối và chương thế nào?</summary><p>Lớp của bài học chọn bằng <b>sổ xuống các lớp đã đăng ký</b>: lớp cơ bản (Lớp 10, 11, 12, Ôn thi tốt nghiệp THPT, Ôn thi đại học, Ôn thi V-ACT) cộng mọi lớp bạn đã đăng ký khi tạo khóa học — lớp cơ bản 10/11/12 dùng đúng kho bài của khối đó, lớp ôn thi lấy bài từ toàn bộ kho. Muốn thêm lớp riêng, hãy tạo khóa học với lớp đó ở mục Khóa học. Mỗi bài học kèm <b>chương / chuyên đề</b> chứa nó: với các bài “Bài N: …” hoặc “Chuyên đề 1/2/3” Lớp 10–12 theo SGK Kết nối tri thức, bạn chọn trực tiếp trong sổ xuống hoặc bấm gợi ý bài học bên dưới; chương trình khác thì chọn “Khác (tự nhập)”.</p></details>
    <form className="lesson-editor" onSubmit={(event) => { event.preventDefault(); if (newGradeChoice === OTHER_CLASS_VALUE && !newCustomGrade.trim()) { setNewGradeError("Hãy nhập tên khối / danh mục — hoặc chọn một lớp đã đăng ký trong sổ xuống."); return; } setNewGradeError(""); addLesson.mutate(); }}>
      <label><span>Khối / danh mục <span className="required-mark" aria-hidden="true">*</span></span><ClassSelect value={newGradeChoice} options={mergeClassOptions(registeredClasses)} includeOther onChange={(value) => { setNewGradeChoice(value); setNewChapter(""); setNewGradeError(""); }} ariaLabel="Sổ chọn khối / danh mục cho bài học mới" />{newGradeChoice === OTHER_CLASS_VALUE ? <input value={newCustomGrade} onChange={(e) => { setNewCustomGrade(e.target.value); setNewGradeError(""); }} placeholder="Tự nhập, ví dụ: Lớp 9, Chuyên đề vectơ" aria-label="Tên khối / danh mục tự nhập cho bài học mới" aria-required="true" aria-invalid={Boolean(newGradeError)} aria-describedby={newGradeError ? "bank-lesson-new-grade-err" : undefined} autoFocus /> : null}{newGradeError ? <small className="field-error" id="bank-lesson-new-grade-err" role="alert">{newGradeError}</small> : null}</label>
      <label><span>Chương / Chuyên đề (không bắt buộc)</span>{renderChapterField(newGrade, newChapter, setNewChapter, setNewTitle, "Sổ chọn Chương hoặc Chuyên đề cho bài học mới")}</label>
      <label><span>Tên bài học mới <span className="required-mark" aria-hidden="true">*</span></span><input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required minLength={2} maxLength={140} placeholder="Ví dụ: Bài 3: Hàm số lượng giác" /></label>
      <div><button className="primary" disabled={addLesson.isPending}>{addLesson.isPending ? "Đang thêm…" : "+ Thêm bài học"}</button></div>
      {addLesson.error ? <p className="error">{String(addLesson.error)}</p> : null}
    </form>
    {!hasCustomRegistered ? <p className="class-select-note">Sổ chọn hiện có các lớp cơ bản{registeredClasses.length ? " và lớp của các khóa học đã tạo" : ""} — tạo khóa học để đăng ký thêm lớp riêng vào sổ chọn này.</p> : null}
    {editing ? <form className="lesson-editor" onSubmit={(event) => { event.preventDefault(); if (editGradeChoice === OTHER_CLASS_VALUE && !editCustomGrade.trim()) { setEditGradeError("Hãy nhập tên khối / danh mục — hoặc chọn một lớp đã đăng ký trong sổ xuống."); return; } setEditGradeError(""); saveEdit.mutate(); }}>
      <label><span>Khối / danh mục <span className="required-mark" aria-hidden="true">*</span></span><ClassSelect value={editGradeChoice} options={mergeClassOptions(registeredClasses)} includeOther onChange={(value) => { setEditGradeChoice(value); setEditGradeError(""); }} ariaLabel="Sổ chọn khối / danh mục cho bài học đang sửa" />{editGradeChoice === OTHER_CLASS_VALUE ? <input value={editCustomGrade} onChange={(e) => { setEditCustomGrade(e.target.value); setEditGradeError(""); }} placeholder="Tự nhập, ví dụ: Lớp 9, Chuyên đề vectơ" aria-label="Tên khối / danh mục tự nhập cho bài học đang sửa" aria-required="true" aria-invalid={Boolean(editGradeError)} aria-describedby={editGradeError ? "bank-lesson-edit-grade-err" : undefined} autoFocus /> : null}{editGradeError ? <small className="field-error" id="bank-lesson-edit-grade-err" role="alert">{editGradeError}</small> : null}</label>
      <label><span>Chương / Chuyên đề</span>{renderChapterField(editGrade, editChapter, setEditChapter, setEditTitle, "Sổ chọn Chương hoặc Chuyên đề cho bài học đang sửa")}</label>
      <label><span>Tên bài học <span className="required-mark" aria-hidden="true">*</span></span><input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required minLength={2} maxLength={140} placeholder="Ví dụ: Bài 3: Hàm số lượng giác" autoFocus /></label>
      <div><button className="primary" disabled={saveEdit.isPending}>{saveEdit.isPending ? "Đang lưu…" : "Lưu thay đổi"}</button><button type="button" className="text-button" onClick={() => setEditing(null)}>Hủy</button></div>
      {saveEdit.error ? <p className="error">{String(saveEdit.error)}</p> : null}
    </form> : null}
    {remove.error ? <p className="error">{String(remove.error)}</p> : null}
    {groups.length ? <div className="lesson-groups">{groups.map((group) => <section key={group.grade}><header><h3>{group.grade}</h3><span>{group.lessons.length} bài</span></header>{chapterGroups(group.lessons).map((chapterGroup) => <div className="lesson-chapter-group" key={chapterGroup.chapter || "chua-ro-chuong"}>{chapterGroup.chapter ? <h4>{typeof chapterGroup.chapter === "string" && (chapterGroup.chapter.includes("$") || chapterGroup.chapter.includes("\\")) ? <MathText>{chapterGroup.chapter}</MathText> : chapterGroup.chapter}</h4> : null}<div>{chapterGroup.lessons.map((lesson) => { const stats = statsOfLesson(lesson.id); return <article key={lesson.id}><div><b>{typeof lesson.title === "string" && (lesson.title.includes("$") || lesson.title.includes("\\")) ? <MathText>{lesson.title}</MathText> : lesson.title}</b><small>{lesson.questionCount} câu hỏi · {stats.publicQuestions} công khai · {stats.privateQuestions} riêng · video {stats.publicVideos} công khai · {stats.privateVideos} riêng</small></div><div><button className="secondary" onClick={() => beginEdit(lesson)}>Sửa</button>{deleteId === lesson.id ? <><button className="danger" onClick={() => remove.mutate(lesson.id)}>Xóa thật</button><button className="text-button" onClick={() => setDeleteId(null)}>Hủy</button></> : <button className="text-button muted" onClick={() => setDeleteId(lesson.id)}>Xóa</button>}</div></article>; })}</div></div>)}</section>)}</div> : <p className="section-intro">Chưa có bài học nào — thêm bài đầu tiên bằng ô phía trên.</p>}
  </section>;
}

// Thẻ một câu hỏi trong thư viện — dùng chung cho duyệt theo cây và cho
// kết quả tìm kiếm/lọc: hiện đáp án theo đúng dạng câu, duyệt nhanh, sửa, xóa.
function QuestionCard({ question, onEdit, onSetCasioAnchor, onPreviewVideo, casioTitleByCode, bulk, shown, scopeKey }: { question: BankQuestion; onEdit: () => void; onSetCasioAnchor?: (question: BankQuestion, autoAiDraft?: boolean) => void; onPreviewVideo?: (question: BankQuestion) => void; casioTitleByCode?: Map<string, string>; bulk?: BulkSelection; shown?: BankQuestion[]; scopeKey?: string }) {
  const queryClient = useQueryClient();
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const remove = useMutation({ mutationFn: (id: number) => api.deleteBankQuestion({ id }), onSuccess: async () => { setDeleteId(null); await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); toast.success("Đã xóa câu hỏi", "Câu hỏi đã được gỡ khỏi ngân hàng đề."); }, onError: (error) => toast.fromError(error, "Không xóa được câu hỏi") });
  const approve = useMutation({
    mutationFn: (item: BankQuestion) => api.saveBankQuestion(withExtraFields({ id: item.id, grade: item.grade, lesson: item.lesson, questionType: item.questionType, level: item.level, promptTex: item.promptTex, options: item.options, answerTex: item.answerTex, explanationTex: item.explanationTex, tags: item.tags, status: "approved" }, { visibility: questionExt(item).visibility ?? "public" })),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); toast.success("Đã duyệt — câu đã Hoàn thiện", "Câu hỏi từ nay được dùng để sinh đề theo ma trận; giờ chọn được 🌐 Công khai / 🔒 Riêng tư."); },
    onError: (error) => toast.fromError(error, "Không duyệt được câu hỏi"),
  });
  const correctIndex = question.questionType === "multiple_choice" ? mcCorrectIndex(question.answerTex) : null;
  const q = questionExt(question);
  const rawAuditCount = (question as { auditCount?: number | null }).auditCount;
  const rawTierCode = (question as { tierCode?: string | null }).tierCode;
  const rawTierMeta = (question as { tierMetaJson?: string | null }).tierMetaJson;
  const auditBadge = formatAuditBadgeW7(rawAuditCount);
  const casioCodes = q.casioSkillCodes ?? [];
  const casioTooltip = casioCodes.map((c) => casioTitleByCode?.get(c) ?? c).join(" · ");
  const attempts = q.attempts ?? 0;
  const selected = Boolean(bulk && scopeKey && bulk.isSelected(question.id, scopeKey));
  const otherScope = Boolean(bulk && scopeKey && bulk.allFilterScope && bulk.allFilterScope !== scopeKey);
  return <article className={selected ? "bulk-card-selected" : undefined}><header><div className="bulk-card-head">{bulk && scopeKey ? <label className="bulk-check" title={otherScope ? "Đang chọn tất cả theo bộ lọc ở danh sách khác — bấm Bỏ chọn trên thanh công cụ trước" : `Chọn câu #${question.id}`}><input type="checkbox" className="bulk-check-input" checked={selected} disabled={otherScope} onChange={() => bulk.toggle(question, shown ?? [question], scopeKey)} aria-label={`Chọn câu #${question.id} để thao tác hàng loạt`} /></label> : null}<div className="question-badges"><span>{typeLabels[question.questionType]}</span><span>{levelLabel(question.level)}</span><span>{question.grade}</span><span className={`bank-audit-pill tone-${auditBadge.tone}`}>{auditBadge.label}</span><TierBadgeChip tierCode={rawTierCode} auditCount={rawAuditCount} tierMetaJson={rawTierMeta} />{question.status === "draft" ? <span className="draft-badge">Nháp</span> : <span>{visibilityLabel(q.visibility)}</span>}{casioCodes.length > 0 ? <span className="bank-casio-badge" title={`Cách bấm máy: ${casioTooltip}`}>🧮 Casio ({casioCodes.length})</span> : null}{q.hasSolutionVideo ? (onPreviewVideo && q.solutionVideoUrl ? <button type="button" className="bank-mini-badge media is-clickable" title={q.solutionVideoTitle || "Xem nhanh video bài giải"} onClick={() => onPreviewVideo(question)}>🎬 Có video bài giải</button> : <span>🎬 Có video bài giải</span>) : null}{q.consistencyIssue ? <span className="draft-badge" title={q.consistencyIssue}>Cần xem lại</span> : null}{q.difficultyFlag === "too_easy" ? <span className="draft-badge">Quá dễ</span> : q.difficultyFlag === "too_hard" ? <span className="draft-badge">Quá khó — xem lại</span> : null}</div></div><div className="question-actions">{question.status === "draft" ? <button className="primary" onClick={() => approve.mutate(question)} disabled={approve.isPending}>{approve.isPending ? "Đang duyệt…" : "Duyệt"}</button> : null}{onSetCasioAnchor ? <><button type="button" className="secondary" title="Dùng câu này làm Bài tập nền bấm máy SGK và nhờ AI soạn sẵn cách bấm 580 & 880" onClick={() => onSetCasioAnchor(question, true)}>🤖 AI soạn cách bấm</button><button type="button" className="secondary" title="Dùng câu này làm Bài tập nền bấm máy SGK (tự soạn tay)" onClick={() => onSetCasioAnchor(question, false)}>🧮 Đặt làm bài nền</button></> : null}<button className="secondary" onClick={onEdit}>Sửa</button>{deleteId === question.id ? <><button className="danger" onClick={() => remove.mutate(question.id)}>Xóa thật</button><button className="text-button" onClick={() => setDeleteId(null)}>Hủy</button></> : <button className="text-button muted" onClick={() => setDeleteId(question.id)}>Xóa</button>}</div></header><b className="question-lesson">{question.lesson}</b><SharedStemBlock stem={question.sharedStemTex ?? ""} label="Đề chung" /><MathText>{question.promptTex}</MathText>{question.questionType === "multiple_choice" && question.options.length ? <McAnswerRows options={question.options} correctIndex={correctIndex} /> : null}{question.questionType === "true_false" && question.options.length ? <TfAnswerRows options={question.options} answerTex={question.answerTex} /> : null}{question.questionType === "essay" ? <div className="bank-answer"><b>Đáp án</b><span>Tự luận — không chấm tự động, giáo viên đối chiếu theo hướng dẫn giải.</span></div> : question.questionType === "short_answer" ? <div className="bank-answer"><b>Đáp án đúng — hiện trong 4 ô như phiếu trả lời ngắn của Bộ</b><ShortAnswerBoxes value={question.answerTex} ariaLabel="Đáp án đúng của câu trả lời ngắn" /></div> : question.questionType === "multiple_choice" ? <div className="bank-answer"><b>Đáp án đúng</b><span className="answer-line"><strong className="answer-letter">{correctIndex !== null ? (OPTION_LETTERS[correctIndex] ?? "?") : "?"}</strong><MathText>{correctIndex !== null ? (question.options[correctIndex] ?? "") : (question.answerTex || "—")}</MathText></span></div> : null}{question.explanationTex ? <div className="bank-explanation"><b>{question.questionType === "essay" ? "Hướng dẫn giải" : "Lời giải"}</b><MathText>{question.explanationTex}</MathText></div> : null}{approve.error ? <p className="error">Không duyệt nhanh được câu này: {String(approve.error)} Hãy mở “Sửa” để kiểm tra lại đáp án theo đúng dạng câu hỏi.</p> : null}<footer>{question.tags ? <small>{question.tags}</small> : <small>Không có thẻ tìm kiếm</small>}{attempts > 0 ? <small>Đã làm {attempts} lượt{q.correctRate !== null && q.correctRate !== undefined ? ` · đúng ${Math.round(q.correctRate * 100)}%` : ""}</small> : null}</footer></article>;
}

// Câu hỏi của MỘT bài học khi mở nút bài trong cây: tải theo đợt 30 câu,
// bấm "Tải thêm" mới lấy đợt tiếp theo — bài có hàng trăm câu cũng không
// đổ hết ra trang.
function LessonQuestionPages({ grade, lesson, onEdit, onSetCasioAnchor, onPreviewVideo, casioTitleByCode, bulk }: { grade: string; lesson: string; onEdit: (question: BankQuestion) => void; onSetCasioAnchor?: (question: BankQuestion, autoAiDraft?: boolean) => void; onPreviewVideo?: (question: BankQuestion) => void; casioTitleByCode?: Map<string, string>; bulk: BulkSelection }) {
  const pages = useInfiniteQuery({
    queryKey: ["question-bank", "lesson", grade, lesson],
    queryFn: ({ pageParam }) => api.listQuestionBank({ search: "", grade, lesson, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.questions.length < last.questionTotal ? last.offset + last.questions.length : undefined),
  });
  const items = pages.data?.pages.flatMap((page) => page.questions) ?? [];
  useEffect(() => { bulk.registerKnown(items); }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  if (pages.isPending) return <p className="tree-loading">Đang tải câu hỏi của bài…</p>;
  if (pages.error) return <p className="error">{String(pages.error)}</p>;
  const total = pages.data?.pages[0]?.questionTotal ?? items.length;
  const scopeKey = `lesson:${grade}\u0000${lesson}`;
  return <div className="tree-lesson-body">
    <BulkSelectRow shown={items} bulk={bulk} scopeKey={scopeKey} allFilter={{ grade, lesson }} allFilterCount={total} allFilterLabel="của bài này" />
    {items.length ? <div className="bank-question-list nested">{items.map((question) => <QuestionCard key={question.id} question={question} onEdit={() => onEdit(question)} onSetCasioAnchor={onSetCasioAnchor} onPreviewVideo={onPreviewVideo} casioTitleByCode={casioTitleByCode} bulk={bulk} shown={items} scopeKey={scopeKey} />)}</div> : <p className="tree-empty">Bài này chưa có câu hỏi nào.</p>}
    {items.length ? <p className="load-more-line"><span>Đang hiện {items.length}/{total} câu của bài này.</span>{pages.hasNextPage ? <button type="button" className="secondary" onClick={() => void pages.fetchNextPage()} disabled={pages.isFetchingNextPage}>{pages.isFetchingNextPage ? "Đang tải thêm…" : `Tải thêm ${PAGE_SIZE} câu`}</button> : null}</p> : null}
  </div>;
}

type LibraryResults = { questions: BankQuestion[]; total: number; hasMore: boolean; loadingMore: boolean; isLoading?: boolean; onLoadMore: () => void; error?: string };

function BankQuestionFlatRow({
  question,
  expanded,
  onToggleExpand,
  onEdit,
  onSetCasioAnchor,
  onPreviewVideo,
  casioTitleByCode,
  bulk,
  shown,
  scopeKey,
}: {
  question: BankQuestion;
  expanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onSetCasioAnchor?: (question: BankQuestion, autoAiDraft?: boolean) => void;
  onPreviewVideo?: (question: BankQuestion) => void;
  casioTitleByCode?: Map<string, string>;
  bulk: BulkSelection;
  shown: BankQuestion[];
  scopeKey: string;
}) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteBankQuestion({ id }),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      toast.success("Đã xóa câu hỏi", "Câu hỏi đã được gỡ khỏi ngân hàng đề.");
    },
    onError: (error) => toast.fromError(error, "Không xóa được câu hỏi"),
  });
  const approve = useMutation({
    mutationFn: (item: BankQuestion) =>
      api.saveBankQuestion(
        withExtraFields(
          {
            id: item.id,
            grade: item.grade,
            lesson: item.lesson,
            questionType: item.questionType,
            level: item.level,
            promptTex: item.promptTex,
            options: item.options,
            answerTex: item.answerTex,
            explanationTex: item.explanationTex,
            tags: item.tags,
            status: "approved",
          },
          { visibility: questionExt(item).visibility ?? "public" },
        ),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      toast.success("Đã duyệt — câu đã Hoàn thiện", "Câu hỏi sẵn sàng dùng để sinh đề theo ma trận.");
    },
    onError: (error) => toast.fromError(error, "Không duyệt được câu hỏi"),
  });

  const q = questionExt(question);
  const casioCodes = q.casioSkillCodes ?? [];
  const casioTooltip = casioCodes.map((c) => casioTitleByCode?.get(c) ?? c).join(" · ");
  const selected = bulk.isSelected(question.id, scopeKey);
  const otherScope = Boolean(bulk.allFilterScope && bulk.allFilterScope !== scopeKey);
  const hasMedia = questionHasMedia(question);
  const isStudentAsked = questionIsStudentAsked(question);
  const hasSolution = question.explanationTex.trim().length > 0;
  const correctIndex = question.questionType === "multiple_choice" ? mcCorrectIndex(question.answerTex) : null;
  const attempts = q.attempts ?? 0;
  const rawAuditCount = (question as { auditCount?: number | null }).auditCount;
  const rawTierCode = (question as { tierCode?: string | null }).tierCode;
  const rawTierMeta = (question as { tierMetaJson?: string | null }).tierMetaJson;
  const auditBadge = formatAuditBadgeW7(rawAuditCount);

  return (
    <Fragment>
      <tr
        className={`bank-flat-row${selected ? " is-selected" : ""}${expanded ? " is-expanded" : ""}${question.status === "draft" ? " is-draft" : ""}`}
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest("button, input, label, a, select, [data-tier-popover='true']")) return;
          onToggleExpand();
        }}
      >
        <td className="bank-col-check">
          <input
            type="checkbox"
            className="bulk-check-input"
            checked={selected}
            disabled={otherScope}
            onChange={() => bulk.toggle(question, shown, scopeKey)}
            aria-label={`Chọn câu #${question.id}`}
          />
        </td>
        <td className="bank-col-prompt">
          <div className="bank-prompt-summary">
            <div className="bank-prompt-clamp">
              <MathText>{question.promptTex}</MathText>
            </div>
            {(hasMedia || isStudentAsked || casioCodes.length > 0 || q.hasSolutionVideo || q.consistencyIssue) ? (
              <div className="bank-prompt-mini-badges">
                {q.hasSolutionVideo ? (
                  <button
                    type="button"
                    className="bank-mini-badge media is-clickable"
                    title={q.solutionVideoTitle ? `Xem nhanh: ${q.solutionVideoTitle}` : "Xem nhanh video bài giải"}
                    onClick={(e) => { e.stopPropagation(); onPreviewVideo?.(question); }}
                  >
                    🎬 Có video bài giải
                  </button>
                ) : null}
                {casioCodes.length > 0 ? <span className="bank-mini-badge bank-casio-badge" title={`Cách bấm máy: ${casioTooltip}`}>🧮 {casioCodes.length}</span> : null}
                {hasMedia ? <span className="bank-mini-badge media">📷 Có hình</span> : null}
                {isStudentAsked ? <span className="bank-mini-badge student-asked">💬 HS hỏi</span> : null}
                {q.consistencyIssue ? <span className="bank-mini-badge warn" title={q.consistencyIssue}>⚠ Cần xem lại</span> : null}
              </div>
            ) : null}
          </div>
        </td>
        <td className="bank-col-lesson">
          <span className="bank-lesson-chip" title={`${question.grade} · ${question.lesson}`}>
            <b>{shortGradeLabel(question.grade)}</b> · {question.lesson}
          </span>
        </td>
        <td className="bank-col-type">
          <span className={`bank-type-pill type-${question.questionType}`}>{typeLabels[question.questionType]}</span>
        </td>
        <td className="bank-col-level">
          <span className={`bank-level-pill level-${question.level}`}>M{question.level}</span>
        </td>
        <td className="bank-col-status">
          <div className="bank-status-stack">
            {question.status === "draft" ? (
              <span className="bank-status-pill is-draft">Nháp</span>
            ) : (
              <span className="bank-status-pill is-approved">Hoàn thiện</span>
            )}
            {question.status === "approved" ? (
              <span className={`bank-vis-pill vis-${q.visibility ?? "public"}`}>
                {visibilityLabel(q.visibility)}
              </span>
            ) : null}
            <span className={`bank-audit-pill tone-${auditBadge.tone}`} title="Vòng kiểm định chất lượng (audit_count)">
              {auditBadge.label}
            </span>
            <TierBadgeChip tierCode={rawTierCode} auditCount={rawAuditCount} tierMetaJson={rawTierMeta} />
            <span
              className={`bank-sol-indicator${hasSolution ? " has-sol" : ""}`}
              title={hasSolution ? "Đã có lời giải / hướng dẫn chấm" : "Chưa có lời giải chi tiết"}
            >
              {hasSolution ? "✓ Lời giải" : "Chưa lời giải"}
            </span>
          </div>
        </td>
        <td className="bank-col-video" onClick={(ev) => ev.stopPropagation()}>{(question as { hasSolutionVideo?: boolean; solutionVideoTitle?: string | null; solutionVideoUrl?: string | null }).hasSolutionVideo ? (<button type="button" className="bank-video-cell-pill has-video" title={(question as { solutionVideoTitle?: string | null }).solutionVideoTitle || "Bấm để xem nhanh video bài giải"} onClick={() => (onPreviewVideo ? onPreviewVideo(question) : onEdit())}>🎬 Có video</button>) : (<button type="button" className="bank-video-cell-pill no-video" title="Bấm để mở khung gắn video bài giải cho câu hỏi này" onClick={() => onEdit()}>＋ Gắn video</button>)}</td><td className="bank-col-actions">
          <div className="bank-row-actions">
            <button
              type="button"
              className="secondary bank-row-btn"
              aria-expanded={expanded}
              onClick={onToggleExpand}
            >
              {expanded ? "Ẩn ▴" : "Xem ▾"}
            </button>
            <button type="button" className="secondary bank-row-btn" onClick={onEdit}>
              Sửa
            </button>
            <ShareFrameButton
              type="cau-hoi"
              questionId={question.id}
              title={question.lesson || "Câu hỏi Toán THPT"}
              subtitle={question.grade}
              stemTex={question.promptTex}
              compact
              label="↗"
              disabled={question.status === "draft" || q.visibility === "private" || q.visibility === "enrolled"}
            />
            {question.status === "draft" ? (
              <button
                type="button"
                className="primary bank-row-btn"
                disabled={approve.isPending}
                onClick={() => approve.mutate(question)}
              >
                {approve.isPending ? "…" : "Duyệt"}
              </button>
            ) : null}
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  className="danger bank-row-btn"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(question.id)}
                >
                  Xóa thật
                </button>
                <button type="button" className="text-button bank-row-btn" onClick={() => setConfirmDelete(false)}>
                  Hủy
                </button>
              </>
            ) : (
              <button type="button" className="text-button muted bank-row-btn" onClick={() => setConfirmDelete(true)}>
                Xóa
              </button>
            )}
          </div>
        </td>
      </tr>
      {expanded ? (
        <tr className="bank-accordion-row">
          <td colSpan={8}>
            <div className="bank-accordion-body">
              <div className="bank-accordion-head">
                <div className="bank-accordion-meta">
                  <b>#{question.id}</b>
                  <span>{question.grade} · {question.lesson}</span>
                  <span>{typeLabels[question.questionType]} · {levelLabel(question.level)}</span>
                  <span className={`bank-audit-pill tone-${auditBadge.tone}`}>{auditBadge.label}</span>
                  <TierBadgeChip tierCode={rawTierCode} auditCount={rawAuditCount} tierMetaJson={rawTierMeta} />
                  {q.hasSolutionVideo ? (
                    <button
                      type="button"
                      className="bank-mini-badge media is-clickable"
                      title={q.solutionVideoTitle ? `Xem nhanh: ${q.solutionVideoTitle}` : "Xem nhanh video bài giải"}
                      onClick={() => onPreviewVideo?.(question)}
                    >
                      🎬 Có video bài giải
                    </button>
                  ) : null}
                  {attempts > 0 ? (
                    <span>Đã làm {attempts} lượt{q.correctRate !== null && q.correctRate !== undefined ? ` · đúng ${Math.round(q.correctRate * 100)}%` : ""}</span>
                  ) : null}
                </div>
                <div className="bank-row-actions">
                  {question.status === "draft" ? (
                    <button
                      type="button"
                      className="primary bank-row-btn"
                      disabled={approve.isPending}
                      onClick={() => approve.mutate(question)}
                    >
                      {approve.isPending ? "Đang duyệt…" : "✓ Duyệt hoàn thiện"}
                    </button>
                  ) : null}
                  {onSetCasioAnchor ? (
                    <>
                      <button
                        type="button"
                        className="secondary bank-row-btn"
                        title="Mở form Bài tập nền và nhờ AI tự soạn cách bấm fx-580VN X & fx-880BTG"
                        onClick={() => onSetCasioAnchor(question, true)}
                      >
                        🤖 AI soạn cách bấm
                      </button>
                      <button
                        type="button"
                        className="secondary bank-row-btn"
                        title="Dùng câu này làm Bài tập nền bấm máy SGK"
                        onClick={() => onSetCasioAnchor(question, false)}
                      >
                        🧮 Đặt làm Bài tập nền
                      </button>
                    </>
                  ) : null}
                  <button type="button" className="secondary bank-row-btn" onClick={onEdit}>
                    ✎ Sửa câu hỏi
                  </button>
                  <ShareFrameButton
                    type="cau-hoi"
                    questionId={question.id}
                    title={question.lesson || "Câu hỏi Toán THPT"}
                    subtitle={question.grade}
                    stemTex={question.promptTex}
                    label="Chia sẻ"
                    disabled={question.status === "draft" || q.visibility === "private" || q.visibility === "enrolled"}
                  />
                  <button type="button" className="text-button bank-row-btn" onClick={onToggleExpand}>
                    Thu gọn ▴
                  </button>
                </div>
              </div>
              <SharedStemBlock stem={question.sharedStemTex ?? ""} label="Đề chung" />
              <div className="bank-accordion-prompt">
                <MathText>{question.promptTex}</MathText>
              </div>
              {question.questionType === "multiple_choice" && question.options.length ? (
                <McAnswerRows options={question.options} correctIndex={correctIndex} />
              ) : null}
              {question.questionType === "true_false" && question.options.length ? (
                <TfAnswerRows options={question.options} answerTex={question.answerTex} />
              ) : null}
              {question.questionType === "essay" ? (
                <div className="bank-answer">
                  <b>Đáp án &amp; Thang điểm</b>
                  <span>Tự luận — giáo viên / AI đối chiếu theo barem chấm bên dưới.</span>
                </div>
              ) : question.questionType === "short_answer" ? (
                <div className="bank-answer">
                  <b>Đáp án đúng</b>
                  <ShortAnswerBoxes value={question.answerTex} ariaLabel="Đáp án đúng câu trả lời ngắn" />
                </div>
              ) : question.questionType === "multiple_choice" ? (
                <div className="bank-answer">
                  <b>Đáp án đúng</b>
                  <span className="answer-line">
                    <strong className="answer-letter">{correctIndex !== null ? (OPTION_LETTERS[correctIndex] ?? "?") : "?"}</strong>
                    <MathText>{correctIndex !== null ? (question.options[correctIndex] ?? "") : (question.answerTex || "—")}</MathText>
                  </span>
                </div>
              ) : null}
              {question.explanationTex ? (
                <div className="bank-explanation">
                  <b>{question.questionType === "essay" ? "Đáp án & Thang điểm chấm" : "Lời giải chi tiết"}</b>
                  <MathText>{question.explanationTex}</MathText>
                </div>
              ) : null}
              {approve.error ? (
                <p className="error">Không duyệt nhanh được câu này: {String(approve.error)} Hãy mở “Sửa” để kiểm tra lại.</p>
              ) : null}
              {question.tags ? (
                <div className="bank-accordion-tags">Thẻ: <span>{question.tags}</span></div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

// Thư viện câu hỏi: mặc định Bảng hàng ngang đa chiều (12–15 câu/màn hình,
// phân trang từ server, xổ accordion tại chỗ); có nút chuyển sang Cây bài học.
function QuestionLibrary({
  data,
  viewMode,
  onViewModeChange,
  tableData,
  filtersActive,
  results,
  onClearFilters,
  bulkFilter,
  bulkTotal,
  onSetCasioAnchor,
}: {
  data: BankData;
  viewMode: BankViewMode;
  onViewModeChange: (next: BankViewMode) => void;
  tableData: BankTablePageData;
  filtersActive: boolean;
  results: LibraryResults | null;
  onClearFilters: () => void;
  bulkFilter: BulkFilter | null;
  bulkTotal: number | null;
  onSetCasioAnchor?: (question: BankQuestion, autoAiDraft?: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const casioCatalog = useCasioSkillsCatalog();
  const casioSkills = casioCatalog.data?.skills ?? [];
  const casioTitleByCode = useMemo(
    () => new Map(casioSkills.map((s) => [s.code, s.title])),
    [casioSkills],
  );
  // Chọn hàng loạt kiểu Gmail: hoặc tập id tick tay, hoặc "tất cả khớp bộ
  // lọc" (gửi filter lên server, gồm câu chưa tải). Hai chế độ loại trừ nhau.
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [allFilter, setAllFilter] = useState<{ filter: BulkFilter; count: number | null; label: string; scopeKey: string } | null>(null);
  const [pendingAction, setPendingAction] = useState<BulkAction | null>(null);
  const [pendingLevel, setPendingLevel] = useState<number>(2);
  const [pendingCasioCodes, setPendingCasioCodes] = useState<string[]>([]);
  const [deleteAck, setDeleteAck] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Set<number>>(new Set());
  // Câu đã hiện trên màn hình — để hộp xác nhận đếm được bao nhiêu Nháp /
  // Hoàn thiện trong phần tick tay.
  const knownRef = useRef(new Map<number, BankQuestion>());
  const clearSelection = () => { setSelectedIds(new Set()); setAllFilter(null); };
  // Đổi bộ lọc hoặc chế độ xem là bỏ lựa chọn cũ (như Gmail) — tránh thao tác nhầm.
  const bulkFilterKey = JSON.stringify({ bulkFilter, viewMode });
  useEffect(() => { clearSelection(); }, [bulkFilterKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { for (const question of results?.questions ?? []) knownRef.current.set(question.id, question); }, [results?.questions]);
  useEffect(() => { for (const question of tableData.questions) knownRef.current.set(question.id, question); }, [tableData.questions]);
  const bulk: BulkSelection = {
    isSelected: (id, scopeKey) => allFilter ? allFilter.scopeKey === scopeKey : selectedIds.has(id),
    toggle: (question, shown, scopeKey) => {
      if (allFilter) {
        if (allFilter.scopeKey !== scopeKey) return;
        setAllFilter(null);
        setSelectedIds(new Set(shown.map((item) => item.id).filter((id) => id !== question.id)));
        return;
      }
      setSelectedIds((current) => { const next = new Set(current); if (next.has(question.id)) next.delete(question.id); else next.add(question.id); return next; });
    },
    selectShown: (shown, select, scopeKey) => {
      if (allFilter) { if (allFilter.scopeKey === scopeKey && !select) clearSelection(); return; }
      setSelectedIds((current) => { const next = new Set(current); for (const question of shown) { if (select) next.add(question.id); else next.delete(question.id); } return next; });
    },
    selectAllFilter: (filter, count, label, scopeKey) => { setSelectedIds(new Set()); setAllFilter({ filter, count, label, scopeKey }); },
    allFilterScope: allFilter?.scopeKey ?? null,
    registerKnown: (questions) => { for (const question of questions) knownRef.current.set(question.id, question); },
  };
  const selectionCount = allFilter ? allFilter.count : selectedIds.size;
  const hasSelection = Boolean(allFilter) || selectedIds.size > 0;
  const selectedKnown = [...selectedIds].map((id) => knownRef.current.get(id)).filter((q): q is BankQuestion => Boolean(q));
  const selectedDrafts = selectedKnown.filter((q) => q.status === "draft").length;
  const bulkMut = useMutation({
    mutationFn: (vars: { action: BulkAction; targetLevel?: number; casioSkillCodes?: string[] }) =>
      bulkUpdateBankQuestions(
        allFilter
          ? { action: vars.action, targetLevel: vars.targetLevel, casioSkillCodes: vars.casioSkillCodes, filter: allFilter.filter }
          : { action: vars.action, targetLevel: vars.targetLevel, casioSkillCodes: vars.casioSkillCodes, ids: [...selectedIds] },
      ),
    onSuccess: async (result, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      if (vars.action === "assign_casio_skills" || vars.action === "remove_casio_skills") {
        void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      }
      setPendingAction(null); setDeleteAck(false); setPendingCasioCodes([]); clearSelection();
      const verb =
        vars.action === "approve" ? "Đã duyệt"
        : vars.action === "public" ? "Đã chuyển 🌐 Công khai"
        : vars.action === "private" ? "Đã chuyển 🔒 Riêng tư"
        : vars.action === "set_level" ? `Đã đổi sang M${vars.targetLevel ?? pendingLevel}`
        : vars.action === "assign_casio_skills" ? "Đã gán nhóm bấm máy cho"
        : vars.action === "remove_casio_skills" ? "Đã gỡ nhóm bấm máy khỏi"
        : "Đã xóa";
      const detail = `Máy chủ xét ${result.total} câu: đổi ${result.changed} câu${result.skipped ? `, bỏ qua ${result.skipped} câu (câu Nháp khi đặt Công khai/Riêng tư, câu đã nằm trong đề khi xóa, hoặc câu đã đúng trạng thái)` : ""}.`;
      if (result.changed) toast.success(`${verb} ${result.changed} câu`, detail);
      else toast.info("Không câu nào thay đổi", detail);
    },
    onError: (error) => { setPendingAction(null); setDeleteAck(false); toast.fromError(error, "Không thao tác hàng loạt được"); },
  });
  const askBulk = (action: BulkAction, targetLevel?: number) => {
    setDeleteAck(false);
    if (targetLevel) setPendingLevel(targetLevel);
    if (action === "assign_casio_skills" || action === "remove_casio_skills") setPendingCasioCodes([]);
    setPendingAction(action);
  };
  const togglePendingCasioCode = (code: string) => {
    setPendingCasioCodes((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]));
  };
  const countText = selectionCount !== null ? `${selectionCount} câu` : "tất cả câu khớp bộ lọc (gồm câu chưa tải — số chính xác máy chủ sẽ báo sau khi chạy)";
  const confirmText = (action: BulkAction): string => {
    if (action === "approve") return `Duyệt ${countText} thành Hoàn thiện?${!allFilter && selectedDrafts ? ` Trong đó ${selectedDrafts} câu đang Nháp; câu đã Hoàn thiện sẽ được bỏ qua.` : " Câu đã Hoàn thiện sẽ được bỏ qua."} Duyệt xong mới chọn được 🌐 Công khai / 🔒 Riêng tư.`;
    if (action === "public") return `Chuyển ${countText} sang 🌐 Công khai? Chỉ câu Hoàn thiện mới đổi; câu Nháp bị bỏ qua${!allFilter && selectedDrafts ? ` (đang chọn ${selectedDrafts} câu Nháp)` : ""}.`;
    if (action === "private") return `Chuyển ${countText} sang 🔒 Riêng tư? Chỉ câu Hoàn thiện mới đổi; câu Nháp bị bỏ qua${!allFilter && selectedDrafts ? ` (đang chọn ${selectedDrafts} câu Nháp)` : ""}.`;
    if (action === "set_level") return `Đổi mức độ của ${countText} sang ${levelLabel(pendingLevel)} (M${pendingLevel})?`;
    if (action === "assign_casio_skills") return `Chọn 1 hoặc nhiều Bài tập nền bấm máy để gán chung cho ${countText} (giữ nguyên các nhóm đã gán trước đó):`;
    if (action === "remove_casio_skills") return `Chọn Bài tập nền bấm máy cần gỡ khỏi ${countText} (để trống nếu muốn gỡ toàn bộ nhóm bấm máy):`;
    return `Xóa vĩnh viễn ${countText} khỏi ngân hàng? Câu đã xóa không khôi phục được.`;
  };
  const [editing, setEditing] = useState<BankQuestion | "new" | null>(null);
  const [quickPreviewVideo, setQuickPreviewVideo] = useState<{ questionId: number; lesson: string; title: string; url: string | null } | null>(null);
  const openQuickPreviewVideo = (question: BankQuestion) => {
    const ext = questionExt(question);
    if (!ext.hasSolutionVideo) return;
    setQuickPreviewVideo({
      questionId: question.id,
      lesson: question.lesson,
      title: ext.solutionVideoTitle || `Video bài giải câu #${question.id}`,
      url: ext.solutionVideoUrl ?? null,
    });
  };
  useEffect(() => {
    if (!quickPreviewVideo) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setQuickPreviewVideo(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quickPreviewVideo]);
  const [openGrades, setOpenGrades] = useState<Set<string>>(new Set());
  const [openChapters, setOpenChapters] = useState<Set<string>>(new Set());
  const [openLessons, setOpenLessons] = useState<Set<string>>(new Set());
  const scrollBeforeEdit = useRef(0);
  const beginEdit = (target: BankQuestion | "new") => { scrollBeforeEdit.current = window.scrollY; setEditing(target); };
  useEffect(() => {
    if (editing) return;
    const y = scrollBeforeEdit.current;
    if (!y) return;
    scrollBeforeEdit.current = 0;
    const restore = () => window.scrollTo(0, y);
    requestAnimationFrame(restore);
    const timer = window.setTimeout(restore, 120);
    return () => window.clearTimeout(timer);
  }, [editing]);
  if (editing) return <BankQuestionForm initial={editing === "new" ? undefined : editing} lessons={data.lessons} onDone={() => setEditing(null)} onOpenQuestion={(question) => beginEdit(question)} />;
  const summary = data.summary;
  const toggle = (set: Set<string>, key: string, apply: (next: Set<string>) => void) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); apply(next); };
  const toggleRowExpand = (id: number) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const grades = [...new Set(summary.groups.map((group) => group.grade))].sort((a, b) => gradeRank(a) - gradeRank(b) || a.localeCompare(b, "vi"));
  const tableScopeKey = "table";
  const tableQuestions = tableData.questions;
  const tableSelectedOnPage = tableQuestions.filter((q) => bulk.isSelected(q.id, tableScopeKey)).length;
  const tableAllOnPageSelected = tableQuestions.length > 0 && tableSelectedOnPage === tableQuestions.length;
  const totalPages = Math.max(1, Math.ceil(tableData.total / tableData.pageSize));
  const rangeStart = tableData.total === 0 ? 0 : (tableData.page - 1) * tableData.pageSize + 1;
  const rangeEnd = Math.min(tableData.total, (tableData.page - 1) * tableData.pageSize + tableQuestions.length);

  return <section className="bank-library">
    <header className="bank-section-head">
      <div>
        <span>
          {summary.approved.toLocaleString("vi-VN")} câu Hoàn thiện
          {summary.draft ? ` · ${summary.draft.toLocaleString("vi-VN")} Nháp` : ""}
          {` · 🌐 Công khai ${(summary.publicCount ?? 0).toLocaleString("vi-VN")}`}
          {(summary.enrolledCount ?? 0) > 0 ? ` · 🎓 Học viên khóa học ${(summary.enrolledCount ?? 0).toLocaleString("vi-VN")}` : ""}
          {(summary.privateCount ?? 0) > 0 ? ` · 🔒 Riêng tư ${(summary.privateCount ?? 0).toLocaleString("vi-VN")}` : ""}
        </span>
      </div>
      <div className="question-actions bank-head-controls">
        <div className="exams-view-toggle" role="group" aria-label="Chế độ xem Ngân hàng câu hỏi">
          <button
            type="button"
            className={viewMode === "table" ? "active" : ""}
            aria-pressed={viewMode === "table"}
            onClick={() => onViewModeChange("table")}
          >
            ☰ Hàng ngang
          </button>
          <button
            type="button"
            className={viewMode === "tree" ? "active" : ""}
            aria-pressed={viewMode === "tree"}
            onClick={() => onViewModeChange("tree")}
          >
            🗂️ Cây bài học
          </button>
        </div>
        <button className="primary" onClick={() => beginEdit("new")}>+ Thêm câu hỏi</button>
      </div>
    </header>
    {hasSelection ? <div className="bulk-bar" role="toolbar" aria-label="Thao tác hàng loạt với câu hỏi đã chọn">
      <span className="bulk-bar-count">{allFilter ? (allFilter.count !== null ? `Đã chọn tất cả ${allFilter.count} câu ${allFilter.label}` : `Đã chọn tất cả câu ${allFilter.label}`) : `Đã chọn ${selectedIds.size} câu`}</span>
      <button type="button" className="secondary" disabled={bulkMut.isPending} onClick={() => askBulk("approve")}>Duyệt</button>
      <button type="button" className="secondary" disabled={bulkMut.isPending} onClick={() => askBulk("public")}>🌐 Công khai</button>
      <button type="button" className="secondary" disabled={bulkMut.isPending} onClick={() => askBulk("private")}>🔒 Riêng tư</button>
      <label className="bulk-level-picker">
        <select
          aria-label="Đổi mức độ hàng loạt"
          value=""
          disabled={bulkMut.isPending}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (v >= 1 && v <= 4) askBulk("set_level", v);
          }}
        >
          <option value="">Đổi mức ▾</option>
          <option value="1">M1 · Nhận biết</option>
          <option value="2">M2 · Thông hiểu</option>
          <option value="3">M3 · Vận dụng</option>
          <option value="4">M4 · Vận dụng cao</option>
        </select>
      </label>
      <button type="button" className="secondary" disabled={bulkMut.isPending} onClick={() => askBulk("assign_casio_skills")}>🧮 Gán nhóm bấm máy</button>
      <button type="button" className="danger" disabled={bulkMut.isPending} onClick={() => askBulk("delete")}>Xóa</button>
      <button type="button" className="text-button" disabled={bulkMut.isPending} onClick={clearSelection}>Bỏ chọn</button>
    </div> : null}
    {pendingAction ? <div className="bulk-confirm-backdrop"><div className="bulk-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="bulk-confirm-title">
      <h3 id="bulk-confirm-title">
        {pendingAction === "approve" ? "Duyệt hàng loạt"
          : pendingAction === "public" ? "Chuyển 🌐 Công khai"
          : pendingAction === "private" ? "Chuyển 🔒 Riêng tư"
          : pendingAction === "set_level" ? `Đổi mức sang M${pendingLevel}`
          : pendingAction === "assign_casio_skills" ? "🧮 Gán nhóm bấm máy hàng loạt"
          : pendingAction === "remove_casio_skills" ? "🧮 Gỡ nhóm bấm máy hàng loạt"
          : "Xóa hàng loạt"}
      </h3>
      <p>{confirmText(pendingAction)}</p>
      {(pendingAction === "assign_casio_skills" || pendingAction === "remove_casio_skills") ? (
        <div className="bulk-casio-picker">
          <div className="row-actions" style={{ marginBottom: 8 }}>
            <button
              type="button"
              className={pendingAction === "assign_casio_skills" ? "primary" : "secondary"}
              onClick={() => setPendingAction("assign_casio_skills")}
            >
              + Gán thêm nhóm
            </button>
            <button
              type="button"
              className={pendingAction === "remove_casio_skills" ? "primary" : "secondary"}
              onClick={() => setPendingAction("remove_casio_skills")}
            >
              − Gỡ bớt nhóm
            </button>
          </div>
          {casioSkills.length === 0 ? (
            <p className="form-note">Chưa có bài tập nền bấm máy nào. Hãy tạo trong tab "🧮 Bài tập nền bấm máy" trước.</p>
          ) : (
            <div className="bulk-casio-checklist">
              {casioSkills.map((skill) => {
                const checked = pendingCasioCodes.includes(skill.code);
                return (
                  <label key={skill.code} className={`bulk-casio-item${checked ? " is-checked" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePendingCasioCode(skill.code)}
                    />
                    <span>
                      <b><MathText text={skill.title} inline allowTables={false} /></b>
                      <small>{typeof skill.topic === "string" && (skill.topic.includes("$") || skill.topic.includes("\\")) ? <MathText>{skill.topic}</MathText> : skill.topic}</small>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
      {pendingAction === "delete" ? <label className="bulk-confirm-ack"><input type="checkbox" checked={deleteAck} onChange={(e) => setDeleteAck(e.target.checked)} /><span>Tôi hiểu {countText} sẽ bị xóa vĩnh viễn và không khôi phục được.</span></label> : null}
      <div className="form-actions">
        <button type="button" className="secondary" disabled={bulkMut.isPending} onClick={() => { setPendingAction(null); setDeleteAck(false); setPendingCasioCodes([]); }}>Hủy</button>
        <button
          type="button"
          className={pendingAction === "delete" ? "danger" : "primary"}
          disabled={
            bulkMut.isPending
            || (pendingAction === "delete" && !deleteAck)
            || (pendingAction === "assign_casio_skills" && pendingCasioCodes.length === 0)
          }
          onClick={() => bulkMut.mutate({
            action: pendingAction,
            targetLevel: pendingAction === "set_level" ? pendingLevel : undefined,
            casioSkillCodes: (pendingAction === "assign_casio_skills" || pendingAction === "remove_casio_skills") ? pendingCasioCodes : undefined,
          })}
        >
          {bulkMut.isPending ? "Đang xử lý…"
            : pendingAction === "approve" ? `Duyệt ${countText}`
            : pendingAction === "public" ? `🌐 Công khai ${countText}`
            : pendingAction === "private" ? `🔒 Riêng tư ${countText}`
            : pendingAction === "set_level" ? `Đổi sang M${pendingLevel} (${countText})`
            : pendingAction === "assign_casio_skills" ? `Gán ${pendingCasioCodes.length} nhóm cho ${countText}`
            : pendingAction === "remove_casio_skills" ? (pendingCasioCodes.length ? `Gỡ ${pendingCasioCodes.length} nhóm khỏi ${countText}` : `Gỡ toàn bộ nhóm khỏi ${countText}`)
            : `Xóa vĩnh viễn ${countText}`}
        </button>
      </div>
    </div></div> : null}
    <div className="question-summary" aria-label="Quy mô ngân hàng câu hỏi">
      <div><span>Đã duyệt công khai</span><strong>{(summary.canonicalApprovedCount ?? summary.approved).toLocaleString("vi-VN")}</strong></div>
      <div><span>Tổng số câu</span><strong>{summary.total.toLocaleString("vi-VN")}</strong></div>
      <div><span>KT2 · PASS</span><strong>{(summary.kt2PassCount ?? 0).toLocaleString("vi-VN")}</strong></div>
      <div><span>KT1 · HOLD</span><strong>{(summary.kt1HoldCount ?? 0).toLocaleString("vi-VN")}</strong></div>
      <div><span>Chưa kiểm</span><strong>{(summary.unauditedCount ?? 0).toLocaleString("vi-VN")}</strong></div>
      {summary.byType.map((item) => <div key={item.questionType}><span>{typeLabels[item.questionType]}</span><strong>{item.count.toLocaleString("vi-VN")}</strong></div>)}
      {summary.byLevel.map((item) => <div key={item.level}><span>{levelLabel(item.level)}</span><strong>{item.count.toLocaleString("vi-VN")}</strong></div>)}
    </div>

    {viewMode === "table" ? (
      <div className="bank-table-panel">
        <div className="bank-table-toolbar">
          <div className="bank-sort-pills" role="group" aria-label="Sắp xếp danh sách câu hỏi">
            <span className="bank-sort-label">Sắp xếp:</span>
            {([
              ["newest", "Mới nhất"],
              ["draft_first", "Câu nháp lên đầu"],
              ["grade_lesson", "Khối / Bài"],
              ["level", "Mức độ"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`bank-sort-btn${tableData.sortBy === key ? " active" : ""}`}
                aria-pressed={tableData.sortBy === key}
                onClick={() => tableData.onSortChange(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="bank-page-meta">
            <span>
              {tableData.isLoading
                ? "Đang tải câu hỏi…"
                : tableData.total > 0
                  ? `Hiện ${rangeStart}–${rangeEnd} / ${tableData.total.toLocaleString("vi-VN")} câu`
                  : "0 câu khớp bộ lọc"}
              {tableData.isFetching && !tableData.isLoading ? " · đang cập nhật…" : ""}
            </span>
            <label className="bank-pagesize-select">
              <span>Mỗi trang</span>
              <select
                aria-label="Số câu mỗi trang"
                value={tableData.pageSize}
                onChange={(e) => tableData.onPageSizeChange((Number(e.target.value) === 50 ? 50 : 30))}
              >
                <option value={30}>30</option>
                <option value={50}>50</option>
              </select>
            </label>
          </div>
        </div>

        {tableAllOnPageSelected && !allFilter && tableData.total > tableQuestions.length ? (
          <p className="bulk-all-banner">
            Đã chọn {tableQuestions.length} câu trên trang hiện tại.{" "}
            <button
              type="button"
              className="text-button"
              onClick={() =>
                bulk.selectAllFilter(
                  bulkFilter ?? {},
                  tableData.total,
                  filtersActive ? "khớp bộ lọc" : "trong ngân hàng",
                  tableScopeKey,
                )
              }
            >
              Chọn tất cả {tableData.total} câu {filtersActive ? "khớp bộ lọc" : "trong ngân hàng"}
            </button>
          </p>
        ) : null}

        {tableData.error ? (
          <p className="error">{tableData.error}</p>
        ) : tableData.isLoading ? (
          <div className="bank-loading-skeleton" data-bank-loading-skeleton="true" role="status" aria-live="polite">
            <div className="bank-loading-label">Đang tải danh sách câu hỏi…</div>
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="bank-skeleton-row">
                <span className="bank-skeleton-bar w-prompt" />
                <span className="bank-skeleton-bar w-meta" />
                <span className="bank-skeleton-bar w-pill" />
              </div>
            ))}
          </div>
        ) : tableQuestions.length === 0 ? (
          <div className="inline-empty">
            <b>Chưa có câu hỏi phù hợp.</b>
            <span>
              {filtersActive ? "Hãy thử bỏ bớt bộ lọc hoặc thêm câu hỏi mới." : "Thêm câu đầu tiên bằng nút phía trên."}
            </span>
            {filtersActive ? (
              <button type="button" className="secondary" onClick={onClearFilters}>Xóa bộ lọc</button>
            ) : null}
          </div>
        ) : (
          <>
            <div className="bank-flat-table-wrap">
              <table className="bank-flat-table">
                <thead>
                  <tr>
                    <th className="bank-col-check">
                      <input
                        type="checkbox"
                        className="bulk-check-input"
                        checked={tableAllOnPageSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = tableSelectedOnPage > 0 && !tableAllOnPageSelected;
                        }}
                        onChange={(e) => bulk.selectShown(tableQuestions, e.target.checked, tableScopeKey)}
                        aria-label={`Chọn tất cả ${tableQuestions.length} câu trang hiện tại`}
                      />
                    </th>
                    <th className="bank-col-prompt">Tóm tắt đề bài</th>
                    <th className="bank-col-lesson">Khối · Bài học</th>
                    <th className="bank-col-type">Dạng câu</th>
                    <th className="bank-col-level">Mức</th>
                    <th className="bank-col-status">Trạng thái &amp; Phạm vi</th>
                    <th className="bank-col-video">Video giải</th>
                    <th className="bank-col-actions">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {tableQuestions.map((question) => (
                    <BankQuestionFlatRow
                      key={question.id}
                      question={question}
                      expanded={expandedRowIds.has(question.id)}
                      onToggleExpand={() => toggleRowExpand(question.id)}
                      onEdit={() => beginEdit(question)}
                      onSetCasioAnchor={onSetCasioAnchor}
                      onPreviewVideo={openQuickPreviewVideo}
                      casioTitleByCode={casioTitleByCode}
                      bulk={bulk}
                      shown={tableQuestions}
                      scopeKey={tableScopeKey}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <nav className="bank-pagination" aria-label="Phân trang ngân hàng câu hỏi">
                <button
                  type="button"
                  className="secondary bank-page-btn"
                  disabled={tableData.page <= 1 || tableData.isFetching}
                  onClick={() => tableData.onPageChange(tableData.page - 1)}
                >
                  ‹ Trước
                </button>
                <div className="bank-page-numbers">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                    .filter((p) => p === 1 || p === totalPages || Math.abs(p - tableData.page) <= 2)
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      return (
                        <Fragment key={p}>
                          {prev !== undefined && p - prev > 1 ? <span className="bank-page-dots">…</span> : null}
                          <button
                            type="button"
                            className={`bank-page-num${p === tableData.page ? " active" : ""}`}
                            aria-current={p === tableData.page ? "page" : undefined}
                            disabled={tableData.isFetching}
                            onClick={() => tableData.onPageChange(p)}
                          >
                            {p}
                          </button>
                        </Fragment>
                      );
                    })}
                </div>
                <button
                  type="button"
                  className="secondary bank-page-btn"
                  disabled={tableData.page >= totalPages || tableData.isFetching}
                  onClick={() => tableData.onPageChange(tableData.page + 1)}
                >
                  Sau ›
                </button>
                <span className="bank-page-summary">Trang {tableData.page}/{totalPages}</span>
              </nav>
            ) : null}
          </>
        )}
      </div>
    ) : filtersActive ? <>
      <div className="results-head"><b>Kết quả tìm kiếm / lọc</b><span>{results?.isLoading ? "Đang tải kết quả lọc…" : `Đang hiện ${results?.questions.length ?? 0}/${results?.total ?? 0} câu khớp bộ lọc`}</span><button type="button" className="text-button" onClick={onClearFilters}>Xóa bộ lọc — duyệt theo cây</button></div>
      {results?.error ? <p className="error">{results.error}</p> : results?.isLoading ? (
        <div className="bank-loading-skeleton" data-bank-loading-skeleton="true" role="status" aria-live="polite">
          <div className="bank-loading-label">Đang tải danh sách câu hỏi…</div>
          {[1, 2, 3].map((n) => (
            <div key={n} className="bank-skeleton-row">
              <span className="bank-skeleton-bar w-prompt" />
              <span className="bank-skeleton-bar w-meta" />
            </div>
          ))}
        </div>
      ) : results && results.questions.length ? <><BulkSelectRow shown={results.questions} bulk={bulk} scopeKey="results" allFilter={bulkFilter} allFilterCount={bulkTotal} allFilterLabel="khớp bộ lọc" /><div className="bank-question-list">{results.questions.map((question) => <QuestionCard key={question.id} question={question} onEdit={() => beginEdit(question)} onSetCasioAnchor={onSetCasioAnchor} onPreviewVideo={openQuickPreviewVideo} casioTitleByCode={casioTitleByCode} bulk={bulk} shown={results.questions} scopeKey="results" />)}</div><p className="load-more-line"><span>Đang hiện {results.questions.length}/{results.total} câu.</span>{results.hasMore ? <button type="button" className="secondary" onClick={results.onLoadMore} disabled={results.loadingMore}>{results.loadingMore ? "Đang tải thêm…" : `Tải thêm ${PAGE_SIZE} câu`}</button> : null}</p></> : <div className="inline-empty"><b>Chưa có câu hỏi phù hợp.</b><span>Thêm câu đầu tiên hoặc bỏ bớt bộ lọc.</span></div>}
    </> : <>
      <details className="bank-help section-intro"><summary>Câu hỏi sắp theo cây Khối → Chương → Bài học — bấm để xem hướng dẫn.</summary><p>Mọi nhóm đều đang thu gọn, mỗi nút hiện sẵn số câu để bạn bấm mở đúng nhóm cần xem; câu trong bài tải theo từng đợt {PAGE_SIZE} câu. Muốn tìm nhanh theo nội dung, hãy dùng ô tìm kiếm và các bộ lọc phía trên: kết quả cũng hiện theo từng đợt.</p></details>
      {grades.length ? <div className="question-tree">{grades.map((grade) => {
        const gradeGroups = summary.groups.filter((group) => group.grade === grade);
        const gradeCount = gradeGroups.reduce((sum, group) => sum + group.count, 0);
        const gradeOpen = openGrades.has(grade);
        const chapters: { chapter: string; items: typeof gradeGroups }[] = [];
        for (const group of gradeGroups) { const bucket = chapters.find((item) => item.chapter === group.chapter); if (bucket) bucket.items.push(group); else chapters.push({ chapter: group.chapter, items: [group] }); }
        return <section className="tree-grade" key={grade}>
          <button type="button" className="tree-toggle grade" aria-expanded={gradeOpen} aria-label={`${gradeOpen ? "Thu gọn" : "Mở"} khối ${grade}`} onClick={() => toggle(openGrades, grade, setOpenGrades)}><span className="tree-caret" aria-hidden="true">{gradeOpen ? "▾" : "▸"}</span><b>{grade}</b><span className="tree-count">{gradeCount} câu · {gradeGroups.length} bài</span></button>
          {gradeOpen ? <div className="tree-children">{chapters.map(({ chapter, items }) => {
            const chapterKey = `${grade}\u0000${chapter}`;
            const chapterCount = items.reduce((sum, group) => sum + group.count, 0);
            const chapterOpen = !chapter || openChapters.has(chapterKey);
            return <div className="tree-chapter" key={chapterKey}>
              {chapter ? <button type="button" className="tree-toggle chapter" aria-expanded={chapterOpen} aria-label={`${chapterOpen ? "Thu gọn" : "Mở"} ${chapter} của ${grade}`} onClick={() => toggle(openChapters, chapterKey, setOpenChapters)}><span className="tree-caret" aria-hidden="true">{chapterOpen ? "▾" : "▸"}</span><b>{chapter}</b><span className="tree-count">{chapterCount} câu · {items.length} bài</span></button> : null}
              {chapterOpen ? <div className="tree-lessons">{items.map((group) => {
                const lessonKey = `${grade}\u0000${group.lesson}`;
                const lessonOpen = openLessons.has(lessonKey);
                return <div className="tree-lesson" key={lessonKey}>
                  <button type="button" className="tree-toggle lesson" aria-expanded={lessonOpen} aria-label={`${lessonOpen ? "Thu gọn" : "Mở"} bài ${group.lesson}`} onClick={() => toggle(openLessons, lessonKey, setOpenLessons)}><span className="tree-caret" aria-hidden="true">{lessonOpen ? "▾" : "▸"}</span><span className="tree-lesson-name">{group.lesson}</span><span className="tree-count">{group.count} câu{group.draftCount ? ` · ${group.draftCount} Nháp` : ""}</span></button>
                  {lessonOpen ? <LessonQuestionPages grade={grade} lesson={group.lesson} onEdit={(question) => beginEdit(question)} onSetCasioAnchor={onSetCasioAnchor} onPreviewVideo={openQuickPreviewVideo} casioTitleByCode={casioTitleByCode} bulk={bulk} /> : null}
                </div>;
              })}</div> : null}
            </div>;
          })}</div> : null}
        </section>;
      })}</div> : <div className="inline-empty"><b>Chưa có câu hỏi nào.</b><span>Thêm câu đầu tiên bằng nút phía trên.</span></div>}
    </>}
    {quickPreviewVideo ? (
      <div
        className="discard-backdrop"
        onClick={(e) => { if (e.target === e.currentTarget) setQuickPreviewVideo(null); }}
      >
        <div className="discard-dialog bank-quick-video-modal" role="dialog" aria-modal="true" aria-labelledby="quick-video-title">
          <header className="bank-quick-video-head">
            <div>
              <span className="bank-quick-video-sub">Câu #{quickPreviewVideo.questionId} · {quickPreviewVideo.lesson}</span>
              <h3 id="quick-video-title">🎬 {typeof quickPreviewVideo.title === "string" && (quickPreviewVideo.title.includes("$") || quickPreviewVideo.title.includes("\\")) ? <MathText>{quickPreviewVideo.title}</MathText> : quickPreviewVideo.title}</h3>
            </div>
            <button type="button" className="text-button" onClick={() => setQuickPreviewVideo(null)}>✕ Đóng</button>
          </header>
          {quickPreviewVideo.url ? (
            <div className="video-shell">
              <EmbedVideoPlayer src={quickPreviewVideo.url} title={quickPreviewVideo.title} />
            </div>
          ) : (
            <p className="form-note">Video bài giải chưa có đường dẫn phát trực tiếp — hãy mở “Sửa” câu hỏi để kiểm tra lại video.</p>
          )}
        </div>
      </div>
    ) : null}
  </section>;
}

const TEX_CODE_SAMPLE = `\\textbf{Câu 1.} Cho hàm số $y=\\sin x$. Khẳng định nào sau đây đúng?
\\choiceFour{Hàm số là hàm chẵn.}{\\textbf{Hàm số là hàm lẻ.}}{Hàm số đồng biến trên $\\mathbb{R}$.}{Hàm số có tập giá trị $[0;1]$.}

\\textbf{Câu 2.} Nghiệm của phương trình $\\sin x = 0$ là:
\\choiceTwo{$x=\\dfrac{\\pi}{2}+k\\pi$}{$x=k2\\pi$}{$x=\\dfrac{\\pi}{2}+k2\\pi$}{$x=k\\pi$}
Đáp án: D

\\textbf{Câu 3.} Điều kiện của tham số $m$ để phương trình $\\sin x = m$ có nghiệm là:
\\choiceTwo{$-1 \\le m \\le 1$}{$m \\le 1$}{$m \\ge 1$}{$m \\ne 0$}

\\textbf{Câu 4.} \\textbf{(NB)} Hàm số $y = x^4 - 2x^2 + 3$ có bao nhiêu điểm cực trị?
\\begin{tasks}(4)
    \\task $1$
    \\task $2$
    \\task $3$
    \\task $0$
\\end{tasks}
\\noindent \\textbf{Lời giải chi tiết:} \\\\
Hàm số bậc bốn trùng phương có $a = 1 > 0$, $b = -2 < 0$ nên $a \\cdot b < 0$. Do đó hàm số có 3 điểm cực trị. \\\\
\\textbf{Chọn C.}

\\textbf{Câu 5.} Cho hàm số $y = x^2$.
\\begin{enumerate}[label=\\alph*)]
    \\item \\textbf{(NB)} Tập xác định của hàm số là $\\mathbb{R}$.
    \\item \\textbf{(TH)} Hàm số đồng biến trên khoảng $(0; +\\infty)$.
    \\item \\textbf{(TH)} Giá trị nhỏ nhất của hàm số bằng $1$.
    \\item \\textbf{(VDT)} Đồ thị hàm số đi qua điểm $(2; 4)$.
\\end{enumerate}
\\noindent \\textbf{Lời giải chi tiết:} \\\\
a) \\textbf{ĐÚNG.} Hàm đa thức xác định trên $\\mathbb{R}$. \\\\
b) \\textbf{ĐÚNG.} $y' = 2x > 0$ trên $(0; +\\infty)$. \\\\
c) \\textbf{SAI.} Giá trị nhỏ nhất của hàm số bằng $0$ tại $x = 0$. \\\\
d) \\textbf{ĐÚNG.} $2^2 = 4$ nên đồ thị đi qua điểm $(2; 4)$.

\\textbf{Câu 6.} \\textbf{(TH)} Cho hàm số $f(x) = x^3 - 3x$. Tính $f'(1)$.
Đáp án: $0$
\\noindent \\textbf{Lời giải chi tiết:} \\\\
Ta có $f'(x) = 3x^2 - 3$. Thay $x = 1$ được $f'(1) = 3 \\cdot 1^2 - 3 = 0$.

BẢNG ĐÁP ÁN
1. B   2. D   3. A`;

// ===== Giao diện tải file kiểu Drive cho Nhập từ nguồn =====
// File thả / dán / chọn vào chỉ nằm ở phía trình duyệt kèm trạng thái xử lý
// của chính nó; khi phân tích, từng file vẫn đi qua ĐÚNG đường nhập hiện có
// (analyzeQuestionSource) và ra bản nháp chờ duyệt như cũ.
type DriveItem = {
  id: string;
  file: File;
  name: string;
  size: number;
  kind: "image" | "pdf";
  previewUrl: string | null;
  status: "ready" | "analyzing" | "done" | "error";
  progress: number;
  error: string;
  draftsCount?: number;
};

let driveSeq = 0;
const driveId = () => `drive-${Date.now()}-${(driveSeq += 1)}-${Math.random().toString(36).slice(2, 7)}`;

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
};

// Câu không phải Toán mà máy chủ đã bỏ qua khi tách nguồn (hợp đồng
// analyzeQuestionSource.skippedNonMath — đọc phòng thủ như bên
// ExamLibrary để biên dịch được cả khi trường chưa có).
type SkippedNonMath = { count: number; items: Array<{ number: number; subject: string; preview: string }> };
function skippedFromResult(result: unknown): SkippedNonMath | null {
  const value = (result as { skippedNonMath?: SkippedNonMath } | null | undefined)?.skippedNonMath;
  if (!value || typeof value.count !== "number" || value.count <= 0) return null;
  return { count: value.count, items: Array.isArray(value.items) ? value.items : [] };
}
function mergeSkipped(current: SkippedNonMath | null, incoming: SkippedNonMath | null): SkippedNonMath | null {
  if (!incoming) return current;
  if (!current) return incoming;
  const items = [...current.items];
  for (const item of incoming.items) {
    if (!items.some((entry) => entry.number === item.number && entry.subject === item.subject && entry.preview === item.preview)) items.push(item);
  }
  return { count: current.count + incoming.count, items };
}
function formatSkippedNote(skipped: SkippedNonMath): string {
  const shown = skipped.items.slice(0, 6).map((item) => `Câu ${item.number} (${item.subject})`).join(", ");
  const extra = skipped.items.length > 6 ? ` và ${skipped.items.length - 6} câu nữa` : "";
  return `Đã bỏ qua ${skipped.count} câu không phải Toán${shown ? `: ${shown}${extra}` : ""} — các câu này không đưa vào bản nháp.`;
}

function validateDriveFile(file: File): { ok: true; kind: "image" | "pdf" } | { ok: false; error: string } {
  const isPdf = file.type === "application/pdf" || file.name.toLocaleLowerCase("vi").endsWith(".pdf");
  if (isPdf) {
    if (file.size > 20 * 1024 * 1024) return { ok: false, error: `File PDF “${file.name}” vượt quá 20 MB.` };
    return { ok: true, kind: "pdf" };
  }
  if (file.type === "image/jpeg" || file.type === "image/png") {
    if (file.size > 10 * 1024 * 1024) return { ok: false, error: `Ảnh “${file.name}” vượt quá 10 MB.` };
    return { ok: true, kind: "image" };
  }
  return { ok: false, error: `File “${file.name || "vừa thêm"}” không đúng định dạng — chỉ nhận ảnh JPG/PNG hoặc file PDF.` };
}

function driveStatusLabel(item: DriveItem): string {
  if (item.status === "analyzing") return `Đang phân tích… ${item.progress}%`;
  if (item.status === "done") return item.draftsCount ? `Đã xong · tách được ${item.draftsCount} câu` : "Đã xong";
  if (item.status === "error") return "Lỗi — xem lý do ở dưới";
  return "Sẵn sàng phân tích";
}

function ImportQuestions({ lessons, onDraft, isTeacher = false }: { lessons: BankLesson[]; isTeacher?: boolean; onDraft: (drafts: ImportDraft[], grade: string, source: string, focusLesson?: string, skippedNote?: string) => void }) {
  const [kind, setKind] = useState<"image" | "pdf" | "tex">(isTeacher ? "tex" : "image");
  // Nguồn TeX có hai cách xử lý để giáo viên tự chọn: AI tự giải/phân loại,
  // hoặc tách thuần bằng code (không gọi AI, đáp án lấy từ đánh dấu sẵn).
  const [parseMode, setParseMode] = useState<"ai" | "code">(isTeacher ? "code" : "ai");
  const [driveFiles, setDriveFiles] = useState<DriveItem[]>([]);
  const [texFile, setTexFile] = useState<File | null>(null);
  const [texText, setTexText] = useState("");
  // Khối lớp và bài học đều lấy từ danh mục bài học đã nhập — không còn
  // danh sách cứng: khối nào chưa có bài học thì không hiện ở đây.
  const availableGrades = gradeOptions(lessons);
  const [grade, setGrade] = useState(() => availableGrades[0] ?? "");
  const [focusLesson, setFocusLesson] = useState("");
  const effectiveGrade = availableGrades.includes(grade) ? grade : (availableGrades[0] ?? "");
  const lessonsForGrade = lessons.filter((item) => item.grade === effectiveGrade);
  const effectiveFocusLesson = lessonsForGrade.some((item) => item.title === focusLesson) ? focusLesson : "";
  const [fileError, setFileError] = useState("");
  const [analyzeError, setAnalyzeError] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const driveInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<string | null>(null);
  const progressTimers = useRef(new Map<string, ReturnType<typeof setInterval>>());
  const objectUrls = useRef(new Set<string>());
  const previewItem = driveFiles.find((item) => item.id === previewId) ?? null;
  useEffect(() => {
    const timers = progressTimers.current;
    const urls = objectUrls.current;
    return () => { timers.forEach((timer) => clearInterval(timer)); urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, []);
  const setDriveItem = (id: string, patch: Partial<DriveItem>) => setDriveFiles((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const addFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    const errors: string[] = [];
    const items: DriveItem[] = [];
    for (const file of incoming) {
      const check = validateDriveFile(file);
      if (!check.ok) { errors.push(check.error); continue; }
      const previewUrl = URL.createObjectURL(file);
      objectUrls.current.add(previewUrl);
      const fallbackName = check.kind === "pdf" ? `tai-lieu-${Date.now()}.pdf` : `anh-dan-${Date.now()}.png`;
      items.push({ id: driveId(), file, name: file.name || fallbackName, size: file.size, kind: check.kind, previewUrl, status: "ready", progress: 0, error: "" });
    }
    if (items.length) setDriveFiles((current) => [...current, ...items]);
    setFileError(errors.join(" "));
  };
  const onDriveDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  };
  const onDrivePaste = (event: ClipboardEvent<HTMLElement>) => {
    if (kind === "tex") return;
    const fromItems = Array.from(event.clipboardData.items).filter((item) => item.kind === "file").map((item) => item.getAsFile()).filter((file): file is File => file !== null);
    const files = fromItems.length ? fromItems : Array.from(event.clipboardData.files);
    if (files.length) { event.preventDefault(); addFiles(files); }
  };
  const onDrivePick = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };
  const removeDriveFile = (id: string) => {
    setDriveFiles((current) => {
      const item = current.find((entry) => entry.id === id);
      if (item?.previewUrl) { URL.revokeObjectURL(item.previewUrl); objectUrls.current.delete(item.previewUrl); }
      return current.filter((entry) => entry.id !== id);
    });
    setPreviewId((current) => current === id ? null : current);
  };
  const startReplace = (id: string) => { replaceTargetRef.current = id; replaceInputRef.current?.click(); };
  const onReplacePick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = "";
    const id = replaceTargetRef.current;
    replaceTargetRef.current = null;
    if (!picked || !id) return;
    const check = validateDriveFile(picked);
    if (!check.ok) { setFileError(check.error); return; }
    setFileError("");
    setDriveFiles((current) => current.map((item) => {
      if (item.id !== id) return item;
      if (item.previewUrl) { URL.revokeObjectURL(item.previewUrl); objectUrls.current.delete(item.previewUrl); }
      const previewUrl = URL.createObjectURL(picked);
      objectUrls.current.add(previewUrl);
      return { ...item, file: picked, name: picked.name || item.name, size: picked.size, kind: check.kind, previewUrl, status: "ready", progress: 0, error: "", draftsCount: undefined };
    }));
  };
  const chooseTexFile = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!picked) { setTexFile(null); return; }
    const lower = picked.name.toLocaleLowerCase("vi");
    if (!lower.endsWith(".tex") && !lower.endsWith(".txt")) {
      setFileError(`"${picked.name}" — chỉ nhận tệp .tex hoặc .txt.`);
      setTexFile(null);
      return;
    }
    setFileError("");
    setTexFile(picked);
  };
  const switchKind = (next: "image" | "pdf" | "tex") => { setKind(next); setFileError(""); setAnalyzeError(""); };
  const runAnalyze = async (only?: DriveItem[]) => {
    if (analyzing) return;
    setAnalyzeError("");
    setFileError("");
    if (kind === "tex" && !only) {
      setAnalyzing(true);
      try {
        let source = texText.trim();
        if (!source && texFile) source = (await texFile.text()).trim();
        if (source.length < 10) throw new Error("Hãy dán nguồn TeX của câu hỏi hoặc chọn file .tex.");
        const result = await api.analyzeQuestionSource({ sourceKind: "tex", texSource: source, parseMode, gradeHint: effectiveGrade || undefined, lessonHint: effectiveFocusLesson || undefined });
        const skipped = skippedFromResult(result);
        const skippedNote = skipped ? formatSkippedNote(skipped) : undefined;
        const texToastBase = parseMode === "code" ? "Tách thuần bằng code, không dùng AI. Câu nào chưa đánh dấu đáp án trong nguồn thì hãy chọn đáp án đúng khi duyệt." : result.drafts.length > 1 ? "Mỗi câu là một bản nháp riêng bên dưới — kiểm tra, chọn bài học rồi duyệt từng câu hoặc duyệt tất cả." : "Hãy kiểm tra đề bài, đáp án và lời giải rồi phê duyệt để đưa vào ngân hàng.";
        toast.success(`Đã tách được ${result.drafts.length} câu hỏi`, skippedNote ? `${texToastBase} ${skippedNote}` : texToastBase);
        onDraft(result.drafts, effectiveGrade, result.sourceDescription, effectiveFocusLesson || undefined, skippedNote);
      } catch (error) {
        setAnalyzeError(formatActionError(error));
        toast.fromError(error, "Không đọc được nguồn câu hỏi");
      } finally { setAnalyzing(false); }
      return;
    }
    const targets = only ?? driveFiles.filter((item) => item.status !== "done");
    const effective = targets.length ? targets : driveFiles;
    if (!effective.length) { setFileError("Hãy kéo thả, dán (Ctrl+V) hoặc bấm chọn ít nhất một ảnh/PDF trước."); return; }
    setAnalyzing(true);
    const allDrafts: ImportDraft[] = [];
    const descriptions: string[] = [];
    let skipped: SkippedNonMath | null = null;
    let failures = 0;
    try {
      for (const item of effective) {
        setDriveItem(item.id, { status: "analyzing", progress: 6, error: "" });
        const timer = setInterval(() => {
          setDriveFiles((current) => current.map((entry) => entry.id === item.id && entry.status === "analyzing" ? { ...entry, progress: Math.min(88, entry.progress + 6) } : entry));
        }, 450);
        progressTimers.current.set(item.id, timer);
        try {
          const encoded = await fileToBase64(item.file);
          const result = await api.analyzeQuestionSource({ sourceKind: item.kind, dataBase64: encoded.dataBase64, mimeType: encoded.mimeType, parseMode: "ai", gradeHint: effectiveGrade || undefined, lessonHint: effectiveFocusLesson || undefined });
          allDrafts.push(...result.drafts);
          descriptions.push(result.sourceDescription);
          skipped = mergeSkipped(skipped, skippedFromResult(result));
          setDriveItem(item.id, { status: "done", progress: 100, draftsCount: result.drafts.length });
        } catch (error) {
          failures += 1;
          // Bóc lý do thật khỏi cụm kỹ thuật của SDK — xem ghi chú
          // tương tự ở ExamLibrary (sự cố "failed: 500" vô nghĩa).
          setDriveItem(item.id, { status: "error", progress: 0, error: formatActionError(error) });
        } finally {
          clearInterval(timer);
          progressTimers.current.delete(item.id);
        }
      }
      if (!allDrafts.length) throw new Error("Không tách được câu hỏi nào từ các file đã chọn — xem lý do lỗi ở từng file trong lưới rồi thử lại.");
      if (failures) toast.error("Một số file chưa phân tích được", `${failures} file bị lỗi (xem lý do trong lưới). ${allDrafts.length} câu từ các file còn lại vẫn được đưa vào bản nháp chờ duyệt.`);
      else toast.success(`Đã tách được ${allDrafts.length} câu hỏi`, skipped ? `${formatSkippedNote(skipped)} ${allDrafts.length > 1 ? "Mỗi câu là một bản nháp riêng bên dưới — kiểm tra, chọn bài học rồi duyệt từng câu hoặc duyệt tất cả." : "Hãy kiểm tra đề bài, đáp án và lời giải rồi phê duyệt để đưa vào ngân hàng."}` : allDrafts.length > 1 ? "Mỗi câu là một bản nháp riêng bên dưới — kiểm tra, chọn bài học rồi duyệt từng câu hoặc duyệt tất cả." : "Hãy kiểm tra đề bài, đáp án và lời giải rồi phê duyệt để đưa vào ngân hàng.");
      onDraft(allDrafts, effectiveGrade, descriptions.join(" + ") || "file đã chọn", effectiveFocusLesson || undefined, skipped ? formatSkippedNote(skipped) : undefined);
    } catch (error) {
      setAnalyzeError(formatActionError(error));
      toast.fromError(error, "Không đọc được nguồn câu hỏi");
    } finally { setAnalyzing(false); }
  };
  return <section className="import-panel" onPaste={onDrivePaste}>
    <header className="bank-section-head"><div><span>Đọc nguồn · nhận diện dạng · soạn bản nháp</span><h2>Nhập câu hỏi từ nguồn ngoài</h2></div></header>
    <p className="section-intro">{isTeacher ? "Dịch vụ cơ bản: nhập đề bằng nguồn TeX theo Cách 2 tách thuần code (không dùng AI); phân tích ảnh/PDF bằng AI không thuộc dịch vụ cơ bản. " : ""}Chụp ảnh, tải file PDF chứa đề hoặc dán nguồn TeX — nguồn có bao nhiêu câu, hệ thống tách hết bấy nhiêu câu (dán cả một đề nhiều câu bằng TeX cũng được), tự nhận diện từng câu thuộc dạng trắc nghiệm 4 phương án, Đúng/Sai 4 ý, trả lời ngắn hay tự luận, rồi soạn sẵn đề bài, đáp án và lời giải thành <b>các bản nháp chờ duyệt</b>. Bản nháp chỉ vào ngân hàng đề (và được dùng để sinh đề) sau khi bạn kiểm tra và bấm phê duyệt. Riêng nguồn TeX có <b>hai cách xử lý</b> để bạn tự chuyển đổi: để AI tự giải &amp; phân loại, hoặc tách thuần bằng code — không dùng AI chút nào. Đường AI chạy theo chuỗi đã cấu hình ở mục <b>Cài đặt AI</b> — cần cầu nối Gemini Web hoặc API key. App chỉ nhận câu Toán: câu thuộc môn khác trong nguồn sẽ bị bỏ qua và báo lại số câu đã bỏ, không lặng lẽ xóa.</p>
    <div className="status-chips" role="group" aria-label="Chọn loại nguồn">
      {isTeacher ? null : <><button type="button" className={kind === "image" ? "active" : ""} onClick={() => switchKind("image")}>Ảnh chụp</button>
      <button type="button" className={kind === "pdf" ? "active" : ""} onClick={() => switchKind("pdf")}>File PDF</button></>}
      <button type="button" className={kind === "tex" ? "active" : ""} onClick={() => switchKind("tex")}>Nguồn TeX</button>
    </div>
    <div className="import-body">
      <label><span>Khối lớp đang soạn (gợi ý cho hệ thống)</span><select value={effectiveGrade} onChange={(e) => { setGrade(e.target.value); setFocusLesson(""); }} disabled={!availableGrades.length}>{availableGrades.length ? availableGrades.map((item) => <option key={item} value={item}>{item}</option>) : <option value="">Chưa có khối/danh mục nào trong danh mục bài học</option>}</select><small>Danh sách này lấy từ các khối/danh mục có bài học thật trong thẻ <b>Bài học</b> ({lessons.length} bài đã nhập) — thêm bài học ở khối mới là khối đó tự xuất hiện ở đây.</small></label>
      <label><span>Bài học đang soạn (không bắt buộc) — sổ theo chương</span><select value={effectiveFocusLesson} onChange={(e) => setFocusLesson(e.target.value)} disabled={!lessonsForGrade.length}><option value="">Chưa chọn — hệ thống tự xác định khối và bài theo nội dung từng câu</option><LessonOptions lessons={lessonsForGrade} /></select><small>{lessonsForGrade.length ? `${lessonsForGrade.length} bài thuộc ${effectiveGrade}, sổ xuống theo từng chương với các bài của chương nằm liền bên dưới — chọn đúng bài nếu bạn đã biết câu hỏi thuộc bài nào, hệ thống sẽ ưu tiên gắn bản nháp vào bài đó; để trống thì hệ thống tự đối chiếu toàn bộ danh mục cả ba khối.` : "Khối này chưa có bài học nào — hãy thêm bài học ở thẻ Bài học trước."}</small></label>
      {kind !== "tex" ? <div className="drive-wrap">
        <div className={`drive-dropzone${dragging ? " dragging" : ""}`} role="button" tabIndex={0} aria-label="Vùng thả ảnh và PDF — kéo thả file vào đây, dán bằng Ctrl+V, hoặc bấm để chọn file" onClick={() => driveInputRef.current?.click()} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); driveInputRef.current?.click(); } }} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDriveDrop}>
          <svg className="drive-icon" viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 1 1 .6-8.96A5.5 5.5 0 0 1 18.3 11 3.8 3.8 0 0 1 17.5 18H7z" /><path d="M12 12v7" /><path d="m9.5 14.5 2.5-2.5 2.5 2.5" /></svg>
          <b>Kéo thả ảnh/PDF vào đây hoặc Ctrl+V</b>
          <span>Bấm vào vùng này để chọn nhiều file cùng lúc. Ảnh JPG/PNG tối đa 10 MB — chụp rõ cả đề và các phương án/ý, ảnh có nhiều câu thì hệ thống tách từng câu. PDF tối đa 20 MB, tối đa 30 trang đầu: hệ thống tách PDF theo từng trang, mỗi trang một lượt AI (Gemini chạy song song trên các API key khác nhau; khi chỉ có Groq hoặc OpenRouter thì lần lượt từng trang theo giới hạn gói miễn phí) rồi ráp lại theo thứ tự trang (câu bị tách ngang hai trang được nối lại, bảng đáp án trong tài liệu được áp theo số câu).</span>
          <span className="drive-pick-btn">Chọn file từ máy</span>
        </div>
        <input ref={driveInputRef} type="file" multiple accept="image/jpeg,image/png,application/pdf,.pdf" className="tex-file-input" aria-label="Chọn ảnh hoặc PDF để nhập câu hỏi" onChange={onDrivePick} />
        <input ref={replaceInputRef} type="file" accept="image/jpeg,image/png,application/pdf,.pdf" className="tex-file-input" aria-label="Chọn file thay thế" onChange={onReplacePick} />
        {driveFiles.length ? <div className="drive-grid" aria-label="Danh sách file đã chọn">
          {driveFiles.map((item) => <article className="drive-card" key={item.id}>
            <button type="button" className="drive-thumb" aria-label={`Xem trước file ${item.name}`} onClick={() => setPreviewId(item.id)}>
              {item.kind === "image" && item.previewUrl ? <img src={item.previewUrl} alt={`Xem trước ${item.name}`} /> : <span className="drive-pdf-icon" aria-hidden="true">PDF</span>}
            </button>
            <div className="drive-meta">
              <b title={item.name}>{item.name}</b>
              <span>{formatBytes(item.size)} · {item.kind === "image" ? "Ảnh" : "PDF"}</span>
              <span className={`drive-status ${item.status}`}>{driveStatusLabel(item)}</span>
              {item.status === "analyzing" || item.status === "done" ? <span className="drive-progress" role="progressbar" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`Tiến độ xử lý ${item.name}`}><i style={{ width: `${item.progress}%` }} /></span> : null}
              {item.status === "error" && item.error ? <span className="drive-error">{item.error}</span> : null}
            </div>
            <div className="drive-actions">
              <button type="button" className="secondary" aria-label={`Xem trước ${item.name}`} onClick={() => setPreviewId(item.id)}>Xem trước</button>
              <button type="button" className="secondary" aria-label={`Thay file ${item.name}`} onClick={() => startReplace(item.id)}>Thay file</button>
              <button type="button" className="secondary" aria-label={`Phân tích file ${item.name}`} disabled={analyzing} onClick={() => void runAnalyze([item])}>Phân tích file này</button>
              <button type="button" className="danger" aria-label={`Xóa file ${item.name} khỏi danh sách`} onClick={() => removeDriveFile(item.id)}>Xóa</button>
            </div>
          </article>)}
        </div> : <p className="form-note">Chưa có file nào — kéo thả, dán (Ctrl+V) hoặc bấm vào vùng trên để thêm ảnh/PDF. File vẫn đi qua cùng đường phân tích hiện có và ra bản nháp chờ duyệt như cũ.</p>}
      </div> : null}
      {kind === "tex" ? <>
        <div>
          <span className="mode-label">Cách xử lý nguồn TeX — bấm để chuyển đổi</span>
          <div className="status-chips mode-toggle" role="group" aria-label="Chọn cách xử lý nguồn TeX">
            {isTeacher ? null : <button type="button" className={parseMode === "ai" ? "active" : ""} aria-pressed={parseMode === "ai"} onClick={() => setParseMode("ai")}>Cách 1 · AI tự giải &amp; phân loại</button>}
            <button type="button" className={parseMode === "code" ? "active" : ""} aria-pressed={parseMode === "code"} onClick={() => setParseMode("code")}>Cách 2 · Tách thuần code (không AI)</button>
          </div>
          {parseMode === "ai" ? <p className="form-note">Cách 1 dùng AI để tách câu từ nguồn TeX, tự giải để chọn đáp án, nhận diện dạng câu và mức độ rồi gợi ý bài học cho từng câu. Cách này cần cầu nối Gemini Web hoặc API key đã cấu hình ở mục <b>Cài đặt AI</b> — chưa có thì hãy cấu hình ở đó trước khi phân tích.</p> : null}
        </div>
        {parseMode === "code" ? <div className="parse-guide">
          <h3>Cách 2 — Tách thuần code: soạn nguồn theo cấu trúc sau để máy tách đúng</h3>
          <p>Cách này chạy hoàn toàn bằng code trên máy chủ: <b>không gọi AI, không tốn lượt phân tích, có kết quả gần như tức thì</b> và không lo lỗi chờ quá lâu. Đánh đổi: code <b>không tự giải toán</b> — đáp án chỉ được nhận khi bạn đã đánh dấu sẵn trong nguồn; câu chưa đánh dấu sẽ để trống đáp án để bạn chọn lúc duyệt. Mức độ được <b>ước lượng theo quy tắc từ ngữ trong đề</b> (có tham số, cực trị, chứng minh, biện luận… thì mức cao hơn) và ghi rõ căn cứ trong ghi chú của từng câu để bạn kiểm tra lại; lời giải chép từ nguồn nếu nguồn có sẵn; bài học lấy theo ô “Bài học đang soạn” phía trên nếu bạn đã chọn.</p>
          <p><b>Ngôn ngữ &amp; độ ổn định:</b> bộ tách này viết bằng <b>TypeScript</b> — cùng ngôn ngữ với phần máy chủ của app — và chạy theo quy tắc xác định: cùng một nguồn dán vào luôn cho cùng một kết quả, không có yếu tố ngẫu nhiên của AI. Nó quét văn bản theo các mẫu cố định (mốc câu, môi trường phương án, dòng đáp án) nên rất nhanh và ổn định trong giới hạn hiện tại của app (mỗi lần tối đa 30 câu, nguồn tối đa 120.000 ký tự). Giới hạn có chủ đích: nguồn lệch mẫu thì code <b>không đoán bừa</b> — nó để trống đáp án hoặc tạm xếp dạng kèm ghi chú rõ lý do để bạn sửa ngay trên thẻ duyệt.</p>
          <b>Cấu trúc mỗi câu</b>
          <ul>
            <li>Mở đầu câu bằng <code className="tex-code">\textbf{"{Câu N.}"}</code> (hoặc chữ “Câu N.” ở đầu dòng). Cả đề nằm trong một <code className="tex-code">enumerate</code> với nhãn <code className="tex-code">\textbf{"{Câu \\arabic*:}"}</code> cũng được — máy tách theo từng <code className="tex-code">\item</code> ở cấp ngoài cùng. Dán cả file .tex hoàn chỉnh (có preamble, <code className="tex-code">\usepackage</code>, <code className="tex-code">\settasks</code>…) cũng không sao: phần đầu file được tự bỏ qua.</li>
            <li>Phương án trắc nghiệm đặt trong <code className="tex-code">\choiceTwo{"{...}{...}{...}{...}"}</code> hoặc <code className="tex-code">\choiceFour{"{...}{...}{...}{...}"}</code> — đúng 4 nhóm ngoặc theo thứ tự A, B, C, D — <b>hoặc</b> trong môi trường <code className="tex-code">\begin{"{tasks}"}(4) … \end{"{tasks}"}</code> của gói <b>tasks</b>, mỗi <code className="tex-code">\task</code> là một phương án theo thứ tự A, B, C, D.</li>
            <li>Câu Đúng/Sai: 4 ý đặt trong <code className="tex-code">enumerate</code> con với nhãn <code className="tex-code">[label=\alph*)]</code>, mỗi <code className="tex-code">\item</code> là một ý a, b, c, d; đề bài (kèm hình TikZ nếu có) nằm ngay trước enumerate con đó.</li>
            <li>Thẻ mức độ <code className="tex-code">\textbf{"{(NB)}"}</code>, <code className="tex-code">\textbf{"{(TH)}"}</code>, <code className="tex-code">\textbf{"{(VDT)}"}</code>, <code className="tex-code">\textbf{"{(VDC)}"}</code> ở đầu câu (hoặc đầu từng ý Đúng/Sai) được dùng thẳng làm mức độ 1–4 của câu — câu Đúng/Sai lấy mức của ý khó nhất; câu không gắn thẻ thì mức độ được ước lượng theo quy tắc từ ngữ như trước.</li>
            <li>Hình TikZ cứ để nguyên trong nguồn: mã TikZ được giữ nguyên trong đề bài và phần xem trước tự vẽ lại thành hình — bạn không cần cài TeX để xem hình trong app.</li>
          </ul>
          <b>Nhóm câu trả lời ngắn — cấu trúc riêng</b>
          <ul>
            <li><b>Mở đầu &amp; đề bài:</b> vẫn mở đầu bằng <code className="tex-code">\textbf{"{Câu N.}"}</code> như các dạng khác, đề bài viết ngay sau mốc đó. Câu trả lời ngắn <b>không</b> có phương án nên không đặt <code className="tex-code">\choiceTwo/\choiceFour</code>, không dùng môi trường <code className="tex-code">tasks</code> và không có enumerate con 4 ý.</li>
            <li><b>Đáp án — bắt buộc ghi theo đúng mẫu này:</b> ngay sau đề bài, ghi đáp án trên <b>một dòng riêng</b> dạng <code className="tex-code">Đáp án: $0$</code>. Toàn bộ giá trị sau dấu hai chấm được chép nguyên vào đúng ô <b>“Đáp án đúng”</b> của bản nháp: ghi số thường (ví dụ <code className="tex-code">Đáp án: 2026</code>) hoặc biểu thức TeX đặt trong <code className="tex-code">$...$</code> đều được. Dòng này cũng chính là dấu hiệu để máy nhận diện câu là <b>trả lời ngắn</b> — thiếu nó, câu không phương án sẽ bị tạm xếp là tự luận kèm ghi chú, nên đừng bỏ và đừng gộp đáp án vào giữa câu chữ của đề bài.</li>
            <li><b>Lời giải:</b> đặt sau dòng đáp án, mở đầu bằng <code className="tex-code">\textbf{"{Lời giải chi tiết:}"}</code> như Câu 6 ở bài mẫu — nội dung lời giải được chép nguyên vào ô lời giải của bản nháp; không có phần này thì lời giải để trống.</li>
            <li><b>Thẻ mức độ:</b> dùng được y như các dạng khác — gắn <code className="tex-code">\textbf{"{(NB)}"}</code>, <code className="tex-code">\textbf{"{(TH)}"}</code>, <code className="tex-code">\textbf{"{(VDT)}"}</code> hoặc <code className="tex-code">\textbf{"{(VDC)}"}</code> ở đầu đề bài để chốt mức 1–4 cho câu; không gắn thẻ thì mức được ước lượng theo quy tắc từ ngữ và ghi rõ căn cứ trong ghi chú bản nháp.</li>
          </ul>
          <b>Đánh dấu đáp án đúng — chọn 1 trong các cách</b>
          <ul>
            <li><b>Cách A:</b> bọc toàn bộ phương án đúng trong <code className="tex-code">\textbf{"{...}"}</code> (hoặc <code className="tex-code">\underline{"{...}"}</code>) — như Câu 1 ở bài mẫu.</li>
            <li><b>Cách B:</b> thêm dòng <code className="tex-code">Đáp án: D</code> ngay sau câu đó — như Câu 2 ở bài mẫu.</li>
            <li><b>Cách C:</b> để bảng đáp án ở cuối đề, mở đầu bằng dòng <code className="tex-code">BẢNG ĐÁP ÁN</code> rồi liệt kê dạng <code className="tex-code">1. B&nbsp;&nbsp;2. D&nbsp;&nbsp;3. A</code> — như Câu 3 ở bài mẫu.</li>
            <li><b>Cách D (kèm lời giải):</b> viết phần <code className="tex-code">\textbf{"{Lời giải chi tiết:}"}</code> sau câu và kết đáp án bằng mẫu <code className="tex-code">\textbf{"{Chọn C.}"}</code> đối với câu trắc nghiệm (kể cả câu dùng tasks) — như Câu 4 ở bài mẫu; lời giải gốc được chép nguyên vào bản nháp.</li>
            <li><b>Cách E (Đúng/Sai kèm lời giải):</b> trong lời giải, mở đầu từng ý bằng <code className="tex-code">a) \textbf{"{ĐÚNG.}"}</code> hoặc <code className="tex-code">a) \textbf{"{SAI.}"}</code> đủ 4 ý a–d — máy ghép thành đáp án Đ/S của câu — như Câu 5 ở bài mẫu.</li>
            <li><b>Cách F (trả lời ngắn):</b> dòng <code className="tex-code">Đáp án: $0$</code> riêng ngay sau đề bài như Câu 6 ở bài mẫu — khác Cách B ở chỗ giá trị ghi ở đây là <b>đáp số đầy đủ</b> (số hoặc biểu thức TeX) chứ không phải một chữ cái A–D, và câu không có phương án nào đi kèm.</li>
          </ul>
          <b>Bài mẫu — copy đoạn này dán thử là thấy ngay kết quả</b>
          <pre className="code-sample">{TEX_CODE_SAMPLE}</pre>
          <p>Với bài mẫu: Câu 1 lấy đáp án B từ phương án bọc đậm, Câu 2 lấy đáp án D từ dòng “Đáp án:”, Câu 3 lấy đáp án A từ bảng đáp án cuối đề, Câu 4 lấy đáp án C và mức 1 (thẻ NB) từ lời giải có mẫu “Chọn C.” với phương án trong môi trường tasks, Câu 5 là câu Đúng/Sai với đáp án Đ–Đ–S–Đ và mức 3 (ý khó nhất gắn thẻ VDT), Câu 6 là câu trả lời ngắn với đáp án <code className="tex-code">$0$</code> lấy từ dòng “Đáp án:” ngay sau đề, mức 2 từ thẻ (TH) và lời giải chép nguyên từ nguồn.</p>
        </div> : null}
        <label><span>Dán nguồn TeX — một câu hay cả đề nhiều câu đều được</span><textarea rows={9} value={texText} onChange={(e) => setTexText(e.target.value)} placeholder={"\\textbf{Câu 1.} Cho hàm số $y=x^2-2x+3$...\n\\choiceTwo{...}{...}{...}{...}\n\n\\textbf{Câu 2.} ..."} spellCheck={false} /></label><label><span>…hoặc chọn file .tex</span><input type="file" accept={TEX_INPUT_ACCEPT} onChange={chooseTexFile} /></label>
        <p className="form-note"><b>Về hình vẽ TikZ &amp; gói TeX:</b> khi dán TeX vào đây, hình <code>tikzpicture</code> được <b>vẽ lại ngay trong phần xem trước</b> của bản nháp nên bạn thấy hình luôn, không cần cài TeX trên máy đang dùng. Đúng là TeX chỉ biên dịch ra hình khi máy biên dịch có sẵn bộ LaTeX (TeX Live/MiKTeX) và các gói liên quan — hình trong đề thường cần gói <code>tikz</code> cùng thư viện <code>calc</code>/<code>arrows.meta</code>; app giữ nguyên mã TikZ gốc trong câu hỏi, và file .tex xuất từ app đã tự thêm sẵn các gói đó ở đầu file cho bạn. <b>Về gói tasks &amp; enumitem:</b> file .tex xuất từ app khai báo ở đầu file (preamble) gói <code>tasks</code> kèm nguyên khối <code>\settasks{"{…}"}</code> (nhãn <b>A. B. C. D.</b> cho môi trường <code>tasks</code>) và gói <code>enumitem</code> (để dùng <code>enumerate</code> với nhãn tuỳ biến cho câu hỏi và 4 ý Đúng/Sai). Cả hai đều là gói chuẩn lâu đời, có sẵn trong TeX Live/MiKTeX đầy đủ. Xung đột gói trong LaTeX gần như chỉ xảy ra khi một gói bị nạp hai lần với tuỳ chọn khác nhau, hoặc nạp chung gói <code>enumerate</code> cũ với <code>enumitem</code> — app quản lý preamble ở đúng một chỗ, mỗi gói chỉ nạp một lần và không dùng gói <code>enumerate</code> cũ, nên không phát sinh các xung đột đó. Sau này chuyển máy chủ vẫn chạy ổn định: bản PDF trong app dựng bằng HTML nên không phụ thuộc LaTeX; nếu biên dịch file .tex ở ngoài, máy biên dịch chỉ cần một bản TeX Live/MiKTeX chuẩn có đủ <code>tasks</code>, <code>enumitem</code>, <code>tikz</code> — cài một lần, không cấu hình gì thêm, phía người dùng app không phải cài đặt gì.</p>
      </> : null}
      {texFile && kind === "tex" ? <p className="form-note">Đã chọn file TeX: <b>{texFile.name}</b></p> : null}
      {fileError ? <p className="error">{fileError}</p> : null}
      {analyzeError ? <p className="error">{/gateway request timed out|spaces\.cvm\.post/i.test(analyzeError) ? "Máy chủ xử lý quá lâu nên yêu cầu bị cắt ở giới hạn 30 giây. Hãy phân tích từng file một (bấm “Phân tích file này”) cho nhẹ hơn, và thêm key Gemini trong Cài đặt AI trước — không có key Gemini, phân tích ảnh rơi xuống Groq rồi OpenRouter (gói miễn phí, chậm) nên rất dễ quá 30 giây." : analyzeError}</p> : null}
      {kind === "tex" ? <button type="button" className="primary" disabled={analyzing} onClick={() => void runAnalyze()}>{analyzing ? (parseMode === "code" ? "Đang tách câu bằng code…" : "Đang đọc nguồn và soạn bản nháp…") : parseMode === "code" ? "Tách bằng code & soạn bản nháp" : "Phân tích & soạn bản nháp"}</button> : <button type="button" className="primary" disabled={analyzing || !driveFiles.length} onClick={() => void runAnalyze()}>{analyzing ? "Đang phân tích các file…" : driveFiles.length ? `Phân tích ${driveFiles.length} file & soạn bản nháp` : "Phân tích & soạn bản nháp"}</button>}
      {analyzing && !(kind === "tex" && parseMode === "code") ? <p className="form-note">Mỗi file được phân tích trong MỘT lượt gọi riêng, tự dừng trước giới hạn 30 giây của nền tảng: file nào chậm sẽ hiện lý do rõ ràng ngay trong thẻ file (đã thử đường AI nào theo thứ tự Gemini Web (Pro) → Gemini → Groq → OpenRouter, và app đã có key Gemini chưa). Đừng đóng trang khi đang phân tích.</p> : null}
    </div>
    {previewItem ? <div className="discard-backdrop"><div className="preview-dialog" role="dialog" aria-modal="true" aria-label={`Xem trước ${previewItem.name}`}>
      <header><div><b>{previewItem.name}</b><span>{formatBytes(previewItem.size)} · {driveStatusLabel(previewItem)}</span></div><button type="button" className="text-button" onClick={() => setPreviewId(null)}>Đóng</button></header>
      {previewItem.kind === "image" && previewItem.previewUrl ? <img className="preview-image" src={previewItem.previewUrl} alt={`Ảnh xem trước ${previewItem.name}`} /> : previewItem.previewUrl ? <iframe className="preview-pdf" src={previewItem.previewUrl} title={`Xem trước PDF ${previewItem.name}`} /> : <p>Không xem trước được file này.</p>}
      <div className="form-actions">
        <button type="button" className="primary" disabled={analyzing} onClick={() => { const target = previewItem; setPreviewId(null); void runAnalyze([target]); }}>Phân tích file này</button>
        <button type="button" className="secondary" onClick={() => setPreviewId(null)}>Đóng xem trước</button>
      </div>
    </div></div> : null}
  </section>;
}

// Ô số câu trong bảng đặc tả — sửa trực tiếp tại chỗ kiểu database
// (Notion/Airtable): bình thường ô chỉ hiện con số cho bảng gọn; nhấp đúp
// (hoặc chạm đúp, hoặc focus rồi Enter) mới hiện ô nhập ngay tại chính ô
// đó, tự focus và bôi đen số cũ. Chỉ nhận số nguyên 0–60 (gõ chữ/dấu âm bị
// chặn ngay, để trống = 0). Enter / blur / Tab thì lưu (Tab lưu rồi mở sửa
// ô kế tiếp), Escape hủy về số cũ. Lưu bền do MatrixForm lo qua
// onCommitSave (đúng đường saveExamMatrix hiện có); lưu lỗi thì ô trả về
// số cũ và báo lỗi.
function CountCell({
  value,
  label,
  cellKey,
  gridRow,
  gridCol,
  editingKey,
  onSetEditing,
  nextKey,
  prevKey,
  onNavigateCell,
  onChange,
  onCommitSave,
}: {
  value: number;
  label: string;
  cellKey: string;
  gridRow: number;
  gridCol: number;
  editingKey: string | null;
  onSetEditing: (key: string | null) => void;
  nextKey: string | null;
  prevKey: string | null;
  onNavigateCell?: (rowDelta: number, colDelta: number) => void;
  onChange: (value: number) => void;
  onCommitSave?: () => Promise<boolean>;
}) {
  const editing = editingKey === cellKey;
  const [draft, setDraft] = useState("");
  const [invalidFlash, setInvalidFlash] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef(false);
  const lastTapRef = useRef(0);
  const seedDigitRef = useRef<string | null>(null);

  useEffect(() => {
    if (!editing) return;
    doneRef.current = false;
    const seeded = seedDigitRef.current;
    seedDigitRef.current = null;
    if (seeded !== null) {
      setDraft(seeded);
    } else {
      setDraft(value === 0 ? "" : String(value));
    }
    setInvalidFlash(false);
    const raf = requestAnimationFrame(() => {
      const inp = inputRef.current;
      if (!inp) return;
      inp.focus();
      if (seeded !== null) {
        const end = seeded.length;
        inp.setSelectionRange(end, end);
      } else {
        inp.select();
      }
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const startEdit = (seedDigit?: string) => {
    seedDigitRef.current = seedDigit ?? null;
    setDraft(seedDigit !== undefined ? seedDigit : value === 0 ? "" : String(value));
    setInvalidFlash(false);
    doneRef.current = false;
    onSetEditing(cellKey);
  };

  const restoreFocusToButton = () => {
    requestAnimationFrame(() => {
      btnRef.current?.focus();
    });
  };

  const commit = async (direction: "stay" | "next" | "prev") => {
    if (doneRef.current) return;
    doneRef.current = true;
    const parsed = draft.trim() === "" ? 0 : Math.max(0, Math.min(60, Math.floor(Number(draft))));
    const target = direction === "next" ? nextKey : direction === "prev" ? prevKey : null;
    if (parsed === value) {
      onSetEditing(target);
      if (direction === "stay") restoreFocusToButton();
      return;
    }
    const oldValue = value;
    onChange(parsed);
    if (onCommitSave) {
      const ok = await onCommitSave();
      if (!ok) {
        onChange(oldValue);
        setInvalidFlash(true);
      }
    }
    onSetEditing(target);
    if (direction === "stay") restoreFocusToButton();
  };

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onSetEditing(null);
    restoreFocusToButton();
  };

  if (!editing) {
    return (
      <button
        ref={btnRef}
        type="button"
        data-spec-grid-pos={`${gridRow}:${gridCol}`}
        className={`spec-count-display${value > 0 ? " has-value" : " is-empty"}${invalidFlash ? " invalid" : ""}`}
        aria-label={`${label}: hiện ${value} câu — bấm chọn rồi gõ số hoặc nhấp đúp để sửa`}
        title="Bấm chọn rồi gõ số luôn (hoặc nhấp đúp) để sửa"
        onClick={(event) => {
          event.currentTarget.focus();
          const now = Date.now();
          if (now - lastTapRef.current < 360) startEdit();
          lastTapRef.current = now;
        }}
        onDoubleClick={() => startEdit()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "F2") {
            event.preventDefault();
            startEdit();
          } else if (/^[0-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            startEdit(event.key);
          } else if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            if (value !== 0) {
              onChange(0);
              void onCommitSave?.();
            }
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            onNavigateCell?.(0, 1);
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            onNavigateCell?.(0, -1);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            onNavigateCell?.(1, 0);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            onNavigateCell?.(-1, 0);
          }
        }}
      >
        {value === 0 ? (
          <>
            <span className="spec-count-zero" aria-hidden="true">·</span>
            <span className="spec-count-plus" aria-hidden="true">+</span>
          </>
        ) : (
          value
        )}
      </button>
    );
  }

  return (
    <input
      ref={inputRef}
      data-spec-grid-pos={`${gridRow}:${gridCol}`}
      className="spec-count-input"
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={draft}
      aria-label={`${label} — đang sửa, Enter để lưu, Escape để hủy`}
      onChange={(event) => {
        const raw = event.target.value;
        if (/[^0-9]/.test(raw)) {
          setInvalidFlash(true);
          setDraft(raw.replace(/[^0-9]/g, ""));
          return;
        }
        setInvalidFlash(false);
        setDraft(raw);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void commit("stay");
        } else if (event.key === "Tab") {
          event.preventDefault();
          void commit(event.shiftKey ? "prev" : "next");
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
      onBlur={() => {
        if (!doneRef.current) void commit("stay");
      }}
      style={invalidFlash ? { outline: "2px solid var(--danger)", outlineOffset: 1 } : undefined}
    />
  );
}

// Cột "Tổng" duy nhất của một dòng bảng đặc tả: tổng số lệnh hỏi của dòng
// kèm tổng điểm tương ứng, gộp gọn trong một ô. Các cột chi tiết theo từng
// mức (số lệnh từng mức, %điểm, Điểm riêng) đã bỏ theo yêu cầu của giáo
// viên — bảng chỉ còn các ô nhập số câu theo mức và cột Tổng này.
function SpecTotalsCells({ calc }: { calc: SpecCalc }) {
  return <td className="spec-num strong">{calc.totalCommands || ""}{calc.totalCommands && calc.totalPoints ? <span className="spec-total-points">{" "}· {fmtPoints(calc.totalPoints)}đ</span> : null}</td>;
}

const ROMAN_PARTS = ["I", "II", "III", "IV"];

// ===== Bản nháp ma trận giữ trên trình duyệt =====
// Trước đây số câu sửa trực tiếp chỉ sống ở state của form: ma trận mới
// chưa bấm "Lưu ma trận" thì tải lại trang là mất hết, ma trận đã có mà
// còn dòng chưa chọn bài (hoặc tên đề quá ngắn) thì đường tự lưu lặng lẽ
// bỏ qua nên cũng mất. Nay form tự ghi toàn bộ số liệu đang soạn xuống
// localStorage (dự phòng sessionStorage) sau mỗi thay đổi và khôi phục
// khi mở lại — tách riêng từng ma trận.
type MatrixDraft = { title: string; grade: string; durationMinutes: number; points: Record<QuestionType, number>; specRows: SpecRow[] };

function readMatrixDraft(key: string): MatrixDraft | null {
  try {
    const raw = window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MatrixDraft>;
    if (!parsed || !Array.isArray(parsed.specRows) || !parsed.specRows.length) return null;
    const specRows: SpecRow[] = [];
    for (const row of parsed.specRows as SpecRow[]) {
      if (!row || typeof row.lesson !== "string" || !row.counts) return null;
      const counts = emptySpecCounts();
      for (const type of TYPE_ORDER) {
        const values = row.counts[type];
        if (!Array.isArray(values)) return null;
        counts[type] = [0, 1, 2, 3].map((level) => { const value = Number(values[level]); return Number.isFinite(value) ? Math.max(0, Math.min(60, Math.floor(value))) : 0; });
      }
      specRows.push({ lesson: row.lesson, counts });
    }
    const points = { ...DEFAULT_SECTION_POINTS };
    if (parsed.points) for (const type of TYPE_ORDER) { const value = Number(parsed.points[type]); if (Number.isFinite(value) && value >= 0) points[type] = value; }
    const durationValue = Number(parsed.durationMinutes);
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      grade: typeof parsed.grade === "string" ? parsed.grade : "",
      durationMinutes: Number.isFinite(durationValue) ? durationValue : 60,
      points,
      specRows,
    };
  } catch { return null; }
}

function writeMatrixDraft(key: string, draft: MatrixDraft): void {
  try { window.localStorage.setItem(key, JSON.stringify(draft)); return; } catch { /* trình duyệt chặn localStorage — thử sessionStorage */ }
  try { window.sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* không giữ được bản nháp trên trình duyệt này */ }
}

function clearMatrixDraft(key: string): void {
  try { window.localStorage.removeItem(key); } catch { /* bỏ qua */ }
  try { window.sessionStorage.removeItem(key); } catch { /* bỏ qua */ }
}

function MatrixForm({ initial, lessons, onDone, focusNonce = 0 }: { initial?: Matrix; lessons: BankLesson[]; onDone: () => void; focusNonce?: number }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const specTableRef = useRef<HTMLTableElement>(null);
  const draftKey = `ht-matrix-draft-real-${initial?.id ?? "new"}`;
  const [currentPeriod] = useState(() => detectCurrentSchoolPeriod());
  const periodOptions = useMemo(() => getPeriodOptionList(currentPeriod.schoolYear), [currentPeriod.schoolYear]);
  const [restoredDraft] = useState<MatrixDraft | null>(() => readMatrixDraft(draftKey));
  const [draftRestored, setDraftRestored] = useState(restoredDraft !== null);
  const [periodCode, setPeriodCode] = useState<SchoolPeriodCode>(() => (initial || restoredDraft ? "CUSTOM" : currentPeriod.code));
  const [title, setTitle] = useState(() => restoredDraft?.title ?? initial?.title ?? currentPeriod.defaultTitle);
  const [grade, setGrade] = useState(() => restoredDraft?.grade || initial?.grade || gradeOptions(lessons)[0] || "Lớp 10");
  const matrixGradeOptions = [...new Set([...BASIC_CLASS_PRESETS, ...gradeOptions(lessons, initial?.grade)])];
  const [newLessonTitle, setNewLessonTitle] = useState("");
  const addLessonInline = useMutation({ mutationFn: () => api.saveBankLesson({ grade, chapter: "", title: newLessonTitle.trim() }), onSuccess: async () => { setNewLessonTitle(""); await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); toast.success("Đã thêm bài học", `Bài học đã vào danh mục ${grade} — chọn bài trong bảng ma trận.`); }, onError: (error) => toast.fromError(error, "Không thêm được bài học") });
  const [duration, setDuration] = useState(() => restoredDraft?.durationMinutes ?? initial?.durationMinutes ?? currentPeriod.durationMinutes);
  const shuffleQuestions = initial?.shuffleQuestions ?? true;
  const shuffleOptions = initial?.shuffleOptions ?? true;
  const [points, setPoints] = useState<Record<QuestionType, number>>(restoredDraft?.points ?? initial?.sectionPoints ?? { ...DEFAULT_SECTION_POINTS });
  const lessonOptions = lessons.filter((item) => item.grade === grade);
  const manualCountsEditedRef = useRef(Boolean(initial || restoredDraft));
  const computeInitialSpecRows = (targetGrade?: string, targetPeriod?: SchoolPeriodCode, targetPoints?: Record<QuestionType, number>): SpecRow[] => {
    const rows = initial ? rowsToSpec(initial.rows) : [];
    if (!rows.length) {
      const g = targetGrade ?? initial?.grade ?? gradeOptions(lessons)[0] ?? "Lớp 10";
      const gLessons = lessons.filter((item) => item.grade === g);
      return buildSuggestedSpecRows(gLessons, targetPeriod ?? currentPeriod.code, targetPoints ?? DEFAULT_SECTION_POINTS);
    }
    const order = new Map(lessons.filter((item) => item.grade === (initial?.grade ?? "")).map((item, index) => [item.title, index]));
    return rows.sort((a, b) => (order.get(a.lesson) ?? 999) - (order.get(b.lesson) ?? 999));
  };
  const [specRows, setSpecRows] = useState<SpecRow[]>(() => restoredDraft?.specRows ?? computeInitialSpecRows());
  const [editingCellKey, setEditingCellKey] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<number | undefined>(initial?.id);
  const savedIdRef = useRef(savedId);
  const specRowsRef = useRef(specRows);
  useEffect(() => {
    if (focusNonce > 0) {
      requestAnimationFrame(() => pulseHighlightElement(formRef.current));
    }
  }, [focusNonce]);
  const updateSpecRows = (updater: (current: SpecRow[]) => SpecRow[]) => {
    const next = updater(specRowsRef.current);
    specRowsRef.current = next;
    setSpecRows(next);
  };
  useEffect(() => { specRowsRef.current = specRows; }, [specRows]);
  const draftMountRef = useRef(false);
  useEffect(() => {
    if (!draftMountRef.current) { draftMountRef.current = true; return; }
    writeMatrixDraft(draftKey, { title, grade, durationMinutes: duration, points, specRows });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, grade, duration, points, specRows]);
  const discardDraft = () => {
    clearMatrixDraft(draftKey);
    draftMountRef.current = false;
    setDraftRestored(false);
    manualCountsEditedRef.current = Boolean(initial);
    const nextPeriod: SchoolPeriodCode = initial ? "CUSTOM" : currentPeriod.code;
    setPeriodCode(nextPeriod);
    setTitle(initial?.title ?? currentPeriod.defaultTitle);
    const nextGrade = initial?.grade ?? gradeOptions(lessons)[0] ?? "Lớp 10";
    setGrade(nextGrade);
    setDuration(initial?.durationMinutes ?? currentPeriod.durationMinutes);
    const nextPoints = initial?.sectionPoints ?? { ...DEFAULT_SECTION_POINTS };
    setPoints(nextPoints);
    const fresh = computeInitialSpecRows(nextGrade, nextPeriod, nextPoints);
    specRowsRef.current = fresh;
    setSpecRows(fresh);
    savedIdRef.current = initial?.id;
    setSavedId(initial?.id);
  };
  const typeTotals = specTypeTotals(specRows);
  const grand = calcSpec(specRows, points, typeTotals);
  const totalQuestions = specRows.reduce((sum, row) => sum + TYPE_ORDER.reduce((rowSum, type) => rowSum + row.counts[type].reduce((a, b) => a + b, 0), 0), 0);
  const totalAssignedPoints = TYPE_ORDER.reduce((sum, type) => sum + (points[type] || 0), 0);
  const [showEssayColsManual, setShowEssayColsManual] = useState(false);
  const hasEssayPoints = (points.essay || 0) > 0;
  const hasEssayCount = typeTotals.essay > 0;
  const showEssayCols = hasEssayPoints || hasEssayCount || showEssayColsManual;
  const visibleTypes: QuestionType[] = showEssayCols ? TYPE_ORDER : TYPE_ORDER.filter((t) => t !== "essay");
  // Tự mở rộng khung làm việc trên Laptop/PC khi mở form Bảng đặc tả ma trận
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("ht-matrix-form-open", { detail: { open: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent("ht-matrix-form-open", { detail: { open: false } }));
    };
  }, []);
  const patchLesson = (index: number, lesson: string) => {
    manualCountsEditedRef.current = true;
    updateSpecRows((current) => current.map((row, i) => i === index ? { ...row, lesson } : row));
    if (lesson) void persistInlineEditRef.current?.();
  };
  const persistInlineEditRef = useRef<(() => Promise<boolean>) | null>(null);
  const patchCount = (index: number, type: QuestionType, level: number, value: number) => {
    manualCountsEditedRef.current = true;
    updateSpecRows((current) => current.map((row, i) => {
      if (i !== index) return row;
      return { ...row, counts: { ...row.counts, [type]: row.counts[type].map((count, li) => li === level ? value : count) } };
    }));
  };
  const addRow = (afterIndex: number) => {
    manualCountsEditedRef.current = true;
    updateSpecRows((current) => { const next = [...current]; next.splice(Math.min(afterIndex + 1, next.length), 0, { lesson: "", counts: emptySpecCounts() }); return next; });
  };
  const removeRow = (index: number) => {
    manualCountsEditedRef.current = true;
    updateSpecRows((current) => current.length <= 1 ? current : current.filter((_row, i) => i !== index));
  };
  const applySmartSuggestion = (targetGrade = grade, targetPeriod = periodCode, targetPoints = points) => {
    const gLessons = lessons.filter((item) => item.grade === targetGrade);
    const suggested = buildSuggestedSpecRows(gLessons, targetPeriod, targetPoints);
    specRowsRef.current = suggested;
    setSpecRows(suggested);
    manualCountsEditedRef.current = false;
  };
  const changePeriod = (nextCode: SchoolPeriodCode) => {
    setPeriodCode(nextCode);
    const meta = periodOptions.find((p) => p.code === nextCode);
    if (meta && nextCode !== "CUSTOM") {
      setTitle(meta.defaultTitle);
      setDuration(meta.durationMinutes);
    }
    if (!initial && !manualCountsEditedRef.current && nextCode !== "CUSTOM") {
      applySmartSuggestion(grade, nextCode, points);
    }
  };
  const changeGrade = (nextGrade: string) => {
    setGrade(nextGrade);
    if (!initial && !manualCountsEditedRef.current) {
      applySmartSuggestion(nextGrade, periodCode, points);
      return;
    }
    const first = lessons.find((item) => item.grade === nextGrade);
    const fresh = [{ lesson: first?.title ?? "", counts: emptySpecCounts() }];
    specRowsRef.current = fresh;
    setSpecRows(fresh);
  };
  // Dòng trùng bài (giáo viên cố ý thêm hai dòng cùng một bài) được cộng
  // gộp theo từng ô bài × dạng × mức khi lưu, để ma trận lưu xuống vẫn là
  // một dòng duy nhất cho mỗi ô như khi đọc lại bằng rowsToSpec.
  const buildFlatRows = (rows: SpecRow[]): MatrixRow[] => {
    const merged = new Map<string, MatrixRow>();
    for (const row of rows) {
      for (const type of TYPE_ORDER) {
        for (let level = 0; level < 4; level += 1) {
          const quantity = row.counts[type][level] ?? 0;
          if (quantity <= 0 || !row.lesson) continue;
          const key = `${row.lesson}|${type}|${level + 1}`;
          const existing = merged.get(key);
          if (existing) existing.quantity += quantity;
          else merged.set(key, { lesson: row.lesson, questionType: type, level: level + 1, quantity });
        }
      }
    }
    return [...merged.values()];
  };
  const flatRows: MatrixRow[] = buildFlatRows(specRows);
  // Lưu bền ngay khi một ô số được sửa trực tiếp, đi đúng đường
  // saveExamMatrix hiện có nhưng KHÔNG đóng form như nút Lưu ma trận.
  // Trước đây hàm này lặng lẽ bỏ qua (vẫn báo thành công) khi ma trận mới
  // chưa lưu lần nào, tên đề trống, hoặc còn BẤT KỲ dòng nào chưa chọn
  // bài — số câu chỉ nằm ở state nên tải lại trang là mất hết dù giáo
  // viên không hề hay biết. Nay:
  // - Dòng chưa chọn bài không còn chặn cả bảng: buildFlatRows chỉ lấy
  //   các dòng đã chọn bài, và saveExamMatrix thay toàn bộ dòng của ma
  //   trận bằng đúng tập đó (dòng trống chưa có dòng nào trên máy chủ).
  // - Ma trận mới đủ điều kiện (tên đề ≥ 3 ký tự như máy chủ yêu cầu và
  //   có ít nhất một dòng hợp lệ thuộc danh mục của khối) thì TỰ TẠO
  //   trên máy chủ ngay lần sửa đầu tiên, các lần sau cập nhật theo id đó.
  // - Chưa đủ điều kiện tự lưu (chưa có tên đề, chưa có dòng hợp lệ, hoặc
  //   có bài ngoài danh mục khối) thì trả thành công để giữ số tại chỗ —
  //   số vẫn an toàn nhờ bản nháp trình duyệt ghi sau mỗi thay đổi.
  const persistInlineEdit = async (): Promise<boolean> => {
    const flat = buildFlatRows(specRowsRef.current);
    if (!flat.length) return true;
    if (title.trim().length < 3) return true;
    const catalogTitles = new Set(lessonOptions.map((item) => item.title));
    if (flat.some((row) => !catalogTitles.has(row.lesson))) return true;
    try {
      const result = await api.saveExamMatrix({ id: savedIdRef.current, title, grade, durationMinutes: duration, shuffleQuestions, shuffleOptions, sectionPoints: points, rows: flat });
      if (!savedIdRef.current) {
        savedIdRef.current = result.id;
        setSavedId(result.id);
        toast.success("Đã tự lưu ma trận", "Số câu vừa nhập đã được lưu lên máy chủ — tải lại trang vẫn còn, không cần chờ bấm Lưu ma trận.");
      }
      // Mọi dòng đều đã có bài thì toàn bộ số đang soạn đã nằm trên máy
      // chủ — xóa bản nháp để lần mở sau không báo khôi phục thừa. Còn
      // dòng chưa chọn bài thì giữ bản nháp (số của dòng đó chưa lên được).
      if (!specRowsRef.current.some((row) => !row.lesson)) clearMatrixDraft(draftKey);
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      return true;
    } catch (error) {
      toast.fromError(error, "Không lưu được số câu vừa sửa — đã trả ô về số cũ");
      return false;
    }
  };
  useEffect(() => { persistInlineEditRef.current = persistInlineEdit; });
  const orderedCellKeys = specRows.flatMap((_row, i) => visibleTypes.flatMap((type) => [0, 1, 2, 3].map((level) => `${i}|${type}|${level}`)));
  const nextCellKey = (key: string): string | null => orderedCellKeys[orderedCellKeys.indexOf(key) + 1] ?? null;
  const prevCellKey = (key: string): string | null => {
    const idx = orderedCellKeys.indexOf(key);
    return idx > 0 ? (orderedCellKeys[idx - 1] ?? null) : null;
  };
  const save = useMutation({ mutationFn: () => api.saveExamMatrix({ id: savedIdRef.current ?? initial?.id, title, grade, durationMinutes: duration, shuffleQuestions, shuffleOptions, sectionPoints: points, rows: flatRows }), onSuccess: async () => { clearMatrixDraft(draftKey); await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); toast.success(initial || savedIdRef.current ? "Đã lưu thay đổi ma trận" : "Đã tạo ma trận đề", `“${title}” đã sẵn sàng để tạo mã đề.`); onDone(); }, onError: (error) => toast.fromError(error, "Không lưu được ma trận") });
  // Nhóm các dòng theo chương của khối đang chọn. Duyệt TỪNG dòng (không
  // tra theo bài) nên dòng mới chưa chọn bài, dòng chọn trùng bài và dòng
  // thuộc bài ngoài danh mục đều hiện ra được thay vì biến mất khỏi bảng:
  // dòng chưa chọn bài / ngoài danh mục nằm ở nhóm cuối để giáo viên chọn
  // lại bài trong ô sổ xuống của chính dòng đó.
  const displayGroups = (() => {
    const lessonByTitle = new Map(lessonOptions.map((item) => [item.title, item]));
    const groups: { chapter: string; lessons: BankLesson[]; rows: SpecRow[] }[] = chapterGroups(lessonOptions).map((group) => ({ chapter: group.chapter, lessons: group.lessons, rows: [] }));
    const groupByChapter = new Map(groups.map((group) => [group.chapter, group]));
    const looseRows: SpecRow[] = [];
    for (const row of specRows) {
      const lesson = row.lesson ? lessonByTitle.get(row.lesson) : undefined;
      const group = lesson ? groupByChapter.get(lesson.chapter.trim()) : undefined;
      if (group) group.rows.push(row);
      else looseRows.push(row);
    }
    const result = groups.filter((group) => group.rows.length);
    if (looseRows.length) result.push({ chapter: looseRows.some((row) => !row.lesson) ? "Dòng mới — chưa chọn bài" : "Bài học khác", lessons: [], rows: looseRows });
    return result;
  })();
  const unallocated = TYPE_ORDER.filter((type) => (points[type] || 0) > 0 && typeTotals[type] === 0);
  const unpointed = TYPE_ORDER.filter((type) => typeTotals[type] > 0 && !(points[type] > 0));

  const visibleDisplayRows = displayGroups.flatMap((g) => g.rows);
  const navigateGridCell = (fromGridRow: number, fromGridCol: number, dRow: number, dCol: number) => {
    const totalRows = visibleDisplayRows.length;
    const totalCols = visibleTypes.length * 4;
    if (!totalRows) return;
    let nextRow = fromGridRow + dRow;
    let nextCol = fromGridCol + dCol;
    if (nextCol >= totalCols) { nextCol = 0; nextRow += 1; }
    else if (nextCol < 0) { nextCol = totalCols - 1; nextRow -= 1; }
    if (nextRow < 0 || nextRow >= totalRows) return;
    const root = specTableRef.current ?? formRef.current;
    const target = root?.querySelector<HTMLElement>(`[data-spec-grid-pos="${nextRow}:${nextCol}"]`);
    target?.focus();
  };

  const renderTableRow = (row: SpecRow) => {
    const index = specRows.indexOf(row);
    const gridRow = visibleDisplayRows.indexOf(row);
    const calc = calcSpec([row], points, typeTotals);
    const duplicate = row.lesson !== "" && specRows.some((other, i) => i !== index && other.lesson === row.lesson);
    return <tr className="spec-lesson-row" key={`table-${index}`}>
      <td className="spec-lesson-cell"><select value={row.lesson} onChange={(event) => patchLesson(index, event.target.value)} required aria-label={`Bài học — dòng ${index + 1} (bảng đặc tả)`} disabled={!lessonOptions.length}><option value="">— Tự chọn bài học —</option><LessonOptions lessons={lessonOptions} /></select>{duplicate ? <small className="spec-dup-note">Bài này đã có một dòng khác trong bảng — khi lưu, hai dòng sẽ được cộng gộp theo từng ô.</small> : null}</td>
      {visibleTypes.map((type, typeIdx) => [0, 1, 2, 3].map((level) => {
        const gridCol = typeIdx * 4 + level;
        const cKey = `${index}|${type}|${level}`;
        return <td className="spec-cell" key={`${type}-${level}`}><CountCell value={row.counts[type][level] ?? 0} label={`${row.lesson || `Dòng ${index + 1}`} — ${TYPE_FULL_LABELS[type]} — mức ${LEVEL_SHORT[level]} (bảng đặc tả)`} cellKey={cKey} gridRow={gridRow} gridCol={gridCol} editingKey={editingCellKey} onSetEditing={setEditingCellKey} nextKey={nextCellKey(cKey)} prevKey={prevCellKey(cKey)} onNavigateCell={(dR, dC) => navigateGridCell(gridRow, gridCol, dR, dC)} onChange={(value) => patchCount(index, type, level, value)} onCommitSave={persistInlineEdit} /></td>;
      }))}
      <SpecTotalsCells calc={calc} />
      <td className="spec-actions"><button type="button" className="icon-button" aria-label={`Thêm dòng bài học mới (tự chọn bài) dưới dòng ${index + 1}`} onClick={() => addRow(index)}>+</button><button type="button" className="icon-button" aria-label={`Xóa dòng bài ${row.lesson || index + 1}`} onClick={() => removeRow(index)} disabled={specRows.length <= 1}>×</button></td>
    </tr>;
  };

  const renderStackRow = (row: SpecRow) => {
    const index = specRows.indexOf(row);
    const gridRow = visibleDisplayRows.indexOf(row);
    const calc = calcSpec([row], points, typeTotals);
    const duplicate = row.lesson !== "" && specRows.some((other, i) => i !== index && other.lesson === row.lesson);
    return <div className="spec-card" key={`stack-${index}`}>
      <label><span>Bài học — sổ theo chương của {grade} <span className="required-mark" aria-hidden="true">*</span></span><select value={row.lesson} onChange={(event) => patchLesson(index, event.target.value)} required aria-label={`Bài học — dòng ${index + 1} (thẻ thu gọn)`} disabled={!lessonOptions.length}><option value="">— Tự chọn bài học —</option><LessonOptions lessons={lessonOptions} /></select></label>
      {duplicate ? <p className="spec-dup-note">Bài này đã có một dòng khác trong bảng — khi lưu, hai dòng sẽ được cộng gộp theo từng ô.</p> : null}
      {visibleTypes.map((type, typeIdx) => <fieldset key={type}><legend>{TYPE_FULL_LABELS[type]}</legend><div className="spec-level-grid">{[0, 1, 2, 3].map((level) => {
        const gridCol = typeIdx * 4 + level;
        const cKey = `${index}|${type}|${level}`;
        return <label key={level}><span>{LEVEL_SHORT[level]}</span><CountCell value={row.counts[type][level] ?? 0} label={`${row.lesson || `Dòng ${index + 1}`} — ${TYPE_FULL_LABELS[type]} — mức ${LEVEL_SHORT[level]} (thẻ thu gọn)`} cellKey={cKey} gridRow={gridRow} gridCol={gridCol} editingKey={editingCellKey} onSetEditing={setEditingCellKey} nextKey={nextCellKey(cKey)} prevKey={prevCellKey(cKey)} onChange={(value) => patchCount(index, type, level, value)} onCommitSave={persistInlineEdit} /></label>;
      })}</div></fieldset>)}
      <p className="spec-card-total">Tổng dòng: <b>{calc.totalCommands} lệnh hỏi</b> · {fmtPoints(calc.totalPoints)} điểm</p>
      <div className="spec-card-actions"><button type="button" className="secondary" onClick={() => addRow(index)}>+ Thêm dòng mới (tự chọn bài)</button><button type="button" className="text-button muted" onClick={() => removeRow(index)} disabled={specRows.length <= 1}>Xóa dòng</button></div>
    </div>;
  };

  return <form ref={formRef} className="matrix-editor" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
    <header><div><span>{initial ? "Chỉnh ma trận" : "Ma trận mới"}</span><h2>Bảng đặc tả ma trận</h2></div><button type="button" className="text-button" onClick={onDone}>Đóng</button></header>
    {draftRestored ? <p className="form-note" role="status"><b>Đã khôi phục số liệu chưa bấm “Lưu ma trận” từ lần trước</b> — các số này đang nằm ở bản nháp trên trình duyệt này (và sẽ tự lưu lên máy chủ khi đủ điều kiện). Bấm “Lưu ma trận” để chốt, hoặc <button type="button" className="text-button" onClick={discardDraft}>bỏ bản nháp{initial ? " và quay về bản đã lưu" : ""}</button>.</p> : null}
    <div className="bank-form-grid">
      <label style={{ gridColumn: "1 / -1" }}>
        <span>Kỳ kiểm tra (tự canh theo thời gian năm học)</span>
        <select value={periodCode} onChange={(e) => changePeriod(e.target.value as SchoolPeriodCode)} aria-label="Kỳ kiểm tra (tự canh theo thời gian năm học)">
          {periodOptions.map((opt) => <option key={opt.code} value={opt.code}>{opt.label}</option>)}
        </select>
      </label>
      <label><span>Tên đề <span className="required-mark" aria-hidden="true">*</span></span><input value={title} onChange={(e) => { setTitle(e.target.value); setPeriodCode("CUSTOM"); }} required placeholder="Kiểm tra giữa kỳ I" /></label>
      <label><span>Khối lớp — chọn trước, bài học sổ theo khối này</span><select value={grade} onChange={(e) => changeGrade(e.target.value)}>{matrixGradeOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label><span>Thời gian (phút)</span><input type="number" min="5" max="300" value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
    </div>
    <div className="section-points">
      <div className="section-points-head">
        <h3 style={{ margin: 0 }}>Chia điểm từng phần</h3>
        <div className="section-points-presets">
          {SECTION_POINTS_PRESETS.map((preset) => {
            const active = TYPE_ORDER.every((t) => points[t] === preset.points[t]);
            return (
              <button
                key={preset.id}
                type="button"
                className={active ? "primary" : "secondary"}
                onClick={() => {
                  const nextPts = { ...preset.points };
                  setPoints(nextPts);
                  if ((nextPts.essay || 0) === 0) setShowEssayColsManual(false);
                  if (!initial && !manualCountsEditedRef.current) {
                    applySmartSuggestion(grade, periodCode, nextPts);
                  }
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="section-points-grid">
        {TYPE_ORDER.map((type, partIndex) => <label key={type}><span>Phần {ROMAN_PARTS[partIndex]} · {TYPE_FULL_LABELS[type]}</span><input type="number" min={0} max={100} step={0.25} value={points[type]} aria-label={`Điểm Phần ${ROMAN_PARTS[partIndex]} — ${TYPE_FULL_LABELS[type]}`} onChange={(e) => setPoints((current) => ({ ...current, [type]: Math.max(0, Number(e.target.value) || 0) }))} /></label>)}
        <div className="section-points-total"><span>Đã phân bổ (thang {fmtPoints(FULL_MARKS)}đ)</span><strong>{fmtPoints(totalAssignedPoints)}/{fmtPoints(FULL_MARKS)}đ</strong>{totalAssignedPoints < FULL_MARKS ? <small>Còn {fmtPoints(FULL_MARKS - totalAssignedPoints)}đ chưa gán vào phần nào</small> : totalAssignedPoints > FULL_MARKS ? <small>Vượt {fmtPoints(totalAssignedPoints - FULL_MARKS)}đ so với thang {fmtPoints(FULL_MARKS)}đ</small> : null}</div>
      </div>
      <p className="form-note">Điểm mỗi phần tự chia theo tỉ lệ số lệnh hỏi (Phần II Đúng/Sai: 4 ý/câu, chấm lũy tiến chuẩn Bộ GD: 1 ý đúng = 0,1đ · 2 ý = 0,25đ · 3 ý = 0,5đ · 4 ý = 1,0đ).</p>
      {unallocated.length ? <p className="error">Phần {unallocated.map((type) => TYPE_FULL_LABELS[type]).join(", ")} đã gán điểm nhưng chưa có câu trong bảng — hãy thêm câu hoặc đặt điểm về 0.</p> : null}
      {unpointed.length ? <p className="error">Phần {unpointed.map((type) => TYPE_FULL_LABELS[type]).join(", ")} có câu nhưng chưa gán điểm — hãy nhập điểm phía trên.</p> : null}
    </div>
    {!lessonOptions.length ? <div className="form-note"><p><b>{grade} chưa có bài học nào trong danh mục.</b> Bạn vẫn lưu được ma trận trống này rồi bổ sung dòng sau; để sinh đề cần thêm bài học và câu hỏi đã duyệt. Thêm bài học ngay tại đây:</p><div className="row-actions"><label><span>Tên bài học mới <span className="required-mark" aria-hidden="true">*</span></span><input value={newLessonTitle} onChange={(e) => setNewLessonTitle(e.target.value)} placeholder="Tên bài học, ví dụ: Bài 1. Mệnh đề" aria-label="Tên bài học mới" /></label><button type="button" className="secondary" disabled={addLessonInline.isPending || newLessonTitle.trim().length < 2} onClick={() => addLessonInline.mutate()}>{addLessonInline.isPending ? "Đang thêm…" : "+ Thêm bài học"}</button></div>{addLessonInline.error ? <p className="error">{String(addLessonInline.error)}</p> : null}</div> : <>
      <div className="spec-quick-guide" role="note">
        <span style={{ flex: 1 }}>
          💡 <b>Cách điền nhanh:</b> Rê chuột vào ô bất kỳ — bấm chọn rồi gõ số luôn (hoặc nhấp đúp) để sửa số câu · Phím <b>Tab / Mũi tên</b> để chuyển ô · <b>Enter</b> hoặc bấm ra ngoài tự lưu.
        </span>
        {!hasEssayPoints && !hasEssayCount ? (
          <button
            type="button"
            className="secondary"
            style={{ padding: "5px 12px", fontSize: 12.5, fontWeight: 700, borderRadius: 999, whiteSpace: "nowrap" }}
            onClick={() => setShowEssayColsManual((v) => !v)}
          >
            {showEssayCols ? "− Ẩn Phần IV · Tự luận" : "+ Thêm Phần IV · Tự luận"}
          </button>
        ) : null}
        <button
          type="button"
          className="secondary"
          style={{ padding: "5px 11px", fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap" }}
          onClick={() => {
            applySmartSuggestion(grade, periodCode, points);
            toast.success("Đã gợi ý khung ma trận", `Đã điền sẵn các bài học ${grade} và phân bổ số câu cân đối khớp thang 10 điểm.`);
          }}
        >
          ✨ Gợi ý khung bài học &amp; số câu cho kỳ này
        </button>
      </div>
      <div className="spec-desktop"><div className="spec-table-scroll"><table ref={specTableRef} className="spec-table">
        <thead>
          <tr><th rowSpan={3} className="spec-content-head">Chủ đề / Nội dung</th><th colSpan={visibleTypes.length * 4}>Dạng thức câu hỏi</th><th rowSpan={3} className="spec-num">Tổng</th><th rowSpan={3}><span className="sr-only">Thao tác dòng</span></th></tr>
          <tr>{visibleTypes.map((type) => <th key={type} colSpan={4}>{TYPE_FULL_LABELS[type]}</th>)}</tr>
          <tr>{visibleTypes.flatMap((type) => [0, 1, 2, 3].map((level) => <th key={`${type}-${level}`}>{LEVEL_SHORT[level]}</th>))}</tr>
        </thead>
        <tbody>
          {displayGroups.map((group) => <Fragment key={`chapter-${group.chapter}`}>
            <tr className="spec-chapter-row">
              <td className="spec-chapter-name">{group.chapter || "Bài học chưa rõ chương"}</td>
              {visibleTypes.map((type) => [0, 1, 2, 3].map((level) => <td className="spec-num strong" key={`${type}-${level}`}>{group.rows.reduce((sum, row) => sum + (row.counts[type][level] ?? 0), 0) || ""}</td>))}
              <SpecTotalsCells calc={calcSpec(group.rows, points, typeTotals)} />
              <td className="spec-actions"><button type="button" className="icon-button" aria-label={`Thêm dòng bài học mới (tự chọn bài) trong ${group.chapter || "nhóm này"}`} onClick={() => { const last = group.rows[group.rows.length - 1]; addRow(last ? specRows.indexOf(last) : specRows.length - 1); }}>+</button></td>
            </tr>
            {group.rows.map((row) => renderTableRow(row))}
          </Fragment>)}
        </tbody>
        <tfoot>
          <tr className="spec-total-row">
            <th>Tổng số lệnh hỏi</th>
            {visibleTypes.map((type) => [0, 1, 2, 3].map((level) => {
              const qCount = specRows.reduce((sum, row) => sum + (row.counts[type][level] ?? 0), 0);
              const cmdCount = commandsOf(type, qCount);
              return (
                <td
                  className="spec-num strong"
                  key={`${type}-${level}`}
                  title={qCount > 0 && type === "true_false" ? `${qCount} câu Đúng/Sai = ${cmdCount} ý (4 ý/câu)` : undefined}
                >
                  {cmdCount || ""}
                </td>
              );
            }))}
            <SpecTotalsCells calc={grand} />
            <td />
          </tr>
        </tfoot>
      </table></div></div>
      <div className="spec-mobile">
        {displayGroups.map((group) => <div className="spec-mobile-chapter" key={`mobile-${group.chapter}`}>
          <h3>{group.chapter || "Bài học chưa rõ chương"}</h3>
          {group.rows.map((row) => renderStackRow(row))}
        </div>)}
        <div className="spec-mobile-total"><b>Tổng số lệnh hỏi: {grand.totalCommands}</b><span>Tổng điểm đã phân bổ: {fmtPoints(grand.totalPoints)}đ{grand.totalPoints < FULL_MARKS ? ` · còn ${fmtPoints(FULL_MARKS - grand.totalPoints)}đ chưa phân bổ` : ""}</span></div>
      </div>
    </>}
    <div className="row-actions" style={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <button type="button" className="secondary" disabled={!lessonOptions.length} onClick={() => addRow(specRows.length - 1)}>+ Thêm dòng bài học (tự chọn bài)</button>
      <details className="micro-help-details">
        <summary>? Cách máy bốc &amp; trộn câu</summary>
        <p className="form-note">Hệ thống bốc câu ngẫu nhiên thuần bằng code đúng bài, dạng, mức từ câu đã duyệt; trộn trắc nghiệm theo nhóm mức và giữ nguyên thứ tự phần Tự luận ở cuối đề.</p>
      </details>
    </div>
    <div className="matrix-total"><span>Tổng số câu · lệnh hỏi · điểm đã gắn vào bảng</span><strong>{totalQuestions} câu · {grand.totalCommands} lệnh · {fmtPoints(grand.totalPoints)}đ{grand.totalPoints < FULL_MARKS ? ` · còn ${fmtPoints(FULL_MARKS - grand.totalPoints)}đ chưa phân bổ` : ""}</strong></div>
    {save.error ? <p className="error">{String(save.error)}</p> : null}
    {!flatRows.length ? <p className="form-note">Ma trận chưa có dòng câu hỏi nào — lưu trống vẫn được, nhưng chưa sinh đề được cho tới khi thêm dòng bài học và số câu.</p> : null}<button className="primary" disabled={save.isPending || title.trim().length < 3}>{save.isPending ? "Đang lưu…" : "Lưu ma trận"}</button>
  </form>;
}

// Ghi chú "có video bài giải" cho câu bị loại khi sinh đề: tra nhanh câu
// theo id thay vì tải cả thư viện — chỉ hiện khi dữ liệu có sẵn.
function ExcludedVideoNote({ questionId }: { questionId: number }) {
  const found = useQuery({ queryKey: ["question-bank", "excluded-video", questionId], queryFn: () => api.listQuestionBank({ search: "", id: questionId, limit: 1, offset: 0 }) });
  const question = found.data?.questions[0];
  if (!question || !questionExt(question).hasSolutionVideo) return null;
  return <span>{" "}· có video bài giải</span>;
}

const MATRIX_PAGE_SIZE = 20;

function MatrixGenerateModal({ matrix, onClose }: { matrix: Matrix; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [versionCount, setVersionCount] = useState(1);
  const [firstCode, setFirstCode] = useState("");
  const specRows = rowsToSpec(matrix.rows);
  const specGrand = calcSpec(specRows, matrix.sectionPoints, specTypeTotals(specRows));
  const totalQ = matrix.rows.reduce((sum, row) => sum + row.quantity, 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const generate = useMutation({
    mutationFn: () =>
      api.generateExam({
        matrixId: matrix.id,
        publish: false,
        versionCount,
        firstCode: firstCode.trim() ? Number(firstCode) : undefined,
      }),
    onSuccess: async (result) => {
      if (!result.ok) {
        const shortageSummary = result.shortages
          .map((item) => `${item.lesson} · ${typeLabels[item.questionType]} · Mức ${item.level}: cần ${item.required}, có ${item.available}, thiếu ${item.missing}`)
          .join(" · ");
        toast.error("Chưa sinh được đề — ngân hàng còn thiếu câu", result.blockedReason || shortageSummary || "Ma trận chưa có dòng yêu cầu nào.");
        return;
      }
      toast.success(
        result.codes.length > 1 ? `Đã sinh ${result.codes.length} mã đề` : "Đã sinh mã đề mới",
        `Mã đề: ${result.codes.join(", ")} — xem ở thẻ “Đề đã tạo” để tải .tex/.pdf hoặc mở cho học sinh.`,
      );
      if (result.excluded.length) {
        toast.error(
          `Đã bỏ qua ${result.excluded.length} câu chưa đạt chuẩn khi sinh đề`,
          result.excluded.map((item) => `#${item.id} (${item.lesson}): ${item.errors[0] ?? "chưa đạt chuẩn"}`).join(" · "),
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      onClose();
    },
    onError: (error) => toast.fromError(error, "Không sinh được đề"),
  });

  return (
    <div
      className="discard-backdrop"
      onClick={(e) => { if (e.target === e.currentTarget && !generate.isPending) onClose(); }}
    >
      <div className="discard-dialog matrix-gen-modal" role="dialog" aria-modal="true" aria-labelledby="matrix-gen-title">
        <header className="bank-quick-video-head">
          <div>
            <span className="bank-quick-video-sub">
              {matrix.grade} · {matrix.durationMinutes} phút · {totalQ} câu · {fmtPoints(specGrand.totalPoints)} điểm
            </span>
            <h3 id="matrix-gen-title">Sinh đề từ ma trận: {typeof matrix.title === "string" && (matrix.title.includes("$") || matrix.title.includes("\\")) ? <MathText>{matrix.title}</MathText> : matrix.title}</h3>
          </div>
          <button type="button" className="text-button" disabled={generate.isPending} onClick={onClose}>✕ Đóng</button>
        </header>

        <div className="matrix-gen-controls">
          <label>
            <span>Số mã đề (1–8)</span>
            <input
              type="number"
              min={1}
              max={8}
              value={versionCount}
              onChange={(e) => setVersionCount(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
              aria-label={`Số mã đề cho ma trận ${matrix.title}`}
            />
          </label>
          <label>
            <span>Mã bắt đầu (trống = ngẫu nhiên)</span>
            <input
              type="number"
              min={1}
              max={999}
              value={firstCode}
              onChange={(e) => setFirstCode(e.target.value)}
              placeholder="101"
              aria-label={`Mã đề bắt đầu cho ma trận ${matrix.title}`}
            />
          </label>
        </div>

        {generate.data && !generate.data.ok ? (
          <div className="matrix-shortage" role="alert">
            <b>Chưa sinh được đề — ngân hàng chưa đủ câu đạt chuẩn cho các ô sau:</b>
            {generate.data.blockedReason ? (
              <p>{generate.data.blockedReason}</p>
            ) : (
              <ul>
                {generate.data.shortages.map((item, shortageIndex) => (
                  <li key={`${shortageIndex}-${item.lesson}-${item.questionType}-${item.level}`}>
                    {item.lesson} · {typeLabels[item.questionType]} · Mức {item.level}: cần {item.required}, hiện có {item.available} câu đạt chuẩn — <strong>thiếu {item.missing}</strong>
                    {item.invalidCount ? `; ngoài ra ${item.invalidCount} câu bị loại vì chưa đạt chuẩn (xem chi tiết bên dưới)` : ""}.
                  </li>
                ))}
              </ul>
            )}
            {generate.data.excluded.length ? (
              <div className="matrix-shortage-excluded">
                <span>Một số câu trong các ô liên quan đã bị loại vì chưa đạt chuẩn:</span>
                <ul>
                  {generate.data.excluded.slice(0, 5).map((item, excludedIndex) => (
                    <li key={`${excludedIndex}-${item.id}`}>
                      #{item.id} ({item.lesson}): {item.errors[0] ?? "chưa đạt chuẩn"}
                      <ExcludedVideoNote questionId={item.id} />
                    </li>
                  ))}
                </ul>
                {generate.data.excluded.length > 5 ? (
                  <span>…và {generate.data.excluded.length - 5} câu nữa — mở Ngân hàng câu hỏi để xem đủ.</span>
                ) : null}
              </div>
            ) : null}
            <p className="matrix-shortage-note">
              Bổ sung hoặc duyệt thêm câu đúng bài, đúng dạng và đúng mức còn thiếu rồi bấm sinh đề lại. Không có mã đề dở dang nào được tạo trong lần này.
            </p>
          </div>
        ) : null}
        {generate.error ? <p className="error">{formatActionError(generate.error)}</p> : null}

        <div className="form-actions">
          <button type="button" className="primary" onClick={() => generate.mutate()} disabled={generate.isPending}>
            {generate.isPending ? "Đang bốc câu…" : versionCount > 1 ? `Sinh ${versionCount} mã đề` : "Sinh đề từ ma trận"}
          </button>
          <button type="button" className="secondary" disabled={generate.isPending} onClick={onClose}>Hủy</button>
        </div>
      </div>
    </div>
  );
}

function Matrices({ data, openNewNonce = 0, focusFirstCardNonce = 0 }: { data: BankData; openNewNonce?: number; focusFirstCardNonce?: number }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Matrix | "new" | null>(null);
  const [formFocusNonce, setFormFocusNonce] = useState(0);
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [generatingMatrix, setGeneratingMatrix] = useState<Matrix | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteExamMatrix({ id }),
    onSuccess: async () => {
      setConfirmDeleteId(null);
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      toast.success("Đã xóa ma trận", "Ma trận đề đã được gỡ.");
    },
    onError: (error) => toast.fromError(error, "Không xóa được ma trận"),
  });

  useEffect(() => {
    if (openNewNonce > 0) {
      setEditing("new");
      setFormFocusNonce((n) => n + 1);
    }
  }, [openNewNonce]);
  useEffect(() => {
    if (focusFirstCardNonce > 0) {
      setEditing(null);
      requestAnimationFrame(() => {
        const firstRow = listRef.current?.querySelector<HTMLElement>("tbody tr");
        pulseHighlightElement(firstRow ?? listRef.current);
        const genBtn = firstRow?.querySelector<HTMLElement>("button.primary");
        if (genBtn) pulseHighlightElement(genBtn);
      });
    }
  }, [focusFirstCardNonce]);

  useEffect(() => {
    setPage(1);
  }, [search, gradeFilter]);

  // W4-7 (R41-038): Khóa cứng đủ 3 khối lớp 10, 11, 12 ở ô lọc /ma-tran ngay cả khi khối đó có 0 ma trận
  const gradeChoices = useMemo(
    () => [...new Set(["Lớp 10", "Lớp 11", "Lớp 12", ...data.matrices.map((m) => m.grade).filter(Boolean)])].sort((a, b) => gradeRank(a) - gradeRank(b) || a.localeCompare(b, "vi")),
    [data.matrices],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("vi");
    return data.matrices.filter((m) => {
      if (gradeFilter && m.grade !== gradeFilter) return false;
      if (!q) return true;
      const hay = `${m.title} ${m.grade} ${m.rows.map((r) => r.lesson).join(" ")}`.toLocaleLowerCase("vi");
      return hay.includes(q);
    });
  }, [data.matrices, search, gradeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / MATRIX_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * MATRIX_PAGE_SIZE;
  const pageItems = filtered.slice(pageStart, pageStart + MATRIX_PAGE_SIZE);
  const hasFilter = Boolean(search.trim() || gradeFilter);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (editing) return <MatrixForm initial={editing === "new" ? undefined : editing} lessons={data.lessons} onDone={() => setEditing(null)} focusNonce={formFocusNonce} />;

  return (
    <section>
      <header className="bank-section-head">
        <div>
          <span>Lọc theo bài học · dạng · mức độ · chỉ câu đã duyệt</span>
          <h2>Ma trận đề</h2>
        </div>
        <button className="primary" onClick={() => setEditing("new")}>+ Tạo ma trận</button>
      </header>

      <div className="matrix-toolbar">
        <div className="matrix-toolbar-filters">
          <input
            type="search"
            aria-label="Tìm nhanh ma trận đề"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nhanh theo tên ma trận hoặc bài học…"
          />
          <select
            aria-label="Lọc ma trận theo khối lớp"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
          >
            <option value="">Tất cả khối</option>
            {gradeChoices.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          {hasFilter ? (
            <button type="button" className="secondary" onClick={() => { setSearch(""); setGradeFilter(""); }}>
              Xóa lọc
            </button>
          ) : null}
        </div>
        <span className="matrix-toolbar-count">
          {filtered.length > 0
            ? `Hiện ${pageStart + 1}–${Math.min(filtered.length, pageStart + pageItems.length)} / ${filtered.length} ma trận`
            : "0 ma trận khớp bộ lọc"}
        </span>
      </div>

      {!data.matrices.length ? (
        <div className="inline-empty">
          <b>Chưa có ma trận.</b>
          <span>Tạo ma trận sau khi thư viện đã có đủ câu đã duyệt theo từng mức.</span>
        </div>
      ) : !filtered.length ? (
        <div className="inline-empty">
          <b>Không tìm thấy ma trận phù hợp.</b>
          <span>Thử đổi từ khóa tìm kiếm hoặc bỏ lọc khối lớp.</span>
          <button type="button" className="secondary" onClick={() => { setSearch(""); setGradeFilter(""); }}>Xóa lọc</button>
        </div>
      ) : (
        <>
          <div ref={listRef} className="bank-flat-table-wrap">
            <table className="bank-flat-table matrix-flat-table">
              <thead>
                <tr>
                  <th className="matrix-col-title">Tên ma trận</th>
                  <th className="matrix-col-grade">Khối · Thời gian</th>
                  <th className="matrix-col-scale">Quy mô (Câu · Điểm)</th>
                  <th className="matrix-col-actions">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((matrix) => {
                  const specRows = rowsToSpec(matrix.rows);
                  const specGrand = calcSpec(specRows, matrix.sectionPoints, specTypeTotals(specRows));
                  const totalQ = matrix.rows.reduce((sum, row) => sum + row.quantity, 0);
                  const tfQ = matrix.rows.reduce((sum, row) => sum + (row.questionType === "true_false" ? row.quantity : 0), 0);
                  const expanded = expandedIds.has(matrix.id);
                  const confirmingDelete = confirmDeleteId === matrix.id;
                  return (
                    <Fragment key={matrix.id}>
                      <tr
                        className={`bank-flat-row${expanded ? " is-expanded" : ""}`}
                        onClick={(e) => {
                          const target = e.target as HTMLElement | null;
                          if (target?.closest("button, input, label, a, select")) return;
                          toggleExpand(matrix.id);
                        }}
                      >
                        <td className="matrix-col-title">
                          <div className="matrix-title-cell">
                            <strong className="matrix-row-name">{typeof matrix.title === "string" && (matrix.title.includes("$") || matrix.title.includes("\\")) ? <MathText>{matrix.title}</MathText> : matrix.title}</strong>
                            <span className="matrix-row-sub">
                              {matrix.rows.length} dòng đặc tả
                              {matrix.rows.length > 0 ? ` · ${matrix.rows[0]?.lesson}${matrix.rows.length > 1 ? ` +${matrix.rows.length - 1}` : ""}` : ""}
                            </span>
                          </div>
                        </td>
                        <td className="matrix-col-grade">
                          <span className="bank-lesson-chip">
                            <b>{matrix.grade}</b> · {matrix.durationMinutes} phút
                          </span>
                        </td>
                        <td className="matrix-col-scale">
                          <div className="matrix-scale-cell">
                            <strong>{totalQ} câu · {fmtPoints(specGrand.totalPoints)} điểm</strong>
                            <span>{specGrand.totalCommands} lệnh hỏi{tfQ > 0 ? ` (Đ/S: ${tfQ} câu = ${tfQ * 4} ý)` : ""}</span>
                          </div>
                        </td>
                        <td className="matrix-col-actions">
                          <div className="bank-row-actions">
                            <button
                              type="button"
                              className="primary bank-row-btn"
                              onClick={() => setGeneratingMatrix(matrix)}
                            >
                              Sinh đề
                            </button>
                            <button
                              type="button"
                              className="secondary bank-row-btn"
                              aria-expanded={expanded}
                              onClick={() => toggleExpand(matrix.id)}
                            >
                              {expanded ? "Ẩn ▴" : "Xem chi tiết ▾"}
                            </button>
                            <button
                              type="button"
                              className="secondary bank-row-btn"
                              onClick={() => setEditing(matrix)}
                            >
                              Sửa
                            </button>
                            {confirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  className="danger bank-row-btn"
                                  disabled={remove.isPending}
                                  onClick={() => remove.mutate(matrix.id)}
                                >
                                  Xóa thật
                                </button>
                                <button
                                  type="button"
                                  className="text-button bank-row-btn"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="text-button muted bank-row-btn"
                                onClick={() => setConfirmDeleteId(matrix.id)}
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expanded ? (
                        <tr className="bank-accordion-row">
                          <td colSpan={4}>
                            <div className="bank-accordion-body matrix-accordion-body">
                              <div className="bank-accordion-head">
                                <div className="bank-accordion-meta">
                                  <b>Chi tiết đặc tả · {typeof matrix.title === "string" && (matrix.title.includes("$") || matrix.title.includes("\\")) ? <MathText>{matrix.title}</MathText> : matrix.title}</b>
                                  <span>{matrix.grade} · {matrix.durationMinutes} phút · {totalQ} câu · {fmtPoints(specGrand.totalPoints)} điểm ({specGrand.totalCommands} lệnh hỏi)</span>
                                </div>
                                <div className="bank-row-actions">
                                  <button type="button" className="primary bank-row-btn" onClick={() => setGeneratingMatrix(matrix)}>
                                    ⚡ Sinh đề ngay
                                  </button>
                                  <button type="button" className="secondary bank-row-btn" onClick={() => setEditing(matrix)}>
                                    ✎ Sửa ma trận
                                  </button>
                                  <button type="button" className="text-button bank-row-btn" onClick={() => toggleExpand(matrix.id)}>
                                    Thu gọn ▴
                                  </button>
                                </div>
                              </div>
                              {matrix.rows.length > 0 ? (
                                <div className="matrix-summary">
                                  {matrix.rows.map((row) => (
                                    <span key={row.id}>
                                      {row.lesson} · {typeLabels[row.questionType]} · M{row.level} × <b>{row.quantity}</b>
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <p className="form-note">Ma trận này chưa có dòng bài học nào — bấm Sửa để bổ sung rồi mới sinh đề.</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 ? (
            <nav className="bank-pagination" aria-label="Phân trang danh sách ma trận đề">
              <button
                type="button"
                className="secondary bank-page-btn"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
              >
                ‹ Trước
              </button>
              <div className="bank-page-numbers">
                {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 2)
                  .map((p, idx, arr) => {
                    const prev = arr[idx - 1];
                    return (
                      <Fragment key={p}>
                        {prev !== undefined && p - prev > 1 ? <span className="bank-page-dots">…</span> : null}
                        <button
                          type="button"
                          className={`bank-page-num${p === safePage ? " active" : ""}`}
                          aria-current={p === safePage ? "page" : undefined}
                          onClick={() => setPage(p)}
                        >
                          {p}
                        </button>
                      </Fragment>
                    );
                  })}
              </div>
              <button
                type="button"
                className="secondary bank-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                Sau ›
              </button>
              <span className="bank-page-summary">Trang {safePage}/{totalPages}</span>
            </nav>
          ) : null}
        </>
      )}

      {generatingMatrix ? (
        <MatrixGenerateModal matrix={generatingMatrix} onClose={() => setGeneratingMatrix(null)} />
      ) : null}
    </section>
  );
}

// ===== Đổi câu hỏi trong đề đã tạo =====
// Giáo viên mở đề trong thẻ "Đề đã tạo", bấm "Đổi câu này" ở một câu thì
// bảng này hiện ngay dưới câu đó: danh sách câu ứng viên cùng bài học,
// cùng dạng và cùng mức, chưa có trong đề — hiện NGAY khi mở bảng, không
// cần gõ gì (ô tìm kiếm chỉ là bộ lọc phụ đặt DƯỚI danh sách, để giáo
// viên lướt chọn trước rồi mới lọc nếu cần). Mỗi ứng viên kèm đầy đủ nội
// dung, phương án và đáp án để xem trước rồi mới chọn; chọn một câu là
// đề cập nhật ngay (giữ nguyên vị trí, phần thi, điểm). Không có ứng
// viên thì báo rõ lý do thay vì hiện danh sách trống. Chỉ giáo viên
// (canSwap) mới thấy.
const SWAP_PAGE_SIZE = 10;
type SwapCandidate = ApiResponse<typeof api, "listSwapCandidates">["candidates"][number];

function SwapPanel({ examId, question, published, onSwapped, onClose }: {
  examId: number;
  question: { id: number; bankQuestionId: number; position: number; lesson: string; questionType: QuestionType; level: number; promptTex: string; options: string[] };
  published: boolean;
  onSwapped: (oldBankQuestionId: number) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [shown, setShown] = useState<SwapCandidate[]>([]);
  const [totalKnown, setTotalKnown] = useState(0);
  // Câu gần đúng: cùng bài + cùng dạng nhưng khác mức — chỉ hiện khi hết
  // câu khớp đúng mức. confirmNearId: bấm "Chọn câu này" ở câu gần đúng
  // lần 1 thì hiện cảnh báo + nút xác nhận, bấm lần 2 mới đổi thật (đổi
  // sang mức khác làm đề lệch ma trận ở bài đó nên phải xác nhận rõ).
  const [shownNear, setShownNear] = useState<SwapCandidate[]>([]);
  const [totalNearKnown, setTotalNearKnown] = useState(0);
  const [confirmNearId, setConfirmNearId] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => { setOffset(0); setShown([]); setTotalKnown(0); setShownNear([]); setTotalNearKnown(0); setConfirmNearId(null); }, [debouncedSearch]);
  const page = useQuery({ queryKey: ["swap-candidates", examId, question.id, debouncedSearch, offset], queryFn: () => api.listSwapCandidates({ examId, generatedQuestionId: question.id, search: debouncedSearch || undefined, limit: SWAP_PAGE_SIZE, offset }) });
  useEffect(() => {
    if (!page.data) return;
    const items = page.data.candidates;
    setTotalKnown(page.data.totalCandidates);
    setShown((prev) => offset === 0 ? items : [...prev, ...items.filter((item) => !prev.some((old) => old.id === item.id))]);
    const nearItems = page.data.nearCandidates ?? [];
    setTotalNearKnown(page.data.totalNearCandidates ?? 0);
    setShownNear((prev) => offset === 0 ? nearItems : [...prev, ...nearItems.filter((item) => !prev.some((old) => old.id === item.id))]);
  }, [page.data, offset]);
  // Sau khi đổi: làm mới cả danh sách ứng viên của đề này — nếu không,
  // QueryClient còn giữ cache "swap-candidates" (staleTime 30s) nên mở
  // bảng đổi câu lại sẽ hiện danh sách CŨ: câu vừa đưa vào đề vẫn nằm
  // trong danh sách (bấm vào thì máy chủ từ chối "đã có trong đề"), còn
  // câu vừa bị thay ra thì không hiện để đổi lại được.
  const afterSwap = async () => {
    await queryClient.invalidateQueries({ queryKey: ["generated-exam", examId] });
    await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
    await queryClient.invalidateQueries({ queryKey: ["exam-answer-key", examId] });
    await queryClient.invalidateQueries({ queryKey: ["swap-candidates", examId] });
    onSwapped(question.bankQuestionId);
    onClose();
  };
  const swap = useMutation({
    mutationFn: (newBankQuestionId: number) => api.swapExamQuestion({ examId, generatedQuestionId: question.id, newBankQuestionId }),
    onSuccess: async (result) => { toast.success(`Đã đổi Câu ${result.position}`, "Câu mới giữ đúng vị trí, phần thi và điểm của câu cũ."); await afterSwap(); },
    onError: (error) => toast.fromError(error, "Không đổi được câu"),
  });
  const swapRandom = useMutation({
    mutationFn: () => api.swapRandomExamQuestion({ examId, generatedQuestionId: question.id, search: debouncedSearch || undefined }),
    onSuccess: async (result) => { toast.success(`Đã đổi ngẫu nhiên Câu ${result.position}`, "Câu mới giữ đúng vị trí, phần thi và điểm của câu cũ."); await afterSwap(); },
    onError: (error) => toast.fromError(error, "Không đổi được câu"),
  });
  const hasMore = shown.length < totalKnown;
  const hasExact = totalKnown > 0;
  const hasNear = totalNearKnown > 0;
  const hasMoreNear = shownNear.length < totalNearKnown;
  const swapping = swap.isPending || swapRandom.isPending;
  return <div className="swap-panel" role="dialog" aria-label={`Đổi Câu ${question.position}`}>
    <header><div><span>Đổi câu trong đề</span><h4>Câu {question.position} · {typeLabels[question.questionType]} · Mức {question.level} · {question.lesson}</h4></div><button type="button" className="text-button" onClick={onClose}>Đóng</button></header>
    <p className="form-note">Chỉ hiện câu cùng bài học, cùng dạng và cùng mức với câu này, chưa có trong đề. Câu mới thay đúng vào vị trí câu cũ — số thứ tự, phần thi và điểm giữ nguyên.</p>
    {published ? <p className="form-note"><b>Đề đang mở cho học sinh:</b> câu mới áp dụng cho lượt làm sau; bài đã nộp không đổi.</p> : null}
    {page.isPending && offset === 0 ? <div className="loading">Đang tìm câu thay thế…</div>
    : page.error ? <p className="error">{String(page.error)}</p>
    : !hasExact && !hasNear && !page.isFetching ? <p className="form-note">{debouncedSearch ? <>Không tìm thấy câu nào khớp “{debouncedSearch}” trong các câu phù hợp (kể cả câu gần đúng). Thử từ khóa khác hoặc xóa ô tìm kiếm bên dưới.</> : <>Trong ngân hàng chưa có câu {typeLabels[question.questionType]} · {question.lesson} nào (mọi mức) chưa dùng trong đề này. Muốn đổi câu này, thêm câu mới đúng bài và đúng dạng trong tab Ngân hàng rồi quay lại đây.</>}</p>
    : hasExact ? <><p className="form-note"><strong>Có {totalKnown} câu phù hợp</strong> — cùng bài {question.lesson} · {typeLabels[question.questionType]} · Mức {question.level}. Lướt xuống, ưng câu nào bấm “Chọn câu này” để đổi ngay.</p>
    <div className="swap-candidates">{shown.map((candidate) => <article className="swap-candidate" key={candidate.id}>
      <SharedStemBlock stem={candidate.sharedStemTex ?? ""} label="Đề chung" />
      <MathText>{candidate.promptTex}</MathText>
      {candidate.questionType === "multiple_choice" && candidate.options.length ? <div className="swap-options">{candidate.options.map((option, index) => <div key={index}><span><b>{String.fromCharCode(65 + index)}.</b> <MathText>{option}</MathText></span></div>)}</div> : null}
      {candidate.questionType === "true_false" && candidate.options.length === 4 ? <div className="swap-options">{candidate.options.map((statement, index) => <div key={index}><span><b>{STATEMENT_LETTERS[index] ?? ""})</b> <MathText>{statement}</MathText></span></div>)}</div> : null}
      <p className="swap-answer"><strong>Đáp án:</strong> <MathText>{candidate.answerTex || "—"}</MathText></p>
      <button type="button" className="secondary" disabled={swapping} onClick={() => swap.mutate(candidate.id)}>{swap.isPending ? "Đang đổi…" : "Chọn câu này"}</button>
    </article>)}</div>
    {hasMore ? <div className="swap-load-more"><button type="button" className="secondary" disabled={page.isFetching} onClick={() => setOffset(shown.length)}>{page.isFetching ? "Đang tải…" : `Hiện thêm ${SWAP_PAGE_SIZE} câu`}</button></div> : null}
    <div className="swap-tools">
      <label className="swap-search"><span>Lọc trong danh sách trên (không bắt buộc)</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Gõ vài từ trong đề bài để lọc…" aria-label="Lọc câu thay thế theo nội dung" /></label>
      <button type="button" className="secondary" disabled={swapping || totalKnown === 0} onClick={() => swapRandom.mutate()}>{swapRandom.isPending ? "Đang đổi…" : "Đổi ngẫu nhiên"}</button>
    </div>
    <p className="form-note">Nút “Đổi ngẫu nhiên” bốc ngay 1 câu phù hợp (cùng bài, dạng, mức{debouncedSearch ? `, khớp “${debouncedSearch}”` : ""}) — không cần cuộn chọn.</p></>
    : <><p className="form-note"><strong>Hết câu khớp đúng mức rồi.</strong> Dưới đây là <strong>{totalNearKnown} câu gần đúng</strong> — cùng bài {question.lesson} · {typeLabels[question.questionType]} nhưng KHÁC MỨC (câu cũ Mức {question.level}). Đổi sang câu này sẽ làm đề lệch ma trận ở bài này: Mức {question.level} thiếu 1 câu, mức mới thừa 1 câu. Lướt xuống, ưng câu nào thì bấm “Chọn câu này” rồi xác nhận thêm một lần nữa.</p>
    <div className="swap-candidates">{shownNear.map((candidate) => <article className="swap-candidate swap-candidate-near" key={candidate.id}>
      <p className="swap-near-level"><strong>Mức {candidate.level}</strong> (câu cũ Mức {question.level})</p>
      <SharedStemBlock stem={candidate.sharedStemTex ?? ""} label="Đề chung" />
      <MathText>{candidate.promptTex}</MathText>
      {candidate.questionType === "multiple_choice" && candidate.options.length ? <div className="swap-options">{candidate.options.map((option, index) => <div key={index}><span><b>{String.fromCharCode(65 + index)}.</b> <MathText>{option}</MathText></span></div>)}</div> : null}
      {candidate.questionType === "true_false" && candidate.options.length === 4 ? <div className="swap-options">{candidate.options.map((statement, index) => <div key={index}><span><b>{STATEMENT_LETTERS[index] ?? ""})</b> <MathText>{statement}</MathText></span></div>)}</div> : null}
      <p className="swap-answer"><strong>Đáp án:</strong> <MathText>{candidate.answerTex || "—"}</MathText></p>
      {confirmNearId === candidate.id ? <div className="swap-near-confirm"><p className="form-note">Đổi sang câu Mức {candidate.level} này? Đề sẽ lệch ma trận ở bài {question.lesson}: Mức {question.level} thiếu 1 câu, Mức {candidate.level} thừa 1 câu.</p><button type="button" className="primary" disabled={swapping} onClick={() => swap.mutate(candidate.id)}>{swap.isPending ? "Đang đổi…" : `Vẫn đổi sang Mức ${candidate.level}`}</button><button type="button" className="secondary" disabled={swapping} onClick={() => setConfirmNearId(null)}>Hủy</button></div>
      : <button type="button" className="secondary" disabled={swapping} onClick={() => setConfirmNearId(candidate.id)}>Chọn câu này</button>}
    </article>)}</div>
    {hasMoreNear ? <div className="swap-load-more"><button type="button" className="secondary" disabled={page.isFetching} onClick={() => setOffset(shownNear.length)}>{page.isFetching ? "Đang tải…" : `Hiện thêm ${SWAP_PAGE_SIZE} câu`}</button></div> : null}
    <div className="swap-tools">
      <label className="swap-search"><span>Lọc trong danh sách trên (không bắt buộc)</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Gõ vài từ trong đề bài để lọc…" aria-label="Lọc câu thay thế theo nội dung" /></label>
    </div></>}
    {swap.error ? <p className="error">{String(swap.error)}</p> : null}
    {swapRandom.error ? <p className="error">{String(swapRandom.error)}</p> : null}
  </div>;
}

export function ExamPlayer({ examId, onBack, accessCode, sessionToken, onResult, canSwap, hideCasioButton = false }: { examId: number; onBack: () => void; accessCode?: string; sessionToken?: string; onResult?: (info: { examTitle: string; score: number; total: number; wrongLessons: string[] }) => void; canSwap?: boolean; hideCasioButton?: boolean }) {
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: ["generated-exam", examId], queryFn: () => api.getGeneratedExam({ id: examId }) });
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [swapFor, setSwapFor] = useState<number | null>(null);
  const [addEssayOpen, setAddEssayOpen] = useState(false);
  const [essayPrompt, setEssayPrompt] = useState("");
  const [essayRubric, setEssayRubric] = useState("");
  const [essayLevel, setEssayLevel] = useState(3);
  const appendEssay = useMutation({
    mutationFn: () =>
      api.appendEssayQuestionToGeneratedExam({
        examId,
        promptTex: essayPrompt.trim(),
        explanationTex: essayRubric.trim(),
        level: essayLevel,
      }),
    onSuccess: async (res) => {
      setAddEssayOpen(false);
      setEssayPrompt("");
      setEssayRubric("");
      setEssayLevel(3);
      await queryClient.invalidateQueries({ queryKey: ["generated-exam", examId] });
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      toast.success("Đã thêm câu Tự luận", `Đã chèn Câu ${res.position} vào cuối đề.`);
    },
    onError: (err) => toast.fromError(err, "Chưa thêm được câu Tự luận"),
  });
  // Thời gian từng câu cho RTE (từ lần trả lời trước tới lần này).
  const lastAnswerAt = useRef(Date.now());
  const timePerQuestion = useRef<Record<number, number>>({});
  const markAnswerTime = (bankQuestionId: number) => {
    const now = Date.now();
    timePerQuestion.current[bankQuestionId] = now - lastAnswerAt.current;
    lastAnswerAt.current = now;
  };
  const submit = useMutation({
    mutationFn: () => api.submitGeneratedExam({ examId, answers: (detail.data?.questions ?? []).map((question) => ({ bankQuestionId: question.bankQuestionId, value: answers[question.bankQuestionId] ?? "", timeSpentMs: timePerQuestion.current[question.bankQuestionId] ?? 0 })), accessCode, sessionToken }),
    onSuccess: (result) => { toast.success("Đã nộp bài", `Phần tự chấm: đúng ${result.objectiveScore}/${result.objectiveTotal} câu. Đáp án và lời giải hiện ngay dưới từng câu.`); queryClient.invalidateQueries({ queryKey: ["student-missions"] }); void queryClient.invalidateQueries({ queryKey: ["adaptive-mastery"] });
      if (onResult) {
        const wrongLessons = Array.from(new Set((detail.data?.questions ?? []).filter((question) => result.results.find((item) => item.bankQuestionId === question.bankQuestionId)?.correct === false).map((question) => question.lesson)));
        onResult({ examTitle: detail.data?.exam.title ?? "Đề luyện", score: result.objectiveScore, total: result.objectiveTotal, wrongLessons });
      } },
    onError: (error) => toast.fromError(error, "Không nộp được bài"),
  });
  if (detail.isPending) return <div className="loading">Đang mở đề…</div>;
  if (!detail.data || detail.error) return <p className="error">{String(detail.error)}</p>;
  const resultById = new Map(submit.data?.results.map((item) => [item.bankQuestionId, item]));
  // Gom các câu liên tiếp cùng đề chung — đề chung hiện một lần trước
  // câu đầu nhóm, số câu theo số thứ tự hiển thị (position).
  const stemStarts = stemGroupStarts(detail.data.questions, (question) => question.sharedStemTex ?? "");
  const setTfPick = (questionId: number, statementIndex: number, mark: string) => {
    markAnswerTime(questionId);
    setAnswers((current) => {
      const picks = (current[questionId] ?? "").split(",");
      const next = [0, 1, 2, 3].map((index) => index === statementIndex ? mark : (picks[index] ?? ""));
      return { ...current, [questionId]: next.join(",") };
    });
  };
  return <section className="exam-player"><div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><button className="text-button" onClick={onBack}>← Quay lại</button>{hideCasioButton ? null : <CasioOpenButton compact label="Mở máy tính" />}</div><header><div><span>{detail.data.exam.grade} · Mã {detail.data.exam.versionCode}</span><h1>{detail.data.exam.title}</h1><p>{detail.data.exam.durationMinutes} phút · {detail.data.questions.length} câu</p></div>{submit.data ? <strong>{submit.data.objectiveScore}/{submit.data.objectiveTotal} câu tự chấm</strong> : null}</header>{detail.data.excludedCount ? <p className="exam-excluded-note">Lưu ý: {detail.data.excludedCount} câu của đề này đang tạm ẩn vì chưa đạt chuẩn nội dung — hãy báo giáo viên để kiểm tra lại trong ngân hàng câu hỏi.</p> : null}<form onSubmit={(event) => { event.preventDefault(); submit.mutate(); }}>{detail.data.questions.map((question, questionIndex) => { const result = resultById.get(question.bankQuestionId); const tfPicks = (answers[question.bankQuestionId] ?? "").split(","); const group = stemStarts.get(questionIndex); const groupStart = group ? detail.data.questions[group.start]?.position ?? question.position : question.position; const groupEnd = group ? detail.data.questions[group.end]?.position ?? question.position : question.position; return <Fragment key={question.id}>{group ? <SharedStemBlock stem={group.stem} start={groupStart} end={groupEnd} /> : null}<fieldset className={`generated-question ${result?.correct === true ? "correct" : result?.correct === false ? "wrong" : ""}`}><legend><span>Câu {question.position}</span><small>{typeLabels[question.questionType]} · Mức {question.level} · {question.lesson}</small></legend><MathText>{question.promptTex}</MathText>{question.questionType === "true_false" && question.options.length === 4 ? <div className="tf-picks">{question.options.map((statement, index) => { const letter = STATEMENT_LETTERS[index] ?? ""; const pick = tfPicks[index] ?? ""; return <div className="tf-pick-row" key={index}><span className="tf-pick-statement"><b>{letter})</b> <MathText>{statement}</MathText></span><div className="tf-toggle"><button type="button" disabled={Boolean(submit.data)} className={pick === "Đ" ? "active-true" : ""} aria-pressed={pick === "Đ"} aria-label={`Câu ${question.position} ý ${letter}: Đúng`} onClick={() => setTfPick(question.bankQuestionId, index, "Đ")}>Đúng</button><button type="button" disabled={Boolean(submit.data)} className={pick === "S" ? "active-false" : ""} aria-pressed={pick === "S"} aria-label={`Câu ${question.position} ý ${letter}: Sai`} onClick={() => setTfPick(question.bankQuestionId, index, "S")}>Sai</button></div></div>; })}</div> : question.options.length ? <div className="generated-options">{question.options.map((option, index) => <label key={index}><input type="radio" name={`exam-${question.id}`} checked={answers[question.bankQuestionId] === String(index)} disabled={Boolean(submit.data)} onChange={() => { markAnswerTime(question.bankQuestionId); setAnswers((current) => ({ ...current, [question.bankQuestionId]: String(index) })); }} /><span><b>{String.fromCharCode(65 + index)}.</b> <MathText>{option}</MathText></span></label>)}</div> : question.questionType === "essay" ? <textarea rows={7} disabled={Boolean(submit.data)} value={answers[question.bankQuestionId] ?? ""} onChange={(e) => { markAnswerTime(question.bankQuestionId); setAnswers((current) => ({ ...current, [question.bankQuestionId]: e.target.value })); }} placeholder="Trình bày bài làm bằng TeX hoặc văn bản…" /> : <ShortAnswerBoxes value={answers[question.bankQuestionId] ?? ""} disabled={Boolean(submit.data)} onChange={(value) => { markAnswerTime(question.bankQuestionId); setAnswers((current) => ({ ...current, [question.bankQuestionId]: value })); }} ariaLabel={`Đáp án của câu ${question.position}`} />}{result ? <div className="generated-solution"><b>{result.correct === null ? "Câu tự luận — giáo viên đối chiếu đáp án" : result.correct ? "Chính xác" : "Chưa đúng"}</b>{result.correct === false && result.adaptive?.isRapidGuess ? null : <><div className="solution-answer"><strong>Đáp án:</strong> <MathText>{result.answerTex || "—"}</MathText></div>{result.explanationTex ? <><MathText>{result.explanationTex}</MathText><SolutionStepTutor targetKind="bank" targetId={question.bankQuestionId} explanationTex={result.explanationTex} level={question.level} accessCode={accessCode} sessionToken={sessionToken} /></> : null}<CasioSkillReferenceStrip skillCodes={result.casioSkillCodes} /></>}{result.correct === false ? <AdaptiveWrongHelp questionId={question.bankQuestionId} adaptive={result.adaptive} accessCode={accessCode} sessionToken={sessionToken} /> : null}</div> : null}{canSwap ? <div className="question-swap-row"><button type="button" className="secondary" onClick={() => setSwapFor(swapFor === question.id ? null : question.id)}>{swapFor === question.id ? "Đóng bảng đổi câu" : "Đổi câu này"}</button></div> : null}{canSwap && swapFor === question.id ? <SwapPanel examId={examId} question={question} published={detail.data.exam.published} onSwapped={(oldBankQuestionId) => { setAnswers((current) => { const next = { ...current }; delete next[oldBankQuestionId]; return next; }); }} onClose={() => setSwapFor(null)} /> : null}</fieldset></Fragment>; })}{submit.error ? <p className="error">{String(submit.error)}</p> : null}{submit.data ? <div className="exam-result"><div><span>Kết quả phần tự chấm</span><strong>{fmtShareScore(submit.data.scoreHundredths)} / {fmtShareScore(submit.data.totalHundredths)} điểm</strong><span>đúng {submit.data.objectiveScore}/{submit.data.objectiveTotal} câu</span></div><button type="button" className="secondary" onClick={() => { setAnswers({}); timePerQuestion.current = {}; lastAnswerAt.current = Date.now(); submit.reset(); }}>Làm lại</button></div> : <button className="primary" disabled={submit.isPending}>{submit.isPending ? "Đang chấm…" : "Nộp bài và xem đáp án"}</button>}</form>
    {canSwap ? (
      <div className="quick-add-essay-box">
        {!addEssayOpen ? (
          <button type="button" className="secondary" onClick={() => setAddEssayOpen(true)}>+ Thêm câu Tự luận</button>
        ) : (
          <div className="data-panel quick-add-essay-panel">
            <header className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <b>Thêm câu Tự luận vào cuối đề</b>
              <button type="button" className="text-button" onClick={() => setAddEssayOpen(false)}>Đóng</button>
            </header>
            <label className="tex-field">
              <span>Mức độ</span>
              <select value={essayLevel} onChange={(e) => setEssayLevel(Number(e.target.value))}>
                {[1, 2, 3, 4].map((lv) => <option key={lv} value={lv}>{levelLabel(lv)}</option>)}
              </select>
            </label>
            <TexEditor label="Đề bài Tự luận" required value={essayPrompt} onChange={setEssayPrompt} rows={4} placeholder="Nhập đề bài Tự luận (hỗ trợ LaTeX $...$)…" />
            <TexEditor label="Đáp án & Thang điểm chấm" required value={essayRubric} onChange={setEssayRubric} rows={4} placeholder="Vd: Tìm đúng q = 3: 0,5đ · Kết luận đúng: 0,5đ" />
            <p className="form-note" style={{ marginTop: -4 }}>Ghi vắn tắt các ý và thang điểm (vd: Tìm đúng q = 3: 0,5đ) để in lời giải và hỗ trợ AI chấm bài.</p>
            <div className="row-actions">
              <button type="button" className="primary" disabled={appendEssay.isPending || essayPrompt.trim().length < 3 || essayRubric.trim().length < 2} onClick={() => appendEssay.mutate()}>
                {appendEssay.isPending ? "Đang thêm…" : "Lưu câu Tự luận vào đề"}
              </button>
              <button type="button" className="text-button" onClick={() => setAddEssayOpen(false)}>Hủy</button>
            </div>
          </div>
        )}
      </div>
    ) : null}
  </section>;
}

type BankExam = BankData["exams"][number];

// Nhãn dòng dõi của một đề đã tạo: "Gốc" cho đề sinh trực tiếp từ ma trận
// (màu riêng, nổi bật), "Trộn từ mã X" cho bản trộn — X bấm được để nhảy
// tới đề gốc khi gốc còn tồn tại; gốc đã bị xóa thì nhãn giữ nguyên dạng
// chữ thường kèm ghi chú mất link. Đề cũ không truy được gốc hiện "Trộn"
// trống, không kèm mã.
function ExamLineageBadge({ exam, onJumpToRoot }: { exam: BankExam; onJumpToRoot?: (id: number) => void }) {
  if (exam.lineageKind === "root") return <span className="lineage-badge root" aria-label="Đề gốc">Gốc</span>;
  if (exam.lineageKind === "shuffled" && exam.sourceVersionCode) {
    if (exam.sourceExamId !== null && onJumpToRoot) return <button type="button" className="lineage-badge shuffled as-link" aria-label={`Trộn từ mã ${exam.sourceVersionCode} — bấm để nhảy tới đề gốc mã ${exam.sourceVersionCode}`} onClick={() => onJumpToRoot(exam.sourceExamId!)}>Trộn từ mã {exam.sourceVersionCode}</button>;
    return <span className="lineage-badge shuffled" aria-label={`Trộn từ mã ${exam.sourceVersionCode}, đề gốc không còn`}>Trộn từ mã {exam.sourceVersionCode} · gốc đã xóa</span>;
  }
  return <span className="lineage-badge legacy" aria-label="Đề trộn, không rõ mã gốc">Trộn</span>;
}

function lineageNoteText(kind: BankExam["lineageKind"], sourceVersionCode: string | null): string {
  if (kind === "root") return "Đề gốc — sinh trực tiếp từ ma trận.";
  if (kind === "shuffled" && sourceVersionCode) return `Đề này trộn từ mã ${sourceVersionCode} — thứ tự câu/phương án đã hoán vị theo luật nhóm mức.`;
  return "Đề trộn — không rõ mã gốc. Thứ tự câu/phương án đã hoán vị theo luật nhóm mức.";
}

function downloadBase64Pdf(filename: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadBase64Docx(filename: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadBase64Zip(filename: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

type ExamInlinePanelKind = "key" | "links" | "code" | "shuffle";
type ExamViewMode = "row" | "grid";

const EXAMS_VIEW_STORAGE_KEY = "ht-generated-exams-view";

function ExamItem({
  exam,
  viewMode,
  isChild = false,
  childCount = 0,
  childrenExpanded = false,
  onToggleChildren,
  selected,
  onToggleSelect,
  activePanel,
  onTogglePanel,
  onOpen,
  onJumpToRoot,
  highlighted,
}: {
  exam: BankExam;
  viewMode: ExamViewMode;
  isChild?: boolean;
  childCount?: number;
  childrenExpanded?: boolean;
  onToggleChildren?: () => void;
  selected: boolean;
  onToggleSelect: () => void;
  activePanel: ExamInlinePanelKind | null;
  onTogglePanel: (kind: ExamInlinePanelKind | null) => void;
  onOpen: () => void;
  onJumpToRoot?: (id: number) => void;
  highlighted?: boolean;
}) {
  const queryClient = useQueryClient();
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [showOtherWordFormats, setShowOtherWordFormats] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [count, setCount] = useState(4);
  const [firstCode, setFirstCode] = useState("");
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!downloadMenuOpen && !moreMenuOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setDownloadMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDownloadMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [downloadMenuOpen, moreMenuOpen]);

  const showKey = activePanel === "key";
  const showShuffle = activePanel === "shuffle";
  const showShareLinks = activePanel === "links";
  const showShareCode = activePanel === "code";

  const answerKey = useQuery({ queryKey: ["exam-answer-key", exam.id], queryFn: () => api.getExamAnswerKey({ id: exam.id }), enabled: showKey });
  const publish = useMutation({
    mutationFn: (published: boolean) => api.setExamPublished({ id: exam.id, published }),
    onSuccess: async (_result, published) => {
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      toast.success(
        published ? "Đã mở đề cho học sinh" : "Đã đóng đề",
        published ? "Học sinh đăng nhập sẽ thấy đề trong mục “Đề luyện đang mở”." : "Học sinh sẽ không thấy đề này nữa cho tới khi mở lại.",
      );
    },
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái đề"),
  });
  const reportExcluded = (excluded: { id: number; lesson: string; errors: string[] }[]) => {
    if (!excluded.length) return;
    toast.error(
      `Đã loại ${excluded.length} câu chưa đạt chuẩn khỏi bản xuất`,
      excluded.map((item) => `#${item.id} (${item.lesson}): ${item.errors[0] ?? "chưa đạt chuẩn"}`).join(" · "),
    );
  };
  const exportTex = useMutation({
    mutationFn: (includeAnswers: boolean) => api.exportExamTex({ id: exam.id, includeAnswers }),
    onSuccess: (result) => {
      const blob = new Blob([result.tex], { type: "application/x-tex;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Đã tải file .tex của đề", `File ${result.filename} đã được tải xuống.`);
      reportExcluded(result.excluded);
    },
    onError: (error) => toast.fromError(error, "Không xuất được file .tex"),
  });
  const exportPdf = useMutation({
    mutationFn: (includeAnswers: boolean) => api.exportExamPdf({ id: exam.id, includeAnswers }),
    onSuccess: (result) => {
      downloadBase64Pdf(result.filename, result.pdfBase64);
      toast.success("Đã tải file PDF của đề", `File ${result.filename} (${result.pageCount} trang) đã được tải xuống.`);
      reportExcluded(result.excluded);
    },
    onError: (error) => toast.fromError(error, "Không xuất được file PDF"),
  });
  const exportWord = useMutation({
    mutationFn: async (vars: { includeAnswers: boolean; format: "mathtype" | "tex" | "omml" }) => {
      const first = await api.exportExamWord({ id: exam.id, includeAnswers: vars.includeAnswers, format: vars.format });
      if (!first.pendingTikz.length) return { result: first, tikzMissing: 0 };
      let rendered: Awaited<ReturnType<typeof renderTikzFiguresPng>> = [];
      try { rendered = await renderTikzFiguresPng(first.pendingTikz); } catch { rendered = []; }
      if (!rendered.length) return { result: first, tikzMissing: first.pendingTikz.length };
      const second = await api.exportExamWord({ id: exam.id, includeAnswers: vars.includeAnswers, format: vars.format, tikzImages: rendered });
      return { result: second, tikzMissing: second.pendingTikz.length };
    },
    onSuccess: ({ result, tikzMissing }) => {
      downloadBase64Docx(result.filename, result.docxBase64);
      const notes: string[] = [];
      if (result.format === "omml") {
        notes.push(`${result.ommlCount} công thức phương trình gốc của Word (Equation).`);
      } else if (result.format === "tex") {
        notes.push(`${result.texCount} công thức dạng mã TeX $...$ (chạy Toggle TeX trong Word/MathType).`);
      } else {
        notes.push(`${result.mathtypeCount} công thức MathType thật (Equation.DSMT4) mở/sửa trực tiếp.`);
      }
      if (result.tikzRenderedCount) notes.push(`${result.tikzRenderedCount} hình TikZ đã vẽ thành ảnh thật.`);
      if (tikzMissing) notes.push(`${tikzMissing} hình TikZ chưa vẽ được.`);
      toast.success("Đã tải file Word của đề", notes.join(" "));
      reportExcluded(result.excluded);
    },
    onError: (error) => toast.fromError(error, "Không xuất được file Word"),
  });
  const shuffle = useMutation({
    mutationFn: () => api.shuffleExamVersions({ examId: exam.id, count, firstCode: firstCode.trim() ? Number(firstCode) : undefined, shuffleQuestions, shuffleOptions }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      onTogglePanel(null);
      toast.success(`Đã trộn thành ${result.codes.length} mã đề`, `Các mã mới: ${result.codes.join(", ")}.`);
    },
    onError: (error) => toast.fromError(error, "Không trộn được đề"),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteGeneratedExam({ id: exam.id }),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      await queryClient.invalidateQueries({ queryKey: ["published-exams"] });
      toast.success(`Đã xóa đề mã ${exam.versionCode}`, "Đề và bảng đáp án của đề này đã bị xóa.");
    },
    onError: (error) => {
      setConfirmDelete(false);
      toast.fromError(error, `Không xóa được đề mã ${exam.versionCode}`);
    },
  });
  const sendToDedicatedShuffler = useMutation({
    mutationFn: () => api.exportExamTex({ id: exam.id, includeAnswers: true }),
    onSuccess: (result) => {
      reportExcluded(result.excluded);
      try {
        window.sessionStorage.setItem(
          "ht-prefill-shuffle-tex",
          JSON.stringify({
            fileName: result.filename,
            texSource: result.tex,
            customTitle: exam.title,
            examCodePrefix: "201",
          }),
        );
        window.localStorage.setItem("ht-teacher-section", "docx-shuffle");
        window.history.pushState({ section: "docx-shuffle" }, "", "/tron-de");
        window.dispatchEvent(new PopStateEvent("popstate", { state: { section: "docx-shuffle" } }));
      } catch {
        window.location.assign("/tron-de");
      }
      toast.success("Đã chuyển đề gốc sang Máy trộn (.zip)", `Đề “${exam.title}” đã nạp sẵn để xuất gói .zip tới 50 mã đề.`);
    },
    onError: (error) => toast.fromError(error, "Không chuyển được đề sang Máy trộn"),
  });

  const busy = exportTex.isPending || exportPdf.isPending || exportWord.isPending || sendToDedicatedShuffler.isPending;

  const compactActions = (
    <div className="exam-compact-actions" ref={menuWrapRef}>
      <button type="button" className="primary exam-btn-sm" onClick={onOpen}>Mở đề</button>
      <div className="exam-dropdown-wrap">
        <button
          type="button"
          className="secondary exam-btn-sm"
          disabled={busy}
          aria-expanded={downloadMenuOpen}
          onClick={() => {
            setMoreMenuOpen(false);
            setDownloadMenuOpen((v) => !v);
          }}
        >
          {busy ? "Đang xuất…" : "Tải xuống ▾"}
        </button>
        {downloadMenuOpen ? (
          <div className="exam-dropdown-menu" role="menu">
            <div className="exam-menu-group-label">Tải đề in</div>
            <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportPdf.mutate(false); }}>📄 PDF</button>
            <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportWord.mutate({ includeAnswers: false, format: "mathtype" }); }}>📘 Word (MathType)</button>
            <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportTex.mutate(false); }}>∑ LaTeX (.tex)</button>
            <div className="exam-menu-divider" />
            <div className="exam-menu-group-label">Tải kèm đáp án &amp; lời giải</div>
            <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportPdf.mutate(true); }}>📄 PDF kèm giải</button>
            <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportWord.mutate({ includeAnswers: true, format: "mathtype" }); }}>📘 Word (MathType) kèm giải</button>
            <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportTex.mutate(true); }}>∑ LaTeX kèm giải</button>
            <div className="exam-menu-divider" />
            <button
              type="button"
              className="exam-menu-subtoggle"
              aria-expanded={showOtherWordFormats}
              onClick={() => setShowOtherWordFormats((v) => !v)}
            >
              <span>Định dạng Word khác</span>
              <span>{showOtherWordFormats ? "▴" : "▾"}</span>
            </button>
            {showOtherWordFormats ? (
              <div className="exam-menu-sublist">
                <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportWord.mutate({ includeAnswers: false, format: "omml" }); }}>Word (Equation)</button>
                <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportWord.mutate({ includeAnswers: true, format: "omml" }); }}>Word (Equation) kèm giải</button>
                <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportWord.mutate({ includeAnswers: false, format: "tex" }); }}>Word (TeX + Toggle TeX)</button>
                <button type="button" role="menuitem" onClick={() => { setDownloadMenuOpen(false); exportWord.mutate({ includeAnswers: true, format: "tex" }); }}>Word (TeX + Toggle TeX) kèm giải</button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="exam-dropdown-wrap">
        <button
          type="button"
          className="secondary exam-btn-sm exam-btn-icon"
          aria-label={`Thao tác khác cho đề mã ${exam.versionCode}`}
          aria-expanded={moreMenuOpen}
          title="Thao tác khác"
          onClick={() => {
            setDownloadMenuOpen(false);
            setMoreMenuOpen((v) => !v);
          }}
        >
          ⋯
        </button>
        {moreMenuOpen ? (
          <div className="exam-dropdown-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onTogglePanel(showKey ? null : "key"); }}>
              {showKey ? "✓ Ẩn bảng đáp án" : "📋 Bảng đáp án"}
            </button>
            <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onTogglePanel(showShareLinks ? null : "links"); }}>
              {showShareLinks ? "✓ Ẩn link thi online" : "🔗 Link thi online"}
            </button>
            <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onTogglePanel(showShareCode ? null : "code"); }}>
              {showShareCode ? "✓ Ẩn chia sẻ mã GV" : "🤝 Chia sẻ mã GV"}
            </button>
            <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onTogglePanel(showShuffle ? null : "shuffle"); }}>
              {showShuffle ? "✓ Ẩn trộn thi online" : "🔀 Trộn thi online"}
            </button>
            <button type="button" role="menuitem" disabled={busy} onClick={() => { setMoreMenuOpen(false); sendToDedicatedShuffler.mutate(); }}>
              📦 Trộn in giấy (.zip)
            </button>
            <div className="exam-menu-divider" />
            <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); publish.mutate(!exam.published); }}>
              {exam.published ? "🔒 Đóng đề (Về nháp)" : "🟢 Mở cho học sinh"}
            </button>
            <button type="button" role="menuitem" className="danger-text" onClick={() => { setMoreMenuOpen(false); setConfirmDelete(true); }}>
              🗑 Xóa đề
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );

  const inlinePanels = (
    <>
      {confirmDelete ? <div className="discard-backdrop"><div className="discard-dialog" role="alertdialog" aria-modal="true" aria-labelledby={`delete-exam-title-${exam.id}`} aria-describedby={`delete-exam-desc-${exam.id}`}>
        <h3 id={`delete-exam-title-${exam.id}`}>Xóa đề mã {exam.versionCode}?</h3>
        <p id={`delete-exam-desc-${exam.id}`}>Đề “{exam.title}” (mã {exam.versionCode}) cùng các câu đã sinh của đề này và bảng đáp án của nó sẽ bị xóa hẳn. Ngân hàng câu hỏi gốc và các đề khác không bị ảnh hưởng.{exam.lineageKind === "root" ? " Các bản trộn từ đề gốc này vẫn giữ nhãn “Trộn từ mã " + exam.versionCode + "” nhưng sẽ mất link tới đề gốc." : ""}{exam.published ? " Đề này đang mở cho học sinh nên hệ thống sẽ chặn xóa — hãy đóng đề trước." : ""}</p>
        <div className="form-actions">
          <button type="button" className="secondary" disabled={remove.isPending} onClick={() => setConfirmDelete(false)}>Hủy</button>
          <button type="button" className="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? "Đang xóa…" : `Xóa đề mã ${exam.versionCode}`}</button>
        </div>
      </div></div> : null}
      {showShuffle ? <form className="shuffle-panel exam-inline-drawer" onSubmit={(event) => { event.preventDefault(); shuffle.mutate(); }}>
        <div className="exam-drawer-head">
          <h4>Trộn đề mã {exam.versionCode} thành nhiều mã thi online</h4>
          <button type="button" className="text-button" onClick={() => onTogglePanel(null)}>Đóng</button>
        </div>
        <p className="form-note">Trộn thuần bằng code giữ nhóm mức (1–2 / 3–4) trong từng phần; 4 ý Đúng/Sai chỉ hoán vị trong cặp (a, b) và (c, d).</p>
        <div className="shuffle-grid">
          <label><span>Số mã đề (1–12)</span><input type="number" min={1} max={12} value={count} onChange={(e) => setCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} aria-label={`Số mã đề trộn từ đề mã ${exam.versionCode}`} /></label>
          <label><span>Mã bắt đầu (trống = ngẫu nhiên)</span><input type="number" min={1} max={999} value={firstCode} onChange={(e) => setFirstCode(e.target.value)} placeholder="201" aria-label={`Mã đề bắt đầu khi trộn từ đề mã ${exam.versionCode}`} /></label>
        </div>
        <div className="matrix-checks">
          <label><input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} /> Hoán vị thứ tự câu theo nhóm mức</label>
          <label><input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} /> Hoán vị phương án / ý trong câu</label>
        </div>
        {shuffle.error ? <p className="error">{String(shuffle.error)}</p> : null}
        <button className="primary" disabled={shuffle.isPending || (!shuffleQuestions && !shuffleOptions)}>{shuffle.isPending ? "Đang trộn…" : `Trộn thành ${count} mã đề`}</button>
      </form> : null}
      {showKey ? <div className="answer-key exam-inline-drawer">
        <div className="exam-drawer-head">
          <h4>Bảng đáp án — Mã {exam.versionCode}</h4>
          <button type="button" className="text-button" onClick={() => onTogglePanel(null)}>Đóng</button>
        </div>
        {answerKey.isPending ? <p className="form-note">Đang tải đáp án…</p> : answerKey.error ? <p className="error">{String(answerKey.error)}</p> : answerKey.data ? <>
          <p className="answer-key-lineage">{lineageNoteText(answerKey.data.lineageKind, answerKey.data.sourceVersionCode)}{answerKey.data.lineageKind === "shuffled" && answerKey.data.sourceExamId !== null && onJumpToRoot ? <> <button type="button" className="text-button lineage-jump" onClick={() => onJumpToRoot(answerKey.data!.sourceExamId!)}>Nhảy tới đề gốc mã {answerKey.data.sourceVersionCode}</button></> : null}</p>
          <div className="answer-key-grid">{answerKey.data.answers.map((item) => <div key={item.position} className="answer-key-cell"><span>Câu {item.position} · {typeLabels[item.questionType]} · M{item.level}</span><strong>{item.answer || "—"}</strong><small>{item.lesson}</small></div>)}</div>
          {answerKey.data.excluded.length ? <div className="answer-key-warning"><b>{answerKey.data.excluded.length} câu trong đề chưa đạt chuẩn nên không có đáp án trong bảng này:</b><ul>{answerKey.data.excluded.map((item) => <li key={item.id}>Câu #{item.id} · {item.lesson} — {item.errors.join("; ")}</li>)}</ul></div> : null}
          {!answerKey.data.answers.length && !answerKey.data.excluded.length ? <p className="form-note">Đề chưa có câu hỏi.</p> : null}
        </> : null}
      </div> : null}
      {showShareLinks ? <div className="exam-inline-drawer"><ExamShareLinksPanel source={{ kind: "generated", exam }} /></div> : null}
      {showShareCode ? <div className="exam-inline-drawer"><ExamShareCodePanel kind="generated" examId={exam.id} shareCode={exam.shareCode ?? null} /></div> : null}
    </>
  );

  if (viewMode === "grid") {
    return (
      <article
        id={`exam-card-${exam.id}`}
        className={`exam-grid-card${selected ? " is-selected" : ""}${highlighted ? " exam-card-highlight" : ""}${isChild ? " is-child" : ""}`}
      >
        <div className="exam-grid-card-top">
          <div className="exam-card-flags">
            <span className={exam.published ? "published-dot" : "draft-dot"}>{exam.published ? "Đang mở" : "Bản nháp"}</span>
            <ExamLineageBadge exam={exam} onJumpToRoot={onJumpToRoot} />
          </div>
          <label className="exam-check-wrap" title="Tích chọn đề này">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelect}
              aria-label={`Chọn đề ${exam.title} mã ${exam.versionCode}`}
            />
          </label>
        </div>
        <button type="button" className="exam-title-link" onClick={onOpen}>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</button>
        <p className="exam-meta-line">
          <span>Mã <b>{exam.versionCode}</b></span> · <span>{exam.grade}</span> · <span>{exam.durationMinutes} phút</span> · <span>{exam.questionCount} câu</span>
        </p>
        {childCount > 0 && onToggleChildren ? (
          <button type="button" className="exam-children-pill" aria-expanded={childrenExpanded} onClick={onToggleChildren}>
            {childrenExpanded ? `▾ Thu gọn ${childCount} mã trộn` : `▸ ${childCount} mã trộn`}
          </button>
        ) : null}
        <div className="exam-grid-card-foot">{compactActions}</div>
        {inlinePanels}
      </article>
    );
  }

  return (
    <div
      id={`exam-card-${exam.id}`}
      className={`exam-row-wrap${selected ? " is-selected" : ""}${highlighted ? " exam-card-highlight" : ""}${isChild ? " is-child" : ""}`}
    >
      <div className="exam-gmail-row">
        <label className="exam-check-wrap" title="Tích chọn đề này">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggleSelect}
            aria-label={`Chọn đề ${exam.title} mã ${exam.versionCode}`}
          />
        </label>
        <div className="exam-row-badges">
          <span className={exam.published ? "published-dot" : "draft-dot"}>{exam.published ? "Đang mở" : "Bản nháp"}</span>
          <ExamLineageBadge exam={exam} onJumpToRoot={onJumpToRoot} />
        </div>
        <div className="exam-row-main">
          <button type="button" className="exam-title-link" onClick={onOpen}>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</button>
          <span className="exam-row-meta">
            Mã <b>{exam.versionCode}</b> · {exam.grade} · {exam.durationMinutes} phút · {exam.questionCount} câu
          </span>
          {childCount > 0 && onToggleChildren ? (
            <button type="button" className="exam-children-pill" aria-expanded={childrenExpanded} onClick={onToggleChildren}>
              {childrenExpanded ? `▾ ${childCount} mã trộn` : `▸ ${childCount} mã trộn`}
            </button>
          ) : null}
        </div>
        {compactActions}
      </div>
      {inlinePanels}
    </div>
  );
}

// Đợt 2 (05/12): 2 panel chia sẻ đề (ExamShareLinksPanel,
// ExamShareCodePanel) + các helper của chúng đã chuyển sang
// ./ExamSharePanels để phá vòng import tròn với ExamLibrary
// (QuestionBank render tab "Thư viện đề" qua ExamLibrary, mà
// ExamLibrary cũng cần 2 panel này).

function Exams({ data }: { data: BankData }) {
  const queryClient = useQueryClient();
  // AUD-40: mở/đóng đề đã tạo qua entry pushState riêng (như chi tiết đề
  // thư viện) để Back về đúng danh sách và F5 mở lại đúng đề.
  const [openExam, setOpenExam] = useState<number | null>(() => { try { const detail = readHistoryDetail(); return detail?.kind === "generated-exam" ? detail.id : null; } catch { return null; } });
  const openGeneratedExam = (id: number) => { setOpenExam(id); pushHistoryDetail({ kind: "generated-exam", id }); };
  const closeGeneratedExam = () => { if (openExam === null || !closeHistoryDetail({ kind: "generated-exam", id: openExam })) setOpenExam(null); };
  useEffect(() => {
    const onPopState = () => {
      const detail = readHistoryDetail();
      setOpenExam(detail?.kind === "generated-exam" ? detail.id : null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const [viewMode, setViewMode] = useState<ExamViewMode>(() => {
    try {
      const saved = window.localStorage.getItem(EXAMS_VIEW_STORAGE_KEY);
      return saved === "grid" ? "grid" : "row";
    } catch {
      return "row";
    }
  });
  const pickViewMode = (mode: ExamViewMode) => {
    setViewMode(mode);
    try { window.localStorage.setItem(EXAMS_VIEW_STORAGE_KEY, mode); } catch { /* ignore */ }
  };

  const [lineageFilter, setLineageFilter] = useState<"all" | "root" | "shuffled">("all");
  const [searchText, setSearchText] = useState("");
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [expandedRoots, setExpandedRoots] = useState<Set<number>>(new Set());
  const [activePanel, setActivePanel] = useState<{ examId: number; kind: ExamInlinePanelKind } | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [zipMenuOpen, setZipMenuOpen] = useState(false);
  const [zipFormat, setZipFormat] = useState<"word_mathtype" | "pdf" | "tex">("word_mathtype");
  const [zipIncludeAnswers, setZipIncludeAnswers] = useState(false);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const bulkAction = useMutation({
    mutationFn: (vars: { ids: number[]; operation: "publish" | "unpublish" | "delete" }) =>
      api.bulkUpdateGeneratedExams(vars),
    onSuccess: async (res, vars) => {
      setConfirmBulkDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      await queryClient.invalidateQueries({ queryKey: ["published-exams"] });
      if (vars.operation === "delete" && res.succeededIds.length) {
        const deleted = new Set(res.succeededIds);
        setSelectedIds((prev) => new Set(Array.from(prev).filter((id) => !deleted.has(id))));
      }
      const verb = vars.operation === "publish" ? "Đã mở cho học sinh" : vars.operation === "unpublish" ? "Đã đóng về bản nháp" : "Đã xóa";
      const skippedText = res.skipped.length
        ? ` Bỏ qua ${res.skipped.length} đề: ${res.skipped.slice(0, 4).map((s) => `Mã ${s.versionCode} (${s.reason})`).join("; ")}${res.skipped.length > 4 ? "…" : ""}`
        : "";
      if (res.succeededIds.length > 0) {
        toast.success(`${verb} ${res.succeededIds.length} đề`, skippedText.trim() || "Danh sách đã được cập nhật.");
      } else if (res.skipped.length > 0) {
        toast.error(`Không thể thực hiện trên ${res.skipped.length} đề đã chọn`, skippedText.trim());
      }
    },
    onError: (error) => {
      setConfirmBulkDelete(false);
      toast.fromError(error, "Không thực hiện được thao tác hàng loạt");
    },
  });

  const bulkZip = useMutation({
    mutationFn: (vars: { ids: number[]; format: "word_mathtype" | "pdf" | "tex"; includeAnswers: boolean }) =>
      api.exportGeneratedExamsZip(vars),
    onSuccess: (res) => {
      setZipMenuOpen(false);
      downloadBase64Zip(res.filename, res.zipBase64);
      const skipNote = res.skipped.length ? ` (bỏ qua ${res.skipped.length} đề chưa đủ điều kiện)` : "";
      toast.success(`Đã tải gói .zip (${res.includedCount} đề)`, `${res.filename}${skipNote}`);
    },
    onError: (error) => toast.fromError(error, "Không tạo được gói .zip"),
  });

  const bulkSendToShuffler = useMutation({
    mutationFn: (exam: BankExam) => api.exportExamTex({ id: exam.id, includeAnswers: true }).then((r) => ({ r, exam })),
    onSuccess: ({ r, exam }) => {
      try {
        window.sessionStorage.setItem(
          "ht-prefill-shuffle-tex",
          JSON.stringify({ fileName: r.filename, texSource: r.tex, customTitle: exam.title, examCodePrefix: "201" }),
        );
        window.localStorage.setItem("ht-teacher-section", "docx-shuffle");
        window.history.pushState({ section: "docx-shuffle" }, "", "/tron-de");
        window.dispatchEvent(new PopStateEvent("popstate", { state: { section: "docx-shuffle" } }));
      } catch {
        window.location.assign("/tron-de");
      }
      toast.success("Đã chuyển sang Máy trộn (.zip)", `Đề “${exam.title}” đã nạp sẵn.`);
    },
    onError: (error) => toast.fromError(error, "Không chuyển được đề sang Máy trộn"),
  });

  const jumpToRoot = (rootId: number) => {
    setLineageFilter("all");
    setSearchText("");
    setHighlightId(rootId);
    window.setTimeout(() => { document.getElementById(`exam-card-${rootId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }, 120);
    window.setTimeout(() => setHighlightId((current) => current === rootId ? null : current), 2600);
  };

  const queryNorm = searchText.trim().toLocaleLowerCase("vi");
  const matchesSearch = (exam: BankExam) => {
    if (!queryNorm) return true;
    const hay = `${exam.title} ${exam.versionCode} ${exam.grade} ${exam.sourceVersionCode ?? ""}`.toLocaleLowerCase("vi");
    return hay.includes(queryNorm);
  };

  const rootCount = data.exams.filter((exam) => exam.lineageKind === "root").length;
  const shuffledCount = data.exams.length - rootCount;

  const examById = new Map(data.exams.map((exam) => [exam.id, exam]));
  const groups: { root: BankExam; children: BankExam[] }[] = [];
  const groupByRootId = new Map<number, { root: BankExam; children: BankExam[] }>();
  for (const exam of data.exams) {
    if (exam.lineageKind !== "root") continue;
    const group = { root: exam, children: [] as BankExam[] };
    groups.push(group);
    groupByRootId.set(exam.id, group);
  }
  const orphans: BankExam[] = [];
  for (const exam of data.exams) {
    if (exam.lineageKind === "root") continue;
    const group = exam.sourceExamId !== null ? groupByRootId.get(exam.sourceExamId) : undefined;
    if (group && examById.get(exam.sourceExamId!)?.lineageKind === "root") group.children.push(exam);
    else orphans.push(exam);
  }

  const filteredGroups = groups
    .map((group) => {
      const rootHit = matchesSearch(group.root);
      const matchingChildren = group.children.filter(matchesSearch);
      if (rootHit) return { root: group.root, children: queryNorm ? matchingChildren.length ? matchingChildren : group.children : group.children };
      if (matchingChildren.length) return { root: group.root, children: matchingChildren };
      return null;
    })
    .filter((g): g is { root: BankExam; children: BankExam[] } => Boolean(g));
  const filteredOrphans = orphans.filter(matchesSearch);
  const filteredRoots = groups.map((g) => g.root).filter(matchesSearch);
  const filteredShuffled = data.exams.filter((e) => e.lineageKind !== "root" && matchesSearch(e));

  const showGrouped = lineageFilter === "all";
  const visibleFlatList: BankExam[] = showGrouped
    ? [
        ...filteredGroups.flatMap((g) => [g.root, ...(expandedRoots.has(g.root.id) || Boolean(queryNorm) ? g.children : [])]),
        ...filteredOrphans,
      ]
    : lineageFilter === "root"
      ? filteredRoots
      : filteredShuffled;

  const visibleIds = visibleFlatList.map((e) => e.id);
  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someVisibleSelected;
  }, [someVisibleSelected]);

  const validSelectedIds = Array.from(selectedIds).filter((id) => examById.has(id));
  const singleSelectedExam = validSelectedIds.length === 1 ? examById.get(validSelectedIds[0]!) ?? null : null;
  const selectedPublishedCount = validSelectedIds.filter((id) => examById.get(id)?.published).length;
  const [bundleShareItems, setBundleShareItems] = useState<BundleShareItem[] | null>(null);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleIds) next.delete(id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleIds) next.add(id);
        return next;
      });
    }
  };

  const toggleRootChildren = (rootId: number) => {
    setExpandedRoots((prev) => {
      const next = new Set(prev);
      if (next.has(rootId)) next.delete(rootId);
      else next.add(rootId);
      return next;
    });
  };

  const toggleExamPanel = (examId: number, kind: ExamInlinePanelKind | null) => {
    setActivePanel((cur) => {
      if (!kind) return cur?.examId === examId ? null : cur;
      if (cur?.examId === examId && cur.kind === kind) return null;
      return { examId, kind };
    });
    if (kind) {
      window.setTimeout(() => {
        document.getElementById(`exam-card-${examId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    }
  };

  if (openExam) return <ExamPlayer examId={openExam} onBack={closeGeneratedExam} canSwap hideCasioButton />;

  const renderExamNode = (exam: BankExam, opts?: { isChild?: boolean; childCount?: number; childrenExpanded?: boolean; onToggleChildren?: () => void }) => (
    <ExamItem
      key={exam.id}
      exam={exam}
      viewMode={viewMode}
      isChild={opts?.isChild}
      childCount={opts?.childCount}
      childrenExpanded={opts?.childrenExpanded}
      onToggleChildren={opts?.onToggleChildren}
      selected={selectedIds.has(exam.id)}
      onToggleSelect={() => toggleSelect(exam.id)}
      activePanel={activePanel?.examId === exam.id ? activePanel.kind : null}
      onTogglePanel={(kind) => toggleExamPanel(exam.id, kind)}
      onOpen={() => openGeneratedExam(exam.id)}
      onJumpToRoot={jumpToRoot}
      highlighted={highlightId === exam.id}
    />
  );

  return <section className="generated-exams-section">
    <header className="bank-section-head">
      <div>
        <span>Mỗi mã đề là một bản hoán vị độc lập, kèm đáp án riêng</span>
        <h2>Đề đã tạo</h2>
      </div>
    </header>

    {data.exams.length ? (
      <div className="exams-toolbar">
        <div className="status-chips exam-lineage-filter" role="group" aria-label="Lọc đề theo dòng dõi">
          <button type="button" className={lineageFilter === "all" ? "active" : ""} aria-pressed={lineageFilter === "all"} onClick={() => setLineageFilter("all")}>Tất cả ({data.exams.length})</button>
          <button type="button" className={lineageFilter === "root" ? "active" : ""} aria-pressed={lineageFilter === "root"} onClick={() => setLineageFilter("root")}>Chỉ gốc ({rootCount})</button>
          <button type="button" className={lineageFilter === "shuffled" ? "active" : ""} aria-pressed={lineageFilter === "shuffled"} onClick={() => setLineageFilter("shuffled")}>Chỉ trộn ({shuffledCount})</button>
        </div>

        <div className="exams-toolbar-right">
          <input
            type="search"
            className="exams-search-input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Tìm nhanh tên đề, mã đề, khối…"
            aria-label="Tìm nhanh đề đã tạo"
          />
          <div className="exams-view-toggle" role="group" aria-label="Chế độ hiển thị danh sách đề">
            <button
              type="button"
              className={viewMode === "row" ? "active" : ""}
              aria-pressed={viewMode === "row"}
              onClick={() => pickViewMode("row")}
            >
              ☰ Hàng ngang
            </button>
            <button
              type="button"
              className={viewMode === "grid" ? "active" : ""}
              aria-pressed={viewMode === "grid"}
              onClick={() => pickViewMode("grid")}
            >
              ⊞ Ô lưới
            </button>
          </div>
        </div>
      </div>
    ) : null}

    {visibleFlatList.length > 0 ? (
      <div className="exams-select-all-row">
        <label className="exams-select-all-label">
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allVisibleSelected}
            onChange={toggleSelectAllVisible}
          />
          <span>Chọn tất cả ({visibleFlatList.length} đề đang lọc)</span>
        </label>
        {validSelectedIds.length > 0 ? (
          <button type="button" className="text-button" onClick={() => setSelectedIds(new Set())}>
            Bỏ chọn ({validSelectedIds.length})
          </button>
        ) : null}
      </div>
    ) : null}

    {/* THANH CÔNG CỤ THAO TÁC NỔI (STICKY BULK ACTION BAR) — TÁCH BẠCH NHÓM GỘP CHUNG VS ĐƠN LẺ */}
    {validSelectedIds.length > 0 ? (
      <div className="exams-bulk-bar" role="region" aria-label="Thanh thao tác đề đã chọn">
        <div className="exams-bulk-group">
          <span className="exams-bulk-count">Đã chọn <b>{validSelectedIds.length}</b> đề</span>
          <button
            type="button"
            className="secondary exam-btn-sm"
            disabled={bulkAction.isPending}
            onClick={() => bulkAction.mutate({ ids: validSelectedIds, operation: "publish" })}
          >
            🟢 Mở cho học sinh
          </button>
          <button
            type="button"
            className="secondary exam-btn-sm"
            disabled={bulkAction.isPending}
            onClick={() => bulkAction.mutate({ ids: validSelectedIds, operation: "unpublish" })}
          >
            🔒 Đóng đề (Về nháp)
          </button>
          <div className="exam-dropdown-wrap">
            <button
              type="button"
              className="primary exam-btn-sm"
              disabled={bulkZip.isPending}
              aria-expanded={zipMenuOpen}
              onClick={() => setZipMenuOpen((v) => !v)}
            >
              {bulkZip.isPending ? "Đang đóng gói .zip…" : `📦 Tải gói .zip (${validSelectedIds.length} đề) ▾`}
            </button>
            {zipMenuOpen ? (
              <div className="exam-dropdown-menu exams-zip-popover">
                <div className="exam-menu-group-label">Chọn định dạng gói .zip</div>
                <label className="exams-zip-opt">
                  <input type="radio" name="bulk-zip-fmt" checked={zipFormat === "word_mathtype"} onChange={() => setZipFormat("word_mathtype")} />
                  <span>Word MathType (.docx)</span>
                </label>
                <label className="exams-zip-opt">
                  <input type="radio" name="bulk-zip-fmt" checked={zipFormat === "pdf"} onChange={() => setZipFormat("pdf")} />
                  <span>PDF in giấy (.pdf)</span>
                </label>
                <label className="exams-zip-opt">
                  <input type="radio" name="bulk-zip-fmt" checked={zipFormat === "tex"} onChange={() => setZipFormat("tex")} />
                  <span>LaTeX gốc (.tex)</span>
                </label>
                <label className="exams-zip-opt exams-zip-check">
                  <input type="checkbox" checked={zipIncludeAnswers} onChange={(e) => setZipIncludeAnswers(e.target.checked)} />
                  <span>Kèm đáp án &amp; lời giải chi tiết</span>
                </label>
                <button
                  type="button"
                  className="primary exam-btn-sm"
                  style={{ width: "100%", marginTop: 6 }}
                  disabled={bulkZip.isPending}
                  onClick={() => bulkZip.mutate({ ids: validSelectedIds, format: zipFormat, includeAnswers: zipIncludeAnswers })}
                >
                  {bulkZip.isPending ? "Đang xuất…" : `Tải ngay (${validSelectedIds.length} đề)`}
                </button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="primary exam-btn-sm"
            onClick={() => {
              const items: BundleShareItem[] = validSelectedIds.flatMap((id) => {
                const ex = examById.get(id);
                return ex ? [{ kind: "generated" as const, id: ex.id, title: ex.versionCode ? `${ex.title} (Mã ${ex.versionCode})` : ex.title }] : [];
              });
              if (items.length) setBundleShareItems(items);
            }}
          >
            🤝 Chia sẻ cho GV ({validSelectedIds.length} đề)
          </button>
          <button
            type="button"
            className="secondary exam-btn-sm danger-text"
            disabled={bulkAction.isPending}
            onClick={() => setConfirmBulkDelete(true)}
          >
            🗑 Xóa ({validSelectedIds.length} đề)
          </button>
        </div>

        {/* NHÓM CHỨC NĂNG ĐƠN LẺ — CHỈ HIỆN KHI TÍCH ĐÚNG 1 ĐỀ */}
        {singleSelectedExam ? (
          <div className="exams-bulk-single">
            <span className="exams-bulk-single-label">Mã {singleSelectedExam.versionCode}:</span>
            <button type="button" className="secondary exam-btn-sm" onClick={() => openGeneratedExam(singleSelectedExam.id)}>Mở đề</button>
            <button type="button" className="secondary exam-btn-sm" onClick={() => toggleExamPanel(singleSelectedExam.id, "key")}>Bảng đáp án</button>
            <button type="button" className="secondary exam-btn-sm" onClick={() => toggleExamPanel(singleSelectedExam.id, "links")}>Link thi online</button>
            <button type="button" className="secondary exam-btn-sm" onClick={() => toggleExamPanel(singleSelectedExam.id, "code")}>Chia sẻ mã GV</button>
            <button type="button" className="secondary exam-btn-sm" onClick={() => toggleExamPanel(singleSelectedExam.id, "shuffle")}>Trộn thi online</button>
            <button type="button" className="secondary exam-btn-sm" disabled={bulkSendToShuffler.isPending} onClick={() => bulkSendToShuffler.mutate(singleSelectedExam)}>Trộn in giấy (.zip)</button>
          </div>
        ) : null}
      </div>
    ) : null}

    {bundleShareItems ? (
      <BundleShareModal items={bundleShareItems} onClose={() => setBundleShareItems(null)} />
    ) : null}

    {confirmBulkDelete ? (
      <div className="discard-backdrop">
        <div className="discard-dialog" role="alertdialog" aria-modal="true" aria-labelledby="bulk-del-title">
          <h3 id="bulk-del-title">Xóa {validSelectedIds.length} đề đã chọn?</h3>
          <p>
            Các đề đã chọn cùng bảng đáp án tương ứng sẽ bị xóa khỏi danh sách (ngân hàng câu hỏi gốc không bị ảnh hưởng).
            {selectedPublishedCount > 0
              ? ` Lưu ý: Có ${selectedPublishedCount} đề đang mở cho học sinh — hệ thống sẽ tự động bỏ qua các đề đang mở và báo rõ sau khi xóa.`
              : ""}
          </p>
          <div className="form-actions">
            <button type="button" className="secondary" disabled={bulkAction.isPending} onClick={() => setConfirmBulkDelete(false)}>Hủy</button>
            <button type="button" className="danger" disabled={bulkAction.isPending} onClick={() => bulkAction.mutate({ ids: validSelectedIds, operation: "delete" })}>
              {bulkAction.isPending ? "Đang xóa…" : `Xác nhận xóa (${validSelectedIds.length} đề)`}
            </button>
          </div>
        </div>
      </div>
    ) : null}

    {showGrouped ? (
      <div className={viewMode === "grid" ? "exams-grid-list" : "exams-gmail-list"}>
        {filteredGroups.map((group) => {
          const isOpen = expandedRoots.has(group.root.id) || Boolean(queryNorm);
          return (
            <Fragment key={group.root.id}>
              {renderExamNode(group.root, {
                childCount: group.children.length,
                childrenExpanded: isOpen,
                onToggleChildren: group.children.length ? () => toggleRootChildren(group.root.id) : undefined,
              })}
              {isOpen && group.children.length > 0 ? (
                viewMode === "grid" ? (
                  group.children.map((child) => renderExamNode(child, { isChild: true }))
                ) : (
                  <div className="exams-gmail-children" aria-label={`Các bản trộn của đề gốc mã ${group.root.versionCode}`}>
                    {group.children.map((child) => renderExamNode(child, { isChild: true }))}
                  </div>
                )
              ) : null}
            </Fragment>
          );
        })}
        {filteredOrphans.length ? (
          <>
            <p className="exam-group-label exams-orphan-heading">Bản trộn không còn đề gốc trong danh sách</p>
            {filteredOrphans.map((exam) => renderExamNode(exam))}
          </>
        ) : null}
      </div>
    ) : (
      <div className={viewMode === "grid" ? "exams-grid-list" : "exams-gmail-list"}>
        {(lineageFilter === "root" ? filteredRoots : filteredShuffled).map((exam) => renderExamNode(exam))}
      </div>
    )}

    {!data.exams.length ? <div className="inline-empty"><b>Chưa có đề.</b><span>Vào Ma trận đề, chọn “Sinh đề từ ma trận” để hệ thống bốc câu ngẫu nhiên theo ma trận.</span></div> : null}
    {data.exams.length && !visibleFlatList.length ? <div className="inline-empty"><b>Không tìm thấy đề phù hợp.</b><span>Thử xóa từ khóa tìm kiếm hoặc đổi bộ lọc Tất cả / Chỉ gốc / Chỉ trộn.</span></div> : null}
  </section>;
}

function SolutionVideoForm({ initial, lessons, onDone, isTeacher = false }: { initial?: SolutionVideo; lessons: BankLesson[]; onDone: () => void; isTeacher?: boolean }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [kind, setKind] = useState<VideoKind>(initial?.kind ?? "solution");
  const [track, setTrack] = useState(initial?.track ?? "");
  const [lessonId, setLessonId] = useState<number>(initial?.lessonId ?? 0);
  const [visibility, setVisibility] = useState<VideoVisibility>(isTeacher ? "private" : initial ? videoExt(initial).visibility ?? "public" : "public");
  // Gắn video vào một câu hỏi trong ngân hàng (được phép để trống): tìm
  // theo nội dung đề bài vì listQuestionBank chỉ trả tối đa 50 câu/lần.
  const [bankQuestionId, setBankQuestionId] = useState<number | null>(initial ? videoExt(initial).bankQuestionId ?? null : null);
  const [questionSearch, setQuestionSearch] = useState("");
  const [debouncedQuestionSearch, setDebouncedQuestionSearch] = useState("");
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedQuestionSearch(questionSearch.trim()), 300); return () => window.clearTimeout(timer); }, [questionSearch]);
  const linkedQuestion = useQuery({ queryKey: ["question-bank", "video-link", bankQuestionId], queryFn: () => api.listQuestionBank({ search: "", id: bankQuestionId ?? 0, limit: 1, offset: 0 }), enabled: bankQuestionId !== null });
  const questionSearchResults = useQuery({ queryKey: ["question-bank", "video-link-search", debouncedQuestionSearch], queryFn: () => api.listQuestionBank({ search: debouncedQuestionSearch, limit: 10, offset: 0 }), enabled: debouncedQuestionSearch.length >= 2 });
  const linkOptions = [...(linkedQuestion.data?.questions ?? []), ...(questionSearchResults.data?.questions ?? [])].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index);
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [questionTex, setQuestionTex] = useState(initial?.questionTex ?? "");
  const [videoUrl, setVideoUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      let videoUploadId: string | undefined;
      if (file) {
        setUploadPct(0);
        try {
          videoUploadId = await uploadVideoFile(file, (sent, total) => setUploadPct(Math.round((sent / total) * 100)));
        } finally {
          setUploadPct(null);
        }
      }
      return api.saveSolutionVideo(withExtraFields({ id: initial?.id, title, kind, track: track.trim(), summary, questionTex, bankLessonId: lessonId || null, videoUrl: file ? undefined : videoUrl.trim() || undefined, videoUploadId }, { visibility, bankQuestionId }));
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["solution-videos"] }); toast.success(initial ? "Đã lưu thay đổi video" : "Đã thêm video vào kho", visibility === "private" ? `“${title}” đã lưu — chỉ mình bạn thấy, học sinh chưa xem được.` : `“${title}” đã sẵn sàng cho học sinh xem.`); onDone(); },
    onError: (error) => toast.fromError(error, "Không lưu được video"),
  });
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    if (picked && picked.size > MAX_VIDEO_BYTES) { event.target.value = ""; setFile(null); setFileError(VIDEO_TOO_BIG_MESSAGE); return; }
    if (picked && (!["video/mp4", "video/webm"].includes(picked.type) || /\.mov$/i.test(picked.name) || /\.qt$/i.test(picked.name))) { event.target.value = ""; setFile(null); setFileError(VIDEO_FORMAT_MESSAGE); return; }
    setFileError("");
    setFile(picked);
  };
  const pickLesson = (value: number) => {
    setLessonId(value);
    const lesson = lessons.find((item) => item.id === value);
    if (lesson && !track.trim()) setTrack(lesson.grade);
  };
  const pickKind = (value: VideoKind) => {
    setKind(value);
    if (value === "vact") setTrack("V-ACT");
    if (value === "exam_prep" && !track.trim()) setTrack("Luyện thi tốt nghiệp");
  };
  return <form className="bank-editor" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
    <header><div><span>{initial ? `Video #${initial.id}` : "Video mới"}</span><h2>{initial ? "Sửa video" : "Thêm video"}</h2></div><button type="button" className="text-button" onClick={onDone}>Đóng</button></header>
    {initial?.url ? <div className="video-preview"><span>Video hiện tại</span><div className="video-shell"><EmbedVideoPlayer src={initial.url} title={`Video ${initial.title}`} /></div><small>Giữ nguyên video này nếu bạn không tải file mới hay dán liên kết mới.</small></div> : null}
    <div className="bank-form-grid">
      <label><span>Tiêu đề video <span className="required-mark" aria-hidden="true">*</span></span><input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={160} placeholder="Ví dụ: Giải chi tiết câu vận dụng cao — Đồ thị hàm số" /></label>
      <label><span>Loại video</span><select value={kind} onChange={(e) => pickKind(e.target.value as VideoKind)}>{(Object.keys(videoKindLabels) as VideoKind[]).map((value) => <option key={value} value={value}>{videoKindLabels[value]}</option>)}</select></label>
      <label><span>Công khai / Riêng tư</span><select value={visibility} disabled={isTeacher} onChange={(e) => setVisibility(e.target.value as VideoVisibility)} aria-label="Loại video — công khai hay riêng tư"><option value="public">🌐 Công khai</option><option value="private">🔒 Riêng tư — chỉ mình bạn thấy</option></select>{isTeacher ? <small>Video của giáo viên tự đăng ký mặc định riêng tư — đăng công khai không thuộc dịch vụ cơ bản.</small> : <small>Quản trị đăng công khai được; video giáo viên tự đăng ký mặc định riêng tư.</small>}</label>
      <label><span>Chương trình / phạm vi</span><select value={TRACK_SUGGESTIONS.includes(track) || !track ? track : "__custom__"} onChange={(e) => { const value = e.target.value; setTrack(value === "__custom__" ? track : value); }} aria-label="Chương trình / phạm vi của video"><option value="">— Chọn chương trình —</option>{TRACK_SUGGESTIONS.map((item) => <option key={item} value={item}>{item}</option>)}{TRACK_SUGGESTIONS.includes(track) || !track ? null : <option value="__custom__">{track}</option>}</select><small>Video thuộc chương trình nào — học sinh lọc và tìm video theo mục này.</small></label>
      <label><span>Thuộc bài học (không bắt buộc) — sổ theo khối và chương</span><select value={lessonId} onChange={(e) => pickLesson(Number(e.target.value))}><option value={0}>Không gắn bài học cụ thể</option>{gradeOptions(lessons).map((grade) => chapterGroups(lessons.filter((item) => item.grade === grade)).map((group) => group.chapter
        ? <optgroup key={`${grade}|${group.chapter}`} label={`${grade} — ${group.chapter}`}>{group.lessons.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>
        : <optgroup key={`${grade}|phang`} label={grade}>{group.lessons.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>))}</select><small>Video bài học / bài giải nên gắn đúng bài; video luyện thi hay V-ACT có thể để trống và chỉ ghi chương trình ở trên.</small></label>
      <label><span>Gắn vào câu hỏi (không bắt buộc)</span><input value={questionSearch} onChange={(e) => setQuestionSearch(e.target.value)} placeholder="Gõ vài từ trong đề bài để tìm câu hỏi…" aria-label="Tìm câu hỏi để gắn video" /><select value={bankQuestionId ?? 0} onChange={(e) => setBankQuestionId(Number(e.target.value) || null)} aria-label="Chọn câu hỏi gắn video"><option value={0}>Không gắn câu hỏi cụ thể</option>{linkOptions.map((item) => <option key={item.id} value={item.id}>Câu #{item.id} · {item.lesson} — {shortPrompt(item.promptTex)}</option>)}</select><small>Video bài giải gắn đúng câu thì câu đó hiện dấu “có video bài giải” trong thư viện.</small></label>
      <label><span>Tải video lên</span><input type="file" accept="video/mp4,video/webm" onChange={onFile} /><small>Chỉ MP4 hoặc WebM. Giới hạn 90 MB là <b>dung lượng tệp</b> khi tải trực tiếp — không phải giới hạn số phút; thời lượng bao lâu cũng được miễn tệp nhẹ hơn 90 MB.</small></label>
      <label><span>…hoặc dán liên kết video (không giới hạn thời lượng)</span><input type="url" value={videoUrl} disabled={Boolean(file)} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" /><small>Video dài tới <b>100 phút và hơn</b>: tải lên YouTube hoặc Vimeo trước rồi dán liên kết — phía liên kết không giới hạn dung lượng lẫn thời lượng, và trình nhúng chính thức có sẵn chọn chất lượng HD/Full HD, âm lượng, toàn màn hình, phụ đề/dịch phụ đề.</small></label>
    </div>
    <label className="tex-field"><span>Tóm tắt video</span><textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} maxLength={2000} placeholder="Video nói về nội dung gì, gồm những ý chính nào… — phần này hiện ngay dưới video khi học sinh đang xem." /></label>
    <TexEditor label={kind === "solution" ? "Bài toán / câu hỏi video giải quyết (TeX)" : "Câu hỏi liên quan trong video (TeX, không bắt buộc)"} value={questionTex} onChange={setQuestionTex} rows={4} placeholder="Dán đề bài toán mà video chữa, ví dụ: Cho hàm số $y=x^2-2x+3$… — hiện dưới video để học sinh đối chiếu khi xem." />
    {!lessons.length ? <p className="form-note">Chưa có bài học nào trong danh mục — video vẫn lưu được nếu bạn ghi rõ chương trình/phạm vi ở trên; khi có bài học, quay lại gắn video vào bài để học sinh tìm theo bài.</p> : null}
    {fileError ? <p className="error">{fileError}</p> : null}
    {save.error ? <p className="error">{String(save.error)}</p> : null}
    <div className="form-actions"><button className="primary" disabled={save.isPending}>{uploadPct !== null ? `Đang tải video lên… ${uploadPct}%` : save.isPending ? "Đang lưu…" : initial ? "Lưu thay đổi" : "Thêm video"}</button></div>
  </form>;
}

type VideoCategoryFilter = "all" | "casio" | "solution" | "lesson";

function SolutionVideos({ lessons, isTeacher = false }: { lessons: BankLesson[]; isTeacher?: boolean }) {
  const queryClient = useQueryClient();
  // W5-5 (R41-045): Timeout 15s + nút Thử lại chống treo "Đang tải kho video..."
  const videos = useQuery({
    queryKey: ["solution-videos"],
    retry: false,
    queryFn: () =>
      runActionWithTimeout(
        () => api.listSolutionVideos({}),
        15_000,
        "Tải kho video quá 15 giây. Vui lòng bấm Thử lại.",
      ),
  });
  const [editing, setEditing] = useState<SolutionVideo | "new" | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<VideoCategoryFilter>("all");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | VideoVisibility>("all");
  const [videoGridCols, setVideoGridCols] = useState(3);

  const solList = videos.data?.videos ?? [];
  const casioList = videos.data?.casioVideos ?? [];
  const courseLessonList = videos.data?.courseLessonVideos ?? [];
  const casioCardCount = videos.data?.casioCardCount ?? casioList.length;
  const casioClipCount = videos.data?.casioClipCount ?? casioList.reduce((sum, item) => sum + (item.video580Url ? 1 : 0) + (item.video880Url ? 1 : 0), 0);
  const totalCardCount = videos.data?.totalCardCount ?? (solList.length + courseLessonList.length + casioCardCount);
  const totalClipCount = videos.data?.totalClipCount ?? videos.data?.totalVideoCount ?? (solList.length + courseLessonList.length + casioClipCount);

  const visibleSolVideos = useMemo(
    () =>
      solList.filter((video) => {
        if (visibilityFilter !== "all" && (videoExt(video).visibility ?? "public") !== visibilityFilter) return false;
        if (categoryFilter === "solution") return video.kind === "solution";
        if (categoryFilter === "lesson") return video.kind === "lesson" || video.kind === "exam_prep" || video.kind === "vact";
        if (categoryFilter === "casio") return false;
        return true;
      }),
    [solList, visibilityFilter, categoryFilter],
  );
  const showCasio = categoryFilter === "all" || categoryFilter === "casio";
  const showCourseLessons = categoryFilter === "all" || categoryFilter === "lesson";
  const solutionOnlyCount = solList.filter((v) => v.kind === "solution").length;
  const lessonOnlyCount = solList.filter((v) => v.kind !== "solution").length + courseLessonList.length;

  // W5-8 (R41-048..049): Phẳng hóa toàn bộ thẻ theo thứ tự tất định có khóa duy nhất,
  // ảo hóa theo hàng lưới để số thẻ DOM mount cùng lúc <= 40, gắn aria-setsize đúng tổng thẻ đang lọc.
  type VirtualVideoCardEntry =
    | { kind: "casio"; cardKey: string; globalIndex: number; item: NonNullable<typeof videos.data>["casioVideos"][number] }
    | { kind: "course-lesson"; cardKey: string; globalIndex: number; item: NonNullable<typeof videos.data>["courseLessonVideos"][number] }
    | { kind: "solution"; cardKey: string; globalIndex: number; groupLabel: string; item: SolutionVideo };

  const allVisibleVideoCards = useMemo<VirtualVideoCardEntry[]>(() => {
    const out: VirtualVideoCardEntry[] = [];
    const seen = new Set<string>();
    if (showCasio) {
      for (const item of casioList) {
        const cardKey = `casio:${item.code}`;
        if (seen.has(cardKey)) continue;
        seen.add(cardKey);
        out.push({ kind: "casio", cardKey, globalIndex: out.length, item });
      }
    }
    if (showCourseLessons) {
      for (const item of courseLessonList) {
        const cardKey = `course-lesson:${item.id}`;
        if (seen.has(cardKey)) continue;
        seen.add(cardKey);
        out.push({ kind: "course-lesson", cardKey, globalIndex: out.length, item });
      }
    }
    const groups = new Map<string, SolutionVideo[]>();
    for (const video of visibleSolVideos) {
      const key = videoGroupKey(video);
      const bucket = groups.get(key) ?? [];
      bucket.push(video);
      groups.set(key, bucket);
    }
    for (const [groupLabel, items] of groups.entries()) {
      for (const item of items) {
        const cardKey = `sol-video:${item.id}`;
        if (seen.has(cardKey)) continue;
        seen.add(cardKey);
        out.push({ kind: "solution", cardKey, globalIndex: out.length, groupLabel, item });
      }
    }
    return out;
  }, [showCasio, casioList, showCourseLessons, courseLessonList, visibleSolVideos]);

  const filteredCardTotal = allVisibleVideoCards.length;
  const cols = Math.max(1, videoGridCols);
  const videoGridRows = useMemo(() => {
    const rows: VirtualVideoCardEntry[][] = [];
    for (let i = 0; i < allVisibleVideoCards.length; i += cols) {
      rows.push(allVisibleVideoCards.slice(i, i + cols));
    }
    return rows;
  }, [allVisibleVideoCards, cols]);

  // Luôn giữ số thẻ DOM mount <= 36 (<= 40 yêu cầu W5-8) dù lưới 1, 2 hay 3 cột.
  const maxMountedRows = Math.max(4, Math.floor(36 / cols));
  const videoVirtual = useVirtualWindow({
    rowCount: videoGridRows.length,
    estimateRowHeight: 420,
    overscan: 2,
    maxMountedRows,
    enabled: true,
  });

  useEffect(() => {
    const w = videoVirtual.containerWidth;
    const nextCols = w < 680 ? 1 : w < 1100 ? 2 : 3;
    setVideoGridCols((prev) => (prev === nextCols ? prev : nextCols));
  }, [videoVirtual.containerWidth]);

  const visibleVideoRows = videoGridRows.slice(videoVirtual.startRow, videoVirtual.endRow);

  const remove = useMutation({ mutationFn: (id: number) => api.deleteSolutionVideo({ id }), onSuccess: async () => { setDeleteId(null); await queryClient.invalidateQueries({ queryKey: ["solution-videos"] }); toast.success("Đã xóa video", "Video đã được gỡ khỏi kho video."); }, onError: (error) => toast.fromError(error, "Không xóa được video") });
  if (editing) return <SolutionVideoForm initial={editing === "new" ? undefined : editing} lessons={lessons} isTeacher={isTeacher} onDone={() => setEditing(null)} />;
  const hasAnyVisible = filteredCardTotal > 0;
  const isVideosLoading = videos.isPending && !videos.data;
  return <section className="video-manager">
    <header className="bank-section-head">
      <div>
        <span>
          {isVideosLoading ? (
            "Đang tải kho video…"
          ) : (
            <>
              {totalCardCount.toLocaleString("vi-VN")} thẻ ({totalClipCount.toLocaleString("vi-VN")} tệp video)
              {casioCardCount > 0 ? ` · ${casioCardCount} thẻ đôi (${casioClipCount} tệp 580/880)` : ""}
              {courseLessonList.length > 0 ? ` · ${courseLessonList.length} video bài giảng khóa học` : ""}
            </>
          )}
        </span>
        {!isVideosLoading &&
        ((videos.data as { privateCardCount?: number; publicCardCount?: number } | undefined)?.privateCardCount ?? 0) > 0 ? (
          <p className="form-note" style={{ margin: "4px 0 0" }} data-staff-video-scope-note="true">
            Đang xem toàn kho GV: <b>{totalCardCount.toLocaleString("vi-VN")} thẻ</b> (Công khai:{" "}
            <b>
              {(
                (videos.data as { publicCardCount?: number } | undefined)?.publicCardCount ??
                Math.max(
                  0,
                  totalCardCount -
                    ((videos.data as { privateCardCount?: number } | undefined)?.privateCardCount ?? 0),
                )
              ).toLocaleString("vi-VN")}
            </b>{" "}
            · Nội bộ:{" "}
            <b>
              {((videos.data as { privateCardCount?: number } | undefined)?.privateCardCount ?? 0).toLocaleString("vi-VN")}
            </b>
            )
          </p>
        ) : null}
      </div>
      <button className="primary" onClick={() => setEditing("new")}>+ Thêm video</button>
    </header>
    <VideoManagerViewToggleBar /><div className="video-category-tabs" role="tablist" aria-label="Lọc danh mục Kho video">
      <button type="button" role="tab" aria-selected={categoryFilter === "all"} className={categoryFilter === "all" ? "active" : ""} onClick={() => setCategoryFilter("all")}>
        {isVideosLoading ? "Tất cả · đang tải…" : `Tất cả · ${totalCardCount.toLocaleString("vi-VN")} thẻ (${totalClipCount.toLocaleString("vi-VN")} tệp video)`}
      </button>
      <button type="button" role="tab" aria-selected={categoryFilter === "casio"} className={categoryFilter === "casio" ? "active" : ""} onClick={() => setCategoryFilter("casio")}>
        {isVideosLoading ? "🧮 Bấm máy Casio · đang tải…" : `🧮 Bấm máy Casio · ${casioCardCount} thẻ đôi (${casioClipCount} tệp 580/880)`}
      </button>
      <button type="button" role="tab" aria-selected={categoryFilter === "solution"} className={categoryFilter === "solution" ? "active" : ""} onClick={() => setCategoryFilter("solution")}>
        {isVideosLoading ? "📝 Video bài giải câu hỏi" : `📝 Video bài giải câu hỏi (${solutionOnlyCount.toLocaleString("vi-VN")})`}
      </button>
      <button type="button" role="tab" aria-selected={categoryFilter === "lesson"} className={categoryFilter === "lesson" ? "active" : ""} onClick={() => setCategoryFilter("lesson")}>
        {isVideosLoading ? "📘 Bài học chuyên đề" : `📘 Bài học chuyên đề (${lessonOnlyCount.toLocaleString("vi-VN")})`}
      </button>
    </div>
    {categoryFilter === "solution" || categoryFilter === "lesson" ? (
      <div className="bank-filters"><label><span>Phạm vi</span><select aria-label="Lọc video theo loại công khai hay riêng tư" value={visibilityFilter} onChange={(e) => setVisibilityFilter(e.target.value as "all" | VideoVisibility)}><option value="all">Tất cả phạm vi</option><option value="public">🌐 Công khai</option><option value="private">🔒 Riêng tư</option></select></label></div>
    ) : null}
    {videos.isPending ? (
      <div className="video-loading-skeleton" data-video-loading-skeleton="true" role="status" aria-live="polite">
        <div className="bank-loading-label">Đang tải kho video…</div>
        <div className="video-skeleton-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="video-skeleton-card">
              <div className="bank-skeleton-bar w-thumb" />
              <div className="bank-skeleton-bar w-prompt" />
              <div className="bank-skeleton-bar w-meta" />
            </div>
          ))}
        </div>
      </div>
    ) : videos.error ? (
      <div className="inline-empty" role="alert" style={{ borderColor: "rgba(220,38,38,0.35)" }}>
        <b>Không tải được kho video</b>
        <span>{String(videos.error)}</span>
        <button type="button" className="secondary" onClick={() => void videos.refetch()}>Thử lại</button>
      </div>
    ) : hasAnyVisible ? (
      <div
        ref={videoVirtual.containerRef}
        className="video-groups"
        role="list"
        aria-setsize={filteredCardTotal}
        data-virtual-video-grid={videoVirtual.virtualized ? "1" : "0"}
        data-total-cards={filteredCardTotal}
      >
        {videoVirtual.topSpacerPx > 0 ? <div aria-hidden="true" style={{ height: videoVirtual.topSpacerPx }} /> : null}
        {visibleVideoRows.map((rowEntries, localIdx) => {
          const absRowIndex = videoVirtual.startRow + localIdx;
          return (
            <div
              key={`vrow-${absRowIndex}-${rowEntries[0]?.cardKey ?? localIdx}`}
              className="video-card-list"
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gap: 14,
                marginBottom: 14,
              }}
            >
              {rowEntries.map((entry) => {
                if (entry.kind === "casio") {
                  return (
                    <div
                      key={entry.cardKey}
                      role="listitem"
                      aria-posinset={entry.globalIndex + 1}
                      data-video-card-key={entry.cardKey}
                    >
                      <CasioTwinVideoCard item={entry.item} />
                    </div>
                  );
                }
                if (entry.kind === "course-lesson") {
                  const lv = entry.item;
                  return (
                    <article
                      key={entry.cardKey}
                      role="listitem"
                      aria-posinset={entry.globalIndex + 1}
                      data-video-card-key={entry.cardKey}
                    >
                      <div className="video-card-head">
                        <b>{typeof lv.title === "string" && (lv.title.includes("$") || lv.title.includes("\\")) ? <MathText>{lv.title}</MathText> : lv.title}</b>
                      </div>
                      <div className="question-badges">
                        <span>📘 Bài giảng khóa học</span>
                        <span>{lv.grade}</span>
                        <span>{typeof lv.courseTitle === "string" && (lv.courseTitle.includes("$") || lv.courseTitle.includes("\\")) ? <MathText>{lv.courseTitle}</MathText> : lv.courseTitle}</span>
                      </div>
                      <div className="video-shell">
                        <EmbedVideoPlayer
                          src={lv.url}
                          title={`Video ${lv.title}`}
                          posterBadges={["📘 Bài giảng khóa học", lv.grade]}
                        />
                      </div>
                      <PlayerSourceNote src={lv.url} />
                      {lv.summary ? <p className="form-note" style={{ marginTop: 6 }}>{typeof lv.summary === "string" && (lv.summary.includes("$") || lv.summary.includes("\\")) ? <MathText>{lv.summary}</MathText> : lv.summary}</p> : null}
                    </article>
                  );
                }
                const video = entry.item;
                return (
                  <article
                    key={entry.cardKey}
                    role="listitem"
                    aria-posinset={entry.globalIndex + 1}
                    data-video-card-key={entry.cardKey}
                  >
                    <div className="video-card-head">
                      <b>{typeof video.title === "string" && (video.title.includes("$") || video.title.includes("\\")) ? <MathText>{video.title}</MathText> : video.title}</b>
                      <div className="question-actions">
                        <button className="secondary" onClick={() => setEditing(video)}>Sửa</button>
                        {deleteId === video.id ? (
                          <>
                            <button className="danger" onClick={() => remove.mutate(video.id)}>Xóa thật</button>
                            <button className="text-button" onClick={() => setDeleteId(null)}>Hủy</button>
                          </>
                        ) : (
                          <button className="text-button muted" onClick={() => setDeleteId(video.id)}>Xóa</button>
                        )}
                      </div>
                    </div>
                    <div className="question-badges">
                      <span>{entry.groupLabel}</span>
                      <span>{visibilityLabel(videoExt(video).visibility)}</span>
                      {videoExt(video).bankQuestionId ? <span>Gắn câu #{videoExt(video).bankQuestionId}</span> : null}
                    </div>
                    {video.url ? (
                      <>
                        <div className="video-shell">
                          <EmbedVideoPlayer
                            src={video.url}
                            title={`Video ${video.title}`}
                            posterBadges={[
                              videoKindLabels[video.kind] ?? "Video bài giải",
                              video.grade ?? "",
                              videoExt(video).bankQuestionId ? `Q${videoExt(video).bankQuestionId}` : "",
                            ]}
                          />
                        </div>
                        <PlayerSourceNote src={video.url} />
                      </>
                    ) : (
                      <p className="form-note">Video chưa có nguồn phát.</p>
                    )}
                    <p className="like-count-line"><span aria-hidden="true">♥</span> {video.likeCount} lượt thả tim từ học sinh</p>
                    <VideoDetail video={video} />
                  </article>
                );
              })}
            </div>
          );
        })}
        {videoVirtual.bottomSpacerPx > 0 ? <div aria-hidden="true" style={{ height: videoVirtual.bottomSpacerPx }} /> : null}
      </div>
    ) : <div className="inline-empty"><b>Chưa có video nào trong mục này.</b><span>Hãy đổi bộ lọc phía trên hoặc bấm “+ Thêm video” để tải video bài giải / bài học mới.</span></div>}
    {remove.error ? <p className="error">{String(remove.error)}</p> : null}
  </section>;
}

// ===== Sơ đồ mạng lưới bài học → video (cổng học sinh, mục Kho video) =====
// Thay danh sách video dài phải kéo xuống cuối mới chọn được: khung giữa
// hiện các NÚT BÀI HỌC nối bằng đường nối tới các NÚT VIDEO của bài đó.
// Ban đầu mọi bài đều thu gọn; bấm nút bài học thì mạng video của bài bung
// ra, bấm lại thì thu gọn. Bấm nút video thì KHUNG GIỮA CHUYỂN HẲN SANG
// TRANG XEM VIDEO (SolutionVideoCenterPlayer bên dưới, trình phát lớn
// chiếm khung giữa) — không còn trình phát nhỏ ở khung phải nữa. Nút
// "Quay lại sơ đồ" ở trang xem video quay về sơ đồ: trạng thái bung của
// bài học nằm trong chính component này (không bị hủy khi chuyển qua
// trang xem video) nên bài vẫn bung và nút video vừa xem vẫn tô sáng
// kèm nhãn "Đang xem" (selectedVideoId do StudentPortal giữ, không bị
// xóa khi quay lại). Chọn video vẫn ghi nhận "đã mở xem" như trước;
// thả tim/lưu và "đã xem xong" nằm ngay tại trang xem video khung giữa.
export function SolutionVideoLibrary({ accessCode, sessionToken, watchedIds, completedIds, selectedVideoId, onSelectVideo, watchingVideo = false, onBackToNetwork, showEmpty = false, onGoLibrary }: { accessCode?: string; sessionToken?: string; watchedIds?: Set<number>; completedIds?: Set<number>; selectedVideoId?: number | null; onSelectVideo?: (videoId: number | null) => void; watchingVideo?: boolean; onBackToNetwork?: () => void; showEmpty?: boolean; onGoLibrary?: () => void } = {}) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["solution-videos"],
    retry: false,
    queryFn: () =>
      runActionWithTimeout(
        () => api.listSolutionVideos({}),
        15_000,
        "Tải kho video quá 15 giây. Vui lòng bấm Thử lại.",
      ),
  });
  const loggedIn = Boolean(accessCode || sessionToken);
  const marks = useQuery({ queryKey: ["my-video-marks", accessCode ?? "", sessionToken ?? ""], queryFn: () => api.getMyVideoMarks({ accessCode, sessionToken }), enabled: loggedIn });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [studentCat, setStudentCat] = useState<VideoCategoryFilter>("all");
  const recordedRef = useRef<Set<number>>(new Set());
  const record = useMutation({
    mutationFn: ({ videoId, completed }: { videoId: number; completed: boolean }) => api.recordVideoProgress({ videoId, completed, accessCode, sessionToken }),
    onSuccess: (_result, variables) => { queryClient.invalidateQueries({ queryKey: ["student-missions"] }); if (variables.completed) toast.success("Đã ghi nhận xem xong video", "Giáo viên sẽ thấy tiến độ này; nhiệm vụ xem video (nếu có) cũng tự hoàn thành."); },
    onError: (error, variables) => { if (variables.completed) toast.fromError(error, "Không ghi nhận được tiến độ video"); },
  });
  const videos = list.data?.videos ?? [];
  const casioVideos = list.data?.casioVideos ?? [];
  const courseLessonVideos = list.data?.courseLessonVideos ?? [];
  const casioCardCount = list.data?.casioCardCount ?? casioVideos.length;
  const casioClipCount = list.data?.casioClipCount ?? casioVideos.reduce((sum, item) => sum + (item.video580Url ? 1 : 0) + (item.video880Url ? 1 : 0), 0);
  const totalCardCount = list.data?.totalCardCount ?? (videos.length + courseLessonVideos.length + casioCardCount);
  const totalClipCount = list.data?.totalClipCount ?? list.data?.totalVideoCount ?? (videos.length + courseLessonVideos.length + casioClipCount);
  const totalVideoCount = totalClipCount;
  const markOf = (videoId: number) => marks.data?.marks.find((item) => item.videoId === videoId);
  const savedCount = videos.filter((video) => markOf(video.id)?.saved).length;
  const visibleVideos = videos.filter((video) => {
    if (showSavedOnly && !markOf(video.id)?.saved) return false;
    if (studentCat === "solution") return video.kind === "solution";
    if (studentCat === "lesson") return video.kind !== "solution";
    if (studentCat === "casio") return false;
    return true;
  });
  const groups = new Map<string, SolutionVideo[]>();
  for (const video of visibleVideos) {
    const key = videoGroupKey(video);
    const bucket = groups.get(key) ?? [];
    bucket.push(video);
    groups.set(key, bucket);
  }
  const noteOpened = (videoId: number) => {
    if (!loggedIn || recordedRef.current.has(videoId)) return;
    recordedRef.current.add(videoId);
    record.mutate({ videoId, completed: false });
  };
  const selectVideo = (videoId: number) => {
    onSelectVideo?.(videoId);
    noteOpened(videoId);
  };
  // Video được chọn từ nơi khác (ví dụ thẻ "Video đã lưu" ở khung phải):
  // bung nhóm chứa video đó trong sơ đồ và ghi nhận đã mở như bấm trực tiếp.
  const selectedGroupKey = selectedVideoId ? (() => { const found = videos.find((video) => video.id === selectedVideoId); return found ? videoGroupKey(found) : null; })() : null;
  useEffect(() => {
    if (!selectedVideoId) return;
    if (selectedGroupKey) setExpanded((current) => { if (current.has(selectedGroupKey)) return current; const next = new Set(current); next.add(selectedGroupKey); return next; });
    noteOpened(selectedVideoId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVideoId, selectedGroupKey, loggedIn]);
  if (list.isPending) return null;
  if (totalVideoCount === 0) return showEmpty ? <section className="solution-videos"><header><span>Kho video</span><h2>Bài giải, bài học, luyện thi & V-ACT</h2></header><div className="inline-empty"><b>Kho video đang xây dựng — chưa có video bài học nào.</b><span>Trong lúc chờ giáo viên bổ sung video, em luyện đề trong Thư viện đề thi nhé.</span>{onGoLibrary ? <button type="button" className="primary" onClick={onGoLibrary}>Mở Thư viện đề →</button> : null}</div></section> : null;
  const toggleGroup = (key: string) => setExpanded((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  if (watchingVideo && selectedVideoId) {
    const watchingGroup = selectedGroupKey ?? undefined;
    return <SolutionVideoCenterPlayer videoId={selectedVideoId} accessCode={accessCode} sessionToken={sessionToken} watchedIds={watchedIds} completedIds={completedIds} groupLabel={watchingGroup} onBack={onBackToNetwork} />;
  }
  const showCasio = !showSavedOnly && (studentCat === "all" || studentCat === "casio");
  const showCourseLessons = !showSavedOnly && (studentCat === "all" || studentCat === "lesson");
  const solutionOnlyCount = videos.filter((v) => v.kind === "solution").length;
  const lessonOnlyCount = videos.filter((v) => v.kind !== "solution").length + courseLessonVideos.length;
  return <section className="solution-videos">
    <header><span>Kho video ({totalCardCount} thẻ · {totalClipCount} tệp video)</span><h2>Video bấm máy Casio, bài giải &amp; bài học</h2></header>
    <div className="video-category-tabs" role="tablist" aria-label="Lọc danh mục Kho video">
      <button type="button" role="tab" aria-selected={studentCat === "all"} className={studentCat === "all" ? "active" : ""} onClick={() => setStudentCat("all")}>
        Tất cả · {totalCardCount} thẻ ({totalClipCount} tệp video)
      </button>
      <button type="button" role="tab" aria-selected={studentCat === "casio"} className={studentCat === "casio" ? "active" : ""} onClick={() => setStudentCat("casio")}>
        🧮 Bấm máy Casio · {casioCardCount} thẻ đôi ({casioClipCount} tệp 580/880)
      </button>
      <button type="button" role="tab" aria-selected={studentCat === "solution"} className={studentCat === "solution" ? "active" : ""} onClick={() => setStudentCat("solution")}>
        📝 Bài giải câu hỏi ({solutionOnlyCount})
      </button>
      <button type="button" role="tab" aria-selected={studentCat === "lesson"} className={studentCat === "lesson" ? "active" : ""} onClick={() => setStudentCat("lesson")}>
        📘 Bài học chuyên đề ({lessonOnlyCount})
      </button>
    </div>
    {loggedIn && savedCount > 0 ? (
      <div className="feed-toolbar">
        <p className="feed-hint">Chọn tab phía trên để xem nhanh video bấm máy Casio 580/880 hoặc video bài học theo bài.</p>
        <button type="button" className={`saved-toggle${showSavedOnly ? " active" : ""}`} aria-pressed={showSavedOnly} onClick={() => setShowSavedOnly((value) => !value)}>Đã lưu ({savedCount})</button>
      </div>
    ) : null}
    {showSavedOnly && !visibleVideos.length ? <div className="inline-empty"><b>Chưa lưu video nào.</b><span>Bấm nút “Lưu” ở trang xem video để xem lại tại đây.</span></div> : null}
    {showCasio && casioVideos.length > 0 ? (
      <div className="casio-twin-video-grid" style={{ marginBottom: 16 }}>
        {casioVideos.map((item) => (
          <CasioTwinVideoCard key={item.code} item={item} />
        ))}
      </div>
    ) : null}
    {showCourseLessons && courseLessonVideos.length > 0 ? (
      <div className="video-card-list" style={{ marginBottom: 16 }}>
        {courseLessonVideos.map((lv) => (
          <article key={`stu-course-lesson-${lv.id}`}>
            <div className="video-card-head"><b>{typeof lv.title === "string" && (lv.title.includes("$") || lv.title.includes("\\")) ? <MathText>{lv.title}</MathText> : lv.title}</b></div>
            <div className="question-badges"><span>{lv.grade}</span><span>{typeof lv.courseTitle === "string" && (lv.courseTitle.includes("$") || lv.courseTitle.includes("\\")) ? <MathText>{lv.courseTitle}</MathText> : lv.courseTitle}</span></div>
            <div className="video-shell"><EmbedVideoPlayer src={lv.url} title={`Video ${lv.title}`} posterBadges={["📘 Bài giảng khóa học", lv.grade]} /></div>
            {lv.summary ? <p className="form-note" style={{ marginTop: 6 }}>{typeof lv.summary === "string" && (lv.summary.includes("$") || lv.summary.includes("\\")) ? <MathText>{lv.summary}</MathText> : lv.summary}</p> : null}
          </article>
        ))}
      </div>
    ) : null}
    {groups.size > 0 ? <div className="video-network" aria-label="Sơ đồ mạng lưới bài học và video">
      {Array.from(groups, ([group, items]) => {
        const isOpen = expanded.has(group);
        return <div className="vn-group" key={group}>
          <button type="button" className={`vn-lesson-node${isOpen ? " open" : ""}`} aria-expanded={isOpen} aria-label={`${group} — ${items.length} video, bấm để ${isOpen ? "thu gọn" : "bung ra các video"}`} onClick={() => toggleGroup(group)}>
            <span className="vn-lesson-icon" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
            <span className="vn-lesson-copy"><b>{group}</b><small>{isOpen ? "Đang mở — bấm để thu gọn" : "Bấm để xem các video của bài này"}</small></span>
            <span className="vn-count">{items.length} video</span>
          </button>
          {isOpen ? <div className="vn-branches">
            {items.map((video) => {
              const saved = Boolean(markOf(video.id)?.saved);
              const done = completedIds?.has(video.id) ?? false;
              const watched = watchedIds?.has(video.id) ?? false;
              const isSelected = selectedVideoId === video.id;
              return <div className="vn-branch" key={video.id}>
                <button type="button" className={`vn-video-node${isSelected ? " active" : ""}`} aria-pressed={isSelected} aria-label={`Xem video ${video.title} ở khung giữa`} onClick={() => selectVideo(video.id)}>
                  <span className="vn-video-icon" aria-hidden="true">{done ? "✓" : "▶"}</span>
                  <span className="vn-video-copy"><b>{typeof video.title === "string" && (video.title.includes("$") || video.title.includes("\\")) ? <MathText>{video.title}</MathText> : video.title}</b><small>{videoKindLabels[video.kind]} · {done ? "Đã xem xong" : watched ? "Đã mở xem" : "Chưa xem"}{saved ? " · Đã lưu" : ""} · ♥ {video.likeCount}</small></span>
                  {isSelected ? <span className="vn-now">Đang xem</span> : null}
                </button>
              </div>;
            })}
          </div> : null}
        </div>;
      })}
    </div> : null}
    {record.error ? <p className="error">{String(record.error)}</p> : null}
  </section>;
}

// Trang xem video ở KHUNG GIỮA của cổng học sinh: hiện khi học sinh bấm
// một nút video trong sơ đồ mạng lưới (hoặc thẻ video đã lưu ở khung
// phải). Khung giữa chuyển hẳn sang trang này — trình phát lớn chiếm
// toàn bộ chiều rộng khung giữa với đầy đủ điều khiển (tua, âm lượng,
// tốc độ, toàn màn hình, độ phân giải thật qua EmbedVideoPlayer), kèm
// tên video, loại video, nút thả tim / lưu, tóm tắt + bài toán trong
// video và nút ghi nhận đã xem xong. Đầu trang có nút "Quay lại sơ đồ"
// (onBack) để quay về sơ đồ mạng lưới. KHÔNG còn trình phát ở khung phải.
export function SolutionVideoCenterPlayer({ videoId, accessCode, sessionToken, watchedIds, completedIds, groupLabel, onBack }: { videoId: number; accessCode?: string; sessionToken?: string; watchedIds?: Set<number>; completedIds?: Set<number>; groupLabel?: string; onBack?: () => void }) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["solution-videos"],
    retry: false,
    queryFn: () =>
      runActionWithTimeout(
        () => api.listSolutionVideos({}),
        15_000,
        "Tải kho video quá 15 giây. Vui lòng bấm Thử lại.",
      ),
  });
  const loggedIn = Boolean(accessCode || sessionToken);
  const marks = useQuery({ queryKey: ["my-video-marks", accessCode ?? "", sessionToken ?? ""], queryFn: () => api.getMyVideoMarks({ accessCode, sessionToken }), enabled: loggedIn });
  const [likeOverride, setLikeOverride] = useState<{ videoId: number; count: number } | null>(null);
  const autoRecordedRef = useRef(false);
  const videoWrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { autoRecordedRef.current = false; }, [videoId]);
  const record = useMutation({
    mutationFn: ({ targetId, completed }: { targetId: number; completed: boolean }) => api.recordVideoProgress({ videoId: targetId, completed, accessCode, sessionToken }),
    onSuccess: (_result, variables) => { queryClient.invalidateQueries({ queryKey: ["student-missions"] }); queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }); queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }); if (variables.completed) toast.success("Đã xem xong video", "Em đã xem đủ 80% thời lượng — giáo viên sẽ thấy tiến độ này và nhiệm vụ xem video (nếu có) cũng tự hoàn thành."); },
    onError: (error, variables) => { if (variables.completed) toast.fromError(error, "Không ghi nhận được tiến độ video"); },
  });
  const toggleMark = useMutation({
    mutationFn: ({ targetId, liked, saved }: { targetId: number; liked?: boolean; saved?: boolean }) => api.setVideoMark({ videoId: targetId, liked, saved, accessCode, sessionToken }),
    onSuccess: (result) => {
      setLikeOverride({ videoId: result.videoId, count: result.likeCount });
      queryClient.setQueryData(["my-video-marks", accessCode ?? "", sessionToken ?? ""], (old: { marks: { videoId: number; liked: boolean; saved: boolean }[] } | undefined) => {
        const rest = (old?.marks ?? []).filter((item) => item.videoId !== result.videoId);
        return { marks: [...rest, { videoId: result.videoId, liked: result.liked, saved: result.saved }] };
      });
      void queryClient.invalidateQueries({ queryKey: ["solution-videos"] });
    },
    onError: (error) => toast.fromError(error, "Không lưu được trạng thái video"),
  });
  const video = list.data?.videos.find((item) => item.id === videoId);
  if (!video) return null;
  const mark = marks.data?.marks.find((item) => item.videoId === video.id);
  const liked = Boolean(mark?.liked);
  const saved = Boolean(mark?.saved);
  const likeCount = likeOverride?.videoId === video.id ? likeOverride.count : video.likeCount;
  const done = completedIds?.has(video.id) ?? false;
  const watched = watchedIds?.has(video.id) ?? false;
  const heartPath = "M12 21s-7.5-4.9-10-9.3C.5 8 2.4 4.5 6 4.5c2.2 0 3.7 1.2 6 3.7 2.3-2.5 3.8-3.7 6-3.7 3.6 0 5.5 3.5 4 7.2C19.5 16.1 12 21 12 21z";
  const bookmarkPath = "M6 3h12v18l-6-4.5L6 21z";
  return <section className="center-player" aria-label={`Video đang xem: ${video.title}`}>
    <div className="center-player-topbar">
      {onBack ? <button type="button" className="secondary video-back-button" onClick={onBack}>← Quay lại sơ đồ</button> : null}
      <span className="center-player-crumb">Kho video{groupLabel ? ` · ${groupLabel}` : ""}</span>
    </div>
    <span className="now-playing-label">Video đang xem</span>
    <h2 className="center-player-title">{typeof video.title === "string" && (video.title.includes("$") || video.title.includes("\\")) ? <MathText>{video.title}</MathText> : video.title}</h2>
    <p className="active-video-place">{videoKindLabels[video.kind]} · {videoPlaceLabel(video)}{done ? " · ✓ Đã xem xong" : watched ? " · Đã mở xem" : ""}</p>
    {video.url ? <><div className="video-shell center-video-shell" ref={videoWrapRef}><EmbedVideoPlayer key={video.id} src={video.url} title={`Video ${video.title}`} posterBadges={[videoKindLabels[video.kind], videoPlaceLabel(video)]} eager onReach80={loggedIn && !done ? () => { if (!autoRecordedRef.current) { autoRecordedRef.current = true; record.mutate({ targetId: video.id, completed: true }); } } : undefined} /></div><PlayerSourceNote src={video.url} />{loggedIn ? <VideoStepTutorTrigger videoContainerRef={videoWrapRef} targetKind="video" targetId={video.id} accessCode={accessCode} sessionToken={sessionToken} /> : null}</> : <p className="form-note">Video chưa có nguồn phát.</p>}
    {loggedIn ? <div className="rail-mark-actions center-mark-actions">
      <button type="button" className={liked ? "liked" : ""} aria-pressed={liked} aria-label={liked ? `Bỏ thả tim video ${video.title}` : `Thả tim video ${video.title}`} onClick={() => toggleMark.mutate({ targetId: video.id, liked: !liked })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={heartPath} fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" /></svg>
        <span>{likeCount}</span>
      </button>
      <button type="button" className={saved ? "saved" : ""} aria-pressed={saved} aria-label={saved ? `Bỏ lưu video ${video.title}` : `Lưu video ${video.title} để xem lại`} onClick={() => toggleMark.mutate({ targetId: video.id, saved: !saved })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={bookmarkPath} fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        <span>{saved ? "Đã lưu" : "Lưu"}</span>
      </button>
      <StudentFeedbackButton
        targetKind="solution_video"
        targetId={video.id}
        contextLabel={`Video #${video.id} · ${video.title}`}
        accessCode={accessCode}
        sessionToken={sessionToken}
      />
    </div> : <p className="like-count-line"><span aria-hidden="true">♥</span> {likeCount} lượt thả tim từ học sinh</p>}
    <VideoDetail video={video} />
    {loggedIn ? <div className="watch-actions">{done ? <span className="watch-done">✓ Đã xem xong video này — hệ thống tự ghi nhận khi em xem đủ 80% thời lượng</span> : <span className="watch-auto-note">Hệ thống tự tính là đã xem xong khi em xem đủ 80% thời lượng video — không cần bấm nút nào; nhiệm vụ xem video này (nếu có) cũng tự hoàn thành.</span>}</div> : null}
    {record.error ? <p className="error">{String(record.error)}</p> : null}
  </section>;
}

// Tên cũ giữ lại như alias để không vỡ các chỗ còn tham chiếu: trình phát
// nay chỉ còn bản khung giữa ở trên, không còn bản nhỏ ở khung phải.
export function SolutionVideoRailPlayer(props: { videoId: number; accessCode?: string; sessionToken?: string; watchedIds?: Set<number>; completedIds?: Set<number> }) {
  return <SolutionVideoCenterPlayer {...props} />;
}
type MultiReview = { drafts: ImportDraft[]; grade: string; source: string; focusLesson?: string; skippedNote?: string };
type MultiItem = { draft: ImportDraft; grade: string; lesson: string; done: "" | "approved" | "draft"; error: string; issues?: ConsistencyIssue[]; savedId?: number; savedStatus?: QuestionStatus };

// Màn hình duyệt NHIỀU bản nháp tách từ một nguồn (ví dụ cả một đề TeX nhiều
// câu): mỗi câu một thẻ riêng, chọn bài học ngay trên thẻ, duyệt từng câu
// hoặc duyệt tất cả. Trước đây hệ thống chỉ trả một câu đầu tiên nên dán cả
// đề vào vẫn chỉ ra được một câu.
function MultiDraftReview({ review, lessons, onFinish, onCancel }: { review: MultiReview; lessons: BankLesson[]; onFinish: () => void; onCancel: () => void }) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<MultiItem[]>(() => review.drafts.map((draft) => {
    const matched = lessons.find((item) => item.title === draft.suggestedLesson);
    const focus = review.focusLesson ? lessons.find((item) => item.title === review.focusLesson) : undefined;
    // Khối ưu tiên theo bài khớp được, rồi tới khối hệ thống gợi ý từ nội
    // dung câu (suggestedGrade), rồi mới tới bài đang soạn / khối của nguồn.
    const suggestedGrade = draft.suggestedGrade && gradeOptions(lessons).includes(draft.suggestedGrade) ? draft.suggestedGrade : "";
    const grade = matched?.grade ?? suggestedGrade ?? focus?.grade ?? review.grade ?? gradeOptions(lessons)[0] ?? "";
    const firstOfGrade = lessons.find((item) => item.grade === grade);
    return { draft, grade, lesson: matched?.title ?? focus?.title ?? firstOfGrade?.title ?? "", done: "", error: "" };
  }));
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const remaining = items.filter((item) => !item.done).length;
  const doneCount = items.length - remaining;

  const patchItem = (index: number, patch: Partial<MultiItem>) => setItems((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));

  const validateItem = (item: MultiItem): string => {
    const draft = item.draft;
    const lessonOk = lessons.some((entry) => entry.grade === item.grade && entry.title === item.lesson);
    if (!lessonOk) return "Hãy chọn bài học có thật trong danh mục cho câu này.";
    if (!draft.promptTex.trim()) return "Câu này chưa có đề bài.";
    if (draft.questionType === "multiple_choice") {
      if (draft.options.filter((option) => option.trim()).length < 2) return "Câu trắc nghiệm thiếu phương án.";
      if (mcCorrectIndex(draft.answerTex) === null) return "Chưa xác định được phương án đúng — mở “Sửa chi tiết” để chọn đáp án.";
    }
    if (draft.questionType === "true_false") {
      if (draft.options.filter((option) => option.trim()).length !== 4) return "Câu Đúng/Sai cần đúng 4 ý.";
      if (!/^[ĐS]{4}$/.test(draft.answerTex.replace(/[\s,;./-]+/g, "").toLocaleUpperCase("vi"))) return "Chưa có đáp án Đúng/Sai cho cả 4 ý — mở “Sửa chi tiết” để chọn.";
    }
    if (draft.questionType === "short_answer" && !draft.answerTex.trim()) return "Câu trả lời ngắn chưa có đáp án — mở “Sửa chi tiết” để nhập.";
    if (draft.questionType === "essay" && !draft.explanationTex.trim()) return "Câu tự luận cần hướng dẫn giải — mở “Sửa chi tiết” để bổ sung.";
    return "";
  };

  const saveItem = async (index: number, status: QuestionStatus): Promise<{ ok: boolean; issues: ConsistencyIssue[] }> => {
    const item = items[index];
    if (!item) return { ok: false, issues: [] };
    const error = validateItem(item);
    if (error) { patchItem(index, { error }); return { ok: false, issues: [] }; }
    const draft = item.draft;
    const objective = draft.questionType === "multiple_choice" || draft.questionType === "true_false";
    try {
      // Chế độ Công khai / Riêng tư lấy từ dòng meta mẫu v2 %[...] của câu
      // (mặc định Công khai khi nguồn không ghi); đổi loại sau vẫn được
      // trong Thư viện câu hỏi.
      const result = await api.saveBankQuestion(withExtraFields({ grade: item.grade, lesson: item.lesson, questionType: draft.questionType, level: draft.level, promptTex: draft.promptTex, options: objective ? draft.options : [], answerTex: draft.answerTex, explanationTex: draft.explanationTex, tags: "", status }, { visibility: draft.visibility ?? "public", sharedStemTex: draft.sharedStemTex ?? "" }));
      const issues = consistencyIssuesOf(result);
      if (issues.length) {
        // Đã lưu nhưng có vấn đề: giữ thẻ mở để hiện vấn đề ngay tại chỗ,
        // chưa đánh dấu xong — sửa chi tiết hoặc bấm "Đã xem xong".
        patchItem(index, { issues, savedId: result.id, savedStatus: status, error: "" });
        return { ok: true, issues };
      }
      patchItem(index, { done: status, error: "" });
      return { ok: true, issues: [] };
    } catch (saveError) {
      patchItem(index, { error: saveError instanceof Error ? saveError.message : String(saveError) });
      return { ok: false, issues: [] };
    }
  };

  const saveOne = async (index: number, status: QuestionStatus) => {
    setBusy(true);
    const { ok, issues } = await saveItem(index, status);
    setBusy(false);
    await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
    if (ok && issues.length) toast.info(`Đã lưu câu ${index + 1} nhưng có vấn đề cần xem lại`, "Xem danh sách bên dưới rồi sửa chi tiết — máy chỉ báo, không tự sửa.");
    else if (ok) toast.success(status === "approved" ? `Đã duyệt câu ${index + 1}` : `Đã lưu nháp câu ${index + 1}`, status === "approved" ? "Câu hỏi đã vào ngân hàng và dùng được để sinh đề." : "Câu Nháp nằm trong thư viện câu hỏi — duyệt xong Hoàn thiện mới chọn Công khai / Riêng tư.");
    else toast.error(`Chưa lưu được câu ${index + 1}`, "Xem dòng báo lỗi ngay dưới câu đó để biết cần sửa gì.");
  };

  const approveAll = async () => {
    setBusy(true);
    let okCount = 0;
    let issueCount = 0;
    let failCount = 0;
    // Chạy nối tiếp theo thứ tự câu; câu nào lỗi thì giữ lại trên màn hình kèm lý do.
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item || item.done) continue;
      const { ok, issues } = await saveItem(index, "approved");
      if (ok) { okCount += 1; issueCount += issues.length; } else failCount += 1;
    }
    setBusy(false);
    await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
    if (okCount) toast.success(`Đã duyệt ${okCount} câu vào ngân hàng`, `${failCount ? `${failCount} câu chưa duyệt được — lý do ghi ngay dưới từng câu. ` : "Tất cả các câu đã duyệt xong. "}${issueCount ? `${issueCount} vấn đề cần xem lại ghi ngay dưới từng câu liên quan.` : ""}`);
    else if (failCount) toast.error("Chưa duyệt được câu nào", "Xem lý do ghi ngay dưới từng câu, sửa chi tiết rồi duyệt lại.");
  };

  if (editingIndex !== null) {
    const item = items[editingIndex];
    if (item) return <BankQuestionForm draftReview={{ draft: item.draft, grade: item.grade, lesson: item.lesson, source: review.source }} lessons={lessons} onClose={() => setEditingIndex(null)} onDone={() => { patchItem(editingIndex, { done: "approved", error: "" }); setEditingIndex(null); }} />;
  }

  return <section className="import-panel">
    <header className="bank-section-head"><div><span>{review.source}</span><h2>Đã tách được {items.length} câu hỏi</h2></div><button type="button" className="text-button" onClick={onCancel}>Bỏ qua, nhập nguồn khác</button></header>
    {review.skippedNote ? <p className="form-note"><b>{review.skippedNote}</b></p> : null}
    <p className="section-intro">Mỗi câu dưới đây là một bản nháp riêng. Hệ thống đã gợi ý khối, bài học (ô bài học sổ xuống theo từng chương) và mức độ kèm căn cứ trong phần ghi chú của từng câu — kiểm tra lại, chỉnh ngay trên thẻ nếu chưa đúng, rồi duyệt từng câu hoặc duyệt tất cả. Đáp án hiện ngay trên thẻ theo đúng dạng câu: trắc nghiệm thì bấm vào dòng A, B, C, D để tick đáp án đúng; Đúng/Sai thì chọn Đúng/Sai ngay cạnh từng ý a, b, c, d; trả lời ngắn thì nhập kết quả vào ô và xem kết quả hiện trong 4 ô như phiếu của Bộ. Câu có hình TikZ thì hình được vẽ lại ngay trong đề bài từ mã TikZ gốc.</p>
    <div className="form-actions">
      <button type="button" className="primary" disabled={busy || !remaining} onClick={() => void approveAll()}>{busy ? "Đang duyệt…" : remaining ? `Duyệt tất cả ${remaining} câu còn lại` : "Đã duyệt hết"}</button>
      {doneCount ? <button type="button" className="secondary" onClick={onFinish}>Xong ({doneCount} câu đã xử lý)</button> : null}
    </div>
    <div className="bank-question-list" style={{ marginTop: 16 }}>
      {items.map((item, index) => {
        const draft = item.draft;
        const correctIndex = draft.questionType === "multiple_choice" ? mcCorrectIndex(draft.answerTex) : null;
        const gradeLessons = lessons.filter((entry) => entry.grade === item.grade);
        if (item.done) return <article key={index}><header><div className="question-badges"><span>Câu {index + 1}</span><span>{typeLabels[draft.questionType]}</span></div><b>{item.done === "approved" ? "✓ Đã duyệt vào ngân hàng" : "✓ Đã lưu bản nháp"}</b></header></article>;
        return <article key={index}>
          <header><div className="question-badges"><span>Câu {index + 1}</span><span>{typeLabels[draft.questionType]}</span><span>{levelLabel(draft.level)}</span><span className="draft-badge">Nháp</span></div></header>
          <div className="bank-form-grid" style={{ marginTop: 12 }}>
            <label><span>Khối lớp</span><select className="lesson-pick" value={item.grade} onChange={(e) => { const nextGrade = e.target.value; patchItem(index, { grade: nextGrade, lesson: lessons.find((entry) => entry.grade === nextGrade)?.title ?? "", error: "" }); }} aria-label={`Khối lớp của câu ${index + 1}`}>{gradeOptions(lessons, item.grade).map((grade) => <option key={grade} value={grade}>{grade}</option>)}</select></label>
            <label><span>Bài học — sổ theo chương <span className="required-mark" aria-hidden="true">*</span></span><select className="lesson-pick" value={item.lesson} onChange={(e) => patchItem(index, { lesson: e.target.value, error: "" })} aria-label={`Bài học của câu ${index + 1}`}>{gradeLessons.length ? <LessonOptions lessons={gradeLessons} /> : <option value="">Chưa có bài học cho khối này</option>}</select></label>
            <label><span>Mức độ</span><select className="lesson-pick" value={draft.level} onChange={(e) => patchItem(index, { draft: { ...draft, level: Number(e.target.value) }, error: "" })} aria-label={`Mức độ của câu ${index + 1}`}>{[1, 2, 3, 4].map((value) => <option key={value} value={value}>{levelLabel(value)}</option>)}</select></label>
          </div>
          <SharedStemBlock stem={draft.sharedStemTex ?? ""} label="Đề chung" />
          <MathText>{draft.promptTex}</MathText>
          {draft.questionType === "multiple_choice" && draft.options.length ? <><p className="answer-hint">Bấm vào một dòng để tick đáp án đúng:</p><McAnswerRows options={draft.options} correctIndex={correctIndex} onPick={(letter) => patchItem(index, { draft: { ...draft, answerTex: letter }, error: "" })} /></> : null}
          {draft.questionType === "true_false" && draft.options.length ? <><p className="answer-hint">Chọn Đúng / Sai cho từng ý:</p><TfAnswerRows options={draft.options} answerTex={draft.answerTex} onPick={(statementIndex, value) => { const picks = tfPicks(draft.answerTex); const next = picks.map((pick, i) => i === statementIndex ? value : (pick ?? false)); patchItem(index, { draft: { ...draft, answerTex: next.map((pick) => pick ? "Đ" : "S").join("") }, error: "" }); }} /></> : null}
          {draft.questionType === "short_answer" ? <div className="bank-answer"><b>Đáp án đúng — nhập kết quả, kết quả hiện trong 4 ô như phiếu trả lời ngắn của Bộ</b><ShortAnswerBoxes value={draft.answerTex} onChange={(value) => patchItem(index, { draft: { ...draft, answerTex: value }, error: "" })} ariaLabel={`Đáp án đúng của câu ${index + 1}`} /></div> : null}
          {draft.explanationTex ? <div className="bank-explanation"><b>{draft.questionType === "essay" ? "Hướng dẫn giải" : "Lời giải"}</b><MathText>{draft.explanationTex}</MathText></div> : null}
          {draft.notes ? <p className="form-note">Lưu ý từ hệ thống: <MathText>{draft.notes}</MathText></p> : null}
          {item.error ? <p className="error">{item.error}</p> : null}
          {item.issues?.length ? <ConsistencyIssuesNotice issues={item.issues} currentId={null} onOpenQuestion={async (id) => {
            // Vấn đề của chính câu vừa lưu thì mở lại khung sửa chi tiết
            // của bản nháp này; vấn đề trùng câu khác thì chỉ đường ra thư viện.
            if (id === item.savedId) { setEditingIndex(index); return; }
            toast.info(`Câu #${id} cần xem lại`, "Mở câu đó trong Ngân hàng câu hỏi để kiểm tra — câu trùng nằm ngoài đợt nhập này.");
          }} /> : null}
          <div className="form-actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void saveOne(index, "approved")}>Duyệt câu này</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void saveOne(index, "draft")}>Lưu nháp câu này</button>
            <button type="button" className="text-button" disabled={busy} onClick={() => setEditingIndex(index)}>Sửa chi tiết</button>
            {item.issues?.length ? <button type="button" className="text-button" disabled={busy} onClick={() => patchItem(index, { done: item.savedStatus ?? "approved", issues: undefined })}>Đã xem xong — đánh dấu đã xử lý</button> : null}
          </div>
        </article>;
      })}
    </div>
    {!remaining ? <div className="form-actions"><button type="button" className="primary" onClick={onFinish}>Xong</button></div> : null}
  </section>;
}

export type BankTab = "lessons" | "questions" | "casio-skills" | "import" | "matrices" | "exams" | "videos" | "library"; // Đợt 2 (05/12): thêm "library" — tab "Thư viện đề" gộp vào mục Ngân hàng; 05/12 (chiều): bỏ "consistency" — máy báo vấn đề ngay lúc lưu/nhập, không còn quét tay; migration 0072: thêm "casio-skills"

export type BankVariant = "bank" | "exams" | "videos";

export function QuestionBank({ controlledTab, onTabChange, variant = "bank", isTeacher = false }: { controlledTab?: BankTab; onTabChange?: (tab: BankTab) => void; variant?: BankVariant; isTeacher?: boolean } = {}) {
  // Phòng thủ lúc chuyển đổi: App.tsx cũ còn truyền variant "examHub" hoặc
  // "matrices" thì coi như "exams" (mục Đề gộp).
  const effectiveVariant: BankVariant = (variant as string) === "examHub" || (variant as string) === "matrices" ? "exams" : variant;
  const defaultTabFor = (value: BankVariant): BankTab => value === "exams" ? "matrices" : value === "videos" ? "videos" : "questions";
  const tabsFor = (value: BankVariant, _teacher: boolean): BankTab[] => value === "bank" ? ["questions", "lessons", "casio-skills"] : value === "exams" ? ["matrices", "exams", "library", "import"] : ["videos"];
  const [internalTab, setInternalTab] = useState<BankTab>(() => defaultTabFor(effectiveVariant));
  // Tab cũ "consistency" (App.tsx chưa kịp đổi) thì về "Câu hỏi"; giáo viên
  // ngoài không có tab "Nhập đề" (phân tích AI chỉ chủ sở hữu).
  const rawTab = controlledTab ?? internalTab;
  const legacyTab = (rawTab as string) === "consistency" ? "questions" : rawTab;
  const allowedTabs = tabsFor(effectiveVariant, isTeacher);
  const tab = allowedTabs.includes(legacyTab) ? legacyTab : allowedTabs[0] ?? "questions";
  const setTab = (next: BankTab) => { setInternalTab(next); onTabChange?.(next); };
  const sectionRootRef = useRef<HTMLElement>(null);
  const [openNewMatrixNonce, setOpenNewMatrixNonce] = useState(0);
  const [focusFirstMatrixNonce, setFocusFirstMatrixNonce] = useState(0);
  const [prefillCasioQuestion, setPrefillCasioQuestion] = useState<CasioSkillPrefillQuestion | null>(null);
  useEffect(() => {
    const handleTarget = (target: string) => {
      if (target === "bank-casio-skills" && effectiveVariant === "bank") {
        setTab("casio-skills");
      } else if (target === "bank-add-question" && effectiveVariant === "bank") {
        setTab("questions");
        requestAnimationFrame(() => {
          const toolbar =
            sectionRootRef.current?.querySelector<HTMLElement>(".bank-section-head") ??
            sectionRootRef.current?.querySelector<HTMLElement>(".bank-filters") ??
            sectionRootRef.current;
          pulseHighlightElement(toolbar);
        });
      } else if (target === "matrix-new" && effectiveVariant === "exams") {
        setTab("matrices");
        setOpenNewMatrixNonce((n) => n + 1);
      } else if (target === "matrix-generate" && effectiveVariant === "exams") {
        setTab("matrices");
        setFocusFirstMatrixNonce((n) => n + 1);
      } else if (target === "exams-list" && effectiveVariant === "exams") {
        setTab("exams");
        requestAnimationFrame(() => {
          const el =
            sectionRootRef.current?.querySelector<HTMLElement>(".bank-section-head") ??
            sectionRootRef.current;
          pulseHighlightElement(el);
        });
      }
    };
    const onJump = (ev: Event) => {
      const target = (ev as CustomEvent<{ target?: string }>).detail?.target;
      if (!target) return;
      handleTarget(target);
      try {
        const w = window as unknown as { __htTeacherJumpPending?: { target: string; ts: number } };
        if (w.__htTeacherJumpPending?.target === target) delete w.__htTeacherJumpPending;
      } catch {
        // ignore
      }
    };
    window.addEventListener("ht-teacher-jump", onJump);
    try {
      const w = window as unknown as { __htTeacherJumpPending?: { target: string; ts: number } };
      if (w.__htTeacherJumpPending && Date.now() - w.__htTeacherJumpPending.ts < 3000) {
        const pendingTarget = w.__htTeacherJumpPending.target;
        delete w.__htTeacherJumpPending;
        handleTarget(pendingTarget);
      }
    } catch {
      // ignore
    }
    return () => window.removeEventListener("ht-teacher-jump", onJump);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveVariant]);
  const [search, setSearch] = useState("");
  const [questionType, setQuestionType] = useState<QuestionType | "">("");
  const [level, setLevel] = useState<number | "">("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [chapterFilter, setChapterFilter] = useState("");
  // Bài học đang lọc, mã hoá "khối\u0000tên bài" để phân biệt trùng tên giữa các khối.
  const [lessonFilter, setLessonFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuestionStatus | "">("");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | Visibility>("all");
  const [videoFilter, setVideoFilter] = useState<"all" | "with" | "without">("all");
  const [auditStatusFilter, setAuditStatusFilter] = useState<AuditFilterValue>("");
  const [tierFilter, setTierFilter] = useState<string>("");
  const [studentAskedOnly, setStudentAskedOnly] = useState(false);
  const [bankViewMode, setBankViewMode] = useState<BankViewMode>(() => {
    try {
      const saved = window.localStorage.getItem("ht-bank-view-mode");
      return saved === "tree" ? "tree" : "table";
    } catch {
      return "table";
    }
  });
  const pickBankViewMode = (next: BankViewMode) => {
    setBankViewMode(next);
    try { window.localStorage.setItem("ht-bank-view-mode", next); } catch { /* ignore */ }
  };
  const [bankSortBy, setBankSortBy] = useState<BankSortBy>("newest");
  const [bankPageSize, setBankPageSize] = useState<30 | 50>(() => {
    try {
      return Number(window.localStorage.getItem("ht-bank-page-size")) === 50 ? 50 : 30;
    } catch {
      return 30;
    }
  });
  const [bankPage, setBankPage] = useState(1);
  // Mục 17: trên mobile (≤768px) bộ lọc gộp sau nút "Lọc" (CSS ở cuối
  // theme.css); desktop giữ nguyên hàng lọc hiện tại.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [review, setReview] = useState<MultiReview | null>(null);
  // Truy vấn danh mục: chỉ lấy bài học, ma trận, đề và THỐNG KÊ — không lấy
  // câu hỏi nào (limit 0). Câu hỏi được tải riêng theo trang ở dưới.
  const bank = useQuery({
    queryKey: ["question-bank"],
    retry: false,
    queryFn: () =>
      runActionWithTimeout(
        () => api.listQuestionBank({ search: "", limit: 0, offset: 0 }),
        15_000,
        "Tải ngân hàng câu hỏi quá 15 giây. Vui lòng bấm Thử lại.",
      ),
  });
  const casioVideosQuery = useQuery({
    queryKey: ["solution-videos", "for-casio-skills"],
    queryFn: () => api.listSolutionVideos({}),
    enabled: tab === "casio-skills",
    staleTime: 60_000,
  });
  const lessonFilterTitle = lessonFilter.split("\u0000")[1] ?? "";
  const filtersActive = Boolean(search.trim() || questionType || level || gradeFilter || chapterFilter || lessonFilter || statusFilter || visibilityFilter !== "all" || videoFilter !== "all" || auditStatusFilter || tierFilter || studentAskedOnly);
  useEffect(() => {
    setBankPage(1);
  }, [search, questionType, level, gradeFilter, chapterFilter, lessonFilter, statusFilter, visibilityFilter, videoFilter, auditStatusFilter, tierFilter, studentAskedOnly, bankSortBy, bankPageSize]);
  const tablePage = useQuery({
    queryKey: ["question-bank", "table", search, questionType, level, gradeFilter, chapterFilter, lessonFilter, statusFilter, visibilityFilter, videoFilter, auditStatusFilter, tierFilter, studentAskedOnly, bankSortBy, bankPage, bankPageSize],
    queryFn: () => api.listQuestionBank({
      search,
      questionType: questionType || undefined,
      level: level || undefined,
      grade: gradeFilter || undefined,
      chapter: chapterFilter || undefined,
      lesson: lessonFilterTitle || undefined,
      status: statusFilter || undefined,
      visibility: visibilityFilter !== "all" ? visibilityFilter : undefined,
      hasSolutionVideo: videoFilter !== "all" ? videoFilter : undefined,
      auditStatus: auditStatusFilter || undefined,
      tierCode: tierFilter || undefined,
      sourceTag: studentAskedOnly ? "tu-hoc-sinh-hoi" : undefined,
      sortBy: bankSortBy,
      limit: bankPageSize,
      offset: (bankPage - 1) * bankPageSize,
    }),
    enabled: tab === "questions" && bankViewMode === "table",
    placeholderData: (prev) => prev,
  });
  const results = useInfiniteQuery({
    queryKey: ["question-bank", "results", search, questionType, level, gradeFilter, chapterFilter, lessonFilter, statusFilter, visibilityFilter, videoFilter, auditStatusFilter, tierFilter, studentAskedOnly],
    queryFn: ({ pageParam }) => api.listQuestionBank({
      search,
      questionType: questionType || undefined,
      level: level || undefined,
      grade: gradeFilter || undefined,
      chapter: chapterFilter || undefined,
      lesson: lessonFilterTitle || undefined,
      status: statusFilter || undefined,
      visibility: visibilityFilter !== "all" ? visibilityFilter : undefined,
      hasSolutionVideo: videoFilter !== "all" ? videoFilter : undefined,
      auditStatus: auditStatusFilter || undefined,
      tierCode: tierFilter || undefined,
      sourceTag: studentAskedOnly ? "tu-hoc-sinh-hoi" : undefined,
      limit: PAGE_SIZE,
      offset: pageParam,
    }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.questions.length < last.questionTotal ? last.offset + last.questions.length : undefined),
    enabled: tab === "questions" && bankViewMode === "tree" && filtersActive,
  });
  if (bank.isPending) {
    return (
      <section className="question-bank" data-bank-loading-skeleton="true" role="status" aria-live="polite">
        <div className="bank-loading-skeleton">
          <div className="bank-loading-label">Đang tải ngân hàng câu hỏi…</div>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bank-skeleton-row">
              <span className="bank-skeleton-bar w-prompt" />
              <span className="bank-skeleton-bar w-meta" />
              <span className="bank-skeleton-bar w-pill" />
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (!bank.data || bank.error) {
    return (
      <div className="inline-empty" role="alert" style={{ borderColor: "rgba(220,38,38,0.35)" }}>
        <b>Không tải được Ngân hàng câu hỏi</b>
        <span>{String(bank.error || "Đã xảy ra lỗi tải dữ liệu.")}</span>
        <button type="button" className="secondary" onClick={() => void bank.refetch()}>Thử lại</button>
      </div>
    );
  }
  const data = bank.data;
  const draftCount = data.summary.draft;
  const studentAskedCount = data.summary.studentAskedCount ?? 0;
  const clearFilters = () => { setSearch(""); setQuestionType(""); setLevel(""); setGradeFilter(""); setChapterFilter(""); setLessonFilter(""); setStatusFilter(""); setVisibilityFilter("all"); setVideoFilter("all"); setAuditStatusFilter(""); setTierFilter(""); setStudentAskedOnly(false); };
  const resultQuestions = results.data?.pages.flatMap((page) => page.questions) ?? [];
  const bulkFilter: BulkFilter | null = filtersActive ? {
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(questionType ? { questionType } : {}),
    ...(level ? { level } : {}),
    ...(gradeFilter ? { grade: gradeFilter } : {}),
    ...(lessonFilterTitle ? { lesson: lessonFilterTitle } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(visibilityFilter !== "all" ? { visibility: visibilityFilter } : {}),
    ...(videoFilter !== "all" ? { hasSolutionVideo: videoFilter } : {}),
    ...(studentAskedOnly ? { sourceTag: "tu-hoc-sinh-hoi" as const } : {}),
  } : null;
  const bulkTotal = bankViewMode === "table"
    ? (tablePage.data?.questionTotal ?? null)
    : (results.data?.pages[0]?.questionTotal ?? null);
  const gradeLessons = gradeFilter ? data.lessons.filter((item) => item.grade === gradeFilter) : data.lessons;
  const chapterFilterOptions = getChapterPresetsForGrade(
    gradeFilter,
    [...new Set(gradeLessons.map((item) => item.chapter).filter(Boolean))],
  );
  const regularChapterOpts = chapterFilterOptions.filter((p) => !p.isChuyenDe);
  const chuyenDeChapterOpts = chapterFilterOptions.filter((p) => p.isChuyenDe);
  const lessonFilterOptions = chapterFilter
    ? gradeLessons.filter((item) => item.chapter === chapterFilter)
    : gradeLessons;
  return <section ref={sectionRootRef} className="question-bank">{tab === "library" ? null : <header className="studio-heading"><div>{effectiveVariant === "exams" ? <><span>{data.matrices.length} ma trận · {data.exams.length} đề đã tạo</span><h1>Đề</h1><p>Soạn bảng đặc tả ở Ma trận, sinh và quản lý đề ở Đề đã tạo, xem thư viện đề và nhập đề mới.</p></> : effectiveVariant === "videos" ? <><span>Video bài giải, bài học, luyện thi & V-ACT</span><h1>Thư viện Video Toán</h1><p>Video bài giải gắn câu hỏi, video bài học, luyện thi tốt nghiệp và V-ACT.</p></> : <><span>{data.lessons.length} bài học{draftCount ? ` · ${draftCount} câu Nháp` : ""}</span><h1>Ngân hàng câu hỏi</h1><p>Quản lý câu hỏi dạng bảng hàng ngang hoặc theo cây Khối → Chương → Bài học.</p><details className="bank-help"><summary>Nhập từ đâu?</summary><p>{isTeacher ? "Soạn câu hỏi TeX trực tiếp tại đây; nhập đề bằng nguồn TeX (Cách 2 tách thuần code) thì mở mục Đề → Nhập đề." : "Soạn câu hỏi TeX trực tiếp tại đây; nhập từ ảnh/PDF/TeX thì mở mục Đề → Nhập đề."}</p></details></>}</div><CasioOpenButton compact label="Mở máy tính" /></header>}{effectiveVariant === "bank" ? <nav className="bank-tabs bank-main-tabs" aria-label="Khu vực ngân hàng câu hỏi"><button className={tab === "questions" ? "active" : ""} onClick={() => setTab("questions")}>Câu hỏi</button><button className={tab === "lessons" ? "active" : ""} onClick={() => setTab("lessons")}>Danh mục bài học</button><button className={tab === "casio-skills" ? "active" : ""} onClick={() => setTab("casio-skills")}>🧮 Bài tập nền bấm máy</button></nav> : effectiveVariant === "exams" ? <nav className="bank-tabs bank-main-tabs" aria-label="Khu vực ma trận và đề thi"><button className={tab === "matrices" ? "active" : ""} onClick={() => setTab("matrices")}>Ma trận ({data.matrices.length})</button><button className={tab === "exams" ? "active" : ""} onClick={() => setTab("exams")}>Đề đã tạo ({data.exams.length})</button><button className={tab === "library" ? "active" : ""} onClick={() => setTab("library")}>Thư viện đề</button><button className={tab === "import" ? "active" : ""} onClick={() => setTab("import")}>Nhập đề{draftCount ? ` (${draftCount})` : ""}</button></nav> : null}{(tab === "questions") ? <><button type="button" className="secondary bank-filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>Lọc{filtersActive ? " • đang lọc" : ""}</button><div className={`bank-filters wide${filtersOpen ? " filters-open" : ""}`}>
    <input aria-label="Tìm câu hỏi" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm theo nội dung câu hỏi, bài, TeX hoặc thẻ…" />
    <select aria-label="Lọc theo khối" value={gradeFilter} onChange={(e) => { setGradeFilter(e.target.value); setChapterFilter(""); setLessonFilter(""); }}><option value="">Tất cả khối</option>{gradeOptions(data.lessons).map((item) => <option key={item} value={item}>{item}</option>)}</select>
    <select aria-label="Lọc theo chương hoặc chuyên đề" value={chapterFilter} onChange={(e) => { setChapterFilter(e.target.value); setLessonFilter(""); }}>
      <option value="">Tất cả chương &amp; chuyên đề</option>
      {chuyenDeChapterOpts.length ? (
        <optgroup label="Chuyên đề học tập (SGK)">
          {chuyenDeChapterOpts.map((p) => <option key={p.chapter} value={p.chapter}>{p.chapter}</option>)}
        </optgroup>
      ) : null}
      {regularChapterOpts.length ? (
        <optgroup label="Chương chính khóa (SGK)">
          {regularChapterOpts.map((p) => <option key={p.chapter} value={p.chapter}>{p.chapter}</option>)}
        </optgroup>
      ) : null}
    </select>
    <select aria-label="Lọc theo bài học" value={lessonFilter} onChange={(e) => { const value = e.target.value; setLessonFilter(value); const pickedGrade = value.split("\u0000")[0]; if (pickedGrade) setGradeFilter(pickedGrade); }}><option value="">Tất cả bài học</option>{gradeOptions(lessonFilterOptions).map((grade) => chapterGroups(lessonFilterOptions.filter((item) => item.grade === grade)).map((group) => <optgroup key={`${grade}|${group.chapter}`} label={group.chapter ? `${grade} — ${group.chapter}` : grade}>{group.lessons.map((item) => <option key={item.id} value={`${item.grade}\u0000${item.title}`}>{item.title}</option>)}</optgroup>))}</select>
    <select aria-label="Lọc dạng câu hỏi" value={questionType} onChange={(e) => setQuestionType(e.target.value as QuestionType | "")}><option value="">Tất cả dạng</option>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    <select aria-label="Lọc mức độ" value={level} onChange={(e) => setLevel(e.target.value ? Number(e.target.value) : "")}><option value="">Tất cả mức</option>{[1, 2, 3, 4].map((item) => <option key={item} value={item}>{levelLabel(item)}</option>)}</select>
    <select aria-label="Lọc trạng thái" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as QuestionStatus | "")}><option value="">Tất cả trạng thái</option><option value="approved">Hoàn thiện</option><option value="draft">Nháp</option></select>
    <select aria-label="Lọc theo phạm vi hiển thị" value={visibilityFilter} onChange={(e) => setVisibilityFilter(e.target.value as "all" | Visibility)}>
      <option value="all">Tất cả phạm vi</option>
      <option value="public">🌐 Công khai ({((data.summary.publicCount ?? 0) - (data.summary.publicFreeCount ?? 0)).toLocaleString("vi-VN")})</option>
      <option value="public_free">🌐 Công khai miễn phí ({(data.summary.publicFreeCount ?? 0).toLocaleString("vi-VN")})</option>
      <option value="enrolled">🎓 Học viên khóa học ({(data.summary.enrolledCount ?? 0).toLocaleString("vi-VN")})</option>
      <option value="private">🔒 Riêng tư ({(data.summary.privateCount ?? 0).toLocaleString("vi-VN")})</option>
    </select>
    <select aria-label="Lọc theo video bài giải" value={videoFilter} onChange={(e) => setVideoFilter(e.target.value as "all" | "with" | "without")}><option value="all">Tất cả video</option><option value="with">🎬 Có video giải</option><option value="without">Chưa có video giải</option></select>
    <select aria-label="Lọc theo vòng kiểm định" value={auditStatusFilter} onChange={(e) => setAuditStatusFilter(e.target.value as AuditFilterValue)}>
      <option value="">Tất cả vòng kiểm</option>
      <option value="kt2_pass">KT2 · PASS ({(data.summary.kt2PassCount ?? 0).toLocaleString("vi-VN")})</option>
      <option value="kt1_hold">KT1 · HOLD ({(data.summary.kt1HoldCount ?? 0).toLocaleString("vi-VN")})</option>
      <option value="unaudited">Chưa kiểm ({(data.summary.unauditedCount ?? 0).toLocaleString("vi-VN")})</option>
    </select>
    <select aria-label="Lọc theo mã tầng" value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
      <option value="">Tất cả tầng</option>
      {(data.summary.tierCounts ?? []).map((t) => (
        <option key={t.tierCode} value={t.tierCode}>
          {t.tierCode === "__unassigned__" ? "Chưa phân tầng" : formatTierBadge(t.tierCode).shortLabel} ({t.count.toLocaleString("vi-VN")})
        </option>
      ))}
    </select>
    <button
      type="button"
      className={`bank-source-chip${studentAskedOnly ? " active" : ""}`}
      aria-pressed={studentAskedOnly}
      onClick={() => setStudentAskedOnly((v) => !v)}
      title="Lọc nhanh các câu hỏi có nguồn từ học sinh hỏi (thẻ tu-hoc-sinh-hoi)"
    >
      💬 Từ HS hỏi{studentAskedCount > 0 ? ` (${studentAskedCount})` : ""}
    </button>
    {filtersActive ? <button type="button" className="secondary" onClick={clearFilters}>Xóa bộ lọc</button> : null}
  </div></> : null}{tab === "casio-skills" ? <CasioSkillsManagerPanel prefillQuestion={prefillCasioQuestion} onClearPrefill={() => setPrefillCasioQuestion(null)} videos={(casioVideosQuery.data?.videos ?? []).map((v) => ({ id: v.id, title: v.title }))} /> : tab === "lessons" ? <LessonLibrary lessons={data.lessons} registeredClasses={data.registeredClasses} lessonStats={(data as BankDataExt).lessonStats} /> : tab === "questions" ? <QuestionLibrary data={data} viewMode={bankViewMode} onViewModeChange={pickBankViewMode} tableData={{ questions: tablePage.data?.questions ?? [], total: tablePage.data?.questionTotal ?? 0, page: bankPage, pageSize: bankPageSize, sortBy: bankSortBy, isLoading: tablePage.isPending && !tablePage.data, isFetching: tablePage.isFetching, error: tablePage.error ? String(tablePage.error) : undefined, onPageChange: (p) => { setBankPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); }, onPageSizeChange: (sz) => { setBankPageSize(sz); try { window.localStorage.setItem("ht-bank-page-size", String(sz)); } catch { /* ignore */ } }, onSortChange: (s) => setBankSortBy(s) }} filtersActive={filtersActive} onClearFilters={clearFilters} bulkFilter={bulkFilter} bulkTotal={bulkTotal} onSetCasioAnchor={(question, autoAiDraft) => { setPrefillCasioQuestion({ id: question.id, grade: question.grade, lesson: question.lesson, promptTex: question.promptTex, answerTex: question.answerTex, explanationTex: question.explanationTex, autoAiDraft }); setTab("casio-skills"); }} results={filtersActive ? { questions: resultQuestions, total: results.data?.pages[0]?.questionTotal ?? 0, hasMore: Boolean(results.hasNextPage), loadingMore: results.isFetchingNextPage, isLoading: results.isPending && !results.data, onLoadMore: () => void results.fetchNextPage(), error: results.error ? String(results.error) : undefined } : null} /> : tab === "import" ? (review ? <MultiDraftReview review={review} lessons={data.lessons} onFinish={() => { setReview(null); setTab(defaultTabFor(effectiveVariant)); }} onCancel={() => setReview(null)} /> : <ImportQuestions isTeacher={isTeacher} lessons={data.lessons} onDraft={(drafts, grade, source, focusLesson, skippedNote) => setReview({ drafts, grade, source, focusLesson, skippedNote })} />) : tab === "matrices" ? <Matrices data={data} openNewNonce={openNewMatrixNonce} focusFirstCardNonce={focusFirstMatrixNonce} /> : tab === "exams" ? <Exams data={data} /> : tab === "library" ? <ExamLibrary mode="teacher" canImport codeOnlyImport={isTeacher} /> : <SolutionVideos lessons={data.lessons} isTeacher={isTeacher} />}</section>;
}

export function PublishedExams({ accessCode, sessionToken, onOpenExam, onExamResult, showEmpty = false, hideList = false, profileCompleted, onRequireProfile, requestOpenExamId = null }: { accessCode?: string; sessionToken?: string; onOpenExam?: (examId: number | null) => void; onExamResult?: (info: { examTitle: string; score: number; total: number; wrongLessons: string[] }) => void; showEmpty?: boolean; hideList?: boolean; profileCompleted?: boolean; onRequireProfile?: (resume: () => void) => void; requestOpenExamId?: number | null } = {}) {
  // hideList (Alpha 15/12): màn học sinh không hiện danh sách "Đề luyện
  // đang mở" nữa (luyện tự do vào Thư viện, việc giao đã ở Nhiệm vụ) —
  // component chỉ còn giữ ExamPlayer cho thẻ "Làm tiếp"/nút Làm đề mở thẳng.
  const list = useQuery({ queryKey: ["published-exams"], queryFn: () => api.listPublishedExams({}), enabled: !hideList });
  // AUD-40: như Exams ở trên — mở/đóng đề luyện qua entry pushState riêng
  // để Back về đúng danh sách và F5 mở lại đúng đề.
  const [openExam, setOpenExam] = useState<number | null>(() => { try { const detail = readHistoryDetail(); return detail?.kind === "generated-exam" ? detail.id : null; } catch { return null; } });
  const open = (examId: number | null) => {
    // Nhận đề luyện cũng cần hồ sơ (band điểm mới gợi ý đúng): HS chưa đủ
    // hồ sơ thì mở form chặn trước, lưu xong mới mở đề (resume).
    if (examId !== null && profileCompleted === false && onRequireProfile) {
      onRequireProfile(() => open(examId));
      return;
    }
    if (examId === null) {
      if (openExam === null || !closeHistoryDetail({ kind: "generated-exam", id: openExam })) setOpenExam(null);
    } else {
      setOpenExam(examId);
      pushHistoryDetail({ kind: "generated-exam", id: examId });
    }
    onOpenExam?.(examId);
  };
  useEffect(() => {
    const onPopState = () => {
      const detail = readHistoryDetail();
      setOpenExam(detail?.kind === "generated-exam" ? detail.id : null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  // Thẻ "Làm tiếp" ở tab Nhiệm vụ nhờ mở thẳng một đề luyện (nhiệm vụ làm
  // đề): đi qua đúng hàm open() nên vẫn giữ entry lịch sử (AUD-40) và
  // điểm chặn hồ sơ như bấm tay vào đề trong danh sách.
  useEffect(() => {
    if (requestOpenExamId !== null) open(requestOpenExamId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestOpenExamId]);
  if (openExam) return <ExamPlayer examId={openExam} onBack={() => open(null)} accessCode={accessCode} sessionToken={sessionToken} onResult={onExamResult} />;
  if (hideList) return null;
  if (list.isPending) return <div className="loading">Đang tải đề luyện…</div>;
  if (!list.data?.exams.length) return showEmpty ? <section className="published-exams"><header><span>Đề luyện đang mở</span><h2>Làm đề trực tiếp</h2></header><div className="inline-empty"><b>Chưa có đề nào đang mở.</b><span>Khi giáo viên mở một đề, em sẽ thấy đề ở đây để làm trực tiếp và được chấm ngay.</span></div></section> : null;
  return <section className="published-exams"><header><span>Đề luyện đang mở</span><h2>Làm đề trực tiếp</h2></header><div>{list.data.exams.map((exam) => <button key={exam.id} onClick={() => open(exam.id)}><span>{exam.grade} · {exam.durationMinutes} phút</span><b>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</b><small>{exam.questionCount} câu · Mã {exam.versionCode}</small><i>→</i></button>)}</div></section>;
}


/* UX_R2_VIDEO_VIEW_TOGGLE */
function VideoManagerViewToggleBar() {
  const [viewMode, setViewMode] = useState<"grid" | "row">(() => {
    try {
      return window.localStorage.getItem("ht-teacher-videos-view") === "row" ? "row" : "grid";
    } catch {
      return "grid";
    }
  });
  const anchorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const host = anchorRef.current?.closest(".video-manager");
    if (host) {
      host.classList.toggle("is-row-view", viewMode === "row");
      host.classList.toggle("is-grid-view", viewMode === "grid");
    }
    try {
      window.localStorage.setItem("ht-teacher-videos-view", viewMode);
    } catch {}
  }, [viewMode]);
  return (
    <div ref={anchorRef} className="video-toolbar-row">
      <span className="form-note" style={{ margin: 0 }}>
        Chế độ hiển thị danh sách video
      </span>
      <div className="exams-view-toggle" role="group" aria-label="Chế độ hiển thị Kho video">
        <button
          type="button"
          className={viewMode === "row" ? "active" : ""}
          aria-pressed={viewMode === "row"}
          onClick={() => setViewMode("row")}
        >
          ☰ Hàng ngang
        </button>
        <button
          type="button"
          className={viewMode === "grid" ? "active" : ""}
          aria-pressed={viewMode === "grid"}
          onClick={() => setViewMode("grid")}
        >
          ⊞ Ô lưới
        </button>
      </div>
    </div>
  );
}

