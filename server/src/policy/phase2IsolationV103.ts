// Hợp đồng Kỹ thuật & Gói Bằng Chứng Thực Thi v10.3
// - Tắt cứng Phase 2 trên Production (0 mở sàn, 0 GV bán thật, 0 HS sàn, 0 tiền đa bên)
// - Ghi biên bản Audit ngoài giao dịch bị Rollback (Out-of-Band Rejection Audit)
// - Giữ sống 24/7 Cron xóa PII 72h & Hoàn tiền 2 pha (Refund-Before-Revoke) + Sổ tiền treo SePay (Suspense)
// - Chống chia nhỏ Bulk 3 trục (Principal gốc + Bảng đích + Pre-count BEGIN IMMEDIATE)
// - Tách bạch Single-Owner Step-Up Auth (W3C WebAuthn CBOR) với Two-Person 4-Eyes (>= 2 Admin độc lập)

import { createPublicKey, verify as edVerify } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { sha256HexSync } from "./cryptoApprovalAndBulk";
import { scrubDynamicStudentPiiAndRecordTombstoneDb } from "./kmsAndLifecycle";

export const FROZEN_METRICS_V103 = {
  migrationsBaseline8edebfd: 79,
  migrationsTotalV103: 84, // 0001..0084 (79 gốc + 5 additive)
  actionsBaseline8edebfd: 328,
  actionsDeletedPhase0: 1, // getPendingLoginCode
  actionsAddedPhase0And1: 4, // listPendingClassJoinRequests, revokeAllMySessions, requestGradeChange, manageCliPat
  actionsActiveOnProduction: 331, // 328 - 1 + 4
  actionsPhase2StagingOnly: 11,
  actionsTotalInRepository: 342, // 331 + 11
  bankTotalQuestions: 27_637,
  bankApprovedRound2: 26_546, // 26_475 PASS + 71 PASS_AUTOFIXED
  bankQuarantinedRound2: 1_091, // 441 FLAGGED_P0 + 650 FLAGGED_P1
  matrix4x4: {
    public_free: { PASS: 63, PASS_AUTOFIXED: 0, FLAGGED_P0: 1, FLAGGED_P1: 4, total: 68 },
    public: { PASS: 19_481, PASS_AUTOFIXED: 71, FLAGGED_P0: 372, FLAGGED_P1: 590, total: 20_514 },
    enrolled: { PASS: 1_791, PASS_AUTOFIXED: 0, FLAGGED_P0: 21, FLAGGED_P1: 52, total: 1_864 },
    private: { PASS: 5_140, PASS_AUTOFIXED: 0, FLAGGED_P0: 47, FLAGGED_P1: 4, total: 5_191 },
  },
} as const;

export const PHASE2_GATED_ACTIONS_11 = new Set<string>([
  "manageCourseTeachers",
  "initiateOwnershipTransfer",
  "acceptOwnershipTransfer",
  "pauseEntitlementLeave",
  "resumeEntitlementLeave",
  "createApprovalPlan",
  "listApprovalTickets",
  "signApprovalTicketWebAuthn",
  "executeApprovedPlan",
  "createMarketplaceDuoOrder",
  "settleTeacherMarketplacePayout",
]);

type RawSqliteLike = {
  exec: (sql: string) => void;
  query: (sql: string) => { all: (...params: any[]) => any[]; run: (...params: any[]) => any };
};

/**
 * Ghi biên bản từ chối bảo mật ở MỘT GIAO DỊCH ĐỘC LẬP NGOÀI GIAO DỊCH NGHIỆP VỤ VỪA BỊ ROLLBACK!
 * Giải quyết triệt để mâu thuẫn: khi SQLite Trigger `RAISE(ABORT)` làm `ROLLBACK` giao dịch ghi đơn/quyền sàn,
 * bằng chứng vi phạm vẫn được `COMMIT` bền vững vào `audit_outbox` với chuỗi hash liên tục!
 */
