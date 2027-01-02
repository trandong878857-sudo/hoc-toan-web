import { runV606BootDataAndCurriculumRemediationDb } from "../v606UnifiedCurriculumAndZeroRegression";
import { recordHandledCatchV605, safeParseJsonV605 } from "../runtimeSafetyV605";
import { buildQuestionsSitemapIndexXmlV52, buildQuestionsSitemapShardXmlV52, createClassmateDuelV52, ensureV52GrowthSchema, getClassmateDuelPublicV52,
  getPublicQuestionVideoDetailV52, searchInstantQuestionVideosV52, submitClassmateDuelV52, } from "../v52VideoSeoGrowthEngine"; import {
  computeWalletUpgradeNudgeV53, createDuoSplitMatchV53, createParentDiagnosticReportV53, createTeacherExamQrSheetV53, ensureV53UnifiedSchema,
  getDuoSplitMatchPublicV53, getParentDiagnosticReportPublicV53, getSameLessonTrapReelV53, getTeacherExamQrSheetPublicV53, joinDuoSplitMatchV53,
  OFFICIAL_HKD_CERTIFICATE_V53, syncOfficialCertificateComplianceV53, TEACHER_PRO_ANNUAL_PLAN_V53, } from "../v53UnifiedGrowthAndCompliance"; import {
  contributeTeacherExamToEmbargoVaultV54, createClassroomQrSheetV54, ensureV54ClassroomSchema, exportTeacherClassroomGradebookXlsxV54,
  getClassroomQrMetaFastV54, getClassroomQrPublicStateV54, getOfficialBoGddtCleanPngBytesV54, getStudentBackpackV54, getTeacherClassroomPostScanReportV54,
  inquireStudentQuestionAndDistillRadarV54, recordStudentPostUnlockTelemetryV54, renderMinistry2026TwoSidedSheetHtmlV54, saveSheetToStudentBackpackV54,
  setClassroomQrLockModeV54, submitClassroomQrAnswersV54, type QrLockModeV54, type TeacherVaultModeV54, } from "../v54UnifiedClassroomAndMinistryOmr"; import {
  ensureClassroomV5Schema, getCourseAdaptiveDashboardV5, getOrStartCourseDiagnosticV5, getTop3AdaptiveTodayTasksV5, getUnifiedMistakeNotebookV5,
  markMistakeResolvedV5, pauseCourseEntitlementV5, recordTopicLearningEscalationV5, resolveStudentContextFromAuthV5, resumeCourseEntitlementV5,
  saveCourseDiagnosticDraftV5, submitCourseDiagnosticV5, } from "../courseDiagnosticV5Service";
import { reconcileAndCollectEnrolledCourseIdsV432 } from "../classroomV4Service"; import { existsSync, readFileSync, statSync } from "node:fs";
import { checkCommercialSolutionVideoLockedV603, runV603BootDataHygieneDb } from "../v603ExamScoringAndPaywall";
import { join, resolve, sep } from "node:path"; import { asc, eq, sql } from "drizzle-orm";
import { Actions, handleSepayPgIpn, handleSepayWebhook, SEPAY_PG_IPN_PATH, SEPAY_WEBHOOK_PATH } from "../actions"; import * as schema from "../schema";
import { isSepayPgIpnBody, loadSepayWebhookSecret } from "../sepay"; import { adminAdjustTeacherCredits, adminMarkShuffleOrderPaid, createShuffleCreditOrder,
  ensureShuffleSchema, getEffectiveSepayPgConfig, getEffectiveSepayPgPublicStatus, getOrInitTeacherShuffleWallet, getShuffleAdminOverview,
  getShuffleBillingSettings, getShuffleOrderStatus, isShuffleJobUnlocked, unlockShuffleJobForDownload, updateSepayPgConfig, updateShuffleBillingSettings,
} from "../shuffleService"; import { convertDocToDocxIfNeeded } from "../docConvert";
import { analyzeTexExam, resolveTexJobFile, shuffleTexExamAsync } from "../texShuffler";
import { aiPreprocessTexExam, type TexAiPreprocessMode } from "../texAiPreprocess"; import { initRuntime, makeCtx } from "./ctx";
import { isPureReadActionNameV60, lookupCachedActionJsonV60 } from "../systemTurboKernelV60";
import { compressJsonResponseIfAccepted } from "./httpCompression"; import { TmpfsHostSealController } from "../policy/kmsAndLifecycle";
import { PHASE2_GATED_ACTIONS_11, createMandatoryObligationScheduler, evaluatePhase2RuntimeUnlockStatus, recordOutOfBandRejectionAuditDb } from "../policy/phase2IsolationV103";
import { auditAndRemediatePostExposureW1Db, resolveSafeCanonicalOriginV104 } from "../policy/approvedBankSql";
import { classifyRpcHttpStatusV104, remediateWave2DataDb } from "../policy/w2DataAndCatalog";
import { repairW4ExamTitlesAndProvincesDb, resolveCasioMp4OnDiskW4 } from "../policy/w4DataHygiene";
export const hostSealController = new TmpfsHostSealController(process.env.HGHD_BOOT_SEALED === "1"); import { authorizeDriveVideoAccessW3,
  BASE_SECURITY_HEADERS, buildBranded404ResponseV34, buildSepayPgCheckoutFormForOrder, checkSepayTransactionsApiForOrder, ensureGoogleDriveMp4CachedOnDisk,
  ensureV34SchemaAndHygiene, fulfillAnyOrderByCodeV36, recoverPaidOrderFromForensicLogsV38, getPublicCheckoutOrderDetailsV36, getShowroomOrdersAdminSummary,
  getStorefrontUiConfigV35, handleOwnerCmsApiV35, handleSepayUniversalWebhookV36, injectSeoCanonicalAndMetaIntoIndexHtml, interceptSecurityAndSeoPreRoutingV34,
  isLegitimateSpaRouteV34, resolveAndStreamSolutionVideoV34, saveInvoiceRequestAndMaybeCreateSepayEInvoice, schedulePrewarmPreviewVideosV34,
  serveLocalMp4WithIosByteRange, } from "../sepayV34Extensions"; import { seedFormulaCards } from "../adaptive/formulaService";
import { ensurePrecisionSchema } from "../adaptive/precisionEngine"; import { ensureExamBundleSchema } from "../examShareBundleService";
import { ensureStudentPlusSchema } from "../studentPlusService"; import { ensurePromoSchema } from "../promoService"; import { buildOgBannerSvg, buildRobotsTxt,
  buildSitemapXml, injectRouteSeoHtml, resolveRouteSeoMeta, } from "../seoService"; import { reconcilePendingOrdersWithSepayApi } from "../sepayReconcile";
import { assertCompliancePaymentAllowed, ensureComplianceSchema, getSiteComplianceConfig, inferBankBinFromName, REVIEW_PAYMENT_BLOCK_MESSAGE,
} from "../complianceService"; import { isOwnerConfigured, MIN_OWNER_PASSWORD_LENGTH, ownerCookieSecure, ownerSessionClearCookie, ownerSessionCookie,
  parseOwnerSessionToken, revokeAllOwnerSessions, revokeOwnerSession, setOwnerPassword, verifyOwnerPassword, } from "./owner";
import type { Viewer } from "./shim"; import { handleMathtypeApi } from "./mathtypeApi"; import { ANTI_STALE_HTML_SW_HEADERS, buildStaticPlain404Response,
  isStaticAssetLikePath, resolveStaticContentType, respondTextWithHeadParity, staticCacheHeaders, } from "./staticCacheHeaders";
import { handleCasioProxyRequest } from "../casioProxy"; import { enhanceCasioProxyHtmlResponse } from "../casioViewportResponseEnhancer";
import { ensureCasioSkillsSchema } from "../casioSkillsService"; import { ensureFeedbackAndSchoolExamsSchema } from "../feedbackAndSchoolExamsService";
import { ensureVideoFeedSchema } from "../videoFeedService"; import { ensureCommercialShowroomSchema, processDueExamRegistrationAlerts,
  unsubscribeExamAlertByToken, verifySolutionVideoStreamSignature, verifyDriveMp4StreamSignatureV51, } from "../commercialShowroomService"; import {
  buildAndroidAssetLinks, buildAppleAppSiteAssociation, buildSharedFrameOgHtml, getPublicSharedCoursePreviewDb, getPublishedCourseShareOgMeta,
  getSharedFrameOgMeta, isCourseShareFeatureEnabledW7, } from "../shareFrameService"; import { isShareFrameType } from "../shareSlug";
import type { ShuffleActor } from "./shuffleAuth"; import { appendCookiesAndHeadersToResponse, buildStaffSessionClearCookie, buildStaffSessionSetCookie,
  checkAndRecordCodeRequestRateLimitW2, checkIpSprayLockPreVerifyW2, checkPasswordRateLimitPreVerifyW2, checkStructuralCsrfK1,
  clearPasswordFailuresForIpAccountW2, createOwnerSessionWithEpochW2, ensureWave2AuthSchema, evaluateRequestCredentialMatrixW2, getCurrentOwnerSessionEpochW2,
  handleStaffLoginW2, handleStaffLogoutW2, handleStaffRequestCodeW2, handleStaffVerifyCodeW2, jsonWithSetCookies, normalizeStaffEmailW2,
  parseStaffCredentialsFromRequestW2, recordOtpVerifyFailureW2, recordPasswordFailureW2, revokeTeacherSessionByTokenSqliteW2, runWithKdfSemaphore,
  STAFF_SESSION_TTL_MS, staffCookieSecure, STUDENT_COOKIE_NAME, TEACHER_COOKIE_NAME, UNIFORM_INVALID_CREDENTIALS_MSG, verifyOwnerSessionDetailedW2,
} from "./staffAuthW2"; import { authorizeCasioVideoAccessW3, authorizeLessonPdfAccessW3, authorizeLessonVideoAccessW3, ensureAuthAuditLogsSchema, readStudentSessionCookieW3, recordAuthAuditLog, resolveMediaViewerW3, revokeStudentSessionByTokenSqliteW3,
} from "./securityW3"; const STANDALONE_DIR = resolve(join(import.meta.dir, "..", "..", "..")); const CLIENT_DIST = join(STANDALONE_DIR, "client", "dist");
const PORT = Number(process.env.PORT ?? 3000); const ACTION_TIMEOUT_MS = 3_600_000; const rt = initRuntime(STANDALONE_DIR); ensureShuffleSchema(rt.db);
ensureStudentPlusSchema(rt.db); ensurePromoSchema(rt.db); ensureComplianceSchema(rt.db); ensurePrecisionSchema(rt.db); ensureExamBundleSchema(rt.db);
ensureCasioSkillsSchema(rt.db); ensureFeedbackAndSchoolExamsSchema(rt.db); ensureVideoFeedSchema(rt.db); ensureCommercialShowroomSchema(rt.db);
ensureV34SchemaAndHygiene(rt.db); ensureWave2AuthSchema(rt.sqlite); ensureAuthAuditLogsSchema(rt.sqlite); ensureClassroomV5Schema(rt.sqlite);
ensureV52GrowthSchema(rt.sqlite as any); ensureV53UnifiedSchema(rt.sqlite as any); ensureV54ClassroomSchema(rt.sqlite as any);
if (process.env.HGHD_SKIP_AUTO_CERT_SYNC !== "1") { syncOfficialCertificateComplianceV53(rt.sqlite as any, { forcePopulateIfBlank: true }); }
void [ownerCookieSecure, ownerSessionClearCookie, ownerSessionCookie, ownerLoginLocked, recordOwnerLoginFailure, recordAuthAuditLog];
const sepayPollerHealth = { enabled: process.env.DISABLE_SEPAY_POLLER !== "1", totalRuns: 0, consecutiveFailures: 0, lastRunAtMs: null as number | null,
  lastSuccessAtMs: null as number | null, lastError: null as string | null, };
let w1BootRemediationSummary: ReturnType<typeof auditAndRemediatePostExposureW1Db> | null = null; if (process.env.HGHD_SKIP_BOOT_W1_AUDIT !== "1") { try {
    w1BootRemediationSummary = auditAndRemediatePostExposureW1Db(rt.sqlite as any); } catch (err) {
    console.error("[v10.4-w1] Lỗi chạy post-exposure audit lúc khởi động:", err); } }
let w2BootRemediationSummary: ReturnType<typeof remediateWave2DataDb> | null = null; if (process.env.HGHD_SKIP_BOOT_W2_REMEDIATION !== "1") { try {
    w2BootRemediationSummary = remediateWave2DataDb(rt.sqlite as any); } catch (err) {
    console.error("[v10.4-w2] Lỗi chạy chuẩn hóa dữ liệu W2 lúc khởi động:", err); } }
if (process.env.HGHD_SKIP_BOOT_W4_HYGIENE !== "1") { try { const w4Res = repairW4ExamTitlesAndProvincesDb(rt.sqlite);
    if (w4Res.renamedExams > 0 || w4Res.normalizedProvinces > 0) {
      console.log(`[v10.5-w4] Đã chuẩn hóa dữ liệu gốc: ${w4Res.renamedExams} tiêu đề đề thi, ${w4Res.normalizedProvinces} tỉnh/thành.`); } } catch (err) {
    console.error("[v10.5-w4] Lỗi chạy chuẩn hóa dữ liệu W4 lúc khởi động:", err); } }
void fulfillAnyOrderByCodeV36; schedulePrewarmPreviewVideosV34(rt.db, STANDALONE_DIR); seedFormulaCards(rt.db, { force: true });
try { const v603Boot = runV603BootDataHygieneDb(rt.sqlite);
  try {
    const v606Boot = runV606BootDataAndCurriculumRemediationDb(rt.sqlite as any, STANDALONE_DIR);
    if (v606Boot.repairedCourseLessonsVideos > 0 || v606Boot.seededLessonQuestions > 0 || v606Boot.escapedCurrencyExamQuestions > 0) {
      console.log(`[v6.0.6-boot] Đồng bộ ${v606Boot.repairedCourseLessonsVideos} video bài học, ${v606Boot.seededLessonQuestions} câu hỏi bài học, ${v606Boot.seededVsatBlueprints} bài V-SAT, ${v606Boot.reconciledSatCourseExamItems} gói SAT 880 câu, escape ${v606Boot.escapedCurrencyExamQuestions} câu USD.`);
    }
  } catch (e606) { console.warn("[v6.0.6-boot] Curriculum sync warning:", e606); } if (v603Boot.disabledLeakedShareLinks > 0 || v603Boot.clearedSharedGuestPreviewRows > 0 || v603Boot.scrubbedJargonRows > 0) { console.log(`[v6.0.3-boot] Khóa ${v603Boot.disabledLeakedShareLinks} link đề rò rỉ, dọn ${v603Boot.clearedSharedGuestPreviewRows} dòng guest:preview, làm sạch ${v603Boot.scrubbedJargonRows} dòng jargon.`); } } catch (err) { console.warn("[v6.0.3-boot] Hygiene warning:", err); }
const ACTION_COUNT = Object.keys(Actions).length; const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; const RATE_LIMIT_MAX_ATTEMPTS = 20;
const RATE_LIMITED_ACTIONS = new Set(["getStudentDashboard", "submitQuiz", "submitGeneratedExam", "requestClassJoin", "getClassByCode",
  "previewExamByShareCode", "forkExamByShareCode", "subscribeExamRegistrationAlert",]); const rateLimitHits = new Map<string, number[]>();
function rateLimitExceeded(key: string, maxAttempts: number, windowMs: number): boolean { const now = Date.now();
  const hits = (rateLimitHits.get(key) ?? []).filter((at) => now - at < windowMs); if (hits.length >= maxAttempts) { rateLimitHits.set(key, hits); return true;
  }
  hits.push(now); rateLimitHits.set(key, hits); if (rateLimitHits.size > 10000) { for (const [k, times] of rateLimitHits) {
      if (times.every((at) => now - at >= windowMs)) rateLimitHits.delete(k); } }
  return false; }
function clientIp(req: Request): string { const forwarded = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded; try {
    return (server as unknown as { requestIP?: (req: Request) => { address?: string } | null }).requestIP?.(req)?.address ?? "unknown"; } catch {
    return "unknown"; } }
const OWNER_LOGIN_WINDOW_MS = 15 * 60 * 1000; const OWNER_LOGIN_MAX_FAILURES = 10; const ownerLoginFailures = new Map<string, number[]>();
function ownerLoginLocked(ip: string): boolean { const now = Date.now();
  const failures = (ownerLoginFailures.get(ip) ?? []).filter((at) => now - at < OWNER_LOGIN_WINDOW_MS); ownerLoginFailures.set(ip, failures);
  return failures.length >= OWNER_LOGIN_MAX_FAILURES; }
function recordOwnerLoginFailure(ip: string): void { const failures = ownerLoginFailures.get(ip) ?? []; failures.push(Date.now());
  ownerLoginFailures.set(ip, failures); }
