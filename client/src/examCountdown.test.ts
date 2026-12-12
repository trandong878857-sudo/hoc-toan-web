import { describe, expect, test } from "bun:test";
import { countdownLabel, daysUntil, EXAM_COUNTDOWN_ENTRIES, formatExamDate } from "./examDates";

// Đếm ngược tính từ 10/12/2026 (ngày nghiên cứu) phải khớp file nghiên cứu:
// V-ACT đợt 1: 108 ngày; V-ACT đợt 2: 164 ngày; tốt nghiệp: 183 ngày.
describe("daysUntil", () => {
  const from = new Date(2026, 11, 10);
  test("V-ACT đợt 1 (28/03/2027) = 108 ngày", () => {
    expect(daysUntil(new Date(2027, 2, 28), from)).toBe(108);
  });
  test("V-ACT đợt 2 (23/05/2027) = 164 ngày", () => {
    expect(daysUntil(new Date(2027, 4, 23), from)).toBe(164);
  });
  test("Tốt nghiệp (11/06/2027) = 183 ngày", () => {
    expect(daysUntil(new Date(2027, 5, 11), from)).toBe(183);
  });
  test("cùng ngày = 0, hôm sau = 1, hôm trước = -1", () => {
    expect(daysUntil(new Date(2026, 11, 10), from)).toBe(0);
    expect(daysUntil(new Date(2026, 11, 11), from)).toBe(1);
    expect(daysUntil(new Date(2026, 11, 9), from)).toBe(-1);
  });
  test("bỏ qua giờ trong ngày (chỉ tính theo ngày)", () => {
    expect(daysUntil(new Date(2027, 2, 28, 23, 59), new Date(2026, 11, 10, 0, 5))).toBe(108);
  });
});

describe("countdownLabel", () => {
  test("số dương / hôm nay / đã qua", () => {
    expect(countdownLabel(108)).toBe("Còn 108 ngày");
    expect(countdownLabel(1)).toBe("Còn 1 ngày");
    expect(countdownLabel(0)).toBe("Thi hôm nay");
    expect(countdownLabel(-3)).toBe("Đã thi xong");
  });
});

describe("EXAM_COUNTDOWN_ENTRIES", () => {
  test("đủ 4 kỳ thi, đúng ngày, tốt nghiệp có cờ dự kiến", () => {
    expect(EXAM_COUNTDOWN_ENTRIES.map((e) => e.id)).toEqual(["vact-1", "vact-2", "hsca", "tot-nghiep"]);
    const vact1 = EXAM_COUNTDOWN_ENTRIES[0]!;
    expect(vact1.examDate?.getFullYear()).toBe(2027);
    expect(vact1.examDate?.getMonth()).toBe(2);
    expect(vact1.examDate?.getDate()).toBe(28);
    expect(EXAM_COUNTDOWN_ENTRIES[2]!.examDate).toBeNull();
    const grad = EXAM_COUNTDOWN_ENTRIES[3]!;
    expect(grad.tentative).toBe(true);
    expect(grad.examDate?.getDate()).toBe(11);
  });
  test("mọi link đều là trang chính thống (https, đúng domain)", () => {
    for (const entry of EXAM_COUNTDOWN_ENTRIES) {
      expect(entry.infoUrl.startsWith("https://")).toBe(true);
    }
    expect(EXAM_COUNTDOWN_ENTRIES[0]!.infoUrl).toContain("thinangluc.vnuhcm.edu.vn");
    expect(EXAM_COUNTDOWN_ENTRIES[2]!.infoUrl).toContain("dgnl.hcmue.edu.vn");
    expect(EXAM_COUNTDOWN_ENTRIES[3]!.infoUrl).toContain("moet.gov.vn");
  });
  test("format ngày thi V-ACT đợt 1 ra Chủ nhật 28/03/2027", () => {
    const text = formatExamDate(new Date(2027, 2, 28));
    expect(text).toContain("28/03/2027");
    expect(text.toLowerCase()).toContain("chủ nhật");
  });
});