export function recordOutOfBandRejectionAuditDb(
  rawSqlite: RawSqliteLike,
  opts: {
    actorKey: string;
    actionName: string;
    resourceRef: string;
    decisionCode: string;
    detail: string;
    nowMs?: number;
  },
): { seqNo: number; eventHash: string } {
  const nowMs = opts.nowMs ?? Date.now();
  const last = rawSqlite
    .query(`SELECT event_hash FROM audit_outbox ORDER BY seq_no DESC LIMIT 1`)
    .all()[0] as { event_hash?: string } | undefined;
  const prevHash = last?.event_hash ?? "GENESIS_V103";
  const eventHash = sha256HexSync(
    `${prevHash}|${nowMs}|${opts.actorKey}|${opts.actionName}|${opts.decisionCode}|${opts.detail}`,
  );
  const res = rawSqlite
    .query(
      `INSERT INTO audit_outbox (
        occurred_at_ms, actor_key, action_name, sensitivity, scope, resource_ref,
        decision, plan_hash, prev_hash, event_hash, worm_receipt
      ) VALUES (?, ?, ?, 'S3_CHILD_PII_FIN', 'SC_CROSS_OWNER', ?, ?, '', ?, ?, ?)`,
    )
    .run(
      nowMs,
      opts.actorKey,
      opts.actionName,
      opts.resourceRef,
      opts.decisionCode,
      prevHash,
      eventHash,
      opts.detail.slice(0, 240),
    );
  return { seqNo: Number(res.lastInsertRowid ?? 0), eventHash };
}

/**
 * Bọc một thao tác ghi DB có nguy cơ đụng SQLite Trigger:
 * Nếu Trigger `RAISE(ABORT)` -> `ROLLBACK` sạch 100% biến đổi nghiệp vụ, SAU ĐÓ ghi `recordOutOfBandRejectionAuditDb` ở giao dịch mới rồi ném lại lỗi!
 */
export function executeWithRollbackSafeAuditDb<T>(
  rawSqlite: RawSqliteLike,
  meta: { actorKey: string; actionName: string; resourceRef: string; nowMs?: number },
  fn: () => T,
): T {
  rawSqlite.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    rawSqlite.exec("COMMIT");
    return out;
  } catch (err) {
    try {
      rawSqlite.exec("ROLLBACK");
    } catch {
      // SQLite ON CONFLICT ABORT / RAISE(ABORT) leaves tx active or rolled back; safe ignore
    }
    const msg = err instanceof Error ? err.message : String(err);
    recordOutOfBandRejectionAuditDb(rawSqlite, {
      actorKey: meta.actorKey,
      actionName: meta.actionName,
      resourceRef: meta.resourceRef,
      decisionCode: msg.includes("PHASE2_DB_TRIGGER_ABORT") ? "DENIED_TRIGGER_ROLLBACK" : "DENIED_MUTATION_ROLLBACK",
      detail: msg,
      nowMs: meta.nowMs,
    });
    throw err;
  }
}

export interface SignedPhase2ActivationManifest {
  readonly legalEntityName: string;
  readonly enterpriseTaxCode: string;
  readonly moitMarketplaceRegNo: string;
  readonly gatesSha256Concat: string;
  readonly issuedAtMs: number;
  readonly signatureB64Url: string;
}

/**
 * Kiểm định mở khóa Phase 2 trên Production:
 * - Mặc định Fail-Closed (`unlocked: false`) kể cả khi `.env` bị đặt nhầm `HGHD_ALLOW_PROD_PHASE2=1`!
 * - Chỉ mở trên `staging_synthetic` (khi đã cô lập khỏi khóa SePay thật và PII thật),
 *   HOẶC trên `production_live` khi thỏa đồng thời:
 *   (1) `HGHD_ALLOW_PROD_PHASE2 === '1'`
 *   (2) Đủ `7/7` dòng trong `phase2_readiness_gates` đạt `status = 'VERIFIED'` với `dossier_ref` và `evidence_pdf_sha256` (64 ký tự hex) khác rỗng
 *   (3) Tệp biên bản ký số `/etc/hghd/phase2_activation_manifest.json` được ký bằng Khóa riêng Pháp chế Offline (Ed25519 Public Key ghim cứng, Private Key không nằm trên server/repo)
 *   (4) `system_identity.phase2_prod_unlocked === 1`
 */
