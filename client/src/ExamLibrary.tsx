import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64, runActionWithTimeout } from "./standalone/client-shim";
import { useVirtualWindow } from "./useVirtualWindow";
import { api, type ApiResponse } from "./api";
import { CasioOpenButton } from "./CasioDrawer";
import { closeHistoryDetail, pushHistoryDetail, readHistoryDetail } from "./historyState";
import { MathText } from "./MathText";
import { SharedStemBlock, stemGroupStarts } from "./SharedStem";
import { BundleShareModal, ExamShareCodePanel, ExamShareLinksPanel, type BundleShareItem } from "./ExamSharePanels"; // Đợt 2 (05/12): tách khỏi QuestionBank để phá vòng import tròn
import { FloatingBackButton } from "./FloatingBack";
import { formatActionError, toast } from "./Toast";
import { openStudentPlusModal, useStudentPlusStatus } from "./StudentPlusModal";
import { SolutionStepTutor } from "./SolutionStepTutor";
import { StudentFeedbackButton } from "./StudentFeedbackModal";
import { GENERIC_MILESTONES } from "./schoolYear";
import { CANONICAL_EXAM_TYPE_LABEL_BY_GROUP, canonicalExamTypeGroup, EXAM_TYPE_GROUP_OPTIONS, uncoveredExamTypes } from "./examTypeTaxonomy";

// Kỳ hiện tại suy từ mốc năm học (schoolYear.ts là nguồn mốc duy
// nhất); gửi lên máy chủ để lọc ẩn kỳ đã qua cho học sinh.
function currentTermCode(): "GK1" | "HK1" | "GK2" | "HK2" {
  const now = new Date();
  for (const milestone of GENERIC_MILESTONES) {
    if (now <= milestone.end) {
      return milestone.id === "ck1" ? "HK1" : milestone.id === "ck2" ? "HK2"
        : (milestone.id.toLocaleUpperCase() as "GK1" | "GK2");
    }
  }
  return "HK2";
}
type LengthFilter = "Ngắn" | "Vừa" | "Chuẩn" | "Đề cương";
function RankingChips({ exam }: { exam: ExamSummary }) {
  return <>
    <span className="library-chip">{exam.difficultyLabel} · {exam.lengthLabel}</span>
    {exam.group === "specialized" ? <span className="library-chip strong">Chuyên biệt</span> : null}
    {exam.group === "outline" ? <span className="library-chip strong">Đề cương tổng hợp</span> : null}
    {exam.statusLabel ? <span className={`library-chip ${exam.statusLabel === "Đã đạt" ? "ok" : "warn"}`}>{exam.statusLabel}</span> : null}
    {exam.recommendedForYou ? <span className="library-chip strong">Gợi ý cho em</span> : null}
    {exam.group === "outline" && exam.outlineProgress && exam.outlineProgress.attemptedCount > 0
      ? <span className="library-chip">Chặng {exam.outlineProgress.nextChunkIndex}/{exam.outlineProgress.totalChunks} · đã đúng {exam.outlineProgress.completedCount}/{exam.outlineProgress.totalCount} câu</span> : null}
  </>;
}

// ===== Thư viện đề thi =====
// Đề thi thật của trường/tỉnh qua các năm (GK1, HK1, GK2, HK2, thi tốt
// nghiệp THPT hoặc kỳ thi khác). Giáo viên nhập đề từ file (ảnh/PDF/TeX)
// qua đúng luồng tách câu tự động của "Nhập từ nguồn", soát bản nháp rồi
// lưu vào thư viện ở dạng Nháp; duyệt thành Hoàn thiện (mặc định
// Riêng tư), chọn Công khai thì học sinh mới thấy. Học sinh lưu
// trường + tỉnh trong hồ sơ thì thư viện mặc định hiện đề của trường đó,
// mở rộng ra toàn tỉnh hoặc tất cả. Mỗi câu trong đề có nút đưa vào ngân
// hàng đề dành riêng cho giáo viên.

type LibraryList = ApiResponse<typeof api, "listExamLibrary">;
type ExamSummary = LibraryList["exams"][number];
type LibraryDetail = ApiResponse<typeof api, "getExamLibraryItem">;
type LibraryQuestion = LibraryDetail["questions"][number];
type ImportDraft = ApiResponse<typeof api, "analyzeQuestionSource">["drafts"][number];
type BankData = ApiResponse<typeof api, "listQuestionBank">;
type BankLesson = BankData["lessons"][number];
type QuestionType = LibraryQuestion["questionType"];

const EXAM_TYPE_PRESETS = ["GK1", "HK1", "GK2", "HK2", "Rèn luyện theo bài", "Thi thử tốt nghiệp THPT", "Đánh giá năng lực (V-ACT)", "ĐGNL chuyên biệt (H-SCA)", "Digital SAT"];
const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
};
const LEVEL_NAMES: Record<number, string> = { 1: "Nhận biết", 2: "Thông hiểu", 3: "Vận dụng", 4: "Vận dụng cao" };
const OPTION_LETTERS = ["A", "B", "C", "D"];

// Hai trục độc lập (Alpha chốt 13/12): Trạng thái Nháp (draft, chưa
// hoàn thiện) -> Hoàn thiện (published, đã duyệt); chỉ đề Hoàn thiện
// mới có Hiển thị 🌐 Công khai (học sinh thấy) / 🔒 Riêng tư (học sinh
// không tự thấy). Nháp KHÔNG phải Riêng tư — thẻ đề Nháp không hiện
// địa cầu/ổ khóa. Duyệt xong đề ở Riêng tư cho tới khi chọn Công khai.
type ExamVisibility = "public" | "pending_public" | "private";
type BulkLibraryAction =
  | "approve"
  | "public"
  | "pending_public"
  | "request_public"
  | "private"
  | "delete"
  | "set_exam_type"
  | "set_grade"
  | "set_showcase_pin";
type BulkLibraryFilter = {
  examType?: string; province?: string; school?: string; schoolYear?: string;
  search?: string; status?: "draft" | "published"; visibility?: ExamVisibility;
};
type BulkLibraryPayload = {
  action: BulkLibraryAction;
  ids?: number[];
  filter?: BulkLibraryFilter;
  targetExamType?: string;
  targetGrade?: "10" | "11" | "12" | "";
  showcasePinned?: boolean;
};
type BulkLibraryResult = { changed: number; skipped: number; total: number };

function examVisibilityOf(exam: { status: ExamSummary["status"]; visibility?: unknown }): ExamVisibility {
  if (exam.visibility === "public") return "public";
  if (exam.visibility === "pending_public") return "pending_public";
  return "private";
}
function examSelectable(exam: ExamSummary): boolean {
  return (exam as { canManage?: boolean }).canManage !== false;
}
function bulkUpdateLibraryExams(args: BulkLibraryPayload): Promise<BulkLibraryResult> {
  const bulkApi = api as unknown as { bulkUpdateLibraryExams: (a: BulkLibraryPayload) => Promise<BulkLibraryResult> };
  return bulkApi.bulkUpdateLibraryExams(args);
}
function ExamStatusChip({ status, visibility }: { status: ExamSummary["status"]; visibility: ExamVisibility }) {
  if (status !== "published") {
    return <span className="library-chip warn" title="Nháp — chưa hoàn thiện, chưa chọn hiển thị được">Nháp</span>;
  }
  if (visibility === "public") {
    return <span className="library-chip ok" title="Hoàn thiện · Công khai toàn hệ thống — đã qua Admin duyệt"><span aria-hidden="true">🌐</span> Công khai</span>;
  }
  if (visibility === "pending_public") {
    return <span className="library-chip warn" title="Đã đề xuất lên Thư viện chung — đang chờ Admin duyệt"><span aria-hidden="true">⏳</span> Đang chờ Admin duyệt</span>;
  }
  return <span className="library-chip" title="Hoàn thiện · Riêng tư — dùng cho lớp mình, tạo link thi & chia sẻ mã gói bình thường"><span aria-hidden="true">🔒</span> Riêng tư</span>;
}
const STATEMENT_LETTERS = ["a", "b", "c", "d"];

// AUD-57 (04/12): đáp án Đúng/Sai có thể lưu kèm dấu phân cách
// (vd "Đ, S, Đ, S" — dạng trueFalsePattern phía máy chủ vẫn chấp nhận).
// Chuẩn hoá giống máy chủ (bỏ khoảng trắng/dấu phân cách, viết hoa)
// trước khi hiển thị hay đọc từng ý, kẻo dấu phẩy chiếm mất một vị trí
// ý và form sửa đọc nhầm ký tự phân cách thành "chưa chọn".
function normalizeTrueFalseAnswer(answerTex: string): string {
  return answerTex.replace(/[\s,;./-]+/g, "").toLocaleUpperCase("vi");
}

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

// Hình dạng câu hỏi dùng chung cho bản nháp nhập đề và form sửa câu
// trong đề: đúng các trường analyzeQuestionSource trả về / máy chủ lưu.
type QuestionShape = {
  questionType: QuestionType;
  level: number;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  notes: string;
  // Mục chứa câu trong đề gốc (vd "PHẦN 2. TOÁN HỌC") — hiện cho học
  // sinh biết câu thuộc phần nào; lưu theo câu khi lưu đề.
  section: string;
  // Đề chung của nhóm câu (vd "Cho hàm số $y = x^3 + x^2 + mx + 1$.") —
  // nội dung sau dòng tiêu đề "Dựa vào… từ X đến Y", không gồm dòng
  // tiêu đề. Rỗng = câu đứng một mình.
  sharedStemTex: string;
};

const shapeOfDraft = (draft: ImportDraft): QuestionShape => ({
  questionType: draft.questionType,
  level: draft.level,
  promptTex: draft.promptTex,
  options: draft.options,
  answerTex: draft.answerTex,
  explanationTex: draft.explanationTex,
  notes: draft.notes,
  section: draft.section,
  sharedStemTex: draft.sharedStemTex ?? "",
});

const shapeOfQuestion = (question: LibraryQuestion): QuestionShape => ({
  questionType: question.questionType,
  level: question.level,
  promptTex: question.promptTex,
  options: question.options,
  answerTex: question.answerTex,
  explanationTex: question.explanationTex,
  notes: question.notes,
  section: question.section,
  sharedStemTex: question.sharedStemTex ?? "",
});

// AUD-02 (04/12): lọc bỏ phương án trống mà giữ nguyên chữ đáp án sẽ
// làm đáp án lệch một bậc (vd đáp án C, xóa trắng ô B → options còn
// [A, C, D] nhưng "C" giờ trỏ vào nội dung cũ của D). Chỉ áp cho trắc
// nghiệm nhiều lựa chọn: ánh xạ lại chữ đáp án theo vị trí mới của
// phương án đúng (đếm số phương án không trống đứng trước nó — đúng cả
// khi hai phương án trùng nội dung). Nếu chính phương án đúng bị trống
// thì ném lỗi để chặn lưu, không lưu lặng lẽ với đáp án sai. Câu
// Đúng/Sai (đáp án là chuỗi Đ/S theo ý) và trả lời ngắn không đi qua
// đường này.
function remapMultipleChoiceAnswer(shape: QuestionShape, label = ""): { options: string[]; answerTex: string } {
  const trimmed = shape.options.map((item) => item.trim());
  const options = trimmed.filter(Boolean);
  if (shape.questionType !== "multiple_choice") return { options, answerTex: shape.answerTex };
  const letter = shape.answerTex.trim().toUpperCase();
  const correctIndex = OPTION_LETTERS.indexOf(letter);
  if (correctIndex === -1) return { options, answerTex: shape.answerTex };
  if (!trimmed[correctIndex]) throw new Error(`${label}Phương án đúng (${letter}) đang trống, hãy nhập lại nội dung hoặc chọn đáp án khác.`);
  const newIndex = trimmed.slice(0, correctIndex).filter(Boolean).length;
  return { options, answerTex: OPTION_LETTERS[newIndex] ?? letter };
}

// ===== Chọn Tỉnh → Trường =====
// Tỉnh: sổ xuống đầy đủ 34 tỉnh/thành (máy chủ gửi trong allProvinces)
// cộng các tỉnh đã có đề trong thư viện — luôn có cái để chọn, kể cả khi
// thư viện còn trống. Trường: nếu tỉnh có danh mục trường THPT nạp sẵn
// (hiện là Tây Ninh, 9 trường do máy chủ gửi trong catalogSchools) thì
// xổ combobox gõ-để-lọc; tỉnh chưa có danh mục thì gợi ý các trường đã
// có đề trong thư viện của tỉnh đó. Cả hai nơi đều có đường tự nhập:
// tỉnh lạ gõ tay vẫn được giữ làm một mục, trường ngoài danh sách thì
// chọn "Khác (tự nhập)" và gõ tên — giá trị lưu vẫn là chuỗi tự do như
// trước, không đổi hợp đồng dữ liệu.

// Bỏ dấu tiếng Việt để gõ không dấu vẫn lọc trúng tên trường có dấu.
const foldVi = (text: string) => text.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

// Danh sách trường để chọn cho một tỉnh: danh mục nạp sẵn của tỉnh đó
// trước, rồi các trường đã có đề trong thư viện (cùng tỉnh) chưa có
// trong danh mục. Tỉnh trống (chưa chọn) thì chỉ lấy gợi ý thư viện.
const IS_TOUCH_MOBILE_PICKER =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const TEX_INPUT_ACCEPT = IS_TOUCH_MOBILE_PICKER ? undefined : ".tex,.txt";

export function schoolOptionsFor(list: LibraryList, province: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const value = raw.trim();
    if (value && !seen.has(value)) { seen.add(value); out.push(value); }
  };
  if (province) for (const item of list.catalogSchools) if (item.province === province) push(item.school);
  for (const item of list.facets.schools) if (!province || item.province === province) push(item.school);
  return out.sort((a, b) => a.localeCompare(b, "vi"));
}

function hasSchoolCatalog(list: LibraryList, province: string): boolean {
  return Boolean(province) && list.catalogSchools.some((item) => item.province === province);
}

// Mọi tên trường thuộc danh mục nạp sẵn (mọi tỉnh) — dùng để biết một
// tên trường đang chọn có phải "hàng danh mục" của tỉnh khác hay không.
export function catalogSchoolNames(list: LibraryList): Set<string> {
  return new Set(list.catalogSchools.map((item) => item.school));
}

// Tỉnh mặc định (và lên đầu sổ tỉnh): đa số học sinh/giáo viên của app
// ở Tây Ninh.
export const DEFAULT_PROVINCE = "Tây Ninh";

// Sổ xuống chọn tỉnh: đủ 34 tỉnh/thành + tỉnh đã có đề + giá trị hiện
// tại nếu là tên lạ gõ tay từ trước (giữ nguyên, không ép đổi).
export function ProvinceSelect({ list, value, onChange, ariaLabel }: { list: LibraryList; value: string; onChange: (next: string) => void; ariaLabel: string }) {
  const options = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (raw: string) => {
      const item = raw.trim();
      if (item && !seen.has(item)) { seen.add(item); out.push(item); }
    };
    push(DEFAULT_PROVINCE);
    for (const item of list.allProvinces) push(item);
    for (const item of list.facets.provinces) push(item);
    push(value);
    return out;
  }, [list, value]);
  return <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">— Chọn tỉnh / thành phố —</option>
    {options.map((item) => <option key={item} value={item}>{item}</option>)}
  </select>;
}

const SCHOOL_COMBO_LIMIT = 15;

