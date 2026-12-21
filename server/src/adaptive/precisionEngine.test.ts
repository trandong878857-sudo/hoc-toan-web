import { describe, expect, test } from "bun:test";
import {
  allowedFormulaTiersForScore,
  clampTargetMathScore,
  computePacedLessonScope,
  computeTargetScoreLadder,
  defaultStartAnchors,
  filterCodesToGrade,
  inferExamGradeFromContent,
  inferExamTermFromContent,
  isStartOfSchoolYearWindow,
  passesStudentGradeFirewall,
  predictUpcomingExam,
  resolveExamGradeAndScope,
} from "./precisionEngine";
import { FORMULA_SEED_CARDS, getFormulaRowsForCard } from "./formulaSeedData";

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
    // Lịch riêng theo trường nay do Admin cấu hình (school_exam_schedules), mặc định không còn ghi chú cứng.
    expect(pred11.schoolNote).toBe("");

    expect(filterCodesToGrade("11", ["11.15", "12.1", "11.16", "10.2"])).toEqual([
      "11.15",
      "11.16",
    ]);
    expect(inferExamTermFromContent("Đề thi giữa học kì 1 Toán 11", "GK1")).toBe("GK1");
  });

  test("locks DĐGVT / KSCL / Thi thử tốt nghiệp THPT to Grade 12 even when linked bank questions are Grade 11", () => {
    const scope = resolveExamGradeAndScope({
      title: "DĐGVT 20. KSCL lần 2 - Thi thử tốt nghiệp THPT năm 2026",
      examType: "Thi thử",
      bankGrades: ["11", "11", "11"],
      knowledgeCodes: ["11.6", "11.8"],
    });
    expect(scope.grade).toBe("12");
    expect(scope.maxGrade).toBe("12");
    expect(scope.isComprehensive).toBe(true);
    expect(
      passesStudentGradeFirewall({
        studentGrade: "11",
        examGrade: scope.grade,
        maxGrade: scope.maxGrade,
        isVact: scope.isVact,
        examInterests: [],
      }),
    ).toBe(false);
    expect(
      passesStudentGradeFirewall({
        studentGrade: "10",
        examGrade: scope.grade,
        maxGrade: scope.maxGrade,
        isVact: scope.isVact,
        examInterests: [],
      }),
    ).toBe(false);
  });

  test("enforces maxGrade across bankGrades and knowledgeCodes (12.x never enters Grade 11; 11.x never enters Grade 10)", () => {
    const has12Item = resolveExamGradeAndScope({
      title: "Đề luyện tập tổng hợp",
      examType: "Luyện tập",
      bankGrades: ["11", "11", "11", "12"],
      knowledgeCodes: ["11.1", "12.1"],
    });
    expect(has12Item.maxGrade).toBe("12");
    expect(has12Item.grade).toBe("12");
    expect(
      passesStudentGradeFirewall({
        studentGrade: "11",
        examGrade: has12Item.grade,
        maxGrade: has12Item.maxGrade,
        isVact: false,
        examInterests: [],
      }),
    ).toBe(false);

    const has11Item = resolveExamGradeAndScope({
      title: "Đề ôn tập Toán 10",
      examType: "Luyện tập",
      bankGrades: ["10", "10", "11"],
      knowledgeCodes: ["10.1", "11.2"],
    });
    expect(has11Item.maxGrade).toBe("11");
    expect(
      passesStudentGradeFirewall({
        studentGrade: "10",
        examGrade: has11Item.grade,
        maxGrade: has11Item.maxGrade,
        isVact: false,
        examInterests: [],
      }),
    ).toBe(false);
  });

  test("all 79 formula seed cards produce labeled formulaRows cleanly", () => {
    expect(FORMULA_SEED_CARDS.length).toBe(79);
    for (const card of FORMULA_SEED_CARDS) {
      const rows = getFormulaRowsForCard(card.slug, card.formulaTex);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.tex.trim().length).toBeGreaterThan(0);
      }
    }
    expect(getFormulaRowsForCard("11-6-cap-so-cong", "").length).toBe(3);
    expect(getFormulaRowsForCard("11-7-cap-so-nhan-va-lui-vo-han", "").length).toBe(3);
    expect(getFormulaRowsForCard("11-3-chu-ky-va-tap-gia-tri-ham-so-luong-giac", "").length).toBe(3);
    expect(getFormulaRowsForCard("11-9-tu-phan-vi-va-mot-mau-ghep-nhom", "").length).toBe(2);
  });

  test("continuous step-ladder target scores never jump unrealistically (S=5 -> 6/6.5/7, max=7; S=6.5 -> 7/7.5/8; S=7 -> 7.5/8/8.5)", () => {
    const l5 = computeTargetScoreLadder(5, 6.5);
    expect(l5.presets.map((p) => p.value)).toEqual([6, 6.5, 7]);
    expect(l5.maxTarget).toBe(7);
    expect(l5.presets.some((p) => p.value >= 8)).toBe(false);
    expect(clampTargetMathScore(5, 9)).toBe(7);
    expect(clampTargetMathScore(5, 8)).toBe(7);
    expect(l5.stages).toEqual([
      { stage: 1, from: 5, to: 6.5 },
      { stage: 2, from: 6.5, to: 7.5 },
      { stage: 3, from: 7.5, to: 8.5 },
    ]);

    const l65 = computeTargetScoreLadder(6.5);
    expect(l65.presets.map((p) => p.value)).toEqual([7, 7.5, 8]);
    expect(l65.maxTarget).toBe(8.5);

    const l7 = computeTargetScoreLadder(7);
    expect(l7.presets.map((p) => p.value)).toEqual([7.5, 8, 8.5]);
    expect(l7.maxTarget).toBe(9);

    const l3 = computeTargetScoreLadder(3);
    expect(l3.maxTarget).toBe(5.5);
    expect(l3.presets.map((p) => p.value)).toEqual([4.5, 5, 5.5]);
    expect(clampTargetMathScore(3, 8)).toBe(5.5);

    const l95 = computeTargetScoreLadder(9.5);
    expect(l95.minTarget).toBe(9.5);
    expect(l95.maxTarget).toBe(10);
    expect(l95.presets.map((p) => p.value)).toEqual([10]);
  });
});
