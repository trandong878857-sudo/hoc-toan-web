import {
  getCourseAdaptiveDashboardV5,
  recordTopicLearningEscalationV5,
} from "./courseDiagnosticV5Service";
import {
  ensureClassroomV4SchemaAndSeed,
  getCourseV4StudyPayload,
  reconcileAndCollectEnrolledCourseIdsV432,
  resolveEffectiveStudyCourseIdV4,
} from "./classroomV4Service";
/**
 * lessonStudyPlayerService.ts
 * Phòng học 4 bước (Lesson Study Player) — Backend Service cho hoc-toan-web
 *   Bước 1: Video bài giảng 16:9 phân cảnh (sceneTimeline) + Phiếu tóm tắt công thức 1 trang PDF A4
 *   Bước 2: Chốt nhanh lý thuyết (Quick Check 2–3 câu cốt lõi từ formula_cards / câu nhận biết)
 *   Bước 3: Khay bài tập SGK chấm tự động 4 dạng (MC, Đúng/Sai 4 ý, Trả lời ngắn, Tự luận chốt bước)
 *           kèm Gợi ý 1 dòng, Bắt bệnh phương án nhiễu, Máy tính Casio 580/880, Video chữa câu & Đổi số 1–1
 *   Bước 4: Tổng kết Độ vững (Mastery >= 70% tích xanh Qua bài) & Điều hướng bài kế tiếp / Ngăn 2 tầng SGK-SBT
 *
 * Quy chuẩn bắt buộc:
 *   - Không dùng ký hiệu tổng Sigma (\sum, ∑, Σ) trong bất kỳ chuỗi công thức tự sinh nào.
 *   - Không xuất hiện nhãn "xoay ngang".
 *   - Mọi thao tác SQLite tự động kiểm tra PRAGMA table_info(...) idempotent, không phá schema hiện hữu.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  signSolutionVideoStreamUrl,
  signDriveMp4StreamUrlV51,
} from "./commercialShowroomService";
import {
  buildConceptualTheoryQuickCheckV51,
  createOrLoadVerifiedSynthesizedTwinRowV51,
  deduplicatePartVideoTitleV51,
  ensureV51ExperienceSchema,
  isLeakedSchoolSemesterVideoTitleV51,
  isSynthesizedTwinIdV51,
  loadRoomItemBindingsForLessonV51,
  loadSynthesizedTwinByIdV51,
  resolveTierDisplayMetaV51,
} from "./v51ExperienceRemediation";
import { scoreTrueFalseMoet } from "./policy/moetScoring";

export interface SqliteStatementLike {
  get: (...params: any[]) => any;
  all: (...params: any[]) => any[];
  run: (...params: any[]) => any;
}

export interface SqliteDbLike {
  exec: (sql: string) => any;
  prepare: (sql: string) => SqliteStatementLike;
}

export type LessonTier = "sgk" | "sbt";

export interface SceneTimelineItem {
  scene: number;
  label: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface QuickCheckCardDto {
  id: string;
  source: "formula_card" | "lesson_quiz" | "bank_level1" | "concept_theory_v51" | "v4_blueprint";
  promptTex: string;
  options: string[];
  formulaTex?: string;
  tipTex?: string;
}

export interface ExerciseAttemptRecord {
  questionId: number;
  status: "unattempted" | "correct" | "wrong" | "peeked" | "twin_verified";
  credit: number; // 0..1
  attemptsCount: number;
  usedHint: boolean;
  peekedSolutionBeforeCorrect: boolean;
  twinCompleted: boolean;
  twinQuestionId?: number;
  lastAnswer?: any;
  lastDiagnosis?: string;
  updatedAt: number;
}

const BANNED_SIGMA_RE = /\\sum\b|∑|Σ/g;

export function scrubBannedMathTokens(tex: string | null | undefined): string {
  if (!tex) return "";
  return String(tex)
    .replace(BANNED_SIGMA_RE, "")
    .replace(/xoay\s+ngang/gi, "")
    .trim();
}

/**
 * Chuẩn hóa đáp án Trả lời ngắn (short_answer) bảo toàn dấu phẩy/chấm thập phân tiếng Việt:
 *   "0,125" -> num 0.125
 *   "-0,375" -> num -0.375
 *   "-,25" -> num -0.25
 *   ",5" -> num 0.5
 *   "-3/8" -> num -0.375
 */
export function normalizeShortMathAnswer(raw: string | number | null | undefined): {
  normalizedText: string;
  numericValue: number | null;
} {
  if (raw === null || raw === undefined) {
    return { normalizedText: "", numericValue: null };
  }
  let s = String(raw).trim();
  // Strip wrapping $...$ and common trailing punctuation/units
  s = s.replace(/^\$+|\$+$/g, "").trim();
  s = s.replace(/\\text\{[^}]*\}/g, "").trim();
  s = s.replace(/[−–—]/g, "-"); // Unicode minus to ASCII '-'
  s = s.replace(/\s+/g, "");
  s = s.replace(/\{,\}/g, "."); // LaTeX {,} decimal separator -> '.'

  // Convert Vietnamese comma decimal when there is a single comma (or leading -,25 / ,25)
  if (/^[+-]?\d*,\d+$/.test(s)) {
    s = s.replace(",", ".");
  }
  // Fix leading "-.25" / "+.25" / ".25"
  s = s.replace(/^([+-]?)\.(\d+)$/, "$10.$2");
  // Strip trailing dot like "1403."
  s = s.replace(/^([+-]?\d+)\.$/, "$1");

  if (/^[+-]?\d+(?:\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (Number.isFinite(num)) {
      return { normalizedText: String(num), numericValue: num };
    }
  }

  // Simple fraction a/b
  const fracMatch = /^([+-]?\d+)\/([+-]?\d+)$/.exec(s);
  if (fracMatch) {
    const numA = Number(fracMatch[1]);
    const numB = Number(fracMatch[2]);
    if (Number.isFinite(numA) && Number.isFinite(numB) && numB !== 0) {
      const val = numA / numB;
      return { normalizedText: `${numA}/${numB}`, numericValue: val };
    }
  }

  return { normalizedText: s.toLowerCase(), numericValue: null };
}

export function isShortAnswerMatch(
  studentInput: string | number | null | undefined,
  expectedAnswerTex: string | null | undefined,
  tolerance = 1e-3
): boolean {
  const stu = normalizeShortMathAnswer(studentInput);
  const exp = normalizeShortMathAnswer(expectedAnswerTex);
  if (!stu.normalizedText || !exp.normalizedText) return false;
  if (stu.numericValue !== null && exp.numericValue !== null) {
    return Math.abs(stu.numericValue - exp.numericValue) <= tolerance;
  }
  return stu.normalizedText === exp.normalizedText;
}

/**
 * Đọc đáp án chuẩn Đúng/Sai 4 mệnh đề (a, b, c, d):
 * Hỗ trợ: "ĐSĐS", "DSDS", "TFTF", '["Đ","S","Đ","S"]', '[true,false,true,false]', "a) Đ; b) S; c) Đ; d) S"
 */
export function parseTrueFalseKey(answerTex: string | null | undefined, count = 4): boolean[] {
  const raw = String(answerTex ?? "").trim();
  if (!raw) return Array.from({ length: count }, () => false);

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(0, count).map((v) => {
        if (typeof v === "boolean") return v;
        const sv = String(v).trim().toUpperCase();
        return sv === "Đ" || sv === "D" || sv === "T" || sv === "TRUE" || sv === "1" || sv === "ĐÚNG";
      });
    }
  } catch {
    // plain string format
  }

  // Compact 4-char pattern like ĐSĐS / DSDS / TFTF
  const compact = raw.replace(/\s+/g, "").toUpperCase();
  if (/^[ĐDSTF]{2,6}$/.test(compact)) {
    return Array.from(compact)
      .slice(0, count)
      .map((ch) => ch === "Đ" || ch === "D" || ch === "T");
  }

  // Tokenized pattern like "a) Đúng, b) Sai, c) Đ, d) S"
  const tokens: boolean[] = [];
  const re = /(?:^|[\s,;:\)\.\-])(ĐÚNG|SAI|TRUE|FALSE|Đ|D|S|T|F)(?=$|[\s,;:\.\-])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null && tokens.length < count) {
    const tok = (m[1] ?? "").toUpperCase();
    tokens.push(tok === "ĐÚNG" || tok === "TRUE" || tok === "Đ" || tok === "D" || tok === "T");
  }
  if (tokens.length === count) return tokens;

  // Fallback character scan
  const chars = Array.from(compact).filter((c) => "ĐDSTF".includes(c));
  if (chars.length >= count) {
    return chars.slice(0, count).map((c) => c === "Đ" || c === "D" || c === "T");
  }
  return Array.from({ length: count }, (_, idx) => tokens[idx] ?? false);
}

export function parseMultipleChoiceIndex(answerTex: string | number | null | undefined): number {
  if (typeof answerTex === "number" && answerTex >= 0 && answerTex <= 5) return answerTex;
  const raw = String(answerTex ?? "").trim().toUpperCase();
  if (/^[0-5]$/.test(raw)) return Number(raw);
  const m = /([A-F])/.exec(raw);
  if (m && m[1]) return m[1].charCodeAt(0) - 65;
  return 0;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function stripLeadingChoicePrefix(text: string, isTrueFalse = false): string {
  let s = String(text ?? "").trim();
  const re = isTrueFalse
    ? /^(?:\*\*)?\s*[a-fA-F]\s*[\.\):]\s*(?:\*\*)?\s*/
    : /^(?:\*\*)?\s*[A-F]\s*[\.\):]\s*(?:\*\*)?\s*/;
  for (let i = 0; i < 2; i++) {
    if (re.test(s)) s = s.replace(re, "").trim();
  }
  return scrubBannedMathTokens(s);
}

/**
 * Trích xuất Gợi ý mở hướng 1 dòng (không lộ đáp án cuối) từ adaptive meta hoặc dòng phương pháp đầu tiên.
 */
export function extractProgressiveHint(
  explicitHintTex: string | null | undefined,
  adaptiveFormulaTex: string | null | undefined,
  distractorReasonsJson: string | null | undefined,
  explanationTex: string | null | undefined
): string {
  if (explicitHintTex && explicitHintTex.trim()) {
    return scrubBannedMathTokens(explicitHintTex);
  }
  if (adaptiveFormulaTex && adaptiveFormulaTex.trim()) {
    return `Áp dụng công thức trọng tâm: ${scrubBannedMathTokens(adaptiveFormulaTex)}`;
  }
  const reasons = safeJsonParse<Array<Record<string, any>>>(distractorReasonsJson, []);
  for (const r of reasons) {
    if (r && typeof r.hint === "string" && r.hint.trim().length > 8) {
      // Mask direct "Chọn A/B/C/D" if present
      const cleaned = r.hint.replace(/(?:vậy\s+)?chọn\s+(?:đáp\s+án\s+)?[A-D]\.?/gi, "").trim();
      if (cleaned.length > 8) return scrubBannedMathTokens(cleaned);
    }
  }
  if (explanationTex && explanationTex.trim()) {
    const lines = explanationTex
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 10 && !/chọn\s+[A-D]|đáp\s*(?:án|số)\s*[:=]/i.test(l) && !l.startsWith("\\begin{"));
    if (lines.length > 0 && lines[0]) {
      const first = lines[0]
        .replace(/\\textbf\{Chọn[^}]*\}/gi, "")
        .replace(/(?:Vậy|Suy ra)\s+chọn\s+[A-D].*$/i, "")
        .trim();
      if (first.length > 10) {
        return scrubBannedMathTokens(first.length > 220 ? `${first.slice(0, 217)}…` : first);
      }
    }
  }
  return "Xác định giả thiết cốt lõi, đối chiếu công thức trong Phiếu tóm tắt 1 trang ở Bước 1 và kiểm tra điều kiện xác định trước khi biến đổi.";
}

