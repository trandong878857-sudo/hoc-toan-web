export type PolicyOperation = "OP_READ" | "OP_WRITE" | "OP_DELETE" | "OP_EXTERNAL";
export type PolicySensitivity = "S0_PUBLIC" | "S1_CONTENT" | "S2_EXAM_KEY" | "S3_CHILD_PII_FIN";
export type PolicyScope = "SC_SELF" | "SC_OWNED_SINGLE" | "SC_BULK_OR_EXPORT" | "SC_CROSS_OWNER";
export type PolicyReversibility = "REV_INSTANT" | "REV_TRASH_30D" | "IRREVERSIBLE"; export interface PolicyVector4D { readonly action: string;
  readonly op: PolicyOperation; readonly sensitivity: PolicySensitivity; readonly scope: PolicyScope; readonly rev: PolicyReversibility;
  readonly allowDuringPendingDeletion?: boolean; readonly isSimulationOnly?: boolean; }
export type PrincipalKind = "guest" | "student" | "teacher" | "owner"; export type AccountLifecycleStatus = | "active" | "approved" | "pending" | "suspended"
  | "archived" | "pending_deletion" | "shredded"; export type CourseTeacherRole = "primary_owner" | "co_teacher" | "ta" | "reviewer" | "none";
export interface PolicyPrincipal { readonly kind: PrincipalKind; readonly id: number; readonly status: AccountLifecycleStatus; readonly tokenEpoch: number;
  readonly liveSessionEpoch: number; readonly entitlementVer: number; readonly canManageClasses?: boolean; readonly courseRole?: CourseTeacherRole;
  readonly canPublishOpenLink?: boolean; readonly assignedAttemptIds?: ReadonlySet<number>; }
export interface PolicyEvalContext { readonly appEnv: "production" | "development" | "test"; readonly hasQueryOwnerToken?: boolean;
  readonly vector: PolicyVector4D | null; readonly principal: PolicyPrincipal; readonly targetResourceOwnerId?: number | null;
  readonly isQuestionQuarantinedP0P1?: boolean; readonly isGlobalContestLockedAnswerRead?: boolean; readonly hasActiveEntitlementOrMidAttemptGrace?: boolean;
  readonly isBulkTriggered?: boolean; readonly breakGlass?: { readonly enabled: boolean; readonly reason: string; readonly incidentRef: string;
    readonly witnessReachable: boolean; readonly hasOverduePostIncidentReview: boolean; readonly passkeyVerified: boolean;
    readonly witnessCosigVerified: boolean; }; readonly oobApproval?: { readonly verified: boolean; readonly reasonCode?: string; }; }
const GRANT_BRAND: unique symbol = Symbol("HGHD_V99_GRANT_TOKEN"); export interface GrantToken { readonly [GRANT_BRAND]: true; readonly actorKey: string;
  readonly action: string; readonly sensitivity: PolicySensitivity; readonly issuedAtMs: number; }
export interface PolicyObligations { readonly maskExternalEmail: boolean; readonly blindIdentityForTA: boolean; readonly stripContestAnswers: boolean;
  readonly scrubAiPromptPii: boolean; readonly hideFinancialAidBadgeFromTeacher: boolean; readonly recordReadAudit: boolean; readonly syncWormWitness: boolean;
  readonly privateNoStore: boolean; }
export type PolicyDecision = | { readonly allowed: true; readonly priorityMatched: "P7"; readonly httpStatus: 200; readonly code: "ALLOW_WITH_OBLIGATIONS";
      readonly grantToken: GrantToken; readonly obligations: PolicyObligations; } | { readonly allowed: false;
      readonly priorityMatched: "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P8"; readonly httpStatus: 400 | 401 | 403 | 409 | 410 | 503; readonly code: string;
      readonly message: string; }; export function isValidGrantToken(token: unknown): token is GrantToken {
  return Boolean(token && typeof token === "object" && (token as GrantToken)[GRANT_BRAND] === true); }
export function issueInternalGrantToken(actorKey: string, action: string, sensitivity: PolicySensitivity, nowMs: number,): GrantToken { return {
    [GRANT_BRAND]: true, actorKey, action, sensitivity, issuedAtMs: nowMs, }; }
