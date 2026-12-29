// ==============================================================================
// Đợt 5.2 — Bộ Test Thực Chứng (A5, B1 + 21 triggers, B3, B4, B5, C1)
// ==============================================================================
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";
import { ensureContractV99Schema } from "./policy/kernelGates";
import { getCanonicalPlatformCounts } from "./policy/canonicalCounts";
import {
  computeEffectiveOrderStatus,
  ensureV34SchemaAndHygiene,
  getShowroomOrdersAdminSummary,
  handleOwnerCmsApiV35,
  normalizeCertaintyLevel,
} from "./sepayV34Extensions";
import {
  ensureCommercialShowroomSchema,
  linkExamToCoursePackSlot,
} from "./commercialShowroomService";
import {
  courseHasFourStepContent,
  ensureLessonStudyPlayerSchema,
} from "./lessonStudyPlayerService";
import {
  canonicalExamTypeGroup as serverCanonicalExamTypeGroup,
  isSemesterOrRegularExamType,
} from "./uxExperienceRound2Service";

function makeCtxForTest(
  db: ReturnType<typeof createMigratedTestDb>["db"],
  opts: { isOwner?: boolean } = {},
): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: opts.isOwner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
    blobs: {
      put: async () => ({ key: "k", url: "/media/k" }),
      getUrl: async (key: string) => `/media/${key}`,
      delete: async () => {},
    },
  } as unknown as Ctx;
}

