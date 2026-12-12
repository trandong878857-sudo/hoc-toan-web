// Kiểm mốc năm học + PPCT — đối chiếu tính tay từ 10/12/2026:
// đang tuần 14 HK1; cuối kỳ I (28/12) còn 18 ngày (khối 10/11),
// 25 ngày (khối 12, bắt đầu 04/01/2027).
import { describe, expect, it } from "bun:test";
import {
  currentSchoolWeek,
  formatDateRange,
  groupLessonsByChapter,
  lessonsUpTo,
  milestoneDaysLeft,
  nextMilestone,
  summaryCoversLesson,
  weekPlan,
} from "./schoolYear";

describe("currentSchoolWeek", () => {
  it("10/12/2026 = tuần 14 HK1", () => {
    expect(currentSchoolWeek(new Date(2026, 11, 10))).toEqual({ semester: 1, week: 14 });
  });
  it("07/09/2026 = tuần 1 HK1", () => {
    expect(currentSchoolWeek(new Date(2026, 8, 7))).toEqual({ semester: 1, week: 1 });
  });
  it("trước khai giảng = null", () => {
    expect(currentSchoolWeek(new Date(2026, 8, 6))).toBeNull();
  });
  it("11/01/2027 = tuần 1 HK2", () => {
    expect(currentSchoolWeek(new Date(2027, 0, 11))).toEqual({ semester: 2, week: 1 });
  });
  it("11/02/2027 (sau Tết) = tuần 4 HK2", () => {
    expect(currentSchoolWeek(new Date(2027, 1, 11))).toEqual({ semester: 2, week: 4 });
  });
  it("15/05/2027 = tuần 17 HK2", () => {
    expect(currentSchoolWeek(new Date(2027, 4, 15))).toEqual({ semester: 2, week: 17 });
  });
  it("sau năm học = null", () => {
    expect(currentSchoolWeek(new Date(2027, 4, 16))).toBeNull();
  });
});

describe("nextMilestone", () => {
  it("khối 10 ngày 10/12/2026: cuối kỳ I, bắt đầu 28/12, còn 18 ngày", () => {
    const from = new Date(2026, 11, 10);
    const item = nextMilestone("10", from);
    expect(item?.name).toBe("Kiểm tra cuối kỳ I");
    expect(item?.start).toEqual(new Date(2026, 11, 28));
    expect(milestoneDaysLeft(item!, from)).toBe(18);
  });
  it("khối 12 ngày 10/12/2026: cuối kỳ I bắt đầu 04/01/2027, còn 25 ngày", () => {
    const from = new Date(2026, 11, 10);
    const item = nextMilestone("12", from);
    expect(item?.name).toBe("Kiểm tra cuối kỳ I");
    expect(item?.start).toEqual(new Date(2027, 0, 4));
    expect(milestoneDaysLeft(item!, from)).toBe(25);
  });
  it("chưa có khối: mốc chung cuối kỳ I từ 28/12", () => {
    const item = nextMilestone(null, new Date(2026, 11, 10));
    expect(item?.name).toBe("Kiểm tra cuối kỳ I");
    expect(item?.start).toEqual(new Date(2026, 11, 28));
  });
  it("sau 15/05/2027: hết mốc", () => {
    expect(nextMilestone("10", new Date(2027, 4, 20))).toBeNull();
  });
  it("định dạng khoảng ngày", () => {
    const item = nextMilestone("10", new Date(2026, 11, 10))!;
    expect(formatDateRange(item.start, item.end)).toBe("28/12/2026 – 09/01/2027");
  });
});

describe("weekPlan", () => {
  it("Toán 10 tuần 14 HK1: C5, Bài 12–14", () => {
    const plan = weekPlan("10", 1, 14)!;
    expect(plan.chapter).toBe(5);
    expect(plan.lessons.map((item) => item.code)).toEqual(["10.12", "10.13", "10.14"]);
  });
  it("Toán 12 tuần 1 HK2: Bài 11 Nguyên hàm", () => {
    const plan = weekPlan("12", 2, 1)!;
    expect(plan.lessons.map((item) => item.code)).toEqual(["12.11"]);
  });
  it("Toán 12 tuần 6 HK2: ôn + kiểm tra giữa kỳ II (không học bài mới)", () => {
    const plan = weekPlan("12", 2, 6)!;
    expect(plan.chapter).toBeNull();
    expect(plan.lessons).toEqual([]);
    expect(plan.note).toBe("Ôn tập + kiểm tra giữa kỳ II");
  });
  it("Toán 11 tuần 17 HK2: ôn + kiểm tra cuối năm", () => {
    const plan = weekPlan("11", 2, 17)!;
    expect(plan.chapter).toBeNull();
    expect(plan.note).toContain("kiểm tra cuối năm");
  });
  it("Toán 12 tuần 5 HK2: bài tập cuối chương IV (ranh giới thuộc phần sau)", () => {
    const plan = weekPlan("12", 2, 5)!;
    expect(plan.chapter).toBeNull();
    expect(plan.note).toBe("Bài tập cuối chương IV");
  });
});

describe("lessonsUpTo", () => {
  it("Toán 10 tới tuần 14 HK1: đã học B1–B14", () => {
    const lessons = lessonsUpTo("10", 1, 14);
    expect(lessons.map((item) => item.code)).toEqual([
      "10.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7", "10.8",
      "10.9", "10.10", "10.11", "10.12", "10.13", "10.14",
    ]);
  });
  it("gộp theo chương hiển thị gọn", () => {
    const labels = groupLessonsByChapter(lessonsUpTo("10", 1, 14)).map((g) => g.label);
    expect(labels).toEqual(["C1 · B1–B2", "C2 · B3–B4", "C3 · B5–B6", "C4 · B7–B11", "C5 · B12–B14"]);
  });
});

describe("summaryCoversLesson", () => {
  it("C5 · B12–B14 bao phủ 10.12, không bao phủ 10.15", () => {
    expect(summaryCoversLesson("C5 · B12–B14", "10", "10.12")).toBe(true);
    expect(summaryCoversLesson("C5 · B12–B14", "10", "10.14")).toBe(true);
    expect(summaryCoversLesson("C5 · B12–B14", "10", "10.15")).toBe(false);
  });
  it("C6–C9 mở rộng theo PPCT: bao phủ 11.22, không bao phủ 11.17", () => {
    expect(summaryCoversLesson("C6–C9", "11", "11.22")).toBe(true);
    expect(summaryCoversLesson("C6–C9", "11", "11.17")).toBe(false);
  });
  it("Toán 10 · B16, B21: đúng khối 10, sai khối 12", () => {
    expect(summaryCoversLesson("Toán 10 · B16, B21", null, "10.16")).toBe(true);
    expect(summaryCoversLesson("Toán 10 · B16, B21", null, "12.16")).toBe(false);
  });
  it("không rõ khối của đề thì không gán nhầm", () => {
    expect(summaryCoversLesson("C1–C5", null, "12.3")).toBe(false);
    expect(summaryCoversLesson("C1–C5", "12", "12.3")).toBe(true);
    expect(summaryCoversLesson("C1–C5", "12", "12.6")).toBe(true);
    expect(summaryCoversLesson("C1–C5", "12", "12.18")).toBe(false);
  });
});
