// Taxonomy chuẩn cho bộ lọc "Loại kỳ thi" — Nâng cấp Hợp đồng v10.4-W2 (ADM-01 & HS-01).
// Quy tắc chống gắn nhầm đề học kỳ có chữ "Trường THPT ..." vào "Thi thử TN THPT":
// 1) Nhãn chuyên biệt / học kỳ tường minh do Admin gán ở exam_type (HSCA, SAT, DRILL, GK1, HK1, GK2, HK2, VACT) luôn thắng ngay.
// 2) Trước khi xét từ khóa "thpt", bóc bỏ hoàn toàn tên trường / cụm trường ("trường thpt ...", "thpt chuyên ...", "thcs - thpt ...")
//    và kiểm tra dấu hiệu kỳ thi Học kỳ (GK1/GHK1/CK1/HK1/GK2/GHK2/CK2/HK2) trên cả tiêu đề lẫn exam_type để không bao giờ
//    xếp nhầm đề kiểm tra học kỳ của một trường THPT vào nhóm "Thi thử Tốt nghiệp THPT".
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

export const CANONICAL_EXAM_TYPE_LABEL_BY_GROUP: Record<Exclude<ExamTypeGroup, "">, string> = {
  GK1: "Giữa học kỳ I",
  HK1: "Cuối học kỳ I",
  GK2: "Giữa học kỳ II",
  HK2: "Cuối học kỳ II",
  THPT: "Thi thử Tốt nghiệp THPT",
  VACT: "Đánh giá năng lực (V-ACT)",
  HSCA: "ĐGNL chuyên biệt (H-SCA)",
  SAT: "Digital SAT",
  DRILL: "Rèn luyện theo bài",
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

/**
 * Bóc bỏ cụm danh từ tên trường học ("trường thpt ...", "thcs và thpt ...", "thpt chuyên ...", "cụm trường thpt ...")
 * để chữ "THPT" trong tên trường không kích hoạt nhầm bộ nhận diện kỳ thi Tốt nghiệp THPT.
 */
export function stripSchoolNameNoiseForExamTaxonomy(folded: string): string {
  if (!folded) return "";
  return folded
    .replace(/\b(?:cum\s+)?(?:truong\s+)?(?:thcs\s+(?:va\s+)?)?thpt\s+(?:chuyen\s+)?(?!quoc\s+gia\b)[a-z0-9]+(?:\s+[a-z0-9]+){0,3}/g, " ")
    .replace(/\btruong\s+thpt\b/g, " ")
    .replace(/\btoan\s+(?:10|11|12)\s+thpt\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectSemesterOrSpecializedGroup(foldedText: string): ExamTypeGroup {
  if (!foldedText) return "";
  if (/\b(h sca|hsca)\b/.test(foldedText) || foldedText.includes("chuyen biet")) return "HSCA";
  if (/\b(digital sat|sat math)\b/.test(foldedText) || /^sat\b|\bsat$/.test(foldedText)) return "SAT";
  if (foldedText.includes("ren luyen")) return "DRILL";
  if (
    /\b(gk1|ghk1|giua hk1|giua ki 1|giua ky 1|giua ki i|giua ky i)\b/.test(foldedText) ||
    foldedText.includes("giua hoc ky i") ||
    foldedText.includes("giua hoc ki i") ||
    foldedText.includes("giua hoc ky 1") ||
    foldedText.includes("giua hoc ki 1")
  ) {
    return "GK1";
  }
  if (
    /\b(gk2|ghk2|giua hk2|giua ki 2|giua ky 2|giua ki ii|giua ky ii)\b/.test(foldedText) ||
    foldedText.includes("giua hoc ky ii") ||
    foldedText.includes("giua hoc ki ii") ||
    foldedText.includes("giua hoc ky 2") ||
    foldedText.includes("giua hoc ki 2")
  ) {
    return "GK2";
  }
  if (
    /\b(hk1|ck1|cuoi hk1|cuoi ki 1|cuoi ky 1|cuoi ki i|cuoi ky i)\b/.test(foldedText) ||
    foldedText.includes("cuoi hoc ky i") ||
    foldedText.includes("cuoi hoc ki i") ||
    foldedText.includes("cuoi hoc ky 1") ||
    foldedText.includes("cuoi hoc ki 1") ||
    /\b(kiem tra|de thi|thi)\s+hoc\s+k[yi]\s+(1|i)\b/.test(foldedText) ||
    /^hoc\s+k[yi]\s+(1|i)$/.test(foldedText)
  ) {
    return "HK1";
  }
  if (
    /\b(hk2|ck2|cuoi hk2|cuoi ki 2|cuoi ky 2|cuoi ki ii|cuoi ky ii)\b/.test(foldedText) ||
    foldedText.includes("cuoi hoc ky ii") ||
    foldedText.includes("cuoi hoc ki ii") ||
    foldedText.includes("cuoi hoc ky 2") ||
    foldedText.includes("cuoi hoc ki 2") ||
    /\b(kiem tra|de thi|thi)\s+hoc\s+k[yi]\s+(2|ii)\b/.test(foldedText) ||
    /^hoc\s+k[yi]\s+(2|ii)$/.test(foldedText)
  ) {
    return "HK2";
  }
  if (/\b(v act|vact|dgnl)\b/.test(foldedText) || foldedText.includes("danh gia nang luc")) return "VACT";
  return "";
}

/** Nhóm chuẩn của một đề; loại bỏ hoàn toàn nhiễu 'Trường THPT ...' trước khi xét TN THPT. */
export function canonicalExamTypeGroup(title: string, examType: string): ExamTypeGroup {
  const rawType = String(examType ?? "").trim();
  if (rawType.startsWith("TERM:")) {
    const code = rawType.slice(5).trim().toUpperCase();
    if (["GK1", "HK1", "GK2", "HK2", "THPT", "VACT", "HSCA", "SAT", "DRILL"].includes(code)) {
      return code as ExamTypeGroup;
    }
  }

  const typeFolded = fold(rawType);
  const titleFolded = fold(title);

  // 1) Nếu exam_type chỉ định rõ nhóm chuyên biệt / học kỳ (khác nhãn chung THPT), ưu tiên tuyệt đối exam_type.
  if (typeFolded) {
    const explicitNonThpt = detectSemesterOrSpecializedGroup(typeFolded);
    if (explicitNonThpt) return explicitNonThpt;
  }

  // 2) Nếu tiêu đề nói rõ là đề Học kỳ (GK1/CK1/GK2/CK2) hoặc chuyên biệt (HSCA/SAT/VACT/Rèn luyện)
  //    mà không phải "thi thử tốt nghiệp", không cho phép nhãn auto-import "Thi thử TN THPT" hay tên "Trường THPT" đè lên!
  const titleExplicitGrad =
    titleFolded.includes("thi thu tot nghiep") ||
    titleFolded.includes("tot nghiep thpt") ||
    /\bthi thu tn\b/.test(titleFolded);
  if (!titleExplicitGrad) {
    const fromTitleSemester = detectSemesterOrSpecializedGroup(titleFolded);
    if (fromTitleSemester) return fromTitleSemester;
  }

  // 3) Kiểm tra dấu hiệu Tốt nghiệp THPT SAU KHI đã bóc sạch tên trường "Trường THPT ..."
  const strippedType = stripSchoolNameNoiseForExamTaxonomy(typeFolded);
  const strippedTitle = stripSchoolNameNoiseForExamTaxonomy(titleFolded);
  const strippedCombined = `${strippedType} ${strippedTitle}`.trim();

  if (
    typeFolded.includes("tot nghiep") ||
    /\b(thi thu thpt|thi thu tn|tn thpt|thpt quoc gia|kscl)\b/.test(strippedCombined) ||
    strippedCombined.includes("tot nghiep") ||
    strippedType === "thpt"
  ) {
    return "THPT";
  }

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
