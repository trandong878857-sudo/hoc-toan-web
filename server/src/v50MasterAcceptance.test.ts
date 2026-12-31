import ts from "typescript";
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
  adminGetCourseV4StudioTree,
  adminGetRosterAndErrorInboxV4,
  ensureClassroomV4SchemaAndSeed,
  getClassroomTwoZoneLobbyV4,
  getCourseV4StudyPayload,
} from "./classroomV4Service";
import {
  adminBulkBindCourseVideosV5,
  adminListUndoSnapshotsV5,
  adminRestoreUndoSnapshotV5,
  adminSearchVideoCatalogV5,
  ensureClassroomV5Schema,
  getCourseAdaptiveDashboardV5,
  getOrStartCourseDiagnosticV5,
  getTop3AdaptiveTodayTasksV5,
  getUnifiedMistakeNotebookV5,
  markMistakeResolvedV5,
  pauseCourseEntitlementV5,
  recordTopicLearningEscalationV5,
  resumeCourseEntitlementV5,
  saveCourseDiagnosticDraftV5,
  submitCourseDiagnosticV5,
} from "./courseDiagnosticV5Service";
import {
  createLessonStudyPlayerActions,
  ensureLessonStudyPlayerSchema,
} from "./lessonStudyPlayerService";
import { FROZEN_METRICS_V103, PHASE2_GATED_ACTIONS_11 } from "./policy/phase2IsolationV103";

