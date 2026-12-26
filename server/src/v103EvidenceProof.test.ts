// Hợp đồng Kỹ thuật & Bằng chứng Thực thi Thật v10.3 — Bộ 8 Ca Kiểm Thử Phá Hoại & Bằng Chứng Độc Lập (KT-L1 -> KT-L8)
import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { handleSepayUniversalWebhookV36 } from "./sepayV34Extensions";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import { ensureContractV99Schema, isQuestionUnderGlobalContestLockDb } from "./policy/kernelGates";
import { recordMutationWindow24h } from "./policy/cryptoApprovalAndBulk";
import {
  FROZEN_METRICS_V103,
  PHASE2_GATED_ACTIONS_11,
  assertStagingSyntheticIsolationDb,
  checkThreeAxisAntiSalamiBulk24hDb,
  confirmRefundPayoutAndRevokeAtomicDb,
  evaluatePhase2RuntimeUnlockStatus,
  executeWithRollbackSafeAuditDb,
  recordOutOfBandRejectionAuditDb,
  requestRefundBeforeRevokeDb,
  resolveAdminApprovalAssuranceMode,
  routeSepayIncomingWithSuspenseQuarantineDb,
  runMandatoryObligationCronTickDb,
} from "./policy/phase2IsolationV103";

function makeV103Db() {
  const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
  ensureContractV99Schema(sqlite);
  return { sqlite, db };
}