describe("Đợt 5.2 — Bộ Test Hậu Kiểm (A5, B1, B3, B4, B5, C1)", () => {
  test("A5: courseHasFourStepContent & getLessonStudyRoom SGK fallback từ bank_lessons/lesson_study_assets khi lessons=0, và khóa rỗng thật trả empty=true + masteryPct=0", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);
    ensureLessonStudyPlayerSchema(sqlite as any);
    const now = Date.now();

    // 1) Khóa SGK Lớp 12 có 0 dòng trong `lessons`, nhưng có `bank_lessons` + `lesson_study_assets` Lớp 12
    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, description, price_vnd, status, product_kind, target_segment, created_at, updated_at)
      VALUES
        (301, 0, 'SGK Toán 12 Toàn Tập', 'Lớp 12', '', 299000, 'published', 'course_2tier', 'sgk_12', ${now}, ${now}),
        (302, 0, 'Khóa Rỗng Chưa Có Bài', 'Lớp 9', '', 0, 'published', 'course_2tier', '', ${now}, ${now}),
        (303, 0, 'Vé Học & Thi Thử 7 Ngày', 'Lớp 10–11–12', '', 39000, 'published', 'tripwire_pack', 'tripwire', ${now}, ${now});
    `);
    sqlite.exec(`
      INSERT INTO bank_lessons (id, owner_id, grade, chapter, title, created_at, updated_at)
      VALUES (401, 0, 'Lớp 12', 'Chương I. Ứng dụng đạo hàm', 'Bài 1: Tính đơn điệu và cực trị của hàm số', ${now}, ${now});
    `);
    sqlite.exec(`
      INSERT INTO lesson_study_assets (bank_lesson_id, lesson_code, grade_label, grade_number, chapter_number, chapter_title, lesson_title, display_title, video_url, updated_at)
      VALUES (401, 'K12-C1-B1', 'Lớp 12', 12, 1, 'Chương I. Ứng dụng đạo hàm', 'Bài 1: Tính đơn điệu và cực trị của hàm số', 'Bài 1: Tính đơn điệu và cực trị của hàm số', '/media/k12-b1.mp4', ${now});
    `);

    expect(courseHasFourStepContent(db, 301)).toBe(true);
    expect(courseHasFourStepContent(db, 302)).toBe(false);
    expect(courseHasFourStepContent(db, 303)).toBe(false);

    const ownerCtx = makeCtxForTest(db, { isOwner: true });

    // Mở phòng học 4 bước cho khóa 301 (0 dòng lessons -> tự fallback sang bank_lessons + lesson_study_assets Lớp 12)
    const roomSgk = Actions.getLessonStudyRoom.response.parse(
      await Actions.getLessonStudyRoom.handler(ownerCtx, { courseId: 301 }),
    );
    expect(roomSgk.empty).toBe(false);
    expect(roomSgk.hasFourStepContent).toBe(true);
    expect(roomSgk.syllabus.length).toBeGreaterThanOrEqual(1);
    expect(roomSgk.syllabus[0]?.title).toContain("Tính đơn điệu");

    // Mở phòng học 4 bước cho khóa 302 thực sự rỗng -> empty=true, hasFourStepContent=false, masteryPct=0, lessonCompleted=false
    const roomEmpty = Actions.getLessonStudyRoom.response.parse(
      await Actions.getLessonStudyRoom.handler(ownerCtx, { courseId: 302 }),
    );
    expect(roomEmpty.empty).toBe(true);
    expect(roomEmpty.hasFourStepContent).toBe(false);
    expect(roomEmpty.syllabus).toEqual([]);
    expect(roomEmpty.step4Summary.masteryPct).toBe(0);
    expect(roomEmpty.step4Summary.lessonCompleted).toBe(false);
  });

  test("B1: Bảo toàn 21/21 SQLite triggers & CHECK (status IN ('pending','paid')) trên orders — dùng expired_at không phá hủy + loại khỏi pendingOrders", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureContractV99Schema(sqlite);
    sqlite.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_v104_forbid_code_plain_ins
      BEFORE INSERT ON activation_codes
      WHEN NEW.code_plain != '' AND (SELECT db_role FROM system_identity WHERE id = 1) = 'production_live'
      BEGIN
        SELECT RAISE(ABORT, 'V104_SECURITY_LOCK: activation_codes.code_plain plaintext forbidden on production_live');
      END;
      CREATE TRIGGER IF NOT EXISTS trg_v104_forbid_code_plain_upd
      BEFORE UPDATE OF code_plain ON activation_codes
      WHEN NEW.code_plain != '' AND (SELECT db_role FROM system_identity WHERE id = 1) = 'production_live'
      BEGIN
        SELECT RAISE(ABORT, 'V104_SECURITY_LOCK: activation_codes.code_plain plaintext forbidden on production_live');
      END;
    `);
    const now = Date.now();

    const triggersBefore = (
      sqlite
        .query(`SELECT name FROM sqlite_master WHERE type = 'trigger' AND (name LIKE 'trg_v103_%' OR name LIKE 'trg_v104_%') ORDER BY name`)
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    expect(triggersBefore.length).toBe(21);

    // Seed 1 khóa Owner hợp lệ và 3 đơn hàng: quá hạn (chưa claimed), còn hạn, đã thanh toán
    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, description, price_vnd, status, created_at, updated_at)
      VALUES (501, 0, 'Khóa TN THPT', 'Lớp 12', '', 299000, 'published', ${now}, ${now});
    `);
    sqlite.exec(`
      INSERT INTO orders (id, course_id, learner_name, learner_email, amount_vnd, status, order_code, claimed_paid_at, expires_at, created_at, updated_at)
      VALUES
        (601, 501, 'HS Quá Hạn', 'exp@example.com', 299000, 'pending', 'HT-EXP-601', NULL, ${now - 120_000}, ${now - 3600_000}, ${now - 3600_000}),
        (602, 501, 'HS Còn Hạn', 'fresh@example.com', 299000, 'pending', 'HT-FRESH-602', ${now - 10_000}, ${now + 600_000}, ${now - 30_000}, ${now - 10_000}),
        (603, 501, 'HS Đã Trả', 'paid@example.com', 299000, 'paid', 'HT-PAID-603', ${now - 60_000}, ${now - 30_000}, ${now - 120_000}, ${now - 60_000});
    `);

    ensureV34SchemaAndHygiene(db);

    // Kiểm raw SQLite: status vẫn là 'pending' (không vi phạm CHECK), expired_at được ghi cho đơn 601, không xóa dòng nào!
    const rawRows = sqlite
      .query(`SELECT id, status, expired_at, expires_at, claimed_paid_at FROM orders ORDER BY id ASC`)
      .all() as Array<{
        id: number;
        status: string;
        expired_at: number | null;
        expires_at: number | null;
        claimed_paid_at: number | null;
      }>;
    expect(rawRows.length).toBe(3);
    expect(rawRows[0]?.status).toBe("pending");
    expect(rawRows[0]?.expired_at).toBeGreaterThan(0);
    expect(
      computeEffectiveOrderStatus({
        status: rawRows[0]!.status,
        expiredAt: rawRows[0]!.expired_at,
        expiresAt: rawRows[0]!.expires_at,
        claimedPaidAt: rawRows[0]!.claimed_paid_at,
      }),
    ).toBe("expired");
    expect(rawRows[1]?.status).toBe("pending");
    expect(rawRows[1]?.expired_at).toBeNull();
    expect(rawRows[2]?.status).toBe("paid");
    expect(rawRows[2]?.expired_at).toBeNull();

    // API listOrders & getShowroomOrdersAdminSummary & getWorkspace.pendingOrders đều tính effectiveStatus = 'expired' & loại khỏi pending
    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const listRes = Actions.listOrders.response.parse(await Actions.listOrders.handler(ownerCtx, {}));
    const statusByCode = Object.fromEntries(listRes.orders.map((o) => [o.orderCode, o.status]));
    expect(statusByCode["HT-EXP-601"]).toBe("expired");
    expect(statusByCode["HT-FRESH-602"]).toBe("pending");
    expect(statusByCode["HT-PAID-603"]).toBe("paid");

    const ws = await Actions.getWorkspace.handler(ownerCtx, {});
    expect(ws.pendingOrders).toBe(1);

    const summary = getShowroomOrdersAdminSummary(db);
    expect(summary.paidCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.expiredCount).toBe(1);
    expect(summary.orders.find((o) => o.orderCode === "HT-EXP-601")?.status).toBe("expired");

    // prune-draft-orders KHÔNG xóa dòng trong orders mà chỉ đánh dấu expired_at
    sqlite.exec(`
      INSERT INTO orders (id, course_id, learner_name, learner_email, amount_vnd, status, order_code, claimed_paid_at, expires_at, created_at, updated_at)
      VALUES (604, 501, 'HS Nháp Cũ', 'draft@example.com', 299000, 'pending', 'HT-DRAFT-604', NULL, ${now + 900_000}, ${now - 4 * 86_400_000}, ${now - 4 * 86_400_000});
    `);
    const prunePath = "/api/docx-shuffle/admin/cms/prune-draft-orders";
    const pruneUrl = new URL(`https://hocgihocdi.online${prunePath}`);
    const pruneRes = await handleOwnerCmsApiV35(
      new Request(pruneUrl.toString(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ olderThanHours: 48 }),
      }),
      pruneUrl,
      prunePath,
      db,
      tmpdir(),
    );
    expect(pruneRes.status).toBe(200);
    const afterPruneCount = (sqlite.query(`SELECT COUNT(*) AS c FROM orders`).get() as { c: number }).c;
    expect(afterPruneCount).toBe(4);
    const draftRow = sqlite.query(`SELECT status, expired_at FROM orders WHERE id = 604`).get() as {
      status: string;
      expired_at: number | null;
    };
    expect(draftRow.status).toBe("pending");
    expect(draftRow.expired_at).toBeGreaterThan(0);

    // Xác minh 21/21 triggers vẫn nguyên vẹn tuyệt đối
    const triggersAfter = (
      sqlite
        .query(`SELECT name FROM sqlite_master WHERE type = 'trigger' AND (name LIKE 'trg_v103_%' OR name LIKE 'trg_v104_%') ORDER BY name`)
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    expect(triggersAfter).toEqual(triggersBefore);
    expect(triggersAfter.length).toBe(21);
  });

  test("B3: Chuẩn hóa bank_questions.certainty_level ('' -> NULL, 'verified_100' -> 'exact') và chặn 500 ZodError ở listQuestionBank", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const now = Date.now();
    sqlite.exec(`
      INSERT INTO bank_questions (id, owner_id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, status, visibility, certainty_level, audit_count, created_at, updated_at)
      VALUES
        (701, 0, 'Lớp 12', 'Bài 1', 'short_answer', 2, 'Câu rỗng certainty', '[]', '1', 'Giải', '', 'approved', 'public', '', 2, ${now}, ${now}),
        (702, 0, 'Lớp 12', 'Bài 1', 'short_answer', 2, 'Câu verified_100', '[]', '2', 'Giải', '', 'approved', 'public', 'verified_100', 2, ${now}, ${now}),
        (703, 0, 'Lớp 12', 'Bài 1', 'short_answer', 2, 'Câu heuristic', '[]', '3', 'Giải', '', 'approved', 'public', 'heuristic_warning', 2, ${now}, ${now});
    `);

    ensureV34SchemaAndHygiene(db);

    const dbLevels = sqlite
      .query(`SELECT id, certainty_level FROM bank_questions ORDER BY id ASC`)
      .all() as Array<{ id: number; certainty_level: string | null }>;
    expect(dbLevels).toEqual([
      { id: 701, certainty_level: null },
      { id: 702, certainty_level: "exact" },
      { id: 703, certainty_level: "heuristic_warning" },
    ]);

    // Kể cả có giá trị lạ chưa qua hygiene, serializer vẫn không văng 500 ZodError
    sqlite.exec(`UPDATE bank_questions SET certainty_level = 'weird_legacy_val' WHERE id = 701`);
    expect(normalizeCertaintyLevel("verified_100")).toBe("exact");
    expect(normalizeCertaintyLevel("")).toBeNull();
    expect(normalizeCertaintyLevel("weird_legacy_val", 701)).toBeNull();

    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const req = Actions.listQuestionBank.request.parse({ limit: 20, offset: 0 });
    const res = Actions.listQuestionBank.response.parse(
      await Actions.listQuestionBank.handler(ownerCtx, req),
    );
    const byId = Object.fromEntries(res.questions.map((q) => [q.id, q.certaintyLevel]));
    expect(byId[701]).toBeNull();
    expect(byId[702]).toBe("exact");
    expect(byId[703]).toBe("heuristic_warning");
  });

  test("B4 + B5: Không còn chuỗi cứng '134 video', phân loại đề CHỈ dựa vào exam_type (-> unclassified) và chặn gán đề HK/GK vào khóa TN THPT", async () => {
    // 1) Không còn '134 video' ở UI/service chạy thật
    for (const rel of [
      "client/src/StorefrontShowcase.tsx",
      "server/src/sepayV34Extensions.ts",
      "server/src/showroomV2MigrationAndPreviews.ts",
    ]) {
      const src = readFileSync(join(import.meta.dir, "..", "..", rel), "utf8");
      const nonComments = src
        .split("\n")
        .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
        .join("\n");
      expect(/134\s*video/i.test(nonComments)).toBe(false);
    }

    // 2) Server & Client canonicalExamTypeGroup đồng nhất 100%, tuyệt đối không đoán từ title
    const clientTaxPath = join(import.meta.dir, "..", "..", "client", "src", "examTypeTaxonomy.ts");
    const clientTaxMod = (await import(clientTaxPath)) as {
      canonicalExamTypeGroup: (title: string, examType: string) => string;
    };
    const samples: Array<[string, string, string]> = [
      ["Đề thi thử Tốt nghiệp THPT Trường THPT Gia Định", "", "unclassified"],
      ["Đề kiểm tra CK1 DĐGVT Toán 12", "", "unclassified"],
      ["Đề lạ chưa rõ", "XYZ_UNKNOWN", "unclassified"],
      ["Đề bất kỳ", "TERM:UNCLASSIFIED", "unclassified"],
      ["Đề trường THPT Nguyễn Du", "Thi thử Tốt nghiệp THPT", "THPT"],
      ["Đề H-SCA số 1", "ĐGNL chuyên biệt (H-SCA)", "HSCA"],
      ["Đề giữa kỳ 1", "Giữa học kỳ I", "GK1"],
    ];
    for (const [title, examType, expected] of samples) {
      expect(serverCanonicalExamTypeGroup(title, examType)).toBe(expected as any);
      expect(clientTaxMod.canonicalExamTypeGroup(title, examType)).toBe(expected);
    }

    expect(isSemesterOrRegularExamType("GK1")).toBe(true);
    expect(isSemesterOrRegularExamType("midterm_1")).toBe(true);
    expect(isSemesterOrRegularExamType("final_2")).toBe(true);
    expect(isSemesterOrRegularExamType("regular_1")).toBe(true);
    expect(isSemesterOrRegularExamType("Thi thử Tốt nghiệp THPT")).toBe(false);

    // 3) Server validator chặn gán đề HK1/GK1/regular vào khóa TN THPT (tn_7plus / tn_85plus)
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);
    const now = Date.now();
    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, description, price_vnd, status, product_kind, target_segment, created_at, updated_at)
      VALUES (801, 0, 'Khóa Luyện Đề TN THPT 8.5+', 'Lớp 12', '', 299000, 'published', 'exam_pack', 'tn_85plus', ${now}, ${now});
    `);
    sqlite.exec(`
      INSERT INTO library_exams (id, owner_id, title, exam_type, school, province, school_year, inferred_grade, status, visibility, owner_approved, created_at, updated_at)
      VALUES
        (901, 0, 'Đề HK1 Toán 12', 'Cuối học kỳ I', 'THPT Mẫu', 'TP. Hồ Chí Minh', '2026-2027', '12', 'published', 'public', 1, ${now}, ${now}),
        (902, 0, 'Đề thi thử TN THPT 2027 số 1', 'Thi thử Tốt nghiệp THPT', 'Sở GD Mẫu', 'TP. Hồ Chí Minh', '2026-2027', '12', 'published', 'public', 1, ${now}, ${now}),
        (903, 0, 'Đề chưa gắn loại', '', 'THPT Mẫu', 'TP. Hồ Chí Minh', '2026-2027', '12', 'published', 'public', 1, ${now}, ${now});
    `);

    expect(() =>
      linkExamToCoursePackSlot(db, {
        courseId: 801,
        slotNumber: 1,
        variantRole: "original",
        sourceKind: "library",
        examId: 901,
      }),
    ).toThrow(/Giữa kỳ|Học kỳ|Tốt nghiệp THPT/i);

    const okSlot = linkExamToCoursePackSlot(db, {
      courseId: 801,
      slotNumber: 1,
      variantRole: "original",
      sourceKind: "library",
      examId: 902,
    });
    expect(okSlot.slotItemId).toBeGreaterThan(0);

    // listExamLibrary trả examTypeGroup = 'unclassified' & needsTeacherReview = true cho đề 903
    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const libReq = Actions.listExamLibrary.request.parse({ limit: 20, offset: 0 });
    const libRes = await Actions.listExamLibrary.handler(ownerCtx, libReq);
    const unclassifiedExam = libRes.exams.find((e) => e.id === 903);
    expect(unclassifiedExam?.examTypeGroup).toBe("unclassified");
    expect(unclassifiedExam?.needsTeacherReview).toBe(true);
  });

  test("C1: Đối xứng toán học giữa bộ đếm công khai vs toàn kho GV trên getCanonicalPlatformCounts & listSolutionVideos", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const now = Date.now();
    sqlite.exec(`
      INSERT INTO solution_videos (id, owner_id, title, kind, track, visibility, summary, question_tex, video_url, created_at, updated_at)
      VALUES
        (1001, 0, 'Video công khai 1', 'solution', 'Toán 12', 'public', '', '', '/media/v1.mp4', ${now}, ${now}),
        (1002, 0, 'Video công khai 2', 'lesson', 'Toán 11', 'public', '', '', '/media/v2.mp4', ${now}, ${now}),
        (1003, 0, 'Video nội bộ 1', 'solution', 'Toán 12', 'private', '', '', '/media/v3.mp4', ${now}, ${now});
    `);
    for (let i = 1; i <= 8; i++) {
      const calcJson = JSON.stringify({
        fx580vnx: { videoUrl: `/casio-videos/580_${i}.mp4` },
        fx880btg: { videoUrl: `/casio-videos/880_${i}.mp4` },
      });
      sqlite.exec(`
        INSERT INTO casio_skills (code, skill_code, title, topic, badge, prompt_tex, video_url, calculators_json, steps_580_tex, steps_880_tex, keys_580_json, keys_880_json, is_active, show_on_storefront, created_at, updated_at)
        VALUES ('C${i}', 'SK_C${i}', 'Kỹ thuật Casio ${i}', 'Hàm số', '12', 'Đề ${i}', '/casio-videos/580_${i}.mp4', '${calcJson}', '', '', '[]', '[]', 1, ${i <= 6 ? 1 : 0}, ${now}, ${now});
      `);
    }

    const counts = getCanonicalPlatformCounts(db);
    expect(counts.casioCardCount).toBe(8);
    expect(counts.casioClipCount).toBe(16);
    expect(counts.casioGuestPreviewCardCount).toBe(6);
    expect(counts.videoCardCount).toBe(10); // 2 public solution_videos + 8 casio pairs
    expect(counts.staffPrivateVideoCount).toBe(1);
    expect(counts.staffVideoCardCount).toBe(counts.videoCardCount + counts.staffPrivateVideoCount);

    const ownerRes = await Actions.listSolutionVideos.handler(makeCtxForTest(db, { isOwner: true }), {});
    expect(ownerRes.isStaffFullCatalog).toBe(true);
    expect(ownerRes.publicCardCount).toBe(10);
    expect(ownerRes.privateCardCount).toBe(1);
    expect(ownerRes.totalCardCount).toBe(11);

    const guestRes = await Actions.listSolutionVideos.handler(makeCtxForTest(db, { isOwner: false }), {});
    expect(guestRes.isStaffFullCatalog).toBe(false);
    expect(guestRes.publicCardCount).toBe(10);
    expect(guestRes.privateCardCount).toBe(0);
    expect(guestRes.totalCardCount).toBe(10);
  });
});
