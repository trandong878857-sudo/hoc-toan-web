// Dịch vụ Lõi Phòng học Focus Mode, Sảnh Trên lớp 2 Vùng, Tự luận 3 Chốt Bước 0đ API,
// Sinh Câu Song Sinh 1–1 theo Seed (~1 KB/khuôn, 0 rác DB), Sổ tay Công thức trượt ngữ cảnh,
// Kiểm duyệt chuẩn KNTT (chặn cột cf sách cũ & thiếu đáp án) và Quản trị Đối xứng 1–1 Admin Studio V4.

import {
  buildExtraTn85PlusSeedV4,
  CANONICAL_COURSES_V4_SEEDS,
  FORMULA_HANDBOOK_V4_SEEDS,
  type CanonicalCourseSeedV4,
  type DynamicEssayTemplateSeedV4,
  type ScaffoldStepDefV4,
} from "./classroomV4CurriculumSeed";
import {
  buildKnttChaptersFrom130Manifest,
  enrichMandatoryPackFromVerifiedBank,
  remediateHscaExamTaxonomyV41,
} from "./classroomV4KnttHydrator";
import {
  isShortAnswerMatch,
  normalizeShortMathAnswer,
  type SqliteDbLike,
} from "./lessonStudyPlayerService";

const v4InitializedDbs = new WeakSet<object>();

function safeJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function tableExists(db: SqliteDbLike, name: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1")
    .get(name);
  return Boolean(row);
}

function getCols(db: SqliteDbLike, table: string): Set<string> {
  if (!tableExists(db, table)) return new Set();
  const rows = db.prepare(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all();
  return new Set(rows.map((r: any) => String(r.name)));
}

// ============================================================================
// 1. BỘ KIỂM DUYỆT SƯ PHẠM KNTT (CHẶN CỘT TẦN SỐ TÍCH LŨY cf & CÂU THIẾU ĐÁP ÁN)
// ============================================================================
export interface KnttValidationResultV4 {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const BANNED_LEGACY_CF_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /tần\s*số\s*tích\s*lũy/i,
    reason: "Phát hiện thuật ngữ 'tần số tích lũy' (sách cũ) — SGK Kết nối tri thức chỉ dùng bảng 2 dòng (Nhóm + Tần số).",
  },
  {
    re: /(?:cột|dòng|bảng)\s*(?:cf|c_f)\b|\\text\{\s*cf\s*\}|\bcf_i\b/i,
    reason: "Phát hiện ký hiệu cột/dòng tần số tích lũy 'cf' — bắt buộc chuyển sang bảng 2 dòng KNTT trước khi xuất bản.",
  },
];

export function validateKnttContentAndAnswerKeyV4(input: {
  questionType?: string;
  promptTex?: string;
  options?: string[];
  answerTex?: string;
  explanationTex?: string;
  hasEssayScaffold?: boolean;
}): KnttValidationResultV4 {
  const errors: string[] = [];
  const warnings: string[] = [];
  const prompt = String(input.promptTex ?? "").trim();
  const answer = String(input.answerTex ?? "").trim();
  const explain = String(input.explanationTex ?? "").trim();
  const qType = String(input.questionType ?? "multiple_choice").trim();
  const opts = Array.isArray(input.options) ? input.options.map((o) => String(o ?? "").trim()).filter(Boolean) : [];

  if (!prompt) {
    errors.push("Nội dung đề bài (promptTex) đang để trống.");
  }

  const combinedText = `${prompt}\n${opts.join("\n")}\n${explain}`;
  for (const rule of BANNED_LEGACY_CF_PATTERNS) {
    if (rule.re.test(combinedText)) {
      errors.push(rule.reason);
    }
  }

  if (qType === "multiple_choice") {
    if (opts.length < 4) {
      errors.push("Câu trắc nghiệm 4 lựa chọn phải có đủ 4 phương án A, B, C, D.");
    }
    if (!answer) {
      errors.push("Câu trắc nghiệm đang thiếu đáp án đúng (A/B/C/D).");
    }
  } else if (qType === "true_false") {
    if (opts.length !== 4) {
      errors.push("Câu Đúng/Sai chuẩn cấu trúc mới phải có đúng 4 mệnh đề a), b), c), d).");
    }
    if (!answer || answer.split(/[,;\s]+/).filter(Boolean).length < 4) {
      errors.push("Câu Đúng/Sai phải có đủ chuỗi 4 đáp án (VD: Đ,Đ,S,Đ).");
    }
  } else if (qType === "short_answer") {
    if (!answer) {
      errors.push("Câu Trả lời ngắn bắt buộc phải có đáp số chuẩn để hệ thống tự chấm.");
    }
  } else if (qType === "essay") {
    if (!answer && !input.hasEssayScaffold) {
      errors.push("Câu Tự luận phải có đáp số chốt cuối hoặc gắn Khuôn 3 Chốt Bước để học sinh tự đối chiếu.");
    }
  }

  if (!explain) {
    warnings.push("Nên bổ sung lời giải chi tiết để học sinh xem sau khi hoàn thành.");
  }

  return { ok: errors.length === 0, errors, warnings };
}

// ============================================================================
// 2. BỘ SINH ĐỔI SỐ 1–1 ĐỘNG THEO SEED (~1 KB/KHUÔN, 0 RÁC DB, 0Đ API)
//    & CHẤM TỰ LUẬN 3 CHỐT BƯỚC TRÊN NHÁP
// ============================================================================
export interface GeneratedScaffoldEssayTwinV4 {
  templateCode: string;
  seed: number;
  title: string;
  dangLabel: string;
  promptTex: string;
  steps: ScaffoldStepDefV4[];
  fullModelSolutionTex: string;
  deductionWarnings: string[];
}

function cleanSeedInt(seed: number, min: number, max: number, salt = 0): number {
  const s = Math.abs(Math.trunc(Number(seed) || 1) * 1103515245 + 12345 + salt * 7919);
  return min + (s % (max - min + 1));
}

export function generateDynamicScaffoldEssayBySeedV4(
  templateCode: string,
  rawSeed = 1,
  customOverride?: Partial<DynamicEssayTemplateSeedV4>,
  db?: SqliteDbLike,
): GeneratedScaffoldEssayTwinV4 {
  const seed = Math.max(1, Math.trunc(Number(rawSeed) || 1));

  // Tìm khuôn trong DB (nếu Admin tự tạo/chỉnh sửa trong Studio 1–1) hoặc trong bộ seed
  let foundMeta: DynamicEssayTemplateSeedV4 | null = null;
  if (!customOverride && db && tableExists(db, "lesson_v4_blueprints")) {
    try {
      const rows = db
        .prepare("SELECT scaffold_essay_templates_json FROM lesson_v4_blueprints WHERE scaffold_essay_templates_json LIKE ? LIMIT 5")
        .all(`%${templateCode}%`);
      for (const r of rows) {
        const tpls = safeJson<DynamicEssayTemplateSeedV4[]>(r.scaffold_essay_templates_json, []);
        const hit = tpls.find((t) => t.templateCode === templateCode);
        if (hit) {
          foundMeta = hit;
          break;
        }
      }
    } catch {
      // fallback to static seed
    }
  }
  if (!foundMeta) {
  for (const c of CANONICAL_COURSES_V4_SEEDS) {
    for (const ch of c.chapters) {
      for (const ls of ch.lessons) {
        const hit = ls.essayTemplates.find((t) => t.templateCode === templateCode);
        if (hit) {
          foundMeta = hit;
          break;
        }
      }
      if (foundMeta) break;
    }
    if (foundMeta) break;
  }
  }

  const mergedMeta: Partial<DynamicEssayTemplateSeedV4> = { ...(foundMeta ?? {}), ...(customOverride ?? {}) };
  const kind = mergedMeta.generatorKind ?? "cubic_extrema";
  const title = mergedMeta.title ?? "Bài tập Tự luận 3 Chốt Bước & Đổi số 1–1";
  const dangLabel = mergedMeta.dangLabel ?? "Dạng thực chiến trọng tâm";
  const warnings = mergedMeta.deductionWarnings ?? [
    "Trình bày rõ điều kiện xác định và kết luận đầy đủ đơn vị để đạt trọn 10/10đ.",
  ];

  const cleanPlaceholderPlain = (raw: string): string => {
    const subDigits: Record<string, string> = {
      "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄",
      "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
    };
    return String(raw ?? "")
      .replace(/\$/g, "")
      .replace(/\\Delta_?\{?Q\}?/g, "ΔQ")
      .replace(/Δ_Q/g, "ΔQ")
      .replace(/\\vec\{([A-Za-z]+)\}/g, "$1")
      .replace(/\\text\{([^{}]+)\}/g, "$1")
      .replace(/_\{([0-9])\}/g, (_, d) => subDigits[d] ?? d)
      .replace(/_([0-9])/g, (_, d) => subDigits[d] ?? d)
      .replace(/_\{?(CT|CĐ|max|min|[A-Za-z])\}?/g, "($1)")
      .replace(/\^2\b/g, "²")
      .replace(/\^3\b/g, "³")
      .trim();
  };

  if (kind === "custom_static" || (Array.isArray(mergedMeta.customSteps) && mergedMeta.customSteps.length > 0)) {
    const rawSteps = Array.isArray(mergedMeta.customSteps) ? mergedMeta.customSteps : [];
    const normalizedSteps: ScaffoldStepDefV4[] = ([1, 2, 3] as const).map((idx) => {
      const st = rawSteps[idx - 1];
      return {
        stepIndex: idx,
        promptLabel: String(st?.promptLabel || `Bước ${idx}: Điền kết quả trung gian bước ${idx}`),
        placeholder: cleanPlaceholderPlain(String(st?.placeholder || `Nhập kết quả bước ${idx}`)),
        expectedAnswer: String(st?.expectedAnswer || "0"),
        acceptedAliases: Array.isArray(st?.acceptedAliases) ? st.acceptedAliases : [],
        hintTex: String(st?.hintTex || "Kiểm tra lại phép biến đổi và điều kiện xác định trên nháp."),
      };
    });
    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex: String(mergedMeta.customPromptTex || title),
      steps: normalizedSteps,
      fullModelSolutionTex: String(mergedMeta.customSolutionTex || "Đối chiếu đủ 3 bước trình bày chuẩn ở trên."),
      deductionWarnings: warnings,
    };
  }

  if (kind === "kntt_grouped_iqr") {
    const base = cleanSeedInt(seed, 1, 4, 1) * 10; // 10, 20, 30, 40
    const width = 10;
    const m1 = cleanSeedInt(seed, 4, 10, 2) * 2; // chẵn để n = 4*m1 chia hết cho 4!
    const m2 = m1 * 2;
    const m3 = m1;
    const n = m1 + m2 + m3; // 4 * m1 => n/4 = m1, 3n/4 = 3*m1 = m1 + m2 => Q1, Q3 nguyên tuyệt đẹp!
    const u1 = base;
    const u2 = base + width;
    const u3 = base + width * 2;
    const u4 = base + width * 3;
    const q1 = u2;
    const q3 = u3;
    const iqr = q3 - q1;

    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex:
        `Cho mẫu số liệu ghép nhóm theo **bảng 2 dòng chuẩn SGK Kết nối tri thức**: ` +
        `Nhóm $[${u1}; ${u2}),\\ [${u2}; ${u3}),\\ [${u3}; ${u4})$ với tần số lần lượt là $${m1};\\ ${m2};\\ ${m3}$. ` +
        `Hãy trình bày ra nháp và tìm cỡ mẫu $n$, tứ phân vị thứ nhất $Q_1$ và khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$.`,
      steps: [
        {
          stepIndex: 1,
          promptLabel: "Bước 1: Tính tổng cỡ mẫu $n = m_1 + m_2 + m_3$",
          placeholder: "Nhập cỡ mẫu n (VD: 32)",
          expectedAnswer: String(n),
          hintTex: `Cộng trực tiếp 3 tần số ở dòng thứ hai: $n = ${m1} + ${m2} + ${m3}$ (không cần kẻ bảng tích lũy cf).`,
        },
        {
          stepIndex: 2,
          promptLabel: "Bước 2: Tính tứ phân vị thứ nhất $Q_1$ tương ứng mốc $\\frac{n}{4}$",
          placeholder: "Nhập giá trị Q₁",
          expectedAnswer: String(q1),
          hintTex: `Ta có $\\frac{n}{4} = ${m1}$, khớp đúng tần số nhóm đầu $[${u1}; ${u2})$ nên $Q_1$ rơi đúng vào đầu mút phải của nhóm đầu.`,
        },
        {
          stepIndex: 3,
          promptLabel: "Bước 3: Tính $Q_3$ ứng với mốc $\\frac{3n}{4}$ rồi suy ra $\\Delta_Q = Q_3 - Q_1$",
          placeholder: "Nhập kết quả ΔQ",
          expectedAnswer: String(iqr),
          hintTex: `Ta có $\\frac{3n}{4} = ${m1 + m2} = m_1 + m_2 \\Rightarrow Q_3 = ${u3}$, từ đó lấy $Q_3 - Q_1$.`,
        },
      ],
      fullModelSolutionTex:
        `**Bài trình bày mẫu chuẩn 10/10đ (SGK Kết nối tri thức):**\n` +
        `- Cỡ mẫu: $n = ${m1} + ${m2} + ${m3} = ${n}$.\n` +
        `- Vì $\\frac{n}{4} = ${m1}$ bằng đúng tần số nhóm $[${u1}; ${u2})$ nên $Q_1 = ${q1}$.\n` +
        `- Vì $\\frac{3n}{4} = ${m1 + m2} = ${m1} + ${m2}$ bằng tổng tần số hai nhóm đầu nên $Q_3 = ${q3}$.\n` +
        `- Vậy khoảng tứ phân vị là $\\Delta_Q = Q_3 - Q_1 = ${q3} - ${q1} = ${iqr}$.`,
      deductionWarnings: warnings,
    };
  }

  if (kind === "dijkstra_shortest_path") {
    const wAC = cleanSeedInt(seed, 2, 5, 1);
    const wCB = cleanSeedInt(seed, 1, 3, 2);
    const wAB = wAC + wCB + cleanSeedInt(seed, 1, 3, 3); // đường trực tiếp A->B dài hơn A->C->B!
    const wBD = cleanSeedInt(seed, 3, 6, 4);
    const wCD = wCB + wBD + cleanSeedInt(seed, 2, 4, 5);
    const bestB = wAC + wCB;
    const bestD = bestB + wBD;

    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex:
        `Cho mạng lưới giao thông gồm 4 đỉnh $A, B, C, D$ với trọng số các cạnh hai chiều: ` +
        `$AC = ${wAC},\\ CB = ${wCB},\\ AB = ${wAB},\\ BD = ${wBD},\\ CD = ${wCD}$. ` +
        `Dùng bảng thuật toán **Dijkstra** trên giấy nháp để tìm độ dài đường đi ngắn nhất từ $A$ đến $D$.`,
      steps: [
        {
          stepIndex: 1,
          promptLabel: "Bước 1: Đỉnh kề $A$ có nhãn tạm nhỏ nhất được cố định đầu tiên có khoảng cách bằng bao nhiêu?",
          placeholder: "Nhập nhãn nhỏ nhất ở bước 1",
          expectedAnswer: String(wAC),
          hintTex: `Từ $A$ ($d[A]=0$) đi trực tiếp tới $C$ là $${wAC}$ và tới $B$ là $${wAB}$ nên cố định đỉnh $C$ với nhãn nhỏ nhất.`,
        },
        {
          stepIndex: 2,
          promptLabel: "Bước 2: Sau khi đi qua $C$, nhãn ngắn nhất mới của đỉnh $B$ là $d[B] = \\min(AB,\\ d[C] + CB)$ bằng bao nhiêu?",
          placeholder: "Nhập nhãn d[B] sau cập nhật",
          expectedAnswer: String(bestB),
          hintTex: `So sánh đường thẳng $AB = ${wAB}$ với đường vòng qua $C$: $d[C] + CB = ${wAC} + ${wCB}$.`,
        },
        {
          stepIndex: 3,
          promptLabel: "Bước 3: Chốt độ dài đường đi ngắn nhất từ $A$ đến $D$ là $d[D]$ bằng bao nhiêu?",
          placeholder: "Nhập tổng độ dài ngắn nhất",
          expectedAnswer: String(bestD),
          hintTex: `So sánh nhánh $A \\to C \\to D$ ($${wAC} + ${wCD}$) với nhánh $A \\to C \\to B \\to D$ ($d[B] + ${wBD}$).`,
        },
      ],
      fullModelSolutionTex:
        `**Bài trình bày mẫu chuẩn 10/10đ (Thuật toán Dijkstra):**\n` +
        `- Khởi tạo: $d[A] = 0,\\ d[B] = +\\infty,\\ d[C] = +\\infty,\\ d[D] = +\\infty$.\n` +
        `- **Bước 1**: Từ $A$, cập nhật $d[C] = ${wAC},\\ d[B] = ${wAB}$. Chọn đỉnh nhãn nhỏ nhất $C$ ($d[C] = ${wAC}$).\n` +
        `- **Bước 2**: Từ $C$, cập nhật $d[B] = \\min(${wAB},\\ ${wAC} + ${wCB}) = ${bestB}$ và $d[D] = ${wAC} + ${wCD} = ${wAC + wCD}$. Cố định $B$ ($d[B] = ${bestB}$).\n` +
        `- **Bước 3**: Từ $B$, cập nhật $d[D] = \\min(${wAC + wCD},\\ ${bestB} + ${wBD}) = ${bestD}$.\n` +
        `- **Kết luận**: Đường đi ngắn nhất từ $A$ đến $D$ là $A \\to C \\to B \\to D$ với tổng độ dài bằng $${bestD}$.`,
      deductionWarnings: warnings,
    };
  }

  if (kind === "bayes_conditional") {
    const r1 = cleanSeedInt(seed, 2, 4, 1);
    const b1 = 5 - r1; // tổng hộp 1 = 5
    const r2 = 5 - r1; // để P(Đỏ) = 0.5*(r1/5) + 0.5*(r2/5) = 0.5 luôn tròn đẹp!
    const b2 = 5 - r2;
    const pRedPct = 50;
    const pBox1GivenRed = Number((r1 / 5).toFixed(2));

    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex:
        `Hộp I có $${r1}$ viên bi đỏ và $${b1}$ viên bi xanh; Hộp II có $${r2}$ viên bi đỏ và $${b2}$ viên bi xanh. ` +
        `Chọn ngẫu nhiên $1$ hộp (đồng khả năng) rồi lấy ngẫu nhiên $1$ viên bi từ hộp đó. ` +
        `Biết viên bi lấy ra có màu đỏ, tính xác suất để viên bi đó được lấy từ Hộp I.`,
      steps: [
        {
          stepIndex: 1,
          promptLabel: "Bước 1: Tính xác suất lấy được bi đỏ từ riêng Hộp I là $P(\\text{Đ} \\mid H_1)$ (số thập phân)",
          placeholder: "VD: 0,6",
          expectedAnswer: String(pBox1GivenRed).replace(".", ","),
          acceptedAliases: [`${r1}/5`],
          hintTex: `Hộp I có $${r1}$ bi đỏ trên tổng số $5$ viên bi $\\Rightarrow P(\\text{Đ} \\mid H_1) = \\frac{${r1}}{5}$.`,
        },
        {
          stepIndex: 2,
          promptLabel: "Bước 2: Áp dụng công thức xác suất toàn phần, tính $P(\\text{Đ})$ của cả phép thử",
          placeholder: "VD: 0,5",
          expectedAnswer: "0,5",
          acceptedAliases: ["1/2", "50%", String(pRedPct / 100)],
          hintTex: `$P(\\text{Đ}) = P(H_1)P(\\text{Đ} \\mid H_1) + P(H_2)P(\\text{Đ} \\mid H_2) = 0,5\\cdot\\frac{${r1}}{5} + 0,5\\cdot\\frac{${r2}}{5}$.`,
        },
        {
          stepIndex: 3,
          promptLabel: "Bước 3: Áp dụng công thức Bayes tính $P(H_1 \\mid \\text{Đ}) = \\frac{P(H_1)\\cdot P(\\text{Đ} \\mid H_1)}{P(\\text{Đ})}$",
          placeholder: "Nhập xác suất (VD: 0,6)",
          expectedAnswer: String(pBox1GivenRed).replace(".", ","),
          acceptedAliases: [`${r1}/5`],
          hintTex: `Lấy nhánh thuận $0,5 \\cdot \\frac{${r1}}{5}$ chia cho mẫu số $P(\\text{Đ}) = 0,5$.`,
        },
      ],
      fullModelSolutionTex:
        `**Bài trình bày mẫu chuẩn 10/10đ (Công thức Bayes):**\n` +
        `- Gọi $H_1, H_2$ là biến cố chọn Hộp I, Hộp II ($P(H_1) = P(H_2) = 0,5$) và $Đ$ là biến cố lấy được bi đỏ.\n` +
        `- Ta có $P(Đ|H_1) = \\frac{${r1}}{5} = ${String(pBox1GivenRed).replace(".", ",")}$ và $P(Đ|H_2) = \\frac{${r2}}{5}$.\n` +
        `- Theo công thức xác suất toàn phần: $P(Đ) = 0,5\\cdot\\frac{${r1}}{5} + 0,5\\cdot\\frac{${r2}}{5} = 0,5$.\n` +
        `- Theo công thức Bayes: $P(H_1|Đ) = \\frac{P(H_1)P(Đ|H_1)}{P(Đ)} = \\frac{0,5 \\cdot ${String(pBox1GivenRed).replace(".", ",")}}{0,5} = ${String(pBox1GivenRed).replace(".", ",")}$.`,
      deductionWarnings: warnings,
    };
  }

  if (kind === "oxyz_plane_dist") {
    const x0 = cleanSeedInt(seed, 1, 4, 1);
    const y0 = -cleanSeedInt(seed, 1, 3, 2);
    const z0 = cleanSeedInt(seed, 1, 4, 3);
    const targetDist = cleanSeedInt(seed, 2, 6, 4);
    // Vector pháp tuyến (2; -2; 1) có độ dài đúng bằng sqrt(4 + 4 + 1) = 3!
    const baseVal = 2 * x0 - 2 * y0 + z0;
    const dConst = 3 * targetDist - baseVal;
    const signStr = dConst >= 0 ? `+ ${dConst}` : `- ${Math.abs(dConst)}`;

    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex:
        `Trong không gian $Oxyz$, cho điểm $I(${x0};\\ ${y0};\\ ${z0})$ và mặt phẳng $(P): 2x - 2y + z ${signStr} = 0$. ` +
        `Tính bán kính $R$ của mặt cầu tâm $I$ tiếp xúc với mặt phẳng $(P)$.`,
      steps: [
        {
          stepIndex: 1,
          promptLabel: "Bước 1: Tính độ dài vectơ pháp tuyến $|\\vec{n}_P| = \\sqrt{2^2 + (-2)^2 + 1^2}$",
          placeholder: "Nhập độ dài vectơ pháp tuyến",
          expectedAnswer: "3",
          hintTex: `$\\vec{n}_P = (2; -2; 1) \\Rightarrow |\\vec{n}_P| = \\sqrt{4 + 4 + 1}$.`,
        },
        {
          stepIndex: 2,
          promptLabel: "Bước 2: Tính giá trị tuyệt đối ở tử số $|2x_I - 2y_I + z_I + d|$",
          placeholder: "Nhập tử số dương",
          expectedAnswer: String(3 * targetDist),
          hintTex: `Thay tọa độ $I(${x0}; ${y0}; ${z0})$ vào vế trái phương trình $(P)$ rồi lấy trị tuyệt đối.`,
        },
        {
          stepIndex: 3,
          promptLabel: "Bước 3: Chốt bán kính mặt cầu tiếp xúc $R = d(I, (P))$",
          placeholder: "Nhập bán kính R",
          expectedAnswer: String(targetDist),
          hintTex: `Chia tử số vừa tìm ở Bước 2 cho mẫu số $|\\vec{n}_P| = 3$.`,
        },
      ],
      fullModelSolutionTex:
        `**Bài trình bày mẫu chuẩn 10/10đ (Hình tọa độ Oxyz):**\n` +
        `- Mặt phẳng $(P)$ có vectơ pháp tuyến $\\vec{n}_P = (2; -2; 1)$ với $|\\vec{n}_P| = \\sqrt{2^2 + (-2)^2 + 1^2} = 3$.\n` +
        `- Vì mặt cầu tâm $I$ tiếp xúc với $(P)$ nên bán kính mặt cầu là:\n` +
        `$$R = d(I, (P)) = \\frac{|2\\cdot(${x0}) - 2\\cdot(${y0}) + (${z0}) ${signStr}|}{3} = \\frac{${3 * targetDist}}{3} = ${targetDist}.$$`,
      deductionWarnings: warnings,
    };
  }

  if (kind === "linear_opt_profit") {
    const k = cleanSeedInt(seed, 2, 5, 1);
    const totalSum = 2 * k + 2; // VD k=2 -> x+y <= 6, 2x+y <= 10 => đỉnh B(4; 2)
    const bound2 = 3 * k + 4;
    const bx = bound2 - totalSum; // k + 2
    const by = totalSum - bx; // k
    const pA = 4;
    const pB = 3;
    const maxF = pA * bx + pB * by;

    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex:
        `Một xưởng sản xuất $x$ sản phẩm loại I (lãi $${pA}$ triệu/SP) và $y$ sản phẩm loại II (lãi $${pB}$ triệu/SP) mỗi ngày ` +
        `với hệ ràng buộc $\\begin{cases} x \\ge 0,\\ y \\ge 0 \\\\ x + y \\le ${totalSum} \\\\ 2x + y \\le ${bound2} \\end{cases}$. ` +
        `Tìm lợi nhuận lớn nhất $F_{\\max}$ (triệu đồng) trong ngày.`,
      steps: [
        {
          stepIndex: 1,
          promptLabel: `Bước 1: Giải hệ giao điểm hai đường biên $x + y = ${totalSum}$ và $2x + y = ${bound2}$, tìm hoành độ $x_B$`,
          placeholder: "Nhập hoành độ giao điểm",
          expectedAnswer: String(bx),
          hintTex: `Lấy phương trình thứ hai trừ phương trình thứ nhất vế theo vế được ngay $x_B = ${bound2} - ${totalSum}$.`,
        },
        {
          stepIndex: 2,
          promptLabel: "Bước 2: Suy ra tung độ $y_B$ của đỉnh giao điểm $B(x_B; y_B)$",
          placeholder: "Nhập tung độ giao điểm",
          expectedAnswer: String(by),
          hintTex: `Thay $x_B = ${bx}$ vào $x + y = ${totalSum} \\Rightarrow y_B = ${totalSum} - ${bx}$.`,
        },
        {
          stepIndex: 3,
          promptLabel: "Bước 3: Đối chiếu $F(x; y) = 4x + 3y$ tại các đỉnh và chốt lợi nhuận cực đại $F_{\\max}$",
          placeholder: "Nhập lợi nhuận lớn nhất (triệu đồng)",
          expectedAnswer: String(maxF),
          hintTex: `Tính $F(${bx}; ${by}) = 4\\cdot ${bx} + 3\\cdot ${by}$ và so với hai đỉnh trên trục tọa độ.`,
        },
      ],
      fullModelSolutionTex:
        `**Bài trình bày mẫu chuẩn 10/10đ (Quy hoạch tuyến tính):**\n` +
        `- Miền nghiệm $\\Omega$ là tứ giác lồi $OABC$ với các đỉnh: $O(0; 0),\\ A(${bound2 / 2}; 0)$ (hoặc giao trục hoành), $B(${bx}; ${by}),\\ C(0; ${totalSum})$.\n` +
        `- Hàm mục tiêu lợi nhuận $F(x; y) = 4x + 3y$ đạt giá trị lớn nhất tại đỉnh $B(${bx}; ${by})$ với $F_{\\max} = 4\\cdot ${bx} + 3\\cdot ${by} = ${maxF}$ (triệu đồng).`,
      deductionWarnings: warnings,
    };
  }

  if (kind === "sat_desmos_vertex") {
    const h = cleanSeedInt(seed, 2, 7, 1);
    const m = cleanSeedInt(seed, 3, 9, 2);
    const bCoef = 2 * h;
    const cCoef = h * h + m;

    return {
      templateCode,
      seed,
      title,
      dangLabel,
      promptTex:
        `For the quadratic function $g(x) = x^2 - ${bCoef}x + ${cCoef}$, the minimum value is $m$ achieved at $x = h$. ` +
        `Solve step-by-step to find $h + m$.`,
      steps: [
        {
          stepIndex: 1,
          promptLabel: "Step 1: Find the x-coordinate of the vertex $h = -\\frac{b}{2a}$",
          placeholder: "Enter h",
          expectedAnswer: String(h),
          hintTex: `Here $a = 1$ and $b = -${bCoef}$, so $h = \\frac{${bCoef}}{2}$.`,
        },
        {
          stepIndex: 2,
          promptLabel: "Step 2: Evaluate the minimum value $m = g(h)$",
          placeholder: "Enter minimum value m",
          expectedAnswer: String(m),
          hintTex: `Substitute $x = ${h}$ into $g(x) = (x - ${h})^2 + ${m}$.`,
        },
        {
          stepIndex: 3,
          promptLabel: "Step 3: Compute the requested SPR sum $h + m$",
          placeholder: "Enter h + m",
          expectedAnswer: String(h + m),
          hintTex: `Add Step 1 ($h = ${h}$) and Step 2 ($m = ${m}$).`,
        },
      ],
      fullModelSolutionTex:
        `**Full 800-Level Solution:**\n` +
        `- Complete the square: $g(x) = (x - ${h})^2 + ${m} \\ge ${m}$ for all real $x$.\n` +
        `- Thus the minimum value $m = ${m}$ occurs at $h = ${h}$, giving $h + m = ${h + m}$.`,
      deductionWarnings: warnings,
    };
  }

  // Mặc định & cubic_extrema / trig_root_count / geometry_dihedral: Khuôn hàm số bậc ba y = x^3 - 3*p*x^2 + c
  const p = cleanSeedInt(seed, 1, 4, 1);
  const c = cleanSeedInt(seed, 5, 15, 2);
  const xMax = 0;
  const xMin = 2 * p;
  const yMax = c;
  const yMin = xMin ** 3 - 3 * p * xMin ** 2 + c; // 8p^3 - 12p^3 + c = c - 4p^3
  const sumExtrema = yMax + yMin;

  return {
    templateCode,
    seed,
    title,
    dangLabel,
    promptTex:
      `Cho hàm số bậc ba $y = x^3 - ${3 * p}x^2 + ${c}$, hãy trình bày ra giấy nháp để tìm hai điểm cực trị và tính tổng giá trị cực đại với giá trị cực tiểu $y_{\\text{CĐ}} + y_{\\text{CT}}$.`,
    steps: [
      {
        stepIndex: 1,
        promptLabel: `Bước 1: Giải phương trình $y' = 3x^2 - ${6 * p}x = 0$, tìm nghiệm dương $x_2 > 0$`,
        placeholder: "Nhập nghiệm dương x₂ (VD: 4)",
        expectedAnswer: String(xMin),
        hintTex: `Đặt $3x(x - ${2 * p}) = 0 \\Rightarrow$ hai nghiệm là $x_1 = 0$ và $x_2 > 0$.`,
      },
      {
        stepIndex: 2,
        promptLabel: `Bước 2: Tính giá trị cực tiểu $y_{\\text{CT}} = y(${xMin})$`,
        placeholder: "Nhập giá trị cực tiểu",
        expectedAnswer: String(yMin),
        hintTex: `Thay $x = ${xMin}$ vào hàm số gốc: $(${xMin})^3 - ${3 * p}\\cdot(${xMin})^2 + ${c}$.`,
      },
      {
        stepIndex: 3,
        promptLabel: `Bước 3: Cộng với $y_{\\text{CĐ}} = y(${xMax}) = ${yMax}$ để chốt tổng $y_{\\text{CĐ}} + y_{\\text{CT}}$`,
        placeholder: "Nhập tổng hai giá trị cực trị",
        expectedAnswer: String(sumExtrema),
        hintTex: `Lấy $y_{\\text{CĐ}} = ${yMax}$ cộng với $y_{\\text{CT}} = ${yMin}$ vừa tính ở Bước 2.`,
      },
    ],
    fullModelSolutionTex:
      `**Bài trình bày mẫu chuẩn 10/10đ:**\n` +
      `- Tập xác định: $D = \\mathbb{R}$.\n` +
      `- Đạo hàm: $y' = 3x^2 - ${6 * p}x$; $y' = 0 \\Leftrightarrow x = 0$ hoặc $x = ${xMin}$.\n` +
      `- Xét dấu $y'$: hàm số đồng biến trên $(-\\infty; 0)$ và $(${xMin}; +\\infty)$; nghịch biến trên $(0; ${xMin})$.\n` +
      `- Hàm số đạt cực đại tại $x = 0 \\Rightarrow y_{\\text{CĐ}} = ${yMax}$; đạt cực tiểu tại $x = ${xMin} \\Rightarrow y_{\\text{CT}} = ${yMin}$.\n` +
      `- Vậy $y_{\\text{CĐ}} + y_{\\text{CT}} = ${yMax} + (${yMin}) = ${sumExtrema}$.`,
    deductionWarnings: warnings,
  };
}