function createV5AcceptanceDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      list_price_vnd INTEGER NOT NULL DEFAULT 0,
      duo_price_vnd INTEGER NOT NULL DEFAULT 0,
      advanced_price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      published INTEGER NOT NULL DEFAULT 1,
      product_kind TEXT NOT NULL DEFAULT 'course_2tier',
      target_segment TEXT NOT NULL DEFAULT '',
      storefront_shelf TEXT NOT NULL DEFAULT 'main',
      storefront_order INTEGER NOT NULL DEFAULT 1,
      badge_text TEXT NOT NULL DEFAULT '',
      audience_text TEXT NOT NULL DEFAULT '',
      tripwire_credit_eligible INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      summary TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 45,
      video_url TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      lesson TEXT NOT NULL DEFAULT '',
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT 'A',
      explanation_tex TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      owner_id INTEGER NOT NULL DEFAULT 0,
      audit_count INTEGER NOT NULL DEFAULT 2,
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      grade TEXT NOT NULL DEFAULT '12',
      access_code TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      session_epoch INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      granted_tier TEXT NOT NULL DEFAULT 'advanced',
      enrolled_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE student_entitlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      entitlement_key TEXT NOT NULL DEFAULT 'direct_order',
      expires_at_ms INTEGER NOT NULL DEFAULT 0
    );
  `);

  ensureLessonStudyPlayerSchema(db as any);
  ensureClassroomV4SchemaAndSeed(db as any);
  ensureClassroomV5Schema(db as any);
  return db;
}

describe("Học Gì Học Đi V5.0 — Master End-to-End Acceptance Suite (5 Hạng Mục Nghiệm Thu)", () => {
  test("Hạng mục 1: Trọn bộ 20 Video Lý thuyết Chưng cất 1080p cho 9 Chủ đề TN THPT (0 trùng Thống kê ở CĐ5, 0 cf, 0 Sigma, sceneTimeline riêng từng phần)", () => {
    const db = createV5AcceptanceDb();
    const tnMeta: any = db
      .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
      .get();
    expect(Number(tnMeta?.course_id)).toBeGreaterThan(0);
    const tnCourseId = Number(tnMeta.course_id);

    const payload = getCourseV4StudyPayload(db as any, {
      courseId: tnCourseId,
      studentKey: "owner_preview",
    });

    expect(payload.blueprints.length).toBe(9);

    let totalPartVideos = 0;
    const seenDriveIds = new Set<string>();

    for (const bp of payload.blueprints) {
      const parts = (bp as any).partVideos ?? [];
      expect(parts.length).toBeGreaterThanOrEqual(1);
      expect(parts.length).toBeLessThanOrEqual(3);
      totalPartVideos += parts.length;

      for (const pv of parts) {
        expect(pv.videoUrl).toMatch(/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{20,}/);
        const m = /\/file\/d\/([A-Za-z0-9_-]+)/.exec(pv.videoUrl);
        expect(Boolean(m?.[1])).toBe(true);
        seenDriveIds.add(m![1]!);
        expect(pv.durationSec).toBeGreaterThan(150);
        expect(Array.isArray(pv.sceneTimeline)).toBe(true);
        expect(pv.sceneTimeline.length).toBe(4);
      }

      // Tuyệt đối không còn dính khối Thống kê ghép nhóm bị trùng bên trong Chủ đề 5 Tích phân!
      if (bp.lessonCode.includes("TICHPHAN")) {
        const blob = JSON.stringify(bp.dangList) + " " + bp.tier1SgkSummary;
        expect(blob).not.toMatch(/TN_CD4_D1|tứ phân vị ghép nhóm/i);
      }

      // Cổng kiểm duyệt chuẩn KNTT: 0 cột cf tích lũy, 0 Sigma
      const fullBpBlob = JSON.stringify(bp);
      expect(fullBpBlob).not.toMatch(/tần\s*số\s*tích\s*lũy|\\sum\b|∑|Σ/i);
    }

    expect(totalPartVideos).toBe(20);
    expect(seenDriveIds.size).toBe(20);

    // Kiểm tra LessonStudyPlayer trả đủ 3 video phần cho Chủ đề 1 (KSHS) dưới dạng /api/media/drive-mp4/<id>
    db.prepare(
      "INSERT INTO students (id, name, email, grade, access_code) VALUES (101, 'Nguyễn Minh Khôi', 'khoi2k9@example.com', '12', 'HSKHOI101')",
    ).run();
    db.prepare(
      "INSERT INTO course_enrollments (student_id, course_id, granted_tier, created_at) VALUES (101, ?, 'advanced', ?)",
    ).run(tnCourseId, Date.now());

    const playerSvc = createLessonStudyPlayerActions(db as any);
    const room = playerSvc.getLessonStudyRoom({
      courseId: tnCourseId,
      lessonId: payload.blueprints[0]!.lessonId,
      resolvedStudentId: 101,
    });

    expect((room.step1Lecture as any).partVideos.length).toBe(3);
    expect((room.step1Lecture as any).partVideos[0].videoUrl).toStartWith("/api/media/drive-mp4/");
    expect((room.step1Lecture as any).partVideos[1].sceneTimeline.length).toBe(4);
    expect((room as any).v5Adaptive.needsDiagnosticGate).toBe(true);
  });

  test("Hạng mục 2: Bài Test Chẩn Đoán Đầu Khóa bao phủ 100% chủ đề, tự lưu nháp, đồng bộ Email Mini-Test 6 câu, phân tầng Đỏ/Vàng/Xanh & leo bậc trực tiếp", () => {
    const db = createV5AcceptanceDb();
    const tnCourseId = Number(
      (db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027'").get() as any)
        .course_id,
    );

    db.prepare(
      "INSERT INTO students (id, name, email, grade, access_code) VALUES (201, 'Trần Bảo Ngọc', 'ngoc2k9@example.com', '12', 'HSNGOC201')",
    ).run();
    db.prepare(
      "INSERT INTO course_enrollments (student_id, course_id, granted_tier, created_at) VALUES (201, ?, 'advanced', ?)",
    ).run(tnCourseId, Date.now());

    // 1. Mở Bài Test Chẩn Đoán Đầu Khóa bản Đầy đủ -> phủ kín 9/9 chủ đề, cắt sạch _answerTex
    const started = getOrStartCourseDiagnosticV5(db, {
      courseId: tnCourseId,
      studentId: 201,
      email: "ngoc2k9@example.com",
      mode: "full",
    });
    expect(started.questions.length).toBeGreaterThanOrEqual(9);
    expect(started.questions.length).toBeLessThanOrEqual(18);
    const coveredTopicCodes = new Set(started.questions.map((q: any) => q.lessonCode));
    expect(coveredTopicCodes.size).toBe(9);
    expect(started.questions.every((q: any) => q._answerTex === undefined)).toBe(true);

    // 2. Lưu nháp giữa chừng & tải lại không mất bài
    saveCourseDiagnosticDraftV5(db, {
      attemptId: started.attemptId,
      draftAnswers: { [started.questions[0]!.uid]: "A" },
    });
    const resumed = getOrStartCourseDiagnosticV5(db, {
      courseId: tnCourseId,
      studentId: 201,
      mode: "full",
    });
    expect(resumed.attemptId).toBe(started.attemptId);
    expect(resumed.draftAnswers[started.questions[0]!.uid]).toBe("A");

    // 3. Nộp bài có câu đúng & câu sai để kiểm tra phân loại Đỏ / Vàng / Xanh + tự ghi Sổ Phục Thù Lỗi Sai
    const rawAttempt: any = db
      .prepare("SELECT questions_json FROM classroom_v5_diagnostic_attempts WHERE id = ?")
      .get(started.attemptId);
    const internalQs: any[] = JSON.parse(rawAttempt.questions_json);
    const mixedAnswers: Record<string, any> = {};
    internalQs.forEach((iq, idx) => {
      // Làm đúng nửa sau, làm sai 3 câu đầu để tạo cả chủ đề Đỏ lẫn Xanh!
      if (idx < 3) {
        mixedAnswers[iq.uid] = iq.questionType === "short_answer" ? "-9999" : iq.questionType === "true_false" ? [false, false, false, false] : "D";
      } else {
        if (iq.questionType === "multiple_choice") mixedAnswers[iq.uid] = iq._answerTex || "A";
        else if (iq.questionType === "short_answer") mixedAnswers[iq.uid] = iq._answerTex || "0";
        else mixedAnswers[iq.uid] = [true, true, false, true];
      }
    });

    const submitted = submitCourseDiagnosticV5(db, {
      attemptId: started.attemptId,
      answers: mixedAnswers,
      studentId: 201,
      email: "ngoc2k9@example.com",
    });
    expect(submitted.baselineScore10).toBeGreaterThan(0);
    expect(submitted.baselineScore10).toBeLessThan(10);
    expect(submitted.topicBreakdown.length).toBe(9);
    expect(submitted.redCount + submitted.amberCount + submitted.greenCount).toBe(9);
    expect(submitted.recommendedNextTopic).toBeTruthy();

    // Kiểm tra Sổ Phục Thù Lỗi Sai tự động bắt các câu sai từ Test Đầu Khóa
    const mistakesBefore = getUnifiedMistakeNotebookV5(db, { studentId: 201 });
    expect(mistakesBefore.mistakes.length).toBeGreaterThan(0);

    // Đánh dấu đã hiểu & phục thù xong 1 lỗi
    const firstMistakeId = mistakesBefore.mistakes[0]!.id;
    markMistakeResolvedV5(db, { studentId: 201, mistakeId: firstMistakeId });
    const mistakesAfter = getUnifiedMistakeNotebookV5(db, { studentId: 201 });
    expect(mistakesAfter.mistakes.length).toBe(mistakesBefore.mistakes.length - 1);

    // 4. Leo bậc trực tiếp (Đỏ -> Vàng -> Xanh) khi học sinh giải đúng bài tập & câu Đổi số 1–1
    const firstRed = submitted.topicBreakdown.find((t: any) => t.band === "red") ?? submitted.topicBreakdown[0]!;
    for (let step = 0; step < 5; step++) {
      recordTopicLearningEscalationV5(db, {
        courseId: tnCourseId,
        lessonCode: firstRed.lessonCode,
        studentId: 201,
        isCorrect: true,
        isTwin1to1: step % 2 === 1,
      });
    }
    const dashAfter = getCourseAdaptiveDashboardV5(db, { courseId: tnCourseId, studentId: 201 });
    expect(dashAfter.currentScore10).toBeGreaterThanOrEqual(dashAfter.baselineScore10);
    const escalatedTopic = dashAfter.topicsBySyllabusOrder.find((t) => t.lessonCode === firstRed.lessonCode)!;
    expect(escalatedTopic.currentPct).toBeGreaterThan(firstRed.baselinePct);

    // 5. Đồng bộ Mini-Test 6 câu miễn phí (Store-Safe Mobile / Web Vùng 2) theo Email khi học sinh đăng ký tài khoản
    const vactCourseId = Number(
      (db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'vact_2027'").get() as any).course_id,
    );
    const guestMini = getOrStartCourseDiagnosticV5(db, {
      courseId: vactCourseId,
      email: "guest.sync@example.com",
      guestKey: "mg_tab4_guest01",
      mode: "mini6",
    });
    expect(guestMini.questions.length).toBe(6);
    submitCourseDiagnosticV5(db, {
      attemptId: guestMini.attemptId,
      answers: { [guestMini.questions[0]!.uid]: "A" },
      email: "guest.sync@example.com",
    });

    db.prepare(
      "INSERT INTO students (id, name, email, grade, access_code) VALUES (202, 'Lê Hoàng Nam', 'guest.sync@example.com', '12', 'HSNAM202')",
    ).run();
    const syncedDash = getCourseAdaptiveDashboardV5(db, {
      courseId: vactCourseId,
      studentId: 202,
      email: "guest.sync@example.com",
    });
    expect(syncedDash.miniDiagnosticCompleted).toBe(true);
    expect(syncedDash.hasAnyDiagnostic).toBe(true);
  });

  test("Hạng mục 3 & 4: Admin 1 Cửa (Kho Video Xem Thử + Gắn Hàng Loạt + Hoàn Tác 1 Chạm), Phase 2A (Bảo lưu 15–30 ngày + Đôi bạn cùng bàn 1 chủ) & Xóa sạch 6 chồng chéo App-Web", () => {
    const db = createV5AcceptanceDb();
    const tnCourseId = Number(
      (db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027'").get() as any)
        .course_id,
    );

    // 1. Kho Video Trực Quan tìm thấy ngay video Dijkstra / Thống kê KNTT với link preview /api/media/drive-mp4/...
    const catalog = adminSearchVideoCatalogV5(db, { query: "Dijkstra", limit: 10 });
    expect(catalog.videos.length).toBeGreaterThanOrEqual(1);
    expect(catalog.videos[0]!.previewUrl).toStartWith("/api/media/drive-mp4/");

    // 2. Bảng Gắn Video Hàng Loạt + Hoàn Tác 1 Chạm (1-Click Undo)
    const treeBefore = adminGetCourseV4StudioTree(db as any, tnCourseId);
    const firstBp = treeBefore.blueprints[0]!;
    const originalUrl = firstBp.videoUrl;

    const bulkRes = adminBulkBindCourseVideosV5(db, {
      courseId: tnCourseId,
      bindings: [{ lessonCode: firstBp.lessonCode, videoUrl: "/lesson-videos/test-override-v5.mp4" }],
    });
    expect(bulkRes.ok).toBe(true);
    expect(bulkRes.updatedCount).toBe(1);

    const treeModified = adminGetCourseV4StudioTree(db as any, tnCourseId);
    expect(treeModified.blueprints[0]!.videoUrl).toBe("/lesson-videos/test-override-v5.mp4");

    const snaps = adminListUndoSnapshotsV5(db, tnCourseId);
    expect(snaps.snapshots.length).toBeGreaterThanOrEqual(1);

    const undoRes = adminRestoreUndoSnapshotV5(db, bulkRes.snapshotId);
    expect(undoRes.ok).toBe(true);
    const treeRestored = adminGetCourseV4StudioTree(db as any, tnCourseId);
    expect(treeRestored.blueprints[0]!.videoUrl).toBe(originalUrl);

    // 3. Phase 2A Bảo lưu tạm thời 15–30 ngày (giới hạn 1 lần tự bấm cho học sinh + tự cộng bù hạn dùng)
    const now = Date.now();
    const initialExpiry = now + 90 * 86_400_000;
    db.prepare(
      "INSERT INTO students (id, name, email, grade, access_code) VALUES (301, 'Phạm Gia Hân', 'han2k9@example.com', '12', 'HSHAN301')",
    ).run();
    db.prepare(
      "INSERT INTO course_enrollments (student_id, course_id, granted_tier, created_at) VALUES (301, ?, 'advanced', ?)",
    ).run(tnCourseId, now);
    db.prepare(
      "INSERT INTO student_entitlements (student_id, entitlement_key, expires_at_ms) VALUES (301, 'direct_order', ?)",
    ).run(initialExpiry);

    const paused = pauseCourseEntitlementV5(db, {
      courseId: tnCourseId,
      studentId: 301,
      email: "han2k9@example.com",
      days: 15,
      reason: "Ôn thi học kỳ trên trường",
      actorRole: "student",
    });
    expect(paused.isPaused).toBe(true);

    // Roster Admin Tab 8 nhìn thấy ngay trạng thái đang bảo lưu
    const rosterData = adminGetRosterAndErrorInboxV4(db as any, { courseId: tnCourseId });
    const hanRow = rosterData.roster.find((r: any) => r.studentId === 301);
    expect(hanRow?.leaveStatus?.isPaused).toBe(true);

    const resumed = resumeCourseEntitlementV5(db, {
      courseId: tnCourseId,
      studentId: 301,
      email: "han2k9@example.com",
    });
    expect(resumed.isPaused).toBe(false);
    const updatedEnt: any = db
      .prepare("SELECT expires_at_ms FROM student_entitlements WHERE student_id = 301")
      .get();
    expect(Number(updatedEnt.expires_at_ms)).toBeGreaterThan(initialExpiry);

    // Học sinh tự bấm bảo lưu lần 2 trên cùng khóa sẽ bị chặn lịch sự, nhưng Admin vẫn hỗ trợ được!
    expect(() =>
      pauseCourseEntitlementV5(db, {
        courseId: tnCourseId,
        studentId: 301,
        days: 15,
        actorRole: "student",
      }),
    ).toThrow();
    const adminOverridePause = pauseCourseEntitlementV5(db, {
      courseId: tnCourseId,
      studentId: 301,
      days: 15,
      actorRole: "admin",
    });
    expect(adminOverridePause.isPaused).toBe(true);

    // 4. Khi đang bảo lưu thì Radar Hôm nay không nhắc việc khóa đang tạm nghỉ; khi mở học lại thì hiện đúng 1..3 việc trọng tâm!
    const pausedRadar = getTop3AdaptiveTodayTasksV5(db, {
      studentId: 301,
      enrolledCourseIds: [tnCourseId],
    });
    expect(pausedRadar.tasks.length).toBe(0);

    resumeCourseEntitlementV5(db, { courseId: tnCourseId, studentId: 301 });
    const todayRadar = getTop3AdaptiveTodayTasksV5(db, {
      studentId: 301,
      enrolledCourseIds: [tnCourseId],
    });
    expect(todayRadar.tasks.length).toBeGreaterThanOrEqual(1);
    expect(todayRadar.tasks.length).toBeLessThanOrEqual(3);

    // 5. Hợp nhất tn_85plus cũ vào tn_thpt_2027 Tầng 2 (ẩn bản nháp storefront_shelf='none' ở Vùng 2, tự nâng quyền ở Vùng 1)
    db.prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, status, storefront_shelf) VALUES (88, 'Gói Cũ 8.5+ Tách Lẻ', 'Lớp 12', 149000, 299000, 'exam_pack', 'tn_85plus', 'draft', 'none')",
    ).run();
    db.prepare(
      "INSERT INTO students (id, name, email, grade, access_code) VALUES (302, 'Học viên Gói 8.5+ Cũ', 'old85@example.com', '12', 'HS302')",
    ).run();
    db.prepare(
      "INSERT INTO course_enrollments (student_id, course_id, granted_tier, created_at) VALUES (302, 88, 'advanced', ?)",
    ).run(now);

    const lobby302 = getClassroomTwoZoneLobbyV4(db as any, { studentId: 302, studentGrade: "12" });
    expect(lobby302.zone1ActiveCourses.some((c: any) => c.courseId === tnCourseId)).toBe(true);
    expect(lobby302.zone2DiscoverCourses.some((c: any) => c.courseId === 88)).toBe(false);

    // 6. Bảo toàn tuyệt đối hợp đồng cách ly Sàn Đa Giáo Viên Phase 2B & Store-Safe Mobile
    expect(PHASE2_GATED_ACTIONS_11.size).toBe(FROZEN_METRICS_V103.actionsPhase2StagingOnly);
    expect(PHASE2_GATED_ACTIONS_11.has("createMarketplaceDuoOrder")).toBe(true);
    expect(PHASE2_GATED_ACTIONS_11.has("settleTeacherMarketplacePayout")).toBe(true);

    const checkoutSrc = fs.readFileSync(
      path.resolve(import.meta.dir, "../../client/src/CheckoutSepayV34.tsx"),
      "utf-8",
    );
    expect(checkoutSrc).toContain("{target.duoAvailable && target.duoPriceVnd > 0 ? (");
    expect(checkoutSrc).not.toContain("{false && target.duoAvailable");

    const mobileV5Src = fs.readFileSync(
      path.resolve(import.meta.dir, "../../../hoc-toan-mobile/src/components/MobileCourseDiagnosticV5.tsx"),
      "utf-8",
    );
    expect(mobileV5Src).not.toMatch(/VietQR|SePay|Đăng ký mở khóa|Thanh toán/i);
  });

  test("Bản vá Khẩn V5.0.1: Xóa tận gốc Trắng trang Phòng học Focus Mode (0 vi phạm AST Rules-of-Hooks, 0 return null, FocusModeSafeBoundaryV5, Đồng bộ Quyền Ghi Danh 3 Cửa & Kích hoạt Tham mưu Đôi bạn cùng bàn)", () => {
    // 1. Cổng AST TypeScript kiểm tra 100% tệp client/src/**/*.{ts,tsx}: 0 Hook đặt sau early return hoặc trong điều kiện/vòng lặp (chặn vĩnh viễn React Error #310)
    const clientSrcDir = path.resolve(import.meta.dir, "../../client/src");
    const hookRe = /^use[A-Z0-9]/;
    const walk = (dir: string, acc: string[] = []): string[] => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === "node_modules" || ent.name === "dist") continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full, acc);
        else if ((ent.name.endsWith(".tsx") || ent.name.endsWith(".ts")) && !ent.name.includes(".test.")) acc.push(full);
      }
      return acc;
    };

    const astHookViolations: string[] = [];
    const checkBody = (sf: ts.SourceFile, fnName: string, body: ts.Block) => {
      let seenReturnLine: number | null = null;
      const hasDirectReturn = (n: ts.Node): boolean => {
        if (ts.isFunctionLike(n)) return false;
        if (ts.isReturnStatement(n)) return true;
        let hit = false;
        ts.forEachChild(n, (c) => {
          if (!hit && hasDirectReturn(c)) hit = true;
        });
        return hit;
      };
      const collectHooks = (n: ts.Node, out: Array<{ name: string; line: number; cond: boolean }>, cond = false) => {
        if (ts.isFunctionLike(n)) return;
        const nextCond =
          cond ||
          ts.isIfStatement(n) ||
          ts.isConditionalExpression(n) ||
          ts.isForStatement(n) ||
          ts.isForOfStatement(n) ||
          ts.isForInStatement(n) ||
          ts.isWhileStatement(n) ||
          ts.isSwitchStatement(n);
        if (ts.isCallExpression(n)) {
          let callee = "";
          if (ts.isIdentifier(n.expression)) callee = n.expression.text;
          else if (ts.isPropertyAccessExpression(n.expression) && n.expression.expression.getText(sf) === "React") {
            callee = n.expression.name.text;
          }
          if (hookRe.test(callee)) {
            const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
            out.push({ name: callee, line, cond });
          }
        }
        ts.forEachChild(n, (c) => collectHooks(c, out, nextCond));
      };
      for (const st of body.statements) {
        const hooks: Array<{ name: string; line: number; cond: boolean }> = [];
        collectHooks(st, hooks, false);
        for (const h of hooks) {
          if (seenReturnLine !== null) {
            astHookViolations.push(`${path.basename(sf.fileName)}:${h.line} [${fnName}] ${h.name} after return@${seenReturnLine}`);
          } else if (h.cond) {
            astHookViolations.push(`${path.basename(sf.fileName)}:${h.line} [${fnName}] conditional ${h.name}`);
          }
        }
        if (seenReturnLine === null && hasDirectReturn(st)) {
          seenReturnLine = sf.getLineAndCharacterOfPosition(st.getStart(sf)).line + 1;
        }
      }
    };

    const allClientFiles = walk(clientSrcDir);
    expect(allClientFiles.length).toBeGreaterThan(30);
    for (const file of allClientFiles) {
      const code = fs.readFileSync(file, "utf8");
      const sf = ts.createSourceFile(
        file,
        code,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      const visit = (n: ts.Node) => {
        if (ts.isFunctionDeclaration(n) && n.name && n.body) {
          checkBody(sf, n.name.text, n.body);
        } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
          const init = n.initializer;
          if (ts.isCallExpression(init) && init.arguments.length > 0 && ts.isFunctionLike(init.arguments[0])) {
            const a0 = init.arguments[0];
            if ((ts.isArrowFunction(a0) || ts.isFunctionExpression(a0)) && ts.isBlock(a0.body)) {
              checkBody(sf, n.name.text, a0.body);
            }
          } else if ((ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && ts.isBlock(init.body)) {
            checkBody(sf, n.name.text, init.body);
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    expect(astHookViolations).toEqual([]);

    // 2. Xác thực LessonStudyPlayer.tsx không còn bất kỳ `if (!room || room.locked) return null` nào và App.tsx + main.tsx đều có ErrorBoundary + Suspense tại chỗ
    const lspSrc = fs.readFileSync(path.join(clientSrcDir, "LessonStudyPlayer.tsx"), "utf8");
    expect(lspSrc).not.toContain("if (!room || room.locked) return null");
    expect(lspSrc).toContain("Khóa học này cần mở khóa để học trọn bộ");
    expect(lspSrc).toContain("← Quay lại Sảnh Trên lớp");

    const appSrc = fs.readFileSync(path.join(clientSrcDir, "App.tsx"), "utf8");
    expect(appSrc).toContain("FocusModeSafeBoundaryV5");
    expect(appSrc.split("<FocusModeSafeBoundaryV5").length - 1).toBeGreaterThanOrEqual(2);

    const mainSrc = fs.readFileSync(path.join(clientSrcDir, "main.tsx"), "utf8");
    expect(mainSrc).toContain("RootErrorBoundaryV5");

    // 3. Đồng bộ Quyền Ghi Danh 3 Cửa: gọi thẳng getLessonStudyRoom (chưa qua getClassroomLobbyV4) cho học viên gói 8.5+ cũ hoặc cùng Email vẫn mở khóa 100%, không bao giờ trả locked: true gây lệch với Vùng 1
    const db = createV5AcceptanceDb();
    const now = Date.now();
    const tnCourseId = Number(
      (db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027'").get() as any).course_id,
    );
    const twCourseId = Number(
      (db.prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tripwire_39k'").get() as any).course_id,
    );

    db.prepare(
      "INSERT INTO courses (id, title, grade, price_vnd, list_price_vnd, product_kind, target_segment, status, storefront_shelf) VALUES (91, 'Gói Cũ Bứt Phá 8.5+', 'Lớp 12', 149000, 299000, 'exam_pack', 'tn_85plus', 'draft', 'none')",
    ).run();
    db.prepare(
      "INSERT INTO students (id, name, email, grade, access_code) VALUES (501, 'Trần Minh Khôi', 'khoi501@example.com', '12', 'HSKHOI501')",
    ).run();
    db.prepare(
      "INSERT INTO course_enrollments (student_id, course_id, granted_tier, created_at) VALUES (501, 91, 'advanced', ?)",
    ).run(now);

    const lspActions = createLessonStudyPlayerActions(db as any);
    const directRoom = lspActions.getLessonStudyRoom({
      courseId: tnCourseId,
      resolvedStudentId: 501,
    });
    expect(directRoom.locked).toBe(false);
    expect(directRoom.enrolled).toBe(true);
    expect(directRoom.step1Lecture?.videoUrl).toStartWith("/api/media/drive-mp4/");

    // 4. Kích hoạt Tham mưu Đôi bạn cùng bàn (~-16%/bạn) trên Sảnh Trên lớp cho khóa chính 1 chủ, tắt trên Vé 39k
    const lobby = getClassroomTwoZoneLobbyV4(db as any, { studentId: null, studentGrade: "12" });
    const tnCard = lobby.zone2DiscoverCourses.find((c: any) => c.courseId === tnCourseId);
    const twCard = lobby.zone2DiscoverCourses.find((c: any) => c.courseId === twCourseId);
    expect(tnCard?.duoAvailable).toBe(true);
    expect(Number(tnCard?.duoPriceVnd ?? 0)).toBeGreaterThan(Number(tnCard?.priceVnd ?? 0));
    expect(Number(tnCard?.duoPriceVnd ?? 0)).toBeLessThan(Number(tnCard?.priceVnd ?? 0) * 2);
    expect(twCard?.duoAvailable).toBe(false);
    expect(Number(twCard?.duoPriceVnd ?? 0)).toBe(0);
  });
});
