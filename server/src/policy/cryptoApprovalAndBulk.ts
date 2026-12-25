// Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 — Ký Số Bất Đối Xứng plan_hash (ES256 + Ed25519), Chống Chia Nhỏ Bulk 24h & T2 BEGIN IMMEDIATE
import { createHash, createPublicKey, createSign, createVerify, generateKeyPairSync, randomBytes, sign as edSign, verify as edVerify } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export const BULK_RECORD_THRESHOLD = 20;
export const SLIDING_WINDOW_24H_MS = 86_400_000;
export const PLAN_MAX_TTL_MS = 10 * 60 * 1000; // 10 phút cứng
export const BREAK_GLASS_REVIEW_SLA_MS = 24 * 3600 * 1000; // 24 giờ hậu kiểm

export interface PlanTargetFreeze {
  readonly id: number;
  readonly row_ver: number;
  readonly row_sha256: string;
}

export interface CanonicalExecutionPlanV99 {
  readonly env_id: string;
  readonly migration_head: string;
  readonly action: string;
  readonly canonical_params: Record<string, unknown>;
  readonly targets: readonly PlanTargetFreeze[];
  readonly requester_id: string;
  readonly approver_id: string;
  readonly created_at_ms: number;
  readonly expires_at_ms: number;
  readonly nonce_256b: string;
}

/** Chuẩn hóa JSON theo RFC 8785 (JCS) tất định để băm và ký mật mã không phụ thuộc thứ tự key. */
export function rfc8785Jcs(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "number") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new Error("JCS không cho phép NaN/Infinity");
    }
    return JSON.stringify(value);
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => rfc8785Jcs(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${rfc8785Jcs(obj[k])}`).join(",")}}`;
  }
  return "null";
}

