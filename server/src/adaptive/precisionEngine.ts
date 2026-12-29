// Bộ lõi định vị học sinh 3 tab (migration 0066):
// 1. Tường lửa khối cứng (10 / 11 / 12) + suy luận khối/kỳ từ nội dung đề.
// 2. Neo tiến độ học trên lớp (Đại số & Hình học) + tính bài đi trước +1 tuần / nước rút <= 18 ngày.
// 3. Dự đoán mốc kiểm tra theo lịch Tây Ninh 2026–2027 & lịch riêng từng trường.
// 4. Chuỗi 3 bậc cấu trúc đề thi (Bậc 1 Blueprint -> Bậc 2 Đề năm ngoái trường/tỉnh -> Bậc 3 Bài đã học).

import { sql } from "drizzle-orm";
import { z } from "zod";

export type GradeCode = "10" | "11" | "12";
export type PrecisionTermCode = "GK1" | "HK1" | "GK2" | "HK2" | "THPT" | "VACT" | "HSCA";
export type FormulaTier = "core" | "fast_trick" | "param_m";

export interface ChapterCatalogItem {
  chapterNumber: number;
  title: string;
  lessons: Array<{ n: number; code: string; title: string }>;
}

export const PRECISION_CHAPTERS: Record<GradeCode, ChapterCatalogItem[]> = {
  "10": [
    {
      chapterNumber: 1,
      title: "Mệnh đề và tập hợp",
      lessons: [
        { n: 1, code: "10.1", title: "Mệnh đề" },
        { n: 2, code: "10.2", title: "Tập hợp và các phép toán trên tập hợp" },
      ],
    },
    {
      chapterNumber: 2,
      title: "Bất phương trình và hệ BPT bậc nhất hai ẩn",
      lessons: [
        { n: 3, code: "10.3", title: "Bất phương trình bậc nhất hai ẩn" },
        { n: 4, code: "10.4", title: "Hệ BPT bậc nhất hai ẩn" },
      ],
    },
    {
      chapterNumber: 3,
      title: "Hệ thức lượng trong tam giác",
      lessons: [
        { n: 5, code: "10.5", title: "Giá trị lượng giác của một góc từ 0° đến 180°" },
        { n: 6, code: "10.6", title: "Hệ thức lượng trong tam giác" },
      ],
    },
    {
      chapterNumber: 4,
      title: "Vectơ",
      lessons: [
        { n: 7, code: "10.7", title: "Các khái niệm mở đầu" },
        { n: 8, code: "10.8", title: "Tổng và hiệu của hai vectơ" },
        { n: 9, code: "10.9", title: "Tích của một vectơ với một số" },
        { n: 10, code: "10.10", title: "Vectơ trong mặt phẳng tọa độ" },
        { n: 11, code: "10.11", title: "Tích vô hướng của hai vectơ" },
      ],
    },
    {
      chapterNumber: 5,
      title: "Các số đặc trưng của mẫu số liệu không ghép nhóm",
      lessons: [
        { n: 12, code: "10.12", title: "Số gần đúng và sai số" },
        { n: 13, code: "10.13", title: "Các số đặc trưng đo xu thế trung tâm" },
        { n: 14, code: "10.14", title: "Các số đặc trưng đo độ phân tán" },
      ],
    },
    {
      chapterNumber: 6,
      title: "Hàm số, đồ thị và ứng dụng",
      lessons: [
        { n: 15, code: "10.15", title: "Hàm số" },
        { n: 16, code: "10.16", title: "Hàm số bậc hai" },
        { n: 17, code: "10.17", title: "Dấu của tam thức bậc hai" },
        { n: 18, code: "10.18", title: "Phương trình quy về phương trình bậc hai" },
      ],
    },
    {
      chapterNumber: 7,
      title: "Phương pháp tọa độ trong mặt phẳng",
      lessons: [
        { n: 19, code: "10.19", title: "Phương trình đường thẳng" },
        { n: 20, code: "10.20", title: "Vị trí tương đối, góc và khoảng cách" },
        { n: 21, code: "10.21", title: "Đường tròn trong mặt phẳng tọa độ" },
        { n: 22, code: "10.22", title: "Ba đường conic" },
      ],
    },
    {
      chapterNumber: 8,
      title: "Đại số tổ hợp",
      lessons: [
        { n: 23, code: "10.23", title: "Quy tắc đếm" },
        { n: 24, code: "10.24", title: "Hoán vị, chỉnh hợp và tổ hợp" },
        { n: 25, code: "10.25", title: "Nhị thức Newton" },
      ],
    },
    {
      chapterNumber: 9,
      title: "Tính xác suất theo định nghĩa cổ điển",
      lessons: [
        { n: 26, code: "10.26", title: "Biến cố và định nghĩa cổ điển của xác suất" },
        { n: 27, code: "10.27", title: "Thực hành tính xác suất theo định nghĩa cổ điển" },
      ],
    },
  ],
  "11": [
    {
      chapterNumber: 1,
      title: "Hàm số lượng giác và phương trình lượng giác",
      lessons: [
        { n: 1, code: "11.1", title: "Giá trị lượng giác của góc lượng giác" },
        { n: 2, code: "11.2", title: "Công thức lượng giác" },
        { n: 3, code: "11.3", title: "Hàm số lượng giác" },
        { n: 4, code: "11.4", title: "Phương trình lượng giác cơ bản" },
      ],
    },
    {
      chapterNumber: 2,
      title: "Dãy số. Cấp số cộng và cấp số nhân",
      lessons: [
        { n: 5, code: "11.5", title: "Dãy số" },
        { n: 6, code: "11.6", title: "Cấp số cộng" },
        { n: 7, code: "11.7", title: "Cấp số nhân" },
      ],
    },
    {
      chapterNumber: 3,
      title: "Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm",
      lessons: [
        { n: 8, code: "11.8", title: "Mẫu số liệu ghép nhóm" },
        { n: 9, code: "11.9", title: "Các số đặc trưng đo xu thế trung tâm" },
      ],
    },
    {
      chapterNumber: 4,
      title: "Quan hệ song song trong không gian",
      lessons: [
        { n: 10, code: "11.10", title: "Đường thẳng và mặt phẳng trong không gian" },
        { n: 11, code: "11.11", title: "Hai đường thẳng song song" },
        { n: 12, code: "11.12", title: "Đường thẳng và mặt phẳng song song" },
        { n: 13, code: "11.13", title: "Hai mặt phẳng song song" },
        { n: 14, code: "11.14", title: "Phép chiếu song song" },
      ],
    },
    {
      chapterNumber: 5,
      title: "Giới hạn. Hàm số liên tục",
      lessons: [
        { n: 15, code: "11.15", title: "Giới hạn của dãy số" },
        { n: 16, code: "11.16", title: "Giới hạn của hàm số" },
        { n: 17, code: "11.17", title: "Hàm số liên tục" },
      ],
    },
    {
      chapterNumber: 6,
      title: "Hàm số mũ và hàm số lôgarit",
      lessons: [
        { n: 18, code: "11.18", title: "Lũy thừa với số mũ thực" },
        { n: 19, code: "11.19", title: "Lôgarit" },
        { n: 20, code: "11.20", title: "Hàm số mũ và hàm số lôgarit" },
        { n: 21, code: "11.21", title: "Phương trình, bất phương trình mũ và lôgarit" },
      ],
    },
    {
      chapterNumber: 7,
      title: "Quan hệ vuông góc trong không gian",
      lessons: [
        { n: 22, code: "11.22", title: "Hai đường thẳng vuông góc" },
        { n: 23, code: "11.23", title: "Đường thẳng vuông góc với mặt phẳng" },
        { n: 24, code: "11.24", title: "Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng" },
        { n: 25, code: "11.25", title: "Hai mặt phẳng vuông góc" },
        { n: 26, code: "11.26", title: "Khoảng cách" },
        { n: 27, code: "11.27", title: "Thể tích" },
      ],
    },
    {
      chapterNumber: 8,
      title: "Các quy tắc tính xác suất",
      lessons: [
        { n: 28, code: "11.28", title: "Biến cố hợp, biến cố giao, biến cố độc lập" },
        { n: 29, code: "11.29", title: "Công thức cộng xác suất" },
        { n: 30, code: "11.30", title: "Công thức nhân xác suất cho hai biến cố độc lập" },
      ],
    },
    {
      chapterNumber: 9,
      title: "Đạo hàm",
      lessons: [
        { n: 31, code: "11.31", title: "Định nghĩa và ý nghĩa của đạo hàm" },
        { n: 32, code: "11.32", title: "Các quy tắc tính đạo hàm" },
        { n: 33, code: "11.33", title: "Đạo hàm cấp hai" },
      ],
    },
  ],
  "12": [
    {
      chapterNumber: 1,
      title: "Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số",
      lessons: [
        { n: 1, code: "12.1", title: "Tính đơn điệu và cực trị của hàm số" },
        { n: 2, code: "12.2", title: "Giá trị lớn nhất và giá trị nhỏ nhất của hàm số" },
        { n: 3, code: "12.3", title: "Đường tiệm cận của đồ thị hàm số" },
        { n: 4, code: "12.4", title: "Khảo sát sự biến thiên và vẽ đồ thị của hàm số" },
        { n: 5, code: "12.5", title: "Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn" },
      ],
    },
    {
      chapterNumber: 2,
      title: "Vectơ và hệ trục tọa độ trong không gian",
      lessons: [
        { n: 6, code: "12.6", title: "Vectơ trong không gian" },
        { n: 7, code: "12.7", title: "Hệ trục tọa độ trong không gian" },
        { n: 8, code: "12.8", title: "Biểu thức tọa độ của các phép toán vectơ" },
      ],
    },
    {
      chapterNumber: 3,
      title: "Các số đặc trưng đo độ phân tán của mẫu số liệu ghép nhóm",
      lessons: [
        { n: 9, code: "12.9", title: "Khoảng biến thiên và khoảng tứ phân vị" },
        { n: 10, code: "12.10", title: "Phương sai và độ lệch chuẩn" },
      ],
    },
    {
      chapterNumber: 4,
      title: "Nguyên hàm và tích phân",
      lessons: [
        { n: 11, code: "12.11", title: "Nguyên hàm" },
        { n: 12, code: "12.12", title: "Tích phân" },
        { n: 13, code: "12.13", title: "Ứng dụng hình học của tích phân" },
      ],
    },
    {
      chapterNumber: 5,
      title: "Phương pháp tọa độ trong không gian",
      lessons: [
        { n: 14, code: "12.14", title: "Phương trình mặt phẳng" },
        { n: 15, code: "12.15", title: "Phương trình đường thẳng trong không gian" },
        { n: 16, code: "12.16", title: "Công thức tính góc trong không gian" },
        { n: 17, code: "12.17", title: "Phương trình mặt cầu" },
      ],
    },
    {
      chapterNumber: 6,
      title: "Xác suất có điều kiện",
      lessons: [
        { n: 18, code: "12.18", title: "Xác suất có điều kiện" },
        { n: 19, code: "12.19", title: "Công thức xác suất toàn phần và công thức Bayes" },
      ],
    },
  ],
};