export function evaluatePolicyP1ToP8(ctx: PolicyEvalContext, nowMs: number = Date.now()): PolicyDecision { if (ctx.hasQueryOwnerToken) { return {
      allowed: false, priorityMatched: "P1", httpStatus: 400, code: "QUERY_TOKEN_FORBIDDEN", message: "Cấm truyền ownerToken qua query URL.", }; }
  if (!ctx.vector) { return { allowed: false, priorityMatched: "P1", httpStatus: 403, code: "POLICY_UNREGISTERED",
      message: "Action chưa được đăng ký Vector chính sách 4D.", }; }
  if (ctx.vector.isSimulationOnly && ctx.appEnv === "production") { return { allowed: false, priorityMatched: "P1", httpStatus: 403, code: "PROD_SIM_FORBIDDEN",
      message: "Cấm chạy action mô phỏng/seed trên môi trường production.", }; }
  const p = ctx.principal; if (p.kind !== "guest" && p.tokenEpoch !== p.liveSessionEpoch) { return { allowed: false, priorityMatched: "P2", httpStatus: 401,
      code: "SESSION_EPOCH_REVOKED", message: "Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Hãy đăng nhập lại.", }; }
  if (p.status === "suspended" || p.status === "archived" || p.status === "shredded" ||
    (p.status === "pending_deletion" && !ctx.vector.allowDuringPendingDeletion)) { return { allowed: false, priorityMatched: "P2", httpStatus: 403,
      code: "ACCOUNT_FROZEN", message: "Tài khoản đang bị tạm khóa hoặc trong cửa sổ chờ xóa 72 giờ.", }; }
  if (p.kind === "teacher" && p.status === "pending") { return { allowed: false, priorityMatched: "P2", httpStatus: 403, code: "TEACHER_PENDING_OTP",
      message: "Tài khoản giáo viên chưa xác thực OTP 6 số.", }; }
  if (ctx.isQuestionQuarantinedP0P1) { return { allowed: false, priorityMatched: "P3", httpStatus: 409, code: "QUESTION_QUARANTINED_P0_P1",
      message: "Câu hỏi đang bị cách ly kiểm toán Vòng 2 (audit_count < 2).", }; }
  if (ctx.isGlobalContestLockedAnswerRead) { return { allowed: false, priorityMatched: "P3", httpStatus: 403, code: "GLOBAL_CONTEST_ANSWER_LOCKED",
      message: "Đáp án và AI của câu hỏi này đang khóa trên toàn hệ thống trong giờ mở phòng thi.", }; }
  let syncWormWitness = false; if (ctx.targetResourceOwnerId !== undefined && ctx.targetResourceOwnerId !== null && ctx.targetResourceOwnerId > 0) {
    if (p.kind === "teacher" && p.id !== ctx.targetResourceOwnerId && (!p.courseRole || p.courseRole === "none")) { return { allowed: false,
        priorityMatched: "P4", httpStatus: 403, code: "CROSS_TEACHER_FORBIDDEN", message: "Không có quyền truy cập tài nguyên của giáo viên khác.", }; }
    if (p.kind === "owner" && (ctx.vector.scope === "SC_CROSS_OWNER" || ctx.vector.sensitivity === "S2_EXAM_KEY" || ctx.vector.op !== "OP_READ")) {
      const bg = ctx.breakGlass; if (!bg || !bg.enabled) { return { allowed: false, priorityMatched: "P4", httpStatus: 403, code: "BREAK_GLASS_REQUIRED",
          message: "Owner chạm tài nguyên riêng của giáo viên khác bắt buộc bật Break-Glass.", }; }
      if (bg.hasOverduePostIncidentReview) { return { allowed: false, priorityMatched: "P4", httpStatus: 403, code: "BREAK_GLASS_LOCKED_OVERDUE_REVIEW",
          message: "Quyền Break-Glass đã bị khóa do có phiếu hậu kiểm quá hạn 24 giờ chưa đóng.", }; }
      if (bg.reason.trim().length < 20 || !bg.incidentRef.trim()) { return { allowed: false, priorityMatched: "P4", httpStatus: 400, code: "REASON_TOO_SHORT",
          message: "Lý do Break-Glass phải từ 20 ký tự trở lên kèm mã sự cố incident_ref.", }; }
      if (!bg.witnessReachable) { return { allowed: false, priorityMatched: "P4", httpStatus: 503, code: "WITNESS_UNREACHABLE",
          message: "Không kết nối được External WORM Witness để phát báo động — hủy lệnh an toàn (Fail-Closed).", }; }
      if (!bg.passkeyVerified || !bg.witnessCosigVerified) { return { allowed: false, priorityMatched: "P4", httpStatus: 403,
          code: "INVALID_BREAK_GLASS_SIGNATURE", message: "Chữ ký Passkey ES256 hoặc đồng ký Witness Ed25519 của Break-Glass không hợp lệ.", }; }
      syncWormWitness = true; } }
  let grantIssued = false; if (ctx.vector.sensitivity === "S0_PUBLIC" && ctx.vector.op === "OP_READ") { grantIssued = true; } else if (p.kind === "owner") {
    grantIssued = true; } else if (p.kind === "teacher") { if (p.courseRole === "ta") { grantIssued = ctx.vector.scope !== "SC_BULK_OR_EXPORT" &&
        ctx.vector.op !== "OP_DELETE" && ctx.vector.op !== "OP_EXTERNAL" && Boolean(ctx.hasActiveEntitlementOrMidAttemptGrace);
    } else if (p.courseRole === "co_teacher") { grantIssued = ctx.vector.op !== "OP_DELETE" &&
        !(ctx.vector.op === "OP_EXTERNAL" && ctx.vector.sensitivity === "S3_CHILD_PII_FIN") && Boolean(ctx.hasActiveEntitlementOrMidAttemptGrace);
    } else if (p.courseRole === "reviewer") { grantIssued = ctx.vector.sensitivity !== "S3_CHILD_PII_FIN" && Boolean(ctx.hasActiveEntitlementOrMidAttemptGrace);
    } else { grantIssued = Boolean(ctx.hasActiveEntitlementOrMidAttemptGrace); } } else if (p.kind === "student" || p.kind === "guest") {
    grantIssued = Boolean(ctx.hasActiveEntitlementOrMidAttemptGrace); }
  if (!grantIssued) { return { allowed: false, priorityMatched: "P5", httpStatus: 403, code: "ENTITLEMENT_OR_ROLE_DENIED",
      message: "Không có quyền hoặc gói học tập phù hợp còn hiệu lực trên phạm vi này.", }; }
  const requiresBulkApproval = Boolean(ctx.isBulkTriggered) || ctx.vector.scope === "SC_BULK_OR_EXPORT" ||
    ((ctx.vector.op === "OP_DELETE" || ctx.vector.op === "OP_EXTERNAL") && ctx.vector.rev === "IRREVERSIBLE" && ctx.vector.scope !== "SC_SELF");
  if (requiresBulkApproval && !syncWormWitness) { if (!ctx.oobApproval || !ctx.oobApproval.verified) {
      const rc = ctx.oobApproval?.reasonCode ?? "OOB_APPROVAL_REQUIRED"; const status = rc === "PLAN_STALE_TOCTOU" || rc === "NONCE_ALREADY_CONSUMED" ? 409
          : rc === "PLAN_EXPIRED_10M" ? 410
            : rc === "WITNESS_UNREACHABLE" ? 503
              : 403; return { allowed: false, priorityMatched: "P6", httpStatus: status, code: rc,
        message: `Thao tác Bulk/Nhạy cảm bị chặn (${rc}): cần phiếu phê duyệt ký số Passkey ES256 hợp lệ.`, }; }
    syncWormWitness = true; }
  const actorKey = `${p.kind}:${p.id}`; const grantToken = issueInternalGrantToken(actorKey, ctx.vector.action, ctx.vector.sensitivity, nowMs);
  const obligations: PolicyObligations = { maskExternalEmail: p.kind === "teacher" && (p.courseRole === "co_teacher" || !p.canManageClasses),
    blindIdentityForTA: p.kind === "teacher" && p.courseRole === "ta", stripContestAnswers: p.kind === "guest",
    scrubAiPromptPii: ctx.vector.op === "OP_EXTERNAL", hideFinancialAidBadgeFromTeacher: p.kind === "teacher", recordReadAudit:
      ctx.vector.sensitivity === "S2_EXAM_KEY" || ctx.vector.sensitivity === "S3_CHILD_PII_FIN", syncWormWitness,
    privateNoStore: ctx.vector.sensitivity !== "S0_PUBLIC" || p.kind !== "guest", }; return { allowed: true, priorityMatched: "P7", httpStatus: 200,
    code: "ALLOW_WITH_OBLIGATIONS", grantToken, obligations, }; }