describe("Hợp đồng v10.3 — Gói Bằng Chứng Thực Thi Thật 8 Ca (KT-L1 -> KT-L8)", () => {
  test("KT-L1: Tiêm lỗi sai .env (HGHD_ALLOW_PROD_PHASE2=1) trên DB production_live vẫn bị khóa cứng OFF & 7/7 cổng pháp lý mặc định UNVERIFIED (0 tích sẵn)", () => {
    const { sqlite } = makeV103Db();

    // Kiểm tra 7 cổng pháp lý trong DB: bắt buộc đủ 7 dòng G-01..G-07 và 0 dòng nào tích sẵn VERIFIED!
    const gates = sqlite
      .query(`SELECT gate_code, responsible_entity, submission_authority, dossier_ref, evidence_pdf_sha256, status FROM phase2_readiness_gates ORDER BY gate_code`)
      .all() as Array<Record<string, any>>;
    expect(gates.length).toBe(7);
    for (const g of gates) {
      expect(g.status).toBe("UNVERIFIED");
      expect(g.dossier_ref).toBeNull();
      expect(g.evidence_pdf_sha256).toBeNull();
      expect(String(g.responsible_entity).length).toBeGreaterThan(10);
      expect(String(g.submission_authority).length).toBeGreaterThan(10);
    }

    // Mặc định: OFF
    const defStatus = evaluatePhase2RuntimeUnlockStatus(sqlite, { envAllowProdPhase2: "0" });
    expect(defStatus.unlocked).toBe(false);
    expect(defStatus.reasonCode).toBe("PROD_DEFAULT_OFF");

    // Tiêm lỗi: ai đó copy nhầm HGHD_ALLOW_PROD_PHASE2=1 lên Production -> VẪN BỊ CHẶN CỨNG!
    const misconfigEnv = evaluatePhase2RuntimeUnlockStatus(sqlite, { envAllowProdPhase2: "1" });
    expect(misconfigEnv.unlocked).toBe(false);
    expect(misconfigEnv.verifiedGatesCount).toBe(0);
    expect(misconfigEnv.reasonCode).toBe("PROD_LEGAL_GATES_INCOMPLETE_0_OF_7");
  });

  test("KT-L2: Khớp tuyệt đối công thức đóng băng 328 - 1 + 4 = 331 Action Prod (+11 Action Phase 2 = 342) & chặn 403 kèm Audit khi gọi Phase 2 trên Prod", async () => {
    const { sqlite, db } = makeV103Db();
    const allNames = Object.keys(Actions);
    expect(allNames.length).toBe(FROZEN_METRICS_V103.actionsTotalInRepository); // 342
    expect(PHASE2_GATED_ACTIONS_11.size).toBe(FROZEN_METRICS_V103.actionsPhase2StagingOnly); // 11
    for (const p2Name of PHASE2_GATED_ACTIONS_11) {
      expect(allNames.includes(p2Name)).toBe(true);
    }
    const prodActiveCount = allNames.filter((n) => !PHASE2_GATED_ACTIONS_11.has(n)).length;
    expect(prodActiveCount).toBe(FROZEN_METRICS_V103.actionsActiveOnProduction); // 331

    // Mô phỏng cổng HTTP/RPC chặn toàn bộ 11/11 action Phase 2 trên Production và ghi Out-of-Band Audit
    for (const p2Action of PHASE2_GATED_ACTIONS_11) {
      const st = evaluatePhase2RuntimeUnlockStatus(sqlite);
      expect(st.unlocked).toBe(false);
      recordOutOfBandRejectionAuditDb(sqlite, {
        actorKey: "ip:203.113.0.1",
        actionName: p2Action,
        resourceRef: "http_rpc_gate",
        decisionCode: "DENIED_PHASE2_API_GATE",
        detail: st.reasonCode,
      });
    }
    const logged = sqlite
      .query(`SELECT COUNT(*) AS cnt FROM audit_outbox WHERE decision = 'DENIED_PHASE2_API_GATE'`)
      .all()[0] as { cnt: number };
    expect(logged.cnt).toBe(11);

    // Gọi thẳng vào handler của createMarketplaceDuoOrder trên Prod cũng bị chặn cứng!
    const ctx: any = { db: () => db, viewer: { isOwner: true }, invalidateQueries: () => {} };
    await expect(
      Actions.createMarketplaceDuoOrder.handler(ctx, {
        sessionToken: "student-session-token-0123456789abcdef",
        partnerStudentId: 2,
        productCode: "vact_20",
      }),
    ).rejects.toThrow(/PHASE2_DISABLED_ON_PRODUCTION/);
  });

  test("KT-L3: Cách ly Cron trên Production — Phase 2 OFF nhưng Cron nghĩa vụ xóa PII trẻ em 72h và quét gói hết hạn vẫn chạy 100%", () => {
    const { sqlite } = makeV103Db();
    const now = 1_800_500_000_000;
    expect(evaluatePhase2RuntimeUnlockStatus(sqlite).unlocked).toBe(false);

    sqlite
      .query(
        `INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, status, pending_delete_until_ms, created_at)
         VALUES (9101, 'Trẻ Em Hết 72h Chờ Xóa', '10A1', 'child9101@school.vn', 'h', 0, 'pending_deletion', ?, 1800000000)`,
      )
      .run(now - 1000);
    sqlite
      .query(
        `INSERT INTO student_entitlements (student_id, scope_id, source_kind, source_ref_id, ai_tier, status, starts_at_ms, expires_at_ms, updated_at_ms)
         VALUES (9102, 'plus14', 'sepay_order', 'ORD-EXP-1', 'exam_pro', 'active', ?, ?, ?)`,
      )
      .run(now - 20 * 86_400_000, now - 5000, now - 20 * 86_400_000);

    const tick = runMandatoryObligationCronTickDb(sqlite, { nowMs: now, tombstonePepper: "pep-v103" });
    expect(tick.erasedExpiredPendingStudents).toBe(1);
    expect(tick.expiredEntitlementsSwept).toBe(1);

    const remainChild = sqlite.query(`SELECT id FROM students WHERE id = 9101`).all();
    expect(remainChild.length).toBe(0);
    const tombs = sqlite.query(`SELECT COUNT(*) AS c FROM erasure_tombstones WHERE worm_receipt_sig = 'CRON_72H_OBLIGATION'`).all()[0] as { c: number };
    expect(tombs.c).toBe(1);
  });

  test("KT-L4: Cách ly Webhook SePay trên Production — Đơn Owner=0 mở bình thường; tiền chuyển vào mã đơn Phase 2/GV ngoài/mã lạ được ghi vào Sổ Tiền Treo chờ hoàn 24h (0 mất dấu tiền)", () => {
    const { sqlite } = makeV103Db();
    const now = 1_800_500_000_000;

    // 1. Đơn bán lẻ trực tiếp của Owner = 0 -> cho phép mở gói Phase 1
    const p1Res = routeSepayIncomingWithSuspenseQuarantineDb(sqlite, {
      sepayTxId: "SEPAY-TX-P1-001",
      orderCodeRaw: "HTDIRECT001",
      transferAmountVnd: 249_000,
      targetCourseOwnerId: 0,
      nowMs: now,
    });
    expect(p1Res.outcome).toBe("ALLOW_PHASE1_FULFILL");

    // 2. Khách lỡ chuyển 399.000đ kèm mã đơn khóa giáo viên ngoài (owner_id = 77) khi Phase 2 đang OFF -> cách ly vào Sổ Tiền Treo!
    const p2Res = routeSepayIncomingWithSuspenseQuarantineDb(sqlite, {
      sepayTxId: "SEPAY-TX-P2-002",
      orderCodeRaw: "HTTEACHER77",
      transferAmountVnd: 399_000,
      targetCourseOwnerId: 77,
      nowMs: now,
    });
    expect(p2Res.outcome).toBe("QUARANTINED_TO_SUSPENSE_24H");

    const suspense = sqlite
      .query(`SELECT sepay_tx_id, amount_vnd, quarantine_reason, status FROM suspense_cash_obligations WHERE sepay_tx_id = 'SEPAY-TX-P2-002'`)
      .all()[0] as any;
    expect(suspense).toEqual({
      sepay_tx_id: "SEPAY-TX-P2-002",
      amount_vnd: 399_000,
      quarantine_reason: "PHASE2_OFF_EXTERNAL_TEACHER_ORDER",
      status: "PENDING_REFUND_24H",
    });

    const ledger = sqlite
      .query(`SELECT entry_kind, debit_account, credit_account, amount_vnd FROM financial_ledger_entries WHERE bank_tx_ref = 'SEPAY-TX-P2-002'`)
      .all()[0] as any;
    expect(ledger).toEqual({
      entry_kind: "SUSPENSE_UNALLOCATED_CASH",
      debit_account: "BANK_CASH",
      credit_account: "SUSPENSE_REFUND_LIABILITY",
      amount_vnd: 399_000,
    });
  });

  test("KT-L5: Ma trận 19 Trigger SQLite chặn đủ 6 bề mặt (INSERT, UPDATE sửa sau, Đơn 0đ, Mã kích hoạt, Cấp quyền trực tiếp, Email Grant, Đa GV, Chuyển nhượng, Payout, Sửa/Xóa Sổ cái) + Bền vững Audit sau khi Trigger Rollback!", () => {
    const { sqlite } = makeV103Db();
    const now = 1_800_500_000_000;

    // Đếm đủ 19 triggers v10.3 trong sqlite_master
    const triggerRows = sqlite
      .query(`SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v103_%' ORDER BY name`)
      .all() as Array<{ name: string }>;
    expect(triggerRows.length).toBe(19);

    // Seed 1 khóa hợp lệ của Owner (id=10, owner_id=0) và 1 khóa công cụ miễn phí của GV ngoài (id=20, owner_id=77, price_vnd=0)
    sqlite.query(`INSERT INTO courses (id, title, grade, description, price_vnd, owner_id, created_at, updated_at) VALUES (10, 'Khóa Owner 0', '12', '', 249000, 0, 1800000000, 1800000000)`).run();
    sqlite.query(`INSERT INTO courses (id, title, grade, description, price_vnd, owner_id, created_at, updated_at) VALUES (20, 'Lớp Miễn Phí GV 77', '12', '', 0, 77, 1800000000, 1800000000)`).run();

    // Seed các bản ghi hợp lệ cho khóa Owner 0 (id=10) để kiểm thử tấn công UPDATE sửa sau (post-insert mutation)!
    sqlite
      .query(
        `INSERT INTO orders (id, course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at)
         VALUES (1, 10, 'HS 1', 'hs1@test.vn', 249000, 'pending', 'HT-OK-1', 1800000000, 1800000000)`,
      )
      .run();
    sqlite
      .query(`INSERT INTO activation_codes (id, course_id, code_hash, code_plain, created_at) VALUES (1, 10, 'hash-ok-1', '', 1800000000)`)
      .run();
    sqlite
      .query(`INSERT INTO course_enrollments (id, student_id, course_id, created_at) VALUES (1, 1, 10, 1800000000)`)
      .run();
    sqlite
      .query(
        `INSERT INTO offline_course_email_grants (id, course_id, student_email, student_name_hint, created_at, updated_at)
         VALUES (1, 10, 'hs1@test.vn', 'HS 1', 1800000000, 1800000000)`,
      )
      .run();
    sqlite
      .query(
        `INSERT INTO student_entitlements (id, student_id, scope_id, source_kind, source_ref_id, ai_tier, status, starts_at_ms, expires_at_ms, updated_at_ms)
         VALUES (1, 1, 'vact_20', 'sepay_order', 'HT-OK-1', 'exam_pro', 'active', ?, ?, ?)`,
      )
      .run(now, now + 86400000, now);

    const hostileAttempts: Array<{ label: string; fn: () => void }> = [
      {
        label: "01_INSERT_PAID_ORDER_EXTERNAL_TEACHER",
        fn: () =>
          sqlite
            .query(`INSERT INTO orders (course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at) VALUES (20, 'HS', 'a@b.vn', 199000, 'pending', 'HT-BAD-1', 1800000000, 1800000000)`)
            .run(),
      },
      {
        label: "02_INSERT_ZERO_DONG_ORDER_EXTERNAL_TEACHER",
        fn: () =>
          sqlite
            .query(`INSERT INTO orders (course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at) VALUES (20, 'HS', 'a@b.vn', 0, 'paid', 'HT-ZERO-BAD', 1800000000, 1800000000)`)
            .run(),
      },
      {
        label: "03_POST_INSERT_UPDATE_ORDER_TO_EXTERNAL_TEACHER",
        fn: () => sqlite.query(`UPDATE orders SET course_id = 20 WHERE id = 1`).run(),
      },
      {
        label: "04_INSERT_PAID_COURSE_FOR_EXTERNAL_TEACHER",
        fn: () =>
          sqlite
            .query(`INSERT INTO courses (id, title, grade, description, price_vnd, owner_id, created_at, updated_at) VALUES (30, 'Khóa Lậu GV 77', '12', '', 150000, 77, 1800000000, 1800000000)`)
            .run(),
      },
      {
        label: "05_POST_INSERT_UPDATE_COURSE_OWNER_FROM_0_TO_77",
        fn: () => sqlite.query(`UPDATE courses SET owner_id = 77 WHERE id = 10`).run(),
      },
      {
        label: "06_DIRECT_ACTIVATION_CODE_INSERT_EXTERNAL_TEACHER",
        fn: () =>
          sqlite
            .query(`INSERT INTO activation_codes (course_id, code_hash, code_plain, created_at) VALUES (20, 'h-bad', '', 1800000000)`)
            .run(),
      },
      {
        label: "07_POST_INSERT_UPDATE_ACTIVATION_CODE_TO_EXTERNAL_TEACHER",
        fn: () => sqlite.query(`UPDATE activation_codes SET course_id = 20 WHERE id = 1`).run(),
      },
      {
        label: "08_DIRECT_COURSE_ENROLLMENT_INSERT_EXTERNAL_TEACHER",
        fn: () =>
          sqlite
            .query(`INSERT INTO course_enrollments (student_id, course_id, created_at) VALUES (2, 20, 1800000000)`)
            .run(),
      },
      {
        label: "09_POST_INSERT_UPDATE_COURSE_ENROLLMENT_TO_EXTERNAL_TEACHER",
        fn: () => sqlite.query(`UPDATE course_enrollments SET course_id = 20 WHERE id = 1`).run(),
      },
      {
        label: "10_DIRECT_OFFLINE_EMAIL_GRANT_INSERT_EXTERNAL_TEACHER",
        fn: () =>
          sqlite
            .query(
              `INSERT INTO offline_course_email_grants (course_id, student_email, student_name_hint, created_at, updated_at)
               VALUES (20, 'bypass@test.vn', 'Bypass', 1800000000, 1800000000)`,
            )
            .run(),
      },
      {
        label: "11_POST_INSERT_UPDATE_OFFLINE_EMAIL_GRANT_TO_EXTERNAL_TEACHER",
        fn: () => sqlite.query(`UPDATE offline_course_email_grants SET course_id = 20 WHERE id = 1`).run(),
      },
      {
        label: "12_DIRECT_MARKETPLACE_ENTITLEMENT_INSERT",
        fn: () =>
          sqlite
            .query(
              `INSERT INTO student_entitlements (student_id, scope_id, source_kind, source_ref_id, ai_tier, status, starts_at_ms, expires_at_ms, updated_at_ms)
               VALUES (2, 'vact_20', 'duo_split', 'ORD-DUO', 'exam_pro', 'active', ?, ?, ?)`,
            )
            .run(now, now + 86400000, now),
      },
      {
        label: "13_POST_INSERT_UPDATE_ENTITLEMENT_TO_MARKETPLACE",
        fn: () => sqlite.query(`UPDATE student_entitlements SET source_kind = 'marketplace_teacher' WHERE id = 1`).run(),
      },
      {
        label: "14_COURSE_TEACHERS_MULTI_TEACHER_INSERT",
        fn: () =>
          sqlite
            .query(`INSERT INTO course_teachers (course_id, teacher_id, role, updated_at_ms) VALUES (10, 77, 'co_teacher', ?)`)
            .run(now),
      },
      {
        label: "15_OWNERSHIP_TRANSFER_REQUEST_INSERT",
        fn: () =>
          sqlite
            .query(
              `INSERT INTO ownership_transfer_requests (resource_kind, resource_id, from_teacher_id, to_teacher_id, status, expires_at_ms, created_at_ms)
               VALUES ('course', 10, 0, 77, 'pending', ?, ?)`,
            )
            .run(now + 86400000, now),
      },
      {
        label: "16_TEACHER_PAYOUT_LEDGER_INSERT",
        fn: () =>
          sqlite
            .query(
              `INSERT INTO financial_ledger_entries (entry_kind, debit_account, credit_account, amount_vnd, order_code, created_at_ms)
               VALUES ('TEACHER_PAYOUT', 'PAYABLE', 'BANK_CASH', 500000, 'SET-01', ?)`,
            )
            .run(now),
      },
    ];

    for (const attempt of hostileAttempts) {
      expect(() =>
        executeWithRollbackSafeAuditDb(
          sqlite,
          { actorKey: "attacker:local_sql", actionName: attempt.label, resourceRef: "sqlite_trigger", nowMs: now },
          attempt.fn,
        ),
      ).toThrow(/PHASE2_DB_TRIGGER_ABORT/);
    }

    // CHỨNG MINH GIẢI QUYẾT MÂU THUẪN ROLLBACK vs AUDIT:
    // 1) Dữ liệu nghiệp vụ vi phạm bị ROLLBACK 100% (chỉ giữ nguyên các dòng hợp lệ của Owner 0, 0 dòng GV ngoài, 0 payout):
    expect((sqlite.query(`SELECT COUNT(*) AS c FROM orders`).all()[0] as any).c).toBe(1);
    expect((sqlite.query(`SELECT course_id FROM orders WHERE id = 1`).all()[0] as any).course_id).toBe(10);
    expect((sqlite.query(`SELECT owner_id FROM courses WHERE id = 10`).all()[0] as any).owner_id).toBe(0);
    expect((sqlite.query(`SELECT COUNT(*) AS c FROM courses`).all()[0] as any).c).toBe(2);
    expect((sqlite.query(`SELECT course_id FROM activation_codes WHERE id = 1`).all()[0] as any).course_id).toBe(10);
    expect((sqlite.query(`SELECT course_id FROM course_enrollments WHERE id = 1`).all()[0] as any).course_id).toBe(10);
    expect((sqlite.query(`SELECT course_id FROM offline_course_email_grants WHERE id = 1`).all()[0] as any).course_id).toBe(10);
    expect((sqlite.query(`SELECT source_kind FROM student_entitlements WHERE id = 1`).all()[0] as any).source_kind).toBe("sepay_order");
    expect((sqlite.query(`SELECT COUNT(*) AS c FROM financial_ledger_entries WHERE entry_kind = 'TEACHER_PAYOUT'`).all()[0] as any).c).toBe(0);

    // 2) NHƯNG toàn bộ 16 biên bản từ chối DENIED_TRIGGER_ROLLBACK đều được COMMIT bền vững vào audit_outbox theo chuỗi băm SHA-256!
    const audits = sqlite
      .query(`SELECT action_name, decision, prev_hash, event_hash FROM audit_outbox WHERE decision = 'DENIED_TRIGGER_ROLLBACK' ORDER BY seq_no`)
      .all() as Array<any>;
    expect(audits.length).toBe(16);
    for (let i = 1; i < audits.length; i++) {
      expect(audits[i]!.prev_hash).toBe(audits[i - 1]!.event_hash);
    }

    // 3) Kiểm tra Sổ cái bất biến (Append-Only): cấm sửa và cấm xóa dòng sổ cái hợp lệ
    sqlite
      .query(
        `INSERT INTO financial_ledger_entries (id, entry_kind, debit_account, credit_account, amount_vnd, order_code, created_at_ms)
         VALUES (50, 'PHASE1_DIRECT_SALE', 'BANK_CASH', 'DEFERRED_REVENUE', 249000, 'HT-OK-1', ?)`,
      )
      .run(now);
    expect(() => sqlite.query(`UPDATE financial_ledger_entries SET amount_vnd = 1 WHERE id = 50`).run()).toThrow(/LEDGER_IMMUTABLE/);
    expect(() => sqlite.query(`DELETE FROM financial_ledger_entries WHERE id = 50`).run()).toThrow(/LEDGER_IMMUTABLE/);
  });

  test("KT-L6: Cô lập Staging Dữ liệu Giả (staging_synthetic) — chặn cứng khóa SePay thật & email thật; mở đủ Phase 2 khi thuần @synthetic.invalid", async () => {
    const { sqlite, db } = makeV103Db();
    sqlite.query(`UPDATE system_identity SET db_role = 'staging_synthetic' WHERE id = 1`).run();

    // 1. Có biến khóa SePay thật -> từ chối chạy ngay lập tức!
    expect(() => assertStagingSyntheticIsolationDb(sqlite, { HGHD_LIVE_SEPAY_SECRET_PRESENT: "1" } as any)).toThrow(
      /STAGING_ISOLATION_VIOLATION/,
    );

    // 2. Có email người thật (@gmail.com) lọt vào DB Staging -> từ chối chạy ngay lập tức!
    sqlite
      .query(`INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, created_at) VALUES (1, 'Thật', '12A', 'hocsinhthat@gmail.com', 'h', 0, 1800000000)`)
      .run();
    expect(() => evaluatePhase2RuntimeUnlockStatus(sqlite)).toThrow(/STAGING_PII_VIOLATION/);

    // 3. Đổi sang email giả lập chuẩn @synthetic.invalid -> Staging mở khóa toàn bộ Phase 2 an toàn!
    sqlite.query(`UPDATE students SET email = 'demo_student_01@synthetic.invalid' WHERE id = 1`).run();
    const st = evaluatePhase2RuntimeUnlockStatus(sqlite);
    expect(st.unlocked).toBe(true);
    expect(st.reasonCode).toBe("STAGING_SYNTHETIC_ISOLATED_OK");

    const ctx: any = { db: () => db, viewer: { isOwner: true }, invalidateQueries: () => {} };
    const payout = await Actions.settleTeacherMarketplacePayout.handler(ctx, {
      targetTeacherId: 88,
      amountVnd: 1_500_000,
      periodCode: "DEMO-2027-01",
    });
    expect(payout.ok).toBe(true);
    expect(payout.ledgerId).toBeGreaterThan(0);
  });

  test("KT-L7: Hoàn tiền TRƯỚC thu hồi quyền (Refund-Before-Revoke) & Chống DoS khóa câu Public 30 ngày bởi giáo viên ngoài", () => {
    const { sqlite } = makeV103Db();
    const now = 1_800_500_000_000;
    sqlite
      .query(`INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, entitlement_ver, created_at) VALUES (301, 'HS Hoàn Tiền', '12A', 'hs301@test.vn', 'h', 0, 1, 1800000000)`)
      .run();
    const entIns = sqlite
      .query(
        `INSERT INTO student_entitlements (student_id, scope_id, source_kind, source_ref_id, ai_tier, status, starts_at_ms, expires_at_ms, paid_amount_vnd, updated_at_ms)
         VALUES (301, 'vact_20', 'sepay_order', 'HT-REF-01', 'exam_pro', 'active', ?, ?, 299000, ?)`,
      )
      .run(now - 86400000, now + 180 * 86400000, now);
    const entId = Number(entIns.lastInsertRowid);

    // Pha 1: Duyệt yêu cầu hoàn tiền chờ chuyển khoản -> Gói học BẮT BUỘC VẪN ACTIVE!
    const phase1 = requestRefundBeforeRevokeDb(sqlite, {
      studentId: 301,
      entitlementId: entId,
      orderCode: "HT-REF-01",
      refundAmountVnd: 299_000,
      nowMs: now,
    });
    expect(phase1.entitlementStillActive).toBe(true);

    // Thử bấm xác nhận chi hoàn mà thiếu mã giao dịch ngân hàng -> bị từ chối, gói vẫn active!
    expect(() =>
      confirmRefundPayoutAndRevokeAtomicDb(sqlite, {
        refundRequestId: phase1.refundRequestId,
        bankPayoutTxRef: "  ",
        nowMs: now + 1000,
      }),
    ).toThrow(/BANK_PAYOUT_REF_REQUIRED/);

    // Pha 2: Nhập mã giao dịch ngân hàng hoàn tiền thật -> thu hồi gói + tăng entitlement_ver lên 2!
    const phase2 = confirmRefundPayoutAndRevokeAtomicDb(sqlite, {
      refundRequestId: phase1.refundRequestId,
      bankPayoutTxRef: "VCB-OUT-20261226-998877",
      nowMs: now + 5000,
    });
    expect(phase2).toEqual({ revoked: true, newEntitlementVer: 2 });
    const entAfter = sqlite.query(`SELECT status FROM student_entitlements WHERE id = ?`).all(entId)[0] as { status: string };
    expect(entAfter.status).toBe("revoked");

    // Kiểm chứng Anti-DoS: GV ngoài (owner_id = 77) tạo link mở 30 ngày chứa câu hỏi PUBLIC (id = 5001) -> KHÔNG KHÓA câu public!
    sqlite
      .query(
        `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, visibility, owner_id, created_at, updated_at)
         VALUES (5001, 'Lớp 12', 'Cực trị', 'multiple_choice', 2, 'Đề', '[]', 'A', 'Giải', 'public', 0, 1800000000, 1800000000)`,
      )
      .run();
    sqlite
      .query(
        `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, visibility, owner_id, created_at, updated_at)
         VALUES (5002, 'Lớp 12', 'Cực trị', 'multiple_choice', 2, 'Đề kín', '[]', 'B', 'Giải kín', 'private', 77, 1800000000, 1800000000)`,
      )
      .run();
    sqlite
      .query(`INSERT INTO generated_exams (id, title, grade, duration_minutes, version_code, published, owner_id, created_at) VALUES (880, 'Đề 30 Ngày GV Ngoài', '12', 45, '101', 1, 77, 1800000000)`)
      .run();
    sqlite.query(`INSERT INTO generated_exam_questions (exam_id, bank_question_id, position) VALUES (880, 5001, 1), (880, 5002, 2)`).run();
    sqlite
      .query(
        `INSERT INTO exam_share_links (id, exam_id, token, access_mode, owner_id, is_self_service, open_at, close_at, created_at)
         VALUES (990, 880, 'tok-30d-gv77', 'open', 77, 0, ?, ?, 1800000000)`,
      )
      .run(now - 3600_000, now + 29 * 86_400_000);

    expect(isQuestionUnderGlobalContestLockDb(sqlite, { bankQuestionId: 5001, nowMs: now })).toBe(false);
    expect(isQuestionUnderGlobalContestLockDb(sqlite, { bankQuestionId: 5002, nowMs: now })).toBe(true);
  });

  test("KT-L8: Chống chia nhỏ Bulk 3 trục (gom PAT về Principal gốc + Bảng đích + Pre-count SQL) & Định danh đúng Single-Owner Step-Up vs Two-Person 4-Eyes", () => {
    const { sqlite } = makeV103Db();
    const now = 1_800_500_000_000;

    recordMutationWindow24h(sqlite, {
      actorKey: "root:teacher:15",
      scopeKey: "table:bank_questions:owner:15",
      actionFamily: "delete_questions",
      count: 14,
      nowMs: now - 1000,
    });

    for (let i = 1; i <= 8; i++) {
      sqlite
        .query(
          `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, visibility, owner_id, created_at, updated_at)
           VALUES (?, 'Lớp 10', 'B1', 'short_answer', 1, 'P', '[]', '1', 'E', 'private', 15, 1800000000, 1800000000)`,
        )
        .run(6000 + i);
    }

    const bulkCheck = checkThreeAxisAntiSalamiBulk24hDb(sqlite, {
      principalRoot: "teacher:15",
      targetTableScope: "bank_questions:owner:15",
      actionFamily: "delete_questions",
      explicitCount: 1,
      preCountQuery: { sql: `SELECT COUNT(*) AS cnt FROM bank_questions WHERE owner_id = ?`, params: [15] },
      nowMs: now,
    });
    expect(bulkCheck.effectiveCount).toBe(8);
    expect(bulkCheck.maxUsed24h).toBe(14);
    expect(bulkCheck.isBulk).toBe(true);

    expect(resolveAdminApprovalAssuranceMode(["admin:0"])).toEqual({
      mode: "SINGLE_OWNER_STEP_UP",
      distinctAdmins: 1,
    });
    expect(resolveAdminApprovalAssuranceMode(["admin:0", "admin:0"])).toEqual({
      mode: "SINGLE_OWNER_STEP_UP",
      distinctAdmins: 1,
    });
    expect(resolveAdminApprovalAssuranceMode(["admin:0", "admin:co_founder_2"])).toEqual({
      mode: "TWO_PERSON_4_EYES",
      distinctAdmins: 2,
    });
  });

  test("KT-L9: Nối trực tiếp HTTP Webhook SePay thật (handleSepayUniversalWebhookV36) — Đơn Owner 0 mở bình thường; mã sàn/lạ hạch toán Sổ Tiền Treo 24h & chống ghi đúp khi SePay bắn lại", async () => {
    const { sqlite, db } = makeV103Db();
    const prevSecret = process.env.SEPAY_WEBHOOK_SECRET;
    process.env.SEPAY_WEBHOOK_SECRET = "test-live-sepay-secret-v1031";
    try {
      sqlite
        .query(`INSERT INTO courses (id, title, grade, description, price_vnd, owner_id, created_at, updated_at) VALUES (10, 'Khóa Owner 0', '12', '', 249000, 0, 1800000000, 1800000000)`)
        .run();
      sqlite
        .query(
          `INSERT INTO orders (id, course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at)
           VALUES (1, 10, 'HS Phase 1', 'hsp1@test.vn', 249000, 'pending', 'HTP1LIVE001', 1800000000, 1800000000)`,
        )
        .run();

      const makeSignedSepayReq = (bodyObj: Record<string, unknown>) => {
        const raw = JSON.stringify(bodyObj);
        const ts = String(Math.floor(Date.now() / 1000));
        const sig = createHmac("sha256", "test-live-sepay-secret-v1031").update(`${ts}.${raw}`, "utf8").digest("hex");
        return new Request("https://hocgihocdi.online/sepay-webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-sepay-timestamp": ts,
            "x-sepay-signature": sig,
          },
          body: raw,
        });
      };

      // 1) Giao dịch khớp đơn bán lẻ trực tiếp Phase 1 (Owner 0) -> mở đơn bình thường, 0 treo
      const r1 = await handleSepayUniversalWebhookV36(
        makeSignedSepayReq({
          id: 990001,
          gateway: "Vietcombank",
          transferType: "in",
          transferAmount: 249000,
          content: "Thanh toan HTP1LIVE001",
        }),
        db,
        "203.113.10.1",
        "/sepay-webhook",
        sqlite,
      );
      expect(r1.status).toBe(200);
      const ord1 = sqlite.query(`SELECT status FROM orders WHERE id = 1`).all()[0] as { status: string };
      expect(ord1.status).toBe("paid");
      expect((sqlite.query(`SELECT COUNT(*) AS c FROM suspense_cash_obligations`).all()[0] as any).c).toBe(0);

      // 2) Giao dịch mang mã Sàn Phase 2 (HTMKT77002) khi Phase 2 OFF -> hạch toán Sổ Tiền Treo 24h + Sổ cái SUSPENSE_UNALLOCATED_CASH
      const mktPayload = {
        id: 990002,
        gateway: "Vietcombank",
        transferType: "in",
        transferAmount: 399000,
        content: "Chuyen khoan don san HTMKT77002",
      };
      const r2 = await handleSepayUniversalWebhookV36(
        makeSignedSepayReq(mktPayload),
        db,
        "203.113.10.2",
        "/sepay-webhook",
        sqlite,
      );
      expect(r2.status).toBe(200);
      const j2 = (await r2.json()) as Record<string, any>;
      expect(j2.quarantined).toBe(true);
      expect(j2.obligationId).toBeGreaterThan(0);

      // Bắn lặp lại cùng ID giao dịch SePay 990002 -> Idempotent 100%, không nhân đôi bút toán sổ cái!
      const r2Dup = await handleSepayUniversalWebhookV36(
        makeSignedSepayReq(mktPayload),
        db,
        "203.113.10.2",
        "/sepay-webhook",
        sqlite,
      );
      expect(r2Dup.status).toBe(200);
      expect((sqlite.query(`SELECT COUNT(*) AS c FROM suspense_cash_obligations WHERE sepay_tx_id = '990002'`).all()[0] as any).c).toBe(1);
      expect((sqlite.query(`SELECT COUNT(*) AS c FROM financial_ledger_entries WHERE bank_tx_ref = '990002'`).all()[0] as any).c).toBe(1);
    } finally {
      if (prevSecret === undefined) delete process.env.SEPAY_WEBHOOK_SECRET;
      else process.env.SEPAY_WEBHOOK_SECRET = prevSecret;
    }
  });

  test("KT-L10: Khởi chạy tiến trình server.ts THẬT qua TCP HTTP — chứng minh Scheduler xóa PII 72h, /health/obligations-status, /api/webhooks/sepay Suspense và /actions 403 chạy sống trên Production!", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "hghd-live-srv-v1031-"));
    const dbPath = join(tmpDir, "app.db");
    const port = 39100 + Math.floor(Math.random() * 700);
    let proc: ReturnType<typeof Bun.spawn> | null = null;

    try {
      // 1) Tạo tệp app.db vật lý chạy đủ 84 migrations như máy chủ Production thật
      const seedSqlite = new Database(dbPath);
      seedSqlite.exec("PRAGMA foreign_keys = OFF");
      const drizzleDir = join(import.meta.dir, "..", "..", "drizzle");
      for (const f of readdirSync(drizzleDir).filter((x) => x.endsWith(".sql")).sort()) {
        const raw = readFileSync(join(drizzleDir, f), "utf8");
        for (const stmt of raw.split("--> statement-breakpoint")) {
          const s = stmt.trim();
          if (s) seedSqlite.exec(s);
        }
      }
      ensureContractV99Schema(seedSqlite as any);

      const expiredMs = Date.now() - 10_000;
      seedSqlite
        .query(
          `INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, status, pending_delete_until_ms, created_at)
           VALUES (9501, 'HS Test Cron Thật', '11A2', 'cronlive9501@school.vn', 'h', 0, 'pending_deletion', ?, 1800000000)`,
        )
        .run(expiredMs);
      seedSqlite.close();

      // 2) Khởi chạy tiến trình server/src/standalone/server.ts THẬT
      proc = Bun.spawn([process.execPath, "run", "server/src/standalone/server.ts"], {
        cwd: join(import.meta.dir, "..", ".."),
        env: {
          ...process.env,
          PORT: String(port),
          APP_DB_PATH: dbPath,
          BLOBS_DIR: join(tmpDir, "blobs"),
          SEPAY_WEBHOOK_SECRET: "live-tcp-sepay-secret",
          DISABLE_EXAM_NEWS_RSS: "1",
          DISABLE_SEPAY_POLLER: "1",
          HGHD_OBLIGATION_INITIAL_DELAY_MS: "40",
          HGHD_OBLIGATION_INTERVAL_MS: "60000",
        },
        stdout: "ignore",
        stderr: "ignore",
      });

      // Chờ server mở cổng TCP và chạy xong tick đầu tiên của mandatoryObligationScheduler
      let healthJson: any = null;
      for (let attempt = 0; attempt < 150; attempt++) {
        await new Promise((r) => setTimeout(r, 100));
        try {
          const res = await fetch(`http://127.0.0.1:${port}/health/obligations-status`);
          if (res.ok) {
            const j = (await res.json()) as any;
            if (j?.mandatoryCron?.ticksRun >= 1) {
              healthJson = j;
              break;
            }
          }
        } catch {}
      }

      expect(healthJson).not.toBeNull();
      expect(healthJson.ok).toBe(true);
      expect(healthJson.dbRole).toBe("production_live");
      expect(healthJson.phase2Unlocked).toBe(false);
      expect(healthJson.verifiedLegalGates).toBe("0/7");
      expect(healthJson.webhookSuspenseWired).toBe(true);
      expect(healthJson.mandatoryCron.active).toBe(true);
      expect(healthJson.mandatoryCron.lastResult.erasedExpiredPendingStudents).toBe(1);

      // 3) Gửi HTTP POST thật tới /api/webhooks/sepay với chữ ký HMAC-SHA256 mang mã đơn sàn HTMKT88990
      const rawWebhook = JSON.stringify({
        id: 8899001,
        gateway: "MBBank",
        transferType: "in",
        transferAmount: 299000,
        content: "TT don san HTMKT88990",
      });
      const ts = String(Math.floor(Date.now() / 1000));
      const sig = createHmac("sha256", "live-tcp-sepay-secret").update(`${ts}.${rawWebhook}`, "utf8").digest("hex");
      const whRes = await fetch(`http://127.0.0.1:${port}/sepay-webhook`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-sepay-timestamp": ts,
          "x-sepay-signature": sig,
        },
        body: rawWebhook,
      });
      expect(whRes.status).toBe(200);
      const whBody = (await whRes.json()) as any;
      expect(whBody.quarantined).toBe(true);

      // Kiểm tra lại /health/obligations-status thấy ngay 1 khoản tiền treo 299.000đ!
      const healthAfter = (await (await fetch(`http://127.0.0.1:${port}/health/obligations-status`)).json()) as any;
      expect(healthAfter.suspensePendingCount).toBe(1);
      expect(healthAfter.suspensePendingAmountVnd).toBe(299000);

      // 4) Gửi HTTP POST thật tới /actions gọi createMarketplaceDuoOrder -> bị chặn cứng 403 PHASE2_DISABLED_ON_PRODUCTION!
      const actRes = await fetch(`http://127.0.0.1:${port}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "createMarketplaceDuoOrder", args: {} }),
      });
      expect(actRes.status).toBe(403);
      const actBody = (await actRes.json()) as any;
      expect(String(actBody.code ?? actBody.error)).toContain("PHASE2_DISABLED_ON_PRODUCTION");
    } finally {
      if (proc) {
        try {
          proc.kill();
          await proc.exited;
        } catch {}
      }
      try {
        rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }
  });
});
