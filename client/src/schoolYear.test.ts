// Kiểm mốc năm học + PPCT song song 2026–2027 Tây Ninh (QĐ 14919/QĐ-UBND)
// và cơ chế Lịch thi riêng theo trường (THPT Chuyên Hoàng Lê Kha).
import { describe, expect, it } from "bun:test";
import {
  currentSchoolWeek,
  formatDateRange,
  groupLessonsByChapter,
  lessonsForExamPeriod,
  lessonsUpTo,
  milestoneDaysLeft,
  nextMilestone,
  summaryCoversLesson,
  weekPlan,
} from "./schoolYear";

describe("currentSchoolWeek (QĐ 14919/QĐ-UBND Tây Ninh 2026–2027)", () => {
  it("07/09/2026 = tuần 1 HK1", () => {
    expect(currentSchoolWeek(new Date(2026, 8, 7))).toEqual({ semester: 1, week: 1 });
  });
  it("trước khai giảng = null", () => {
    expect(currentSchoolWeek(new Date(2026, 8, 6))).toBeNull();
  });
  it("10/12/2026 = tuần 14 HK1", () => {
    expect(currentSchoolWeek(new Date(2026, 11, 10))).toEqual({ semester: 1, week: 14 });
  });
  it("04/01/2027 = tuần 18 HK1 (tuần cuối HK1)", () => {
    expect(currentSchoolWeek(new Date(2027, 0, 4))).toEqual({ semester: 1, week: 18 });
  });
  it("11/01/2027 = tuần 1 HK2; 25/01/2027 = tuần 3 HK2 trước Tết", () => {
    expect(currentSchoolWeek(new Date(2027, 0, 11))).toEqual({ semester: 2, week: 1 });
    expect(currentSchoolWeek(new Date(2027, 0, 25))).toEqual({ semester: 2, week: 3 });
  });
  it("15/02/2027 (sau Tết Đinh Mùi) = tuần 4 HK2", () => {
    expect(currentSchoolWeek(new Date(2027, 1, 15))).toEqual({ semester: 2, week: 4 });
  });
  it("17/05/2027 và 22/05/2027 = tuần 17 HK2", () => {
    expect(currentSchoolWeek(new Date(2027, 4, 17))).toEqual({ semester: 2, week: 17 });
    expect(currentSchoolWeek(new Date(2027, 4, 22))).toEqual({ semester: 2, week: 17 });
  });
  it("sau 22/05/2027 = null", () => {
    expect(currentSchoolWeek(new Date(2027, 4, 23))).toBeNull();
  });
});

describe("nextMilestone & SCHOOL_MILESTONE_OVERRIDES", () => {
  it("mặc định khối 10/11/12 ngày 10/12/2026: CK1 bắt đầu 28/12, còn 18 ngày", () => {
    const from = new Date(2026, 11, 10);
    for (const g of ["10", "11", "12"] as const) {
      const item = nextMilestone(g, from);
      expect(item?.id).toBe("ck1");
      expect(item?.start).toEqual(new Date(2026, 11, 28));
      expect(item?.end).toEqual(new Date(2027, 0, 9));
      expect(milestoneDaysLeft(item!, from)).toBe(18);
    }
  });
  it("mặc định khối 12 HK2: GK2 (01/03–13/03), CK2 sớm (03/05–15/05/2027)", () => {
    const gk2 = nextMilestone("12", new Date(2027, 1, 20));
    expect(gk2?.id).toBe("gk2");
    expect(formatDateRange(gk2!.start, gk2!.end)).toBe("01/03/2027 – 13/03/2027");

    const ck2 = nextMilestone("12", new Date(2027, 3, 20));
    expect(ck2?.id).toBe("ck2");
    expect(formatDateRange(ck2!.start, ck2!.end)).toBe("03/05/2027 – 15/05/2027");
  });
  it("khối 10/11 HK2: GK2 (08/03–20/03), CK2 (10/05–22/05/2027)", () => {
    const gk2 = nextMilestone("10", new Date(2027, 1, 20));
    expect(formatDateRange(gk2!.start, gk2!.end)).toBe("08/03/2027 – 20/03/2027");

    const ck2 = nextMilestone("11", new Date(2027, 3, 20));
    expect(formatDateRange(ck2!.start, ck2!.end)).toBe("10/05/2027 – 22/05/2027");
  });
  it("lịch riêng THPT Chuyên Hoàng Lê Kha (không phân biệt hoa/thường): CK1 26/12–29/12, Toán 28/12", () => {
    const from = new Date(2026, 11, 14); // còn 12 ngày -> nước rút
    const m10 = nextMilestone("10", from, "Trường THPT Chuyên Hoàng Lê Kha");
    expect(m10?.id).toBe("ck1");
    expect(m10?.start).toEqual(new Date(2026, 11, 26));
    expect(m10?.end).toEqual(new Date(2026, 11, 29));
    expect(m10?.mathExamDate).toEqual(new Date(2026, 11, 28));
    expect(m10?.note).toBe("Môn Toán: Sáng Thứ Hai 28/12 (7h25 · 60 phút)");
    expect(milestoneDaysLeft(m10!, from)).toBe(12);

    const m12 = nextMilestone("12", from, "hoàng lê kha");
    expect(m12?.start).toEqual(new Date(2026, 11, 26));
    expect(m12?.note).toBe("Môn Toán: Sáng Thứ Hai 28/12 (7h25 · 90 phút)");
  });
  it("sau 22/05/2027: hết mốc", () => {
    expect(nextMilestone("10", new Date(2027, 4, 23))).toBeNull();
  });
});