// Ô chọn trường có gõ để lọc: bấm vào là xổ danh sách trường của tỉnh,
// gõ vài chữ (có dấu hay không cũng được) để thu hẹp, bấm một trường là
// chọn xong. Mục cuối "Khác (tự nhập)" đóng sổ và giữ nguyên tên trường
// đã gõ trong ô — đó là đường nhập tay cho trường ngoài danh sách. Khi
// tỉnh chưa có trường nào để gợi ý, component tự rút thành ô nhập tay
// thường.
export function SchoolCombobox({ value, onChange, options, ariaLabel, placeholder }: { value: string; onChange: (next: string) => void; options: string[]; ariaLabel: string; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => { if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [open ]);
  if (!options.length) {
    return <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={ariaLabel} />;
  }
  const query = value.trim();
  // Ô đang chứa đúng một tên trong danh sách (vừa chọn xong / mở lại):
  // hiện cả danh sách thay vì lọc còn đúng một dòng.
  const matches = !query || options.includes(value) ? options : options.filter((item) => foldVi(item).includes(foldVi(query)));
  const shown = matches.slice(0, SCHOOL_COMBO_LIMIT);
  return <div className="school-combo" data-vn-ime ref={rootRef}>
    <input value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={placeholder} aria-label={ariaLabel} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off" />
    {open ? <ul className="school-combo-menu" id={listId} role="listbox" aria-label={ariaLabel}>
      {shown.map((item) => <li key={item} role="presentation">
        <button type="button" role="option" aria-selected={item === value} className={`school-combo-option${item === value ? " selected" : ""}`} onClick={() => { onChange(item); setOpen(false); }}>
          <span>{item}</span>
          {item === value ? <span className="school-combo-tick" aria-hidden="true">✓</span> : null}
        </button>
      </li>)}
      {matches.length > shown.length ? <li className="school-combo-hint" role="presentation">Còn {matches.length - shown.length} trường nữa — gõ thêm vài chữ để thu hẹp danh sách.</li> : null}
      {!matches.length ? <li className="school-combo-hint" role="presentation">Không có trường nào khớp phần đã gõ — cứ giữ tên trường đã gõ, app vẫn nhận.</li> : null}
      <li role="presentation">
        <button type="button" className="school-combo-option other" onClick={() => setOpen(false)}>Khác (tự nhập) — dùng tên trường đã gõ ở trên</button>
      </li>
    </ul> : null}
  </div>;
}

// Form nhập/sửa một câu hỏi (đề bài, phương án, đáp án theo từng dạng,
// lời giải) — dùng cho cả bản nháp lúc nhập đề và sửa câu trong đề đã lưu.
// AUD-38: ý Đúng/Sai chưa chọn mang "?" (như null ở BankQuestionForm) —
// không tự điền "Đ". Trả về các ý còn thiếu để form chặn lưu và nêu rõ.
function tfMissingLetters(shape: QuestionShape): string[] {
  if (shape.questionType !== "true_false") return [];
  return [0, 1, 2, 3].map((i) => {
    const ch = normalizeTrueFalseAnswer(shape.answerTex ?? "")[i];
    return ch === "Đ" || ch === "S" ? "" : (STATEMENT_LETTERS[i] ?? "");
  }).filter(Boolean);
}
// Câu Đúng/Sai đã chọn ít nhất một ý nhưng chưa đủ 4 ý thì không được
// lưu lặng lẽ (đáp án dở dang sẽ bị hiểu sai); câu chưa chọn ý nào thì
// vẫn lưu được như bản nháp "chưa có đáp án" như trước.
function tfPartialError(shape: QuestionShape, label = ""): string {
  const missing = tfMissingLetters(shape);
  if (!missing.length) return "";
  const chosen = (shape.answerTex ?? "").split("").some((ch) => ch === "Đ" || ch === "S");
  if (!chosen) return "";
  return `${label}Chưa chọn Đúng/Sai cho ý ${missing.join(", ")} — hãy chọn Đúng hoặc Sai cho đủ cả 4 ý trước khi lưu.`;
}

function QuestionFields({ value, onChange, index }: { value: QuestionShape; onChange: (next: QuestionShape) => void; index: number }) {
  const set = (patch: Partial<QuestionShape>) => onChange({ ...value, ...patch });
  const options = [0, 1, 2, 3].map((i) => value.options[i] ?? "");
  const setOption = (i: number, text: string) => {
    const next = [...options];
    next[i] = text;
    set({ options: next });
  };
  const tfChar = (i: number) => {
    const ch = normalizeTrueFalseAnswer(value.answerTex ?? "")[i];
    return ch === "Đ" || ch === "S" ? ch : "";
  };
  const setTf = (i: number, ch: "Đ" | "S") => {
    const chars = [0, 1, 2, 3].map((j) => (j === i ? ch : tfChar(j) || "?"));
    set({ answerTex: chars.join("") });
  };
  const tfMissing = tfMissingLetters(value);
  const hasOptions = value.questionType === "multiple_choice" || value.questionType === "true_false";
  return <div className="library-qfields">
    <div className="library-qfields-row">
      <label className="library-field"><span>Dạng câu</span>
        <select aria-label={`Dạng câu của câu ${index + 1}`} value={value.questionType} onChange={(e) => {
          const nextType = e.target.value as QuestionType;
          if (nextType === "essay") set({ questionType: nextType, options: [], answerTex: "" });
          else set({ questionType: nextType });
        }}>
          <option value="multiple_choice">Trắc nghiệm 4 phương án</option>
          <option value="true_false">Đúng / Sai (4 ý)</option>
          <option value="short_answer">Trả lời ngắn</option>
          <option value="essay">Tự luận</option>
        </select>
      </label>
      <label className="library-field"><span>Mức độ</span>
        <select aria-label={`Mức độ của câu ${index + 1}`} value={value.level} onChange={(e) => set({ level: Number(e.target.value) })}>
          {[1, 2, 3, 4].map((level) => <option key={level} value={level}>Mức {level} · {LEVEL_NAMES[level]}</option>)}
        </select>
      </label>
    </div>
    <label className="library-field"><span>Đề chung của nhóm câu (TeX) <span className="optional-mark">(không bắt buộc — chỉ khi câu này thuộc nhóm có đề chung, vd “Cho hàm số $y = x^3 + x^2 + mx + 1$.” nuôi nhiều câu)</span></span>
      <textarea aria-label={`Đề chung của câu ${index + 1}`} rows={2} value={value.sharedStemTex} onChange={(e) => set({ sharedStemTex: e.target.value })} spellCheck={false} />
    </label>
    {value.sharedStemTex.trim() ? <div className="library-preview"><span className="library-preview-label">Xem trước đề chung</span><MathText>{value.sharedStemTex}</MathText></div> : null}
    <label className="library-field"><span>Đề bài (TeX) <span className="required-mark" aria-hidden="true">*</span></span>
      <textarea aria-label={`Đề bài câu ${index + 1}`} rows={3} value={value.promptTex} onChange={(e) => set({ promptTex: e.target.value })} spellCheck={false} />
    </label>
    {value.promptTex.trim() ? <div className="library-preview"><span className="library-preview-label">Xem trước đề bài</span><MathText>{value.promptTex}</MathText></div> : null}
    {hasOptions ? <div className="library-options-edit">
      {options.map((option, i) => <label className="library-field" key={i}><span>{value.questionType === "multiple_choice" ? `Phương án ${OPTION_LETTERS[i]}` : `Ý ${STATEMENT_LETTERS[i]}`} <span className="required-mark" aria-hidden="true">*</span></span>
        <textarea aria-label={`${value.questionType === "multiple_choice" ? "Phương án" : "Ý"} ${i + 1} của câu ${index + 1}`} rows={2} value={option} onChange={(e) => setOption(i, e.target.value)} spellCheck={false} />
      </label>)}
    </div> : null}
    {value.questionType === "multiple_choice" ? <label className="library-field"><span>Đáp án đúng <span className="required-mark" aria-hidden="true">*</span></span>
      <select aria-label={`Đáp án đúng của câu ${index + 1}`} value={OPTION_LETTERS.includes(value.answerTex.trim().toUpperCase()) ? value.answerTex.trim().toUpperCase() : ""} onChange={(e) => set({ answerTex: e.target.value })}>
        <option value="">— Chưa chọn —</option>
        {OPTION_LETTERS.map((letter) => <option key={letter} value={letter}>{letter}</option>)}
      </select>
    </label> : null}
    {value.questionType === "true_false" ? <div className="library-field"><span>Đáp án Đúng/Sai từng ý <span className="required-mark" aria-hidden="true">*</span></span>
      <div className="library-tf-row" role="group" aria-label={`Chọn Đúng/Sai cho câu ${index + 1}`}>
        {[0, 1, 2, 3].map((i) => <span className="library-tf-cell" key={i}><b>{STATEMENT_LETTERS[i]})</b>
          <button type="button" className={tfChar(i) === "Đ" ? "active" : ""} aria-pressed={tfChar(i) === "Đ"} aria-label={`Ý ${STATEMENT_LETTERS[i]} là Đúng`} onClick={() => setTf(i, "Đ")}>Đúng</button>
          <button type="button" className={tfChar(i) === "S" ? "active" : ""} aria-pressed={tfChar(i) === "S"} aria-label={`Ý ${STATEMENT_LETTERS[i]} là Sai`} onClick={() => setTf(i, "S")}>Sai</button>
        </span>)}
      </div>
      {tfMissing.length ? <small className="form-note">Chưa chọn: ý {tfMissing.join(", ")} — hãy chọn Đúng hoặc Sai cho đủ cả 4 ý trước khi lưu.</small> : null}
    </div> : null}
    {value.questionType === "short_answer" ? <label className="library-field"><span>Đáp án <span className="required-mark" aria-hidden="true">*</span></span>
      <input aria-label={`Đáp án của câu ${index + 1}`} value={value.answerTex} onChange={(e) => set({ answerTex: e.target.value })} placeholder="Đáp số ngắn gọn để máy tự chấm" />
    </label> : null}
    <label className="library-field">
      <span>
        {value.questionType === "essay" ? <>Đáp án &amp; Thang điểm chấm <span className="required-mark" aria-hidden="true">*</span></> : "Lời giải (TeX)"}
      </span>
      <textarea
        aria-label={`Lời giải câu ${index + 1}`}
        rows={value.questionType === "essay" ? 4 : 2}
        value={value.explanationTex}
        onChange={(e) => set({ explanationTex: e.target.value })}
        placeholder={value.questionType === "essay" ? "Vd: Tìm đúng q = 3: 0,5đ · Kết luận đúng: 0,5đ" : ""}
        spellCheck={false}
      />
    </label>
    {value.questionType === "essay" ? <p className="form-note" style={{ marginTop: -4 }}>Ghi vắn tắt các ý và thang điểm (vd: Tìm đúng q = 3: 0,5đ) để in lời giải và hỗ trợ AI chấm bài.</p> : null}
    {value.notes ? <p className="form-note">Ghi chú khi tách câu: <MathText>{value.notes}</MathText></p> : null}
  </div>;
}

// Chỉ câu Toán mới được đưa vào ngân hàng đề (02/12, theo yêu cầu giáo
// viên): nhận diện nhanh theo tiêu đề mục của câu. Câu chưa có mục
// (nhập trước khi có cột section) thì vẫn hiện nút — máy chủ kiểm lại
// khi bấm và chặn câu không phải Toán kèm lý do rõ ràng.
const MATH_SECTION_MARKERS = ["TOÁN", "MATH", "LOGIC", "PHÂN TÍCH SỐ LIỆU", "ĐỊNH LƯỢNG", "ĐẠI SỐ", "HÌNH HỌC", "GIẢI TÍCH", "XÁC SUẤT", "THỐNG KÊ"];
const NONMATH_SECTION_MARKERS = ["NGỮ VĂN", "TIẾNG VIỆT", "TIẾNG ANH", "NGÔN NGỮ", "LỊCH SỬ", "ĐỊA", "SUY LUẬN", "VẬT LÝ", "HÓA HỌC", "SINH HỌC", "KHOA HỌC"];
function isNonMathLibraryQuestion(question: LibraryQuestion): boolean {
  if (!question.section) return false;
  const parts = question.section.split(" › ").map((part) => part.trim()).filter(Boolean);
  // Mục gần nhất quyết định trước (vd "2.1. LOGIC..." thắng "PHẦN 3.
  // TƯ DUY KHOA HỌC"); mục con không rõ thì xét mục cha.
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const upper = (parts[i] ?? "").toLocaleUpperCase("vi");
    if (MATH_SECTION_MARKERS.some((marker) => upper.includes(marker))) return false;
    if (NONMATH_SECTION_MARKERS.some((marker) => upper.includes(marker))) return true;
  }
  return false;
}

