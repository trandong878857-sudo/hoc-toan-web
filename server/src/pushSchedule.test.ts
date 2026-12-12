// Test logic lịch gửi thông báo đẩy (code thuần, không chạm DB).
// Chạy: bun test server/src/pushSchedule.test.ts
import { describe, expect, test } from "bun:test";
import {
  dailyReminderMessage,
  daysUntilExam,
  examReminderMessage,
  examRemindersDueToday,
  hcmParts,
  isDailyReminderDue,
  isValidReminderTime,
  startOfHcmDayMs,
} from "./pushSchedule";

// 2026-12-10T12:00:00Z = 19:00 giờ VN (UTC+7).
const DEC10_19H = new Date("2026-12-10T12:00:00Z");

describe("hcmParts", () => {
  test("đổi UTC sang giờ VN đúng", () => {
    expect(hcmParts(DEC10_19H)).toEqual({ date: "2026-12-10", hour: 19, minute: 0 });
    expect(hcmParts(new Date("2026-12-10T11:59:00Z"))).toEqual({ date: "2026-12-10", hour: 18, minute: 59 });
    // Sau nửa đêm VN vẫn là ngày hôm sau.
    expect(hcmParts(new Date("2026-12-10T17:30:00Z"))).toEqual({ date: "2026-12-11", hour: 0, minute: 30 });
  });
});

describe("isValidReminderTime", () => {
  test("chấp nhận HH:MM hợp lệ, từ chối còn lại", () => {
    expect(isValidReminderTime("19:00")).toBe(true);
    expect(isValidReminderTime("00:00")).toBe(true);
    expect(isValidReminderTime("23:59")).toBe(true);
    expect(isValidReminderTime("24:00")).toBe(false);
    expect(isValidReminderTime("9:00")).toBe(false);
    expect(isValidReminderTime("19:60")).toBe(false);
    expect(isValidReminderTime("19:00:00")).toBe(false);
    expect(isValidReminderTime("")).toBe(false);
  });
});

describe("isDailyReminderDue", () => {
  test("trong cửa sổ 60 phút sau giờ nhắc thì đến hạn", () => {
    expect(isDailyReminderDue({ reminderTime: "19:00", now: new Date("2026-12-10T12:05:00Z"), lastReminderDate: null })).toBe(true);
    expect(isDailyReminderDue({ reminderTime: "19:30", now: new Date("2026-12-10T13:00:00Z"), lastReminderDate: null })).toBe(true);
  });

  test("trước giờ nhắc hoặc quá 60 phút thì chưa đến hạn", () => {
    expect(isDailyReminderDue({ reminderTime: "19:00", now: new Date("2026-12-10T11:59:00Z"), lastReminderDate: null })).toBe(false);
    expect(isDailyReminderDue({ reminderTime: "19:00", now: new Date("2026-12-10T13:00:00Z"), lastReminderDate: null })).toBe(false);
    expect(isDailyReminderDue({ reminderTime: "19:00", now: new Date("2026-12-10T12:00:00Z"), lastReminderDate: null })).toBe(true);
  });

  test("đã nhắc hôm nay rồi thì không nhắc lại", () => {
    expect(isDailyReminderDue({ reminderTime: "19:00", now: new Date("2026-12-10T12:05:00Z"), lastReminderDate: "2026-12-10" })).toBe(false);
    expect(isDailyReminderDue({ reminderTime: "19:00", now: new Date("2026-12-10T12:05:00Z"), lastReminderDate: "2026-12-09" })).toBe(true);
  });

  test("giờ nhắc sai định dạng thì không đến hạn", () => {
    expect(isDailyReminderDue({ reminderTime: "25:00", now: DEC10_19H, lastReminderDate: null })).toBe(false);
  });
});

describe("startOfHcmDayMs / daysUntilExam", () => {
  test("đầu ngày VN đúng epoch ms", () => {
    expect(startOfHcmDayMs("2026-12-10")).toBe(new Date("2026-12-09T17:00:00Z").getTime());
  });

  test("đếm ngày tới kỳ thi theo lịch VN", () => {
    expect(daysUntilExam("2027-03-28", new Date("2027-03-21T05:00:00Z"))).toBe(7);
    expect(daysUntilExam("2027-03-28", new Date("2027-03-27T05:00:00Z"))).toBe(1);
    expect(daysUntilExam("2027-03-28", new Date("2027-03-28T05:00:00Z"))).toBe(0);
    expect(daysUntilExam("2027-06-11", new Date("2027-06-04T05:00:00Z"))).toBe(7);
  });
});

describe("examRemindersDueToday", () => {
  test("đúng 7 ngày trước V-ACT đợt 1 thì nhắc", () => {
    const due = examRemindersDueToday(new Date("2027-03-21T05:00:00Z"));
    expect(due).toEqual([{ exam: expect.objectContaining({ examId: "vact-1" }), daysBefore: 7 }]);
  });

  test("đúng 1 ngày trước tốt nghiệp thì nhắc", () => {
    const due = examRemindersDueToday(new Date("2027-06-10T05:00:00Z"));
    expect(due).toEqual([{ exam: expect.objectContaining({ examId: "tot-nghiep" }), daysBefore: 1 }]);
  });

  test("ngày khác thì không nhắc gì", () => {
    expect(examRemindersDueToday(new Date("2027-03-22T05:00:00Z"))).toEqual([]);
    expect(examRemindersDueToday(new Date("2027-03-28T05:00:00Z"))).toEqual([]);
    expect(examRemindersDueToday(new Date("2026-12-10T12:00:00Z"))).toEqual([]);
  });
});

describe("messages", () => {
  test("nhắc thi 7 ngày và 1 ngày có câu chữ khác nhau", () => {
    const seven = examReminderMessage({ examId: "vact-1", name: "V-ACT 2027 — Đợt 1", examDate: "2027-03-28", dateText: "28/03/2027", tentative: false }, 7);
    expect(seven.title).toContain("Còn 7 ngày nữa");
    expect(seven.body).toContain("28/03/2027");
    const one = examReminderMessage({ examId: "tot-nghiep", name: "Thi tốt nghiệp THPT 2027", examDate: "2027-06-11", dateText: "11–12/06/2027", tentative: true }, 1);
    expect(one.title).toContain("Ngày mai");
    expect(one.body).toContain("(dự kiến)");
  });

  test("nhắc học hằng ngày có tiêu đề + nội dung", () => {
    const msg = dailyReminderMessage();
    expect(msg.title.length).toBeGreaterThan(0);
    expect(msg.body.length).toBeGreaterThan(0);
  });
});
