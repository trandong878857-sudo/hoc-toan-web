import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  adminGetCourseV4StudioTree,
  adminGetRosterAndErrorInboxV4,
  adminResolveQuestionErrorReportV4,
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

    const cd9a = tnPayload.blueprints.find((b) => b.lessonCode === "TN27_CD9A_XAC_SUAT_BAYES_Q194");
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
});