// Ô chọn bài học + mức độ khi đưa một câu của đề vào ngân hàng đề.
// AUD-58 (04/12): query listQuestionBank có thể chưa về khi picker mở
// (lessons = []) — hiện "Đang tải danh mục…" trong lúc pending, chỉ báo
// trống khi đã tải xong mà thật sự không có bài nào.
function BankPushPicker({ question, lessons, loading, onDone }: { question: LibraryQuestion; lessons: BankLesson[]; loading?: boolean; onDone: () => void }) {
  const grades = useMemo(() => gradeOptions(lessons), [lessons]);
  const [grade, setGrade] = useState(() => grades[0] ?? "");
  const effectiveGrade = grades.includes(grade) ? grade : (grades[0] ?? "");
  const lessonsForGrade = lessons.filter((item) => item.grade === effectiveGrade);
  const [lesson, setLesson] = useState("");
  const effectiveLesson = lessonsForGrade.some((item) => item.title === lesson) ? lesson : (lessonsForGrade[0]?.title ?? "");
  const [level, setLevel] = useState(question.level);
  const chapters = useMemo(() => {
    const map = new Map<string, BankLesson[]>();
    for (const item of lessonsForGrade) {
      const arr = map.get(item.chapter) ?? [];
      arr.push(item);
      map.set(item.chapter, arr);
    }
    return [...map.entries()];
  }, [lessonsForGrade]);
  const push = useMutation({
    mutationFn: () => api.addLibraryQuestionToBank({ libraryQuestionId: question.id, grade: effectiveGrade, lesson: effectiveLesson, level }),
    onSuccess: (result) => {
      if (result.alreadyAdded) toast.info("Câu này đã có trong ngân hàng đề", "Liên kết cũ được giữ nguyên — không tạo bản trùng.");
      else toast.success("Đã đưa câu vào ngân hàng đề", `Câu đã ở trạng thái đã duyệt trong bài “${effectiveLesson}” (${effectiveGrade}) — dùng để sinh đề được ngay.`);
      onDone();
    },
    onError: (error) => toast.fromError(error, "Chưa đưa được câu vào ngân hàng đề"),
  });
  if (loading) return <p className="form-note">Đang tải danh mục bài học…</p>;
  if (!lessons.length) return <p className="form-note">Danh mục bài học đang trống — hãy tạo bài học trong mục Ngân hàng câu hỏi trước, rồi quay lại đưa câu vào.</p>;
  return <div className="library-push">
    <div className="library-qfields-row">
      <label className="library-field"><span>Khối</span>
        <select aria-label="Chọn khối cho câu vào ngân hàng" value={effectiveGrade} onChange={(e) => { setGrade(e.target.value); setLesson(""); }}>
          {grades.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className="library-field"><span>Bài học (theo chương) <span className="required-mark" aria-hidden="true">*</span></span>
        <select aria-label="Chọn bài học cho câu vào ngân hàng" value={effectiveLesson} onChange={(e) => setLesson(e.target.value)}>
          {chapters.map(([chapter, items]) => <optgroup key={chapter} label={chapter || "Chưa xếp chương"}>{items.map((item) => <option key={item.id} value={item.title}>{item.title}</option>)}</optgroup>)}
        </select>
      </label>
      <label className="library-field"><span>Mức độ</span>
        <select aria-label="Chọn mức độ cho câu vào ngân hàng" value={level} onChange={(e) => setLevel(Number(e.target.value))}>
          {[1, 2, 3, 4].map((item) => <option key={item} value={item}>Mức {item} · {LEVEL_NAMES[item]}</option>)}
        </select>
      </label>
    </div>
    <div className="row-actions">
      <button type="button" className="primary" disabled={push.isPending || !effectiveLesson} onClick={() => push.mutate()}>{push.isPending ? "Đang đưa vào…" : "Đưa vào ngân hàng đề (đã duyệt)"}</button>
      <button type="button" className="text-button" onClick={onDone}>Đóng</button>
    </div>
    {push.error ? <p className="error">{String(push.error)}</p> : null}
  </div>;
}

type ImportFileItem = { id: string; file: File; kind: "image" | "pdf"; status: "ready" | "analyzing" | "done" | "error"; error: string; draftsCount?: number };
let importSeq = 0;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Câu không phải Toán mà máy chủ đã bỏ qua khi tách đề (hợp đồng
// analyzeQuestionSource.skippedNonMath — worker server đang thêm; đọc
// phòng thủ bằng ép kiểu + optional chaining để client vẫn biên dịch
// được khi trường chưa có trong hợp đồng).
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

// Panel nhập đề thi mới: thông tin đề + tải file (ảnh/PDF) hoặc dán TeX,
// app tách câu tự động qua đúng luồng analyzeQuestionSource, giáo viên
// soát bản nháp ngay tại đây rồi mới lưu vào thư viện (trạng thái nháp).
function LibraryImportPanel({ list, onSaved, onClose, codeOnly = false }: { list: LibraryList; onSaved: (id: number) => void; onClose: () => void; codeOnly?: boolean }) {
  const [title, setTitle] = useState("");
  const [typeChoice, setTypeChoice] = useState("GK1");
  const [customType, setCustomType] = useState("");
  const examType = typeChoice === "__custom" ? customType.trim() : typeChoice;
  const [school, setSchool] = useState("");
  const [province, setProvince] = useState("");
  const [schoolYear, setSchoolYear] = useState("2026–2027");
  const [kind, setKind] = useState<"file" | "tex">(codeOnly ? "tex" : "file");
  const [parseMode, setParseMode] = useState<"ai" | "code">(codeOnly ? "code" : "ai");
  const [files, setFiles] = useState<ImportFileItem[]>([]);
  const [texText, setTexText] = useState("");
  const [texFileInfo, setTexFileInfo] = useState<{ name: string; size: number } | null>(null);
  const texFileInputRef = useRef<HTMLInputElement>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeNote, setAnalyzeNote] = useState("");
  const [skipped, setSkipped] = useState<SkippedNonMath | null>(null);
  const [drafts, setDrafts] = useState<QuestionShape[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dán ảnh từ clipboard (Ctrl+V) khi đang ở tab tải file: copy ảnh ở
  // đâu (Zalo, trình duyệt, công cụ chụp màn hình…) rồi dán thẳng vào
  // đây, khỏi cần lưu file trung gian. Không chặn dán chữ vào các ô nhập.
  // Tab "Dán nguồn TeX" cũng nghe Ctrl+V: copy file .tex/.txt trong
  // Explorer rồi dán là nạp thẳng vào ô (file không dán được thành chữ
  // nên chặn ở mọi ô cũng an toàn); còn dán chữ thì để trình duyệt xử
  // lý bình thường — đó là cách dán nguồn TeX chính.
  useEffect(() => {
    if (kind !== "file" && kind !== "tex") return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      const pasted: File[] = [];
      if (items) {
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          if (item?.kind === "file") {
            const file = item.getAsFile();
            if (file) pasted.push(file);
          }
        }
      }
      if (kind === "tex") {
        const texFile = pasted.find((file) => { const lower = file.name.toLocaleLowerCase("vi"); return lower.endsWith(".tex") || lower.endsWith(".txt"); });
        if (texFile) { e.preventDefault(); void loadTexFile(texFile); }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (pasted.length) { e.preventDefault(); addFiles(pasted); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [kind]);

  const importSchoolOptions = useMemo(() => schoolOptionsFor(list, province), [list, province]);
  const catalogNames = useMemo(() => catalogSchoolNames(list), [list]);
  // Đổi tỉnh: nếu trường đang chọn là trường thuộc danh mục của tỉnh
  // khác thì bỏ chọn (trường gõ tay thì giữ nguyên).
  const changeProvince = (next: string) => {
    setProvince(next);
    if (school && catalogNames.has(school) && !schoolOptionsFor(list, next).includes(school)) setSchool("");
  };

  const addFiles = (incoming: File[]) => {
    const items: ImportFileItem[] = [];
    for (const file of incoming) {
      const isPdf = file.type === "application/pdf" || file.name.toLocaleLowerCase("vi").endsWith(".pdf");
      const isImage = file.type === "image/jpeg" || file.type === "image/png";
      if (!isPdf && !isImage) { toast.error("File không đúng định dạng", `“${file.name}” — chỉ nhận ảnh JPG/PNG hoặc file PDF.`); continue; }
      if (isPdf && file.size > 20 * 1024 * 1024) { toast.error("File PDF quá lớn", `“${file.name}” vượt quá 20 MB.`); continue; }
      if (isImage && file.size > 10 * 1024 * 1024) { toast.error("Ảnh quá lớn", `“${file.name}” vượt quá 10 MB.`); continue; }
      items.push({ id: `lib-${Date.now()}-${(importSeq += 1)}`, file, kind: isPdf ? "pdf" : "image", status: "ready", error: "" });
    }
    if (items.length) setFiles((current) => [...current, ...items]);
  };

  // Nạp file .tex/.txt vào ô nguồn TeX: đọc dạng text UTF-8 rồi điền
  // thẳng vào ô dán tay (thay nội dung cũ), tối đa 5 MB. Ô dán tay và
  // hai nút Cách 1/Cách 2 giữ nguyên, không đổi.
  // Chọn file .tex/.txt trong một lần kéo-thả: ưu tiên file đúng định
  // dạng, không có thì trả file đầu để loadTexFile báo lỗi rõ ràng.
  // Không có file nào (kéo-thả đoạn chữ) thì trả null để trình duyệt
  // xử lý việc thả chữ vào ô như bình thường.
  const pickTexFile = (files: FileList | File[] | null | undefined): File | null => {
    const list = files ? Array.from(files) : [];
    return list.find((file) => { const lower = file.name.toLocaleLowerCase("vi"); return lower.endsWith(".tex") || lower.endsWith(".txt"); }) ?? list[0] ?? null;
  };

  const loadTexFile = async (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLocaleLowerCase("vi");
    if (!lower.endsWith(".tex") && !lower.endsWith(".txt")) { toast.error("File không đúng định dạng", `“${file.name}” — chỉ nhận file .tex hoặc .txt.`); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error("File .tex quá lớn", `“${file.name}” vượt quá 5 MB.`); return; }
    try {
      const text = await file.text();
      setTexText(text);
      setTexFileInfo({ name: file.name, size: file.size });
    } catch {
      toast.error("Không đọc được file .tex", `“${file.name}” — hãy thử lại hoặc dán nội dung bằng tay.`);
    }
  };

  const setFileItem = (id: string, patch: Partial<ImportFileItem>) => setFiles((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));

  // Phân tích một file: mỗi file một lượt gọi riêng; file nào lỗi thì
  // hiện đúng lý do của file đó (đã thử hãng AI nào, có key Gemini chưa)
  // ngay dưới tên file, các file còn lại vẫn tách câu bình thường. Dùng
  // chung cho nút phân tích tất cả và nút phân tích lại từng file.
  const analyzeOneFile = async (item: ImportFileItem): Promise<{ added: number; failed: boolean }> => {
    setFileItem(item.id, { status: "analyzing", error: "" });
    try {
      const encoded = await fileToBase64(item.file);
      const result = await api.analyzeQuestionSource({ sourceKind: item.kind, dataBase64: encoded.dataBase64, mimeType: encoded.mimeType, parseMode: "ai", keepAllQuestions: true });
      setDrafts((current) => [...current, ...result.drafts.map(shapeOfDraft)]);
      setSkipped((current) => mergeSkipped(current, skippedFromResult(result)));
      setFileItem(item.id, { status: "done", draftsCount: result.drafts.length });
      return { added: result.drafts.length, failed: false };
    } catch (error) {
      // Bóc lý do thật khỏi cụm kỹ thuật ("action … failed: 500 {…}")
      // và khỏi cả trang lỗi HTML của gateway (lỗi 524) — trước đây hiện
      // nguyên error.message nên giáo viên chỉ thấy mã vô nghĩa hoặc cả
      // trang HTML.
      setFileItem(item.id, { status: "error", error: formatActionError(error) });
      return { added: 0, failed: true };
    }
  };

  const runAnalyzeFiles = async () => {
    if (analyzing) return;
    const targets = files.filter((item) => item.status !== "done");
    if (!targets.length) { setAnalyzeNote("Hãy chọn ít nhất một ảnh/PDF của đề trước."); return; }
    setAnalyzing(true);
    setAnalyzeNote("");
    let added = 0;
    let failures = 0;
    for (const item of targets) {
      const outcome = await analyzeOneFile(item);
      added += outcome.added;
      if (outcome.failed) failures += 1;
    }
    setAnalyzing(false);
    if (added) toast.success(`Đã tách được ${added} câu hỏi`, failures ? `${failures} file chưa tách được — xem lý do ngay dưới tên file rồi phân tích lại riêng file đó.` : "Kiểm tra từng câu trong bản nháp bên dưới, sửa nếu cần rồi lưu đề vào thư viện.");
    else if (failures) toast.error("Chưa tách được câu nào", "Xem lý do lỗi ngay dưới từng file trong danh sách.");
  };

  const retryOneFile = async (item: ImportFileItem) => {
    if (analyzing) return;
    setAnalyzing(true);
    const outcome = await analyzeOneFile(item);
    setAnalyzing(false);
    if (outcome.added) toast.success(`Đã tách được ${outcome.added} câu hỏi`, "Kiểm tra từng câu trong bản nháp bên dưới, sửa nếu cần rồi lưu đề vào thư viện.");
    else if (outcome.failed) toast.error("Chưa tách được câu nào từ file này", "Xem lý do lỗi ngay dưới tên file.");
  };

  const runAnalyzeTex = async () => {
    if (analyzing) return;
    const source = texText.trim();
    if (source.length < 10) { setAnalyzeNote("Hãy dán nguồn TeX của đề (ít nhất vài dòng)."); return; }
    setAnalyzing(true);
    setAnalyzeNote("");
    try {
      const result = await api.analyzeQuestionSource({ sourceKind: "tex", texSource: source, parseMode, keepAllQuestions: true });
      setDrafts((current) => [...current, ...result.drafts.map(shapeOfDraft)]);
      setSkipped((current) => mergeSkipped(current, skippedFromResult(result)));
      toast.success(`Đã tách được ${result.drafts.length} câu hỏi`, parseMode === "code" ? "Tách thuần bằng code, không dùng AI — câu nào chưa có đáp án trong nguồn thì chọn đáp án ngay trong bản nháp." : "Kiểm tra từng câu trong bản nháp bên dưới, sửa nếu cần rồi lưu đề vào thư viện.");
    } catch (error) {
      setAnalyzeNote(formatActionError(error));
      toast.fromError(error, "Không tách được câu từ nguồn TeX");
    } finally { setAnalyzing(false); }
  };

  const save = useMutation({
    mutationFn: () => {
      // AUD-38: bản nháp Đúng/Sai chọn dở (đủ 1–3 ý) thì chặn lưu cả đề
      // và nêu rõ câu + ý còn thiếu; câu chưa chọn ý nào vẫn lưu được
      // như bản nháp "chưa có đáp án" như trước.
      for (let index = 0; index < drafts.length; index += 1) {
        const draft = drafts[index];
        if (!draft) continue;
        const error = tfPartialError(draft, `Câu ${index + 1}: `);
        if (error) throw new Error(error);
      }
      return api.createExamLibraryItem({
        title: title.trim(), examType, school: school.trim(), province: province.trim(), schoolYear: schoolYear.trim(),
        questions: drafts.map((draft, index) => {
          const remapped = remapMultipleChoiceAnswer(draft, `Câu ${index + 1}: `);
          return { questionType: draft.questionType, level: draft.level, promptTex: draft.promptTex, options: remapped.options, answerTex: remapped.answerTex, explanationTex: draft.explanationTex, notes: draft.notes, section: draft.section, sharedStemTex: draft.sharedStemTex ?? "" };
        }),
      });
    },
    onSuccess: (result) => { toast.success("Đã lưu đề vào thư viện (Nháp)", "Đề chưa hoàn thiện và chưa hiện với học sinh — mở đề, soát lại câu hỏi rồi bấm “Duyệt đề” (thành Hoàn thiện, Riêng tư) khi sẵn sàng."); onSaved(result.id); },
    onError: (error) => toast.fromError(error, "Chưa lưu được đề vào thư viện"),
  });

  // Tỉnh/Trường KHÔNG bắt buộc: đề thi tốt nghiệp/V-ACT không có trường
  // ra đề thì để trống (02/12). Bắt buộc chỉ còn Tên đề, Loại kỳ thi, Năm học.
  const metaValid = title.trim().length >= 3 && examType.length >= 1 && schoolYear.trim().length >= 4;

  return <section className="data-panel library-import">
    <div className="panel-head"><h2>Nhập đề thi mới</h2><button type="button" className="text-button" onClick={onClose}>Đóng</button></div>
    <p className="form-note">{codeOnly ? "Dịch vụ cơ bản: nhập đề bằng nguồn TeX theo Cách 2 tách thuần code (không dùng AI); phân tích ảnh/PDF bằng AI không thuộc dịch vụ cơ bản. " : ""}Môn Toán (mặc định của app). Điền thông tin kỳ thi, tải file đề lên — app tách câu tự động bằng đúng luồng “Nhập từ nguồn” (Cách 1: AI qua chuỗi Gemini Web (Pro) → Gemini → Groq → OpenRouter; riêng nguồn TeX có thêm Cách 2 tách thuần code). Đề thi thử nhiều môn (V-ACT, tốt nghiệp...) giữ nguyên tất cả các câu để học sinh làm đủ đề. Mỗi câu đều ghi rõ nó thuộc mục nào để học sinh biết khi làm bài. Chỉ câu Toán (Phần 2. Toán học, mục 2.1. Logic, phân tích số liệu) mới đưa được vào ngân hàng câu hỏi — câu khác môn không có nút đưa vào ngân hàng. Đề lưu vào thư viện ở trạng thái <b>Nháp</b> (chưa hoàn thiện): soát xong bấm Duyệt đề để thành <b>Hoàn thiện</b> ở 🔒 Riêng tư, rồi chọn 🌐 Công khai thì học sinh mới xem được. Câu hỏi <b>không</b> tự vào ngân hàng đề — vào từng đề và bấm “Đưa vào ngân hàng đề” ở từng câu Toán khi cần.</p>
    <div className="library-meta-grid">
      <label className="library-field"><span>Tên đề <span className="required-mark" aria-hidden="true">*</span></span><input data-vn-ime value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ví dụ: Đề giữa kỳ 1 Toán 10 — THPT ABC" /></label>
      <label className="library-field"><span>Loại kỳ thi <span className="required-mark" aria-hidden="true">*</span></span>
        <select aria-label="Loại kỳ thi" value={typeChoice} onChange={(e) => setTypeChoice(e.target.value)}>
          {EXAM_TYPE_PRESETS.map((item) => <option key={item} value={item}>{item}</option>)}
          <option value="__custom">Khác — tự nhập…</option>
        </select>
      </label>
      {typeChoice === "__custom" ? <label className="library-field"><span>Tên kỳ thi khác</span><input value={customType} onChange={(e) => setCustomType(e.target.value)} placeholder="Ví dụ: Thi thử lần 1, Kiểm tra 15 phút…" /></label> : null}
      <label className="library-field"><span>Tỉnh / Thành phố <span className="optional-mark">(không bắt buộc)</span></span>
        <ProvinceSelect list={list} value={province} onChange={changeProvince} ariaLabel="Chọn tỉnh của trường ra đề" />
      </label>
      <label className="library-field"><span>Trường <span className="optional-mark">(không bắt buộc)</span></span>
        <SchoolCombobox value={school} onChange={setSchool} options={importSchoolOptions} ariaLabel="Chọn trường ra đề" placeholder={province ? (hasSchoolCatalog(list, province) ? "Gõ để lọc trong danh sách trường của tỉnh…" : "Gõ tên trường…") : "Chọn tỉnh trước, rồi chọn trường…"} />
      </label>
      <label className="library-field"><span>Năm học <span className="required-mark" aria-hidden="true">*</span></span>
        <input value={schoolYear} onChange={(e) => setSchoolYear(e.target.value)} list="library-import-years" placeholder="Ví dụ: 2026–2027" />
        <datalist id="library-import-years">{list.facets.schoolYears.map((item) => <option key={item} value={item} />)}</datalist>
      </label>
    </div>
    <div className="status-chips" role="group" aria-label="Chọn nguồn đề">
      {codeOnly ? null : <button type="button" className={kind === "file" ? "active" : ""} aria-pressed={kind === "file"} onClick={() => setKind("file")}>Tải file đề (ảnh / PDF)</button>}
      <button type="button" className={kind === "tex" ? "active" : ""} aria-pressed={kind === "tex"} onClick={() => setKind("tex")}>Dán nguồn TeX</button>
    </div>
    {kind === "file" ? <div className="library-filezone">
      <div
        className={`library-dropzone${dragOver ? " drag-over" : ""}`}
        role="button" tabIndex={0}
        aria-label="Kéo thả ảnh hoặc PDF của đề vào đây, hoặc bấm để chọn file, hoặc dán ảnh từ clipboard"
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(Array.from(e.dataTransfer.files ?? [])); }}
      >
        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V5" /><path d="m6 11 6-6 6 6" /><path d="M4 20h16" /></svg>
        <b>Kéo thả ảnh hoặc PDF của đề vào đây</b>
        <span className="library-dropzone-hint">hoặc bấm để chọn từ máy · dán ảnh từ clipboard bằng Ctrl+V</span>
        <span className="library-dropzone-button">Chọn file</span>
      </div>
      <input ref={fileInputRef} type="file" multiple accept="image/jpeg,image/png,application/pdf,.pdf" className="tex-file-input" aria-label="Chọn ảnh hoặc PDF của đề thi" onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      {files.length ? <ul className="library-file-list">{files.map((item) => <li className={`library-file-card status-${item.status}`} key={item.id}>
        <span className="library-file-icon" aria-hidden="true">{item.kind === "pdf" ? "📄" : "🖼️"}</span>
        <div className="library-file-main"><b>{item.file.name}</b><span className="library-file-meta">{item.kind === "pdf" ? "PDF" : "Ảnh"} · {formatFileSize(item.file.size)} · {item.status === "analyzing" ? "Đang phân tích…" : item.status === "done" ? `Đã xong · tách được ${item.draftsCount ?? 0} câu` : item.status === "error" ? "Lỗi — xem lý do bên dưới" : "Sẵn sàng"}</span>
        {item.status === "error" && item.error ? <span className="drive-error">{item.error}</span> : null}</div>
        <div className="library-file-actions">
          {item.status === "error" ? <button type="button" className="secondary" disabled={analyzing} onClick={() => void retryOneFile(item)}>Phân tích lại</button> : null}
          <button type="button" className="text-button muted" aria-label={`Bỏ file ${item.file.name}`} onClick={() => setFiles((current) => current.filter((entry) => entry.id !== item.id))}>Bỏ file</button>
        </div>
      </li>)}</ul> : <p className="form-note">Chưa chọn file nào. Ảnh chụp đề kiểm tra (JPG/PNG, tối đa 10 MB) hoặc PDF (tối đa 20 MB, xử lý tối đa 30 trang đầu, mỗi trang một lượt phân tích riêng).</p>}
      <div className="row-actions">
        <button type="button" className="primary" disabled={analyzing || !files.length} onClick={() => void runAnalyzeFiles()}>{analyzing ? "Đang phân tích từng file…" : files.length ? `Phân tích ${files.filter((item) => item.status !== "done").length} file & soạn bản nháp` : "Phân tích & soạn bản nháp"}</button>
      </div>
      <p className="form-note">Mỗi trang PDF được phân tích riêng trong tối đa ~5 phút, các trang chạy lần lượt qua cầu nối Gemini Web (Pro) — chỉ khi cầu nối không dùng được app mới rơi xuống các hãng API dưới; đề dài có thể mất hàng chục phút — lúc đó hãy thêm key Gemini trong Cài đặt AI, tách PDF thành phần nhỏ hơn, hoặc phân tích lại riêng file đó.</p>
    </div> : <div
      className={`library-texzone${dragOver ? " drag-over" : ""}`}
      onDragOver={(e) => { e.preventDefault(); if (Array.from(e.dataTransfer.types ?? []).includes("Files")) setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { const picked = pickTexFile(e.dataTransfer.files); if (!picked) return; e.preventDefault(); setDragOver(false); void loadTexFile(picked); }}
    >
      <div className="status-chips mode-toggle" role="group" aria-label="Cách xử lý nguồn TeX">
        {codeOnly ? null : <button type="button" className={parseMode === "ai" ? "active" : ""} aria-pressed={parseMode === "ai"} onClick={() => setParseMode("ai")}>Cách 1 · AI tự giải &amp; phân loại</button>}
        <button type="button" className={parseMode === "code" ? "active" : ""} aria-pressed={parseMode === "code"} onClick={() => setParseMode("code")}>Cách 2 · Tách thuần code (không AI)</button>
      </div>
      <label className="library-field"><span>Dán nguồn TeX của đề <span className="required-mark" aria-hidden="true">*</span></span>
        <textarea aria-label="Nguồn TeX của đề thi" rows={8} value={texText} onChange={(e) => setTexText(e.target.value)} spellCheck={false} placeholder={"\\textbf{Câu 1.} ...\n\\choiceTwo{...}{...}{...}{...}"} />
      </label>
      <div className="row-actions">
        <button type="button" className="secondary" onClick={() => texFileInputRef.current?.click()}>Chọn file .tex / .txt…</button>
        {texFileInfo ? <span className="form-note">Đã nạp: <b>{texFileInfo.name}</b> · {formatFileSize(texFileInfo.size)} — nội dung đã điền vào ô bên trên (thay nội dung cũ).</span> : <span className="form-note">Hoặc kéo thả file .tex/.txt vào đây, dán bằng Ctrl+V, hoặc chọn từ máy (UTF-8, tối đa 5 MB) để nạp vào ô trên.</span>}
      </div>
      <input ref={texFileInputRef} type="file" accept={TEX_INPUT_ACCEPT} className="tex-file-input" aria-label="Chọn file .tex để nạp vào ô nguồn TeX" onChange={(e) => { const picked = e.target.files?.[0] ?? null; e.target.value = ""; void loadTexFile(picked); }} />
      <div className="row-actions">
        <button type="button" className="primary" disabled={analyzing} onClick={() => void runAnalyzeTex()}>{analyzing ? "Đang tách câu…" : "Tách câu & soạn bản nháp"}</button>
      </div>
    </div>}
    {analyzeNote ? <p className="error">{analyzeNote}</p> : null}
    {skipped && skipped.count > 0 ? <p className="form-note"><b>{formatSkippedNote(skipped)}</b></p> : null}
    {drafts.length ? <div className="library-drafts">
      <h3>Bản nháp {drafts.length} câu — kiểm tra &amp; sửa trước khi lưu</h3>
      {drafts.map((draft, index) => <article className="library-draft-card" key={index}>
        <header><b>Câu {index + 1}</b><button type="button" className="text-button muted" aria-label={`Bỏ câu nháp ${index + 1}`} onClick={() => setDrafts((current) => current.filter((_item, i) => i !== index))}>Bỏ câu này</button></header>
        {draft.section ? <p className="library-section-label">{draft.section}</p> : null}
        <QuestionFields index={index} value={draft} onChange={(next) => setDrafts((current) => current.map((item, i) => i === index ? next : item))} />
      </article>)}
      <div className="row-actions library-save-bar">
        <button type="button" className="primary" disabled={!metaValid || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Đang lưu…" : `Lưu đề vào thư viện (${drafts.length} câu, Nháp)`}</button>
        {!metaValid ? <span className="form-note">Điền đủ Tên đề, Loại kỳ thi và Năm học ở trên để lưu (Tỉnh/Trường không bắt buộc).</span> : null}
      </div>
      {save.error ? <p className="error">{String(save.error)}</p> : null}
    </div> : null}
  </section>;
}

// Thẻ "Trường của em" cho học sinh: lưu tỉnh + trường vào hồ sơ để thư
// viện mặc định lọc theo trường đó. Tỉnh xổ xuống đủ 34 tỉnh/thành;
// trường xổ theo tỉnh đã chọn — tỉnh có danh mục trường nạp sẵn (Tây
// Ninh) thì chọn trong danh sách, tỉnh khác gợi ý các trường đã có đề
// trong thư viện, và luôn gõ tay được nếu trường của em chưa có trong
// gợi ý.
function StudentSchoolCard({ list, accessCode, sessionToken }: { list: LibraryList; accessCode?: string; sessionToken?: string }) {
  const queryClient = useQueryClient();
  const [province, setProvince] = useState(list.myProvince);
  const [school, setSchool] = useState(list.mySchool);
  const [touched, setTouched] = useState(false);
  // Trường đã lưu thì thẻ này chỉ còn dòng tóm tắt — KHÔNG có nút đổi
  // trường ở thư viện nữa (Alpha 04/12: đổi trường chỉ làm trong Hồ sơ
  // học tập); chưa lưu thì giữ form lưu lần đầu làm đường dự phòng.
  const schoolSaved = list.mySchool.trim().length > 0;
  useEffect(() => {
    if (!touched) { setProvince(list.myProvince); setSchool(list.mySchool); }
  }, [list.myProvince, list.mySchool, touched]);
  const schoolOptions = useMemo(() => schoolOptionsFor(list, province), [list, province]);
  const catalogNames = useMemo(() => catalogSchoolNames(list), [list]);
  const changeProvince = (next: string) => {
    setProvince(next);
    setTouched(true);
    if (school && catalogNames.has(school) && !schoolOptionsFor(list, next).includes(school)) setSchool("");
  };
  const save = useMutation({
    mutationFn: () => api.updateMySchoolProfile({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined, province: province.trim(), schoolName: school.trim() }),
    onSuccess: async () => {
      toast.success("Đã lưu trường của em", "Thư viện giờ mặc định hiện đề của trường em — mở rộng ra toàn tỉnh bất cứ lúc nào bằng bộ lọc phía dưới.");
      await queryClient.invalidateQueries({ queryKey: ["exam-library"] });
      await queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] });
    },
    onError: (error) => toast.fromError(error, "Chưa lưu được trường"),
  });
  return <section className="data-panel library-school-card">
    <div className="panel-head"><h2>Trường của em</h2><span>{list.mySchool ? `${list.mySchool} · ${list.myProvince}` : "Chưa lưu trường"}</span></div>
    <p className="form-note">{schoolSaved ? "Thư viện đang mặc định hiện đề của trường em qua các năm — muốn đổi trường thì sửa trong Hồ sơ học tập." : "Lưu trường và tỉnh của em — thư viện sẽ mặc định hiện đề thi của trường em qua các năm, và em luôn mở rộng xem đề toàn tỉnh được. Chọn tỉnh trước, ô trường sẽ xổ danh sách trường của tỉnh đó để em chọn; trường của em chưa có trong danh sách thì cứ gõ tên trường vào."}</p>
    {schoolSaved ? null : <>
      <div className="library-meta-grid">
        <label className="library-field"><span>Tỉnh / Thành phố <span className="required-mark" aria-hidden="true">*</span></span>
          <ProvinceSelect list={list} value={province} onChange={changeProvince} ariaLabel="Chọn tỉnh của trường em" />
        </label>
        <label className="library-field"><span>Trường của em <span className="required-mark" aria-hidden="true">*</span></span>
          <SchoolCombobox value={school} onChange={(next) => { setSchool(next); setTouched(true); }} options={schoolOptions} ariaLabel="Chọn trường của em" placeholder={province ? "Gõ để lọc trong danh sách trường của tỉnh…" : "Chọn tỉnh trước, rồi chọn trường…"} />
        </label>
      </div>
      <div className="row-actions">
        <button type="button" className="primary" disabled={save.isPending || province.trim().length < 2 || school.trim().length < 2} onClick={() => save.mutate()}>{save.isPending ? "Đang lưu…" : "Lưu trường của em"}</button>
      </div>
      {save.error ? <p className="error">{String(save.error)}</p> : null}
    </>}
  </section>;
}

// Trang chi tiết một đề: học sinh xem đề bài + phương án; giáo viên thấy
// thêm đáp án/lời giải, sửa câu, duyệt đề và nút đưa từng câu vào ngân
// hàng đề.
// ===== Nhận đề chia sẻ từ giáo viên khác (Mã đơn 6 ký tự, Mã gói GOI-XXXXXX & Hộp thư trực tiếp) =====
function ReceiveSharedExamPanel({ onReceived }: { onReceived: (libraryExamId: number | null) => void }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<ApiResponse<typeof api, "previewExamShareBundle"> | null>(null);
  const incoming = useQuery({
    queryKey: ["incoming-direct-shares"],
    queryFn: () => api.listIncomingDirectShares({}),
    retry: false,
  });
  const previewQuery = useMutation({
    mutationFn: () => api.previewExamShareBundle({ code: code.trim() }),
    onSuccess: (data) => setPreview(data),
    onError: (error) => { setPreview(null); toast.fromError(error, "Không xem được đề / gói đề chia sẻ"); },
  });
  const claimCode = useMutation({
    mutationFn: () => api.claimExamShareBundle({ code: code.trim() }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["exam-library"] });
      await queryClient.invalidateQueries({ queryKey: ["incoming-direct-shares"] });
      toast.success("Đã nhận đề về thư viện", result.message);
      setCode("");
      setPreview(null);
      onReceived(result.totalCount === 1 ? result.firstLibraryExamId : null);
    },
    onError: (error) => toast.fromError(error, "Không nhận được đề chia sẻ"),
  });
  const claimDirect = useMutation({
    mutationFn: (directShareId: number) => api.claimExamShareBundle({ directShareId }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["exam-library"] });
      await queryClient.invalidateQueries({ queryKey: ["incoming-direct-shares"] });
      toast.success("Đã nhận trọn bộ vào kho đề", result.message);
      if (result.totalCount === 1 && result.firstLibraryExamId) onReceived(result.firstLibraryExamId);
    },
    onError: (error) => toast.fromError(error, "Không nhận được gói đề đồng nghiệp gửi"),
  });
  const dismissDirect = useMutation({
    mutationFn: (directShareId: number) => api.dismissDirectShare({ directShareId }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["incoming-direct-shares"] });
      toast.info("Đã ẩn mục đề gửi đến");
    },
    onError: (error) => toast.fromError(error, "Không ẩn được mục này"),
  });
  const pendingShares = incoming.data?.shares ?? [];
  const normalizedInput = code.trim().toUpperCase();
  const canPreview = normalizedInput.length >= 6;
  return <section className="data-panel share-link-panel share-link-bright">
    <div className="panel-head"><div>
      <h3 className="share-link-title">Nhận đề chia sẻ từ giáo viên khác</h3>
      <span className="share-link-desc">Nhập mã gói đề gộp (dạng <b>GOI-XXXXXX</b>) hoặc mã đề đơn 6 ký tự — hệ thống tự nhận diện và sao chép trọn bộ vào kho đề của bạn (tự bỏ qua đề đã có).</span>
    </div></div>

    {pendingShares.length > 0 ? (
      <div className="direct-inbox-box" role="region" aria-label="Đề đồng nghiệp gửi đến">
        <div className="direct-inbox-head">
          <b>📬 Đề đồng nghiệp gửi đến ({pendingShares.length})</b>
          {incoming.data?.myEmail ? <small>Hộp thư: {incoming.data.myEmail}</small> : null}
        </div>
        <div className="direct-inbox-list">
          {pendingShares.map((item) => (
            <div key={item.directShareId} className="direct-inbox-card">
              <div className="direct-inbox-info">
                <div className="direct-inbox-title-row">
                  <b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b>
                  <span className="bundle-kind-pill">{item.code}</span>
                </div>
                <small>
                  Từ <b>{item.senderName}</b> · {item.examCount} đề · {item.totalQuestions} câu hỏi
                </small>
                <ul className="direct-inbox-exams">
                  {item.exams.slice(0, 4).map((ex) => (
                    <li key={`${ex.kind}:${ex.examId}`}>{typeof ex.title === "string" && (ex.title.includes("$") || ex.title.includes("\\")) ? <MathText>{ex.title}</MathText> : ex.title} ({ex.questionCount} câu)</li>
                  ))}
                  {item.exams.length > 4 ? <li>… và {item.exams.length - 4} đề khác</li> : null}
                </ul>
              </div>
              <div className="direct-inbox-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={claimDirect.isPending}
                  onClick={() => claimDirect.mutate(item.directShareId)}
                >
                  {claimDirect.isPending ? "Đang nhận…" : `Nhận tất cả vào kho đề (${item.examCount})`}
                </button>
                <button
                  type="button"
                  className="text-button muted"
                  disabled={dismissDirect.isPending}
                  onClick={() => dismissDirect.mutate(item.directShareId)}
                >
                  Bỏ qua
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    ) : null}

    <div className="registration-link-row">
      <input
        className="share-link-url"
        value={code}
        onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "")); setPreview(null); }}
        placeholder="Nhập mã gói GOI-XXXXXX hoặc mã 6 ký tự (vd AB12CD)"
        aria-label="Mã chia sẻ đề hoặc mã gói đề"
        maxLength={16}
      />
      <button type="button" className="secondary" disabled={previewQuery.isPending || !canPreview} onClick={() => previewQuery.mutate()}>
        {previewQuery.isPending ? "Đang kiểm tra…" : "Xem trước"}
      </button>
    </div>
    {previewQuery.error ? <p className="error">{formatActionError(previewQuery.error)}</p> : null}
    {preview ? <div className="share-link-card">
      <div className="share-link-head"><div>
        <b>{preview.isBundle ? `📦 ${preview.title}` : preview.title}</b>
        <span>{preview.examCount} đề · {preview.totalQuestions} câu · Chia sẻ bởi {preview.ownerName}</span>
      </div></div>
      <ul className="bundle-preview-list">
        {preview.exams.map((ex) => (
          <li key={`${ex.kind}:${ex.examId}`}>
            <span>{typeof ex.title === "string" && (ex.title.includes("$") || ex.title.includes("\\")) ? <MathText>{ex.title}</MathText> : ex.title}</span>
            <small>{ex.label} · {ex.questionCount} câu{ex.alreadyReceived ? " · ✓ Đã có trong kho" : ""}</small>
          </li>
        ))}
      </ul>
      <p className="form-note">Hệ thống sẽ sao chép đầy đủ câu hỏi, hình ảnh, lời giải &amp; thang điểm vào thư viện của bạn (tự động bỏ qua các đề đã nhận trước đó).</p>
      <div className="row-actions">
        <button type="button" className="primary" disabled={claimCode.isPending} onClick={() => claimCode.mutate()}>
          {claimCode.isPending ? "Đang nhận…" : preview.examCount > 1 ? `Nhận tất cả (${preview.examCount} đề) về thư viện` : "Nhận về thư viện"}
        </button>
        <button type="button" className="text-button" onClick={() => setPreview(null)}>Hủy</button>
      </div>
      {claimCode.error ? <p className="error">{formatActionError(claimCode.error)}</p> : null}
    </div> : null}
  </section>;
}

