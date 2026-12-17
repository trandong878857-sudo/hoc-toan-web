import { describe, expect, test } from "bun:test";
import {
  allowedFormulaTiersForScore,
  computePacedLessonScope,
  defaultStartAnchors,
  filterCodesToGrade,
  inferExamGradeFromContent,
  inferExamTermFromContent,
  isStartOfSchoolYearWindow,
  passesStudentGradeFirewall,
  predictUpcomingExam,
} from "./precisionEngine";

describe("precisionEngine hard grade firewall & inference", () => {
  test("infers Grade 12 & V-ACT accurately from title, examType, and math prompts", () => {
    const vact = inferExamGradeFromContent("Đề luyện V-ACT đợt 1", "V-ACT");
    expect(vact.grade).toBe("12");
    expect(vact.isVact).toBe(true);

    const tn = inferExamGradeFromContent("Đề thi thử TN THPT năm 2026", "Thi thử");
    expect(tn.grade).toBe("12");
    expect(tn.isVact).toBe(false);

    const byContent12 = inferExamGradeFromContent("Đề kiểm tra chất lượng", "HK2", [
      "Tính nguyên hàm của hàm số f(x) = x^2",
      "Trong không gian Oxyz, viết phương trình mặt cầu tâm I(1;2;3)",
    ]);
    expect(byContent12.grade).toBe("12");

    const byContent11 = inferExamGradeFromContent("Đề kiểm tra chung", "HK1", [
      "Giải phương trình lượng giác sin x = 1/2",
      "Cho cấp số cộng có u1 = 2, d = 3",
    ]);
    expect(byContent11.grade).toBe("11");

    const byContent10 = inferExamGradeFromContent("Đề kiểm tra chung", "HK2", [
      "Xét dấu của tam thức bậc hai f(x) = x^2 - 4x + 3",
      "Khai triển nhị thức Newton (x + 1)^5",
    ]);
    expect(byContent10.grade).toBe("10");
  });

  test("hard grade firewall blocks 100% of Grade 12 / V-ACT / unknown exams for Grade 10 & 11", () => {
    expect(
      passesStudentGradeFirewall({
        studentGrade: "11",
        examGrade: "12",
        isVact: false,
        examInterests: [],
      }),
    ).toBe(false);

    expect(
      passesStudentGradeFirewall({
        studentGrade: "11",
        examGrade: "12",
        isVact: true,
        examInterests: ["vact"],
      }),
    ).toBe(false);

    expect(
      passesStudentGradeFirewall({
        studentGrade: "11",
        examGrade: "",
        isVact: false,
        examInterests: [],
      }),
    ).toBe(false);

    expect(
      passesStudentGradeFirewall({
        studentGrade: "11",
        examGrade: "11",
        isVact: false,
        examInterests: [],
      }),
    ).toBe(true);

    // Grade 12 only sees V-ACT when examInterests includes vact or dgnl
    expect(
      passesStudentGradeFirewall({
        studentGrade: "12",
        examGrade: "12",
        isVact: true,
        examInterests: ["tn"],
      }),
    ).toBe(false);

    expect(
      passesStudentGradeFirewall({
        studentGrade: "12",
        examGrade: "12",
        isVact: true,
        examInterests: ["tn", "vact"],
      }),
    ).toBe(true);
  });

  test("formula tier filter locks score < 6.5 to core only", () => {
    expect(allowedFormulaTiersForScore(5.8)).toEqual(["core"]);
    expect(allowedFormulaTiersForScore(7.2)).toEqual(["core", "fast_trick"]);
    expect(allowedFormulaTiersForScore(8.8)).toEqual(["core", "fast_trick", "param_m"]);
  });

  test("start-of-school-year window (01/08-14/09) and default anchors", () => {
    expect(isStartOfSchoolYearWindow(new Date("2026-08-15T10:00:00+07:00"))).toBe(true);
    expect(isStartOfSchoolYearWindow(new Date("2026-09-14T10:00:00+07:00"))).toBe(true);
    expect(isStartOfSchoolYearWindow(new Date("2026-09-15T10:00:00+07:00"))).toBe(false);
    expect(defaultStartAnchors("10")).toEqual({ algebra: "10.1", geometry: "10.5" });
    expect(defaultStartAnchors("11")).toEqual({ algebra: "11.1", geometry: "11.10" });
    expect(defaultStartAnchors("12")).toEqual({ algebra: "12.1", geometry: "12.6" });
  });

  test("pacing switches between ahead (+1 week) and sprint (<= 18 days)", () => {
    const ahead = computePacedLessonScope({
      grade: "11",
      currentAlgebraCode: "11.1",
      currentGeometryCode: "11.10",
      progressAnchoredAt: Date.now(),
      upcomingExamKind: "GK1",
      daysToExam: 30,
    });
    expect(ahead.phase).toBe("ahead");
    expect(ahead.nextAlgebraCode).toBe("11.2");
    expect(ahead.nextGeometryCode).toBe("11.11");

    const sprint = computePacedLessonScope({
      grade: "11",
      currentAlgebraCode: "11.5",
      currentGeometryCode: "11.11",
      progressAnchoredAt: Date.now(),
      upcomingExamKind: "GK1",
      daysToExam: 10,
    });
    expect(sprint.phase).toBe("sprint");
  });

  test("predicts Hoang Le Kha CK1 override and filters blueprint codes strictly to student grade", () => {
    const pred11 = predictUpcomingExam(
      "11",
      "THPT Chuyên Hoàng Lê Kha",
      new Date("2026-12-17T10:00:00+07:00"),
    );
    expect(pred11.examKind).toBe("HK1");
    expect(pred11.examDate).toBe("2026-12-28");
    expect(pred11.schoolNote).toContain("60 phút");

    expect(filterCodesToGrade("11", ["11.15", "12.1", "11.16", "10.2"])).toEqual([
      "11.15",
      "11.16",
    ]);
    expect(inferExamTermFromContent("Đề thi giữa học kì 1 Toán 11", "GK1")).toBe("GK1");
  });
});
