import { daysUntil } from "./examDates"; export type GradeCode = "10" | "11" | "12"; export type ExamMilestoneId = "gk1" | "ck1" | "gk2" | "ck2";
export type LessonRef = { code: string; chapter: number; lesson: number; title: string; };
type ChapterInfo = { name: string; lessons: { n: number; title: string }[] }; export const CHAPTERS: Record<GradeCode, Record<number, ChapterInfo>> = { "10": {
    1: { name: "Mệnh đề và tập hợp", lessons: [{ n: 1, title: "Mệnh đề" }, { n: 2, title: "Tập hợp và các phép toán trên tập hợp" }] },
    2: { name: "Bất phương trình và hệ BPT bậc nhất hai ẩn", lessons: [{ n: 3, title: "Bất phương trình bậc nhất hai ẩn" }, { n: 4, title: "Hệ BPT bậc nhất hai ẩn" }] },
    3: { name: "Hệ thức lượng trong tam giác", lessons: [{ n: 5, title: "Giá trị lượng giác của một góc từ 0° đến 180°" }, { n: 6, title: "Hệ thức lượng trong tam giác" }] },
    4: { name: "Vectơ", lessons: [{ n: 7, title: "Các khái niệm mở đầu" }, { n: 8, title: "Tổng và hiệu của hai vectơ" }, { n: 9, title: "Tích của một vectơ với một số" }, { n: 10, title: "Vectơ trong mặt phẳng tọa độ" }, { n: 11, title: "Tích vô hướng của hai vectơ" }] },
    5: { name: "Các số đặc trưng của mẫu số liệu không ghép nhóm", lessons: [{ n: 12, title: "Số gần đúng và sai số" }, { n: 13, title: "Các số đặc trưng đo xu thế trung tâm" }, { n: 14, title: "Các số đặc trưng đo độ phân tán" }] },
    6: { name: "Hàm số, đồ thị và ứng dụng", lessons: [{ n: 15, title: "Hàm số" }, { n: 16, title: "Hàm số bậc hai" }, { n: 17, title: "Dấu của tam thức bậc hai" }, { n: 18, title: "Phương trình quy về phương trình bậc hai" }] },
    7: { name: "Phương pháp tọa độ trong mặt phẳng", lessons: [{ n: 19, title: "Phương trình đường thẳng" }, { n: 20, title: "Vị trí tương đối, góc và khoảng cách" }, { n: 21, title: "Đường tròn trong mặt phẳng tọa độ" }, { n: 22, title: "Ba đường conic" }] },
    8: { name: "Đại số tổ hợp", lessons: [{ n: 23, title: "Quy tắc đếm" }, { n: 24, title: "Hoán vị, chỉnh hợp và tổ hợp" }, { n: 25, title: "Nhị thức Newton" }] },
    9: { name: "Tính xác suất theo định nghĩa cổ điển", lessons: [{ n: 26, title: "Biến cố và định nghĩa cổ điển của xác suất" }, { n: 27, title: "Thực hành tính xác suất theo định nghĩa cổ điển" }] },
  }, "11": {
    1: { name: "Hàm số lượng giác và phương trình lượng giác", lessons: [{ n: 1, title: "Giá trị lượng giác của góc lượng giác" }, { n: 2, title: "Công thức lượng giác" }, { n: 3, title: "Hàm số lượng giác" }, { n: 4, title: "Phương trình lượng giác cơ bản" }] },
    2: { name: "Dãy số. Cấp số cộng và cấp số nhân", lessons: [{ n: 5, title: "Dãy số" }, { n: 6, title: "Cấp số cộng" }, { n: 7, title: "Cấp số nhân" }] },
    3: { name: "Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm", lessons: [{ n: 8, title: "Mẫu số liệu ghép nhóm" }, { n: 9, title: "Các số đặc trưng đo xu thế trung tâm" }] },
    4: { name: "Quan hệ song song trong không gian", lessons: [{ n: 10, title: "Đường thẳng và mặt phẳng trong không gian" }, { n: 11, title: "Hai đường thẳng song song" }, { n: 12, title: "Đường thẳng và mặt phẳng song song" }, { n: 13, title: "Hai mặt phẳng song song" }, { n: 14, title: "Phép chiếu song song" }] },
    5: { name: "Giới hạn. Hàm số liên tục", lessons: [{ n: 15, title: "Giới hạn của dãy số" }, { n: 16, title: "Giới hạn của hàm số" }, { n: 17, title: "Hàm số liên tục" }] },
    6: { name: "Hàm số mũ và hàm số lôgarit", lessons: [{ n: 18, title: "Lũy thừa với số mũ thực" }, { n: 19, title: "Lôgarit" }, { n: 20, title: "Hàm số mũ và hàm số lôgarit" }, { n: 21, title: "Phương trình, bất phương trình mũ và lôgarit" }] },
    7: { name: "Quan hệ vuông góc trong không gian", lessons: [{ n: 22, title: "Hai đường thẳng vuông góc" }, { n: 23, title: "Đường thẳng vuông góc với mặt phẳng" }, { n: 24, title: "Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng" }, { n: 25, title: "Hai mặt phẳng vuông góc" }, { n: 26, title: "Khoảng cách" }, { n: 27, title: "Thể tích" }] },
    8: { name: "Các quy tắc tính xác suất", lessons: [{ n: 28, title: "Biến cố hợp, biến cố giao, biến cố độc lập" }, { n: 29, title: "Công thức cộng xác suất" }, { n: 30, title: "Công thức nhân xác suất cho hai biến cố độc lập" }] },
    9: { name: "Đạo hàm", lessons: [{ n: 31, title: "Định nghĩa và ý nghĩa của đạo hàm" }, { n: 32, title: "Các quy tắc tính đạo hàm" }, { n: 33, title: "Đạo hàm cấp hai" }] },
  }, "12": {
    1: { name: "Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số", lessons: [{ n: 1, title: "Tính đơn điệu và cực trị của hàm số" }, { n: 2, title: "Giá trị lớn nhất và giá trị nhỏ nhất của hàm số" }, { n: 3, title: "Đường tiệm cận của đồ thị hàm số" }, { n: 4, title: "Khảo sát sự biến thiên và vẽ đồ thị của hàm số" }, { n: 5, title: "Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn" }] },
    2: { name: "Vectơ và hệ trục tọa độ trong không gian", lessons: [{ n: 6, title: "Vectơ trong không gian" }, { n: 7, title: "Hệ trục tọa độ trong không gian" }, { n: 8, title: "Biểu thức tọa độ của các phép toán vectơ" }] },
    3: { name: "Các số đặc trưng đo độ phân tán của mẫu số liệu ghép nhóm", lessons: [{ n: 9, title: "Khoảng biến thiên và khoảng tứ phân vị" }, { n: 10, title: "Phương sai và độ lệch chuẩn" }] },
    4: { name: "Nguyên hàm và tích phân", lessons: [{ n: 11, title: "Nguyên hàm" }, { n: 12, title: "Tích phân" }, { n: 13, title: "Ứng dụng hình học của tích phân" }] },
    5: { name: "Phương pháp tọa độ trong không gian", lessons: [{ n: 14, title: "Phương trình mặt phẳng" }, { n: 15, title: "Phương trình đường thẳng trong không gian" }, { n: 16, title: "Công thức tính góc trong không gian" }, { n: 17, title: "Phương trình mặt cầu" }] },
    6: { name: "Xác suất có điều kiện", lessons: [{ n: 18, title: "Xác suất có điều kiện" }, { n: 19, title: "Công thức xác suất toàn phần và công thức Bayes" }] },
  }, }; export function lessonRef(grade: GradeCode, chapter: number, lesson: number): LessonRef { const info = CHAPTERS[grade][chapter];
  const found = info?.lessons.find((item) => item.n === lesson); return { code: `${grade}.${lesson}`, chapter, lesson, title: found?.title ?? "" }; }