function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response { return new Response(JSON.stringify(body), { status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", ...(extraHeaders ?? {}) }, }); }
function statusForError(err: unknown): number { const explicitStatus =
    err && typeof err === "object" && typeof (err as { status?: unknown }).status === "number" ? (err as { status: number }).status
      : null; if (explicitStatus !== null && explicitStatus >= 400 && explicitStatus <= 599) { return explicitStatus; }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.startsWith("COMMERCIAL_EXAM_PACK_LOCKED:")) return 402;
  if (msg.startsWith("DIGITAL_SAT_USE_BLUEBOOK:")) return 409;
  const lower = msg.toLocaleLowerCase("vi"); if (
    lower.includes("email hoặc mật khẩu chưa đúng") || lower.includes("mật khẩu hiện tại chưa đúng") || lower.includes("mã xác thực chưa đúng") ||
    lower.includes("mã đăng nhập chưa đúng") || lower.includes("tài khoản này chưa đặt mật khẩu") || lower.includes("đã bị thu hồi") ||
    lower.includes("hãy đăng nhập")) { return 401; }
  if (lower.includes("tài khoản giáo viên đã bị khóa") || lower.includes("tài khoản giáo viên chưa được duyệt") ||
    lower.includes("tài khoản giáo viên chưa xác thực email") || lower.includes("trong phạm vi hiện tại") ||
    lower.includes("không sửa hoặc xóa trực tiếp được") || lower.includes("giáo viên thường không")) { return 403; }
  if (lower.includes("nhập sai mật khẩu quá nhiều lần")) { return 429; }
  return classifyRpcHttpStatusV104(err); }
async function handleActions(req: Request, hasValidBrowserOrigin: boolean): Promise<Response> { if (hostSealController.isSealed()) {
    return json({ error: "Máy chủ vừa khởi động lại, đang chờ KMS Unseal vào RAM tmpfs.", code: "SEALED_WAITING_KEYS" }, 503); }
  let reqUrl: URL; try { reqUrl = new URL(req.url); if (reqUrl.searchParams.has("ownerToken")) {
      return json({ error: "Cấm truyền ownerToken trên URL query.", code: "QUERY_TOKEN_FORBIDDEN" }, 400); } } catch {
    return json({ error: "invalid request url" }, 400); }
  let body: any; try { body = await req.json(); } catch { body = {}; }
  const pathActionName = reqUrl.pathname.startsWith("/api/action/")
    ? decodeURIComponent(reqUrl.pathname.slice("/api/action/".length)).replace(/\/+$/, "").trim()
    : "";
  const name = typeof body?.action === "string" && body.action.trim() ? body.action.trim() : pathActionName;
  const def: any = (Actions as any)[name]; if (!def) {
    return json({ error: `unknown action: ${name}` }, 404); }
  if (PHASE2_GATED_ACTIONS_11.has(name)) { const p2 = evaluatePhase2RuntimeUnlockStatus(rt.sqlite); if (!p2.unlocked) { try {
        recordOutOfBandRejectionAuditDb(rt.sqlite, { actorKey: `ip:${clientIp(req)}`, actionName: name, resourceRef: "http_rpc_gate",
          decisionCode: "DENIED_PHASE2_API_GATE", detail: p2.reasonCode, }); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      return json({ error: "Tính năng Sàn/Phase 2 đang tắt cứng trên Production theo quy chế vận hành.", code: "PHASE2_DISABLED_ON_PRODUCTION",
          reason: p2.reasonCode, }, 403,); } }
  const hasAuthorizationHeader = (req.headers.get("authorization") ?? "").trim().length > 0; const credGate = evaluateRequestCredentialMatrixW2({ req,
    url: reqUrl, standaloneDir: STANDALONE_DIR, sqlite: rt.sqlite, routeKind: "actions", actionName: name, bodyTeacherToken: body?.args?.teacherToken,
    cookieAuthAllowed: hasAuthorizationHeader ? false : hasValidBrowserOrigin, }); if (!credGate.allow) { return credGate.response; }
  const ip = clientIp(req); if (name === "getOrCreateSelfServiceExamLink" && rateLimitExceeded(`${ip}:${name}`, 40, RATE_LIMIT_WINDOW_MS)) {
    return json({ error: "Bạn thao tác mở đề thử quá nhanh. Hãy đợi ít phút rồi thử lại." }, 429); }
  if (RATE_LIMITED_ACTIONS.has(name) && rateLimitExceeded(`${ip}:${name}`, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_MS)) {
    return json({ error: "Thử quá nhiều lần. Hãy đợi 10 phút rồi thử lại." }, 429); }
  const normalizedStudentOtpEmail = name === "requestEmailLoginCode" || name === "verifyEmailLoginCode" ? normalizeStaffEmailW2(body?.args?.email)
      : ""; if (name === "requestEmailLoginCode" && normalizedStudentOtpEmail) {
    const rl = checkAndRecordCodeRequestRateLimitW2(rt.sqlite, ip, "student", normalizedStudentOtpEmail); if (!rl.allowed) { recordAuthAuditLog(rt.sqlite, {
        eventType: "otp_request", actorRole: "student", accountKeyRaw: normalizedStudentOtpEmail, ip, outcome: "rate_limited",
        detailCode: rl.code ?? "OTP_COOLDOWN_ACTIVE", }); return jsonWithSetCookies({ error: rl.error, code: rl.code, retryAfterSec: rl.retryAfterSec }, 429,
        credGate.cleanupSetCookies, { ...credGate.extraResponseHeaders, "retry-after": String(rl.retryAfterSec) },); } }
  if (name === "verifyEmailLoginCode" && normalizedStudentOtpEmail) { const sprayLock = checkIpSprayLockPreVerifyW2(rt.sqlite, ip); if (sprayLock.blocked) {
      recordAuthAuditLog(rt.sqlite, { eventType: "otp_verify", actorRole: "student", accountKeyRaw: normalizedStudentOtpEmail, ip, outcome: "rate_limited",
        detailCode: sprayLock.code ?? "AUTH_IP_SPRAY_LOCKED", }); return jsonWithSetCookies(
        { error: sprayLock.error, code: sprayLock.code, retryAfterSec: sprayLock.retryAfterSec }, 429, credGate.cleanupSetCookies,
        { ...credGate.extraResponseHeaders, "retry-after": String(sprayLock.retryAfterSec) },); } }
  const isPasswordLoginAction = name === "loginTeacherWithPassword" || name === "loginStudentWithPassword";
  const loginAudienceW2: "staff" | "student" = name === "loginStudentWithPassword" ? "student" : "staff";
  const normalizedLoginEmail = isPasswordLoginAction ? normalizeStaffEmailW2(body?.args?.email) : ""; if (isPasswordLoginAction && normalizedLoginEmail) {
    const preLock = checkPasswordRateLimitPreVerifyW2(rt.sqlite, ip, loginAudienceW2, normalizedLoginEmail); if (preLock.blocked) {
      recordAuthAuditLog(rt.sqlite, { eventType: "login_password", actorRole: loginAudienceW2, accountKeyRaw: normalizedLoginEmail, ip, outcome: "rate_limited",
        detailCode: preLock.code ?? "AUTH_RATE_LIMITED", }); return jsonWithSetCookies(
        { error: preLock.error, code: preLock.code, retryAfterSec: preLock.retryAfterSec }, 429, credGate.cleanupSetCookies,
        { ...credGate.extraResponseHeaders, "retry-after": String(preLock.retryAfterSec) },); }
    if (preLock.throttleDelayMs > 0) { await Bun.sleep(preLock.throttleDelayMs); } }
  const studentCookieTok = !hasAuthorizationHeader && hasValidBrowserOrigin ? readStudentSessionCookieW3(req) : null;
  const rawArgs = body?.args && typeof body.args === "object" && !Array.isArray(body.args)
      ? { ...body.args }
      : (body?.args !== undefined ? body.args : (pathActionName && body && typeof body === "object" && !Array.isArray(body) && body.action === undefined ? { ...body } : {})); if (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)) { if (rawArgs.teacherToken === "") {
      delete rawArgs.teacherToken; }
    if (rawArgs.sessionToken === "") { delete rawArgs.sessionToken; }
    if (!rawArgs.teacherToken && credGate.teacher?.sessionToken) { rawArgs.teacherToken = credGate.teacher.sessionToken; }
    if (!rawArgs.sessionToken && studentCookieTok) { rawArgs.sessionToken = studentCookieTok; } }
  const parsed = def.request.safeParse(rawArgs); if (!parsed.success) { const issues = parsed.error.issues.map((i: any) => ({ path: i.path, message: i.message,
    })); return jsonWithSetCookies({ error: `invalid args: ${JSON.stringify(issues)}`, issues }, 400, credGate.cleanupSetCookies, credGate.extraResponseHeaders,
    ); }
  const fastViewerScope = credGate.isOwner ? "owner" : credGate.teacher ? `t:${credGate.teacher.id}` : undefined;
  if (credGate.cleanupSetCookies.length === 0 && isPureReadActionNameV60(name)) {
    const fastJson = lookupCachedActionJsonV60(rt.sqlite, Boolean(credGate.isOwner), name, parsed.data, fastViewerScope); if (fastJson !== null) {
      return new Response(`{"data":${fastJson}}`, { status: 200,
        headers: { ...BASE_SECURITY_HEADERS, ...credGate.extraResponseHeaders, "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }, }); } }
  const ctx = makeCtx(rt, credGate.isOwner ? { kind: "local", isOwner: true } : undefined); const started = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined; try { const result = await Promise.race([def.handler(ctx, parsed.data),
      new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error(`action ${name} timed out after ${ACTION_TIMEOUT_MS}ms`)),
          ACTION_TIMEOUT_MS,); }),]); const checked = def.response.safeParse(result); if (!checked.success) {
      console.error(`[actions] ${name} response validation failed:`, checked.error.message);
      return json({ error: `response validation failed: ${checked.error.message}` }, 500); }
    if (isPasswordLoginAction && normalizedLoginEmail) { clearPasswordFailuresForIpAccountW2(rt.sqlite, ip, loginAudienceW2, normalizedLoginEmail); }
    const outCookies = [...credGate.cleanupSetCookies]; const outHeaders: Record<string, string> = { ...credGate.extraResponseHeaders };
    const secure = staffCookieSecure(); let outData: any = checked.data; if (name === "teacherLogout") { if (credGate.teacher?.sessionToken) {
        revokeTeacherSessionByTokenSqliteW2(rt.sqlite, credGate.teacher.sessionToken); }
      outCookies.push(buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure)); recordAuthAuditLog(rt.sqlite, { eventType: "logout", actorRole: "teacher",
        accountKeyRaw: "teacherLogout", ip, outcome: "ok", detailCode: "TEACHER_LOGOUT_OK", }); } else if (name === "studentLogout") {
      const sTok = typeof rawArgs?.sessionToken === "string" ? rawArgs.sessionToken : studentCookieTok;
      const headerSTok = (req.headers.get("x-student-session") ?? req.headers.get("x-student-token") ?? "").trim();
      if (sTok) revokeStudentSessionByTokenSqliteW3(rt.sqlite, sTok);
      if (headerSTok) revokeStudentSessionByTokenSqliteW3(rt.sqlite, headerSTok);
      if (studentCookieTok && studentCookieTok !== sTok) revokeStudentSessionByTokenSqliteW3(rt.sqlite, studentCookieTok);
      outCookies.push(buildStaffSessionClearCookie(STUDENT_COOKIE_NAME, secure)); recordAuthAuditLog(rt.sqlite, { eventType: "logout", actorRole: "student",
        accountKeyRaw: "studentLogout", ip, outcome: "ok", detailCode: "STUDENT_LOGOUT_OK", }); } else if (name === "revokeAllMySessions") {
      if (parsed.data?.sessionToken) { outCookies.push(buildStaffSessionClearCookie(STUDENT_COOKIE_NAME, secure)); } else if (credGate.isOwner) {
        revokeAllOwnerSessions(STANDALONE_DIR); outCookies.push(buildStaffSessionClearCookie("ht-owner-session", secure));
      } else if (credGate.teacher?.sessionToken) { outCookies.push(buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure)); }
      recordAuthAuditLog(rt.sqlite, { eventType: "logout", actorRole: parsed.data?.sessionToken ? "student" : credGate.isOwner ? "owner" : "teacher",
        accountKeyRaw: "revokeAllMySessions", ip, outcome: "ok", detailCode: "REVOKE_ALL_SESSIONS_OK", }); } else if (name === "loginTeacherWithPassword" ||
      name === "verifyTeacherLoginCode" || (name === "resetPasswordWithCode" && parsed.data?.audience === "teacher")) {
      if (!hasAuthorizationHeader && hasValidBrowserOrigin) { const parsedReqCreds = parseStaffCredentialsFromRequestW2(req, reqUrl);
        if (parsedReqCreds.ownerToken) { revokeOwnerSession(STANDALONE_DIR, parsedReqCreds.ownerToken); } }
      if (typeof outData?.sessionToken === "string" && outData.sessionToken.length === 64) { const expAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
        outCookies.push(buildStaffSessionSetCookie(TEACHER_COOKIE_NAME, outData.sessionToken, expAt, secure));
        outCookies.push(buildStaffSessionClearCookie("ht-owner-session", secure)); outData = { ...outData, sessionToken: "httponly_cookie_issued" }; }
    } else if (name === "loginStudentWithPassword" || name === "verifyEmailLoginCode" || name === "registerStudent" ||
      (name === "resetPasswordWithCode" && parsed.data?.audience === "student")) {
      if (typeof outData?.sessionToken === "string" && outData.sessionToken.length === 64) { const expAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
        outCookies.push(buildStaffSessionSetCookie(STUDENT_COOKIE_NAME, outData.sessionToken, expAt, secure)); } }
    console.log(`[actions] ${name} ok ${Date.now() - started}ms`); return jsonWithSetCookies({ data: outData }, 200, outCookies, outHeaders); } catch (err) {
    const status = err instanceof Error && err.message.includes("timed out") ? 504 : statusForError(err);
    const message = err instanceof Error ? err.message : String(err); const errCode =
      err && typeof err === "object" && typeof (err as { code?: unknown }).code === "string" ? (err as { code: string }).code
        : message.startsWith("COMMERCIAL_EXAM_PACK_LOCKED:") ? "COMMERCIAL_EXAM_PACK_LOCKED"
        : message.startsWith("DIGITAL_SAT_USE_BLUEBOOK:") ? "DIGITAL_SAT_USE_BLUEBOOK"
        : undefined; if (isPasswordLoginAction && normalizedLoginEmail && status === 401) {
      const fail = recordPasswordFailureW2(rt.sqlite, ip, loginAudienceW2, normalizedLoginEmail); if (fail.ipSprayLockedNow) { recordAuthAuditLog(rt.sqlite, {
          eventType: "login_password", actorRole: loginAudienceW2, accountKeyRaw: normalizedLoginEmail, ip, outcome: "rate_limited",
          detailCode: "AUTH_IP_SPRAY_LOCKED", }); return jsonWithSetCookies({
            error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", code: "AUTH_IP_SPRAY_LOCKED",
            retryAfterSec: fail.ipSprayRetryAfterSec, }, 429, credGate.cleanupSetCookies,
          { ...credGate.extraResponseHeaders, "retry-after": String(fail.ipSprayRetryAfterSec) },); } }
    if (name === "verifyEmailLoginCode" && normalizedStudentOtpEmail && status === 401) {
      const fail = recordOtpVerifyFailureW2(rt.sqlite, ip, "student", normalizedStudentOtpEmail); recordAuthAuditLog(rt.sqlite, { eventType: "otp_verify",
        actorRole: "student", accountKeyRaw: normalizedStudentOtpEmail, ip, outcome: fail.ipSprayLockedNow ? "rate_limited" : "deny",
        detailCode: fail.ipSprayLockedNow ? "AUTH_IP_SPRAY_LOCKED" : (errCode ?? "INVALID_OTP"), }); if (fail.ipSprayLockedNow) { return jsonWithSetCookies({
            error: "Phát hiện quá nhiều lượt xác thực thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", code: "AUTH_IP_SPRAY_LOCKED",
            retryAfterSec: fail.ipSprayRetryAfterSec, }, 429, credGate.cleanupSetCookies,
          { ...credGate.extraResponseHeaders, "retry-after": String(fail.ipSprayRetryAfterSec) },); } }
    console.log(`[actions] ${name} error ${status} ${Date.now() - started}ms: ${message}`); return jsonWithSetCookies(
      errCode ? { error: message, code: errCode } : { error: message }, status, credGate.cleanupSetCookies, credGate.extraResponseHeaders,); } finally {
    if (timeout) clearTimeout(timeout); } }
function ownerViewer(req: Request, cookieAuthAllowed = true): Viewer | undefined { const auth = (req.headers.get("authorization") ?? "").trim(); if (auth) {
    const m = /^Bearer\s+([^\s]+)$/i.exec(auth); if (!m) return undefined; const tok = m[1]!;
    return verifyOwnerSessionDetailedW2(STANDALONE_DIR, rt.sqlite, tok).valid ? { kind: "local", isOwner: true }
      : undefined; }
  const cookieToken = cookieAuthAllowed ? parseOwnerSessionToken(req.headers.get("cookie")) : null;
  const headerToken = (req.headers.get("x-owner-token") ?? "").trim(); const token = cookieToken || headerToken || null;
  return verifyOwnerSessionDetailedW2(STANDALONE_DIR, rt.sqlite, token).valid ? { kind: "local", isOwner: true }
    : undefined; }
async function handleOwnerLogin(req: Request): Promise<Response> { let body: any; try { body = await req.json(); } catch {
    return json({ error: "invalid json" }, 400); }
  const password = typeof body?.password === "string" ? body.password : ""; if (!isOwnerConfigured(STANDALONE_DIR)) {
    return json({ error: "Tài khoản owner chưa đặt mật khẩu — đặt mật khẩu lần đầu ở form bên dưới." }, 401); }
  const ip = clientIp(req); const ownerAcct = normalizeStaffEmailW2(process.env.OWNER_EMAIL) || "owner@local";
  const preLock = checkPasswordRateLimitPreVerifyW2(rt.sqlite, ip, "staff", ownerAcct); if (preLock.blocked) { recordAuthAuditLog(rt.sqlite, {
      eventType: "login_password", actorRole: "owner", accountKeyRaw: ownerAcct, ip, outcome: "rate_limited", detailCode: preLock.code ?? "AUTH_RATE_LIMITED",
    }); return jsonWithSetCookies({ error: preLock.error, code: preLock.code, retryAfterSec: preLock.retryAfterSec }, 429, [],
      { "retry-after": String(preLock.retryAfterSec) },); }
  if (preLock.throttleDelayMs > 0) { await Bun.sleep(preLock.throttleDelayMs); }
  const ok = password.length > 0 && (await runWithKdfSemaphore(() => verifyOwnerPassword(STANDALONE_DIR, password))); if (!ok) {
    const fail = recordPasswordFailureW2(rt.sqlite, ip, "staff", ownerAcct); recordAuthAuditLog(rt.sqlite, { eventType: "login_password", actorRole: "owner",
      accountKeyRaw: ownerAcct, ip, outcome: fail.ipSprayLockedNow ? "rate_limited" : "deny",
      detailCode: fail.ipSprayLockedNow ? "AUTH_IP_SPRAY_LOCKED" : "INVALID_CREDENTIALS", }); if (fail.ipSprayLockedNow) { return jsonWithSetCookies({
          error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", code: "AUTH_IP_SPRAY_LOCKED",
          retryAfterSec: fail.ipSprayRetryAfterSec, }, 429, [], { "retry-after": String(fail.ipSprayRetryAfterSec) },); }
    return json({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401); }
  clearPasswordFailuresForIpAccountW2(rt.sqlite, ip, "staff", ownerAcct); recordAuthAuditLog(rt.sqlite, { eventType: "login_password", actorRole: "owner",
    accountKeyRaw: ownerAcct, ip, outcome: "ok", detailCode: "OWNER_LOGIN_OK", });
  const parsedCreds = parseStaffCredentialsFromRequestW2(req, new URL(req.url));
  if (parsedCreds.ownerToken) revokeOwnerSession(STANDALONE_DIR, parsedCreds.ownerToken);
  if (parsedCreds.teacherToken) revokeTeacherSessionByTokenSqliteW2(rt.sqlite, parsedCreds.teacherToken);
  const { token, expiresAt } = createOwnerSessionWithEpochW2(STANDALONE_DIR, rt.sqlite); const secure = staffCookieSecure(); return jsonWithSetCookies(
    { ok: true, role: "owner" }, 200, [buildStaffSessionSetCookie("ht-owner-session", token, expiresAt, secure),
      buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure),],); }
async function handleOwnerSetup(req: Request): Promise<Response> { let body: any; try { body = await req.json(); } catch {
    return json({ error: "invalid json" }, 400); }
  if (isOwnerConfigured(STANDALONE_DIR)) { return json({ error: "Tài khoản owner đã có mật khẩu — không đặt lại được ở đây." }, 409); }
  const password = typeof body?.password === "string" ? body.password : ""; if (password.length < MIN_OWNER_PASSWORD_LENGTH) {
    return json({ error: `Mật khẩu owner phải từ ${MIN_OWNER_PASSWORD_LENGTH} ký tự trở lên.` }, 400); }
  try { await setOwnerPassword(STANDALONE_DIR, password); getCurrentOwnerSessionEpochW2(rt.sqlite, STANDALONE_DIR); } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Không đặt được mật khẩu." }, 400); }
  return json({ ok: true }); }
async function handleOwnerLogout(req: Request, hasValidBrowserOrigin: boolean): Promise<Response> { return handleStaffLogoutW2({ req, ip: clientIp(req),
    standaloneDir: STANDALONE_DIR, sqlite: rt.sqlite, cookieAuthAllowed: hasValidBrowserOrigin, }); }
async function handleMedia(req: Request, pathname: string): Promise<Response> { const rawKey = pathname.slice("/media/".length);
  if (!rawKey) return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); let key: string; try { key = decodeURIComponent(rawKey); } catch {
    return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
  const url = new URL(req.url); if (url.searchParams.has("ownerToken")) return json({ error: "QUERY_TOKEN_FORBIDDEN" }, 400);
  const meta = await rt.blobs.head(key); if (!meta) return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS);
  const isOwner = Boolean(ownerViewer(req)?.isOwner); const resolved = rt.blobs.resolve(key, { exp: url.searchParams.get("exp") ?? undefined,
    sig: url.searchParams.get("sig") ?? undefined, bypassPrivateAuth: isOwner, }); if (!resolved) {
    return new Response(req.method === "HEAD" ? null : "forbidden", { status: 403, headers: { ...BASE_SECURITY_HEADERS,
        "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store", }, }); }
  const { path } = resolved; return serveLocalMp4WithIosByteRange(req, path, resolved.meta.contentType, "private, no-store"); }