export function evaluatePhase2RuntimeUnlockStatus(
  rawSqlite: RawSqliteLike,
  opts?: {
    envAllowProdPhase2?: string;
    manifestPath?: string;
    pinnedLegalGovernanceEd25519PubPem?: string;
  },
): {
  unlocked: boolean;
  dbRole: "production_live" | "staging_synthetic";
  verifiedGatesCount: number;
  reasonCode: string;
} {
  const idRow = rawSqlite
    .query(`SELECT db_role, phase2_prod_unlocked FROM system_identity WHERE id = 1 LIMIT 1`)
    .all()[0] as { db_role?: string; phase2_prod_unlocked?: number } | undefined;

  const dbRole = idRow?.db_role === "staging_synthetic" ? "staging_synthetic" : "production_live";

  const gates = rawSqlite
    .query(`SELECT gate_code, dossier_ref, approved_at_ms, evidence_pdf_sha256, status FROM phase2_readiness_gates ORDER BY gate_code`)
    .all() as Array<{
    gate_code: string;
    dossier_ref: string | null;
    approved_at_ms: number | null;
    evidence_pdf_sha256: string | null;
    status: string;
  }>;

  const verifiedGates = gates.filter(
    (g) =>
      g.status === "VERIFIED" &&
      Boolean(g.dossier_ref && g.dossier_ref.trim().length >= 4) &&
      typeof g.approved_at_ms === "number" &&
      g.approved_at_ms > 0 &&
      Boolean(g.evidence_pdf_sha256 && /^[a-f0-9]{64}$/i.test(g.evidence_pdf_sha256)),
  );

  if (dbRole === "staging_synthetic") {
    assertStagingSyntheticIsolationDb(rawSqlite);
    return {
      unlocked: true,
      dbRole,
      verifiedGatesCount: verifiedGates.length,
      reasonCode: "STAGING_SYNTHETIC_ISOLATED_OK",
    };
  }

  // Trên production_live: kiểm tra tuần tự từng chốt độc lập
  const envFlag = opts?.envAllowProdPhase2 ?? process.env.HGHD_ALLOW_PROD_PHASE2 ?? "0";
  if (envFlag !== "1") {
    return { unlocked: false, dbRole, verifiedGatesCount: verifiedGates.length, reasonCode: "PROD_DEFAULT_OFF" };
  }
  if (verifiedGates.length < 7) {
    return {
      unlocked: false,
      dbRole,
      verifiedGatesCount: verifiedGates.length,
      reasonCode: `PROD_LEGAL_GATES_INCOMPLETE_${verifiedGates.length}_OF_7`,
    };
  }
  if (Number(idRow?.phase2_prod_unlocked ?? 0) !== 1) {
    return { unlocked: false, dbRole, verifiedGatesCount: verifiedGates.length, reasonCode: "PROD_DB_IDENTITY_LOCKED" };
  }

  const mPath = opts?.manifestPath ?? process.env.HGHD_PHASE2_MANIFEST_PATH ?? "/etc/hghd/phase2_activation_manifest.json";
  const pubPem = opts?.pinnedLegalGovernanceEd25519PubPem ?? process.env.HGHD_LEGAL_GOVERNANCE_PUBKEY_PEM ?? "";
  if (!pubPem || !existsSync(mPath)) {
    return { unlocked: false, dbRole, verifiedGatesCount: verifiedGates.length, reasonCode: "PROD_SIGNED_MANIFEST_MISSING" };
  }

  try {
    const manifest = JSON.parse(readFileSync(mPath, "utf8")) as SignedPhase2ActivationManifest;
    const expectedConcat = sha256HexSync(verifiedGates.map((g) => `${g.gate_code}:${g.evidence_pdf_sha256}`).join("|"));
    if (manifest.gatesSha256Concat !== expectedConcat) {
      return { unlocked: false, dbRole, verifiedGatesCount: verifiedGates.length, reasonCode: "PROD_MANIFEST_HASH_MISMATCH" };
    }
    const payload = Buffer.from(
      `${manifest.legalEntityName}|${manifest.enterpriseTaxCode}|${manifest.moitMarketplaceRegNo}|${manifest.gatesSha256Concat}|${manifest.issuedAtMs}`,
      "utf8",
    );
    const ok = edVerify(null, payload, createPublicKey(pubPem), Buffer.from(manifest.signatureB64Url, "base64url"));
    if (!ok) {
      return { unlocked: false, dbRole, verifiedGatesCount: verifiedGates.length, reasonCode: "PROD_MANIFEST_BAD_SIGNATURE" };
    }
  } catch {
    return { unlocked: false, dbRole, verifiedGatesCount: verifiedGates.length, reasonCode: "PROD_MANIFEST_INVALID" };
  }

  return { unlocked: true, dbRole, verifiedGatesCount: 7, reasonCode: "PROD_ALL_7_GATES_AND_MANIFEST_VERIFIED" };
}

