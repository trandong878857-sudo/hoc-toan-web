export const HCM_TIMEZONE = "Asia/Ho_Chi_Minh"; export type HcmParts = { date: string; hour: number; minute: number };
const hcmFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: HCM_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
  minute: "2-digit", hourCycle: "h23", }); export function hcmParts(now: Date = new Date()): HcmParts { const parts = hcmFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00"; return { date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")), minute: Number(get("minute")), }; }
export function isValidReminderTime(value: string): boolean { return /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }
export function startOfHcmDayMs(date: string): number { return new Date(`${date}T00:00:00+07:00`).getTime(); }
export function isDailyReminderDue(args: { reminderTime: string; now?: Date; lastReminderDate: string | null; }): boolean {
  if (!isValidReminderTime(args.reminderTime)) return false; const now = args.now ?? new Date(); const hcm = hcmParts(now);
  if (args.lastReminderDate === hcm.date) return false; const [hh, mm] = [Number(args.reminderTime.slice(0, 2)), Number(args.reminderTime.slice(3, 5))];
  const reminderMs = startOfHcmDayMs(hcm.date) + (hh * 60 + mm) * 60000; const diff = now.getTime() - reminderMs; return diff >= 0 && diff < 60 * 60000; }
export type ExamReminderTarget = { examId: string; name: string; examDate: string; dateText: string; tentative: boolean; };
export const EXAM_REMINDER_TARGETS: ExamReminderTarget[] = [{ examId: "vact-1", name: "V-ACT 2027 — Đợt 1", examDate: "2027-03-28", dateText: "28/03/2027",
    tentative: false, }, { examId: "tot-nghiep", name: "Thi tốt nghiệp THPT 2027", examDate: "2027-06-11", dateText: "11–12/06/2027", tentative: true, },];
export function daysUntilExam(examDate: string, now: Date = new Date()): number { const today = hcmParts(now).date;
  return Math.round((startOfHcmDayMs(examDate) - startOfHcmDayMs(today)) / 86400000); }
export function examRemindersDueToday(now: Date = new Date()): { exam: ExamReminderTarget; daysBefore: number }[] {
  const due: { exam: ExamReminderTarget; daysBefore: number }[] = []; for (const exam of EXAM_REMINDER_TARGETS) {
    const days = daysUntilExam(exam.examDate, now); if (days === 7 || days === 1) due.push({ exam, daysBefore: days }); }
  return due; }
export function examReminderMessage(exam: ExamReminderTarget, daysBefore: number): { title: string; body: string } {
  const when = daysBefore === 7 ? "Còn 7 ngày nữa" : "Ngày mai"; return { title: `${exam.name} — ${when} thi`,
    body: `Kỳ thi ${exam.name} diễn ra ${exam.dateText}${exam.tentative ? " (dự kiến)" : ""}. Em ôn lại các dạng bài trọng tâm rồi vào app làm thử một đề nhé.`,
  }; }
export function dailyReminderMessage(): { title: string; body: string } { return { title: "Đến giờ luyện Toán rồi!",
    body: "Hôm nay em chưa luyện bài nào — mở app làm vài câu rồi hẵng nghỉ nhé.", }; }
export function announcementMessage(title: string, body: string): { title: string; body: string } { return { title, body }; }