type WeekSpan = { from: number; to: number; chapter: number | null; lessons?: number[]; note?: string };
const WEEK_SPANS: Record<GradeCode, { 1: WeekSpan[]; 2: WeekSpan[] }> = { "10": { 1: [{ from: 1, to: 2, chapter: 1, lessons: [1, 2] },
      { from: 1, to: 2, chapter: 3, lessons: [5] }, { from: 3, to: 4, chapter: 1, lessons: [2] }, { from: 3, to: 4, chapter: 3, lessons: [6] },
      { from: 5, to: 7, chapter: 2, lessons: [3, 4] }, { from: 5, to: 7, chapter: 3, lessons: [6] },
      { from: 8, to: 8, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ I" }, { from: 9, to: 12, chapter: 4, lessons: [7, 8] },
      { from: 9, to: 12, chapter: 5, lessons: [12, 13, 14] }, { from: 13, to: 16, chapter: 4, lessons: [9, 10, 11], note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 18, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ I" },], 2: [{ from: 1, to: 2, chapter: 6, lessons: [15] },
      { from: 1, to: 2, chapter: 7, lessons: [19] }, { from: 3, to: 5, chapter: 6, lessons: [16, 17] }, { from: 3, to: 5, chapter: 7, lessons: [20] },
      { from: 6, to: 7, chapter: 6, lessons: [18] }, { from: 6, to: 7, chapter: 7, lessons: [21], note: "Hoạt động thực hành trải nghiệm" },
      { from: 8, to: 8, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ II" }, { from: 9, to: 13, chapter: 7, lessons: [22] },
      { from: 9, to: 13, chapter: 8, lessons: [23, 24, 25] }, { from: 14, to: 16, chapter: 9, lessons: [26, 27], note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 17, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ II" },], }, "11": { 1: [{ from: 1, to: 5, chapter: 1, lessons: [1, 2, 3, 4] },
      { from: 1, to: 5, chapter: 4, lessons: [10, 11] }, { from: 6, to: 7, chapter: 2, lessons: [5, 6] }, { from: 6, to: 7, chapter: 4, lessons: [11, 12] },
      { from: 8, to: 8, chapter: 2, lessons: [7] }, { from: 8, to: 8, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ I" },
      { from: 9, to: 12, chapter: 4, lessons: [12, 13] }, { from: 9, to: 12, chapter: 5, lessons: [15, 16, 17] },
      { from: 13, to: 16, chapter: 3, lessons: [8, 9] }, { from: 13, to: 16, chapter: 4, lessons: [13, 14], note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 18, chapter: null, note: "HĐTN + Ôn tập + kiểm tra cuối kỳ I" },], 2: [{ from: 1, to: 4, chapter: 6, lessons: [18, 19, 20, 21] },
      { from: 1, to: 4, chapter: 7, lessons: [22, 23] }, { from: 5, to: 7, chapter: 7, lessons: [23, 24] }, { from: 5, to: 7, chapter: 9, lessons: [31, 32] },
      { from: 8, to: 8, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ II" }, { from: 9, to: 9, chapter: 7, lessons: [25] },
      { from: 9, to: 9, chapter: 9, lessons: [33] }, { from: 10, to: 15, chapter: 7, lessons: [25, 26, 27] },
      { from: 10, to: 15, chapter: 8, lessons: [28, 29, 30] }, { from: 16, to: 17, chapter: null, note: "HĐTN + Ôn tập + kiểm tra cuối kỳ II" },], }, "12": {
    1: [{ from: 1, to: 3, chapter: 1, lessons: [1] }, { from: 1, to: 3, chapter: 2, lessons: [6] }, { from: 4, to: 6, chapter: 1, lessons: [2, 3] },
      { from: 4, to: 6, chapter: 2, lessons: [6] }, { from: 7, to: 7, chapter: 1, lessons: [3, 4] }, { from: 7, to: 7, chapter: 2, lessons: [7] },
      { from: 8, to: 8, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ I" }, { from: 9, to: 10, chapter: 1, lessons: [4] },
      { from: 9, to: 10, chapter: 2, lessons: [7] }, { from: 11, to: 13, chapter: 1, lessons: [5] }, { from: 11, to: 13, chapter: 2, lessons: [8] },
      { from: 14, to: 16, chapter: 3, lessons: [9, 10], note: "Hoạt động thực hành trải nghiệm" },
      { from: 17, to: 18, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ I" },], 2: [{ from: 1, to: 2, chapter: 4, lessons: [11] },
      { from: 1, to: 2, chapter: 5, lessons: [14] }, { from: 3, to: 4, chapter: 4, lessons: [12] }, { from: 3, to: 4, chapter: 5, lessons: [14] },
      { from: 5, to: 6, chapter: 4, lessons: [13] }, { from: 5, to: 6, chapter: 5, lessons: [14] }, { from: 7, to: 7, chapter: 5, lessons: [15] },
      { from: 7, to: 7, chapter: null, note: "Ôn tập + kiểm tra giữa kỳ II" }, { from: 8, to: 9, chapter: 4, lessons: [13] },
      { from: 8, to: 9, chapter: 5, lessons: [15], note: "Hoạt động thực hành trải nghiệm" }, { from: 10, to: 11, chapter: 5, lessons: [15] },
      { from: 10, to: 11, chapter: 6, lessons: [18] }, { from: 12, to: 13, chapter: 5, lessons: [16] }, { from: 12, to: 13, chapter: 6, lessons: [19] },
      { from: 14, to: 15, chapter: 5, lessons: [17] }, { from: 14, to: 15, chapter: 6, lessons: [19] },
      { from: 16, to: 17, chapter: null, note: "Ôn tập + kiểm tra cuối kỳ II" },], }, }; const WEEK_STARTS: { 1: Date[]; 2: Date[] } = { 1: [
    new Date(2026, 8, 7), new Date(2026, 8, 14), new Date(2026, 8, 21), new Date(2026, 8, 28),
    new Date(2026, 9, 5), new Date(2026, 9, 12), new Date(2026, 9, 19), new Date(2026, 9, 26),
    new Date(2026, 10, 2), new Date(2026, 10, 9), new Date(2026, 10, 16), new Date(2026, 10, 23),
    new Date(2026, 10, 30), new Date(2026, 11, 7), new Date(2026, 11, 14), new Date(2026, 11, 21), new Date(2026, 11, 28), new Date(2027, 0, 4),], 2: [
    new Date(2027, 0, 11), new Date(2027, 0, 18), new Date(2027, 0, 25),
    new Date(2027, 1, 15), new Date(2027, 1, 22), new Date(2027, 2, 1), new Date(2027, 2, 8),
    new Date(2027, 2, 15), new Date(2027, 2, 22), new Date(2027, 2, 29), new Date(2027, 3, 5),
    new Date(2027, 3, 12), new Date(2027, 3, 19), new Date(2027, 3, 26), new Date(2027, 4, 3), new Date(2027, 4, 10), new Date(2027, 4, 17),], };
export const SCHOOL_YEAR_END = new Date(2027, 4, 22); export function currentSchoolWeek(date: Date = new Date()): { semester: 1 | 2; week: number } | null {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()); const starts1 = WEEK_STARTS[1]; const starts2 = WEEK_STARTS[2];
  if (day < starts1[0]!) return null; if (day < starts2[0]!) { let week = 1; for (let i = 0; i < starts1.length; i++) if (day >= starts1[i]!) week = i + 1;
    return { semester: 1, week }; }
  if (day > SCHOOL_YEAR_END) return null; let week = 1; for (let i = 0; i < starts2.length; i++) if (day >= starts2[i]!) week = i + 1;
  return { semester: 2, week }; }
export type WeekPlan = { chapter: number | null; chapters: number[]; lessons: LessonRef[]; note?: string; };
export function weekPlan(grade: GradeCode, semester: 1 | 2, week: number): WeekPlan | null {
  const spans = WEEK_SPANS[grade][semester].filter((span) => week >= span.from && week <= span.to); if (spans.length === 0) return null;
  const lessons: LessonRef[] = []; const seenLessons = new Set<string>(); const chapters: number[] = []; const notes: string[] = []; for (const span of spans) {
    if (span.note && !notes.includes(span.note)) notes.push(span.note); if (span.chapter === null) continue;
    if (!chapters.includes(span.chapter)) chapters.push(span.chapter);
    const numbers = span.lessons ?? CHAPTERS[grade][span.chapter]!.lessons.map((item) => item.n); for (const n of numbers) {
      const ref = lessonRef(grade, span.chapter, n); if (!seenLessons.has(ref.code)) { seenLessons.add(ref.code); lessons.push(ref); } } }
  chapters.sort((a, b) => a - b); lessons.sort((a, b) => a.chapter - b.chapter || a.lesson - b.lesson); return { chapter: chapters[0] ?? null, chapters,
    lessons, note: notes.length > 0 ? notes.join(" · ") : undefined, }; }
export function lessonsUpTo(grade: GradeCode, semester: 1 | 2, week: number): LessonRef[] { const out: LessonRef[] = []; const seen = new Set<string>();
  const collect = (sem: 1 | 2, upto: number) => { for (const span of WEEK_SPANS[grade][sem]) { if (span.from > upto || span.chapter === null) continue;
      const numbers = span.lessons ?? CHAPTERS[grade][span.chapter]!.lessons.map((item) => item.n); for (const n of numbers) {
        const ref = lessonRef(grade, span.chapter, n); if (!seen.has(ref.code)) { seen.add(ref.code); out.push(ref); } } } };
  if (semester === 2) collect(1, 18); collect(semester, week); return out.sort((a, b) => a.chapter - b.chapter || a.lesson - b.lesson); }
export function lessonsForExamPeriod(grade: GradeCode, period: "GK1" | "HK1" | "GK2" | "HK2",): LessonRef[] {
  const collectSemester = (sem: 1 | 2, uptoWeek: number): LessonRef[] => { const out: LessonRef[] = []; const seen = new Set<string>();
    for (const span of WEEK_SPANS[grade][sem]) { if (span.from > uptoWeek || span.chapter === null) continue;
      const numbers = span.lessons ?? CHAPTERS[grade][span.chapter]!.lessons.map((item) => item.n); for (const n of numbers) {
        const ref = lessonRef(grade, span.chapter, n); if (!seen.has(ref.code)) { seen.add(ref.code); out.push(ref); } } }
    return out.sort((a, b) => a.chapter - b.chapter || a.lesson - b.lesson); }; if (period === "GK1") return collectSemester(1, 7);
  if (period === "HK1") return collectSemester(1, 18); if (period === "GK2") return collectSemester(2, grade === "12" ? 6 : 7); return collectSemester(2, 17); }
export function groupLessonsByChapter(lessons: LessonRef[]): { chapter: number; label: string }[] { const groups: { chapter: number; numbers: number[] }[] = [];
  for (const item of lessons) { let group = groups.find((g) => g.chapter === item.chapter);
    if (!group) { group = { chapter: item.chapter, numbers: [] }; groups.push(group); }
    group.numbers.push(item.lesson); }
  return groups.map(({ chapter, numbers }) => { const sorted = [...numbers].sort((a, b) => a - b); const ranges: string[] = []; let start = sorted[0]!;
    let prev = sorted[0]!; for (let i = 1; i <= sorted.length; i++) { const cur = sorted[i]; if (cur === prev + 1) { prev = cur!; continue; }
      ranges.push(start === prev ? `B${start}` : `B${start}–B${prev}`); start = cur!; prev = cur!; }
    return { chapter, label: `C${chapter} · ${ranges.join(", ")}` }; }); }
export type ExamMilestone = { id: ExamMilestoneId; name: string; start: Date; end: Date; mathExamDate?: Date; note?: string; schoolOverride?: string; };
export const MILESTONES: Record<GradeCode, ExamMilestone[]> = { "10": [
    { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 19), end: new Date(2026, 9, 31) },
    { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
    { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 2, 8), end: new Date(2027, 2, 20) },
    { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 10), end: new Date(2027, 4, 22) },], "11": [
    { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 19), end: new Date(2026, 9, 31) },
    { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
    { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 2, 8), end: new Date(2027, 2, 20) },
    { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 10), end: new Date(2027, 4, 22) },], "12": [
    { id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 19), end: new Date(2026, 9, 31) },
    { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
    { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 2, 1), end: new Date(2027, 2, 13) }, { id: "ck2", name: "Kiểm tra cuối kỳ II",
      start: new Date(2027, 4, 3), end: new Date(2027, 4, 15), note: "Thi sớm để ôn TN THPT & V-ACT Đợt 2", },], };
export const GENERIC_MILESTONES: ExamMilestone[] = [{ id: "gk1", name: "Kiểm tra giữa kỳ I", start: new Date(2026, 9, 19), end: new Date(2026, 9, 31) },
  { id: "ck1", name: "Kiểm tra cuối kỳ I", start: new Date(2026, 11, 28), end: new Date(2027, 0, 9) },
  { id: "gk2", name: "Kiểm tra giữa kỳ II", start: new Date(2027, 2, 1), end: new Date(2027, 2, 20) },
  { id: "ck2", name: "Kiểm tra cuối kỳ II", start: new Date(2027, 4, 3), end: new Date(2027, 4, 22) },]; type SchoolMilestonePatch = { start: Date; end: Date;
  mathExamDate?: Date; noteByGrade: Record<GradeCode, string>; defaultNote?: string; }; type SchoolMilestoneOverrideEntry = { match: string;
  schoolLabel: string; overrides: Partial<Record<ExamMilestoneId, SchoolMilestonePatch>>; };
export const SCHOOL_MILESTONE_OVERRIDES: SchoolMilestoneOverrideEntry[] = [{ match: "hoang le kha", schoolLabel: "THPT Chuyên Hoàng Lê Kha", overrides: { ck1: {
        start: new Date(2026, 11, 26), end: new Date(2026, 11, 29), mathExamDate: new Date(2026, 11, 28), noteByGrade: {
          "10": "Môn Toán: Sáng Thứ Hai 28/12 (7h25 · 60 phút)", "11": "Môn Toán: Sáng Thứ Hai 28/12 (7h25 · 60 phút)",
          "12": "Môn Toán: Sáng Thứ Hai 28/12 (7h25 · 90 phút)", }, defaultNote: "Môn Toán: Sáng Thứ Hai 28/12 (7h25)", }, }, },];
function normalizeSchoolKey(schoolName: string): string { return schoolName .normalize("NFD") .replace(/[\u0300-\u036f]/g, "") .replace(/đ/g, "d")
    .replace(/Đ/g, "d") .toLowerCase() .replace(/\s+/g, " ") .trim(); }
function findSchoolOverride(schoolName?: string | null): SchoolMilestoneOverrideEntry | null { if (!schoolName) return null;
  const key = normalizeSchoolKey(schoolName); if (!key) return null; return SCHOOL_MILESTONE_OVERRIDES.find((entry) => key.includes(entry.match)) ?? null; }
export function milestonesForGrade(grade: GradeCode | null, schoolName?: string | null,): ExamMilestone[] {
  const base = grade ? MILESTONES[grade] : GENERIC_MILESTONES; const schoolEntry = findSchoolOverride(schoolName); if (!schoolEntry) return base;
  return base.map((item) => { const patch = schoolEntry.overrides[item.id]; if (!patch) return item; return { ...item, start: patch.start, end: patch.end,
      mathExamDate: patch.mathExamDate, note: grade ? patch.noteByGrade[grade] : (patch.defaultNote ?? item.note), schoolOverride: schoolEntry.schoolLabel, };
  }); }
export function nextMilestone(grade: GradeCode | null, from: Date = new Date(), schoolName?: string | null,): ExamMilestone | null {
  const list = milestonesForGrade(grade, schoolName); const day = new Date(from.getFullYear(), from.getMonth(), from.getDate()); for (const item of list) {
    if (day <= item.end) return item; }
  return null; }
export function milestoneDaysLeft(milestone: ExamMilestone, from: Date = new Date()): number { return daysUntil(milestone.start, from); }
export function formatDateRange(start: Date, end: Date): string {
  const fmt = (d: Date) => d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }); return `${fmt(start)} – ${fmt(end)}`; }
