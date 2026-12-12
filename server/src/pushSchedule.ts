// Logic lịch gửi thông báo đẩy — code thuần, không chạm DB, để test được
// độc lập (xem pushSchedule.test.ts). Mọi mốc ngày/giờ tính theo giờ
// Việt Nam (Asia/Ho_Chi_Minh), không tin múi giờ của máy chủ.

export const HCM_TIMEZONE = "Asia/Ho_Chi_Minh";

export type HcmParts = { date: string; hour: number; minute: number };

const hcmFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: HCM_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Ngày (YYYY-MM-DD) + giờ + phút hiện tại theo giờ VN. */
export function hcmParts(now: Date = new Date()): HcmParts {
  const parts = hcmFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

/** "HH:MM" có hợp lệ không (00:00–23:59). */
export function isValidReminderTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** 00:00 ngày YYYY-MM-DD theo giờ VN, trả về epoch ms (UTC). */
export function startOfHcmDayMs(date: string): number {
  return new Date(`${date}T00:00:00+07:00`).getTime();
}

/**
 * Đến giờ nhắc học hằng ngày chưa? Cửa sổ gửi là 60 phút kể từ giờ nhắc
 * đã chọn (vd nhắc 19:30 thì cron chạy lúc 19:30–20:30 đều gửi được —
 * cron chạy mỗi giờ nên lệch vài chục phút vẫn không trượt ngày), và
 * chưa gửi trong ngày hôm nay (lastReminderDate khác ngày hiện tại).
 * Gửi trùng trong ngày bị chặn bởi lastReminderDate ở phía máy chủ.
 */
export function isDailyReminderDue(args: {
  reminderTime: string;
  now?: Date;
  lastReminderDate: string | null;
}): boolean {
  if (!isValidReminderTime(args.reminderTime)) return false;
  const now = args.now ?? new Date();
  const hcm = hcmParts(now);
  if (args.lastReminderDate === hcm.date) return false;
  const [hh, mm] = [Number(args.reminderTime.slice(0, 2)), Number(args.reminderTime.slice(3, 5))];
  const reminderMs = startOfHcmDayMs(hcm.date) + (hh * 60 + mm) * 60000;
  const diff = now.getTime() - reminderMs;
  return diff >= 0 && diff < 60 * 60000;
}

// ===== Nhắc kỳ thi (mốc thi lấy từ client/src/examDates.ts — một nguồn
// duy nhất; file này chỉ giữ lại ngày thi đầu tiên của 2 kỳ thi có ngày
// chính thức để phía máy chủ tự nhắc mà không cần client) =====
export type ExamReminderTarget = {
  examId: string;
  name: string;
  /** Ngày thi đầu tiên, YYYY-MM-DD. */
  examDate: string;
  /** Dòng ngày hiển thị trong nội dung nhắc. */
  dateText: string;
  tentative: boolean;
};

export const EXAM_REMINDER_TARGETS: ExamReminderTarget[] = [
  {
    examId: "vact-1",
    name: "V-ACT 2027 — Đợt 1",
    examDate: "2027-03-28",
    dateText: "28/03/2027",
    tentative: false,
  },
  {
    examId: "tot-nghiep",
    name: "Thi tốt nghiệp THPT 2027",
    examDate: "2027-06-11",
    dateText: "11–12/06/2027",
    tentative: true,
  },
];

/** Số ngày còn lại tới ngày thi (mốc 0h giờ VN); hôm thi = 0. */
export function daysUntilExam(examDate: string, now: Date = new Date()): number {
  const today = hcmParts(now).date;
  return Math.round((startOfHcmDayMs(examDate) - startOfHcmDayMs(today)) / 86400000);
}

/**
 * Các mốc nhắc thi đến hạn hôm nay: đúng 7 ngày và đúng 1 ngày trước kỳ
 * thi. Trả về rỗng vào ngày khác — phía máy chủ chỉ gửi khi hàm này
 * trả về mốc, và ghi push_exam_reminders_sent để không gửi trùng.
 */
export function examRemindersDueToday(now: Date = new Date()): { exam: ExamReminderTarget; daysBefore: number }[] {
  const due: { exam: ExamReminderTarget; daysBefore: number }[] = [];
  for (const exam of EXAM_REMINDER_TARGETS) {
    const days = daysUntilExam(exam.examDate, now);
    if (days === 7 || days === 1) due.push({ exam, daysBefore: days });
  }
  return due;
}

export function examReminderMessage(exam: ExamReminderTarget, daysBefore: number): { title: string; body: string } {
  const when = daysBefore === 7 ? "Còn 7 ngày nữa" : "Ngày mai";
  return {
    title: `${exam.name} — ${when} thi`,
    body: `Kỳ thi ${exam.name} diễn ra ${exam.dateText}${exam.tentative ? " (dự kiến)" : ""}. Em ôn lại các dạng bài trọng tâm rồi vào app làm thử một đề nhé.`,
  };
}

export function dailyReminderMessage(): { title: string; body: string } {
  return {
    title: "Đến giờ luyện Toán rồi!",
    body: "Hôm nay em chưa luyện bài nào — mở app làm vài câu rồi hẵng nghỉ nhé.",
  };
}

export function announcementMessage(title: string, body: string): { title: string; body: string } {
  return { title, body };
}
