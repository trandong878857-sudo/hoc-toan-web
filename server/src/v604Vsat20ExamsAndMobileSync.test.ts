import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import {
  ensureVsat20ExamsAndPackSeededDb,
  getVsat20ExamsDataV604,
} from "./vsat20ExamsSeedV604";
import {
  type RawSqliteLikeV603,
  checkLibraryExamPackEntitlementV603,
  detectSpecializedExamFlavorV603,
  gradeVsatMatchingHundredthsV603,
  gradeVsatTrueFalseHundredthsV603,
  isVsatMatchingQuestionV603,
  runV603BootDataHygieneDb,
  vsatRationalOrNumericEqualV604,
} from "./v603ExamScoringAndPaywall";
import {
  canonicalExamTypeGroup as serverCanonicalGroup,
  inferCanonicalExamTerm,
} from "./uxExperienceRound2Service";
import { canonicalExamTypeGroup as webClientCanonicalGroup } from "../../client/src/examTypeTaxonomy";
import {
  inferExamTermFromContent,
  resolveExamGradeAndScope,
} from "./adaptive/precisionEngine";

function createTestSqlite(): Database {
  const sq = new Database(":memory:");
  sq.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      list_price_vnd INTEGER NOT NULL DEFAULT 0,
      advanced_price_vnd INTEGER NOT NULL DEFAULT 0,
      duo_price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      owner_id INTEGER NOT NULL DEFAULT 0,
      product_kind TEXT NOT NULL DEFAULT 'exam_pack',
      package_tier TEXT NOT NULL DEFAULT 'exam_pro',
      target_segment TEXT NOT NULL DEFAULT '',
      storefront_shelf TEXT NOT NULL DEFAULT 'exam_10_10',
      storefront_order INTEGER NOT NULL DEFAULT 0,
      badge_text TEXT NOT NULL DEFAULT '',
      default_learning_mode TEXT NOT NULL DEFAULT 'exam_only',
      school_year TEXT NOT NULL DEFAULT '2026-2027',
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE library_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      exam_type TEXT NOT NULL,
      lesson_summary_override TEXT,
      school TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL DEFAULT '',
      school_year TEXT NOT NULL DEFAULT '2026-2027',
      status TEXT NOT NULL DEFAULT 'published',
      visibility TEXT NOT NULL DEFAULT 'public',
      owner_approved INTEGER NOT NULL DEFAULT 1,
      owner_id INTEGER NOT NULL DEFAULT 0,
      inferred_grade TEXT NOT NULL DEFAULT '12',
      inferred_term TEXT NOT NULL DEFAULT '',
      showcase_pinned INTEGER NOT NULL DEFAULT 0,
      inferred_difficulty REAL,
      covered_codes_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE library_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      question_type TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      shared_stem_tex TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE course_exam_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      slot_number INTEGER NOT NULL,
      variant_role TEXT NOT NULL DEFAULT 'original',
      title_override TEXT NOT NULL DEFAULT '',
      library_exam_id INTEGER,
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      exam_flavor TEXT NOT NULL DEFAULT 'vsat',
      is_free_preview INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 0
    );
  `);
  return sq;
}

describe("V6.0.4 — 20 V-SAT Math Exams (500 Questions) + Paywall + Web/Mobile Taxonomy", () => {
  it("validates 20 V-SAT exams dataset (500 questions = 1,700 sub-items) with 4-part 150-point structure", () => {
    const exams = getVsat20ExamsDataV604();
    expect(exams.length).toBe(20);
    expect(exams[0]!.code).toBe("VSAT-01");
    expect(exams[0]!.isFree).toBe(true);
    expect(exams[19]!.code).toBe("VSAT-20");
    expect(exams[19]!.isFree).toBe(false);

    let totalQuestions = 0;
    for (const ex of exams) {
      expect(ex.questions.length).toBe(25);
      // Part I: Q1-9 True/False (9 * 6 = 54 pts)
      for (let i = 0; i < 9; i++) {
        const q = ex.questions[i]!;
        expect(q.questionType).toBe("true_false");
        expect(q.options.length).toBe(4);
      }
      // Part II: Q10-15 Reading cluster MCQ (6 * 6 = 36 pts)
      for (let i = 9; i < 15; i++) {
        const q = ex.questions[i]!;
        expect(q.questionType).toBe("multiple_choice");
        expect(q.options.length).toBe(4);
        expect(q.sharedStemTex.length).toBeGreaterThan(20);
      }
      // Part III: Q16-20 Matching 4x6 (5 * 6 = 30 pts)
      for (let i = 15; i < 20; i++) {
        const q = ex.questions[i]!;
        expect(q.questionType).toBe("short_answer");
        expect(isVsatMatchingQuestionV603(q)).toBe(true);
        expect(gradeVsatMatchingHundredthsV603(q.answerTex, q.answerTex).pointsHundredths).toBe(600);
      }
      // Part IV: Q21-25 Computer short answer (5 * 6 = 30 pts)
      for (let i = 20; i < 25; i++) {
        const q = ex.questions[i]!;
        expect(q.questionType).toBe("short_answer");
        expect(isVsatMatchingQuestionV603(q)).toBe(false);
        expect(vsatRationalOrNumericEqualV604(q.answerTex, q.answerTex)).toBe(true);
      }
      totalQuestions += ex.questions.length;
    }
    expect(totalQuestions).toBe(500);
  });

  it("seeds 20 V-SAT exams + vsat_20 course pack idempotently on boot with 0 ALTER TABLE and enforces free VSAT-01 vs locked VSAT-02..20", () => {
    const sq = createTestSqlite();
    const rawSq = sq as unknown as RawSqliteLikeV603;
    const bootRes = runV603BootDataHygieneDb(rawSq);
    expect(bootRes).toBeDefined();

    const examCount = (sq.query("SELECT COUNT(*) AS c FROM library_exams WHERE exam_type LIKE '%V-SAT%'").get() as { c: number }).c;
    const qCount = (sq.query("SELECT COUNT(*) AS c FROM library_exam_questions WHERE exam_id IN (SELECT id FROM library_exams WHERE exam_type LIKE '%V-SAT%')").get() as { c: number }).c;
    const ceiCount = (sq.query("SELECT COUNT(*) AS c FROM course_exam_items WHERE exam_flavor = 'vsat'").get() as { c: number }).c;
    expect(examCount).toBe(20);
    expect(qCount).toBe(500);
    expect(ceiCount).toBe(20);

    // Calling again is 100% idempotent (0 duplicates)
    const secondSeed = ensureVsat20ExamsAndPackSeededDb(rawSq, { force: true });
    expect(secondSeed.seededExams).toBe(0);
    expect((sq.query("SELECT COUNT(*) AS c FROM library_exams WHERE exam_type LIKE '%V-SAT%'").get() as { c: number }).c).toBe(20);
    expect((sq.query("SELECT COUNT(*) AS c FROM library_exam_questions WHERE exam_id IN (SELECT id FROM library_exams WHERE exam_type LIKE '%V-SAT%')").get() as { c: number }).c).toBe(500);

    const vsat01 = sq.query("SELECT id, title, exam_type FROM library_exams WHERE title LIKE 'VSAT-01:%'").get() as {
      id: number;
      title: string;
      exam_type: string;
    };
    const vsat05 = sq.query("SELECT id, title, exam_type FROM library_exams WHERE title LIKE 'VSAT-05:%'").get() as {
      id: number;
      title: string;
      exam_type: string;
    };

    // Guest / unentitled student: VSAT-01 is FREE, VSAT-05 is LOCKED with freeSampleExamId pointing to VSAT-01
    const pw01Guest = checkLibraryExamPackEntitlementV603(rawSq, { libraryExamId: vsat01.id, studentId: null });
    expect(pw01Guest.examFlavor).toBe("vsat");
    expect(pw01Guest.isFreePreview).toBe(true);
    expect(pw01Guest.locked).toBe(false);

    const pw05Guest = checkLibraryExamPackEntitlementV603(rawSq, { libraryExamId: vsat05.id, studentId: 777 });
    expect(pw05Guest.examFlavor).toBe("vsat");
    expect(pw05Guest.isFreePreview).toBe(false);
    expect(pw05Guest.locked).toBe(true);
    expect(pw05Guest.freeSampleExamId).toBe(vsat01.id);
    expect(pw05Guest.requiredCourseId).toBeGreaterThan(0);

    // Enrolled student in vsat_20 pack unlocks VSAT-02..20
    sq.query("INSERT INTO course_enrollments (course_id, student_id, created_at) VALUES (?, 777, ?)").run(
      pw05Guest.requiredCourseId!,
      Date.now(),
    );
    const pw05Entitled = checkLibraryExamPackEntitlementV603(rawSq, { libraryExamId: vsat05.id, studentId: 777 });
    expect(pw05Entitled.locked).toBe(false);
  });

  it("separates VSAT from Digital SAT and V-ACT across Server, Web Client, and Adaptive Precision Engine", () => {
    expect(serverCanonicalGroup("VSAT-01: Đề Minh Họa V-SAT Môn Toán", "Đánh giá đầu vào ĐH (V-SAT)")).toBe("VSAT");
    expect(webClientCanonicalGroup("VSAT-01: Đề Minh Họa V-SAT Môn Toán", "Đánh giá đầu vào ĐH (V-SAT)")).toBe("VSAT");
    expect(serverCanonicalGroup("DSAT-01", "Digital SAT")).toBe("SAT");
    expect(webClientCanonicalGroup("DSAT-01", "Digital SAT")).toBe("SAT");
    expect(inferCanonicalExamTerm("VSAT-08: Học viện Ngân hàng", "Đánh giá đầu vào ĐH (V-SAT)")).toBe("VSAT");
    expect(inferExamTermFromContent("VSAT-12: ĐH Đồng Tháp", "Đánh giá đầu vào ĐH (V-SAT)")).toBe("VSAT");
    const scope = resolveExamGradeAndScope({
      title: "VSAT-03: Đề Thực Chiến V-SAT Môn Toán Số 03",
      examType: "Đánh giá đầu vào ĐH (V-SAT)",
    });
    expect(scope.grade).toBe("12");
    expect(scope.term).toBe("VSAT");
    expect(detectSpecializedExamFlavorV603({ title: "VSAT-03", examType: "Đánh giá đầu vào ĐH (V-SAT)" })).toBe("vsat");
  });

  it("grades V-SAT 150-point exam accurately including 1-2-3-6 TF, 1.5x4 matching, and 500/3 rational fractions", () => {
    expect(gradeVsatTrueFalseHundredthsV603(0).pointsHundredths).toBe(0);
    expect(gradeVsatTrueFalseHundredthsV603(1).pointsHundredths).toBe(100);
    expect(gradeVsatTrueFalseHundredthsV603(2).pointsHundredths).toBe(200);
    expect(gradeVsatTrueFalseHundredthsV603(3).pointsHundredths).toBe(300);
    expect(gradeVsatTrueFalseHundredthsV603(4).pointsHundredths).toBe(600);

    expect(gradeVsatMatchingHundredthsV603("1-C,2-A", "1-C,2-A,3-E,4-B").pointsHundredths).toBe(300);
    expect(gradeVsatMatchingHundredthsV603("1-C,2-A,3-E,4-B", "1-C,2-A,3-E,4-B").pointsHundredths).toBe(600);

    expect(vsatRationalOrNumericEqualV604("500/3", "500/3")).toBe(true);
    expect(vsatRationalOrNumericEqualV604("0,59", "0.59")).toBe(true);
    expect(vsatRationalOrNumericEqualV604("-3", "-3")).toBe(true);
    expect(vsatRationalOrNumericEqualV604("501/3", "500/3")).toBe(false);
  });

  it("verifies Mobile V6.0.3 full V-SAT parity (TERM:VSAT filter, 4x6 matching matrix, fraction input & free VSAT-01 shortcut)", () => {
    const mobRoot = join(import.meta.dir, "..", "..", "..", "hoc-toan-mobile");
    if (!existsSync(mobRoot)) return;
    const appJson = JSON.parse(readFileSync(join(mobRoot, "app.json"), "utf8"));
    expect(["6.0.3", "6.0.4"]).toContain(appJson.expo.version);
    const mobTax = readFileSync(join(mobRoot, "src/lib/examTypeTaxonomy.ts"), "utf8");
    expect(mobTax).toContain("TERM:VSAT");
    expect(mobTax).toContain('return "VSAT"');
    const mobPub = readFileSync(join(mobRoot, "src/app/public-library.tsx"), "utf8");
    expect(mobPub).toContain("TERM:VSAT");
    const mobLib = readFileSync(join(mobRoot, "src/app/(app)/(tabs)/library.tsx"), "utf8");
    expect(mobLib).toContain("isNationalExamGroup");
    expect(mobLib).toContain("group.term === 'VSAT'");
    const mobDetail = readFileSync(join(mobRoot, "src/app/(app)/exam/[id].tsx"), "utf8");
    expect(mobDetail).toContain("freeSampleExamId");
    expect(mobDetail).toContain("Thi thử Đề V-SAT số 01 miễn phí");
    const mobTake = readFileSync(join(mobRoot, "src/app/(app)/exam/take/[token].tsx"), "utf8");
    expect(mobTake).toContain("isMobileVsatMatchingQuestion");
    expect(mobTake).toContain("isVsatComputerInput");
    expect(mobTake).toContain("500/3");
  });
});
