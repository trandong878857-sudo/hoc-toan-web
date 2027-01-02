import { safeParseJsonV605, recordHandledCatchV605 } from "../runtimeSafetyV605";
import { evaluatePolicyP1ToP8, isValidGrantToken, resolveActionPolicyVector, type GrantToken, type PolicyDecision, type PolicyEvalContext,
} from "./policyRegistry"; import { sha256HexSync } from "./cryptoApprovalAndBulk"; import type { TmpfsHostSealController } from "./kmsAndLifecycle";
export const HARD_PAGINATION_MAX_LIMIT = 50; export const MAX_OPEN_LINK_WINDOW_MS = 30 * 86_400_000; export const DEFAULT_OPEN_LINK_MAX_USES = 200;
export function ensureContractV99Schema(rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[] } }): void {
  rawSqlite.exec("PRAGMA secure_delete = ON"); const hasTable = (t: string) =>
    Boolean(rawSqlite.query(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`).all(t)[0]);
  const addColIfMissing = (table: string, col: string, ddl: string) => { if (!hasTable(table)) return;
    const cols = rawSqlite.query(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>; if (!cols.some((c) => c.name === col)) {
      rawSqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`); } }; addColIfMissing("exam_share_links", "max_uses", "INTEGER");
  addColIfMissing("exam_share_links", "used_count", "INTEGER NOT NULL DEFAULT 0"); addColIfMissing("teachers", "session_epoch", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("teachers", "can_manage_classes", "INTEGER NOT NULL DEFAULT 0"); addColIfMissing("students", "session_epoch", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("students", "status", "TEXT NOT NULL DEFAULT 'active'"); addColIfMissing("students", "entitlement_ver", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("students", "grade_locked_at", "INTEGER"); addColIfMissing("students", "pending_delete_until_ms", "INTEGER");
  addColIfMissing("student_sessions", "session_epoch", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("teacher_sessions", "session_epoch", "INTEGER NOT NULL DEFAULT 1"); if (hasTable("student_login_codes")) {
    rawSqlite.exec(`UPDATE student_login_codes SET code_plain = '' WHERE code_plain != ''`); }
  if (hasTable("teacher_login_codes")) { rawSqlite.exec(`UPDATE teacher_login_codes SET code_plain = '' WHERE code_plain != ''`); }
  rawSqlite.exec(`
    CREATE TABLE IF NOT EXISTS security_audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      seq_no INTEGER NOT NULL UNIQUE,
      occurred_at_ms INTEGER NOT NULL,
      actor_key TEXT NOT NULL,
      action_name TEXT NOT NULL,
      resource_ref TEXT NOT NULL,
      decision TEXT NOT NULL,
      reason_or_ticket TEXT NOT NULL DEFAULT '',
      prev_hash TEXT NOT NULL,
      event_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS student_entitlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      student_id INTEGER NOT NULL,
      scope_id TEXT NOT NULL,
      source_kind TEXT NOT NULL,
      source_ref_id TEXT NOT NULL,
      bundle_order_id TEXT,
      ai_tier TEXT NOT NULL DEFAULT 'free',
      status TEXT NOT NULL DEFAULT 'active',
      starts_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      paid_amount_vnd INTEGER NOT NULL DEFAULT 0,
      pause_count INTEGER NOT NULL DEFAULT 0,
      max_pauses INTEGER NOT NULL DEFAULT 0,
      freeze_used_ms INTEGER NOT NULL DEFAULT 0,
      max_freeze_ms INTEGER NOT NULL DEFAULT 0,
      paused_at_ms INTEGER,
      frozen_remaining_ms INTEGER,
      auto_resume_at_ms INTEGER,
      hide_sensitive_label INTEGER NOT NULL DEFAULT 0,
      review_at_ms INTEGER,
      row_ver INTEGER NOT NULL DEFAULT 1,
      updated_at_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS course_teachers (
      course_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      can_publish_open_link INTEGER NOT NULL DEFAULT 0,
      assigned_attempt_ids_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      row_ver INTEGER NOT NULL DEFAULT 1,
      updated_at_ms INTEGER NOT NULL,
      PRIMARY KEY (course_id, teacher_id)
    );
    CREATE TABLE IF NOT EXISTS ownership_transfer_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      resource_kind TEXT NOT NULL,
      resource_id INTEGER NOT NULL,
      from_teacher_id INTEGER NOT NULL,
      to_teacher_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at_ms INTEGER NOT NULL,
      created_at_ms INTEGER NOT NULL,
      decided_at_ms INTEGER
    );
    CREATE TABLE IF NOT EXISTS approval_tickets (
      id TEXT PRIMARY KEY NOT NULL,
      plan_hash TEXT NOT NULL UNIQUE,
      canonical_plan_json TEXT NOT NULL,
      action_name TEXT NOT NULL,
      requester_id TEXT NOT NULL,
      approver_id TEXT,
      is_break_glass INTEGER NOT NULL DEFAULT 0,
      break_glass_reason TEXT NOT NULL DEFAULT '',
      incident_ref TEXT NOT NULL DEFAULT '',
      webauthn_cred_id TEXT,
      es256_signature TEXT,
      witness_cosig TEXT,
      nonce_256b TEXT NOT NULL UNIQUE,
      nonce_used INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      consumed_at_ms INTEGER,
      review_due_at_ms INTEGER,
      review_closed_by TEXT,
      review_closed_at_ms INTEGER
    );
    CREATE TABLE IF NOT EXISTS actor_mutation_windows (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      window_key TEXT NOT NULL,
      action_family TEXT NOT NULL,
      affected_count INTEGER NOT NULL,
      committed_at_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cli_personal_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      principal_kind TEXT NOT NULL,
      principal_id INTEGER NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      token_hash TEXT NOT NULL UNIQUE,
      scopes_json TEXT NOT NULL DEFAULT '[]',
      session_epoch INTEGER NOT NULL DEFAULT 1,
      expires_at_ms INTEGER NOT NULL,
      revoked_at_ms INTEGER,
      created_at_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS guest_attempt_pins (
      attempt_id INTEGER PRIMARY KEY NOT NULL,
      link_id INTEGER NOT NULL,
      pin_hash TEXT NOT NULL,
      claimed_by_student_id INTEGER,
      claimed_at_ms INTEGER,
      created_at_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS student_crypto_keys (
      student_id INTEGER PRIMARY KEY NOT NULL,
      kek_kid TEXT NOT NULL,
      wrapped_dek TEXT NOT NULL,
      shredded_at_ms INTEGER,
      updated_at_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS erasure_tombstones (
      tombstone_hash TEXT PRIMARY KEY NOT NULL,
      student_id_hint INTEGER,
      erased_at_ms INTEGER NOT NULL,
      worm_receipt_sig TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS audit_outbox (
      seq_no INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      occurred_at_ms INTEGER NOT NULL,
      actor_key TEXT NOT NULL,
      action_name TEXT NOT NULL,
      sensitivity TEXT NOT NULL,
      scope TEXT NOT NULL,
      resource_ref TEXT NOT NULL,
      decision TEXT NOT NULL,
      plan_hash TEXT NOT NULL DEFAULT '',
      prev_hash TEXT NOT NULL,
      event_hash TEXT NOT NULL,
      shipped_at_ms INTEGER,
      worm_receipt TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS write_idempotency_ledger (
      dedupe_key TEXT PRIMARY KEY NOT NULL,
      actor_key TEXT NOT NULL,
      session_epoch INTEGER NOT NULL,
      entitlement_ver INTEGER NOT NULL,
      action_name TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL
    );
  `); }
export function clampPaginationLimitG2(requestedLimit: number | undefined | null, isOwnerLocal = false): number {
  if (isOwnerLocal && typeof requestedLimit === "number" && requestedLimit === 0) { return 0; }
  if (requestedLimit === undefined || requestedLimit === null || requestedLimit <= 0) { return HARD_PAGINATION_MAX_LIMIT; }
  return Math.min(HARD_PAGINATION_MAX_LIMIT, Math.trunc(requestedLimit)); }
export function isQuestionUnderGlobalContestLockDb(rawSqlite: { query: (q: string) => { all: (...p: any[]) => any[] } },
  opts: { bankQuestionId?: number; libraryQuestionId?: number; nowMs: number },): boolean { if (opts.bankQuestionId !== undefined) {
    const activeWindow = rawSqlite .query(`SELECT l.id
           FROM exam_share_links l
           INNER JOIN generated_exam_questions geq ON geq.exam_id = l.exam_id
           LEFT JOIN bank_questions bq ON bq.id = geq.bank_question_id
          WHERE geq.bank_question_id = ?
            AND l.is_self_service = 0
            AND (
              COALESCE(bq.visibility, 'private') = 'private'
              OR (COALESCE(l.owner_id, 0) = 0 AND l.open_at IS NOT NULL AND l.close_at IS NOT NULL AND (l.close_at - l.open_at) <= 10800000)
            )
            AND (
              (l.enabled = 1 AND l.open_at IS NOT NULL AND l.close_at IS NOT NULL AND l.open_at <= ? AND ? < l.close_at)
              OR EXISTS (
                SELECT 1 FROM exam_attempts ea
                 WHERE ea.link_id = l.id AND ea.status = 'in_progress' AND ea.deadline_at > ?
              )
            )
          LIMIT 1`,) .all(opts.bankQuestionId, opts.nowMs, opts.nowMs, opts.nowMs)[0]; if (activeWindow) return true; }
  if (opts.libraryQuestionId !== undefined) { const activeLibWindow = rawSqlite .query(`SELECT l.id
           FROM exam_share_links l
           INNER JOIN library_exam_questions leq ON leq.exam_id = l.library_exam_id
          WHERE leq.id = ?
            AND l.is_self_service = 0
            AND (
              (l.enabled = 1 AND l.open_at IS NOT NULL AND l.close_at IS NOT NULL AND l.open_at <= ? AND ? < l.close_at)
              OR EXISTS (
                SELECT 1 FROM exam_attempts ea
                 WHERE ea.link_id = l.id AND ea.status = 'in_progress' AND ea.deadline_at > ?
              )
            )
          LIMIT 1`,) .all(opts.libraryQuestionId, opts.nowMs, opts.nowMs, opts.nowMs)[0]; if (activeLibWindow) return true; }
  return false; }
export function isBankQuestionQuarantinedP0P1(row: { auditCount?: number | null; audit_count?: number | null; tierMetaJson?: string | null;
  tier_meta_json?: string | null; }): boolean { const ac = row.auditCount ?? row.audit_count; if (typeof ac === "number" && ac < 2) return true;
  const metaRaw = row.tierMetaJson ?? row.tier_meta_json; if (metaRaw && typeof metaRaw === "string") { try {
      const parsed = safeParseJsonV605(metaRaw) as { audit_round2_status?: string }; if (parsed.audit_round2_status === "FLAGGED_P0" ||
        parsed.audit_round2_status === "FLAGGED_P1") { return true; } } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  return false; }
export function acquireExamLinkSlotAtomicG5(
  rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } }, linkId: number,
): { usedCount: number; maxUses: number | null } { rawSqlite.exec("BEGIN IMMEDIATE"); try { const row = rawSqlite
      .query(`SELECT id, max_uses, COALESCE(used_count, 0) AS used_count FROM exam_share_links WHERE id = ? LIMIT 1`)
      .all(linkId)[0] as { id: number; max_uses: number | null; used_count: number } | undefined; if (!row) throw new Error("LINK_NOT_FOUND");
    if (row.max_uses !== null && row.max_uses !== undefined) { const upd = rawSqlite .query(`UPDATE exam_share_links
              SET used_count = COALESCE(used_count, 0) + 1
            WHERE id = ? AND COALESCE(used_count, 0) < max_uses`,) .run(linkId); if (Number(upd.changes ?? 0) !== 1) {
        throw new Error("LINK_MAX_USES_REACHED: Link thi đã hết số lượt tham gia tối đa."); }
      rawSqlite.exec("COMMIT"); return { usedCount: row.used_count + 1, maxUses: row.max_uses }; }
    rawSqlite .query(`UPDATE exam_share_links SET used_count = COALESCE(used_count, 0) + 1 WHERE id = ?`) .run(linkId); rawSqlite.exec("COMMIT");
    return { usedCount: row.used_count + 1, maxUses: null }; } catch (err) { try { rawSqlite.exec("ROLLBACK"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    throw err; } }
export async function executeThroughSixKernelGates<T>(opts: {
  rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } };
  sealController?: TmpfsHostSealController; evalCtx: PolicyEvalContext; actionCallId?: string; nowMs?: number;
  runHandlerG5: (grantToken: GrantToken) => Promise<T> | T; redactOutputG6?: (raw: T, decision: Extract<PolicyDecision, { allowed: true }>) => T;
}): Promise<{ status: number; headers: Record<string, string>; body: { data?: T; error?: string; code?: string } }> { const nowMs = opts.nowMs ?? Date.now();
  if (opts.sealController && opts.sealController.isSealed()) { return { status: 503, headers: { "cache-control": "private, no-store" }, body: {
        error: "Máy chủ vừa khởi động lại, đang chờ nạp khóa KMS vào RAM tmpfs.", code: "SEALED_WAITING_KEYS", }, }; }
  const decision = evaluatePolicyP1ToP8(opts.evalCtx, nowMs); if (!decision.allowed) { return { status: decision.httpStatus,
      headers: { "cache-control": "private, no-store" }, body: { error: decision.message, code: decision.code }, }; }
  const vec = opts.evalCtx.vector!; const p = opts.evalCtx.principal; const actorKey = `${p.kind}:${p.id}`; const isMutation = vec.op !== "OP_READ";
  const dedupeKey = isMutation && opts.actionCallId
      ? sha256HexSync(`${actorKey}|ep:${p.liveSessionEpoch}|ev:${p.entitlementVer}|${vec.action}|${opts.actionCallId}`)
      : null; if (dedupeKey) { const cached = opts.rawSqlite .query(`SELECT response_json FROM write_idempotency_ledger WHERE dedupe_key = ? LIMIT 1`)
      .all(dedupeKey)[0] as { response_json?: string } | undefined; if (cached?.response_json) { const parsed = safeParseJsonV605(cached.response_json) as T;
      const redacted = opts.redactOutputG6 ? opts.redactOutputG6(parsed, decision) : parsed; return { status: 200, headers: {
          "cache-control": decision.obligations.privateNoStore ? "private, no-store" : "public, max-age=60", }, body: { data: redacted }, }; } }
  const rawResult = await opts.runHandlerG5(decision.grantToken); if (dedupeKey) { opts.rawSqlite .query(`INSERT OR REPLACE INTO write_idempotency_ledger (
          dedupe_key, actor_key, session_epoch, entitlement_ver, action_name, response_json, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,) .run(dedupeKey, actorKey, p.liveSessionEpoch, p.entitlementVer, vec.action, JSON.stringify(rawResult), nowMs); }
  if (decision.obligations.recordReadAudit || decision.obligations.syncWormWitness) { const last = opts.rawSqlite
      .query(`SELECT event_hash FROM audit_outbox ORDER BY seq_no DESC LIMIT 1`) .all()[0] as { event_hash?: string } | undefined;
    const prevHash = last?.event_hash ?? "GENESIS_V99"; const evHash = sha256HexSync(`${prevHash}|${nowMs}|${actorKey}|${vec.action}|ALLOW`); opts.rawSqlite
      .query(`INSERT INTO audit_outbox (
          occurred_at_ms, actor_key, action_name, sensitivity, scope, resource_ref, decision, prev_hash, event_hash
        ) VALUES (?, ?, ?, ?, ?, 'kernel_g5', 'ALLOW', ?, ?)`,) .run(nowMs, actorKey, vec.action, vec.sensitivity, vec.scope, prevHash, evHash); }
  const finalData = opts.redactOutputG6 ? opts.redactOutputG6(rawResult, decision) : rawResult; return { status: 200, headers: {
      "cache-control": decision.obligations.privateNoStore ? "private, no-store" : "public, max-age=60", }, body: { data: finalData }, }; }
export class SqliteQuerySensitivityTracer { private static readonly S2_PATTERN = /\b(answer_tex|explanation_tex|solution_tex)\b/i;
  private static readonly S3_PATTERN = /\b(code_plain|student_login_codes|teacher_login_codes|student_plus_orders|offline_course_email_grants)\b/i;
  assertSqlAllowed(sqlText: string, grantToken: GrantToken | null): void { const touchesS3 = SqliteQuerySensitivityTracer.S3_PATTERN.test(sqlText);
    const touchesS2 = SqliteQuerySensitivityTracer.S2_PATTERN.test(sqlText); if (!touchesS2 && !touchesS3) return; if (!isValidGrantToken(grantToken)) {
      throw new Error(`QUERY_TRACER_VIOLATION: Truy vấn chạm cột nhạy cảm khi chưa có GrantToken: ${sqlText}`); }
    if (touchesS3 && grantToken.sensitivity !== "S3_CHILD_PII_FIN") {
      throw new Error(`QUERY_TRACER_S3_ESCALATION: GrantToken(${grantToken.sensitivity}) không đủ quyền chạm S3 PII.`); }
    if (touchesS2 && grantToken.sensitivity !== "S2_EXAM_KEY" && grantToken.sensitivity !== "S3_CHILD_PII_FIN") {
      throw new Error(`QUERY_TRACER_S2_ESCALATION: GrantToken(${grantToken.sensitivity}) không đủ quyền chạm S2 Exam Key.`); } } }
export { resolveActionPolicyVector };