export function maskEmailForTeacherView(email: string | null | undefined): string | null { if (!email) return null; const trimmed = email.trim();
  const at = trimmed.indexOf("@"); if (at <= 0) return "***"; return `${trimmed[0]}***${trimmed.slice(at)}`; }
export function blindAttemptCodeForTA(attemptId: number): string { return `#ATT-${String(Math.abs(Math.trunc(attemptId))).padStart(4, "0")}`; }
const SPECIFIC_ACTION_VECTORS: Record<string, Omit<PolicyVector4D, "action">> = {
  getOwnerLoginEmail: { op: "OP_READ", sensitivity: "S0_PUBLIC", scope: "SC_SELF", rev: "REV_INSTANT" },
  getPublicExamByToken: { op: "OP_READ", sensitivity: "S0_PUBLIC", scope: "SC_SELF", rev: "REV_INSTANT" },
  getExamAnswerKey: { op: "OP_READ", sensitivity: "S2_EXAM_KEY", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  getExamLinkResults: { op: "OP_READ", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  exportStudentsCsv: { op: "OP_EXTERNAL", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_BULK_OR_EXPORT", rev: "IRREVERSIBLE" },
  deleteStudentAccount: { op: "OP_DELETE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_SELF", rev: "IRREVERSIBLE", allowDuringPendingDeletion: true },
  listPendingClassJoinRequests: { op: "OP_READ", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  revokeAllMySessions: { op: "OP_WRITE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_SELF", rev: "REV_INSTANT", allowDuringPendingDeletion: true },
  createApprovalPlan: { op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  listApprovalTickets: { op: "OP_READ", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  signApprovalTicketWebAuthn: { op: "OP_WRITE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  executeApprovedPlan: { op: "OP_DELETE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_BULK_OR_EXPORT", rev: "REV_TRASH_30D" },
  manageCourseTeachers: { op: "OP_WRITE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  initiateOwnershipTransfer: { op: "OP_WRITE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  acceptOwnershipTransfer: { op: "OP_WRITE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
  pauseEntitlementLeave: { op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_SELF", rev: "REV_INSTANT" },
  resumeEntitlementLeave: { op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_SELF", rev: "REV_INSTANT" },
  requestGradeChange: { op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_SELF", rev: "REV_INSTANT" },
  manageCliPat: { op: "OP_WRITE", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_SELF", rev: "REV_INSTANT" }, };
export function resolveActionPolicyVector(actionName: string, registeredActions: ReadonlySet<string>): PolicyVector4D | null {
  if (actionName === "getPendingLoginCode" || !registeredActions.has(actionName)) { return null; }
  const explicit = SPECIFIC_ACTION_VECTORS[actionName]; if (explicit) return { action: actionName, ...explicit }; const lower = actionName.toLowerCase();
  const isSimulationOnly = /^(simulate|seeddemo|devseed)/.test(lower); const op: PolicyOperation =
    /^(export|send|webhook|reconcile|ai|parse|grade.*ai)/.test(lower) ? "OP_EXTERNAL"
      : /^(delete|remove|purge|revoke|trash)/.test(lower) ? "OP_DELETE"
        : /^(get|list|search|find|load|preview|check|verify|count|inspect)/.test(lower) ? "OP_READ"
          : "OP_WRITE"; const sensitivity: PolicySensitivity = /(student|order|invoice|sepay|email|member|login|password|session|teacher|refund)/.test(lower)
      ? "S3_CHILD_PII_FIN"
      : /(answer|solution|explanation|key|rubric|grade)/.test(lower) ? "S2_EXAM_KEY"
        : /(public|showroom|news|health)/.test(lower) ? "S0_PUBLIC"
          : "S1_CONTENT"; const scope: PolicyScope = /(bulk|batch|export.*csv|import)/.test(lower) ? "SC_BULK_OR_EXPORT"
      : /(my|self|logout)/.test(lower) ? "SC_SELF"
        : "SC_OWNED_SINGLE"; const rev: PolicyReversibility = op === "OP_EXTERNAL" || /shred|permanent/.test(lower) ? "IRREVERSIBLE"
      : op === "OP_DELETE" ? "REV_TRASH_30D"
        : "REV_INSTANT"; return { action: actionName, op, sensitivity, scope, rev, isSimulationOnly }; }