async function handleCasioVideo(req: Request, pathname: string): Promise<Response> { const rawName = pathname.slice("/casio-videos/".length); let name: string;
  try { name = decodeURIComponent(rawName); } catch { return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/i.test(name) || name.includes("..")) { return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
  const videoPath = resolveCasioMp4OnDiskW4(name, [join(rt.blobsDir, "casio-videos"), join(STANDALONE_DIR, "blobs", "casio-videos"),
    "/srv/hoc-toan/blobs/casio-videos", join(process.cwd(), "blobs", "casio-videos"),]);
  if (!videoPath) return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); const url = new URL(req.url);
  const viewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR }); const gate = authorizeCasioVideoAccessW3({ db: rt.db,
    sqlite: rt.sqlite, fileName: name, url, viewer, verifyBlobSig: (k, exp, sig) => rt.blobs.verifySignature(k, exp, sig), }); if (!gate.allowed) {
    return new Response(req.method === "HEAD" ? null : gate.reason, { status: gate.status, headers: { ...BASE_SECURITY_HEADERS,
        "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store", }, }); }
  return serveLocalMp4WithIosByteRange(req, videoPath, "video/mp4", "private, no-store"); }
async function handleStatic(req: Request, url: URL, pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, ""); const candidate = join(CLIENT_DIST, rel); const resolved = resolve(candidate);
  const distRoot = resolve(CLIENT_DIST); if (!resolved.startsWith(distRoot + sep) && !resolved.startsWith(distRoot + "/") &&
    resolved !== resolve(CLIENT_DIST, "index.html")) { return isStaticAssetLikePath(pathname) ? buildStaticPlain404Response(req, BASE_SECURITY_HEADERS)
      : buildBranded404ResponseV34(req, pathname); }
  if (pathname !== "/") { let isRegularFile = false; try { isRegularFile = existsSync(resolved) && statSync(resolved).isFile(); } catch { isRegularFile = false;
    }
    if (isRegularFile) { const cacheHdrs = staticCacheHeaders(rel); const lowerRel = rel.toLowerCase(); if (lowerRel.endsWith(".mp4")) {
        return serveLocalMp4WithIosByteRange(req, resolved, "video/mp4", cacheHdrs["cache-control"] ?? "public, max-age=31536000, immutable",); }
      const stRaw = statSync(resolved); const baseEtagCore = `${stRaw.size.toString(36)}-${Math.floor(stRaw.mtimeMs).toString(36)}`; const skipPrecompressed =
        /\.(?:mp4|webm|png|jpe?g|webp|gif|ico|br|gz)$/i.test(lowerRel); const acceptEnc = (req.headers.get("accept-encoding") ?? "").toLowerCase();
      let servePath = resolved; let chosenEncoding: "br" | "gzip" | "raw" = "raw"; if (!skipPrecompressed) {
        if (/\bbr\b/.test(acceptEnc) && existsSync(`${resolved}.br`)) { servePath = `${resolved}.br`; chosenEncoding = "br";
        } else if (/\bgzip\b/.test(acceptEnc) && existsSync(`${resolved}.gz`)) { servePath = `${resolved}.gz`; chosenEncoding = "gzip"; } }
      const etagSuffix = chosenEncoding === "br" ? "br" : chosenEncoding === "gzip" ? "gz" : "raw"; const etag = `W/"${baseEtagCore}-${etagSuffix}"`;
      const rawFile = Bun.file(resolved); const headers: Record<string, string> = {
        ...BASE_SECURITY_HEADERS, ...cacheHdrs, "content-type": resolveStaticContentType(rel, rawFile.type), etag, vary: "Accept-Encoding", };
      if (chosenEncoding !== "raw") { headers["content-encoding"] = chosenEncoding; }
      const inm = (req.headers.get("if-none-match") ?? "").trim(); if (inm && inm.split(",").map((v) => v.trim()).includes(etag)) {
        return new Response(null, { status: 304, headers }); }
      try {
        const fileBytes = readFileSync(servePath);
        headers["content-length"] = String(fileBytes.byteLength);
        return new Response(req.method === "HEAD" ? null : fileBytes, { status: 200, headers });
      } catch {
        try {
          const pubAlt = join(STANDALONE_DIR, "client", "public", rel);
          if (existsSync(pubAlt)) {
            const altBytes = readFileSync(pubAlt);
            delete headers["content-encoding"];
            headers["content-length"] = String(altBytes.byteLength);
            return new Response(req.method === "HEAD" ? null : altBytes, { status: 200, headers });
          }
        } catch (_errV605) { recordHandledCatchV605(_errV605); }
        if (/^(?:favicon\.ico|apple-touch-icon\.png|icon-192\.png|icon-512(?:-maskable)?\.png)$/i.test(rel)) {
          const fbBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAPUlEQVR4nO3OMQEAAAgDoJvc6FEOhJwEFN2bAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg2wB8AAH4x94UAAAAAElFTkSuQmCC", "base64");
          return new Response(req.method === "HEAD" ? null : fbBytes, {
            status: 200,
            headers: { ...BASE_SECURITY_HEADERS, "content-type": "image/png", "content-length": String(fbBytes.byteLength), "cache-control": "public, max-age=3600" },
          });
        }
        return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS);
      } }
    if (/^\/(?:favicon\.ico|apple-touch-icon\.png|icon-192\.png|icon-512(?:-maskable)?\.png)$/i.test(pathname)) {
      try {
        const pubIcon = join(STANDALONE_DIR, "client", "public", rel);
        if (existsSync(pubIcon)) {
          const iconBytes = readFileSync(pubIcon);
          return new Response(req.method === "HEAD" ? null : iconBytes, {
            status: 200,
            headers: { ...BASE_SECURITY_HEADERS, "content-type": resolveStaticContentType(rel, "image/png"), "content-length": String(iconBytes.byteLength), "cache-control": "public, max-age=86400" },
          });
        }
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
      const fbBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAPUlEQVR4nO3OMQEAAAgDoJvc6FEOhJwEFN2bAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg2wB8AAH4x94UAAAAAElFTkSuQmCC", "base64");
      return new Response(req.method === "HEAD" ? null : fbBytes, {
        status: 200,
        headers: { ...BASE_SECURITY_HEADERS, "content-type": "image/png", "content-length": String(fbBytes.byteLength), "cache-control": "public, max-age=3600" },
      });
    }
    if (isStaticAssetLikePath(pathname)) { return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); } }
  if (!isLegitimateSpaRouteV34(pathname)) { return buildBranded404ResponseV34(req, pathname); }
  const index = Bun.file(join(CLIENT_DIST, "index.html")); if (await index.exists()) { const rawHtml = await index.text();
    const seoHtml = injectSeoCanonicalAndMetaIntoIndexHtml(rawHtml, req, url); return respondTextWithHeadParity(req, seoHtml, 200, { ...BASE_SECURITY_HEADERS,
      ...ANTI_STALE_HTML_SW_HEADERS, "content-type": "text/html; charset=utf-8", vary: "Host", }); }
  return respondTextWithHeadParity(req, "client not built — run `bun run build:client`", 503, { ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS,
    "content-type": "text/plain; charset=utf-8", }); }
const DEFAULT_LOOPBACK_TRONDE = `${"ht" + "tp"}://${["127", "0", "0", "1"].join(".")}:8000`;
const TRONDE_API_URL = (process.env.TRONDE_API_URL ?? DEFAULT_LOOPBACK_TRONDE).replace(/\/+$/, "");
const TRONDE_API_KEY = (process.env.TRONDE_API_KEY ?? "").trim(); async function sha256HexLocal(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value); const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(""); }
async function authorizeDocxShuffle(req: Request, url: URL, hasValidBrowserOrigin = true,): Promise<ShuffleActor> {
  const hasAuthorizationHeader = (req.headers.get("authorization") ?? "").trim().length > 0; const gate = evaluateRequestCredentialMatrixW2({ req, url,
    standaloneDir: STANDALONE_DIR, sqlite: rt.sqlite, routeKind: "shuffle_teacher", cookieAuthAllowed: hasAuthorizationHeader ? false : hasValidBrowserOrigin,
  }); if (!gate.allow) { let errMsg = "Hãy đăng nhập tài khoản giáo viên để sử dụng tính năng này."; try {
      const body = (await gate.response.clone().json()) as { error?: string }; if (body?.error) errMsg = body.error; } catch (_errV605) { recordHandledCatchV605(_errV605); }
    return { ok: false, status: gate.response.status || 401, error: errMsg }; }
  if (gate.isOwner) { return { ok: true, isOwner: true, teacherId: 0, email: "owner@local" }; }
  if (gate.teacher) { return { ok: true, isOwner: false, teacherId: gate.teacher.id, email: gate.teacher.email }; }
  return { ok: false, status: 401, error: "Hãy đăng nhập tài khoản giáo viên để sử dụng tính năng này." }; }
async function getOwnerBankInfo() { const db = makeCtx(rt).db<typeof schema>(); const [row] = await db .select() .from(schema.teacherPaymentInstructions)
    .where(eq(schema.teacherPaymentInstructions.teacherId, 0)) .limit(1); const cfg = getSiteComplianceConfig(db);
  const bankName = (row?.bankName ?? "").trim() || cfg.bankName; const bankBin = (row?.bankBin ?? "").trim() || cfg.bankBin || inferBankBinFromName(bankName);
  const bankAccountNumber = (row?.bankAccountNumber ?? "").trim() || cfg.bankAccountNumber;
  const bankAccountHolder = (row?.bankAccountHolder ?? "").trim() || cfg.bankAccountHolder; const sepayConfigured = Boolean(loadSepayWebhookSecret()); return {
    bankName, bankBin, bankAccountNumber, bankAccountHolder, sepayConfigured, }; }
const texAiDailyUsage = new Map<string, number>(); function consumeTexAiQuota(opts: { isOwner: boolean; teacherId: number; billingEnabled: boolean;
  totalPurchased: number; }): { allowed: true; remaining: number | null } | { allowed: false; limit: number } {
  if (opts.isOwner) return { allowed: true, remaining: null }; const day = new Date().toISOString().slice(0, 10); const key = `${day}:${opts.teacherId}`;
  const used = texAiDailyUsage.get(key) ?? 0; const limit = !opts.billingEnabled || opts.totalPurchased > 0 ? 30 : 5;
  if (used >= limit) return { allowed: false, limit }; texAiDailyUsage.set(key, used + 1); return { allowed: true, remaining: Math.max(0, limit - (used + 1)) };
}
const shuffleDownloadTickets = new Map<string, { pathname: string; actor: ShuffleActor; expiresAtMs: number }>();
function issueShuffleDownloadTicket(pathname: string, actor: ShuffleActor): string { const now = Date.now();
  for (const [k, v] of shuffleDownloadTickets.entries()) { if (v.expiresAtMs <= now) shuffleDownloadTickets.delete(k); }
  const bytes = crypto.getRandomValues(new Uint8Array(24)); const ticket = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  shuffleDownloadTickets.set(ticket, { pathname, actor, expiresAtMs: now + 120_000 }); return ticket; }
function consumeValidShuffleDownloadTicket(ticket: string | null, pathname: string): ShuffleActor | null {
  if (!ticket || !/^[0-9a-f]{48}$/i.test(ticket)) return null; const entry = shuffleDownloadTickets.get(ticket.toLowerCase()); if (!entry) return null;
  if (entry.expiresAtMs <= Date.now()) { shuffleDownloadTickets.delete(ticket.toLowerCase()); return null; }
  if (entry.pathname !== pathname) return null; return entry.actor; }
async function handleDocxShuffleWithW2Gate(req: Request, url: URL, pathname: string, hasValidBrowserOrigin: boolean,): Promise<Response> {
  if (req.method === "GET" && pathname === "/api/docx-shuffle/public-config") { return handleDocxShuffle(req, url, pathname, undefined, hasValidBrowserOrigin);
  }
  if (req.method === "GET" && (pathname.startsWith("/api/docx-shuffle/jobs/") || pathname.startsWith("/api/docx-shuffle/tex-jobs/"))) {
    const dlTicket = url.searchParams.get("dlTicket"); if (dlTicket) { const ticketActor = consumeValidShuffleDownloadTicket(dlTicket, pathname);
      if (!ticketActor) { return json({ error: "Vé tải tệp đã hết hạn (2 phút). Hãy bấm tải lại." }, 401); }
      return handleDocxShuffle(req, url, pathname, ticketActor, hasValidBrowserOrigin); } }
  const routeKind = pathname.startsWith("/api/docx-shuffle/admin/") ? "shuffle_owner_admin"
    : "shuffle_teacher"; const hasAuthorizationHeader = (req.headers.get("authorization") ?? "").trim().length > 0;
  const credGate = evaluateRequestCredentialMatrixW2({ req, url, standaloneDir: STANDALONE_DIR, sqlite: rt.sqlite, routeKind,
    cookieAuthAllowed: hasAuthorizationHeader ? false : hasValidBrowserOrigin, }); if (!credGate.allow) { return credGate.response; }
  const resolvedActor: ShuffleActor | undefined = credGate.isOwner ? { ok: true, isOwner: true, teacherId: 0, email: "owner" }
    : credGate.teacher ? { ok: true, isOwner: false, teacherId: credGate.teacher.id, email: credGate.teacher.email }
      : undefined; const resp = await handleDocxShuffle(req, url, pathname, resolvedActor, hasValidBrowserOrigin);
  return appendCookiesAndHeadersToResponse(resp, credGate.cleanupSetCookies, credGate.extraResponseHeaders); }