export function sha256HexSync(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function computePlanHashV99(plan: CanonicalExecutionPlanV99): string {
  if (plan.expires_at_ms - plan.created_at_ms > PLAN_MAX_TTL_MS || plan.expires_at_ms <= plan.created_at_ms) {
    throw new Error("PLAN_TTL_INVALID: Thời hạn kế hoạch bắt buộc > 0 và <= 10 phút.");
  }
  const sortedTargets = [...plan.targets].sort((a, b) => a.id - b.id);
  const normalized: CanonicalExecutionPlanV99 = {
    ...plan,
    targets: sortedTargets,
  };
  return sha256HexSync(rfc8785Jcs(normalized));
}

export interface ApproverPubkeyEntry {
  readonly credId: string;
  readonly publicKeyPem: string; // P-256 SPKI PEM (WebAuthn ES256)
  readonly active: boolean;
}

export interface ReadOnlyApproverRegistry {
  readonly approvers: Record<string, readonly ApproverPubkeyEntry[]>;
  readonly witnessEd25519PublicKeyPem: string;
}

/** Đọc sổ ghim Public Key chỉ-đọc NGOÀI `app.db` (`/etc/hghd/approver_pubkeys.json` hoặc override cho test). */
export function loadExternalApproverRegistry(
  customPath?: string,
  fallbackInMemory?: ReadOnlyApproverRegistry,
): ReadOnlyApproverRegistry {
  const path = customPath ?? process.env.HGHD_APPROVER_PUBKEYS_PATH ?? "/etc/hghd/approver_pubkeys.json";
  if (existsSync(path)) {
    return JSON.parse(readFileSync(path, "utf8")) as ReadOnlyApproverRegistry;
  }
  if (fallbackInMemory) return fallbackInMemory;
  return { approvers: {}, witnessEd25519PublicKeyPem: "" };
}

/** Ký ES256 (ECDSA P-256 + SHA-256) mô phỏng chip phần cứng FIDO2 Passkey của người duyệt. */
export function signPlanHashES256(privateKeyPem: string, planHash: string): string {
  const signer = createSign("SHA256");
  signer.update(planHash);
  signer.end();
  return signer.sign(privateKeyPem, "base64url");
}

/** Xác thực chữ ký bất đối xứng ES256 với Public Key ghim ngoài SQLite (sửa DB không thể giả chữ ký!). */
export function verifyApproverES256Signature(
  registry: ReadOnlyApproverRegistry,
  approverId: string,
  credId: string,
  planHash: string,
  signatureB64Url: string,
): boolean {
  const list = registry.approvers[approverId] ?? [];
  const entry = list.find((e) => e.credId === credId && e.active);
  if (!entry || !signatureB64Url) return false;
  try {
    const verifier = createVerify("SHA256");
    verifier.update(planHash);
    verifier.end();
    const pubKey = createPublicKey(entry.publicKeyPem);
    return verifier.verify(pubKey, Buffer.from(signatureB64Url, "base64url"));
  } catch {
    return false;
  }
}

/** External Witness ngoài máy chủ `debian-2` đồng ký Ed25519 lên `planHash:es256Sig`. */
export function signWitnessCosigEd25519(
  witnessPrivateKeyPem: string,
  planHash: string,
  approverSigB64Url: string,
): string {
  const msg = Buffer.from(`${planHash}:${approverSigB64Url}`, "utf8");
  return edSign(null, msg, witnessPrivateKeyPem).toString("base64url");
}

export function verifyWitnessCosigEd25519(
  registry: ReadOnlyApproverRegistry,
  planHash: string,
  approverSigB64Url: string,
  witnessCosigB64Url: string,
): boolean {
  if (!registry.witnessEd25519PublicKeyPem || !witnessCosigB64Url) return false;
  try {
    const msg = Buffer.from(`${planHash}:${approverSigB64Url}`, "utf8");
    const pubKey = createPublicKey(registry.witnessEd25519PublicKeyPem);
    return edVerify(null, msg, pubKey, Buffer.from(witnessCosigB64Url, "base64url"));
  } catch {
    return false;
  }
}

/** Tiện ích sinh cặp khóa P-256 (Passkey) và Ed25519 (Witness) chuẩn cho KMS bootstrap & kiểm thử. */
export function generateApproverAndWitnessKeyFixtures() {
  const p256 = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const ed = generateKeyPairSync("ed25519");
  return {
    approverPrivPem: p256.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    approverPubPem: p256.publicKey.export({ type: "spki", format: "pem" }).toString(),
    witnessPrivPem: ed.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    witnessPubPem: ed.publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

/**
 * Phát hiện Bulk chống chia nhỏ (Anti-Salami-Slicing 24h):
 * Bắt vào luồng BULK ngay khi:
 * 1) `currentCount > 20`, HOẶC
 * 2) `usedInLast24h(actorKey hoặc scopeKey) + currentCount > 20`, HOẶC
 * 3) Xuất PII học sinh hoặc xuất đáp án đề (`isPiiOrAnswerExport === true`, từ dòng thứ 1!).
 */
export function checkAntiSalamiBulk24h(
  rawSqlite: { query: (q: string) => { all: (...p: any[]) => any[] } },
  opts: {
    actorKey: string;
    scopeKey: string;
    actionFamily: string;
    currentCount: number;
    isPiiOrAnswerExport: boolean;
    nowMs: number;
  },
): { isBulk: boolean; reason: "SINGLE_OVER_20" | "CUMULATIVE_24H_BULK_EXCEEDED" | "PII_OR_ANSWER_EXPORT" | "NONE"; used24h: number } {
  if (opts.isPiiOrAnswerExport) {
    return { isBulk: true, reason: "PII_OR_ANSWER_EXPORT", used24h: 0 };
  }
  if (opts.currentCount > BULK_RECORD_THRESHOLD) {
    return { isBulk: true, reason: "SINGLE_OVER_20", used24h: 0 };
  }
  const cutoff = opts.nowMs - SLIDING_WINDOW_24H_MS;
  const rowActor = rawSqlite
    .query(
      `SELECT COALESCE(SUM(affected_count), 0) AS used
         FROM actor_mutation_windows
        WHERE window_key = ? AND action_family = ? AND committed_at_ms > ?`,
    )
    .all(opts.actorKey, opts.actionFamily, cutoff)[0] as { used?: number } | undefined;
  const rowScope = rawSqlite
    .query(
      `SELECT COALESCE(SUM(affected_count), 0) AS used
         FROM actor_mutation_windows
        WHERE window_key = ? AND action_family = ? AND committed_at_ms > ?`,
    )
    .all(opts.scopeKey, opts.actionFamily, cutoff)[0] as { used?: number } | undefined;
  const used24h = Math.max(Number(rowActor?.used ?? 0), Number(rowScope?.used ?? 0));
  if (used24h + opts.currentCount > BULK_RECORD_THRESHOLD) {
    return { isBulk: true, reason: "CUMULATIVE_24H_BULK_EXCEEDED", used24h };
  }
  return { isBulk: false, reason: "NONE", used24h };
}

export function recordMutationWindow24h(
  rawSqlite: { query: (q: string) => { run: (...p: any[]) => any } },
  opts: { actorKey: string; scopeKey: string; actionFamily: string; count: number; nowMs: number },
): void {
  if (opts.count <= 0) return;
  rawSqlite
    .query(
      `INSERT INTO actor_mutation_windows (window_key, action_family, affected_count, committed_at_ms)
       VALUES (?, ?, ?, ?)`,
    )
    .run(opts.actorKey, opts.actionFamily, opts.count, opts.nowMs);
  if (opts.scopeKey !== opts.actorKey) {
    rawSqlite
      .query(
        `INSERT INTO actor_mutation_windows (window_key, action_family, affected_count, committed_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run(opts.scopeKey, opts.actionFamily, opts.count, opts.nowMs);
  }
}

/** Kiểm tra xem có phiếu Break-Glass nào quá hạn 24h chưa được người thứ 2 ký hậu kiểm không. */
export function hasOverdueBreakGlassReview(
  rawSqlite: { query: (q: string) => { all: (...p: any[]) => any[] } },
  actorKey: string,
  nowMs: number,
): boolean {
  const row = rawSqlite
    .query(
      `SELECT id FROM approval_tickets
        WHERE requester_id = ? AND is_break_glass = 1
          AND review_closed_at_ms IS NULL AND review_due_at_ms IS NOT NULL AND review_due_at_ms < ?
        LIMIT 1`,
    )
    .all(actorKey, nowMs)[0];
  return Boolean(row);
}

/** Bước T0: Đóng băng kế hoạch & sinh `nonce_256b` dùng 1 lần, hạn cứng <= 10 phút. */
export function createFrozenApprovalTicketDb(
  rawSqlite: { query: (q: string) => { run: (...p: any[]) => any } },
  opts: {
    ticketId?: string;
    envId?: string;
    migrationHead?: string;
    action: string;
    canonicalParams: Record<string, unknown>;
    targets: readonly PlanTargetFreeze[];
    requesterId: string;
    approverId: string;
    nowMs: number;
    ttlMs?: number;
    isBreakGlass?: boolean;
    breakGlassReason?: string;
    incidentRef?: string;
  },
): { ticketId: string; planHash: string; nonce256b: string; plan: CanonicalExecutionPlanV99 } {
  const isBg = Boolean(opts.isBreakGlass);
  if (!isBg && opts.requesterId === opts.approverId) {
    throw new Error("SELF_APPROVAL_FORBIDDEN: Người yêu cầu không được tự phê duyệt kế hoạch của mình.");
  }
  if (isBg && ((opts.breakGlassReason ?? "").trim().length < 20 || !(opts.incidentRef ?? "").trim())) {
    throw new Error("REASON_TOO_SHORT: Break-Glass bắt buộc có lý do >= 20 ký tự và mã incident_ref.");
  }
  const ttl = Math.min(PLAN_MAX_TTL_MS, Math.max(1000, opts.ttlMs ?? PLAN_MAX_TTL_MS));
  const nonce256b = randomBytes(32).toString("hex");
  const plan: CanonicalExecutionPlanV99 = {
    env_id: opts.envId ?? "prod:hocgihocdi.online",
    migration_head: opts.migrationHead ?? "0083",
    action: opts.action,
    canonical_params: opts.canonicalParams,
    targets: [...opts.targets].sort((a, b) => a.id - b.id),
    requester_id: opts.requesterId,
    approver_id: opts.approverId,
    created_at_ms: opts.nowMs,
    expires_at_ms: opts.nowMs + ttl,
    nonce_256b: nonce256b,
  };
  const planHash = computePlanHashV99(plan);
  const ticketId = opts.ticketId ?? `TKT-${randomBytes(8).toString("hex")}`;
  const reviewDue = isBg ? opts.nowMs + BREAK_GLASS_REVIEW_SLA_MS : null;

  rawSqlite
    .query(
      `INSERT INTO approval_tickets (
        id, plan_hash, canonical_plan_json, action_name, requester_id, approver_id,
        is_break_glass, break_glass_reason, incident_ref, nonce_256b, nonce_used,
        status, created_at_ms, expires_at_ms, review_due_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, ?, ?)`,
    )
    .run(
      ticketId,
      planHash,
      rfc8785Jcs(plan),
      opts.action,
      opts.requesterId,
      opts.approverId,
      isBg ? 1 : 0,
      opts.breakGlassReason ?? "",
      opts.incidentRef ?? "",
      nonce256b,
      opts.nowMs,
      plan.expires_at_ms,
      reviewDue,
    );

  return { ticketId, planHash, nonce256b, plan };
}

/** Bước T1: Ghi chữ ký phần cứng WebAuthn Passkey ES256 + đồng ký External Witness Ed25519. */
export function attachCryptographicApprovalSignatureDb(
  rawSqlite: { query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } },
  registry: ReadOnlyApproverRegistry,
  opts: {
    ticketId: string;
    approverId: string;
    webauthnCredId: string;
    es256Signature: string;
    witnessCosig: string;
    witnessReachable?: boolean;
  },
): void {
  if (opts.witnessReachable === false) {
    throw new Error("WITNESS_UNREACHABLE");
  }
  const row = rawSqlite
    .query(`SELECT * FROM approval_tickets WHERE id = ? LIMIT 1`)
    .all(opts.ticketId)[0] as any;
  if (!row) throw new Error("TICKET_NOT_FOUND");
  if (!row.is_break_glass && row.requester_id === opts.approverId) {
    throw new Error("SELF_APPROVAL_FORBIDDEN");
  }
  if (row.approver_id && row.approver_id !== opts.approverId) {
    throw new Error("APPROVER_MISMATCH");
  }
  if (
    !verifyApproverES256Signature(
      registry,
      opts.approverId,
      opts.webauthnCredId,
      row.plan_hash,
      opts.es256Signature,
    )
  ) {
    throw new Error("INVALID_APPROVAL_SIGNATURE");
  }
  if (!verifyWitnessCosigEd25519(registry, row.plan_hash, opts.es256Signature, opts.witnessCosig)) {
    throw new Error("MISSING_OR_INVALID_WITNESS_COSIG");
  }
  rawSqlite
    .query(
      `UPDATE approval_tickets
          SET approver_id = ?, webauthn_cred_id = ?, es256_signature = ?, witness_cosig = ?, status = 'approved'
        WHERE id = ?`,
    )
    .run(opts.approverId, opts.webauthnCredId, opts.es256Signature, opts.witnessCosig, opts.ticketId);
}

/**
 * Bước T2: Thực thi nguyên tử bên trong `BEGIN IMMEDIATE` với đủ 7 chốt:
 * 1) Kiểm hạn 10 phút
 * 2) Tiêu thụ nguyên tử `nonce_256b` 1 lần duy nhất
 * 3) Tái tính `plan_hash` từ `canonical_plan_json` & verify chữ ký `ES256` (ngoài DB) + `Ed25519` Witness
 * 4) Tái kiểm quyền sống (`isPrincipalLiveAndAuthorized`) của CẢ `requester_id` LẪN `approver_id`
 * 5) Đối chiếu phiên bản từng dòng `(id, row_ver)` chống TOCTOU
 * 6) Chạy hàm biến đổi dữ liệu `applyTargetsMutation`
 * 7) Ghi `audit_outbox` trong cùng 1 COMMIT (sai bất kỳ bước nào -> ROLLBACK 100%!)
 */
export function executeApprovedPlanAtomicT2<TResult>(
  rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } },
  registry: ReadOnlyApproverRegistry,
  opts: {
    ticketId: string;
    expectedPlanHash: string;
    nowMs: number;
    isPrincipalLiveAndAuthorized: (principalId: string, plan: CanonicalExecutionPlanV99) => boolean;
    getLiveTargetVersion: (targetId: number) => { row_ver: number; row_sha256?: string } | null;
    applyTargetsMutation: (targets: readonly PlanTargetFreeze[]) => TResult;
  },
): TResult {
  rawSqlite.exec("BEGIN IMMEDIATE");
  try {
    const row = rawSqlite
      .query(`SELECT * FROM approval_tickets WHERE id = ? LIMIT 1`)
      .all(opts.ticketId)[0] as any;
    if (!row) throw new Error("TICKET_NOT_FOUND");

    // 1. Kiểm hạn cứng 10 phút trước tiên
    if (opts.nowMs > Number(row.expires_at_ms)) {
      throw new Error("PLAN_EXPIRED_10M");
    }
    // 2. Chống Replay: kiểm tra & tiêu thụ nguyên tử nonce 1 lần
    if (Number(row.nonce_used) !== 0 || row.status === "consumed") {
      throw new Error("NONCE_ALREADY_CONSUMED");
    }
    const plan = JSON.parse(row.canonical_plan_json) as CanonicalExecutionPlanV99;
    const recomputed = computePlanHashV99(plan);
    if (recomputed !== row.plan_hash || recomputed !== opts.expectedPlanHash) {
      throw new Error("PLAN_HASH_TAMPERED");
    }
    if (!row.is_break_glass && plan.requester_id === row.approver_id) {
      throw new Error("SELF_APPROVAL_FORBIDDEN");
    }
    if (row.is_break_glass && hasOverdueBreakGlassReview(rawSqlite, plan.requester_id, opts.nowMs)) {
      throw new Error("BREAK_GLASS_LOCKED_OVERDUE_REVIEW");
    }

    // 3. Xác thực mật mã bất đối xứng ES256 (sổ ro ngoài DB) + Ed25519 Witness (chống UPDATE thẳng SQLite!)
    if (
      !row.approver_id ||
      !row.webauthn_cred_id ||
      !row.es256_signature ||
      !verifyApproverES256Signature(
        registry,
        row.approver_id,
        row.webauthn_cred_id,
        recomputed,
        row.es256_signature,
      )
    ) {
      throw new Error("INVALID_APPROVAL_SIGNATURE");
    }
    if (!row.witness_cosig || !verifyWitnessCosigEd25519(registry, recomputed, row.es256_signature, row.witness_cosig)) {
      throw new Error("MISSING_OR_INVALID_WITNESS_COSIG");
    }

    // 4. Tái kiểm quyền sống của CẢ requester_id LẪN approver_id ngay tại thời điểm T2
    if (
      !opts.isPrincipalLiveAndAuthorized(plan.requester_id, plan) ||
      !opts.isPrincipalLiveAndAuthorized(row.approver_id, plan)
    ) {
      throw new Error("PRINCIPAL_REVOKED_BEFORE_EXEC");
    }

    // 5. Đối chiếu phiên bản từng dòng mục tiêu (Anti-TOCTOU)
    for (const target of plan.targets) {
      const live = opts.getLiveTargetVersion(target.id);
      if (!live || live.row_ver !== target.row_ver) {
        throw new Error("PLAN_STALE_TOCTOU");
      }
      if (live.row_sha256 !== undefined && live.row_sha256 !== target.row_sha256) {
        throw new Error("PLAN_STALE_TOCTOU");
      }
    }

    // Tiêu thụ nonce nguyên tử
    const consumeRes = rawSqlite
      .query(
        `UPDATE approval_tickets
            SET nonce_used = 1, status = 'consumed', consumed_at_ms = ?
          WHERE id = ? AND nonce_256b = ? AND nonce_used = 0`,
      )
      .run(opts.nowMs, opts.ticketId, row.nonce_256b);
    if (Number(consumeRes.changes ?? 0) !== 1) {
      throw new Error("NONCE_ALREADY_CONSUMED");
    }

    // 6. Thực thi biến đổi trên đúng mảng targets đã đóng băng
    const out = opts.applyTargetsMutation(plan.targets);

    // 7. Ghi chuỗi mắt xích audit_outbox trong cùng COMMIT
    const lastAudit = rawSqlite
      .query(`SELECT event_hash FROM audit_outbox ORDER BY seq_no DESC LIMIT 1`)
      .all()[0] as { event_hash?: string } | undefined;
    const prevHash = lastAudit?.event_hash ?? "GENESIS_V99";
    const eventHash = sha256HexSync(
      `${prevHash}|${opts.nowMs}|${plan.requester_id}|${row.approver_id}|${plan.action}|${recomputed}|${row.nonce_256b}`,
    );
    rawSqlite
      .query(
        `INSERT INTO audit_outbox (
          occurred_at_ms, actor_key, action_name, sensitivity, scope, resource_ref,
          decision, plan_hash, prev_hash, event_hash, worm_receipt
        ) VALUES (?, ?, ?, 'S3_CHILD_PII_FIN', 'SC_BULK_OR_EXPORT', ?, 'EXECUTED_T2', ?, ?, ?, ?)`,
      )
      .run(
        opts.nowMs,
        `${plan.requester_id}+${row.approver_id}`,
        plan.action,
        `targets:${plan.targets.length}`,
        recomputed,
        prevHash,
        eventHash,
        row.witness_cosig,
      );

    rawSqlite.exec("COMMIT");
    return out;
  } catch (err) {
    try {
      rawSqlite.exec("ROLLBACK");
    } catch {
      // ignore if already rolled back
    }
    throw err;
  }
}