describe("weekPlan (dạy song song nhiều phân môn)", () => {
  it("Toán 10 HK1 tuần 1: gộp song song B1, B2 (C1) và B5 (C3)", () => {
    const plan = weekPlan("10", 1, 1)!;
    expect(plan.chapters).toEqual([1, 3]);
    expect(plan.lessons.map((item) => item.code)).toEqual(["10.1", "10.2", "10.5"]);
  });
  it("Toán 11 HK1 tuần 8: vừa ôn + KT GK1 vừa có Bài 7", () => {
    const plan = weekPlan("11", 1, 8)!;
    expect(plan.lessons.map((item) => item.code)).toEqual(["11.7"]);
    expect(plan.note).toContain("giữa kỳ I");
  });
  it("Toán 12 HK1 tuần 1: song song Bài 1 (C1) và Bài 6 (C2)", () => {
    const plan = weekPlan("12", 1, 1)!;
    expect(plan.chapters).toEqual([1, 2]);
    expect(plan.lessons.map((item) => item.code)).toEqual(["12.1", "12.6"]);
  });
  it("Toán 12 HK2 tuần 7: Ôn + KT GK2 + Bài 15", () => {
    const plan = weekPlan("12", 2, 7)!;
    expect(plan.lessons.map((item) => item.code)).toEqual(["12.15"]);
    expect(plan.note).toContain("giữa kỳ II");
  });
  it("Toán 12 HK2 tuần 16: Ôn + kiểm tra cuối kỳ II (không học bài mới)", () => {
    const plan = weekPlan("12", 2, 16)!;
    expect(plan.chapter).toBeNull();
    expect(plan.lessons).toEqual([]);
    expect(plan.note).toContain("cuối kỳ II");
  });
});

describe("lessonsUpTo & lessonsForExamPeriod", () => {
  it("Toán 10 tới tuần 14 HK1: đã học đủ B1–B14 (không có Chuyên đề)", () => {
    const lessons = lessonsUpTo("10", 1, 14);
    expect(lessons.map((item) => item.code)).toEqual([
      "10.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7", "10.8",
      "10.9", "10.10", "10.11", "10.12", "10.13", "10.14",
    ]);
    const labels = groupLessonsByChapter(lessons).map((g) => g.label);
    expect(labels).toEqual(["C1 · B1–B2", "C2 · B3–B4", "C3 · B5–B6", "C4 · B7–B11", "C5 · B12–B14"]);
  });
  it("Toán 11 GK1 gồm song song C1 (B1–B4), C2 (B5–B6) và C4 (B10–B12)", () => {
    const gk1 = lessonsForExamPeriod("11", "GK1").map((l) => l.code);
    expect(gk1).toEqual(["11.1", "11.2", "11.3", "11.4", "11.5", "11.6", "11.10", "11.11", "11.12"]);
  });
  it("Toán 12 GK2 gồm song song C4 (B11–B13) và C5 (B14)", () => {
    const gk2 = lessonsForExamPeriod("12", "GK2").map((l) => l.code);
    expect(gk2).toEqual(["12.11", "12.12", "12.13", "12.14"]);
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
