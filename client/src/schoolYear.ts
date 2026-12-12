// ===== Mốc năm học + PPCT (mục 1 lộ trình) =====
// Mốc kiểm tra + phân phối chương trình Toán KNTT năm học 2026–2027 nằm
// Ở MỘT CHỖ DUY NHẤT là file này. Muốn sửa ngày kiểm tra hay PPCT thì
// chỉ sửa ở đây rồi deploy lại — không sửa chỗ khác.
// Nguồn: file nghiên cứu
// ~/workspace/goals/online-math-learning-app/files/nghien-cuu-lich-thi-2026-2027.md
// - Mốc kiểm tra: §2.3 (GK/CK theo PPCT từng khối; CK I/II là đề chung Sở
//   theo CV 7802/SGDĐT-GDPT Tây Ninh).
// - PPCT: §3.1 (Toán 10, VnDoc), §3.2 (Toán 11, PPCT NXB + KHGD Quế Sơn),
//   §3.3 (Toán 12, Phụ lục I/III Mẫu 1 + KHGD Quế Sơn).
// - Bổ sung 10/12/2026: PPCT Toán 11/12 HK2 đã đủ (không còn chỗ "~").
//   Lưu ý nhỏ còn lại: B32/B33 Toán 11 — NXB ghi 2+2 tiết, Quế Sơn ghi
//   3+1 (tổng C9 vẫn 7 tiết, ranh giới tuần không đổi).
// - Quy ước tuần ranh giới: một tuần nằm trong 2 khoảng (vd tuần 8 Toán 10
//   vừa hết C3 vừa bắt đầu ôn GK1) thì thuộc về phần BẮT ĐẦU MUỘN HƠN
//   (tuần 8 = ôn GK1, tuần 13 Toán 10 = C5, tuần 5 Toán 12 HK2 = bài tập
//   cuối chương IV). PPCT từng trường có thể lệch ±1 tuần so với mẫu chung.
// - Ngày bắt đầu mỗi tuần lấy theo bảng §2.2 của file nghiên cứu (kể cả
//   tuần 3–4 HK2 quanh Tết: tuần 4 bắt đầu 08/02/2027, học lại từ 11/02).
// - Kiểm tra thường xuyên: 3 lần/học kỳ (TT 22/2021), KHÔNG có ngày cố
//   định — code không bịa ngày cho KTTX, chỉ hiện ghi chú.

import { daysUntil } from "./examDates";

export type GradeCode = "10" | "11" | "12";

export type LessonRef = {
  code: string; // mã bài của app, vd "12.5"
  chapter: number;
  lesson: number;
  title: string;
};

type ChapterInfo = { name: string; lessons: { n: number; title: string }[] };

