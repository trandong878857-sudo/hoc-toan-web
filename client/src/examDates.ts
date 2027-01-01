export type ShowroomExamTargetFilter = "tn_7plus" | "vact_20" | "hsca_10_10" | "dgnl_vact_hsca" | "sat_math" | "sgk"; export type ExamCountdownEntry = {
  id: string; codeBadge?: string; name: string; examDate: Date | null; dateText?: string; tentative?: boolean; registration?: string; extraNote?: string;
  infoUrl: string; infoLabel: string; secondaryUrl?: string; secondaryLabel?: string; targetFilter?: ShowroomExamTargetFilter; packCtaLabel?: string; };
export const EXAM_COUNTDOWN_ENTRIES: ExamCountdownEntry[] = [{ id: "vact-1", codeBadge: "ĐHQG TP.HCM · ĐỢT 1", name: "V-ACT 2027 — Đợt 1",
    examDate: new Date(2027, 2, 28), registration: "Đăng ký: 22/01–12/02/2027", extraNote: "120 câu / 150 phút · Công bố điểm: 10/04/2027",
    infoUrl: "https://thinangluc.vnuhcm.edu.vn",
    infoLabel: "Cổng đăng ký V-ACT (ĐHQG-HCM)", targetFilter: "vact_20", packCtaLabel: "Xem Trọn Bộ 20 Đề V-ACT", }, { id: "vact-2",
    codeBadge: "ĐHQG TP.HCM · ĐỢT 2", name: "V-ACT 2027 — Đợt 2", examDate: new Date(2027, 4, 23), registration: "Đăng ký: 12–22/04/2027",
    extraNote: "Cơ hội cải thiện điểm · Công bố điểm: 05/06/2027", infoUrl: "https://thinangluc.vnuhcm.edu.vn",
    infoLabel: "Cổng đăng ký V-ACT (ĐHQG-HCM)", targetFilter: "vact_20", packCtaLabel: "Xem Trọn Bộ 20 Đề V-ACT", }, { id: "hsca",
    codeBadge: "ĐH SƯ PHẠM TP.HCM", name: "Đánh giá năng lực chuyên biệt (H-SCA) 2027", examDate: null, dateText: "Chưa có lịch chính thức",
    registration: "Dự kiến tổ chức các đợt tháng 4–5/2027", extraNote: "Môn Toán chuyên biệt · Theo dõi thông báo mở cổng",
    infoUrl: "https://dgnl.hcmue.edu.vn",
    infoLabel: "Cổng H-SCA (ĐH Sư phạm TP.HCM)", targetFilter: "hsca_10_10", packCtaLabel: "Xem Bộ 20 Đề H-SCA", }, { id: "tot-nghiep",
    codeBadge: "QUỐC GIA · BỘ GD&ĐT", name: "Thi tốt nghiệp THPT 2027", examDate: new Date(2027, 5, 11), dateText: "11–12/06/2027", tentative: true,
    registration: "ĐK trực tuyến dự kiến cuối T4 – đầu T5", extraNote: "Theo QĐ 2308/QĐ-BGDĐT · Đủ 3 phần cấu trúc mới", infoUrl: "https://moet.gov.vn",
    infoLabel: "Bộ Giáo dục và Đào tạo", secondaryUrl: "https://thisinh.thitotnghiepthpt.edu.vn",
    secondaryLabel: "Cổng ĐK dự thi Bộ GD&ĐT", targetFilter: "tn_7plus", packCtaLabel: "Mở Kho Đề Trường & Sở 2026–2027", }, { id: "sat-2027",
    codeBadge: "QUỐC TẾ · COLLEGE BOARD", name: "Digital SAT 2027 — Đợt Xuân", examDate: new Date(2027, 2, 6),
    registration: "Hạn ĐK chuẩn: 19/02/2027 (ĐK muộn: 23/02)", extraNote: "Các đợt kế tiếp: 01/05 & 05/06/2027 · 2 Module thích ứng",
    infoUrl: "https://satsuite.collegeboard.org/sat/dates-deadlines",
    infoLabel: "Cổng đăng ký SAT (College Board)", targetFilter: "sat_math", packCtaLabel: "Ôn Bộ 20 Đề SAT", },];
export function daysUntil(target: Date, from: Date = new Date()): number { const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(target.getFullYear(), target.getMonth(), target.getDate()); return Math.round((end.getTime() - start.getTime()) / 86400000); }
export function formatExamDate(date: Date): string {
  return date.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }); }
export function countdownLabel(days: number): string { if (days > 0) return `Còn ${days} ngày`; if (days === 0) return "Thi hôm nay"; return "Đã thi xong"; }
export type SchoolExamTermKind = "GK1" | "HK1" | "GK2" | "HK2"; export const SCHOOL_EXAM_TERM_LABELS: Record<SchoolExamTermKind, string> = {
  GK1: "Giữa học kỳ I", HK1: "Cuối học kỳ I", GK2: "Giữa học kỳ II", HK2: "Cuối học kỳ II", }; export function getNearestSchoolExamTerm(
  grade: "10" | "11" | "12" | string = "11", now: Date = new Date(),): { kind: SchoolExamTermKind; label: string; termKey: string; defaultDateIso: string; } {
  const y = now.getFullYear(); const m = now.getMonth() + 1; const d = now.getDate();
  const isoToday = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; const startYear = m >= 8 ? y : y - 1;
  const endYear = startYear + 1; const schoolYearKey = `${startYear}-${endYear}`; const is12 = grade === "12";
  const milestones: Array<{ kind: SchoolExamTermKind; dateIso: string; endIso: string }> = [
    { kind: "GK1", dateIso: `${startYear}-10-19`, endIso: `${startYear}-10-31` }, { kind: "HK1", dateIso: `${startYear}-12-28`, endIso: `${endYear}-01-09` },
    { kind: "GK2", dateIso: `${endYear}-${is12 ? "03-01" : "03-08"}`, endIso: `${endYear}-${is12 ? "03-13" : "03-20"}` },
    { kind: "HK2", dateIso: `${endYear}-${is12 ? "05-03" : "05-10"}`, endIso: `${endYear}-${is12 ? "05-15" : "05-22"}` },]; for (const item of milestones) {
    if (isoToday <= item.endIso) { return { kind: item.kind, label: SCHOOL_EXAM_TERM_LABELS[item.kind], termKey: `${schoolYearKey}:${item.kind}`,
        defaultDateIso: item.dateIso, }; } }
  const nextStart = endYear; return { kind: "GK1", label: SCHOOL_EXAM_TERM_LABELS.GK1, termKey: `${nextStart}-${nextStart + 1}:GK1`,
    defaultDateIso: `${nextStart}-10-19`, }; }
export function formatBlueprintActionLabel(examKind?: string | null, grade?: string | null, now: Date = new Date(),): string {
  const upper = String(examKind ?? "").trim().toUpperCase(); const kind: SchoolExamTermKind =
    upper === "GK1" || upper === "HK1" || upper === "GK2" || upper === "HK2" ? upper
      : getNearestSchoolExamTerm(grade ?? "11", now).kind; return `Gửi cấu trúc bài thi ${kind}`; }
export function normalizeSchoolMatchKey(raw: string): string { return String(raw ?? "") .normalize("NFD") .replace(/[\u0300-\u036f]/g, "") .replace(/đ/g, "d")
    .replace(/Đ/g, "d") .toLowerCase() .replace(/\b(truong|thpt|chuyen|tp\.?|tinh)\b/g, " ") .replace(/[^a-z0-9]+/g, " ") .replace(/\s+/g, " ") .trim(); }
