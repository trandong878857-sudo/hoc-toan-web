// Taxonomy chuẩn cho bộ lọc "Loại kỳ thi" (24/12/2026).
// Dữ liệu gốc exam_type giữ nguyên; tầng lọc gộp alias về một mục chuẩn:
// GK1+GHK1, HK1+CK1, GK2+GHK2, HK2+CK2, hai nhãn thi thử TN,
// V-ACT/ĐGNL tách riêng khỏi H-SCA, Digital SAT, Rèn luyện theo bài.
// Giá trị lạ ngoài bảng vẫn hiện riêng ở cuối để không mất đề.
export type ExamTypeGroup =
  | "GK1" | "HK1" | "GK2" | "HK2" | "THPT" | "VACT" | "HSCA" | "SAT" | "DRILL" | "";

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
];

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

/** Nhóm chuẩn của một đề; exam_type tường minh thắng suy luận từ tiêu đề. */
export function canonicalExamTypeGroup(title: string, examType: string): ExamTypeGroup {
  const type = fold(examType);
  if (type) {
    if (/\b(h sca|hsca)\b/.test(type)) return "HSCA";
    if (/\b(digital sat|sat)\b/.test(type)) return "SAT";
    if (type.includes("ren luyen")) return "DRILL";
    if (/\b(gk1|ghk1)\b/.test(type) || type.includes("giua hoc ky i") || type.includes("giua ky 1")) return "GK1";
    if (/\b(hk1|ck1)\b/.test(type) || type.includes("cuoi hoc ky i") || type.includes("cuoi ky 1")) return "HK1";
    if (/\b(gk2|ghk2)\b/.test(type) || type.includes("giua hoc ky ii") || type.includes("giua ky 2")) return "GK2";
    if (/\b(hk2|ck2)\b/.test(type) || type.includes("cuoi hoc ky ii") || type.includes("cuoi ky 2")) return "HK2";
    if (/\b(v act|vact|dgnl)\b/.test(type) || type.includes("danh gia nang luc")) return "VACT";
    if (type.includes("tot nghiep") || /\bthpt\b/.test(type)) return "THPT";
  }
  const combined = fold(`${examType ?? ""} ${title ?? ""}`);
  if (/\b(h sca|hsca)\b/.test(combined)) return "HSCA";
  if (/\b(digital sat)\b/.test(combined)) return "SAT";
  if (combined.includes("ren luyen theo bai")) return "DRILL";
  if (/\b(gk1|ghk1|giua hk1|giua hoc ky i|giua ky 1)\b/.test(combined)) return "GK1";
  if (/\b(gk2|ghk2|giua hk2|giua hoc ky ii|giua ky 2)\b/.test(combined)) return "GK2";
  if (/\b(hk1|ck1|cuoi hoc ky i|cuoi ky 1|hoc ky i)\b/.test(combined)) return "HK1";
  if (/\b(hk2|ck2|cuoi hoc ky ii|cuoi ky 2|hoc ky ii)\b/.test(combined)) return "HK2";
  if (/\b(v act|vact|dgnl|danh gia nang luc)\b/.test(combined)) return "VACT";
  if (combined.includes("tot nghiep") || /\bthi thu thpt\b/.test(combined)) return "THPT";
  return "";
}

/** Giá trị facet đã được mục chuẩn bao phủ thì không hiện lại dạng raw. */
export function uncoveredExamTypes(facetValues: string[]): string[] {
  return facetValues.filter((value) => canonicalExamTypeGroup("", value) === "");
}

export function matchesExamTypeFilter(filterValue: string, title: string, examType: string): boolean {
  const filter = String(filterValue ?? "").trim();
  if (!filter) return true;
  if (filter.startsWith("TERM:")) {
    return canonicalExamTypeGroup(title, examType) === filter.slice(5).trim().toUpperCase();
  }
  if (examType.trim() === filter) return true;
  const wanted = canonicalExamTypeGroup("", filter);
  return wanted !== "" && canonicalExamTypeGroup(title, examType) === wanted;
}