// Thứ tự bài dạy song song Đại số/Giải tích + Hình học theo PPCT thực tế 2026–2027
export const TRACK_LESSONS: Record<GradeCode, { algebra: string[]; geometry: string[] }> = {
  "10": {
    algebra: [
      "10.1", "10.2", "10.3", "10.4", "10.12", "10.13", "10.14",
      "10.15", "10.16", "10.17", "10.18", "10.23", "10.24", "10.25", "10.26", "10.27",
    ],
    geometry: [
      "10.5", "10.6", "10.7", "10.8", "10.9", "10.10", "10.11",
      "10.19", "10.20", "10.21", "10.22",
    ],
  },
  "11": {
    algebra: [
      "11.1", "11.2", "11.3", "11.4", "11.5", "11.6", "11.7",
      "11.15", "11.16", "11.17", "11.8", "11.9",
      "11.18", "11.19", "11.20", "11.21", "11.31", "11.32", "11.33", "11.28", "11.29", "11.30",
    ],
    geometry: [
      "11.10", "11.11", "11.12", "11.13", "11.14",
      "11.22", "11.23", "11.24", "11.25", "11.26", "11.27",
    ],
  },
  "12": {
    algebra: [
      "12.1", "12.2", "12.3", "12.4", "12.5", "12.9", "12.10",
      "12.11", "12.12", "12.13", "12.18", "12.19",
    ],
    geometry: [
      "12.6", "12.7", "12.8",
      "12.14", "12.15", "12.16", "12.17",
    ],
  },
};

export const TERM_LESSON_SCOPES: Record<GradeCode, Record<"GK1" | "HK1" | "GK2" | "HK2", string[]>> = {
  "10": {
    GK1: ["10.1", "10.2", "10.3", "10.4", "10.5", "10.6"],
    HK1: ["10.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7", "10.8", "10.9", "10.10", "10.11", "10.12", "10.13", "10.14"],
    GK2: ["10.15", "10.16", "10.17", "10.18", "10.19", "10.20", "10.21"],
    HK2: ["10.15", "10.16", "10.17", "10.18", "10.19", "10.20", "10.21", "10.22", "10.23", "10.24", "10.25", "10.26", "10.27"],
  },
  "11": {
    GK1: ["11.1", "11.2", "11.3", "11.4", "11.5", "11.6", "11.10", "11.11", "11.12"],
    HK1: ["11.1", "11.2", "11.3", "11.4", "11.5", "11.6", "11.7", "11.8", "11.9", "11.10", "11.11", "11.12", "11.13", "11.14", "11.15", "11.16", "11.17"],
    GK2: ["11.18", "11.19", "11.20", "11.21", "11.22", "11.23", "11.24", "11.31", "11.32"],
    HK2: ["11.18", "11.19", "11.20", "11.21", "11.22", "11.23", "11.24", "11.25", "11.26", "11.27", "11.28", "11.29", "11.30", "11.31", "11.32", "11.33"],
  },
  "12": {
    GK1: ["12.1", "12.2", "12.3", "12.4", "12.6", "12.7"],
    HK1: ["12.1", "12.2", "12.3", "12.4", "12.5", "12.6", "12.7", "12.8", "12.9", "12.10"],
    GK2: ["12.11", "12.12", "12.13", "12.14", "12.15"],
    HK2: ["12.11", "12.12", "12.13", "12.14", "12.15", "12.16", "12.17", "12.18", "12.19"],
  },
};