// Luyện chặng đề cương: cắt động 5/10 câu từ đề >22 câu, chấm ngay,
// ghi mastery qua adaptiveSubmitOutlineChunk.
type ChunkIntent = { examId: number; size: 5 | 10; advanced: boolean; nonce: number };
function OutlineChunkPanel({ examId, accessCode, sessionToken, autoChunk }: { examId: number; accessCode?: string; sessionToken?: string; autoChunk?: ChunkIntent | null }) {
  const queryClient = useQueryClient();
  const creds = { accessCode: accessCode || undefined, sessionToken: sessionToken || undefined };
  const [chunk, setChunk] = useState<ApiResponse<typeof api, "adaptiveOutlineChunk"> | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [startedAt, setStartedAt] = useState(0);
  const [result, setResult] = useState<ApiResponse<typeof api, "adaptiveSubmitOutlineChunk"> | null>(null);
  const load = useMutation({
    mutationFn: (input: { size: 5 | 10; advanced?: boolean }) => api.adaptiveOutlineChunk({ ...creds, libraryExamId: examId, size: input.size, advanced: input.advanced }),
    onSuccess: (data) => { setChunk(data); setAnswers({}); setResult(null); setStartedAt(Date.now()); },
    onError: (error) => toast.fromError(error, "Chưa cắt được chặng luyện"),
  });
  const submit = useMutation({
    mutationFn: () => {
      const perQuestionMs = chunk?.questions.length
        ? Math.floor((Date.now() - startedAt) / chunk.questions.length) : 0;
      return api.adaptiveSubmitOutlineChunk({
        ...creds, libraryExamId: examId,
        chunkSize: (chunk?.requestedSize === 10 ? 10 : 5) as 5 | 10,
        answers: (chunk?.questions ?? []).map((question) => ({
          questionId: question.id, value: answers[question.id] ?? "", timeSpentMs: perQuestionMs,
        })),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ["exam-library"] });
      void queryClient.invalidateQueries({ queryKey: ["adaptive-mastery"] });
    },
    onError: (error) => toast.fromError(error, "Chưa nộp được chặng luyện"),
  });
  const resultById = new Map((result?.results ?? []).map((item) => [item.questionId, item]));
  // Bấm thẻ gợi ý / nút nâng cao ở danh sách: tự cắt đúng chặng đó.
  const autoChunkNonceRef = useRef(0);
  useEffect(() => {
    if (!autoChunk || autoChunk.examId !== examId || autoChunkNonceRef.current === autoChunk.nonce) return;
    autoChunkNonceRef.current = autoChunk.nonce;
    load.mutate({ size: autoChunk.size, advanced: autoChunk.advanced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoChunk, examId]);
  return <div className="data-panel library-outline-chunk">
    <b>Luyện theo chặng ngắn</b>
    <p className="form-note">Đề cương dài — em luyện từng chặng, hệ thống tự bỏ câu đã đúng và ưu tiên bài em còn yếu.</p>
    <div className="row-actions">
      <button type="button" className="primary" disabled={load.isPending} onClick={() => load.mutate({ size: 5 })}>Chặng 5 câu</button>
      <button type="button" className="secondary" disabled={load.isPending} onClick={() => load.mutate({ size: 10 })}>Chặng 10 câu</button>
      <button type="button" className="secondary" disabled={load.isPending} onClick={() => load.mutate({ size: 10, advanced: true })}>Thử chặng nâng cao</button>
      {chunk ? <span className="form-note">Tiến độ đề cương: chặng {chunk.outlineProgress.nextChunkIndex}/{chunk.outlineProgress.totalChunks} · {chunk.completedCount}/{chunk.totalCount} câu đã đúng{chunk.advanced ? " · Chặng nâng cao (câu khó hơn)" : ""}{chunk.frustratedApplied ? " · Em đang sai liên tiếp nên chặng này hạ về 5 câu dễ để lấy lại đà" : ""}</span> : null}
    </div>
    {chunk?.questions.map((question, index) => {
      const item = resultById.get(question.id);
      const picks = (answers[question.id] ?? ",,,").split(",");
      return <article className="library-question" key={question.id}>
        <header><b>Câu {index + 1}</b><span className="library-chip">{TYPE_LABELS[question.questionType as QuestionType] ?? question.questionType}</span><span className="library-chip">Mức {question.level}</span>
          {item ? <span className={`library-chip ${item.correct ? "ok" : "warn"}`}>{item.correct ? "Đúng" : item.isRapidGuess ? "Trả lời nhanh — đáp án đang khóa" : "Chưa đúng"}</span> : null}</header>
        {question.sharedStemTex ? <MathText>{question.sharedStemTex}</MathText> : null}
        <MathText>{question.promptTex}</MathText>
        {question.questionType === "multiple_choice" ? <div className="library-options">
          {question.options.map((option, optionIndex) => <label key={optionIndex}>
            <input type="radio" name={`chunk-${question.id}`} checked={answers[question.id] === String(optionIndex)}
              onChange={() => setAnswers((prev) => ({ ...prev, [question.id]: String(optionIndex) }))} />
            <b>{OPTION_LETTERS[optionIndex]}.</b> <MathText>{option}</MathText>
          </label>)}
        </div> : null}
        {question.questionType === "true_false" ? <div className="library-options">
          {question.options.map((option, optionIndex) => <div key={optionIndex}>
            <b>{STATEMENT_LETTERS[optionIndex]})</b> <MathText>{option}</MathText>
            {["Đ", "S"].map((pick) => <button key={pick} type="button"
              className={picks[optionIndex] === pick ? "primary" : "secondary"}
              onClick={() => setAnswers((prev) => {
                const next = (prev[question.id] ?? ",,,").split(",");
                next[optionIndex] = pick;
                return { ...prev, [question.id]: next.join(",") };
              })}>{pick === "Đ" ? "Đúng" : "Sai"}</button>)}
          </div>)}
        </div> : null}
        {question.questionType === "short_answer" ? <input aria-label="Đáp án trả lời ngắn"
          value={answers[question.id] ?? ""}
          onChange={(e) => setAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))}
          placeholder="Nhập đáp án" /> : null}
        {item?.answerTex ? <p className="library-answer"><b>Đáp án:</b> <MathText>{item.answerTex}</MathText></p> : null}
        {item?.explanationTex ? <div className="library-explanation"><b>Lời giải:</b><MathText>{item.explanationTex}</MathText><SolutionStepTutor targetKind="library" targetId={question.id} explanationTex={item.explanationTex} level={question.level} accessCode={accessCode} sessionToken={sessionToken} /><div className="feedback-inline-row"><StudentFeedbackButton targetKind="library_question" targetId={question.id} contextLabel={`Câu #${question.id}`} accessCode={accessCode} sessionToken={sessionToken} /></div></div> : null}
      </article>;
    })}
    {chunk && !result ? <button type="button" className="primary" disabled={submit.isPending} onClick={() => submit.mutate()}>
      {submit.isPending ? "Đang chấm…" : "Nộp chặng này"}</button> : null}
    {result ? <p className="form-note" role="status">Em đúng {result.correctCount}/{result.totalCount} câu chặng này.{result.unlocksNextChunk ? " Em đã mở chặng tiếp theo rồi!" : ""} Bấm Chặng 5/10 câu để luyện tiếp, hoặc Thử chặng nâng cao nếu muốn câu khó hơn.</p> : null}
  </div>;
}

