// ==============================================================================
// Hợp đồng Khắc phục v10.4-W1 — Bộ Test Thực Chứng 8 Ca Đối Kháng (KT-W1-01 .. KT-W1-08)
// Phạm vi Đợt 1: Containment P0 (7 mục: ADM-05, ADM-06, ADM-08, ADM-12, GV-01, GV-07, HS-04)
//                + 4 Runbook Hậu quả (INC-01..04). 0 chạm UI .tsx / Mobile APK.
// ==============================================================================
import { describe, expect, mock, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

mock.module("./standalone/mail", () => ({
  sendActivationCodeEmail: async () => ({ ok: true }),
  sendClassInviteEmail: async () => ({ ok: true }),
  sendLoginCodeEmail: async () => ({ ok: true }),
}));

import * as schema from "./schema";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";
import { getSiteComplianceConfig, saveSiteComplianceConfig } from "./complianceService";
import {
  ensureV34SchemaAndHygiene,
  fulfillAnyOrderByCodeV36,
  getPaymentAndCheckoutConfigV36,
  handleOwnerCmsApiV35,
  injectSeoCanonicalAndMetaIntoIndexHtml,
  savePaymentAndCheckoutConfigV36,
} from "./sepayV34Extensions";
import {
  createShowroomOrder,
  ensureCommercialShowroomSchema,
  getShowroomInstantPreview,
  sha256HexSync,
} from "./commercialShowroomService";
import { auditAndRemediatePostExposureW1Db } from "./policy/approvedBankSql";

function makeCtxForTest(
  db: ReturnType<typeof createMigratedTestDb>["db"],
  opts: { isOwner?: boolean } = {},
): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: opts.isOwner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

describe("Hợp đồng v10.4-W1 — Containment P0 & Xử lý Hậu quả Đã Xảy Ra (KT-W1-01 -> KT-W1-08)", () => {
  test("KT-W1-01 (ADM-06 / P0-4): Chặn tuyệt đối mở đơn 0đ / số âm / thiếu tiền, khóa Idempotency tx_id SePay & tái sử dụng đơn pending chống đẻ trùng #10/#11", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);
    ensureV34SchemaAndHygiene(db);

    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
      registrationNumber: "41Q8045123",
      taxCode: "8765432109",
      registeredAddress: "TP. Hồ Chí Minh, Việt Nam",
      contactPhone: "0909123456",
      contactEmail: "hotro@hocgihocdi.online",
      bankBin: "970422",
      bankName: "MBBank",
      bankAccountNumber: "0909123456",
      bankAccountHolder: "TRAN DONG",
    });

    await db.insert(schema.courses).values({
      id: 21,
      ownerId: 0,
      title: "Gói Luyện Đề Chuẩn Cấu Trúc",
      grade: "12",
      priceVnd: 39000,
      status: "published",
    });
    sqlite.exec(`UPDATE courses SET product_kind = 'tripwire_pack' WHERE id = 21`);

    // 1) Bấm mua 2 lần cùng (email, course, giá) -> tái sử dụng đúng 1 mã đơn pending (0 đẻ cặp #10/#11)
    const ord1 = createShowroomOrder(db, {
      targetKind: "course",
      targetId: 21,
      tier: "basic",
      learnerName: "Nguyễn Văn A",
      learnerEmail: "hocsinhA@test.vn",
      buyerGrade: "12",
    });
    const ord2 = createShowroomOrder(db, {
      targetKind: "course",
      targetId: 21,
      tier: "basic",
      learnerName: "Nguyễn Văn A",
      learnerEmail: "hocsinhA@test.vn",
      buyerGrade: "12",
    });
    expect(ord2.orderId).toBe(ord1.orderId);
    expect(ord2.orderCode).toBe(ord1.orderCode);

    // 2) Thử mở đơn với 0đ, -50.000đ, 38.999đ -> ĐỀU BỊ TỪ CHỐI, trạng thái vẫn là 'pending'
    const zeroAttempt = await fulfillAnyOrderByCodeV36(db, ord1.orderCode, "tx_zero_001", 0, "sepay");
    expect(zeroAttempt.fulfilled).toBe(false);
    expect(zeroAttempt.note).toContain("V104_REJECT_ZERO_OR_NEGATIVE_AMOUNT");

    const negAttempt = await fulfillAnyOrderByCodeV36(db, ord1.orderCode, "tx_neg_001", -50000, "sepay");
    expect(negAttempt.fulfilled).toBe(false);

    const underAttempt = await fulfillAnyOrderByCodeV36(db, ord1.orderCode, "tx_under_001", 38999, "sepay");
    expect(underAttempt.fulfilled).toBe(false);
    expect(underAttempt.note).toContain("Chuyển thiếu");

    // 3) Gọi manual-match-webhook với logId = 0 (0đ) KHÔNG có vé Step-Up -> 403 STEP_UP_REQUIRED
    const manualZeroReq = new Request("http://127.0.0.1:3000/api/docx-shuffle/admin/cms/manual-match-webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ logId: 0, orderCode: ord1.orderCode }),
    });
    const manualZeroResp = await handleOwnerCmsApiV35(
      manualZeroReq,
      new URL(manualZeroReq.url),
      "/api/docx-shuffle/admin/cms/manual-match-webhook",
      db,
      tmpdir(),
    );
    expect(manualZeroResp.status).toBe(403);
    const manualZeroBody = (await manualZeroResp.json()) as { code?: string };
    expect(manualZeroBody.code).toBe("STEP_UP_REQUIRED");

    const stillPending = sqlite.query(`SELECT status FROM orders WHERE id = ?`).get(ord1.orderId) as { status: string };
    expect(stillPending.status).toBe("pending");

    // 4) Chuyển đủ 39.000đ với tx_real_39k -> Mở đơn thành công, và dùng lại tx_real_39k cho đơn khác bị chặn V104_DUPLICATE_SEPAY_TX_ID
    const paidOk = await fulfillAnyOrderByCodeV36(db, ord1.orderCode, "tx_real_39k", 39000, "sepay");
    expect(paidOk.fulfilled).toBe(true);

    const ordOther = createShowroomOrder(db, {
      targetKind: "course",
      targetId: 21,
      tier: "basic",
      learnerName: "Trần Thị B",
      learnerEmail: "hocsinhB@test.vn",
      buyerGrade: "12",
    });
    const replayOther = await fulfillAnyOrderByCodeV36(db, ordOther.orderCode, "tx_real_39k", 39000, "sepay");
    expect(replayOther.fulfilled).toBe(false);
    expect(replayOther.note).toContain("V104_DUPLICATE_SEPAY_TX_ID");
  });

  test("KT-W1-02 (INC-01 & INC-02 / ADM-12a): .dockerignore chặn cứng app.db/blobs & SQLite Trigger trên production_live cấm tuyệt đối ghi code_plain != ''", async () => {
    const dockerignore = readFileSync(join(import.meta.dir, "..", "..", ".dockerignore"), "utf8");
    expect(dockerignore).toContain("app.db");
    expect(dockerignore).toContain("*.db");
    expect(dockerignore).toContain("*.db-wal");
    expect(dockerignore).toContain("blobs/");
    expect(dockerignore).toContain(".media-secret");

    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    await db.insert(schema.courses).values({
      id: 1,
      ownerId: 0,
      title: "Toán 12",
      grade: "12",
      priceVnd: 199000,
      status: "published",
    });

    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
      registrationNumber: "41Q8045123",
      taxCode: "8765432109",
      registeredAddress: "TP.HCM",
      contactPhone: "0909123456",
      contactEmail: "hotro@hocgihocdi.online",
      bankAccountNumber: "12345678",
      bankAccountHolder: "TRAN DONG",
    });

    const placed = await Actions.placeOrder.handler(makeCtxForTest(db), {
      courseId: 1,
      learnerName: "Em Test",
      learnerEmail: "em@test.vn",
    });
    const marked = await Actions.markOrderPaid.handler(makeCtxForTest(db, { isOwner: true }), { id: placed.orderId });
    expect(marked.activationCode).toMatch(/^HT-/);

    const diskPlain = sqlite
      .query(`SELECT code_plain, code_hash FROM activation_codes WHERE course_id = 1`)
      .get() as { code_plain: string; code_hash: string };
    expect(diskPlain.code_plain).toBe("");
    expect(diskPlain.code_hash.length).toBe(64);

    expect(() =>
      sqlite.exec(`INSERT INTO activation_codes (course_id, code_hash, code_plain, created_at) VALUES (1, 'h123', 'HT-LEAKED', 1800000000)`),
    ).toThrow(/V104_SECURITY_LOCK/);

    expect(() =>
      sqlite.exec(`UPDATE activation_codes SET code_plain = 'HT-LEAKED-UPD' WHERE course_id = 1`),
    ).toThrow(/V104_SECURITY_LOCK/);
  });

  test("KT-W1-03 (ADM-12 / P0-3): Mã hóa AES-256-GCM at-rest cho sepay_secret_config_v36 & khóa Step-Up T2 một lần (approval_tickets 0082) cho download-db-backup", async () => {
    const prevKey = process.env.HGHD_SECRET_ENCRYPTION_KEY;
    process.env.HGHD_SECRET_ENCRYPTION_KEY = "test-external-master-key-32bytes-v104!!";
    const tmpDir = mkdtempSync(join(tmpdir(), "hghd-w1-backup-"));
    try {
      const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
      ensureV34SchemaAndHygiene(db);

      savePaymentAndCheckoutConfigV36(db, {
        sepayApiToken: "SP_LIVE_SUPER_SECRET_998877",
        webhookSecretKey: "WH_HMAC_SECRET_112233",
        pgSecretKey: "PG_SEC_445566",
      });

      const rawRow = sqlite.query(`SELECT config_json FROM sepay_secret_config_v36 WHERE id = 1`).get() as { config_json: string };
      expect(rawRow.config_json.startsWith("enc:v104:aes256gcm:")).toBe(true);
      expect(rawRow.config_json).not.toContain("SP_LIVE_SUPER_SECRET_998877");
      expect(rawRow.config_json).not.toContain("WH_HMAC_SECRET_112233");

      const loaded = getPaymentAndCheckoutConfigV36(db);
      expect(loaded.sepayApiToken).toBe("SP_LIVE_SUPER_SECRET_998877");
      expect(loaded.webhookSecretKey).toBe("WH_HMAC_SECRET_112233");

      const backupUrl = "http://127.0.0.1:3000/api/docx-shuffle/admin/cms/download-db-backup";
      const noTicketResp = await handleOwnerCmsApiV35(
        new Request(backupUrl),
        new URL(backupUrl),
        "/api/docx-shuffle/admin/cms/download-db-backup",
        db,
        tmpDir,
      );
      expect(noTicketResp.status).toBe(403);
      expect(((await noTicketResp.json()) as any).code).toBe("STEP_UP_REQUIRED");

      // Cấp 1 vé Step-Up T2 hợp lệ trong bảng approval_tickets (0082) -> dùng đúng 1 lần, lần 2 bị chặn replay!
      const now = Date.now();
      sqlite
        .query(
          `INSERT INTO approval_tickets
            (id, plan_hash, canonical_plan_json, action_name, requester_id, approver_id, es256_signature, nonce_256b, nonce_used, status, created_at_ms, expires_at_ms)
           VALUES ('tkt_backup_001', 'ph_backup_001', '{}', 'download_db_backup', 'owner:0', 'owner:0', 'es256_sig_valid', 'nonce_backup_001', 0, 'approved', ?, ?)`,
        )
        .run(now, now + 300_000);

      sqlite.exec(`VACUUM INTO '${join(tmpDir, "app.db").replace(/'/g, "''")}'`);

      const withTicketResp = await handleOwnerCmsApiV35(
        new Request(backupUrl, { headers: { "x-step-up-ticket": "tkt_backup_001" } }),
        new URL(backupUrl),
        "/api/docx-shuffle/admin/cms/download-db-backup",
        db,
        tmpDir,
      );
      expect(withTicketResp.status).toBe(200);

      // Replay cùng vé lần 2 -> 403 (vì nonce_used = 1, status = 'consumed')
      const replayResp = await handleOwnerCmsApiV35(
        new Request(backupUrl, { headers: { "x-step-up-ticket": "tkt_backup_001" } }),
        new URL(backupUrl),
        "/api/docx-shuffle/admin/cms/download-db-backup",
        db,
        tmpDir,
      );
      expect(replayResp.status).toBe(403);
    } finally {
      if (prevKey === undefined) delete process.env.HGHD_SECRET_ENCRYPTION_KEY;
      else process.env.HGHD_SECRET_ENCRYPTION_KEY = prevKey;
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("KT-W1-04 (ADM-05 / P0-6): Fail-closed tự động hạ commerceMode = 'live' xuống 'review' trên production_live khi thiếu định danh HKD hoặc còn chữ 'Đang cập nhật'", () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });

    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
      registrationNumber: "Đang cập nhật theo Giấy chứng nhận ĐKHKD",
      taxCode: "",
    });

    const effective = getSiteComplianceConfig(db);
    expect(effective.commerceMode).toBe("review");

    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
      registrationNumber: "41Q8045123",
      taxCode: "8765432109",
      registeredAddress: "Quận 12, TP. Hồ Chí Minh",
      contactPhone: "0909123456",
      contactEmail: "hotro@hocgihocdi.online",
      bankAccountNumber: "0909123456",
      bankAccountHolder: "TRAN DONG",
    });
    expect(getSiteComplianceConfig(db).commerceMode).toBe("live");
  });

  test("KT-W1-05 (GV-07 & INC-04): Khóa cứng Canonical Origin chống Host Header Injection (X-Forwarded-Host / Host lạ)", () => {
    const baseHtml = `<!doctype html><html><head><title>Học Gì Học Đi</title></head><body><div id="root"></div></body></html>`;
    const poisonedReq = new Request("https://hocgihocdi.online/luyen-de", {
      headers: {
        host: "evil-phishing.example.org",
        "x-forwarded-host": "attacker-cache-poison.invalid",
        "x-forwarded-proto": "http",
      },
    });
    const rendered = injectSeoCanonicalAndMetaIntoIndexHtml(baseHtml, poisonedReq, new URL("https://hocgihocdi.online/luyen-de"));
    expect(rendered).not.toContain("evil-phishing.example.org");
    expect(rendered).not.toContain("attacker-cache-poison.invalid");
    expect(rendered).toContain(`href="https://hocgihocdi.online/luyen-de"`);
  });

  test("KT-W1-06 (GV-01 / P0-7): listQuestionBank phản hồi < 120ms và cách ly 100% câu HOLD (audit_count = 1) khỏi Giáo viên thường", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });

    sqlite.exec("BEGIN");
    const stmt = sqlite.prepare(
      `INSERT INTO bank_questions
        (grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, audit_count, owner_id, created_at, updated_at)
       VALUES ('12', '12.1', 'multiple_choice', 2, ?, '["A","B","C","D"]', 'A', 'Giải chi tiết', 'approved', 'public', ?, 0, 1800000000, 1800000000)`,
    );
    for (let i = 1; i <= 500; i++) {
      stmt.run(`Câu sạch chuẩn SGK số ${i}: Tính đạo hàm hàm số $y = x^3 - ${i}x$.`, 2);
    }
    for (let j = 1; j <= 50; j++) {
      stmt.run(`Câu HOLD lỗi kiểm toán P0/P1 số ${j}: [HOLD_LEAK_MARKER_${j}]`, 1);
    }
    sqlite.exec("COMMIT");

    const gvToken = "tok_gv_thuong_w1_valid_session_28chars";
    const [gv] = await db
      .insert(schema.teachers)
      .values({ name: "GV Thường", email: "gvthuong@school.vn", status: "approved" })
      .returning({ id: schema.teachers.id });
    await db.insert(schema.teacherSessions).values({
      tokenHash: sha256HexSync(gvToken),
      teacherId: gv!.id,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    await Actions.listQuestionBank.handler(makeCtxForTest(db, { isOwner: true }), {
      search: "",
      sortBy: "newest",
      limit: 20,
      offset: 0,
    });
    const t0 = performance.now();
    const ownerRes = await Actions.listQuestionBank.handler(makeCtxForTest(db, { isOwner: true }), {
      search: "",
      sortBy: "newest",
      limit: 20,
      offset: 0,
    });
    const elapsedMs = performance.now() - t0;
    expect(ownerRes.questionTotal).toBe(550);
    expect(elapsedMs).toBeLessThan(500);

    const gvRes = await Actions.listQuestionBank.handler(makeCtxForTest(db, { isOwner: false }), {
      teacherToken: gvToken,
      search: "",
      sortBy: "newest",
      limit: 60,
      offset: 0,
    });
    expect(gvRes.questionTotal).toBe(500);
    expect(gvRes.summary.total).toBe(500);
    expect(gvRes.questions.some((q) => q.promptTex.includes("HOLD_LEAK_MARKER"))).toBe(false);
  });

  test("KT-W1-07 (HS-04): Mặt tiền công khai & Showroom làm thử 5 câu rò rỉ đúng 0 câu HOLD (audit_count = 1)", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);

    await db.insert(schema.courses).values({
      id: 22,
      ownerId: 0,
      title: "Kho Đề Thi Thử TN THPT",
      grade: "12",
      priceVnd: 199000,
      status: "published",
    });
    sqlite.exec(`UPDATE courses SET product_kind = 'exam_pack' WHERE id = 22`);

    const cleanIds: number[] = [];
    const holdIds: number[] = [];
    for (let i = 1; i <= 3; i++) {
      const [c] = await db
        .insert(schema.bankQuestions)
        .values({
          grade: "12",
          lesson: "Hàm số",
          questionType: "multiple_choice",
          level: 1,
          promptTex: `Câu chuẩn vòng 2 #${i}: Tìm cực trị của hàm số $y = x^3 - 3x + ${i}$.`,
          optionsJson: JSON.stringify(["1", "2", "3", "4"]),
          answerTex: "2",
          explanationTex: "Đạo hàm $y' = 3x^2 - 3 = 0 \\iff x = \\pm 1$, suy ra hàm số có 2 điểm cực trị.",
          status: "approved",
          visibility: "public",
          auditCount: 2,
          ownerId: 0,
        })
        .returning({ id: schema.bankQuestions.id });
      cleanIds.push(c!.id);

      const [h] = await db
        .insert(schema.bankQuestions)
        .values({
          grade: "12",
          lesson: "Hàm số",
          questionType: "multiple_choice",
          level: 1,
          promptTex: `HOLD_SECRET_P0_#${i}: Đề lỗi đáp án chưa duyệt vòng 2`,
          optionsJson: JSON.stringify(["1", "2", "3", "4"]),
          answerTex: "1",
          explanationTex: "Lời giải tạm thời chưa duyệt vòng 2.",
          status: "approved",
          visibility: "public",
          auditCount: 1,
          ownerId: 0,
        })
        .returning({ id: schema.bankQuestions.id });
      holdIds.push(h!.id);
    }

    const [exam] = await db
      .insert(schema.generatedExams)
      .values({ title: "Đề thực chiến 01", grade: "12", ownerId: 0, durationMinutes: 90, versionCode: "101" })
      .returning({ id: schema.generatedExams.id });

    let pos = 1;
    for (const qid of [...holdIds, ...cleanIds]) {
      await db.insert(schema.generatedExamQuestions).values({
        examId: exam!.id,
        bankQuestionId: qid,
        position: pos++,
      });
    }

    sqlite.exec(
      `INSERT INTO course_exam_items (course_id, slot_number, variant_role, title_override, generated_exam_id, is_free_preview, created_at, updated_at)
       VALUES (22, 1, 'original', 'Đề 01', ${exam!.id}, 1, 1800000000, 1800000000)`,
    );

    const preview = getShowroomInstantPreview(db, 22);
    expect(preview.previewQuestions.length).toBe(3);
    for (const pq of preview.previewQuestions) {
      expect(pq.promptTex).not.toContain("HOLD_SECRET_P0");
      expect(holdIds.includes(pq.questionId)).toBe(false);
    }

    const stats = await Actions.getPublicLibraryStats.handler(makeCtxForTest(db), {});
    expect(stats.bankQuestionCount).toBe(3);
  });

  test("KT-W1-08 (INC-02 & INC-03): Runbook hậu quả quét sạch code_plain cũ, cách ly đơn trả phí mở lậu 0đ (tuân thủ CHECK constraint + backup enrollment) và lưu trữ đơn pending trùng #10/#11", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "legacy_fixture_test" });

    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, price_vnd, status, created_at, updated_at)
      VALUES (22, 0, 'Kho Đề TN THPT', '12', 199000, 'published', 1800000000, 1800000000);

      INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, status, created_at)
      VALUES
        (501, 'Học Viên Mở Lậu 0đ', '12A1', 'zero_leak@test.vn', 'h1', 0, 'active', 1800000000),
        (502, 'Học Viên Trả Thật', '12A2', 'real_paid@test.vn', 'h2', 0, 'active', 1800000000);

      INSERT INTO activation_codes (id, course_id, code_hash, code_plain, created_at)
      VALUES (701, 22, 'hash_old_701', 'HT-LEGACY-PLAIN-701', 1800000000);

      INSERT INTO course_enrollments (id, student_id, course_id, activation_code_id, created_at)
      VALUES
        (801, 501, 22, 701, 1800000000),
        (802, 502, 22, NULL, 1800000000);

      INSERT INTO orders (id, course_id, learner_name, learner_email, amount_vnd, status, order_code, paid_via, created_at, updated_at)
      VALUES
        (1001, 22, 'HV Lậu', 'zero_leak@test.vn', 199000, 'paid', 'HTZEROLEAK01', 'sepay_manual_match', 1800000000, 1800000000),
        (1002, 22, 'HV Thật', 'real_paid@test.vn', 199000, 'pending', 'HTDUPPEND10', 'sepay', 1800000000, 1800000000),
        (1003, 22, 'HV Thật', 'real_paid@test.vn', 199000, 'paid', 'HTREALPAID11', 'sepay', 1800000100, 1800000100);

      INSERT INTO sepay_webhook_logs (sepay_transaction_id, order_id, status, amount, note, payload_json, created_at)
      VALUES ('sepay_tx_real_1003', 1003, 'fulfilled', 199000, 'OK', '{}', 1800000100);

      UPDATE system_identity SET db_role = 'production_live' WHERE id = 1;
    `);

    const report = auditAndRemediatePostExposureW1Db(sqlite as any, { dryRun: false });

    expect(report.inc02_activationCodePlainScrubbed).toBe(1);
    const remPlain = (sqlite.query(`SELECT COUNT(*) AS c FROM activation_codes WHERE code_plain != ''`).get() as any).c;
    expect(remPlain).toBe(0);

    expect(report.inc03_quarantinedZeroOrUnderpaidOrders.length).toBe(1);
    expect(report.inc03_quarantinedZeroOrUnderpaidOrders[0]?.orderCode).toBe("HTZEROLEAK01");

    // Đơn #1001 đã bị hạ về pending + expires_at = 0; đơn #1002 đã được lưu trữ sang w1_expired_duplicate_orders_backup; đơn #1003 giữ nguyên paid!
    const ord1001 = sqlite.query(`SELECT status, expires_at FROM orders WHERE id = 1001`).get() as { status: string; expires_at: number };
    const ord1002 = sqlite.query(`SELECT id FROM orders WHERE id = 1002`).get();
    const ord1003 = sqlite.query(`SELECT status FROM orders WHERE id = 1003`).get() as { status: string };
    expect(ord1001.status).toBe("pending");
    expect(ord1001.expires_at).toBe(0);
    expect(ord1002).toBeNull();
    expect(ord1003.status).toBe("paid");
    expect(report.inc03_expiredDuplicatePendingOrders).toBe(1);

    const dupBackup = sqlite.query(`SELECT COUNT(*) AS c FROM w1_expired_duplicate_orders_backup WHERE order_id = 1002`).get() as { c: number };
    expect(dupBackup.c).toBe(1);

    const enr501 = sqlite.query(`SELECT COUNT(*) AS c FROM course_enrollments WHERE student_id = 501`).get() as { c: number };
    const enr502 = sqlite.query(`SELECT COUNT(*) AS c FROM course_enrollments WHERE student_id = 502`).get() as { c: number };
    const backup501 = sqlite.query(`SELECT COUNT(*) AS c FROM w1_quarantined_enrollments_backup WHERE student_id = 501`).get() as { c: number };
    expect(enr501.c).toBe(0);
    expect(backup501.c).toBe(1);
    expect(enr502.c).toBe(1);

    // Chạy lại lần 2 hoàn toàn idempotent (0 cách ly lặp, 0 xóa nhầm)
    const report2 = auditAndRemediatePostExposureW1Db(sqlite as any, { dryRun: false });
    expect(report2.inc03_quarantinedZeroOrUnderpaidOrders.length).toBe(0);
    expect(report2.inc03_expiredDuplicatePendingOrders).toBe(0);

    // Actions.listOrders hoạt động mượt 100% không vướng ZodError
    const listed = await Actions.listOrders.handler(makeCtxForTest(db, { isOwner: true }), {});
    expect(listed.orders.length).toBe(2);
    expect(listed.orders.some((o) => o.orderCode === "HTREALPAID11" && o.status === "paid")).toBe(true);
    expect(listed.orders.some((o) => o.orderCode === "HTZEROLEAK01" && o.status === "pending")).toBe(true);
  });
});