/**
 * Cô lập tuyệt đối môi trường Staging Dữ liệu Giả (`staging_synthetic`):
 * - Cấm chạy nếu phát hiện biến môi trường khóa SePay Production thật (`HGHD_LIVE_SEPAY_SECRET_PRESENT=1`).
 * - Cấm chứa bất kỳ email học sinh hoặc giáo viên nào ngoài tên miền giả lập `@synthetic.invalid` (0 gửi nhầm email ra người thật!).
 */
export function assertStagingSyntheticIsolationDb(rawSqlite: RawSqliteLike, env: NodeJS.ProcessEnv = process.env): void {
  if (env.HGHD_LIVE_SEPAY_SECRET_PRESENT === "1") {
    throw new Error("STAGING_ISOLATION_VIOLATION: Cam nap khoa SePay Production that vao moi truong Staging!");
  }
  const nonSyntheticStudent = rawSqlite
    .query(`SELECT email FROM students WHERE email IS NOT NULL AND trim(email) != '' AND lower(email) NOT LIKE '%@synthetic.invalid' LIMIT 1`)
    .all()[0] as { email?: string } | undefined;
  if (nonSyntheticStudent?.email) {
    throw new Error(`STAGING_PII_VIOLATION: Phat hien email hoc sinh khong phai du lieu gia: ${nonSyntheticStudent.email}`);
  }
  const nonSyntheticTeacher = rawSqlite
    .query(`SELECT email FROM teachers WHERE email IS NOT NULL AND trim(email) != '' AND lower(email) NOT LIKE '%@synthetic.invalid' LIMIT 1`)
    .all()[0] as { email?: string } | undefined;
  if (nonSyntheticTeacher?.email) {
    throw new Error(`STAGING_PII_VIOLATION: Phat hien email giao vien khong phai du lieu gia: ${nonSyntheticTeacher.email}`);
  }
}

/**
 * Máy trạng thái Hoàn Tiền 2 Pha (`Refund-Before-Revoke`):
 * - Pha 1 (`requestRefundBeforeRevokeDb`): Ghi yêu cầu hoàn tiền & bút toán treo `REFUND_PAYABLE_PENDING`,
 *   NHƯNG GIỮ NGUYÊN `student_entitlements.status = 'active'` (học sinh không mất khóa học khi chưa nhận lại tiền!).
 * - Pha 2 (`confirmRefundPayoutAndRevokeAtomicDb`): Chỉ khi có mã giao dịch chi tiền ngân hàng thật (`bankPayoutTxRef`),
 *   mới nguyên tử trong `BEGIN IMMEDIATE`: chốt bút toán `CASH_OUT_REFUND`, chuyển gói sang `'revoked'`, và tăng `entitlement_ver++`!
 */
export function requestRefundBeforeRevokeDb(
  rawSqlite: RawSqliteLike,
  opts: {
    studentId: number;
    entitlementId: number;
    orderCode: string;
    refundAmountVnd: number;
    nowMs: number;
  },
): { refundRequestId: number; entitlementStillActive: boolean } {
  rawSqlite.exec("BEGIN IMMEDIATE");
  try {
    const ent = rawSqlite
      .query(`SELECT id, status FROM student_entitlements WHERE id = ? AND student_id = ? LIMIT 1`)
      .all(opts.entitlementId, opts.studentId)[0] as { id: number; status: string } | undefined;
    if (!ent || ent.status !== "active") {
      throw new Error("REFUND_INVALID_ENTITLEMENT: Goi hoc khong o trang thai active.");
    }
    const ins = rawSqlite
      .query(
        `INSERT INTO refund_requests_two_phase (student_id, entitlement_id, order_code, refund_amount_vnd, status, requested_at_ms)
         VALUES (?, ?, ?, ?, 'REFUND_PENDING_PAYOUT', ?)`,
      )
      .run(opts.studentId, opts.entitlementId, opts.orderCode, opts.refundAmountVnd, opts.nowMs);
    rawSqlite
      .query(
        `INSERT INTO financial_ledger_entries (entry_kind, debit_account, credit_account, amount_vnd, order_code, note, created_at_ms)
         VALUES ('REFUND_PAYABLE_PENDING', 'DEFERRED_REVENUE', 'REFUND_PAYABLE', ?, ?, 'Giu quyen hoc cho toi khi chi hoan tien that', ?)`,
      )
      .run(opts.refundAmountVnd, opts.orderCode, opts.nowMs);
    rawSqlite.exec("COMMIT");

    const checkEnt = rawSqlite
      .query(`SELECT status FROM student_entitlements WHERE id = ?`)
      .all(opts.entitlementId)[0] as { status: string };
    return {
      refundRequestId: Number(ins.lastInsertRowid ?? 0),
      entitlementStillActive: checkEnt.status === "active",
    };
  } catch (err) {
    try {
      rawSqlite.exec("ROLLBACK");
    } catch {}
    throw err;
  }
}

