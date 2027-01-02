import { selectColsV605, safeParseJsonV605, recordHandledCatchV605 } from "./runtimeSafetyV605";
import { createHash, randomBytes } from "node:crypto"; import fs from "node:fs"; import path from "node:path"; import { zipDocx } from "./docxMathtypeConvert";
import { renderQrCodeSvg } from "./qrPngGenerator";
import { createTeacherExamQrSheetV53, ensureV53UnifiedSchema, TEACHER_PRO_ANNUAL_PLAN_V53, type ExamQrQuestionItemV53 } from "./v53UnifiedGrowthAndCompliance";
import { buildPublicQuestionSeoSlugV52, stripTexToPlainVietnameseV52, type RawSqliteV52 } from "./v52VideoSeoGrowthEngine";
export type QrLockModeV54 = "LOCKED" | "SCHEDULED" | "OPEN" | "SUBMIT_TO_REVEAL"; export type TeacherVaultModeV54 = "PRIVATE_VAULT" | "EMBARGO_NEXT_SEASON";
export interface MinistryQuestionSpecV54 extends ExamQrQuestionItemV53 { part?: "I" | "II" | "III" | "IV"; rootQuestionIndex?: number;
  subAnswers?: { a: "D" | "S"; b: "D" | "S"; c: "D" | "S"; d: "D" | "S" }; points?: number; rubricSteps?: string[]; }
export interface StudentSubmittedAnswersV54 { part1?: Record<string, string>;
  part2?: Record<string, { a?: string; b?: string; c?: string; d?: string } | string>; part3?: Record<string, string>; essayNote?: string;
  essayImageAttached?: boolean; essayPreliminaryScore?: number; }
interface ParsedSheetCacheEntryV54 { updatedAtMs: number; items: MinistryQuestionSpecV54[]; byRoot: Map<number, MinistryQuestionSpecV54>;
  versionMap: Record<string, number[]>; unlockedItems: any[]; lockedItems: any[]; }
interface IndexedBankDocV54 { id: number; lesson: string; promptPreview: string; seoPath: string; hasVideo1080p: boolean; tokenCount: number; }
interface BankInvertedIndexV54 { maxId: number; docs: IndexedBankDocV54[]; postings: Map<string, number[]>; fingerprints: Set<string>;
  stampBuf: Uint32Array; interBuf: Uint16Array; querySeq: number; }
interface DbTurboCtxV54 { stmts: Map<string, any>; tables: Map<string, boolean>;
  sheetCache: Map<string, ParsedSheetCacheEntryV54>; vaultFps?: Set<string>; bankIndex?: BankInvertedIndexV54; }
const dbCtxMap = new WeakMap<object, DbTurboCtxV54>(); const sheetHtmlLru = new Map<string, string>(); const qrSvgLru = new Map<string, string>();
let cachedBoPngBytes: Uint8Array | null | undefined; let cachedBoDataUri: string | null | undefined; const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeToken = (prefix: string, bytes = 8): string => { const raw = randomBytes(bytes); let out = prefix;
  for (let i = 0; i < raw.length; i++) out += ALPHABET[(raw[i] ?? 0) % ALPHABET.length]; return out; }; const xmlEscape = (raw: string): string =>
  String(raw).replace(/[&<>"']/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&apos;"));
const parseJsonSafe = <T>(raw: unknown, fallback: T): T => { if (!raw) return fallback; try { return safeParseJsonV605(String(raw)) as T; } catch { return fallback; }
}; function getCtx(sqlite: RawSqliteV52): DbTurboCtxV54 { let ctx = dbCtxMap.get(sqlite as object); if (!ctx) {
    ctx = { stmts: new Map(), tables: new Map(), sheetCache: new Map() }; dbCtxMap.set(sqlite as object, ctx); initSchemaAndIndexes(sqlite); }
  return ctx; }
function stmt(sqlite: RawSqliteV52, sql: string): any { const ctx = getCtx(sqlite); let s = ctx.stmts.get(sql);
  if (!s) { s = sqlite.prepare(sql); ctx.stmts.set(sql, s); }
  return s; }
function tableExists(sqlite: RawSqliteV52, name: string): boolean { const ctx = getCtx(sqlite); const hit = ctx.tables.get(name);
  if (hit !== undefined) return hit; try { const ok = Boolean(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(name));
    if (ok) ctx.tables.set(name, true); return ok; } catch { return false; } }