// ===== 1) Khởi tạo Schema Additive An Toàn (migration 0066) =====
type AnyDrizzleDb = { run: (query: ReturnType<typeof sql>) => unknown };
const initializedPrecisionDbs = new WeakSet<object>();

export function ensurePrecisionSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedPrecisionDbs.has(db)) return;
  const d = db as AnyDrizzleDb;
  const safeRun = (q: ReturnType<typeof sql>) => {
    try {
      d.run(q);
    } catch {
      // Cột đã tồn tại hoặc bảng chưa tạo trong môi trường test tối giản — bỏ qua an toàn.
    }
  };

  // Bảng students (7 cột mới)
  safeRun(sql`ALTER TABLE students ADD COLUMN commitment_completed INTEGER NOT NULL DEFAULT 0`);
  safeRun(sql`ALTER TABLE students ADD COLUMN target_math_score REAL`);
  safeRun(sql`ALTER TABLE students ADD COLUMN current_algebra_code TEXT NOT NULL DEFAULT ''`);
  safeRun(sql`ALTER TABLE students ADD COLUMN current_geometry_code TEXT NOT NULL DEFAULT ''`);
  safeRun(sql`ALTER TABLE students ADD COLUMN progress_anchored_at INTEGER`);
  safeRun(sql`ALTER TABLE students ADD COLUMN upcoming_exam_kind TEXT NOT NULL DEFAULT ''`);
  safeRun(sql`ALTER TABLE students ADD COLUMN upcoming_exam_date TEXT NOT NULL DEFAULT ''`);

  // Bảng library_exams (4 cột mới)
  safeRun(sql`ALTER TABLE library_exams ADD COLUMN inferred_grade TEXT NOT NULL DEFAULT ''`);
  safeRun(sql`ALTER TABLE library_exams ADD COLUMN inferred_term TEXT NOT NULL DEFAULT ''`);
  safeRun(sql`ALTER TABLE library_exams ADD COLUMN inferred_difficulty REAL`);
  safeRun(sql`ALTER TABLE library_exams ADD COLUMN covered_codes_json TEXT NOT NULL DEFAULT '[]'`);

  // Bảng student_exam_blueprints
  safeRun(sql`
    CREATE TABLE IF NOT EXISTS student_exam_blueprints (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      student_id INTEGER NOT NULL,
      school_name TEXT NOT NULL DEFAULT '',
      grade TEXT NOT NULL,
      exam_kind TEXT NOT NULL,
      exam_date TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      knowledge_codes_json TEXT NOT NULL DEFAULT '[]',
      mc_count INTEGER NOT NULL DEFAULT 12,
      tf_count INTEGER NOT NULL DEFAULT 2,
      sa_count INTEGER NOT NULL DEFAULT 4,
      essay_count INTEGER NOT NULL DEFAULT 0,
      essay_note TEXT NOT NULL DEFAULT '',
      confirm_count INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);
  safeRun(sql`CREATE INDEX IF NOT EXISTS student_exam_blueprints_student_idx ON student_exam_blueprints (student_id, grade, exam_kind)`);
  safeRun(sql`CREATE INDEX IF NOT EXISTS student_exam_blueprints_school_idx ON student_exam_blueprints (school_name, grade, exam_kind)`);

  initializedPrecisionDbs.add(db);
}

// ===== 2) Tường lửa Khối Cứng & Suy luận Khối / Kỳ từ nội dung đề =====
export function normalizeVi(raw: string): string {
  return String(raw ?? "")
    .normalize("NFC")
    .toLocaleLowerCase("vi")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSchoolKey(raw: string): string {
  return normalizeVi(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\b(truong|thpt|chuyen|ptth|so\s*gd\s*&?\s*dt|so\s*giao\s*duc(?:\s*va\s*dao\s*tao)?|tinh|tp|thanh\s*pho)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function stripDiacriticsLower(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function isHscaExamContent(title: string, examType: string): boolean {
  const hay = stripDiacriticsLower(`${title} ${examType}`);
  return /(?:^|[^a-z0-9])(?:h-?sca|h\s+sca)(?:$|[^a-z0-9])|chuyen\s*biet/i.test(hay);
}

export function isVactExamContent(title: string, examType: string): boolean {
  if (isHscaExamContent(title, examType)) return false;
  const hay = stripDiacriticsLower(`${title} ${examType}`);
  return /(?:^|[^a-z0-9])(?:v-?act|v\s+act|dgnl|danh\s*gia\s*nang\s*luc|hsa|tsa)(?:$|[^a-z0-9])/i.test(hay);
}

const COMPREHENSIVE_GRADE12_RE =
  /(?:tot\s*nghiep|(?:^|[^a-z0-9])tn\s*thpt(?:$|[^a-z0-9])|thpt\s*quoc\s*gia|thpt\s*qg|thi\s*thu\s*thpt|(?:^|[^a-z0-9])kscl(?:$|[^a-z0-9])|khao\s*sat\s*chat\s*luong|(?:^|[^a-z0-9])ddgvt(?:$|[^a-z0-9])|de\s*minh\s*hoa\s*thpt)/i;

const EXPLICIT_GRADE12_RE =
  /(?:^|[^a-z0-9])(?:lop\s*12|toan\s*12|khoi\s*12|mon\s*toan\s*12|k12|12a\d*|gk[12]\s*12|hk[12]\s*12|ck[12]\s*12|12\s*(?:nang\s*cao|co\s*ban|kntt|ctst|cd))(?:$|[^a-z0-9])/i;

const EXPLICIT_GRADE11_RE =
  /(?:^|[^a-z0-9])(?:lop\s*11|toan\s*11|khoi\s*11|mon\s*toan\s*11|k11|11a\d*|gk[12]\s*11|hk[12]\s*11|ck[12]\s*11|11\s*(?:nang\s*cao|co\s*ban|kntt|ctst|cd))(?:$|[^a-z0-9])/i;

const EXPLICIT_GRADE10_RE =
  /(?:^|[^a-z0-9])(?:lop\s*10|toan\s*10|khoi\s*10|mon\s*toan\s*10|k10|10a\d*|gk[12]\s*10|hk[12]\s*10|ck[12]\s*10|10\s*(?:nang\s*cao|co\s*ban|kntt|ctst|cd))(?:$|[^a-z0-9])/i;

const COMPREHENSIVE_PERIODIC_RE =
  /(?:giua\s*(?:hoc\s*)?k[iy]|cuoi\s*(?:hoc\s*)?k[iy]|hoc\s*k[iy]|(?:^|[^a-z0-9])(?:gk\s*[12i]|hk\s*[12i]|ck\s*[12i])(?:$|[^a-z0-9])|tong\s*hop|thi\s*thu)/i;

export function inferExamTermFromContent(title: string, examType: string): PrecisionTermCode | "" {
  const hay = stripDiacriticsLower(`${examType} ${title}`);
  if (isHscaExamContent(title, examType)) return "HSCA";
  if (isVactExamContent(title, examType)) return "VACT";
  if (COMPREHENSIVE_GRADE12_RE.test(hay)) {
    return "THPT";
  }
  if (/(?:(?:^|[^a-z0-9])gk\s*(?:1|i)(?:$|[^a-z0-9])|giua\s*(?:hoc\s*)?k[iy]\s*(?:1|i)(?:$|[^a-z0-9]))/i.test(hay)) return "GK1";
  if (/(?:(?:^|[^a-z0-9])gk\s*(?:2|ii)(?:$|[^a-z0-9])|giua\s*(?:hoc\s*)?k[iy]\s*(?:2|ii)(?:$|[^a-z0-9]))/i.test(hay)) return "GK2";
  if (/(?:(?:^|[^a-z0-9])(?:hk|ck)\s*(?:1|i)(?:$|[^a-z0-9])|(?:cuoi|hoc)\s*k[iy]\s*(?:1|i)(?:$|[^a-z0-9]))/i.test(hay)) return "HK1";
  if (/(?:(?:^|[^a-z0-9])(?:hk|ck)\s*(?:2|ii)(?:$|[^a-z0-9])|(?:cuoi|hoc)\s*k[iy]\s*(?:2|ii)(?:$|[^a-z0-9]))/i.test(hay)) return "HK2";
  return "";
}

const GRADE_12_KEYWORDS: RegExp[] = [
  /nguyên\s*hàm|nguyen\s*ham/i,
  /tích\s*phân|tich\s*phan|\\int\b/i,
  /\boxyz\b/i,
  /tiệm\s*cận|tiem\s*can/i,
  /mặt\s*cầu|mat\s*cau/i,
  /phương\s*trình\s*mặt\s*phẳng|phuong\s*trinh\s*mat\s*phang/i,
  /đường\s*thẳng\s*trong\s*không\s*gian/i,
  /công\s*thức\s*bayes|xác\s*suất\s*toàn\s*phần|xác\s*suất\s*có\s*điều\s*kiện/i,
  /đơn\s*điệu|cực\s*trị\s*của\s*hàm\s*số|cực\s*đại|cực\s*tiểu/i,
  /bảng\s*biến\s*thiên|khảo\s*sát\s*sự\s*biến\s*thiên/i,
  /khoảng\s*tứ\s*phân\s*vị|độ\s*lệch\s*chuẩn\s*của\s*mẫu\s*số\s*liệu\s*ghép\s*nhóm/i,
];

const GRADE_11_KEYWORDS: RegExp[] = [
  /phương\s*trình\s*lượng\s*giác|hàm\s*số\s*lượng\s*giác|góc\s*lượng\s*giác/i,
  /cấp\s*số\s*cộng|cấp\s*số\s*nhân/i,
  /giới\s*hạn\s*của\s*(?:dãy\s*số|hàm\s*số)|\\lim_/i,
  /hàm\s*số\s*liên\s*tục/i,
  /hàm\s*số\s*mũ|lôgarit|logarit|\\log_/i,
  /quan\s*hệ\s*song\s*song|hai\s*mặt\s*phẳng\s*song\s*song|phép\s*chiếu\s*song\s*song/i,
  /quan\s*hệ\s*vuông\s*góc|góc\s*nhị\s*diện|khoảng\s*cách\s*từ\s*điểm\s*đến\s*mặt\s*phẳng|thể\s*tích\s*khối\s*chóp/i,
  /đạo\s*hàm\s*cấp\s*hai|phương\s*trình\s*tiếp\s*tuyến/i,
  /biến\s*cố\s*độc\s*lập|biến\s*cố\s*hợp|biến\s*cố\s*giao/i,
];

const GRADE_10_KEYWORDS: RegExp[] = [
  /mệnh\s*đề\s*phủ\s*định|mệnh\s*đề\s*kéo\s*theo|mệnh\s*đề\s*nào\s*sau\s*đây/i,
  /tập\s*hợp\s*con|giao\s*của\s*hai\s*tập\s*hợp|hiệu\s*của\s*hai\s*tập\s*hợp/i,
  /bất\s*phương\s*trình\s*bậc\s*nhất\s*hai\s*ẩn|miền\s*nghiệm/i,
  /hệ\s*thức\s*lượng\s*trong\s*tam\s*giác|định\s*l[íý]\s*cosin|định\s*l[íý]\s*sin/i,
  /tam\s*thức\s*bậc\s*hai|dấu\s*của\s*tam\s*thức/i,
  /nhị\s*thức\s*newton/i,
  /quy\s*tắc\s*đếm|hoán\s*vị|chỉnh\s*hợp|tổ\s*hợp/i,
  /mặt\s*phẳng\s*tọa\s*độ\s*oxy|\boxy\b/i,
  /ba\s*đường\s*conic|đường\s*elip|đường\s*hypebol|tiêu\s*điểm\s*của\s*(?:elip|parabol|hypebol)/i,
  /số\s*gần\s*đúng\s*và\s*sai\s*số|mẫu\s*số\s*liệu\s*không\s*ghép\s*nhóm/i,
];

export function inferExamGradeFromContent(
  title: string,
  examType: string,
  prompts: string[] = [],
): { grade: GradeCode | ""; isVact: boolean; isComprehensive: boolean; confidence: "high" | "medium" | "none" } {
  const isVact = isVactExamContent(title, examType);
  if (isVact) {
    return { grade: "12", isVact: true, isComprehensive: true, confidence: "high" };
  }

  const header = stripDiacriticsLower(`${examType} ${title}`);
  // 1) Khóa cứng đề tổng hợp Tốt nghiệp / KSCL / DĐGVT / Thi thử THPT -> Lớp 12
  if (COMPREHENSIVE_GRADE12_RE.test(header)) {
    return { grade: "12", isVact: false, isComprehensive: true, confidence: "high" };
  }
  const isPeriodic = COMPREHENSIVE_PERIODIC_RE.test(header);
  const explicit12 = EXPLICIT_GRADE12_RE.test(header);
  const explicit11 = EXPLICIT_GRADE11_RE.test(header);
  const explicit10 = EXPLICIT_GRADE10_RE.test(header);

  if (explicit12) {
    return { grade: "12", isVact: false, isComprehensive: isPeriodic, confidence: "high" };
  }
  const explicitLower = [
    explicit10 ? "10" : null,
    explicit11 ? "11" : null,
  ].filter((x): x is GradeCode => x !== null);
  if (explicitLower.length === 1) {
    return { grade: explicitLower[0]!, isVact: false, isComprehensive: isPeriodic, confidence: "high" };
  }

  // 2) Quét từ khóa kiến thức đặc trưng trong tiêu đề + các câu hỏi đầu
  const corpus = normalizeVi([title, examType, ...prompts.slice(0, 18)].join("\n"));
  const scores: Record<GradeCode, number> = { "10": 0, "11": 0, "12": 0 };
  for (const re of GRADE_10_KEYWORDS) if (re.test(corpus)) scores["10"] += 1;
  for (const re of GRADE_11_KEYWORDS) if (re.test(corpus)) scores["11"] += 1;
  for (const re of GRADE_12_KEYWORDS) if (re.test(corpus)) scores["12"] += 1;

  const ranked = (Object.entries(scores) as Array<[GradeCode, number]>).sort((a, b) => b[1] - a[1]);
  const [topGrade, topScore] = ranked[0]!;
  const secondScore = ranked[1]![1];
  if (topScore >= 2 && topScore > secondScore) {
    return { grade: topGrade, isVact: false, isComprehensive: isPeriodic, confidence: "high" };
  }
  if (topScore >= 1 && topScore > secondScore) {
    return { grade: topGrade, isVact: false, isComprehensive: isPeriodic, confidence: "medium" };
  }
  return { grade: "", isVact: false, isComprehensive: isPeriodic, confidence: "none" };
}

function gradeRank(g: string | null | undefined): number {
  if (g === "12") return 12;
  if (g === "11") return 11;
  if (g === "10") return 10;
  return 0;
}

function maxGradeCode(a: string | null | undefined, b: string | null | undefined): GradeCode | "" {
  const r = Math.max(gradeRank(a), gradeRank(b));
  return r === 12 ? "12" : r === 11 ? "11" : r === 10 ? "10" : "";
}

export interface ResolvedExamGradeScope {
  grade: GradeCode | "";
  maxGrade: GradeCode | "";
  isVact: boolean;
  isComprehensive: boolean;
  term: PrecisionTermCode | "";
}

/**
 * Hàm phân loại Khối & Mức tổng hợp DUY NHẤT cho toàn hệ thống (listExamLibrary,
 * getStudentTodayHub, getStudentReviewHub):
 * 1) Kiểm tra loại kỳ thi & tiêu đề TRƯỚC KHI đếm bankGrades:
 *    - V-ACT / ĐGNL / HSA / TSA / TN THPT / KSCL / DĐGVT / Lớp 12 -> KHÓA CỨNG grade = "12", isComprehensive = true.
 * 2) Tính maxGrade trên toàn bộ bankGrades & knowledgeCodes của đề:
 *    - Có BẤT KỲ câu "12.x" hoặc bank Lớp 12 -> maxGrade = "12", khóa grade = "12" (cấm rò sang Lớp 10–11).
 *    - Có BẤT KỲ câu "11.x" hoặc bank Lớp 11 -> maxGrade >= "11" (cấm rò sang Lớp 10).
 * 3) Nếu chưa khóa cứng, xét tiêu đề lớp 10/11 -> đa số bankGrades -> examTypeGrade -> cached inferredGrade -> nội dung câu hỏi.
 */
export function resolveExamGradeAndScope(opts: {
  title: string;
  examType: string;
  examTypeGrade?: string | null;
  inferredGrade?: string | null;
  inferredTerm?: string | null;
  bankGrades?: string[];
  knowledgeCodes?: string[];
  prompts?: string[];
}): ResolvedExamGradeScope {
  const titleFold = stripDiacriticsLower(opts.title);
  const header = stripDiacriticsLower(`${opts.examType} ${opts.title}`);
  const isHsca = isHscaExamContent(opts.title, opts.examType);
  const isVact = !isHsca && isVactExamContent(opts.title, opts.examType);
  const termFromContent = inferExamTermFromContent(opts.title, opts.examType);
  const term = isHsca
    ? "HSCA"
    : (((opts.inferredTerm ?? "").trim() as PrecisionTermCode | "") || termFromContent);
  const isComprehensiveTitle =
    isHsca ||
    isVact ||
    COMPREHENSIVE_GRADE12_RE.test(header) ||
    COMPREHENSIVE_PERIODIC_RE.test(header) ||
    term === "THPT" ||
    term === "VACT" ||
    term === "HSCA" ||
    term === "GK1" ||
    term === "HK1" ||
    term === "GK2" ||
    term === "HK2";

  // Tính maxGrade từ toàn bộ câu hỏi đã gắn bank hoặc knowledgeCode
  let highestItemGrade: GradeCode | "" = "";
  const validBankGrades: GradeCode[] = [];
  for (const bg of opts.bankGrades ?? []) {
    if (bg === "10" || bg === "11" || bg === "12") {
      validBankGrades.push(bg);
      highestItemGrade = maxGradeCode(highestItemGrade, bg);
    }
  }
  for (const rawCode of opts.knowledgeCodes ?? []) {
    const m = /^(10|11|12)\.\d+/.exec(String(rawCode ?? "").trim());
    if (m) {
      highestItemGrade = maxGradeCode(highestItemGrade, m[1] as GradeCode);
    }
  }

  // K5-3: Nếu tiêu đề ghi rõ Toán 10 / Toán 11 (và không nhắc 12 / V-ACT / TN THPT trong tiêu đề),
  // đồng bộ badge khối theo đúng nguồn tiêu đề/grade — tránh lỗi đề Toán 11 mang nhầm badge Toán 12
  // do exam_type cũ hoặc 1 câu liên kết lạc khối, đồng thời giữ maxGrade cho tường lửa học sinh.
  const explicit11InTitle = EXPLICIT_GRADE11_RE.test(titleFold) && !EXPLICIT_GRADE12_RE.test(titleFold) && !EXPLICIT_GRADE10_RE.test(titleFold);
  const explicit10InTitle = EXPLICIT_GRADE10_RE.test(titleFold) && !EXPLICIT_GRADE12_RE.test(titleFold) && !EXPLICIT_GRADE11_RE.test(titleFold);
  const isTitleComprehensive12 = isHscaExamContent(opts.title, "") || isVactExamContent(opts.title, "") || COMPREHENSIVE_GRADE12_RE.test(titleFold);
  if (!isTitleComprehensive12 && explicit11InTitle) {
    return {
      grade: "11",
      maxGrade: maxGradeCode("11", highestItemGrade),
      isVact: false,
      isComprehensive: isComprehensiveTitle,
      term: term === "THPT" ? (termFromContent || "") : term,
    };
  }
  if (!isTitleComprehensive12 && explicit10InTitle) {
    return {
      grade: "10",
      maxGrade: maxGradeCode("10", highestItemGrade),
      isVact: false,
      isComprehensive: isComprehensiveTitle,
      term: term === "THPT" ? (termFromContent || "") : term,
    };
  }

  // Bước 1: Khóa cứng từ tiêu đề / loại kỳ thi TRƯỚC KHI đếm bankGrades
  if (isHsca || isVact || COMPREHENSIVE_GRADE12_RE.test(header) || EXPLICIT_GRADE12_RE.test(header)) {
    return {
      grade: "12",
      maxGrade: "12",
      isVact,
      isComprehensive: isComprehensiveTitle || isHsca || isVact || COMPREHENSIVE_GRADE12_RE.test(header),
      term: isHsca ? "HSCA" : isVact ? "VACT" : term || (COMPREHENSIVE_GRADE12_RE.test(header) ? "THPT" : ""),
    };
  }

  // Bước 2: Nếu đề chứa bất kỳ câu Lớp 12 nào -> khóa cứng grade = "12", maxGrade = "12"
  if (highestItemGrade === "12") {
    return {
      grade: "12",
      maxGrade: "12",
      isVact: false,
      isComprehensive: isComprehensiveTitle,
      term,
    };
  }

  // Bước 3: Kiểm tra tiêu đề / loại kỳ thi chỉ rõ Lớp 11 hoặc Lớp 10
  const explicit11 = EXPLICIT_GRADE11_RE.test(header);
  const explicit10 = EXPLICIT_GRADE10_RE.test(header);
  let resolvedGrade: GradeCode | "" = "";
  if (explicit11 && !explicit10) {
    resolvedGrade = "11";
  } else if (explicit10 && !explicit11) {
    resolvedGrade = highestItemGrade === "11" ? "11" : "10";
  }

  // Bước 4: Đa số bankGrades -> examTypeGrade -> cached inferredGrade -> suy từ nội dung
  if (!resolvedGrade && validBankGrades.length > 0) {
    const counts = new Map<GradeCode, number>();
    for (const g of validBankGrades) counts.set(g, (counts.get(g) ?? 0) + 1);
    resolvedGrade = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  }
  if (!resolvedGrade && (opts.examTypeGrade === "10" || opts.examTypeGrade === "11" || opts.examTypeGrade === "12")) {
    resolvedGrade = opts.examTypeGrade;
  }
  if (!resolvedGrade && (opts.inferredGrade === "10" || opts.inferredGrade === "11" || opts.inferredGrade === "12")) {
    resolvedGrade = opts.inferredGrade;
  }
  if (!resolvedGrade) {
    const inf = inferExamGradeFromContent(opts.title, opts.examType, opts.prompts ?? []);
    if (inf.grade) resolvedGrade = inf.grade;
  }

  // Đề chứa câu Lớp 11 không bao giờ được gắn nhãn Lớp 10
  const maxGrade = maxGradeCode(resolvedGrade, highestItemGrade);
  if (maxGrade === "12") {
    resolvedGrade = "12";
  } else if (maxGrade === "11" && resolvedGrade === "10") {
    resolvedGrade = "11";
  }

  return {
    grade: resolvedGrade,
    maxGrade,
    isVact: false,
    isComprehensive: isComprehensiveTitle,
    term,
  };
}

/**
 * TƯỜNG LỬA KHỐI CỨNG:
 * - Khi học sinh có studentGrade ("10"|"11"|"12"), CHỈ cho qua đề có examGrade === studentGrade
 *   VÀ maxGrade <= studentGrade (đề chứa câu 12.x không bao giờ vào Lớp 10/11; câu 11.x không bao giờ vào Lớp 10).
 * - Học sinh lớp 10/11 tuyệt đối 0% nhận đề lớp 12, TN THPT, KSCL, DĐGVT hay V-ACT.
 * - Học sinh lớp 12 chỉ nhận đề V-ACT khi examInterests có "vact" hoặc "dgnl".
 */
export function passesStudentGradeFirewall(opts: {
  studentGrade: string | null | undefined;
  examGrade: string | null | undefined;
  maxGrade?: string | null | undefined;
  isVact: boolean;
  examInterests: string[];
}): boolean {
  const sg = (opts.studentGrade ?? "").trim();
  if (sg !== "10" && sg !== "11" && sg !== "12") return true;
  const eg = (opts.examGrade ?? "").trim();
  const mg = (opts.maxGrade ?? eg).trim();
  if (eg !== sg) return false;
  if (gradeRank(mg) > gradeRank(sg)) return false;
  if (opts.isVact) {
    if (sg !== "12") return false;
    const interests = new Set(opts.examInterests.map((x) => x.toLowerCase().trim()));
    return interests.has("vact") || interests.has("dgnl");
  }
  return true;
}

// ===== 3) Hạn mức tầng công thức theo năng lực =====
export function allowedFormulaTiersForScore(score: number | null | undefined): FormulaTier[] {
  if (typeof score === "number" && Number.isFinite(score) && score < 6.5) {
    return ["core"];
  }
  if (typeof score === "number" && Number.isFinite(score) && score < 8.0) {
    return ["core", "fast_trick"];
  }
  return ["core", "fast_trick", "param_m"];
}

// ===== 3b) Lộ trình mục tiêu điểm cam kết theo bậc thang liên tục =====
export interface TargetScoreLadder {
  recentScore: number;
  minTarget: number;
  maxTarget: number;
  recommendedTarget: number;
  presets: Array<{ value: number; tierLabel: string }>;
  stages: Array<{ stage: number; from: number; to: number }>;
}

function roundHalfPoint(v: number): number {
  return Math.round(v * 2) / 2;
}

export function formatVnScore(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

/**
 * Tính các nấc mục tiêu điểm sát thực tế cho chặng hiện tại và chuỗi bậc thang liên tiếp:
 * - Không bao giờ gợi ý nhảy cóc phi thực tế (vd 5 -> 8đ / 5 -> 9đ).
 * - S < 4.0: trần chặng đầu tối đa 5.5đ (vượt trung bình).
 * - 4.0 <= S < 9.5: trần tối đa maxTarget = min(10, max(5.5, round05(S + 2.0))).
 * - S >= 9.5: giữ mốc 9.5 -> 10đ.
 */
export function computeTargetScoreLadder(
  rawRecentScore: number,
  chosenTarget?: number | null,
): TargetScoreLadder {
  const s = Math.max(0, Math.min(10, Math.round(rawRecentScore * 10) / 10));
  const maxTarget =
    s < 4.0
      ? 5.5
      : s >= 9.5
        ? 10
        : Math.min(10, Math.max(5.5, roundHalfPoint(s + 2.0)));
  const minTarget =
    s >= 9.5
      ? 9.5
      : Math.min(maxTarget, Math.max(4.5, roundHalfPoint(s + 0.5)));

  let rawCandidates: Array<{ value: number; tierLabel: string }>;
  if (s >= 9.5) {
    rawCandidates = [{ value: 10, tierLabel: "Giữ vững đỉnh cao" }];
  } else if (s < 4.0) {
    rawCandidates = [
      { value: 4.5, tierLabel: "Chắc gốc" },
      { value: 5.0, tierLabel: "Khuyên chọn" },
      { value: 5.5, tierLabel: "Bứt phá" },
    ];
  } else if (s < 6.0) {
    rawCandidates = [
      { value: Math.min(maxTarget, Math.max(5.0, roundHalfPoint(s + 1.0))), tierLabel: "Chắc gốc" },
      { value: Math.min(maxTarget, Math.max(5.5, roundHalfPoint(s + 1.5))), tierLabel: "Khuyên chọn" },
      { value: Math.min(maxTarget, Math.max(6.0, roundHalfPoint(s + 2.0))), tierLabel: "Bứt phá" },
    ];
  } else {
    rawCandidates = [
      { value: Math.min(maxTarget, roundHalfPoint(s + 0.5)), tierLabel: "Chắc gốc" },
      { value: Math.min(maxTarget, roundHalfPoint(s + 1.0)), tierLabel: "Khuyên chọn" },
      { value: Math.min(maxTarget, roundHalfPoint(s + 1.5)), tierLabel: "Bứt phá" },
    ];
  }

  const seen = new Set<number>();
  const presets: Array<{ value: number; tierLabel: string }> = [];
  for (const item of rawCandidates) {
    const val = Math.max(minTarget, Math.min(maxTarget, item.value));
    if (!seen.has(val)) {
      seen.add(val);
      presets.push({ value: val, tierLabel: item.tierLabel });
    }
  }
  presets.sort((a, b) => a.value - b.value);

  const recommendedTarget =
    presets.find((p) => p.tierLabel === "Khuyên chọn")?.value ??
    presets[Math.min(1, presets.length - 1)]?.value ??
    maxTarget;

  const activeTarget =
    typeof chosenTarget === "number" && Number.isFinite(chosenTarget)
      ? Math.max(minTarget, Math.min(maxTarget, Math.round(chosenTarget * 10) / 10))
      : recommendedTarget;

  // Chuỗi chặng liên tiếp (tối đa 3 chặng nối tiếp tới mốc 10đ)
  const stages: Array<{ stage: number; from: number; to: number }> = [];
  stages.push({ stage: 1, from: s, to: activeTarget });
  let prev = activeTarget;
  while (stages.length < 3 && prev < 10) {
    const step = prev < 6.0 ? 1.5 : 1.0;
    const next = Math.min(10, roundHalfPoint(prev + step));
    if (next <= prev) break;
    stages.push({ stage: stages.length + 1, from: prev, to: next });
    prev = next;
  }

  return {
    recentScore: s,
    minTarget,
    maxTarget,
    recommendedTarget,
    presets,
    stages,
  };
}

export function clampTargetMathScore(recentScore: number, rawTargetScore: number): number {
  const ladder = computeTargetScoreLadder(recentScore);
  const rounded = Math.round(rawTargetScore * 10) / 10;
  return Math.max(ladder.minTarget, Math.min(ladder.maxTarget, rounded));
}

// ===== 4) Lịch thi năm học 2026–2027 (Tây Ninh + trường riêng + lùi 1 tuần an toàn) =====
export function vnDateParts(now: Date = new Date()): { year: number; month: number; day: number; iso: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? now.getFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? now.getMonth() + 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? now.getDate());
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, iso };
}

/** 01/08 -> 14/09 đầu năm học: tự gán Bài 1 đầu năm không cần hỏi tiến độ. */
export function isStartOfSchoolYearWindow(now: Date = new Date()): boolean {
  const { month, day } = vnDateParts(now);
  return month === 8 || (month === 9 && day <= 14);
}

export function defaultStartAnchors(grade: GradeCode): { algebra: string; geometry: string } {
  if (grade === "10") return { algebra: "10.1", geometry: "10.5" };
  if (grade === "11") return { algebra: "11.1", geometry: "11.10" };
  return { algebra: "12.1", geometry: "12.6" };
}

export interface PredictedExamInfo {
  examKind: "GK1" | "HK1" | "GK2" | "HK2";
  examDate: string; // YYYY-MM-DD
  daysToExam: number;
  label: string;
  schoolNote: string;
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00+07:00`);
  const b = Date.parse(`${toIso}T00:00:00+07:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 30;
  return Math.round((b - a) / 86_400_000);
}

const TERM_LABELS: Record<"GK1" | "HK1" | "GK2" | "HK2", string> = {
  GK1: "Kiểm tra Giữa học kỳ I",
  HK1: "Kiểm tra Cuối học kỳ I",
  GK2: "Kiểm tra Giữa học kỳ II",
  HK2: "Kiểm tra Cuối học kỳ II",
};

export function predictUpcomingExam(
  grade: GradeCode,
  _schoolName: string,
  now: Date = new Date(),
  override?: { examKind?: string; examDate?: string },
): PredictedExamInfo {
  const todayIso = vnDateParts(now).iso;
  const ovKind = (override?.examKind ?? "").toUpperCase();
  const ovDate = (override?.examDate ?? "").trim();
  if (
    (ovKind === "GK1" || ovKind === "HK1" || ovKind === "GK2" || ovKind === "HK2") &&
    /^\d{4}-\d{2}-\d{2}$/.test(ovDate)
  ) {
    const days = daysBetweenIso(todayIso, ovDate);
    if (days >= -2) {
      return {
        examKind: ovKind,
        examDate: ovDate,
        daysToExam: Math.max(0, days),
        label: TERM_LABELS[ovKind],
        schoolNote: "",
      };
    }
  }

  // Lịch mặc định năm học 2026–2027 (lịch riêng theo trường do Admin cấu hình trong bảng school_exam_schedules).
  const is12 = grade === "12";

  const milestones: Array<{
    kind: "GK1" | "HK1" | "GK2" | "HK2";
    startIso: string;
    endIso: string;
    note: string;
  }> = [
    { kind: "GK1", startIso: "2026-10-19", endIso: "2026-10-31", note: "" },
    {
      kind: "HK1",
      startIso: "2026-12-28",
      endIso: "2027-01-09",
      note: "",
    },
    {
      kind: "GK2",
      startIso: is12 ? "2027-03-01" : "2027-03-08",
      endIso: is12 ? "2027-03-13" : "2027-03-20",
      note: "",
    },
    {
      kind: "HK2",
      startIso: is12 ? "2027-05-03" : "2027-05-10",
      endIso: is12 ? "2027-05-15" : "2027-05-22",
      note: is12 ? "Thi sớm để ôn TN THPT & V-ACT Đợt 2" : "",
    },
  ];

  for (const m of milestones) {
    if (todayIso <= m.endIso) {
      const days = Math.max(0, daysBetweenIso(todayIso, m.startIso));
      return {
        examKind: m.kind,
        examDate: m.startIso,
        daysToExam: days,
        label: TERM_LABELS[m.kind],
        schoolNote: m.note,
      };
    }
  }

  // Hết năm học -> mặc định quay vòng sang GK1 năm sau
  const nextYear = vnDateParts(now).year + (vnDateParts(now).month >= 8 ? 0 : 0);
  const fallbackIso = `${nextYear}-10-19`;
  return {
    examKind: "GK1",
    examDate: fallbackIso,
    daysToExam: Math.max(0, daysBetweenIso(todayIso, fallbackIso)),
    label: TERM_LABELS.GK1,
    schoolNote: "",
  };
}

// ===== 5) Định vị tiến độ học trên lớp (+1 tuần đi trước vs Nước rút <= 18 ngày) =====
export interface PacedLessonScope {
  phase: "ahead" | "kttx" | "sprint";
  currentAlgebraCode: string;
  currentGeometryCode: string;
  nextAlgebraCode: string;
  nextGeometryCode: string;
  learnedCodes: string[];
  aheadCodes: string[];
  examScopeCodes: string[];
  focusCodes: string[];
  isKttxWindow: boolean;
}

export function lessonTitleForCode(grade: GradeCode, code: string): string {
  for (const ch of PRECISION_CHAPTERS[grade]) {
    const found = ch.lessons.find((l) => l.code === code);
    if (found) return `Bài ${found.n}: ${found.title}`;
  }
  return code;
}

export function chapterOfLessonCode(grade: GradeCode, code: string): number | null {
  for (const ch of PRECISION_CHAPTERS[grade]) {
    if (ch.lessons.some((l) => l.code === code)) return ch.chapterNumber;
  }
  return null;
}

export function computePacedLessonScope(opts: {
  grade: GradeCode;
  currentAlgebraCode?: string;
  currentGeometryCode?: string;
  progressAnchoredAt?: number | null;
  upcomingExamKind: "GK1" | "HK1" | "GK2" | "HK2";
  daysToExam: number;
  nowMs?: number;
}): PacedLessonScope {
  const tracks = TRACK_LESSONS[opts.grade];
  const defaults = defaultStartAnchors(opts.grade);
  const nowMs = opts.nowMs ?? Date.now();

  let algIdx = tracks.algebra.indexOf((opts.currentAlgebraCode ?? "").trim());
  if (algIdx < 0) algIdx = tracks.algebra.indexOf(defaults.algebra);
  if (algIdx < 0) algIdx = 0;

  let geoIdx = tracks.geometry.indexOf((opts.currentGeometryCode ?? "").trim());
  if (geoIdx < 0) geoIdx = tracks.geometry.indexOf(defaults.geometry);
  if (geoIdx < 0) geoIdx = 0;

  // Cộng tiến độ tự động theo số tuần trôi qua kể từ ngày học sinh neo bài trên lớp
  if (opts.progressAnchoredAt && opts.progressAnchoredAt > 0 && nowMs > opts.progressAnchoredAt) {
    const weeksElapsed = Math.min(12, Math.floor((nowMs - opts.progressAnchoredAt) / (7 * 86_400_000)));
    const deltaLessons = Math.floor(weeksElapsed * 0.75);
    algIdx = Math.min(tracks.algebra.length - 1, algIdx + deltaLessons);
    geoIdx = Math.min(tracks.geometry.length - 1, geoIdx + Math.floor(weeksElapsed * 0.5));
  }

  const curAlg = tracks.algebra[algIdx] ?? defaults.algebra;
  const curGeo = tracks.geometry[geoIdx] ?? defaults.geometry;
  const nextAlg = tracks.algebra[Math.min(tracks.algebra.length - 1, algIdx + 1)] ?? curAlg;
  const nextGeo = tracks.geometry[Math.min(tracks.geometry.length - 1, geoIdx + 1)] ?? curGeo;

  const learnedCodes = [
    ...tracks.algebra.slice(0, algIdx + 1),
    ...tracks.geometry.slice(0, geoIdx + 1),
  ];
  const aheadCodes = [...new Set([curAlg, nextAlg, curGeo, nextGeo])];
  const examScopeCodes = TERM_LESSON_SCOPES[opts.grade][opts.upcomingExamKind] ?? learnedCodes;

  // Kiểm tra cuối cụm chương -> cửa sổ KTTX 15 phút
  const algChCur = chapterOfLessonCode(opts.grade, curAlg);
  const algChNext = chapterOfLessonCode(opts.grade, nextAlg);
  const geoChCur = chapterOfLessonCode(opts.grade, curGeo);
  const geoChNext = chapterOfLessonCode(opts.grade, nextGeo);
  const isKttxWindow =
    opts.daysToExam > 18 &&
    ((algChCur !== null && algChNext !== null && algChNext !== algChCur) ||
      (geoChCur !== null && geoChNext !== null && geoChNext !== geoChCur));

  const phase: "ahead" | "kttx" | "sprint" =
    opts.daysToExam <= 18 ? "sprint" : isKttxWindow ? "kttx" : "ahead";

  const focusCodes =
    phase === "sprint"
      ? [...new Set([...examScopeCodes, ...learnedCodes.slice(-4)])]
      : phase === "kttx"
        ? [...new Set([...learnedCodes.slice(-5), curAlg, curGeo])]
        : aheadCodes;

  return {
    phase,
    currentAlgebraCode: curAlg,
    currentGeometryCode: curGeo,
    nextAlgebraCode: nextAlg,
    nextGeometryCode: nextGeo,
    learnedCodes: [...new Set(learnedCodes)],
    aheadCodes,
    examScopeCodes,
    focusCodes,
    isKttxWindow,
  };
}

// ===== 6) Schema AI đọc ảnh tờ đề cương / tin nhắn Zalo =====
export const classroomBlueprintAiSchema = z.object({
  examKind: z.enum(["KTTX", "GK1", "HK1", "GK2", "HK2", "THPT"]).default("HK1"),
  examDate: z.string().default(""),
  durationMinutes: z.number().int().min(15).max(180).default(60),
  knowledgeCodes: z.array(z.string()).default([]),
  mcCount: z.number().int().min(0).max(50).default(12),
  tfCount: z.number().int().min(0).max(12).default(2),
  saCount: z.number().int().min(0).max(20).default(4),
  essayCount: z.number().int().min(0).max(10).default(0),
  essayNote: z.string().default(""),
  summaryLine: z.string().default(""),
});

export function validCodesSetForGrade(grade: GradeCode): Set<string> {
  const out = new Set<string>();
  for (const ch of PRECISION_CHAPTERS[grade]) {
    for (const l of ch.lessons) out.add(l.code);
  }
  return out;
}

export function filterCodesToGrade(grade: GradeCode, codes: string[]): string[] {
  const allowed = validCodesSetForGrade(grade);
  const out: string[] = [];
  for (const raw of codes) {
    const clean = String(raw ?? "").trim();
    if (allowed.has(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

export function buildBlueprintAiPrompt(opts: {
  grade: GradeCode;
  schoolName: string;
  textNote?: string;
  examKindHint?: string;
  examDateHint?: string;
}): string {
  const lessonLines = PRECISION_CHAPTERS[opts.grade]
    .map(
      (ch) =>
        `Chương ${ch.chapterNumber} (${ch.title}): ` +
        ch.lessons.map((l) => `${l.code} = Bài ${l.n} ${l.title}`).join("; "),
    )
    .join("\n");

  return [
    `Bạn là trợ lý phân tích đề cương / tin nhắn dặn dò kiểm tra Toán lớp ${opts.grade} (SGK Kết nối tri thức).`,
    `Trường học sinh: ${opts.schoolName || "(chưa rõ)"}.`,
    opts.examKindHint ? `Gợi ý kỳ thi: ${opts.examKindHint}.` : "",
    opts.examDateHint ? `Gợi ý ngày thi: ${opts.examDateHint}.` : "",
    "",
    "Hãy đọc ảnh đề cương (nếu có) và/hoặc ghi chú văn bản dưới đây rồi trích ĐÚNG 1 JSON gồm:",
    "- examKind: một trong KTTX | GK1 | HK1 | GK2 | HK2 | THPT.",
    "- examDate: định dạng YYYY-MM-DD nếu có ngày rõ ràng, ngược lại để rỗng \"\".",
    "- durationMinutes: số phút làm bài (thường 15, 45, 60 hoặc 90).",
    `- knowledgeCodes: mảng mã bài HỌC SINH SẼ THI, CHỈ ĐƯỢC CHỌN TỪ DANH SÁCH LỚP ${opts.grade} BÊN DƯỚI (tuyệt đối không đưa mã khối khác).`,
    "- mcCount: số câu trắc nghiệm 4 phương án (Phần I).",
    "- tfCount: số câu Đúng/Sai 4 ý (Phần II).",
    "- saCount: số câu Trả lời ngắn (Phần III).",
    "- essayCount: số câu Tự luận (Phần IV, 0 nếu không thi tự luận).",
    "- essayNote: ghi chú ngắn dạng bài tự luận giáo viên dặn (nếu có).",
    "- summaryLine: 1 dòng tóm tắt tiếng Việt thật gọn (< 140 ký tự), vd: 'HK1 · 60 phút · 12 TN + 2 Đ/S + 4 TLN · Trọng tâm Giới hạn & Song song'.",
    "",
    `=== DANH SÁCH MÃ BÀI TOÁN LỚP ${opts.grade} ===`,
    lessonLines,
    "",
    opts.textNote ? `=== TIN NHẮN / GHI CHÚ GIÁO VIÊN DẶN ===\n${opts.textNote}` : "(Chỉ có ảnh đính kèm)",
  ]
    .filter(Boolean)
    .join("\n");
}