export function confirmRefundPayoutAndRevokeAtomicDb(
  rawSqlite: RawSqliteLike,
  opts: {
    refundRequestId: number;
    bankPayoutTxRef: string;
    nowMs: number;
  },
): { revoked: true; newEntitlementVer: number } {
  const txRef = opts.bankPayoutTxRef.trim();
  if (txRef.length < 6) {
    throw new Error("BANK_PAYOUT_REF_REQUIRED: Bat buoc nhap ma tham chieu giao dich ngan hang hoan tien that.");
  }
  rawSqlite.exec("BEGIN IMMEDIATE");
  try {
    const reqRow = rawSqlite
      .query(`SELECT * FROM refund_requests_two_phase WHERE id = ? LIMIT 1`)
      .all(opts.refundRequestId)[0] as any;
    if (!reqRow || reqRow.status !== "REFUND_PENDING_PAYOUT") {
      throw new Error("REFUND_REQ_NOT_PENDING");
    }
    rawSqlite
      .query(
        `UPDATE refund_requests_two_phase
            SET status = 'REFUND_PAID_AND_REVOKED', bank_payout_tx_ref = ?, paid_and_revoked_at_ms = ?
          WHERE id = ?`,
      )
      .run(txRef, opts.nowMs, opts.refundRequestId);
    rawSqlite
      .query(
        `UPDATE student_entitlements
            SET status = 'revoked', row_ver = row_ver + 1, updated_at_ms = ?
          WHERE id = ?`,
      )
      .run(opts.nowMs, reqRow.entitlement_id);
    rawSqlite
      .query(`UPDATE students SET entitlement_ver = COALESCE(entitlement_ver, 1) + 1 WHERE id = ?`)
      .run(reqRow.student_id);
    rawSqlite
      .query(
        `INSERT INTO financial_ledger_entries (entry_kind, debit_account, credit_account, amount_vnd, order_code, bank_tx_ref, note, created_at_ms)
         VALUES ('CASH_OUT_REFUND', 'REFUND_PAYABLE', 'BANK_CASH', ?, ?, ?, 'Da chi hoan tien that va thu hoi quyen hoc', ?)`,
      )
      .run(reqRow.refund_amount_vnd, reqRow.order_code, txRef, opts.nowMs);
    rawSqlite.exec("COMMIT");

    const stu = rawSqlite
      .query(`SELECT entitlement_ver FROM students WHERE id = ?`)
      .all(reqRow.student_id)[0] as { entitlement_ver?: number } | undefined;
    return { revoked: true, newEntitlementVer: Number(stu?.entitlement_ver ?? 2) };
  } catch (err) {
    try {
      rawSqlite.exec("ROLLBACK");
    } catch {}
    throw err;
  }
}

/**
 * Cách ly Cron Nghĩa vụ Bắt buộc vs Worker Sàn Đa bên:
 * - Kể cả khi Phase 2 = OFF trên Production, `runMandatoryObligationCronTickDb` VẪN CHẠY 100%:
 *   (1) Xóa sạch PII học sinh hết cửa sổ chờ xóa 72h (`pending_delete_until_ms <= nowMs`)
 *   (2) Thu hồi tự nhiên các gói Phase 1 đã hết hạn (`expires_at_ms <= nowMs`)
 */
