import { recordHandledCatchV605, safeParseJsonV605 } from "../runtimeSafetyV605";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path";
import type { Database } from "bun:sqlite"; import { hashClientIpW2, lookupActiveTeacherSessionSqliteW2, runWithKdfSemaphore, sha256HexSync,
  STUDENT_COOKIE_NAME, TEACHER_COOKIE_NAME, } from "./staffAuthW2"; import { OWNER_COOKIE_NAME, verifyOwnerSession } from "./owner";
import { normalizeCasioAccessTier } from "../casioSkillsService"; import { verifySolutionVideoStreamSignature } from "../commercialShowroomService";
import { getStudentPlusSettings, getStudentPlusStatus } from "../studentPlusService"; import { getArchivedCourseIdsW2Db } from "../policy/w2DataAndCatalog";
import { checkCommercialSolutionVideoLockedV603 } from "../v603ExamScoringAndPaywall";
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_EXEMPT_PATHS = new Set(["/sepay-webhook", "/api/sepay/ipn", "/api/webhooks/sepay"]);
const SESSION_COOKIE_RE = /\b(?:ht-owner-session|ht-teacher-session|ht-student-session)\s*=/;
const SENSITIVE_CSRF_PREFIXES = ["/owner/", "/api/auth/", "/api/action/", "/api/actions", "/api/docx-shuffle/", "/api/mathtype/"];
const CLI_PAT_AUTH_RE = /^Bearer\s+hghd_pat_[A-Za-z0-9_-]{16,160}$/i; export const UNIFORM_OTP_ERROR_MSG = "Mã xác thực chưa đúng hoặc đã hết hạn.";
const auditedSqliteSet = new WeakSet<object>(); export function ensureAuthAuditLogsSchema(sqlite: Database | null | undefined): void {
  if (!sqlite || auditedSqliteSet.has(sqlite)) return; try { sqlite.exec(`
      CREATE TABLE IF NOT EXISTS auth_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at_ms INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        account_key_hash TEXT NOT NULL,
        ip_hash TEXT NOT NULL,
        outcome TEXT NOT NULL,
        detail_code TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_created ON auth_audit_logs(created_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_event ON auth_audit_logs(event_type, created_at_ms DESC);
    `); auditedSqliteSet.add(sqlite); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function hashAccountKeyForAudit(rawAccountKey: string | null | undefined): string { const clean = (rawAccountKey ?? "").trim().toLowerCase();
  if (!clean) return "none"; return createHash("sha256").update(`hghd-acct-audit-v105-w3:${clean}`).digest("hex").slice(0, 32); }
export function recordAuthAuditLog(sqlite: Database | null | undefined, entry: { eventType: string; actorRole: string; accountKeyRaw?: string | null;
    accountKeyHash?: string; ip?: string | null; ipHash?: string; outcome: "ok" | "deny" | "rate_limited" | "error"; detailCode: string; nowMs?: number; },
): void { if (!sqlite) return; try { ensureAuthAuditLogsSchema(sqlite); const accHash = entry.accountKeyHash ?? hashAccountKeyForAudit(entry.accountKeyRaw);
    const ipH = entry.ipHash ?? hashClientIpW2(entry.ip ?? "unknown"); sqlite .query(`INSERT INTO auth_audit_logs (
           created_at_ms, event_type, actor_role, account_key_hash, ip_hash, outcome, detail_code
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,) .run(entry.nowMs ?? Date.now(), entry.eventType.slice(0, 64), entry.actorRole.slice(0, 32), accHash.slice(0, 64),
        ipH.slice(0, 64), entry.outcome.slice(0, 24), entry.detailCode.slice(0, 80),); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
function normalizeOriginString(raw: string): string | null { const trimmed = raw.trim(); if (!trimmed || trimmed.toLowerCase() === "null") return null; try {
    const parsed = new URL(trimmed); if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null; return parsed.origin.toLowerCase(); } catch {
    return null; } }
export function isAllowedCsrfOriginW3(rawOriginOrReferer: string, reqUrl: URL): boolean { const normalized = normalizeOriginString(rawOriginOrReferer);
  if (!normalized) return false; const allowed = new Set<string>(["https://hocgihocdi.online",
    "https://www.hocgihocdi.online",
  ]); const envOrigin = normalizeOriginString(process.env.PUBLIC_ORIGIN ?? ""); if (envOrigin) allowed.add(envOrigin); if (allowed.has(normalized)) return true;
  const reqHost = reqUrl.hostname.toLowerCase(); const isLocalOrTest = reqHost === "127.0.0.1" || reqHost === "localhost" ||
    process.env.NODE_ENV !== "production"; if (isLocalOrTest) { try { const parsed = new URL(normalized); if (parsed.protocol === "http:" &&
        (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")) { return true; } } catch { return false; } }
  return false; }
export function checkCsrfProtectionW3(opts: { req: Request; url: URL; ip: string; sqlite?: Database | null; }): Response | null {
  const method = opts.req.method.toUpperCase(); if (!STATE_CHANGING_METHODS.has(method)) return null; const pathname = opts.url.pathname;
  if (CSRF_EXEMPT_PATHS.has(pathname)) return null; const origin = (opts.req.headers.get("origin") ?? "").trim();
  const referer = (opts.req.headers.get("referer") ?? "").trim(); const secFetchSite = (opts.req.headers.get("sec-fetch-site") ?? "").trim().toLowerCase();
  const xRequestedWith = (opts.req.headers.get("x-requested-with") ?? "").trim(); const xRequestId = (opts.req.headers.get("x-request-id") ?? "").trim();
  const authHeader = (opts.req.headers.get("authorization") ?? "").trim();
  const contentType = (opts.req.headers.get("content-type") ?? "").trim().toLowerCase(); const rawCookie = opts.req.headers.get("cookie") ?? "";
  const hasSessionCookie = SESSION_COOKIE_RE.test(rawCookie); const isSensitiveRoute = SENSITIVE_CSRF_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const hasAjaxHeader = xRequestedWith.length > 0 || xRequestId.length > 0;
  const isCliPatRequest = !hasSessionCookie && !origin && CLI_PAT_AUTH_RE.test(authHeader);
  const deny = (code: "CSRF_ORIGIN_DENIED" | "CSRF_HEADER_REQUIRED", message: string): Response => { recordAuthAuditLog(opts.sqlite, {
      eventType: "csrf_blocked", actorRole: hasSessionCookie ? "cookie_session" : "guest", accountKeyRaw: pathname, ip: opts.ip, outcome: "deny",
      detailCode: code, }); return new Response(JSON.stringify({ error: message, code }), { status: 403, headers: {
        "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", }, }); };
  if (secFetchSite === "cross-site") { return deny("CSRF_ORIGIN_DENIED", "Yêu cầu bị từ chối do nguồn gốc (Origin) không hợp lệ."); }
  if (origin.length > 0) { if (!isAllowedCsrfOriginW3(origin, opts.url)) {
      return deny("CSRF_ORIGIN_DENIED", "Yêu cầu bị từ chối do nguồn gốc (Origin) không hợp lệ."); } } else if (referer.length > 0) {
    if (!isAllowedCsrfOriginW3(referer, opts.url)) { return deny("CSRF_ORIGIN_DENIED", "Yêu cầu bị từ chối do nguồn gốc (Referer) không hợp lệ."); } }
  if (isCliPatRequest) return null; if (hasSessionCookie || isSensitiveRoute) { const hasValidOriginOrReferer =
      (origin.length > 0 && isAllowedCsrfOriginW3(origin, opts.url)) || (origin.length === 0 && referer.length > 0 && isAllowedCsrfOriginW3(referer, opts.url));
    if (!hasValidOriginOrReferer || !hasAjaxHeader) { return deny("CSRF_HEADER_REQUIRED",
        "Thiếu tiêu đề xác thực chống CSRF (Origin/Referer và X-Requested-With hoặc X-Request-Id).",); }
    return null; }
  if (origin.length === 0 && referer.length === 0) { if (contentType.includes("application/json") && (hasAjaxHeader || pathname === "/actions")) { return null;
    }
    if (!hasAjaxHeader) { return deny("CSRF_HEADER_REQUIRED", "Thiếu tiêu đề xác thực chống CSRF cho yêu cầu thay đổi dữ liệu.",); } }
  return null; }
let cachedOtpPepper: { dir: string; secret: string } | null = null; function resolveOtpPepperPath(standaloneDir?: string): string {
  const overrideDir = (process.env.OWNER_CONFIG_DIR ?? "").trim(); const configDir = overrideDir ? overrideDir
    : join(standaloneDir || process.cwd(), "server", "config"); return join(configDir, "otp-pepper.key"); }
export function loadOrCreateOtpPepper(standaloneDir?: string): string { const envSecret = (process.env.OTP_PEPPER_SECRET ?? "").trim();
  if (envSecret.length >= 16) return envSecret; const keyPath = resolveOtpPepperPath(standaloneDir); if (cachedOtpPepper && cachedOtpPepper.dir === keyPath) {
    return cachedOtpPepper.secret; }
  try { if (existsSync(keyPath)) { const existing = readFileSync(keyPath, "utf8").trim(); if (existing.length >= 32) {
        cachedOtpPepper = { dir: keyPath, secret: existing }; return existing; } }
    const dir = join(keyPath, ".."); mkdirSync(dir, { recursive: true }); const generated = randomBytes(32).toString("hex");
    writeFileSync(keyPath, `${generated}\n`, { encoding: "utf8", mode: 0o600 }); try { chmodSync(keyPath, 0o600); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    cachedOtpPepper = { dir: keyPath, secret: generated }; return generated; } catch { const fallback = randomBytes(32).toString("hex");
    cachedOtpPepper = { dir: keyPath, secret: fallback }; return fallback; } }
export function computeOtpPreHashW3(pepper: string, audience: "student" | "teacher", normalizedEmail: string, code: string,): string {
  return createHmac("sha256", pepper) .update(`${audience}:${normalizedEmail}:${code}`) .digest("hex"); }
export async function hashOtpCodeArgon2idW3(opts: { audience: "student" | "teacher"; email: string; code: string; standaloneDir?: string; }): Promise<string> {
  const pepper = loadOrCreateOtpPepper(opts.standaloneDir);
  const preHash = computeOtpPreHashW3(pepper, opts.audience, opts.email.trim().toLowerCase(), opts.code.trim()); return runWithKdfSemaphore(() =>
    Bun.password.hash(preHash, { algorithm: "argon2id", memoryCost: 19456, timeCost: 2, }),); }
export async function verifyOtpCodeHashW3(opts: { audience: "student" | "teacher"; email: string; code: string; storedHash: string; standaloneDir?: string;
}): Promise<boolean> { const cleanEmail = opts.email.trim().toLowerCase(); const cleanCode = opts.code.trim(); const stored = (opts.storedHash ?? "").trim();
  if (!stored) return false; const pepper = loadOrCreateOtpPepper(opts.standaloneDir);
  const preHash = computeOtpPreHashW3(pepper, opts.audience, cleanEmail, cleanCode); if (stored.startsWith("$argon2")) {
    return runWithKdfSemaphore(() => Bun.password.verify(preHash, stored)); }
  if (/^[0-9a-f]{64}$/i.test(stored)) { const legacyHex = createHash("sha256").update(`${cleanEmail}:${cleanCode}`).digest("hex");
    const a = Buffer.from(legacyHex, "utf8"); const b = Buffer.from(stored.toLowerCase(), "utf8"); return a.length === b.length && timingSafeEqual(a, b); }
  return false; }
export interface MediaViewerW3 { role: "guest" | "student" | "teacher" | "owner"; isOwner: boolean; teacherId: number | null; studentId: number | null; }
const HEX64_TOKEN_RE = /^[0-9a-f]{64}$/i; function readNamedCookieFromRequest(req: Request, cookieName: string): string | null {
  const raw = req.headers.get("cookie") ?? ""; if (!raw) return null; for (const part of raw.split(";")) { const eqIdx = part.indexOf("=");
    if (eqIdx < 0) continue; const name = part.slice(0, eqIdx).trim(); if (name !== cookieName) continue; const val = part.slice(eqIdx + 1).trim();
    if (HEX64_TOKEN_RE.test(val)) return val.toLowerCase(); }
  return null; }
function sqliteHasTableW3(sqlite: Database | null | undefined, tableName: string): boolean { if (!sqlite) return false; try { const row = sqlite
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1") .get(tableName) as { name?: string } | null; return Boolean(row?.name);
  } catch { return false; } }
function sqliteHasColumnW3(sqlite: Database | null | undefined, tableName: string, colName: string): boolean {
  if (!sqlite || !sqliteHasTableW3(sqlite, tableName)) return false; try {
    const cols = sqlite.query(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>; return cols.some((c) => c.name === colName); } catch {
    return false; } }
export function lookupActiveStudentSessionSqliteW3(sqlite: Database | null | undefined, rawToken: string | null | undefined, nowMs = Date.now(),
): { studentId: number } | null { if (!sqlite || !rawToken || !HEX64_TOKEN_RE.test(rawToken.trim())) return null;
  if (!sqliteHasTableW3(sqlite, "student_sessions") || !sqliteHasTableW3(sqlite, "students")) { return null; }
  try { const tokenHash = sha256HexSync(rawToken.trim().toLowerCase()); const hasSessionEpoch =
      sqliteHasColumnW3(sqlite, "student_sessions", "session_epoch") && sqliteHasColumnW3(sqlite, "students", "session_epoch");
    const hasStatus = sqliteHasColumnW3(sqlite, "students", "status"); const row = sqlite .query(
        `SELECT ss.student_id, ss.expires_at${hasSessionEpoch ? ", ss.session_epoch AS ss_epoch, st.session_epoch AS st_epoch" : ""}${hasStatus ? ", st.status AS st_status" : ""}
         FROM student_sessions ss
         INNER JOIN students st ON st.id = ss.student_id
         WHERE ss.token_hash = ?
         LIMIT 1`,) .get(tokenHash) as | { student_id: number; expires_at: number; ss_epoch?: number; st_epoch?: number; st_status?: string; } | null;
    if (!row) return null; const expMs = Number(row.expires_at ?? 0); const effectiveExpMs = expMs > 0 && expMs < 1e11 ? expMs * 1000 : expMs;
    if (effectiveExpMs <= nowMs) return null; if (hasSessionEpoch && Number(row.ss_epoch ?? 1) !== Number(row.st_epoch ?? 1)) return null;
    if (hasStatus && (row.st_status === "deleted" || row.st_status === "pending_delete")) return null; return { studentId: Number(row.student_id) }; } catch {
    return null; } }
export function resolveMediaViewerW3(opts: { req: Request; sqlite: Database | null | undefined; standaloneDir: string; }): MediaViewerW3 {
  const { req, sqlite, standaloneDir } = opts; const ownerCookie = readNamedCookieFromRequest(req, OWNER_COOKIE_NAME);
  const ownerHeader = (req.headers.get("x-owner-token") ?? "").trim();
  const ownerToken = ownerCookie || (HEX64_TOKEN_RE.test(ownerHeader) ? ownerHeader.toLowerCase() : null);
  if (ownerToken && verifyOwnerSession(standaloneDir, ownerToken)) { return { role: "owner", isOwner: true, teacherId: null, studentId: null }; }
  const authHeader = (req.headers.get("authorization") ?? "").trim(); const bearerMatch = /^Bearer\s+([0-9a-f]{64})$/i.exec(authHeader);
  const bearerHex = bearerMatch ? bearerMatch[1]!.toLowerCase() : null; const teacherCookie = readNamedCookieFromRequest(req, TEACHER_COOKIE_NAME);
  const teacherHeader = (req.headers.get("x-teacher-token") ?? "").trim(); const teacherToken = teacherCookie ||
    (HEX64_TOKEN_RE.test(teacherHeader) ? teacherHeader.toLowerCase() : null) || bearerHex; if (teacherToken && sqlite) {
    const activeTeacher = lookupActiveTeacherSessionSqliteW2(sqlite, teacherToken); if (activeTeacher && activeTeacher.status === "approved") {
      return { role: "teacher", isOwner: false, teacherId: activeTeacher.id, studentId: null }; } }
  const studentCookie = readNamedCookieFromRequest(req, STUDENT_COOKIE_NAME); const studentHeader = (req.headers.get("x-student-token") ?? "").trim();
  const studentToken = studentCookie || (HEX64_TOKEN_RE.test(studentHeader) ? studentHeader.toLowerCase() : null) || bearerHex; if (studentToken && sqlite) {
    const activeStudent = lookupActiveStudentSessionSqliteW3(sqlite, studentToken); if (activeStudent) {
      return { role: "student", isOwner: false, teacherId: null, studentId: activeStudent.studentId }; } }
  return { role: "guest", isOwner: false, teacherId: null, studentId: null }; }
export function authorizeCasioVideoAccessW3(opts: { db: unknown; sqlite: Database | null | undefined; fileName: string; url: URL; viewer: MediaViewerW3;
  verifyBlobSig?: (key: string, exp: string, sig: string) => boolean;
}): { allowed: boolean; status: 200 | 401 | 403; reason: string; isPublicSample: boolean } { const { db, sqlite, fileName, url, viewer, verifyBlobSig } = opts;
  const expParam = url.searchParams.get("exp") ?? ""; const sigParam = url.searchParams.get("sig") ?? ""; const vParam = url.searchParams.get("v") ?? "";
  const vidParam = Number(url.searchParams.get("vid") ?? "0"); if (expParam && sigParam) {
    if (verifyBlobSig && verifyBlobSig(`casio-videos/${fileName}`, expParam, sigParam)) {
      return { allowed: true, status: 200, reason: "SIGNED_BLOB_STREAM", isPublicSample: false }; }
    if (vidParam > 0 && vParam && verifySolutionVideoStreamSignature({ videoId: vidParam, exp: Number(expParam), viewerTag: vParam, sig: sigParam })) {
      return { allowed: true, status: 200, reason: "SIGNED_SOLUTION_STREAM", isPublicSample: false }; } }
  if (viewer.role === "owner" || viewer.role === "teacher") { return { allowed: true, status: 200, reason: "STAFF_ALLOWED", isPublicSample: false }; }
  const lowerName = fileName.toLowerCase(); const baseStem = lowerName.replace(/\.mp4$/, ""); const likePattern = `%${fileName}%`;
  if (sqlite && sqliteHasTableW3(sqlite, "casio_skills")) { const hasAccessTier = sqliteHasColumnW3(sqlite, "casio_skills", "access_tier");
    const hasCalculatorsJson = sqliteHasColumnW3(sqlite, "casio_skills", "calculators_json");
    const hasShowOnStorefront = sqliteHasColumnW3(sqlite, "casio_skills", "show_on_storefront");
    const hasStorefrontFeatured = sqliteHasColumnW3(sqlite, "casio_skills", "storefront_featured");
    const hasSkillCode = sqliteHasColumnW3(sqlite, "casio_skills", "skill_code"); const rows = sqlite .query(
        `SELECT code${hasSkillCode ? ", skill_code" : ""}${hasAccessTier ? ", access_tier" : ""}${hasShowOnStorefront ? ", show_on_storefront" : ""}${hasStorefrontFeatured ? ", storefront_featured" : ""}, video_url${hasCalculatorsJson ? ", calculators_json" : ""}
         FROM casio_skills`,) .all() as Array<{ code?: string; skill_code?: string; access_tier?: string; show_on_storefront?: number;
      storefront_featured?: number; video_url?: string; calculators_json?: string; }>; const matchedSkill = rows.find((r) => {
      const vUrl = String(r.video_url ?? "").toLowerCase(); const calcJson = String(r.calculators_json ?? "").toLowerCase();
      const codeLow = String(r.code ?? "").trim().toLowerCase(); const skLow = String(r.skill_code ?? "").trim().toLowerCase();
      if (vUrl.includes(lowerName) || calcJson.includes(lowerName)) return true;
      if (codeLow && (baseStem === codeLow || baseStem.startsWith(`${codeLow}_`) || baseStem.startsWith(`${codeLow}-`))) { return true; }
      if (skLow && (baseStem === skLow || baseStem.startsWith(`${skLow}_`) || baseStem.startsWith(`${skLow}-`))) { return true; }
      return false; }); if (matchedSkill) { const tier = normalizeCasioAccessTier(matchedSkill.access_tier,
        Boolean(matchedSkill.show_on_storefront || matchedSkill.storefront_featured),); if (tier === "storefront") {
        return { allowed: true, status: 200, reason: "CASIO_STOREFRONT_PUBLIC", isPublicSample: true }; }
      if (tier === "free_member") { if (viewer.role === "student" && viewer.studentId) {
          return { allowed: true, status: 200, reason: "CASIO_FREE_MEMBER_OK", isPublicSample: false }; }
        return { allowed: false, status: 401, reason: "CASIO_LOGIN_REQUIRED", isPublicSample: false }; }
      if (viewer.role !== "student" || !viewer.studentId) { return { allowed: false, status: 401, reason: "CASIO_PLUS_LOGIN_REQUIRED", isPublicSample: false };
      }
      try { const settings = getStudentPlusSettings(db); if (!settings.billingEnabled) {
          return { allowed: true, status: 200, reason: "BILLING_DISABLED", isPublicSample: false }; }
        const st = getStudentPlusStatus(db, viewer.studentId); if (st.isPlus) {
          return { allowed: true, status: 200, reason: "CASIO_PLUS_ACTIVE", isPublicSample: false }; }
        const skillCodeUpper = String(matchedSkill.code || matchedSkill.skill_code || "").trim().toUpperCase();
        if (skillCodeUpper && sqliteHasTableW3(sqlite, "student_daily_quota_usage")) {
          const hasCol = sqliteHasColumnW3(sqlite, "student_daily_quota_usage", "casio_unlocked_codes_json"); if (hasCol) { const qRow = sqlite .query(
                `SELECT casio_unlocked_codes_json FROM student_daily_quota_usage WHERE student_id = ? ORDER BY date_key DESC LIMIT 1`,)
              .get(viewer.studentId) as { casio_unlocked_codes_json?: string } | null; if (qRow?.casio_unlocked_codes_json) {
              const unlocked = safeParseJsonV605(qRow.casio_unlocked_codes_json) as unknown[];
              if (Array.isArray(unlocked) && unlocked.some((c) => String(c).toUpperCase() === skillCodeUpper)) {
                return { allowed: true, status: 200, reason: "CASIO_QUOTA_UNLOCKED", isPublicSample: false }; } } } } } catch (_errV605) { recordHandledCatchV605(_errV605); }
      return { allowed: false, status: 403, reason: "CASIO_PLUS_REQUIRED", isPublicSample: false }; } }
  if (sqlite && sqliteHasTableW3(sqlite, "solution_videos")) { const hasVis = sqliteHasColumnW3(sqlite, "solution_videos", "visibility");
    const hasOwnerId = sqliteHasColumnW3(sqlite, "solution_videos", "owner_id");
    const hasKind = sqliteHasColumnW3(sqlite, "solution_videos", "kind");
    const hasTrack = sqliteHasColumnW3(sqlite, "solution_videos", "track");
    const hasTitle = sqliteHasColumnW3(sqlite, "solution_videos", "title");
    const hasBq = sqliteHasColumnW3(sqlite, "solution_videos", "bank_question_id");
    const svRow = sqlite .query(
        `SELECT id${hasVis ? ", visibility" : ""}${hasOwnerId ? ", owner_id" : ""}${hasKind ? ", kind" : ""}${hasTrack ? ", track" : ""}${hasTitle ? ", title" : ""}${hasBq ? ", bank_question_id" : ""}
         FROM solution_videos
         WHERE video_url LIKE ? OR video_blob_key LIKE ?
         LIMIT 1`,) .get(likePattern, likePattern) as { id: number; visibility?: string; owner_id?: number; kind?: string; track?: string; title?: string; bank_question_id?: number | null } | null; if (svRow) {
      const pw = checkCommercialSolutionVideoLockedV603(sqlite, {
        videoId: Number(svRow.id),
        kind: String(svRow.kind ?? "solution"),
        track: svRow.track ?? "",
        title: svRow.title ?? "",
        bankQuestionId: svRow.bank_question_id ?? null,
        studentId: viewer.studentId ?? null,
        isStaff: Boolean(viewer.isOwner),
      });
      if (pw.locked) {
        return { allowed: false, status: viewer.role === "guest" ? 401 : 403, reason: "COMMERCIAL_PACK_VIDEO_LOCKED", isPublicSample: false };
      }
      const isPublic = (!hasVis || svRow.visibility === "public") && (!hasOwnerId || Number(svRow.owner_id ?? 0) === 0); if (isPublic) {
        return { allowed: true, status: 200, reason: "SOLUTION_VIDEO_PUBLIC_SAMPLE", isPublicSample: true }; }
      if (viewer.role === "student" && viewer.studentId) { return { allowed: true, status: 200, reason: "SOLUTION_VIDEO_MEMBER_OK", isPublicSample: false }; }
      return { allowed: false, status: 401, reason: "SOLUTION_VIDEO_LOGIN_REQUIRED", isPublicSample: false }; } }
  if (viewer.role === "student" && viewer.studentId) { return { allowed: true, status: 200, reason: "MEMBER_DEFAULT_OK", isPublicSample: false }; }
  return { allowed: false, status: 401, reason: "CASIO_UNMAPPED_LOGIN_REQUIRED", isPublicSample: false }; }
export function authorizeLessonPdfAccessW3(opts: { db: unknown; sqlite: Database | null | undefined; relPdf: string; viewer: MediaViewerW3;
}): { allowed: boolean; status: 200 | 401; reason: string; isFreePreview: boolean } { const { db, sqlite, relPdf, viewer } = opts;
  if (viewer.role !== "guest") { return { allowed: true, status: 200, reason: "AUTHENTICATED_PDF_ACCESS", isFreePreview: false }; }
  if (sqlite && sqliteHasTableW3(sqlite, "courses")) { const cleanRel = relPdf.replace(/^\/+/, ""); const baseName = cleanRel.split("/").pop() ?? cleanRel;
    const archivedIds = getArchivedCourseIdsW2Db(db); if (sqliteHasTableW3(sqlite, "lesson_study_assets")) {
      const hasIsFree = sqliteHasColumnW3(sqlite, "lesson_study_assets", "is_free_preview");
      const hasLessonId = sqliteHasColumnW3(sqlite, "lesson_study_assets", "lesson_id"); if (hasIsFree && !hasLessonId) { const freeRow = sqlite .query(
            `SELECT id FROM lesson_study_assets
             WHERE (pdf_local_url LIKE ? OR pdf_file_name = ?) AND COALESCE(is_free_preview, 0) = 1
             LIMIT 1`,) .get(`%${cleanRel}`, baseName) as { id?: number } | null; if (freeRow?.id) {
          return { allowed: true, status: 200, reason: "LESSON_PDF_FREE_PREVIEW", isFreePreview: true }; }
      } else if (hasLessonId && sqliteHasTableW3(sqlite, "lessons")) { const hasShelf = sqliteHasColumnW3(sqlite, "courses", "storefront_shelf");
        const hasPrice = sqliteHasColumnW3(sqlite, "courses", "price_vnd"); const rows = sqlite .query(
            `SELECT a.lesson_id, l.course_id, l.position, c.status${hasIsFree ? ", a.is_free_preview" : ""}${hasShelf ? ", c.storefront_shelf" : ""}${hasPrice ? ", c.price_vnd" : ""}
             FROM lesson_study_assets a
             INNER JOIN lessons l ON l.id = a.lesson_id
             INNER JOIN courses c ON c.id = l.course_id
             WHERE (a.pdf_local_url LIKE ? OR a.pdf_file_name = ?) AND c.status = 'published'`,) .all(`%${cleanRel}`, baseName) as Array<{ lesson_id: number;
          course_id: number; position: number; status: string; is_free_preview?: number; storefront_shelf?: string; price_vnd?: number; }>;
        for (const r of rows) { if (archivedIds.has(Number(r.course_id))) continue; if (Number(r.is_free_preview ?? 0) === 1) {
            return { allowed: true, status: 200, reason: "LESSON_PDF_FREE_PREVIEW", isFreePreview: true }; }
          if (hasPrice && Number(r.price_vnd ?? 1) === 0) { return { allowed: true, status: 200, reason: "LESSON_PDF_FREE_COURSE", isFreePreview: true }; }
          if (hasShelf && String(r.storefront_shelf ?? "none") !== "none") { const minRow = sqlite
              .query(`SELECT MIN(position) AS min_pos FROM lessons WHERE course_id = ?`) .get(r.course_id) as { min_pos?: number | null } | null;
            if (minRow?.min_pos !== null && minRow?.min_pos !== undefined && Number(r.position) === Number(minRow.min_pos)) {
              return { allowed: true, status: 200, reason: "LESSON_PDF_FIRST_PREVIEW", isFreePreview: true }; } } } } }
    if (sqliteHasTableW3(sqlite, "lessons") && sqliteHasColumnW3(sqlite, "lessons", "summary_pdf_blob_key")) {
      const hasIsFreeLesson = sqliteHasColumnW3(sqlite, "lessons", "is_free_preview");
      const hasShelf = sqliteHasColumnW3(sqlite, "courses", "storefront_shelf"); const hasPrice = sqliteHasColumnW3(sqlite, "courses", "price_vnd");
      const rows = sqlite .query(
          `SELECT l.id, l.course_id, l.position, c.status${hasIsFreeLesson ? ", l.is_free_preview" : ""}${hasShelf ? ", c.storefront_shelf" : ""}${hasPrice ? ", c.price_vnd" : ""}
           FROM lessons l
           INNER JOIN courses c ON c.id = l.course_id
           WHERE l.summary_pdf_blob_key LIKE ? AND c.status = 'published'`,) .all(`%${cleanRel}%`) as Array<{ id: number; course_id: number; position: number;
        status: string; is_free_preview?: number; storefront_shelf?: string; price_vnd?: number; }>; for (const r of rows) {
        if (archivedIds.has(Number(r.course_id))) continue; if (Number(r.is_free_preview ?? 0) === 1 || (hasPrice && Number(r.price_vnd ?? 1) === 0)) {
          return { allowed: true, status: 200, reason: "LESSON_PDF_FREE_PREVIEW", isFreePreview: true }; }
        if (hasShelf && String(r.storefront_shelf ?? "none") !== "none") { const minRow = sqlite
            .query(`SELECT MIN(position) AS min_pos FROM lessons WHERE course_id = ?`) .get(r.course_id) as { min_pos?: number | null } | null;
          if (minRow?.min_pos !== null && minRow?.min_pos !== undefined && Number(r.position) === Number(minRow.min_pos)) {
            return { allowed: true, status: 200, reason: "LESSON_PDF_FIRST_PREVIEW", isFreePreview: true }; } } } } }
  return { allowed: false, status: 401, reason: "LESSON_PDF_AUTH_REQUIRED", isFreePreview: false }; }
export function revokeStudentSessionByTokenSqliteW3(sqlite: Database | null | undefined, rawToken: string | null | undefined): void {
  if (!sqlite || !rawToken) return;
  const clean = rawToken.trim();
  if (clean.length < 16) return;
  try {
    if (!sqliteHasTableW3(sqlite, "student_sessions")) return;
    const tokenHash = sha256HexSync(clean.toLowerCase());
    const tokenHashExact = sha256HexSync(clean);
    if (sqliteHasColumnW3(sqlite, "student_sessions", "token_hash")) {
      sqlite.query("DELETE FROM student_sessions WHERE token_hash = ? OR token_hash = ?").run(tokenHash, tokenHashExact);
    }
    if (sqliteHasColumnW3(sqlite, "student_sessions", "token")) {
      sqlite.query("DELETE FROM student_sessions WHERE token = ?").run(clean);
    }
  } catch (_errV605) { recordHandledCatchV605(_errV605); }
}
export function readStudentSessionCookieW3(req: Request): string | null {
  return readNamedCookieFromRequest(req, STUDENT_COOKIE_NAME);
}
export function authorizeLessonVideoAccessW3(opts: {
  db: unknown;
  sqlite: Database | null | undefined;
  relVid: string;
  url: URL;
  viewer: MediaViewerW3;
  verifyBlobSig?: (key: string, exp: string, sig: string) => boolean;
}): { allowed: boolean; status: 200 | 401 | 403; reason: string; isFreePreview: boolean } {
  const { db, sqlite, relVid, url, viewer, verifyBlobSig } = opts;
  const cleanRel = relVid.replace(/^\/+/, "");
  const baseName = cleanRel.split("/").pop() ?? cleanRel;
  const expParam = url.searchParams.get("exp") ?? "";
  const sigParam = url.searchParams.get("sig") ?? "";
  const vParam = url.searchParams.get("v") ?? "";
  const vidParam = Number(url.searchParams.get("vid") ?? "0");
  if (expParam && sigParam) {
    if (verifyBlobSig && (verifyBlobSig(`lesson-videos/${cleanRel}`, expParam, sigParam) || verifyBlobSig(`lesson-videos/${baseName}`, expParam, sigParam))) {
      return { allowed: true, status: 200, reason: "SIGNED_LESSON_BLOB", isFreePreview: false };
    }
    if (vidParam > 0 && vParam && verifySolutionVideoStreamSignature({ videoId: vidParam, exp: Number(expParam), viewerTag: vParam, sig: sigParam })) {
      return { allowed: true, status: 200, reason: "SIGNED_LESSON_STREAM", isFreePreview: false };
    }
  }
  if (viewer.role === "owner" || viewer.role === "teacher") {
    return { allowed: true, status: 200, reason: "STAFF_LESSON_VIDEO_OK", isFreePreview: false };
  }
  if (sqlite && sqliteHasTableW3(sqlite, "courses")) {
    const archivedIds = getArchivedCourseIdsW2Db(db);
    const hasShelf = sqliteHasColumnW3(sqlite, "courses", "storefront_shelf");
    const hasPrice = sqliteHasColumnW3(sqlite, "courses", "price_vnd");
    const matchedCourses = new Set<number>();
    if (sqliteHasTableW3(sqlite, "lessons")) {
      const hasIsFreeLesson = sqliteHasColumnW3(sqlite, "lessons", "is_free_preview");
      const rows = sqlite.query(
        `SELECT l.id, l.course_id, l.position${hasIsFreeLesson ? ", l.is_free_preview" : ""}${hasShelf ? ", c.storefront_shelf" : ""}${hasPrice ? ", c.price_vnd" : ""}
         FROM lessons l INNER JOIN courses c ON c.id = l.course_id
         WHERE (COALESCE(l.video_url, '') LIKE ? OR COALESCE(l.video_blob_key, '') LIKE ?) AND c.status = 'published'`
      ).all(`%${baseName}%`, `%${baseName}%`) as Array<any>;
      for (const r of rows) {
        const cid = Number(r.course_id);
        if (archivedIds.has(cid)) continue;
        matchedCourses.add(cid);
        if (Number(r.is_free_preview ?? 0) === 1 || (hasPrice && Number(r.price_vnd ?? 1) === 0)) {
          return { allowed: true, status: 200, reason: "LESSON_VIDEO_FREE_PREVIEW", isFreePreview: true };
        }
        if (hasShelf && String(r.storefront_shelf ?? "none") !== "none") {
          const minRow = sqlite.query("SELECT MIN(position) AS min_pos FROM lessons WHERE course_id = ?").get(cid) as { min_pos?: number | null } | null;
          if (minRow?.min_pos != null && Number(r.position) === Number(minRow.min_pos)) {
            return { allowed: true, status: 200, reason: "LESSON_VIDEO_FIRST_PREVIEW", isFreePreview: true };
          }
        }
      }
    }
    if (sqliteHasTableW3(sqlite, "lesson_v4_blueprints")) {
      const hasPartCol = sqliteHasColumnW3(sqlite, "lesson_v4_blueprints", "part_videos_json");
      const bpRows = sqlite.query(
        `SELECT b.course_id, b.position${hasShelf ? ", c.storefront_shelf" : ""}${hasPrice ? ", c.price_vnd" : ""}
         FROM lesson_v4_blueprints b INNER JOIN courses c ON c.id = b.course_id
         WHERE (COALESCE(b.video_url, '') LIKE ?${hasPartCol ? " OR COALESCE(b.part_videos_json, '') LIKE ?" : ""}) AND c.status = 'published'`
      ).all(...(hasPartCol ? [`%${baseName}%`, `%${baseName}%`] : [`%${baseName}%`])) as Array<any>;
      for (const r of bpRows) {
        const cid = Number(r.course_id);
        if (archivedIds.has(cid)) continue;
        matchedCourses.add(cid);
        if (hasPrice && Number(r.price_vnd ?? 1) === 0) {
          return { allowed: true, status: 200, reason: "BLUEPRINT_VIDEO_FREE_COURSE", isFreePreview: true };
        }
        if (hasShelf && String(r.storefront_shelf ?? "none") !== "none") {
          const minRow = sqlite.query("SELECT MIN(position) AS min_pos FROM lesson_v4_blueprints WHERE course_id = ?").get(cid) as { min_pos?: number | null } | null;
          if (minRow?.min_pos != null && Number(r.position) === Number(minRow.min_pos)) {
            return { allowed: true, status: 200, reason: "BLUEPRINT_VIDEO_FIRST_PREVIEW", isFreePreview: true };
          }
        }
      }
    }
    if (viewer.role === "student" && viewer.studentId) {
      if (matchedCourses.size === 0) {
        return { allowed: true, status: 200, reason: "AUTHENTICATED_UNMAPPED_LESSON_VIDEO", isFreePreview: false };
      }
      if (sqliteHasTableW3(sqlite, "course_enrollments")) {
        for (const cid of matchedCourses) {
          const enr = sqlite.query("SELECT 1 AS ok FROM course_enrollments WHERE student_id = ? AND course_id = ? LIMIT 1").get(viewer.studentId, cid);
          if (enr) return { allowed: true, status: 200, reason: "ENROLLED_STUDENT_LESSON_VIDEO", isFreePreview: false };
        }
      }
      try {
        if (getStudentPlusStatus(db, viewer.studentId).isPlus) {
          return { allowed: true, status: 200, reason: "PLUS_STUDENT_LESSON_VIDEO", isFreePreview: false };
        }
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
      return { allowed: false, status: 403, reason: "LESSON_VIDEO_ENROLLMENT_REQUIRED", isFreePreview: false };
    }
  }
  return { allowed: false, status: 401, reason: "LESSON_VIDEO_AUTH_REQUIRED", isFreePreview: false };
}
