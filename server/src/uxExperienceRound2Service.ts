import { sql } from "drizzle-orm";
import { hasBankAuditCountColumn } from "./policy/approvedBankSql";
import {
  canAccessSolutionVideoRow,
  ensureCommercialShowroomSchema,
  type VideoResolverAccessContext,
} from "./commercialShowroomService";

type SqlRunner = {
  run?: (q: ReturnType<typeof sql>) => unknown;
  all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

function dbRun(db: unknown, query: ReturnType<typeof sql>): void {
  const runner = db as SqlRunner;
  if (typeof runner?.run === "function") {
    runner.run(query);
  }
}

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const runner = db as SqlRunner;
  if (typeof runner?.all === "function") {
    return runner.all<T>(query) ?? [];
  }
  return [];
}

function tableExists(db: unknown, name: string): boolean {
  const rows = dbAll<{ name: string }>(
    db,
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name}`,
  );
  return rows.length > 0;
}

function ensureUxRound2FlagsTable(db: unknown): void {
  dbRun(
    db,
    sql`
      CREATE TABLE IF NOT EXISTS ux_round2_migrations (
        flag_key TEXT PRIMARY KEY,
        applied_at INTEGER NOT NULL
      )
    `,
  );
}

function hasMigrationFlag(db: unknown, key: string): boolean {
  ensureUxRound2FlagsTable(db);
  const rows = dbAll<{ flag_key: string }>(
    db,
    sql`SELECT flag_key FROM ux_round2_migrations WHERE flag_key = ${key} LIMIT 1`,
  );
  return rows.length > 0;
}

function setMigrationFlag(db: unknown, key: string): void {
  ensureUxRound2FlagsTable(db);
  dbRun(
    db,
    sql`INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at) VALUES (${key}, ${Date.now()})`,
  );
}

/**
 * Row 07: Đề trường học do Chủ sở hữu (owner_id = 0) vừa nhập & bấm "Duyệt" trước đây
 * bị kẹt ở status = 'published' nhưng visibility = 'private' khiến học sinh vào mục
 * Ôn tập -> Đề thi trường & tỉnh em thấy 0 đề.
 * Hàm này chạy đúng 1 lần duy nhất để mở Công khai các đề trường đã Duyệt của Owner,
 * sau đó mọi thao tác chuyển sang Riêng tư thủ công của Owner đều được giữ nguyên 100%.
 */
export function promoteOwnerApprovedSchoolExamsPublicOnce(db: unknown): number {
  if (!db || typeof db !== "object") return 0;
  if (!tableExists(db, "library_exams")) return 0;
  const FLAG = "owner_approved_school_exams_public_v1";
  if (hasMigrationFlag(db, FLAG)) return 0;

  const candidates = dbAll<{ id: number }>(
    db,
    sql`
      SELECT id FROM library_exams
      WHERE owner_id = 0
        AND status = 'published'
        AND visibility = 'private'
        AND TRIM(COALESCE(school, '')) != ''
    `,
  );
  if (candidates.length > 0) {
    dbRun(
      db,
      sql`
        UPDATE library_exams
        SET visibility = 'public'
        WHERE owner_id = 0
          AND status = 'published'
          AND visibility = 'private'
          AND TRIM(COALESCE(school, '')) != ''
      `,
    );
  }
  setMigrationFlag(db, FLAG);
  return candidates.length;
}

// ============================================================================
// ROW 13 & ROW 07: CHUẨN HÓA LỌC & SẮP XẾP THƯ VIỆN ĐỀ THI + SUY LUẬN HỌC KỲ
// ============================================================================

export type ExamLibrarySortMode =
  | "updated_desc"
  | "created_desc"
  | "school_year_desc"
  | "school_year_asc"
  | "term_order"
  | "school_asc"
  | "title_asc"
  | "questions_desc"
  | "attempts_desc";

export const COMMON_LIBRARY_SENTINEL = "__COMMON__";

export function stripVietnameseDiacritics(input: string): string {
  return (input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function normalizeProvinceFilterKey(raw: string): string {
  const cleaned = stripVietnameseDiacritics(raw ?? "")
    .toLowerCase()
    .replace(/\b(tinh|thanh pho|tp\.?|tp)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return cleaned;
}

export function normalizeSchoolFilterKey(raw: string): string {
  const cleaned = stripVietnameseDiacritics(raw ?? "")
    .toLowerCase()
    .replace(/\b(truong|trung hoc pho thong|thpt|thcs|lien cap)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return cleaned;
}

export function normalizeSchoolYearKey(raw: string): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const m = text.match(/(20\d{2})\s*[-–—/]\s*(20\d{2})/);
  if (m) return `${m[1]}-${m[2]}`;
  const single = text.match(/\b(20\d{2})\b/);
  if (single) return single[1]!;
  return text.replace(/\s+/g, "");
}

export function schoolYearSortNumber(raw: string): number {
  const norm = normalizeSchoolYearKey(raw);
  const m = norm.match(/^(20\d{2})-(20\d{2})$/);
  if (m) return Number(m[1]) * 10000 + Number(m[2]);
  const s = norm.match(/^(20\d{2})$/);
  if (s) return Number(s[1]) * 10000;
  return 0;
}

export type CanonicalSchoolTerm = "GK1" | "HK1" | "GK2" | "HK2" | "THPT" | "VACT" | "HSCA" | "";

export function inferCanonicalExamTerm(
  title: string,
  examType: string,
  inferredTerm?: string | null,
): CanonicalSchoolTerm {
  const combined = stripVietnameseDiacritics(`${examType ?? ""} ${title ?? ""}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");

  // Đợt 5.1 (B5): H-SCA / ĐGNL chuyên biệt tuyệt đối không bao giờ gán thành VACT
  if (/\b(h sca|hsca)\b/.test(combined) || combined.includes("chuyen biet")) {
    return "HSCA";
  }

  const direct = (inferredTerm ?? "").trim().toUpperCase();
  if (
    direct === "GK1" ||
    direct === "HK1" ||
    direct === "GK2" ||
    direct === "HK2" ||
    direct === "THPT" ||
    direct === "VACT" ||
    direct === "HSCA"
  ) {
    return direct;
  }

  if (/\b(v act|vact|dgnl|danh gia nang luc|tsa)\b/.test(combined)) {
    return "VACT";
  }
  if (
    /\b(gk1|ghk1|giua hoc ki 1|giua hoc ky 1|giua hoc ki i|giua hoc ky i|giua ki 1|giua ky 1|giua ki i|giua ky i|giua hk1|giua hki)\b/.test(
      combined,
    )
  ) {
    return "GK1";
  }
  if (
    /\b(gk2|ghk2|giua hoc ki 2|giua hoc ky 2|giua hoc ki ii|giua hoc ky ii|giua ki 2|giua ky 2|giua ki ii|giua ky ii|giua hk2|giua hkii)\b/.test(
      combined,
    )
  ) {
    return "GK2";
  }
  if (
    /\b(hk1|ck1|chk1|cuoi hoc ki 1|cuoi hoc ky 1|cuoi hoc ki i|cuoi hoc ky i|cuoi ki 1|cuoi ky 1|cuoi ki i|cuoi ky i|hoc ki 1|hoc ky 1|hoc ki i|hoc ky i)\b/.test(
      combined,
    )
  ) {
    return "HK1";
  }
  if (
    /\b(hk2|ck2|chk2|cuoi hoc ki 2|cuoi hoc ky 2|cuoi hoc ki ii|cuoi hoc ky ii|cuoi ki 2|cuoi ky 2|cuoi ki ii|cuoi ky ii|hoc ki 2|hoc ky 2|hoc ki ii|hoc ky ii)\b/.test(
      combined,
    )
  ) {
    return "HK2";
  }
  if (/\b(tot nghiep|tn thpt|thi thu thpt|minh hoa thpt|thpt quoc gia|de thi thu)\b/.test(combined)) {
    return "THPT";
  }
  return "";
}

export type CanonicalExamTypeGroup =
  | Exclude<CanonicalSchoolTerm, "">
  | "SAT"
  | "DRILL"
  | "unclassified";

export const CANONICAL_EXAM_TYPE_LABEL_BY_GROUP: Record<CanonicalExamTypeGroup, string> = {
  GK1: "Giữa học kỳ I",
  HK1: "Cuối học kỳ I",
  GK2: "Giữa học kỳ II",
  HK2: "Cuối học kỳ II",
  THPT: "Thi thử Tốt nghiệp THPT",
  VACT: "Đánh giá năng lực (V-ACT)",
  HSCA: "ĐGNL chuyên biệt (H-SCA)",
  SAT: "Digital SAT",
  DRILL: "Rèn luyện theo bài",
  unclassified: "Chưa phân loại",
};