function ExamLibraryDetail({ examId, mode, accessCode, sessionToken, onBack, profileCompleted, onRequireProfile, chunkIntent }: { examId: number; mode: "teacher" | "student"; accessCode?: string; sessionToken?: string; onBack: () => void; profileCompleted?: boolean; onRequireProfile?: (resume: () => void) => void; chunkIntent?: ChunkIntent | null }) {
  const queryClient = useQueryClient();
  const creds = { accessCode: accessCode || undefined, sessionToken: sessionToken || undefined };
  const detail = useQuery({ queryKey: ["exam-library-item", examId, mode, accessCode, sessionToken], queryFn: () => api.getExamLibraryItem({ id: examId, ...creds }), retry: false });
  const bank = useQuery({ queryKey: ["library-bank-lessons"], queryFn: () => api.listQuestionBank({ search: "", limit: 0, offset: 0 }), enabled: mode === "teacher", retry: false });
  const [pushOpenId, setPushOpenId] = useState<number | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [editShape, setEditShape] = useState<QuestionShape | null>(null);
  const [confirmDeleteExam, setConfirmDeleteExam] = useState(false);
  const [metaEdit, setMetaEdit] = useState(false);
  const [meta, setMeta] = useState({ title: "", examType: "", school: "", province: "", schoolYear: "" });
  const [wordExportMenuOpen, setWordExportMenuOpen] = useState(false);

  const exportWord = useMutation({
    mutationFn: (includeAnswers: boolean) => api.exportLibraryExamWord({ id: examId, includeAnswers }),
    onSuccess: (res, includeAnswers) => {
      setWordExportMenuOpen(false);
      const bin = atob(res.docxBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(
        includeAnswers ? "Đã xuất Word (Đề + Đáp án & Lời giải)" : "Đã xuất Word (Đề thi)",
        `Tệp ${res.filename} (${res.mathtypeCount} công thức MathType${res.tikzRenderedCount ? `, ${res.tikzRenderedCount} hình TikZ` : ""}).`,
      );
    },
    onError: (error) => toast.fromError(error, "Chưa xuất được file Word (.docx)"),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["exam-library-item", examId] });
    await queryClient.invalidateQueries({ queryKey: ["exam-library"] });
  };
  const [visibilityConfirm, setVisibilityConfirm] = useState(false);
  const publish = useMutation({
    mutationFn: (published: boolean) => api.setExamLibraryPublished({ id: examId, published }),
    onSuccess: async (_result, published) => { toast.success(published ? "Đã duyệt đề — Hoàn thiện, đang 🔒 Riêng tư" : "Đã đưa đề về Nháp", published ? "Học sinh chưa thấy đề này. Bấm “🌐 Công khai” khi muốn học sinh xem đề trong thư viện." : "Đề quay về Nháp (chưa hoàn thiện) — học sinh không thấy nữa."); await invalidate(); },
    onError: (error) => toast.fromError(error, "Chưa đổi được trạng thái đề"),
  });
  const setVisibility = useMutation({
    mutationFn: (action: "public" | "request_public" | "private") => bulkUpdateLibraryExams({ action, ids: [examId] }),
    onSuccess: async (result, action) => {
      setVisibilityConfirm(false);
      if (result.changed) {
        if (action === "public") toast.success("Admin đã duyệt 🌐 Công khai", "Đề đã hiển thị công khai trên Thư viện chung & Mặt tiền.");
        else if (action === "request_public") toast.success("Đã gửi đề xuất lên Thư viện chung", "Đề chuyển sang trạng thái ⏳ Chờ Admin duyệt. Trong lúc chờ, thầy/cô vẫn tạo link thi & chia sẻ mã gói bình thường.");
        else toast.success("Đã chuyển đề sang 🔒 Riêng tư", "Đề vẫn Hoàn thiện để dùng riêng cho lớp mình, không hiện trên Thư viện chung nữa.");
      } else {
        toast.info("Đề không đổi hiển thị", `Máy chủ bỏ qua ${result.skipped}/${result.total} đề — đề có thể chưa Hoàn thiện hoặc không thuộc quyền quản lý của bạn.`);
      }
      await invalidate();
    },
    onError: (error) => toast.fromError(error, "Chưa đổi được hiển thị của đề"),
  });
  const studentPlus = useStudentPlusStatus({
    sessionToken,
    accessCode,
    enabled: mode === "student" && Boolean(sessionToken || accessCode),
  });
  const takeExam = useMutation({
    mutationFn: () => api.getOrCreateSelfServiceExamLink({ libraryExamId: examId }),
    onSuccess: (result) => { window.location.href = `/thi/${result.token}`; },
    onError: (error) => toast.fromError(error, "Chưa mở được đề để làm bài"),
  });
  const removeExam = useMutation({
    mutationFn: () => api.deleteExamLibraryItem({ id: examId }),
    onSuccess: async () => { toast.success("Đã xóa đề khỏi thư viện", "Các câu đã đưa vào ngân hàng đề vẫn còn nguyên trong ngân hàng."); await queryClient.invalidateQueries({ queryKey: ["exam-library"] }); onBack(); },
    onError: (error) => toast.fromError(error, "Chưa xóa được đề"),
  });
  const saveMeta = useMutation({
    mutationFn: () => api.updateExamLibraryMeta({ id: examId, ...meta }),
    onSuccess: async () => { toast.success("Đã sửa thông tin đề", "Tên đề, kỳ thi, trường, tỉnh và năm học đã cập nhật."); setMetaEdit(false); await invalidate(); },
    onError: (error) => toast.fromError(error, "Chưa sửa được thông tin đề"),
  });
  const saveQuestion = useMutation({
    mutationFn: (input: { id: number; shape: QuestionShape }) => {
      const remapped = remapMultipleChoiceAnswer(input.shape);
      return api.saveExamLibraryQuestion({ id: input.id, examId, questionType: input.shape.questionType, level: input.shape.level, promptTex: input.shape.promptTex, options: remapped.options, answerTex: remapped.answerTex, explanationTex: input.shape.explanationTex, notes: input.shape.notes, sharedStemTex: input.shape.sharedStemTex });
    },
    onSuccess: async () => { toast.success("Đã sửa câu hỏi", "Nội dung câu trong đề đã cập nhật."); setEditId(null); setEditShape(null); await invalidate(); },
    onError: (error) => toast.fromError(error, "Chưa sửa được câu hỏi"),
  });
  const removeQuestion = useMutation({
    mutationFn: (id: number) => api.deleteExamLibraryQuestion({ id }),
    onSuccess: async () => { toast.success("Đã xóa câu khỏi đề", "Câu đã đưa vào ngân hàng đề (nếu có) vẫn còn trong ngân hàng."); await invalidate(); },
    onError: (error) => toast.fromError(error, "Chưa xóa được câu hỏi"),
  });

  if (detail.isPending) return <section className="library-detail"><button type="button" className="text-button" onClick={onBack}>← Quay lại thư viện</button><div className="loading">Đang mở đề…</div></section>;
  if (detail.error) return <section className="library-detail"><button type="button" className="text-button" onClick={onBack}>← Quay lại thư viện</button><p className="error">{String(detail.error)}</p></section>;
  const data = detail.data;
  if (!data?.exam) return <section className="library-detail"><button type="button" className="text-button" onClick={onBack}>← Quay lại thư viện</button><div className="chart-empty"><b>Không mở được đề này.</b><span>Đề có thể đang ở Nháp, đang Riêng tư, hoặc đã bị xóa.</span></div></section>;
  const exam = data.exam;
  const canManage = data.canManage;
  const canViewAnswers = Boolean(data.canViewAnswers || canManage);
  // Gom các câu liên tiếp cùng đề chung thành một nhóm — đề chung hiện
  // một lần trước câu đầu nhóm, số câu theo thứ tự hiển thị.
  const stemStarts = stemGroupStarts(data.questions, (question) => question.sharedStemTex ?? "");
  return <section className="library-detail">
    <FloatingBackButton onClick={onBack}>← Quay lại thư viện</FloatingBackButton>
    <header className="library-detail-head">
      <div>
        <div className="library-chips"><span className="library-chip strong">{exam.examType}</span><span className="library-chip">{exam.schoolYear}</span>{exam.isFork ? <span className="library-chip">Bản sao</span> : null}{canManage ? <ExamStatusChip status={exam.status} visibility={examVisibilityOf(exam)} /> : null}</div>
        <h2>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</h2>
        <p>{[exam.school, exam.province, `${data.questions.length} câu`, data.subjects?.length ? data.subjects.join(", ") : "Môn Toán"].filter(Boolean).join(" · ")}</p>
      </div>
      {canManage || canViewAnswers ? <div className="library-detail-actions">
        <div style={{ position: "relative", display: "inline-flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <CasioOpenButton compact label="Mở máy tính" />
          <button
            type="button"
            className="secondary"
            disabled={exportWord.isPending}
            aria-expanded={wordExportMenuOpen}
            onClick={() => setWordExportMenuOpen((v) => !v)}
          >
            {exportWord.isPending ? "Đang xuất Word…" : "📄 Xuất Word (.docx) ▾"}
          </button>
          {wordExportMenuOpen ? (
            <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="primary" disabled={exportWord.isPending} onClick={() => exportWord.mutate(false)}>
                Đề thi
              </button>
              <button type="button" className="secondary" disabled={exportWord.isPending} onClick={() => exportWord.mutate(true)}>
                Đề + Đáp án &amp; Lời giải
              </button>
            </div>
          ) : null}
        </div>
        {canManage ? <>
        {exam.status === "published"
          ? (() => {
            const vis = examVisibilityOf(exam);
            const isOwnerViewer = Boolean(data?.isOwner);
            return <><button type="button" className="secondary" disabled={publish.isPending} onClick={() => publish.mutate(false)}>Đưa về Nháp</button>
              {isOwnerViewer ? (
                visibilityConfirm
                  ? <><span>{vis === "public" ? "Chuyển đề này về 🔒 Riêng tư? Học sinh sẽ không tự thấy đề trong thư viện chung nữa." : "Admin duyệt đề này sang 🌐 Công khai toàn hệ thống?"}</span><button type="button" className="primary" disabled={setVisibility.isPending} onClick={() => setVisibility.mutate(vis === "public" ? "private" : "public")}>{setVisibility.isPending ? "Đang chuyển…" : vis === "public" ? "🔒 Chuyển về Riêng tư" : "🌐 Duyệt Công khai"}</button><button type="button" className="text-button" onClick={() => setVisibilityConfirm(false)}>Hủy</button></>
                  : <>
                      <button type="button" className="primary" disabled={setVisibility.isPending} onClick={() => setVisibilityConfirm(true)}>{vis === "public" ? "🔒 Chuyển về Riêng tư" : vis === "pending_public" ? "🌐 Duyệt Công khai" : "🌐 Công khai toàn hệ thống"}</button>
                      {vis === "pending_public" ? <button type="button" className="secondary" disabled={setVisibility.isPending} onClick={() => setVisibility.mutate("private")}>Từ chối về 🔒 Riêng tư</button> : null}
                    </>
              ) : (
                visibilityConfirm
                  ? <><span>{vis === "private" ? "Gửi đề xuất đưa đề này lên Thư viện chung để Admin duyệt?" : "Rút đề này về 🔒 Riêng tư dùng nội bộ cho lớp mình?"}</span><button type="button" className="primary" disabled={setVisibility.isPending} onClick={() => setVisibility.mutate(vis === "private" ? "request_public" : "private")}>{setVisibility.isPending ? "Đang gửi…" : vis === "private" ? "📤 Gửi Admin duyệt" : "🔒 Về Riêng tư"}</button><button type="button" className="text-button" onClick={() => setVisibilityConfirm(false)}>Hủy</button></>
                  : <button type="button" className={vis === "private" ? "secondary" : "text-button"} disabled={setVisibility.isPending} onClick={() => setVisibilityConfirm(true)}>{vis === "private" ? "📤 Đề xuất Công khai (Chờ Admin duyệt)" : vis === "pending_public" ? "🔒 Hủy đề xuất (Về Riêng tư)" : "🔒 Rút về Riêng tư"}</button>
              )}</>;
          })()
          : <button type="button" className="primary" disabled={publish.isPending} onClick={() => publish.mutate(true)}>{publish.isPending ? "Đang duyệt…" : "Duyệt đề — Hoàn thiện (🔒 Riêng tư)"}</button>}
        <button type="button" className="secondary" onClick={() => { setMeta({ title: exam.title, examType: exam.examType, school: exam.school, province: exam.province, schoolYear: exam.schoolYear }); setMetaEdit((value) => !value); }}>Sửa thông tin</button>
        {confirmDeleteExam
          ? <><button type="button" className="danger" disabled={removeExam.isPending} onClick={() => removeExam.mutate()}>Xóa hẳn đề này</button><button type="button" className="text-button" onClick={() => setConfirmDeleteExam(false)}>Hủy</button></>
          : <button type="button" className="text-button muted" onClick={() => setConfirmDeleteExam(true)}>Xóa đề</button>}
        </> : null}
      </div> : null}
    </header>
    {canManage && exam.status !== "published" ? <p className="form-note">Đề đang <b>Nháp</b> (chưa hoàn thiện). Bấm “Duyệt đề” thì đề thành <b>Hoàn thiện</b> ở 🔒 Riêng tư — dùng riêng cho lớp mình (tạo link thi, xuất Word, chia sẻ mã gói bình thường).</p> : null}
    {canManage && exam.status === "published" && examVisibilityOf(exam) === "private" ? <p className="form-note">Đề đã <b>Hoàn thiện</b> ở 🔒 <b>Riêng tư</b> — thầy/cô vẫn tạo link thi <code>/thi/&lt;token&gt;</code>, xuất Word và chia sẻ mã gói bình thường. {data?.isOwner ? "Bấm “🌐 Công khai toàn hệ thống” để hiển thị lên Thư viện chung." : "Bấm “📤 Đề xuất lên Thư viện chung” nếu muốn gửi Admin duyệt công khai."}</p> : null}
    {canManage && exam.status === "published" && examVisibilityOf(exam) === "pending_public" ? <p className="form-note">Đề đang ở trạng thái ⏳ <b>Chờ Admin duyệt công khai</b>. {data?.isOwner ? "Admin có thể bấm “🌐 Duyệt Công khai” hoặc “Từ chối về 🔒 Riêng tư”." : "Trong lúc chờ duyệt, thầy/cô vẫn dùng link thi cho lớp mình bình thường."}</p> : null}
    {canManage && metaEdit ? <div className="data-panel library-meta-edit">
      <div className="library-meta-grid">
        <label className="library-field"><span>Tên đề <span className="required-mark" aria-hidden="true">*</span></span><input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
        <label className="library-field"><span>Loại kỳ thi <span className="required-mark" aria-hidden="true">*</span></span><input value={meta.examType} onChange={(e) => setMeta({ ...meta, examType: e.target.value })} /></label>
        <label className="library-field"><span>Tỉnh / Thành phố <span className="optional-mark">(không bắt buộc)</span></span><input value={meta.province} onChange={(e) => setMeta({ ...meta, province: e.target.value })} /></label>
        <label className="library-field"><span>Trường <span className="optional-mark">(không bắt buộc)</span></span><input value={meta.school} onChange={(e) => setMeta({ ...meta, school: e.target.value })} /></label>
        <label className="library-field"><span>Năm học <span className="required-mark" aria-hidden="true">*</span></span><input value={meta.schoolYear} onChange={(e) => setMeta({ ...meta, schoolYear: e.target.value })} /></label>
      </div>
      <div className="row-actions"><button type="button" className="primary" disabled={saveMeta.isPending} onClick={() => saveMeta.mutate()}>Lưu thông tin</button><button type="button" className="text-button" onClick={() => setMetaEdit(false)}>Đóng</button></div>
      {saveMeta.error ? <p className="error">{String(saveMeta.error)}</p> : null}
    </div> : null}
    {!canViewAnswers ? <p className="form-note">Đây là đề thi thật đã dùng ở trường — em xem để ôn tập: đọc đề và tự làm thử, đáp án không hiện ở đây.</p> : null}
    {canManage ? <ExamShareLinksPanel source={{ kind: "library", exam: { id: exam.id, title: exam.title, status: exam.status } }} /> : null}
    {canManage ? <ExamShareCodePanel kind="library" examId={exam.id} shareCode={exam.shareCode ?? null} /> : null}
    {mode === "student" && exam.status === "published" && data.questions.length > 22
      && !/v-act|đgnl|h-sca|chuyên biệt/i.test(exam.examType)
      ? <OutlineChunkPanel examId={examId} accessCode={accessCode} sessionToken={sessionToken} autoChunk={chunkIntent} /> : null}
    {exam.status === "published" ? <div className="library-take-exam-bar">
      <button type="button" className="primary" disabled={takeExam.isPending} onClick={() => {
        // HS chưa đủ hồ sơ thì chưa được vào làm bài: mở form hồ sơ chặn
        // trước, lưu xong mới chạy tiếp vào bài thi (resume) — không văng
        // về Thư viện. GV / khách không có hồ sơ thì vào thẳng như cũ.
        if (mode === "student" && profileCompleted === false && onRequireProfile) { onRequireProfile(() => takeExam.mutate()); return; }
        const ps = studentPlus.data;
        if (mode === "student" && ps && ps.billingEnabled && !ps.isPlus && ps.quotasToday.selfExamsStarted >= ps.limits.freeExamsPerDay) {
          openStudentPlusModal(
            `Hôm nay em đã dùng hết ${ps.limits.freeExamsPerDay} lượt tự luyện đề miễn phí trong Thư viện. Nâng cấp Học Tốt Plus để luyện không giới hạn, hoặc hẹn ngày mai tiếp tục miễn phí nhé!`,
          );
          return;
        }
        takeExam.mutate();
      }}>{takeExam.isPending ? "Đang mở đề…" : "Làm bài thi này"}</button>
      <span>{data.questions.length} câu — bấm để vào làm bài</span>
    </div> : null}
    <div className="library-question-list">
      {data.questions.map((question, index) => {
        const group = stemStarts.get(index);
        return <Fragment key={question.id}>
        {group ? <SharedStemBlock stem={group.stem} start={group.start + 1} end={group.end + 1} /> : null}
        <article className="library-question">
        <header>
          <b>Câu {index + 1}</b>
          <span className="library-chip">{TYPE_LABELS[question.questionType]}</span>
          <span className="library-chip">Mức {question.level} · {LEVEL_NAMES[question.level] ?? ""}</span>
          {canManage && question.bankQuestionId ? <span className="library-chip ok">✓ Đã có trong ngân hàng đề</span> : null}
        </header>
        {question.section ? <p className="library-section-label">{question.section}</p> : null}
        <MathText>{question.promptTex}</MathText>
        {question.options.length ? <ol className="library-options">
          {question.options.map((option, optionIndex) => <li key={optionIndex}><b>{question.questionType === "multiple_choice" ? `${OPTION_LETTERS[optionIndex] ?? optionIndex + 1}.` : `${STATEMENT_LETTERS[optionIndex] ?? optionIndex + 1})`}</b><MathText>{option}</MathText></li>)}
        </ol> : null}
        {canViewAnswers ? <>
          {question.questionType === "essay" ? null : question.answerTex ? <p className="library-answer"><b>Đáp án:</b>{" "}<MathText>{question.questionType === "true_false" ? normalizeTrueFalseAnswer(question.answerTex).split("").map((ch, i) => `${STATEMENT_LETTERS[i] ?? ""}) ${ch === "Đ" ? "Đúng" : ch === "S" ? "Sai" : "Chưa chọn"}`).join(" · ") : question.answerTex}</MathText></p> : <p className="library-answer missing"><b>Đáp án:</b> chưa có — sửa câu để bổ sung trước khi đưa vào ngân hàng.</p>}
          {question.explanationTex ? <div className="library-explanation"><b>{question.questionType === "essay" ? "Đáp án & Thang điểm chấm:" : "Lời giải:"}</b><MathText>{question.explanationTex}</MathText></div> : null}
          {question.notes ? <p className="form-note">Ghi chú khi tách câu: <MathText>{question.notes}</MathText></p> : null}
        </> : null}
        {canManage ? <>
          {editId === question.id && editShape ? <div className="library-edit-box">
            <QuestionFields index={index} value={editShape} onChange={setEditShape} />
            <div className="row-actions">
              <button type="button" className="primary" disabled={saveQuestion.isPending} onClick={() => {
                const error = tfPartialError(editShape);
                if (error) { toast.error("Chưa thể lưu câu hỏi", error); return; }
                saveQuestion.mutate({ id: question.id, shape: editShape });
              }}>Lưu câu</button>
              <button type="button" className="text-button" onClick={() => { setEditId(null); setEditShape(null); }}>Hủy sửa</button>
            </div>
            {saveQuestion.error ? <p className="error">{String(saveQuestion.error)}</p> : null}
          </div> : <div className="row-actions library-question-actions">
            {question.bankQuestionId
              ? <span className="library-banked">Câu này đã ở trong ngân hàng đề (trạng thái đã duyệt) — không tạo trùng.</span>
              : isNonMathLibraryQuestion(question)
                ? <span className="form-note">Câu này không phải Toán nên không đưa vào ngân hàng đề.</span>
                : <button type="button" className="secondary" aria-expanded={pushOpenId === question.id} onClick={() => setPushOpenId(pushOpenId === question.id ? null : question.id)}>Đưa vào ngân hàng đề…</button>}
            <button type="button" className="text-button" onClick={() => { setEditId(question.id); setEditShape(shapeOfQuestion(question)); }}>Sửa câu</button>
            <button type="button" className="text-button muted" disabled={removeQuestion.isPending} onClick={() => removeQuestion.mutate(question.id)}>Xóa câu</button>
          </div>}
          {pushOpenId === question.id && !question.bankQuestionId ? <BankPushPicker question={question} lessons={bank.data?.lessons ?? []} loading={bank.isPending} onDone={() => { setPushOpenId(null); void invalidate(); void queryClient.invalidateQueries({ queryKey: ["question-bank"] }); }} /> : null}
        </> : null}
      </article>
      </Fragment>;
      })}
      {!data.questions.length ? <div className="chart-empty"><b>Đề này chưa có câu hỏi nào.</b><span>Giáo viên có thể xóa đề và nhập lại từ file.</span></div> : null}
      {canManage ? <QuickAddLibraryEssay examId={exam.id} onAdded={() => { void invalidate(); }} /> : null}
    </div>
  </section>;
}

function QuickAddLibraryEssay({ examId, onAdded }: { examId: number; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [promptTex, setPromptTex] = useState("");
  const [rubricTex, setRubricTex] = useState("");
  const [level, setLevel] = useState(3);
  const add = useMutation({
    mutationFn: () =>
      api.saveExamLibraryQuestion({
        examId,
        questionType: "essay",
        level,
        promptTex: promptTex.trim(),
        options: [],
        answerTex: "",
        explanationTex: rubricTex.trim(),
        notes: "",
        section: "PHẦN IV. Tự luận",
      }),
    onSuccess: () => {
      setOpen(false);
      setPromptTex("");
      setRubricTex("");
      setLevel(3);
      toast.success("Đã thêm câu Tự luận", "Câu Tự luận đã được chèn vào cuối đề thư viện.");
      onAdded();
    },
    onError: (err) => toast.fromError(err, "Chưa thêm được câu Tự luận"),
  });
  if (!open) {
    return (
      <div className="quick-add-essay-box">
        <button type="button" className="secondary" onClick={() => setOpen(true)}>+ Thêm câu Tự luận</button>
      </div>
    );
  }
  return (
    <div className="data-panel quick-add-essay-panel">
      <header className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <b>Thêm câu Tự luận vào cuối đề</b>
        <button type="button" className="text-button" onClick={() => setOpen(false)}>Đóng</button>
      </header>
      <label className="library-field">
        <span>Mức độ</span>
        <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
          {[1, 2, 3, 4].map((lv) => <option key={lv} value={lv}>Mức {lv} · {LEVEL_NAMES[lv]}</option>)}
        </select>
      </label>
      <label className="library-field">
        <span>Đề bài Tự luận (TeX) <span className="required-mark" aria-hidden="true">*</span></span>
        <textarea rows={3} value={promptTex} onChange={(e) => setPromptTex(e.target.value)} placeholder="Nhập đề bài Tự luận (hỗ trợ LaTeX $...$)…" spellCheck={false} />
      </label>
      <label className="library-field">
        <span>Đáp án &amp; Thang điểm chấm <span className="required-mark" aria-hidden="true">*</span></span>
        <textarea rows={4} value={rubricTex} onChange={(e) => setRubricTex(e.target.value)} placeholder="Vd: Tìm đúng q = 3: 0,5đ · Kết luận đúng: 0,5đ" spellCheck={false} />
      </label>
      <p className="form-note" style={{ marginTop: -4 }}>Ghi vắn tắt các ý và thang điểm (vd: Tìm đúng q = 3: 0,5đ) để in lời giải và hỗ trợ AI chấm bài.</p>
      <div className="row-actions">
        <button type="button" className="primary" disabled={add.isPending || !promptTex.trim() || !rubricTex.trim()} onClick={() => add.mutate()}>
          {add.isPending ? "Đang thêm…" : "Lưu câu Tự luận vào đề"}
        </button>
        <button type="button" className="text-button" onClick={() => setOpen(false)}>Hủy</button>
      </div>
    </div>
  );
}

export function ExamLibrary({ mode, accessCode, sessionToken, onEditProfile, profileCompleted, onRequireProfile, showProfileNudge, canImport = true, codeOnlyImport = false }: { mode: "teacher" | "student"; codeOnlyImport?: boolean; accessCode?: string; sessionToken?: string; onEditProfile?: (options?: { editSchool?: boolean }) => void; profileCompleted?: boolean; onRequireProfile?: (resume: () => void) => void; showProfileNudge?: boolean; canImport?: boolean }) {
  const creds = { accessCode: accessCode || undefined, sessionToken: sessionToken || undefined };
  const [province, setProvince] = useState("");
  const [school, setSchool] = useState("");
  const [schoolYear, setSchoolYear] = useState("");
  const [examType, setExamType] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "draft" | "published">("");
  const [visibilityFilter, setVisibilityFilter] = useState<"" | ExamVisibility>("");
  const [search, setSearch] = useState("");
  /* UX_R2_EXAM_LIBRARY_SORT_AND_FILTER */
  const [gradeFilter, setGradeFilter] = useState<"" | "10" | "11" | "12" | "common">("");
  const [sortBy, setSortBy] = useState<"updated_desc" | "created_desc" | "school_year_desc" | "school_year_asc" | "term_order" | "school_asc" | "title_asc" | "questions_desc" | "attempts_desc">("updated_desc");
  const [flatSortView, setFlatSortView] = useState<boolean>(false);
  const [includePastTerms, setIncludePastTerms] = useState(false);
  const [lengthFilter, setLengthFilter] = useState<"" | LengthFilter>("");
  // Học sinh xem 12 đề/lần, bấm "Xem thêm" nạp thêm 12 (máy chủ
  // phân trang limit/offset; giáo viên không bị cắt danh sách).
  const [pageLimitState, setPageLimitState] = useState({ key: "", limit: 12 });
  const [chunkIntent, setChunkIntent] = useState<ChunkIntent | null>(null);
  const [readinessExam, setReadinessExam] = useState<ExamSummary | null>(null);
  const filterKey = [province, school, schoolYear, examType, search, includePastTerms, lengthFilter].join("\u0000");
  const pageLimit = pageLimitState.key === filterKey ? pageLimitState.limit : 12;
  const [selectedId, setSelectedId] = useState<number | null>(() => { try { const detail = readHistoryDetail(); return detail?.kind === "library-exam" ? detail.id : null; } catch { return null; } });
  const [showImport, setShowImport] = useState(false);
  const [showReceive, setShowReceive] = useState(false);
  const [libraryViewMode, setLibraryViewMode] = useState<"row" | "grid">(() => {
    try {
      const saved = window.localStorage.getItem("ht-library-view-mode");
      return saved === "grid" ? "grid" : "row";
    } catch {
      return "row";
    }
  });
  const pickLibraryViewMode = (next: "row" | "grid") => {
    setLibraryViewMode(next);
    try { window.localStorage.setItem("ht-library-view-mode", next); } catch { /* ignore */ }
  };
  const [bundleShareItems, setBundleShareItems] = useState<BundleShareItem[] | null>(null);
  const [assignExamId, setAssignExamId] = useState<number | null>(null);
  const incomingShares = useQuery({
    queryKey: ["incoming-direct-shares"],
    queryFn: () => api.listIncomingDirectShares({}),
    enabled: mode === "teacher",
    retry: false,
  });
  const incomingShareCount = incomingShares.data?.shares.length ?? 0;
  // Chọn hàng loạt kiểu Gmail: chọn từng thẻ / tất cả trang hiện tại
  // (gửi ids), hoặc tất cả kết quả khớp bộ lọc (gửi filter lên máy chủ,
  // không giới hạn số lượng). Đổi bộ lọc thì bỏ chọn để số đếm luôn khớp
  // danh sách đang nhìn thấy.
  const [selectedExamIds, setSelectedExamIds] = useState<Set<number>>(new Set());
  const [selectAllFiltered, setSelectAllFiltered] = useState(false);
  const [bulkAction, setBulkAction] = useState<BulkLibraryAction | null>(null);
  const [bulkTargetExamType, setBulkTargetExamType] = useState<string>("TERM:HK1");
  const [bulkTargetGrade, setBulkTargetGrade] = useState<"10" | "11" | "12" | "">("12");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const queryClient = useQueryClient();
  const clearSelection = () => { setSelectedExamIds(new Set()); setSelectAllFiltered(false); setBulkAction(null); setDeleteConfirmText(""); };
  const bulkMutation = useMutation({
    mutationFn: (input: BulkLibraryPayload) => bulkUpdateLibraryExams(input),
    onSuccess: (result, input) => {
      const verb =
        input.action === "approve" ? "Đã duyệt"
          : input.action === "public" ? "Admin đã duyệt 🌐 Công khai"
            : input.action === "request_public" || input.action === "pending_public" ? "Đã đề xuất ⏳ Chờ Admin duyệt"
              : input.action === "private" ? "Đã chuyển sang 🔒 Riêng tư"
                : input.action === "set_exam_type" ? "Đã cập nhật Loại kỳ thi cho"
                  : input.action === "set_grade" ? "Đã cập nhật Khối lớp cho"
                    : input.action === "set_showcase_pin" ? (input.showcasePinned ? "Đã ghim lên Mặt tiền" : "Đã bỏ ghim Mặt tiền")
                      : "Đã xóa";
      const note = input.action === "approve"
        ? "Đề vừa duyệt ở 🔒 Riêng tư — dùng cho lớp mình hoặc gửi Admin duyệt công khai."
        : input.action === "public" ? "Học sinh và khách vãng lai giờ xem & làm được các đề này trên Thư viện chung (đề Nháp bị bỏ qua)."
          : input.action === "request_public" || input.action === "pending_public" ? "Các đề đã gửi sang hàng chờ Admin duyệt lên Thư viện chung (đề Nháp bị bỏ qua)."
            : input.action === "private" ? "Các đề vẫn Hoàn thiện, không hiện trên Thư viện chung nữa."
              : input.action === "set_exam_type" || input.action === "set_grade" || input.action === "set_showcase_pin"
                ? "Bộ đếm Mặt tiền và bộ lọc Thư viện đề đã tự động đồng bộ ngay."
                : "Các câu đã đưa vào ngân hàng đề (nếu có) vẫn còn trong ngân hàng.";
      if (result.changed) toast.success(`${verb} ${result.changed}/${result.total} đề${result.skipped ? `, bỏ qua ${result.skipped} đề` : ""}`, note);
      else toast.info(`Không có đề nào thay đổi (0/${result.total}, bỏ qua ${result.skipped} đề)`, "Đề đã ở đúng trạng thái đích, chưa Hoàn thiện (với Công khai/Riêng tư), hoặc không thuộc quyền quản lý của bạn.");
      clearSelection();
      void queryClient.invalidateQueries({ queryKey: ["exam-library"] });
      void queryClient.invalidateQueries({ queryKey: ["site-content"] });
      void queryClient.invalidateQueries({ queryKey: ["showroom-public-free-exams"] });
    },
    onError: (error) => toast.fromError(error, "Chưa xử lý được các đề đã chọn"),
  });
  const list = useQuery({
    queryKey: ["exam-library", mode, accessCode, sessionToken, province, school, schoolYear, examType, search, includePastTerms, lengthFilter, pageLimit, gradeFilter, sortBy],
    queryFn: () =>
      runActionWithTimeout(
        () =>
          api.listExamLibrary({ ...creds, province: province || undefined, school: school || undefined, schoolYear: schoolYear || undefined, examType: examType || undefined, search: search || undefined, includePastTerms: mode === "teacher" ? true : includePastTerms, currentTerm: currentTermCode(), lengthFilter: lengthFilter || undefined, limit: mode === "student" ? pageLimit : undefined , gradeFilter: gradeFilter || undefined, sortBy }),
        15_000,
        "Tải thư viện đề thi quá 15 giây. Vui lòng bấm Thử lại.",
      ),
    retry: false,
  });
  // Học sinh đã lưu trường: lần đầu thư viện tải xong thì mặc định lọc
  // đúng trường + tỉnh của em (em vẫn đổi bộ lọc tự do sau đó).
  // AUD-37: áp LẠI bộ lọc mỗi khi trường/tỉnh trong hồ sơ đổi (vd vừa
  // lưu trường ở thẻ "Trường của em") — trước đây scopeApplied khóa sau
  // lần đầu nên toast "Thư viện giờ mặc định hiện đề của trường em" không
  // khớp danh sách thực tế. Chỉ áp lại khi khóa phạm vi đổi nên lựa chọn
  // lọc tay của học sinh (vd "Tất cả đề") không bị ghi đè khi refetch.
  const appliedScopeRef = useRef("");
  useEffect(() => {
    if (mode !== "student" || !list.data) return;
    const key = `${list.data.myProvince}\u0000${list.data.mySchool}`;
    if (appliedScopeRef.current === key) return;
    appliedScopeRef.current = key;
    if (list.data.mySchool) { setProvince(list.data.myProvince); setSchool(list.data.mySchool); }
    else if (list.data.myProvince) setProvince(list.data.myProvince);
  }, [list.data, mode]);
  // AUD-40: mở/đóng chi tiết đề qua entry pushState riêng để nút Back đi
  // ngược đúng từng trang và F5 mở lại đúng đề; nút "← Quay lại" trong
  // app vẫn hoạt động như trước (đi Back thay vì setState).
  const openDetail = (id: number) => { setSelectedId(id); pushHistoryDetail({ kind: "library-exam", id }); };
  // Đề khó hơn sức hiện tại: hỏi nhẹ 2 lựa chọn, không khóa cứng.
  const openExam = (exam: ExamSummary) => {
    if (mode === "student" && exam.readinessCheck?.suggestWarmup) { setReadinessExam(exam); return; }
    openDetail(exam.id);
  };
  const openRecommendation = (card: LibraryList["dailyRecommendations"][number]) => {
    if (card.chunkSize) setChunkIntent({ examId: card.examId, size: card.chunkSize, advanced: false, nonce: Date.now() });
    openDetail(card.examId);
  };
  const openAdvancedChunk = (exam: ExamSummary) => {
    setChunkIntent({ examId: exam.id, size: 10, advanced: true, nonce: Date.now() });
    openDetail(exam.id);
  };
  const startWarmup = () => {
    const warmup = list.data?.dailyRecommendations[0];
    setReadinessExam(null);
    if (warmup) { openRecommendation(warmup); return; }
    if (readinessExam) openDetail(readinessExam.id);
  };
  const closeDetail = () => { if (selectedId === null || !closeHistoryDetail({ kind: "library-exam", id: selectedId })) setSelectedId(null); };
  useEffect(() => {
    const onPopState = () => {
      const detail = readHistoryDetail();
      setSelectedId(detail?.kind === "library-exam" ? detail.id : null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Nhóm danh sách đề theo Loại kỳ thi, giữ nguyên thứ tự đề trong từng
  // nhóm (máy chủ đã xếp theo ngày cập nhật). Chỉ nhóm ở thư viện: đề
  // nhập từ đây mang examType; "Đề đã tạo" (sinh từ ma trận) không có
  // trường examType mà đã nhóm sẵn theo dòng dõi gốc/trộn.
  const groupedExams = useMemo(() => {
    const groups: { examType: string; exams: ExamSummary[] }[] = [];
    const byType = new Map<string, ExamSummary[]>();
    for (const exam of list.data?.exams ?? []) {
      if (mode === "teacher" && statusFilter && exam.status !== statusFilter) continue;
      // Hiển thị chỉ tính đề Hoàn thiện: đề Nháp không khớp Công khai
      // lẫn Riêng tư.
      if (mode === "teacher" && visibilityFilter && !(exam.status === "published" && examVisibilityOf(exam) === visibilityFilter)) continue;
      const canonGrp = canonicalExamTypeGroup(exam.title, exam.examType);
      const displayGroupLabel =
        canonGrp !== "unclassified" ? CANONICAL_EXAM_TYPE_LABEL_BY_GROUP[canonGrp] : (exam.examType || "Chưa phân loại");
      let group = byType.get(displayGroupLabel);
      if (!group) { group = []; byType.set(displayGroupLabel, group); groups.push({ examType: displayGroupLabel, exams: group }); }
      group.push(exam);
    }
    return groups;
  }, [list.data, mode, statusFilter, visibilityFilter]);
  const visibleExams = groupedExams.flatMap((group) => group.exams);
  const visibleExamCount = visibleExams.length;
  // W5-7 (R41-047): Ảo hóa danh sách đề giáo viên (FF_VIRTUAL_LIST_V105=1 mặc định),
  // giữ nguyên 100% logic chọn hàng loạt kiểu Gmail (selectedExamIds / selectAllFiltered).
  type VirtualTeacherEntry =
    | { kind: "group-head"; key: string; examType: string; count: number }
    | { kind: "exam-row"; key: string; exam: ExamSummary }
    | { kind: "grid-row"; key: string; exams: ExamSummary[] };
  const [gridColsGuess, setGridColsGuess] = useState(3);
  const teacherVirtualEntries = useMemo<VirtualTeacherEntry[]>(() => {
    if (mode !== "teacher") return [];
    const out: VirtualTeacherEntry[] = [];
    const cols = Math.max(1, gridColsGuess);
    for (const group of groupedExams) {
      out.push({ kind: "group-head", key: `head:${group.examType}`, examType: group.examType, count: group.exams.length });
      if (libraryViewMode === "row") {
        for (const exam of group.exams) {
          out.push({ kind: "exam-row", key: `exam:${exam.id}`, exam });
        }
      } else {
        for (let i = 0; i < group.exams.length; i += cols) {
          const slice = group.exams.slice(i, i + cols);
          out.push({ kind: "grid-row", key: `grid:${group.examType}:${slice[0]?.id ?? i}`, exams: slice });
        }
      }
    }
    return out;
  }, [mode, groupedExams, libraryViewMode, gridColsGuess]);
  const teacherVirtual = useVirtualWindow({
    rowCount: teacherVirtualEntries.length,
    estimateRowHeight: libraryViewMode === "row" ? 88 : 228,
    overscan: 4,
    maxMountedRows: libraryViewMode === "row" ? 30 : 12,
    enabled: mode === "teacher",
  });
  useEffect(() => {
    const w = teacherVirtual.containerWidth;
    const nextCols = w < 640 ? 1 : w < 1020 ? 2 : 3;
    setGridColsGuess((prev) => (prev === nextCols ? prev : nextCols));
  }, [teacherVirtual.containerWidth]);
  const visibleTeacherEntries = teacherVirtualEntries.slice(teacherVirtual.startRow, teacherVirtual.endRow);
  const selectableExams = visibleExams.filter(examSelectable);
  const selectionCount = selectAllFiltered ? visibleExamCount : selectedExamIds.size;
  const allPageSelected = selectableExams.length > 0 && selectableExams.every((exam) => selectedExamIds.has(exam.id));
  const toggleExamSelected = (exam: ExamSummary, checked: boolean) => {
    setBulkAction(null); setDeleteConfirmText("");
    if (selectAllFiltered) {
      // Đang chọn tất cả kết quả lọc mà bỏ tick một thẻ: rút về chọn
      // theo trang hiện tại trừ thẻ đó (như Gmail).
      setSelectAllFiltered(false);
      setSelectedExamIds(new Set(selectableExams.filter((item) => item.id !== exam.id).map((item) => item.id)));
      return;
    }
    setSelectedExamIds((prev) => { const next = new Set(prev); if (checked) next.add(exam.id); else next.delete(exam.id); return next; });
  };
  const currentBulkFilter = (): BulkLibraryFilter => ({
    examType: examType || undefined, province: province || undefined, school: school || undefined,
    schoolYear: schoolYear || undefined, search: search || undefined,
    status: statusFilter || undefined, visibility: visibilityFilter || undefined,
  });
  const runBulk = (
    action: BulkLibraryAction,
    extra?: Pick<BulkLibraryPayload, "targetExamType" | "targetGrade" | "showcasePinned">,
  ) => {
    if (!selectionCount || bulkMutation.isPending) return;
    const base = selectAllFiltered
      ? { action, filter: currentBulkFilter() }
      : { action, ids: [...selectedExamIds] };
    bulkMutation.mutate({ ...base, ...(extra ?? {}) });
  };
  const bulkConfirmText = (action: BulkLibraryAction): string => {
    const scope = selectAllFiltered ? `${selectionCount} đề khớp bộ lọc hiện tại` : `${selectionCount} đề đã chọn`;
    if (action === "approve") return `Duyệt ${scope} thành Hoàn thiện? Đề duyệt xong ở 🔒 Riêng tư. Đề đã Hoàn thiện hoặc không thuộc quyền quản lý sẽ bị bỏ qua.`;
    if (action === "public") return `Admin duyệt ${scope} sang 🌐 Công khai toàn hệ thống? Chỉ đề Hoàn thiện mới công khai được — đề Nháp sẽ bị bỏ qua.`;
    if (action === "request_public" || action === "pending_public") return `Đề xuất ${scope} lên Thư viện chung (⏳ Chờ Admin duyệt)? Chỉ đề Hoàn thiện của thầy/cô mới gửi được.`;
    if (action === "private") return `Chuyển ${scope} sang 🔒 Riêng tư? Các đề vẫn Hoàn thiện dùng riêng cho lớp, không hiện trên Thư viện chung nữa.`;
    return `Xóa hẳn ${scope}? Hành động này không khôi phục được. Đề không thuộc quyền quản lý sẽ bị bỏ qua. Nhập đúng số ${selectionCount} vào ô bên dưới để xác nhận xóa.`;
  };

  if (selectedId !== null) {
    return <ExamLibraryDetail examId={selectedId} mode={mode} accessCode={accessCode} sessionToken={sessionToken} onBack={closeDetail} profileCompleted={profileCompleted} onRequireProfile={onRequireProfile} chunkIntent={chunkIntent} />;
  }
  const data = list.data;
  const facets = data?.facets;
  // Ô lọc Tỉnh luôn liệt kê đủ 34 tỉnh/thành (cộng tỉnh đã có đề nếu là
  // tên lạ) — không phụ thuộc thư viện có đề hay chưa. Ô lọc Trường lấy
  // danh mục trường của tỉnh đã chọn cộng các trường đã có đề; chưa chọn
  // tỉnh thì lấy mọi trường đã có đề trong thư viện.
  const filterProvinces: string[] = [];
  if (data) {
    const seenProvinces = new Set<string>();
    for (const item of [...data.allProvinces, ...(facets?.provinces ?? [])]) {
      if (!seenProvinces.has(item)) { seenProvinces.add(item); filterProvinces.push(item); }
    }
  }
  const filterSchoolOptions = data ? schoolOptionsFor(data, province) : [];
  // Thư viện "trống" khi không còn đề nào mà người xem được thấy — không
  // đo bằng tỉnh: đề V-ACT không gắn tỉnh/trường nên facets.provinces rỗng
  // dù thư viện có đề, làm dòng "Thư viện hiện chưa có đề nào" hiện sai
  // ngay trên đầu đề VACT. Loại kỳ thi + năm học là bắt buộc khi lưu đề
  // nên chỉ cần một danh mục gợi ý còn giá trị là thư viện có đề.
  const libraryEmpty = Boolean(facets) && ((facets?.provinces.length ?? 0) + (facets?.schoolYears.length ?? 0) + (facets?.examTypes.length ?? 0)) === 0;
  const isMySchoolScope = mode === "student" && data?.mySchool && province === data.myProvince && school === data.mySchool;
  const isMyProvinceScope = mode === "student" && data?.myProvince && province === data.myProvince && !school;
  return <section className="exam-library">
    <header className="studio-heading"><div>
      <span>{mode === "teacher" ? "Đề thi thật · trường & tỉnh · qua các năm" : "Đề thi thật của trường em và toàn tỉnh"}</span>
      <h1>Thư viện đề thi</h1>
      {mode === "teacher" ? <p>Đề thi thật theo trường, tỉnh và năm học — từng câu đưa vào ngân hàng bằng một nút bấm.</p> : null}
    </div>
    {/* Nhập đề (phân tích AI) chỉ chủ sở hữu: giáo viên ngoài không có
        nút này — trước đây vẫn mở được form rồi mới lỗi ở bước cuối. Nút
        "Nhận đề chia sẻ" giữ cho mọi giáo viên (nhận đề chia sẻ là tính
        năng đa giáo viên, không cần quyền chủ sở hữu). */}
    {mode === "teacher" ? <>{canImport ? <button type="button" className="primary" aria-expanded={showImport} onClick={() => setShowImport((value) => !value)}>{showImport ? "Đóng mục nhập đề" : "＋ Nhập đề thi mới"}</button> : null}<button type="button" className={incomingShareCount > 0 && !showReceive ? "primary" : "secondary"} aria-expanded={showReceive} onClick={() => setShowReceive((value) => !value)}>{showReceive ? "Đóng mục nhận đề" : incomingShareCount > 0 ? `📬 Nhận đề chia sẻ (${incomingShareCount})` : "Nhận đề chia sẻ"}</button></> : null}
    </header>
    {mode === "teacher" && canImport && showImport && data ? <LibraryImportPanel list={data} codeOnly={codeOnlyImport} onClose={() => setShowImport(false)} onSaved={(id) => { setShowImport(false); openDetail(id); }} /> : null}
    {mode === "teacher" && showReceive ? <ReceiveSharedExamPanel onReceived={(id) => { setShowReceive(false); if (id) openDetail(id); }} /> : null}
    {/* Học sinh: dòng trạng thái mức của em ở đầu thư viện + chip nhắc nhẹ
        hoàn thiện hồ sơ (chỉ hiện khi hồ sơ chưa xong; HS free thì chỉ từ
        lần đăng nhập thứ 2 trở đi — lần đầu không nhắc gì). */}
    {mode === "student" && data?.levelInfo ? <p className="form-note library-level-line" role="status">
      {data.levelInfo.band === "Chưa có dữ liệu"
        ? "Em chưa có thông tin mức độ — hoàn thiện hồ sơ học tập để thư viện gợi ý đề phù hợp hơn."
        : <>Đề phù hợp với em: mức 1–{data.levelInfo.unlockedMaxLevel} · Mức của em: {data.levelInfo.band}{data.levelInfo.leveledUp ? ` · Em đã mở thêm mức ${data.levelInfo.leveledUp.to}, cố lên nhé!` : ""}</>}
    </p> : null}
    {mode === "student" && data && !profileCompleted && onEditProfile && showProfileNudge !== false ? <button type="button" className="text-button library-profile-chip" onClick={() => onEditProfile()}>Hoàn thiện hồ sơ học tập để nhận đề phù hợp hơn →</button> : null}
    {mode === "student" && data ? <StudentSchoolCard list={data} accessCode={accessCode} sessionToken={sessionToken} /> : null}
    {mode === "student" && data?.mySchool ? <div className="status-chips library-scope-chips" role="group" aria-label="Phạm vi xem đề">
      <button type="button" className={isMySchoolScope ? "active" : ""} aria-pressed={Boolean(isMySchoolScope)} onClick={() => { setProvince(data.myProvince); setSchool(data.mySchool); }}>Đề của trường em ({data.mySchool})</button>
      <button type="button" className={isMyProvinceScope ? "active" : ""} aria-pressed={Boolean(isMyProvinceScope)} onClick={() => { setProvince(data.myProvince); setSchool(""); }}>Đề toàn tỉnh {data.myProvince}</button>
      <button type="button" className={!province && !school ? "active" : ""} aria-pressed={!province && !school} onClick={() => { setProvince(""); setSchool(""); }}>Tất cả đề</button>
    </div> : null}
    {mode === "student" && data?.dailyRecommendations?.length && !search ? <section className="daily-recs" aria-label="Gợi ý hôm nay">
      <h2>Gợi ý hôm nay</h2>
      <div className="daily-rec-grid">
        {data.dailyRecommendations.map((card) => <button type="button" className="daily-rec-card" key={card.slot}
          onClick={() => openRecommendation(card)} aria-label={`${card.title}: ${card.examTitle}`}>
          <span className="library-chip strong">{typeof card.title === "string" && (card.title.includes("$") || card.title.includes("\\")) ? <MathText>{card.title}</MathText> : card.title}</span>
          <b>{typeof card.examTitle === "string" && (card.examTitle.includes("$") || card.examTitle.includes("\\")) ? <MathText>{card.examTitle}</MathText> : card.examTitle}</b>
          <small>{card.reason}</small>
          <span className="library-chips">
            <span className="library-chip">{card.chunkSize ? `Chặng ${card.chunkSize} câu` : `${card.questionCount} câu`}</span>
            <span className="library-chip">{card.difficultyLabel} · {card.lengthLabel}</span>
            {card.statusLabel ? <span className="library-chip warn">{card.statusLabel}</span> : null}
          </span>
        </button>)}
      </div>
    </section> : null}
    {readinessExam ? <div className="readiness-backdrop" role="presentation" onClick={() => setReadinessExam(null)}>
      <div className="readiness-dialog" role="dialog" aria-modal="true" aria-label="Ôn nhanh trước khi làm đề"
        onClick={(event) => event.stopPropagation()}>
        <b>Đề này hơi khó đấy</b>
        <p>{readinessExam.readinessCheck.warmupHint}</p>
        <div className="row-actions">
          <button type="button" className="primary" onClick={startWarmup}>Ôn nhanh 5 câu trước</button>
          <button type="button" className="secondary" onClick={() => { const id = readinessExam.id; setReadinessExam(null); openDetail(id); }}>Vào làm ngay</button>
        </div>
      </div>
    </div> : null}
    {mode === "student" ? <div className="status-chips library-scope-chips" role="group" aria-label="Hạng đề và kỳ đã qua">
      {(["", "Ngắn", "Vừa", "Chuẩn", "Đề cương"] as const).map((label) => <button key={label || "all"} type="button"
        className={lengthFilter === label ? "active" : ""} aria-pressed={lengthFilter === label}
        onClick={() => setLengthFilter(label)}>{label ? `${label}${label === "Ngắn" ? " ≤6 câu" : label === "Vừa" ? " 7–12 câu" : label === "Chuẩn" ? " 13–22 câu" : " >22 câu"}` : "Mọi hạng"}</button>)}
      <button type="button" className={includePastTerms ? "active" : ""} aria-pressed={includePastTerms}
        onClick={() => setIncludePastTerms((value) => !value)}>Hiện kỳ đã qua</button>
    </div> : null}
    {mode === "teacher" && data?.isOwner ? (() => {
      const pendingPublicCount = data.exams.filter((ex) => ex.status === "published" && examVisibilityOf(ex) === "pending_public").length;
      const filteringPending = statusFilter === "published" && visibilityFilter === "pending_public";
      return (
        <div className="status-chips library-scope-chips" role="group" aria-label="Lọc nhanh hàng chờ duyệt Công khai của Admin" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className={filteringPending ? "active" : ""}
            aria-pressed={filteringPending}
            onClick={() => {
              clearSelection();
              if (filteringPending) {
                setStatusFilter("");
                setVisibilityFilter("");
              } else {
                setStatusFilter("published");
                setVisibilityFilter("pending_public");
              }
            }}
          >
            ⏳ Chờ duyệt Công khai ({pendingPublicCount})
          </button>
          <CasioOpenButton compact label="Mở máy tính" />
        </div>
      );
    })() : mode === "teacher" ? (
      <div className="row-actions" style={{ marginBottom: 10 }}>
        <CasioOpenButton compact label="Mở máy tính" />
      </div>
    ) : null}
    <div className="status-chips library-scope-chips" role="group" aria-label="Lọc nhanh kỳ thi" style={{ marginBottom: 10 }}>
      {[
        { val: "", label: "Tất cả kỳ thi" },
        { val: "TERM:THPT", label: "🎓 Tốt nghiệp THPT" },
        { val: "TERM:VACT", label: "🧭 ĐGNL V-ACT" },
        { val: "TERM:HSCA", label: "🏛️ ĐGNL H-SCA (ĐHSP)" },
        { val: "TERM:SAT", label: "🌐 Digital SAT" },
        { val: "TERM:GK1", label: "GK1" },
        { val: "TERM:HK1", label: "HK1" },
        { val: "TERM:GK2", label: "GK2" },
        { val: "TERM:HK2", label: "HK2" },
      ].map((chip) => (
        <button
          key={chip.val || "all"}
          type="button"
          className={examType === chip.val ? "active" : ""}
          aria-pressed={examType === chip.val}
          onClick={() => {
            setExamType(examType === chip.val ? "" : chip.val);
            if (chip.val === "TERM:HSCA" || chip.val === "TERM:VACT" || chip.val === "TERM:SAT") {
              setProvince("");
              setSchool("");
            }
            clearSelection();
          }}
        >
          {chip.label}
        </button>
      ))}
    </div>
    <div className="library-filter-head">
      <h2>Tìm đề trong thư viện</h2>
      <span>{mode === "teacher" ? "Lọc theo Tỉnh → Trường → Năm học → Loại kỳ thi, hoặc gõ tên đề / tên trường ở ô cuối." : "Lọc theo Tỉnh → Trường → Năm học → Loại kỳ thi."}</span>
    </div>
    {/* Học sinh: ô tìm kiếm nằm trên cùng, bộ lọc gọn bên dưới. */}
    {mode === "student" ? <div className="library-search-top"><input aria-label="Tìm đề trong thư viện" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm đề thi… gõ tên đề hoặc tên trường" /></div> : null}
    <div className="library-filters" role="group" aria-label="Bộ lọc thư viện đề thi">
      <label className="library-field"><span>Tỉnh / Thành phố</span>
        <select aria-label="Lọc theo tỉnh" value={province} onChange={(e) => { setProvince(e.target.value); setSchool(""); clearSelection(); }}>
          <option value="">Tất cả tỉnh</option><option value="__COMMON__">📦 Kho đề chung (Không gắn tỉnh)</option>
          {filterProvinces.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className="library-field"><span>Trường</span>
        <select aria-label="Lọc theo trường" value={school} onChange={(e) => { setSchool(e.target.value); clearSelection(); }}>
          <option value="">Tất cả trường</option><option value="__COMMON__">📦 Kho đề chung (Không gắn trường)</option>
          {filterSchoolOptions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className="library-field"><span>Năm học</span>
        <select aria-label="Lọc theo năm học" value={schoolYear} onChange={(e) => { setSchoolYear(e.target.value); clearSelection(); }}>
          <option value="">Tất cả năm học</option>
          {(facets?.schoolYears ?? []).map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className="library-field"><span>Loại kỳ thi</span>
        <select aria-label="Lọc theo loại kỳ thi" value={examType} onChange={(e) => { setExamType(e.target.value); clearSelection(); }}>
          <option value="">Tất cả kỳ thi</option>
          {EXAM_TYPE_GROUP_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          {uncoveredExamTypes(facets?.examTypes ?? []).map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      {mode === "teacher" ? <label className="library-field"><span>Trạng thái</span>
        <select aria-label="Lọc theo trạng thái Nháp hay Hoàn thiện" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as "" | "draft" | "published"); clearSelection(); }}>
          <option value="">Tất cả</option>
          <option value="draft">Nháp</option>
          <option value="published">Hoàn thiện</option>
        </select>
      </label> : null}
      {mode === "teacher" ? <label className="library-field"><span>Hiển thị (đề Hoàn thiện)</span>
        <select aria-label="Lọc theo hiển thị, chỉ tính đề Hoàn thiện" value={visibilityFilter} onChange={(e) => { setVisibilityFilter(e.target.value as "" | ExamVisibility); clearSelection(); }}>
          <option value="">Tất cả</option>
          <option value="public">🌐 Công khai</option>
          <option value="pending_public">⏳ Chờ Admin duyệt</option>
          <option value="private">🔒 Riêng tư</option>
        </select>
      </label> : null}
      <label className="library-field"><span>Khối lớp</span><select aria-label="Lọc theo khối lớp" value={gradeFilter} onChange={(ev) => { setGradeFilter(ev.target.value as "" | "10" | "11" | "12" | "common"); clearSelection(); }}><option value="">Tất cả khối</option><option value="10">Toán 10</option><option value="11">Toán 11</option><option value="12">Toán 12</option><option value="common">Đề chung / Tổng hợp</option></select></label>
      <label className="library-field"><span>Sắp xếp theo</span><select aria-label="Sắp xếp danh sách đề thi" value={sortBy} onChange={(ev) => { const v = ev.target.value as typeof sortBy; setSortBy(v); if (v !== "updated_desc") setFlatSortView(true); }}><option value="updated_desc">Mới cập nhật gần nhất</option><option value="created_desc">Mới nhập gần nhất</option><option value="school_year_desc">Năm học: Mới → Cũ</option><option value="school_year_asc">Năm học: Cũ → Mới</option><option value="term_order">Thứ tự kỳ: GK1 → HK1 → GK2 → HK2</option><option value="school_asc">Tên trường (A → Z)</option><option value="title_asc">Tên đề thi (A → Z)</option><option value="questions_desc">Số câu hỏi (Nhiều → Ít)</option><option value="attempts_desc">Lượt làm bài (Nhiều → Ít)</option></select></label>
      {mode === "teacher" ? <label className="library-field grow"><span>Tìm theo tên đề / trường</span>
        <input aria-label="Tìm đề trong thư viện" value={search} onChange={(e) => { setSearch(e.target.value); clearSelection(); }} placeholder="Gõ vài chữ của tên đề hoặc tên trường…" />
      </label> : null}
    </div>
    {!list.isPending && !list.error && libraryEmpty ? <p className="form-note library-empty-hint">Thư viện hiện chưa có đề nào — các ô Tỉnh / Trường ở trên vẫn chọn được bình thường, danh sách đề sẽ hiện ở đây ngay khi có đề đầu tiên{mode === "teacher" ? " được nhập và duyệt" : ""}.</p> : null}
    {list.isPending ? <div className="loading">Đang tải thư viện đề thi…</div>
      : list.error ? (
        <div className="inline-empty" role="alert" style={{ borderColor: "rgba(220,38,38,0.35)" }}>
          <b>Không tải được thư viện đề thi</b>
          <span>{String(list.error)}</span>
          <button type="button" className="secondary" onClick={() => void list.refetch()}>Thử lại</button>
        </div>
      )
      : !data || !data.exams.length || (mode === "teacher" && (statusFilter || visibilityFilter) && !visibleExamCount) ? (libraryEmpty && !statusFilter && !visibilityFilter
        ? <div className="chart-empty"><b>Thư viện chưa có đề nào.</b><span>{mode === "teacher"
          ? canImport
            ? "Bấm “＋ Nhập đề thi mới” ở đầu trang, tải file đề lên — app tách câu tự động. Đề mới là Nháp; duyệt thành Hoàn thiện (Riêng tư), chọn Công khai thì học sinh mới thấy."
            : "Bấm “Nhận đề chia sẻ” ở đầu trang rồi nhập mã 6 ký tự của đề được chia sẻ — đề về thư viện của thầy/cô ngay. Muốn tự nhập đề từ file thì nhờ chủ sở hữu nhập giúp, hoặc soạn đề của riêng thầy/cô ở tab Ma trận."
          : data?.mySchool ? "Trường em chưa có đề nào trong thư viện — chờ giáo viên nhập đề đầu tiên, hoặc xem trước đề của các trường khác khi thư viện có đề." : "Chờ giáo viên nhập đề đầu tiên — khi có đề, quay lại đây và lọc theo tỉnh, trường của em để xem."}</span></div>
        : <div className="chart-empty"><b>Chưa có đề nào khớp bộ lọc.</b><span>{mode === "teacher"
          ? canImport
            ? "Chưa có đề nào ở phạm vi đang lọc — nới bộ lọc ra, hoặc nhập đề mới (app tách câu tự động)."
            : "Chưa có đề nào ở phạm vi đang lọc — nới bộ lọc ra, hoặc bấm “Nhận đề chia sẻ” ở đầu trang để nhận đề bằng mã."
          : data?.mySchool ? "Trường em (hoặc phạm vi đang lọc) chưa có đề nào trong thư viện — thử mở rộng ra toàn tỉnh bằng nút phía trên, hoặc chờ giáo viên nhập thêm đề." : "Không có đề nào khớp phần đã lọc — thử bỏ bớt điều kiện lọc, hoặc chờ giáo viên nhập thêm đề."}</span></div>)
      : mode === "student" ? <>
        {([
          { title: "Đề luyện", exams: data.exams.filter((exam) => exam.group !== "outline") },
          { title: "Đề cương tổng hợp", exams: data.exams.filter((exam) => exam.group === "outline") },
        ] as const).filter((section) => section.exams.length).map((section) => <section key={section.title} aria-label={section.title}>
          <h3 className="library-group-head">{typeof section.title === "string" && (section.title.includes("$") || section.title.includes("\\")) ? <MathText>{section.title}</MathText> : section.title} ({section.exams.length})</h3>
          <div className="library-rows" role="list">
            {section.exams.map((exam: ExamSummary, index: number) => <div className="library-row-wrap" role="listitem" key={exam.id}>
              <div className="library-row">
                <span className="library-row-index">{index + 1}</span>
                <button type="button" className="library-row-main library-row-main-btn" onClick={() => openExam(exam)} aria-label={`Mở đề ${exam.title}`}>
                  <b>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</b><small>{exam.grade ? `Lớp ${exam.grade}` : "Chung"} · {exam.subjects?.length ? exam.subjects.join(", ") : "Môn Toán"} · {exam.questionCount} câu · {exam.examType} · {exam.schoolYear}</small>{exam.lessonSummary ? <small>{exam.lessonSummary}</small> : null}<span className="library-chips"><RankingChips exam={exam} /></span>
                </button>
                <span className="library-row-attempts">{exam.attemptCount ? `Đã làm ${exam.attemptCount} lần` : "Chưa làm"}</span>
                <span className="library-row-score">{exam.bestScore !== null ? `${exam.bestScore}/10` : "—"}</span>
              </div>
              {exam.group === "outline" ? <div className="library-outline-actions">
                <span>{exam.outlineProgress && exam.outlineProgress.attemptedCount > 0
                  ? `Tiến độ chặng: ${exam.outlineProgress.nextChunkIndex}/${exam.outlineProgress.totalChunks} · đã đúng ${exam.outlineProgress.completedCount}/${exam.outlineProgress.totalCount} câu`
                  : "Đề cương dài — em luyện từng chặng 5/10 câu nhé"}</span>
                <button type="button" className="secondary" onClick={() => openAdvancedChunk(exam)}>Thử chặng nâng cao</button>
              </div> : null}
            </div>)}
          </div>
        </section>)}
        {data.hasMore ? <div className="library-load-more">
          <span>Đang hiện {data.exams.length}/{data.totalExams} đề</span>
          <button type="button" className="secondary" disabled={list.isFetching}
            onClick={() => setPageLimitState({ key: filterKey, limit: pageLimit + 12 })}>
            {list.isFetching ? "Đang tải…" : "Xem thêm"}</button>
        </div> : null}
      </>
      : <><div className="bulk-lib-select-row lib-top-controls" role="group" aria-label="Chọn đề để xử lý hàng loạt">
          <div className="lib-select-left">
            <label className="bulk-lib-select-all">
              <input type="checkbox" aria-label="Chọn tất cả đề trên trang hiện tại" checked={allPageSelected || selectAllFiltered}
                ref={(el) => { if (el) el.indeterminate = !selectAllFiltered && selectedExamIds.size > 0 && !allPageSelected; }}
                onChange={(e) => { setBulkAction(null); setDeleteConfirmText(""); if (e.target.checked) { setSelectAllFiltered(false); setSelectedExamIds(new Set(selectableExams.map((exam) => exam.id))); } else clearSelection(); }} />
              <span>Chọn tất cả trang hiện tại ({selectableExams.length} đề)</span>
            </label>
            {selectAllFiltered
              ? <span className="bulk-lib-banner" role="status">Đã chọn tất cả <b>{visibleExamCount} đề</b> khớp bộ lọc hiện tại — thao tác sẽ gửi bộ lọc lên máy chủ, không giới hạn số lượng.</span>
              : allPageSelected
                ? <span className="bulk-lib-banner" role="status">Đã chọn {selectedExamIds.size} đề trên trang này. <button type="button" className="text-button" onClick={() => { setSelectAllFiltered(true); setBulkAction(null); setDeleteConfirmText(""); }}>Chọn tất cả {visibleExamCount} đề khớp bộ lọc</button></span>
                : null}
          </div>
          <button type="button" className="secondary" style={{ padding: "6px 10px", fontSize: "0.8rem" }} onClick={() => setFlatSortView((v) => !v)}>{flatSortView || sortBy !== "updated_desc" ? "📂 Đang xem phẳng theo sắp xếp" : "🗂 Đang nhóm theo loại kỳ thi"}</button><div className="exams-view-toggle" role="group" aria-label="Chế độ hiển thị Thư viện đề thi">
            <button
              type="button"
              className={libraryViewMode === "row" ? "active" : ""}
              aria-pressed={libraryViewMode === "row"}
              onClick={() => pickLibraryViewMode("row")}
            >
              ☰ Hàng ngang
            </button>
            <button
              type="button"
              className={libraryViewMode === "grid" ? "active" : ""}
              aria-pressed={libraryViewMode === "grid"}
              onClick={() => pickLibraryViewMode("grid")}
            >
              ⊞ Ô lưới
            </button>
          </div>
        </div>
        {selectionCount > 0 ? <div className="bulk-lib-toolbar" role="group" aria-label="Thao tác với các đề đã chọn">
          <span className="bulk-lib-count" role="status">Đã chọn {selectionCount} đề{selectAllFiltered ? " (theo bộ lọc)" : ""}</span>
          <button
            type="button"
            className="primary"
            onClick={() => {
              const chosen = selectAllFiltered ? visibleExams : visibleExams.filter((ex) => selectedExamIds.has(ex.id));
              if (chosen.length) {
                setBundleShareItems(chosen.map((ex) => ({ kind: "library" as const, id: ex.id, title: ex.title })));
              }
            }}
          >
            🤝 Chia sẻ cho GV ({selectionCount} đề)
          </button>
          <button type="button" className="secondary" disabled={bulkMutation.isPending} onClick={() => { setBulkAction("approve"); setDeleteConfirmText(""); }}>Duyệt</button>
          {data?.isOwner
            ? <button type="button" className="secondary" disabled={bulkMutation.isPending} onClick={() => { setBulkAction("public"); setDeleteConfirmText(""); }}>🌐 Duyệt Công khai</button>
            : <button type="button" className="secondary" disabled={bulkMutation.isPending} onClick={() => { setBulkAction("request_public"); setDeleteConfirmText(""); }}>📤 Đề xuất Công khai (Chờ Admin duyệt)</button>}
          <button type="button" className="secondary" disabled={bulkMutation.isPending} onClick={() => { setBulkAction("private"); setDeleteConfirmText(""); }}>🔒 Riêng tư</button>
          {data?.isOwner ? (
            <>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <select
                  aria-label="Chọn Loại kỳ thi mới cho các đề đã tick"
                  value={bulkTargetExamType}
                  disabled={bulkMutation.isPending}
                  onChange={(e) => setBulkTargetExamType(e.target.value)}
                  style={{ padding: "6px 8px", borderRadius: 8, fontSize: 12.5, fontWeight: 700 }}
                >
                  {EXAM_TYPE_GROUP_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary"
                  disabled={bulkMutation.isPending || !bulkTargetExamType}
                  onClick={() => runBulk("set_exam_type", { targetExamType: bulkTargetExamType })}
                >
                  🏷️ Đổi nhãn kỳ thi
                </button>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <select
                  aria-label="Chọn Khối lớp mới cho các đề đã tick"
                  value={bulkTargetGrade}
                  disabled={bulkMutation.isPending}
                  onChange={(e) => setBulkTargetGrade(e.target.value as "10" | "11" | "12" | "")}
                  style={{ padding: "6px 8px", borderRadius: 8, fontSize: 12.5, fontWeight: 700 }}
                >
                  <option value="12">Toán 12</option>
                  <option value="11">Toán 11</option>
                  <option value="10">Toán 10</option>
                  <option value="">Đề chung</option>
                </select>
                <button
                  type="button"
                  className="secondary"
                  disabled={bulkMutation.isPending}
                  onClick={() => runBulk("set_grade", { targetGrade: bulkTargetGrade })}
                >
                  🎓 Đổi khối
                </button>
              </span>
              <button
                type="button"
                className="secondary"
                disabled={bulkMutation.isPending}
                onClick={() => runBulk("set_showcase_pin", { showcasePinned: true })}
              >
                📌 Ghim mặt tiền
              </button>
              <button
                type="button"
                className="text-button"
                disabled={bulkMutation.isPending}
                onClick={() => runBulk("set_showcase_pin", { showcasePinned: false })}
              >
                Bỏ ghim
              </button>
            </>
          ) : null}
          <button type="button" className="danger" disabled={bulkMutation.isPending} onClick={() => { setBulkAction("delete"); setDeleteConfirmText(""); }}>Xóa</button>
          <button type="button" className="text-button" disabled={bulkMutation.isPending} onClick={clearSelection}>Bỏ chọn</button>
          {bulkAction ? <div className="bulk-lib-confirm" role="group" aria-label="Xác nhận thao tác hàng loạt">
            <span className="bulk-lib-confirm-text">{bulkConfirmText(bulkAction)}</span>
            {bulkAction === "delete" ? <input className="bulk-lib-delete-input" inputMode="numeric" aria-label={`Nhập số ${selectionCount} để xác nhận xóa`} placeholder={`Nhập ${selectionCount}`} value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value.replace(/[^0-9]/g, ""))} /> : null}
            <button type="button" className={bulkAction === "delete" ? "danger" : "primary"}
              disabled={bulkMutation.isPending || (bulkAction === "delete" && deleteConfirmText !== String(selectionCount))}
              onClick={() => runBulk(bulkAction)}>
              {bulkMutation.isPending ? "Đang xử lý…" : bulkAction === "approve" ? `Duyệt ${selectionCount} đề` : bulkAction === "public" ? `🌐 Duyệt Công khai ${selectionCount} đề` : bulkAction === "request_public" || bulkAction === "pending_public" ? `📤 Đề xuất ${selectionCount} đề` : bulkAction === "private" ? `🔒 Riêng tư ${selectionCount} đề` : `Xóa hẳn ${selectionCount} đề`}
            </button>
            <button type="button" className="secondary" disabled={bulkMutation.isPending} onClick={() => { setBulkAction(null); setDeleteConfirmText(""); }}>Hủy</button>
          </div> : null}
        </div> : null}
      {bundleShareItems ? <BundleShareModal items={bundleShareItems} onClose={() => setBundleShareItems(null)} /> : null}
      <div
        ref={teacherVirtual.containerRef}
        className="library-groups"
        role="list"
        aria-setsize={visibleExamCount}
        data-virtualized={teacherVirtual.virtualized ? "1" : "0"}
      >
        {teacherVirtual.topSpacerPx > 0 ? <div aria-hidden="true" style={{ height: teacherVirtual.topSpacerPx }} /> : null}
        {visibleTeacherEntries.map((entry) => {
          if (entry.kind === "group-head") {
            return (
              <h3 key={entry.key} className="library-group-head" style={{ marginTop: 8 }}>
                {entry.examType} ({entry.count})
              </h3>
            );
          }
          if (entry.kind === "exam-row") {
            const exam = entry.exam;
            const checked = selectAllFiltered || selectedExamIds.has(exam.id);
            const estMinutes = exam.questionCount <= 10 ? 20 : exam.questionCount <= 16 ? 45 : exam.questionCount <= 22 ? 60 : 90;
            const sourceLabel = [exam.school, exam.province].filter(Boolean).join(" · ") || (exam.isFork ? "Bản sao nhận chia sẻ" : "Kho chung");
            const isAssigning = assignExamId === exam.id;
            return (
              <Fragment key={entry.key}>
                <div className={`lib-teacher-row${checked ? " is-selected" : ""}`} role="listitem" data-exam-id={exam.id}>
                  <div className="lib-row-check">
                    {examSelectable(exam) ? (
                      <input
                        type="checkbox"
                        className="bulk-check-input"
                        aria-label={`Chọn đề ${exam.title}`}
                        checked={checked}
                        onChange={(e) => toggleExamSelected(exam, e.target.checked)}
                      />
                    ) : null}
                  </div>
                  <button type="button" className="lib-row-title-col" onClick={() => openDetail(exam.id)} aria-label={`Mở đề ${exam.title}`}>
                    <span className="lib-row-title">{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</span>
                    <span className="lib-row-sub">
                      <span className="library-chip strong">
                        {(exam as { examTypeGroup?: string }).examTypeGroup === "unclassified" || !exam.examType?.trim()
                          ? "Chưa phân loại"
                          : exam.examType}
                      </span>
                      {(exam as { needsTeacherReview?: boolean }).needsTeacherReview ? (
                        <span className="library-chip" style={{ background: "#fef3c7", color: "#92400e", borderColor: "#f59e0b" }}>
                          Cần GV phân loại
                        </span>
                      ) : null}
                      {exam.schoolYear ? <span className="library-chip">{exam.schoolYear}</span> : null}
                      <ExamStatusChip status={exam.status} visibility={examVisibilityOf(exam)} />
                      {exam.isFork ? <span className="library-chip">Bản sao</span> : null}
                      {exam.lessonSummary ? <small>{exam.lessonSummary}</small> : null}
                    </span>
                  </button>
                  <div className="lib-row-meta-col">
                    <b>{exam.grade ? `Khối ${exam.grade}` : "Chung"}</b>
                    <small>{exam.questionCount} câu · ~{estMinutes} phút</small>
                  </div>
                  <div className="lib-row-source-col" title={sourceLabel}>
                    <span>{sourceLabel}</span>
                    <small>{exam.totalAttemptCount ? `${exam.totalAttemptCount} lượt làm` : "Chưa có lượt làm"}</small>
                  </div>
                  <div className="lib-row-actions-col">
                    {data?.isOwner && exam.status === "published" && examVisibilityOf(exam) === "pending_public" ? (
                      <>
                        <button
                          type="button"
                          className="primary exam-btn-sm"
                          disabled={bulkMutation.isPending}
                          onClick={() => bulkMutation.mutate({ action: "public", ids: [exam.id] })}
                        >
                          ✓ Duyệt Công khai
                        </button>
                        <button
                          type="button"
                          className="secondary exam-btn-sm"
                          disabled={bulkMutation.isPending}
                          onClick={() => bulkMutation.mutate({ action: "private", ids: [exam.id] })}
                        >
                          Từ chối (Về Riêng tư)
                        </button>
                      </>
                    ) : null}
                    <button type="button" className="secondary exam-btn-sm" onClick={() => openDetail(exam.id)}>Xem đề</button>
                    <button
                      type="button"
                      className={isAssigning ? "primary exam-btn-sm" : "secondary exam-btn-sm"}
                      aria-expanded={isAssigning}
                      onClick={() => setAssignExamId((cur) => (cur === exam.id ? null : exam.id))}
                    >
                      Giao bài
                    </button>
                    <button
                      type="button"
                      className="secondary exam-btn-sm"
                      onClick={() => setBundleShareItems([{ kind: "library", id: exam.id, title: exam.title }])}
                    >
                      Chia sẻ
                    </button>
                  </div>
                </div>
                {isAssigning ? (
                  <div className="lib-row-inline-panel">
                    <ExamShareLinksPanel source={{ kind: "library", exam: { id: exam.id, title: exam.title, status: exam.status } }} />
                  </div>
                ) : null}
              </Fragment>
            );
          }
          return (
            <div key={entry.key} className="library-grid" style={{ marginBottom: 12 }}>
              {entry.exams.map((exam: ExamSummary) => (
                <div className={`library-card-wrap bulk-lib-card-wrap${examSelectable(exam) && (selectAllFiltered || selectedExamIds.has(exam.id)) ? " bulk-lib-selected" : ""}`} role="listitem" data-exam-id={exam.id} key={exam.id}>
                  {examSelectable(exam) ? <label className="bulk-lib-card-check"><input type="checkbox" aria-label={`Chọn đề ${exam.title}`} checked={selectAllFiltered || selectedExamIds.has(exam.id)} onChange={(e) => toggleExamSelected(exam, e.target.checked)} /></label> : null}
                  <button type="button" className="library-card" onClick={() => openDetail(exam.id)} aria-label={`Mở đề ${exam.title}`}>
                    <span className="library-chips">
                      <span className="library-chip strong">
                        {(exam as { examTypeGroup?: string }).examTypeGroup === "unclassified" || !exam.examType?.trim()
                          ? "Chưa phân loại"
                          : exam.examType}
                      </span>
                      {mode === "teacher" && (exam as { needsTeacherReview?: boolean }).needsTeacherReview ? (
                        <span className="library-chip" style={{ background: "#fef3c7", color: "#92400e", borderColor: "#f59e0b" }}>
                          Cần GV phân loại
                        </span>
                      ) : null}
                      <span className="library-chip">{exam.schoolYear}</span>
                      <RankingChips exam={exam} />
                      {mode === "teacher" ? <ExamStatusChip status={exam.status} visibility={examVisibilityOf(exam)} /> : null}
                      {exam.isFork ? <span className="library-chip">Bản sao</span> : null}
                    </span>
                    <b>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</b>
                    {exam.lessonSummary ? <span className="library-card-meta">{exam.lessonSummary}</span> : null}
                    {exam.school || exam.province ? <span className="library-card-meta">{[exam.school, exam.province].filter(Boolean).join(" · ")}</span> : null}
                    <span className="library-card-meta">{exam.questionCount} câu hỏi · {exam.subjects?.length ? exam.subjects.join(", ") : "Môn Toán"}</span>
                    <span className="library-card-meta">{exam.totalAttemptCount ? `${exam.totalAttemptCount} lượt làm${exam.averageScore !== null ? ` · điểm trung bình ${exam.averageScore.toFixed(2).replace(".", ",")}/10` : ""}` : "Chưa có lượt làm"}</span>
                  </button>
                </div>
              ))}
            </div>
          );
        })}
        {teacherVirtual.bottomSpacerPx > 0 ? <div aria-hidden="true" style={{ height: teacherVirtual.bottomSpacerPx }} /> : null}
      </div></>}
  </section>;
}