// Chương → bài của từng khối (mã bài = số bài SGK, khớp mã app 10.x/11.x/12.x).
export const CHAPTERS: Record<GradeCode, Record<number, ChapterInfo>> = {
  "10": {
    1: { name: "Mệnh đề và tập hợp", lessons: [{ n: 1, title: "Mệnh đề" }, { n: 2, title: "Tập hợp và các phép toán trên tập hợp" }] },
    2: { name: "Bất phương trình và hệ BPT bậc nhất hai ẩn", lessons: [{ n: 3, title: "Bất phương trình bậc nhất hai ẩn" }, { n: 4, title: "Hệ BPT bậc nhất hai ẩn" }] },
    3: { name: "Hệ thức lượng trong tam giác", lessons: [{ n: 5, title: "Giá trị lượng giác của một góc từ 0° đến 180°" }, { n: 6, title: "Hệ thức lượng trong tam giác" }] },
    4: { name: "Vectơ", lessons: [{ n: 7, title: "Các khái niệm mở đầu" }, { n: 8, title: "Tổng và hiệu của hai vectơ" }, { n: 9, title: "Tích của một vectơ với một số" }, { n: 10, title: "Vectơ trong mặt phẳng tọa độ" }, { n: 11, title: "Tích vô hướng của hai vectơ" }] },
    5: { name: "Các số đặc trưng của mẫu số liệu không ghép nhóm", lessons: [{ n: 12, title: "Số gần đúng và sai số" }, { n: 13, title: "Các số đặc trưng đo xu thế trung tâm" }, { n: 14, title: "Các số đặc trưng đo độ phân tán" }] },
    6: { name: "Hàm số, đồ thị và ứng dụng", lessons: [{ n: 15, title: "Hàm số" }, { n: 16, title: "Hàm số bậc hai" }, { n: 17, title: "Dấu của tam thức bậc hai" }, { n: 18, title: "Phương trình quy về phương trình bậc hai" }] },
    7: { name: "Phương pháp tọa độ trong mặt phẳng", lessons: [{ n: 19, title: "Phương trình đường thẳng" }, { n: 20, title: "Vị trí tương đối, góc và khoảng cách" }, { n: 21, title: "Đường tròn trong mặt phẳng tọa độ" }, { n: 22, title: "Ba đường conic" }] },
    8: { name: "Đại số tổ hợp", lessons: [{ n: 23, title: "Quy tắc đếm" }, { n: 24, title: "Hoán vị, chỉnh hợp và tổ hợp" }, { n: 25, title: "Nhị thức Newton" }] },
    9: { name: "Tính xác suất theo định nghĩa cổ điển", lessons: [{ n: 26, title: "Biến cố và định nghĩa cổ điển của xác suất" }, { n: 27, title: "Thực hành tính xác suất theo định nghĩa cổ điển" }] },
  },
  "11": {
    1: { name: "Hàm số lượng giác và phương trình lượng giác", lessons: [{ n: 1, title: "Giá trị lượng giác của góc lượng giác" }, { n: 2, title: "Công thức lượng giác" }, { n: 3, title: "Hàm số lượng giác" }, { n: 4, title: "Phương trình lượng giác cơ bản" }] },
    2: { name: "Dãy số. Cấp số cộng và cấp số nhân", lessons: [{ n: 5, title: "Dãy số" }, { n: 6, title: "Cấp số cộng" }, { n: 7, title: "Cấp số nhân" }] },
    3: { name: "Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm", lessons: [{ n: 8, title: "Mẫu số liệu ghép nhóm" }, { n: 9, title: "Các số đặc trưng đo xu thế trung tâm" }] },
    4: { name: "Quan hệ song song trong không gian", lessons: [{ n: 10, title: "Đường thẳng và mặt phẳng trong không gian" }, { n: 11, title: "Hai đường thẳng song song" }, { n: 12, title: "Đường thẳng và mặt phẳng song song" }, { n: 13, title: "Hai mặt phẳng song song" }, { n: 14, title: "Phép chiếu song song" }] },
    5: { name: "Giới hạn. Hàm số liên tục", lessons: [{ n: 15, title: "Giới hạn của dãy số" }, { n: 16, title: "Giới hạn của hàm số" }, { n: 17, title: "Hàm số liên tục" }] },
    6: { name: "Hàm số mũ và hàm số lôgarit", lessons: [{ n: 18, title: "Lũy thừa với số mũ thực" }, { n: 19, title: "Lôgarit" }, { n: 20, title: "Hàm số mũ và hàm số lôgarit" }, { n: 21, title: "Phương trình, bất phương trình mũ và lôgarit" }] },
    7: { name: "Quan hệ vuông góc trong không gian", lessons: [{ n: 22, title: "Hai đường thẳng vuông góc" }, { n: 23, title: "Đường thẳng vuông góc với mặt phẳng" }, { n: 24, title: "Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng" }, { n: 25, title: "Hai mặt phẳng vuông góc" }, { n: 26, title: "Khoảng cách" }, { n: 27, title: "Thể tích" }] },
    8: { name: "Các quy tắc tính xác suất", lessons: [{ n: 28, title: "Biến cố hợp, biến cố giao, biến cố độc lập" }, { n: 29, title: "Công thức cộng xác suất" }, { n: 30, title: "Công thức nhân xác suất cho hai biến cố độc lập" }] },
    9: { name: "Đạo hàm", lessons: [{ n: 31, title: "Định nghĩa và ý nghĩa của đạo hàm" }, { n: 32, title: "Các quy tắc tính đạo hàm" }, { n: 33, title: "Đạo hàm cấp hai" }] },
  },
  "12": {
    1: { name: "Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số", lessons: [{ n: 1, title: "Tính đơn điệu và cực trị của hàm số" }, { n: 2, title: "Giá trị lớn nhất và giá trị nhỏ nhất của hàm số" }, { n: 3, title: "Đường tiệm cận của đồ thị hàm số" }, { n: 4, title: "Khảo sát sự biến thiên và vẽ đồ thị của hàm số" }, { n: 5, title: "Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn" }] },
    2: { name: "Vectơ và hệ trục tọa độ trong không gian", lessons: [{ n: 6, title: "Vectơ trong không gian" }, { n: 7, title: "Hệ trục tọa độ trong không gian" }, { n: 8, title: "Biểu thức tọa độ của các phép toán vectơ" }] },
    3: { name: "Các số đặc trưng đo độ phân tán của mẫu số liệu ghép nhóm", lessons: [{ n: 9, title: "Khoảng biến thiên và khoảng tứ phân vị" }, { n: 10, title: "Phương sai và độ lệch chuẩn" }] },
    4: { name: "Nguyên hàm và tích phân", lessons: [{ n: 11, title: "Nguyên hàm" }, { n: 12, title: "Tích phân" }, { n: 13, title: "Ứng dụng hình học của tích phân" }] },
    5: { name: "Phương pháp tọa độ trong không gian", lessons: [{ n: 14, title: "Phương trình mặt phẳng" }, { n: 15, title: "Phương trình đường thẳng trong không gian" }, { n: 16, title: "Công thức tính góc trong không gian" }, { n: 17, title: "Phương trình mặt cầu" }] },
    6: { name: "Xác suất có điều kiện", lessons: [{ n: 18, title: "Xác suất có điều kiện" }, { n: 19, title: "Công thức xác suất toàn phần và công thức Bayes" }] },
  },
};