export function stripSchoolNameNoiseForExamTaxonomy(folded: string): string {
  if (!folded) return "";
  return folded
    .replace(/\b(?:cum\s+)?(?:truong\s+)?(?:thcs\s+(?:va\s+)?)?thpt\s+(?:chuyen\s+)?(?!quoc\s+gia\b)[a-z0-9]+(?:\s+[a-z0-9]+){0,3}/g, " ")
    .replace(/\btruong\s+thpt\b/g, " ")
    .replace(/\btoan\s+(?:10|11|12)\s+thpt\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function foldExamTaxonomyText(raw: string): string {
  return stripVietnameseDiacritics(String(raw ?? ""))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function detectStrictGroupFromExamTypeField(foldedType: string): CanonicalExamTypeGroup {
  if (!foldedType) return "unclassified";
  if (/\b(h sca|hsca)\b/.test(foldedType) || foldedType.includes("chuyen biet")) return "HSCA";
  if (/\b(digital sat|sat math)\b/.test(foldedType) || /^sat\b|\bsat$/.test(foldedType)) return "SAT";
  if (foldedType.includes("ren luyen") || foldedType === "drill") return "DRILL";
  if (
    /\b(gk2|ghk2|midterm 2|giua hk2|giua ki 2|giua ky 2|giua ki ii|giua ky ii|giua hoc ky ii|giua hoc ki ii|giua hoc ky 2|giua hoc ki 2)\b/.test(
      foldedType,
    )
  ) {
    return "GK2";
  }
  if (
    /\b(gk1|ghk1|midterm 1|giua hk1|giua ki 1|giua ky 1|giua ki i|giua ky i|giua hoc ky i|giua hoc ki i|giua hoc ky 1|giua hoc ki 1)\b/.test(
      foldedType,
    )
  ) {
    return "GK1";
  }
  if (
    /\b(hk2|ck2|final 2|cuoi hk2|cuoi ki 2|cuoi ky 2|cuoi ki ii|cuoi ky ii|cuoi hoc ky ii|cuoi hoc ki ii|cuoi hoc ky 2|cuoi hoc ki 2)\b/.test(
      foldedType,
    ) ||
    /\b(kiem tra|de thi|thi)\s+hoc\s+k[yi]\s+(2|ii)\b/.test(foldedType) ||
    /^hoc\s+k[yi]\s+(2|ii)$/.test(foldedType)
  ) {
    return "HK2";
  }
  if (
    /\b(hk1|ck1|final 1|cuoi hk1|cuoi ki 1|cuoi ky 1|cuoi ki i|cuoi ky i|cuoi hoc ky i|cuoi hoc ki i|cuoi hoc ky 1|cuoi hoc ki 1)\b/.test(
      foldedType,
    ) ||
    /\b(kiem tra|de thi|thi)\s+hoc\s+k[yi]\s+(1|i)\b/.test(foldedType) ||
    /^hoc\s+k[yi]\s+(1|i)$/.test(foldedType)
  ) {
    return "HK1";
  }
  if (/\b(v act|vact|dgnl)\b/.test(foldedType) || foldedType.includes("danh gia nang luc")) return "VACT";
  if (
    foldedType.includes("tot nghiep") ||
    /\b(thi thu thpt|thi thu tn|tn thpt|thpt quoc gia|kscl)\b/.test(foldedType) ||
    foldedType === "thpt"
  ) {
    return "THPT";
  }
  return "unclassified";
}

/**
 * Kiểm tra giá trị cột exam_type có thuộc nhóm kiểm tra thường xuyên / Giữa kỳ / Học kỳ hay không
 * (dùng cho validator server chặn gắn đề HK/GK vào gói Tốt nghiệp THPT).
 */
export function isSemesterOrRegularExamType(examType: string): boolean {
  const raw = String(examType ?? "").trim().toLowerCase();
  if (!raw) return false;
  if (/^(midterm|final|gk|hk|regular)[_\-\s0-9]*/i.test(raw)) return true;
  const grp = canonicalExamTypeGroup("", examType);
  return grp === "GK1" || grp === "HK1" || grp === "GK2" || grp === "HK2";
}

/**
 * Helper dành RIÊNG cho công cụ đối soát/làm sạch dữ liệu cũ offline (w2DataAndCatalog / dot5DataHygiene)
 * khi cần gợi ý sửa cột exam_type trống từ tiêu đề cũ — TUYỆT ĐỐI không dùng trong runtime canonicalExamTypeGroup.
 */
export function inferLegacyExamGroupFromTitleForRemediation(
  title: string,
  examType: string,
  inferredTerm?: string | null,
): CanonicalExamTypeGroup {
  const fromType = canonicalExamTypeGroup("", examType);
  if (fromType !== "unclassified") return fromType;
  const titleFolded = foldExamTaxonomyText(title);
  if (titleFolded) {
    const strippedTitle = stripSchoolNameNoiseForExamTaxonomy(titleFolded);
    const fromTitle = detectStrictGroupFromExamTypeField(strippedTitle);
    if (fromTitle !== "unclassified") return fromTitle;
  }
  const term = inferCanonicalExamTerm("", "", inferredTerm);
  return term || "unclassified";
}

/**
 * Taxonomy chuẩn cho bộ lọc Loại kỳ thi (Đợt 5.2 - B5):
 * CHỈ phân loại dựa trên cột `exam_type`. GỠ BỎ toàn bộ nhánh đoán loại đề từ tiêu đề,
 * tên trường, chữ "THPT", "DĐGVT", hay "CK1/HK1/GK1" trong title.
 * Nếu `exam_type` rỗng hoặc không thuộc danh mục chuẩn -> trả về `"unclassified"`.
 */
export function canonicalExamTypeGroup(
  _title: string,
  examType: string,
  _inferredTerm?: string | null,
): CanonicalExamTypeGroup {
  const rawType = String(examType ?? "").trim();
  if (!rawType) return "unclassified";
  if (rawType.startsWith("TERM:")) {
    const code = rawType.slice(5).trim().toUpperCase();
    if (code === "UNCLASSIFIED") return "unclassified";
    if (["GK1", "HK1", "GK2", "HK2", "THPT", "VACT", "HSCA", "SAT", "DRILL"].includes(code)) {
      return code as CanonicalExamTypeGroup;
    }
    return "unclassified";
  }
  return detectStrictGroupFromExamTypeField(foldExamTaxonomyText(rawType));
}

export function termOrderRank(term: CanonicalSchoolTerm): number {
  switch (term) {
    case "GK1":
      return 1;
    case "HK1":
      return 2;
    case "GK2":
      return 3;
    case "HK2":
      return 4;
    case "THPT":
      return 5;
    case "VACT":
      return 6;
    case "HSCA":
      return 7;
    default:
      return 99;
  }
}

export function matchesStrictLibraryFilter(params: {
  rowProvince: string;
  rowSchool: string;
  rowSchoolYear: string;
  rowExamType: string;
  rowTitle: string;
  rowGrade: string | null;
  inferredTerm?: string | null;
  filterProvince?: string;
  filterSchool?: string;
  filterSchoolYear?: string;
  filterExamType?: string;
  filterGrade?: string;
}): boolean {
  const fProv = (params.filterProvince ?? "").trim();
  if (fProv) {
    const rProvTrim = (params.rowProvince ?? "").trim();
    if (fProv === COMMON_LIBRARY_SENTINEL) {
      if (rProvTrim !== "") return false;
    } else {
      if (!rProvTrim) return false;
      const a = normalizeProvinceFilterKey(fProv);
      const b = normalizeProvinceFilterKey(rProvTrim);
      if (!a || !b || a !== b) return false;
    }
  }

  const fSchool = (params.filterSchool ?? "").trim();
  if (fSchool) {
    const rSchoolTrim = (params.rowSchool ?? "").trim();
    if (fSchool === COMMON_LIBRARY_SENTINEL) {
      if (rSchoolTrim !== "") return false;
    } else {
      if (!rSchoolTrim) return false;
      const a = normalizeSchoolFilterKey(fSchool);
      const b = normalizeSchoolFilterKey(rSchoolTrim);
      if (!a || !b || (a !== b && !b.includes(a) && !a.includes(b))) return false;
    }
  }

  const fYear = (params.filterSchoolYear ?? "").trim();
  if (fYear) {
    const rYearTrim = (params.rowSchoolYear ?? "").trim();
    if (!rYearTrim) return false;
    if (normalizeSchoolYearKey(fYear) !== normalizeSchoolYearKey(rYearTrim)) return false;
  }

  const fType = (params.filterExamType ?? "").trim();
  if (fType) {
    if (fType.startsWith("TERM:")) {
      const code = fType.slice(5).trim().toUpperCase();
      const wantedGroup: CanonicalExamTypeGroup =
        code === "UNCLASSIFIED" ? "unclassified" : (code as CanonicalExamTypeGroup);
      const rowGroup = canonicalExamTypeGroup(params.rowTitle, params.rowExamType, params.inferredTerm);
      if (rowGroup !== wantedGroup) return false;
    } else {
      const exactMatch = (params.rowExamType ?? "").trim() === fType;
      if (!exactMatch) {
        const wantedGroup = canonicalExamTypeGroup("", fType);
        const rowGroup = canonicalExamTypeGroup(params.rowTitle, params.rowExamType, params.inferredTerm);
        if (wantedGroup === "unclassified" || wantedGroup !== rowGroup) return false;
      }
    }
  }

  const fGrade = (params.filterGrade ?? "").trim();
  if (fGrade) {
    if (fGrade === "common") {
      if (params.rowGrade !== null && params.rowGrade !== "") return false;
    } else if (fGrade === "10" || fGrade === "11" || fGrade === "12") {
      if (params.rowGrade !== fGrade) return false;
    }
  }

  return true;
}

export interface SortableLibraryExamItem {
  id: number;
  title: string;
  examType: string;
  school: string;
  province: string;
  schoolYear: string;
  createdAt: string;
  updatedAt: string;
  questionCount: number;
  totalAttemptCount: number;
}

export function sortLibraryExamsForTeacher<T extends SortableLibraryExamItem>(
  items: T[],
  sortBy: ExamLibrarySortMode | undefined,
): T[] {
  const mode: ExamLibrarySortMode = sortBy ?? "updated_desc";
  const cloned = [...items];
  cloned.sort((a, b) => {
    switch (mode) {
      case "created_desc":
        return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id;
      case "school_year_desc":
        return (
          schoolYearSortNumber(b.schoolYear) - schoolYearSortNumber(a.schoolYear) ||
          termOrderRank(inferCanonicalExamTerm(a.title, a.examType)) -
            termOrderRank(inferCanonicalExamTerm(b.title, b.examType)) ||
          a.school.localeCompare(b.school, "vi") ||
          b.id - a.id
        );
      case "school_year_asc":
        return (
          (schoolYearSortNumber(a.schoolYear) || 99999999) -
            (schoolYearSortNumber(b.schoolYear) || 99999999) ||
          b.id - a.id
        );
      case "term_order": {
        const ta = termOrderRank(inferCanonicalExamTerm(a.title, a.examType));
        const tb = termOrderRank(inferCanonicalExamTerm(b.title, b.examType));
        return (
          ta - tb ||
          schoolYearSortNumber(b.schoolYear) - schoolYearSortNumber(a.schoolYear) ||
          a.title.localeCompare(b.title, "vi", { numeric: true })
        );
      }
      case "school_asc": {
        const sa = a.school.trim();
        const sb = b.school.trim();
        if (Boolean(sa) !== Boolean(sb)) return sa ? -1 : 1;
        return (
          sa.localeCompare(sb, "vi", { numeric: true }) ||
          schoolYearSortNumber(b.schoolYear) - schoolYearSortNumber(a.schoolYear) ||
          a.title.localeCompare(b.title, "vi", { numeric: true })
        );
      }
      case "title_asc":
        return a.title.localeCompare(b.title, "vi", { numeric: true }) || b.id - a.id;
      case "questions_desc":
        return b.questionCount - a.questionCount || b.id - a.id;
      case "attempts_desc":
        return b.totalAttemptCount - a.totalAttemptCount || b.questionCount - a.questionCount || b.id - a.id;
      case "updated_desc":
      default:
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id - a.id;
    }
  });
  return cloned;
}

// ============================================================================
// ROW 06: GỢI Ý HỎI LIỀN CÁ NHÂN HÓA (KHỐI LỚP + TRƯỚC BÀI HỌC 1 TUẦN + CỦNG CỐ)
// & 4 CHẾ ĐỘ PROMPT ĐỊNH HƯỚNG CHO MODEL MIỄN PHÍ
// ============================================================================

export type QuickAskTaskMode = "concept" | "step_by_step" | "hard_trap" | "check_one_question";

export interface QuickAskStarterCard {
  tag: string;
  label: string;
  prompt: string;
  mode: QuickAskTaskMode;
}

interface CurriculumUnit {
  startWeek: number;
  endWeek: number;
  chapterTitle: string;
  lessonTitle: string;
  conceptPrompt: string;
  exercisePrompt: string;
}

const KNTT_CURRICULUM_BY_GRADE: Record<"10" | "11" | "12", CurriculumUnit[]> = {
  "10": [
    {
      startWeek: 1,
      endWeek: 6,
      chapterTitle: "Mệnh đề, Tập hợp & Bất phương trình bậc nhất hai ẩn",
      lessonTitle: "Hệ bất phương trình bậc nhất hai ẩn và bài toán tối ưu",
      conceptPrompt: "Giải thích gọn giúp em cách biểu diễn miền nghiệm của bất phương trình bậc nhất hai ẩn $2x + y \\le 4$ trên mặt phẳng tọa độ.",
      exercisePrompt: "Hướng dẫn từng bước bài toán tìm giá trị lớn nhất của $F(x;y) = 3x + 2y$ trên miền đa giác nghiệm.",
    },
    {
      startWeek: 7,
      endWeek: 13,
      chapterTitle: "Hệ thức lượng trong tam giác & Vectơ",
      lessonTitle: "Định lí Côsin, Định lí Sin và tích vô hướng của hai vectơ",
      conceptPrompt: "Khi nào nên dùng định lí Côsin, khi nào nên dùng định lí Sin để giải tam giác Lớp 10 nhanh nhất?",
      exercisePrompt: "Cho tam giác $ABC$ có $AB = 5, AC = 8, \\widehat{A} = 60^\\circ$. Giải từng bước tính cạnh $BC$ và bán kính đường tròn ngoại tiếp $R$.",
    },
    {
      startWeek: 14,
      endWeek: 19,
      chapterTitle: "Thống kê & Hàm số bậc hai (Đón đầu Học kỳ II)",
      lessonTitle: "Hàm số bậc hai, đồ thị Parabol và dấu của tam thức bậc hai",
      conceptPrompt: "Giảng dễ hiểu giúp em cách đọc đỉnh $I\\left(-\\frac{b}{2a}; -\\frac{\\Delta}{4a}\\right)$ và khoảng đồng biến, nghịch biến của hàm số bậc hai Lớp 10.",
      exercisePrompt: "Tìm tham số $m$ để tam thức bậc hai $f(x) = x^2 - 2(m-1)x + m + 5 > 0$ với mọi $x \\in \\mathbb{R}$.",
    },
    {
      startWeek: 20,
      endWeek: 27,
      chapterTitle: "Phương pháp tọa độ trong mặt phẳng Oxy",
      lessonTitle: "Phương trình đường thẳng, đường tròn và ba đường cônic",
      conceptPrompt: "Phân biệt giúp em vectơ chỉ phương và vectơ pháp tuyến khi viết phương trình đường thẳng trong mặt phẳng $Oxy$.",
      exercisePrompt: "Viết phương trình đường tròn đi qua hai điểm $A(1;2), B(3;4)$ và có tâm nằm trên đường thẳng $x - y + 1 = 0$.",
    },
    {
      startWeek: 28,
      endWeek: 40,
      chapterTitle: "Đại số tổ hợp & Xác suất cổ điển",
      lessonTitle: "Hoán vị, Chỉnh hợp, Tổ hợp và Nhị thức Newton",
      conceptPrompt: "Làm sao phân biệt nhanh bài toán dùng Chỉnh hợp $A_n^k$ với Tổ hợp $C_n^k$ để không bị nhầm khi làm trắc nghiệm?",
      exercisePrompt: "Tìm hệ số của $x^3$ trong khai triển nhị thức Newton $(2x - 3)^5$ và giải thích từng bước.",
    },
  ],
  "11": [
    {
      startWeek: 1,
      endWeek: 6,
      chapterTitle: "Hàm số lượng giác & Phương trình lượng giác",
      lessonTitle: "Phương trình lượng giác cơ bản và điều kiện có nghiệm",
      conceptPrompt: "Tóm tắt giúp em công thức nghiệm của $\\sin x = \\sin \\alpha$ và $\\cos x = \\cos \\alpha$ kèm mẹo nhớ trên đường tròn lượng giác.",
      exercisePrompt: "Giải chi tiết phương trình $2\\sin\\left(2x - \\frac{\\pi}{6}\\right) - 1 = 0$ và đếm số nghiệm trên đoạn $[0; 2\\pi]$.",
    },
    {
      startWeek: 7,
      endWeek: 12,
      chapterTitle: "Dãy số, Cấp số cộng & Cấp số nhân",
      lessonTitle: "Số hạng tổng quát và tổng n số hạng đầu của CSC, CSN",
      conceptPrompt: "Phân biệt gọn công thức số hạng tổng quát và tổng $n$ số hạng đầu giữa Cấp số cộng và Cấp số nhân Toán 11.",
      exercisePrompt: "Tìm công sai $d$ và số hạng đầu $u_1$ của cấp số cộng biết $u_2 + u_5 = 14$ và $S_6 = 39$.",
    },
    {
      startWeek: 13,
      endWeek: 17,
      chapterTitle: "Giới hạn, Hàm số liên tục & Quan hệ song song",
      lessonTitle: "Giới hạn hàm số dạng vô định 0/0 và tính liên tục tại một điểm",
      conceptPrompt: "Hướng dẫn em cách khử dạng vô định $\\frac{0}{0}$ có chứa căn thức khi tính giới hạn hàm số Lớp 11.",
      exercisePrompt: "Tìm tham số $m$ để hàm số $f(x) = \\frac{\\sqrt{x+3}-2}{x-1}$ khi $x > 1$ và $f(x) = mx + 1$ khi $x \\le 1$ liên tục tại $x = 1$.",
    },
    {
      startWeek: 18,
      endWeek: 24,
      chapterTitle: "Hàm số mũ và Hàm số lôgarit (Đón trước bài trên lớp 1 tuần)",
      lessonTitle: "Phép tính lũy thừa, lôgarit và phương trình mũ – lôgarit",
      conceptPrompt: "Giải thích trước giúp em các quy tắc biến đổi $\\log_a(MN)$, $\\log_a\\left(\\frac{M}{N}\\right)$ và công thức đổi cơ số lôgarit Toán 11.",
      exercisePrompt: "Giải từng bước bất phương trình $\\log_{0,5}(2x - 1) > -2$ và chỉ rõ chỗ dễ quên điều kiện xác định.",
    },
    {
      startWeek: 25,
      endWeek: 40,
      chapterTitle: "Quan hệ vuông góc trong không gian & Đạo hàm",
      lessonTitle: "Khoảng cách trong không gian, quy tắc tính đạo hàm và tiếp tuyến",
      conceptPrompt: "Cách dựng hình chiếu vuông góc để tính khoảng cách từ chân đường cao đến mặt bên của hình chóp Toán 11.",
      exercisePrompt: "Viết phương trình tiếp tuyến của đồ thị hàm số $y = x^3 - 2x + 1$ tại điểm có hoành độ $x_0 = 2$.",
    },
  ],
  "12": [
    {
      startWeek: 1,
      endWeek: 8,
      chapterTitle: "Ứng dụng đạo hàm để khảo sát hàm số",
      lessonTitle: "Tính đơn điệu, cực trị, GTLN – GTNN và tiệm cận của đồ thị",
      conceptPrompt: "Tóm tắt quy trình tìm tiệm cận đứng và tiệm cận xiên của hàm phân thức bậc hai trên bậc nhất Toán 12.",
      exercisePrompt: "Tìm $m$ để hàm số $y = \\frac{1}{3}x^3 - mx^2 + (2m-1)x + 2$ đồng biến trên khoảng $(2; +\\infty)$.",
    },
    {
      startWeek: 9,
      endWeek: 15,
      chapterTitle: "Vectơ trong không gian Oxyz & Thống kê ghép nhóm",
      lessonTitle: "Tọa độ vectơ, tích có hướng và độ lệch chuẩn mẫu số liệu ghép nhóm",
      conceptPrompt: "Ý nghĩa của độ lệch chuẩn và khoảng tứ phân vị khi so sánh độ phân tán của hai mẫu số liệu ghép nhóm Lớp 12.",
      exercisePrompt: "Trong không gian $Oxyz$, cho $A(1;2;0), B(3;0;-2), C(2;1;3)$. Tìm tọa độ điểm $D$ để $ABCD$ là hình bình hành.",
    },
    {
      startWeek: 16,
      endWeek: 23,
      chapterTitle: "Nguyên hàm và Tích phân (Đón trước bài Học kỳ II 1 tuần)",
      lessonTitle: "Nguyên hàm cơ bản, tích phân và ứng dụng tính diện tích, thể tích",
      conceptPrompt: "Giải thích dễ hiểu mối liên hệ giữa Đạo hàm và Nguyên hàm, kèm bảng nguyên hàm cơ bản cần nhớ để học tuần tới.",
      exercisePrompt: "Biết $F(x)$ là một nguyên hàm của $f(x) = 2x + e^x$ thỏa mãn $F(0) = 3$. Tính giá trị $F(1)$ từng bước.",
    },
    {
      startWeek: 24,
      endWeek: 30,
      chapterTitle: "Phương trình mặt phẳng, đường thẳng, mặt cầu Oxyz",
      lessonTitle: "Góc, khoảng cách và mặt cầu trong không gian Oxyz",
      conceptPrompt: "Cách lập phương trình mặt phẳng đi qua 3 điểm bằng tích có hướng trong không gian $Oxyz$ không bị nhầm dấu.",
      exercisePrompt: "Viết phương trình mặt cầu tâm $I(2;-1;3)$ và tiếp xúc với mặt phẳng $(P): 2x - 2y + z - 3 = 0$.",
    },
    {
      startWeek: 31,
      endWeek: 40,
      chapterTitle: "Xác suất có điều kiện & Công thức Bayes",
      lessonTitle: "Sơ đồ hình cây, xác suất toàn phần và công thức Bayes thực tế",
      conceptPrompt: "Hướng dẫn em vẽ sơ đồ hình cây để không bị nhầm giữa xác suất toàn phần và công thức Bayes trong đề cấu trúc mới.",
      exercisePrompt: "Giải mẫu một bài toán xét nghiệm y tế áp dụng công thức Bayes từng bước thật rõ ràng.",
    },
  ],
};

/**
 * Tính tuần học hiện tại của năm học Việt Nam (khai giảng 05/09 = Tuần 1),
 * cộng thêm +1 tuần để gợi ý đón đầu bài học sắp tới trên lớp.
 */
export function computeSchoolWeekPlusOne(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1; // 1..12
  const schoolStartYear = month >= 8 ? year : year - 1;
  const sept5Utc = Date.UTC(schoolStartYear, 8, 5); // Sept 5
  if (nowMs < sept5Utc) {
    return 1; // Tháng 8 hè chuẩn bị vào Tuần 1 năm học mới
  }
  const elapsedWeeks = Math.floor((nowMs - sept5Utc) / (7 * 86_400_000)) + 1;
  return Math.max(1, Math.min(40, elapsedWeeks + 1)); // +1 tuần đón trước bài học
}

export function normalizeStudentGradeCode(rawGrade: string | null | undefined): "10" | "11" | "12" {
  const m = (rawGrade ?? "").match(/\b(10|11|12)\b/);
  if (m?.[1] === "10" || m?.[1] === "11" || m?.[1] === "12") return m[1];
  return "12";
}

export function computePersonalizedQuickAskStarters(params: {
  studentGrade: string | null | undefined;
  nowMs?: number;
  weakTopics?: string[];
}): {
  grade: "10" | "11" | "12";
  targetSchoolWeek: number;
  upcomingLessonHint: string;
  starters: QuickAskStarterCard[];
} {
  const grade = normalizeStudentGradeCode(params.studentGrade);
  const targetSchoolWeek = computeSchoolWeekPlusOne(params.nowMs ?? Date.now());
  const units = KNTT_CURRICULUM_BY_GRADE[grade];
  const matchedUnit =
    units.find((u) => targetSchoolWeek >= u.startWeek && targetSchoolWeek <= u.endWeek) ??
    units[units.length - 1]!;

  const starters: QuickAskStarterCard[] = [
    {
      tag: `Đón trước bài Tuần ${targetSchoolWeek} · Toán ${grade}`,
      label: matchedUnit.lessonTitle,
      prompt: matchedUnit.conceptPrompt,
      mode: "concept",
    },
    {
      tag: `Bài tập trọng tâm Toán ${grade}`,
      label: matchedUnit.chapterTitle,
      prompt: matchedUnit.exercisePrompt,
      mode: "step_by_step",
    },
  ];

  const cleanTopic = (params.weakTopics ?? [])
    .map((t) => (t ?? "").trim())
    .find((t) => t.length >= 3 && !/lớp\s*(10|11|12)/i.test(t) || (t.includes(grade) && t.length >= 4));

  if (cleanTopic) {
    starters.unshift({
      tag: `Củng cố chủ đề đang luyện · Toán ${grade}`,
      label: cleanTopic,
      prompt: `Em đang cần củng cố phần "${cleanTopic}" (Toán ${grade}). Thầy tóm tắt lại công thức cốt lõi và cho em 1 ví dụ giải từng bước dễ hiểu nhất nhé!`,
      mode: "concept",
    });
  } else {
    starters.push({
      tag: `Dò nháp 1 câu vừa làm · Toán ${grade}`,
      label: "Kiểm tra bước biến đổi & đáp án nháp của em",
      prompt: `Em vừa tự giải nháp 1 câu thuộc phần ${matchedUnit.lessonTitle} (Toán ${grade}). Nhờ Gia sư đọc lại đề, tự giải độc lập rồi dò xem bước nháp của em đúng hay trượt ở dòng nào nhé!`,
      mode: "check_one_question",
    });
  }

  return {
    grade,
    targetSchoolWeek,
    upcomingLessonHint: `Toán ${grade} · Chuẩn bị trước Tuần ${targetSchoolWeek}: ${matchedUnit.lessonTitle}`,
    starters: starters.slice(0, 3),
  };
}

export function extractStudentReinforcementTopics(db: unknown, studentId: number, grade: "10" | "11" | "12"): string[] {
  if (!db || typeof db !== "object" || studentId <= 0) return [];
  const topics: string[] = [];

  if (tableExists(db, "exam_scores")) {
    const scoreWeak = dbAll<{ weak_topic: string }>(
      db,
      sql`
        SELECT weak_topic FROM exam_scores
        WHERE student_id = ${studentId} AND TRIM(COALESCE(weak_topic, '')) != ''
        ORDER BY id DESC LIMIT 3
      `,
    );
    for (const r of scoreWeak) {
      if (r.weak_topic?.trim()) topics.push(r.weak_topic.trim());
    }
  }

  if (tableExists(db, "quiz_attempt_answers") && tableExists(db, "quiz_attempts")) {
    const quizWeak = dbAll<{ topic: string; wrong_cnt: number }>(
      db,
      sql`
        SELECT qaa.topic AS topic, COUNT(*) AS wrong_cnt
        FROM quiz_attempt_answers qaa
        INNER JOIN quiz_attempts qa ON qa.id = qaa.attempt_id
        WHERE qa.student_id = ${studentId}
          AND qaa.correct = 0
          AND TRIM(COALESCE(qaa.topic, '')) != ''
        GROUP BY qaa.topic
        ORDER BY wrong_cnt DESC
        LIMIT 3
      `,
    );
    for (const r of quizWeak) {
      if (r.topic?.trim() && !topics.includes(r.topic.trim())) {
        topics.push(r.topic.trim());
      }
    }
  }

  return topics.filter((t) => {
    const otherGrades = (["10", "11", "12"] as const).filter((g) => g !== grade);
    return !otherGrades.some((og) => new RegExp(`\\b(toán|lớp|k)\\s*${og}\\b`, "i").test(t));
  });
}

/**
 * Row 06: Bọc khuôn Prompt sư phạm định hướng chặt cho mô hình AI cấp thấp/miễn phí.
 * Tránh lan man, ép tự kiểm tra điều kiện xác định và chống chấm bừa khi học sinh dò nháp 1 câu.
 */
export function augmentQuickAskPromptWithMode(params: {
  basePrompt: string;
  askMode?: QuickAskTaskMode;
  studentGrade: string | null | undefined;
  hasImage: boolean;
}): string {
  const grade = normalizeStudentGradeCode(params.studentGrade);
  const mode: QuickAskTaskMode = params.askMode ?? "step_by_step";

  const gradeFirewallLine =
    grade === "10"
      ? "RÀO CHẮN CHƯƠNG TRÌNH: Học sinh đang học LỚP 10 (SGK Kết nối tri thức). Chỉ dùng kiến thức Toán 10 trở xuống; TUYỆT ĐỐI KHÔNG dùng đạo hàm, tích phân, lôgarit hay tọa độ không gian Oxyz."
      : grade === "11"
        ? "RÀO CHẮN CHƯƠNG TRÌNH: Học sinh đang học LỚP 11 (SGK Kết nối tri thức). Chỉ dùng kiến thức Toán 10–11; TUYỆT ĐỐI KHÔNG dùng tích phân hay khảo sát hàm bậc ba kiểu Lớp 12 nếu đề không yêu cầu."
        : "RÀO CHẮN CHƯƠNG TRÌNH: Học sinh đang học LỚP 12 (SGK Kết nối tri thức & ôn thi Tốt nghiệp / ĐGNL). Trình bày chuẩn xác, súc tích, không dùng ký hiệu tổng chữ Hy Lạp in hoa.";

  let modeDirective = "";
  if (mode === "concept") {
    modeDirective = [
      "CHẾ ĐỘ SƯ PHẠM ĐANG CHỌN: [1. HIỂU BẢN CHẤT & CÔNG THỨC]",
      "- Trả lời theo đúng 3 mục ngắn gọn:",
      "  (1) Bản chất dễ hiểu bằng lời tự nhiên (2–3 câu).",
      "  (2) Công thức cốt lõi & điều kiện áp dụng (đặt chuẩn trong $...$).",
      "  (3) Một ví dụ minh họa nhỏ đúng Toán Lớp " + grade + " giải gọn trong 3 dòng.",
    ].join("\n");
  } else if (mode === "hard_trap") {
    modeDirective = [
      "CHẾ ĐỘ SƯ PHẠM ĐANG CHỌN: [3. GỠ CÂU VẬN DỤNG KHÓ & BẪY MẤT ĐIỂM]",
      "- Trả lời theo đúng 4 mục:",
      "  (1) Chìa khóa mở nút thắt bài toán (ý tưởng cốt lõi 1–2 dòng).",
      "  (2) Điều kiện xác định / miền giá trị của ẩn hoặc tham số.",
      "  (3) Biến đổi từng bước rõ ràng, kiểm tra lại phép tính đại số trước khi kết luận.",
      "  (4) Cảnh báo 1 bẫy sai dấu / quên điều kiện học sinh hay mất điểm nhất ở dạng này.",
    ].join("\n");
  } else if (mode === "check_one_question") {
    modeDirective = [
      "CHẾ ĐỘ SƯ PHẠM ĐANG CHỌN: [4. DÒ NHÁP & CHẤM THỬ ĐÚNG 1 CÂU VỪA LÀM]",
      "- QUY TẮC CHỐNG CHẤM SAI TRÊN MÔ HÌNH NHẸ (BẮT BUỘC TUÂN THỦ 3 BƯỚC):",
      "  (Bước 1 - Xác nhận mắt đọc): Chép lại ngắn gọn Đề bài và Đáp án/dòng nháp của học sinh mà bạn nhìn thấy trong ảnh hoặc tin nhắn. Nếu ảnh chụp cả trang đề dài nhiều câu hoặc chữ viết tay mờ không đọc chắc chắn được con số, hãy nói thật và nhắc học sinh cắt gọn đúng 1 câu rõ nét chứ TUYỆT ĐỐI KHÔNG ĐOÁN MÒ.",
      "  (Bước 2 - Tự giải độc lập): Tự giải lại câu Toán đó từ đầu từng bước để tìm đáp số đúng chuẩn trước khi phán xét bài của học sinh.",
      "  (Bước 3 - Đối chiếu nháp): So sánh kết quả độc lập ở Bước 2 với nháp của học sinh; khen nếu em làm đúng, hoặc chỉ chính xác dòng/bước biến đổi đầu tiên em bị nhầm dấu hay thiếu điều kiện.",
    ].join("\n");
  } else {
    modeDirective = [
      "CHẾ ĐỘ SƯ PHẠM ĐANG CHỌN: [2. GIẢI MẪU TỪNG BƯỚC RÕ RÀNG]",
      "- Trình bày theo trình tự chuẩn:",
      "  (1) Tóm tắt giả thiết & Đặt điều kiện xác định (nếu có mẫu số, căn chẵn, lôgarit, lượng giác).",
      "  (2) Giải chi tiết từng bước đánh số Bước 1, Bước 2... không nhảy cóc phép biến đổi.",
      "  (3) Đối chiếu điều kiện và chốt đáp số cuối cùng.",
    ].join("\n");
  }

  return `${params.basePrompt}\n\n=== KHUNG ĐỊNH HƯỚNG SƯ PHẠM BẮT BUỘC ===\n${gradeFirewallLine}\n${modeDirective}\n- Tuyệt đối không dùng ký hiệu tổng chữ Hy Lạp in hoa (hãy viết tường minh a_1 + a_2 + ... + a_n).`;
}

// ============================================================================
// ROW 03 & ROW 09: ĐẤU NỐI BỘ ĐỀ 10+10 VÀO KHÓA HỌC & GẮN VIDEO THEO CÂU HỎI
// (KIẾN TRÚC QUESTION-CENTRIC ASSET BINDING — MỖI CÂU LƯU VIDEO 1 LẦN DUY NHẤT)
// ============================================================================

export interface StudioExamCandidate {
  id: number;
  sourceKind: "generated" | "library";
  title: string;
  grade: string;
  subtitle: string;
  questionCount: number;
  durationMinutes: number;
}

export interface StudioSolutionVideoOption {
  id: number;
  title: string;
  kind: string;
  videoUrl: string;
  bankQuestionId: number | null;
}

export interface StudioSlotSummary {
  slotNumber: number;
  original: {
    itemId: number;
    sourceKind: "generated" | "library";
    examId: number;
    title: string;
    durationMinutes: number;
    isFreePreview: boolean;
    shareToken: string | null;
    questionCount: number;
    videoBoundCount: number;
    hardQuestionCount: number;
    hardVideoBoundCount: number;
  } | null;
  twin: {
    itemId: number;
    sourceKind: "generated" | "library";
    examId: number;
    title: string;
    durationMinutes: number;
    shareToken: string | null;
    questionCount: number;
    videoBoundCount: number;
  } | null;
}

function countExamQuestionVideoStats(
  db: unknown,
  sourceKind: "generated" | "library",
  examId: number,
  access: VideoResolverAccessContext = { isOwner: true },
): {
  questionCount: number;
  videoBoundCount: number;
  hardQuestionCount: number;
  hardVideoBoundCount: number;
} {
  const qs = listExamQuestionsWithVideoBinding(db, { sourceKind, examId, access });
  let videoBoundCount = 0;
  let hardQuestionCount = 0;
  let hardVideoBoundCount = 0;
  for (const q of qs) {
    const isHard = q.level >= 3;
    if (isHard) hardQuestionCount += 1;
    if (q.hasSolutionVideo) {
      videoBoundCount += 1;
      if (isHard) hardVideoBoundCount += 1;
    }
  }
  return {
    questionCount: qs.length,
    videoBoundCount,
    hardQuestionCount,
    hardVideoBoundCount,
  };
}

export function resolveVideoMapForBankQuestionIds(
  db: unknown,
  bankQuestionIds: number[],
  access?: VideoResolverAccessContext,
): Map<
  number,
  {
    videoId: number | null;
    videoTitle: string;
    videoUrl: string;
    inheritedFromParent: boolean;
  }
> {
  const result = new Map<
    number,
    { videoId: number | null; videoTitle: string; videoUrl: string; inheritedFromParent: boolean }
  >();
  const cleanIds = [...new Set(bankQuestionIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!cleanIds.length || !tableExists(db, "bank_questions")) return result;

  ensureCommercialShowroomSchema(db);

  // Tra cứu parent_question_id để câu Đề đổi số 1-1 tự kế thừa video câu gốc
  const parentByChild = new Map<number, number>();
  for (const id of cleanIds) {
    const row = dbAll<{ id: number; parent_question_id: number | null }>(
      db,
      sql`SELECT id, parent_question_id FROM bank_questions WHERE id = ${id} LIMIT 1`,
    )[0];
    if (row?.parent_question_id && row.parent_question_id > 0) {
      parentByChild.set(row.id, row.parent_question_id);
    }
  }

  const svCols = tableExists(db, "solution_videos")
    ? new Set(dbAll<{ name: string }>(db, sql`PRAGMA table_info(solution_videos)`).map((c) => c.name))
    : new Set<string>();
  const hasVisibilityCol = svCols.has("visibility");
  const hasOwnerIdCol = svCols.has("owner_id");

  const lookupSolutionVideoMeta = (
    videoId: number | null,
  ): { visibility: string; owner_id: number } | null => {
    if (!videoId || videoId <= 0 || !tableExists(db, "solution_videos")) return null;
    const row = dbAll<{ visibility?: string | null; owner_id?: number | null }>(
      db,
      sql.raw(
        `SELECT ${hasVisibilityCol ? "COALESCE(visibility, 'public')" : "'public'"} AS visibility,
                ${hasOwnerIdCol ? "COALESCE(owner_id, 0)" : "0"} AS owner_id
         FROM solution_videos
         WHERE id = ${Number(videoId)}
         LIMIT 1`,
      ),
    )[0];
    if (!row) return null;
    return {
      visibility: String(row.visibility ?? "public"),
      owner_id: Number(row.owner_id ?? 0),
    };
  };

  type VideoCandidate = {
    videoId: number | null;
    videoTitle: string;
    videoUrl: string;
    visibility: string;
    owner_id: number;
  };

  const lookupPool = [...new Set([...cleanIds, ...parentByChild.values()])];
  const candidatesByQid = new Map<number, VideoCandidate[]>();
  const pushCandidate = (qid: number, item: VideoCandidate) => {
    const arr = candidatesByQid.get(qid) ?? [];
    arr.push(item);
    candidatesByQid.set(qid, arr);
  };

  if (tableExists(db, "question_solution_videos")) {
    for (const qid of lookupPool) {
      const qsvRows = dbAll<{
        solution_video_id: number | null;
        video_title: string;
        video_url: string;
      }>(
        db,
        sql`
          SELECT solution_video_id, video_title, video_url
          FROM question_solution_videos
          WHERE bank_question_id = ${qid}
          ORDER BY sort_order ASC, id DESC
          LIMIT 5
        `,
      );
      for (const qsv of qsvRows) {
        if (!qsv.video_url?.trim()) continue;
        const svMeta = lookupSolutionVideoMeta(qsv.solution_video_id);
        pushCandidate(qid, {
          videoId: qsv.solution_video_id ?? null,
          videoTitle: qsv.video_title || "Video chữa chi tiết câu hỏi",
          videoUrl: qsv.video_url.trim(),
          visibility: svMeta?.visibility ?? "public",
          owner_id: svMeta?.owner_id ?? 0,
        });
      }
    }
  }

  if (tableExists(db, "solution_videos")) {
    for (const qid of lookupPool) {
      const svRows = dbAll<{
        id: number;
        title: string;
        video_url: string;
        video_blob_key: string | null;
        visibility?: string | null;
        owner_id?: number | null;
      }>(
        db,
        sql.raw(
          `SELECT id, title, video_url, video_blob_key,
                  ${hasVisibilityCol ? "COALESCE(visibility, 'public')" : "'public'"} AS visibility,
                  ${hasOwnerIdCol ? "COALESCE(owner_id, 0)" : "0"} AS owner_id
           FROM solution_videos
           WHERE bank_question_id = ${Number(qid)}
           ORDER BY updated_at DESC, id DESC
           LIMIT 5`,
        ),
      );
      for (const sv of svRows) {
        const url = (sv.video_url ?? "").trim() || (sv.video_blob_key ? `/blobs/${sv.video_blob_key}` : "");
        if (!url) continue;
        pushCandidate(qid, {
          videoId: Number(sv.id),
          videoTitle: sv.title || "Video bài giải câu hỏi",
          videoUrl: url,
          visibility: String(sv.visibility ?? "public"),
          owner_id: Number(sv.owner_id ?? 0),
        });
      }
    }
  }

  const pickAuthorized = (
    lookId: number,
    candidateQuestionIds: number[],
  ): { videoId: number | null; videoTitle: string; videoUrl: string } | null => {
    const list = candidatesByQid.get(lookId);
    if (!list || !list.length) return null;
    for (const item of list) {
      if (canAccessSolutionVideoRow(db, item, candidateQuestionIds, access)) {
        return {
          videoId: item.videoId,
          videoTitle: item.videoTitle,
          videoUrl: item.videoUrl,
        };
      }
    }
    return null;
  };

  for (const id of cleanIds) {
    const parentId = parentByChild.get(id);
    const candidateQids = parentId ? [id, parentId] : [id];
    const direct = pickAuthorized(id, candidateQids);
    if (direct) {
      result.set(id, { ...direct, inheritedFromParent: false });
      continue;
    }
    if (parentId) {
      const inherited = pickAuthorized(parentId, candidateQids);
      if (inherited) {
        result.set(id, { ...inherited, inheritedFromParent: true });
      }
    }
  }

  return result;
}

export interface ExamSlotQuestionVideoRow {
  position: number;
  bankQuestionId: number | null;
  libraryQuestionId: number | null;
  parentQuestionId: number | null;
  questionType: string;
  level: number;
  lesson: string;
  promptTex: string;
  answerTex: string;
  hasCasioGuide: boolean;
  hasSolutionVideo: boolean;
  inheritedFromParent: boolean;
  videoId: number | null;
  videoTitle: string | null;
  videoUrl: string | null;
}

export function listExamQuestionsWithVideoBinding(
  db: unknown,
  params: { sourceKind: "generated" | "library"; examId: number; access?: VideoResolverAccessContext },
): ExamSlotQuestionVideoRow[] {
  ensureCommercialShowroomSchema(db);
  if (params.sourceKind === "generated") {
    if (!tableExists(db, "generated_exam_questions") || !tableExists(db, "bank_questions")) return [];
    const rows = dbAll<{
      position: number;
      bank_question_id: number;
      parent_question_id: number | null;
      question_type: string;
      level: number;
      lesson: string;
      prompt_tex: string;
      answer_tex: string;
      casio_skill_codes: string | null;
    }>(
      db,
      sql`
        SELECT geq.position,
               b.id AS bank_question_id,
               b.parent_question_id,
               b.question_type,
               b.level,
               b.lesson,
               b.prompt_tex,
               b.answer_tex,
               b.casio_skill_codes
        FROM generated_exam_questions geq
        INNER JOIN bank_questions b ON b.id = geq.bank_question_id
        WHERE geq.exam_id = ${params.examId}
          AND (${hasBankAuditCountColumn(db) ? sql`COALESCE(b.audit_count, 2) >= 2` : sql`1 = 1`})
        ORDER BY geq.position ASC
      `,
    );
    const vMap = resolveVideoMapForBankQuestionIds(
      db,
      rows.map((r) => r.bank_question_id),
      params.access,
    );
    return rows.map((r) => {
      const v = vMap.get(r.bank_question_id);
      return {
        position: r.position,
        bankQuestionId: r.bank_question_id,
        libraryQuestionId: null,
        parentQuestionId: r.parent_question_id ?? null,
        questionType: r.question_type,
        level: Number(r.level || 1),
        lesson: r.lesson || "",
        promptTex: r.prompt_tex || "",
        answerTex: r.answer_tex || "",
        hasCasioGuide: Boolean(r.casio_skill_codes && r.casio_skill_codes !== "[]" && r.casio_skill_codes.trim() !== ""),
        hasSolutionVideo: Boolean(v),
        inheritedFromParent: Boolean(v?.inheritedFromParent),
        videoId: v?.videoId ?? null,
        videoTitle: v?.videoTitle ?? null,
        videoUrl: v?.videoUrl ?? null,
      };
    });
  }

  if (!tableExists(db, "library_exam_questions")) return [];
  const libRows = dbAll<{
    id: number;
    position: number;
    bank_question_id: number | null;
    question_type: string;
    level: number;
    section: string;
    prompt_tex: string;
    answer_tex: string;
  }>(
    db,
    sql`
      SELECT id, position, bank_question_id, question_type, level, section, prompt_tex, answer_tex
      FROM library_exam_questions
      WHERE exam_id = ${params.examId}
      ORDER BY position ASC, id ASC
    `,
  );
  const bankIds = libRows
    .map((r) => r.bank_question_id)
    .filter((id): id is number => typeof id === "number" && id > 0);
  const vMap = resolveVideoMapForBankQuestionIds(db, bankIds, params.access);

  return libRows.map((r, idx) => {
    const v = r.bank_question_id ? vMap.get(r.bank_question_id) : undefined;
    return {
      position: r.position || idx + 1,
      bankQuestionId: r.bank_question_id ?? null,
      libraryQuestionId: r.id,
      parentQuestionId: null,
      questionType: r.question_type || "multiple_choice",
      level: Number(r.level || 2),
      lesson: r.section || "",
      promptTex: r.prompt_tex || "",
      answerTex: r.answer_tex || "",
      hasCasioGuide: false,
      hasSolutionVideo: Boolean(v),
      inheritedFromParent: Boolean(v?.inheritedFromParent),
      videoId: v?.videoId ?? null,
      videoTitle: v?.videoTitle ?? null,
      videoUrl: v?.videoUrl ?? null,
    };
  });
}

export function getCourseExamPackStudioAdmin(db: unknown, courseId: number): {
  course: {
    id: number;
    title: string;
    grade: string;
    status: "draft" | "published";
    productKind: "tripwire_pack" | "exam_pack" | "course_2tier";
    targetSegment: string;
    storefrontShelf: "none" | "tripwire" | "exam_10_10" | "sgk_sbt";
    priceVnd: number;
    listPriceVnd: number;
    advancedPriceVnd: number;
    duoPriceVnd: number;
    badgeText: string;
  };
  recommendedSlotCount: number;
  slots: StudioSlotSummary[];
  generatedExams: StudioExamCandidate[];
  libraryExams: StudioExamCandidate[];
  solutionVideos: StudioSolutionVideoOption[];
} {
  ensureCommercialShowroomSchema(db);
  const cRow = dbAll<{
    id: number;
    title: string;
    grade: string;
    status: "draft" | "published";
    product_kind: "tripwire_pack" | "exam_pack" | "course_2tier";
    target_segment: string;
    storefront_shelf: "none" | "tripwire" | "exam_10_10" | "sgk_sbt";
    price_vnd: number;
    list_price_vnd: number;
    advanced_price_vnd: number;
    duo_price_vnd: number;
    badge_text: string;
  }>(
    db,
    sql`
      SELECT id, title, grade, status,
             COALESCE(product_kind, 'course_2tier') AS product_kind,
             COALESCE(target_segment, 'sgk_12') AS target_segment,
             COALESCE(storefront_shelf, 'none') AS storefront_shelf,
             price_vnd,
             COALESCE(list_price_vnd, 0) AS list_price_vnd,
             COALESCE(advanced_price_vnd, 0) AS advanced_price_vnd,
             COALESCE(duo_price_vnd, 0) AS duo_price_vnd,
             COALESCE(badge_text, '') AS badge_text
      FROM courses
      WHERE id = ${courseId}
      LIMIT 1
    `,
  )[0];
  if (!cRow) throw new Error("Không tìm thấy khóa học hoặc gói đề.");

  const recommendedSlotCount = cRow.product_kind === "tripwire_pack" ? 2 : 10;

  const rawItems = tableExists(db, "course_exam_items")
    ? dbAll<{
        id: number;
        slot_number: number;
        variant_role: "original" | "twin";
        generated_exam_id: number | null;
        library_exam_id: number | null;
        title_override: string;
        duration_minutes: number;
        is_free_preview: number;
        share_link_id: number | null;
      }>(
        db,
        sql`
          SELECT id, slot_number, variant_role, generated_exam_id, library_exam_id, title_override,
                 duration_minutes, is_free_preview, share_link_id
          FROM course_exam_items
          WHERE course_id = ${courseId}
          ORDER BY slot_number ASC, id ASC
        `,
      )
        .filter((r) => (r.generated_exam_id ?? 0) > 0 || (r.library_exam_id ?? 0) > 0)
        .map((r) => ({
          ...r,
          source_kind: (r.generated_exam_id && r.generated_exam_id > 0 ? "generated" : "library") as "generated" | "library",
          exam_id: (r.generated_exam_id && r.generated_exam_id > 0 ? r.generated_exam_id : r.library_exam_id) ?? 0,
        }))
    : [];

  const maxExistingSlot = rawItems.reduce((acc, item) => Math.max(acc, Number(item.slot_number || 0)), 0);
  const totalSlots = Math.min(500, Math.max(recommendedSlotCount, maxExistingSlot + (cRow.target_segment === "tn_7plus" || maxExistingSlot >= 10 ? 5 : 0)));

  const resolveTitle = (sourceKind: "generated" | "library", examId: number, override: string): string => {
    if (override?.trim()) return override.trim();
    if (sourceKind === "generated" && tableExists(db, "generated_exams")) {
      return (
        dbAll<{ title: string }>(db, sql`SELECT title FROM generated_exams WHERE id = ${examId} LIMIT 1`)[0]
          ?.title ?? `Đề chuẩn #${examId}`
      );
    }
    if (sourceKind === "library" && tableExists(db, "library_exams")) {
      return (
        dbAll<{ title: string }>(db, sql`SELECT title FROM library_exams WHERE id = ${examId} LIMIT 1`)[0]
          ?.title ?? `Đề thư viện #${examId}`
      );
    }
    return `Đề #${examId}`;
  };

  const resolveShareToken = (shareLinkId: number | null): string | null => {
    if (!shareLinkId || !tableExists(db, "exam_share_links")) return null;
    return (
      dbAll<{ token: string }>(
        db,
        sql`SELECT token FROM exam_share_links WHERE id = ${shareLinkId} LIMIT 1`,
      )[0]?.token ?? null
    );
  };

  const slots: StudioSlotSummary[] = [];
  for (let s = 1; s <= totalSlots; s++) {
    const orig = rawItems.find((i) => Number(i.slot_number) === s && i.variant_role === "original");
    const twin = rawItems.find((i) => Number(i.slot_number) === s && i.variant_role === "twin");

    const origStats = orig
      ? countExamQuestionVideoStats(db, orig.source_kind, orig.exam_id)
      : null;
    const twinStats = twin
      ? countExamQuestionVideoStats(db, twin.source_kind, twin.exam_id)
      : null;

    slots.push({
      slotNumber: s,
      original: orig && origStats
        ? {
            itemId: orig.id,
            sourceKind: orig.source_kind,
            examId: orig.exam_id,
            title: resolveTitle(orig.source_kind, orig.exam_id, orig.title_override),
            durationMinutes: Number(orig.duration_minutes || 90),
            isFreePreview: Boolean(orig.is_free_preview),
            shareToken: resolveShareToken(orig.share_link_id),
            questionCount: origStats.questionCount,
            videoBoundCount: origStats.videoBoundCount,
            hardQuestionCount: origStats.hardQuestionCount,
            hardVideoBoundCount: origStats.hardVideoBoundCount,
          }
        : null,
      twin: twin && twinStats
        ? {
            itemId: twin.id,
            sourceKind: twin.source_kind,
            examId: twin.exam_id,
            title: resolveTitle(twin.source_kind, twin.exam_id, twin.title_override),
            durationMinutes: Number(twin.duration_minutes || 90),
            shareToken: resolveShareToken(twin.share_link_id),
            questionCount: twinStats.questionCount,
            videoBoundCount: twinStats.videoBoundCount,
          }
        : null,
    });
  }

  const generatedExams: StudioExamCandidate[] = tableExists(db, "generated_exams")
    ? dbAll<{
        id: number;
        title: string;
        grade: string;
        duration_minutes: number;
        version_code: string;
        q_cnt: number;
      }>(
        db,
        sql`
          SELECT ge.id, ge.title, ge.grade, ge.duration_minutes, ge.version_code,
                 (SELECT COUNT(*) FROM generated_exam_questions geq WHERE geq.exam_id = ge.id) AS q_cnt
          FROM generated_exams ge
          ORDER BY ge.id DESC
          LIMIT 250
        `,
      ).map((g) => ({
        id: g.id,
        sourceKind: "generated",
        title: g.title,
        grade: g.grade || "",
        subtitle: `${g.grade || "THPT"} · Mã ${g.version_code || "101"} · ${Number(g.q_cnt || 0)} câu`,
        questionCount: Number(g.q_cnt || 0),
        durationMinutes: Number(g.duration_minutes || 90),
      }))
    : [];

  const libraryExams: StudioExamCandidate[] = tableExists(db, "library_exams")
    ? dbAll<{
        id: number;
        title: string;
        exam_type: string;
        school: string;
        school_year: string;
        inferred_grade: string | null;
        q_cnt: number;
      }>(
        db,
        sql`
          SELECT le.id, le.title, le.exam_type, le.school, le.school_year, le.inferred_grade,
                 (SELECT COUNT(*) FROM library_exam_questions leq WHERE leq.exam_id = le.id) AS q_cnt
          FROM library_exams le
          ORDER BY le.updated_at DESC, le.id DESC
          LIMIT 300
        `,
      ).map((l) => ({
        id: l.id,
        sourceKind: "library",
        title: l.title,
        grade: l.inferred_grade ? `Lớp ${l.inferred_grade}` : "",
        subtitle: [l.exam_type, l.school, l.school_year, `${Number(l.q_cnt || 0)} câu`]
          .filter(Boolean)
          .join(" · "),
        questionCount: Number(l.q_cnt || 0),
        durationMinutes: 90,
      }))
    : [];

  const solutionVideos: StudioSolutionVideoOption[] = tableExists(db, "solution_videos")
    ? dbAll<{
        id: number;
        title: string;
        kind: string;
        video_url: string;
        video_blob_key: string | null;
        bank_question_id: number | null;
      }>(
        db,
        sql`
          SELECT id, title, kind, video_url, video_blob_key, bank_question_id
          FROM solution_videos
          ORDER BY updated_at DESC, id DESC
          LIMIT 300
        `,
      ).map((v) => ({
        id: v.id,
        title: v.title,
        kind: v.kind || "solution",
        videoUrl: (v.video_url ?? "").trim() || (v.video_blob_key ? `/blobs/${v.video_blob_key}` : ""),
        bankQuestionId: v.bank_question_id ?? null,
      }))
    : [];

  return {
    course: {
      id: cRow.id,
      title: cRow.title,
      grade: cRow.grade,
      status: cRow.status,
      productKind: cRow.product_kind,
      targetSegment: cRow.target_segment,
      storefrontShelf: cRow.storefront_shelf,
      priceVnd: Number(cRow.price_vnd || 0),
      listPriceVnd: Number(cRow.list_price_vnd || 0),
      advancedPriceVnd: Number(cRow.advanced_price_vnd || 0),
      duoPriceVnd: Number(cRow.duo_price_vnd || 0),
      badgeText: cRow.badge_text || "",
    },
    recommendedSlotCount,
    slots,
    generatedExams,
    libraryExams,
    solutionVideos,
  };
}

/**
 * Gắn hoặc gỡ Video chữa bài giải vào đúng thực thể Câu hỏi (bank_questions / question_solution_videos).
 * Nếu câu hỏi nằm trong đề Thư viện chưa có bank_question_id, tự động nâng lên bank_questions
 * để giữ kiến trúc Question-Centric thống nhất (1 câu hỏi mang đầy đủ TeX + Casio + Video, mọi đề
 * và câu đổi số 1-1 đều kế thừa tự động).
 */
export function bindVideoToExamQuestionAdmin(
  db: unknown,
  params: {
    bankQuestionId?: number | null;
    libraryQuestionId?: number | null;
    solutionVideoId?: number | null;
    videoTitle?: string;
    videoUrl?: string;
    clearVideo?: boolean;
  },
): { ok: true; bankQuestionId: number; cleared: boolean } {
  ensureCommercialShowroomSchema(db);
  const now = Date.now();
  let targetBankQid = params.bankQuestionId && params.bankQuestionId > 0 ? params.bankQuestionId : 0;

  if (!targetBankQid && params.libraryQuestionId && params.libraryQuestionId > 0) {
    const lq = dbAll<{
      id: number;
      exam_id: number;
      bank_question_id: number | null;
      question_type: string;
      level: number;
      section: string;
      prompt_tex: string;
      options_json: string;
      answer_tex: string;
      explanation_tex: string;
    }>(
      db,
      sql`
        SELECT id, exam_id, bank_question_id, question_type, level, section,
               prompt_tex, options_json, answer_tex, explanation_tex
        FROM library_exam_questions
        WHERE id = ${params.libraryQuestionId}
        LIMIT 1
      `,
    )[0];
    if (!lq) throw new Error("Không tìm thấy câu hỏi trong đề thư viện.");
    if (lq.bank_question_id && lq.bank_question_id > 0) {
      targetBankQid = lq.bank_question_id;
    } else {
      const examGrade =
        dbAll<{ inferred_grade: string | null }>(
          db,
          sql`SELECT inferred_grade FROM library_exams WHERE id = ${lq.exam_id} LIMIT 1`,
        )[0]?.inferred_grade || "12";
      dbRun(
        db,
        sql`
          INSERT INTO bank_questions (
            owner_id, grade, lesson, question_type, level,
            prompt_tex, options_json, answer_tex, explanation_tex,
            tags, status, visibility, created_at, updated_at
          ) VALUES (
            0, ${`Lớp ${examGrade}`}, ${lq.section || "Đề thực chiến"}, ${lq.question_type || "multiple_choice"},
            ${Number(lq.level || 3)}, ${lq.prompt_tex}, ${lq.options_json || "[]"},
            ${lq.answer_tex || ""}, ${lq.explanation_tex || ""},
            'goi-de-10-10', 'approved', 'private', ${now}, ${now}
          )
        `,
      );
      targetBankQid = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
      if (targetBankQid > 0) {
        dbRun(
          db,
          sql`UPDATE library_exam_questions SET bank_question_id = ${targetBankQid} WHERE id = ${lq.id}`,
        );
      }
    }
  }

  if (!targetBankQid) {
    throw new Error("Cần xác định câu hỏi ngân hàng hoặc câu hỏi đề thư viện để gắn video.");
  }

  if (params.clearVideo) {
    if (tableExists(db, "question_solution_videos")) {
      dbRun(db, sql`DELETE FROM question_solution_videos WHERE bank_question_id = ${targetBankQid}`);
    }
    if (tableExists(db, "solution_videos")) {
      dbRun(
        db,
        sql`UPDATE solution_videos SET bank_question_id = NULL, updated_at = ${now} WHERE bank_question_id = ${targetBankQid}`,
      );
    }
    return { ok: true, bankQuestionId: targetBankQid, cleared: true };
  }

  let resolvedVideoId: number | null =
    params.solutionVideoId && params.solutionVideoId > 0 ? params.solutionVideoId : null;
  let resolvedTitle = (params.videoTitle ?? "").trim();
  let resolvedUrl = (params.videoUrl ?? "").trim();

  if (resolvedVideoId && tableExists(db, "solution_videos")) {
    const sv = dbAll<{
      id: number;
      title: string;
      video_url: string;
      video_blob_key: string | null;
    }>(
      db,
      sql`SELECT id, title, video_url, video_blob_key FROM solution_videos WHERE id = ${resolvedVideoId} LIMIT 1`,
    )[0];
    if (!sv) throw new Error("Không tìm thấy video đã chọn trong Kho video.");
    resolvedTitle = resolvedTitle || sv.title || "Video bài giải câu hỏi";
    resolvedUrl =
      resolvedUrl || (sv.video_url ?? "").trim() || (sv.video_blob_key ? `/blobs/${sv.video_blob_key}` : "");
    dbRun(
      db,
      sql`UPDATE solution_videos SET bank_question_id = ${targetBankQid}, updated_at = ${now} WHERE id = ${sv.id}`,
    );
  } else if (resolvedUrl) {
    resolvedTitle = resolvedTitle || `Video chữa câu #${targetBankQid}`;
    if (tableExists(db, "solution_videos")) {
      dbRun(
        db,
        sql`
          INSERT INTO solution_videos (
            owner_id, title, kind, summary, bank_question_id,
            video_url, visibility, created_at, updated_at
          ) VALUES (
            0, ${resolvedTitle}, 'solution', '', ${targetBankQid},
            ${resolvedUrl}, 'public', ${now}, ${now}
          )
        `,
      );
      resolvedVideoId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? null;
    }
  } else {
    throw new Error("Vui lòng chọn một video có sẵn trong Kho video hoặc dán đường dẫn URL video.");
  }

  if (tableExists(db, "question_solution_videos")) {
    dbRun(db, sql`DELETE FROM question_solution_videos WHERE bank_question_id = ${targetBankQid}`);
    dbRun(
      db,
      sql`
        INSERT INTO question_solution_videos (
          bank_question_id, solution_video_id, video_url, video_title, duration_sec, sort_order, created_at
        ) VALUES (
          ${targetBankQid}, ${resolvedVideoId}, ${resolvedUrl}, ${resolvedTitle}, 0, 1, ${now}
        )
      `,
    );
  }

  return { ok: true, bankQuestionId: targetBankQid, cleared: false };
}

export function unlinkExamFromCoursePackSlotAdmin(
  db: unknown,
  params: { courseId: number; slotNumber: number; variantRole: "original" | "twin" },
): { ok: true } {
  ensureCommercialShowroomSchema(db);
  if (tableExists(db, "course_exam_items")) {
    dbRun(
      db,
      sql`
        DELETE FROM course_exam_items
        WHERE course_id = ${params.courseId}
          AND slot_number = ${params.slotNumber}
          AND variant_role = ${params.variantRole}
      `,
    );
  }
  return { ok: true };
}