export function evaluateScaffoldEssayStepV4(input: {
  templateCode: string;
  seed?: number;
  stepIndex: 1 | 2 | 3;
  studentInput: string;
  customTemplate?: any;
  db?: SqliteDbLike;
}): {
  passed: boolean;
  stepIndex: 1 | 2 | 3;
  feedbackText: string;
  stepHintTex: string | null;
  twin: GeneratedScaffoldEssayTwinV4;
} {
  const twin = generateDynamicScaffoldEssayBySeedV4(input.templateCode, input.seed ?? 1, input.customTemplate, input.db);
  const stepDef = twin.steps.find((s) => s.stepIndex === input.stepIndex) ?? twin.steps[0]!;
  const cleanStudent = String(input.studentInput ?? "").trim();

  if (!cleanStudent) {
    return {
      passed: false,
      stepIndex: stepDef.stepIndex,
      feedbackText: "Em hãy tính trên nháp rồi điền kết quả của bước này trước nhé.",
      stepHintTex: stepDef.hintTex,
      twin,
    };
  }

  const candidates = [stepDef.expectedAnswer, ...(stepDef.acceptedAliases ?? [])];
  const matched = candidates.some((ans) => {
    if (isShortAnswerMatch(cleanStudent, ans)) return true;
    const nStu = normalizeShortMathAnswer(cleanStudent);
    const nAns = normalizeShortMathAnswer(ans);
    return Boolean(nStu.normalizedText && nStu.normalizedText === nAns.normalizedText);
  });

  if (matched) {
    return {
      passed: true,
      stepIndex: stepDef.stepIndex,
      feedbackText: `✓ Chính xác Bước ${stepDef.stepIndex}! Em chuyển sang chốt bước kế tiếp.`,
      stepHintTex: null,
      twin,
    };
  }

  return {
    passed: false,
    stepIndex: stepDef.stepIndex,
    feedbackText: `Chưa khớp ở Bước ${stepDef.stepIndex} — em xem gợi ý nhỏ bên dưới để tự chỉnh lại trên nháp nhé (hệ thống không giải hộ ngay để em nhớ sâu).`,
    stepHintTex: stepDef.hintTex,
    twin,
  };
}