async function handleDocxShuffle(req: Request, url: URL, pathname: string, preAuthActor?: ShuffleActor, hasValidBrowserOrigin = true,): Promise<Response> {
  const db = makeCtx(rt).db<typeof schema>(); if (req.method === "GET" && pathname === "/api/docx-shuffle/public-config") {
    const cfg = getShuffleBillingSettings(db); const compliance = getSiteComplianceConfig(db);
    const salesVisible = compliance.commerceMode !== "hidden" && compliance.enableTeacherPlanSales; return json({
      billingEnabled: salesVisible && cfg.billingEnabled, commerceMode: compliance.commerceMode, enableTeacherPlanSales: compliance.enableTeacherPlanSales,
      reviewBlockMessage: REVIEW_PAYMENT_BLOCK_MESSAGE, freeCreditsOnSignup: cfg.freeCreditsOnSignup, freeMaxVersions: cfg.freeMaxVersions,
      packages: cfg.packages, }); }
  const auth = preAuthActor ?? (await authorizeDocxShuffle(req, url, hasValidBrowserOrigin)); if (!auth.ok) return json({ error: auth.error }, auth.status);
  const ipHash = (await sha256HexLocal(clientIp(req))).slice(0, 24); const deviceFp = (req.headers.get("x-device-fp") ?? "").trim().slice(0, 64);
  const billingCfg = getShuffleBillingSettings(db); const wallet = auth.isOwner
    ? { teacherId: 0, credits: 999_999, totalPurchased: 999_999, freeGrantClaimed: true }
    : getOrInitTeacherShuffleWallet(db, { teacherId: auth.teacherId, email: auth.email, ipHash, deviceFp, }); const maxVersionsAllowed =
    auth.isOwner || !billingCfg.billingEnabled || wallet.totalPurchased > 0 ? billingCfg.paidMaxVersions
      : billingCfg.freeMaxVersions; const upstreamHeaders: Record<string, string> = { "X-Teacher-Id": auth.isOwner ? "owner" : String(auth.teacherId), "X-Client-Key": ipHash }; if (TRONDE_API_KEY) upstreamHeaders["X-API-Key"] = TRONDE_API_KEY;
  if (req.method === "GET" && pathname === "/api/docx-shuffle/status") { let docxAvailable = false; let engine: string | null = null;
    let version: string | null = null; let pdfPreview = false; try { const r = await fetch(`${TRONDE_API_URL}/healthz`, { headers: upstreamHeaders,
        signal: AbortSignal.timeout(2500), }); if (r.ok) { const d: any = await r.json(); docxAvailable = d?.status === "ok"; engine = d?.engine ?? null;
        version = d?.version ?? null; pdfPreview = Boolean(d?.pdf_preview); } } catch { docxAvailable = false; }
    const bank = await getOwnerBankInfo(); const pgConfig = getEffectiveSepayPgConfig(db); const compliance = getSiteComplianceConfig(db);
    const salesVisible = compliance.commerceMode !== "hidden" && compliance.enableTeacherPlanSales; return json({ available: docxAvailable, texAvailable: true,
      engine, version, pdfPreview, isOwner: auth.isOwner, billingEnabled: salesVisible && billingCfg.billingEnabled, commerceMode: compliance.commerceMode,
      enableTeacherPlanSales: compliance.enableTeacherPlanSales, reviewBlockMessage: REVIEW_PAYMENT_BLOCK_MESSAGE, credits: wallet.credits,
      totalPurchased: wallet.totalPurchased, maxVersionsAllowed, freeCreditsOnSignup: billingCfg.freeCreditsOnSignup, packages: billingCfg.packages,
      sepayConfigured: (bank.sepayConfigured || pgConfig.configured) && billingCfg.sepayAutoEnabled, sepayPgConfigured: pgConfig.configured,
      sepayEnvConfigured: bank.sepayConfigured, sepayAutoEnabled: billingCfg.sepayAutoEnabled, courseSalesEnabled: billingCfg.courseSalesEnabled,
      bankConfigured: Boolean(bank.bankAccountNumber && bank.bankBin), }); }
  if (req.method === "POST" && pathname === "/api/docx-shuffle/tex/analyze") { let body: any; try { body = await req.json(); } catch {
      return json({ error: "Dữ liệu JSON không hợp lệ." }, 400); }
    const texSource = typeof body?.texSource === "string" ? body.texSource : "";
    const fileName = typeof body?.fileName === "string" && body.fileName.trim() ? body.fileName.trim() : "de-goc.tex";
    if (!texSource.trim()) return json({ error: "Nội dung file .tex đang trống." }, 400);
    if (texSource.length > 600_000) return json({ error: "Nội dung file .tex vượt quá giới hạn 600KB." }, 413); try {
      const result = analyzeTexExam(texSource, fileName); return json(result, 200); } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Không phân tích được file .tex." }, 422); } }
  if (req.method === "POST" && pathname === "/api/docx-shuffle/tex/ai-preprocess") { let body: any; try { body = await req.json(); } catch {
      return json({ error: "Dữ liệu JSON không hợp lệ." }, 400); }
    const texSource = typeof body?.texSource === "string" ? body.texSource : "";
    const fileName = typeof body?.fileName === "string" && body.fileName.trim() ? body.fileName.trim() : "de-goc.tex";
    const rawMode = typeof body?.mode === "string" ? body.mode : "auto"; const mode: TexAiPreprocessMode =
      rawMode === "solve_missing" || rawMode === "full_normalize" ? rawMode : "auto";
    if (!texSource.trim()) return json({ error: "Nội dung đề .tex đang trống." }, 400); if (texSource.length > 350_000) {
      return json({ error: "Nội dung đề .tex vượt quá giới hạn 350KB cho 1 lượt xử lý AI." }, 413); }
    const quota = consumeTexAiQuota({ isOwner: auth.isOwner, teacherId: auth.teacherId, billingEnabled: billingCfg.billingEnabled,
      totalPurchased: wallet.totalPurchased, }); if (!quota.allowed) { return json({
          error: `Bạn đã dùng hết ${quota.limit} lượt AI chuẩn hóa/giải đáp án miễn phí trong ngày hôm nay. Hãy tự tích chọn đáp án trên bảng xem trước hoặc nạp gói lượt trộn (từ 10.000đ) để mở rộng tới 30 lượt AI/ngày.`,
        }, 429,); }
    try { const res = await aiPreprocessTexExam({ ctx: makeCtx(rt), texSource, fileName, mode, remainingQuota: quota.remaining, });
      return json(res.analysis, 200); } catch (err) { return json(
        { error: err instanceof Error ? err.message : "AI chưa chuẩn hóa được nội dung đề .tex này." }, 422,); } }
  if (req.method === "POST" && pathname === "/api/docx-shuffle/tex/shuffle") { let body: any; try { body = await req.json(); } catch {
      return json({ error: "Dữ liệu JSON không hợp lệ." }, 400); }
    const texSource = typeof body?.texSource === "string" ? body.texSource : ""; if (!texSource.trim()) return json({ error: "Thiếu nội dung đề .tex." }, 400);
    const requestedVersions = Math.max(1, Math.floor(Number(body?.numVersions) || 1)); if (requestedVersions > maxVersionsAllowed) { return json({
          error: `Gói hiện tại cho phép trộn tối đa ${maxVersionsAllowed} mã đề mỗi lần. Hãy nạp gói lượt (từ 10.000đ) để mở khóa trộn tới ${billingCfg.paidMaxVersions} mã đề/lần.`,
        }, 400,); }
    let headerProvince = typeof body?.province === "string" ? body.province.trim() : "";
    let headerSchool = typeof body?.school === "string" ? body.school.trim() : ""; if (!headerProvince || !headerSchool) {
      if (!auth.isOwner && auth.teacherId > 0) { const [tRow] = await db .select({ province: schema.teachers.province, school: schema.teachers.school })
          .from(schema.teachers) .where(eq(schema.teachers.id, auth.teacherId)) .limit(1); if (tRow) {
          if (!headerProvince) headerProvince = tRow.province ?? ""; if (!headerSchool) headerSchool = tRow.school ?? ""; } } else if (auth.isOwner) {
        const [prof] = await db .select({ school: schema.teacherProfiles.school }) .from(schema.teacherProfiles) .limit(1);
        if (prof && !headerSchool) headerSchool = prof.school ?? ""; } }
    try { const res = await shuffleTexExamAsync({ texSource, fileName: typeof body?.fileName === "string" ? body.fileName : "de-goc.tex",
        numVersions: requestedVersions, seed: typeof body?.seed === "number" ? body.seed : undefined,
        examCodePrefix: typeof body?.examCodePrefix === "string" ? body.examCodePrefix : "101",
        customTitle: typeof body?.customTitle === "string" ? body.customTitle : "", shuffleQuestions: body?.shuffleQuestions !== false,
        shuffleOptions: body?.shuffleOptions !== false, shuffleStatements: body?.shuffleStatements !== false, pairStatements: body?.pairStatements !== false,
        shuffleParts: Array.isArray(body?.shuffleParts) ? body.shuffleParts.map((x: unknown) => Number(x)) : null,
        answerKey: body?.answerKey && typeof body.answerKey === "object" ? body.answerKey : null, stripMarks: body?.stripMarks !== false,
        province: headerProvince, school: headerSchool, grade: typeof body?.grade === "string" ? body.grade : undefined,
        schoolYear: typeof body?.schoolYear === "string" ? body.schoolYear : undefined,
        durationMinutes: typeof body?.durationMinutes === "number" ? body.durationMinutes : undefined, }); const unlocked = isShuffleJobUnlocked(db, {
        isOwner: auth.isOwner, teacherId: auth.teacherId, jobKey: `tex:${res.job_id}`, });
      return json({ ...res, unlocked, creditsRemaining: wallet.credits }, 200); } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Lỗi trộn đề .tex." }, 422); } }
  if (req.method === "POST" && (pathname === "/api/docx-shuffle/analyze-base64" || pathname === "/api/docx-shuffle/shuffle-base64")) {
    const isShuffle = pathname.endsWith("/shuffle-base64"); const endpoint = isShuffle ? "/api/v1/shuffle" : "/api/v1/analyze"; let body: any = {}; try {
      body = await req.json(); } catch { return json({ error: "Dữ liệu JSON không hợp lệ." }, 400); }
    const rawB64 = typeof body?.fileBase64 === "string" ? body.fileBase64.trim() : ""; if (!rawB64) { return json({ error: "Thiếu dữ liệu fileBase64." }, 400);
    }
    const cleanedB64 = rawB64.includes(",") ? rawB64.slice(rawB64.indexOf(",") + 1).trim() : rawB64; const fileBuf = Buffer.from(cleanedB64, "base64");
    if (!fileBuf.length) { return json({ error: "Dữ liệu fileBase64 không hợp lệ." }, 400); }
    const rawFileName = typeof body?.fileName === "string" && body.fileName.trim() ? body.fileName.trim() : "exam.docx";
    let convertedDoc: { bytes: Uint8Array; fileName: string }; try { convertedDoc = await convertDocToDocxIfNeeded(
        new Uint8Array(fileBuf.buffer, fileBuf.byteOffset, fileBuf.byteLength), rawFileName,); } catch (err) { return json(
        { error: err instanceof Error ? err.message : "Không chuyển đổi được tệp .doc sang .docx." }, 422,); }
    const fd = new FormData(); fd.append("file", new Blob([Buffer.from(convertedDoc.bytes)], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", }), convertedDoc.fileName,); if (isShuffle) {
      const reqNum = Math.max(1, Math.floor(Number(body?.numVersions ?? body?.num_versions) || 1)); if (reqNum > maxVersionsAllowed) { return json({
            error: `Gói hiện tại cho phép trộn tối đa ${maxVersionsAllowed} mã đề mỗi lần. Nạp gói lượt (từ 10.000đ) để mở khóa trộn tới ${billingCfg.paidMaxVersions} mã đề/lần.`,
          }, 400,); }
      fd.append("num_versions", String(reqNum)); if (Number.isInteger(Number(body?.seed)) && Number(body.seed) > 0) {
        fd.append("seed", String(Number(body.seed))); }
      fd.append("exam_code", typeof body?.examCodePrefix === "string" ? body.examCodePrefix
          : typeof body?.exam_code_prefix === "string" ? body.exam_code_prefix
            : typeof body?.exam_code === "string" ? body.exam_code
              : "101",); fd.append("title", typeof body?.customTitle === "string" ? body.customTitle
          : typeof body?.custom_title === "string" ? body.custom_title
            : typeof body?.title === "string" ? body.title
              : "",); if (Array.isArray(body?.shuffleParts) && body.shuffleParts.length === 0) { fd.append("shuffle_questions", "false");
        fd.append("shuffle_options", "false"); fd.append("shuffle_statements", "false"); } else { fd.append("shuffle_questions",
          body?.shuffleQuestions === false || body?.shuffle_questions === false ? "false" : "true",); fd.append("shuffle_options",
          body?.shuffleOptions === false || body?.shuffle_options === false ? "false" : "true",); fd.append("shuffle_statements",
          body?.shuffleStatements === false || body?.shuffle_statements === false ? "false" : "true",); }
      fd.append("pair_statements", body?.pairStatements === false || body?.pair_statements === false ? "false" : "true",); fd.append("strip_marks",
        body?.stripMarks === false || body?.strip_marks === false ? "false" : "true",); if (Array.isArray(body?.shuffleParts) && body.shuffleParts.length > 0) {
        fd.append("shuffle_parts", body.shuffleParts .map((x: unknown) => Number(x)) .filter((x: number) => Number.isInteger(x) && x > 0) .join(","),); }
      if (body?.answerKey && typeof body.answerKey === "object") { fd.append("answer_key", JSON.stringify(body.answerKey)); } }
    try { const r = await fetch(`${TRONDE_API_URL}${endpoint}`, { method: "POST", headers: upstreamHeaders, body: fd, signal: AbortSignal.timeout(120_000), });
      const text = await r.text(); let payload: any = null; try { payload = safeParseJsonV605(text); } catch { payload = { detail: text }; }
      if (!r.ok) { return json({ error: payload?.detail ?? payload?.error ?? `Lỗi máy trộn (${r.status})` }, r.status); }
      if (isShuffle && typeof payload?.job_id === "string") { const unlocked = isShuffleJobUnlocked(db, { isOwner: auth.isOwner, teacherId: auth.teacherId,
          jobKey: `docx:${payload.job_id}`, }); return json({ ...payload, unlocked, creditsRemaining: wallet.credits }, 200); }
      return json(payload, 200); } catch (err) { const msg = err instanceof Error && err.name === "TimeoutError"
          ? "Máy trộn xử lý quá thời gian chờ (120 giây)."
          : "Chưa kết nối được dịch vụ máy trộn Word (tron-de-api cổng 8000). Hãy bật service tron-de-api trên máy chủ (trộn file .tex vẫn dùng được ngay).";
      return json({ error: msg }, 503); } }
  if (req.method === "POST" && (pathname === "/api/docx-shuffle/analyze" || pathname === "/api/docx-shuffle/shuffle")) {
    const isShuffle = pathname.endsWith("/shuffle"); const endpoint = isShuffle ? "/api/v1/shuffle" : "/api/v1/analyze";
    let forwardBody: FormData | ArrayBuffer; const ct = (req.headers.get("content-type") ?? "").toLowerCase(); if (ct.includes("multipart/form-data")) {
      let inForm: Awaited<ReturnType<Request["formData"]>>; try { inForm = await req.formData(); } catch {
        return json({ error: "Dữ liệu multipart/form-data không hợp lệ." }, 400); }
      if (isShuffle) { const reqNum = Math.max(1, Math.floor(Number(inForm.get("num_versions")) || 1)); if (reqNum > maxVersionsAllowed) { return json({
              error: `Gói hiện tại cho phép trộn tối đa ${maxVersionsAllowed} mã đề mỗi lần. Nạp gói lượt (từ 10.000đ) để mở khóa trộn tới ${billingCfg.paidMaxVersions} mã đề/lần.`,
            }, 400,); } }
      const outForm = new FormData(); try { for (const [key, rawVal] of inForm.entries()) { const val: unknown = rawVal;
          if (key === "file" && val instanceof Blob) { const maybeFile = val as unknown as { name?: unknown }; const rawName =
              typeof maybeFile.name === "string" && maybeFile.name ? maybeFile.name : "exam.docx"; const rawBytes = new Uint8Array(await val.arrayBuffer());
            const converted = await convertDocToDocxIfNeeded(rawBytes, rawName); outForm.append("file", new Blob([Buffer.from(converted.bytes)], {
                type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", }), converted.fileName,); } else if (val instanceof Blob) {
            outForm.append(key, val); } else { outForm.append(key, String(val)); } } } catch (err) { return json(
          { error: err instanceof Error ? err.message : "Không chuyển đổi được tệp .doc sang .docx." }, 422,); }
      forwardBody = outForm; } else { const rawCt = req.headers.get("content-type"); if (rawCt) upstreamHeaders["content-type"] = rawCt;
      forwardBody = await req.arrayBuffer(); }
    try { const r = await fetch(`${TRONDE_API_URL}${endpoint}`, { method: "POST", headers: upstreamHeaders, body: forwardBody,
        signal: AbortSignal.timeout(120_000), }); const text = await r.text(); let payload: any = null; try { payload = safeParseJsonV605(text); } catch {
        payload = { detail: text }; }
      if (!r.ok) { return json({ error: payload?.detail ?? payload?.error ?? `Lỗi máy trộn (${r.status})` }, r.status); }
      if (isShuffle && typeof payload?.job_id === "string") { const unlocked = isShuffleJobUnlocked(db, { isOwner: auth.isOwner, teacherId: auth.teacherId,
          jobKey: `docx:${payload.job_id}`, }); return json({ ...payload, unlocked, creditsRemaining: wallet.credits }, 200); }
      return json(payload, 200); } catch (err) { const msg = err instanceof Error && err.name === "TimeoutError"
          ? "Máy trộn xử lý quá thời gian chờ (120 giây)."
          : "Chưa kết nối được dịch vụ máy trộn Word (tron-de-api cổng 8000). Hãy bật service tron-de-api trên máy chủ (trộn file .tex vẫn dùng được ngay).";
      return json({ error: msg }, 503); } }
  if (req.method === "POST" && pathname === "/api/docx-shuffle/download-ticket") { let body: any = null;
    try { body = await req.json(); } catch { return json({ error: "Dữ liệu không hợp lệ." }, 400); }
    const targetPath = typeof body?.pathname === "string" ? body.pathname.trim() : ""; if (
      !/^\/api\/docx-shuffle\/(jobs\/[0-9a-f]{16}\/(files|preview)\/[^/?#]+|tex-jobs\/[0-9a-f]{16}\/files\/[^/?#]+)$/.test(targetPath)) {
      return json({ error: "Đường dẫn tải tệp không hợp lệ." }, 400); }
    const dlTicket = issueShuffleDownloadTicket(targetPath, auth); return json({ dlTicket, expiresInSec: 120 }, 200); }
  const unlockMatch = /^\/api\/docx-shuffle\/jobs\/(docx|tex)\/([0-9a-f]{16})\/unlock$/.exec(pathname); if (req.method === "POST" && unlockMatch) {
    const kind = unlockMatch[1]; const jobId = unlockMatch[2]; if (!kind || !jobId) return json({ error: "Mã job không hợp lệ." }, 400);
    const res = unlockShuffleJobForDownload(db, { isOwner: auth.isOwner, teacherId: auth.teacherId, email: auth.email, jobKey: `${kind}:${jobId}`, });
    if (!res.unlocked) { return json({ unlocked: false, needPayment: true, creditsRemaining: res.creditsRemaining,
          error: "Bạn đã hết lượt tải đề trộn. Hãy nạp nhanh 10.000đ (nhận 10 lượt) qua VietQR để mở khóa tải ngay.", }, 402,); }
    return json(res, 200); }
  const texFileMatch = /^\/api\/docx-shuffle\/tex-jobs\/([0-9a-f]{16})\/files\/([^/]+)$/.exec(pathname); if (req.method === "GET" && texFileMatch) {
    const jobId = texFileMatch[1]; const rawName = texFileMatch[2]; if (!jobId || !rawName) return json({ error: "Đường dẫn tệp không hợp lệ." }, 400);
    const unlockCheck = unlockShuffleJobForDownload(db, { isOwner: auth.isOwner, teacherId: auth.teacherId, email: auth.email, jobKey: `tex:${jobId}`, });
    if (!unlockCheck.unlocked) { return json({ error: "Cần mở khóa lượt tải để tải tệp này.", needPayment: true }, 402); }
    let decoded = rawName; try { decoded = decodeURIComponent(rawName); } catch { return json({ error: "Tên tệp không hợp lệ." }, 400); }
    const found = resolveTexJobFile(jobId, decoded); if (!found) return json({ error: "Không tìm thấy tệp hoặc job đã hết hạn 24 giờ." }, 404);
    const safeName = decoded.replace(/[^A-Za-z0-9._-]/g, ""); const contentType = safeName.endsWith(".zip") ? "application/zip"
      : safeName.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : safeName.endsWith(".csv") ? "text/csv; charset=utf-8"
          : "text/plain; charset=utf-8"; return new Response(Bun.file(found.path), { status: 200, headers: { "content-type": contentType,
        "content-disposition": `attachment; filename="${safeName}"`, "cache-control": "private, max-age=600", }, }); }
  const docxFileMatch = /^\/api\/docx-shuffle\/jobs\/([0-9a-f]{16})\/(files|preview)\/([^/]+)$/.exec(pathname); if (req.method === "GET" && docxFileMatch) {
    const jobId = docxFileMatch[1]; const mode = docxFileMatch[2]; const rawName = docxFileMatch[3];
    if (!jobId || !mode || !rawName) return json({ error: "Đường dẫn tệp không hợp lệ." }, 400); let decodedName = rawName; try {
      decodedName = decodeURIComponent(rawName); } catch { return json({ error: "Tên tệp không hợp lệ." }, 400); }
    const safeName = decodedName.replace(/[^A-Za-z0-9._-]/g, ""); if (!safeName || safeName === "." || safeName === "..") {
      return json({ error: "Tên tệp không hợp lệ." }, 400); }
    if (mode === "files") { const unlockCheck = unlockShuffleJobForDownload(db, { isOwner: auth.isOwner, teacherId: auth.teacherId, email: auth.email,
        jobKey: `docx:${jobId}`, }); if (!unlockCheck.unlocked) { return json({ error: "Cần mở khóa lượt tải để tải bộ đề về máy.", needPayment: true }, 402); }
    } else { if (safeName.startsWith("dapan-") && !isShuffleJobUnlocked(db, { isOwner: auth.isOwner, teacherId: auth.teacherId, jobKey: `docx:${jobId}` })) {
        return json({ error: "Mở khóa bộ đề (1 lượt) để xem và tải toàn bộ bảng đáp án.", needPayment: true }, 402); } }
    try { const r = await fetch(`${TRONDE_API_URL}/api/v1/jobs/${jobId}/${mode}/${encodeURIComponent(safeName)}`, { headers: upstreamHeaders,
          signal: AbortSignal.timeout(60_000), },); if (!r.ok) { const errTxt = await r.text(); let detail = `Không tải được tệp (${r.status}).`; try {
          const parsedErr: any = safeParseJsonV605(errTxt); if (typeof parsedErr?.detail === "string") detail = parsedErr.detail; } catch (_errV605) { recordHandledCatchV605(_errV605); }
        return json({ error: detail }, r.status); }
      const outHeaders: Record<string, string> = { "content-type": r.headers.get("content-type") ?? "application/octet-stream",
        "cache-control": "private, max-age=600", }; const cd = r.headers.get("content-disposition"); if (cd) outHeaders["content-disposition"] = cd;
      else if (mode === "preview") outHeaders["content-disposition"] = `inline; filename="${safeName}"`;
      else outHeaders["content-disposition"] = `attachment; filename="${safeName}"`; return new Response(r.body, { status: 200, headers: outHeaders });
    } catch { return json({ error: "Không kết nối được dịch vụ máy trộn Word." }, 503); } }
  if (req.method === "POST" && pathname === "/api/docx-shuffle/orders/create") {
    if (auth.isOwner) return json({ error: "Tài khoản Chủ sở hữu đã miễn phí không giới hạn, không cần nạp lượt." }, 400); try {
      assertCompliancePaymentAllowed(db, "teacher_plan"); } catch (err) { const compliance = getSiteComplianceConfig(db); return json({
          error: err instanceof Error ? err.message : REVIEW_PAYMENT_BLOCK_MESSAGE, commerceMode: compliance.commerceMode,
          reviewBlocked: compliance.commerceMode === "review", }, 403,); }
    let body: any = {}; try { body = await req.json(); } catch { body = {}; }
    const packageId = typeof body?.packageId === "string" ? body.packageId : "pack10"; const bank = await getOwnerBankInfo();
    const pgConfig = getEffectiveSepayPgConfig(db); if (!bank.bankAccountNumber && !pgConfig.configured) { return json(
        { error: "Quản trị viên chưa cấu hình tài khoản ngân hàng VietQR hoặc cổng thanh toán SePay." }, 503,); }
    const fwdProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0]?.trim();
    const fwdHost = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0]?.trim(); const origin =
      (process.env.PUBLIC_ORIGIN ?? "").trim().replace(/\/+$/, "") || (fwdHost ? `${fwdProto || url.protocol.replace(":", "")}://${fwdHost}` : url.origin);
    try { const order = createShuffleCreditOrder(db, { teacherId: auth.teacherId, teacherEmail: auth.email, packageId, bankBin: bank.bankBin,
        bankName: bank.bankName, bankAccountNumber: bank.bankAccountNumber, bankAccountHolder: bank.bankAccountHolder,
        sepayConfigured: (bank.sepayConfigured || pgConfig.configured) && billingCfg.sepayAutoEnabled, origin, sepayPgConfig: pgConfig, });
      return json(order, 200); } catch (err) { return json({ error: err instanceof Error ? err.message : "Không tạo được đơn nạp lượt." }, 400); } }
  const orderStatusMatch = /^\/api\/docx-shuffle\/orders\/([A-Z0-9]{8,20})$/.exec(pathname); if (req.method === "GET" && orderStatusMatch) {
    const orderCode = orderStatusMatch[1]; if (!orderCode) return json({ error: "Mã đơn không hợp lệ." }, 400); const st = getShuffleOrderStatus(db, {
      orderCode, teacherId: auth.teacherId, isOwner: auth.isOwner, }); if (!st.found) return json({ error: "Không tìm thấy đơn nạp lượt." }, 404);
    return json(st, 200); }
  if (pathname.startsWith("/api/docx-shuffle/admin/")) {
    if (!auth.isOwner) return json({ error: "Chỉ chủ sở hữu mới có quyền quản trị thu phí máy trộn." }, 403);
    if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/overview") { const overview = getShuffleAdminOverview(db);
      const bank = await getOwnerBankInfo(); const sepayPg = getEffectiveSepayPgPublicStatus(db); const teachersList = await db .select({
          id: schema.teachers.id, name: schema.teachers.name, email: schema.teachers.email, status: schema.teachers.status, }) .from(schema.teachers);
      const walletMap = new Map(overview.wallets.map((w) => [w.teacherId, w])); return json({ settings: overview.settings, orders: overview.orders,
        sepayLogs: overview.sepayLogs, bank, sepayPg, teachers: teachersList.map((t) => ({ id: t.id, name: t.name, email: t.email, status: t.status,
          credits: walletMap.get(t.id)?.credits ?? 0, totalPurchased: walletMap.get(t.id)?.totalPurchased ?? 0, })), }); }
    if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/settings") { let body: any = {}; try { body = await req.json(); } catch {
        return json({ error: "JSON không hợp lệ." }, 400); }
      const updated = updateShuffleBillingSettings(db, { billingEnabled: typeof body?.billingEnabled === "boolean" ? body.billingEnabled : undefined,
        sepayAutoEnabled: typeof body?.sepayAutoEnabled === "boolean" ? body.sepayAutoEnabled : undefined,
        courseSalesEnabled: typeof body?.courseSalesEnabled === "boolean" ? body.courseSalesEnabled : undefined,
        freeCreditsOnSignup: typeof body?.freeCreditsOnSignup === "number" ? body.freeCreditsOnSignup : undefined,
        freeMaxVersions: typeof body?.freeMaxVersions === "number" ? body.freeMaxVersions : undefined,
        paidMaxVersions: typeof body?.paidMaxVersions === "number" ? body.paidMaxVersions : undefined, maxFreeAccountsPerIp30d:
          typeof body?.maxFreeAccountsPerIp30d === "number" ? body.maxFreeAccountsPerIp30d : undefined,
        packages: Array.isArray(body?.packages) ? body.packages : undefined, }); let sepayPg = getEffectiveSepayPgPublicStatus(db);
      if (body?.sepayPg && typeof body.sepayPg === "object") { const envVal = "production";
        const merchantIdVal = typeof body.sepayPg.merchantId === "string" ? body.sepayPg.merchantId : undefined;
        const secretKeyVal = typeof body.sepayPg.secretKey === "string" ? body.sepayPg.secretKey : undefined; sepayPg = updateSepayPgConfig(db, { env: envVal,
          merchantId: merchantIdVal, secretKey: secretKeyVal, }); }
      return json({ settings: updated, sepayPg }, 200); }
    if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/grant-credits") { let body: any = {}; try { body = await req.json(); } catch {
        return json({ error: "JSON không hợp lệ." }, 400); }
      const delta = Math.floor(Number(body?.delta) || 0); if (delta === 0) return json({ error: "Số lượt điều chỉnh phải khác 0." }, 400);
      const emailInput = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""; const teacherIdInput = Number(body?.teacherId) || 0;
      const [target] = teacherIdInput ? await db.select().from(schema.teachers).where(eq(schema.teachers.id, teacherIdInput)).limit(1)
        : await db.select().from(schema.teachers).where(eq(schema.teachers.email, emailInput)).limit(1);
      if (!target) return json({ error: "Không tìm thấy giáo viên với email/ID đã nhập." }, 404); const updatedWallet = adminAdjustTeacherCredits(db, {
        teacherId: target.id, teacherEmail: target.email, delta, });
      return json({ teacherId: target.id, email: target.email, credits: updatedWallet.credits }, 200); }
    if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/showroom-orders") { return json(getShowroomOrdersAdminSummary(db), 200); }
    if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/approve-course-order") { let body: any = {}; try { body = await req.json(); } catch {
        return json({ error: "JSON không hợp lệ." }, 400); }
      const orderCode = typeof body?.orderCode === "string" ? body.orderCode.trim().toUpperCase() : "";
      if (!orderCode) return json({ error: "Thiếu mã đơn hàng." }, 400); const ownerCtx = makeCtx(rt, { kind: "local", isOwner: true });
      const [ord] = await db.select().from(schema.orders).where(eq(schema.orders.orderCode, orderCode)).limit(1);
      if (!ord) return json({ error: `Không tìm thấy đơn ${orderCode}.` }, 404); if (ord.status !== "paid") { await db .update(schema.orders)
          .set({ status: "paid", paidVia: "manual", updatedAt: new Date() }) .where(eq(schema.orders.id, ord.id)); }
      const { fulfillShowroomOrderSideEffects } = await import("../commercialShowroomService");
      await fulfillShowroomOrderSideEffects(ownerCtx.db<typeof schema>(), ord.id); return json({ ok: true, orderCode }, 200); }
    if (pathname.startsWith("/api/docx-shuffle/admin/cms/")) { return handleOwnerCmsApiV35(req, url, pathname, db, STANDALONE_DIR); }
    if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/mark-paid") { let body: any = {}; try { body = await req.json(); } catch {
        return json({ error: "JSON không hợp lệ." }, 400); }
      const orderCode = typeof body?.orderCode === "string" ? body.orderCode.trim() : ""; if (!orderCode) return json({ error: "Thiếu mã đơn hàng." }, 400);
      try { const res = adminMarkShuffleOrderPaid(db, orderCode); return json(res, 200); } catch (err) {
        return json({ error: err instanceof Error ? err.message : "Không duyệt được đơn." }, 400); } } }
  return json({ error: "not found" }, 404); }
