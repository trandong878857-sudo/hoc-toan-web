// Khảo sát năng lực đầu vào (Step 2 đăng ký học sinh, Alpha 14/12/2026).
// Module thuần: danh mục mảng kiến thức theo lớp, quy đổi điểm gần nhất
// thành học lực + xác suất khởi tạo BKT (p_init) cho từng mã kiến thức
// khối hiện tại. Không ghi DB ở đây — actions.ts quyết định ghi và
// tuyệt đối không ghi đè mastery đã có lượt làm bài thật.

export type IntakeGrade = "10" | "11" | "12";
export type AcademicTier = "gioi" | "kha" | "trung_binh" | "yeu" | "";

export interface IntakeDomain {
  code: string;
  label: string;
  /** Mã bài knowledge_nodes (khối hiện tại) mảng này ảnh hưởng. */
  knowledgeCodes: string[];
}

const codes = (grade: string, lessons: number[]) => lessons.map((n) => `${grade}.${n}`);

// Mảng khảo sát kiểm tra nền lớp trước, ánh xạ sang các bài khối hiện
// tại phụ thuộc nền đó nhất (mã bài khớp seedKnowledge.ts).
export const INTAKE_DOMAINS: Record<IntakeGrade, IntakeDomain[]> = {
  "10": [
    { code: "dai_so_9", label: "Đại số: căn thức, phương trình, hàm số", knowledgeCodes: codes("10", [3, 4, 15, 16, 17, 18]) },
    { code: "hinh_hoc_9", label: "Hình học phẳng & Đường tròn", knowledgeCodes: codes("10", [7, 8, 9, 10, 11, 19, 20, 21, 22]) },
    { code: "he_thuc_luong_9", label: "Hệ thức lượng tam giác", knowledgeCodes: codes("10", [5, 6]) },
    { code: "xac_suat_thong_ke_9", label: "Thống kê – Xác suất cơ bản", knowledgeCodes: codes("10", [12, 13, 14, 23, 24, 25, 26, 27]) },
  ],
  "11": [
    { code: "dai_so_10", label: "Hàm số, Bất phương trình, Mệnh đề – Tập hợp", knowledgeCodes: codes("11", [5, 6, 7, 15, 16, 17, 18, 19, 20, 21]) },
    { code: "luong_giac_10", label: "Hệ thức lượng & Lượng giác", knowledgeCodes: codes("11", [1, 2, 3, 4]) },
    { code: "to_hop_xac_suat_10", label: "Tổ hợp – Xác suất", knowledgeCodes: codes("11", [28, 29, 30]) },
    { code: "hinh_oxy_10", label: "Vectơ & Tọa độ phẳng Oxy", knowledgeCodes: codes("11", [10, 11, 12, 13, 14, 22, 23, 24, 25, 26, 27]) },
    { code: "thong_ke_10", label: "Thống kê", knowledgeCodes: codes("11", [8, 9]) },
  ],
  "12": [
    { code: "luong_giac_11", label: "Hàm số & Phương trình lượng giác", knowledgeCodes: codes("12", [13]) },
    { code: "day_so_gioi_han_11", label: "Dãy số – Cấp số – Giới hạn", knowledgeCodes: codes("12", [1, 2, 3, 4, 5]) },
    { code: "mu_logarit_11", label: "Lũy thừa – Mũ – Logarit", knowledgeCodes: codes("12", [11, 12]) },
    { code: "dao_ham_11", label: "Đạo hàm", knowledgeCodes: codes("12", [1, 2, 3, 4, 5, 11]) },
    { code: "hinh_khong_gian_11", label: "Hình học không gian", knowledgeCodes: codes("12", [6, 7, 8, 14, 15, 16, 17]) },
    { code: "xac_suat_thong_ke_11", label: "Thống kê – Xác suất", knowledgeCodes: codes("12", [9, 10, 18, 19]) },
  ],
};

export function intakeDomainsForGrade(grade: string): IntakeDomain[] {
  return INTAKE_DOMAINS[grade as IntakeGrade] ?? [];
}

export interface AcademicTierInfo {
  tier: AcademicTier;
  label: string;
  baseP: number;
}

/** Điểm gần nhất (0–10, null = bỏ qua) → học lực + p_init nền. */
export function classifyAcademicTier(score: number | null): AcademicTierInfo {
  if (score === null || Number.isNaN(score)) return { tier: "", label: "Chưa rõ", baseP: 0.25 };
  if (score >= 8.0) return { tier: "gioi", label: "Giỏi", baseP: 0.60 };
  if (score >= 6.5) return { tier: "kha", label: "Khá", baseP: 0.45 };
  if (score >= 5.0) return { tier: "trung_binh", label: "Trung bình", baseP: 0.25 };
  return { tier: "yeu", label: "Cần củng cố", baseP: 0.12 };
}

export interface IntakePrior {
  knowledgeCode: string;
  pInit: number;
}

const clampP = (p: number) => Math.min(0.72, Math.max(0.08, Math.round(p * 1000) / 1000));

/**
 * p_init cho từng mã bài thuộc khối hiện tại: baseP theo điểm, +0,15
 * nếu mã thuộc mảng mạnh, −0,15 nếu thuộc mảng yếu (mã thuộc cả hai
 * thì bỏ qua điều chỉnh), kẹp [0,08; 0,72]. knowledgeNodes rỗng thì
 * suy mã từ chính danh mục mảng để vẫn có prior.
 */
export function computeInitialMasteryPriors(input: {
  grade: string;
  recentMathScore: number | null;
  strongDomains: string[];
  weakDomains: string[];
  knowledgeNodes: { code: string; grade: string }[];
}): IntakePrior[] {
  const domains = intakeDomainsForGrade(input.grade);
  const strongCodes = new Set<string>();
  const weakCodes = new Set<string>();
  for (const domain of domains) {
    if (input.strongDomains.includes(domain.code)) domain.knowledgeCodes.forEach((c) => strongCodes.add(c));
    if (input.weakDomains.includes(domain.code)) domain.knowledgeCodes.forEach((c) => weakCodes.add(c));
  }
  let lessonCodes = input.knowledgeNodes
    .filter((node) => node.grade === input.grade && /^\d+\.\d+$/.test(node.code))
    .map((node) => node.code);
  if (!lessonCodes.length) {
    lessonCodes = [...new Set(domains.flatMap((d) => d.knowledgeCodes))];
  }
  const { baseP } = classifyAcademicTier(input.recentMathScore);
  return [...new Set(lessonCodes)]
    .sort((a, b) => Number(a.split(".")[1]) - Number(b.split(".")[1]))
    .map((knowledgeCode) => {
      const strong = strongCodes.has(knowledgeCode);
      const weak = weakCodes.has(knowledgeCode);
      const adjust = strong === weak ? 0 : strong ? 0.15 : -0.15;
      return { knowledgeCode, pInit: clampP(baseP + adjust) };
    });
}

/**
 * Chỉ chèn prior khi học sinh chưa có mastery VÀ chưa từng làm bài
 * thật ở mã đó — dữ liệu thật không bao giờ bị khảo sát ghi đè.
 */
export function shouldInsertIntakePrior(
  knowledgeCode: string,
  existingMasteryCodes: ReadonlySet<string>,
  attemptedCodes: ReadonlySet<string>,
): boolean {
  return !existingMasteryCodes.has(knowledgeCode) && !attemptedCodes.has(knowledgeCode);
}