export function lessonRef(grade: GradeCode, chapter: number, lesson: number): LessonRef {
  const info = CHAPTERS[grade][chapter];
  const found = info?.lessons.find((item) => item.n === lesson);
  return { code: `${grade}.${lesson}`, chapter, lesson, title: found?.title ?? "" };
}

// Một khoảng tuần trong PPCT: học chương nào, bài nào (bỏ trống = toàn bộ
// bài của chương); chapter null = tuần không học bài mới (ôn tập / kiểm
// tra / hoạt động trải nghiệm) thì ghi chú ở `note`.
type WeekSpan = { from: number; to: number; chapter: number | null; lessons?: number[]; note?: string };

const WEEK_SPANS: Record<GradeCode, { 1: WeekSpan[]; 2: WeekSpan[] }> = {
  "10": {
    1: [
      { from: 1, to: 3, chapter: 1 },
      { from: 4, to: 5, chapter: 2 },
      { from: 6, to: 8, chapter: 3 },
      { from: 8, to: 9, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ I" },
      { from: 9, to: 13, chapter: 4 },
      { from: 13, to: 16, chapter: 5 },
      { from: 16, to: 17, chapter: null, note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 18, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ I" },
    ],
    2: [
      { from: 1, to: 5, chapter: 6 },
      { from: 5, to: 9, chapter: 7 },
      { from: 9, to: 10, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ II" },
      { from: 10, to: 13, chapter: 8 },
      { from: 14, to: 15, chapter: 9 },
      { from: 16, to: 16, chapter: null, note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 17, chapter: null, note: "Ôn tập + kiểm tra cuối năm" },
    ],
  },
  "11": {
    1: [
      { from: 1, to: 4, chapter: 1 },
      { from: 4, to: 6, chapter: 2 },
      { from: 6, to: 7, chapter: 3 },
      { from: 8, to: 8, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ I" },
      { from: 9, to: 13, chapter: 4 },
      { from: 13, to: 15, chapter: 5 },
      { from: 16, to: 17, chapter: null, note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 18, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ I" },
    ],
    2: [
      { from: 1, to: 3, chapter: 6 },
      { from: 3, to: 9, chapter: 7 },
      { from: 9, to: 10, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ II" },
      { from: 10, to: 13, chapter: 8 },
      { from: 13, to: 15, chapter: 9 },
      { from: 15, to: 16, chapter: null, note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 17, chapter: null, note: "Ôn tập cuối năm + kiểm tra cuối năm" },
    ],
  },
  "12": {
    1: [
      { from: 1, to: 2, chapter: 1, lessons: [1] },
      { from: 3, to: 3, chapter: 1, lessons: [2] },
      { from: 4, to: 5, chapter: 1, lessons: [3] },
      { from: 5, to: 6, chapter: 1, lessons: [4] },
      { from: 7, to: 8, chapter: 1, lessons: [5] },
      { from: 9, to: 9, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ I" },
      { from: 10, to: 11, chapter: 2, lessons: [6] },
      { from: 12, to: 12, chapter: 2, lessons: [7] },
      { from: 13, to: 13, chapter: 2, lessons: [8] },
      { from: 14, to: 14, chapter: 3, lessons: [9], note: "Bài tập cuối chương II + Bài 9" },
      { from: 15, to: 15, chapter: 3, lessons: [10] },
      { from: 16, to: 17, chapter: null, note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 18, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ I" },
    ],
    2: [
      { from: 1, to: 2, chapter: 4, lessons: [11] },
      { from: 2, to: 3, chapter: 4, lessons: [12] },
      { from: 4, to: 5, chapter: 4, lessons: [13] },
      { from: 5, to: 5, chapter: null, note: "Bài tập cuối chương IV" },
      { from: 6, to: 6, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ II" },
      { from: 7, to: 8, chapter: 5, lessons: [14] },
      { from: 9, to: 10, chapter: 5, lessons: [15] },
      { from: 10, to: 11, chapter: 5, lessons: [16] },
      { from: 11, to: 12, chapter: 5, lessons: [17] },
      { from: 12, to: 12, chapter: null, note: "Bài tập cuối chương V" },
      { from: 13, to: 14, chapter: 6, lessons: [18] },
      { from: 14, to: 15, chapter: 6, lessons: [19] },
      { from: 15, to: 15, chapter: null, note: "Bài tập cuối chương VI" },
      { from: 16, to: 16, chapter: null, note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 17, chapter: null, note: "Ôn tập cuối năm + kiểm tra cuối kỳ II" },
    ],
  },
};

// Ngày bắt đầu (thứ Hai) của từng tuần, theo bảng §2.2 file nghiên cứu.
// HK1: tuần 1 bắt đầu 07/09/2026; HK2: tuần 1 bắt đầu 11/01/2027.
const WEEK_STARTS: { 1: Date[]; 2: Date[] } = {
  1: [
    new Date(2026, 8, 7), new Date(2026, 8, 14), new Date(2026, 8, 21), new Date(2026, 8, 28),
    new Date(2026, 9, 5), new Date(2026, 9, 12), new Date(2026, 9, 19), new Date(2026, 9, 26),
    new Date(2026, 10, 2), new Date(2026, 10, 9), new Date(2026, 10, 16), new Date(2026, 10, 23),
    new Date(2026, 10, 30), new Date(2026, 11, 7), new Date(2026, 11, 14), new Date(2026, 11, 21),
    new Date(2026, 11, 28), new Date(2027, 0, 4),
  ],
  2: [
    new Date(2027, 0, 11), new Date(2027, 0, 18), new Date(2027, 0, 25), new Date(2027, 1, 8),
    new Date(2027, 1, 15), new Date(2027, 1, 22), new Date(2027, 2, 1), new Date(2027, 2, 8),
    new Date(2027, 2, 15), new Date(2027, 2, 22), new Date(2027, 2, 29), new Date(2027, 3, 5),
    new Date(2027, 3, 12), new Date(2027, 3, 19), new Date(2027, 3, 26), new Date(2027, 4, 3),
    new Date(2027, 4, 10),
  ],
};

// Tuần học hiện tại (học kỳ + số tuần) theo ngày. null = ngoài năm học
// (trước 07/09/2026 hoặc sau tuần 17 HK2, tức sau 15/05/2027).
export function currentSchoolWeek(date: Date = new Date()): { semester: 1 | 2; week: number } | null {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const starts1 = WEEK_STARTS[1];
  const starts2 = WEEK_STARTS[2];
  if (day < starts1[0]!) return null;
  if (day < starts2[0]!) {
    let week = 1;
    for (let i = 0; i < starts1.length; i++) if (day >= starts1[i]!) week = i + 1;
    return { semester: 1, week };
  }
  if (day > new Date(2027, 4, 15)) return null;
  let week = 1;
  for (let i = 0; i < starts2.length; i++) if (day >= starts2[i]!) week = i + 1;
  return { semester: 2, week };
}

export type WeekPlan = { chapter: number | null; lessons: LessonRef[]; note?: string };

// Bài học của 1 tuần (theo PPCT). Tuần ranh giới thuộc về phần bắt đầu
// muộn hơn (xem quy ước ở đầu file).
export function weekPlan(grade: GradeCode, semester: 1 | 2, week: number): WeekPlan | null {
  const spans = WEEK_SPANS[grade][semester];
  let picked: WeekSpan | null = null;
  for (const span of spans) {
    if (week >= span.from && week <= span.to && (!picked || span.from >= picked.from)) picked = span;
  }
  if (!picked) return null;
  if (picked.chapter === null) return { chapter: null, lessons: [], note: picked.note };
  const numbers = picked.lessons ?? CHAPTERS[grade][picked.chapter]!.lessons.map((item) => item.n);
  return { chapter: picked.chapter, lessons: numbers.map((n) => lessonRef(grade, picked.chapter!, n)), note: picked.note };
}

// Mọi bài đã học tới tuần hiện tại (kể cả học kỳ trước nếu đang ở HK2),
// theo thứ tự chương/bài — dùng cho gợi ý ôn trước mốc kiểm tra.
export function lessonsUpTo(grade: GradeCode, semester: 1 | 2, week: number): LessonRef[] {
  const out: LessonRef[] = [];
  const seen = new Set<string>();
  const collect = (sem: 1 | 2, upto: number) => {
    for (const span of WEEK_SPANS[grade][sem]) {
      if (span.from > upto || span.chapter === null) continue;
      const numbers = span.lessons ?? CHAPTERS[grade][span.chapter]!.lessons.map((item) => item.n);
      for (const n of numbers) {
        const ref = lessonRef(grade, span.chapter!, n);
        if (!seen.has(ref.code)) { seen.add(ref.code); out.push(ref); }
      }
    }
  };
  if (semester === 2) collect(1, 18);
  collect(semester, week);
  return out.sort((a, b) => a.chapter - b.chapter || a.lesson - b.lesson);
}

// Gộp danh sách bài theo chương để hiển thị gọn, vd "C1 · B1–B2".
export function groupLessonsByChapter(lessons: LessonRef[]): { chapter: number; label: string }[] {
  const groups: { chapter: number; numbers: number[] }[] = [];
  for (const item of lessons) {
    let group = groups.find((g) => g.chapter === item.chapter);
    if (!group) { group = { chapter: item.chapter, numbers: [] }; groups.push(group); }
    group.numbers.push(item.lesson);
  }
  return groups.map(({ chapter, numbers }) => {
    const sorted = [...numbers].sort((a, b) => a - b);
    const ranges: string[] = [];
    let start = sorted[0]!;
    let prev = sorted[0]!;
    for (let i = 1; i <= sorted.length; i++) {
      const cur = sorted[i];
      if (cur === prev + 1) { prev = cur!; continue; }
      ranges.push(start === prev ? `B${start}` : `B${start}–B${prev}`);
      start = cur!;
      prev = cur!;
    }
    return { chapter, label: `C${chapter} · ${ranges.join(", ")}` };
  });
}

// ===== Mốc kiểm tra (theo PPCT từng khối, §2.3 file nghiên cứu) =====
export type ExamMilestone = { id: string; name: string; start: Date; end: Date };

export const MILESTONES: Record<GradeCode, ExamMilestone[]> = {
  "10": [
    { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 26), end: new Date(2026, 10, 7) },
    { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
    { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 2, 15), end: new Date(2027, 2, 27) },
    { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 10), end: new Date(2027, 4, 15) },
  ],
  "11": [
    { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 26), end: new Date(2026, 9, 31) },
    { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
    { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 2, 15), end: new Date(2027, 2, 27) },
    { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 10), end: new Date(2027, 4, 15) },
  ],
  "12": [
    { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 10, 2), end: new Date(2026, 10, 7) },
    { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2027, 0, 4), end: new Date(2027, 0, 9) },
    { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 1, 22), end: new Date(2027, 1, 27) },
    { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 10), end: new Date(2027, 4, 15) },
  ],
};

// Mốc chung khi học sinh chưa lưu khối: khoảng rộng nhất của cả 3 khối.
export const GENERIC_MILESTONES: ExamMilestone[] = [
  { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 26), end: new Date(2026, 10, 7) },
  { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
  { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 1, 22), end: new Date(2027, 2, 27) },
  { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 10), end: new Date(2027, 4, 15) },
];

