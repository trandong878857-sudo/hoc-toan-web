import { checkStructuralCsrfK1 } from "./standalone/staffAuthW2";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  adminDeleteChapterV4,
  adminDeleteFormulaCardV4,
  adminDeleteLessonV4Blueprint,
  adminGetCourseV4StudioTree,
  adminGetRosterAndErrorInboxV4,
  adminManageStudentEnrollmentV4,
  adminReorderChapterV4,
  adminReorderLessonV4Blueprint,
  adminSetCourseEssayModeV4,
  adminResolveQuestionErrorReportV4,
  adminSearchBankQuestionsForV4Studio,
  adminUpsertChapterV4,
  adminUpsertFormulaCardV4,
  adminUpsertLessonV4Blueprint,
  ensureClassroomV4SchemaAndSeed,
  evaluateScaffoldEssayStepV4,
  generateDynamicScaffoldEssayBySeedV4,
  getClassroomTwoZoneLobbyV4,
  getCourseV4StudyPayload,
  reportQuestionErrorV4,
  setStoreSafePaymentConfigV4,
  toggleStudentChuyenDePrefV4,
  validateKnttContentAndAnswerKeyV4,
  resolveEffectiveStudyCourseIdV4,
} from "./classroomV4Service";
import {
  createLessonStudyPlayerActions,
  ensureLessonStudyPlayerSchema,
  type SqliteDbLike,
} from "./lessonStudyPlayerService";