function normalizeViTitle(s: string | null | undefined): string {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFC")
    .replace(/^(?:bài\s*\d+\s*[\.:\-–]\s*)/i, "")
    .replace(/[—–\-:.,!?()\[\]"'“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLessonNumber(title: string | null | undefined): number | null {
  const m = /bài\s+(\d+)/i.exec(String(title ?? ""));
  return m ? Number(m[1]) : null;
}

function tableExists(db: SqliteDbLike, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
    .get(tableName);
  return Boolean(row);
}

function getTableColumns(db: SqliteDbLike, tableName: string): Set<string> {
  if (!tableExists(db, tableName)) return new Set();
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return new Set(rows.map((r: any) => String(r.name)));
}

let schemaInitializedForDb = new WeakSet<object>();

export function ensureLessonStudyPlayerSchema(db: SqliteDbLike, manifestPathHint?: string): void {
  if (schemaInitializedForDb.has(db as unknown as object)) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS lesson_study_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bank_lesson_id INTEGER,
      lesson_code TEXT UNIQUE NOT NULL,
      knowledge_node_code TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL DEFAULT '',
      grade_label TEXT NOT NULL DEFAULT '',
      grade_number INTEGER NOT NULL DEFAULT 12,
      chapter_number INTEGER,
      chapter_title TEXT NOT NULL DEFAULT '',
      lesson_title TEXT NOT NULL DEFAULT '',
      display_title TEXT NOT NULL DEFAULT '',
      sgk_pages TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'core',
      is_elective_chuyen_de INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      video_url TEXT NOT NULL DEFAULT '',
      video_drive_url TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      scene_timeline_json TEXT NOT NULL DEFAULT '[]',
      pdf_file_name TEXT NOT NULL DEFAULT '',
      pdf_local_url TEXT NOT NULL DEFAULT '',
      pdf_drive_url TEXT NOT NULL DEFAULT '',
      key_formulas_json TEXT NOT NULL DEFAULT '[]',
      casio_skill_codes_json TEXT NOT NULL DEFAULT '[]',
      prerequisite_codes_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_lesson_study_assets_bank_lesson
      ON lesson_study_assets(bank_lesson_id);
    CREATE INDEX IF NOT EXISTS idx_lesson_study_assets_grade_title
      ON lesson_study_assets(grade_label, lesson_title);

    CREATE TABLE IF NOT EXISTS student_lesson_step_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_key TEXT NOT NULL,
      course_id INTEGER NOT NULL DEFAULT 0,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      bank_lesson_id INTEGER NOT NULL DEFAULT 0,
      tier TEXT NOT NULL DEFAULT 'sgk',
      last_video_sec REAL NOT NULL DEFAULT 0,
      max_video_pct INTEGER NOT NULL DEFAULT 0,
      video_completed INTEGER NOT NULL DEFAULT 0,
      pdf_opened INTEGER NOT NULL DEFAULT 0,
      quick_check_score INTEGER NOT NULL DEFAULT 0,
      quick_check_total INTEGER NOT NULL DEFAULT 0,
      quick_check_passed INTEGER NOT NULL DEFAULT 0,
      quick_check_answers_json TEXT NOT NULL DEFAULT '{}',
      exercise_attempts_json TEXT NOT NULL DEFAULT '{}',
      exercises_solved_count INTEGER NOT NULL DEFAULT 0,
      exercises_total_count INTEGER NOT NULL DEFAULT 0,
      twin_solved_count INTEGER NOT NULL DEFAULT 0,
      mastery_pct INTEGER NOT NULL DEFAULT 0,
      lesson_completed INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      UNIQUE(student_key, course_id, lesson_id, tier)
    );

    CREATE INDEX IF NOT EXISTS idx_student_lesson_step_lookup
      ON student_lesson_step_progress(student_key, course_id, tier);
  `);

  // Auto-bootstrap 130 KNTT lessons from bundled manifest if table is empty
  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM lesson_study_assets").get();
  const existingCount = Number(countRow?.cnt ?? 0);
  if (existingCount === 0) {
    const candidates = [
      manifestPathHint,
      path.resolve(process.cwd(), "data/kntt_130_lesson_study_manifest.json"),
      path.resolve(process.cwd(), "../data/kntt_130_lesson_study_manifest.json"),
      "/srv/hoc-toan/data/kntt_130_lesson_study_manifest.json",
    ].filter((p): p is string => Boolean(p));

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        try {
          seedManifestIntoLessonStudyAssets(db, candidate);
        } catch {
          // Non-fatal on boot; sync script can also populate explicitly
        }
        break;
      }
    }
  }

  schemaInitializedForDb.add(db as unknown as object);
}

export function seedManifestIntoLessonStudyAssets(db: SqliteDbLike, manifestFilePath: string): number {
  const raw = fs.readFileSync(manifestFilePath, "utf-8");
  const parsed = JSON.parse(raw);
  const lessons: any[] = Array.isArray(parsed?.lessons) ? parsed.lessons : [];
  if (lessons.length === 0) return 0;

  const hasBankLessons = tableExists(db, "bank_lessons");
  const bankRows = hasBankLessons
    ? db.prepare("SELECT id, grade, chapter, title FROM bank_lessons").all()
    : [];

  const now = Date.now();
  const upsert = db.prepare(`
    INSERT INTO lesson_study_assets (
      bank_lesson_id, lesson_code, knowledge_node_code, slug,
      grade_label, grade_number, chapter_number, chapter_title,
      lesson_title, display_title, sgk_pages, category,
      is_elective_chuyen_de, summary, video_url, video_drive_url,
      duration_sec, scene_timeline_json, pdf_file_name, pdf_local_url,
      pdf_drive_url, key_formulas_json, casio_skill_codes_json,
      prerequisite_codes_json, updated_at
    ) VALUES (
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?
    )
    ON CONFLICT(lesson_code) DO UPDATE SET
      bank_lesson_id = COALESCE(excluded.bank_lesson_id, lesson_study_assets.bank_lesson_id),
      knowledge_node_code = excluded.knowledge_node_code,
      slug = excluded.slug,
      grade_label = excluded.grade_label,
      grade_number = excluded.grade_number,
      chapter_number = excluded.chapter_number,
      chapter_title = excluded.chapter_title,
      lesson_title = excluded.lesson_title,
      display_title = excluded.display_title,
      sgk_pages = excluded.sgk_pages,
      category = excluded.category,
      is_elective_chuyen_de = excluded.is_elective_chuyen_de,
      summary = excluded.summary,
      video_url = excluded.video_url,
      video_drive_url = excluded.video_drive_url,
      duration_sec = excluded.duration_sec,
      scene_timeline_json = excluded.scene_timeline_json,
      pdf_file_name = excluded.pdf_file_name,
      pdf_local_url = excluded.pdf_local_url,
      pdf_drive_url = excluded.pdf_drive_url,
      key_formulas_json = excluded.key_formulas_json,
      casio_skill_codes_json = excluded.casio_skill_codes_json,
      prerequisite_codes_json = excluded.prerequisite_codes_json,
      updated_at = excluded.updated_at
  `);

  let count = 0;
  for (const item of lessons) {
    let matchedBankId: number | null = item.existingBankLessonId ?? null;
    if (hasBankLessons) {
      const exact = bankRows.find(
        (b: any) =>
          String(b.grade) === String(item.gradeLabel) &&
          String(b.title).trim().toLowerCase() === String(item.bankLessonTitle).trim().toLowerCase()
      );
      if (exact) {
        matchedBankId = Number(exact.id);
      } else if (matchedBankId) {
        const byId = bankRows.find((b: any) => Number(b.id) === Number(matchedBankId));
        if (!byId) matchedBankId = null;
      }
    }

    upsert.run(
      matchedBankId,
      String(item.lessonCode),
      String(item.canonicalKnowledgeNodeCode ?? ""),
      String(item.slug ?? ""),
      String(item.gradeLabel ?? `Lớp ${item.gradeNumber ?? 12}`),
      Number(item.gradeNumber ?? 12),
      item.chapterNumber ?? null,
      scrubBannedMathTokens(item.chapterTitle ?? ""),
      scrubBannedMathTokens(item.bankLessonTitle ?? ""),
      scrubBannedMathTokens(item.displayTitle ?? ""),
      String(item.sgkPages ?? ""),
      String(item.category ?? "core"),
      item.isElectiveChuyenDe ? 1 : 0,
      scrubBannedMathTokens(item.summary ?? ""),
      String(item.videoUrl ?? ""),
      String(item.videoDriveViewUrl ?? ""),
      Number(item.durationSec ?? 0),
      JSON.stringify(item.sceneTimeline ?? []),
      String(item.pdfFileName ?? ""),
      String(item.pdfLocalUrl ?? ""),
      String(item.pdfDriveUrl ?? ""),
      JSON.stringify((item.keyFormulasTex ?? []).map((f: string) => scrubBannedMathTokens(f))),
      JSON.stringify(item.relatedCasioSkillCodes ?? []),
      JSON.stringify(item.prerequisiteNodeCodes ?? []),
      now
    );
    count += 1;
  }
  return count;
}

interface LearnerAuthInfo {
  studentKey: string;
  studentId: number | null;
  authenticated: boolean;
  isTeacherPreview: boolean;
  tripwireAccessGranted?: boolean;
}

function sha256HexLocal(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isStudentStatusActive(db: SqliteDbLike, studentId: number): { active: boolean; sessionEpoch: number } {
  if (!tableExists(db, "students")) return { active: true, sessionEpoch: 1 };
  const stuCols = getTableColumns(db, "students");
  const statusExpr = stuCols.has("status") ? "status" : "'active'";
  const epochExpr = stuCols.has("session_epoch") ? "COALESCE(session_epoch, 1)" : "1";
  const row = db
    .prepare(`SELECT ${statusExpr} AS st, ${epochExpr} AS ep FROM students WHERE id = ? LIMIT 1`)
    .get(studentId);
  if (!row) return { active: false, sessionEpoch: 1 };
  const st = String(row.st ?? "active").trim().toLowerCase();
  return {
    active: st === "" || st === "active",
    sessionEpoch: Number(row.ep ?? 1),
  };
}

function resolveLearnerAuth(
  db: SqliteDbLike,
  input: {
    accessCode?: string;
    sessionToken?: string;
    ownerPreview?: boolean;
    resolvedStudentId?: number | null;
    tripwireAccessGranted?: boolean;
  }
): LearnerAuthInfo {
  const isPreview = Boolean(input.ownerPreview);
  const tripwireGranted = Boolean(input.tripwireAccessGranted);
  if (input.resolvedStudentId && Number(input.resolvedStudentId) > 0) {
    const sid = Number(input.resolvedStudentId);
    const st = isStudentStatusActive(db, sid);
    if (st.active) {
      return {
        studentKey: `student:${sid}`,
        studentId: sid,
        authenticated: true,
        isTeacherPreview: isPreview,
        tripwireAccessGranted: tripwireGranted,
      };
    }
  }

  const sessionToken = String(input.sessionToken ?? "").trim();
  const accessCode = String(input.accessCode ?? "").trim();

  if (sessionToken) {
    const tokenHash = sha256HexLocal(sessionToken);
    const nowMs = Date.now();
    for (const sessTbl of ["student_sessions", "sessions"]) {
      if (!tableExists(db, sessTbl)) continue;
      const cols = getTableColumns(db, sessTbl);
      const studentCol = cols.has("student_id")
        ? "student_id"
        : cols.has("user_id")
        ? "user_id"
        : null;
      if (!studentCol) continue;

      const hasExpires = cols.has("expires_at");
      const hasEpoch = cols.has("session_epoch");
      const selCols = [
        `${studentCol} AS sid`,
        hasExpires ? "expires_at AS exp" : "NULL AS exp",
        hasEpoch ? "COALESCE(session_epoch, 1) AS ep" : "1 AS ep",
      ].join(", ");

      let row: any = null;
      if (cols.has("token_hash")) {
        row = db
          .prepare(`SELECT ${selCols} FROM ${sessTbl} WHERE token_hash = ? LIMIT 1`)
          .get(tokenHash);
      } else {
        const tokenCol = cols.has("token")
          ? "token"
          : cols.has("session_token")
          ? "session_token"
          : null;
        if (tokenCol) {
          row = db
            .prepare(`SELECT ${selCols} FROM ${sessTbl} WHERE ${tokenCol} = ? LIMIT 1`)
            .get(sessionToken);
        }
      }

      if (row && row.sid) {
        if (hasExpires && row.exp != null) {
          const expMs = typeof row.exp === "number" ? row.exp : Date.parse(String(row.exp));
          if (Number.isFinite(expMs) && expMs <= nowMs) continue;
        }
        const sid = Number(row.sid);
        const stuState = isStudentStatusActive(db, sid);
        if (!stuState.active) continue;
        if (hasEpoch && Number(row.ep ?? 1) !== stuState.sessionEpoch) continue;
        return {
          studentKey: `student:${sid}`,
          studentId: sid,
          authenticated: true,
          isTeacherPreview: isPreview,
          tripwireAccessGranted: tripwireGranted,
        };
      }
    }
  }

  if (accessCode && tableExists(db, "students")) {
    const stuCols = getTableColumns(db, "students");
    let row: any = null;
    if (stuCols.has("access_code_hash")) {
      const upperHash = sha256HexLocal(accessCode.toUpperCase());
      const rawHash = sha256HexLocal(accessCode);
      row = db
        .prepare("SELECT id FROM students WHERE access_code_hash = ? OR access_code_hash = ? LIMIT 1")
        .get(upperHash, rawHash);
    } else {
      const codeCol = stuCols.has("access_code")
        ? "access_code"
        : stuCols.has("code")
        ? "code"
        : null;
      if (codeCol) {
        row = db
          .prepare(`SELECT id FROM students WHERE ${codeCol} = ? LIMIT 1`)
          .get(accessCode);
      }
    }
    if (row && row.id) {
      const sid = Number(row.id);
      if (isStudentStatusActive(db, sid).active) {
        return {
          studentKey: `student:${sid}`,
          studentId: sid,
          authenticated: true,
          isTeacherPreview: isPreview,
          tripwireAccessGranted: tripwireGranted,
        };
      }
    }
  }

  return {
    studentKey: "guest:preview",
    studentId: null,
    authenticated: false,
    isTeacherPreview: isPreview,
    tripwireAccessGranted: false,
  };
}

function resolveCourseEnrollmentTier(
  db: SqliteDbLike,
  courseId: number,
  auth: LearnerAuthInfo
): {
  courseRow: any | null;
  enrolled: boolean;
  enrolledTier: "basic" | "advanced";
  locked: boolean;
  productKind: string;
} {
  if (!courseId || !tableExists(db, "courses")) {
    if (auth.isTeacherPreview) {
      return {
        courseRow: null,
        enrolled: true,
        enrolledTier: "advanced",
        locked: false,
        productKind: "course_2tier",
      };
    }
    return {
      courseRow: null,
      enrolled: false,
      enrolledTier: "basic",
      locked: !auth.authenticated,
      productKind: "course_2tier",
    };
  }

  const courseCols = getTableColumns(db, "courses");
  const courseRow = db.prepare("SELECT * FROM courses WHERE id = ? LIMIT 1").get(courseId);
  if (!courseRow) {
    return {
      courseRow: null,
      enrolled: false,
      enrolledTier: "basic",
      locked: true,
      productKind: "course_2tier",
    };
  }

  const priceVnd = Number(courseRow.price_vnd ?? courseRow.priceVnd ?? 0);
  const productKind = String(
    courseRow.product_kind ?? courseRow.productKind ?? "course_2tier"
  );

  if (auth.isTeacherPreview || priceVnd <= 0) {
    return {
      courseRow,
      enrolled: true,
      enrolledTier: "advanced",
      locked: false,
      productKind,
    };
  }

  // Check enrollment tables dynamically
  let enrolled = false;
  let enrolledTier: "basic" | "advanced" = "basic";

  for (const tbl of ["course_enrollments", "enrollments"]) {
    if (!tableExists(db, tbl)) continue;
    const cols = getTableColumns(db, tbl);
    if (!cols.has("course_id")) continue;

    if (auth.studentId && cols.has("student_id")) {
      const tierExpr = cols.has("enrolled_tier")
        ? "enrolled_tier"
        : cols.has("tier")
        ? "tier"
        : "'basic'";
      const r = db
        .prepare(
          `SELECT ${tierExpr} AS tier FROM ${tbl} WHERE course_id = ? AND student_id = ? LIMIT 1`
        )
        .get(courseId, auth.studentId);
      if (r) {
        enrolled = true;
        if (String(r.tier ?? "").toLowerCase() === "advanced") enrolledTier = "advanced";
        break;
      }
    }
  }

  if (!enrolled && auth.studentId && tableExists(db, "class_memberships")) {
    const cmCols = getTableColumns(db, "class_memberships");
    if (cmCols.has("course_id") && cmCols.has("student_id") && cmCols.has("status")) {
      const cm = db
        .prepare(
          "SELECT id FROM class_memberships WHERE course_id = ? AND student_id = ? AND status = 'approved' LIMIT 1"
        )
        .get(courseId, auth.studentId);
      if (cm) {
        enrolled = true;
        enrolledTier = "advanced";
      }
    }
  }

  // [V5.0.1-PARITY] Đối soát tự động đơn đã thanh toán theo Email / Vé 39k / Gộp khóa 8.5+ / Đôi bạn cùng bàn giống hệt Vùng 1 Sảnh Trên lớp
  if (!enrolled && auth.studentId) {
    try {
      const reconciledIds = reconcileAndCollectEnrolledCourseIdsV432(db, auth.studentId);
      if (reconciledIds.includes(courseId)) {
        enrolled = true;
        enrolledTier = "advanced";
      }
    } catch {
      // ignore reconciliation error on minimal test DB schemas
    }
  }

  // K3-2 / Đợt 5.2+ (A5): Cho phép học sinh có hasActiveTripwireAccessToCourse (Vé 7 ngày còn hạn) vào thẳng Phòng học 4 bước của khóa SGK tương ứng
  if (!enrolled && auth.tripwireAccessGranted && auth.studentId) {
    enrolled = true;
    enrolledTier = "basic";
  }

  if (!enrolled && auth.studentId && productKind === "course_2tier") {
    const now = Date.now();
    const sevenDaysMs = 7 * 86_400_000;
    try {
      if (tableExists(db, "course_enrollments")) {
        const enrCols = getTableColumns(db, "course_enrollments");
        if (courseCols.has("product_kind") && enrCols.has("student_id") && enrCols.has("course_id")) {
          const tsCol = enrCols.has("basic_enrolled_at")
            ? "COALESCE(ce.basic_enrolled_at, ce.created_at)"
            : enrCols.has("created_at")
            ? "ce.created_at"
            : "NULL";
          const twRows = db
            .prepare(
              `SELECT ${tsCol} AS enrolled_at
               FROM course_enrollments ce
               INNER JOIN courses c ON c.id = ce.course_id
               WHERE ce.student_id = ? AND c.product_kind = 'tripwire_pack'`
            )
            .all(auth.studentId) as Array<{ enrolled_at: number | null }>;
          const hasActivePass = twRows.some((r) => {
            const rawTs = Number(r.enrolled_at ?? 0);
            if (!Number.isFinite(rawTs) || rawTs <= 0) return true;
            const tsMs = rawTs < 1e12 ? rawTs * 1000 : rawTs;
            return now - tsMs <= sevenDaysMs;
          });
          if (hasActivePass) {
            enrolled = true;
            enrolledTier = "basic";
          }
        }
      }
    } catch {
      // ignore fallback check errors on minimal schemas
    }
    if (!enrolled && tableExists(db, "tripwire_credits")) {
      try {
        const tcCols = getTableColumns(db, "tripwire_credits");
        if (tcCols.has("student_id") && tcCols.has("expires_at")) {
          const tc = db
            .prepare(
              "SELECT expires_at FROM tripwire_credits WHERE student_id = ? AND redeemed_order_code IS NULL AND expires_at > ? LIMIT 1"
            )
            .get(auth.studentId, now);
          if (tc) {
            enrolled = true;
            enrolledTier = "basic";
          }
        }
      } catch {
        // ignore fallback check errors on minimal schemas
      }
    }
  }

  // Khóa có phí (priceVnd > 0) HOẶC requires_activation = 1 đều bắt buộc đã ghi danh
  const reqActCol = courseCols.has("requires_activation")
    ? Number(courseRow.requires_activation ?? 0) === 1
    : false;
  const requiresEnrollment = priceVnd > 0 || reqActCol;

  const locked = requiresEnrollment && !enrolled;
  return {
    courseRow,
    enrolled: enrolled || !requiresEnrollment,
    enrolledTier,
    locked,
    productKind,
  };
}

function resolvePdfUrls(asset: any): {
  available: boolean;
  fileName: string;
  pdfUrl: string;
  pdfDriveUrl: string;
} {
  if (!asset) {
    return { available: false, fileName: "", pdfUrl: "", pdfDriveUrl: "" };
  }
  const fileName = String(asset.pdf_file_name ?? "");
  const localUrl = String(asset.pdf_local_url ?? "");
  const driveUrl = String(asset.pdf_drive_url ?? "");
  const gradeNum = Number(asset.grade_number ?? 12);

  // Check if local blob exists on server disk (/srv/hoc-toan/blobs/lesson-pdfs/{grade}/{fileName})
  const diskCandidates = fileName
    ? [
        path.join("/srv/hoc-toan/blobs/lesson-pdfs", String(gradeNum), fileName),
        path.resolve(process.cwd(), "blobs/lesson-pdfs", String(gradeNum), fileName),
        path.resolve(process.cwd(), "public/lesson-pdfs", String(gradeNum), fileName),
      ]
    : [];
  const hasLocalFile = diskCandidates.some((p) => fs.existsSync(p));
  const bestUrl = hasLocalFile && localUrl ? localUrl : driveUrl || localUrl;

  return {
    available: Boolean(bestUrl),
    fileName,
    pdfUrl: bestUrl,
    pdfDriveUrl: driveUrl,
  };
}

function computeStepMastery(params: {
  hasVideo: boolean;
  maxVideoPct: number;
  videoCompleted: boolean;
  quickCheckTotal: number;
  quickCheckScore: number;
  quickCheckPassed: boolean;
  exercisesTotal: number;
  attemptsMap: Record<string, ExerciseAttemptRecord>;
}): {
  masteryPct: number;
  lessonCompleted: boolean;
  exercisesSolvedCount: number;
  twinSolvedCount: number;
  peekedPendingTwinCount: number;
} {
  const wVideo = params.hasVideo ? 20 : 0;
  const wQc = params.quickCheckTotal > 0 ? 20 : 0;
  const wEx = params.exercisesTotal > 0 ? 60 : 0;
  const wSum = wVideo + wQc + wEx;

  const videoRatio = params.videoCompleted
    ? 1
    : Math.min(1, Math.max(0, params.maxVideoPct) / 80);
  const qcRatio = params.quickCheckPassed
    ? 1
    : params.quickCheckTotal > 0
    ? Math.min(1, params.quickCheckScore / params.quickCheckTotal)
    : 0;

  let exCreditSum = 0;
  let solvedCount = 0;
  let twinSolvedCount = 0;
  let peekedPendingTwinCount = 0;

  for (const rec of Object.values(params.attemptsMap)) {
    const cr = Math.max(0, Math.min(1, Number(rec.credit ?? 0)));
    exCreditSum += cr;
    if (rec.status === "correct" || rec.status === "twin_verified") {
      solvedCount += 1;
    }
    if (rec.twinCompleted || rec.status === "twin_verified") {
      twinSolvedCount += 1;
    }
    if (rec.status === "peeked" && !rec.twinCompleted) {
      peekedPendingTwinCount += 1;
    }
  }

  const exRatio =
    params.exercisesTotal > 0
      ? Math.min(1, exCreditSum / params.exercisesTotal)
      : 0;

  const masteryPct =
    wSum > 0
      ? Math.round((100 * (wVideo * videoRatio + wQc * qcRatio + wEx * exRatio)) / wSum)
      : 0;

  return {
    masteryPct,
    lessonCompleted: wSum > 0 && masteryPct >= 70,
    exercisesSolvedCount: solvedCount,
    twinSolvedCount,
    peekedPendingTwinCount,
  };
}

function extractRawSqliteHandle(dbLike: unknown): SqliteDbLike | null {
  if (!dbLike || typeof dbLike !== "object") return null;
  const candidate = dbLike as {
    prepare?: unknown;
    $client?: SqliteDbLike;
    session?: { client?: SqliteDbLike };
  };
  if (typeof candidate.prepare === "function") return candidate as unknown as SqliteDbLike;
  if (candidate.$client && typeof candidate.$client.prepare === "function") return candidate.$client;
  if (candidate.session?.client && typeof candidate.session.client.prepare === "function") {
    return candidate.session.client;
  }
  return null;
}

function resolveGradeNumberFromHints(
  targetSegment?: string | null,
  courseGradeHint?: string | null,
  studentGradeHint?: string | null,
): 10 | 11 | 12 | null {
  const segMatch = /sgk[_\s-]*(10|11|12)/i.exec(String(targetSegment ?? ""));
  if (segMatch) return Number(segMatch[1]) as 10 | 11 | 12;
  const courseMatch = /(10|11|12)/.exec(String(courseGradeHint ?? ""));
  if (courseMatch) return Number(courseMatch[1]) as 10 | 11 | 12;
  const studentMatch = /(10|11|12)/.exec(String(studentGradeHint ?? ""));
  if (studentMatch) return Number(studentMatch[1]) as 10 | 11 | 12;
  return null;
}

function isSgkFourStepFallbackEligible(
  productKind?: string | null,
  targetSegment?: string | null,
): boolean {
  const pk = String(productKind ?? "").trim().toLowerCase();
  const seg = String(targetSegment ?? "").trim().toLowerCase();
  if (pk === "exam_pack" || pk === "tripwire_pack") return false;
  if (pk === "course_2tier") return true;
  if (/^sgk_(10|11|12)$/.test(seg)) return true;
  return false;
}

/**
 * Đợt 5.2 (A5): Xác định khóa học có thực sự sở hữu nội dung Phòng học 4 bước hay không
 * dựa trên cấu trúc dữ liệu (lessons, hoặc course_2tier/sgk_* có bank_lessons/lesson_study_assets khớp khối),
 * tuyệt đối không đoán bằng regex tên khóa.
 */
export function courseHasFourStepContent(dbLike: unknown, courseId: number): boolean {
  const db = extractRawSqliteHandle(dbLike);
  if (!db || !Number.isFinite(courseId) || courseId <= 0) return false;
  if (!tableExists(db, "courses")) return false;
  const cCols = getTableColumns(db, "courses");
  const selectParts = ["id", "grade"];
  if (cCols.has("product_kind")) selectParts.push("product_kind");
  if (cCols.has("target_segment")) selectParts.push("target_segment");
  const courseRow = db
    .prepare(`SELECT ${selectParts.join(", ")} FROM courses WHERE id = ? LIMIT 1`)
    .get(courseId);
  if (!courseRow) return false;

  const productKind = String(courseRow.product_kind ?? "").trim().toLowerCase();
  const targetSegment = String(courseRow.target_segment ?? "").trim().toLowerCase();
  if (productKind === "exam_pack" || productKind === "tripwire_pack") {
    return false;
  }

  if (tableExists(db, "lessons")) {
    const cntRow = db
      .prepare("SELECT COUNT(*) AS c FROM lessons WHERE course_id = ?")
      .get(courseId);
    if (Number(cntRow?.c ?? 0) > 0) return true;
  }

  if (!isSgkFourStepFallbackEligible(productKind, targetSegment)) {
    return false;
  }

  const gradeNum = resolveGradeNumberFromHints(targetSegment, courseRow.grade, null);
  if (!gradeNum) return false;
  const gradeLabel = `Lớp ${gradeNum}`;

  if (tableExists(db, "bank_lessons")) {
    const blCnt = db
      .prepare("SELECT COUNT(*) AS c FROM bank_lessons WHERE grade = ?")
      .get(gradeLabel);
    if (Number(blCnt?.c ?? 0) > 0) return true;
  }
  if (tableExists(db, "lesson_study_assets")) {
    const aCnt = db
      .prepare("SELECT COUNT(*) AS c FROM lesson_study_assets WHERE grade_number = ?")
      .get(gradeNum);
    if (Number(aCnt?.c ?? 0) > 0) return true;
  }
  return false;
}

function matchLessonContext(
  db: SqliteDbLike,
  params: {
    courseId: number;
    lessonId?: number;
    bankLessonId?: number;
    courseGradeHint?: string;
    studentGradeHint?: string;
    productKind?: string;
    targetSegment?: string;
  }
): {
  courseLessons: any[];
  fallbackSyllabusRows: any[];
  activeCourseLesson: any | null;
  bankLesson: any | null;
  studyAsset: any | null;
  lectureVideoRow: any | null;
} {
  let courseLessons: any[] = [];
  if (params.courseId && tableExists(db, "lessons")) {
    const lCols = getTableColumns(db, "lessons");
    const orderCol = lCols.has("position")
      ? "position ASC, id ASC"
      : lCols.has("sort_order")
      ? "sort_order ASC, id ASC"
      : "id ASC";
    const rawLessons = db
      .prepare(`SELECT * FROM lessons WHERE course_id = ? ORDER BY ${orderCol}`)
      .all(params.courseId);

    // Nếu khóa học đã có cây blueprint V4 (Toán 10/11/12 KNTT, TN THPT, V-ACT, H-SCA, Digital SAT),
    // chỉ lấy đúng các bài trong blueprint theo thứ tự chuẩn để không bao giờ bị bài mẫu showroom cũ (id=68/73/74/75) chiếm Bài 1!
    if (tableExists(db, "lesson_v4_blueprints")) {
      const bpRows = db
        .prepare(
          "SELECT lesson_id, position, title, chapter_code, is_elective_chuyen_de FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_id > 0 AND COALESCE(status, 'published') != 'archived' ORDER BY position ASC, id ASC",
        )
        .all(params.courseId);
      if (bpRows.length > 0) {
        const rawById = new Map<number, any>(rawLessons.map((r: any) => [Number(r.id), r]));
        const chTitleMap = new Map<string, string>();
        if (tableExists(db, "course_v4_chapters")) {
          const chRows = db
            .prepare("SELECT chapter_code, title FROM course_v4_chapters WHERE course_id = ?")
            .all(params.courseId);
          for (const ch of chRows) chTitleMap.set(String(ch.chapter_code), String(ch.title ?? ""));
        }
        const orderedFromBp: any[] = [];
        for (const bp of bpRows) {
          const found = rawById.get(Number(bp.lesson_id));
          if (found) {
            const bpChapterTitle = chTitleMap.get(String(bp.chapter_code ?? ""));
            orderedFromBp.push({
              ...found,
              title: String(bp.title || found.title || ""),
              chapter: bpChapterTitle || found.chapter,
            });
          }
        }
        courseLessons = orderedFromBp.length > 0 ? orderedFromBp : rawLessons;
      } else {
        courseLessons = rawLessons;
      }
    } else {
      courseLessons = rawLessons;
    }
  }

  const activeCourseLesson =
    (params.lessonId
      ? courseLessons.find((l) => Number(l.id) === Number(params.lessonId))
      : null) ??
    courseLessons[0] ??
    null;

  let bankLesson: any | null = null;
  let fallbackSyllabusRows: any[] = [];
  let studyAsset: any | null = null;
  const hasBankLessons = tableExists(db, "bank_lessons");
  const hasStudyAssets = tableExists(db, "lesson_study_assets");
  const explicitBankId =
    params.bankLessonId ??
    activeCourseLesson?.bank_lesson_id ??
    activeCourseLesson?.bankLessonId ??
    null;

  if (hasBankLessons && explicitBankId) {
    bankLesson =
      db.prepare("SELECT * FROM bank_lessons WHERE id = ? LIMIT 1").get(explicitBankId) ??
      null;
  }

  // Đợt 5.2 (A5): Khóa SGK thương mại (course_2tier hoặc sgk_10/11/12, kể cả linkedCourseId từ Vé 7 ngày nhánh sgk)
  // có 0 dòng trong bảng lessons -> fallback nạp danh sách bài chuẩn theo đúng khối lớp từ bank_lessons + lesson_study_assets.
  const canUseSgkFallback =
    courseLessons.length === 0 &&
    isSgkFourStepFallbackEligible(params.productKind, params.targetSegment);

  if (canUseSgkFallback) {
    const fallbackGradeNum = resolveGradeNumberFromHints(
      params.targetSegment,
      params.courseGradeHint,
      params.studentGradeHint,
    );
    if (fallbackGradeNum) {
      const fbGradeLabel = `Lớp ${fallbackGradeNum}`;
      const gradeBankLessons = hasBankLessons
        ? db
            .prepare("SELECT * FROM bank_lessons WHERE grade = ? ORDER BY id ASC")
            .all(fbGradeLabel)
        : [];
      const gradeStudyAssets = hasStudyAssets
        ? db
            .prepare(
              "SELECT * FROM lesson_study_assets WHERE grade_number = ? ORDER BY chapter_number ASC, id ASC"
            )
            .all(fallbackGradeNum)
        : [];

      if (gradeBankLessons.length > 0) {
        const assetByBankId = new Map<number, any>();
        for (const a of gradeStudyAssets) {
          if (a.bank_lesson_id) assetByBankId.set(Number(a.bank_lesson_id), a);
        }
        fallbackSyllabusRows = gradeBankLessons.map((bl: any) => {
          const linkedAsset = assetByBankId.get(Number(bl.id));
          return {
            ...bl,
            chapter: bl.chapter || linkedAsset?.chapter_title || "Lộ trình bài học",
            title: linkedAsset?.display_title || bl.title,
          };
        });
        if (!bankLesson) {
          const wantedId = Number(params.bankLessonId ?? params.lessonId ?? 0);
          bankLesson =
            (wantedId > 0
              ? gradeBankLessons.find((bl: any) => Number(bl.id) === wantedId)
              : null) ??
            gradeBankLessons[0] ??
            null;
        }
      } else if (gradeStudyAssets.length > 0) {
        fallbackSyllabusRows = gradeStudyAssets.map((a: any) => ({
          id: Number(a.bank_lesson_id || a.id),
          grade: a.grade_label || fbGradeLabel,
          chapter: a.chapter_title || "Lộ trình bài học",
          title: a.display_title || a.lesson_title || "Bài học",
          studyAssetId: Number(a.id),
        }));
        const wantedId = Number(params.bankLessonId ?? params.lessonId ?? 0);
        studyAsset =
          (wantedId > 0
            ? gradeStudyAssets.find(
                (a: any) => Number(a.bank_lesson_id || a.id) === wantedId || Number(a.id) === wantedId
              )
            : null) ??
          gradeStudyAssets[0] ??
          null;
      }
    }
  } else if (courseLessons.length === 0 && bankLesson && hasBankLessons) {
    fallbackSyllabusRows = db
      .prepare("SELECT * FROM bank_lessons WHERE grade = ? ORDER BY id ASC")
      .all(bankLesson.grade);
  }

  const gradeRaw = String(
    bankLesson?.grade ?? params.courseGradeHint ?? activeCourseLesson?.grade ?? params.studentGradeHint ?? "Lớp 12"
  );
  const gradeNumMatch = /(10|11|12)/.exec(gradeRaw);
  const gradeNumber = gradeNumMatch ? Number(gradeNumMatch[1]) : 12;
  const gradeLabel = `Lớp ${gradeNumber}`;

  const targetTitle = String(
    bankLesson?.title ?? activeCourseLesson?.title ?? studyAsset?.lesson_title ?? ""
  ).trim();
  const normTarget = normalizeViTitle(targetTitle);
  const targetNum = extractLessonNumber(targetTitle);

  if (!bankLesson && hasBankLessons && targetTitle) {
    const candidates = db
      .prepare("SELECT * FROM bank_lessons WHERE grade = ?")
      .all(gradeLabel);
    bankLesson =
      candidates.find((c: any) => normalizeViTitle(c.title) === normTarget) ??
      (targetNum !== null
        ? candidates.find(
            (c: any) =>
              extractLessonNumber(c.title) === targetNum &&
              normalizeViTitle(c.title).includes(normTarget.slice(0, 12))
          )
        : null) ??
      null;
  }

  // Match lesson_study_assets
  if (!studyAsset && bankLesson?.id && hasStudyAssets) {
    studyAsset =
      db
        .prepare("SELECT * FROM lesson_study_assets WHERE bank_lesson_id = ? LIMIT 1")
        .get(bankLesson.id) ?? null;
  }
  if (!studyAsset && targetTitle && hasStudyAssets) {
    const assetCandidates = db
      .prepare("SELECT * FROM lesson_study_assets WHERE grade_number = ?")
      .all(gradeNumber);
    studyAsset =
      assetCandidates.find(
        (a: any) =>
          normalizeViTitle(a.lesson_title) === normTarget ||
          normalizeViTitle(a.display_title) === normTarget
      ) ??
      (targetNum !== null
        ? assetCandidates.find(
            (a: any) =>
              !a.is_elective_chuyen_de &&
              extractLessonNumber(a.lesson_title) === targetNum
          )
        : null) ??
      null;
  }
  if (!studyAsset && params.bankLessonId && hasStudyAssets) {
    studyAsset =
      db
        .prepare("SELECT * FROM lesson_study_assets WHERE id = ? LIMIT 1")
        .get(params.bankLessonId) ?? null;
  }

  // Match solution_videos lecture row if present
  let lectureVideoRow: any | null = null;
  if (tableExists(db, "solution_videos")) {
    const svCols = getTableColumns(db, "solution_videos");
    if (bankLesson?.id && svCols.has("bank_lesson_id")) {
      const kindClause = svCols.has("kind") ? "AND (kind = 'lesson_lecture' OR bank_question_id IS NULL)" : "";
      lectureVideoRow =
        db
          .prepare(
            `SELECT * FROM solution_videos WHERE bank_lesson_id = ? ${kindClause} ORDER BY id DESC LIMIT 1`
          )
          .get(bankLesson.id) ?? null;
    }
  }

  return {
    courseLessons,
    fallbackSyllabusRows,
    activeCourseLesson,
    bankLesson,
    studyAsset,
    lectureVideoRow,
  };
}

function buildQuickCheckDeck(
  db: SqliteDbLike,
  ctx: {
    studyAsset: any | null;
    bankLesson: any | null;
    activeCourseLesson: any | null;
  },
  v4ActiveBp?: any | null,
): Array<QuickCheckCardDto & { correctIndex: number }> {
  const deck: Array<QuickCheckCardDto & { correctIndex: number }> = [];
  const kCode = String(ctx.studyAsset?.knowledge_node_code ?? "").trim();

  // 1. Pull from formula_cards matching knowledge_code
  if (kCode && tableExists(db, "formula_cards")) {
    const fcCols = getTableColumns(db, "formula_cards");
    if (fcCols.has("knowledge_code") && fcCols.has("quiz_prompt_tex")) {
      const cards = db
        .prepare("SELECT * FROM formula_cards WHERE knowledge_code = ? ORDER BY id ASC LIMIT 3")
        .all(kCode);
      for (const c of cards) {
        const opts = safeJsonParse<string[]>(c.quiz_options_json, []).map((o) =>
          stripLeadingChoicePrefix(o)
        );
        if (c.quiz_prompt_tex && opts.length >= 2) {
          deck.push({
            id: `fc_${c.id}`,
            source: "formula_card",
            promptTex: scrubBannedMathTokens(c.quiz_prompt_tex),
            options: opts,
            correctIndex: Math.max(0, Math.min(opts.length - 1, Number(c.correct_index ?? 0))),
            formulaTex: scrubBannedMathTokens(c.formula_tex ?? ""),
            tipTex: scrubBannedMathTokens(c.tip_tex ?? ""),
          });
        }
      }
    }
  }

  // 2. Supplement up to 2 cards from level-1 bank_questions ONLY when formula_cards has < 2 cards
  if (deck.length < 2 && ctx.bankLesson && tableExists(db, "bank_questions")) {
    const deckBqCols = getTableColumns(db, "bank_questions");
    const deckAuditCond = deckBqCols.has("audit_count") ? "AND COALESCE(audit_count, 2) >= 2" : "";
    const bqRows = db
      .prepare(
        `SELECT id, prompt_tex, options_json, answer_tex, explanation_tex
         FROM bank_questions
         WHERE grade = ? AND lesson = ? AND question_type = 'multiple_choice' AND COALESCE(level, 1) <= 2 ${deckAuditCond}
         ORDER BY COALESCE(level, 1) ASC, id ASC
         LIMIT ?`
      )
      .all(ctx.bankLesson.grade, ctx.bankLesson.title, 2 - deck.length);

    for (const q of bqRows) {
      const opts = safeJsonParse<string[]>(q.options_json, []).map((o) =>
        stripLeadingChoicePrefix(o)
      );
      if (q.prompt_tex && opts.length >= 2) {
        deck.push({
          id: `bq_${q.id}`,
          source: "bank_level1",
          promptTex: scrubBannedMathTokens(q.prompt_tex),
          options: opts,
          correctIndex: parseMultipleChoiceIndex(q.answer_tex),
          tipTex: extractProgressiveHint(null, null, null, q.explanation_tex),
        });
      }
    }
  }

  // 3. Fallback to course lesson quiz questions if deck still < 2
  if (deck.length < 2 && ctx.activeCourseLesson?.id && tableExists(db, "questions")) {
    const qCols = getTableColumns(db, "questions");
    if (qCols.has("lesson_id")) {
      const lqs = db
        .prepare("SELECT * FROM questions WHERE lesson_id = ? ORDER BY id ASC LIMIT ?")
        .all(ctx.activeCourseLesson.id, 3 - deck.length);
      for (const q of lqs) {
        const opts = safeJsonParse<string[]>(q.options_json ?? q.options, []).map((o) =>
          stripLeadingChoicePrefix(o)
        );
        if ((q.prompt_tex ?? q.prompt) && opts.length >= 2) {
          deck.push({
            id: `lq_${q.id}`,
            source: "lesson_quiz",
            promptTex: scrubBannedMathTokens(q.prompt_tex ?? q.prompt),
            options: opts,
            correctIndex: Number(q.correct_index ?? q.correctIndex ?? 0),
            tipTex: scrubBannedMathTokens(q.explanation_tex ?? q.explanation ?? ""),
          });
        }
      }
    }
  }

  // V5.1 (#12): Bước 2 là KHẢO LÝ THUYẾT (định nghĩa, điều kiện công thức, bẫy lý thuyết),
  // TUYỆT ĐỐI không lấy bài tập tính toán của Bước 3 đắp sang Bước 2!
  const formulaCardsOnly = deck.filter((c) => c.source === "formula_card") as any[];
  const bpKeyFormulas: string[] = Array.isArray(v4ActiveBp?.keyFormulasTex) && v4ActiveBp.keyFormulasTex.length > 0
    ? v4ActiveBp.keyFormulasTex
    : safeJsonParse<string[]>(ctx.studyAsset?.key_formulas_json, []);
  const conceptualDeck = buildConceptualTheoryQuickCheckV51({
    lessonTitle: String(
      v4ActiveBp?.title ??
        ctx.activeCourseLesson?.title ??
        ctx.studyAsset?.lesson_title ??
        ctx.bankLesson?.title ??
        "",
    ),
    chapterTitle: String(
      v4ActiveBp?.chapterTitle ??
        ctx.studyAsset?.chapter_title ??
        ctx.bankLesson?.chapter ??
        "",
    ),
    blueprintCode: String(v4ActiveBp?.lessonCode ?? ctx.studyAsset?.lesson_code ?? ""),
    keyFormulasTex: bpKeyFormulas,
    existingFormulaCards: formulaCardsOnly,
  });
  return conceptualDeck.map((c) => ({
    ...c,
    promptTex: scrubBannedMathTokens(c.promptTex),
    options: c.options.map((o) => scrubBannedMathTokens(stripLeadingChoicePrefix(o, false))),
    formulaTex: scrubBannedMathTokens(c.formulaTex ?? ""),
    tipTex: scrubBannedMathTokens(c.tipTex ?? ""),
  })) as Array<QuickCheckCardDto & { correctIndex: number }>;
}

function deriveSgkBadge(
  qRow: any,
  idx: number,
  chapterNum: number | null,
  sgkPages: string,
  tier: LessonTier,
  tierBadgeOverride?: string,
): string {
  const ext = String(qRow.external_code ?? qRow.sgk_label ?? "").trim();
  const extMatch = /(\d+\.\d+)/.exec(ext) || /Bài\s+(\d+\.\d+)/i.exec(String(qRow.prompt_tex ?? ""));
  const prefix = tierBadgeOverride || (tier === "sbt" ? "Mức 2 · Thực chiến" : "Mức 1 · Cơ bản");
  const numLabel = extMatch
    ? `Câu ${extMatch[1]}`
    : chapterNum
    ? `Câu ${chapterNum}.${idx + 1}`
    : `Câu ${idx + 1}`;
  if (tier === "sgk" && sgkPages) {
    return `${numLabel} · ${prefix} (tr.${sgkPages})`;
  }
  return `${numLabel} · ${prefix}`;
}

function loadLessonExercisesForTier(
  db: SqliteDbLike,
  params: {
    bankLesson: any | null;
    activeCourseLesson: any | null;
    studyAsset: any | null;
    tier: LessonTier;
    enrolledTier: "basic" | "advanced";
    quickCheckIds: Set<number>;
  }
): {
  items: any[];
  lockedAdvancedCount: number;
} {
  const rawQuestions: any[] = [];
  const hasBankQ = tableExists(db, "bank_questions");
  const bqCols = getTableColumns(db, "bank_questions");
  const hasParentCol = bqCols.has("parent_question_id");
  const hasSourceBookCol = bqCols.has("source_book");
  const hasStatusCol = bqCols.has("status");

  if (hasBankQ && params.bankLesson) {
    const statusFilter = hasStatusCol
      ? "AND (status IS NULL OR status NOT IN ('draft', 'quarantined', 'deleted', 'rejected'))"
      : "";
    const ownerFilter = bqCols.has("owner_id") ? "AND COALESCE(owner_id, 0) = 0" : "";
    const visFilter = bqCols.has("visibility") ? "AND COALESCE(visibility, 'public') = 'public'" : "";
    const nonTwinFilter = hasParentCol ? "AND parent_question_id IS NULL" : "";
    const auditFilter = bqCols.has("audit_count") ? "AND COALESCE(audit_count, 2) >= 2" : "";
    const rows = db
      .prepare(
        `SELECT * FROM bank_questions
         WHERE grade = ? AND lesson = ? ${statusFilter} ${ownerFilter} ${visFilter} ${nonTwinFilter} ${auditFilter}
         ORDER BY COALESCE(level, 2) ASC, id ASC
         LIMIT 60`
      )
      .all(params.bankLesson.grade, params.bankLesson.title);

    for (const r of rows) {
      const isCanonicalSgk = /^SGK/i.test(String(r.external_code ?? ""));
      if (!isCanonicalSgk && rows.length > 6 && params.quickCheckIds.has(Number(r.id))) continue;
      const tagsStr = String(r.tags ?? "").toUpperCase();
      const srcBook = hasSourceBookCol ? String(r.source_book ?? "").toUpperCase() : "";
      const lvl = Number(r.level ?? 2);
      const isSbt = srcBook.includes("SBT") || tagsStr.includes("SBT") || lvl >= 4;

      if (params.tier === "sgk" && !isSbt) {
        rawQuestions.push({ ...r, _sourceKind: "bank" });
      } else if (params.tier === "sbt" && isSbt) {
        rawQuestions.push({ ...r, _sourceKind: "bank" });
      }
    }

    // Fallback: if SGK tray has 0 items because all rows in lesson had level 4, include up to 8 rows
    if (params.tier === "sgk" && rawQuestions.length === 0 && rows.length > 0) {
      for (const r of rows.slice(0, 10)) {
        if (!params.quickCheckIds.has(Number(r.id))) {
          rawQuestions.push({ ...r, _sourceKind: "bank" });
        }
      }
    }
  }

  // V4.1 1-to-1 Blueprint Sync:
  // Nếu Admin đã tùy biến bài học trong Trạm Thiết Kế Khóa Học 1–1 (adminCustomized = true)
  // HOẶC bài học thuộc các khóa Luyện thi / bài chưa gắn bank_lesson_id cũ (rawQuestions.length === 0),
  // nạp trực tiếp gói câu hỏi 4 dạng từ `v4ActiveBp.mandatoryPack` vào Bước 3!
  const v4Bp = (params as any).v4ActiveBp;
  const v4Pack: any[] = Array.isArray(v4Bp?.mandatoryPack) ? v4Bp.mandatoryPack : [];
  if (v4Pack.length > 0 && (Boolean(v4Bp?.adminCustomized) || rawQuestions.length === 0)) {
    if (Boolean(v4Bp?.adminCustomized)) {
      rawQuestions.length = 0;
    }
    const bpIdNum = Math.max(1, Number(v4Bp?.id ?? 1));
    const candidateRows = v4Pack.map((q: any, idx: number) => {
      const linkedBankId = Number(q.bankQuestionId ?? q.questionId ?? 0);
      const syntheticId = linkedBankId > 0 ? linkedBankId : 900_000_000 + bpIdNum * 100 + idx;
      const lvl = Number(q.level ?? 2);
      return {
        id: syntheticId,
        question_type: String(q.questionType ?? "multiple_choice"),
        level: lvl,
        prompt_tex: String(q.promptTex ?? ""),
        options_json: JSON.stringify(Array.isArray(q.options) ? q.options : []),
        answer_tex: String(q.answerTex ?? ""),
        explanation_tex: String(q.explanationTex ?? ""),
        hint_tex: String(q.hintTex ?? ""),
        video_url: String(q.videoUrl ?? ""),
        _v4VideoUrl: String(q.videoUrl ?? ""),
        _sourceKind: linkedBankId > 0 && !v4Bp?.adminCustomized ? "bank" : "v4_blueprint",
        _isSbtItem: lvl >= 4,
      };
    });
    const filteredForTier =
      params.tier === "sbt"
        ? candidateRows.filter((r) => r._isSbtItem)
        : candidateRows.filter((r) => !r._isSbtItem && !params.quickCheckIds.has(Number(r.id)));
    const chosenV4Rows =
      filteredForTier.length > 0
        ? filteredForTier
        : params.tier === "sgk"
          ? candidateRows
          : candidateRows.slice(-Math.min(3, candidateRows.length));
    rawQuestions.push(...chosenV4Rows);
  }

  // Also include course-specific questions attached directly to lessons table if bank_questions empty
  if (
    params.tier === "sgk" &&
    rawQuestions.length === 0 &&
    params.activeCourseLesson?.id &&
    tableExists(db, "questions")
  ) {
    const qCols = getTableColumns(db, "questions");
    if (qCols.has("lesson_id")) {
      const cqs = db
        .prepare("SELECT * FROM questions WHERE lesson_id = ? ORDER BY id ASC LIMIT 20")
        .all(params.activeCourseLesson.id);
      for (const cq of cqs) {
        rawQuestions.push({
          id: cq.id,
          question_type: cq.question_type ?? "multiple_choice",
          level: cq.level ?? 2,
          prompt_tex: cq.prompt_tex ?? cq.prompt ?? "",
          options_json:
            typeof cq.options_json === "string"
              ? cq.options_json
              : JSON.stringify(cq.options ?? []),
          answer_tex:
            cq.answer_tex ??
            String.fromCharCode(65 + Number(cq.correct_index ?? cq.correctIndex ?? 0)),
          explanation_tex: cq.explanation_tex ?? cq.explanation ?? "",
          _sourceKind: "course",
        });
      }
    }
  }

  const allowEssayInTray = (params as any).enableEssayMode !== false;
  const filteredByEssayPolicy = allowEssayInTray
    ? rawQuestions
    : rawQuestions.filter((q) => String(q.question_type ?? "").trim().toLowerCase() !== "essay");
  const effectivePool = filteredByEssayPolicy.length > 0 ? filteredByEssayPolicy : rawQuestions.filter((q) => String(q.question_type ?? "").trim().toLowerCase() !== "essay");

  // Select a balanced pedagogic tray (up to 12 items; 0% essay for Toán 12 & Exam Packs)
  const selected = effectivePool.slice(0, 12);
  let lockedAdvancedCount = 0;

  // V5.1 (Row 5): Gói Luyện Thi (exam_pack) & Vé 39k (tripwire_pack) mở khóa 100% Mức 2: Thực chiến (0 chặn nâng cấp SBT giả!)
  const isTwoTierSgkCourse = String((params as any).productKind ?? "course_2tier") === "course_2tier";
  if (params.tier === "sbt" && params.enrolledTier === "basic" && isTwoTierSgkCourse) {
    const freePreviewLimit = Math.min(2, selected.length);
    lockedAdvancedCount = Math.max(0, selected.length - freePreviewLimit);
    return {
      items: selected.slice(0, freePreviewLimit).map((item) => ({
        ...item,
        _isFreeSbtSample: true,
      })),
      lockedAdvancedCount,
    };
  }

  return { items: selected, lockedAdvancedCount: 0 };
}

function enrichQuestionForClient(
  db: SqliteDbLike,
  qRow: any,
  idx: number,
  studyAsset: any | null,
  tier: LessonTier,
  attempt: ExerciseAttemptRecord | undefined
): any {
  const qId = Number(qRow.id);
  const sourceKind = qRow._sourceKind ?? "bank";
  const qType = String(qRow.question_type ?? "multiple_choice") as
    | "multiple_choice"
    | "true_false"
    | "short_answer"
    | "essay";

  // Adaptive meta lookup
  let adaptiveRow: any | null = null;
  if (sourceKind === "bank" && tableExists(db, "question_adaptive_meta")) {
    adaptiveRow =
      db
        .prepare(
          "SELECT * FROM question_adaptive_meta WHERE question_source = 'bank' AND question_id = ? LIMIT 1"
        )
        .get(qId) ?? null;
  }

  // Solution video lookup (direct V4 blueprint videoUrl OR bank solution_videos!)
  let solutionVideo: { id: number; title: string; videoUrl: string } | null = null;
  if (qRow._v4VideoUrl && String(qRow._v4VideoUrl).trim()) {
    solutionVideo = {
      id: qId,
      title: "Video thầy chữa chi tiết",
      videoUrl: String(qRow._v4VideoUrl).trim(),
    };
  } else if (sourceKind === "bank" && tableExists(db, "solution_videos")) {
    const svCols = getTableColumns(db, "solution_videos");
    if (svCols.has("bank_question_id")) {
      const hasBlobCol = svCols.has("video_blob_key");
      const blobSel = hasBlobCol ? ", video_blob_key" : "";
      const mediaCond = hasBlobCol
        ? "AND (COALESCE(video_blob_key, '') != '' OR COALESCE(video_url, '') != '')"
        : "AND COALESCE(video_url, '') != ''";
      const parentId = qRow.parent_question_id ? Number(qRow.parent_question_id) : null;
      const sv = parentId
        ? db
            .prepare(
              `SELECT id, title, video_url${blobSel} FROM solution_videos WHERE bank_question_id IN (?, ?) ${mediaCond} ORDER BY CASE WHEN bank_question_id = ? THEN 0 ELSE 1 END, id DESC LIMIT 1`
            )
            .get(qId, parentId, qId)
        : db
            .prepare(
              `SELECT id, title, video_url${blobSel} FROM solution_videos WHERE bank_question_id = ? ${mediaCond} ORDER BY id DESC LIMIT 1`
            )
            .get(qId);
      if (sv && (sv.video_blob_key || sv.video_url)) {
        const built = buildPlayableSolutionVideoUrlV42(sv, "step3-sol");
        if (built.videoUrl) {
          solutionVideo = {
            id: Number(sv.id),
            title: scrubBannedMathTokens(sv.title ?? "Video thầy chữa chi tiết"),
            videoUrl: built.videoUrl,
            ...(built.blobKey ? { _blobKey: built.blobKey } : {}),
          } as any;
        }
      }
    }
  }

  // Casio skill lookup (direct OR lesson-level fallback)
  let casioCode = String(qRow.casio_skill_code ?? "").trim();
  if (!casioCode && qRow.casio_skill_codes) {
    const arr = safeJsonParse<string[]>(qRow.casio_skill_codes, []);
    if (arr.length > 0) casioCode = String(arr[0]);
  }
  const lessonCasioArr = safeJsonParse<string[]>(studyAsset?.casio_skill_codes_json, []);
  if (!casioCode && Number(qRow.has_casio_guide ?? 0) === 1 && lessonCasioArr.length > 0) {
    casioCode = lessonCasioArr[0] ?? "";
  }

  // Twin availability check
  let hasExactTwin = false;
  if (sourceKind === "bank" && tableExists(db, "bank_questions")) {
    const bqCols = getTableColumns(db, "bank_questions");
    if (bqCols.has("parent_question_id")) {
      const twinRow = db
        .prepare("SELECT id FROM bank_questions WHERE parent_question_id = ? LIMIT 1")
        .get(qId);
      hasExactTwin = Boolean(twinRow);
    }
  }

  const rawOptions = safeJsonParse<string[]>(qRow.options_json, []);
  const options = rawOptions.map((o) =>
    stripLeadingChoicePrefix(o, qType === "true_false")
  );

  const hintTex = extractProgressiveHint(
    qRow.hint_tex,
    adaptiveRow?.formula_summary_tex,
    adaptiveRow?.distractor_reasons_json,
    qRow.explanation_tex
  );

  const status = attempt?.status ?? "unattempted";
  const revealSolution =
    status === "correct" ||
    status === "wrong" ||
    status === "peeked" ||
    status === "twin_verified";

  let correctAnswerDisplay = "";
  if (revealSolution) {
    if (qType === "multiple_choice") {
      const ci = parseMultipleChoiceIndex(qRow.answer_tex);
      correctAnswerDisplay = String.fromCharCode(65 + ci);
    } else if (qType === "true_false") {
      const tf = parseTrueFalseKey(qRow.answer_tex, Math.max(4, options.length || 4));
      correctAnswerDisplay = tf
        .map((b, i) => `${String.fromCharCode(97 + i)}) ${b ? "Đúng" : "Sai"}`)
        .join(" · ");
    } else {
      correctAnswerDisplay = scrubBannedMathTokens(qRow.answer_tex ?? "");
    }
  }

  const level = Number(qRow.level ?? 2);
  const chapterNum = studyAsset?.chapter_number ? Number(studyAsset.chapter_number) : null;
  const sgkPages = String(studyAsset?.sgk_pages ?? "");

  return {
    questionId: qId,
    sourceKind,
    parentQuestionId: qRow.parent_question_id ? Number(qRow.parent_question_id) : null,
    sgkBadge: deriveSgkBadge(qRow, idx, chapterNum, sgkPages, tier, qRow._tierBadgePrefixV51),
    isFreeSbtSample: Boolean(qRow._isFreeSbtSample),
    questionType: qType,
    level,
    roleTag: level <= 2 ? "core" : "application",
    sharedStemTex: scrubBannedMathTokens(qRow.shared_stem_tex ?? ""),
    promptTex: scrubBannedMathTokens(qRow.prompt_tex ?? ""),
    options,
    hintTex,
    casioSkill: casioCode
      ? {
          code: casioCode,
          defaultModel: "580" as const,
        }
      : null,
    solutionVideo,
    hasTwin: true,
    hasExactTwin,
    attemptState: {
      status,
      credit: attempt?.credit ?? 0,
      attemptsCount: attempt?.attemptsCount ?? 0,
      usedHint: Boolean(attempt?.usedHint),
      peekedSolutionBeforeCorrect: Boolean(attempt?.peekedSolutionBeforeCorrect),
      twinCompleted: Boolean(attempt?.twinCompleted),
      lastAnswer: attempt?.lastAnswer ?? null,
      lastDiagnosis: attempt?.lastDiagnosis ?? null,
    },
    explanationTex: revealSolution ? scrubBannedMathTokens(qRow.explanation_tex ?? "") : null,
    correctAnswerDisplay: revealSolution ? correctAnswerDisplay : null,
  };
}

function loadOrInitStepProgressRow(
  db: SqliteDbLike,
  key: {
    studentKey: string;
    courseId: number;
    lessonId: number;
    bankLessonId: number;
    tier: LessonTier;
  }
): any {
  const existing = db
    .prepare(
      `SELECT * FROM student_lesson_step_progress
       WHERE student_key = ? AND course_id = ? AND lesson_id = ? AND tier = ?
       LIMIT 1`
    )
    .get(key.studentKey, key.courseId, key.lessonId, key.tier);
  if (existing) return existing;

  const now = Date.now();
  db.prepare(
    `INSERT INTO student_lesson_step_progress (
      student_key, course_id, lesson_id, bank_lesson_id, tier, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    key.studentKey,
    key.courseId,
    key.lessonId,
    key.bankLessonId,
    key.tier,
    now
  );
  return db
    .prepare(
      `SELECT * FROM student_lesson_step_progress
       WHERE student_key = ? AND course_id = ? AND lesson_id = ? AND tier = ?
       LIMIT 1`
    )
    .get(key.studentKey, key.courseId, key.lessonId, key.tier);
}

