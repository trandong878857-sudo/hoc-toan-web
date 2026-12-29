// Taxonomy chuẩn cho bộ lọc "Loại kỳ thi" — Đợt 5.2 (B5):
// CHỈ phân loại dựa trên cột `exam_type` chuẩn trong DB.
// Gỡ bỏ toàn bộ nhánh đoán loại đề từ `title`, tên trường, chữ "THPT", "DĐGVT" hay "CK1/HK1/GK1".
// Khi `exam_type` rỗng hoặc không thuộc danh mục chuẩn -> trả `"unclassified"` (nhãn UI: "Chưa phân loại").
export type ExamTypeGroup =
  | "GK1"
  | "HK1"
  | "GK2"
  | "HK2"
  | "THPT"
  | "VACT"
  | "HSCA"
  | "SAT"
  | "DRILL"
  | "unclassified";

export const EXAM_TYPE_GROUP_OPTIONS: Array<{ value: string; label: string; group: ExamTypeGroup }> = [
  { value: "TERM:GK1", label: "Giữa học kỳ I (GK1 / GHK1)", group: "GK1" },
  { value: "TERM:HK1", label: "Cuối học kỳ I (HK1 / CK1)", group: "HK1" },
  { value: "TERM:GK2", label: "Giữa học kỳ II (GK2 / GHK2)", group: "GK2" },
  { value: "TERM:HK2", label: "Cuối học kỳ II (HK2 / CK2)", group: "HK2" },
  { value: "TERM:THPT", label: "Thi thử Tốt nghiệp THPT", group: "THPT" },
  { value: "TERM:VACT", label: "Đánh giá năng lực (V-ACT / ĐGNL)", group: "VACT" },
  { value: "TERM:HSCA", label: "Đánh giá năng lực chuyên biệt (H-SCA)", group: "HSCA" },
  { value: "TERM:SAT", label: "Digital SAT", group: "SAT" },
  { value: "TERM:DRILL", label: "Rèn luyện theo bài", group: "DRILL" },
  { value: "TERM:UNCLASSIFIED", label: "Chưa phân loại", group: "unclassified" },
];

export const CANONICAL_EXAM_TYPE_LABEL_BY_GROUP: Record<ExamTypeGroup, string> = {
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

function fold(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function detectStrictGroupFromExamType(foldedType: string): ExamTypeGroup {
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

/** Nhóm chuẩn của một đề: CHỈ dựa trên cột exam_type (tuyệt đối không đoán từ tiêu đề). */
export function canonicalExamTypeGroup(_title: string, examType: string): ExamTypeGroup {
  const rawType = String(examType ?? "").trim();
  if (!rawType) return "unclassified";
  if (rawType.startsWith("TERM:")) {
    const code = rawType.slice(5).trim().toUpperCase();
    if (code === "UNCLASSIFIED") return "unclassified";
    if (["GK1", "HK1", "GK2", "HK2", "THPT", "VACT", "HSCA", "SAT", "DRILL"].includes(code)) {
      return code as ExamTypeGroup;
    }
    return "unclassified";
  }
  return detectStrictGroupFromExamType(fold(rawType));
}

/** Giá trị facet đã được mục chuẩn bao phủ thì không hiện lại dạng raw. */
export function uncoveredExamTypes(facetValues: string[]): string[] {
  return facetValues.filter((value) => canonicalExamTypeGroup("", value) === "unclassified");
}

export function matchesExamTypeFilter(filterValue: string, title: string, examType: string): boolean {
  const filter = String(filterValue ?? "").trim();
  if (!filter) return true;
  if (filter.startsWith("TERM:")) {
    const code = filter.slice(5).trim().toUpperCase();
    const wanted: ExamTypeGroup = code === "UNCLASSIFIED" ? "unclassified" : (code as ExamTypeGroup);
    return canonicalExamTypeGroup(title, examType) === wanted;
  }
  if (examType.trim() === filter) return true;
  const wanted = canonicalExamTypeGroup("", filter);
  return wanted !== "unclassified" && canonicalExamTypeGroup(title, examType) === wanted;
}