function initSchemaAndIndexes(sqlite: RawSqliteV52): void { try { ensureV53UnifiedSchema(sqlite); sqlite.exec(`
      CREATE TABLE IF NOT EXISTS classroom_qr_controls_v54 (code TEXT PRIMARY KEY NOT NULL, owner_teacher_id TEXT NOT NULL DEFAULT 'teacher_default', teacher_manage_token TEXT NOT NULL, subject_code TEXT NOT NULL DEFAULT 'TOAN', lock_mode TEXT NOT NULL DEFAULT 'LOCKED', unlock_at_ms INTEGER NOT NULL DEFAULT 0, teacher_is_pro INTEGER NOT NULL DEFAULT 0, version_map_json TEXT NOT NULL DEFAULT '{}', items_v54_json TEXT NOT NULL DEFAULT '[]', updated_at_ms INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS classroom_qr_unique_scans_v54 (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, device_session_id TEXT NOT NULL, student_name TEXT NOT NULL DEFAULT '', first_scanned_at_ms INTEGER NOT NULL, last_scanned_at_ms INTEGER NOT NULL, UNIQUE(code, device_session_id));
      CREATE TABLE IF NOT EXISTS classroom_qr_submissions_v54 (id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_code TEXT UNIQUE NOT NULL, code TEXT NOT NULL, student_name TEXT NOT NULL, class_name TEXT NOT NULL DEFAULT '', sbd_8 TEXT NOT NULL DEFAULT '', exam_version_4 TEXT NOT NULL DEFAULT '0101', device_session_id TEXT NOT NULL, student_account_key TEXT NOT NULL DEFAULT '', answers_json TEXT NOT NULL, part1_score REAL NOT NULL DEFAULT 0, part2_score REAL NOT NULL DEFAULT 0, part3_score REAL NOT NULL DEFAULT 0, essay_score REAL NOT NULL DEFAULT 0, total_score REAL NOT NULL DEFAULT 0, wrong_root_indices_json TEXT NOT NULL DEFAULT '[]', elapsed_sec INTEGER NOT NULL DEFAULT 0, fast_submit_flag INTEGER NOT NULL DEFAULT 0, shared_device_flag INTEGER NOT NULL DEFAULT 0, watched_videos_json TEXT NOT NULL DEFAULT '[]', practiced_twin_count INTEGER NOT NULL DEFAULT 0, submitted_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS student_sheet_backpack_v54 (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, device_session_id TEXT NOT NULL, student_account_key TEXT NOT NULL DEFAULT '', student_name TEXT NOT NULL DEFAULT '', class_name TEXT NOT NULL DEFAULT '', exam_version_4 TEXT NOT NULL DEFAULT '0101', is_permanent INTEGER NOT NULL DEFAULT 0, bonus_video_credits INTEGER NOT NULL DEFAULT 0, saved_at_ms INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL, UNIQUE(code, device_session_id));
      CREATE TABLE IF NOT EXISTS teacher_embargo_vault_v54 (id INTEGER PRIMARY KEY AUTOINCREMENT, vault_code TEXT UNIQUE NOT NULL, owner_teacher_id TEXT NOT NULL, vault_mode TEXT NOT NULL, subject_code TEXT NOT NULL DEFAULT 'TOAN', grade_label TEXT NOT NULL DEFAULT 'Lớp 12', exam_title TEXT NOT NULL, embargo_until_iso TEXT NOT NULL, total_submitted_count INTEGER NOT NULL DEFAULT 0, unique_new_count INTEGER NOT NULL DEFAULT 0, duplicate_skipped_count INTEGER NOT NULL DEFAULT 0, rewarded_credits INTEGER NOT NULL DEFAULT 0, questions_json TEXT NOT NULL DEFAULT '[]', created_at_ms INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS teacher_embargo_fingerprints_v54 (fingerprint TEXT PRIMARY KEY NOT NULL, vault_code TEXT NOT NULL, embargo_until_iso TEXT NOT NULL, prompt_preview TEXT NOT NULL DEFAULT '', answer_text TEXT NOT NULL DEFAULT '', created_at_ms INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS student_question_demand_radar_v54 (fingerprint TEXT PRIMARY KEY NOT NULL, subject_code TEXT NOT NULL DEFAULT 'TOAN', grade_label TEXT NOT NULL DEFAULT 'Lớp 12', sample_prompt TEXT NOT NULL, best_similarity REAL NOT NULL DEFAULT 0, demand_count INTEGER NOT NULL DEFAULT 1, distinct_devices_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'PENDING_CURATION', first_asked_at_ms INTEGER NOT NULL, last_asked_at_ms INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_v54_sub_code_dev ON classroom_qr_submissions_v54(code, device_session_id, id DESC);
      CREATE INDEX IF NOT EXISTS idx_v54_sub_code_score ON classroom_qr_submissions_v54(code, total_score DESC, submitted_at_ms ASC);
      CREATE INDEX IF NOT EXISTS idx_v54_bp_acc ON student_sheet_backpack_v54(student_account_key, expires_at_ms);
      CREATE INDEX IF NOT EXISTS idx_v54_bp_dev ON student_sheet_backpack_v54(device_session_id, expires_at_ms);
    `); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function ensureV54ClassroomSchema(sqlite: RawSqliteV52): void { getCtx(sqlite); }
export function normalizeShortAnswerMinistryV54(raw: string): string { let s = String(raw ?? "").trim().replace(/\s+/g, "").replace(/\./g, ",");
  if (!s) return ""; const neg = s.startsWith("-"); if (neg || s.startsWith("+")) s = s.slice(1); if (s.startsWith(",")) s = `0${s}`;
  if (s.includes(",")) s = s.replace(/,?0+$/, ""); if (s === "0" || !s) return s ? "0" : ""; return `${neg ? "-" : ""}${s}`.slice(0, 4); }
export function scorePart2ProgressiveMinistryV54(c: number): number { return c >= 4 ? 1.0 : c === 3 ? 0.5 : c === 2 ? 0.25 : c === 1 ? 0.1 : 0; }
function parsePart2StringOrObj(raw: unknown): { a: string; b: string; c: string; d: string } { const norm = (v: unknown) => {
    const u = String(v ?? "").trim().toUpperCase();
    return u === "Đ" || u === "D" || u === "T" || u === "1" ? "D" : u === "S" || u === "F" || u === "0" ? "S" : ""; }; if (typeof raw === "string") {
    const ch = [...raw.trim().replace(/[\s,;|-]+/g, "")]; return { a: norm(ch[0]), b: norm(ch[1]), c: norm(ch[2]), d: norm(ch[3]) }; }
  if (raw && typeof raw === "object") { const o = raw as Record<string, unknown>; return { a: norm(o.a), b: norm(o.b), c: norm(o.c), d: norm(o.d) }; }
  return { a: "", b: "", c: "", d: "" }; }
export function isClassroomSheetUnlockedV54(lockMode: QrLockModeV54, unlockAtMs: number, nowMs = Date.now()): boolean {
  return lockMode === "OPEN" || (lockMode === "SCHEDULED" && unlockAtMs > 0 && nowMs >= unlockAtMs); }
function getV53SheetRowFast(sqlite: RawSqliteV52, upCode: string): any {
  return stmt(sqlite, `SELECT ${selectColsV605(sqlite, "teacher_exam_qr_sheets_v53")} FROM teacher_exam_qr_sheets_v53 WHERE code = ? LIMIT 1`).get(upCode)
    || stmt(sqlite, `SELECT ${selectColsV605(sqlite, "teacher_exam_qr_sheets_v53")} FROM teacher_exam_qr_sheets_v53 WHERE UPPER(code) = ? LIMIT 1`).get(upCode); }
export function getClassroomQrMetaFastV54(sqlite: RawSqliteV52, codeRaw: string) { const upCode = String(codeRaw ?? "").trim().toUpperCase();
  if (!upCode) return null; const row = getV53SheetRowFast(sqlite, upCode); if (!row) return null;
  const ctrl = stmt(sqlite, "SELECT subject_code FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1").get(upCode); return {
    code: String(row.code), examTitle: String(row.exam_title), schoolName: String(row.school_name),
    versionCode: String(row.version_code).padStart(4, "0").slice(0, 4), subjectCode: ctrl ? String(ctrl.subject_code) : "TOAN", }; }
function getParsedSheetEntry(sqlite: RawSqliteV52, code: string, ctrl: any, rawItemsFallback?: string): ParsedSheetCacheEntryV54 { const ctx = getCtx(sqlite);
  const stamp = ctrl ? Number(ctrl.updated_at_ms || 1) : 0; const hit = ctx.sheetCache.get(code); if (hit && hit.updatedAtMs === stamp) return hit;
  const items = parseJsonSafe<MinistryQuestionSpecV54[]>(ctrl?.items_v54_json || rawItemsFallback || "[]", []);
  const versionMap = parseJsonSafe<Record<string, number[]>>(ctrl?.version_map_json || "{}", {}); const byRoot = new Map<number, MinistryQuestionSpecV54>();
  items.forEach((it, i) => byRoot.set(it.rootQuestionIndex ?? it.index ?? i + 1, it)); const unlockedItems = items.map((it, idx) => ({
    index: it.index || idx + 1, part: it.part || "I", questionType: it.questionType,
    lesson: it.lesson, promptPreview: it.promptPreview, answerText: it.answerText, subAnswers: it.subAnswers,
    freeVideoUnlocked: idx < 2, seoPath: idx < 2 ? it.seoPath : undefined,
    videoTitle: it.videoTitle, videoStreamUrl: idx < 2 ? it.videoStreamUrl : undefined, lockedByFreemiumCap: idx >= 2, }));
  const lockedItems = items.map((it, idx) => ({ index: it.index || idx + 1, part: it.part || "I", questionType: it.questionType,
    lesson: it.lesson, promptPreview: it.promptPreview, answerText: null, subAnswers: null,
    freeVideoUnlocked: false, seoPath: undefined, videoTitle: undefined, videoStreamUrl: undefined, lockedByFreemiumCap: false, }));
  const entry: ParsedSheetCacheEntryV54 = { updatedAtMs: stamp, items, byRoot, versionMap, unlockedItems, lockedItems }; ctx.sheetCache.set(code, entry);
  return entry; }
export function createClassroomQrSheetV54(sqlite: RawSqliteV52, input: {
    examTitle?: string; versionCode?: string; gradeLabel?: string; schoolName?: string; teacherName?: string;
    ownerTeacherId?: string; subjectCode?: string; teacherIsPro?: boolean; lockMode?: QrLockModeV54;
    unlockAtMs?: number; unlockAfterMinutes?: number; items?: MinistryQuestionSpecV54[]; versionPermutations?: Record<string, number[]>; origin?: string; },) {
  const ctx = getCtx(sqlite), now = Date.now();
  const hasTimer = (typeof input.unlockAtMs === "number" && Number.isFinite(input.unlockAtMs) && input.unlockAtMs > 0)
    || (typeof input.unlockAfterMinutes === "number" && Number.isFinite(input.unlockAfterMinutes) && input.unlockAfterMinutes > 0);
  const lockMode: QrLockModeV54 = input.lockMode ?? (hasTimer ? "SCHEDULED" : "LOCKED"); const effectiveUnlockAtMs = lockMode === "OPEN" ? now
    : lockMode === "SCHEDULED" ? (typeof input.unlockAtMs === "number" && input.unlockAtMs > 0 ? Math.round(input.unlockAtMs) : now + Math.round(Number(input.unlockAfterMinutes ?? 90)) * 60_000)
    : now + 365 * 24 * 3600_000; const baseSheet = createTeacherExamQrSheetV53(sqlite, {
    examTitle: input.examTitle, versionCode: input.versionCode ? String(input.versionCode).padStart(4, "0").slice(0, 4) : "0101",
    gradeLabel: input.gradeLabel, schoolName: input.schoolName, teacherName: input.teacherName,
    unlockAtMs: effectiveUnlockAtMs, items: input.items, origin: input.origin, }); const upCode = baseSheet.code.toUpperCase();
  const v53Row = getV53SheetRowFast(sqlite, upCode);
  const storedItems: MinistryQuestionSpecV54[] = Array.isArray(input.items) && input.items.length > 0 ? input.items : parseJsonSafe(v53Row?.items_json, []);
  const normalizedItems: MinistryQuestionSpecV54[] = storedItems.map((it, idx) => { const qt = String(it.questionType || "multiple_choice");
    const part: "I" | "II" | "III" | "IV" = it.part ?? (qt.includes("true_false") ? "II" : qt.includes("short") ? "III" : qt.includes("essay") ? "IV" : "I");
    return { ...it, index: it.index || idx + 1, part, rootQuestionIndex: it.rootQuestionIndex ?? (it.index || idx + 1) }; });
  const teacherManageToken = makeToken("TMT_", 12); const ownerTeacherId = (input.ownerTeacherId || "teacher_default").trim().slice(0, 80);
  const subjectCode = (input.subjectCode || "TOAN").trim().toUpperCase().slice(0, 24);
  stmt(sqlite, "INSERT OR REPLACE INTO classroom_qr_controls_v54 (code, owner_teacher_id, teacher_manage_token, subject_code, lock_mode, unlock_at_ms, teacher_is_pro, version_map_json, items_v54_json, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(upCode, ownerTeacherId, teacherManageToken, subjectCode, lockMode, lockMode === "SCHEDULED" ? effectiveUnlockAtMs : 0, input.teacherIsPro ? 1 : 0, JSON.stringify(input.versionPermutations ?? {}), JSON.stringify(normalizedItems), now);
  ctx.sheetCache.delete(upCode); return { ...baseSheet, lockMode, unlocked: lockMode === "OPEN", subjectCode, ownerTeacherId, teacherManageToken,
    ministrySheetUrl: `/api/v54/ministry-sheet/${baseSheet.code}`, excelExportUrl: `/api/v54/exam-qr/${baseSheet.code}/export.xlsx?teacherManageToken=${encodeURIComponent(teacherManageToken)}`, }; }
export function setClassroomQrLockModeV54(sqlite: RawSqliteV52, codeRaw: string,
  input: { teacherManageToken: string; lockMode: QrLockModeV54; unlockAtMs?: number }, nowMs = Date.now(),) {
  const ctx = getCtx(sqlite), code = String(codeRaw ?? "").trim().toUpperCase();
  const ctrl = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_controls_v54")} FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1`).get(code);
  if (!ctrl) return { ok: false as const, status: 404, error: "Không tìm thấy phiếu QR." };
  if (!input.teacherManageToken || String(ctrl.teacher_manage_token) !== String(input.teacherManageToken)) {
    return { ok: false as const, status: 403, error: "Mã quản trị Giáo viên không hợp lệ." }; }
  const nextMode = input.lockMode;
  const nextUnlockMs = nextMode === "SCHEDULED" ? Math.max(nowMs + 1000, Math.round(Number(input.unlockAtMs ?? nowMs + 90 * 60_000))) : 0;
  const compatMs = nextMode === "OPEN" ? nowMs - 1000 : nextMode === "SCHEDULED" ? nextUnlockMs : nowMs + 365 * 24 * 3600_000;
  stmt(sqlite, "UPDATE classroom_qr_controls_v54 SET lock_mode = ?, unlock_at_ms = ?, updated_at_ms = ? WHERE code = ?").run(nextMode, nextUnlockMs, nowMs, ctrl.code);
  stmt(sqlite, "UPDATE teacher_exam_qr_sheets_v53 SET unlock_at_ms = ? WHERE code = ?").run(compatMs, ctrl.code); ctx.sheetCache.delete(code);
  return { ok: true as const, code: String(ctrl.code), lockMode: nextMode, unlockAtMs: nextUnlockMs, unlocked: isClassroomSheetUnlockedV54(nextMode, nextUnlockMs, nowMs) };
}
export function getClassroomQrPublicStateV54(sqlite: RawSqliteV52, codeRaw: string,
  opts: { deviceSessionId?: string; studentName?: string; nowMs?: number } = {},) { getCtx(sqlite);
  const nowMs = opts.nowMs ?? Date.now(), upCode = String(codeRaw ?? "").trim().toUpperCase(); if (!upCode) return null;
  const v53Row = getV53SheetRowFast(sqlite, upCode); if (!v53Row) return null;
  const ctrl = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_controls_v54")} FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1`).get(upCode);
  const v53UnlockAt = Number(v53Row.unlock_at_ms || 0), v53Unlocked = nowMs >= v53UnlockAt;
  const lockMode: QrLockModeV54 = ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : v53Unlocked ? "OPEN" : "SCHEDULED";
  const unlockAtMs = ctrl ? Number(ctrl.unlock_at_ms || 0) : v53UnlockAt;
  const unlocked = ctrl ? isClassroomSheetUnlockedV54(lockMode, unlockAtMs, nowMs) : v53Unlocked;
  const remainingSec = unlocked || lockMode === "LOCKED" || lockMode === "SUBMIT_TO_REVEAL" ? 0 : Math.max(1, Math.ceil((unlockAtMs - nowMs) / 1000));
  const deviceId = String(opts.deviceSessionId ?? "").trim().slice(0, 80); const stName = String(opts.studentName ?? "").trim().slice(0, 80);
  const ver4 = String(v53Row.version_code).padStart(4, "0").slice(0, 4); try { sqlite.exec("BEGIN IMMEDIATE");
    stmt(sqlite, "UPDATE teacher_exam_qr_sheets_v53 SET scans_count = scans_count + 1 WHERE code = ?").run(v53Row.code); if (deviceId) {
      stmt(sqlite, "INSERT INTO classroom_qr_unique_scans_v54 (code, device_session_id, student_name, first_scanned_at_ms, last_scanned_at_ms) VALUES (?, ?, ?, ?, ?) ON CONFLICT(code, device_session_id) DO UPDATE SET last_scanned_at_ms = excluded.last_scanned_at_ms, student_name = CASE WHEN excluded.student_name != '' THEN excluded.student_name ELSE classroom_qr_unique_scans_v54.student_name END")
        .run(upCode, deviceId, stName, nowMs, nowMs);
      stmt(sqlite, "INSERT INTO student_sheet_backpack_v54 (code, device_session_id, student_name, exam_version_4, is_permanent, saved_at_ms, expires_at_ms) VALUES (?, ?, ?, ?, 0, ?, ?) ON CONFLICT(code, device_session_id) DO UPDATE SET expires_at_ms = MAX(student_sheet_backpack_v54.expires_at_ms, excluded.expires_at_ms)")
        .run(upCode, deviceId, stName, ver4, nowMs, nowMs + 30 * 24 * 3600_000); }
    sqlite.exec("COMMIT"); } catch { try { sqlite.exec("ROLLBACK"); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  const parsedEntry = getParsedSheetEntry(sqlite, upCode, ctrl, v53Row.items_json);
  const subRow = deviceId ? stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_submissions_v54")} FROM classroom_qr_submissions_v54 WHERE code = ? AND device_session_id = ? ORDER BY id DESC LIMIT 1`).get(upCode, deviceId) : null;
  const unlockedForViewer = unlocked || (lockMode === "SUBMIT_TO_REVEAL" && Boolean(subRow)); const mySubmission = subRow ? unlockedForViewer ? {
          receiptCode: String(subRow.receipt_code), studentName: String(subRow.student_name), className: String(subRow.class_name),
          sbd8: String(subRow.sbd_8), examVersion4: String(subRow.exam_version_4), submittedAtMs: Number(subRow.submitted_at_ms),
          scoreVisible: true, part1Score: Number(subRow.part1_score), part2Score: Number(subRow.part2_score),
          part3Score: Number(subRow.part3_score), essayScore: Number(subRow.essay_score), totalScore: Number(subRow.total_score),
          studentAnswers: parseJsonSafe(subRow.answers_json, {}), wrongRootIndices: parseJsonSafe(subRow.wrong_root_indices_json, []), }
      : { receiptCode: String(subRow.receipt_code), studentName: String(subRow.student_name), className: String(subRow.class_name),
          sbd8: String(subRow.sbd_8), examVersion4: String(subRow.exam_version_4), submittedAtMs: Number(subRow.submitted_at_ms),
          scoreVisible: false, totalScore: null, wrongRootIndices: [], }
    : null; return { ok: true as const, code: String(v53Row.code), examTitle: String(v53Row.exam_title), versionCode: ver4,
    gradeLabel: String(v53Row.grade_label), schoolName: String(v53Row.school_name), teacherName: String(v53Row.teacher_name),
    subjectCode: ctrl ? String(ctrl.subject_code) : "TOAN", lockMode, unlockAtMs, unlocked: unlockedForViewer,
    globalUnlocked: unlocked, allowWebScanAndSubmit: true, remainingSec, scansCount: Number(v53Row.scans_count ?? 0) + 1,
    items: unlockedForViewer ? parsedEntry.unlockedItems : parsedEntry.lockedItems, mySubmission, ministrySheetUrl: `/api/v54/ministry-sheet/${v53Row.code}`, };
}
export function submitClassroomQrAnswersV54(sqlite: RawSqliteV52, codeRaw: string, input: {
    studentName: string; className?: string; sbd8?: string; examVersion4?: string;
    deviceSessionId: string; studentAccountKey?: string; answers: StudentSubmittedAnswersV54; elapsedSec?: number; nowMs?: number; },) { getCtx(sqlite);
  const nowMs = input.nowMs ?? Date.now(), upCode = String(codeRaw ?? "").trim().toUpperCase(); const v53Row = getV53SheetRowFast(sqlite, upCode);
  if (!v53Row) return { ok: false as const, status: 404, error: "Mã QR đề thi không tồn tại." };
  const studentName = String(input.studentName ?? "").trim().slice(0, 80);
  if (!studentName) return { ok: false as const, status: 400, error: "Em vui lòng nhập Họ và tên để nộp bài cho thầy cô." };
  const ctrl = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_controls_v54")} FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1`).get(upCode);
  const { items, byRoot, versionMap } = getParsedSheetEntry(sqlite, upCode, ctrl, v53Row.items_json);
  const className = String(input.className ?? "").trim().slice(0, 32); const sbd8 = String(input.sbd8 ?? "").replace(/\D/g, "").padStart(8, "0").slice(0, 8);
  const examVersion4 = String(input.examVersion4 || v53Row.version_code || "0101").replace(/\D/g, "").padStart(4, "0").slice(0, 4);
  const deviceSessionId = String(input.deviceSessionId || makeToken("DEV_", 6)).trim().slice(0, 80);
  const studentAccountKey = String(input.studentAccountKey ?? "").trim().slice(0, 80); const subjectCode = ctrl ? String(ctrl.subject_code) : "TOAN";
  const perm = versionMap[examVersion4]; let part1Score = 0, part2Score = 0, part3Score = 0, answeredCount = 0, p1C = 0, p2C = 0, p3C = 0;
  const wrongSet = new Set<number>(); for (let idx = 0; idx < items.length; idx++) { const rawItem = items[idx]!;
    const rootIdx = Array.isArray(perm) && perm[idx] ? perm[idx]! : (rawItem.rootQuestionIndex ?? rawItem.index ?? idx + 1);
    const t = byRoot.get(rootIdx) ?? rawItem, part = t.part ?? "I"; if (part === "I") { p1C++;
      const picked = String(input.answers.part1?.[String(p1C)] ?? input.answers.part1?.[String(idx + 1)] ?? "").trim().toUpperCase();
      if (picked) answeredCount++; if (picked && picked === String(t.answerText ?? "A").trim().toUpperCase()) part1Score += t.points ?? 0.25;
      else wrongSet.add(rootIdx); } else if (part === "II") { p2C++;
      const sub = parsePart2StringOrObj(input.answers.part2?.[String(p2C)] ?? input.answers.part2?.[String(idx + 1)]);
      if (sub.a || sub.b || sub.c || sub.d) answeredCount++; const tr = parsePart2StringOrObj(t.subAnswers ?? t.answerText);
      const ok = (sub.a && sub.a === tr.a ? 1 : 0) + (sub.b && sub.b === tr.b ? 1 : 0) + (sub.c && sub.c === tr.c ? 1 : 0) + (sub.d && sub.d === tr.d ? 1 : 0);
      part2Score += scorePart2ProgressiveMinistryV54(ok); if (ok < 4) wrongSet.add(rootIdx); } else if (part === "III") { p3C++;
      const normPicked = normalizeShortAnswerMinistryV54(String(input.answers.part3?.[String(p3C)] ?? input.answers.part3?.[String(idx + 1)] ?? ""));
      if (normPicked) answeredCount++;
      if (normPicked && normPicked === normalizeShortAnswerMinistryV54(String(t.answerText ?? ""))) part3Score += t.points ?? (subjectCode === "TOAN" ? 0.5 : 0.25);
      else wrongSet.add(rootIdx); } }
  const sheetLockMode: QrLockModeV54 = ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : "SCHEDULED";
  const hasEssayNote = Boolean(String(input.answers.essayNote ?? "").trim() || input.answers.essayImageAttached);
  if (sheetLockMode === "SUBMIT_TO_REVEAL" && items.length > 0 && answeredCount === 0 && !hasEssayNote) {
    return { ok: false as const, status: 400, error: "Em vui lòng làm ít nhất 1 câu trước khi nộp bài để xem đáp án." };
  }
  const essayScore = typeof input.answers.essayPreliminaryScore === "number" && Number.isFinite(input.answers.essayPreliminaryScore)
    ? Math.max(0, Math.min(10, Number(input.answers.essayPreliminaryScore))) : 0;
  const totalScore = Math.min(10, Math.round((part1Score + part2Score + part3Score + essayScore) * 100) / 100);
  const elapsedSec = Math.max(0, Math.round(Number(input.elapsedSec ?? 0)));
  const fastSubmitFlag = elapsedSec > 0 && elapsedSec < 45 && answeredCount >= 3 ? 1 : 0; const wrongArr = [...wrongSet], receiptCode = makeToken("RCPT_", 6);
  const sharedDeviceFlag = stmt(sqlite, "SELECT 1 AS hit FROM classroom_qr_submissions_v54 WHERE code = ? AND device_session_id = ? AND LOWER(student_name) != LOWER(?) LIMIT 1").get(upCode, deviceSessionId, studentName) ? 1 : 0;
  sqlite.exec("BEGIN IMMEDIATE"); try {
    if (sharedDeviceFlag) stmt(sqlite, "UPDATE classroom_qr_submissions_v54 SET shared_device_flag = 1 WHERE code = ? AND device_session_id = ?").run(upCode, deviceSessionId);
    stmt(sqlite, "INSERT INTO classroom_qr_unique_scans_v54 (code, device_session_id, student_name, first_scanned_at_ms, last_scanned_at_ms) VALUES (?, ?, ?, ?, ?) ON CONFLICT(code, device_session_id) DO UPDATE SET last_scanned_at_ms = excluded.last_scanned_at_ms, student_name = excluded.student_name")
      .run(upCode, deviceSessionId, studentName, nowMs, nowMs);
    stmt(sqlite, "INSERT INTO classroom_qr_submissions_v54 (receipt_code, code, student_name, class_name, sbd_8, exam_version_4, device_session_id, student_account_key, answers_json, part1_score, part2_score, part3_score, essay_score, total_score, wrong_root_indices_json, elapsed_sec, fast_submit_flag, shared_device_flag, submitted_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(receiptCode, upCode, studentName, className, sbd8, examVersion4, deviceSessionId, studentAccountKey, JSON.stringify(input.answers), part1Score, part2Score, part3Score, essayScore, totalScore, JSON.stringify(wrongArr), elapsedSec, fastSubmitFlag, sharedDeviceFlag, nowMs, nowMs);
    stmt(sqlite, "INSERT INTO student_sheet_backpack_v54 (code, device_session_id, student_account_key, student_name, class_name, exam_version_4, is_permanent, bonus_video_credits, saved_at_ms, expires_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(code, device_session_id) DO UPDATE SET student_name = excluded.student_name, class_name = excluded.class_name, exam_version_4 = excluded.exam_version_4, student_account_key = CASE WHEN excluded.student_account_key != '' THEN excluded.student_account_key ELSE student_sheet_backpack_v54.student_account_key END, is_permanent = MAX(student_sheet_backpack_v54.is_permanent, excluded.is_permanent)")
      .run(upCode, deviceSessionId, studentAccountKey, studentName, className, examVersion4, studentAccountKey ? 1 : 0, studentAccountKey ? 2 : 0, nowMs, studentAccountKey ? nowMs + 5 * 365 * 24 * 3600_000 : nowMs + 30 * 24 * 3600_000);
    sqlite.exec("COMMIT"); } catch (e) { try { sqlite.exec("ROLLBACK"); } catch (_errV605) { recordHandledCatchV605(_errV605); } throw e; }
  const lockMode: QrLockModeV54 = ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : "SCHEDULED";
  const unlockAtMs = ctrl ? Number(ctrl.unlock_at_ms || 0) : Number(v53Row.unlock_at_ms || 0);
  const unlocked = (ctrl ? isClassroomSheetUnlockedV54(lockMode, unlockAtMs, nowMs) : nowMs >= unlockAtMs) || lockMode === "SUBMIT_TO_REVEAL"; if (!unlocked) {
    return { ok: true as const, receiptCode, code: String(v53Row.code), studentName, className, sbd8, examVersion4,
      answeredCount, scoreVisible: false as const, lockMode, unlockAtMs,
      message: `Đã thu bài Mã đề ${examVersion4} của ${studentName}. Điểm và Video giải sẽ mở ngay khi hết thời gian khóa.`, backpackAutoPinnedDays: 30, }; }
  return { ok: true as const, receiptCode, code: String(v53Row.code), studentName, className, sbd8, examVersion4,
    answeredCount, scoreVisible: true as const, unlockedAfterSubmit: true as const, lockMode,
    part1Score, part2Score, part3Score, essayScore, totalScore, studentAnswers: input.answers, wrongRootIndices: wrongArr, }; }
export function saveSheetToStudentBackpackV54(sqlite: RawSqliteV52,
  input: { code: string; deviceSessionId: string; studentAccountKey: string; studentName?: string; className?: string; nowMs?: number },) { getCtx(sqlite);
  const nowMs = input.nowMs ?? Date.now(), code = String(input.code ?? "").trim().toUpperCase();
  const accountKey = String(input.studentAccountKey ?? "").trim().slice(0, 80), deviceId = String(input.deviceSessionId ?? "").trim().slice(0, 80);
  if (!code || !accountKey || !deviceId) return { ok: false as const, status: 400, error: "Thiếu thông tin liên kết Balo Đề." };
  stmt(sqlite, "INSERT INTO student_sheet_backpack_v54 (code, device_session_id, student_account_key, student_name, class_name, exam_version_4, is_permanent, bonus_video_credits, saved_at_ms, expires_at_ms) VALUES (?, ?, ?, ?, ?, '0101', 1, 2, ?, ?) ON CONFLICT(code, device_session_id) DO UPDATE SET student_account_key = excluded.student_account_key, is_permanent = 1, bonus_video_credits = MAX(student_sheet_backpack_v54.bonus_video_credits, 2), expires_at_ms = excluded.expires_at_ms")
    .run(code, deviceId, accountKey, String(input.studentName ?? "").trim().slice(0, 80), String(input.className ?? "").trim().slice(0, 32), nowMs, nowMs + 5 * 365 * 24 * 3600_000);
  stmt(sqlite, "UPDATE classroom_qr_submissions_v54 SET student_account_key = ? WHERE code = ? AND device_session_id = ?").run(accountKey, code, deviceId);
  return { ok: true as const, code, studentAccountKey: accountKey, isPermanent: true, bonusVideoCreditsGranted: 2 }; }
export function getStudentBackpackV54(sqlite: RawSqliteV52, opts: { deviceSessionId?: string; studentAccountKey?: string; nowMs?: number }) { getCtx(sqlite);
  const nowMs = opts.nowMs ?? Date.now(), dev = String(opts.deviceSessionId ?? "").trim(), acc = String(opts.studentAccountKey ?? "").trim();
  if (!dev && !acc) return { ok: true as const, sheets: [], remediationDeckCount: 0, remediationDeck: [] };
  const rows = stmt(sqlite, "SELECT bp.*, s.exam_title, s.grade_label, s.school_name, s.teacher_name, c.lock_mode, c.unlock_at_ms, c.items_v54_json FROM student_sheet_backpack_v54 bp JOIN teacher_exam_qr_sheets_v53 s ON s.code = bp.code LEFT JOIN classroom_qr_controls_v54 c ON c.code = bp.code WHERE bp.expires_at_ms > ? AND ((? != '' AND bp.student_account_key = ?) OR (? != '' AND bp.device_session_id = ?)) ORDER BY bp.saved_at_ms DESC")
    .all(nowMs, acc, acc, dev, dev) as any[];
  const remediationDeck: Array<{ code: string; examTitle: string; rootQuestionIndex: number; lesson: string; promptPreview: string }> = [];
  const subLookup = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_submissions_v54")} FROM classroom_qr_submissions_v54 WHERE code = ? AND ((? != '' AND student_account_key = ?) OR device_session_id = ?) ORDER BY id DESC LIMIT 1`);
  const sheets = rows.map((r) => { const lockMode: QrLockModeV54 = r.lock_mode ? (String(r.lock_mode) as QrLockModeV54) : "SCHEDULED";
    const sub = subLookup.get(r.code, acc, acc, r.device_session_id);
    const unlocked = r.lock_mode ? isClassroomSheetUnlockedV54(lockMode, Number(r.unlock_at_ms || 0), nowMs) || (lockMode === "SUBMIT_TO_REVEAL" && Boolean(sub)) : true;
    const wrongIndices = unlocked && sub ? parseJsonSafe<number[]>(sub.wrong_root_indices_json, []) : []; if (wrongIndices.length > 0) {
      const parsedItems = parseJsonSafe<MinistryQuestionSpecV54[]>(r.items_v54_json, []); for (const wIdx of wrongIndices) {
        const found = parsedItems.find((it, idx) => (it.rootQuestionIndex ?? it.index ?? idx + 1) === wIdx);
        if (found) remediationDeck.push({ code: String(r.code), examTitle: String(r.exam_title), rootQuestionIndex: wIdx, lesson: found.lesson, promptPreview: found.promptPreview });
      } }
    return { code: String(r.code), sharePath: `/s/${r.code}`, examTitle: String(r.exam_title), gradeLabel: String(r.grade_label),
      teacherName: String(r.teacher_name), examVersion4: String(r.exam_version_4), isPermanent: Boolean(r.is_permanent),
      bonusVideoCredits: Number(r.bonus_video_credits || 0), unlocked, submitted: Boolean(sub),
      totalScore: unlocked && sub ? Number(sub.total_score) : null, wrongCount: unlocked && sub ? wrongIndices.length : null, savedAtMs: Number(r.saved_at_ms),
    }; }); return { ok: true as const, sheets, remediationDeckCount: remediationDeck.length, remediationDeck: remediationDeck.slice(0, 20) }; }
export function recordStudentPostUnlockTelemetryV54(sqlite: RawSqliteV52, codeRaw: string,
  input: { deviceSessionId: string; action: "watched_video" | "practiced_twin"; questionIndex?: number },) { getCtx(sqlite);
  const code = String(codeRaw ?? "").trim().toUpperCase();
  const sub = stmt(sqlite, "SELECT id, watched_videos_json FROM classroom_qr_submissions_v54 WHERE code = ? AND device_session_id = ? ORDER BY id DESC LIMIT 1").get(code, String(input.deviceSessionId ?? "").trim());
  if (!sub) return { ok: false as const, error: "Chưa có bài nộp tương ứng trên thiết bị này." }; if (input.action === "watched_video") {
    const watched = parseJsonSafe<number[]>(sub.watched_videos_json, []), qIdx = Number(input.questionIndex ?? 1);
    if (!watched.includes(qIdx)) watched.push(qIdx);
    stmt(sqlite, "UPDATE classroom_qr_submissions_v54 SET watched_videos_json = ?, updated_at_ms = ? WHERE id = ?").run(JSON.stringify(watched), Date.now(), sub.id);
  } else {
    stmt(sqlite, "UPDATE classroom_qr_submissions_v54 SET practiced_twin_count = practiced_twin_count + 1, updated_at_ms = ? WHERE id = ?").run(Date.now(), sub.id);
  }
  return { ok: true as const }; }
export function getTeacherClassroomPostScanReportV54(sqlite: RawSqliteV52, codeRaw: string,
  opts: { teacherManageToken?: string; forceProPreview?: boolean } = {},) { getCtx(sqlite);
  const code = String(codeRaw ?? "").trim().toUpperCase(), sheet = getV53SheetRowFast(sqlite, code); if (!sheet) return null;
  const ctrl = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_controls_v54")} FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1`).get(code);
  const tokenValid = ctrl && opts.teacherManageToken && String(ctrl.teacher_manage_token) === String(opts.teacherManageToken);
  const isProUnlocked = Boolean(opts.forceProPreview || (ctrl && Number(ctrl.teacher_is_pro) === 1 && tokenValid));
  const scansRows = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_unique_scans_v54")} FROM classroom_qr_unique_scans_v54 WHERE code = ? ORDER BY first_scanned_at_ms ASC`).all(code) as any[];
  const subRows = stmt(sqlite, `SELECT ${selectColsV605(sqlite, "classroom_qr_submissions_v54")} FROM classroom_qr_submissions_v54 WHERE code = ? ORDER BY total_score DESC, submitted_at_ms ASC`).all(code) as any[];
  const bpCountRow = stmt(sqlite, "SELECT COUNT(*) AS cnt FROM student_sheet_backpack_v54 WHERE code = ? AND is_permanent = 1").get(code);
  const submittedDevices = new Set<string>(), wrongFreq = new Map<number, number>();
  let watchedVideoStudents = 0, practicedTwinStudents = 0, scoreSum = 0, suspiciousCount = 0; const studentRoster = subRows.map((s) => {
    submittedDevices.add(String(s.device_session_id)); scoreSum += Number(s.total_score || 0);
    const watched = parseJsonSafe<number[]>(s.watched_videos_json, []), wrongs = parseJsonSafe<number[]>(s.wrong_root_indices_json, []);
    if (watched.length > 0) watchedVideoStudents++; if (Number(s.practiced_twin_count || 0) > 0) practicedTwinStudents++;
    if (Number(s.fast_submit_flag) === 1 || Number(s.shared_device_flag) === 1) suspiciousCount++;
    for (const w of wrongs) wrongFreq.set(w, (wrongFreq.get(w) ?? 0) + 1); const antiCheatWarnings: string[] = [];
    if (Number(s.fast_submit_flag) === 1) antiCheatWarnings.push(`Tích nộp quá nhanh (${s.elapsed_sec}s)`);
    if (Number(s.shared_device_flag) === 1) antiCheatWarnings.push("Trùng thiết bị nộp nhiều tên"); return {
      studentName: String(s.student_name), className: String(s.class_name), sbd8: String(s.sbd_8), examVersion4: String(s.exam_version_4),
      part1Score: Number(s.part1_score), part2Score: Number(s.part2_score), part3Score: Number(s.part3_score), essayScore: Number(s.essay_score),
      totalScore: Number(s.total_score), elapsedSec: Number(s.elapsed_sec), watchedVideoCount: watched.length, wrongCount: wrongs.length,
      practicedTwinCount: Number(s.practiced_twin_count || 0), antiCheatWarnings, submittedAtMs: Number(s.submitted_at_ms), }; });
  const submittedCount = subRows.length; const { items } = getParsedSheetEntry(sqlite, code, ctrl, sheet.items_json);
  const fullHeatmap = items.map((it, idx) => { const rIdx = it.rootQuestionIndex ?? it.index ?? idx + 1, wrongCount = wrongFreq.get(rIdx) ?? 0; return {
      rootQuestionIndex: rIdx, part: it.part ?? "I", lesson: it.lesson, promptPreview: it.promptPreview,
      wrongCount, wrongRatePercent: submittedCount > 0 ? Math.round((wrongCount / submittedCount) * 1000) / 10 : 0, };
  }).sort((a, b) => b.wrongRatePercent - a.wrongRatePercent);
  const scannedOnlyNoSubmit = scansRows.filter((sc) => !submittedDevices.has(String(sc.device_session_id))).map((sc) => ({
    studentName: String(sc.student_name || "Học sinh quét ẩn danh"), scannedAtMs: Number(sc.first_scanned_at_ms), statusLabel: "Đã quét mở QR nhưng chưa bấm nộp bài",
  })); return { ok: true as const, code: String(sheet.code), examTitle: String(sheet.exam_title),
    lockMode: ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : "SCHEDULED", isProUnlocked, funnel4Stages: {
      stage1UniqueScanned: Math.max(scansRows.length, submittedDevices.size), stage2Submitted: submittedCount,
      stage3WatchedSolutionVideo: watchedVideoStudents, stage4PracticedTwin1To1: practicedTwinStudents, savedToPermanentBackpack: Number(bpCountRow?.cnt ?? 0),
    }, averageScore: submittedCount > 0 ? Math.round((scoreSum / submittedCount) * 100) / 100 : 0, suspiciousSubmissionCount: suspiciousCount,
    wrongQuestionHeatmap: isProUnlocked ? fullHeatmap : fullHeatmap.slice(0, 3), studentRoster: isProUnlocked ? studentRoster : null,
    scannedButNotSubmitted: isProUnlocked ? scannedOnlyNoSubmit : null, upgradePlanIfLocked: isProUnlocked ? null : TEACHER_PRO_ANNUAL_PLAN_V53, }; }
const COL_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P"];
function buildWorksheetXml(rows: Array<Array<{ v: string | number; s?: number }>>, colWidths?: number[], mergeRows?: string[]): string {
  const colsXml = colWidths?.length ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const mergeXml = mergeRows?.length ? `<mergeCells count="${mergeRows.length}">${mergeRows.map((r) => `<mergeCell ref="${r}"/>`).join("")}</mergeCells>` : "";
  const rowXml = rows.map((cells, r0) => `<row r="${r0 + 1}">${cells.map((c, c0) => {
    const ref = `${COL_LETTERS[c0] ?? "Z"}${r0 + 1}`, st = typeof c.s === "number" ? ` s="${c.s}"` : "";
    return typeof c.v === "number" && Number.isFinite(c.v) ? `<c r="${ref}"${st} t="n"><v>${c.v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t>${xmlEscape(String(c.v ?? ""))}</t></is></c>`;
  }).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${colsXml}<sheetData>${rowXml}</sheetData>${mergeXml}<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
const encUtf8 = (s: string) => new TextEncoder().encode(s);
const XLSX_CT = encUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
const XLSX_RELS = encUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
const XLSX_WB = encUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="So_Diem_Lop" sheetId="1" r:id="rId1"/><sheet name="Thong_Ke_Cau_Goc" sheetId="2" r:id="rId2"/></sheets></workbook>`);
const XLSX_WB_RELS = encUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
const XLSX_STYLES = encUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"/></cellXfs></styleSheet>`);
export function exportTeacherClassroomGradebookXlsxV54(sqlite: RawSqliteV52, codeRaw: string, opts?: { teacherManageToken?: string; authorizedStaff?: boolean; requireManageAuth?: boolean }): Uint8Array | null {
  if (opts?.requireManageAuth) {
    const upCode = String(codeRaw ?? "").trim().toUpperCase();
    const ctrl = stmt(sqlite, "SELECT teacher_manage_token FROM classroom_qr_controls_v54 WHERE code = ? LIMIT 1").get(upCode);
    const tokMatch = Boolean(ctrl && opts.teacherManageToken && String(ctrl.teacher_manage_token) === String(opts.teacherManageToken));
    if (!tokMatch && !opts.authorizedStaff) return null;
  }
  const rep = getTeacherClassroomPostScanReportV54(sqlite, codeRaw, opts ? { teacherManageToken: opts.teacherManageToken, forceProPreview: Boolean(opts.authorizedStaff) } : { forceProPreview: true }); if (!rep) return null; const f = rep.funnel4Stages;
  const s1: Array<Array<{ v: string | number; s?: number }>> = [[{ v: `SỔ ĐIỂM & HẬU KIỂM PHIẾU QR — ${rep.examTitle} (${rep.code})`, s: 1 }],
    [{ v: `Đã quét: ${f.stage1UniqueScanned} | Đã nộp: ${f.stage2Submitted} | Đã xem Video giải: ${f.stage3WatchedSolutionVideo} | Đã luyện Đổi số 1-1: ${f.stage4PracticedTwin1To1} | ĐTB: ${rep.averageScore}`, s: 0 }],
    ["STT", "Họ và tên học sinh", "Lớp", "Số báo danh (8 số)", "Mã đề (4 số)", "Phần I", "Phần II (Lũy tiến)", "Phần III", "Tự luận", "Tổng điểm (/10)", "Thời gian làm (giây)", "Video chữa đã xem", "Câu Đổi số 1-1", "Cảnh báo hậu kiểm"].map((h) => ({ v: h, s: 1 })),
  ]; (rep.studentRoster ?? []).forEach((st, idx) => {
    const warn = st.antiCheatWarnings.length ? `CẢNH BÁO: ${st.antiCheatWarnings.join("; ")}` : st.watchedVideoCount > 0 ? "Đã tự xem Video chữa bài" : "Bình thường";
    const rs = st.antiCheatWarnings.length ? 2 : 0;
    s1.push([idx + 1, st.studentName, st.className, st.sbd8, st.examVersion4, st.part1Score, st.part2Score, st.part3Score, st.essayScore, st.totalScore, st.elapsedSec, `${st.watchedVideoCount}/${st.wrongCount} câu sai`, st.practicedTwinCount, warn].map((v) => ({ v, s: rs })));
  }); (rep.scannedButNotSubmitted ?? []).forEach((sc, idx) => {
    s1.push([(rep.studentRoster?.length ?? 0) + idx + 1, sc.studentName, "", "", "", "", "", "", "", "", "", "0", 0, sc.statusLabel].map((v) => ({ v, s: 3 })));
  }); const s2: Array<Array<{ v: string | number; s?: number }>> = [
    ["Câu gốc", "Phần", "Chuyên đề", "Số HS sai", "Tỷ lệ sai (%)", "Trích dẫn đề"].map((h) => ({ v: h, s: 1 })),
    ...rep.wrongQuestionHeatmap.map((h) => [{ v: `Câu gốc #${h.rootQuestionIndex}` }, { v: `Phần ${h.part}` }, { v: h.lesson }, { v: h.wrongCount }, { v: h.wrongRatePercent }, { v: h.promptPreview }]),
  ]; return zipDocx(new Map<string, Uint8Array>([["[Content_Types].xml", XLSX_CT], ["_rels/.rels", XLSX_RELS], ["xl/workbook.xml", XLSX_WB],
    ["xl/_rels/workbook.xml.rels", XLSX_WB_RELS], ["xl/styles.xml", XLSX_STYLES],
    ["xl/worksheets/sheet1.xml", encUtf8(buildWorksheetXml(s1, [6, 25, 9, 18, 13, 9, 18, 9, 9, 15, 19, 19, 15, 42], ["A1:N1", "A2:N2"]))],
    ["xl/worksheets/sheet2.xml", encUtf8(buildWorksheetXml(s2, [14, 12, 28, 12, 15, 54]))],])); }
export function getOfficialBoGddtCleanPngBytesV54(): Uint8Array | null { if (cachedBoPngBytes !== undefined) return cachedBoPngBytes;
  for (const p of [path.resolve(process.cwd(), "server/assets/bo-gddt-2025-4so-clean.png"), path.resolve(__dirname, "../assets/bo-gddt-2025-4so-clean.png")]) {
    try { if (fs.existsSync(p)) { cachedBoPngBytes = new Uint8Array(fs.readFileSync(p)); return cachedBoPngBytes; } } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  cachedBoPngBytes = null; return null; }
function getBoDataUri(): string | null { if (cachedBoDataUri !== undefined) return cachedBoDataUri; const b = getOfficialBoGddtCleanPngBytesV54();
  cachedBoDataUri = b ? `data:image/png;base64,${Buffer.from(b).toString("base64")}` : null; return cachedBoDataUri; }
const ESSAY_LINES_HTML = `<div class="b-line"></div>`.repeat(22); const SBD_BOXES_HTML = `<span class="b-dbox"></span>`.repeat(8);
export function renderMinistry2026TwoSidedSheetHtmlV54(opts: { code: string; examTitle?: string; schoolName?: string; subjectLabel?: string;
  examVersion4?: string; colorScheme?: "ministry_red" | "mono"; inlineAsset?: boolean; origin?: string; }): string {
  const origin = (opts.origin || "https://hocgihocdi.online").replace(/\/+$/, "");
  const code = String(opts.code || "QR2026").trim().toUpperCase(); const isMono = opts.colorScheme === "mono";
  const prefill = opts.examVersion4 ? String(opts.examVersion4).replace(/\D/g, "").padStart(4, "0").slice(0, 4) : "";
  const cacheKey = `${origin}|${code}|${prefill}|${isMono ? 1 : 0}|${opts.inlineAsset ? 1 : 0}`; const hit = sheetHtmlLru.get(cacheKey); if (hit) return hit;
  let qrSvg = qrSvgLru.get(`${origin}|${code}`); if (!qrSvg) { qrSvg = renderQrCodeSvg(`${origin}/s/${encodeURIComponent(code)}`, 180, 2);
    if (qrSvgLru.size > 512) qrSvgLru.clear(); qrSvgLru.set(`${origin}|${code}`, qrSvg); }
  const vbMatch = /viewBox="([^"]+)"/.exec(qrSvg); const innerMatch = /<svg[^>]*>([\s\S]*?)<\/svg>/.exec(qrSvg); const hasSym = Boolean(vbMatch && innerMatch);
  const symDef = hasSym ? `<svg style="display:none"><symbol id="hghd-qr" viewBox="${vbMatch![1]}">${innerMatch![1]}</symbol></svg>` : "";
  const qrUse = hasSym ? `<svg viewBox="${vbMatch![1]}" xmlns="http://www.w3.org/2000/svg"><use href="#hghd-qr"/></svg>` : qrSvg;
  const imgSrc = opts.inlineAsset ? (getBoDataUri() ?? "/api/v54/assets/bo-gddt-2025-4so-clean.png") : "/api/v54/assets/bo-gddt-2025-4so-clean.png";
  const madeBoxes = [0, 1, 2, 3].map((i) => `<span class="b-dbox">${xmlEscape(prefill[i] ?? "")}</span>`).join("");
  const eCode = xmlEscape(code), btnAccent = isMono ? "#111827" : "#c81e3a";
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu Trả Lời 2 Mặt Chuẩn Bộ GD&ĐT — ${eCode}</title><style>
@page{size:A4 portrait;margin:0}*{box-sizing:border-box;margin:0;padding:0}html,body{background:#e2e8f0;color:#111;font-family:'Times New Roman','Liberation Serif',serif}
@media print{html,body{background:#fff}.no-print{display:none!important}.bo-page{box-shadow:none!important;margin:0!important}}
.toolbar{position:sticky;top:0;z-index:50;background:#0f172a;color:#fff;padding:10px 18px;display:flex;justify-content:space-between;align-items:center;font-family:Arial,sans-serif;font-size:13px}
.print-btn{background:${btnAccent};color:#fff;border:none;border-radius:8px;padding:8px 16px;font-weight:800;font-size:13px;cursor:pointer}
.bo-page{position:relative;width:210mm;height:297mm;max-height:297mm;margin:8mm auto;background:#fff;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,.16);page-break-after:always;break-after:page}
.bo-page:last-of-type{page-break-after:auto;break-after:auto}.bo-orig-img{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block}
.proctor-qr-slot{position:absolute;left:5.37%;top:17.48%;width:20.02%;height:11.42%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:1.1mm 1.2mm .9mm;text-align:center}
.proctor-qr-title{font-size:8.3pt;font-weight:700;color:#111;line-height:1.15;white-space:nowrap}.proctor-qr-svg{width:22.5mm;height:22.5mm;display:flex;align-items:center;justify-content:center}
.proctor-qr-svg svg,.back-qr-svg svg{width:100%;height:100%;display:block}.proctor-qr-sub{font-size:7.4pt;color:#1f2937;line-height:1.1;white-space:nowrap}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.fid{position:absolute;width:5.68mm;height:5.51mm;background:#000}.fid.tl{left:4.06mm;top:5.36mm}.fid.tr{right:4.78mm;top:5.36mm}.fid.bl{left:4.06mm;bottom:4.74mm}.fid.br{right:4.78mm;bottom:4.74mm}
.back-inner{position:absolute;left:11mm;right:11mm;top:12.5mm;bottom:14.5mm;display:flex;flex-direction:column}.back-title{text-align:center;font-size:15.5pt;font-weight:700;margin-bottom:3.5mm;color:#111}
.back-top-row{display:grid;grid-template-columns:42.6mm 1fr;gap:2.5mm;height:31mm}.back-score-box{border:.85pt solid #444;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:6.5mm 1fr}
.back-score-hdr{border-bottom:.75pt solid #444;font-size:8.8pt;display:flex;align-items:center;justify-content:center}.back-score-hdr:first-child,.back-score-val:first-of-type{border-right:.75pt solid #444}
.back-info-qr{border:.85pt solid #444;display:grid;grid-template-columns:1fr 37mm}.back-fields{padding:2mm 3mm;font-size:9.4pt;line-height:1.72;display:flex;flex-direction:column;justify-content:space-between}
.b-box-row{display:flex;align-items:center;gap:3.5mm;white-space:nowrap}.b-grp{display:inline-flex;vertical-align:middle;margin-left:1.2mm}
.b-dbox{width:4.3mm;height:5.2mm;border:.75pt solid #333;margin-right:-.75pt;display:inline-flex;align-items:center;justify-content:center;font-size:8.5pt;font-weight:700}
.back-qr-col{border-left:.75pt solid #444;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:1.4mm 1.5mm;text-align:center}.back-qr-svg{width:19.5mm;height:19.5mm}
.back-arena{position:relative;flex:1;border:.85pt solid #444;margin-top:4mm;padding:5.5mm 6.5mm 4mm;overflow:hidden}
.in-fid{position:absolute;width:3mm;height:3mm;background:#000}.in-fid.tl{left:2mm;top:2mm}.in-fid.tr{right:2mm;top:2mm}.in-fid.bl{left:2mm;bottom:2mm}.in-fid.br{right:2mm;bottom:2mm}
.b-line{height:9.2mm;border-bottom:.6pt dotted #666}</style></head><body>${symDef}
<div class="toolbar no-print"><div><b>Phiếu Trả Lời 2 Mặt Chuẩn Bộ GD&amp;ĐT (${eCode})</b> — Mặt trước: Trắc nghiệm gốc Bộ GD&amp;ĐT • Mặt sau: Tự luận</div><button class="print-btn" onclick="window.print()">🖨️ In 2 Mặt Khít 1 Tờ A4 / Lưu PDF</button></div>
<section class="bo-page" aria-label="PHIẾU TRẢ LỜI TRẮC NGHIỆM"><img class="bo-orig-img" src="${imgSrc}" alt="PHIẾU TRẢ LỜI TRẮC NGHIỆM" /><div class="proctor-qr-slot"><div class="proctor-qr-title">Mã QR nộp bài &amp; xem đáp án</div><div class="proctor-qr-svg">${qrUse}</div><div class="proctor-qr-sub">Quét nộp Web • ${eCode}</div></div>
<div class="sr-only">PHIẾU TRẢ LỜI TRẮC NGHIỆM Chuẩn Công văn 1257/BGDĐT-QLCL — 7. Số báo danh (8 số) — 8. Mã đề thi — PHẦN I. Thí sinh trả lời từ câu 1 đến câu 40 — PHẦN II. Thí sinh trả lời từ câu 1 đến câu 8 — PHẦN III. Thí sinh trả lời từ câu 1 đến câu 6</div></section>
<section class="bo-page" aria-label="PHẦN LÀM BÀI TỰ LUẬN (MẶT SAU PHIẾU TRẢ LỜI)"><div class="fid tl"></div><div class="fid tr"></div><div class="fid bl"></div><div class="fid br"></div><div class="back-inner"><div class="back-title">PHẦN LÀM BÀI TỰ LUẬN <span class="sr-only">(MẶT SAU PHIẾU TRẢ LỜI)</span></div>
<div class="back-top-row"><div class="back-score-box"><div class="back-score-hdr">Điểm Tự luận</div><div class="back-score-hdr">Tổng điểm</div><div class="back-score-val"></div><div class="back-score-val"></div></div>
<div class="back-info-qr"><div class="back-fields"><div>Họ và tên thí sinh: ......................................................... &nbsp; Lớp: ..................</div><div>Môn / Bài thi: ............................................................ &nbsp; Ngày thi: ...../...../20....</div><div class="b-box-row"><span>Số báo danh:<span class="b-grp">${SBD_BOXES_HTML}</span></span><span>Mã đề thi:<span class="b-grp">${madeBoxes}</span></span></div><div>Lời phê của giáo viên: ..............................................................................</div></div>
<div class="back-qr-col"><div style="font-size:7.4pt;font-weight:700">Mã QR nộp &amp; xem điểm</div><div class="back-qr-svg">${qrUse}</div><div style="font-size:7pt;color:#333">Mặt 2 • ${eCode}</div></div></div></div>
<div class="back-arena"><div class="in-fid tl"></div><div class="in-fid tr"></div><div class="in-fid bl"></div><div class="in-fid br"></div><div style="font-size:10pt;margin-bottom:1.5mm;padding-left:2mm"><b>BÀI LÀM</b> <i>(Thí sinh trình bày lời giải tự luận rõ ràng trong khung dưới đây)</i></div>${ESSAY_LINES_HTML}</div></div></section></body></html>`;
  if (sheetHtmlLru.size > 256) sheetHtmlLru.clear(); sheetHtmlLru.set(cacheKey, html); return html; }
function fastPlainTokens(raw: string): string[] { const parts = raw.replace(/\\[a-zA-Z]+/g, " ").toLowerCase().split(/[^a-z0-9à-ỹ]+/);
  const seen = new Set<string>(), out: string[] = []; for (let i = 0; i < parts.length; i++) { const w = parts[i]!;
    if (w.length >= 2 && !seen.has(w)) { seen.add(w); out.push(w); } }
  return out; }
export function computeMathQuestionFingerprintV54(rawPrompt: string): string {
  const canonical = String(rawPrompt ?? "").slice(0, 600).replace(/\\(?:displaystyle|textstyle|left|right)\b/g, " ")
    .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").replace(/[^a-z0-9+\-*/=<>^() ]/g, "").trim();
  return createHash("sha256").update(canonical).digest("hex").slice(0, 24); }
function getOrBuildBankInvertedIndex(sqlite: RawSqliteV52): BankInvertedIndexV54 | null { if (!tableExists(sqlite, "bank_questions")) return null;
  const ctx = getCtx(sqlite); let maxId = 0;
  try { maxId = Number(stmt(sqlite, "SELECT id AS m FROM bank_questions ORDER BY id DESC LIMIT 1").get()?.m || 0); } catch { return null; }
  if (ctx.bankIndex && ctx.bankIndex.maxId === maxId) return ctx.bankIndex; const videoSet = new Set<number>(); if (tableExists(sqlite, "solution_videos")) {
    try { for (const s of sqlite.prepare("SELECT DISTINCT bank_question_id FROM solution_videos").all() as any[]) videoSet.add(Number(s.bank_question_id)); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  }
  const rows = sqlite.prepare("SELECT id, lesson, prompt_tex FROM bank_questions ORDER BY id DESC LIMIT 50000").all() as any[];
  const docs: IndexedBankDocV54[] = [], postings = new Map<string, number[]>(), fingerprints = new Set<string>(); for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!, pTex = String(r.prompt_tex ?? ""); fingerprints.add(computeMathQuestionFingerprintV54(pTex)); const toks = fastPlainTokens(pTex);
    if (!toks.length) continue; const qid = Number(r.id), lesson = String(r.lesson ?? "Chuyên đề Toán"), docIdx = docs.length;
    docs.push({ id: qid, lesson, promptPreview: stripTexToPlainVietnameseV52(pTex, 160), seoPath: `/cau-hoi/${buildPublicQuestionSeoSlugV52(qid, lesson, pTex)}`, hasVideo1080p: videoSet.has(qid), tokenCount: toks.length });
    for (let t = 0; t < toks.length; t++) { const tok = toks[t]!; let list = postings.get(tok); if (!list) { list = []; postings.set(tok, list); }
      list.push(docIdx); } }
  ctx.bankIndex = { maxId, docs, postings, fingerprints, stampBuf: new Uint32Array(Math.max(1, docs.length)), interBuf: new Uint16Array(Math.max(1, docs.length)), querySeq: 1 };
  return ctx.bankIndex; }
function getVaultFingerprintsSet(sqlite: RawSqliteV52): Set<string> { const ctx = getCtx(sqlite); if (ctx.vaultFps) return ctx.vaultFps;
  const set = new Set<string>();
  try { for (const r of stmt(sqlite, "SELECT fingerprint FROM teacher_embargo_fingerprints_v54").all() as any[]) set.add(String(r.fingerprint)); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  ctx.vaultFps = set; return set; }
export function contributeTeacherExamToEmbargoVaultV54(sqlite: RawSqliteV52, input: {
    ownerTeacherId: string; vaultMode: TeacherVaultModeV54; subjectCode?: string; gradeLabel?: string; examTitle: string; embargoUntilIso?: string;
    questions: Array<{ promptTex: string; answerText: string; part?: string }>; },) { getCtx(sqlite);
  const nowMs = Date.now(), vaultCode = makeToken("VLT_", 6), ownerTeacherId = String(input.ownerTeacherId || "teacher_default").trim().slice(0, 80);
  const vaultMode = input.vaultMode, d = new Date(nowMs), nextJulyYear = d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear();
  const embargoUntilIso = vaultMode === "PRIVATE_VAULT" ? "9999-12-31" : String(input.embargoUntilIso || `${nextJulyYear}-07-01`).slice(0, 10);
  const bankIdx = getOrBuildBankInvertedIndex(sqlite), vaultFps = getVaultFingerprintsSet(sqlite);
  const validQuestions = (input.questions ?? []).filter((q) => String(q.promptTex ?? "").trim().length >= 12 && String(q.answerText ?? "").trim().length >= 1);
  let uniqueNewCount = 0, duplicateSkippedCount = 0; sqlite.exec("BEGIN IMMEDIATE"); try { if (vaultMode === "EMBARGO_NEXT_SEASON") {
      const insFp = stmt(sqlite, "INSERT OR IGNORE INTO teacher_embargo_fingerprints_v54 (fingerprint, vault_code, embargo_until_iso, prompt_preview, answer_text, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)");
      for (const q of validQuestions) { const fp = computeMathQuestionFingerprintV54(q.promptTex);
        if (bankIdx?.fingerprints.has(fp) || vaultFps.has(fp)) duplicateSkippedCount++;
        else { uniqueNewCount++; vaultFps.add(fp); insFp.run(fp, vaultCode, embargoUntilIso, String(q.promptTex).slice(0, 200), String(q.answerText).trim().slice(0, 64), nowMs); }
      } }
    const rewardedCredits = vaultMode === "EMBARGO_NEXT_SEASON" && uniqueNewCount >= 5 ? 2 : 0;
    stmt(sqlite, "INSERT INTO teacher_embargo_vault_v54 (vault_code, owner_teacher_id, vault_mode, subject_code, grade_label, exam_title, embargo_until_iso, total_submitted_count, unique_new_count, duplicate_skipped_count, rewarded_credits, questions_json, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(vaultCode, ownerTeacherId, vaultMode, String(input.subjectCode || "TOAN").toUpperCase(), String(input.gradeLabel || "Lớp 12"), String(input.examTitle || "Đề đóng góp của Giáo viên").slice(0, 180), embargoUntilIso, validQuestions.length, uniqueNewCount, duplicateSkippedCount, rewardedCredits, JSON.stringify(validQuestions), nowMs);
    sqlite.exec("COMMIT"); return { ok: true as const, vaultCode, vaultMode, embargoUntilIso, neverSharedToPublicBank: vaultMode === "PRIVATE_VAULT",
      totalValidQuestions: validQuestions.length, uniqueNewCount, duplicateSkippedCount, rewardedFreeShuffleCredits: rewardedCredits, };
  } catch (e) { try { sqlite.exec("ROLLBACK"); } catch (_errV605) { recordHandledCatchV605(_errV605); } throw e; } }
export function inquireStudentQuestionAndDistillRadarV54(sqlite: RawSqliteV52,
  input: { promptText: string; gradeLabel?: string; subjectCode?: string; deviceSessionId?: string },) { getCtx(sqlite);
  const nowMs = Date.now(), promptText = String(input.promptText ?? "").trim();
  if (promptText.length < 10) return { ok: false as const, status: 400, error: "Em hãy dán hoặc nhập nội dung câu Toán dài tối thiểu 10 ký tự." };
  const qTokens = fastPlainTokens(promptText), bankIdx = getOrBuildBankInvertedIndex(sqlite);
  const top3Similar: Array<{ questionId: number; lesson: string; promptPreview: string; similarity: number; seoPath: string; hasVideo1080p: boolean }> = [];
  if (bankIdx && qTokens.length > 0 && bankIdx.docs.length > 0) { const seq = ++bankIdx.querySeq, touched: number[] = [];
    for (let i = 0; i < qTokens.length; i++) { const list = bankIdx.postings.get(qTokens[i]!); if (!list) continue; for (let j = 0; j < list.length; j++) {
        const dIdx = list[j]!; if (bankIdx.stampBuf[dIdx] !== seq) { bankIdx.stampBuf[dIdx] = seq; bankIdx.interBuf[dIdx] = 1; touched.push(dIdx); }
        else bankIdx.interBuf[dIdx]! += 1; } }
    let b0 = -1, b1 = -1, b2 = -1, s0 = 0.05, s1 = 0.05, s2 = 0.05; const qLen = qTokens.length; for (let i = 0; i < touched.length; i++) {
      const dIdx = touched[i]!, inter = bankIdx.interBuf[dIdx]!, sim = inter / (qLen + bankIdx.docs[dIdx]!.tokenCount - inter);
      if (sim > s0) { b2 = b1; s2 = s1; b1 = b0; s1 = s0; b0 = dIdx; s0 = sim; } else if (sim > s1) { b2 = b1; s2 = s1; b1 = dIdx; s1 = sim; }
      else if (sim > s2) { b2 = dIdx; s2 = sim; } }
    for (const [idx, sc] of [[b0, s0], [b1, s1], [b2, s2]] as const) { if (idx >= 0) { const d = bankIdx.docs[idx]!;
        top3Similar.push({ questionId: d.id, lesson: d.lesson, promptPreview: d.promptPreview, similarity: Math.round(sc * 1000) / 1000, seoPath: d.seoPath, hasVideo1080p: d.hasVideo1080p });
      } } }
  const bestSimilarity = top3Similar[0]?.similarity ?? 0; let queuedToNewQuestionRadar = false, demandCount = 0; if (bestSimilarity < 0.65) {
    queuedToNewQuestionRadar = true;
    const fp = computeMathQuestionFingerprintV54(promptText), dev = String(input.deviceSessionId || "anon").trim().slice(0, 64);
    const existing = stmt(sqlite, "SELECT demand_count, distinct_devices_json FROM student_question_demand_radar_v54 WHERE fingerprint = ? LIMIT 1").get(fp);
    if (!existing) { demandCount = 1;
      stmt(sqlite, "INSERT INTO student_question_demand_radar_v54 (fingerprint, subject_code, grade_label, sample_prompt, best_similarity, demand_count, distinct_devices_json, status, first_asked_at_ms, last_asked_at_ms) VALUES (?, ?, ?, ?, ?, 1, ?, 'PENDING_CURATION', ?, ?)")
        .run(fp, String(input.subjectCode || "TOAN").toUpperCase(), String(input.gradeLabel || "Lớp 12"), promptText.slice(0, 600), bestSimilarity, JSON.stringify([dev]), nowMs, nowMs);
    } else { const devs = parseJsonSafe<string[]>(existing.distinct_devices_json, []); if (!devs.includes(dev)) devs.push(dev);
      demandCount = Math.max(Number(existing.demand_count || 1) + 1, devs.length);
      const nextStatus = devs.length >= 10 || demandCount >= 15 ? "HOT_PRIORITY_BATCH" : "PENDING_CURATION";
      stmt(sqlite, "UPDATE student_question_demand_radar_v54 SET demand_count = ?, distinct_devices_json = ?, status = ?, last_asked_at_ms = ? WHERE fingerprint = ?")
        .run(demandCount, JSON.stringify(devs.slice(0, 200)), nextStatus, nowMs, fp); } }
  return { ok: true as const, bestSimilarity, top3SimilarQuestions: top3Similar, queuedToNewQuestionRadar, demandCount }; }