export function summaryCoversLesson(summary: string | null, examGrade: string | null, lessonCode: string): boolean { if (!summary) return false;
  const [gradePart, lessonPart] = lessonCode.split("."); const lesson = Number(lessonPart); if (!gradePart || !lesson) return false;
  const prefixed = summary.match(/^Toán\s(\d+)\s·/); if (prefixed) { if (prefixed[1] !== gradePart) return false;
  } else if (!examGrade || examGrade !== gradePart) { return false; }
  const numbers = new Set<number>(); const chapterRange = summary.match(/C(\d+)\s*[–-]\s*C?(\d+)/); if (chapterRange) { const from = Number(chapterRange[1]);
    const to = Number(chapterRange[2]); const chapters = CHAPTERS[gradePart as GradeCode] ?? {}; for (let c = from; c <= to; c++) {
      for (const item of chapters[c]?.lessons ?? []) numbers.add(item.n); } }
  const bPattern = /B(\d+)(?:\s*[–-]\s*B?(\d+))?/g; let match: RegExpExecArray | null; while ((match = bPattern.exec(summary)) !== null) {
    const from = Number(match[1]); const to = match[2] ? Number(match[2]) : from; for (let n = from; n <= to; n++) numbers.add(n); }
  return numbers.has(lesson); }