export function runMandatoryObligationCronTickDb(
  rawSqlite: RawSqliteLike,
  opts?: { nowMs?: number; tombstonePepper?: string },
): { erasedExpiredPendingStudents: number; expiredEntitlementsSwept: number } {
  const nowMs = opts?.nowMs ?? Date.now();
  const tombstonePepper = opts?.tombstonePepper ?? process.env.HGHD_TOMBSTONE_PEPPER ?? "hghd-prod-tombstone-v103";
  rawSqlite.exec("PRAGMA secure_delete = ON");
  const dueStudents = rawSqlite
    .query(
      `SELECT id, email FROM students
        WHERE status = 'pending_deletion' AND pending_delete_until_ms IS NOT NULL AND pending_delete_until_ms <= ?`,
    )
    .all(nowMs) as Array<{ id: number; email: string | null }>;

  for (const stu of dueStudents) {
    scrubDynamicStudentPiiAndRecordTombstoneDb(rawSqlite, {
      studentId: stu.id,
      studentEmail: stu.email,
      tombstonePepper,
      nowMs,
      wormReceiptSig: "CRON_72H_OBLIGATION",
    });
    rawSqlite.query(`DELETE FROM students WHERE id = ?`).run(stu.id);
  }

  const expRes = rawSqlite
    .query(`UPDATE student_entitlements SET status = 'expired', updated_at_ms = ? WHERE status = 'active' AND expires_at_ms <= ?`)
    .run(nowMs, nowMs);

  return {
    erasedExpiredPendingStudents: dueStudents.length,
    expiredEntitlementsSwept: Number(expRes.changes ?? 0),
  };
}

/**
 * Cách ly Webhook SePay trên Production (KHÔNG BAO GIỜ BỎ QUA MÙ TIỀN THẬT!):
 * - Nếu khớp đơn bán lẻ trực tiếp của Owner (`owner_id = 0`) -> cho phép xử lý mở gói Phase 1.
 * - Nếu mang mã đơn của khóa `owner_id > 0` / tiền tố Sàn / chuyển nhầm -> KHÔNG cấp quyền sàn,
 *   nhưng GHI SỔ TIỀN TREO (`SUSPENSE_UNALLOCATED_CASH`) + tạo nghĩa vụ hoàn trả 24h trong `suspense_cash_obligations`!
 */
export function routeSepayIncomingWithSuspenseQuarantineDb(
  rawSqlite: RawSqliteLike,
  opts: {
    sepayTxId: string;
    orderCodeRaw: string;
    transferAmountVnd: number;
    targetCourseOwnerId: number | null; // null = không khớp đơn nào; 0 = đơn 1 Chủ Phase 1; >0 = đơn GV ngoài
    isPhase2MarketplacePayload?: boolean;
    nowMs?: number;
  },
): { outcome: "ALLOW_PHASE1_FULFILL" | "QUARANTINED_TO_SUSPENSE_24H"; obligationId?: number } {
  const nowMs = opts.nowMs ?? Date.now();
  const status = evaluatePhase2RuntimeUnlockStatus(rawSqlite);
  const isBlockedPhase2OrUnknown =
    opts.targetCourseOwnerId === null ||
    ( !status.unlocked && (opts.targetCourseOwnerId > 0 || Boolean(opts.isPhase2MarketplacePayload)) );

  if (!isBlockedPhase2OrUnknown && opts.targetCourseOwnerId === 0) {
    return { outcome: "ALLOW_PHASE1_FULFILL" };
  }

  const reason =
    opts.targetCourseOwnerId && opts.targetCourseOwnerId > 0
      ? "PHASE2_OFF_EXTERNAL_TEACHER_ORDER"
      : opts.isPhase2MarketplacePayload
        ? "PHASE2_OFF_MARKETPLACE_ORDER"
        : "UNMATCHED_BANK_TRANSFER";

  const prior = rawSqlite
    .query(`SELECT id FROM suspense_cash_obligations WHERE sepay_tx_id = ? LIMIT 1`)
    .all(opts.sepayTxId)[0] as { id?: number } | undefined;
  if (prior?.id) {
    return { outcome: "QUARANTINED_TO_SUSPENSE_24H", obligationId: Number(prior.id) };
  }

  rawSqlite.exec("BEGIN IMMEDIATE");
  try {
    const ins = rawSqlite
      .query(
        `INSERT INTO suspense_cash_obligations (
          sepay_tx_id, order_code_raw, amount_vnd, quarantine_reason, status, received_at_ms, due_refund_by_ms
        ) VALUES (?, ?, ?, ?, 'PENDING_REFUND_24H', ?, ?)`,
      )
      .run(
        opts.sepayTxId,
        opts.orderCodeRaw,
        opts.transferAmountVnd,
        reason,
        nowMs,
        nowMs + 24 * 3600 * 1000,
      );
    rawSqlite
      .query(
        `INSERT INTO financial_ledger_entries (
          entry_kind, debit_account, credit_account, amount_vnd, order_code, bank_tx_ref, note, created_at_ms
        ) VALUES ('SUSPENSE_UNALLOCATED_CASH', 'BANK_CASH', 'SUSPENSE_REFUND_LIABILITY', ?, ?, ?, ?, ?)`,
      )
      .run(opts.transferAmountVnd, opts.orderCodeRaw, opts.sepayTxId, reason, nowMs);
    rawSqlite.exec("COMMIT");
    return { outcome: "QUARANTINED_TO_SUSPENSE_24H", obligationId: Number(ins.lastInsertRowid ?? 0) };
  } catch (err) {
    try {
      rawSqlite.exec("ROLLBACK");
    } catch {}
    throw err;
  }
}

