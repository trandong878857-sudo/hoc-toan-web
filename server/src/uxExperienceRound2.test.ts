import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { describe, expect, test } from "bun:test";
import {
  ensureCommercialShowroomSchema,
  getPublicShowroomCatalog,
  linkExamToCoursePackSlot,
  persistClonedNumberSwapExam,
} from "./commercialShowroomService";
import {
  augmentQuickAskPromptWithMode,
  bindVideoToExamQuestionAdmin,
  COMMON_LIBRARY_SENTINEL,
  computePersonalizedQuickAskStarters,
  computeSchoolWeekPlusOne,
  getCourseExamPackStudioAdmin,
  canonicalExamTypeGroup,
  inferCanonicalExamTerm,
  listExamQuestionsWithVideoBinding,
  matchesStrictLibraryFilter,
  promoteOwnerApprovedSchoolExamsPublicOnce,
  sortLibraryExamsForTeacher,
  unlinkExamFromCoursePackSlotAdmin,
} from "./uxExperienceRound2Service";

function createRound2TestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      owner_id INTEGER NOT NULL DEFAULT 0,
      class_code TEXT,
      auto_approve INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL,
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL,
      shared_stem_tex TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      has_casio_guide INTEGER NOT NULL DEFAULT 0,
      casio_skill_codes TEXT NOT NULL DEFAULT '[]',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE generated_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      matrix_id INTEGER,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      version_code TEXT NOT NULL DEFAULT '101',
      published INTEGER NOT NULL DEFAULT 1,
      lineage_kind TEXT,
      practice_lesson TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE generated_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      bank_question_id INTEGER NOT NULL,
      position INTEGER NOT NULL,
      option_order_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE library_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      exam_type TEXT NOT NULL DEFAULT '',
      school TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL DEFAULT '',
      school_year TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      visibility TEXT NOT NULL DEFAULT 'private',
      inferred_grade TEXT,
      inferred_term TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE library_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      bank_question_id INTEGER,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      level INTEGER NOT NULL DEFAULT 3,
      section TEXT NOT NULL DEFAULT '',
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT 'A',
      explanation_tex TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'solution',
      summary TEXT NOT NULL DEFAULT '',
      bank_lesson_id INTEGER,
      bank_question_id INTEGER,
      video_blob_key TEXT,
      video_url TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      library_exam_id INTEGER,
      token TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL DEFAULT 1,
      shuffle_questions INTEGER NOT NULL DEFAULT 1,
      shuffle_options INTEGER NOT NULL DEFAULT 1,
      monitor_tab_switch INTEGER NOT NULL DEFAULT 1,
      duration_minutes INTEGER,
      result_visibility TEXT NOT NULL DEFAULT 'immediate',
      show_answers INTEGER NOT NULL DEFAULT 1,
      hide_wrong_answers INTEGER NOT NULL DEFAULT 0,
      access_mode TEXT NOT NULL DEFAULT 'registered',
      formula_gate_mode TEXT NOT NULL DEFAULT 'off',
      is_self_service INTEGER NOT NULL DEFAULT 0,
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `);
  const db = drizzle(sqlite);
  ensureCommercialShowroomSchema(db);
  return { sqlite, db };
}

describe("UX Experience Round 2 — 13-Item Verification Suite", () => {
  test("Row 12: Seeded Showroom 4-exam catalog is published live & respects draft toggle", () => {
    const { sqlite, db } = createRound2TestDb();
    const publicCat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(publicCat.tripwireCard?.priceVnd).toBe(39000);
    expect(publicCat.examPacks.length).toBe(4);
    expect(publicCat.twoTierCourses.length).toBe(3);
    expect(publicCat.bundles.length).toBe(4);

    // Khi Admin chủ động ẩn 1 gói về draft + admin_unpublished = 1 thì khách không thấy, Admin vẫn thấy
    const firstPackId = publicCat.examPacks[0]!.id;
    sqlite.exec(`UPDATE courses SET status = 'draft', admin_unpublished = 1 WHERE id = ${firstPackId}`);
    const afterHidePublic = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(afterHidePublic.examPacks.length).toBe(3);
    const afterHideOwner = getPublicShowroomCatalog(db, { ownerPreview: true });
    expect(afterHideOwner.examPacks.length).toBe(4);
  });

  test("Row 13: Strict Exam Library filter blocks generic school='' leakage & supports 9 sort modes", () => {
    const genericDrill = {
      rowProvince: "",
      rowSchool: "",
      rowSchoolYear: "2025-2026",
      rowExamType: "Đề rèn chương",
      rowTitle: "BO DE REN CTM C8 - Bài 1 - Đề 03",
      rowGrade: "12",
      inferredTerm: "",
    };
    const schoolExam = {
      rowProvince: "Tỉnh Tây Ninh",
      rowSchool: "Trường THPT Chuyên Hoàng Lê Kha",
      rowSchoolYear: "2025–2026",
      rowExamType: "Đề thi Cuối kì 1",
      rowTitle: "Đề kiểm tra học kỳ I Toán 11 THPT Chuyên Hoàng Lê Kha",
      rowGrade: "11",
      inferredTerm: "",
    };

    expect(
      matchesStrictLibraryFilter({
        ...genericDrill,
        filterProvince: "Tây Ninh",
      }),
    ).toBe(false);
    expect(
      matchesStrictLibraryFilter({
        ...genericDrill,
        filterSchool: "THPT Chuyên Hoàng Lê Kha",
      }),
    ).toBe(false);

    expect(
      matchesStrictLibraryFilter({
        ...genericDrill,
        filterSchool: COMMON_LIBRARY_SENTINEL,
      }),
    ).toBe(true);

    expect(
      matchesStrictLibraryFilter({
        ...schoolExam,
        filterProvince: "Tây Ninh",
        filterSchool: "THPT Chuyên Hoàng Lê Kha",
        filterSchoolYear: "2025-2026",
        filterExamType: "TERM:HK1",
        filterGrade: "11",
      }),
    ).toBe(true);

    const sampleList = [
      {
        id: 1,
        title: "Đề cuối kỳ 2 Toán 11",
        examType: "Cuối học kỳ II",
        school: "THPT B",
        province: "Tây Ninh",
        schoolYear: "2023-2024",
        createdAt: "2026-12-20T00:00:00Z",
        updatedAt: "2026-12-20T00:00:00Z",
        questionCount: 22,
        totalAttemptCount: 5,
      },
      {
        id: 2,
        title: "Đề giữa kì 1 Toán 11",
        examType: "Giữa học kỳ I",
        school: "THPT A",
        province: "Tây Ninh",
        schoolYear: "2025–2026",
        createdAt: "2026-12-21T00:00:00Z",
        updatedAt: "2026-12-21T00:00:00Z",
        questionCount: 35,
        totalAttemptCount: 18,
      },
      {
        id: 3,
        title: "Đề học kì I Toán 11",
        examType: "HK1",
        school: "THPT A",
        province: "Tây Ninh",
        schoolYear: "2024-2025",
        createdAt: "2026-12-19T00:00:00Z",
        updatedAt: "2026-12-22T00:00:00Z",
        questionCount: 28,
        totalAttemptCount: 11,
      },
    ];

    expect(sortLibraryExamsForTeacher(sampleList, "term_order").map((e) => e.id)).toEqual([2, 3, 1]);
    expect(sortLibraryExamsForTeacher(sampleList, "school_year_desc").map((e) => e.id)).toEqual([2, 3, 1]);
    expect(sortLibraryExamsForTeacher(sampleList, "questions_desc").map((e) => e.id)).toEqual([2, 3, 1]);
    expect(sortLibraryExamsForTeacher(sampleList, "attempts_desc").map((e) => e.id)).toEqual([2, 3, 1]);
  });

  test("taxonomy Loại kỳ thi gộp alias, tách H-SCA/SAT/Rèn luyện, không mất đề", () => {
    const rows: Array<[string, string, string]> = [
      // [title, examType, inferredTerm]
      ["Đề GK1 Toán 10", "GK1", "GK1"],
      ["Đề GHK1 Toán 11", "GHK1", ""],
      ["Đề Giữa học kỳ I Toán 12", "Giữa học kỳ I", ""],
      ["CK1 Toán 12 Sở Mẫu", "HK1", "HK1"],
      ["Đề CK1 Toán 11", "CK1", ""],
      ["Đề Cuối học kỳ I Toán 10", "Cuối học kỳ I", ""],
      ["Đề GK2 Toán 10", "GK2", "GK2"],
      ["Đề GHK2 Toán 11", "GHK2", ""],
      ["Đề HK2 Toán 12", "HK2", "HK2"],
      ["Đề CK2 Toán 11", "CK2", ""],
      ["Đề KSCL trường mẫu", "Thi thử tốt nghiệp THPT", "THPT"],
      ["Đề thi thử TN mẫu", "Thi thử Tốt nghiệp THPT", ""],
      ["Đề V-ACT mẫu", "V-ACT", "VACT"],
      ["Đề ĐGNL mẫu", "Đánh giá năng lực", ""],
      ["Đề H-SCA mẫu", "ĐGNL chuyên biệt (H-SCA)", "VACT"],
      ["Digital SAT Math mẫu", "Digital SAT", ""],
      ["Rèn luyện Bài 1", "Rèn luyện theo bài", "HK2"],
      ["Đề lạ mẫu", "Loại lạ XYZ", ""],
    ];
    const groups = rows.map(([title, examType, inferred]) =>
      canonicalExamTypeGroup(title, examType, inferred),
    );
    expect(groups).toEqual([
      "GK1", "GK1", "GK1",
      "HK1", "HK1", "HK1",
      "GK2", "GK2",
      "HK2", "HK2",
      "THPT", "THPT",
      "VACT", "VACT",
      "HSCA", "SAT", "DRILL", "unclassified",
    ]);
    const base = {
      rowProvince: "", rowSchool: "", rowSchoolYear: "2026-2027", rowGrade: "12",
    };
    const countFor = (filterExamType: string) =>
      rows.filter(([rowTitle, rowExamType, inferredTerm]) =>
        matchesStrictLibraryFilter({ ...base, rowTitle, rowExamType, inferredTerm, filterExamType }),
      ).length;
    expect(countFor("")).toBe(rows.length); // Tất cả
    expect(countFor("TERM:GK1")).toBe(3);
    expect(countFor("TERM:HK1")).toBe(3);
    expect(countFor("TERM:GK2")).toBe(2);
    expect(countFor("TERM:HK2")).toBe(2);
    expect(countFor("TERM:THPT")).toBe(2);
    expect(countFor("TERM:VACT")).toBe(2); // không lẫn H-SCA
    expect(countFor("TERM:HSCA")).toBe(1);
    expect(countFor("TERM:SAT")).toBe(1);
    expect(countFor("TERM:DRILL")).toBe(1);
    expect(countFor("Loại lạ XYZ")).toBe(1); // giá trị lạ vẫn lọc exact
    const groupedTotal = ["GK1", "HK1", "GK2", "HK2", "THPT", "VACT", "HSCA", "SAT", "DRILL"]
      .reduce((sum, g) => sum + countFor(`TERM:${g}`), 0);
    expect(groupedTotal + 1).toBe(rows.length); // +1 đề lạ ngoài taxonomy
  });

  test("Row 07: One-time promotion of Owner approved school exams & broad Vietnamese term inference", () => {
    const { sqlite, db } = createRound2TestDb();
    const now = Date.now();
    sqlite.exec(`
      INSERT INTO library_exams (owner_id, title, exam_type, school, province, school_year, status, visibility, created_at, updated_at)
      VALUES
        (0, 'Đề GHK1 Toán 11 THPT Tây Ninh', 'GHK1', 'THPT Tây Ninh', 'Tây Ninh', '2025-2026', 'published', 'private', ${now}, ${now}),
        (0, 'BO DE REN CTM C1', 'Đề rèn', '', '', '2025-2026', 'published', 'private', ${now}, ${now});
    `);

    const promoted = promoteOwnerApprovedSchoolExamsPublicOnce(db);
    expect(promoted).toBe(1);

    const rows = sqlite
      .query<{ title: string; visibility: string }, []>(`SELECT title, visibility FROM library_exams ORDER BY id ASC`)
      .all();
    expect(rows[0]?.visibility).toBe("public");
    expect(rows[1]?.visibility).toBe("private");

    sqlite.exec(`UPDATE library_exams SET visibility = 'private' WHERE id = 1`);
    expect(promoteOwnerApprovedSchoolExamsPublicOnce(db)).toBe(0);
    const afterManualPrivate = sqlite
      .query<{ visibility: string }, []>(`SELECT visibility FROM library_exams WHERE id = 1`)
      .get();
    expect(afterManualPrivate?.visibility).toBe("private");

    expect(inferCanonicalExamTerm("Đề kiểm tra GHK1 Toán 11", "")).toBe("GK1");
    expect(inferCanonicalExamTerm("Đề kiểm tra Cuối học kì I", "")).toBe("HK1");
    expect(inferCanonicalExamTerm("Đề thi giữa kì 2 năm 2025", "")).toBe("GK2");
    expect(inferCanonicalExamTerm("Đề kiểm tra CK2 Toán 10", "")).toBe("HK2");
  });

  test("Row 06: Grade 11 student receives Grade 11 (+1 week ahead) starters & structured task-mode prompts", () => {
    const dec22 = Date.UTC(2026, 11, 22);
    const weekPlusOne = computeSchoolWeekPlusOne(dec22);
    expect(weekPlusOne).toBeGreaterThanOrEqual(16);
    expect(weekPlusOne).toBeLessThanOrEqual(19);

    const g11 = computePersonalizedQuickAskStarters({
      studentGrade: "Lớp 11",
      nowMs: dec22,
      weakTopics: ["Cấp số cộng và cấp số nhân"],
    });
    expect(g11.grade).toBe("11");
    expect(g11.upcomingLessonHint).toContain("Toán 11");
    for (const s of g11.starters) {
      expect(s.prompt).not.toContain("y = x^3 - 3x + 1");
    }
    expect(g11.starters[0]?.prompt).toContain("Cấp số cộng và cấp số nhân");

    const wrapped = augmentQuickAskPromptWithMode({
      basePrompt: "Đề gốc học sinh hỏi",
      askMode: "check_one_question",
      studentGrade: "11",
      hasImage: true,
    });
    expect(wrapped).toContain("LỚP 11");
    expect(wrapped).toContain("Bước 1 - Xác nhận mắt đọc");
    expect(wrapped).toContain("Bước 2 - Tự giải độc lập");
    expect(wrapped).toContain("Bước 3 - Đối chiếu nháp");
  });

  test("Row 03 & Row 09: Question-Centric 10+10 Exam Slot linking, video binding & 1-1 twin inheritance", () => {
    const { sqlite, db } = createRound2TestDb();
    const now = Date.now();

    const catalog = getPublicShowroomCatalog(db, { ownerPreview: true });
    const pack7PlusId = catalog.examPacks[0]!.id;

    sqlite.exec(`
      INSERT INTO bank_questions (id, owner_id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, created_at, updated_at)
      VALUES
        (501, 0, 'Lớp 12', 'Nguyên hàm', 'multiple_choice', 3, 'Tìm nguyên hàm của $f(x)=2x+1$', '["$x^2+x+C$","$x^2+C$","$2x^2+C$","$2+C$"]', 'A', 'Ta có $x^2+x+C$', ${now}, ${now});
      INSERT INTO generated_exams (id, owner_id, matrix_id, title, grade, duration_minutes, version_code, published, created_at)
      VALUES
        (701, 0, 1, 'Đề thực chiến 7+ Số 01', 'Lớp 12', 90, '101', 1, ${now});
      INSERT INTO generated_exam_questions (exam_id, bank_question_id, position, option_order_json)
      VALUES
        (701, 501, 1, '[]');
    `);

    linkExamToCoursePackSlot(db, {
      courseId: pack7PlusId,
      slotNumber: 1,
      variantRole: "original",
      sourceKind: "generated",
      examId: 701,
      durationMinutes: 90,
      isFreePreview: true,
    });

    bindVideoToExamQuestionAdmin(db, {
      bankQuestionId: 501,
      videoTitle: "Chữa câu chốt điểm Nguyên hàm 30s",
      videoUrl: "https://hocgihocdi.online/videos/nguyen-ham-01.mp4",
    });

    const cloned = persistClonedNumberSwapExam(db, {
      sourceExamTitle: 'Đề thực chiến 7+ Số 01',
      grade: 'Lớp 12',
      durationMinutes: 90,
      targetTitle: "Đề thực chiến 7+ Số 01B — Đổi số 1-1",
      examFlavor: "tn_thpt",
      autoLinkCourseId: pack7PlusId,
      slotNumber: 1,
      approveImmediately: true,
      sources: [
        {
          sourceBankQuestionId: 501,
          position: 1,
          grade: "Lớp 12",
          lesson: "Nguyên hàm",
          questionType: "multiple_choice",
          level: 3,
          promptTex: "Tìm nguyên hàm của $f(x)=2x+1$",
          sharedStemTex: "",
          options: ["$x^2+x+C$", "$x^2+C$", "$2x^2+C$", "$2+C$"],
          answerTex: "A",
          explanationTex: "Ta có $x^2+x+C$",
          casioSkillCodesJson: "[]",
        },
      ],
      swapped: [
        {
          sourceBankQuestionId: 501,
          position: 1,
          promptTex: "Tìm nguyên hàm của $f(x)=4x+3$",
          sharedStemTex: "",
          options: ["$2x^2+3x+C$", "$2x^2+C$", "$4x^2+C$", "$4+C$"],
          answerTex: "A",
          explanationTex: "Ta có $2x^2+3x+C$",
        },
      ],
    });

    const studio = getCourseExamPackStudioAdmin(db, pack7PlusId);
    expect(studio.slots[0]?.original?.videoBoundCount).toBe(1);
    expect(studio.slots[0]?.twin?.examId).toBe(cloned.newGeneratedExamId);
    expect(studio.slots[0]?.twin?.videoBoundCount).toBe(1);

    const twinQs = listExamQuestionsWithVideoBinding(db, {
      sourceKind: "generated",
      examId: cloned.newGeneratedExamId,
    });
    expect(twinQs[0]?.hasSolutionVideo).toBe(true);
    expect(twinQs[0]?.inheritedFromParent).toBe(true);
    expect(twinQs[0]?.videoUrl).toBe("https://hocgihocdi.online/videos/nguyen-ham-01.mp4");

    unlinkExamFromCoursePackSlotAdmin(db, {
      courseId: pack7PlusId,
      slotNumber: 1,
      variantRole: "twin",
    });
    const afterUnlink = getCourseExamPackStudioAdmin(db, pack7PlusId);
    expect(afterUnlink.slots[0]?.twin).toBeNull();
  });
});