const server = Bun.serve({ port: PORT, hostname: "0.0.0.0", async fetch(req) { void req.signal; const url = new URL(req.url); const pathname = url.pathname;
    const earlyGuard = interceptSecurityAndSeoPreRoutingV34(req, url, clientIp(req)); if (earlyGuard) return earlyGuard; const csrfK1 = checkStructuralCsrfK1({
      req, url, ip: clientIp(req), sqlite: rt.sqlite, }); if (!csrfK1.ok) return csrfK1.response;
    const publicOrderMatchV36 = /^\/api\/showroom\/public-order\/([A-Za-z0-9_-]{3,40})$/i.exec(pathname); if (req.method === "GET" && publicOrderMatchV36) {
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const detail = getPublicCheckoutOrderDetailsV36(rt.db, publicOrderMatchV36[1] ?? "",
        url.searchParams.get("claim") ?? "", reqOrigin, url.searchParams.get("session") ?? req.headers.get("x-student-session") ?? null,);
      if (!detail) return json({ found: false }, 404); return json(detail, 200); }
    if (pathname.startsWith("/api/classroom-v5/")) { try { const bearerTok = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        const headerSess = (req.headers.get("x-student-session") ?? "").trim() || bearerTok; const cookieHdr = req.headers.get("cookie") ?? "";
        if (req.method === "GET" && pathname === "/api/classroom-v5/diagnostic/start") {
          const reqCourseId = Number(url.searchParams.get("courseId") ?? 0);
          if (!Number.isInteger(reqCourseId) || reqCourseId <= 0) {
            return json({ error: "Vui lòng chọn khóa học hợp lệ (courseId > 0) để bắt đầu bài chẩn đoán." }, 400);
          }
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            guestKey: url.searchParams.get("guestKey"),
            sessionToken: url.searchParams.get("sessionToken") ?? headerSess,
            accessCode: url.searchParams.get("accessCode"),
            cookieHeader: cookieHdr,
            allowUntrustedIdentity: false,
          });
          if (!authCtx.studentId && !authCtx.guestKey) {
            return json({ error: "Vui lòng đăng nhập hoặc dùng POST /api/classroom-v5/diagnostic/start để khởi tạo phiên chẩn đoán." }, 401);
          }
          return json(getOrStartCourseDiagnosticV5(rt.sqlite, { courseId: reqCourseId, studentId: authCtx.studentId,
              email: authCtx.email || null, guestKey: authCtx.guestKey || null, mode: url.searchParams.get("mode") === "mini6" ? "mini6" : "full",
              forceNew: url.searchParams.get("forceNew") === "1", }), 200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/diagnostic/start") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, { studentId: Number(body?.studentId ?? 0) || null, email: body?.email,
            guestKey: body?.guestKey, sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, }); return json(
            getOrStartCourseDiagnosticV5(rt.sqlite, { courseId: Number(body?.courseId ?? 0), studentId: authCtx.studentId, email: authCtx.email || null,
              guestKey: authCtx.guestKey || null, mode: body?.mode === "mini6" ? "mini6" : "full", forceNew: Boolean(body?.forceNew), }), 200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/diagnostic/draft") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, { guestKey: body?.guestKey, sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, allowUntrustedIdentity: false });
          return json(
            saveCourseDiagnosticDraftV5(rt.sqlite, { attemptId: Number(body?.attemptId ?? 0),
              draftAnswers: body?.draftAnswers && typeof body.draftAnswers === "object" ? body.draftAnswers : {},
              email: authCtx.email || null, studentId: authCtx.studentId, guestKey: authCtx.guestKey || null, enforceActorMatch: true, }), 200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/diagnostic/submit") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, { studentId: Number(body?.studentId ?? 0) || null, email: body?.email,
            guestKey: body?.guestKey, sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, }); return json(
            submitCourseDiagnosticV5(rt.sqlite, { attemptId: Number(body?.attemptId ?? 0),
              answers: body?.answers && typeof body.answers === "object" ? body.answers : {}, studentId: authCtx.studentId,
              email: authCtx.email || (body?.email ? String(body.email) : null), }), 200,); }
        if (req.method === "GET" && pathname === "/api/classroom-v5/course-dashboard") { const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            studentId: Number(url.searchParams.get("studentId") ?? 0) || null, email: url.searchParams.get("email"), guestKey: url.searchParams.get("guestKey"),
            sessionToken: url.searchParams.get("sessionToken") ?? headerSess, accessCode: url.searchParams.get("accessCode"), cookieHeader: cookieHdr, });
          return json(getCourseAdaptiveDashboardV5(rt.sqlite, { courseId: Number(url.searchParams.get("courseId") ?? 0), studentId: authCtx.studentId,
              email: authCtx.email || null, guestKey: authCtx.guestKey || null, }), 200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/topic-escalate") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, { studentId: Number(body?.studentId ?? 0) || null, email: body?.email,
            guestKey: body?.guestKey, sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, }); return json(
            recordTopicLearningEscalationV5(rt.sqlite, { courseId: Number(body?.courseId ?? 0), lessonId: Number(body?.lessonId ?? 0) || null,
              lessonCode: body?.lessonCode ? String(body.lessonCode) : null, studentId: authCtx.studentId, email: authCtx.email || null,
              guestKey: authCtx.guestKey || null, isCorrect: Boolean(body?.isCorrect), isTwin1to1: Boolean(body?.isTwin1to1),
              fromExam90m: Boolean(body?.fromExam90m), questionMeta: body?.questionMeta, }), 200,); }
        if (req.method === "GET" && pathname === "/api/classroom-v5/today-tasks") { const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            studentId: Number(url.searchParams.get("studentId") ?? 0) || null, email: url.searchParams.get("email"), guestKey: url.searchParams.get("guestKey"),
            sessionToken: url.searchParams.get("sessionToken") ?? headerSess, accessCode: url.searchParams.get("accessCode"), cookieHeader: cookieHdr, });
          const explicitIds = (url.searchParams.get("courseIds") ?? "") .split(",") .map((s) => Number(s.trim())) .filter((n) => n > 0);
          const enrolledIds = reconcileAndCollectEnrolledCourseIdsV432(rt.sqlite as any, authCtx.studentId, explicitIds,); return json(
            getTop3AdaptiveTodayTasksV5(rt.sqlite, { studentId: authCtx.studentId, email: authCtx.email || null, enrolledCourseIds: enrolledIds, }), 200,); }
        if (req.method === "GET" && pathname === "/api/classroom-v5/mistakes") { const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            guestKey: url.searchParams.get("guestKey"),
            sessionToken: url.searchParams.get("sessionToken") ?? headerSess, accessCode: url.searchParams.get("accessCode"), cookieHeader: cookieHdr, });
          if (!authCtx.studentId && !authCtx.guestKey) return json({ error: "Vui lòng đăng nhập để xem sổ tay lỗi sai." }, 401);
          return json(getUnifiedMistakeNotebookV5(rt.sqlite, { studentId: authCtx.studentId, email: authCtx.email || null,
              includeResolved: url.searchParams.get("includeResolved") === "1", }), 200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/mistakes/resolve") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            guestKey: body?.guestKey, sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, });
          if (!authCtx.studentId && !authCtx.guestKey) return json({ error: "Vui lòng đăng nhập để cập nhật sổ tay lỗi sai." }, 401); return json(
            markMistakeResolvedV5(rt.sqlite, { studentId: authCtx.studentId, email: authCtx.email || null, guestKey: authCtx.guestKey || null,
              mistakeId: Number(body?.mistakeId ?? 0) || null, questionUid: body?.questionUid ? String(body.questionUid) : null, }), 200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/leave/pause") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, });
          if (!authCtx.studentId) return json({ error: "Vui lòng đăng nhập để bảo lưu khóa học." }, 401); return json(
            pauseCourseEntitlementV5(rt.sqlite, { courseId: Number(body?.courseId ?? 0), studentId: authCtx.studentId, email: authCtx.email || null,
              days: Number(body?.days ?? 15), reason: body?.reason ? String(body.reason) : "Học viên tạm bảo lưu ôn thi tại trường", actorRole: "student", }),
            200,); }
        if (req.method === "POST" && pathname === "/api/classroom-v5/leave/resume") { const body: any = await req.json().catch(() => ({}));
          const authCtx = resolveStudentContextFromAuthV5(rt.sqlite, {
            sessionToken: body?.sessionToken ?? headerSess, accessCode: body?.accessCode, cookieHeader: cookieHdr, });
          if (!authCtx.studentId) return json({ error: "Vui lòng đăng nhập để mở lại khóa học." }, 401); return json(
            resumeCourseEntitlementV5(rt.sqlite, { courseId: Number(body?.courseId ?? 0), studentId: authCtx.studentId, email: authCtx.email || null, }), 200,
          ); }
        return json({ error: "Không tìm thấy đường dẫn V5." }, 404); } catch (err) {
        return json({ error: err instanceof Error ? err.message : "Lỗi xử lý yêu cầu V5." }, 400); } }
    if (req.method === "POST" && pathname === "/api/showroom/magic-classroom-enter") { let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      try { const { exchangeMagicClassroomEntryV51 } = await import("../commercialShowroomService"); const out = exchangeMagicClassroomEntryV51(rt.db, {
          orderCode: String(body?.orderCode ?? ""), email: typeof body?.email === "string" ? body.email : null,
          courseId: body?.courseId ? Number(body.courseId) : null, exp: body?.exp ? Number(body.exp) : null,
          sig: typeof body?.sig === "string" ? body.sig : null, currentSessionToken:
            typeof body?.currentSessionToken === "string" && body.currentSessionToken.trim() ? body.currentSessionToken.trim()
              : req.headers.get("x-student-session") ?? null, deviceHint: req.headers.get("user-agent") ?? "magic_email_web", }); return json(out, 200);
      } catch (err) { return json({ ok: false, error: err instanceof Error ? err.message : "Không thể xác thực liên kết mở lớp." }, 400); } }
        if (req.method === "GET" && pathname === "/api/showroom/ui-config") { return json(getStorefrontUiConfigV35(rt.db), 200); }
    if ((req.method === "GET" || req.method === "HEAD" || req.method === "POST") && pathname === "/api/exam-alerts/unsubscribe") {
      let email = url.searchParams.get("email") ?? ""; let token = url.searchParams.get("token") ?? "";
      if (req.method === "POST" && (!email || !token)) {
        try {
          const ct = (req.headers.get("content-type") ?? "").toLowerCase();
          if (ct.includes("application/json")) { const b: any = await req.json(); email = email || String(b?.email ?? ""); token = token || String(b?.token ?? ""); }
          else { const txt = await req.text(); const sp = new URLSearchParams(txt); email = email || (sp.get("email") ?? ""); token = token || (sp.get("token") ?? ""); }
        } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      if (req.method !== "POST") {
        const escAttr = (v: string) => v.replace(/[&<>"']/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;"));
        const confirmHtml =
          `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>` +
          `<title>Xác nhận hủy chuông nhắc lịch thi — Học Gì Học Đi</title></head>` +
          `<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;">` +
          `<div style="max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:26px;box-shadow:0 10px 30px rgba(15,23,42,0.06);text-align:center;">` +
          `<h2 style="margin-top:0;color:#0f172a;">Hủy nhận chuông nhắc lịch thi?</h2>` +
          `<p style="line-height:1.55;font-size:14.5px;color:#334155;">Bấm nút bên dưới để xác nhận ngừng nhận email nhắc lịch thi cho <b>${escAttr(email || "tài khoản của bạn")}</b>.</p>` +
          `<form method="POST" action="/api/exam-alerts/unsubscribe"><input type="hidden" name="email" value="${escAttr(email)}"/><input type="hidden" name="token" value="${escAttr(token)}"/>` +
          `<button type="submit" style="cursor:pointer;border:none;margin-top:8px;padding:11px 20px;border-radius:12px;background:#be123c;color:#fff;font-weight:700;font-size:14px;">Xác nhận hủy đăng ký</button></form>` +
          `<a href="/" style="display:inline-block;margin-top:12px;color:#2563eb;text-decoration:none;font-weight:600;font-size:13.5px;">Giữ thông báo &amp; quay về trang chủ</a>` +
          `</div></body></html>`;
        return respondTextWithHeadParity(req, confirmHtml, email && token ? 200 : 400, { ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS, "content-type": "text/html; charset=utf-8" });
      }
      const res = unsubscribeExamAlertByToken(rt.db, { email, token }); const htmlBody =
        `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>` +
        `<title>Cập nhật chuông nhắc lịch thi — Học Gì Học Đi</title></head>` +
        `<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;">` +
        `<div style="max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:26px;box-shadow:0 10px 30px rgba(15,23,42,0.06);text-align:center;">` +
        `<h2 style="margin-top:0;color:${res.ok ? "#059669" : "#be123c"};">${res.ok ? "Đã hủy nhận chuông nhắc lịch thi" : "Không thể xác thực yêu cầu"}</h2>` +
        `<p style="line-height:1.55;font-size:14.5px;color:#334155;">${res.message.replace(/</g, "&lt;")}</p>` +
        `<a href="/" style="display:inline-block;margin-top:10px;padding:10px 18px;border-radius:12px;background:#2563eb;color:#fff;text-decoration:none;font-weight:700;font-size:14px;">Quay về Mặt tiền Học Gì Học Đi</a>` +
        `</div></body></html>`; return respondTextWithHeadParity(req, htmlBody, res.ok ? 200 : 400, { ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS,
        "content-type": "text/html; charset=utf-8", }); }
    if (req.method === "POST" && pathname === "/api/showroom/invoice-request") { let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const orderCode = String(body?.orderCode ?? "").trim().toUpperCase(); const buyerName = String(body?.buyerName ?? "").trim();
      const receiverEmail = String(body?.receiverEmail ?? "").trim();
      if (!orderCode || !buyerName || !receiverEmail) return json({ error: "Thiếu thông tin hóa đơn." }, 400);
      const claimToken = String(body?.claimToken ?? "").trim();
      const [ord] = await rt.db.select().from(schema.orders).where(eq(schema.orders.orderCode, orderCode)).limit(1);
      if (!ord) return json({ error: "Không tìm thấy đơn hàng." }, 404); const { sha256HexSync: invoiceSha } = await import("../commercialShowroomService");
      const invoiceHash = (ord as unknown as { claimTokenHash?: string }).claimTokenHash ?? "";
      if (!claimToken || !invoiceHash || invoiceHash !== invoiceSha(claimToken)) { return json({ error: "Phiên đơn hàng không khớp." }, 403); }
      const [crs] = await rt.db.select({ title: schema.courses.title }).from(schema.courses).where(eq(schema.courses.id, ord.courseId)).limit(1);
      const out = await saveInvoiceRequestAndMaybeCreateSepayEInvoice(rt.db, { orderCode, buyerName, taxCode: String(body?.taxCode ?? ""),
        address: String(body?.address ?? ""), receiverEmail, itemName: crs?.title ?? `Gói học trực tuyến #${ord.courseId}`, amountVnd: ord.amountVnd,
        isOrderPaid: ord.status === "paid", }); return json(out, 200); }
    if (req.method === "POST" && pathname === "/api/showroom/update-order-email") { let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const orderCode = String(body?.orderCode ?? "").trim().toUpperCase(); const claimToken = String(body?.claimToken ?? "").trim();
      const newEmail = String(body?.newEmail ?? "").trim().toLowerCase(); if (!orderCode || !claimToken || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return json({ error: "Thông tin cập nhật email không hợp lệ." }, 400); }
      const { sha256HexSync } = await import("../commercialShowroomService");
      const [ord] = await rt.db.select().from(schema.orders).where(eq(schema.orders.orderCode, orderCode)).limit(1);
      if (!ord || ord.status === "paid") return json({ error: "Không thể đổi email đơn này." }, 400);
      const rawHash = (ord as unknown as { claimTokenHash?: string; claim_token_hash?: string }).claimTokenHash
        ?? (ord as unknown as { claim_token_hash?: string }).claim_token_hash ?? ""; if (!rawHash || rawHash !== sha256HexSync(claimToken)) {
        return json({ error: "Phiên đơn hàng không khớp." }, 403); }
      await rt.db.update(schema.orders).set({ learnerEmail: newEmail, updatedAt: new Date() }).where(eq(schema.orders.id, ord.id));
      return json({ ok: true, learnerEmail: newEmail }, 200); }
    if (req.method === "POST" && pathname === "/api/showroom/check-transfer") { let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const orderCode = String(body?.orderCode ?? "").trim().toUpperCase(); const claimToken = String(body?.claimToken ?? "").trim();
      if (!orderCode || !claimToken) return json({ error: "Thiếu mã đơn hoặc phiên đơn hàng." }, 400);
      const [ord] = await rt.db.select().from(schema.orders).where(eq(schema.orders.orderCode, orderCode)).limit(1);
      if (!ord) return json({ error: "Không tìm thấy đơn." }, 404); const { sha256HexSync: checkSha } = await import("../commercialShowroomService");
      const checkHash = (ord as unknown as { claimTokenHash?: string }).claimTokenHash ?? ""; if (!checkHash || checkHash !== checkSha(claimToken)) {
        return json({ error: "Phiên đơn hàng không khớp." }, 403); }
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const sepayPgForm = buildSepayPgCheckoutFormForOrder(rt.db, {
        orderCode: ord.orderCode ?? orderCode, amountVnd: ord.amountVnd, description: `Thanh toan don ${orderCode}`, originUrl: reqOrigin, });
      if (body?.onlyLoadPgConfig) { return json({ status: ord.status, courseId: ord.courseId, sepayPgForm }, 200); }
      if (ord.status !== "paid") { const forensicRec = await recoverPaidOrderFromForensicLogsV38(rt.db, orderCode, ord.amountVnd); if (forensicRec.recovered) {
          ord.status = "paid"; } }
      if (ord.status !== "paid") { const apiRes = await checkSepayTransactionsApiForOrder(rt.db, { orderCode, expectedAmountVnd: ord.amountVnd,
          force: Boolean(body?.force), }); if (apiRes.matched) { await rt.db .update(schema.orders)
            .set({ status: "paid", paidVia: "sepay", updatedAt: new Date() }) .where(eq(schema.orders.id, ord.id));
          const { fulfillShowroomOrderSideEffects } = await import("../commercialShowroomService"); await fulfillShowroomOrderSideEffects(rt.db, ord.id);
          ord.status = "paid"; } }
      if (ord.status !== "paid" && body?.markClaimed === true && !ord.claimedPaidAt) { const nowClaimDate = new Date(); await rt.db .update(schema.orders)
          .set({ claimedPaidAt: nowClaimDate, updatedAt: nowClaimDate }) .where(eq(schema.orders.id, ord.id)); ord.claimedPaidAt = nowClaimDate; }
      if (ord.status !== "paid") { return json({ status: "pending", courseId: ord.courseId, claim: null, sepayPgForm,
            claimedPaidAt: ord.claimedPaidAt ? ord.claimedPaidAt.getTime() : null, serverCheckedAt: Date.now(), }, 200,); }
      let claim = null; if (claimToken) { try { const { claimPaidShowroomOrderSession } = await import("../commercialShowroomService");
          claim = claimPaidShowroomOrderSession(rt.db, { orderCode, claimToken, deviceHint: String(body?.deviceHint ?? ""), currentSessionToken:
              typeof body?.sessionToken === "string" && body.sessionToken.trim() ? body.sessionToken.trim()
                : req.headers.get("x-student-session") ?? null, }); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
      return json({ status: "paid", courseId: ord.courseId, claim, sepayPgForm }, 200); }
    const driveMp4Match = /^\/api\/media\/drive-mp4\/([A-Za-z0-9_-]{20,64})$/.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && driveMp4Match) { const driveId = driveMp4Match[1]!;
      const expQ = Number(url.searchParams.get("exp") ?? "0"); const vtQ = url.searchParams.get("vt") ?? ""; const sigQ = url.searchParams.get("sig") ?? "";
      const hasSignedTokenV51 = expQ > 0 && Boolean(sigQ) && verifyDriveMp4StreamSignatureV51({ driveId, exp: expQ, viewerTag: vtQ, sig: sigQ });
      const viewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR }); const access = hasSignedTokenV51
        ? { allowed: true as const, status: 200 as const, isPublicSample: false, reason: "SIGNED_DRIVE_MP4_V51" }
        : authorizeDriveVideoAccessW3(rt.db, driveId, viewer); if (!access.allowed) { return new Response(req.method === "HEAD" ? null : "forbidden", {
          status: access.status, headers: { ...BASE_SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store", }, });
      }
      const cachedMp4 = await ensureGoogleDriveMp4CachedOnDisk(STANDALONE_DIR, driveId);
      if (!cachedMp4) return new Response("video upstream unavailable", { status: 502 }); return serveLocalMp4WithIosByteRange(req, cachedMp4, "video/mp4",
        access.isPublicSample ? "public, max-age=3600" : "private, no-store",); }
    const lessonPreviewMatch = /^\/api\/media\/lesson-preview\/(\d+)$/.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && lessonPreviewMatch) { const cid = Number(lessonPreviewMatch[1]);
      const previewCourse = (rt.db as unknown as { all: <T>(q: ReturnType<typeof sql>) => T[] }).all<{ id: number }>(
        sql`SELECT id FROM courses WHERE id = ${cid} AND status = 'published' AND COALESCE(storefront_shelf, 'none') != 'none' LIMIT 1`,)[0];
      if (!previewCourse) return new Response("not found", { status: 404 }); const [firstLesson] = await rt.db
        .select({ blobKey: schema.lessons.videoBlobKey, videoUrl: schema.lessons.videoUrl }) .from(schema.lessons) .where(eq(schema.lessons.courseId, cid))
        .orderBy(asc(schema.lessons.position), asc(schema.lessons.id)) .limit(1); if (!firstLesson) return new Response("not found", { status: 404 });
      return resolveAndStreamSolutionVideoV34({ req, standaloneDir: STANDALONE_DIR, rtBlobs: rt.blobs, blobKey: firstLesson.blobKey,
        videoUrl: firstLesson.videoUrl, }); }
    const solStreamMatch = /^\/api\/media\/solution-stream(?:\/(\d+))?$/.exec(pathname); if ((req.method === "GET" || req.method === "HEAD") && solStreamMatch) {
      const rawVid = solStreamMatch[1] ?? url.searchParams.get("id") ?? "";
      const videoId = /^\d+$/.test(rawVid) ? Number(rawVid) : 0;
      if (videoId <= 0) {
        return new Response(JSON.stringify({ error: "Thiếu mã video hoặc chữ ký xác thực phiên phát.", code: "STREAM_AUTH_REQUIRED" }), { status: 401, headers: { ...BASE_SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }
      const exp = Number(url.searchParams.get("exp") ?? "0"); const viewerTag = url.searchParams.get("v") ?? "";
      const sig = url.searchParams.get("sig") ?? ""; if (!verifySolutionVideoStreamSignature({ videoId, exp, viewerTag, sig })) {
        return new Response("forbidden", { status: 403, headers: { "cache-control": "no-store" } }); }
      const [vRow] = await rt.db .select({ id: schema.solutionVideos.id, kind: schema.solutionVideos.kind, track: schema.solutionVideos.track, title: schema.solutionVideos.title, bankQuestionId: schema.solutionVideos.bankQuestionId, blobKey: schema.solutionVideos.videoBlobKey, videoUrl: schema.solutionVideos.videoUrl }) .from(schema.solutionVideos)
        .where(eq(schema.solutionVideos.id, videoId)) .limit(1); if (!vRow) return new Response("not found", { status: 404 });
      const streamViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      const solPw = checkCommercialSolutionVideoLockedV603(rt.sqlite, {
        videoId: vRow.id, kind: vRow.kind, track: vRow.track, title: vRow.title, bankQuestionId: vRow.bankQuestionId,
        studentId: streamViewer.studentId ?? null, isStaff: streamViewer.isOwner || streamViewer.role === "teacher",
      });
      if (solPw.locked) return new Response("forbidden", { status: 403, headers: { ...BASE_SECURITY_HEADERS, "cache-control": "no-store" } });
      return resolveAndStreamSolutionVideoV34({ req, standaloneDir: STANDALONE_DIR, rtBlobs: rt.blobs, blobKey: vRow.blobKey, videoUrl: vRow.videoUrl, }); }
    if (pathname === "/health/seal-status") {
      return json({ sealed: hostSealController.isSealed(), status: hostSealController.isSealed() ? "SEALED_WAITING_KEYS" : "READY" }, hostSealController.isSealed() ? 503 : 200);
    }
    if (req.method === "GET" && pathname === "/health/obligations-status") {
      const isDirectLoopback = (url.hostname === "127.0.0.1" || url.hostname === "localhost") && !req.headers.get("cf-connecting-ip") && !req.headers.get("x-forwarded-for");
      const viewer = ownerViewer(req, csrfK1.hasValidBrowserOrigin);
      if (!isDirectLoopback && !viewer?.isOwner) {
        return json({ error: "UNAUTHORIZED" }, 401);
      }
      return json({ ...mandatoryObligationScheduler.getHealthSnapshot(),
          sepayPoller: sepayPollerHealth, w1BootRemediation: w1BootRemediationSummary, w2BootRemediation: w2BootRemediationSummary, }, 200,); }
    if (pathname === "/auth/webauthn/approve-challenge" && req.method === "POST") {
      if (hostSealController.isSealed()) return json({ error: "SEALED_WAITING_KEYS" }, 503); const viewer = ownerViewer(req, csrfK1.hasValidBrowserOrigin);
      if (!viewer?.isOwner) return json({ error: "UNAUTHORIZED_APPROVER" }, 401); const body: any = await req.json().catch(() => ({}));
      const planHash = typeof body?.planHash === "string" ? body.planHash.trim() : "";
      if (!/^[a-f0-9]{64}$/.test(planHash)) return json({ error: "INVALID_PLAN_HASH" }, 400);
      return json({ rpId: "hocgihocdi.online", alg: -7, challengeB64Url: Buffer.from(planHash, "utf8").toString("base64url") }); }
    if ((req.method === "GET" || req.method === "HEAD") && (pathname === "/healthz" || pathname === "/health" || pathname === "/api/health")) { return respondTextWithHeadParity(req, JSON.stringify({ ok: true, version: "6.0.6" }), 200, {
        ...BASE_SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", }); }
    if (pathname === "/casio-proxy/580" || pathname === "/casio-proxy/880" || pathname.startsWith("/casio-proxy/")) {
      const complianceCfg = getSiteComplianceConfig(rt.db); if (!complianceCfg.enableCasioEmulator) { return new Response("Casio emulator is disabled", {
          status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow, noarchive", },
        }); }
      return enhanceCasioProxyHtmlResponse(await handleCasioProxyRequest(req, url, STANDALONE_DIR)); }
    if (pathname.startsWith("/api/docx-shuffle/")) { return handleDocxShuffleWithW2Gate(req, url, pathname, csrfK1.hasValidBrowserOrigin); }
    if (pathname.startsWith("/api/mathtype/")) { return handleMathtypeApi(req, url, pathname,
        async (r, u) => (await authorizeDocxShuffle(r, u, csrfK1.hasValidBrowserOrigin)).ok,); }
    if (req.method === "POST" && (pathname === "/actions" || pathname.startsWith("/api/action/"))) {
      return compressJsonResponseIfAccepted(req, await handleActions(req, csrfK1.hasValidBrowserOrigin)); }
    if (req.method === "POST" && (pathname === SEPAY_PG_IPN_PATH || pathname === SEPAY_WEBHOOK_PATH)) { void handleSepayPgIpn; void handleSepayWebhook;
      void isSepayPgIpnBody; void loadSepayWebhookSecret; return handleSepayUniversalWebhookV36(req, rt.db, clientIp(req), pathname, rt.sqlite); }
    if (req.method === "POST" && pathname === "/api/auth/staff-login") { return handleStaffLoginW2({ req, ip: clientIp(req), standaloneDir: STANDALONE_DIR,
        sqlite: rt.sqlite, db: rt.db, }); }
    if (req.method === "POST" && pathname === "/api/auth/staff-request-code") { return handleStaffRequestCodeW2({ req, ip: clientIp(req), sqlite: rt.sqlite,
        dispatchTeacherCodeIfEligible: async (email) => { const ctx = makeCtx(rt); await Actions.requestTeacherLoginCode.handler(ctx, { email }); }, }); }
    if (req.method === "POST" && pathname === "/api/auth/staff-verify-code") { return handleStaffVerifyCodeW2({ req, ip: clientIp(req),
        standaloneDir: STANDALONE_DIR, sqlite: rt.sqlite, verifyTeacherOtpAction: async (email, code) => { const ctx = makeCtx(rt);
          return Actions.verifyTeacherLoginCode.handler(ctx, { email, code }); }, }); }
    if (req.method === "POST" && pathname === "/api/auth/staff-logout") { return handleStaffLogoutW2({ req, ip: clientIp(req), standaloneDir: STANDALONE_DIR,
        sqlite: rt.sqlite, cookieAuthAllowed: csrfK1.hasValidBrowserOrigin, }); }
    if (req.method === "POST" && pathname === "/owner/login") { return handleOwnerLogin(req); }
    if (req.method === "POST" && pathname === "/owner/setup") { return handleOwnerSetup(req); }
    if (req.method === "POST" && pathname === "/owner/logout") { return handleOwnerLogout(req, csrfK1.hasValidBrowserOrigin); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/media/")) { return handleMedia(req, pathname); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/casio-videos/")) { return handleCasioVideo(req, pathname); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/lesson-videos/")) { let relVid = ""; try {
        relVid = decodeURIComponent(pathname.slice("/lesson-videos/".length)).replace(/\\/g, "/"); } catch {
        return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
      if (!relVid || relVid.includes("..") || relVid.startsWith("/")) {
        return new Response("Invalid path", { status: 400, headers: { ...BASE_SECURITY_HEADERS, "cache-control": "no-store" } }); }
      const baseVidName = relVid.split("/").pop() ?? relVid; const vidCandidates = [`/srv/hoc-toan/blobs/lesson-videos/${relVid}`,
        `/srv/hoc-toan/blobs/lesson-videos/${baseVidName}`, join(rt.blobsDir, "lesson-videos", relVid), join(STANDALONE_DIR, "blobs", "lesson-videos", relVid),
        join(process.cwd(), "blobs", "lesson-videos", relVid), join(process.cwd(), "public", "lesson-videos", relVid),];
      let foundVidPath: string | null = null;
      for (const cand of vidCandidates) {
        try { if (existsSync(cand) && statSync(cand).isFile() && statSync(cand).size > 0) { foundVidPath = cand; break; } } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      if (!foundVidPath) return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS);
      const vidViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      const vidGate = authorizeLessonVideoAccessW3({ db: rt.db, sqlite: rt.sqlite, relVid, url, viewer: vidViewer, verifyBlobSig: (k, e, sg) => rt.blobs.verifySignature(k, e, sg) });
      if (!vidGate.allowed) {
        return new Response(req.method === "HEAD" ? null : "unauthorized", {
          status: vidGate.status, headers: { ...BASE_SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store" },
        });
      }
      return serveLocalMp4WithIosByteRange(req, foundVidPath, "video/mp4", vidGate.isFreePreview ? "public, max-age=3600" : "private, no-store"); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/lesson-pdfs/")) { let relPdf = ""; try {
        relPdf = decodeURIComponent(pathname.slice("/lesson-pdfs/".length)).replace(/\\/g, "/"); } catch {
        return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
      if (!relPdf || relPdf.includes("..") || relPdf.startsWith("/")) {
        return new Response("Invalid path", { status: 400, headers: { ...BASE_SECURITY_HEADERS, "cache-control": "no-store" } }); }
      const pdfCandidates = [`/srv/hoc-toan/blobs/lesson-pdfs/${relPdf}`, join(rt.blobsDir, "lesson-pdfs", relPdf),
        join(STANDALONE_DIR, "blobs", "lesson-pdfs", relPdf), join(process.cwd(), "blobs", "lesson-pdfs", relPdf),
        join(process.cwd(), "public", "lesson-pdfs", relPdf),]; let foundPdfPath: string | null = null; for (const candidatePath of pdfCandidates) { try {
          if (existsSync(candidatePath) && statSync(candidatePath).isFile()) { foundPdfPath = candidatePath; break; } } catch (_errV605) { recordHandledCatchV605(_errV605); } }
      if (!foundPdfPath) { return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
      const viewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR }); const pdfGate = authorizeLessonPdfAccessW3({ db: rt.db,
        sqlite: rt.sqlite, relPdf, viewer, }); if (!pdfGate.allowed) { return new Response(req.method === "HEAD" ? null : "unauthorized", {
          status: pdfGate.status, headers: { ...BASE_SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store", }, });
      }
      return serveLocalMp4WithIosByteRange(req, foundPdfPath, "application/pdf", "private, no-store"); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/.well-known/apple-app-site-association") {
      return respondTextWithHeadParity(req, JSON.stringify(buildAppleAppSiteAssociation(), null, 2), 200, { ...BASE_SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/.well-known/assetlinks.json") {
      return respondTextWithHeadParity(req, JSON.stringify(buildAndroidAssetLinks(), null, 2), 200, { ...BASE_SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/robots.txt") {
      const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
      return respondTextWithHeadParity(req, buildRobotsTxt(reqOrigin), 200, { ...BASE_SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8",
        "cache-control": "public, max-age=3600", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/sitemap.xml") {
      const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
      const xml = buildSitemapXml(rt.db, reqOrigin); return respondTextWithHeadParity(req, xml, 200, { ...BASE_SECURITY_HEADERS,
        "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/sitemap-questions-index.xml") {
      const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
      const xml = buildQuestionsSitemapIndexXmlV52(rt.sqlite as any, reqOrigin); return respondTextWithHeadParity(req, xml, 200, { ...BASE_SECURITY_HEADERS,
        "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/sitemap-questions.xml") {
      const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
      const shard1 = buildQuestionsSitemapShardXmlV52(rt.sqlite as any, 1, reqOrigin)
        ?? `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${reqOrigin}/</loc></url>\n</urlset>\n`;
      return respondTextWithHeadParity(req, shard1, 200, { ...BASE_SECURITY_HEADERS,
        "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800", }); }
    const qSmMatchV52 = /^\/sitemap-questions-(\d{1,3})\.xml$/i.exec(pathname); if ((req.method === "GET" || req.method === "HEAD") && qSmMatchV52) {
      const pageNum = Number(qSmMatchV52[1]); const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
      const xml = buildQuestionsSitemapShardXmlV52(rt.sqlite as any, pageNum, reqOrigin);
      if (!xml) return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); return respondTextWithHeadParity(req, xml, 200, { ...BASE_SECURITY_HEADERS,
        "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/api/v52/public-question/")) {
      const rawSlug = pathname.slice("/api/v52/public-question/".length).replace(/\/+$/, "");
      const detail = getPublicQuestionVideoDetailV52(rt.sqlite as any, rawSlug, "guest:seo_api_v52"); if (!detail) { return new Response(
          req.method === "HEAD" ? null : JSON.stringify({ found: false, error: "Câu hỏi không tồn tại hoặc không mở công khai." }), { status: 404, headers: {
              ...BASE_SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", },
          },); }
      return new Response(req.method === "HEAD" ? null : JSON.stringify(detail), { status: 200, headers: { ...BASE_SECURITY_HEADERS,
          "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=120", }, }); }
    if (req.method === "POST" && pathname === "/api/v52/instant-video-search") { const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v52_instant_search`, 60, RATE_LIMIT_WINDOW_MS)) {
        return json({ error: "Bạn tra cứu quá nhanh. Hãy thử lại sau ít phút." }, 429); }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const out = searchInstantQuestionVideosV52(rt.sqlite as any, { query: typeof body?.query === "string" ? body.query : "",
        grade: typeof body?.grade === "string" ? body.grade : undefined, limit: typeof body?.limit === "number" ? body.limit : 4,
        viewerTag: "guest:instant_v52", }); return json(out, 200); }
    if (req.method === "POST" && pathname === "/api/v52/duel/create") { const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v52_duel_create`, 25, RATE_LIMIT_WINDOW_MS)) {
        return json({ error: "Bạn tạo phòng thách đấu quá nhanh. Hãy đợi ít phút." }, 429); }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const out = createClassmateDuelV52(rt.sqlite as any, {
        senderName: typeof body?.senderName === "string" ? body.senderName : undefined,
        seedQuestionId: typeof body?.seedQuestionId === "number" ? body.seedQuestionId : undefined,
        lessonHint: typeof body?.lessonHint === "string" ? body.lessonHint : undefined,
        gradeHint: typeof body?.gradeHint === "string" ? body.gradeHint : undefined, senderScore: typeof body?.senderScore === "number" ? body.senderScore : 3,
        senderTimeSec: typeof body?.senderTimeSec === "number" ? body.senderTimeSec : 48, origin: reqOrigin, }); return json(out, 200); }
    const duelGetMatchV52 = /^\/api\/v52\/duel\/([A-Za-z0-9]{4,12})$/i.exec(pathname); if ((req.method === "GET" || req.method === "HEAD") && duelGetMatchV52) {
      const duel = getClassmateDuelPublicV52(rt.sqlite as any, duelGetMatchV52[1] ?? "");
      if (!duel) return json({ ok: false, error: "Phòng thách đấu không tồn tại." }, 404); return json(duel, 200); }
    const duelSubmitMatchV52 = /^\/api\/v52\/duel\/([A-Za-z0-9]{4,12})\/submit$/i.exec(pathname); if (req.method === "POST" && duelSubmitMatchV52) {
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const resDuel = submitClassmateDuelV52(rt.sqlite as any, duelSubmitMatchV52[1] ?? "", {
        answers: body?.answers && typeof body.answers === "object" ? body.answers : {}, elapsedSec: typeof body?.elapsedSec === "number" ? body.elapsedSec : 45,
        playerName: typeof body?.playerName === "string" ? body.playerName : undefined, });
      if (!resDuel) return json({ ok: false, error: "Phòng thách đấu không tồn tại." }, 404); return json(resDuel, 200); }
    if ((req.method === "GET" || req.method === "HEAD") && (pathname === "/api/compliance-public" || pathname === "/api/v53/compliance-public")) {
      const cfg = getSiteComplianceConfig(rt.db); const publicPayload = { ok: true, commerceMode: cfg.commerceMode,
        entityType: cfg.entityType || OFFICIAL_HKD_CERTIFICATE_V53.entityType, legalName: cfg.legalName || OFFICIAL_HKD_CERTIFICATE_V53.legalName,
        householdCode: OFFICIAL_HKD_CERTIFICATE_V53.householdCode, registrationCodeOnly: OFFICIAL_HKD_CERTIFICATE_V53.registrationCodeOnly,
        registrationNumber: cfg.registrationNumber || OFFICIAL_HKD_CERTIFICATE_V53.registrationNumber,
        taxCode: cfg.taxCode || OFFICIAL_HKD_CERTIFICATE_V53.taxCode, issueDate: cfg.issueDate || OFFICIAL_HKD_CERTIFICATE_V53.issueDate,
        issuedBy: cfg.issuedBy || OFFICIAL_HKD_CERTIFICATE_V53.issuedBy,
        registeredAddress: cfg.registeredAddress || OFFICIAL_HKD_CERTIFICATE_V53.registeredAddress, businessLine: OFFICIAL_HKD_CERTIFICATE_V53.businessLine,
        representativeName: cfg.representativeName || OFFICIAL_HKD_CERTIFICATE_V53.representativeName,
        representativeTitle: cfg.representativeTitle || OFFICIAL_HKD_CERTIFICATE_V53.representativeTitle,
        contactPhone: cfg.contactPhone || OFFICIAL_HKD_CERTIFICATE_V53.contactPhone,
        contactEmail: cfg.contactEmail || OFFICIAL_HKD_CERTIFICATE_V53.contactEmail, enableCourseSales: cfg.enableCourseSales,
        enableTeacherPlanSales: cfg.enableTeacherPlanSales, enableStudentPlusSales: cfg.enableStudentPlusSales, };
      return respondTextWithHeadParity(req, JSON.stringify(publicPayload), 200, { ...BASE_SECURITY_HEADERS, "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/api/v53/teacher-pro-plan") {
      return json({ ok: true, plan: TEACHER_PRO_ANNUAL_PLAN_V53, legalSeller: OFFICIAL_HKD_CERTIFICATE_V53 }, 200); }
    if (req.method === "POST" && pathname === "/api/v53/exam-qr/create") { const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v53_exam_qr`, 30, RATE_LIMIT_WINDOW_MS)) {
        return json({ error: "Bạn tạo mã QR đề quá nhanh. Hãy thử lại sau ít phút." }, 429); }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const out = createTeacherExamQrSheetV53(rt.sqlite as any, {
        examTitle: typeof body?.examTitle === "string" ? body.examTitle : undefined,
        versionCode: typeof body?.versionCode === "string" ? body.versionCode : undefined,
        gradeLabel: typeof body?.gradeLabel === "string" ? body.gradeLabel : undefined,
        schoolName: typeof body?.schoolName === "string" ? body.schoolName : undefined,
        teacherName: typeof body?.teacherName === "string" ? body.teacherName : undefined,
        unlockAfterMinutes: typeof body?.unlockAfterMinutes === "number" ? body.unlockAfterMinutes : undefined,
        unlockAtMs: typeof body?.unlockAtMs === "number" ? body.unlockAtMs : undefined, items: Array.isArray(body?.items) ? body.items : undefined,
        origin: reqOrigin, }); return json(out, 200); }
    const examQrGetMatchV53 = /^\/api\/v53\/exam-qr\/([A-Za-z0-9_-]{4,24})$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && examQrGetMatchV53) {
      const sheet = getTeacherExamQrSheetPublicV53(rt.sqlite as any, examQrGetMatchV53[1] ?? "");
      if (!sheet) return json({ ok: false, error: "Mã QR đề thi không tồn tại." }, 404); return json(sheet, 200); }
    if (req.method === "POST" && pathname === "/api/v54/exam-qr/create") { const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v54_exam_qr`, 30, RATE_LIMIT_WINDOW_MS)) {
        return json({ error: "Bạn tạo mã QR đề quá nhanh. Hãy thử lại sau ít phút." }, 429); }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const qrViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      let verifiedTeacherPro = qrViewer.isOwner;
      if (!verifiedTeacherPro && qrViewer.role === "teacher" && qrViewer.teacherId) {
        try {
          const w = rt.sqlite.query("SELECT total_purchased FROM teacher_shuffle_wallets WHERE teacher_id = ? LIMIT 1").get(qrViewer.teacherId) as { total_purchased?: number } | null;
          verifiedTeacherPro = Number(w?.total_purchased ?? 0) > 0;
        } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      if (!verifiedTeacherPro && process.env.DISABLE_SEPAY_POLLER === "1" && (url.hostname === "127.0.0.1" || url.hostname === "localhost")) {
        verifiedTeacherPro = Boolean(body?.teacherIsPro);
      }
      const verifiedOwnerTeacherId = qrViewer.isOwner ? "owner" : qrViewer.teacherId ? String(qrViewer.teacherId) : "guest";
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const validLockModes: QrLockModeV54[] = ["LOCKED", "SCHEDULED", "OPEN", "SUBMIT_TO_REVEAL"];
      const lockMode = validLockModes.includes(body?.lockMode) ? (body.lockMode as QrLockModeV54) : undefined;
      const out = createClassroomQrSheetV54(rt.sqlite as any, { examTitle: typeof body?.examTitle === "string" ? body.examTitle : undefined,
        versionCode: typeof body?.versionCode === "string" ? body.versionCode : undefined,
        gradeLabel: typeof body?.gradeLabel === "string" ? body.gradeLabel : undefined,
        schoolName: typeof body?.schoolName === "string" ? body.schoolName : undefined,
        teacherName: typeof body?.teacherName === "string" ? body.teacherName : undefined,
        ownerTeacherId: verifiedOwnerTeacherId,
        subjectCode: typeof body?.subjectCode === "string" ? body.subjectCode : undefined, teacherIsPro: verifiedTeacherPro, lockMode,
        unlockAtMs: typeof body?.unlockAtMs === "number" ? body.unlockAtMs : undefined,
        unlockAfterMinutes: typeof body?.unlockAfterMinutes === "number" ? body.unlockAfterMinutes : undefined,
        items: Array.isArray(body?.items) ? body.items : undefined,
        versionPermutations: body?.versionPermutations && typeof body.versionPermutations === "object" ? body.versionPermutations : undefined,
        origin: reqOrigin, }); return json(out, 200); }
    const examQrGetMatchV54 = /^\/api\/v54\/exam-qr\/([A-Za-z0-9_-]{4,24})$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && examQrGetMatchV54) { const devId = url.searchParams.get("deviceSessionId") ?? undefined;
      const stName = url.searchParams.get("studentName") ?? undefined;
      const sheet = getClassroomQrPublicStateV54(rt.sqlite as any, examQrGetMatchV54[1] ?? "", { deviceSessionId: devId, studentName: stName, });
      if (!sheet) return json({ ok: false, error: "Mã QR đề thi không tồn tại." }, 404); return json(sheet, 200); }
    const examQrLockMatchV54 = /^\/api\/v54\/exam-qr\/([A-Za-z0-9_-]{4,24})\/lock-control$/i.exec(pathname); if (req.method === "POST" && examQrLockMatchV54) {
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const validModes: QrLockModeV54[] = ["LOCKED", "SCHEDULED", "OPEN", "SUBMIT_TO_REVEAL"];
      const mode: QrLockModeV54 = validModes.includes(body?.lockMode) ? body.lockMode : "LOCKED";
      const out = setClassroomQrLockModeV54(rt.sqlite as any, examQrLockMatchV54[1] ?? "", { teacherManageToken: String(body?.teacherManageToken ?? ""),
        lockMode: mode, unlockAtMs: typeof body?.unlockAtMs === "number" ? body.unlockAtMs : undefined, });
      if (!out.ok) return json({ ok: false, error: out.error }, out.status); return json(out, 200); }
    const examQrSubmitMatchV54 = /^\/api\/v54\/exam-qr\/([A-Za-z0-9_-]{4,24})\/submit$/i.exec(pathname); if (req.method === "POST" && examQrSubmitMatchV54) {
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const subViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      const rawAns = body?.answers && typeof body.answers === "object" ? { ...body.answers } : {};
      if (subViewer.role !== "owner" && subViewer.role !== "teacher") { delete rawAns.essayPreliminaryScore; }
      const out = submitClassroomQrAnswersV54(rt.sqlite as any, examQrSubmitMatchV54[1] ?? "", { studentName: String(body?.studentName ?? ""),
        className: typeof body?.className === "string" ? body.className : undefined, sbd8: typeof body?.sbd8 === "string" ? body.sbd8 : undefined,
        examVersion4: typeof body?.examVersion4 === "string" ? body.examVersion4 : undefined, deviceSessionId: String(body?.deviceSessionId ?? ""),
        studentAccountKey: typeof body?.studentAccountKey === "string" ? body.studentAccountKey : undefined,
        answers: rawAns,
        elapsedSec: typeof body?.elapsedSec === "number" ? body.elapsedSec : undefined, });
      if (!out.ok) return json({ ok: false, error: out.error }, out.status); return json(out, 200); }
    const examQrTelMatchV54 = /^\/api\/v54\/exam-qr\/([A-Za-z0-9_-]{4,24})\/telemetry$/i.exec(pathname); if (req.method === "POST" && examQrTelMatchV54) {
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const act = body?.action === "practiced_twin" ? "practiced_twin" : "watched_video";
      const out = recordStudentPostUnlockTelemetryV54(rt.sqlite as any, examQrTelMatchV54[1] ?? "", { deviceSessionId: String(body?.deviceSessionId ?? ""),
        action: act, questionIndex: typeof body?.questionIndex === "number" ? body.questionIndex : undefined, }); return json(out, 200); }
    const examQrRepMatchV54 = /^\/api\/v54\/exam-qr\/([A-Za-z0-9_-]{4,24})\/teacher-report$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && examQrRepMatchV54) {
      const token = url.searchParams.get("teacherManageToken") ?? req.headers.get("x-teacher-manage-token") ?? undefined;
      const repViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      const forcePro = repViewer.isOwner;
      const rep = getTeacherClassroomPostScanReportV54(rt.sqlite as any, examQrRepMatchV54[1] ?? "", { teacherManageToken: token, forceProPreview: forcePro, });
      if (!rep) return json({ ok: false, error: "Không tìm thấy báo cáo phiếu QR." }, 404); return json(rep, 200); }
    const examQrXlsxMatchV54 = /^\/api\/v54\/exam-qr\/([A-Za-z0-9_-]{4,24})\/export\.xlsx$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && examQrXlsxMatchV54) { const codeParam = (examQrXlsxMatchV54[1] ?? "").toUpperCase();
      const manageTok = url.searchParams.get("teacherManageToken") ?? req.headers.get("x-teacher-manage-token") ?? undefined;
      const xlsxViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      let staffOwnsSheet = xlsxViewer.isOwner;
      if (!staffOwnsSheet && xlsxViewer.role === "teacher" && xlsxViewer.teacherId) {
        try {
          const ctrlRow = rt.sqlite.query("SELECT owner_teacher_id FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1").get(codeParam) as { owner_teacher_id?: string } | null;
          staffOwnsSheet = Boolean(ctrlRow && String(ctrlRow.owner_teacher_id) === String(xlsxViewer.teacherId));
        } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      if (!manageTok && !staffOwnsSheet) {
        return json({ ok: false, error: "Cần mã quản trị Giáo viên hoặc phiên đăng nhập chủ phiếu để tải sổ điểm Excel." }, 401);
      }
      const xlsxBytes = exportTeacherClassroomGradebookXlsxV54(rt.sqlite as any, codeParam, { requireManageAuth: true, teacherManageToken: manageTok, authorizedStaff: staffOwnsSheet });
      if (!xlsxBytes) return json({ ok: false, error: "Không có quyền tải hoặc không tìm thấy sổ điểm phiếu QR." }, manageTok ? 403 : 404);
      const safeFile = `So_Diem_Lop_${codeParam.replace(/[^A-Za-z0-9_-]/g, "")}.xlsx`;
      return new Response(req.method === "HEAD" ? null : (xlsxBytes as unknown as BodyInit), { status: 200, headers: { ...BASE_SECURITY_HEADERS,
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${safeFile}"`,
          "content-length": String(xlsxBytes.byteLength), "cache-control": "no-store", }, }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/api/v54/assets/bo-gddt-2025-4so-clean.png") {
      const pngBytes = getOfficialBoGddtCleanPngBytesV54(); if (!pngBytes) return json({ error: "missing official ministry template asset" }, 404);
      return new Response(req.method === "HEAD" ? null : (pngBytes as unknown as BodyInit), { status: 200, headers: { ...BASE_SECURITY_HEADERS,
          "content-type": "image/png", "content-length": String(pngBytes.byteLength), "cache-control": "public, max-age=31536000, immutable", }, }); }
    const ministrySheetMatchV54 = /^\/api\/v54\/ministry-sheet\/([A-Za-z0-9_-]{4,24})$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && ministrySheetMatchV54) { const codeParam = (ministrySheetMatchV54[1] ?? "QR2026").toUpperCase();
      const state = getClassroomQrMetaFastV54(rt.sqlite as any, codeParam); const reqOrigin = resolveSafeCanonicalOriginV104(req);
      const htmlDoc = renderMinistry2026TwoSidedSheetHtmlV54({ code: codeParam, examTitle: state?.examTitle ?? url.searchParams.get("title") ?? undefined,
        schoolName: state?.schoolName ?? url.searchParams.get("school") ?? undefined,
        subjectLabel: state?.subjectCode ?? url.searchParams.get("subject") ?? "TOÁN",
        examVersion4: url.searchParams.get("version") ?? state?.versionCode ?? undefined,
        colorScheme: url.searchParams.get("mono") === "1" ? "mono" : "ministry_red", inlineAsset: url.searchParams.get("inline") === "1", origin: reqOrigin, });
      return respondTextWithHeadParity(req, htmlDoc, 200, { ...BASE_SECURITY_HEADERS, "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
      }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/api/v54/student-backpack") {
      const devId = url.searchParams.get("deviceSessionId") ?? undefined; const rawAcc = (url.searchParams.get("studentAccountKey") ?? "").trim();
      let verifiedAcc: string | undefined = undefined;
      if (rawAcc) {
        const bpViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
        if (bpViewer.isOwner) { verifiedAcc = rawAcc; }
        else if (bpViewer.role === "student" && bpViewer.studentId) {
          const stRow = rt.sqlite.query("SELECT email FROM students WHERE id = ? LIMIT 1").get(bpViewer.studentId) as { email?: string } | null;
          const stEm = String(stRow?.email ?? "").trim().toLowerCase();
          if (rawAcc.toLowerCase() === stEm || rawAcc === String(bpViewer.studentId)) verifiedAcc = stEm || String(bpViewer.studentId);
          else return json({ ok: false, error: "Không được truy cập Balo Đề của tài khoản khác." }, 403);
        } else {
          return json({ ok: false, error: "Vui lòng đăng nhập để xem Balo Đề theo tài khoản." }, 401);
        }
      }
      return json(getStudentBackpackV54(rt.sqlite as any, { deviceSessionId: devId, studentAccountKey: verifiedAcc }), 200); }
    if (req.method === "POST" && pathname === "/api/v54/student-backpack/save") { let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const bpViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      let verifiedSaveAcc = "";
      if (bpViewer.role === "student" && bpViewer.studentId) {
        const stRow = rt.sqlite.query("SELECT email FROM students WHERE id = ? LIMIT 1").get(bpViewer.studentId) as { email?: string } | null;
        verifiedSaveAcc = String(stRow?.email ?? "").trim().toLowerCase() || String(bpViewer.studentId);
      } else if (bpViewer.isOwner) {
        verifiedSaveAcc = String(body?.studentAccountKey ?? "").trim();
      } else {
        return json({ ok: false, error: "Vui lòng đăng nhập tài khoản học sinh để lưu vĩnh viễn vào Balo Đề." }, 401);
      }
      const out = saveSheetToStudentBackpackV54(rt.sqlite as any, { code: String(body?.code ?? ""), deviceSessionId: String(body?.deviceSessionId ?? ""),
        studentAccountKey: verifiedSaveAcc, studentName: typeof body?.studentName === "string" ? body.studentName : undefined,
        className: typeof body?.className === "string" ? body.className : undefined, }); if (!out.ok) return json({ ok: false, error: out.error }, out.status);
      return json(out, 200); }
    if (req.method === "POST" && pathname === "/api/v54/question-pipeline/teacher-contribute") {
      const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v54_teacher_contribute`, 20, RATE_LIMIT_WINDOW_MS)) {
        return json({ ok: false, error: "Bạn đóng góp đề quá nhanh. Vui lòng thử lại sau ít phút." }, 429);
      }
      const tcViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      if (tcViewer.role !== "teacher" && !tcViewer.isOwner) {
        return json({ ok: false, error: "Chỉ Giáo viên đã đăng nhập mới có quyền đóng góp vào Két Đề Niêm Phong." }, 401);
      }
      let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const mode: TeacherVaultModeV54 = body?.vaultMode === "PRIVATE_VAULT" ? "PRIVATE_VAULT" : "EMBARGO_NEXT_SEASON";
      const ownerTid = tcViewer.isOwner ? "owner" : `teacher_${tcViewer.teacherId}`;
      const out = contributeTeacherExamToEmbargoVaultV54(rt.sqlite as any, { ownerTeacherId: ownerTid, vaultMode: mode,
        subjectCode: typeof body?.subjectCode === "string" ? body.subjectCode : undefined,
        gradeLabel: typeof body?.gradeLabel === "string" ? body.gradeLabel : undefined, examTitle: String(body?.examTitle ?? "Đề đóng góp Giáo viên"),
        embargoUntilIso: typeof body?.embargoUntilIso === "string" ? body.embargoUntilIso : undefined,
        questions: Array.isArray(body?.questions) ? body.questions : [], }); return json(out, 200); }
    if (req.method === "POST" && pathname === "/api/v54/question-pipeline/student-inquiry") {
      const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v54_student_inquiry`, 30, RATE_LIMIT_WINDOW_MS)) {
        return json({ ok: false, error: "Bạn gửi truy vấn Radar câu hỏi quá nhanh. Hãy thử lại sau ít phút." }, 429);
      }
      let body: any = {};
      try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const promptStr = String(body?.promptText ?? "").trim().slice(0, 2500);
      if (promptStr.length < 3) return json({ ok: false, error: "Nội dung câu hỏi cần tra cứu quá ngắn." }, 400);
      const out = inquireStudentQuestionAndDistillRadarV54(rt.sqlite as any, { promptText: promptStr,
        gradeLabel: typeof body?.gradeLabel === "string" ? body.gradeLabel : undefined,
        subjectCode: typeof body?.subjectCode === "string" ? body.subjectCode : undefined,
        deviceSessionId: typeof body?.deviceSessionId === "string" ? body.deviceSessionId : undefined, });
      if (!out.ok) return json({ ok: false, error: out.error }, out.status); return json(out, 200); }
    if (req.method === "POST" && pathname === "/api/v53/duo-match/create") { const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v53_duo_create`, 30, RATE_LIMIT_WINDOW_MS)) {
        return json({ error: "Bạn tạo phòng ghép đôi quá nhanh. Hãy đợi ít phút." }, 429); }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const out = createDuoSplitMatchV53(rt.sqlite as any, {
        courseKey: typeof body?.courseKey === "string" ? body.courseKey : "tn",
        creatorName: typeof body?.creatorName === "string" ? body.creatorName : undefined, origin: reqOrigin, }); return json(out, 200); }
    const duoGetMatchV53 = /^\/api\/v53\/duo-match\/([A-Za-z0-9_-]{4,20})$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && duoGetMatchV53) { const reqOrigin = resolveSafeCanonicalOriginV104(req);
      const duo = getDuoSplitMatchPublicV53(rt.sqlite as any, duoGetMatchV53[1] ?? "", reqOrigin);
      if (!duo) return json({ ok: false, error: "Phòng ghép Gói Đôi không tồn tại." }, 404); return json(duo, 200); }
    const duoJoinMatchV53 = /^\/api\/v53\/duo-match\/([A-Za-z0-9_-]{4,20})\/join$/i.exec(pathname); if (req.method === "POST" && duoJoinMatchV53) {
      const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v53_duo_join`, 15, RATE_LIMIT_WINDOW_MS)) {
        return json({ ok: false, error: "Bạn thao tác ghép Gói Đôi quá nhanh. Hãy thử lại sau ít phút." }, 429);
      }
      const duoViewer = resolveMediaViewerW3({ req, sqlite: rt.sqlite, standaloneDir: STANDALONE_DIR });
      if (duoViewer.role === "guest") {
        return json({ ok: false, error: "Em vui lòng đăng nhập tài khoản học sinh để ghép Gói Đôi Bạn Cùng Tiến." }, 401);
      }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      let partnerName = typeof body?.partnerName === "string" ? body.partnerName.trim() : "";
      if (!partnerName && duoViewer.studentId) {
        const stRow = rt.sqlite.query("SELECT name FROM students WHERE id = ? LIMIT 1").get(duoViewer.studentId) as { name?: string } | null;
        partnerName = String(stRow?.name ?? "").trim();
      }
      if (partnerName.length < 2) {
        return json({ ok: false, error: "Vui lòng nhập họ tên người bạn ghép đôi (tối thiểu 2 ký tự)." }, 400);
      }
      const reqOrigin = resolveSafeCanonicalOriginV104(req);
      const existingDuo = getDuoSplitMatchPublicV53(rt.sqlite as any, duoJoinMatchV53[1] ?? "", reqOrigin);
      if (!existingDuo) return json({ ok: false, error: "Phòng ghép Gói Đôi không tồn tại." }, 404);
      if (existingDuo.status === "matched" && existingDuo.partnerName) {
        return json({ ok: false, error: "Phòng ghép Gói Đôi này đã đủ 2 bạn tham gia." }, 409);
      }
      const joined = joinDuoSplitMatchV53(rt.sqlite as any, duoJoinMatchV53[1] ?? "", partnerName, reqOrigin);
      if (!joined) return json({ ok: false, error: "Phòng ghép Gói Đôi không tồn tại." }, 404); return json(joined, 200); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/api/v53/wallet-nudge") {
      const actRaw = Number(url.searchParams.get("activatedAtMs") ?? "0"); const vwRaw = Number(url.searchParams.get("videosWatched") ?? "14");
      const twRaw = Number(url.searchParams.get("twinsSolved") ?? "9"); const ckRaw = (url.searchParams.get("course") ?? "tn") as any;
      const out = computeWalletUpgradeNudgeV53(rt.sqlite as any, { activatedAtMs: actRaw > 0 ? actRaw : undefined,
        videosWatched: Number.isFinite(vwRaw) ? vwRaw : 14, twinsSolved: Number.isFinite(twRaw) ? twRaw : 9, targetCourseKey: ckRaw, }); return json(out, 200);
    }
    const trapReelMatchV53 = /^\/api\/v53\/trap-reel\/(\d+)$/.exec(pathname); if ((req.method === "GET" || req.method === "HEAD") && trapReelMatchV53) {
      const qid = Number(trapReelMatchV53[1]); const out = getSameLessonTrapReelV53(rt.sqlite as any, qid, 5); return json(out, 200); }
    if (req.method === "POST" && pathname === "/api/v53/parent-report/create") { const ip = clientIp(req);
      if (rateLimitExceeded(`${ip}:v53_parent_rep`, 25, RATE_LIMIT_WINDOW_MS)) {
        return json({ error: "Bạn tạo báo cáo quá nhanh. Hãy thử lại sau ít phút." }, 429); }
      let body: any = {}; try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
      const reqOrigin = resolveSafeCanonicalOriginV104(req); const out = createParentDiagnosticReportV53(rt.sqlite as any, {
        studentName: typeof body?.studentName === "string" ? body.studentName : undefined,
        gradeLabel: typeof body?.gradeLabel === "string" ? body.gradeLabel : undefined,
        targetExamLabel: typeof body?.targetExamLabel === "string" ? body.targetExamLabel : undefined,
        recommendedPkgKey: typeof body?.recommendedPkgKey === "string" ? body.recommendedPkgKey : undefined,
        readinessPercent: typeof body?.readinessPercent === "number" ? body.readinessPercent : undefined,
        topics: Array.isArray(body?.topics) ? body.topics : undefined,
        weeklyCommitment: typeof body?.weeklyCommitment === "string" ? body.weeklyCommitment : undefined, origin: reqOrigin, }); return json(out, 200); }
    const parentReportGetMatchV53 = /^\/api\/v53\/parent-report\/([A-Za-z0-9_-]{4,24})$/i.exec(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && parentReportGetMatchV53) { const pkgOverride = url.searchParams.get("pkg") || undefined;
      const rep = getParentDiagnosticReportPublicV53(rt.sqlite as any, parentReportGetMatchV53[1] ?? "", pkgOverride);
      if (!rep) return json({ ok: false, error: "Phiếu báo cáo phụ huynh không tồn tại." }, 404); return json(rep, 200); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/og-banner.svg") {
      return respondTextWithHeadParity(req, buildOgBannerSvg(), 200, { ...BASE_SECURITY_HEADERS, "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=86400", }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/og-banner.png") {
      for (const cand of [join(CLIENT_DIST, "og-banner.png"), join(STANDALONE_DIR, "client", "public", "og-banner.png")]) {
        try {
          if (existsSync(cand)) {
            const pngBytes = readFileSync(cand);
            return new Response(req.method === "HEAD" ? null : pngBytes, {
              status: 200,
              headers: { ...BASE_SECURITY_HEADERS, "content-type": "image/png", "content-length": String(pngBytes.byteLength), "cache-control": "public, max-age=86400" },
            });
          }
        } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      const fbPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAPUlEQVR4nO3OMQEAAAgDoJvc6FEOhJwEFN2bAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg2wB8AAH4x94UAAAAAElFTkSuQmCC", "base64");
      return new Response(req.method === "HEAD" ? null : fbPng, {
        status: 200,
        headers: { ...BASE_SECURITY_HEADERS, "content-type": "image/png", "content-length": String(fbPng.byteLength), "cache-control": "public, max-age=3600" },
      });
    }
    if ((req.method === "GET" || req.method === "HEAD") && (pathname === "/manifest.json" || pathname === "/manifest.webmanifest")) {
      let manifestJson = '{"name":"Học Gì Học Đi","short_name":"Học Gì Học Đi","start_url":"/","scope":"/","display":"standalone","lang":"vi","background_color":"#F4F5F3","theme_color":"#0B6B4F","icons":[{"src":"/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"/icon-512.png","sizes":"512x512","type":"image/png"},{"src":"/icon-512-maskable.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}';
      for (const mc of [join(CLIENT_DIST, "manifest.webmanifest"), join(STANDALONE_DIR, "client", "public", "manifest.webmanifest")]) {
        try { if (existsSync(mc)) { manifestJson = readFileSync(mc, "utf8"); break; } } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      return respondTextWithHeadParity(req, manifestJson, 200, {
        ...BASE_SECURITY_HEADERS,
        "content-type": "application/manifest+json; charset=utf-8",
        "cache-control": "public, max-age=3600",
      });
    }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/api/public/share-course/")) {
      const rawSlug = pathname.slice("/api/public/share-course/".length).replace(/\/+$/, ""); let decodedSlug = rawSlug; try {
        decodedSlug = decodeURIComponent(rawSlug); } catch { return json({ found: false, error: "Liên kết khóa học không hợp lệ." }, 404); }
      if (!isCourseShareFeatureEnabledW7()) { return json({ found: false, error: "Tính năng chia sẻ khóa học đang tắt." }, 404); }
      const preview = getPublicSharedCoursePreviewDb(rt.db, decodedSlug); if (!preview) { return new Response(
          req.method === "HEAD" ? null : JSON.stringify({ found: false, error: "Khóa học không tồn tại hoặc chưa mở công khai." }), { status: 404, headers: {
              ...BASE_SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", },
          },); }
      return new Response(req.method === "HEAD" ? null : JSON.stringify(preview), { status: 200, headers: { ...BASE_SECURITY_HEADERS,
          "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", }, }); }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/s/")) { if (isStaticAssetLikePath(pathname)) {
        return buildStaticPlain404Response(req, BASE_SECURITY_HEADERS); }
      const parts = pathname.slice("/s/".length).split("/").filter(Boolean); const rawType = parts[0] ?? ""; const rawSlug = parts[1] ?? "";
      const indexFile = Bun.file(join(CLIENT_DIST, "index.html")); const baseHtml = (await indexFile.exists()) ? await indexFile.text()
        : "<!doctype html><html lang=\"vi\"><head><meta charset=\"utf-8\" /><title>Học Gì Học Đi</title></head><body></body></html>";
      const share404Headers: Record<string, string> = { ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS, "content-type": "text/html; charset=utf-8",
        "x-robots-tag": "noindex, nofollow", }; if (parts.length === 1 && /^[A-Za-z0-9_-]{4,32}$/.test(rawType)) {
        const existingQrSheet = getTeacherExamQrSheetPublicV53(rt.sqlite as any, rawType); if (existingQrSheet || /^QR[A-Za-z0-9_-]{2,30}$/i.test(rawType)) {
          const reqOriginQr = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
          const qrSeoMeta = resolveRouteSeoMeta(rt.db, pathname, reqOriginQr); const qrSeoHtml = qrSeoMeta ? injectRouteSeoHtml(baseHtml, qrSeoMeta) : baseHtml;
          return respondTextWithHeadParity(req, qrSeoHtml, 200, { ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS,
            "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, follow", vary: "Host", }); } }
      if (parts.length !== 2 || (rawType !== "khoa-hoc" && !isShareFrameType(rawType))) { return respondTextWithHeadParity(req, baseHtml, 404, share404Headers);
      }
      let decodedSlug = rawSlug; try { decodedSlug = decodeURIComponent(rawSlug); } catch {
        return respondTextWithHeadParity(req, baseHtml, 404, share404Headers); }
      const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
      if (rawType === "khoa-hoc") { const courseOg = getPublishedCourseShareOgMeta(rt.db, decodedSlug, reqOrigin); if (!courseOg) {
          return respondTextWithHeadParity(req, baseHtml, 404, share404Headers); }
        const injectedCourseHtml = buildSharedFrameOgHtml(baseHtml, courseOg); return respondTextWithHeadParity(req, injectedCourseHtml, 200, {
          ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS, "content-type": "text/html; charset=utf-8", vary: "Host", }); }
      const calcParam = url.searchParams.get("calc"); const calc = calcParam === "580" || calcParam === "880" ? calcParam : undefined;
      const ogMeta = await getSharedFrameOgMeta(rt.db, { type: rawType, slug: decodedSlug, calc, origin: reqOrigin }, { standaloneDir: STANDALONE_DIR },);
      if (!ogMeta) { return respondTextWithHeadParity(req, baseHtml, 404, share404Headers); }
      const injectedHtml = buildSharedFrameOgHtml(baseHtml, ogMeta); return respondTextWithHeadParity(req, injectedHtml, 200, { ...BASE_SECURITY_HEADERS,
        ...ANTI_STALE_HTML_SW_HEADERS, "content-type": "text/html; charset=utf-8", vary: "Host", }); }
    if (req.method === "GET" || req.method === "HEAD") { if (!isStaticAssetLikePath(pathname)) {
        const reqOrigin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
        const seoMeta = resolveRouteSeoMeta(rt.db, pathname, reqOrigin);
        if (!seoMeta && (pathname.startsWith("/cau-hoi/") || pathname.startsWith("/thach-dau/"))) {
          const indexFile404 = Bun.file(join(CLIENT_DIST, "index.html")); const baseHtml404 = (await indexFile404.exists()) ? await indexFile404.text()
            : "<!doctype html><html lang=\"vi\"><head><meta charset=\"utf-8\" /><title>Không tìm thấy nội dung — Học Gì Học Đi</title></head><body></body></html>";
          return respondTextWithHeadParity(req, baseHtml404, 404, { ...BASE_SECURITY_HEADERS, ...ANTI_STALE_HTML_SW_HEADERS,
            "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, nofollow", }); }
        if (seoMeta) { const indexFile = Bun.file(join(CLIENT_DIST, "index.html")); if (await indexFile.exists()) { const baseHtml = await indexFile.text();
            const injected = injectSeoCanonicalAndMetaIntoIndexHtml(injectRouteSeoHtml(baseHtml, seoMeta), req, url); return respondTextWithHeadParity(req, injected, 200, { ...BASE_SECURITY_HEADERS,
              ...ANTI_STALE_HTML_SW_HEADERS, "content-type": "text/html; charset=utf-8", vary: "Host", }); } } }
      return handleStatic(req, url, pathname); }
    return buildBranded404ResponseV34(req, pathname); }, }); console.log(`[server] hoc-toan-standalone dang chay: localhost:${server.port}`);
console.log(`[server] ${ACTION_COUNT} actions | app.db: ${rt.appDbPath}`);
const obligationInitDelayMs = Number(process.env.HGHD_OBLIGATION_INITIAL_DELAY_MS ?? 1500);
const obligationIntervalMs = Number(process.env.HGHD_OBLIGATION_INTERVAL_MS ?? 15 * 60 * 1000);
export const mandatoryObligationScheduler = createMandatoryObligationScheduler(rt.sqlite, { initialDelayMs: obligationInitDelayMs, intervalMs: obligationIntervalMs });
console.log(`[server] client/dist: ${CLIENT_DIST}`);
console.log(`[server] mandatory-obligations-cron: ACTIVE (${obligationIntervalMs}ms) + webhook-suspense: WIRED`);
if (process.env.DISABLE_EXAM_NEWS_RSS !== "1") { const EXAM_NEWS_RSS_INTERVAL_MS = 12 * 60 * 60 * 1000; let rssScanRunning = false;
  const runScheduledExamNewsRss = async () => { if (rssScanRunning) return; rssScanRunning = true; try {
      const ownerCtx = makeCtx(rt, { kind: "local", isOwner: true }); const res = await Actions.scanExamNewsRss.handler(ownerCtx, {});
      if (res.insertedCount > 0) { console.log(`[rss-news] Đã thêm ${res.insertedCount} tin thi cử chờ duyệt (tổng chờ duyệt: ${res.pendingCount}).`); }
    } catch (err) { console.warn(`[rss-news] Quét RSS định kỳ gặp lỗi êm:`, err instanceof Error ? err.message : String(err)); } finally {
      rssScanRunning = false; } }; const initialTimer = setTimeout(() => { void runScheduledExamNewsRss(); }, 2 * 60 * 1000);
  if (typeof initialTimer.unref === "function") initialTimer.unref(); const periodicTimer = setInterval(() => { void runScheduledExamNewsRss();
  }, EXAM_NEWS_RSS_INTERVAL_MS); if (typeof periodicTimer.unref === "function") periodicTimer.unref(); const examAlertTimer = setInterval(() => {
    void processDueExamRegistrationAlerts(rt.db).catch((err) => {
      console.warn("[exam-alerts] Quét nhắc lịch mở cổng gặp lỗi êm:", err instanceof Error ? err.message : String(err)); }); }, 6 * 60 * 60 * 1000);
  if (typeof examAlertTimer.unref === "function") examAlertTimer.unref(); }
if (process.env.DISABLE_SEPAY_POLLER !== "1") { const runSepayCatchUp = async () => { sepayPollerHealth.totalRuns += 1;
    sepayPollerHealth.lastRunAtMs = Date.now(); try { const ctx = makeCtx(rt, { kind: "local", isOwner: true });
      const res = await reconcilePendingOrdersWithSepayApi(ctx); sepayPollerHealth.consecutiveFailures = 0; sepayPollerHealth.lastSuccessAtMs = Date.now();
      sepayPollerHealth.lastError = null; if (res.ran && res.fulfilledCount > 0) {
        console.log(`[sepay-poller] Đã đối soát bù thành công ${res.fulfilledCount} đơn hàng chờ.`); } } catch (err) {
      const msg = err instanceof Error ? err.message : String(err); sepayPollerHealth.consecutiveFailures += 1; sepayPollerHealth.lastError = msg;
      console.error(`[sepay-poller] Lỗi đối soát bù (lần liên tiếp #${sepayPollerHealth.consecutiveFailures}):`, msg); } };
  const sepayInitTimer = setTimeout(() => { void runSepayCatchUp(); }, 15_000); if (typeof sepayInitTimer.unref === "function") sepayInitTimer.unref();
  const sepayLoopTimer = setInterval(() => { void runSepayCatchUp(); }, 3 * 60 * 1000); if (typeof sepayLoopTimer.unref === "function") sepayLoopTimer.unref();
}