/**
 * Chống chia nhỏ Bulk trên 3 trục đồng thời bên trong `BEGIN IMMEDIATE`:
 * 1) `principalRoot` (gom mọi phiên Web/Mobile + mọi CLI PAT của cùng 1 người)
 * 2) `targetTableScope` (cộng dồn trên bảng tài nguyên đích để 2 tài khoản cùng xóa rải rác cũng bị bắt)
 * 3) `countFilterMatchesSql` (đếm số dòng thật khớp `WHERE` trong DB chứ không tin mảng `ids` từ client)
 */
export function checkThreeAxisAntiSalamiBulk24hDb(
  rawSqlite: RawSqliteLike,
  opts: {
    principalRoot: string; // vd "teacher:15" (bất kể gọi từ PAT thứ mấy!)
    targetTableScope: string; // vd "table:bank_questions:owner:15"
    actionFamily: string;
    explicitCount?: number;
    preCountQuery?: { sql: string; params?: readonly unknown[] };
    nowMs: number;
  },
): { isBulk: boolean; effectiveCount: number; maxUsed24h: number } {
  let effectiveCount = opts.explicitCount ?? 0;
  if (opts.preCountQuery) {
    const row = rawSqlite
      .query(opts.preCountQuery.sql)
      .all(...(opts.preCountQuery.params ?? []))[0] as { cnt?: number } | undefined;
    effectiveCount = Math.max(effectiveCount, Number(row?.cnt ?? 0));
  }
  if (effectiveCount > 20) {
    return { isBulk: true, effectiveCount, maxUsed24h: 0 };
  }
  const cutoff = opts.nowMs - 86_400_000;
  const r1 = rawSqlite
    .query(`SELECT COALESCE(SUM(affected_count), 0) AS u FROM actor_mutation_windows WHERE window_key = ? AND action_family = ? AND committed_at_ms > ?`)
    .all(`root:${opts.principalRoot}`, opts.actionFamily, cutoff)[0] as { u?: number } | undefined;
  const r2 = rawSqlite
    .query(`SELECT COALESCE(SUM(affected_count), 0) AS u FROM actor_mutation_windows WHERE window_key = ? AND action_family = ? AND committed_at_ms > ?`)
    .all(`table:${opts.targetTableScope}`, opts.actionFamily, cutoff)[0] as { u?: number } | undefined;
  const maxUsed24h = Math.max(Number(r1?.u ?? 0), Number(r2?.u ?? 0));
  return {
    isBulk: maxUsed24h + effectiveCount > 20,
    effectiveCount,
    maxUsed24h,
  };
}

/**
 * Định danh chính xác `Single-Owner Step-Up Auth` vs `Two-Person 4-Eyes`:
 * - Khi chỉ có 1 Owner: tuyệt đối KHÔNG được gắn nhãn là `4-Eyes`; trả chế độ `SINGLE_OWNER_STEP_UP`.
 * - Khi yêu cầu bật `TWO_PERSON_4_EYES` trong Phase 2: bắt buộc phải có >= 2 định danh con người độc lập!
 */