function createTestV4Db(): SqliteDbLike {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      description TEXT NOT NULL DEFAULT '',
      audience_text TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      list_price_vnd INTEGER NOT NULL DEFAULT 0,
      advanced_price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      published INTEGER NOT NULL DEFAULT 1,
      product_kind TEXT NOT NULL DEFAULT 'course_2tier',
      target_segment TEXT NOT NULL DEFAULT '',
      storefront_shelf TEXT NOT NULL DEFAULT 'sgk_sbt',
      storefront_order INTEGER NOT NULL DEFAULT 10,
      badge_text TEXT NOT NULL DEFAULT '',
      tripwire_credit_eligible INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 1,
      duration_minutes INTEGER NOT NULL DEFAULT 45,
      video_url TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE bank_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade TEXT NOT NULL,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL,
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      audit_count INTEGER NOT NULL DEFAULT 2,
      parent_question_id INTEGER,
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12'
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      enrolled_tier TEXT NOT NULL DEFAULT 'advanced',
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      updated_at INTEGER NOT NULL DEFAULT 0,
      owner_theme_mode TEXT NOT NULL DEFAULT 'light'
    );
  `);
  // Giả lập ID khóa 21 là Vé 39k trên production
  sqlite
    .prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, storefront_shelf, storefront_order) VALUES (21, 'Vé Học & Thi Thử 7 Ngày (39.000đ)', 'Lớp 12', 39000, 99000, 'tripwire_pack', 'tripwire_7d', 'tripwire', 1)",
    )
    .run();
  return sqlite as unknown as SqliteDbLike;
}

describe("Học Gì Học Đi V4.0 — Phòng học Focus Mode, 8 Khóa học, Tự luận 3 Bước 0đ API, Sảnh 2 Vùng & Admin 1-1", () => {
  test("NV1 & NV6: Khởi tạo đầy đủ 8 khóa học & 12 Chủ đề Sổ tay Công thức 48 trang chuẩn KNTT (0 cf, vá Câu 194 = 41/100, CĐ9B Dijkstra luôn mở)", () => {
    const db = createTestV4Db();
    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db);

    const metaRows = db.prepare("SELECT canonical_key, course_id FROM course_v4_meta ORDER BY course_id ASC").all();
    expect(metaRows.length).toBe(8);
    const keys = metaRows.map((r: any) => String(r.canonical_key)).sort();
    expect(keys).toEqual([
      "digital_sat_800",
      "hsca_2027",
      "tn_thpt_2027",
      "toan_10_kntt",
      "toan_11_kntt",
      "toan_12_kntt",
      "tripwire_39k",
      "vact_2027",
    ]);

    const formulaCount = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM formula_handbook_v4_cards").get()?.cnt ?? 0,
    );
    expect(formulaCount).toBe(12);

    // Toàn bộ câu hỏi và thẻ công thức không có bất kỳ vi phạm cột tích lũy cf nào
    const allBlueprints = db.prepare("SELECT * FROM lesson_v4_blueprints").all();
    expect(allBlueprints.length).toBeGreaterThanOrEqual(16);
    for (const bp of allBlueprints) {
      const pack = JSON.parse(String(bp.mandatory_pack_json || "[]"));
      expect(pack.length).toBeGreaterThanOrEqual(4);
      for (const q of pack) {
        const check = validateKnttContentAndAnswerKeyV4({
          questionType: q.questionType,
          promptTex: q.promptTex,
          options: q.options,
          answerTex: q.answerTex,
          explanationTex: q.explanationTex,
          hasEssayScaffold: Boolean(q.essayTemplateCode),
        });
        expect(check.ok).toBe(true);
      }
    }

    // Kiểm tra Câu 194 Xác suất có điều kiện = 41/100 và Chủ đề 9B Dijkstra luôn bật cho TN THPT 2027
    const tnMeta = db
      .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
      .get();
    const tnPayload = getCourseV4StudyPayload(db, { courseId: Number(tnMeta?.course_id) });
    const stage3 = tnPayload.chapters.find((c) => c.chapterCode === "TN27_STAGE3_9PLUS_BAYES_DIJKSTRA");
    expect(stage3?.alwaysEnabledForGraduation).toBe(true);

    expect(tnPayload.blueprints.length).toBeGreaterThanOrEqual(9);
    const cd9a = tnPayload.blueprints.find(
      (b) =>
        b.lessonCode === "TN27_CD8_XAC_SUAT_BAYES_Q194" ||
        b.lessonCode === "TN27_CD9A_XAC_SUAT_BAYES_Q194",
    );
    const q194 = cd9a?.mandatoryPack.find((q: any) => String(q.promptTex).includes("Câu 194"));
    expect(q194).toBeTruthy();
    expect(q194.options[0]).toContain("41}{100");
    expect(q194.answerTex).toBe("A");
  });

  test("NV1 & NV2: Mở khóa Vé 39k (courseId=21) tự động ánh xạ sang khóa mục tiêu không bao giờ rỗng & Học thử Bài 1 hoạt động mượt", () => {
    const db = createTestV4Db();
    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db);

    db.prepare("INSERT INTO students (id, name, email, grade) VALUES (7, 'An 12A1', 'an@hghd.vn', 'Lớp 12')").run();
    db.prepare("INSERT INTO course_enrollments (course_id, student_id, created_at) VALUES (21, 7, ?)").run(Date.now());

    const svc = createLessonStudyPlayerActions(db);
    const room21: any = svc.getLessonStudyRoom({
      courseId: 21,
      resolvedStudentId: 7,
    });
    expect(room21.locked).toBe(false);
    expect(room21.empty).not.toBe(true);
    expect(room21.redirectedFromTripwire).toBe(true);
    expect(room21.effectiveCourseId).not.toBe(21);
    expect(room21.v4?.contextualFormulaCards?.length).toBeGreaterThan(0);

    // Học sinh chưa mua khóa Toán 11 vẫn vào Học thử Bài 1 trong Focus Mode được ngay
    const g11Id = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_11_kntt'").get()?.course_id,
    );
    const trialRoom: any = svc.getLessonStudyRoom({
      courseId: g11Id,
      resolvedStudentId: 7,
      freeTrialFirstLesson: true,
    });
    expect(trialRoom.locked).toBe(false);
    expect(trialRoom.isFreeTrialFirstLesson).toBe(true);
    expect(trialRoom.syllabus.length).toBe(1);
  });

  test("NV1: Công tắc 'Lớp em có học 3 Chuyên đề trên trường' loại trừ Chuyên đề khỏi mẫu số % tiến độ Toán 10/11/12 nhưng giữ nguyên Chủ đề 9B TN THPT", () => {
    const db = createTestV4Db();
    ensureClassroomV4SchemaAndSeed(db);

    const g12Id = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_12_kntt'").get()?.course_id,
    );
    const before = getCourseV4StudyPayload(db, { courseId: g12Id, studentKey: "stu:99" });
    expect(before.includeChuyenDe).toBe(true);
    expect(before.countableLessonCount).toBe(before.totalLessonCount);

    const afterOff = toggleStudentChuyenDePrefV4(db, {
      studentKey: "stu:99",
      courseId: g12Id,
      includeChuyenDe: false,
    });
    expect(afterOff.includeChuyenDe).toBe(false);
    expect(afterOff.countableLessonCount).toBeLessThan(afterOff.totalLessonCount);

    // Với khóa TN THPT 2027, tắt công tắc vẫn giữ nguyên 100% Chủ đề 9B Dijkstra vì alwaysEnabledForGraduation = true
    const tnId = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027'").get()?.course_id,
    );
    const tnOff = toggleStudentChuyenDePrefV4(db, {
      studentKey: "stu:99",
      courseId: tnId,
      includeChuyenDe: false,
    });
    expect(tnOff.countableLessonCount).toBe(tnOff.totalLessonCount);
  });

  test("NV4: Tự luận 3 Chốt Bước 0đ API & Sinh câu Song sinh Đổi số 1–1 theo Seed (~1 KB, 0 rác DB)", () => {
    const twin1 = generateDynamicScaffoldEssayBySeedV4("TPL_TN27_DIJKSTRA", 1);
    const twin2 = generateDynamicScaffoldEssayBySeedV4("TPL_TN27_DIJKSTRA", 2);
    expect(twin1.promptTex).not.toBe(twin2.promptTex);
    expect(twin1.steps.length).toBe(3);

    // Nhập sai Bước 1 -> chỉ mở gợi ý nhỏ của Bước 1, không lộ đáp số cuối
    const wrongS1 = evaluateScaffoldEssayStepV4({
      templateCode: "TPL_TN27_DIJKSTRA",
      seed: 1,
      stepIndex: 1,
      studentInput: "999",
    });
    expect(wrongS1.passed).toBe(false);
    expect(wrongS1.stepHintTex).toBeTruthy();

    // Nhập đúng lần lượt 3 bước
    for (const st of twin1.steps) {
      const okRes = evaluateScaffoldEssayStepV4({
        templateCode: "TPL_TN27_DIJKSTRA",
        seed: 1,
        stepIndex: st.stepIndex,
        studentInput: st.expectedAnswer,
      });
      expect(okRes.passed).toBe(true);
      expect(okRes.stepHintTex).toBeNull();
    }
    expect(twin1.fullModelSolutionTex).toContain("Dijkstra");
    expect(twin1.deductionWarnings.length).toBeGreaterThan(0);
  });

  test("NV3: Sảnh Trên lớp 2 Vùng hiển thị đầy đủ khóa cho cả học sinh mới (0 khóa) và học sinh đã mua (>= 1 khóa) + ưu đãi học viên cũ", () => {
    const db = createTestV4Db();
    ensureClassroomV4SchemaAndSeed(db);

    const newSignupLobby = getClassroomTwoZoneLobbyV4(db, { enrolledCourseIds: [] });
    expect(newSignupLobby.isReturningBuyer).toBe(false);
    expect(newSignupLobby.zone1ActiveCourses.length).toBe(0);
    expect(newSignupLobby.zone2DiscoverCourses.length).toBe(8);

    const g12Id = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_12_kntt'").get()?.course_id,
    );
    const existingBuyerLobby = getClassroomTwoZoneLobbyV4(db, { enrolledCourseIds: [g12Id] });
    expect(existingBuyerLobby.isReturningBuyer).toBe(true);
    expect(existingBuyerLobby.zone1ActiveCourses.length).toBe(1);
    expect(existingBuyerLobby.zone2DiscoverCourses.length).toBe(7);
    const nonTripwireCard = existingBuyerLobby.zone2DiscoverCourses.find(
      (c) => c.productKind !== "tripwire_pack",
    );
    expect(nonTripwireCard.returningDiscountPct).toBe(15);
    expect(nonTripwireCard.returningPriceVnd).toBeLessThan(nonTripwireCard.priceVnd);

    const paySaved = setStoreSafePaymentConfigV4(db, { storeSafeMode: true, returningStudentDiscountPct: 20 });
    expect(paySaved.storeSafeMode).toBe(true);
  });

  test("NV5: Admin Studio 1–1 chặn xuất bản bài dính cột cf / thiếu đáp án, lọc HS trễ >= 3 buổi & xử lý Hộp thư Báo lỗi câu hỏi 1 chạm", () => {
    const db = createTestV4Db();
    ensureClassroomV4SchemaAndSeed(db);

    const g11Id = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_11_kntt'").get()?.course_id,
    );

    // 1. Chặn bài dính cột tần số tích lũy cf
    expect(() =>
      adminUpsertLessonV4Blueprint(db, {
        courseId: g11Id,
        lessonCode: "G11_BAD_CF",
        chapterCode: "G11_CH1_3_ALG_STATS",
        title: "Bài thử nghiệm lỗi cf",
        tier1SgkSummary: "Kẻ thêm cột tần số tích lũy cf vào bảng.",
        publish: true,
      }),
    ).toThrow(/tần số tích lũy|cf/i);

    // 2. Chặn câu hỏi thiếu đáp án
    expect(() =>
      adminUpsertLessonV4Blueprint(db, {
        courseId: g11Id,
        lessonCode: "G11_NO_ANS",
        chapterCode: "G11_CH1_3_ALG_STATS",
        title: "Bài thiếu đáp án",
        tier1SgkSummary: "Bảng 2 dòng KNTT chuẩn.",
        mandatoryPack: [
          {
            code: "Q_EMPTY",
            questionType: "short_answer",
            promptTex: "Tính $2 + 3$.",
            options: [],
            answerTex: "",
          },
        ],
        publish: true,
      }),
    ).toThrow(/thiếu đáp án|đáp số/i);

    // 3. Lưu bài chuẩn KNTT thành công và đồng bộ 1-1 ngay trên cây Studio
    const saved = adminUpsertLessonV4Blueprint(db, {
      courseId: g11Id,
      lessonCode: "G11_CLEAN_KNTT",
      chapterCode: "G11_CH1_3_ALG_STATS",
      position: 9,
      title: "Bài bổ sung chuẩn KNTT 2 dòng",
      tier1SgkSummary: "Chỉ gồm dòng Nhóm và dòng Tần số $m_i$.",
      mandatoryPack: [
        {
          code: "Q_OK",
          questionType: "short_answer",
          promptTex: "Tính cỡ mẫu $n = 8 + 12 + 8$.",
          options: [],
          answerTex: "28",
          explanationTex: "Cộng trực tiếp dòng tần số.",
        },
      ],
      publish: true,
    });
    expect(saved.ok).toBe(true);
    const tree = adminGetCourseV4StudioTree(db, g11Id);
    expect(tree.blueprints.some((b) => b.lessonCode === "G11_CLEAN_KNTT")).toBe(true);

    // 4. Sửa thẻ Sổ tay Công thức 1-1 cũng chặn cột cf và cho phép lưu chuẩn KNTT
    expect(() =>
      adminUpsertFormulaCardV4(db, {
        topicCode: "CD9_BAD",
        topicNumber: 99,
        title: "Thẻ lỗi",
        formulasTex: [{ label: "Sai chuẩn", tex: "Q_1", note: "Lấy từ cột cf_i" }],
      }),
    ).toThrow(/cf/i);

    // 5. Hộp thư Báo lỗi câu hỏi + Lọc học sinh trễ >= 3 buổi
    const qRow = db.prepare("SELECT id FROM bank_questions LIMIT 1").get();
    const rep = reportQuestionErrorV4(db, {
      studentId: 101,
      studentEmail: "hs@hghd.vn",
      courseId: g11Id,
      lessonId: saved.lessonId,
      questionId: Number(qRow?.id ?? 0),
      questionCode: "Q194",
      reasonCode: "wrong_answer",
      note: "Nhờ thầy kiểm tra lại đáp số câu này ạ",
      promptSnapshotTex: "Đề câu hỏi mẫu",
    });
    expect(rep.ok).toBe(true);

    // Ghi danh 1 học sinh đã vào khóa 3 tuần trước (expected 9 buổi, mới học 0 buổi => trễ >= 3 buổi!)
    db.prepare("INSERT INTO students (id, name, email, grade) VALUES (101, 'Bình 11A', 'hs@hghd.vn', 'Lớp 11')").run();
    db.prepare("INSERT INTO course_enrollments (course_id, student_id, created_at) VALUES (?, 101, ?)").run(
      g11Id,
      Date.now() - 22 * 86400 * 1000,
    );

    const inboxBefore = adminGetRosterAndErrorInboxV4(db, { courseId: g11Id, onlyLateGte3: true });
    expect(inboxBefore.openReportCount).toBe(1);
    expect(inboxBefore.roster.length).toBe(1);
    expect(inboxBefore.roster[0].isLateCritical).toBe(true);

    adminResolveQuestionErrorReportV4(db, {
      reportId: rep.reportId,
      status: "fixed",
      updatedAnswerTex: "A",
    });
    const inboxAfter = adminGetRosterAndErrorInboxV4(db, { courseId: g11Id });
    expect(inboxAfter.openReportCount).toBe(0);
  });

  test("NV2: Bảo toàn chống bàn phím che form & chặn bấm 1 số 9 nhảy 99 đồng nhất trên Web, Android (Galaxy Tab 4) và iOS", () => {
    const webRoot = resolve(import.meta.dir, "../..");
    const mobRoot = resolve(webRoot, "../hoc-toan-mobile");

    const webManifest = readFileSync(
      resolve(webRoot, "android/app/src/main/AndroidManifest.xml"),
      "utf8",
    );
    expect(webManifest).toContain('android:windowSoftInputMode="adjustResize"');

    const kbGuard = readFileSync(resolve(webRoot, "client/src/keyboardViewportGuard.ts"), "utf8");
    expect(kbGuard).toContain("window.visualViewport");
    expect(kbGuard).toContain("font-size: 16px");

    const casioEnhancer = readFileSync(
      resolve(webRoot, "server/src/casioViewportResponseEnhancer.ts"),
      "utf8",
    );
    expect(casioEnhancer).toContain("GHOST_CLICK_WINDOW_MS = 950");
    expect(casioEnhancer).toContain("__htCasioTouchFixV2");

    const mobCasio = readFileSync(resolve(mobRoot, "src/components/CasioBottomSheet.tsx"), "utf8");
    expect(mobCasio).toContain("GHOST_CLICK_WINDOW_MS = 950");
    expect(mobCasio).toContain("__htCasioTouchFixV2");

    const mobUi = readFileSync(resolve(mobRoot, "src/components/ui.tsx"), "utf8");
    expect(mobUi).toContain("keyboardWillShow");
    expect(mobUi).toContain("keyboardDidShow");
    expect(mobUi).toContain("KeyboardSafeModalSheet");
  });

  test("V4.1: Nạp đủ 130/130 bài KNTT từ manifest, tự gỡ khóa nháp 0đ (#1) sang khóa thương mại (#28), ẩn lớp 0đ ở Vùng 2 & kích hoạt gói #23 (8.5+)", () => {
    const db = createTestV4Db();
    // Giả lập DB production có lớp nháp #1 (0đ) cũ + khóa thương mại #28 (249.000đ) + gói #23 (149.000đ) + lớp nháp #15 (0đ)
    db.prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, status) VALUES (1, 'Lớp 10A1 nội bộ', 'Lớp 10', 0, 0, 'course_2tier', '', 'published')",
    ).run();
    db.prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, status) VALUES (15, 'Lớp 11B nháp 0đ', 'Lớp 11', 0, 0, 'course_2tier', '', 'published')",
    ).run();
    db.prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, status) VALUES (28, 'Khóa Toán 10 SGK & Chuyên sâu KNTT', 'Lớp 10', 249000, 399000, 'course_2tier', 'sgk_10', 'published')",
    ).run();
    db.prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, status) VALUES (23, 'Bộ 10+10 Đề Bứt Phá 8.5+ TN THPT 2027', 'Lớp 12', 149000, 299000, 'exam_pack', 'tn_85plus', 'published')",
    ).run();
    // Giả lập trước đây course_v4_meta gắn nhầm toan_10_kntt vào #1 (0đ)
    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db);
    db.prepare("UPDATE course_v4_meta SET course_id = 1 WHERE canonical_key = 'toan_10_kntt'").run();

    // Chạy lại self-healing seed
    ensureClassroomV4SchemaAndSeed(db, { force: true });

    const g10Bound = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_10_kntt'").get()?.course_id,
    );
    expect(g10Bound).toBe(28);

    const p85Bound = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_85plus_2027'").get()?.course_id,
    );
    expect(p85Bound).toBe(23);

    // Đếm tổng số bài KNTT 10 + 11 + 12 = 44 + 54 + 32 = 130 bài!
    const g11Bound = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_11_kntt'").get()?.course_id,
    );
    const g12Bound = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_12_kntt'").get()?.course_id,
    );
    const cnt10 = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(g10Bound)?.cnt ?? 0,
    );
    const cnt11 = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(g11Bound)?.cnt ?? 0,
    );
    const cnt12 = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(g12Bound)?.cnt ?? 0,
    );
    expect(cnt10).toBe(44);
    expect(cnt11).toBe(54);
    expect(cnt12).toBe(32);
    expect(cnt10 + cnt11 + cnt12).toBe(130);

    // Sảnh Vùng 2 tuyệt đối không hiển thị bất kỳ lớp nháp 0đ nào (#1, #15)
    const lobby = getClassroomTwoZoneLobbyV4(db, { enrolledCourseIds: [] });
    expect(lobby.zone2DiscoverCourses.every((c: any) => Number(c.priceVnd) > 0)).toBe(true);
    expect(lobby.zone2DiscoverCourses.some((c: any) => c.courseId === 1 || c.courseId === 15)).toBe(false);
    expect(lobby.zone2DiscoverCourses.some((c: any) => c.courseId === 28)).toBe(true);
    expect(lobby.zone2DiscoverCourses.some((c: any) => c.courseId === 23)).toBe(true);
  });

  test("V4.1 Hợp đồng Admin CMS Đối xứng 1–1 (8 điều khoản): CRUD Chương/Bài/Tự luận 3 bước tĩnh/Sổ tay, khóa admin_customized=1, Rút câu H-SCA & Cấp quyền Email 1 chạm", () => {
    const db = createTestV4Db();
    db.exec(`
      CREATE TABLE library_exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        exam_type TEXT NOT NULL DEFAULT 'Thi thử Tốt nghiệp THPT',
        grade TEXT NOT NULL DEFAULT '12'
      );
      CREATE TABLE solution_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        topic TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'thpt',
        question_id INTEGER
      );
      CREATE TABLE student_feedback_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        target_kind TEXT NOT NULL DEFAULT 'bank_question',
        target_id INTEGER NOT NULL DEFAULT 0,
        student_name TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'wrong_answer',
        message TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'new',
        created_at INTEGER NOT NULL DEFAULT 0
      );
    `);
    db.prepare(
      "INSERT INTO library_exams (id, title, exam_type, grade) VALUES (1, 'Đề thi thử H-SCA ĐHSP TP.HCM Đợt 1 - 2027', 'Thi thử TN THPT', '12')",
    ).run();
    db.prepare(
      "INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, status, audit_count) VALUES (501, '12', 'H-SCA Core', 'multiple_choice', 3, 'Câu H-SCA chuẩn ĐHSP: Tính $I = \\int_0^1 2x dx$.', '[\"1\",\"2\",\"3\",\"4\"]', 'A', 'Nguyên hàm $x^2|_0^1 = 1$.', 'hsca,dhsp,kt2', 'approved', 2)",
    ).run();
    db.prepare(
      "INSERT INTO solution_videos (id, title, topic, kind, question_id) VALUES (901, 'Chữa câu H-SCA ĐHSP #501', 'H-SCA Core', 'thpt', 501)",
    ).run();
    db.prepare(
      "INSERT INTO student_feedback_reports (id, target_kind, target_id, student_name, category, message, status, created_at) VALUES (77, 'bank_question', 501, 'HS Minh', 'typo', 'Góp ý từ luồng đề thi', 'new', 1700000000000)",
    ).run();

    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db);

    // Kiểm tra tự động tách đề H-SCA và video H-SCA khỏi Tốt nghiệp THPT
    const fixedExam: any = db.prepare("SELECT exam_type FROM library_exams WHERE id = 1").get();
    expect(fixedExam?.exam_type).toBe("ĐGNL chuyên biệt (H-SCA)");
    const fixedVid: any = db.prepare("SELECT kind FROM solution_videos WHERE id = 901").get();
    expect(fixedVid?.kind).toBe("hsca");

    // Tìm & Rút câu từ Ngân hàng theo bộ lọc riêng examTrack = 'hsca'
    const hscaBank = adminSearchBankQuestionsForV4Studio(db, { examTrack: "hsca" });
    expect(hscaBank.items.length).toBeGreaterThanOrEqual(1);
    const picked501 = hscaBank.items.find((x: any) => x.bankQuestionId === 501);
    expect(picked501).toBeTruthy();

    const hscaCourseId = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'hsca_2027'").get()?.course_id,
    );

    // Điều khoản 1: Thêm chương + Đổi thứ tự + Xóa chương nháp
    adminUpsertChapterV4(db, {
      courseId: hscaCourseId,
      chapterCode: "HSCA_CH_CUSTOM",
      position: 99,
      title: "Chặng Bổ Sung ĐHSP TP.HCM",
      summary: "Admin tự tạo 1-1",
      isElectiveChuyenDe: false,
      alwaysEnabledForGraduation: true,
    });
    adminReorderChapterV4(db, { courseId: hscaCourseId, chapterCode: "HSCA_CH_CUSTOM", direction: "up" });

    // Điều khoản 2, 3, 4, 5, 7: Sửa bài học kèm mốc phân cảnh, công thức, câu rút từ bank & Tự luận 3 bước custom_static -> đồng bộ 1-1 sang Phòng học thật
    const upserted = adminUpsertLessonV4Blueprint(db, {
      courseId: hscaCourseId,
      lessonCode: "HSCA_LES_ADMIN_1TO1",
      chapterCode: "HSCA_CH_CUSTOM",
      position: 1,
      title: "Bài H-SCA Admin Thiết Kế 1–1",
      isFreePreview: true,
      videoUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view",
      pdfOnePageUrl: "/lesson-pdfs/hsca-admin.pdf",
      sceneTimeline: [
        { scene: 1, label: "Mở đầu phương pháp", startSec: 0, endSec: 90, durationSec: 90 },
        { scene: 2, label: "Ví dụ thực chiến", startSec: 90, endSec: 240, durationSec: 150 },
      ],
      keyFormulasTex: ["I = \\int_a^b f(x)dx = F(b) - F(a)"],
      tier1SgkSummary: "Lý thuyết chuẩn H-SCA không dùng cột tích lũy.",
      dangList: [{ code: "D1", title: "Dạng 1: Tích phân cơ bản", focusNote: "Đổi biến nhanh (Mức 2-3)" }],
      mandatoryPack: [
        {
          code: "BANK_501",
          questionId: 501,
          questionType: "multiple_choice",
          promptTex: picked501!.promptTex,
          options: picked501!.options,
          answerTex: "A",
          explanationTex: "Lời giải đồng bộ từ Ngân hàng.",
        },
      ],
      scaffoldEssayTemplates: [
        {
          templateCode: "TPL_ADMIN_STATIC_1",
          title: "Bài tự luận 3 bước Admin tự biên soạn",
          dangLabel: "Dạng 1: Tích phân cơ bản",
          generatorKind: "custom_static",
          customPromptTex: "Tính tích phân $J = \\int_0^2 3x^2 dx$.",
          customSteps: [
            { stepIndex: 1, promptLabel: "Tìm nguyên hàm $F(x)$ của $3x^2$", placeholder: "Nhập F(x)", expectedAnswer: "x^3", acceptedAliases: ["x^3"], hintTex: "Nguyên hàm của $3x^2$ là $x^3$." },
            { stepIndex: 2, promptLabel: "Tính giá trị $F(2)$", placeholder: "Nhập F(2)", expectedAnswer: "8", acceptedAliases: ["8"], hintTex: "$2^3 = 8$." },
            { stepIndex: 3, promptLabel: "Kết luận $J = F(2) - F(0)$", placeholder: "Nhập J", expectedAnswer: "8", acceptedAliases: ["8"], hintTex: "$8 - 0 = 8$." },
          ],
          customSolutionTex: "$$J = x^3\\Big|_0^2 = 8 - 0 = 8.$$",
          deductionWarnings: ["Thiếu cận 0 và 2 trừ 0,25đ."],
        },
      ],
      publish: true,
    });
    expect(upserted.ok).toBe(true);

    // Chạy lại seed -> admin_customized = 1 phải khóa cứng, không bị ghi đè!
    ensureClassroomV4SchemaAndSeed(db, { force: true });
    const svc = createLessonStudyPlayerActions(db);
    const liveRoom: any = svc.getLessonStudyRoom({
      courseId: hscaCourseId,
      lessonId: upserted.lessonId,
      ownerPreview: true,
    });
    expect(liveRoom.lessonMeta.title).toBe("Bài H-SCA Admin Thiết Kế 1–1");
    expect(liveRoom.step1Lecture.sceneTimeline.length).toBe(2);
    expect(liveRoom.step1Lecture.onePageSheet.keyFormulasTex[0]).toContain("F(b) - F(a)");

    // Kiểm tra chấm Tự luận 3 bước custom_static
    const evalCustom = evaluateScaffoldEssayStepV4({
      templateCode: "TPL_ADMIN_STATIC_1",
      seed: 1,
      stepIndex: 2,
      studentInput: "8",
      db,
    });
    expect(evalCustom.passed).toBe(true);

    // Điều khoản 6 & 8: Xóa thẻ công thức nháp, Cấp quyền học viên bằng Email & Hộp thư gộp cả question_feedback
    adminUpsertFormulaCardV4(db, {
      topicCode: "CD_TEMP_TEST",
      topicNumber: 13,
      title: "Chủ đề tạm",
      formulasTex: [{ label: "CT1", tex: "a^2+b^2=c^2", note: "Pythagore" }],
    });
    adminDeleteFormulaCardV4(db, { topicCode: "CD_TEMP_TEST" });

    const granted = adminManageStudentEnrollmentV4(db, {
      action: "grant",
      courseId: hscaCourseId,
      email: "hocvienmoi@hghd.vn",
      studentName: "Học Viên Mới",
    });
    expect(granted.ok).toBe(true);

    const unifiedInbox = adminGetRosterAndErrorInboxV4(db, { courseId: hscaCourseId });
    expect(unifiedInbox.roster.some((r: any) => r.studentEmail === "hocvienmoi@hghd.vn")).toBe(true);
    expect(unifiedInbox.reports.some((e: any) => String(e.sourceTable || "") === "feedback" || Number(e.questionId) === 501)).toBe(true);

    // Dọn thử bài & chương tạm
    adminReorderLessonV4Blueprint(db, { courseId: hscaCourseId, lessonCode: "HSCA_LES_ADMIN_1TO1", direction: "down" });
    adminDeleteLessonV4Blueprint(db, { courseId: hscaCourseId, lessonCode: "HSCA_LES_ADMIN_1TO1" });
    adminDeleteChapterV4(db, { courseId: hscaCourseId, chapterCode: "HSCA_CH_CUSTOM" });
  });

  test("V4.1.1 Live Audit Hotfix: V-ACT đủ 3/3 chuyên đề, tự dọn bài mẫu V4.0 mồ côi trong bảng lessons, nạp đủ câu hỏi Bước 2 & Bước 3 cho mọi gói Luyện thi + Học thử Bài 1 & nén payload < 120 KB", () => {
    const db = createTestV4Db();
    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db);

    const vactId = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'vact_2027'").get()?.course_id,
    );
    const vactBpCount = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(vactId)?.cnt ?? 0,
    );
    expect(vactBpCount).toBe(6);

    // Giả lập 2 dòng bài mẫu V4.0 cũ mồ côi còn sót trong bảng `lessons` của khóa Toán 11
    const g11Id = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_11_kntt'").get()?.course_id,
    );
    db.prepare("INSERT INTO lessons (course_id, title, position) VALUES (?, 'Bài mẫu V4.0 cũ mồ côi #1', 1)").run(g11Id);
    db.prepare("INSERT INTO lessons (course_id, title, position) VALUES (?, 'Bài mẫu V4.0 cũ mồ côi #2', 2)").run(g11Id);
    ensureClassroomV4SchemaAndSeed(db, { force: true });

    const g11LessonsCnt = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM lessons WHERE course_id = ?").get(g11Id)?.cnt ?? 0,
    );
    expect(g11LessonsCnt).toBe(54);

    // Kiểm tra Bước 2 & Bước 3 có đủ câu hỏi trên khóa TN THPT, H-SCA, V-ACT, Digital SAT và Toán 10 Bài 1 + Học thử Bài 1 chấm bài trực tiếp được
    const svc = createLessonStudyPlayerActions(db);
    for (const key of ["toan_10_kntt", "tn_thpt_2027", "vact_2027", "hsca_2027", "digital_sat_800"]) {
      const cid = Number(
        db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = ?").get(key)?.course_id,
      );
      const room: any = svc.getLessonStudyRoom({
        courseId: cid,
        freeTrialFirstLesson: true,
      });
      expect(room.locked).toBe(false);
      expect(room.step2QuickCheck.total).toBeGreaterThanOrEqual(1);
      expect(room.step3Exercises.totalCount).toBeGreaterThanOrEqual(4);
      expect(JSON.stringify(room).length).toBeLessThan(120_000);

      // Học sinh chưa mua khóa vẫn nộp thử câu đầu tiên ở Bài 1 Học thử thành công!
      const firstEx = room.step3Exercises.items[0];
      const attemptRes: any = svc.submitLessonExerciseAttempt({
        courseId: cid,
        lessonId: room.lessonMeta.lessonId,
        questionId: firstEx.questionId,
        sourceKind: firstEx.sourceKind,
        actionKind: "submit",
        answer: { choiceIndex: 0 },
      });
      expect(typeof attemptRes.correct).toBe("boolean");
    }
  });

  test("V4.2 Focus Mode Video HTTP-206 + Zero Raw TeX + Zero Duplication + Strict Grade Personalization (10/11/12)", () => {
    const { readFileSync } = require("fs");
    const { join } = require("path");
    const db = createTestV4Db();
    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db);

    // 1) Quét 100% 8 generator Tự luận 3 bước: 0 rò TeX trần ngoài $...$, 0 dấu chấm mồ côi đầu câu, 0 ký tự _ ^ \ $ trong placeholder
    const stripBalancedMath = (s: string) =>
      String(s ?? "")
        .replace(/\$\$[\s\S]*?\$\$/g, " ")
        .replace(/\$[^$\n]+\$/g, " ");

    const tplCodes = [
      "TPL_G12_CUBIC_EXTREMA",
      "TPL_G12_GROUPED_IQR",
      "TPL_TN27_DIJKSTRA",
      "TPL_TN27_BAYES",
      "TPL_TN27_OXYZ_DIST",
      "TPL_G10_LINEAR_OPT",
      "TPL_SAT_DESMOS_VERTEX",
    ];
    for (const code of tplCodes) {
      const twin = generateDynamicScaffoldEssayBySeedV4(code, 2, undefined, db);
      expect(twin.promptTex.trim().startsWith(".")).toBe(false);
      for (const field of [twin.promptTex, twin.fullModelSolutionTex, ...twin.steps.flatMap((s) => [s.promptLabel, s.hintTex])]) {
        const outside = stripBalancedMath(field);
        expect(outside).not.toMatch(/[A-Za-z0-9]_[A-Za-z0-9{]/);
        expect(outside).not.toMatch(/[A-Za-z0-9]\^[0-9{]/);
      }
      for (const st of twin.steps) {
        expect(st.placeholder).not.toMatch(/[_^$\\]/);
      }
    }

    // 2) Phòng học Focus Mode: không trả link /lesson-videos/... 404 chết; tự động ký stream HTTP-206 từ solution_videos (kể cả video_blob_key V3.0 có video_url = NULL) cho cả Bước 1 & Bước 3
    db.exec(`
      CREATE TABLE IF NOT EXISTS solution_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        kind TEXT DEFAULT 'solution',
        track TEXT DEFAULT 'Lớp 12',
        visibility TEXT DEFAULT 'public',
        video_url TEXT,
        video_blob_key TEXT,
        bank_lesson_id INTEGER,
        bank_question_id INTEGER
      );
      CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id INTEGER,
        prompt_tex TEXT
      );
    `);

    const g12Id = Number(db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_12_kntt'").get()?.course_id);
    const hscaId = Number(db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'hsca_2027'").get()?.course_id);
    const twId = Number(db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tripwire_39k'").get()?.course_id);

    // Giả lập đường dẫn tĩnh /lesson-videos/... không tồn tại trên đĩa + bài mẫu showroom cũ position=1 có gắn câu hỏi
    db.prepare("UPDATE lessons SET video_url = '/lesson-videos/12/non_existent_404_placeholder.mp4' WHERE course_id = ?").run(g12Id);
    const dummyShowroomInfo = db
      .prepare("INSERT INTO lessons (course_id, title, position, video_url) VALUES (?, 'Dummy Showroom Preview Row', 1, '')")
      .run(hscaId);
    db.prepare("INSERT INTO questions (lesson_id, prompt_tex) VALUES (?, 'Sample Q')").run(Number(dummyShowroomInfo.lastInsertRowid));
    ensureClassroomV4SchemaAndSeed(db, { force: true });

    const anyG12Bq: any = db.prepare("SELECT id, lesson FROM bank_questions WHERE grade = 'Lớp 12' LIMIT 1").get();
    const bqId = Number(anyG12Bq?.id ?? 1);
    db.prepare(
      "INSERT INTO solution_videos (title, kind, track, visibility, video_url, video_blob_key, bank_question_id) VALUES (?, 'solution', 'H-SCA', 'public', NULL, 'videos/l234_v30/HGHD_V30_L2_Q28086.mp4', ?)",
    ).run("Video V3.0 chữa mẫu thực chiến", bqId);

    const svc = createLessonStudyPlayerActions(db);
    const g12Room: any = svc.getLessonStudyRoom({ courseId: g12Id, freeTrialFirstLesson: true });
    expect(g12Room.step1Lecture.videoUrl).not.toContain("/lesson-videos/");
    expect(g12Room.step1Lecture.videoUrl).toMatch(/^\/(?:media\/videos\/|api\/media\/solution-stream\/)/);

    // H-SCA Bài 1 phải vào đúng blueprint V4 (không bị Dummy Showroom Preview Row chiếm Bài 1) và có video stream ký hợp lệ
    const hscaRoom: any = svc.getLessonStudyRoom({ courseId: hscaId, freeTrialFirstLesson: true });
    expect(hscaRoom.lessonMeta.title).not.toBe("Dummy Showroom Preview Row");
    expect(hscaRoom.step1Lecture.videoUrl).toMatch(/^\/(?:media\/videos\/|api\/media\/solution-stream\/|api\/media\/drive-mp4\/)/);

    // 3) Định tuyến Vé 7 ngày (#21) không bao giờ rơi vào lớp nháp 0đ nội bộ
    db.prepare("INSERT INTO courses (title, grade, description, price_vnd, status, published, product_kind) VALUES ('TOÁN 12 NỘI BỘ 0Đ', 'Lớp 12', '', 0, 'published', 1, 'course_2tier')").run();
    const resolvedG10 = resolveEffectiveStudyCourseIdV4(db, twId, null, "10");
    const g10Id = Number(db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_10_kntt'").get()?.course_id);
    expect(resolvedG10.effectiveCourseId).toBe(g10Id);
    const resolvedG12 = resolveEffectiveStudyCourseIdV4(db, twId, null, "Lớp 12");
    expect(resolvedG12.effectiveCourseId).toBe(g12Id);

    // 4) Cá nhân hóa Sảnh Trên lớp: Học sinh Lớp 10 chỉ thấy khóa Lớp 10, Lớp 11 chỉ thấy Lớp 11 (+ SAT), Lớp 12 chỉ thấy Lớp 12, không bao giờ hiện nhãn "Lớp 10–11–12"
    const lobby10 = getClassroomTwoZoneLobbyV4(db, { enrolledCourseIds: [], studentGrade: "10" });
    expect(lobby10.personalizedGrade).toBe("10");
    expect(lobby10.zone2DiscoverCourses.length).toBeGreaterThanOrEqual(2);
    for (const c of lobby10.zone2DiscoverCourses) {
      expect(c.eligibleGrades).toContain("10");
      expect(c.grade).not.toContain("10–11–12");
      expect(c.canonicalKey).not.toBe("toan_11_kntt");
      expect(c.canonicalKey).not.toBe("toan_12_kntt");
      expect(c.canonicalKey).not.toBe("digital_sat_800");
    }

    const lobby11 = getClassroomTwoZoneLobbyV4(db, { enrolledCourseIds: [], studentGrade: "Lớp 11" });
    expect(lobby11.personalizedGrade).toBe("11");
    for (const c of lobby11.zone2DiscoverCourses) {
      expect(c.eligibleGrades).toContain("11");
      expect(c.grade).not.toContain("10–11–12");
      expect(c.grade).not.toMatch(/Lớp 11\s*&\s*Lớp 12/);
      expect(c.canonicalKey).not.toBe("toan_10_kntt");
      expect(c.canonicalKey).not.toBe("toan_12_kntt");
      expect(c.canonicalKey).not.toBe("hsca_2027");
    }

    const lobby12Hsca = getClassroomTwoZoneLobbyV4(db, {
      enrolledCourseIds: [],
      studentGrade: "12",
      targetExamHint: "hsca",
    });
    expect(lobby12Hsca.personalizedGrade).toBe("12");
    expect(lobby12Hsca.zone2DiscoverCourses[0].canonicalKey).toBe("hsca_2027");
    for (const c of lobby12Hsca.zone2DiscoverCourses) {
      expect(c.eligibleGrades).toContain("12");
      expect(c.canonicalKey).not.toBe("toan_10_kntt");
      expect(c.canonicalKey).not.toBe("toan_11_kntt");
    }

    // 5) Kiểm tra tĩnh cấu trúc UI V4.2 (Web + Mobile): Video-First 0px scroll, Menu Hai Gạch (=), 0 nhân đôi danh sách khóa & 0 nhân đôi Focus Mode
    const webRoot = join(__dirname, "../..");
    const mobRoot = join(webRoot, "../hoc-toan-mobile");
    const appSrc = readFileSync(join(webRoot, "client/src/App.tsx"), "utf8");
    const lspSrc = readFileSync(join(webRoot, "client/src/LessonStudyPlayer.tsx"), "utf8");
    const threeTabsSrc = readFileSync(join(webRoot, "client/src/StudentThreeTabs.tsx"), "utf8");
    const mobLspSrc = readFileSync(join(mobRoot, "src/components/LessonStudyPlayerMobile.tsx"), "utf8");
    const mobCoursesSrc = readFileSync(join(mobRoot, "src/app/(app)/(tabs)/courses.tsx"), "utf8");

    expect(appSrc).toContain("initialOpenMode={embeddedCourse.mode}");
    expect(lspSrc).toContain("<FocusControlDrawerV4");
    expect(lspSrc).toContain('className="lsp-compact-stepper"');
    expect(threeTabsSrc).not.toContain("🎬 Phòng học &amp; chuyên đề đã mở");
    expect(mobCoursesSrc).not.toContain("📚 Phòng học &amp; chuyên đề đã mở");
    expect(mobLspSrc).toContain("selectedRelatedVideoUrl");
  });

  test("V4.3 Full Contract: Toán 12 & 4 gói thi 100% Trắc nghiệm (0% Tự luận), Toán 10/11 bật Tự luận + nút Admin 1 chạm, 6 V-ACT + 5 H-SCA + 5 SAT (20 đề + lọc video SAT > 0), & sửa dứt điểm đua lệnh VietQR", async () => {
    const db = createTestV4Db();
    db.exec(`
      CREATE TABLE IF NOT EXISTS library_exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        exam_type TEXT NOT NULL DEFAULT 'Digital SAT Math',
        grade TEXT NOT NULL DEFAULT '12',
        pair_key TEXT,
        variant TEXT
      );
      CREATE TABLE IF NOT EXISTS course_exam_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        slot_number INTEGER NOT NULL,
        variant_role TEXT NOT NULL DEFAULT 'original',
        title_override TEXT NOT NULL DEFAULT '',
        generated_exam_id INTEGER,
        library_exam_id INTEGER,
        share_link_id INTEGER,
        duration_minutes INTEGER NOT NULL DEFAULT 90,
        exam_flavor TEXT NOT NULL DEFAULT 'tn_thpt',
        is_free_preview INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0,
        UNIQUE(course_id, slot_number, variant_role)
      );
      CREATE TABLE IF NOT EXISTS solution_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        topic TEXT NOT NULL DEFAULT '',
        track TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'solution',
        visibility TEXT NOT NULL DEFAULT 'public',
        video_url TEXT,
        video_blob_key TEXT,
        question_id INTEGER,
        bank_question_id INTEGER
      );
    `);

    // Giả lập 10 cặp đề gốc + đề tương tự Digital SAT (20 đề) & video SAT từng bị gán kind='solution'
    for (let p = 1; p <= 10; p++) {
      db.prepare(
        "INSERT INTO library_exams (title, exam_type, grade, pair_key, variant) VALUES (?, 'Digital SAT Math', '12', ?, 'original')",
      ).run(`Digital SAT Math Practice Test #${p} (Original)`, `SAT_PAIR_${p}`);
      db.prepare(
        "INSERT INTO library_exams (title, exam_type, grade, pair_key, variant) VALUES (?, 'Digital SAT Math', '12', ?, 'twin')",
      ).run(`Digital SAT Math Practice Test #${p}B (Twin)`, `SAT_PAIR_${p}`);
    }
    db.prepare(
      "INSERT INTO solution_videos (id, title, topic, track, kind, video_blob_key) VALUES (1901, '[SAT Math 800] Desmos Regression & Vertex Mastery', 'Algebra & Advanced Math', 'Digital SAT', 'solution', 'videos/l234_v30/SAT_DESMOS_01.mp4')",
    ).run();

    ensureLessonStudyPlayerSchema(db);
    ensureClassroomV4SchemaAndSeed(db, { force: true });

    const getCourseId = (key: string) =>
      Number(db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = ?").get(key)?.course_id ?? 0);

    const g10Id = getCourseId("toan_10_kntt");
    const g11Id = getCourseId("toan_11_kntt");
    const g12Id = getCourseId("toan_12_kntt");
    const tnId = getCourseId("tn_thpt_2027");
    const vactId = getCourseId("vact_2027");
    const hscaId = getCourseId("hsca_2027");
    const satId = getCourseId("digital_sat_800");

    // 1) Kiểm tra phân hóa Tự luận vs 100% Trắc nghiệm theo đúng thực tế trường THPT
    const svc = createLessonStudyPlayerActions(db);
    for (const objectiveCid of [g12Id, tnId, vactId, hscaId, satId]) {
      const payload = getCourseV4StudyPayload(db, { courseId: objectiveCid });
      expect(payload.enableEssayMode).toBe(false);
      expect(payload.activeEssayTwins.length).toBe(0);

      const room: any = svc.getLessonStudyRoom({ courseId: objectiveCid, ownerPreview: true });
      expect(room.v4.enableEssayMode).toBe(false);
      expect(room.v4.activeEssayTwins.length).toBe(0);
      expect(room.step3Exercises.items.every((it: any) => it.questionType !== "essay")).toBe(true);
    }

    for (const essayCid of [g10Id, g11Id]) {
      const payload = getCourseV4StudyPayload(db, { courseId: essayCid });
      expect(payload.enableEssayMode).toBe(true);
    }

    // 2) Kiểm tra 4 Trạm Kiểm tra Định kỳ 90 phút (Giữa HK1, Cuối HK1, Giữa HK2, Cuối HK2)
    for (const sgkCid of [g10Id, g11Id, g12Id]) {
      const stations = db
        .prepare("SELECT station_code, title FROM course_v4_pacing_stations WHERE course_id = ? AND station_kind IN ('midterm', 'final') ORDER BY week_number ASC, session_index ASC")
        .all(sgkCid);
      expect(stations.length).toBe(4);
    }

    // 3) Kiểm tra Admin bật/tắt Tự luận 1 chạm và bảo toàn qua seed force
    adminSetCourseEssayModeV4(db, { courseId: g12Id, enableEssayMode: true });
    ensureClassroomV4SchemaAndSeed(db, { force: true });
    expect(getCourseV4StudyPayload(db, { courseId: g12Id }).enableEssayMode).toBe(true);
    adminSetCourseEssayModeV4(db, { courseId: g12Id, enableEssayMode: false });
    expect(getCourseV4StudyPayload(db, { courseId: g12Id }).enableEssayMode).toBe(false);

    // 4) Kiểm tra đủ 16 Chuyên đề Luyện thi mới (6 V-ACT + 5 H-SCA máy tính + 5 Digital SAT Desmos), 20/20 đề SAT & video SAT kind='sat'
    const vactPayload = getCourseV4StudyPayload(db, { courseId: vactId });
    const hscaPayload = getCourseV4StudyPayload(db, { courseId: hscaId });
    const satPayload = getCourseV4StudyPayload(db, { courseId: satId });
    expect(vactPayload.blueprints.length).toBe(6);
    expect(hscaPayload.blueprints.length).toBe(5);
    expect(satPayload.blueprints.length).toBe(5);
    expect(JSON.stringify(hscaPayload)).not.toContain("Tự luận barem ĐHSP");

    const seenDriveIds = new Set<string>();
    for (const bp of [...vactPayload.blueprints, ...hscaPayload.blueprints, ...satPayload.blueprints]) {
      expect(bp.sceneTimeline.length).toBe(4);
      expect(bp.keyFormulasTex.length).toBeGreaterThanOrEqual(2);
      const dm = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{25,})\/view$/.exec(bp.videoUrl);
      expect(dm).not.toBeNull();
      seenDriveIds.add(dm![1]!);
      expect(bp.sceneTimeline[0]!.startSec).toBe(0);
      expect(bp.sceneTimeline[3]!.endSec).toBeGreaterThan(200);
      const lessonRow = db.prepare("SELECT video_url FROM lessons WHERE id = ?").get(bp.lessonId) as any;
      expect(lessonRow?.video_url).toBe(`/api/media/drive-mp4/${dm![1]!}`);
    }
    expect(seenDriveIds.size).toBe(16);

    const satVidKind = db.prepare("SELECT kind FROM solution_videos WHERE id = 1901").get() as any;
    expect(satVidKind?.kind).toBe("sat");
    const satSlotsCnt = Number(
      db.prepare("SELECT COUNT(*) AS cnt FROM course_exam_items WHERE course_id = ?").get(satId)?.cnt ?? 0,
    );
    expect(satSlotsCnt).toBe(20);

    const { normalizeSolutionVideoKindInternal } = await import("./videoCatalogService");
    expect(normalizeSolutionVideoKindInternal("solution", "Digital SAT", null, 1, "Digital SAT Math Module 2")).toBe("sat");
    expect(normalizeSolutionVideoKindInternal("solution", "Lớp 12", null, 2, "[SAT Math 800] Bluebook SPR")).toBe("sat");

    // 5) Kiểm tra tĩnh 5 bản vá VietQR & đồng bộ Mobile Store-Safe
    const webRoot = resolve(import.meta.dir, "../..");
    const mobRoot = resolve(webRoot, "../hoc-toan-mobile");
    const checkoutSrc = readFileSync(resolve(webRoot, "client/src/CheckoutSepayV34.tsx"), "utf8");
    const appSrc = readFileSync(resolve(webRoot, "client/src/App.tsx"), "utf8");
    const adminPanelsSrc = readFileSync(resolve(webRoot, "client/src/AdminClassroomV4Panels.tsx"), "utf8");
    const mobLspSrc = readFileSync(resolve(mobRoot, "src/components/LessonStudyPlayerMobile.tsx"), "utf8");
    const mobStoreFlag = readFileSync(resolve(mobRoot, "src/lib/api.ts"), "utf8");

    expect(checkoutSrc).toContain("InlineClassroomVietQrPanelV43");
    expect(checkoutSrc).toContain("invalidateAllEnrollmentAndClassroomQueriesV43");
    expect(appSrc).toContain("<InlineClassroomVietQrPanelV43");
    expect(adminPanelsSrc).toContain("v4-toggle-essay-mode");
    expect(mobLspSrc).toContain("essayModeEnabled");
    expect(mobStoreFlag).toContain("MOBILE_HIDE_COMMERCE = true");
  });

  test("V4.3.2 Mobile & Tab 4 Regression: x-hghd-client qua cổng CSRF, tự đồng bộ gói 39k theo email/đơn hàng lên Vùng 1 & chặn tuyệt đối rò video CK1 Toán 11 sang bài khác", () => {
    // 1) APK Galaxy Tab 4 gửi x-hghd-client (chưa có x-request-id) vẫn qua cổng CSRF 200 OK
    const fakeReq = new Request("https://hocgihocdi.online/actions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hghd-client": "mobile-android-v4",
      },
      body: JSON.stringify({ action: "getClassroomLobbyV4", args: {} }),
    });
    const csrfRes = checkStructuralCsrfK1({
      req: fakeReq,
      url: new URL("https://hocgihocdi.online/actions"),
      ip: "127.0.0.1",
      sqlite: null,
    });
    expect(csrfRes.ok).toBe(true);

    // 2) Học sinh mua gói 39k qua email trên Web (lưu trong orders/tripwire_credits) -> mở thẻ Trên lớp trên Tab 4 phải thấy ngay trong zone1ActiveCourses
    const db = createTestV4Db();
    ensureClassroomV4SchemaAndSeed(db);
    db.exec(`
      CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        email TEXT,
        grade TEXT DEFAULT '12'
      );
      CREATE TABLE IF NOT EXISTS course_enrollments (
        student_id INTEGER NOT NULL,
        course_id INTEGER NOT NULL,
        UNIQUE(student_id, course_id)
      );
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        learner_email TEXT,
        status TEXT NOT NULL DEFAULT 'paid'
      );
    `);
    const twId = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tripwire_39k'").get()?.course_id,
    );
    const stuInfo = db
      .prepare("INSERT INTO students (name, email, grade) VALUES ('HS Tab 4', 'tab4buyer@gmail.com', '12')")
      .run();
    const stuId = Number(stuInfo.lastInsertRowid);
    db.prepare("INSERT INTO orders (course_id, learner_email, status) VALUES (?, '  TAB4BUYER@gmail.com ', 'paid')").run(
      twId,
    );

    const lobbyAfter39k = getClassroomTwoZoneLobbyV4(db, { studentId: stuId, enrolledCourseIds: [] });
    expect(lobbyAfter39k.zone1ActiveCourses.some((c: any) => Number(c.courseId) === twId)).toBe(true);

    // 3) Dù trong solution_videos có video mới nhất là 'CK1 Toán 11 THPT Tây Ninh', Phòng Focus Mode Toán 12 / V-ACT tuyệt đối KHÔNG BAO GIỜ lấy nhầm video đó!
    db.exec(`
      CREATE TABLE IF NOT EXISTS solution_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        kind TEXT DEFAULT 'solution',
        track TEXT DEFAULT '',
        visibility TEXT DEFAULT 'public',
        video_url TEXT,
        video_blob_key TEXT,
        bank_lesson_id INTEGER,
        bank_question_id INTEGER
      );
    `);
    db.prepare(
      "INSERT INTO solution_videos (title, kind, track, visibility, video_url, video_blob_key) VALUES ('CK1 Toán 11 THPT Tây Ninh - Đề số 1', 'solution', 'Toán 11', 'public', NULL, 'videos/ck1_t11_tayninh.mp4')",
    ).run();

    const g12Id = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'toan_12_kntt'").get()?.course_id,
    );
    const vactId = Number(
      db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'vact_2027'").get()?.course_id,
    );
    const svc = createLessonStudyPlayerActions(db);
    const g12Room: any = svc.getLessonStudyRoom({ courseId: g12Id, freeTrialFirstLesson: true });
    const vactRoom: any = svc.getLessonStudyRoom({ courseId: vactId, freeTrialFirstLesson: true });

    const g12Titles = (g12Room.step1Lecture.relatedVideos ?? []).map((v: any) => String(v.title));
    const vactTitles = (vactRoom.step1Lecture.relatedVideos ?? []).map((v: any) => String(v.title));
    expect(g12Titles.some((t: string) => t.includes("CK1 Toán 11"))).toBe(false);
    expect(vactTitles.some((t: string) => t.includes("CK1 Toán 11"))).toBe(false);
    expect(vactRoom.step1Lecture.videoUrl).toContain("1LFZkhoWinsvhkfYm6YcqyVS7X2Aw0Hqw");
  });
});