// ============================================================================
// 3. KHỞI TẠO LƯỢC ĐỒ SQLITE V4 & GIEO ĐẦY ĐỦ 8 KHÓA HỌC + SỔ TAY CÔNG THỨC 48 TRANG
// ============================================================================
export function ensureClassroomV4SchemaAndSeed(db: SqliteDbLike, opts?: { force?: boolean }): void {
  if (!opts?.force && v4InitializedDbs.has(db as unknown as object)) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS course_v4_chapters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      chapter_code TEXT UNIQUE NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      stage_label TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      is_elective_chuyen_de INTEGER NOT NULL DEFAULT 0,
      always_enabled_for_graduation INTEGER NOT NULL DEFAULT 0,
      formula_topic_codes_json TEXT NOT NULL DEFAULT '[]',
      weekly_day_pattern TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_course_v4_chapters_course
      ON course_v4_chapters(course_id, position);

    CREATE TABLE IF NOT EXISTS lesson_v4_blueprints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      lesson_code TEXT UNIQUE NOT NULL,
      chapter_code TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      tier1_sgk_summary TEXT NOT NULL DEFAULT '',
      is_elective_chuyen_de INTEGER NOT NULL DEFAULT 0,
      dang_list_json TEXT NOT NULL DEFAULT '[]',
      mandatory_pack_json TEXT NOT NULL DEFAULT '[]',
      extra_filter_tags_json TEXT NOT NULL DEFAULT '[]',
      scaffold_essay_templates_json TEXT NOT NULL DEFAULT '[]',
      formula_card_codes_json TEXT NOT NULL DEFAULT '[]',
      video_url TEXT NOT NULL DEFAULT '',
      pdf_one_page_url TEXT NOT NULL DEFAULT '',
      casio_skill_codes_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published',
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_lesson_v4_blueprints_course
      ON lesson_v4_blueprints(course_id, position);

    CREATE TABLE IF NOT EXISTS course_v4_pacing_stations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      station_code TEXT UNIQUE NOT NULL,
      week_number INTEGER NOT NULL DEFAULT 1,
      session_index INTEGER NOT NULL DEFAULT 1,
      station_kind TEXT NOT NULL DEFAULT 'lesson',
      domain_tag TEXT NOT NULL DEFAULT 'algebra',
      title TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 45,
      target_lesson_code TEXT NOT NULL DEFAULT '',
      mandatory INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_course_v4_pacing_course
      ON course_v4_pacing_stations(course_id, week_number, session_index);

    CREATE TABLE IF NOT EXISTS formula_handbook_v4_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic_code TEXT UNIQUE NOT NULL,
      topic_number INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      grade_scope TEXT NOT NULL DEFAULT '',
      chapter_tags_json TEXT NOT NULL DEFAULT '[]',
      formulas_tex_json TEXT NOT NULL DEFAULT '[]',
      casio_tip_tex TEXT NOT NULL DEFAULT '',
      fast_trick_note TEXT NOT NULL DEFAULT '',
      is_kntt_verified INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS student_course_v4_prefs (
      student_key TEXT NOT NULL,
      course_id INTEGER NOT NULL,
      include_chuyen_de INTEGER NOT NULL DEFAULT 1,
      current_week INTEGER NOT NULL DEFAULT 1,
      completed_sessions INTEGER NOT NULL DEFAULT 0,
      expected_sessions INTEGER NOT NULL DEFAULT 3,
      updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (student_key, course_id)
    );

    CREATE TABLE IF NOT EXISTS student_essay_step_attempts_v4 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_key TEXT NOT NULL,
      course_id INTEGER NOT NULL DEFAULT 0,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      template_code TEXT NOT NULL,
      seed INTEGER NOT NULL DEFAULT 1,
      step1_passed INTEGER NOT NULL DEFAULT 0,
      step2_passed INTEGER NOT NULL DEFAULT 0,
      step3_passed INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      UNIQUE(student_key, course_id, lesson_id, template_code, seed)
    );

    CREATE TABLE IF NOT EXISTS question_error_reports_v4 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER,
      student_email TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL DEFAULT 0,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      question_id INTEGER NOT NULL DEFAULT 0,
      question_code TEXT NOT NULL DEFAULT '',
      question_source TEXT NOT NULL DEFAULT 'lesson_pack',
      reason_code TEXT NOT NULL DEFAULT 'wrong_answer',
      note TEXT NOT NULL DEFAULT '',
      prompt_snapshot_tex TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 0,
      resolved_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_question_error_reports_status
      ON question_error_reports_v4(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS course_v4_store_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS course_v4_meta (
      course_id INTEGER PRIMARY KEY,
      canonical_key TEXT UNIQUE NOT NULL,
      summary_four_lines_json TEXT NOT NULL DEFAULT '[]',
      ai_scan_monthly_quota INTEGER NOT NULL DEFAULT 15,
      weekly_schedule_label TEXT NOT NULL DEFAULT '',
      default_include_chuyen_de INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Nâng cấp an toàn các cột V4.1 cho DB hiện hữu trên máy chủ Debian 2
  const chCols = getCols(db, "course_v4_chapters");
  if (!chCols.has("admin_customized")) {
    db.exec("ALTER TABLE course_v4_chapters ADD COLUMN admin_customized INTEGER NOT NULL DEFAULT 0");
  }
  const bpCols = getCols(db, "lesson_v4_blueprints");
  if (!bpCols.has("scene_timeline_json")) {
    db.exec("ALTER TABLE lesson_v4_blueprints ADD COLUMN scene_timeline_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!bpCols.has("key_formulas_tex_json")) {
    db.exec("ALTER TABLE lesson_v4_blueprints ADD COLUMN key_formulas_tex_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!bpCols.has("is_free_preview")) {
    db.exec("ALTER TABLE lesson_v4_blueprints ADD COLUMN is_free_preview INTEGER NOT NULL DEFAULT 0");
  }
  if (!bpCols.has("admin_customized")) {
    db.exec("ALTER TABLE lesson_v4_blueprints ADD COLUMN admin_customized INTEGER NOT NULL DEFAULT 0");
  }
  if (!bpCols.has("part_videos_json")) {
    db.exec("ALTER TABLE lesson_v4_blueprints ADD COLUMN part_videos_json TEXT NOT NULL DEFAULT '[]'");
  }
  const metaCols = getCols(db, "course_v4_meta");
  if (!metaCols.has("enable_essay_mode")) {
    db.exec("ALTER TABLE course_v4_meta ADD COLUMN enable_essay_mode INTEGER NOT NULL DEFAULT 1");
  }
  if (!metaCols.has("essay_mode_customized")) {
    db.exec("ALTER TABLE course_v4_meta ADD COLUMN essay_mode_customized INTEGER NOT NULL DEFAULT 0");
  }

  // Tự động chuẩn hóa phân loại đề, slot và video H-SCA tách bạch khỏi Tốt nghiệp THPT
  remediateHscaExamTaxonomyV41(db);

  const now = Date.now();

  // 1. Gieo 12 Chủ đề Sổ tay Công thức 48 trang (INSERT OR IGNORE để tôn trọng chỉnh sửa của Admin)
  const insertFormula = db.prepare(`
    INSERT OR IGNORE INTO formula_handbook_v4_cards (
      topic_code, topic_number, title, subtitle, grade_scope,
      chapter_tags_json, formulas_tex_json, casio_tip_tex, fast_trick_note, is_kntt_verified, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const fc of FORMULA_HANDBOOK_V4_SEEDS) {
    insertFormula.run(
      fc.topicCode,
      fc.topicNumber,
      fc.title,
      fc.subtitle,
      fc.gradeScope,
      JSON.stringify(fc.chapterTags),
      JSON.stringify(fc.formulasTex),
      fc.casioTipTex,
      fc.fastTrickNote,
      now,
    );
  }

  // 2. Đồng bộ / Khởi tạo đủ 8 Khóa học chuẩn vào bảng courses (nếu bảng courses đã có)
  if (tableExists(db, "courses")) {
    seedEightCanonicalCoursesIntoDb(db, now);
  }

  v4InitializedDbs.add(db as unknown as object);
}

function matchesCourseRowForSeed(r: any, seed: CanonicalCourseSeedV4): boolean {
  const title = String(r.title ?? "");
  if (/rỗng|empty|0\s*video|không\s*học\s*liệu|test\s*empty|lớp\s*kt\s*0512/i.test(title)) return false;
  const grade = String(r.grade ?? "");
  const seg = String(r.target_segment ?? "");
  const pk = String(r.product_kind ?? "");

  if (seed.canonicalKey === "tripwire_39k") {
    return pk === "tripwire_pack" || /vé học.*7 ngày|39\.?000|gói khởi động/i.test(title);
  }
  if (seed.canonicalKey === "toan_10_kntt") {
    return seg === "sgk_10" || (/toán\s*10/i.test(title) && /10/.test(grade));
  }
  if (seed.canonicalKey === "toan_11_kntt") {
    return seg === "sgk_11" || (/toán\s*11/i.test(title) && /11/.test(grade));
  }
  if (seed.canonicalKey === "toan_12_kntt") {
    return seg === "sgk_12" || (/toán\s*12|sgk.*12|kết nối.*12/i.test(title) && !/thpt\s*quốc\s*gia|thi\s*thử/i.test(title));
  }
  if (seed.canonicalKey === "tn_85plus_2027") {
    return seg === "tn_85plus" || /8\.5\+|bứt\s*phá\s*8/i.test(title);
  }
  if (seed.canonicalKey === "tn_thpt_2027") {
    return (
      seg === "tot_nghiep" ||
      seg === "tn_7plus" ||
      (/tốt nghiệp thpt|tn thpt|25 đề trường|kho đề thi thử tn/i.test(title) && !/8\.5\+/i.test(title))
    );
  }
  if (seed.canonicalKey === "vact_2027") {
    return seg === "dgnl_vact" || seg === "vact_20" || /v-act/i.test(title);
  }
  if (seed.canonicalKey === "hsca_2027") {
    return seg === "dgnl_hsca" || seg === "hsca_10_10" || /h-sca|đhsp/i.test(title);
  }
  if (seed.canonicalKey === "digital_sat_800") {
    return seg === "sat_math" || /digital sat|bluebook/i.test(title);
  }
  return false;
}

function findMatchingExistingCourseId(
  db: SqliteDbLike,
  seed: CanonicalCourseSeedV4,
  usedIds: Set<number>,
  commercialOnly = false,
): number | null {
  const rows = db.prepare("SELECT * FROM courses ORDER BY id ASC").all();
  const isCommercialRow = (r: any) =>
    seed.canonicalKey === "tripwire_39k" ||
    Number(r.price_vnd ?? 0) > 0 ||
    ["sgk_10", "sgk_11", "sgk_12", "tn_7plus", "tn_85plus", "tot_nghiep", "vact_20", "dgnl_vact", "hsca_10_10", "dgnl_hsca", "sat_math"].includes(
      String(r.target_segment ?? ""),
    );

  // Ưu tiên 1: preferredId đúng bản chất thương mại
  if (seed.preferredId && !usedIds.has(seed.preferredId)) {
    const exact = rows.find((r: any) => Number(r.id) === seed.preferredId);
    if (exact && matchesCourseRowForSeed(exact, seed) && isCommercialRow(exact)) {
      return Number(exact.id);
    }
  }

  // Ưu tiên 2: Khóa thương mại mở bán (price_vnd > 0 hoặc có target_segment thương mại rõ ràng — vd #28 Toán 10 thay vì #1 toán 10 0đ!)
  const commercialHits = rows.filter(
    (r: any) => !usedIds.has(Number(r.id)) && isCommercialRow(r) && matchesCourseRowForSeed(r, seed),
  );
  if (commercialHits.length > 0) {
    // Ưu tiên khóa có giá > 0 và ID mới hơn trên kệ thương mại
    commercialHits.sort((a: any, b: any) => Number(b.price_vnd > 0) - Number(a.price_vnd > 0) || Number(b.id) - Number(a.id));
    return Number(commercialHits[0].id);
  }
  if (commercialOnly) return null;

  // Ưu tiên 3: Fallback cho môi trường test chỉ có khóa 0đ
  for (const r of rows) {
    const id = Number(r.id);
    if (usedIds.has(id)) continue;
    if (matchesCourseRowForSeed(r, seed)) return id;
  }
  return null;
}

function resolveDefaultEssayModeForCanonicalKeyV43(canonicalKey: string, seedFlag?: boolean): boolean {
  if (typeof seedFlag === "boolean") return seedFlag;
  if (canonicalKey === "toan_11_kntt" || canonicalKey === "toan_10_kntt") return true;
  if (
    canonicalKey === "toan_12_kntt" ||
    canonicalKey.startsWith("tn_") ||
    canonicalKey === "vact_2027" ||
    canonicalKey === "hsca_2027" ||
    canonicalKey === "digital_sat_800"
  ) {
    return false;
  }
  return false;
}

function resolveFullChaptersForSeed(
  seed: CanonicalCourseSeedV4,
  enableEssayMode: boolean,
): CanonicalCourseSeedV4["chapters"] {
  if (seed.canonicalKey === "toan_10_kntt") {
    return buildKnttChaptersFrom130Manifest(10, seed.chapters, enableEssayMode);
  }
  if (seed.canonicalKey === "toan_11_kntt") {
    return buildKnttChaptersFrom130Manifest(11, seed.chapters, enableEssayMode);
  }
  if (seed.canonicalKey === "toan_12_kntt") {
    return buildKnttChaptersFrom130Manifest(12, seed.chapters, enableEssayMode);
  }
  return seed.chapters;
}

function seedEightCanonicalCoursesIntoDb(db: SqliteDbLike, now: number): void {
  const cCols = getCols(db, "courses");
  const hasLessonsTable = tableExists(db, "lessons");
  const lCols = getCols(db, "lessons");
  const hasBankQuestions = tableExists(db, "bank_questions");
  const bqCols = getCols(db, "bank_questions");

  // Nếu DB production đã có khóa #23 (tn_85plus) thì nạp luôn cây 9 chủ đề VDC 8.5+ cho khóa đó!
  const allCourseRows = db.prepare("SELECT * FROM courses ORDER BY id ASC").all();
  const hasExisting85Plus = allCourseRows.some(
    (r: any) =>
      String(r.target_segment ?? "") === "tn_85plus" ||
      (/8\.5\+|bứt\s*phá\s*8/i.test(String(r.title ?? "")) && Number(r.price_vnd ?? 0) > 0),
  );
  const seedsToProcess: CanonicalCourseSeedV4[] = hasExisting85Plus
    ? [...CANONICAL_COURSES_V4_SEEDS, buildExtraTn85PlusSeedV4()]
    : [...CANONICAL_COURSES_V4_SEEDS];

  const usedIds = new Set<number>();
  const existingMetaRows = db.prepare("SELECT course_id, canonical_key FROM course_v4_meta").all();
  const metaKeyToCourseId = new Map<string, number>();

  for (const m of existingMetaRows) {
    const key = String(m.canonical_key);
    const cid = Number(m.course_id);
    if (cid <= 0) continue;
    const courseRow: any = db.prepare("SELECT * FROM courses WHERE id = ? LIMIT 1").get(cid);
    if (!courseRow) continue;

    // Tự động sửa lỗi trên Production: nếu khóa thương mại (vd toan_10_kntt) từng bị gắn nhầm vào lớp nháp 0đ (#1)
    // trong khi đã có khóa thương mại mở bán (#28 price_vnd > 0), tự chuyển sang đúng khóa thương mại!
    const seedDef = seedsToProcess.find((s) => s.canonicalKey === key);
    if (seedDef && key !== "tripwire_39k" && Number(courseRow.price_vnd ?? 0) <= 0) {
      const betterCommercialId = findMatchingExistingCourseId(db, seedDef, usedIds, true);
      if (betterCommercialId && betterCommercialId !== cid) {
        db.prepare("UPDATE course_v4_meta SET course_id = ?, updated_at = ? WHERE canonical_key = ?").run(
          betterCommercialId,
          now,
          key,
        );
        db.prepare("UPDATE course_v4_chapters SET course_id = ? WHERE course_id = ? AND COALESCE(admin_customized, 0) = 0").run(
          betterCommercialId,
          cid,
        );
        db.prepare("UPDATE lesson_v4_blueprints SET course_id = ? WHERE course_id = ? AND COALESCE(admin_customized, 0) = 0").run(
          betterCommercialId,
          cid,
        );
        db.prepare("UPDATE course_v4_pacing_stations SET course_id = ? WHERE course_id = ?").run(
          betterCommercialId,
          cid,
        );
        metaKeyToCourseId.set(key, betterCommercialId);
        usedIds.add(betterCommercialId);
        continue;
      }
    }

    metaKeyToCourseId.set(key, cid);
    usedIds.add(cid);
  }

  for (const seed of seedsToProcess) {
    let courseId: number | null =
      metaKeyToCourseId.get(seed.canonicalKey) ?? findMatchingExistingCourseId(db, seed, usedIds);

    if (!courseId) {
      const colNames: string[] = ["title", "grade", "description", "price_vnd"];
      const colVals: any[] = [seed.title, seed.grade, seed.summaryFourLines.join(" "), seed.priceVnd];

      const addOpt = (col: string, val: any) => {
        if (cCols.has(col)) {
          colNames.push(col);
          colVals.push(val);
        }
      };
      addOpt("status", "published");
      addOpt("published", 1);
      addOpt("product_kind", seed.productKind);
      addOpt("target_segment", seed.targetSegment);
      addOpt("storefront_shelf", seed.storefrontShelf);
      addOpt("storefront_order", seed.storefrontOrder);
      addOpt("badge_text", seed.badgeText);
      addOpt("list_price_vnd", seed.listPriceVnd);
      addOpt("advanced_price_vnd", seed.advancedPriceVnd);
      addOpt(
        "duo_price_vnd",
        seed.productKind === "tripwire_pack" || seed.priceVnd < 99_000
          ? 0
          : Math.round((seed.priceVnd * 1.68) / 1000) * 1000,
      );
      addOpt("audience_text", seed.summaryFourLines[0]);
      addOpt("tripwire_credit_eligible", seed.canonicalKey === "tripwire_39k" ? 0 : 1);
      addOpt("created_at", now);
      addOpt("updated_at", now);

      const placeholders = colNames.map(() => "?").join(", ");
      const info = db
        .prepare(`INSERT INTO courses (${colNames.join(", ")}) VALUES (${placeholders})`)
        .run(...colVals);
      courseId = Number(info.lastInsertRowid);
    }

    usedIds.add(courseId);

    // [V5.0.1-ADVISORY] Tự động kích hoạt giá Đôi bạn cùng bàn (~-16%/bạn) cho khóa chính 1 chủ (owner_id = 0) nếu chưa cấu hình
    if (
      cCols.has("duo_price_vnd") &&
      seed.productKind !== "tripwire_pack" &&
      seed.priceVnd >= 99_000
    ) {
      const defaultDuoVnd = Math.round((seed.priceVnd * 1.68) / 1000) * 1000;
      try {
        const ownerFilter = cCols.has("owner_id") ? "AND COALESCE(owner_id, 0) = 0" : "";
        db.prepare(
          `UPDATE courses SET duo_price_vnd = ? WHERE id = ? AND COALESCE(duo_price_vnd, 0) = 0 ${ownerFilter}`,
        ).run(defaultDuoVnd, courseId);
      } catch {}
    }

    const defaultEssayInt = resolveDefaultEssayModeForCanonicalKeyV43(
      seed.canonicalKey,
      seed.defaultEnableEssayMode,
    )
      ? 1
      : 0;

    db.prepare(`
      INSERT OR IGNORE INTO course_v4_meta (
        course_id, canonical_key, summary_four_lines_json, ai_scan_monthly_quota,
        weekly_schedule_label, default_include_chuyen_de, enable_essay_mode, essay_mode_customized, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, 0, ?)
    `).run(
      courseId,
      seed.canonicalKey,
      JSON.stringify(seed.summaryFourLines),
      seed.aiScanMonthlyQuota,
      seed.weeklyScheduleLabel,
      defaultEssayInt,
      now,
    );

    // Nếu Admin chưa bấm tùy chỉnh tay công tắc Tự luận của khóa này, đồng bộ chuẩn V4.3 (Toán 12 & Gói thi = 0% Tự luận; Toán 11 = Bật)
    db.prepare(`
      UPDATE course_v4_meta
      SET enable_essay_mode = ?, summary_four_lines_json = ?, weekly_schedule_label = ?
      WHERE course_id = ? AND COALESCE(essay_mode_customized, 0) = 0
    `).run(
      defaultEssayInt,
      JSON.stringify(seed.summaryFourLines),
      seed.weeklyScheduleLabel,
      courseId,
    );

    const currentMetaRow: any = db
      .prepare("SELECT enable_essay_mode FROM course_v4_meta WHERE course_id = ? LIMIT 1")
      .get(courseId);
    const effectiveSeedEssayMode = currentMetaRow
      ? Number(currentMetaRow.enable_essay_mode ?? defaultEssayInt) === 1
      : defaultEssayInt === 1;

    const fullChapters = resolveFullChaptersForSeed(seed, effectiveSeedEssayMode);
    const expectedLessonCodes = new Set<string>();
    const expectedChapterCodes = new Set<string>();
    for (const ch of fullChapters) {
      expectedChapterCodes.add(ch.chapterCode);
      for (const ls of ch.lessons) expectedLessonCodes.add(ls.lessonCode);
    }

    // Dọn các dòng chương/bài mẫu cũ (4–5 bài mẫu V4.0 chưa được Admin sửa tay) khi nâng cấp lên đủ 130 bài KNTT & 9 Chủ đề TN THPT!
    if (fullChapters.length > 0) {
      const oldChapters = db
        .prepare("SELECT id, chapter_code, COALESCE(admin_customized, 0) AS cust FROM course_v4_chapters WHERE course_id = ?")
        .all(courseId);
      for (const oc of oldChapters) {
        if (Number(oc.cust) === 0 && !expectedChapterCodes.has(String(oc.chapter_code))) {
          db.prepare("DELETE FROM course_v4_chapters WHERE id = ?").run(Number(oc.id));
        }
      }
      const oldBps = db
        .prepare("SELECT id, lesson_code, COALESCE(admin_customized, 0) AS cust FROM lesson_v4_blueprints WHERE course_id = ?")
        .all(courseId);
      for (const ob of oldBps) {
        if (Number(ob.cust) === 0 && !expectedLessonCodes.has(String(ob.lesson_code))) {
          db.prepare("DELETE FROM lesson_v4_blueprints WHERE id = ?").run(Number(ob.id));
        }
      }
    }

    const existingLessonsInCourse = hasLessonsTable
      ? db.prepare("SELECT id, title, position FROM lessons WHERE course_id = ? ORDER BY position ASC, id ASC").all(courseId)
      : [];

    for (const ch of fullChapters) {
      const existingCh: any = db
        .prepare("SELECT id, COALESCE(admin_customized, 0) AS cust FROM course_v4_chapters WHERE chapter_code = ? LIMIT 1")
        .get(ch.chapterCode);
      if (!existingCh) {
        db.prepare(`
          INSERT INTO course_v4_chapters (
            course_id, chapter_code, position, stage_label, title, summary,
            is_elective_chuyen_de, always_enabled_for_graduation,
            formula_topic_codes_json, weekly_day_pattern, admin_customized, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        `).run(
          courseId,
          ch.chapterCode,
          ch.position,
          ch.stageLabel,
          ch.title,
          ch.summary,
          ch.isElectiveChuyenDe ? 1 : 0,
          ch.alwaysEnabledForGraduation ? 1 : 0,
          JSON.stringify(ch.formulaTopicCodes),
          ch.weeklyDayPattern,
          now,
        );
      } else if (Number(existingCh.cust) === 0) {
        db.prepare(`
          UPDATE course_v4_chapters
          SET course_id = ?, position = ?, stage_label = ?, title = ?, summary = ?,
              is_elective_chuyen_de = ?, always_enabled_for_graduation = ?,
              formula_topic_codes_json = ?, weekly_day_pattern = ?
          WHERE id = ?
        `).run(
          courseId,
          ch.position,
          ch.stageLabel,
          ch.title,
          ch.summary,
          ch.isElectiveChuyenDe ? 1 : 0,
          ch.alwaysEnabledForGraduation ? 1 : 0,
          JSON.stringify(ch.formulaTopicCodes),
          ch.weeklyDayPattern,
          Number(existingCh.id),
        );
      }

      for (const ls of ch.lessons) {
        let lessonRowId = 0;
        const normSeedTitle = ls.title.trim().toLowerCase();
        const shortSeedPrefix = normSeedTitle.split("—")[0]?.trim() ?? normSeedTitle;
        const matchedExistingLesson = existingLessonsInCourse.find((el: any) => {
          const et = String(el.title ?? "").trim().toLowerCase();
          return et === normSeedTitle || (shortSeedPrefix.length >= 6 && et.startsWith(shortSeedPrefix));
        });

        if (matchedExistingLesson) {
          lessonRowId = Number(matchedExistingLesson.id);
        } else if (hasLessonsTable) {
          const lNames = ["course_id", "title", "position"];
          const lVals: any[] = [courseId, ls.title, ls.position];
          if (lCols.has("summary")) {
            lNames.push("summary");
            lVals.push(ls.tier1SgkSummary);
          }
          if (lCols.has("duration_minutes")) {
            lNames.push("duration_minutes");
            lVals.push(45);
          }
          if (lCols.has("video_url")) {
            lNames.push("video_url");
            lVals.push(ls.videoUrl ?? "");
          }
          if (lCols.has("created_at")) {
            lNames.push("created_at");
            lVals.push(now);
          }
          if (lCols.has("updated_at")) {
            lNames.push("updated_at");
            lVals.push(now);
          }
          const lInfo = db
            .prepare(`INSERT INTO lessons (${lNames.join(", ")}) VALUES (${lNames.map(() => "?").join(", ")})`)
            .run(...lVals);
          lessonRowId = Number(lInfo.lastInsertRowid);
          existingLessonsInCourse.push({ id: lessonRowId, title: ls.title, position: ls.position });
        }

        const enrichedPack = enrichMandatoryPackFromVerifiedBank(db, {
          gradeLabel: seed.grade,
          lessonCode: ls.lessonCode,
          lessonTitle: ls.title,
          formulaTopicCode: ls.formulaCardCodes[0] ?? "CD0_NEN_TANG",
          essayTemplateCode: effectiveSeedEssayMode ? ls.essayTemplates[0]?.templateCode : undefined,
          enableEssayMode: effectiveSeedEssayMode,
          fallbackPack: ls.mandatoryPack,
          validateFn: validateKnttContentAndAnswerKeyV4,
        });

        if (hasBankQuestions) {
          const existingQCount = Number(
            db
              .prepare("SELECT COUNT(*) AS cnt FROM bank_questions WHERE grade = ? AND lesson = ?")
              .get(seed.grade, ls.title)?.cnt ?? 0,
          );
          if (existingQCount === 0) {
            for (const q of enrichedPack) {
              if (q.bankQuestionId && q.bankQuestionId > 0) continue;
              const qNames = ["grade", "lesson", "question_type", "level", "prompt_tex", "options_json", "answer_tex", "explanation_tex"];
              const qVals: any[] = [
                seed.grade,
                ls.title,
                q.questionType,
                q.level,
                q.promptTex,
                JSON.stringify(q.options),
                q.answerTex,
                q.explanationTex,
              ];
              const addQOpt = (c: string, v: any) => {
                if (bqCols.has(c)) {
                  qNames.push(c);
                  qVals.push(v);
                }
              };
              addQOpt("tags", `${ls.lessonCode},${q.dangLabel},${q.formulaTopicCode}`);
              addQOpt("status", "approved");
              addQOpt("visibility", "public");
              addQOpt("owner_id", 0);
              addQOpt("audit_count", 2);
              addQOpt("created_at", now);
              addQOpt("updated_at", now);
              try {
                db.prepare(`INSERT INTO bank_questions (${qNames.join(", ")}) VALUES (${qNames.map(() => "?").join(", ")})`).run(
                  ...qVals,
                );
              } catch {
                // ignore minimal test db schema conflict
              }
            }
          }
        }

        const existingBp: any = db
          .prepare("SELECT id, COALESCE(admin_customized, 0) AS cust FROM lesson_v4_blueprints WHERE lesson_code = ? LIMIT 1")
          .get(ls.lessonCode);

        if (!existingBp) {
          db.prepare(`
            INSERT INTO lesson_v4_blueprints (
              course_id, lesson_id, lesson_code, chapter_code, position, title,
              tier1_sgk_summary, is_elective_chuyen_de, dang_list_json, mandatory_pack_json,
              extra_filter_tags_json, scaffold_essay_templates_json, formula_card_codes_json,
              video_url, pdf_one_page_url, casio_skill_codes_json,
              scene_timeline_json, part_videos_json, key_formulas_tex_json, is_free_preview, admin_customized,
              status, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'published', ?)
          `).run(
            courseId,
            lessonRowId,
            ls.lessonCode,
            ch.chapterCode,
            ls.position,
            ls.title,
            ls.tier1SgkSummary,
            ls.isElectiveChuyenDe ? 1 : 0,
            JSON.stringify(ls.dangList),
            JSON.stringify(enrichedPack),
            JSON.stringify([seed.grade, ls.lessonCode, ...ls.formulaCardCodes]),
            JSON.stringify(ls.essayTemplates),
            JSON.stringify(ls.formulaCardCodes),
            ls.videoUrl ?? "",
            ls.pdfOnePageUrl ?? "",
            JSON.stringify(ls.casioSkillCodes),
            JSON.stringify(ls.sceneTimeline ?? []),
            JSON.stringify(ls.partVideos ?? []),
            JSON.stringify(ls.keyFormulasTex ?? []),
            ls.isFreePreview || ls.position === 1 ? 1 : 0,
            now,
          );
        } else if (Number(existingBp.cust) === 0) {
          db.prepare(`
            UPDATE lesson_v4_blueprints
            SET course_id = ?, lesson_id = ?, chapter_code = ?, position = ?, title = ?,
                tier1_sgk_summary = ?, is_elective_chuyen_de = ?, dang_list_json = ?,
                mandatory_pack_json = ?, scaffold_essay_templates_json = ?, formula_card_codes_json = ?,
                video_url = ?, pdf_one_page_url = ?, scene_timeline_json = ?, part_videos_json = ?, key_formulas_tex_json = ?,
                is_free_preview = ?
            WHERE id = ?
          `).run(
            courseId,
            lessonRowId,
            ch.chapterCode,
            ls.position,
            ls.title,
            ls.tier1SgkSummary,
            ls.isElectiveChuyenDe ? 1 : 0,
            JSON.stringify(ls.dangList),
            JSON.stringify(enrichedPack),
            JSON.stringify(ls.essayTemplates),
            JSON.stringify(ls.formulaCardCodes),
            ls.videoUrl ?? "",
            ls.pdfOnePageUrl ?? "",
            JSON.stringify(ls.sceneTimeline ?? []),
            JSON.stringify(ls.partVideos ?? []),
            JSON.stringify(ls.keyFormulasTex ?? []),
            ls.isFreePreview || ls.position === 1 ? 1 : 0,
            Number(existingBp.id),
          );
        }

        // [V4.3-VIDEO-SYNC] Đồng bộ video_url xuống bảng lessons & lesson_v10_assets khi admin_customized = 0
        if ((!existingBp || Number(existingBp.cust) === 0) && lessonRowId > 0 && ls.videoUrl) {
          if (hasLessonsTable && lCols.has("video_url")) {
            const dm = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,60})/.exec(ls.videoUrl);
            const normalizedLessonVideoUrl = dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : ls.videoUrl;
            db.prepare("UPDATE lessons SET video_url = ? WHERE id = ?").run(normalizedLessonVideoUrl, lessonRowId);
          }
          if (tableExists(db, "lesson_v10_assets")) {
            const aCols = getCols(db, "lesson_v10_assets");
            if (aCols.has("lesson_id") && aCols.has("video_local_url")) {
              const exAsset = db.prepare("SELECT lesson_id FROM lesson_v10_assets WHERE lesson_id = ? LIMIT 1").get(lessonRowId);
              if (exAsset) {
                if (aCols.has("scene_timeline_json")) {
                  db.prepare("UPDATE lesson_v10_assets SET video_local_url = ?, scene_timeline_json = ? WHERE lesson_id = ?").run(
                    ls.videoUrl,
                    JSON.stringify(ls.sceneTimeline ?? []),
                    lessonRowId,
                  );
                } else {
                  db.prepare("UPDATE lesson_v10_assets SET video_local_url = ? WHERE lesson_id = ?").run(ls.videoUrl, lessonRowId);
                }
              }
            }
          }
        }
      }
    }

      // Dọn các dòng bài mẫu V4.0 mồ côi trong bảng `lessons` (chưa có câu hỏi riêng & không còn gắn với lesson_v4_blueprints nào)
      // để Toán 11 đúng chuẩn 54 bài, Toán 12 đúng 32 bài, TN THPT đúng 9 Chủ đề, và Bài 1 Học thử trỏ đúng Bài 1 thật!
      if (hasLessonsTable && fullChapters.length > 0) {
        try {
          const hasQuestionsTbl = tableExists(db, "questions");
          const hasQuizAttemptsTbl = tableExists(db, "quiz_attempts");
          const activeBpLessonIds = new Set<number>(
            db
              .prepare("SELECT lesson_id FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_id > 0")
              .all(courseId)
              .map((r: any) => Number(r.lesson_id)),
          );
          if (activeBpLessonIds.size > 0) {
            const allCourseLessons = db
              .prepare("SELECT id FROM lessons WHERE course_id = ?")
              .all(courseId);
            for (const row of allCourseLessons) {
              const lid = Number(row.id);
              if (activeBpLessonIds.has(lid)) continue;
              const qCnt = hasQuestionsTbl
                ? Number(db.prepare("SELECT COUNT(*) AS cnt FROM questions WHERE lesson_id = ?").get(lid)?.cnt ?? 0)
                : 0;
              const attCnt = hasQuizAttemptsTbl
                ? Number(db.prepare("SELECT COUNT(*) AS cnt FROM quiz_attempts WHERE lesson_id = ?").get(lid)?.cnt ?? 0)
                : 0;
              if (qCnt === 0 && attCnt === 0) {
                db.prepare("DELETE FROM lessons WHERE id = ?").run(lid);
              } else if (lCols.has("position")) {
                db.prepare("UPDATE lessons SET position = ? WHERE id = ?").run(900 + lid, lid);
              }
            }
            // Đồng bộ lại position trên bảng `lessons` theo đúng thứ tự blueprints V4.1
            const orderedBps = db
              .prepare("SELECT lesson_id, position, title, video_url FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_id > 0 ORDER BY position ASC, id ASC")
              .all(courseId);
            orderedBps.forEach((bpRow: any, idx: number) => {
              if (lCols.has("video_url") && bpRow.video_url) {
                db.prepare("UPDATE lessons SET position = ?, video_url = CASE WHEN COALESCE(video_url, '') = '' THEN ? ELSE video_url END WHERE id = ?").run(
                  idx + 1,
                  String(bpRow.video_url),
                  Number(bpRow.lesson_id),
                );
              } else {
                db.prepare("UPDATE lessons SET position = ? WHERE id = ?").run(idx + 1, Number(bpRow.lesson_id));
              }
            });
          }
        } catch {
          // ignore cleanup on minimal test schemas
        }
      }

    if (seed.pacingStations.length > 0) {
      const expectedStationCodes = new Set(seed.pacingStations.map((s) => s.stationCode));
      const existingStations = db
        .prepare("SELECT id, station_code FROM course_v4_pacing_stations WHERE course_id = ?")
        .all(courseId) as Array<{ id: number; station_code: string }>;
      for (const es of existingStations) {
        if (!expectedStationCodes.has(String(es.station_code))) {
          db.prepare("DELETE FROM course_v4_pacing_stations WHERE id = ?").run(Number(es.id));
        }
      }
      for (const st of seed.pacingStations) {
        db.prepare(`
          INSERT INTO course_v4_pacing_stations (
            course_id, station_code, week_number, session_index, station_kind,
            domain_tag, title, duration_minutes, target_lesson_code, mandatory, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(station_code) DO UPDATE SET
            course_id = excluded.course_id,
            week_number = excluded.week_number,
            session_index = excluded.session_index,
            station_kind = excluded.station_kind,
            domain_tag = excluded.domain_tag,
            title = excluded.title,
            duration_minutes = excluded.duration_minutes,
            target_lesson_code = excluded.target_lesson_code,
            mandatory = excluded.mandatory,
            updated_at = excluded.updated_at
        `).run(
          courseId,
          st.stationCode,
          st.weekNumber,
          st.sessionIndex,
          st.stationKind,
          st.domainTag,
          st.title,
          st.durationMinutes,
          st.targetLessonCode,
          st.mandatory ? 1 : 0,
          now,
        );
      }
    }
  }

  // V5.1: Tự động nâng cấp 2 video đồ thị đã căn chỉnh chuẩn giao điểm 1080p trên DB hiện hữu
  try {
    const fixedVideoPairs: Array<[string, string]> = [
      ["1xfCuRacif2tv5R2jmlaedTCPCIXCpxUT", "19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L"],
      ["1fWXcEOJ3ZPg-pZYecQ7C5jPKdnEYRGEf", "1QQmEc26raAGhr-FhvjJsGxJEGi7k4JXC"],
    ];
    for (const [oldId, newId] of fixedVideoPairs) {
      if (tableExists(db, "lesson_v4_blueprints")) {
        db.prepare(
          "UPDATE lesson_v4_blueprints SET video_url = REPLACE(video_url, ?, ?) WHERE video_url LIKE ?",
        ).run(oldId, newId, `%${oldId}%`);
      }
      if (tableExists(db, "lessons") && getCols(db, "lessons").has("video_url")) {
        db.prepare(
          "UPDATE lessons SET video_url = REPLACE(video_url, ?, ?) WHERE video_url LIKE ?",
        ).run(oldId, newId, `%${oldId}%`);
      }
      if (tableExists(db, "solution_videos") && getCols(db, "solution_videos").has("video_url")) {
        db.prepare(
          "UPDATE solution_videos SET video_url = REPLACE(video_url, ?, ?) WHERE video_url LIKE ?",
        ).run(oldId, newId, `%${oldId}%`);
      }
    }
  } catch {}

  // Chạy đồng bộ gắn đủ 20/20 đề vào course_exam_items sau khi 8 khóa đã được đảm bảo tồn tại
  remediateHscaExamTaxonomyV41(db);
}

// ============================================================================
// 4. TỰ ĐỘNG ÁNH XẠ KHÓA VÉ 39.000Đ (COURSE 21 / tripwire_pack) SANG KHÓA MỤC TIÊU
// ============================================================================
export function extractStudentGradeCodeV42(rawGrade?: string | null): "10" | "11" | "12" | null {
  const g = String(rawGrade ?? "").trim();
  if (!g) return null;
  if (/(?:^|\D)10(?:\D|$)/.test(g) && !/(?:^|\D)(?:11|12)(?:\D|$)/.test(g)) return "10";
  if (/(?:^|\D)11(?:\D|$)/.test(g) && !/(?:^|\D)(?:10|12)(?:\D|$)/.test(g)) return "11";
  if (/(?:^|\D)12(?:\D|$)/.test(g) && !/(?:^|\D)(?:10|11)(?:\D|$)/.test(g)) return "12";
  if (/^ôn\s*thi/i.test(g)) return "12";
  return null;
}

export function resolveEffectiveStudyCourseIdV4(
  db: SqliteDbLike,
  requestedCourseId: number,
  studentId?: number | null,
  studentGradeHint?: string | null,
): { effectiveCourseId: number; redirectedFromTripwire: boolean; tripwireCourseId: number | null } {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(requestedCourseId || 0);
  if (cid <= 0 || !tableExists(db, "courses")) {
    return { effectiveCourseId: cid, redirectedFromTripwire: false, tripwireCourseId: null };
  }

  const row = db.prepare("SELECT * FROM courses WHERE id = ? LIMIT 1").get(cid);
  if (!row) {
    return { effectiveCourseId: cid, redirectedFromTripwire: false, tripwireCourseId: null };
  }

  const isTripwire =
    String(row.product_kind ?? "") === "tripwire_pack" ||
    /vé học.*7 ngày|gói khởi động|39\.?000/i.test(String(row.title ?? ""));
  if (!isTripwire) {
    return { effectiveCourseId: cid, redirectedFromTripwire: false, tripwireCourseId: null };
  }

  const directBpCnt = tableExists(db, "lesson_v4_blueprints")
    ? Number(db.prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(cid)?.cnt ?? 0)
    : 0;
  if (directBpCnt >= 4) {
    return { effectiveCourseId: cid, redirectedFromTripwire: false, tripwireCourseId: null };
  }

  let prefTarget = "";
  if (studentId) {
    // V5.1: Đọc thống nhất từ student_tripwire_targets (nguồn chính của Phòng đề) trước, fallback sang student_tripwire_preferences
    if (tableExists(db, "student_tripwire_targets")) {
      const tRow = db
        .prepare("SELECT target_key FROM student_tripwire_targets WHERE student_id = ? LIMIT 1")
        .get(studentId);
      if (tRow?.target_key) prefTarget = String(tRow.target_key).trim().toLowerCase();
    }
    if (!prefTarget && tableExists(db, "student_tripwire_preferences")) {
      const pref = db
        .prepare("SELECT target_key FROM student_tripwire_preferences WHERE student_id = ? LIMIT 1")
        .get(studentId);
      if (pref?.target_key) prefTarget = String(pref.target_key).trim().toLowerCase();
    }
  }

  let gradeCode = extractStudentGradeCodeV42(studentGradeHint);
  let studentExamBlob = "";
  let studentLearningMode = "roadmap";
  if (studentId && tableExists(db, "students")) {
    const sCols = getCols(db, "students");
    const selectCols = ["grade"];
    for (const optCol of ["exam_interests", "upcoming_exam_kind", "purpose", "learning_mode"]) {
      if (sCols.has(optCol)) selectCols.push(optCol);
    }
    const s = db.prepare(`SELECT ${selectCols.join(", ")} FROM students WHERE id = ? LIMIT 1`).get(studentId);
    if (s?.grade && !gradeCode) gradeCode = extractStudentGradeCodeV42(String(s.grade));
    studentExamBlob = [s?.exam_interests, s?.upcoming_exam_kind, s?.purpose].filter(Boolean).join(" ").toLowerCase();
    if (s?.learning_mode) studentLearningMode = String(s.learning_mode);
  }
  const effectiveGrade = gradeCode ?? "12";

  if (!prefTarget) {
    if (effectiveGrade === "12" && /h-?sca|đhsp|sư phạm/i.test(studentExamBlob)) prefTarget = "hsca";
    else if (effectiveGrade === "12" && /v-?act|đgnl|đhqg/i.test(studentExamBlob)) prefTarget = "vact";
    else if ((effectiveGrade === "11" || effectiveGrade === "12") && /\bsat\b|bluebook/i.test(studentExamBlob)) prefTarget = "sat";
    else if (effectiveGrade === "12" && studentLearningMode === "exam_only") prefTarget = "tn";
    else prefTarget = "sgk";
  }

  // V5.1: Cho phép Vé 7 ngày (39k) chọn trực tiếp bất kỳ 1 trong 7 khóa học (Toán 10, 11, 12, TN THPT, V-ACT, H-SCA, Digital SAT)
  const desiredKey: CanonicalCourseSeedV4["canonicalKey"] =
    prefTarget === "toan_10" || prefTarget === "sgk_10"
      ? "toan_10_kntt"
      : prefTarget === "toan_11" || prefTarget === "sgk_11"
        ? "toan_11_kntt"
        : prefTarget === "toan_12" || prefTarget === "sgk_12"
          ? "toan_12_kntt"
          : prefTarget === "tn" || prefTarget === "tn_7plus" || prefTarget === "tn_85plus"
            ? "tn_thpt_2027"
            : prefTarget === "vact" || prefTarget === "vact_20"
              ? "vact_2027"
              : prefTarget === "hsca" || prefTarget === "hsca_10_10"
                ? "hsca_2027"
                : prefTarget === "sat" || prefTarget === "sat_math"
                  ? "digital_sat_800"
                  : effectiveGrade === "10"
                    ? "toan_10_kntt"
                    : effectiveGrade === "11"
                      ? "toan_11_kntt"
                      : "toan_12_kntt";

  // Ưu tiên 1: Ánh xạ chính xác qua course_v4_meta (không bao giờ rơi nhầm vào lớp nháp 0đ như #18!)
  const meta = db
    .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = ? LIMIT 1")
    .get(desiredKey);
  if (meta?.course_id && Number(meta.course_id) !== cid) {
    return {
      effectiveCourseId: Number(meta.course_id),
      redirectedFromTripwire: true,
      tripwireCourseId: cid,
    };
  }

  // Ưu tiên 2: Khóa SGK thương mại (price_vnd > 0) đúng khối lớp
  if (tableExists(db, "lessons")) {
    const gradeLike = `%Lớp ${effectiveGrade}%`;
    const richSgk = db
      .prepare(`
        SELECT c.id, COUNT(l.id) AS lcnt
        FROM courses c
        JOIN lessons l ON l.course_id = c.id
        WHERE c.id != ?
          AND COALESCE(c.product_kind, '') = 'course_2tier'
          AND COALESCE(c.price_vnd, 0) > 0
          AND c.grade LIKE ?
        GROUP BY c.id
        ORDER BY lcnt DESC, c.id DESC
        LIMIT 1
      `)
      .get(cid, gradeLike);
    if (richSgk?.id && Number(richSgk.lcnt) > 0) {
      return {
        effectiveCourseId: Number(richSgk.id),
        redirectedFromTripwire: true,
        tripwireCourseId: cid,
      };
    }
  }

  const fallback = db
    .prepare(
      "SELECT id FROM courses WHERE id != ? AND COALESCE(product_kind, '') != 'tripwire_pack' AND COALESCE(price_vnd, 0) > 0 ORDER BY id DESC LIMIT 1",
    )
    .get(cid);
  if (fallback?.id) {
    return {
      effectiveCourseId: Number(fallback.id),
      redirectedFromTripwire: true,
      tripwireCourseId: cid,
    };
  }

  return { effectiveCourseId: cid, redirectedFromTripwire: false, tripwireCourseId: null };
}

// ============================================================================
// 5. TRUY VẤN DỮ LIỆU V4 CHO FOCUS MODE PLAYER, SẢNH TRÊN LỚP 2 VÙNG & ADMIN 1-1
// ============================================================================
export function getCourseV4StudyPayload(
  db: SqliteDbLike,
  opts: {
    courseId: number;
    lessonId?: number | null;
    lessonTitle?: string | null;
    studentKey?: string;
    compactForPlayer?: boolean;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(opts.courseId || 0);
  const sKey = opts.studentKey || "guest";

  const metaRow = db.prepare("SELECT * FROM course_v4_meta WHERE course_id = ? LIMIT 1").get(cid);
  const prefRow = db
    .prepare("SELECT * FROM student_course_v4_prefs WHERE student_key = ? AND course_id = ? LIMIT 1")
    .get(sKey, cid);
  const includeChuyenDe = prefRow ? Number(prefRow.include_chuyen_de) === 1 : true;

  const chapters = db
    .prepare("SELECT * FROM course_v4_chapters WHERE course_id = ? ORDER BY position ASC, id ASC")
    .all(cid)
    .map((ch: any) => ({
      id: Number(ch.id),
      chapterCode: String(ch.chapter_code),
      position: Number(ch.position),
      stageLabel: String(ch.stage_label ?? ""),
      title: String(ch.title),
      summary: String(ch.summary ?? ""),
      isElectiveChuyenDe: Number(ch.is_elective_chuyen_de) === 1,
      alwaysEnabledForGraduation: Number(ch.always_enabled_for_graduation) === 1,
      formulaTopicCodes: safeJson<string[]>(ch.formula_topic_codes_json, []),
      weeklyDayPattern: String(ch.weekly_day_pattern ?? ""),
      adminCustomized: Number(ch.admin_customized ?? 0) === 1,
    }));

  const blueprints = db
    .prepare("SELECT * FROM lesson_v4_blueprints WHERE course_id = ? ORDER BY position ASC, id ASC")
    .all(cid)
    .map((bp: any) => ({
      id: Number(bp.id),
      lessonId: Number(bp.lesson_id),
      lessonCode: String(bp.lesson_code),
      chapterCode: String(bp.chapter_code),
      position: Number(bp.position),
      title: String(bp.title),
      tier1SgkSummary: String(bp.tier1_sgk_summary ?? ""),
      isElectiveChuyenDe: Number(bp.is_elective_chuyen_de) === 1,
      dangList: safeJson<Array<{ code: string; title: string; focusNote: string }>>(bp.dang_list_json, []),
      mandatoryPack: safeJson<any[]>(bp.mandatory_pack_json, []),
      scaffoldEssayTemplates: safeJson<DynamicEssayTemplateSeedV4[]>(bp.scaffold_essay_templates_json, []),
      formulaCardCodes: safeJson<string[]>(bp.formula_card_codes_json, []),
      videoUrl: String(bp.video_url ?? ""),
      pdfOnePageUrl: String(bp.pdf_one_page_url ?? ""),
      sceneTimeline: safeJson<Array<{ scene: number; label: string; startSec: number; endSec: number; durationSec: number }>>(
        bp.scene_timeline_json,
        [],
      ),
      partVideos: safeJson<
        Array<{
          partIndex: number;
          totalParts: number;
          videoCode: string;
          title: string;
          videoUrl: string;
          durationSec: number;
          sceneTimeline: Array<{ scene: number; label: string; startSec: number; endSec: number; durationSec: number }>;
        }>
      >(bp.part_videos_json, []),
      keyFormulasTex: safeJson<string[]>(bp.key_formulas_tex_json, []),
      isFreePreview: Number(bp.is_free_preview ?? (Number(bp.position) === 1 ? 1 : 0)) === 1,
      adminCustomized: Number(bp.admin_customized ?? 0) === 1,
      status: String(bp.status ?? "published"),
    }));

  const activeBp =
    blueprints.find((b) => opts.lessonId && b.lessonId === Number(opts.lessonId)) ??
    blueprints.find(
      (b) =>
        opts.lessonTitle &&
        b.title.trim().toLowerCase() === String(opts.lessonTitle).trim().toLowerCase(),
    ) ??
    blueprints[0] ??
    null;

  // Khử lỗi chia mẫu số % tiến độ cho học sinh Ban Xã hội khi tắt Chuyên đề học tập
  // (Riêng Chủ đề 9B TN THPT có alwaysEnabledForGraduation = true luôn tính!)
  const chapterMap = new Map(chapters.map((c) => [c.chapterCode, c]));
  const countableBlueprints = blueprints.filter((b) => {
    const ch = chapterMap.get(b.chapterCode);
    if (ch?.alwaysEnabledForGraduation) return true;
    if (!includeChuyenDe && (b.isElectiveChuyenDe || ch?.isElectiveChuyenDe)) return false;
    return true;
  });

  // Thẻ công thức ngữ cảnh của bài đang học + toàn bộ cuốn 48 trang
  const allFormulaCards = db
    .prepare("SELECT * FROM formula_handbook_v4_cards ORDER BY topic_number ASC")
    .all()
    .map((f: any) => ({
      topicCode: String(f.topic_code),
      topicNumber: Number(f.topic_number),
      title: String(f.title),
      subtitle: String(f.subtitle ?? ""),
      gradeScope: String(f.grade_scope ?? ""),
      chapterTags: safeJson<string[]>(f.chapter_tags_json, []),
      formulasTex: safeJson<Array<{ label: string; tex: string; note?: string }>>(f.formulas_tex_json, []),
      casioTipTex: String(f.casio_tip_tex ?? ""),
      fastTrickNote: String(f.fast_trick_note ?? ""),
    }));

  const activeFormulaCodes = new Set(activeBp?.formulaCardCodes ?? []);
  const contextualFormulaCards =
    activeFormulaCodes.size > 0
      ? allFormulaCards.filter((f) => activeFormulaCodes.has(f.topicCode))
      : allFormulaCards.slice(0, 3);

  const canonicalKeyStr = String(metaRow?.canonical_key ?? "");
  const fallbackEssayDefault = resolveDefaultEssayModeForCanonicalKeyV43(canonicalKeyStr);
  const enableEssayMode = metaRow
    ? Number(metaRow.enable_essay_mode ?? (fallbackEssayDefault ? 1 : 0)) === 1
    : fallbackEssayDefault;

  if (!enableEssayMode && activeBp && !activeBp.adminCustomized) {
    activeBp.mandatoryPack = activeBp.mandatoryPack.filter((q: any) => String(q?.questionType ?? "") !== "essay");
    activeBp.scaffoldEssayTemplates = [];
  }

  const activeEssayTwins = enableEssayMode
    ? (activeBp?.scaffoldEssayTemplates ?? []).map((tpl) =>
        generateDynamicScaffoldEssayBySeedV4(tpl.templateCode, 1, tpl, db),
      )
    : [];

  const pacingStations = db
    .prepare("SELECT * FROM course_v4_pacing_stations WHERE course_id = ? ORDER BY week_number ASC, session_index ASC")
    .all(cid)
    .map((st: any) => ({
      stationCode: String(st.station_code),
      weekNumber: Number(st.week_number),
      sessionIndex: Number(st.session_index),
      stationKind: String(st.station_kind),
      domainTag: String(st.domain_tag),
      title: String(st.title),
      durationMinutes: Number(st.duration_minutes),
      targetLessonCode: String(st.target_lesson_code),
      mandatory: Number(st.mandatory) === 1,
    }));

  const completedSessions = Number(prefRow?.completed_sessions ?? 0);
  const expectedSessions = Number(prefRow?.expected_sessions ?? 0);
  const missedSessions = Math.max(0, expectedSessions - completedSessions);

  return {
    canonicalKey: canonicalKeyStr,
    enableEssayMode,
    essayModeCustomized: Number(metaRow?.essay_mode_customized ?? 0) === 1,
    weeklyScheduleLabel: String(metaRow?.weekly_schedule_label ?? "3 buổi/tuần"),
    aiScanMonthlyQuota: Number(metaRow?.ai_scan_monthly_quota ?? 15),
    includeChuyenDe,
    hasElectiveChuyenDe: blueprints.some((b) => b.isElectiveChuyenDe) || chapters.some((c) => c.isElectiveChuyenDe),
    countableLessonCount: countableBlueprints.length,
    totalLessonCount: blueprints.length,
    chapters,
    blueprints: opts.compactForPlayer
      ? blueprints.map((b) =>
          activeBp && b.id === activeBp.id
            ? b
            : { ...b, tier1SgkSummary: '', dangList: [], mandatoryPack: [], scaffoldEssayTemplates: [], keyFormulasTex: [], sceneTimeline: [], partVideos: [] },
        )
      : blueprints,
    activeBlueprint: activeBp,
    activeEssayTwins,
    contextualFormulaCards,
    allFormulaCards,
    pacingStations,
    pacingAlert: {
      completedSessions,
      expectedSessions,
      missedSessions,
      isLateForStudentBanner: missedSessions >= 1,
      isCriticalForAdminAlert: missedSessions >= 3,
      bannerText:
        missedSessions >= 1
          ? `⏰ Em đang chậm ${missedSessions} buổi so với lộ trình vượt trường 2 tuần — hôm nay ưu tiên hoàn thành bài này nhé!`
          : null,
    },
  };
}

export function getStoreSafePaymentConfigV4(db: SqliteDbLike): {
  storeSafeMode: boolean;
  returningStudentDiscountPct: number;
} {
  ensureClassroomV4SchemaAndSeed(db);
  const row = db
    .prepare("SELECT value FROM course_v4_store_config WHERE key = 'v4_store_payment_config' LIMIT 1")
    .get();
  const parsed = safeJson<{ storeSafeMode?: boolean; returningStudentDiscountPct?: number }>(row?.value, {});
  return {
    storeSafeMode: Boolean(parsed.storeSafeMode ?? false),
    returningStudentDiscountPct: Number(parsed.returningStudentDiscountPct ?? 15),
  };
}

export function setStoreSafePaymentConfigV4(
  db: SqliteDbLike,
  config: { storeSafeMode: boolean; returningStudentDiscountPct?: number },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const payload = JSON.stringify({
    storeSafeMode: Boolean(config.storeSafeMode),
    returningStudentDiscountPct: Number(config.returningStudentDiscountPct ?? 15),
  });
  db.prepare(
    "INSERT INTO course_v4_store_config (key, value, updated_at) VALUES ('v4_store_payment_config', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  ).run(payload, Date.now());
  return getStoreSafePaymentConfigV4(db);
}

export function classifyCourseEligibleGradesV42(course: {
  canonicalKey?: string;
  grade?: string;
  title?: string;
  productKind?: string;
  targetSegment?: string;
}): Array<"10" | "11" | "12"> {
  const key = String(course.canonicalKey ?? "").trim();
  const seg = String(course.targetSegment ?? "").trim().toLowerCase();
  const pk = String(course.productKind ?? "").trim().toLowerCase();
  const rawGrade = String(course.grade ?? "").trim();
  const title = String(course.title ?? "").trim();

  if (key === "tripwire_39k" || pk === "tripwire_pack" || /vé học.*7 ngày/i.test(title)) {
    return ["10", "11", "12"];
  }
  if (key === "toan_10_kntt" || seg === "sgk_10") return ["10"];
  if (key === "toan_11_kntt" || seg === "sgk_11") return ["11"];
  if (key === "digital_sat_800" || seg === "sat_math" || /\bdigital sat\b|\bsat math\b/i.test(title)) {
    return ["11", "12"];
  }
  if (
    key === "toan_12_kntt" ||
    key === "tn_thpt_2027" ||
    key === "tn_85plus_2027" ||
    key === "vact_2027" ||
    key === "hsca_2027" ||
    ["sgk_12", "tot_nghiep", "tn_7plus", "tn_85plus", "vact_20", "dgnl_vact", "hsca_10_10", "dgnl_hsca"].includes(seg)
  ) {
    return ["12"];
  }

  const hits: Array<"10" | "11" | "12"> = [];
  const combined = `${rawGrade} ${title}`;
  if (/(?:^|\D)10(?:\D|$)/.test(combined)) hits.push("10");
  if (/(?:^|\D)11(?:\D|$)/.test(combined)) hits.push("11");
  if (/(?:^|\D)12(?:\D|$)/.test(combined)) hits.push("12");
  return hits.length > 0 ? hits : ["10", "11", "12"];
}

function formatPersonalizedAudienceBadgeV42(
  gradeCode: "10" | "11" | "12",
  card: { canonicalKey: string; productKind: string; rawGrade: string; title: string },
): { personalizedGradeBadge: string; personalizedTitle: string; personalizedSummary?: string[] } {
  const cohortTag =
    gradeCode === "10" ? "Lớp 10 (2K11)" : gradeCode === "11" ? "Lớp 11 (2K10)" : "Lớp 12 (2K9)";

  if (card.canonicalKey === "tripwire_39k" || card.productKind === "tripwire_pack") {
    if (gradeCode === "10") {
      return {
        personalizedGradeBadge: `${cohortTag} · Vé học thử 7 ngày`,
        personalizedTitle: "Vé Học Thử 7 Ngày — Lộ Trình Toán 10 Kết Nối Tri Thức",
        personalizedSummary: [
          "Mở ngay Phòng Focus Mode Toán 10 KNTT trong 7 ngày đúng tiến độ trên lớp.",
          "Xem trọn Video bài giảng phân cảnh + Sổ tay công thức trượt bên cạnh.",
          "Luyện Tự luận 3 chốt bước trên nháp & câu tương tự Đổi số 1–1.",
          "Hoàn 100% phí vé vào Ví nâng cấp khi đăng ký khóa Toán 10 cả năm.",
        ],
      };
    }
    if (gradeCode === "11") {
      return {
        personalizedGradeBadge: `${cohortTag} · Vé học thử 7 ngày`,
        personalizedTitle: "Vé Học Thử 7 Ngày — Lộ Trình Toán 11 KNTT & Digital SAT",
        personalizedSummary: [
          "Mở ngay Phòng Focus Mode Toán 11 KNTT hoặc Digital SAT trong 7 ngày.",
          "Xem trọn Video bài giảng phân cảnh + Sổ tay công thức trượt bên cạnh.",
          "Luyện Tự luận 3 chốt bước trên nháp & câu tương tự Đổi số 1–1.",
          "Hoàn 100% phí vé vào Ví nâng cấp khi đăng ký khóa chính thức.",
        ],
      };
    }
    return {
      personalizedGradeBadge: `${cohortTag} · Vé học & thi thử 7 ngày`,
      personalizedTitle: "Vé Học & Thi Thử 7 Ngày — Đúng Kỳ Thi Mục Tiêu Lớp 12 Của Em",
    };
  }

  if (
    card.canonicalKey === "digital_sat_800" ||
    /10\s*[–-]\s*11\s*[–-]\s*12|lớp\s*11\s*(?:&|và)\s*lớp\s*12/i.test(card.rawGrade)
  ) {
    const suffix = card.rawGrade.includes("·")
      ? card.rawGrade.split("·").slice(1).join("·").trim()
      : "Săn điểm SAT Math 750–800";
    return {
      personalizedGradeBadge: `${cohortTag} · ${suffix}`,
      personalizedTitle: card.title,
    };
  }

  return {
    personalizedGradeBadge: card.rawGrade,
    personalizedTitle: card.title,
  };
}

export function reconcileAndCollectEnrolledCourseIdsV432(
  db: SqliteDbLike,
  studentId: number | null | undefined,
  extraCourseIds?: number[],
): number[] {
  const enrolledSet = new Set<number>(
    (extraCourseIds ?? []).map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0),
  );
  if (!studentId || studentId <= 0) return Array.from(enrolledSet);

  try {
    if (tableExists(db, "course_enrollments")) {
      const eRows = db
        .prepare("SELECT course_id FROM course_enrollments WHERE student_id = ?")
        .all(studentId);
      for (const r of eRows) {
        if (Number(r.course_id) > 0) enrolledSet.add(Number(r.course_id));
      }
    }

    let cleanEmail = "";
    if (tableExists(db, "students")) {
      const sCols = getCols(db, "students");
      if (sCols.has("email")) {
        const stu: any = db.prepare("SELECT email FROM students WHERE id = ? LIMIT 1").get(studentId);
        cleanEmail = String(stu?.email ?? "").trim().toLowerCase();
      }
      // Gom cả course_enrollments trên các dòng student trùng email (nếu mua web trước rồi đăng ký mobile sau)
      if (cleanEmail && sCols.has("email") && tableExists(db, "course_enrollments")) {
        const sibRows = db
          .prepare(
            `SELECT ce.course_id
             FROM course_enrollments ce
             JOIN students s ON s.id = ce.student_id
             WHERE LOWER(TRIM(COALESCE(s.email, ''))) = ?`,
          )
          .all(cleanEmail);
        for (const r of sibRows) {
          const cid = Number(r.course_id);
          if (cid > 0) enrolledSet.add(cid);
        }
      }
    }

    const healEnrollment = (cid: number) => {
      if (!Number.isFinite(cid) || cid <= 0) return;
      enrolledSet.add(cid);
      if (tableExists(db, "course_enrollments")) {
        const ceCols = getCols(db, "course_enrollments");
        try {
          const ex = db
            .prepare("SELECT 1 AS ok FROM course_enrollments WHERE student_id = ? AND course_id = ? LIMIT 1")
            .get(studentId, cid);
          if (!ex) {
            if (ceCols.has("granted_tier") && ceCols.has("enrolled_at")) {
              db.prepare(
                "INSERT OR IGNORE INTO course_enrollments (student_id, course_id, granted_tier, enrolled_at) VALUES (?, ?, 'advanced', ?)",
              ).run(studentId, cid, Date.now());
            } else if (ceCols.has("created_at")) {
              db.prepare(
                "INSERT OR IGNORE INTO course_enrollments (student_id, course_id, created_at) VALUES (?, ?, ?)",
              ).run(studentId, cid, Date.now());
            } else {
              db.prepare(
                "INSERT OR IGNORE INTO course_enrollments (student_id, course_id) VALUES (?, ?)",
              ).run(studentId, cid);
            }
          }
        } catch {
          // ignore schema variations
        }
      }
    };

    // Đối soát trực tiếp bảng orders (kể cả Vé 39k tripwire_pack, đơn mua lẻ, đơn đôi bạn & gói combo)
    if (tableExists(db, "orders")) {
      const oCols = getCols(db, "orders");
      if (oCols.has("status") && oCols.has("course_id")) {
        const whereParts: string[] = [];
        const params: any[] = [];
        if (oCols.has("student_id")) {
          whereParts.push("student_id = ?");
          params.push(studentId);
        }
        if (cleanEmail && oCols.has("learner_email")) {
          whereParts.push("LOWER(TRIM(COALESCE(learner_email, ''))) = ?");
          params.push(cleanEmail);
        }
        if (cleanEmail && oCols.has("partner_email")) {
          whereParts.push("LOWER(TRIM(COALESCE(partner_email, ''))) = ?");
          params.push(cleanEmail);
        }
        if (whereParts.length > 0) {
          const selBundle = oCols.has("bundle_id") ? ", bundle_id" : "";
          const paidOrders = db
            .prepare(
              `SELECT course_id${selBundle}
               FROM orders
               WHERE LOWER(COALESCE(status, '')) IN ('paid', 'fulfilled', 'completed')
                 AND (${whereParts.join(" OR ")})`,
            )
            .all(...params);
          for (const ord of paidOrders) {
            const cid = Number(ord.course_id ?? 0);
            if (cid > 0) healEnrollment(cid);
            const bid = Number(ord.bundle_id ?? 0);
            if (bid > 0 && tableExists(db, "product_bundle_items")) {
              const bItems = db
                .prepare("SELECT course_id FROM product_bundle_items WHERE bundle_id = ?")
                .all(bid);
              for (const bi of bItems) healEnrollment(Number(bi.course_id ?? 0));
            }
          }
        }
      }
    }

    // Đối soát bảng tripwire_credits (Vé Học & Thi Thử 7 Ngày 39.000đ đang còn hiệu lực)
    if (tableExists(db, "tripwire_credits") && tableExists(db, "courses")) {
      const tcCols = getCols(db, "tripwire_credits");
      const nowMs = Date.now();
      const tcWhere: string[] = [];
      const tcParams: any[] = [];
      if (tcCols.has("student_id")) {
        tcWhere.push("student_id = ?");
        tcParams.push(studentId);
      }
      if (cleanEmail && tcCols.has("buyer_email")) {
        tcWhere.push("LOWER(TRIM(COALESCE(buyer_email, ''))) = ?");
        tcParams.push(cleanEmail);
      }
      if (tcWhere.length > 0 && tcCols.has("expires_at")) {
        const activeTw = db
          .prepare(
            `SELECT id FROM tripwire_credits
             WHERE (${tcWhere.join(" OR ")})
               AND expires_at > ?
             LIMIT 1`,
          )
          .get(...tcParams, nowMs);
        if (activeTw) {
          const twCourse: any = db
            .prepare(
              "SELECT id FROM courses WHERE COALESCE(product_kind, '') = 'tripwire_pack' OR price_vnd = 39000 ORDER BY id ASC LIMIT 1",
            )
            .get();
          if (twCourse?.id) healEnrollment(Number(twCourse.id));
        }
      }
    }
    // [V5.0-CONSOLIDATE-85PLUS] Nếu học sinh từng đăng ký gói lẻ tn_85plus cũ, tự động mở khóa luôn khóa hợp nhất tn_thpt_2027 Tầng 2 (8.5–10đ)
    if (enrolledSet.size > 0 && tableExists(db, "courses") && tableExists(db, "course_v4_meta")) {
      const tnMain: any = db
        .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
        .get();
      if (tnMain?.course_id && !enrolledSet.has(Number(tnMain.course_id))) {
        for (const ecid of Array.from(enrolledSet)) {
          const crow: any = db
            .prepare("SELECT target_segment, title FROM courses WHERE id = ? LIMIT 1")
            .get(ecid);
          if (
            crow &&
            (String(crow.target_segment ?? "") === "tn_85plus" ||
              /8\.5\+|bứt\s*phá\s*8/i.test(String(crow.title ?? "")))
          ) {
            healEnrollment(Number(tnMain.course_id));
            break;
          }
        }
      }
    }
  } catch {
    // best-effort reconciliation
  }

  return Array.from(enrolledSet);
}

export function getClassroomTwoZoneLobbyV4(
  db: SqliteDbLike,
  opts: {
    studentId?: number | null;
    enrolledCourseIds?: number[];
    studentGrade?: string | null;
    targetExamHint?: string | null;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const enrolledSet = new Set<number>(
    reconcileAndCollectEnrolledCourseIdsV432(db, opts.studentId, opts.enrolledCourseIds),
  );

  let personalizedGrade = extractStudentGradeCodeV42(opts.studentGrade);
  let examPreferenceBlob = String(opts.targetExamHint ?? "").toLowerCase();
  let learningMode = "roadmap";

  if (opts.studentId) {
    if (tableExists(db, "students")) {
      const sCols = getCols(db, "students");
      const selectCols = ["grade"];
      for (const col of ["purpose", "exam_interests", "upcoming_exam_kind", "learning_mode"]) {
        if (sCols.has(col)) selectCols.push(col);
      }
      const stu = db
        .prepare(`SELECT ${selectCols.join(", ")} FROM students WHERE id = ? LIMIT 1`)
        .get(opts.studentId);
      if (stu) {
        const dbGrade = extractStudentGradeCodeV42(String(stu.grade ?? ""));
        if (dbGrade) personalizedGrade = dbGrade;
        examPreferenceBlob = [
          examPreferenceBlob,
          stu.exam_interests,
          stu.upcoming_exam_kind,
          stu.purpose,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (stu.learning_mode) learningMode = String(stu.learning_mode);
      }
    }
  }

  const metaRows = db.prepare("SELECT * FROM course_v4_meta").all();
  const metaByCourse = new Map<number, any>(metaRows.map((m: any) => [Number(m.course_id), m]));

  const allCourses = tableExists(db, "courses")
    ? db
        .prepare(
          "SELECT * FROM courses WHERE COALESCE(status, 'published') != 'archived' ORDER BY COALESCE(storefront_order, 99) ASC, id ASC",
        )
        .all()
    : [];

  const isReturningBuyer = Array.from(enrolledSet).length > 0;
  const payCfg = getStoreSafePaymentConfigV4(db);

  const zone1ActiveCourses: any[] = [];
  const zone2DiscoverCourses: any[] = [];

  for (const c of allCourses) {
    const cid = Number(c.id);
    const meta = metaByCourse.get(cid);
    const canonicalKey = String(meta?.canonical_key ?? "");
    const productKind = String(c.product_kind ?? "course_2tier");
    const rawTitle = String(c.title ?? "");
    const rawGrade = String(c.grade ?? "");
    const targetSegment = String(c.target_segment ?? "");

    const eligibleGrades = classifyCourseEligibleGradesV42({
      canonicalKey,
      grade: rawGrade,
      title: rawTitle,
      productKind,
      targetSegment,
    });

    const summaryLines = safeJson<string[]>(meta?.summary_four_lines_json, [
      String(c.description || "Lộ trình 2 tầng bám sát cấu trúc đề thi mới nhất."),
      "Học trong Phòng Focus Mode 1 việc rõ ràng, có Sổ tay công thức trượt bên cạnh.",
      "Tự luận 3 chốt bước trên nháp + Sinh câu Đổi số 1–1 khóa chặt lỗi sai.",
      "Mở học thử ngay Bài 1 miễn phí trước khi quyết định đăng ký.",
    ]);
    const lessonCntRaw = tableExists(db, "lessons")
      ? Number(db.prepare("SELECT COUNT(*) AS cnt FROM lessons WHERE course_id = ?").get(cid)?.cnt ?? 0)
      : 0;
    const v4BpCnt = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(cid)?.cnt ?? 0,
    );
    const lessonCnt = v4BpCnt > 0 ? v4BpCnt : lessonCntRaw;
    const priceVnd = Number(c.price_vnd ?? 0);
    const isTripwire = productKind === "tripwire_pack";
    const isPublishedStorefront =
      String(c.status ?? "published") === "published" &&
      String(c.storefront_shelf ?? "") !== "none" &&
      Number(c.published ?? 1) !== 0 &&
      priceVnd > 0;

    const rewritten = personalizedGrade
      ? formatPersonalizedAudienceBadgeV42(personalizedGrade, {
          canonicalKey,
          productKind,
          rawGrade,
          title: rawTitle,
        })
      : { personalizedGradeBadge: rawGrade, personalizedTitle: rawTitle };

    const cardDto = {
      courseId: cid,
      canonicalKey,
      title: rewritten.personalizedTitle,
      grade: rewritten.personalizedGradeBadge,
      eligibleGrades,
      productKind,
      badgeText: String(c.badge_text ?? ""),
      priceVnd,
      listPriceVnd: Number(c.list_price_vnd ?? priceVnd),
      returningPriceVnd:
        isReturningBuyer && !isTripwire
          ? Math.max(0, Math.round((priceVnd * (100 - payCfg.returningStudentDiscountPct)) / 100000) * 1000)
          : priceVnd,
      returningDiscountPct: isReturningBuyer && !isTripwire ? payCfg.returningStudentDiscountPct : 0,
      duoAvailable:
        Number(c.owner_id ?? 0) === 0 &&
        !isTripwire &&
        Number(c.duo_price_vnd ?? 0) > 0,
      duoPriceVnd:
        Number(c.owner_id ?? 0) === 0 && !isTripwire
          ? Number(c.duo_price_vnd ?? 0)
          : 0,
      summaryFourLines: (rewritten.personalizedSummary ?? summaryLines).slice(0, 4),
      weeklyScheduleLabel: String(meta?.weekly_schedule_label ?? "3 buổi/tuần"),
      aiScanMonthlyQuota: Number(meta?.ai_scan_monthly_quota ?? 15),
      lessonCount: lessonCnt,
      freeTrialFirstLesson: true,
      enrolled: enrolledSet.has(cid),
      tier2IntegratedLabel:
        canonicalKey === "tn_thpt_2027"
          ? "Tích hợp 2 tầng: Tầng 1 Chắc 8.0đ + Tầng 2 Chinh phục 8.5–10đ (20 Video 9 Chủ đề)"
          : null,
      v5AdaptiveSummary: (() => {
        try {
          if (!opts.studentId || !tableExists(db, "classroom_v5_diagnostic_attempts")) return null;
          const sKeyV5 = `sid:${opts.studentId}`;
          const diag: any = db
            .prepare(
              `SELECT baseline_score_10, mode, submitted_at
               FROM classroom_v5_diagnostic_attempts
               WHERE student_key = ? AND course_id = ? AND status = 'submitted'
               ORDER BY submitted_at DESC LIMIT 1`,
            )
            .get(sKeyV5, cid);
          const mRows = tableExists(db, "classroom_v5_topic_mastery")
            ? db
                .prepare(
                  `SELECT lesson_id, lesson_code, topic_title, current_pct, band, position
                   FROM classroom_v5_topic_mastery
                   WHERE student_key = ? AND course_id = ?
                   ORDER BY position ASC`,
                )
                .all(sKeyV5, cid)
            : [];
          const leaveRow: any = tableExists(db, "classroom_v5_entitlement_leaves")
            ? db
                .prepare(
                  `SELECT status, paused_at, auto_resume_at, requested_days
                   FROM classroom_v5_entitlement_leaves
                   WHERE student_id = ? AND course_id = ? AND status = 'paused'
                   ORDER BY id DESC LIMIT 1`,
                )
                .get(opts.studentId, cid)
            : null;
          if (!diag && mRows.length === 0 && !leaveRow) {
            return {
              hasDiagnostic: false,
              needsDiagnosticGate: !isTripwire,
              isPaused: false,
            };
          }
          const avgPct =
            mRows.length > 0
              ? mRows.reduce((acc: number, r: any) => acc + Number(r.current_pct ?? 0), 0) / mRows.length
              : Number(diag?.baseline_score_10 ?? 0) * 10;
          const baseline10 = Number(Number(diag?.baseline_score_10 ?? avgPct / 10).toFixed(2));
          const current10 = Number(Math.max(baseline10, avgPct / 10).toFixed(2));
          const delta10 = Number((current10 - baseline10).toFixed(2));
          const redTopics = mRows.filter((r: any) => r.band === "red");
          const amberTopics = mRows.filter((r: any) => r.band === "amber");
          const greenTopics = mRows.filter((r: any) => r.band === "green");
          const priorityTopic = redTopics[0] ?? amberTopics[0] ?? mRows[0] ?? null;
          return {
            hasDiagnostic: Boolean(diag),
            diagnosticMode: diag ? String(diag.mode ?? "full") : null,
            needsDiagnosticGate: !diag && !isTripwire,
            baselineScore10: baseline10,
            currentProjectedScore10: current10,
            deltaScore10: delta10,
            redCount: redTopics.length,
            amberCount: amberTopics.length,
            greenCount: greenTopics.length,
            totalTopics: mRows.length || lessonCnt,
            nextPriorityLessonId: priorityTopic ? Number(priorityTopic.lesson_id ?? 0) : null,
            nextPriorityTopicTitle: priorityTopic ? String(priorityTopic.topic_title ?? "") : null,
            isPaused: Boolean(leaveRow),
            autoResumeAt: leaveRow ? Number(leaveRow.auto_resume_at ?? 0) : null,
          };
        } catch {
          return null;
        }
      })(),
    };

    if (enrolledSet.has(cid)) {
      zone1ActiveCourses.push(cardDto);
    } else if (isPublishedStorefront) {
      // Đã cá nhân hóa khối lớp (10 / 11 / 12) => CHỈ hiện khóa đúng đối tượng của học sinh đó!
      if (personalizedGrade && !eligibleGrades.includes(personalizedGrade)) {
        continue;
      }
      zone2DiscoverCourses.push(cardDto);
    }
  }

  // Sắp xếp ưu tiên đúng mục tiêu kỳ thi / chế độ học của học sinh trong cùng khối lớp
  if (personalizedGrade) {
    const scoreCourseRelevance = (card: any): number => {
      const k = String(card.canonicalKey || "");
      let score = 0;
      if (k === `toan_${personalizedGrade}_kntt`) {
        score += learningMode === "exam_only" ? 25 : 60;
      }
      if (k === "tn_thpt_2027" || k === "tn_85plus_2027") {
        score += learningMode === "exam_only" ? 55 : 40;
        if (/thpt|tốt nghiệp|tn_thpt/i.test(examPreferenceBlob)) score += 35;
      }
      if (k === "vact_2027" && /v-?act|đgnl|đhqg/i.test(examPreferenceBlob)) score += 90;
      if (k === "hsca_2027" && /h-?sca|đhsp|sư phạm/i.test(examPreferenceBlob)) score += 90;
      if (k === "digital_sat_800" && /\bsat\b|bluebook/i.test(examPreferenceBlob)) score += 90;
      if (card.productKind === "tripwire_pack") score += isReturningBuyer ? -20 : 20;
      return score;
    };
    zone2DiscoverCourses.sort((a, b) => scoreCourseRelevance(b) - scoreCourseRelevance(a));
  }

  const personalizedAudienceLabel =
    personalizedGrade === "10"
      ? "Lớp 10 (2K11)"
      : personalizedGrade === "11"
        ? "Lớp 11 (2K10)"
        : personalizedGrade === "12"
          ? "Lớp 12 (2K9)"
          : null;

  return {
    isReturningBuyer,
    storeSafeMode: payCfg.storeSafeMode,
    returningStudentDiscountPct: payCfg.returningStudentDiscountPct,
    personalizedGrade,
    personalizedAudienceLabel,
    zone1ActiveCourses,
    zone2DiscoverCourses,
  };
}

export function reportQuestionErrorV4(
  db: SqliteDbLike,
  input: {
    studentId?: number | null;
    studentEmail?: string;
    courseId?: number;
    lessonId?: number;
    questionId?: number;
    questionCode?: string;
    questionSource?: string;
    reasonCode?: string;
    note?: string;
    promptSnapshotTex?: string;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const now = Date.now();
  const note = String(input.note ?? "").trim();
  const reason = String(input.reasonCode ?? "wrong_answer").trim() || "wrong_answer";

  const info = db
    .prepare(`
      INSERT INTO question_error_reports_v4 (
        student_id, student_email, course_id, lesson_id, question_id, question_code,
        question_source, reason_code, note, prompt_snapshot_tex, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `)
    .run(
      input.studentId ?? null,
      String(input.studentEmail ?? "").trim(),
      Number(input.courseId ?? 0),
      Number(input.lessonId ?? 0),
      Number(input.questionId ?? 0),
      String(input.questionCode ?? ""),
      String(input.questionSource ?? "lesson_pack"),
      reason,
      note || "Học sinh báo kiểm tra lại đề/đáp án câu này.",
      String(input.promptSnapshotTex ?? "").slice(0, 2000),
      now,
    );

  return {
    ok: true,
    reportId: Number(info.lastInsertRowid),
    message: "Đã gửi báo lỗi đề/đáp án trực tiếp về hộp thư Thầy Đông. Cảm ơn em đã phản hồi!",
  };
}

export function toggleStudentChuyenDePrefV4(
  db: SqliteDbLike,
  input: { studentKey: string; courseId: number; includeChuyenDe: boolean },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const now = Date.now();
  db.prepare(`
    INSERT INTO student_course_v4_prefs (student_key, course_id, include_chuyen_de, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(student_key, course_id)
    DO UPDATE SET include_chuyen_de = excluded.include_chuyen_de, updated_at = excluded.updated_at
  `).run(input.studentKey, Number(input.courseId), input.includeChuyenDe ? 1 : 0, now);

  return getCourseV4StudyPayload(db, {
    courseId: Number(input.courseId),
    studentKey: input.studentKey,
  });
}

// ============================================================================
// 6. QUẢN TRỊ ĐỐI XỨNG 1–1 ADMIN STUDIO V4.1 ("MUSE LÀM GÌ – ADMIN CHỈNH ĐƯỢC CÁI ĐÓ")
// ============================================================================
export function adminGetCourseV4StudioTree(db: SqliteDbLike, courseId: number) {
  ensureClassroomV4SchemaAndSeed(db);
  const payload = getCourseV4StudyPayload(db, { courseId, studentKey: "owner_preview" });
  const payCfg = getStoreSafePaymentConfigV4(db);
  const courseRow: any = tableExists(db, "courses")
    ? db.prepare("SELECT id, title, grade, product_kind, target_segment, price_vnd, list_price_vnd FROM courses WHERE id = ? LIMIT 1").get(Number(courseId))
    : null;
  return {
    ...payload,
    courseMeta: courseRow
      ? {
          id: Number(courseRow.id),
          title: String(courseRow.title ?? ""),
          grade: String(courseRow.grade ?? "Lớp 12"),
          productKind: String(courseRow.product_kind ?? "course_2tier"),
          targetSegment: String(courseRow.target_segment ?? ""),
          priceVnd: Number(courseRow.price_vnd ?? 0),
          listPriceVnd: Number(courseRow.list_price_vnd ?? 0),
        }
      : null,
    paymentConfig: payCfg,
  };
}

export function adminSetCourseEssayModeV4(
  db: SqliteDbLike,
  input: { courseId: number; enableEssayMode: boolean },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  if (cid <= 0) throw new Error("Thiếu mã khóa học cần bật/tắt chế độ Tự luận.");
  const flag = input.enableEssayMode ? 1 : 0;
  const now = Date.now();
  const existing = db.prepare("SELECT course_id FROM course_v4_meta WHERE course_id = ? LIMIT 1").get(cid);
  if (existing) {
    db.prepare(
      "UPDATE course_v4_meta SET enable_essay_mode = ?, essay_mode_customized = 1, updated_at = ? WHERE course_id = ?",
    ).run(flag, now, cid);
  } else {
    db.prepare(`
      INSERT INTO course_v4_meta (
        course_id, canonical_key, summary_four_lines_json, ai_scan_monthly_quota,
        weekly_schedule_label, default_include_chuyen_de, enable_essay_mode, essay_mode_customized, updated_at
      ) VALUES (?, ?, '[]', 15, '3 buổi/tuần', 1, ?, 1, ?)
    `).run(cid, `custom_course_${cid}`, flag, now);
  }
  return {
    ok: true,
    courseId: cid,
    enableEssayMode: Boolean(flag),
    essayModeCustomized: true,
  };
}

export function adminUpsertChapterV4(
  db: SqliteDbLike,
  input: {
    courseId: number;
    chapterCode?: string;
    position?: number;
    stageLabel?: string;
    title: string;
    summary?: string;
    isElectiveChuyenDe?: boolean;
    alwaysEnabledForGraduation?: boolean;
    formulaTopicCodes?: string[];
    weeklyDayPattern?: string;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  const title = String(input.title ?? "").trim();
  if (!cid || !title) throw new Error("Vui lòng chọn khóa học và nhập tên Chương / Chặng.");

  const check = validateKnttContentAndAnswerKeyV4({
    questionType: "essay",
    promptTex: `${title}\n${input.summary ?? ""}`,
    answerTex: "ok",
    hasEssayScaffold: true,
  });
  if (!check.ok) {
    throw new Error(`Chặn lưu Chương do vi phạm chuẩn KNTT: ${check.errors.join(" | ")}`);
  }

  const existingCount = Number(
    db.prepare("SELECT COUNT(*) AS cnt FROM course_v4_chapters WHERE course_id = ?").get(cid)?.cnt ?? 0,
  );
  const chapterCode =
    String(input.chapterCode ?? "").trim() || `C${cid}_CH${existingCount + 1}_${Date.now().toString().slice(-4)}`;
  const position = Number(input.position ?? existingCount + 1);
  const now = Date.now();

  db.prepare(`
    INSERT INTO course_v4_chapters (
      course_id, chapter_code, position, stage_label, title, summary,
      is_elective_chuyen_de, always_enabled_for_graduation,
      formula_topic_codes_json, weekly_day_pattern, admin_customized, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(chapter_code) DO UPDATE SET
      course_id = excluded.course_id,
      position = excluded.position,
      stage_label = excluded.stage_label,
      title = excluded.title,
      summary = excluded.summary,
      is_elective_chuyen_de = excluded.is_elective_chuyen_de,
      always_enabled_for_graduation = excluded.always_enabled_for_graduation,
      formula_topic_codes_json = excluded.formula_topic_codes_json,
      weekly_day_pattern = excluded.weekly_day_pattern,
      admin_customized = 1,
      updated_at = excluded.updated_at
  `).run(
    cid,
    chapterCode,
    position,
    String(input.stageLabel ?? `Chương ${position}`),
    title,
    String(input.summary ?? ""),
    input.isElectiveChuyenDe ? 1 : 0,
    input.alwaysEnabledForGraduation ? 1 : 0,
    JSON.stringify(input.formulaTopicCodes ?? []),
    String(input.weeklyDayPattern ?? "3 buổi/tuần"),
    now,
  );

  return { ok: true, chapterCode, position };
}

export function adminDeleteChapterV4(
  db: SqliteDbLike,
  input: { courseId: number; chapterCode: string },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  const code = String(input.chapterCode ?? "").trim();
  if (!cid || !code) throw new Error("Thiếu mã Chương cần xóa.");

  const lessonsInChapter = Number(
    db
      .prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ? AND chapter_code = ?")
      .get(cid, code)?.cnt ?? 0,
  );
  if (lessonsInChapter > 0) {
    throw new Error(`Chương này đang có ${lessonsInChapter} bài học — vui lòng chuyển hoặc xóa các bài trong chương trước.`);
  }
  db.prepare("DELETE FROM course_v4_chapters WHERE course_id = ? AND chapter_code = ?").run(cid, code);
  return { ok: true, deletedChapterCode: code };
}

export function adminReorderChapterV4(
  db: SqliteDbLike,
  input: { courseId: number; chapterCode: string; direction: "up" | "down" },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  const rows = db
    .prepare("SELECT id, chapter_code, position FROM course_v4_chapters WHERE course_id = ? ORDER BY position ASC, id ASC")
    .all(cid);
  const idx = rows.findIndex((r: any) => String(r.chapter_code) === String(input.chapterCode));
  if (idx < 0) return { ok: false };
  const swapIdx = input.direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= rows.length) return { ok: true };

  const copy = [...rows];
  const tmp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = tmp;

  copy.forEach((r: any, i) => {
    db.prepare("UPDATE course_v4_chapters SET position = ?, admin_customized = 1, updated_at = ? WHERE id = ?").run(
      i + 1,
      Date.now(),
      Number(r.id),
    );
  });
  return { ok: true };
}

export function adminUpsertLessonV4Blueprint(
  db: SqliteDbLike,
  input: {
    courseId: number;
    lessonCode: string;
    chapterCode: string;
    lessonId?: number;
    position?: number;
    title: string;
    tier1SgkSummary: string;
    isElectiveChuyenDe?: boolean;
    isFreePreview?: boolean;
    dangList?: Array<{ code: string; title: string; focusNote: string }>;
    mandatoryPack?: any[];
    scaffoldEssayTemplates?: DynamicEssayTemplateSeedV4[];
    formulaCardCodes?: string[];
    videoUrl?: string;
    pdfOnePageUrl?: string;
    sceneTimeline?: Array<{ scene?: number; label: string; startSec: number; endSec?: number; durationSec?: number }>;
    partVideos?: Array<{
      partIndex?: number;
      totalParts?: number;
      videoCode?: string;
      title: string;
      videoUrl: string;
      durationSec?: number;
      sceneTimeline?: Array<{ scene?: number; label: string; startSec: number; endSec?: number; durationSec?: number }>;
    }>;
    keyFormulasTex?: string[];
    publish?: boolean;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const title = String(input.title ?? "").trim();
  if (!title) throw new Error("Tên bài học không được để trống.");

  const pack = Array.isArray(input.mandatoryPack) ? input.mandatoryPack : [];
  const templates = Array.isArray(input.scaffoldEssayTemplates) ? input.scaffoldEssayTemplates : [];
  const formulas = Array.isArray(input.keyFormulasTex)
    ? input.keyFormulasTex.map((s) => String(s ?? "").trim()).filter(Boolean)
    : [];
  const timeline = Array.isArray(input.sceneTimeline)
    ? input.sceneTimeline.map((sc, i) => {
        const startSec = Math.max(0, Number(sc.startSec ?? 0));
        const endSec = Math.max(startSec, Number(sc.endSec ?? startSec + 60));
        return {
          scene: Number(sc.scene ?? i + 1),
          label: String(sc.label ?? `Phân cảnh ${i + 1}`).trim(),
          startSec,
          endSec,
          durationSec: Math.max(0, endSec - startSec),
        };
      })
    : [];
  const normalizedPartVideos = Array.isArray(input.partVideos)
    ? input.partVideos
        .filter((pv) => String(pv?.videoUrl ?? "").trim().length > 0 || String(pv?.title ?? "").trim().length > 0)
        .map((pv, idx, arr) => ({
          partIndex: Number(pv.partIndex ?? idx + 1),
          totalParts: Number(pv.totalParts ?? arr.length),
          videoCode: String(pv.videoCode ?? `${input.lessonCode}_P${idx + 1}`).trim(),
          title: String(pv.title ?? `Phần ${idx + 1}`).trim(),
          videoUrl: String(pv.videoUrl ?? "").trim(),
          durationSec: Math.max(0, Number(pv.durationSec ?? 0)),
          sceneTimeline: Array.isArray(pv.sceneTimeline)
            ? pv.sceneTimeline.map((sc, si) => {
                const s0 = Math.max(0, Number(sc.startSec ?? 0));
                const e0 = Math.max(s0, Number(sc.endSec ?? s0 + 60));
                return {
                  scene: Number(sc.scene ?? si + 1),
                  label: String(sc.label ?? `Phân cảnh ${si + 1}`).trim(),
                  startSec: s0,
                  endSec: e0,
                  durationSec: Math.max(0, e0 - s0),
                };
              })
            : [],
        }))
    : undefined;

  // Chạy cổng kiểm duyệt KNTT (0 cf + đủ đáp án) trước khi cho phép xuất bản!
  const allErrors: string[] = [];
  const summaryCheck = validateKnttContentAndAnswerKeyV4({
    questionType: "essay",
    promptTex: `${title}\n${input.tier1SgkSummary ?? ""}\n${formulas.join("\n")}`,
    answerTex: "ok",
    hasEssayScaffold: true,
  });
  if (!summaryCheck.ok) {
    allErrors.push(...summaryCheck.errors);
  }
  for (let i = 0; i < pack.length; i++) {
    const q = pack[i];
    const res = validateKnttContentAndAnswerKeyV4({
      questionType: q?.questionType,
      promptTex: q?.promptTex,
      options: q?.options,
      answerTex: q?.answerTex,
      explanationTex: q?.explanationTex,
      hasEssayScaffold: Boolean(q?.essayTemplateCode) || templates.length > 0,
    });
    if (!res.ok) {
      allErrors.push(`Câu #${i + 1}: ${res.errors.join(" | ")}`);
    }
  }

  if (input.publish !== false && allErrors.length > 0) {
    throw new Error(`Chặn xuất bản do vi phạm chuẩn KNTT / thiếu đáp án:\n- ${allErrors.join("\n- ")}`);
  }

  const now = Date.now();
  const cid = Number(input.courseId);
  let lessonRowId = Number(input.lessonId ?? 0);

  // Đồng bộ 1–1 trực tiếp sang bảng `lessons` để mọi luồng học sinh Web & Mobile đều thấy ngay tức khắc
  if (tableExists(db, "lessons")) {
    const lCols = getCols(db, "lessons");
    if (lessonRowId > 0) {
      const sets = ["title = ?", "position = ?"];
      const vals: any[] = [title, Number(input.position ?? 1)];
      if (lCols.has("summary")) {
        sets.push("summary = ?");
        vals.push(String(input.tier1SgkSummary ?? ""));
      }
      if (lCols.has("video_url")) {
        sets.push("video_url = ?");
        vals.push(String(input.videoUrl ?? ""));
      }
      if (lCols.has("updated_at")) {
        sets.push("updated_at = ?");
        vals.push(now);
      }
      vals.push(lessonRowId);
      db.prepare(`UPDATE lessons SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
    } else {
      const names = ["course_id", "title", "position"];
      const vals: any[] = [cid, title, Number(input.position ?? 1)];
      if (lCols.has("summary")) {
        names.push("summary");
        vals.push(String(input.tier1SgkSummary ?? ""));
      }
      if (lCols.has("video_url")) {
        names.push("video_url");
        vals.push(String(input.videoUrl ?? ""));
      }
      if (lCols.has("duration_minutes")) {
        names.push("duration_minutes");
        vals.push(45);
      }
      if (lCols.has("created_at")) {
        names.push("created_at");
        vals.push(now);
      }
      const info = db
        .prepare(`INSERT INTO lessons (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
        .run(...vals);
      lessonRowId = Number(info.lastInsertRowid);
    }
  }

  // Đồng bộ câu hỏi trong mandatoryPack vào bank_questions (nếu Admin sửa hoặc thêm mới trực tiếp trong bài)
  const syncedPack = [...pack];
  if (tableExists(db, "bank_questions")) {
    const bqCols = getCols(db, "bank_questions");
    const courseRow: any = tableExists(db, "courses")
      ? db.prepare("SELECT grade FROM courses WHERE id = ? LIMIT 1").get(cid)
      : null;
    const courseGrade = String(courseRow?.grade ?? "Lớp 12");

    for (let i = 0; i < syncedPack.length; i++) {
      const q = { ...syncedPack[i] };
      const bqId = Number(q.bankQuestionId ?? 0);
      if (bqId > 0) {
        try {
          db.prepare(
            "UPDATE bank_questions SET question_type = ?, level = ?, prompt_tex = ?, options_json = ?, answer_tex = ?, explanation_tex = ? WHERE id = ?",
          ).run(
            String(q.questionType ?? "multiple_choice"),
            Number(q.level ?? 2),
            String(q.promptTex ?? ""),
            JSON.stringify(Array.isArray(q.options) ? q.options : []),
            String(q.answerTex ?? ""),
            String(q.explanationTex ?? ""),
            bqId,
          );
        } catch {
          // ignore
        }
      } else if (String(q.promptTex ?? "").trim()) {
        try {
          const qNames = ["grade", "lesson", "question_type", "level", "prompt_tex", "options_json", "answer_tex", "explanation_tex"];
          const qVals: any[] = [
            courseGrade,
            title,
            String(q.questionType ?? "multiple_choice"),
            Number(q.level ?? 2),
            String(q.promptTex ?? ""),
            JSON.stringify(Array.isArray(q.options) ? q.options : []),
            String(q.answerTex ?? ""),
            String(q.explanationTex ?? ""),
          ];
          const addOpt = (c: string, v: any) => {
            if (bqCols.has(c)) {
              qNames.push(c);
              qVals.push(v);
            }
          };
          addOpt("tags", `${input.lessonCode},${q.dangLabel ?? "Dạng 1"}`);
          addOpt("status", "approved");
          addOpt("visibility", "public");
          addOpt("owner_id", 0);
          addOpt("audit_count", 2);
          addOpt("created_at", now);
          addOpt("updated_at", now);
          const qInfo = db
            .prepare(`INSERT INTO bank_questions (${qNames.join(", ")}) VALUES (${qNames.map(() => "?").join(", ")})`)
            .run(...qVals);
          q.bankQuestionId = Number(qInfo.lastInsertRowid);
        } catch {
          // ignore
        }
      }
      syncedPack[i] = q;
    }
  }

  // [V5.0-UNDO-SNAPSHOT] Tự động chụp bản ghi Hoàn tác 1 chạm trước khi lưu thay đổi bài học
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS classroom_v5_admin_audit_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL DEFAULT 0,
        action_kind TEXT NOT NULL,
        summary_label TEXT NOT NULL,
        target_code TEXT NOT NULL DEFAULT '',
        before_json TEXT NOT NULL,
        restored INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT 0
      );
    `);
    const prevRows = db
      .prepare("SELECT * FROM lesson_v4_blueprints WHERE course_id = ? ORDER BY position ASC, id ASC")
      .all(cid);
    if (prevRows.length > 0) {
      db.prepare(
        `INSERT INTO classroom_v5_admin_audit_snapshots (
          course_id, action_kind, summary_label, target_code, before_json, restored, created_at
        ) VALUES (?, 'upsert_lesson', ?, ?, ?, 0, ?)`,
      ).run(cid, `Cập nhật bài: ${title}`, String(input.lessonCode).trim(), JSON.stringify(prevRows), now);
    }
  } catch {
    // ignore snapshot failure on read-only/minimal test schemas
  }

  const prevPartJsonRow: any =
    normalizedPartVideos === undefined
      ? db
          .prepare("SELECT part_videos_json FROM lesson_v4_blueprints WHERE lesson_code = ? LIMIT 1")
          .get(String(input.lessonCode).trim())
      : null;
  const partVideosJsonToSave =
    normalizedPartVideos !== undefined
      ? JSON.stringify(normalizedPartVideos)
      : String(prevPartJsonRow?.part_videos_json ?? "[]");
  const effectivePrimaryVideoUrl =
    String(input.videoUrl ?? "").trim() ||
    (normalizedPartVideos && normalizedPartVideos[0]?.videoUrl ? normalizedPartVideos[0].videoUrl : "");

  db.prepare(`
    INSERT INTO lesson_v4_blueprints (
      course_id, lesson_id, lesson_code, chapter_code, position, title,
      tier1_sgk_summary, is_elective_chuyen_de, dang_list_json, mandatory_pack_json,
      scaffold_essay_templates_json, formula_card_codes_json, video_url, pdf_one_page_url,
      scene_timeline_json, part_videos_json, key_formulas_tex_json, is_free_preview, admin_customized,
      status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(lesson_code) DO UPDATE SET
      course_id = excluded.course_id,
      lesson_id = excluded.lesson_id,
      chapter_code = excluded.chapter_code,
      position = excluded.position,
      title = excluded.title,
      tier1_sgk_summary = excluded.tier1_sgk_summary,
      is_elective_chuyen_de = excluded.is_elective_chuyen_de,
      dang_list_json = excluded.dang_list_json,
      mandatory_pack_json = excluded.mandatory_pack_json,
      scaffold_essay_templates_json = excluded.scaffold_essay_templates_json,
      formula_card_codes_json = excluded.formula_card_codes_json,
      video_url = excluded.video_url,
      pdf_one_page_url = excluded.pdf_one_page_url,
      scene_timeline_json = excluded.scene_timeline_json,
      part_videos_json = excluded.part_videos_json,
      key_formulas_tex_json = excluded.key_formulas_tex_json,
      is_free_preview = excluded.is_free_preview,
      admin_customized = 1,
      status = excluded.status,
      updated_at = excluded.updated_at
  `).run(
    cid,
    lessonRowId,
    String(input.lessonCode).trim(),
    String(input.chapterCode).trim(),
    Number(input.position ?? 1),
    title,
    String(input.tier1SgkSummary ?? ""),
    input.isElectiveChuyenDe ? 1 : 0,
    JSON.stringify(input.dangList ?? []),
    JSON.stringify(syncedPack),
    JSON.stringify(templates),
    JSON.stringify(input.formulaCardCodes ?? []),
    effectivePrimaryVideoUrl,
    String(input.pdfOnePageUrl ?? ""),
    JSON.stringify(timeline),
    partVideosJsonToSave,
    JSON.stringify(formulas),
    input.isFreePreview ? 1 : 0,
    input.publish === false ? "draft" : "published",
    now,
  );

  // Nếu bảng lesson_study_assets có dòng tương ứng thì cập nhật đồng bộ 1–1 luôn
  if (tableExists(db, "lesson_study_assets")) {
    try {
      const aCols = getCols(db, "lesson_study_assets");
      const sets: string[] = [];
      const vals: any[] = [];
      if (aCols.has("display_title")) {
        sets.push("display_title = ?");
        vals.push(title);
      }
      if (aCols.has("summary")) {
        sets.push("summary = ?");
        vals.push(String(input.tier1SgkSummary ?? ""));
      }
      if (aCols.has("video_url") && input.videoUrl !== undefined) {
        sets.push("video_url = ?");
        vals.push(String(input.videoUrl ?? ""));
      }
      if (aCols.has("pdf_local_url") && input.pdfOnePageUrl !== undefined) {
        sets.push("pdf_local_url = ?");
        vals.push(String(input.pdfOnePageUrl ?? ""));
      }
      if (aCols.has("scene_timeline_json") && input.sceneTimeline !== undefined) {
        sets.push("scene_timeline_json = ?");
        vals.push(JSON.stringify(timeline));
      }
      if (aCols.has("key_formulas_json") && input.keyFormulasTex !== undefined) {
        sets.push("key_formulas_json = ?");
        vals.push(JSON.stringify(formulas));
      }
      if (sets.length > 0) {
        vals.push(String(input.lessonCode).trim());
        db.prepare(`UPDATE lesson_study_assets SET ${sets.join(", ")} WHERE lesson_code = ?`).run(...vals);
      }
    } catch {
      // ignore
    }
  }

  return {
    ok: true,
    lessonId: lessonRowId,
    lessonCode: input.lessonCode,
    validationWarnings: allErrors,
  };
}

export function adminDeleteLessonV4Blueprint(
  db: SqliteDbLike,
  input: { courseId: number; lessonCode: string },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  const code = String(input.lessonCode ?? "").trim();
  if (!cid || !code) throw new Error("Thiếu mã bài học cần xóa.");

  const bp: any = db
    .prepare("SELECT id, lesson_id FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_code = ? LIMIT 1")
    .get(cid, code);
  db.prepare("DELETE FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_code = ?").run(cid, code);
  if (bp?.lesson_id && Number(bp.lesson_id) > 0 && tableExists(db, "lessons")) {
    try {
      db.prepare("DELETE FROM lessons WHERE id = ? AND course_id = ?").run(Number(bp.lesson_id), cid);
    } catch {
      // ignore FK constraints if attempts exist
    }
  }
  return { ok: true, deletedLessonCode: code };
}

export function adminReorderLessonV4Blueprint(
  db: SqliteDbLike,
  input: { courseId: number; lessonCode: string; direction: "up" | "down" },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  const target: any = db
    .prepare("SELECT id, chapter_code FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_code = ? LIMIT 1")
    .get(cid, String(input.lessonCode ?? ""));
  if (!target) return { ok: false };

  const rows = db
    .prepare(
      "SELECT id, lesson_id, lesson_code, position FROM lesson_v4_blueprints WHERE course_id = ? AND chapter_code = ? ORDER BY position ASC, id ASC",
    )
    .all(cid, String(target.chapter_code));
  const idx = rows.findIndex((r: any) => String(r.lesson_code) === String(input.lessonCode));
  const swapIdx = input.direction === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= rows.length) return { ok: true };

  const posA = Number(rows[idx].position || idx + 1);
  const posB = Number(rows[swapIdx].position || swapIdx + 1);
  const newPosA = posA === posB ? swapIdx + 1 : posB;
  const newPosB = posA === posB ? idx + 1 : posA;

  db.prepare("UPDATE lesson_v4_blueprints SET position = ?, admin_customized = 1, updated_at = ? WHERE id = ?").run(
    newPosA,
    Date.now(),
    Number(rows[idx].id),
  );
  db.prepare("UPDATE lesson_v4_blueprints SET position = ?, admin_customized = 1, updated_at = ? WHERE id = ?").run(
    newPosB,
    Date.now(),
    Number(rows[swapIdx].id),
  );
  if (tableExists(db, "lessons")) {
    if (Number(rows[idx].lesson_id) > 0) {
      db.prepare("UPDATE lessons SET position = ? WHERE id = ?").run(newPosA, Number(rows[idx].lesson_id));
    }
    if (Number(rows[swapIdx].lesson_id) > 0) {
      db.prepare("UPDATE lessons SET position = ? WHERE id = ?").run(newPosB, Number(rows[swapIdx].lesson_id));
    }
  }
  return { ok: true };
}

export function adminUpsertFormulaCardV4(
  db: SqliteDbLike,
  input: {
    topicCode: string;
    topicNumber: number;
    title: string;
    subtitle?: string;
    gradeScope?: string;
    chapterTags?: string[];
    formulasTex: Array<{ label: string; tex: string; note?: string }>;
    casioTipTex?: string;
    fastTrickNote?: string;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const topicCode = String(input.topicCode ?? "").trim() || `CD_CUSTOM_${Date.now().toString().slice(-4)}`;
  const title = String(input.title ?? "").trim();
  if (!title) throw new Error("Tiêu đề thẻ công thức không được để trống.");

  const formulas = Array.isArray(input.formulasTex) ? input.formulasTex : [];
  const combined = formulas.map((f) => `${f.label} ${f.tex} ${f.note ?? ""}`).join("\n");
  const check = validateKnttContentAndAnswerKeyV4({
    questionType: "essay",
    promptTex: `${title}\n${combined}\n${input.casioTipTex ?? ""}\n${input.fastTrickNote ?? ""}`,
    answerTex: "ok",
    hasEssayScaffold: true,
  });
  if (!check.ok) {
    throw new Error(`Không thể lưu thẻ công thức vi phạm chuẩn KNTT: ${check.errors.join(" | ")}`);
  }

  db.prepare(`
    INSERT INTO formula_handbook_v4_cards (
      topic_code, topic_number, title, subtitle, grade_scope,
      chapter_tags_json, formulas_tex_json, casio_tip_tex, fast_trick_note, is_kntt_verified, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(topic_code) DO UPDATE SET
      topic_number = excluded.topic_number,
      title = excluded.title,
      subtitle = excluded.subtitle,
      grade_scope = excluded.grade_scope,
      chapter_tags_json = excluded.chapter_tags_json,
      formulas_tex_json = excluded.formulas_tex_json,
      casio_tip_tex = excluded.casio_tip_tex,
      fast_trick_note = excluded.fast_trick_note,
      updated_at = excluded.updated_at
  `).run(
    topicCode,
    Number(input.topicNumber ?? 13),
    title,
    String(input.subtitle ?? ""),
    String(input.gradeScope ?? "Lớp 10–11–12"),
    JSON.stringify(input.chapterTags ?? []),
    JSON.stringify(formulas),
    String(input.casioTipTex ?? ""),
    String(input.fastTrickNote ?? ""),
    Date.now(),
  );

  return { ok: true, topicCode };
}

export function adminDeleteFormulaCardV4(db: SqliteDbLike, input: { topicCode: string }) {
  ensureClassroomV4SchemaAndSeed(db);
  const code = String(input.topicCode ?? "").trim();
  if (!code) throw new Error("Thiếu mã thẻ công thức.");
  db.prepare("DELETE FROM formula_handbook_v4_cards WHERE topic_code = ?").run(code);
  return { ok: true, deletedTopicCode: code };
}

/**
 * Tìm & Rút/Thay câu hỏi trực tiếp từ Ngân hàng 27.717 câu ngay trong Trạm Thiết Kế Khóa Học 1–1
 * (Hỗ trợ lọc tách biệt Lớp 10 / Lớp 11 / Lớp 12 / TN THPT / V-ACT / H-SCA / Digital SAT!).
 */
export function adminSearchBankQuestionsForV4Studio(
  db: SqliteDbLike,
  opts: {
    grade?: string;
    examTrack?: "all" | "sgk" | "tn_thpt" | "vact" | "hsca" | "sat";
    questionType?: string;
    level?: number;
    q?: string;
    limit?: number;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  if (!tableExists(db, "bank_questions")) return { items: [], total: 0 };

  const bqCols = getCols(db, "bank_questions");
  const hasVideos = tableExists(db, "solution_videos");
  const where: string[] = ["1 = 1"];
  const params: any[] = [];

  if (bqCols.has("status")) {
    where.push("COALESCE(status, 'approved') = 'approved'");
  }
  if (opts.grade && opts.grade !== "all") {
    where.push("grade = ?");
    params.push(opts.grade);
  }
  if (opts.questionType && opts.questionType !== "all") {
    where.push("question_type = ?");
    params.push(opts.questionType);
  }
  if (opts.level && Number(opts.level) > 0) {
    where.push("level = ?");
    params.push(Number(opts.level));
  }
  if (opts.q && opts.q.trim()) {
    const kw = `%${opts.q.trim()}%`;
    if (bqCols.has("tags")) {
      where.push("(prompt_tex LIKE ? OR lesson LIKE ? OR COALESCE(tags, '') LIKE ?)");
      params.push(kw, kw, kw);
    } else {
      where.push("(prompt_tex LIKE ? OR lesson LIKE ?)");
      params.push(kw, kw);
    }
  }

  const track = opts.examTrack ?? "all";
  const tagExpr = bqCols.has("tags") ? "LOWER(COALESCE(tags, ''))" : "''";
  if (track === "hsca") {
    where.push(`(LOWER(lesson) LIKE '%h-sca%' OR LOWER(lesson) LIKE '%hsca%' OR LOWER(lesson) LIKE '%đhsp%' OR ${tagExpr} LIKE '%hsca%' OR LOWER(grade) LIKE '%h-sca%')`);
  } else if (track === "vact") {
    where.push(`(LOWER(lesson) LIKE '%v-act%' OR LOWER(lesson) LIKE '%vact%' OR LOWER(lesson) LIKE '%đgnl%' OR ${tagExpr} LIKE '%vact%' OR LOWER(grade) LIKE '%v-act%')`);
  } else if (track === "sat") {
    where.push(`(LOWER(lesson) LIKE '%sat%' OR LOWER(lesson) LIKE '%bluebook%' OR ${tagExpr} LIKE '%sat%' OR LOWER(grade) LIKE '%sat%')`);
  } else if (track === "tn_thpt") {
    where.push(
      `(LOWER(grade) LIKE '%tốt nghiệp%' OR LOWER(lesson) LIKE '%tốt nghiệp%' OR LOWER(lesson) LIKE '%chủ đề%' OR ${tagExpr} LIKE '%tn27%')` +
        ` AND LOWER(lesson) NOT LIKE '%h-sca%' AND LOWER(lesson) NOT LIKE '%hsca%' AND LOWER(lesson) NOT LIKE '%v-act%' AND ${tagExpr} NOT LIKE '%hsca%'`,
    );
  } else if (track === "sgk") {
    where.push(`grade IN ('Lớp 10', 'Lớp 11', 'Lớp 12')`);
  }

  const lim = Math.min(60, Math.max(5, Number(opts.limit ?? 25)));
  const rows = db
    .prepare(
      `SELECT id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex
       FROM bank_questions
       WHERE ${where.join(" AND ")}
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(...params, lim);

  const items = rows.map((r: any) => {
    let videoUrl = "";
    if (hasVideos) {
      try {
        const v: any = db
          .prepare("SELECT video_url FROM solution_videos WHERE bank_question_id = ? LIMIT 1")
          .get(Number(r.id));
        if (v?.video_url) videoUrl = String(v.video_url);
      } catch {
        // ignore
      }
    }
    let options: string[] = [];
    try {
      const parsed = JSON.parse(String(r.options_json || "[]"));
      if (Array.isArray(parsed)) options = parsed.map((o) => String(o ?? ""));
    } catch {
      options = [];
    }
    let ans = String(r.answer_tex ?? "").trim();
    if (r.question_type === "true_false" && /^[ĐS]{4}$/i.test(ans)) {
      ans = ans.toUpperCase().split("").join(",");
    }
    return {
      bankQuestionId: Number(r.id),
      code: `BQ_${r.id}`,
      grade: String(r.grade ?? ""),
      lesson: String(r.lesson ?? ""),
      questionType: String(r.question_type ?? "multiple_choice"),
      level: Number(r.level ?? 2),
      promptTex: String(r.prompt_tex ?? ""),
      options,
      answerTex: ans,
      explanationTex: String(r.explanation_tex ?? ""),
      videoUrl,
    };
  });

  return { items, total: items.length };
}

/**
 * Thao tác Quản trị Học viên 1–1 ngay trên bảng Học viên (Cấp quyền theo Email, Thu hồi, Đổi công tắc SCĐ, Reset tiến độ).
 */
export function adminManageStudentEnrollmentV4(
  db: SqliteDbLike,
  input: {
    action: "grant" | "revoke" | "toggle_chuyen_de" | "reset_progress";
    email?: string;
    studentName?: string;
    studentGrade?: string;
    studentId?: number;
    courseId: number;
    includeChuyenDe?: boolean;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const cid = Number(input.courseId || 0);
  if (!cid) throw new Error("Vui lòng chọn khóa học.");
  const now = Date.now();

  let sid = Number(input.studentId || 0);
  const cleanEmail = String(input.email ?? "").trim().toLowerCase();

  if (input.action === "grant") {
    if (!cleanEmail && sid <= 0) throw new Error("Vui lòng nhập Email của học sinh để cấp quyền.");
    if (sid <= 0 && tableExists(db, "students")) {
      const found: any = db
        .prepare("SELECT id FROM students WHERE LOWER(TRIM(email)) = ? LIMIT 1")
        .get(cleanEmail);
      if (found?.id) {
        sid = Number(found.id);
      } else {
        const sCols = getCols(db, "students");
        const names = ["name", "email", "grade"];
        const vals: any[] = [
          String(input.studentName || cleanEmail.split("@")[0] || "Học sinh").trim(),
          cleanEmail,
          String(input.studentGrade || "Lớp 12"),
        ];
        if (sCols.has("access_code")) {
          names.push("access_code");
          vals.push(`HS${Date.now().toString().slice(-6)}`);
        }
        if (sCols.has("created_at")) {
          names.push("created_at");
          vals.push(now);
        }
        const info = db
          .prepare(`INSERT INTO students (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
          .run(...vals);
        sid = Number(info.lastInsertRowid);
      }
    }

    if (sid > 0 && tableExists(db, "course_enrollments")) {
      const exists = db
        .prepare("SELECT id FROM course_enrollments WHERE student_id = ? AND course_id = ? LIMIT 1")
        .get(sid, cid);
      if (!exists) {
        const ceCols = getCols(db, "course_enrollments");
        const names = ["course_id", "student_id", "created_at"];
        const vals: any[] = [cid, sid, now];
        if (ceCols.has("enrolled_tier")) {
          names.push("enrolled_tier");
          vals.push("advanced");
        }
        db.prepare(`INSERT INTO course_enrollments (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).run(
          ...vals,
        );
      }
    }
    if (cleanEmail && tableExists(db, "offline_course_email_grants")) {
      try {
        db.prepare(`
          INSERT OR REPLACE INTO offline_course_email_grants (email, course_id, student_id, status, created_at)
          VALUES (?, ?, ?, 'active', ?)
        `).run(cleanEmail, cid, sid || null, now);
      } catch {
        // ignore optional columns
      }
    }
    return { ok: true, action: "grant", studentId: sid, courseId: cid };
  }

  if (sid <= 0) throw new Error("Thiếu mã học sinh.");

  if (input.action === "revoke") {
    if (tableExists(db, "course_enrollments")) {
      db.prepare("DELETE FROM course_enrollments WHERE student_id = ? AND course_id = ?").run(sid, cid);
    }
    if (tableExists(db, "class_memberships")) {
      try {
        db.prepare("DELETE FROM class_memberships WHERE student_id = ? AND course_id = ?").run(sid, cid);
      } catch {
        // ignore
      }
    }
    return { ok: true, action: "revoke", studentId: sid, courseId: cid };
  }

  if (input.action === "toggle_chuyen_de") {
    const sKey = `stu:${sid}`;
    db.prepare(`
      INSERT INTO student_course_v4_prefs (student_key, course_id, include_chuyen_de, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(student_key, course_id)
      DO UPDATE SET include_chuyen_de = excluded.include_chuyen_de, updated_at = excluded.updated_at
    `).run(sKey, cid, input.includeChuyenDe ? 1 : 0, now);
    return { ok: true, action: "toggle_chuyen_de", studentId: sid, courseId: cid, includeChuyenDe: Boolean(input.includeChuyenDe) };
  }

  if (input.action === "reset_progress") {
    const sKey = `stu:${sid}`;
    if (tableExists(db, "student_lesson_step_progress")) {
      db.prepare("DELETE FROM student_lesson_step_progress WHERE student_key = ? AND course_id = ?").run(sKey, cid);
    }
    db.prepare(
      "UPDATE student_course_v4_prefs SET completed_sessions = 0, updated_at = ? WHERE student_key = ? AND course_id = ?",
    ).run(now, sKey, cid);
    return { ok: true, action: "reset_progress", studentId: sid, courseId: cid };
  }

  throw new Error("Hành động quản trị học viên không hợp lệ.");
}

export function adminGetRosterAndErrorInboxV4(
  db: SqliteDbLike,
  opts?: { courseId?: number; onlyLateGte3?: boolean; errorStatus?: string },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const filterCid = Number(opts?.courseId ?? 0);
  const hasBank = tableExists(db, "bank_questions");
  const hasLibQ = tableExists(db, "library_exam_questions");
  const hasVideos = tableExists(db, "solution_videos");

  const enrichQuestionSnapshot = (qId: number, targetKind = "bank_question") => {
    if (!qId || qId <= 0) return null;
    if (targetKind !== "library_question" && hasBank) {
      const q: any = db.prepare("SELECT * FROM bank_questions WHERE id = ? LIMIT 1").get(qId);
      if (q) {
        let videoUrl = "";
        if (hasVideos) {
          try {
            const v: any = db
              .prepare("SELECT video_url FROM solution_videos WHERE bank_question_id = ? LIMIT 1")
              .get(qId);
            if (v?.video_url) videoUrl = String(v.video_url);
          } catch {}
        }
        return {
          questionType: String(q.question_type ?? "multiple_choice"),
          promptTex: String(q.prompt_tex ?? ""),
          options: safeJson<string[]>(q.options_json, []),
          answerTex: String(q.answer_tex ?? ""),
          explanationTex: String(q.explanation_tex ?? ""),
          videoUrl,
        };
      }
    }
    if (hasLibQ) {
      try {
        const lq: any = db.prepare("SELECT * FROM library_exam_questions WHERE id = ? LIMIT 1").get(qId);
        if (lq) {
          return {
            questionType: String(lq.question_type ?? "multiple_choice"),
            promptTex: String(lq.prompt_tex ?? ""),
            options: safeJson<string[]>(lq.options_json ?? lq.options, []),
            answerTex: String(lq.answer_tex ?? ""),
            explanationTex: String(lq.explanation_tex ?? ""),
            videoUrl: "",
          };
        }
      } catch {}
    }
    return null;
  };

  const v4Reports = db
    .prepare(
      opts?.errorStatus && opts.errorStatus !== "all"
        ? "SELECT * FROM question_error_reports_v4 WHERE status = ? ORDER BY created_at DESC LIMIT 100"
        : "SELECT * FROM question_error_reports_v4 ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, created_at DESC LIMIT 100",
    )
    .all(...(opts?.errorStatus && opts.errorStatus !== "all" ? [opts.errorStatus] : []))
    .map((r: any) => {
      const qId = Number(r.question_id ?? 0);
      const liveQ = enrichQuestionSnapshot(qId, "bank_question");
      return {
        id: Number(r.id),
        sourceTable: "v4" as const,
        targetKind: "bank_question",
        studentId: r.student_id ? Number(r.student_id) : null,
        studentEmail: String(r.student_email ?? ""),
        courseId: Number(r.course_id ?? 0),
        lessonId: Number(r.lesson_id ?? 0),
        questionId: qId,
        questionCode: String(r.question_code ?? ""),
        questionSource: String(r.question_source ?? ""),
        reasonCode: String(r.reason_code ?? ""),
        note: String(r.note ?? ""),
        promptSnapshotTex: liveQ?.promptTex || String(r.prompt_snapshot_tex ?? ""),
        liveQuestion: liveQ,
        status: String(r.status ?? "open"),
        adminReply: String(r.admin_reply ?? ""),
        createdAt: Number(r.created_at ?? 0),
        resolvedAt: Number(r.resolved_at ?? 0),
      };
    });

  // Hợp nhất cả hộp thư `student_feedback_reports` (mục 📩 Góp ý & Báo lỗi cũ) vào chung 1 hộp thư duy nhất!
  const legacyReports: any[] = [];
  if (tableExists(db, "student_feedback_reports")) {
    try {
      const fRows = db
        .prepare("SELECT * FROM student_feedback_reports ORDER BY created_at DESC LIMIT 60")
        .all();
      for (const fr of fRows) {
        const rawSt = String(fr.status ?? "open");
        const mappedSt = rawSt === "new" || rawSt === "open" ? "open" : rawSt;
        if (opts?.errorStatus && opts.errorStatus !== "all" && mappedSt !== opts.errorStatus) continue;
        const tKind = String(fr.target_kind ?? "general");
        const tId = Number(fr.target_id ?? 0);
        const liveQ =
          tKind === "bank_question" || tKind === "library_question" ? enrichQuestionSnapshot(tId, tKind) : null;
        legacyReports.push({
          id: Number(fr.id),
          sourceTable: "feedback" as const,
          targetKind: tKind,
          studentId: fr.student_id ? Number(fr.student_id) : null,
          studentEmail: String(fr.student_name ?? fr.student_email ?? "Học sinh"),
          courseId: 0,
          lessonId: 0,
          questionId: tId,
          questionCode: String(fr.target_label ?? (tId ? `#${tId}` : "Góp ý chung")),
          questionSource: tKind,
          reasonCode: String(fr.category ?? tKind),
          note: String(fr.message ?? fr.note ?? ""),
          promptSnapshotTex: liveQ?.promptTex || String(fr.context_excerpt ?? ""),
          liveQuestion: liveQ,
          status: mappedSt,
          adminReply: String(fr.teacher_note ?? fr.admin_reply ?? ""),
          createdAt: Number(fr.created_at ?? 0),
          resolvedAt: Number(fr.resolved_at ?? 0),
        });
      }
    } catch {
      // ignore
    }
  }

  const reports = [...v4Reports, ...legacyReports].sort((a, b) => {
    const aOpen = a.status === "open" ? 0 : 1;
    const bOpen = b.status === "open" ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return Number(b.createdAt) - Number(a.createdAt);
  });

  const roster: any[] = [];
  if (tableExists(db, "course_enrollments") && tableExists(db, "students") && tableExists(db, "courses")) {
    const rows = db
      .prepare(`
        SELECT ce.id AS enrollment_id, ce.course_id, ce.student_id, ce.created_at AS enrolled_at,
               s.name AS student_name, s.email AS student_email, s.grade AS student_grade,
               c.title AS course_title
        FROM course_enrollments ce
        JOIN students s ON s.id = ce.student_id
        JOIN courses c ON c.id = ce.course_id
        ${filterCid > 0 ? "WHERE ce.course_id = ?" : ""}
        ORDER BY ce.created_at DESC
        LIMIT 250
      `)
      .all(...(filterCid > 0 ? [filterCid] : []));

    for (const row of rows) {
      const sKey = `stu:${row.student_id}`;
      const pref = db
        .prepare("SELECT * FROM student_course_v4_prefs WHERE student_key = ? AND course_id = ? LIMIT 1")
        .get(sKey, Number(row.course_id));
      const completedLessons = tableExists(db, "student_lesson_step_progress")
        ? Number(
            db
              .prepare(
                "SELECT COUNT(*) AS cnt FROM student_lesson_step_progress WHERE student_key = ? AND course_id = ? AND lesson_completed = 1",
              )
              .get(sKey, Number(row.course_id))?.cnt ?? 0,
          )
        : 0;

      const enrolledAtMs = Number(row.enrolled_at ?? Date.now());
      const weeksSinceEnroll = Math.max(1, Math.floor((Date.now() - enrolledAtMs) / (7 * 86400 * 1000)) + 1);
      const expectedSessions = pref?.expected_sessions
        ? Number(pref.expected_sessions)
        : Math.min(36, weeksSinceEnroll * 3);
      const completedSessions = pref?.completed_sessions
        ? Math.max(Number(pref.completed_sessions), completedLessons)
        : completedLessons;
      const missedSessions = Math.max(0, expectedSessions - completedSessions);

      if (opts?.onlyLateGte3 && missedSessions < 3) continue;

      roster.push({
        enrollmentId: Number(row.enrollment_id ?? 0),
        studentId: Number(row.student_id),
        studentName: String(row.student_name ?? "Học sinh"),
        studentEmail: String(row.student_email ?? ""),
        studentGrade: String(row.student_grade ?? ""),
        courseId: Number(row.course_id),
        courseTitle: String(row.course_title ?? ""),
        includeChuyenDe: pref ? Number(pref.include_chuyen_de) === 1 : true,
        completedSessions,
        expectedSessions,
        missedSessions,
        isLateCritical: missedSessions >= 3,
        leaveStatus: (() => {
          try {
            if (!tableExists(db, "classroom_v5_entitlement_leaves")) return null;
            const lv: any = db
              .prepare(
                `SELECT id, status, requested_days, reason, paused_at, auto_resume_at
                 FROM classroom_v5_entitlement_leaves
                 WHERE student_id = ? AND course_id = ? AND status = 'paused'
                 ORDER BY id DESC LIMIT 1`,
              )
              .get(Number(row.student_id), Number(row.course_id));
            return lv
              ? {
                  isPaused: true,
                  requestedDays: Number(lv.requested_days ?? 15),
                  reason: String(lv.reason ?? ""),
                  pausedAt: Number(lv.paused_at ?? 0),
                  autoResumeAt: Number(lv.auto_resume_at ?? 0),
                }
              : { isPaused: false };
          } catch {
            return null;
          }
        })(),
        diagnosticSummary: (() => {
          try {
            if (!tableExists(db, "classroom_v5_diagnostic_attempts")) return null;
            const sKey5 = `sid:${row.student_id}`;
            const dg: any = db
              .prepare(
                `SELECT baseline_score_10 FROM classroom_v5_diagnostic_attempts
                 WHERE student_key = ? AND course_id = ? AND status = 'submitted'
                 ORDER BY submitted_at DESC LIMIT 1`,
              )
              .get(sKey5, Number(row.course_id));
            if (!dg) return { hasDiagnostic: false };
            const mAvg: any = tableExists(db, "classroom_v5_topic_mastery")
              ? db
                  .prepare(
                    `SELECT AVG(current_pct) AS avg_pct FROM classroom_v5_topic_mastery
                     WHERE student_key = ? AND course_id = ?`,
                  )
                  .get(sKey5, Number(row.course_id))
              : null;
            const b10 = Number(Number(dg.baseline_score_10 ?? 0).toFixed(2));
            const c10 = mAvg?.avg_pct != null ? Number(Math.max(b10, Number(mAvg.avg_pct) / 10).toFixed(2)) : b10;
            return { hasDiagnostic: true, baselineScore10: b10, currentScore10: c10 };
          } catch {
            return null;
          }
        })(),
      });
    }
  }

  const openReportCount = reports.filter((r) => r.status === "open").length;
  const criticalLateStudentCount = roster.filter((s) => s.missedSessions >= 3).length;

  return {
    openReportCount,
    criticalLateStudentCount,
    reports,
    roster,
  };
}

export function adminResolveQuestionErrorReportV4(
  db: SqliteDbLike,
  input: {
    reportId: number;
    sourceTable?: "v4" | "feedback";
    status: "fixed" | "dismissed";
    adminReply?: string;
    updatedPromptTex?: string;
    updatedOptions?: string[];
    updatedAnswerTex?: string;
    updatedExplanationTex?: string;
    updatedVideoUrl?: string;
  },
) {
  ensureClassroomV4SchemaAndSeed(db);
  const srcTable = input.sourceTable ?? "v4";

  let targetQuestionId = 0;
  let targetKind = "bank_question";

  if (srcTable === "feedback" && tableExists(db, "student_feedback_reports")) {
    const fRep: any = db
      .prepare("SELECT * FROM student_feedback_reports WHERE id = ? LIMIT 1")
      .get(Number(input.reportId));
    if (!fRep) throw new Error("Không tìm thấy góp ý / báo lỗi này.");
    targetQuestionId = Number(fRep.target_id ?? 0);
    targetKind = String(fRep.target_kind ?? "general");
  } else {
    const report: any = db
      .prepare("SELECT * FROM question_error_reports_v4 WHERE id = ? LIMIT 1")
      .get(Number(input.reportId));
    if (!report) throw new Error("Không tìm thấy báo lỗi câu hỏi này.");
    targetQuestionId = Number(report.question_id ?? 0);
  }

  const hasEdits =
    input.updatedPromptTex !== undefined ||
    input.updatedOptions !== undefined ||
    input.updatedAnswerTex !== undefined ||
    input.updatedExplanationTex !== undefined ||
    input.updatedVideoUrl !== undefined;

  if (targetQuestionId > 0 && hasEdits) {
    if (targetKind !== "library_question" && tableExists(db, "bank_questions")) {
      const qRow: any = db.prepare("SELECT * FROM bank_questions WHERE id = ? LIMIT 1").get(targetQuestionId);
      if (qRow) {
        const nextPrompt = input.updatedPromptTex !== undefined ? String(input.updatedPromptTex) : String(qRow.prompt_tex ?? "");
        const nextOpts = Array.isArray(input.updatedOptions)
          ? input.updatedOptions.map((o) => String(o ?? ""))
          : safeJson<string[]>(qRow.options_json, []);
        const nextAns = input.updatedAnswerTex !== undefined ? String(input.updatedAnswerTex) : String(qRow.answer_tex ?? "");
        const nextExp = input.updatedExplanationTex !== undefined ? String(input.updatedExplanationTex) : String(qRow.explanation_tex ?? "");
        const check = validateKnttContentAndAnswerKeyV4({
          questionType: String(qRow.question_type ?? "multiple_choice"),
          promptTex: nextPrompt,
          options: nextOpts,
          answerTex: nextAns,
          explanationTex: nextExp,
          hasEssayScaffold: true,
        });
        if (!check.ok) {
          throw new Error(`Không thể lưu bản sửa câu hỏi do vi phạm chuẩn KNTT: ${check.errors.join(" | ")}`);
        }
        db.prepare(
          "UPDATE bank_questions SET prompt_tex = ?, options_json = ?, answer_tex = ?, explanation_tex = ? WHERE id = ?",
        ).run(nextPrompt, JSON.stringify(nextOpts), nextAns, nextExp, targetQuestionId);

        // Đồng bộ luôn sang library_exam_questions & lesson_v4_blueprints nếu câu hỏi này đang được dùng trong Đề hoặc Bài học!
        if (tableExists(db, "library_exam_questions")) {
          try {
            const lqCols = getCols(db, "library_exam_questions");
            if (lqCols.has("bank_question_id")) {
              const optCol = lqCols.has("options_json") ? "options_json" : "options";
              db.prepare(
                `UPDATE library_exam_questions SET prompt_tex = ?, ${optCol} = ?, answer_tex = ?, explanation_tex = ? WHERE bank_question_id = ?`,
              ).run(nextPrompt, JSON.stringify(nextOpts), nextAns, nextExp, targetQuestionId);
            }
          } catch {}
        }

        try {
          const bpHits = db
            .prepare("SELECT id, mandatory_pack_json FROM lesson_v4_blueprints WHERE mandatory_pack_json LIKE ?")
            .all(`%${targetQuestionId}%`);
          for (const bp of bpHits) {
            const pack = safeJson<any[]>(bp.mandatory_pack_json, []);
            let changed = false;
            const nextPack = pack.map((pq) => {
              if (Number(pq.bankQuestionId) === targetQuestionId) {
                changed = true;
                return {
                  ...pq,
                  promptTex: nextPrompt,
                  options: nextOpts,
                  answerTex: nextAns,
                  explanationTex: nextExp,
                  ...(input.updatedVideoUrl !== undefined ? { videoUrl: input.updatedVideoUrl } : {}),
                };
              }
              return pq;
            });
            if (changed) {
              db.prepare("UPDATE lesson_v4_blueprints SET mandatory_pack_json = ?, updated_at = ? WHERE id = ?").run(
                JSON.stringify(nextPack),
                Date.now(),
                Number(bp.id),
              );
            }
          }
        } catch {}

        if (input.updatedVideoUrl && input.updatedVideoUrl.trim() && tableExists(db, "solution_videos")) {
          try {
            const exVid: any = db
              .prepare("SELECT id FROM solution_videos WHERE bank_question_id = ? LIMIT 1")
              .get(targetQuestionId);
            if (exVid?.id) {
              db.prepare("UPDATE solution_videos SET video_url = ? WHERE id = ?").run(
                input.updatedVideoUrl.trim(),
                Number(exVid.id),
              );
            }
          } catch {}
        }
      }
    } else if (targetKind === "library_question" && tableExists(db, "library_exam_questions")) {
      try {
        const lqCols = getCols(db, "library_exam_questions");
        const optCol = lqCols.has("options_json") ? "options_json" : "options";
        const lq: any = db.prepare("SELECT * FROM library_exam_questions WHERE id = ? LIMIT 1").get(targetQuestionId);
        if (lq) {
          const nextPrompt = input.updatedPromptTex !== undefined ? String(input.updatedPromptTex) : String(lq.prompt_tex ?? "");
          const nextOpts = Array.isArray(input.updatedOptions)
            ? input.updatedOptions
            : safeJson<string[]>(lq[optCol], []);
          const nextAns = input.updatedAnswerTex !== undefined ? String(input.updatedAnswerTex) : String(lq.answer_tex ?? "");
          const nextExp = input.updatedExplanationTex !== undefined ? String(input.updatedExplanationTex) : String(lq.explanation_tex ?? "");
          db.prepare(
            `UPDATE library_exam_questions SET prompt_tex = ?, ${optCol} = ?, answer_tex = ?, explanation_tex = ? WHERE id = ?`,
          ).run(nextPrompt, JSON.stringify(nextOpts), nextAns, nextExp, targetQuestionId);
        }
      } catch {}
    }
  }

  const replyMsg = String(input.adminReply ?? "Đã kiểm tra và cập nhật chuẩn xác.");
  const now = Date.now();

  if (srcTable === "feedback" && tableExists(db, "student_feedback_reports")) {
    const fCols = getCols(db, "student_feedback_reports");
    const nextStatus = input.status === "fixed" ? "resolved" : "dismissed";
    if (fCols.has("teacher_note") && fCols.has("resolved_at")) {
      db.prepare("UPDATE student_feedback_reports SET status = ?, teacher_note = ?, resolved_at = ? WHERE id = ?").run(
        nextStatus,
        replyMsg,
        now,
        Number(input.reportId),
      );
    } else {
      db.prepare("UPDATE student_feedback_reports SET status = ? WHERE id = ?").run(nextStatus, Number(input.reportId));
    }
  } else {
    db.prepare(`
      UPDATE question_error_reports_v4
      SET status = ?, admin_reply = ?, resolved_at = ?
      WHERE id = ?
    `).run(input.status, replyMsg, now, Number(input.reportId));
  }

  return { ok: true, reportId: Number(input.reportId), status: input.status };
}