// Mốc kiểm tra sắp tới nhất (đang diễn ra cũng tính là sắp tới). null =
// đã qua hết các mốc của năm học.
export function nextMilestone(grade: GradeCode | null, from: Date = new Date()): ExamMilestone | null {
  const list = grade ? MILESTONES[grade] : GENERIC_MILESTONES;
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (const item of list) {
    if (day <= item.end) return item;
  }
  return null;
}

export function milestoneDaysLeft(milestone: ExamMilestone, from: Date = new Date()): number {
  return daysUntil(milestone.start, from);
}

export function formatDateRange(start: Date, end: Date): string {
  const fmt = (d: Date) => d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${fmt(start)} – ${fmt(end)}`;
}

// Dòng chương/bài của đề ("C5 · B12–B14", "C6–C9", "Toán 10 · B16, B21")
// có bao phủ bài `lessonCode` ("12.5") không? Cần khối của đề (examGrade):
// số bài B trùng nhau giữa các khối nên đề không rõ khối thì không tính
// (tránh gán nhầm đề Toán 10 cho học sinh lớp 12).
export function summaryCoversLesson(summary: string | null, examGrade: string | null, lessonCode: string): boolean {
  if (!summary) return false;
  const [gradePart, lessonPart] = lessonCode.split(".");
  const lesson = Number(lessonPart);
  if (!gradePart || !lesson) return false;
  // Dạng "Toán 10 · B16, B21": khối nằm ngay trong dòng tóm tắt.
  const prefixed = summary.match(/^Toán\s(\d+)\s·/);
  if (prefixed) {
    if (prefixed[1] !== gradePart) return false;
  } else if (!examGrade || examGrade !== gradePart) {
    return false;
  }
  const numbers = new Set<number>();
  // Khoảng chương "C6–C9" (không ghi số bài): mở rộng theo PPCT của khối.
  const chapterRange = summary.match(/C(\d+)\s*[–-]\s*C?(\d+)/);
  if (chapterRange) {
    const from = Number(chapterRange[1]);
    const to = Number(chapterRange[2]);
    const chapters = CHAPTERS[gradePart as GradeCode] ?? {};
    for (let c = from; c <= to; c++) {
      for (const item of chapters[c]?.lessons ?? []) numbers.add(item.n);
    }
  }
  // Số bài: "B12–B14" → 12..14; "B8, B9, B11" → từng số.
  const bPattern = /B(\d+)(?:\s*[–-]\s*B?(\d+))?/g;
  let match: RegExpExecArray | null;
  while ((match = bPattern.exec(summary)) !== null) {
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    for (let n = from; n <= to; n++) numbers.add(n);
  }
  return numbers.has(lesson);
}