/**
 * Tạo tập 5 RPC Actions đóng gói trọn Phòng học 4 bước.
 */
function buildPlayableSolutionVideoUrlV42(
  sv: { id: number; video_blob_key?: unknown; video_url?: unknown },
  viewerTag: string,
  blobs?: { signPathQuery?: (key: string, expiresInSeconds?: number) => string },
): { videoUrl: string; blobKey: string | null } {
  const rawBlobKey = String(sv.video_blob_key ?? "").trim();
  const rawDirectUrl = String(sv.video_url ?? "").trim();
  const dm =
    rawDirectUrl.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
    rawDirectUrl.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
  if (dm?.[1]) {
    return { videoUrl: signDriveMp4StreamUrlV51(`/api/media/drive-mp4/${dm[1]}`, { viewerTag }), blobKey: null };
  }
  if (rawBlobKey) {
    const cleanKey = rawBlobKey.replace(/^\/+/, "").replace(/^media\//, "");
    const encodedPath = `/media/${cleanKey.split("/").map((seg) => encodeURIComponent(seg)).join("/")}`;
    if (typeof blobs?.signPathQuery === "function") {
      try {
        const q = blobs.signPathQuery(cleanKey, 7200);
        if (q) return { videoUrl: `${encodedPath}?${q}`, blobKey: cleanKey };
      } catch {}
    }
    try {
      return {
        videoUrl: signSolutionVideoStreamUrl({ videoId: Number(sv.id), viewerTag }),
        blobKey: cleanKey,
      };
    } catch {
      return { videoUrl: encodedPath, blobKey: cleanKey };
    }
  }
  if (rawDirectUrl) {
    if (rawDirectUrl.startsWith("/api/media/drive-mp4/")) {
      return { videoUrl: signDriveMp4StreamUrlV51(rawDirectUrl, { viewerTag }), blobKey: null };
    }
    if (rawDirectUrl.startsWith("http://") || rawDirectUrl.startsWith("https://") || rawDirectUrl.startsWith("/media/")) {
      return { videoUrl: rawDirectUrl, blobKey: null };
    }
    try {
      return {
        videoUrl: signSolutionVideoStreamUrl({ videoId: Number(sv.id), viewerTag }),
        blobKey: null,
      };
    } catch {
      return { videoUrl: rawDirectUrl.startsWith("/") ? rawDirectUrl : `/${rawDirectUrl}`, blobKey: null };
    }
  }
  return { videoUrl: "", blobKey: null };
}

export function createLessonStudyPlayerActions(
  db: SqliteDbLike,
  options?: {
    manifestPath?: string;
    blobs?: {
      getUrl?: (key: string, opts?: { expiresInSeconds?: number }) => Promise<string>;
      signPathQuery?: (key: string, expiresInSeconds?: number) => string;
    };
  }
) {
  const boot = () => ensureLessonStudyPlayerSchema(db, options?.manifestPath);

  return {
    /**
     * 1. Tải toàn bộ dữ liệu Phòng học 4 bước cho 1 bài học (Ngăn SGK hoặc Ngăn SBT)
     */
    getLessonStudyRoom(input: {
      courseId?: number;
      lessonId?: number;
      bankLessonId?: number;
      tier?: LessonTier;
      accessCode?: string;
      sessionToken?: string;
      ownerPreview?: boolean;
      resolvedStudentId?: number | null;
      tripwireAccessGranted?: boolean;
      freeTrialFirstLesson?: boolean;
    }) {
      boot();
      ensureClassroomV4SchemaAndSeed(db);
      const rawRequestedCourseId = Number(input.courseId ?? 0);
      const tier: LessonTier = input.tier === "sbt" ? "sbt" : "sgk";
      const auth = resolveLearnerAuth(db, input);
      const rawEnrollInfo = resolveCourseEnrollmentTier(db, rawRequestedCourseId, auth);
      const inputStudentGradeHint =
        typeof (input as any)?.studentGrade === "string" ? String((input as any).studentGrade) : null;
      const tripwireResolution = resolveEffectiveStudyCourseIdV4(
        db,
        rawRequestedCourseId,
        auth.studentId,
        inputStudentGradeHint,
      );
      const courseId = tripwireResolution.effectiveCourseId;
      const targetEnrollInfo =
        courseId !== rawRequestedCourseId
          ? resolveCourseEnrollmentTier(db, courseId, {
              ...auth,
              tripwireAccessGranted:
                auth.tripwireAccessGranted || (!rawEnrollInfo.locked && rawEnrollInfo.enrolled),
            })
          : rawEnrollInfo;
      const isFreeTrialFirstLesson = Boolean((input as any)?.freeTrialFirstLesson);
      const enrollInfo =
        !rawEnrollInfo.locked && rawEnrollInfo.enrolled
          ? { ...targetEnrollInfo, locked: false, enrolled: true }
          : isFreeTrialFirstLesson
            ? { ...targetEnrollInfo, locked: false, enrolled: false }
            : targetEnrollInfo;

      if (enrollInfo.locked) {
        return {
          locked: true,
          enrolled: false,
          enrolledTier: enrollInfo.enrolledTier,
          tier,
          message: "Khóa học này cần kích hoạt trước khi vào Phòng học 4 bước.",
        };
      }

      let studentGradeHint = "";
      if (auth.studentId && tableExists(db, "students")) {
        const sCols = getTableColumns(db, "students");
        if (sCols.has("grade")) {
          const sRow = db
            .prepare("SELECT grade FROM students WHERE id = ? LIMIT 1")
            .get(auth.studentId);
          if (sRow?.grade) studentGradeHint = String(sRow.grade);
        }
      }

      const ctx = matchLessonContext(db, {
        courseId,
        lessonId: input.lessonId,
        bankLessonId: input.bankLessonId,
        courseGradeHint: enrollInfo.courseRow?.grade,
        studentGradeHint,
        productKind: enrollInfo.productKind,
        targetSegment: String(enrollInfo.courseRow?.target_segment ?? ""),
      });

      const syllabusSource =
        ctx.courseLessons.length > 0
          ? ctx.courseLessons
          : ctx.fallbackSyllabusRows.length > 0
          ? ctx.fallbackSyllabusRows
          : ctx.bankLesson && tableExists(db, "bank_lessons")
          ? db
              .prepare("SELECT * FROM bank_lessons WHERE grade = ? ORDER BY id ASC")
              .all(ctx.bankLesson.grade)
          : [];

      if (syllabusSource.length === 0 && !ctx.activeCourseLesson && !ctx.bankLesson && !ctx.studyAsset) {
        return {
          locked: false,
          empty: true,
          hasFourStepContent: false,
          enrolled: enrollInfo.enrolled,
          enrolledTier: enrollInfo.enrolledTier,
          productKind: enrollInfo.productKind,
          tier,
          lessonMeta: null,
          step1Lecture: null,
          step2QuickCheck: { score: 0, total: 0, passed: false, cards: [] },
          step3Exercises: {
            solvedCount: 0,
            totalCount: 0,
            twinSolvedCount: 0,
            peekedPendingTwinCount: 0,
            lockedAdvancedCount: 0,
            items: [],
          },
          step4Summary: { masteryPct: 0, lessonCompleted: false, nextLesson: null },
          syllabus: [],
        };
      }

      const resolvedLessonId = Number(
        ctx.activeCourseLesson?.id ??
          ctx.bankLesson?.id ??
          ctx.studyAsset?.bank_lesson_id ??
          ctx.studyAsset?.id ??
          input.lessonId ??
          input.bankLessonId ??
          1
      );
      const resolvedBankLessonId = Number(
        ctx.bankLesson?.id ?? ctx.studyAsset?.bank_lesson_id ?? input.bankLessonId ?? 0
      );

      const progRow = loadOrInitStepProgressRow(db, {
        studentKey: auth.studentKey,
        courseId,
        lessonId: resolvedLessonId,
        bankLessonId: resolvedBankLessonId,
        tier,
      });

      const v4Payload = getCourseV4StudyPayload(db, {
        courseId,
        lessonId: resolvedLessonId,
        lessonTitle: String(
          ctx.activeCourseLesson?.title ??
            ctx.studyAsset?.lesson_title ??
            ctx.bankLesson?.title ??
            "",
        ),
        studentKey: auth.studentKey,
        compactForPlayer: true,
      });
      const v4ActiveBp = v4Payload.activeBlueprint;

      // Step 1: Video + SceneTimeline + One-Page PDF
      // 1) Kiểm tra đường dẫn tĩnh /lesson-videos/... có tồn tại thật trên ổ đĩa không (tránh trả link 404 chết làm đen khung phát!)
      const normalizeAndVerifyDirectVideoUrl = (rawCandidate?: unknown): string => {
        const raw = String(rawCandidate ?? "").trim();
        if (!raw) return "";
        const dm =
          raw.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
          raw.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
        if (dm?.[1]) return `/api/media/drive-mp4/${dm[1]}`;
        if (raw.startsWith("/lesson-videos/") || raw.startsWith("lesson-videos/")) {
          const rel = raw.replace(/^\/+/, "").replace(/^lesson-videos\//, "");
          const baseName = path.basename(rel);
          const diskCandidates = [
            path.join("/srv/hoc-toan/blobs/lesson-videos", rel),
            path.join("/srv/hoc-toan/blobs/lesson-videos", baseName),
            path.resolve(process.cwd(), "blobs/lesson-videos", rel),
            path.resolve(process.cwd(), "public/lesson-videos", rel),
          ];
          const existsOnDisk = diskCandidates.some((p) => {
            try {
              return fs.existsSync(p) && fs.statSync(p).isFile() && fs.statSync(p).size >= 10_000;
            } catch {
              return false;
            }
          });
          return existsOnDisk ? (raw.startsWith("/") ? raw : `/${raw}`) : "";
        }
        return raw;
      };

      // 2) Tự động tìm video MP4 thực chiến (HTTP 206) từ kho 13.800+ solution_videos khớp đúng Bài học / Chủ đề / Kỳ thi
      const resolveMatchedRealVideosForLesson = (): Array<{ id: number; title: string; videoUrl: string }> => {
        if (!tableExists(db, "solution_videos")) return [];
        const svCols = getTableColumns(db, "solution_videos");
        const hasBlob = svCols.has("video_blob_key");
        const hasVis = svCols.has("visibility");
        const hasBankLesson = svCols.has("bank_lesson_id");
        const hasBankQ = svCols.has("bank_question_id");
        const hasKind = svCols.has("kind");
        const hasTrack = svCols.has("track");
        const mediaWhere = hasBlob
          ? "(COALESCE(sv.video_blob_key, '') != '' OR COALESCE(sv.video_url, '') != '')"
          : "COALESCE(sv.video_url, '') != ''";
        const visWhere = hasVis ? "AND COALESCE(sv.visibility, 'public') = 'public'" : "";

        const blobSelCols = hasBlob ? "sv.id, sv.title, sv.video_blob_key, sv.video_url" : "sv.id, sv.title, sv.video_url";
        const found: Array<{ id: number; title: string; videoUrl: string; _blobKey?: string | null }> = [];
        const seenIds = new Set<number>();
        const pushRows = (rows: any[]) => {
          for (const r of rows) {
            const vid = Number(r?.id ?? 0);
            if (!vid || seenIds.has(vid)) continue;
            const built = buildPlayableSolutionVideoUrlV42(r, "lesson-study", options?.blobs);
            if (!built.videoUrl) continue;
            seenIds.add(vid);
            found.push({
              id: vid,
              title: scrubBannedMathTokens(String(r.title || "Video bài giảng & chữa mẫu thực chiến")),
              videoUrl: built.videoUrl,
              _blobKey: built.blobKey,
            });
            if (found.length >= 5) break;
          }
        };

        try {
          // Ưu tiên A: Video gắn trực tiếp bank_lesson_id của bài học
          if (resolvedBankLessonId > 0 && hasBankLesson) {
            const orderByKind = hasKind
              ? "CASE WHEN sv.kind = 'lesson_lecture' THEN 0 ELSE 1 END, sv.id DESC"
              : "sv.id DESC";
            const directRows = db
              .prepare(
                `SELECT ${blobSelCols} FROM solution_videos sv WHERE sv.bank_lesson_id = ? AND ${mediaWhere} ${visWhere} ORDER BY ${orderByKind} LIMIT 5`,
              )
              .all(resolvedBankLessonId);
            pushRows(directRows);
          }

          // Ưu tiên B: Video khớp theo tên bài học & khối lớp qua bank_questions
          const activeTitle = String(
            v4ActiveBp?.title ??
              ctx.activeCourseLesson?.title ??
              ctx.studyAsset?.lesson_title ??
              ctx.bankLesson?.title ??
              "",
          ).trim();
          const coreTitle = activeTitle
            .replace(/^(?:CĐ\d+\s*[-–·]\s*)?(?:Bài|Chủ đề|Chuyên đề|Module)\s*\d+[A-Za-z]?\s*[.:–-]\s*/i, "")
            .trim();
          const gradeNum =
            resolveGradeNumberFromHints(
              String(enrollInfo.courseRow?.target_segment ?? ""),
              enrollInfo.courseRow?.grade,
              studentGradeHint,
            ) ?? 12;
          const gradeLabelExact = `Lớp ${gradeNum}`;

          if (found.length < 5 && hasBankQ && tableExists(db, "bank_questions")) {
            if (activeTitle) {
              const exactLessonRows = db
                .prepare(
                  `SELECT ${blobSelCols}
                   FROM solution_videos sv
                   JOIN bank_questions bq ON bq.id = sv.bank_question_id
                   WHERE bq.grade IN (?, ?)
                     AND bq.lesson = ?
                     AND ${mediaWhere} ${visWhere}
                   ORDER BY sv.id DESC LIMIT 5`,
                )
                .all(gradeLabelExact, String(gradeNum), activeTitle);
              pushRows(exactLessonRows);
            }
            if (found.length < 5 && coreTitle.length >= 4) {
              const likeRows = db
                .prepare(
                  `SELECT ${blobSelCols}
                   FROM solution_videos sv
                   JOIN bank_questions bq ON bq.id = sv.bank_question_id
                   WHERE bq.grade IN (?, ?)
                     AND (bq.lesson LIKE ? OR sv.title LIKE ?)
                     AND ${mediaWhere} ${visWhere}
                   ORDER BY sv.id DESC LIMIT 5`,
                )
                .all(gradeLabelExact, String(gradeNum), `%${coreTitle}%`, `%${coreTitle}%`);
              pushRows(likeRows);
            }
          }

          // Ưu tiên C: Khóa luyện đề chuyên biệt (TN THPT / V-ACT / H-SCA / Digital SAT) -> khớp theo track + từ khóa chuyên đề con
          if (found.length < 5) {
            const cKey = String(v4Payload.canonicalKey || "");
            const bpCode = String(v4ActiveBp?.lessonCode || "").toUpperCase();
            const trackCondSql =
              cKey === "hsca_2027"
                ? "(LOWER(COALESCE(sv.kind, '')) = 'hsca' OR sv.track LIKE '%H-SCA%' OR sv.track LIKE '%HSCA%' OR sv.title LIKE '%H-SCA%' OR sv.title LIKE '%HSCA%' OR sv.title LIKE '%ĐHSP%')"
                : cKey === "vact_2027"
                  ? "(LOWER(COALESCE(sv.kind, '')) = 'vact' OR sv.track LIKE '%V-ACT%' OR sv.track LIKE '%VACT%' OR sv.title LIKE '%V-ACT%' OR sv.title LIKE '%VACT%')"
                  : cKey === "digital_sat_800"
                    ? "(LOWER(COALESCE(sv.kind, '')) = 'sat' OR sv.track LIKE '%SAT%' OR sv.title LIKE '%Digital SAT%' OR sv.title LIKE '%SAT Math%' OR sv.title LIKE '%[SAT%')"
                    : cKey.startsWith("tn_")
                      ? "(sv.track LIKE '%THPT%' OR sv.title LIKE '%THPT%')"
                      : "";
            if (trackCondSql && (hasTrack || hasKind)) {
              const subKwMap: Record<string, string[]> = {
                VACT27_B01_LOGIC_SAP_XEP: ["logic", "sắp xếp", "mệnh đề", "chia nhóm"],
                VACT27_B02_PHAN_TICH_SO_LIEU: ["số liệu", "biểu đồ", "phần trăm", "sản lượng"],
                VACT27_B03_DAI_SO_MU_LOGA: ["lôgarit", "mũ", "lãi", "cấp số"],
                VACT27_B04_DAO_HAM_QUY_HOACH: ["đạo hàm", "cực trị", "lợi nhuận", "lớn nhất"],
                VACT27_B05_TICH_PHAN_OXY_OXYZ: ["tích phân", "oxyz", "mặt cầu", "vận tốc"],
                VACT27_B06_XAC_SUAT_THONG_KE_2DONG: ["xác suất", "tổ hợp", "tứ phân vị", "trung vị"],
                HSCA27_B01_GIAI_TICH_CHUYEN_SAU: ["đạo hàm", "cực trị", "tích phân", "nguyên hàm"],
                HSCA27_B02_HINH_CONIC_KHONG_GIAN_OXYZ: ["elip", "parabol", "oxyz", "chóp", "mặt phẳng"],
                HSCA27_B03_TO_HOP_BAYES_THONG_KE_DO_THI: ["xác suất", "tổ hợp", "nhị thức", "tứ phân vị"],
                HSCA27_B04_MO_HINH_NGU_LIEU_TONG_HOP: ["mô hình", "thời gian", "nồng độ", "vận tốc"],
                HSCA27_B05_NHIEU_DAP_AN_VA_DIEN_SO: ["tham số", "nghiệm", "giá trị"],
                SAT800_B01_DOMAIN1_ALGEBRA: ["linear", "system", "slope", "inequality"],
                SAT800_B02_DOMAIN2_ADVANCED_MATH: ["quadratic", "parabola", "vertex", "exponential"],
                SAT800_B03_DOMAIN3_DATA_ANALYSIS: ["percent", "mean", "median", "probability"],
                SAT800_B04_DOMAIN4_GEOMETRY_TRIG: ["circle", "triangle", "angle", "radius"],
                SAT800_B05_DESMOS_BLUEBOOK_SPR: ["desmos", "constant", "equivalent", "function"],
              };
              const subKws = subKwMap[bpCode] ?? [];
              const poolRows = db
                .prepare(
                  `SELECT ${blobSelCols}${hasBankQ && tableExists(db, "bank_questions") ? ", (SELECT bq.prompt_tex FROM bank_questions bq WHERE bq.id = sv.bank_question_id LIMIT 1) AS q_prompt" : ""}
                   FROM solution_videos sv
                   WHERE ${trackCondSql}
                     AND ${mediaWhere} ${visWhere}
                   ORDER BY sv.id DESC LIMIT 60`,
                )
                .all();
              if (subKws.length > 0 && poolRows.length > 5) {
                const subMatched = poolRows.filter((r: any) => {
                  const hay = `${r.title ?? ""} ${r.q_prompt ?? ""}`.toLowerCase();
                  return subKws.some((k) => hay.includes(k));
                });
                if (subMatched.length > 0) pushRows(subMatched.slice(0, 5));
              }
              if (found.length < 5) {
                const offset = (Number(v4ActiveBp?.position ?? 1) - 1) * 3;
                pushRows(poolRows.slice(offset, offset + 5));
                if (found.length < 5) pushRows(poolRows.slice(0, 5));
              }
            }
          }

          // Ưu tiên A0: Video chữa trực tiếp các câu hỏi (bank_question_id) có trong mandatoryPack của bài học này
          if (found.length < 5 && hasBankQ && Array.isArray(v4ActiveBp?.mandatoryPack)) {
            const bpQids = v4ActiveBp.mandatoryPack
              .map((q: any) => Number(q?.bankQuestionId ?? q?.id ?? 0))
              .filter((n: number) => Number.isFinite(n) && n > 0);
            if (bpQids.length > 0) {
              const ph = bpQids.map(() => "?").join(", ");
              const packVidRows = db
                .prepare(
                  `SELECT ${blobSelCols}
                   FROM solution_videos sv
                   WHERE sv.bank_question_id IN (${ph})
                     AND ${mediaWhere} ${visWhere}
                   ORDER BY sv.id DESC LIMIT 5`,
                )
                .all(...bpQids);
              pushRows(packVidRows);
            }
          }

          // Ưu tiên D: CHỈ khi bài học chưa có Video Lý thuyết chính riêng (v4ActiveBp.videoUrl) thì mới lấy đúng 1 video mẫu CÙNG KHỐI LỚP
          // (TUYỆT ĐỐI cấm lấy video đề ôn CK1/CK2/GK1/GK2/THPT của trường và TUYỆT ĐỐI xóa bỏ fallback toàn cục khác khối lớp!)
          const hasDedicatedBlueprintVideo = Boolean(
            normalizeAndVerifyDirectVideoUrl(v4ActiveBp?.videoUrl) ||
              normalizeAndVerifyDirectVideoUrl(ctx.activeCourseLesson?.video_url) ||
              normalizeAndVerifyDirectVideoUrl(ctx.activeCourseLesson?.videoUrl),
          );
          if (found.length === 0 && !hasDedicatedBlueprintVideo && hasBankQ && tableExists(db, "bank_questions")) {
            const gradeFallbackRows = db
              .prepare(
                `SELECT ${blobSelCols}
                 FROM solution_videos sv
                 JOIN bank_questions bq ON bq.id = sv.bank_question_id
                 WHERE bq.grade IN (?, ?)
                   AND COALESCE(sv.title, '') NOT LIKE '%CK1%'
                   AND COALESCE(sv.title, '') NOT LIKE '%CK2%'
                   AND COALESCE(sv.title, '') NOT LIKE '%GK1%'
                   AND COALESCE(sv.title, '') NOT LIKE '%GK2%'
                   AND COALESCE(sv.title, '') NOT LIKE '%Cuối kỳ%'
                   AND COALESCE(sv.title, '') NOT LIKE '%Giữa kỳ%'
                   AND COALESCE(sv.title, '') NOT LIKE '%THPT %'
                   AND ${mediaWhere} ${visWhere}
                 ORDER BY sv.id DESC LIMIT 1`,
              )
              .all(gradeLabelExact, String(gradeNum));
            pushRows(gradeFallbackRows);
          }
        } catch {
          // ignore fallback query issues on minimal test schemas
        }
        return found;
      };

      const rawMatchedLessonVideos = resolveMatchedRealVideosForLesson();
      const verifiedAdminBpVideo = normalizeAndVerifyDirectVideoUrl(v4ActiveBp?.videoUrl);
      const verifiedCourseLessonVideo =
        normalizeAndVerifyDirectVideoUrl(ctx.activeCourseLesson?.video_url) ||
        normalizeAndVerifyDirectVideoUrl(ctx.activeCourseLesson?.videoUrl);
      const verifiedLectureRowVideo = ctx.lectureVideoRow?.id
        ? buildPlayableSolutionVideoUrlV42(ctx.lectureVideoRow, "lesson-study", options?.blobs).videoUrl
        : normalizeAndVerifyDirectVideoUrl(ctx.lectureVideoRow?.video_url);
      const verifiedAssetVideo = normalizeAndVerifyDirectVideoUrl(ctx.studyAsset?.video_url);

      // V5.1: Áp dụng bảng đánh dấu O(1) của Admin (course_room_item_bindings_v5) + ký HMAC cho mọi URL /api/media/drive-mp4/
      const signRoomVideoUrl = (u: string): string => {
        const clean = String(u ?? "").trim();
        if (!clean) return "";
        return clean.startsWith("/api/media/drive-mp4/") || clean.includes("drive.google.com")
          ? signDriveMp4StreamUrlV51(clean, { viewerTag: auth.studentKey || "guest-room" })
          : clean;
      };
      const roomBindingsV51 = loadRoomItemBindingsForLessonV51(db, courseId, resolvedLessonId);

      const v4PartVideosPlayableRaw = Array.isArray((v4ActiveBp as any)?.partVideos)
        ? ((v4ActiveBp as any).partVideos as any[])
            .map((pv, idx, arr) => {
              const pIdx = Number(pv.partIndex ?? idx + 1);
              const tParts = Number(pv.totalParts ?? arr.length);
              const bindKey = `video::part:${pIdx}`;
              if (roomBindingsV51.unselectedKeys.has(bindKey)) return null;
              const rep = roomBindingsV51.replacementsByKey.get(bindKey);
              const rawTargetUrl = rep?.urlOverride ? rep.urlOverride : pv?.videoUrl;
              const verifiedUrl = normalizeAndVerifyDirectVideoUrl(rawTargetUrl);
              if (!verifiedUrl) return null;
              const rawCleanTitle = scrubBannedMathTokens(
                String(rep?.titleSnapshot || pv.title || v4ActiveBp?.title || "Bài giảng"),
              );
              return {
                id: -(idx + 1),
                itemKey: `part:${pIdx}`,
                partIndex: pIdx,
                totalParts: tParts,
                videoCode: String(pv.videoCode ?? `P${idx + 1}`),
                title: deduplicatePartVideoTitleV51(rawCleanTitle, pIdx, tParts),
                videoUrl: signRoomVideoUrl(verifiedUrl),
                durationSec: Number(pv.durationSec ?? 0),
                sceneTimeline: Array.isArray(pv.sceneTimeline) ? pv.sceneTimeline : [],
              };
            })
            .filter(Boolean) as Array<{
            id: number;
            itemKey: string;
            partIndex: number;
            totalParts: number;
            videoCode: string;
            title: string;
            videoUrl: string;
            durationSec: number;
            sceneTimeline: SceneTimelineItem[];
          }>
        : [];
      const v4PartVideosPlayable = v4PartVideosPlayableRaw;

      const primaryMainBlocked = roomBindingsV51.unselectedKeys.has("video::main:1");
      const primaryMainRep = roomBindingsV51.replacementsByKey.get("video::main:1");
      const rawPrimaryCandidate = primaryMainBlocked
        ? ""
        : (primaryMainRep?.urlOverride
            ? normalizeAndVerifyDirectVideoUrl(primaryMainRep.urlOverride)
            : "") ||
          verifiedAdminBpVideo ||
          verifiedCourseLessonVideo ||
          verifiedLectureRowVideo ||
          "";
      const signedPrimaryCandidate = signRoomVideoUrl(rawPrimaryCandidate);

      const primaryLectureUrl = String(
        v4PartVideosPlayable[0]?.videoUrl || signedPrimaryCandidate || "",
      );

      // V5.1 (#3): Chặn TUYỆT ĐỐI video CK1/GK1/HK1 ("CK1 Toán 11 THPT Tây Ninh...") rò vào Bước 1!
      // Khi bài học đã có bộ partVideos hoặc bài giảng chính riêng (primaryLectureUrl), CHỈ hiển thị đúng các video bài giảng đó
      // cộng với các video phụ mà Admin chủ động tích chọn bổ sung trong course_room_item_bindings_v5!
      const adminExtraVideos = roomBindingsV51.selectedExtraBindings
        .filter((b) => b.itemKind === "video")
        .map((b, idx) => {
          let url = b.urlOverride ? normalizeAndVerifyDirectVideoUrl(b.urlOverride) : "";
          let title = b.titleSnapshot || `Video bổ sung #${idx + 1}`;
          if (!url && b.refId > 0 && tableExists(db, "solution_videos")) {
            const sv = db.prepare("SELECT * FROM solution_videos WHERE id = ? LIMIT 1").get(b.refId);
            if (sv) {
              url = buildPlayableSolutionVideoUrlV42(sv, "admin-extra", options?.blobs).videoUrl;
              title = scrubBannedMathTokens(String(b.titleSnapshot || sv.title || title));
            }
          }
          if (!url) return null;
          return {
            id: b.refId > 0 ? b.refId : -(100 + idx),
            itemKey: b.itemKey,
            title,
            videoUrl: signRoomVideoUrl(url),
          };
        })
        .filter(Boolean) as Array<{ id: number; itemKey: string; title: string; videoUrl: string }>;

      const cleanFallbackVideos = rawMatchedLessonVideos
        .filter(
          (v) =>
            v.videoUrl &&
            !isLeakedSchoolSemesterVideoTitleV51(v.title) &&
            !roomBindingsV51.unselectedKeys.has(`video::sv:${v.id}`),
        )
        .map((v) => ({
          ...v,
          itemKey: `sv:${v.id}`,
          title: deduplicatePartVideoTitleV51(v.title),
          videoUrl: signRoomVideoUrl(v.videoUrl),
        }));

      const matchedLessonVideos =
        v4PartVideosPlayable.length > 0
          ? [
              ...v4PartVideosPlayable.map((pv) => ({
                id: pv.id,
                itemKey: pv.itemKey,
                title: pv.title,
                videoUrl: pv.videoUrl,
                durationSec: pv.durationSec,
                sceneTimeline: pv.sceneTimeline,
              })),
              ...adminExtraVideos,
            ]
          : primaryLectureUrl
          ? [
              {
                id: -1,
                itemKey: "main:1",
                title: deduplicatePartVideoTitleV51(
                  scrubBannedMathTokens(
                    String(
                      primaryMainRep?.titleSnapshot ||
                        v4ActiveBp?.title ||
                        ctx.activeCourseLesson?.title ||
                        "Lý thuyết trọng tâm",
                    ),
                  ),
                ),
                videoUrl: primaryLectureUrl,
              },
              ...adminExtraVideos,
            ]
          : [...cleanFallbackVideos, ...adminExtraVideos];

      const videoUrl = String(
        primaryLectureUrl ||
          matchedLessonVideos[0]?.videoUrl ||
          verifiedAssetVideo ||
          ""
      );
      const rawTimeline: SceneTimelineItem[] =
        v4ActiveBp?.sceneTimeline && v4ActiveBp.sceneTimeline.length > 0
          ? v4ActiveBp.sceneTimeline
          : safeJsonParse<SceneTimelineItem[]>(ctx.studyAsset?.scene_timeline_json, []);
      const durationSec = Number(
        ctx.studyAsset?.duration_sec ??
          (ctx.activeCourseLesson?.duration_minutes
            ? Number(ctx.activeCourseLesson.duration_minutes) * 60
            : 0)
      );
      const sceneTimeline: SceneTimelineItem[] =
        rawTimeline.length > 0
          ? rawTimeline
          : videoUrl && durationSec > 60
          ? [
              {
                scene: 1,
                label: "Khởi động & Lý thuyết cốt lõi",
                startSec: 0,
                endSec: Math.round(durationSec * 0.35),
                durationSec: Math.round(durationSec * 0.35),
              },
              {
                scene: 2,
                label: "Ví dụ mẫu & Kỹ thuật giải",
                startSec: Math.round(durationSec * 0.35),
                endSec: Math.round(durationSec * 0.78),
                durationSec: Math.round(durationSec * 0.43),
              },
              {
                scene: 3,
                label: "Chốt công thức & Lưu ý tránh bẫy",
                startSec: Math.round(durationSec * 0.78),
                endSec: durationSec,
                durationSec: Math.round(durationSec * 0.22),
              },
            ]
          : [];

      const basePdfInfo = resolvePdfUrls(ctx.studyAsset);
      const pdfInfo =
        v4ActiveBp?.pdfOnePageUrl && v4ActiveBp.pdfOnePageUrl.trim()
          ? {
              ...basePdfInfo,
              hasPdf: true,
              pdfUrl: v4ActiveBp.pdfOnePageUrl.trim(),
            }
          : basePdfInfo;
      const keyFormulasTex = (
        v4ActiveBp?.keyFormulasTex && v4ActiveBp.keyFormulasTex.length > 0
          ? v4ActiveBp.keyFormulasTex
          : safeJsonParse<string[]>(ctx.studyAsset?.key_formulas_json, [])
      ).map((f) => scrubBannedMathTokens(f));

      // Step 2: Khảo Lý Thuyết (2-3 câu hỏi định nghĩa / điều kiện công thức / bẫy lý thuyết, tách biệt khỏi bài tập Bước 3)
      const quickDeckFull = buildQuickCheckDeck(db, ctx, v4ActiveBp);
      const quickCheckUsedBankIds = new Set<number>();
      for (const qc of quickDeckFull) {
        if (qc.id.startsWith("bq_")) {
          quickCheckUsedBankIds.add(Number(qc.id.slice(3)));
        }
      }
      const savedQcAnswers = safeJsonParse<Record<string, number>>(
        progRow.quick_check_answers_json,
        {}
      );
      const qcAlreadyAttempted = Object.keys(savedQcAnswers).length > 0;
      const quickCheckCards = quickDeckFull.map((c) => ({
        id: c.id,
        source: c.source,
        promptTex: c.promptTex,
        options: c.options,
        selectedIndex:
          typeof savedQcAnswers[c.id] === "number" ? savedQcAnswers[c.id] : null,
        correctIndex: qcAlreadyAttempted ? c.correctIndex : null,
        formulaTex: qcAlreadyAttempted ? c.formulaTex ?? "" : undefined,
        tipTex: qcAlreadyAttempted ? c.tipTex ?? "" : undefined,
      }));

      // Step 3: Exercises Tray
      const attemptsMap = safeJsonParse<Record<string, ExerciseAttemptRecord>>(
        progRow.exercise_attempts_json,
        {}
      );
      const tierDisplayMetaV51 = resolveTierDisplayMetaV51({
        tier,
        productKind: enrollInfo.productKind,
        targetSegment: enrollInfo.courseRow?.target_segment,
        courseTitle: enrollInfo.courseRow?.title,
      });

      const exBundleRaw = loadLessonExercisesForTier(db, {
        bankLesson: ctx.bankLesson,
        activeCourseLesson: ctx.activeCourseLesson,
        studyAsset: ctx.studyAsset,
        tier,
        enrolledTier: enrollInfo.enrolledTier,
        productKind: enrollInfo.productKind,
        quickCheckIds: quickCheckUsedBankIds,
        v4ActiveBp,
        enableEssayMode: v4Payload.enableEssayMode !== false,
      } as any);

      // V5.1 (Row 2): Áp dụng Admin click bỏ chọn / thay thế / bổ sung từng câu hỏi trực tiếp cho Phòng học!
      const filteredBundleItems = exBundleRaw.items
        .map((q: any) => {
          const qKey = `q:${q.id}`;
          if (roomBindingsV51.unselectedKeys.has(`question::${qKey}`)) return null;
          const rep = roomBindingsV51.replacementsByKey.get(`question::${qKey}`);
          if (rep && rep.refId > 0 && tableExists(db, "bank_questions")) {
            const repRow = db.prepare("SELECT * FROM bank_questions WHERE id = ? LIMIT 1").get(rep.refId);
            if (repRow) {
              return {
                ...repRow,
                _sourceKind: "bank",
                _itemKeyV51: qKey,
                _tierBadgePrefixV51: tierDisplayMetaV51.badgePrefix,
              };
            }
          }
          return {
            ...q,
            _itemKeyV51: qKey,
            _tierBadgePrefixV51: tierDisplayMetaV51.badgePrefix,
          };
        })
        .filter(Boolean) as any[];

      const extraAdminQuestions = roomBindingsV51.selectedExtraBindings
        .filter((b) => b.itemKind === "question" && b.tier === tier && b.refId > 0 && tableExists(db, "bank_questions"))
        .map((b) => {
          const row = db.prepare("SELECT * FROM bank_questions WHERE id = ? LIMIT 1").get(b.refId);
          if (!row) return null;
          return {
            ...row,
            _sourceKind: "bank",
            _itemKeyV51: b.itemKey,
            _tierBadgePrefixV51: tierDisplayMetaV51.badgePrefix,
          };
        })
        .filter(Boolean) as any[];

      const seenExIds = new Set<number>();
      const finalRawExItems: any[] = [];
      for (const item of [...filteredBundleItems, ...extraAdminQuestions]) {
        const nid = Number(item.id);
        if (seenExIds.has(nid)) continue;
        seenExIds.add(nid);
        finalRawExItems.push(item);
      }
      const exBundle = {
        items: finalRawExItems,
        lockedAdvancedCount: exBundleRaw.lockedAdvancedCount,
      };

      const exercises = exBundle.items.map((q, idx) => {
        const enrichedQ = enrichQuestionForClient(
          db,
          q,
          idx,
          ctx.studyAsset,
          tier,
          attemptsMap[String(q.id)]
        );
        if (enrichedQ?.solutionVideo?.videoUrl) {
          enrichedQ.solutionVideo.videoUrl = signRoomVideoUrl(enrichedQ.solutionVideo.videoUrl);
        }
        enrichedQ.itemKeyV51 = q._itemKeyV51 ?? `q:${enrichedQ.questionId}`;
        return enrichedQ;
      });

      // Recompute accurate mastery snapshot
      const mastery = computeStepMastery({
        hasVideo: Boolean(videoUrl),
        maxVideoPct: Number(progRow.max_video_pct ?? 0),
        videoCompleted: Number(progRow.video_completed ?? 0) === 1,
        quickCheckTotal: quickCheckCards.length,
        quickCheckScore: Number(progRow.quick_check_score ?? 0),
        quickCheckPassed: Number(progRow.quick_check_passed ?? 0) === 1,
        exercisesTotal: exercises.length,
        attemptsMap,
      });

      db.prepare(
        `UPDATE student_lesson_step_progress
         SET quick_check_total = ?, exercises_total_count = ?, exercises_solved_count = ?,
             twin_solved_count = ?, mastery_pct = ?, lesson_completed = ?
         WHERE id = ?`
      ).run(
        quickCheckCards.length,
        exercises.length,
        mastery.exercisesSolvedCount,
        mastery.twinSolvedCount,
        mastery.masteryPct,
        mastery.lessonCompleted ? 1 : 0,
        progRow.id
      );

      // Build Syllabus Tree across course lessons (or grade bank_lessons / lesson_study_assets when standalone/SGK)
      const allProgressRows = db
        .prepare(
          `SELECT lesson_id, video_completed, quick_check_passed, exercises_solved_count,
                  exercises_total_count, mastery_pct, lesson_completed
           FROM student_lesson_step_progress
           WHERE student_key = ? AND course_id = ? AND tier = ?`
        )
        .all(auth.studentKey, courseId, tier);
      const progByLesson = new Map<number, any>(
        allProgressRows.map((r: any) => [Number(r.lesson_id), r])
      );

      const syllabusItems = syllabusSource.map((item: any, idx: number) => {
        const lid = Number(item.id);
        const p =
          lid === resolvedLessonId
            ? {
                video_completed: Number(progRow.video_completed ?? 0),
                quick_check_passed: Number(progRow.quick_check_passed ?? 0),
                exercises_solved_count: mastery.exercisesSolvedCount,
                exercises_total_count: exercises.length,
                mastery_pct: mastery.masteryPct,
                lesson_completed: mastery.lessonCompleted ? 1 : 0,
              }
            : progByLesson.get(lid);
        return {
          lessonId: lid,
          orderIndex: idx + 1,
          chapterTitle: scrubBannedMathTokens(
            item.chapter ?? ctx.studyAsset?.chapter_title ?? "Lộ trình bài học"
          ),
          title: scrubBannedMathTokens(item.title ?? `Bài ${idx + 1}`),
          videoCompleted: Number(p?.video_completed ?? 0) === 1,
          quickCheckPassed: Number(p?.quick_check_passed ?? 0) === 1,
          exercisesSolvedCount: Number(p?.exercises_solved_count ?? 0),
          exercisesTotalCount: Number(p?.exercises_total_count ?? 0),
          masteryPct: Number(p?.mastery_pct ?? 0),
          lessonCompleted: Number(p?.lesson_completed ?? 0) === 1,
        };
      });

      const currentIdx = syllabusItems.findIndex((s) => s.lessonId === resolvedLessonId);
      const nextLesson =
        currentIdx >= 0 && currentIdx + 1 < syllabusItems.length
          ? syllabusItems[currentIdx + 1]
          : null;

      const casioCodes = safeJsonParse<string[]>(
        ctx.studyAsset?.casio_skill_codes_json,
        []
      );

      return {
        locked: false,
        empty: syllabusItems.length === 0,
        hasFourStepContent: syllabusItems.length > 0,
        enrolled: enrollInfo.enrolled,
        enrolledTier: enrollInfo.enrolledTier,
        productKind: enrollInfo.productKind,
        tier,
        lessonMeta: {
          courseId,
          lessonId: resolvedLessonId,
          bankLessonId: resolvedBankLessonId,
          lessonCode: String(ctx.studyAsset?.lesson_code ?? ""),
          knowledgeNodeCode: String(ctx.studyAsset?.knowledge_node_code ?? ""),
          gradeLabel: String(
            ctx.studyAsset?.grade_label ??
              ctx.bankLesson?.grade ??
              enrollInfo.courseRow?.grade ??
              "Lớp 12"
          ),
          chapterNumber: ctx.studyAsset?.chapter_number ?? null,
          chapterTitle: scrubBannedMathTokens(
            ctx.studyAsset?.chapter_title ?? ctx.bankLesson?.chapter ?? ""
          ),
          title: scrubBannedMathTokens(
            ctx.activeCourseLesson?.title ??
              ctx.studyAsset?.lesson_title ??
              ctx.bankLesson?.title ??
              "Bài học"
          ),
          displayTitle: scrubBannedMathTokens(
            ctx.studyAsset?.display_title ??
              ctx.activeCourseLesson?.title ??
              ctx.bankLesson?.title ??
              "Bài học"
          ),
          sgkPages: String(ctx.studyAsset?.sgk_pages ?? ""),
          isElectiveChuyenDe: Number(ctx.studyAsset?.is_elective_chuyen_de ?? 0) === 1,
          summary: scrubBannedMathTokens(
            ctx.activeCourseLesson?.summary ?? ctx.studyAsset?.summary ?? ""
          ),
          relatedCasioSkillCodes: casioCodes,
        },
        step1Lecture: {
          videoUrl,
          partVideos: v4PartVideosPlayable,
          relatedVideos: matchedLessonVideos,
          lectureVideoId:
            ctx.lectureVideoRow?.id
              ? Number(ctx.lectureVideoRow.id)
              : matchedLessonVideos[0]?.id ?? null,
          durationSec,
          resumeSec: Number(progRow.last_video_sec ?? 0),
          maxWatchedPct: Number(progRow.max_video_pct ?? 0),
          videoCompleted: Number(progRow.video_completed ?? 0) === 1,
          sceneTimeline,
          onePageSheet: {
            ...pdfInfo,
            pdfOpened: Number(progRow.pdf_opened ?? 0) === 1,
            keyFormulasTex,
          },
        },
        step2QuickCheck: {
          total: quickCheckCards.length,
          score: Number(progRow.quick_check_score ?? 0),
          passed: Number(progRow.quick_check_passed ?? 0) === 1,
          attempted: qcAlreadyAttempted,
          cards: quickCheckCards,
        },
        step3Exercises: {
          tier,
          tierLabel: tierDisplayMetaV51.shortLabel,
          tierBadgePrefix: tierDisplayMetaV51.badgePrefix,
          tierProvenanceLabel: tierDisplayMetaV51.provenanceSourceLabel,
          tierLabelsV51: {
            sgk: "Mức 1: Cơ bản",
            sbt: "Mức 2: Thực chiến",
          },
          totalCount: exercises.length,
          solvedCount: mastery.exercisesSolvedCount,
          twinSolvedCount: mastery.twinSolvedCount,
          peekedPendingTwinCount: mastery.peekedPendingTwinCount,
          lockedAdvancedCount: exBundle.lockedAdvancedCount,
          items: exercises,
        },
        step4Summary: {
          masteryPct: mastery.masteryPct,
          passThresholdPct: 70,
          lessonCompleted: mastery.lessonCompleted,
          nextLesson: isFreeTrialFirstLesson ? null : nextLesson,
        },
        syllabus: isFreeTrialFirstLesson ? syllabusItems.slice(0, 1) : syllabusItems,
        isFreeTrialFirstLesson,
        redirectedFromTripwire: tripwireResolution.redirectedFromTripwire,
        requestedCourseId: rawRequestedCourseId,
        effectiveCourseId: courseId,
        v4: v4Payload,
        v5Adaptive: (() => {
          try {
            if (courseId <= 0) return null;
            const dash = getCourseAdaptiveDashboardV5(db, {
              courseId,
              studentId: auth.studentId,
              guestKey: auth.studentKey,
            });
            const activeCode = String(v4ActiveBp?.lessonCode ?? ctx.studyAsset?.lesson_code ?? "");
            const activeTopicAdaptive =
              dash.topicsBySyllabusOrder.find(
                (t: any) =>
                  (activeCode && t.lessonCode === activeCode) ||
                  (resolvedLessonId > 0 && t.lessonId === resolvedLessonId),
              ) ?? null;
            return {
              ...dash,
              needsDiagnosticGate: !dash.hasAnyDiagnostic && !isFreeTrialFirstLesson && !auth.isTeacherPreview,
              activeTopicAdaptive,
            };
          } catch {
            return null;
          }
        })(),
      };
    },

    /**
     * 2. Ghi nhận tiến độ xem Video phân cảnh (tự tích xanh ở mốc >= 80%) & mở Phiếu PDF 1 trang
     */
    recordLessonStudyMedia(input: {
      courseId?: number;
      lessonId: number;
      bankLessonId?: number;
      tier?: LessonTier;
      eventKind: "video_progress" | "pdf_open";
      currentTimeSec?: number;
      watchedPct?: number;
      accessCode?: string;
      sessionToken?: string;
      ownerPreview?: boolean;
      resolvedStudentId?: number | null;
      tripwireAccessGranted?: boolean;
    }) {
      boot();
      const courseId = Number(input.courseId ?? 0);
      const lessonId = Number(input.lessonId);
      const bankLessonId = Number(input.bankLessonId ?? 0);
      const tier: LessonTier = input.tier === "sbt" ? "sbt" : "sgk";
      const auth = resolveLearnerAuth(db, input);
      if (!auth.authenticated && !auth.isTeacherPreview) {
        throw new Error("Hãy đăng nhập tài khoản học sinh để lưu tiến độ học bài.");
      }
      if (courseId > 0) {
        const enrollInfo = resolveCourseEnrollmentTier(db, courseId, auth);
        if (enrollInfo.locked) {
          throw new Error("Khóa học này cần kích hoạt trước khi vào Phòng học 4 bước.");
        }
      }

      const progRow = loadOrInitStepProgressRow(db, {
        studentKey: auth.studentKey,
        courseId,
        lessonId,
        bankLessonId,
        tier,
      });

      let maxPct = Number(progRow.max_video_pct ?? 0);
      let vidDone = Number(progRow.video_completed ?? 0) === 1;
      let lastSec = Number(progRow.last_video_sec ?? 0);
      let pdfOpened = Number(progRow.pdf_opened ?? 0) === 1;

      if (input.eventKind === "video_progress") {
        if (typeof input.currentTimeSec === "number" && Number.isFinite(input.currentTimeSec)) {
          lastSec = Math.max(0, Math.round(input.currentTimeSec * 10) / 10);
        }
        if (typeof input.watchedPct === "number" && Number.isFinite(input.watchedPct)) {
          maxPct = Math.max(maxPct, Math.min(100, Math.round(input.watchedPct)));
        }
        if (maxPct >= 80) vidDone = true;
      } else if (input.eventKind === "pdf_open") {
        pdfOpened = true;
      }

      const attemptsMap = safeJsonParse<Record<string, ExerciseAttemptRecord>>(
        progRow.exercise_attempts_json,
        {}
      );
      const mastery = computeStepMastery({
        hasVideo: true,
        maxVideoPct: maxPct,
        videoCompleted: vidDone,
        quickCheckTotal: Number(progRow.quick_check_total ?? 0),
        quickCheckScore: Number(progRow.quick_check_score ?? 0),
        quickCheckPassed: Number(progRow.quick_check_passed ?? 0) === 1,
        exercisesTotal: Number(progRow.exercises_total_count ?? 0),
        attemptsMap,
      });

      db.prepare(
        `UPDATE student_lesson_step_progress
         SET last_video_sec = ?, max_video_pct = ?, video_completed = ?, pdf_opened = ?,
             mastery_pct = ?, lesson_completed = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        lastSec,
        maxPct,
        vidDone ? 1 : 0,
        pdfOpened ? 1 : 0,
        mastery.masteryPct,
        mastery.lessonCompleted ? 1 : 0,
        Date.now(),
        progRow.id
      );

      return {
        ok: true,
        lastVideoSec: lastSec,
        maxWatchedPct: maxPct,
        videoCompleted: vidDone,
        pdfOpened,
        masteryPct: mastery.masteryPct,
        lessonCompleted: mastery.lessonCompleted,
      };
    },

    /**
     * 3. Chấm Chốt Nhanh Lý Thuyết (Bước 2: 2–3 câu khái niệm cốt lõi ngay sau video)
     */
    submitLessonQuickCheck(input: {
      courseId?: number;
      lessonId: number;
      bankLessonId?: number;
      tier?: LessonTier;
      answers: Record<string, number>;
      accessCode?: string;
      sessionToken?: string;
      ownerPreview?: boolean;
      resolvedStudentId?: number | null;
      tripwireAccessGranted?: boolean;
    }) {
      boot();
      const quickAuth = resolveLearnerAuth(db, input);
      const courseId = Number(input.courseId ?? 0);
      const lessonId = Number(input.lessonId);
      const v4ForQc = courseId > 0
        ? getCourseV4StudyPayload(db, { courseId, lessonId, studentKey: quickAuth.studentKey, compactForPlayer: true })
        : null;
      const isFreePreviewLessonQc = Boolean(
        v4ForQc?.activeBlueprint?.isFreePreview || v4ForQc?.activeBlueprint?.position === 1,
      );
      if (!quickAuth.authenticated && !quickAuth.isTeacherPreview && !isFreePreviewLessonQc) {
        throw new Error("Hãy đăng nhập tài khoản học sinh để làm phần Chốt nhanh lý thuyết.");
      }
      if (courseId > 0 && !isFreePreviewLessonQc) {
        const enrollInfo = resolveCourseEnrollmentTier(db, courseId, quickAuth);
        if (enrollInfo.locked) {
          throw new Error("Khóa học này cần kích hoạt trước khi vào Phòng học 4 bước.");
        }
      }
      const tier: LessonTier = input.tier === "sbt" ? "sbt" : "sgk";
      const auth = quickAuth;

      const ctx = matchLessonContext(db, {
        courseId,
        lessonId,
        bankLessonId: input.bankLessonId,
      });
      const deck = buildQuickCheckDeck(db, ctx, v4ForQc?.activeBlueprint);
      const answers = input.answers ?? {};

      let score = 0;
      const results = deck.map((card) => {
        const selectedIndex =
          typeof answers[card.id] === "number" ? Number(answers[card.id]) : -1;
        const correct = selectedIndex === card.correctIndex;
        if (correct) score += 1;
        return {
          id: card.id,
          correct,
          selectedIndex,
          correctIndex: card.correctIndex,
          formulaTex: card.formulaTex ?? "",
          tipTex: card.tipTex ?? "",
        };
      });

      const total = deck.length;
      const passed = total === 0 ? true : score / total >= 0.66;

      const progRow = loadOrInitStepProgressRow(db, {
        studentKey: auth.studentKey,
        courseId,
        lessonId,
        bankLessonId: Number(ctx.bankLesson?.id ?? input.bankLessonId ?? 0),
        tier,
      });

      const bestScore = Math.max(Number(progRow.quick_check_score ?? 0), score);
      const bestPassed = Number(progRow.quick_check_passed ?? 0) === 1 || passed;
      const attemptsMap = safeJsonParse<Record<string, ExerciseAttemptRecord>>(
        progRow.exercise_attempts_json,
        {}
      );
      const hasVideo = Boolean(
        ctx.activeCourseLesson?.video_url ??
          ctx.lectureVideoRow?.video_url ??
          ctx.studyAsset?.video_url
      );

      const mastery = computeStepMastery({
        hasVideo,
        maxVideoPct: Number(progRow.max_video_pct ?? 0),
        videoCompleted: Number(progRow.video_completed ?? 0) === 1,
        quickCheckTotal: total,
        quickCheckScore: bestScore,
        quickCheckPassed: bestPassed,
        exercisesTotal: Number(progRow.exercises_total_count ?? 0),
        attemptsMap,
      });

      db.prepare(
        `UPDATE student_lesson_step_progress
         SET quick_check_score = ?, quick_check_total = ?, quick_check_passed = ?,
             quick_check_answers_json = ?, mastery_pct = ?, lesson_completed = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        bestScore,
        total,
        bestPassed ? 1 : 0,
        JSON.stringify(answers),
        mastery.masteryPct,
        mastery.lessonCompleted ? 1 : 0,
        Date.now(),
        progRow.id
      );

      return {
        score,
        total,
        passed,
        bestPassed,
        results,
        masteryPct: mastery.masteryPct,
        lessonCompleted: mastery.lessonCompleted,
      };
    },

    /**
     * 4. Chấm tự động 4 dạng Bài tập SGK / Đổi số 1–1 (MC, Đúng/Sai 4 ý, Trả lời ngắn, Tự luận chốt bước)
     */
    submitLessonExerciseAttempt(input: {
      courseId?: number;
      lessonId: number;
      bankLessonId?: number;
      tier?: LessonTier;
      questionId: number;
      sourceKind?: "bank" | "course" | "v4_blueprint";
      isTwin?: boolean;
      baseQuestionId?: number;
      actionKind: "submit" | "peek_solution";
      answer?: {
        choiceIndex?: number;
        tfChoices?: Array<boolean | null>;
        shortText?: string;
        essaySelfCheck?: "matched" | "partial" | "need_help";
        essayFinalValue?: string;
      };
      accessCode?: string;
      sessionToken?: string;
      ownerPreview?: boolean;
      resolvedStudentId?: number | null;
      tripwireAccessGranted?: boolean;
    }) {
      boot();
      const courseId = Number(input.courseId ?? 0);
      const lessonId = Number(input.lessonId);
      const tier: LessonTier = input.tier === "sbt" ? "sbt" : "sgk";
      const auth = resolveLearnerAuth(db, input);
      const v4ForEx = courseId > 0
        ? getCourseV4StudyPayload(db, { courseId, lessonId, studentKey: auth.studentKey, compactForPlayer: true })
        : null;
      const isFreePreviewLessonEx = Boolean(
        v4ForEx?.activeBlueprint?.isFreePreview || v4ForEx?.activeBlueprint?.position === 1,
      );
      const allowGuestFreeSubmit = isFreePreviewLessonEx && input.actionKind === "submit";
      if (!auth.authenticated && !auth.isTeacherPreview && !allowGuestFreeSubmit) {
        throw new Error("Hãy đăng nhập tài khoản học sinh để làm bài tập và xem lời giải.");
      }
      if (courseId > 0 && !isFreePreviewLessonEx) {
        const enrollInfo = resolveCourseEnrollmentTier(db, courseId, auth);
        if (enrollInfo.locked) {
          throw new Error("Khóa học này cần kích hoạt trước khi làm bài tập.");
        }
      }
      const qId = Number(input.questionId);
      const sourceKind =
        (input.sourceKind as string) === "v4_blueprint"
          ? "v4_blueprint"
          : input.sourceKind === "course"
            ? "course"
            : "bank";

      let qRow: any | null = null;
      if (isSynthesizedTwinIdV51(qId)) {
        qRow = loadSynthesizedTwinByIdV51(db, qId);
      }
      if (!qRow && (sourceKind === "v4_blueprint" || qId >= 900_000_000 || v4ForEx?.activeBlueprint?.adminCustomized) && v4ForEx?.activeBlueprint) {
        const bp = v4ForEx.activeBlueprint;
        const bpIdNum = Math.max(1, Number(bp.id ?? 1));
        const matchedIdx = (bp.mandatoryPack ?? []).findIndex((q: any, idx: number) => {
          const linkedBankId = Number(q.bankQuestionId ?? q.questionId ?? 0);
          const synId = linkedBankId > 0 ? linkedBankId : 900_000_000 + bpIdNum * 100 + idx;
          return synId === qId;
        });
        if (matchedIdx >= 0) {
          const mq = bp.mandatoryPack[matchedIdx];
          qRow = {
            id: qId,
            question_type: String(mq.questionType ?? "multiple_choice"),
            level: Number(mq.level ?? 2),
            prompt_tex: String(mq.promptTex ?? ""),
            options_json: JSON.stringify(Array.isArray(mq.options) ? mq.options : []),
            answer_tex: String(mq.answerTex ?? ""),
            explanation_tex: String(mq.explanationTex ?? ""),
            hint_tex: String(mq.hintTex ?? ""),
          };
        }
      }
      if (!qRow)
      if (sourceKind === "bank" && tableExists(db, "bank_questions")) {
        qRow = db.prepare("SELECT * FROM bank_questions WHERE id = ? LIMIT 1").get(qId);
        if (qRow && !auth.isTeacherPreview) {
          const bqCols = getTableColumns(db, "bank_questions");
          const st = String(qRow.status ?? "approved").toLowerCase();
          if (["draft", "quarantined", "deleted", "rejected"].includes(st)) {
            throw new Error("Bài tập này hiện không mở cho học sinh.");
          }
          if (bqCols.has("owner_id") && Number(qRow.owner_id ?? 0) !== 0) {
            throw new Error("Bài tập riêng tư không mở công khai.");
          }
          if (bqCols.has("visibility") && String(qRow.visibility ?? "public") !== "public") {
            throw new Error("Bài tập riêng tư không mở công khai.");
          }
          if (bqCols.has("audit_count") && Number(qRow.audit_count ?? 2) < 2) {
            throw new Error("Bài tập này đang kiểm duyệt, chưa mở cho học sinh.");
          }
        }
      } else if (tableExists(db, "questions")) {
        const cq = db.prepare("SELECT * FROM questions WHERE id = ? LIMIT 1").get(qId);
        if (cq) {
          if (!auth.isTeacherPreview && cq.lesson_id && tableExists(db, "lessons")) {
            const lessonMeta = db.prepare("SELECT course_id FROM lessons WHERE id = ? LIMIT 1").get(cq.lesson_id);
            const owningCourseId = Number(lessonMeta?.course_id ?? 0);
            if (owningCourseId > 0) {
              const owningEnroll = resolveCourseEnrollmentTier(db, owningCourseId, auth);
              if (owningEnroll.locked) {
                throw new Error("Khóa học này cần kích hoạt trước khi làm bài tập.");
              }
            }
          }
          qRow = {
            id: cq.id,
            question_type: cq.question_type ?? "multiple_choice",
            prompt_tex: cq.prompt_tex ?? cq.prompt ?? "",
            options_json:
              typeof cq.options_json === "string"
                ? cq.options_json
                : JSON.stringify(cq.options ?? []),
            answer_tex:
              cq.answer_tex ??
              String.fromCharCode(65 + Number(cq.correct_index ?? cq.correctIndex ?? 0)),
            explanation_tex: cq.explanation_tex ?? cq.explanation ?? "",
          };
        }
      }

      if (!qRow) {
        throw new Error(`Không tìm thấy bài tập #${qId}.`);
      }

      const qType = String(qRow.question_type ?? "multiple_choice");
      const rawOptions = safeJsonParse<string[]>(qRow.options_json, []);
      let adaptiveRow: any | null = null;
      if (sourceKind === "bank" && tableExists(db, "question_adaptive_meta")) {
        adaptiveRow =
          db
            .prepare(
              "SELECT * FROM question_adaptive_meta WHERE question_source = 'bank' AND question_id = ? LIMIT 1"
            )
            .get(qId) ?? null;
      }
      const distractorReasons = safeJsonParse<Array<Record<string, any>>>(
        adaptiveRow?.distractor_reasons_json,
        []
      );

      const progRow = loadOrInitStepProgressRow(db, {
        studentKey: auth.studentKey,
        courseId,
        lessonId,
        bankLessonId: Number(input.bankLessonId ?? progRowBankIdFallback(qRow)),
        tier,
      });

      const attemptsMap = safeJsonParse<Record<string, ExerciseAttemptRecord>>(
        progRow.exercise_attempts_json,
        {}
      );
      const trackKey = String(
        input.isTwin && input.baseQuestionId ? input.baseQuestionId : qId
      );
      const prev: ExerciseAttemptRecord = attemptsMap[trackKey] ?? {
        questionId: Number(trackKey),
        status: "unattempted",
        credit: 0,
        attemptsCount: 0,
        usedHint: false,
        peekedSolutionBeforeCorrect: false,
        twinCompleted: false,
        updatedAt: Date.now(),
      };

      let correct = false;
      let partialRatio = 0;
      let diagnosis = "";
      let statementResults: Array<{
        index: number;
        label: string;
        correct: boolean;
        expectedBool: boolean;
        studentBool: boolean | null;
        diagnosis?: string;
      }> | null = null;
      let correctAnswerDisplay = "";

      if (qType === "multiple_choice") {
        const expectedIdx = parseMultipleChoiceIndex(qRow.answer_tex);
        correctAnswerDisplay = String.fromCharCode(65 + expectedIdx);
        if (input.actionKind === "submit") {
          const chosen = Number(input.answer?.choiceIndex ?? -1);
          correct = chosen === expectedIdx;
          partialRatio = correct ? 1 : 0;
          if (!correct && chosen >= 0) {
            const chosenLetter = String.fromCharCode(65 + chosen);
            const found = distractorReasons.find(
              (r) => String(r.option ?? "").toUpperCase() === chosenLetter
            );
            if (found) {
              diagnosis = scrubBannedMathTokens(
                [found.reason, found.misconception, found.hint]
                  .filter(Boolean)
                  .join(" — ")
              );
            } else {
              diagnosis = `Phương án ${chosenLetter} chưa đúng. Em đối chiếu lại điều kiện và bước biến đổi trong lời giải bên dưới nhé.`;
            }
          }
        }
      } else if (qType === "true_false") {
        const stmtCount = Math.max(4, rawOptions.length || 4);
        const expectedArr = parseTrueFalseKey(qRow.answer_tex, stmtCount);
        correctAnswerDisplay = expectedArr
          .map((b, i) => `${String.fromCharCode(97 + i)}) ${b ? "Đúng" : "Sai"}`)
          .join(" · ");

        if (input.actionKind === "submit") {
          const stuArr = input.answer?.tfChoices ?? [];
          let rightCount = 0;
          statementResults = expectedArr.map((expBool, i) => {
            const label = String.fromCharCode(97 + i);
            const stuBool = typeof stuArr[i] === "boolean" ? stuArr[i] : null;
            const ok = stuBool === expBool;
            if (ok) rightCount += 1;
            const trap = !ok
              ? distractorReasons.find(
                  (r) =>
                    String(r.option ?? "").toLowerCase() === label ||
                    Number(r.statementIndex ?? -1) === i
                )
              : null;
            return {
              index: i,
              label,
              correct: ok,
              expectedBool: expBool,
              studentBool: stuBool,
              diagnosis: trap
                ? scrubBannedMathTokens(
                    [trap.reason, trap.misconception, trap.hint].filter(Boolean).join(" — ")
                  )
                : undefined,
            };
          });
          correct = rightCount === stmtCount;
          // Chuẩn thang điểm bậc thang Bộ GD (1 ý: 0,1đ · 2 ý: 0,25đ · 3 ý: 0,5đ · 4 ý: 1,0đ)
          partialRatio =
            stmtCount === 4
              ? scoreTrueFalseMoet(rightCount).ratio
              : rightCount / stmtCount;
          if (!correct) {
            const wrongLabels = statementResults
              .filter((s) => !s.correct)
              .map((s) => `ý ${s.label})`)
              .join(", ");
            const specificTrap = statementResults.find((s) => !s.correct && s.diagnosis)?.diagnosis;
            diagnosis = specificTrap
              ? `Vướng ở ${wrongLabels}: ${specificTrap}`
              : `Em đúng ${rightCount}/${stmtCount} mệnh đề (cần rà lại ${wrongLabels}).`;
          }
        }
      } else if (qType === "short_answer") {
        correctAnswerDisplay = scrubBannedMathTokens(qRow.answer_tex ?? "");
        if (input.actionKind === "submit") {
          correct = isShortAnswerMatch(input.answer?.shortText, qRow.answer_tex);
          partialRatio = correct ? 1 : 0;
          if (!correct) {
            const firstTrap = distractorReasons[0];
            diagnosis = firstTrap
              ? scrubBannedMathTokens(
                  [firstTrap.reason, firstTrap.misconception, firstTrap.hint]
                    .filter(Boolean)
                    .join(" — ")
                )
              : `Đáp số chuẩn là ${correctAnswerDisplay}. Em kiểm tra lại bước làm tròn hoặc dấu âm/dương nhé (hệ thống nhận cả dấu phẩy lẫn dấu chấm thập phân như -0,375).`;
          }
        }
      } else {
        // essay: Tự luận SGK có chốt đáp số hoặc tự đối chiếu rubric 3 mức + dò nháp Gia sư AI
        correctAnswerDisplay = scrubBannedMathTokens(qRow.answer_tex ?? "Xem bài giải mẫu chi tiết");
        if (input.actionKind === "submit") {
          if (
            input.answer?.essayFinalValue &&
            qRow.answer_tex &&
            /\d/.test(String(qRow.answer_tex))
          ) {
            correct = isShortAnswerMatch(input.answer.essayFinalValue, qRow.answer_tex);
            partialRatio = correct ? 1 : 0.5;
          } else {
            const rubric = input.answer?.essaySelfCheck ?? "partial";
            correct = rubric === "matched";
            partialRatio = rubric === "matched" ? 1 : rubric === "partial" ? 0.6 : 0.25;
            if (rubric !== "matched") {
              diagnosis =
                "Với bài tự luận chứng minh/vẽ bảng biến thiên, em có thể bấm 'Chụp nháp hỏi Gia sư AI câu này' để AI dò từng dòng biến đổi trên giấy nháp.";
            }
          }
        }
      }

      const now = Date.now();
      let nextRecord: ExerciseAttemptRecord = { ...prev, updatedAt: now };
      let promptTwinToLockMastery = false;

      if (input.actionKind === "peek_solution") {
        if (prev.status !== "correct" && prev.status !== "twin_verified") {
          nextRecord.peekedSolutionBeforeCorrect = true;
          nextRecord.status = "peeked";
          nextRecord.credit = Math.max(prev.credit, 0.5);
          promptTwinToLockMastery = true;
        }
      } else if (input.isTwin) {
        nextRecord.attemptsCount += 1;
        if (correct) {
          nextRecord.twinCompleted = true;
          nextRecord.twinQuestionId = qId;
          nextRecord.status = "twin_verified";
          nextRecord.credit = 1.0;
        }
      } else {
        nextRecord.attemptsCount += 1;
        nextRecord.lastAnswer = input.answer ?? null;
        nextRecord.lastDiagnosis = diagnosis || undefined;
        if (correct) {
          if (prev.peekedSolutionBeforeCorrect && !prev.twinCompleted) {
            nextRecord.status = "peeked";
            nextRecord.credit = Math.max(prev.credit, 0.5);
            promptTwinToLockMastery = true;
          } else {
            nextRecord.status = "correct";
            nextRecord.credit = 1.0;
          }
        } else {
          if (prev.status !== "correct" && prev.status !== "twin_verified") {
            nextRecord.status = prev.peekedSolutionBeforeCorrect ? "peeked" : "wrong";
            nextRecord.credit = Math.max(prev.credit, partialRatio * 0.8);
          }
        }
      }

      attemptsMap[trackKey] = nextRecord;

      const mastery = computeStepMastery({
        hasVideo: Number(progRow.max_video_pct ?? 0) > 0 || Number(progRow.video_completed ?? 0) === 1,
        maxVideoPct: Number(progRow.max_video_pct ?? 0),
        videoCompleted: Number(progRow.video_completed ?? 0) === 1,
        quickCheckTotal: Number(progRow.quick_check_total ?? 0),
        quickCheckScore: Number(progRow.quick_check_score ?? 0),
        quickCheckPassed: Number(progRow.quick_check_passed ?? 0) === 1,
        exercisesTotal: Math.max(
          Number(progRow.exercises_total_count ?? 0),
          Object.keys(attemptsMap).length
        ),
        attemptsMap,
      });

      db.prepare(
        `UPDATE student_lesson_step_progress
         SET exercise_attempts_json = ?, exercises_solved_count = ?, twin_solved_count = ?,
             mastery_pct = ?, lesson_completed = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        JSON.stringify(attemptsMap),
        mastery.exercisesSolvedCount,
        mastery.twinSolvedCount,
        mastery.masteryPct,
        mastery.lessonCompleted ? 1 : 0,
        now,
        progRow.id
      );

      let v5Escalation: any = null;
      if (courseId > 0 && input.actionKind === "submit") {
        try {
          v5Escalation = recordTopicLearningEscalationV5(db, {
            courseId,
            lessonId,
            studentId: auth.studentId,
            guestKey: auth.studentKey,
            isCorrect: correct,
            isTwin1to1: Boolean(input.isTwin),
            questionMeta: {
              uid: `ex_${courseId}_${lessonId}_${qId}`,
              questionType: qType,
              promptTex: String(qRow.prompt_tex ?? ""),
              options: rawOptions,
              correctAnswerTex: correctAnswerDisplay,
              studentAnswer: correct
                ? correctAnswerDisplay
                : qType === "multiple_choice"
                  ? String.fromCharCode(65 + Math.max(0, Number(input.answer?.choiceIndex ?? 0)))
                  : qType === "short_answer"
                    ? String(input.answer?.shortText ?? "")
                    : "Chưa đúng trọn vẹn",
              explanationTex: String(qRow.explanation_tex ?? ""),
            },
          });
        } catch {
          // non-fatal on minimal schemas
        }
      }

      return {
        v5Escalation,
        questionId: qId,
        trackQuestionId: Number(trackKey),
        isTwin: Boolean(input.isTwin),
        actionKind: input.actionKind,
        correct,
        partialRatio,
        status: nextRecord.status,
        credit: nextRecord.credit,
        promptTwinToLockMastery,
        diagnosis: diagnosis || null,
        statementResults,
        correctAnswerDisplay,
        explanationTex: scrubBannedMathTokens(qRow.explanation_tex ?? ""),
        quickAskPrefill: {
          contextKind: "bank_question",
          contextId: qId,
          contextLabel: `Bài tập #${qId}`,
          promptText: `Em đang giải câu #${qId} (${scrubBannedMathTokens(
            String(qRow.prompt_tex ?? "").slice(0, 140)
          )}...). Nhờ Gia sư AI dò giúp em bước biến đổi hoặc chỉ chỗ dễ nhầm ạ!`,
        },
        progress: {
          exercisesSolvedCount: mastery.exercisesSolvedCount,
          twinSolvedCount: mastery.twinSolvedCount,
          peekedPendingTwinCount: mastery.peekedPendingTwinCount,
          masteryPct: mastery.masteryPct,
          lessonCompleted: mastery.lessonCompleted,
        },
      };
    },

    /**
     * 5. Rút bài tập tương tự Đổi Số 1–1 (kế thừa video phương pháp & thẻ Casio qua parent_question_id)
     */
    getLessonTwinExercise(input: {
      courseId?: number;
      lessonId?: number;
      questionId: number;
      excludeIds?: number[];
      accessCode?: string;
      sessionToken?: string;
      ownerPreview?: boolean;
      resolvedStudentId?: number | null;
      tripwireAccessGranted?: boolean;
    }) {
      boot();
      const auth = resolveLearnerAuth(db, input);
      if (!auth.authenticated && !auth.isTeacherPreview) {
        throw new Error("Hãy đăng nhập tài khoản học sinh để lấy bài tập tương tự.");
      }
      if (Number(input.courseId ?? 0) > 0) {
        const enrollInfo = resolveCourseEnrollmentTier(db, Number(input.courseId), auth);
        if (enrollInfo.locked) {
          throw new Error("Khóa học này cần kích hoạt trước khi luyện bài tương tự.");
        }
      }
      ensureV51ExperienceSchema(db);
      const baseId = Number(input.questionId);
      const effTwinCourseId =
        Number(input.courseId ?? 0) > 0
          ? resolveEffectiveStudyCourseIdV4(db, Number(input.courseId), auth.studentId, null).effectiveCourseId
          : 0;

      let baseRow: any | null = null;
      const hasBankQuestionsTbl = tableExists(db, "bank_questions");
      if (hasBankQuestionsTbl && !isSynthesizedTwinIdV51(baseId) && baseId < 900_000_000) {
        baseRow = db.prepare("SELECT * FROM bank_questions WHERE id = ? LIMIT 1").get(baseId) ?? null;
      }
      if (!baseRow && isSynthesizedTwinIdV51(baseId)) {
        baseRow = loadSynthesizedTwinByIdV51(db, baseId);
      }
      if (!baseRow && effTwinCourseId > 0) {
        const v4Twin = getCourseV4StudyPayload(db, {
          courseId: effTwinCourseId,
          lessonId: input.lessonId ? Number(input.lessonId) : undefined,
          studentKey: auth.studentKey,
          compactForPlayer: true,
        });
        const bp = v4Twin?.activeBlueprint;
        if (bp && Array.isArray(bp.mandatoryPack)) {
          const bpIdNum = Math.max(1, Number(bp.id ?? 1));
          const foundIdx = bp.mandatoryPack.findIndex((q: any, idx: number) => {
            const linkedBankId = Number(q.bankQuestionId ?? q.questionId ?? 0);
            const synId = linkedBankId > 0 ? linkedBankId : 900_000_000 + bpIdNum * 100 + idx;
            return synId === baseId;
          });
          if (foundIdx >= 0) {
            const mq = bp.mandatoryPack[foundIdx]!;
            baseRow = {
              id: baseId,
              grade: "Lớp 12",
              lesson: String(bp.title ?? ""),
              question_type: String(mq.questionType ?? "multiple_choice"),
              level: Number(mq.level ?? 2),
              prompt_tex: String(mq.promptTex ?? ""),
              options_json: JSON.stringify(Array.isArray(mq.options) ? mq.options : []),
              answer_tex: String(mq.answerTex ?? ""),
              explanation_tex: String(mq.explanationTex ?? ""),
              hint_tex: String(mq.hintTex ?? ""),
              _isBlueprintRow: true,
            };
          }
        }
      }
      if (!baseRow && tableExists(db, "questions")) {
        const cq = db.prepare("SELECT * FROM questions WHERE id = ? LIMIT 1").get(baseId);
        if (cq) {
          baseRow = {
            id: cq.id,
            grade: "Lớp 12",
            lesson: "",
            question_type: cq.question_type ?? "multiple_choice",
            level: cq.level ?? 2,
            prompt_tex: cq.prompt_tex ?? cq.prompt ?? "",
            options_json:
              typeof cq.options_json === "string" ? cq.options_json : JSON.stringify(cq.options ?? []),
            answer_tex:
              cq.answer_tex ?? String.fromCharCode(65 + Number(cq.correct_index ?? cq.correctIndex ?? 0)),
            explanation_tex: cq.explanation_tex ?? cq.explanation ?? "",
            _isCourseQuestionRow: true,
          };
        }
      }

      if (!baseRow) {
        throw new Error(`Không tìm thấy câu gốc #${baseId}.`);
      }

      const bqCols = hasBankQuestionsTbl ? getTableColumns(db, "bank_questions") : new Set<string>();
      if (!auth.isTeacherPreview && hasBankQuestionsTbl && !baseRow._isBlueprintRow && !baseRow._isCourseQuestionRow && !isSynthesizedTwinIdV51(baseId)) {
        const st = String(baseRow.status ?? "approved").toLowerCase();
        if (["draft", "quarantined", "deleted", "rejected"].includes(st)) {
          throw new Error("Câu gốc hiện không mở công khai.");
        }
        if (bqCols.has("owner_id") && Number(baseRow.owner_id ?? 0) !== 0) {
          throw new Error("Câu gốc riêng tư không mở công khai.");
        }
        if (bqCols.has("visibility") && String(baseRow.visibility ?? "public") !== "public") {
          throw new Error("Câu gốc riêng tư không mở công khai.");
        }
        if (bqCols.has("audit_count") && Number(baseRow.audit_count ?? 2) < 2) {
          throw new Error("Câu gốc đang kiểm duyệt, chưa mở công khai.");
        }
      }

      const hasParentCol = bqCols.has("parent_question_id");
      const twinAuditCond = [
        bqCols.has("audit_count") ? "AND COALESCE(audit_count, 2) >= 2" : "",
        bqCols.has("owner_id") ? "AND COALESCE(owner_id, 0) = 0" : "",
        bqCols.has("visibility") ? "AND COALESCE(visibility, 'public') = 'public'" : "",
        bqCols.has("status") ? "AND (status IS NULL OR status NOT IN ('draft', 'quarantined', 'deleted', 'rejected'))" : "",
      ].filter(Boolean).join(" ");
      const excludeSet = new Set<number>([
        baseId,
        ...(input.excludeIds ?? []).map((n) => Number(n)),
      ]);
      const origPromptTrim = String(baseRow.prompt_tex ?? "").trim();

      let twinRow: any | null = null;
      let matchKind: "exact_1to1" | "same_lesson_sibling" = "exact_1to1";

      // 1. Exact 1-1 twin linked via parent_question_id (CẤM TUYỆT ĐỐI chọn câu có prompt trùng câu gốc!)
      if (hasBankQuestionsTbl && hasParentCol && !baseRow._isBlueprintRow) {
        const rootId = baseRow.parent_question_id
          ? Number(baseRow.parent_question_id)
          : baseId;
        const candidates = db
          .prepare(
            `SELECT * FROM bank_questions
             WHERE (parent_question_id = ? OR id = ?) ${twinAuditCond}
             ORDER BY id ASC
             LIMIT 10`
          )
          .all(rootId, rootId);
        twinRow =
          candidates.find(
            (c: any) =>
              !excludeSet.has(Number(c.id)) &&
              String(c.prompt_tex ?? "").trim() !== origPromptTrim,
          ) ?? null;
      }

      // 2. Sibling cùng bài & cùng dạng trong bank_questions nhưng KHÁC ĐỀ BÀI (TUYỆT ĐỐI xóa bỏ fallback "?? siblings[0]" tự nhân bản chính mình!)
      if (!twinRow && hasBankQuestionsTbl && baseRow.grade && baseRow.lesson && !baseRow._isBlueprintRow) {
        const siblings = db
          .prepare(
            `SELECT * FROM bank_questions
             WHERE grade = ? AND lesson = ? AND question_type = ? ${twinAuditCond}
             ORDER BY ABS(COALESCE(level, 2) - ?) ASC, id DESC
             LIMIT 25`
          )
          .all(
            baseRow.grade,
            baseRow.lesson,
            baseRow.question_type,
            Number(baseRow.level ?? 2)
          );
        const validSibling = siblings.find(
          (s: any) =>
            !excludeSet.has(Number(s.id)) &&
            String(s.prompt_tex ?? "").trim() !== origPromptTrim,
        );
        if (validSibling) {
          matchKind = "same_lesson_sibling";
          twinRow = validSibling;
        }
      }

      // 3. V5.1 (Row 3): Khi không có câu song sinh sẵn khác đề trong DB (ví dụ C(x) = x^2 + 100),
      // tự động sinh biến thể Đổi Số 1–1 kiểm chứng đại số và lưu vào lesson_synthesized_twins_v51!
      if (!twinRow) {
        matchKind = "exact_1to1";
        twinRow = createOrLoadVerifiedSynthesizedTwinRowV51(db, {
          baseId,
          baseRow,
          courseId: effTwinCourseId,
          lessonId: Number(input.lessonId ?? 0),
          excludeIds: excludeSet,
        });
      }

      // Inherit parent's Casio guide & Solution Video if twin doesn't override them
      const mergedTwin = {
        ...twinRow,
        parent_question_id: twinRow.parent_question_id ?? baseId,
        casio_skill_code:
          twinRow.casio_skill_code || baseRow.casio_skill_code || "",
        casio_skill_codes:
          twinRow.casio_skill_codes || baseRow.casio_skill_codes || "",
        has_casio_guide:
          Number(twinRow.has_casio_guide ?? 0) ||
          Number(baseRow.has_casio_guide ?? 0),
        _sourceKind: "bank",
      };

      const enriched = enrichQuestionForClient(
        db,
        mergedTwin,
        0,
        null,
        "sgk",
        undefined
      );

      return {
        baseQuestionId: baseId,
        matchKind,
        matchBadge:
          matchKind === "exact_1to1"
            ? "Câu tương tự Đổi Số 1–1 (Kế thừa video phương pháp)"
            : "Câu tương tự cùng dạng bài học",
        twinExercise: {
          ...enriched,
          sgkBadge:
            matchKind === "exact_1to1"
              ? `Đổi số 1–1 của #${baseId}`
              : `Luyện tương tự #${twinRow.id}`,
        },
      };
    },
  };
}

function progRowBankIdFallback(qRow: any): number {
  return Number(qRow?.bank_lesson_id ?? 0);
}