export function resolveAdminApprovalAssuranceMode(
  enrolledActiveHumanAdminIds: readonly string[],
): { mode: "SINGLE_OWNER_STEP_UP" | "TWO_PERSON_4_EYES"; distinctAdmins: number } {
  const unique = new Set(enrolledActiveHumanAdminIds.map((x) => x.trim()).filter(Boolean));
  if (unique.size >= 2) {
    return { mode: "TWO_PERSON_4_EYES", distinctAdmins: unique.size };
  }
  return { mode: "SINGLE_OWNER_STEP_UP", distinctAdmins: unique.size };
}

export function extractRawSqliteFromDrizzle(db: unknown, explicitRawSqlite?: unknown): RawSqliteLike | null {
  const candidate = (explicitRawSqlite ?? (db as any)?.$client ?? (db as any)?.session?.client ?? null) as RawSqliteLike | null;
  if (candidate && typeof candidate.exec === "function" && typeof candidate.query === "function") {
    return candidate;
  }
  return null;
}

export function hasSqliteTable(rawSqlite: RawSqliteLike | null, tableName: string): boolean {
  if (!rawSqlite) return false;
  try {
    return Boolean(
      rawSqlite.query(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`).all(tableName)[0],
    );
  } catch {
    return false;
  }
}

export function createMandatoryObligationScheduler(
  rawSqlite: RawSqliteLike,
  opts?: { intervalMs?: number; initialDelayMs?: number; autoStart?: boolean; tombstonePepper?: string },
) {
  const intervalMs = opts?.intervalMs ?? 15 * 60 * 1000;
  const initialDelayMs = opts?.initialDelayMs ?? 1500;
  let ticksRun = 0;
  let lastTickAtMs: number | null = null;
  let lastResult = { erasedExpiredPendingStudents: 0, expiredEntitlementsSwept: 0 };
  let lastError: string | null = null;
  let initTimer: ReturnType<typeof setTimeout> | null = null;
  let loopTimer: ReturnType<typeof setInterval> | null = null;

  const runTickNow = (nowMs = Date.now()) => {
    try {
      if (!hasSqliteTable(rawSqlite, "system_identity")) {
        return lastResult;
      }
      lastResult = runMandatoryObligationCronTickDb(rawSqlite, {
        nowMs,
        tombstonePepper: opts?.tombstonePepper,
      });
      ticksRun += 1;
      lastTickAtMs = nowMs;
      lastError = null;
      return lastResult;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      return lastResult;
    }
  };

  if (opts?.autoStart !== false) {
    initTimer = setTimeout(() => {
      runTickNow();
    }, initialDelayMs);
    if (typeof (initTimer as any)?.unref === "function") (initTimer as any).unref();
    loopTimer = setInterval(() => {
      runTickNow();
    }, intervalMs);
    if (typeof (loopTimer as any)?.unref === "function") (loopTimer as any).unref();
  }

  const stop = () => {
    if (initTimer) clearTimeout(initTimer);
    if (loopTimer) clearInterval(loopTimer);
    initTimer = null;
    loopTimer = null;
  };

  const getHealthSnapshot = () => {
    const p2 = hasSqliteTable(rawSqlite, "system_identity")
      ? evaluatePhase2RuntimeUnlockStatus(rawSqlite)
      : { unlocked: false, dbRole: "production_live" as const, verifiedGatesCount: 0, reasonCode: "NO_IDENTITY_TABLE" };
    const suspenseRow = hasSqliteTable(rawSqlite, "suspense_cash_obligations")
      ? (rawSqlite
          .query(`SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_vnd), 0) AS sum_vnd FROM suspense_cash_obligations WHERE status = 'PENDING_REFUND_24H'`)
          .all()[0] as { cnt?: number; sum_vnd?: number } | undefined)
      : undefined;
    return {
      ok: true,
      dbRole: p2.dbRole,
      phase2Unlocked: p2.unlocked,
      phase2ReasonCode: p2.reasonCode,
      verifiedLegalGates: `${p2.verifiedGatesCount}/7`,
      webhookSuspenseWired: true,
      suspensePendingCount: Number(suspenseRow?.cnt ?? 0),
      suspensePendingAmountVnd: Number(suspenseRow?.sum_vnd ?? 0),
      mandatoryCron: {
        active: loopTimer !== null || ticksRun > 0,
        intervalMs,
        ticksRun,
        lastTickAtMs,
        lastResult,
        lastError,
      },
    };
  };

  return { runTickNow, stop, getHealthSnapshot };
}
