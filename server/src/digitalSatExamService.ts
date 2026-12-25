/**
 * server/src/digitalSatExamService.ts
 * Dịch vụ Phòng thi thích ứng 2 Module Digital SAT Math (Bluebook Mode + Desmos)
 * Tương thích 100% với SQLite (app.db), bank_questions, library_exams, library_exam_questions,
 * solution_videos và parent_question_id (AI Nhân bản đổi số 1-1) trên Học Gì Học Đi.
 */

export type SatModuleRoute = 'HARD' | 'EASY';

export type SatMathDomain =
  | 'Algebra'
  | 'Advanced Math'
  | 'Problem-Solving and Data Analysis'
  | 'Geometry and Trigonometry';

export interface DesmosExpressionSeed {
  id: string;
  latex: string;
  color?: string;
  hidden?: boolean;
  sliderBounds?: {
    min: string;
    max: string;
    step?: string;
  };
}

export interface SatQuestionClientView {
  libQuestionId: number;
  bankQuestionId: number | null;
  moduleIndex: 1 | 2;
  numberInModule: number; // 1..22
  questionType: 'multiple_choice' | 'short_answer';
  stemTex: string;
  options: string[]; // 4 phương án A..D cho multiple_choice, mảng rỗng cho short_answer (SPR)
  satDomain: SatMathDomain;
  expectedTimeSec: number;
}

export interface SatQuestionReviewView extends SatQuestionClientView {
  studentAnswer: string;
  correctAnswer: string;
  sprAcceptedForms: string[];
  isCorrect: boolean;
  markedForReview: boolean;
  solutionTex: string;
  trapNotes: string;
  formulaSummaryTex: string;
  desmosExpressions: DesmosExpressionSeed[];
  desmosTipVi: string;
  videoUrl: string | null;
  videoTitle: string | null;
}

export interface SatDraftStateItem {
  answer: string;
  markedForReview?: boolean;
  eliminatedOptions?: string[];
  timeSpentSec?: number;
}

export const SAT_MODULE_DURATION_SEC = 35 * 60; // 2.100 giây = 35 phút / Module
export const SAT_GRACE_BUFFER_SEC = 30; // Dung sai mạng 30 giây khi tự động khóa sổ Module

/**
 * Kiểm tra giới hạn ký tự ô nhập SPR chuẩn Bluebook của College Board:
 * - Tối đa 5 ký tự cho đáp số không âm (ví dụ: "23/4", "5.75", ".6667")
 * - Tối đa 6 ký tự cho đáp số âm có dấu "-" đứng đầu (ví dụ: "-23/4", "-.3333")
 * - Chỉ cho phép chữ số 0-9, dấu chấm ".", dấu phẩy ",", dấu gạch chéo "/" và dấu âm "-" ở đầu.
 * - Tuyệt đối chặn dấu cách (tránh học sinh nhập nhầm hỗn số "5 3/4" thành "53/4").
 */
export function validateSatSprInputFormat(rawInput: string): {
  valid: boolean;
  normalized: string;
  reasonVi?: string;
} {
  const trimmed = (rawInput ?? '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', reasonVi: 'Chưa nhập đáp số.' };
  }
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      reasonVi: 'Không dùng dấu cách hoặc hỗn số (hãy đổi sang phân số tối giản kiểu 23/4 hoặc số thập phân 5.75).',
    };
  }
  const normalized = trimmed.replace(/,/g, '.');
  const isNegative = normalized.startsWith('-');
  const maxLen = isNegative ? 6 : 5;
  if (normalized.length > maxLen) {
    return {
      valid: false,
      normalized,
      reasonVi: `Ô SPR giới hạn tối đa ${maxLen} ký tự${isNegative ? ' (đã tính dấu trừ)' : ''}.`,
    };
  }
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:\/(?:\d+\.?\d*|\.\d+))?$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reasonVi: 'Chỉ được nhập số nguyên, số thập phân (ví dụ 5.75) hoặc phân số (ví dụ 23/4).',
    };
  }
  if (normalized.includes('/')) {
    const [numStr, denStr] = normalized.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) {
      return { valid: false, normalized, reasonVi: 'Mẫu số của phân số phải khác 0.' };
    }
  }
  return { valid: true, normalized };
}

/**
 * Chuyển chuỗi SPR ("23/4", "5,75", "5.75", "-.6667") thành giá trị số thực.
 */
export function parseSatNumericValue(raw: string): number | null {
  const check = validateSatSprInputFormat(raw);
  if (!check.valid && !/^-?\d+(?:[.,]\d+)?$/.test((raw ?? '').trim())) {
    return null;
  }
  const clean = (raw ?? '').trim().replace(/,/g, '.');
  if (!clean || /\s/.test(clean)) return null;
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length !== 2) return null;
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
    return num / den;
  }
  const val = Number(clean);
  return Number.isFinite(val) ? val : null;
}

/**
 * Chấm điểm câu trả lời ngắn SPR chuẩn College Board:
 * - So khớp trực tiếp với danh sách sprAcceptedForms (nếu có cấu hình tường minh).
 * - Quy đổi cả đáp án học sinh và đáp án chuẩn sang số thực với dung sai ±0.0005
 *   (đảm bảo đáp án 2/3 chấp nhận đủ "2/3", ".6666", ".6667", "0.666", "0.667").
 */
export function evaluateSatSprAnswer(
  studentInput: string,
  expectedAnswer: string,
  sprAcceptedForms: string[] = [],
  tolerance = 0.0005
): boolean {
  const fmt = validateSatSprInputFormat(studentInput);
  if (!fmt.valid) return false;

  const cleanStudent = fmt.normalized;
  for (const form of sprAcceptedForms) {
    const cleanForm = form.trim().replace(/,/g, '.');
    if (cleanStudent === cleanForm) return true;
    const fv = parseSatNumericValue(cleanForm);
    const sv = parseSatNumericValue(cleanStudent);
    if (fv !== null && sv !== null && Math.abs(sv - fv) <= tolerance) {
      return true;
    }
  }

  const studentVal = parseSatNumericValue(cleanStudent);
  const expectedVal = parseSatNumericValue(expectedAnswer);
  if (studentVal === null || expectedVal === null) return false;
  return Math.abs(studentVal - expectedVal) <= tolerance;
}

/**
 * Bảng quy đổi điểm thích ứng Multistage Adaptive Testing (MST) sang thang 200-800 (bước nhảy 10 điểm).
 * - Nhánh HARD (Module 1 đạt ngưỡng -> vào Module 2B Khó): mở toàn bộ dải điểm lên tới trần 800.
 * - Nhánh EASY (Module 1 dưới ngưỡng -> vào Module 2A Cơ bản): đường cong êm, trần tối đa 630 điểm.
 */
export function calculateDigitalSatMathScaledScore(
  module1Correct: number,
  module2Correct: number,
  route: SatModuleRoute,
  module1Total = 22,
  module2Total = 22
): number {
  const m1Ratio = Math.max(0, Math.min(1, module1Correct / Math.max(1, module1Total)));
  const m2Ratio = Math.max(0, Math.min(1, module2Correct / Math.max(1, module2Total)));

  if (route === 'HARD') {
    // Trọng số Module 1 (45%) + Module 2 Hard (55%), ánh xạ lên dải [440..800]
    const weightedRaw = m1Ratio * 20.5 + m2Ratio * 23.5; // 0..44
    if (module1Correct >= module1Total && module2Correct >= module2Total) return 800;
    if (weightedRaw >= 42.8) return 790;
    if (weightedRaw >= 41.5) return 780;
    const rawScaled = 220 + (weightedRaw / 44) * 580;
    const rounded = Math.round(rawScaled / 10) * 10;
    return Math.max(200, Math.min(800, rounded));
  }

  // Nhánh EASY: Trần tối đa 630 điểm dù đúng hết Module 2A Cơ bản
  const weightedEasy = m1Ratio * 24 + m2Ratio * 20; // 0..44
  const rawEasyScaled = 200 + (weightedEasy / 44) * 430;
  const roundedEasy = Math.round(rawEasyScaled / 10) * 10;
  return Math.max(200, Math.min(630, roundedEasy));
}

/**
 * Suy luận mảng kiến thức SAT Math (4 Domains của College Board) từ mã bài SGK KNTT hoặc thẻ meta.
 */
export function inferSatDomainFromLessonCode(lessonCode: string, explicitDomain?: string): SatMathDomain {
  if (
    explicitDomain === 'Algebra' ||
    explicitDomain === 'Advanced Math' ||
    explicitDomain === 'Problem-Solving and Data Analysis' ||
    explicitDomain === 'Geometry and Trigonometry'
  ) {
    return explicitDomain;
  }
  const code = (lessonCode ?? '').trim();
  if (['10.3', '10.4', '10.19', '11.6'].includes(code)) {
    return 'Algebra';
  }
  if (
    ['10.12', '10.13', '10.14', '10.23', '10.24', '10.26', '10.27', '11.8', '11.9', '11.28', '11.29', '11.30', '12.9', '12.10', '12.18', '12.19'].includes(
      code
    )
  ) {
    return 'Problem-Solving and Data Analysis';
  }
  if (
    ['10.5', '10.6', '10.7', '10.8', '10.9', '10.10', '10.11', '10.20', '10.21', '11.1', '11.2', '11.3', '11.4', '11.22', '11.23', '11.24', '11.25', '11.26', '11.27'].includes(
      code
    )
  ) {
    return 'Geometry and Trigonometry';
  }
  return 'Advanced Math';
}

/**
 * Khởi tạo idempotent các bảng phục vụ Phòng thi Digital SAT Bluebook trên SQLite (better-sqlite3).
 */
export function ensureDigitalSatSchema(db: any): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS digital_sat_exam_configs (
      exam_id INTEGER PRIMARY KEY,
      exam_code TEXT NOT NULL UNIQUE,
      routing_threshold INTEGER NOT NULL DEFAULT 14,
      module_duration_sec INTEGER NOT NULL DEFAULT 2100,
      m1_section_label TEXT NOT NULL DEFAULT 'I',
      m2_easy_section_label TEXT NOT NULL DEFAULT 'II',
      m2_hard_section_label TEXT NOT NULL DEFAULT 'III',
      question_extras_json TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS digital_sat_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'IN_MODULE_1',
      routed_module2 TEXT DEFAULT NULL,
      module1_started_at INTEGER NOT NULL,
      module1_deadline_at INTEGER NOT NULL,
      module1_submitted_at INTEGER DEFAULT NULL,
      module2_started_at INTEGER DEFAULT NULL,
      module2_deadline_at INTEGER DEFAULT NULL,
      module2_submitted_at INTEGER DEFAULT NULL,
      module1_draft_json TEXT NOT NULL DEFAULT '{}',
      module2_draft_json TEXT NOT NULL DEFAULT '{}',
      module1_correct INTEGER DEFAULT 0,
      module2_correct INTEGER DEFAULT 0,
      scaled_score INTEGER DEFAULT NULL,
      domain_stats_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_dsat_attempts_user_exam
      ON digital_sat_attempts(user_id, exam_id, status);
  `);
}

interface RawLibQuestionRow {
  id: number;
  exam_id: number;
  bank_question_id: number | null;
  section: string;
  number: number;
  position: number;
  question_type: string;
  stem_tex: string;
  options_json: string;
  answer: string;
  solution_tex: string;
  lesson_code: string;
}

export class DigitalSatExamService {
  private db: any;

  constructor(db: any) {
    this.db = db;
    ensureDigitalSatSchema(this.db);
  }

  private getExamConfig(examId: number): {
    examId: number;
    examCode: string;
    routingThreshold: number;
    moduleDurationSec: number;
    m1Section: string;
    m2EasySection: string;
    m2HardSection: string;
    extrasMap: Record<
      string,
      {
        satDomain?: SatMathDomain;
        sprAcceptedForms?: string[];
        desmosExpressions?: DesmosExpressionSeed[];
        desmosTipVi?: string;
        trapNotes?: string;
        formulaSummaryTex?: string;
      }
    >;
  } {
    const cfg = this.db
      .prepare(`SELECT * FROM digital_sat_exam_configs WHERE exam_id = ? AND is_active = 1`)
      .get(examId);

    let extrasMap: Record<string, any> = {};
    if (cfg?.question_extras_json) {
      try {
        extrasMap = JSON.parse(cfg.question_extras_json);
      } catch {
        extrasMap = {};
      }
    }

    return {
      examId,
      examCode: cfg?.exam_code ?? `DSAT-${examId}`,
      routingThreshold: cfg?.routing_threshold ?? 14,
      moduleDurationSec: cfg?.module_duration_sec ?? SAT_MODULE_DURATION_SEC,
      m1Section: cfg?.m1_section_label ?? 'I',
      m2EasySection: cfg?.m2_easy_section_label ?? 'II',
      m2HardSection: cfg?.m2_hard_section_label ?? 'III',
      extrasMap,
    };
  }

  private pickCol(table: string, candidates: string[], fallbackExpr: string): string {
    const rows: Array<{ name: string }> = this.db
      .prepare(`PRAGMA table_info(${table})`)
      .all();
    const names = new Set(rows.map((r) => r.name));
    for (const c of candidates) {
      if (names.has(c)) return `leq.${c}`;
    }
    return fallbackExpr;
  }

  private loadSectionQuestions(examId: number, sectionLabel: string): RawLibQuestionRow[] {
    const normalizedTargets = [
      sectionLabel,
      `PHẦN ${sectionLabel}`,
      sectionLabel.replace(/^PHẦN\s+/i, ''),
    ];
    const stemCol = this.pickCol('library_exam_questions', ['prompt_tex', 'stem_tex', 'content_tex'], "''");
    const ansCol = this.pickCol('library_exam_questions', ['answer_tex', 'answer', 'correct_answer'], "''");
    const solCol = this.pickCol('library_exam_questions', ['explanation_tex', 'solution_tex'], "''");
    const secCol = this.pickCol('library_exam_questions', ['section', 'part'], "'I'");
    const posCol = this.pickCol('library_exam_questions', ['position', 'order_index', 'id'], 'leq.id');
    const numCol = this.pickCol('library_exam_questions', ['question_number', 'number', 'position'], posCol);
    const typeCol = this.pickCol('library_exam_questions', ['question_type', 'type'], "'multiple_choice'");
    const optCol = this.pickCol('library_exam_questions', ['options_json', 'choices_json'], "'[]'");

    const qamCols = new Set(
      (this.db.prepare(`PRAGMA table_info(question_adaptive_meta)`).all() as Array<{ name: string }>).map(
        (r) => r.name
      )
    );
    const hasQamSource = qamCols.has('question_source') && qamCols.has('question_id');
    const lessonExpr = qamCols.has('lesson_code')
      ? "COALESCE(qam.lesson_code, '')"
      : "''";
    const qamJoin = hasQamSource
      ? `LEFT JOIN question_adaptive_meta qam ON qam.question_source = 'library' AND qam.question_id = leq.id`
      : qamCols.has('bank_question_id')
      ? `LEFT JOIN question_adaptive_meta qam ON qam.bank_question_id = leq.bank_question_id`
      : '';

    return this.db
      .prepare(
        `SELECT
           leq.id,
           leq.exam_id,
           leq.bank_question_id,
           COALESCE(${secCol}, 'I') AS section,
           COALESCE(${numCol}, leq.id) AS number,
           COALESCE(${posCol}, leq.id) AS position,
           COALESCE(${typeCol}, 'multiple_choice') AS question_type,
           COALESCE(${stemCol}, '') AS stem_tex,
           COALESCE(${optCol}, '[]') AS options_json,
           COALESCE(${ansCol}, '') AS answer,
           COALESCE(${solCol}, '') AS solution_tex,
           ${lessonExpr} AS lesson_code
         FROM library_exam_questions leq
         ${qamJoin}
         WHERE leq.exam_id = ?
           AND UPPER(TRIM(COALESCE(${secCol}, 'I'))) IN (UPPER(?), UPPER(?), UPPER(?))
         ORDER BY ${posCol} ASC, leq.id ASC`
      )
      .all(examId, normalizedTargets[0], normalizedTargets[1], normalizedTargets[2]);
  }

  private toClientQuestions(
    rows: RawLibQuestionRow[],
    moduleIndex: 1 | 2,
    extrasMap: Record<string, any>
  ): SatQuestionClientView[] {
    return rows.map((row, idx) => {
      let options: string[] = [];
      try {
        const parsed = JSON.parse(row.options_json || '[]');
        if (Array.isArray(parsed)) options = parsed.map(String);
      } catch {
        options = [];
      }
      const key = `${row.section.replace(/^PHẦN\s+/i, '').trim()}:${idx + 1}`;
      const extra = extrasMap[key] || extrasMap[String(row.id)] || {};
      const qType =
        row.question_type === 'short_answer' ? 'short_answer' : 'multiple_choice';

      return {
        libQuestionId: row.id,
        bankQuestionId: row.bank_question_id ?? null,
        moduleIndex,
        numberInModule: idx + 1,
        questionType: qType,
        stemTex: row.stem_tex,
        options: qType === 'multiple_choice' ? options : [],
        satDomain: inferSatDomainFromLessonCode(row.lesson_code, extra.satDomain),
        expectedTimeSec: extra.expectedTimeSec ?? 95,
      };
    });
  }

  private resolveSolutionVideo(bankQuestionId: number | null): {
    videoUrl: string | null;
    videoTitle: string | null;
  } {
    if (!bankQuestionId) return { videoUrl: null, videoTitle: null };
    // Tự động kế thừa video qua parent_question_id cho câu AI Nhân bản đổi số 1-1
    const row = this.db
      .prepare(
        `SELECT sv.video_url, sv.title
         FROM bank_questions bq
         LEFT JOIN solution_videos sv
           ON sv.bank_question_id = COALESCE(bq.parent_question_id, bq.id)
           OR sv.bank_question_id = bq.id
         WHERE bq.id = ?
           AND sv.video_url IS NOT NULL
         ORDER BY CASE WHEN sv.bank_question_id = bq.id THEN 0 ELSE 1 END
         LIMIT 1`
      )
      .get(bankQuestionId);

    return {
      videoUrl: row?.video_url ?? null,
      videoTitle: row?.title ?? null,
    };
  }

  private tableExists(tableName: string): boolean {
    try {
      const row = this.db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`)
        .get(tableName);
      return Boolean(row?.name);
    } catch {
      return false;
    }
  }

  private tableColumns(tableName: string): Set<string> {
    try {
      const rows = this.db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name?: string }>;
      return new Set(rows.map((r) => String(r.name ?? "")));
    } catch {
      return new Set();
    }
  }

  private assertSatExamAccess(userId: number, examId: number, isOwner = false): void {
    const examRow = this.db
      .prepare(`SELECT * FROM library_exams WHERE id = ? LIMIT 1`)
      .get(examId);
    if (!examRow) {
      throw new Error('Không tìm thấy đề Digital SAT.');
    }
    if (isOwner) return;

    const exCols = this.tableColumns('library_exams');
    if (exCols.has('status') && String(examRow.status ?? 'published') !== 'published') {
      throw new Error('Đề thi Digital SAT này chưa được xuất bản.');
    }

    // Kiểm tra xem đề có gắn vào khóa/gói có phí trong course_exam_items không
    let linkedCourses: Array<{ course_id: number; price_vnd: number; is_free_preview: number }> = [];
    if (this.tableExists('course_exam_items') && this.tableExists('courses')) {
      const ceiCols = this.tableColumns('course_exam_items');
      const freeExpr = ceiCols.has('is_free_preview') ? 'COALESCE(cei.is_free_preview, 0)' : '0';
      linkedCourses = this.db
        .prepare(
          `SELECT cei.course_id, COALESCE(c.price_vnd, 0) AS price_vnd, ${freeExpr} AS is_free_preview
           FROM course_exam_items cei
           INNER JOIN courses c ON c.id = cei.course_id
           WHERE cei.library_exam_id = ?`
        )
        .all(examId) as Array<{ course_id: number; price_vnd: number; is_free_preview: number }>;
    }

    if (linkedCourses.length > 0) {
      const hasFreeAccess = linkedCourses.some(
        (lc) => Number(lc.price_vnd) <= 0 || Number(lc.is_free_preview) === 1
      );
      if (hasFreeAccess) return;

      // Yêu cầu đã ghi danh ít nhất 1 khóa chứa đề này hoặc có entitlement sat_math_20/tripwire_pack còn hạn
      let enrolled = false;
      if (this.tableExists('course_enrollments')) {
        for (const lc of linkedCourses) {
          const r = this.db
            .prepare(`SELECT id FROM course_enrollments WHERE student_id = ? AND course_id = ? LIMIT 1`)
            .get(userId, lc.course_id);
          if (r) {
            enrolled = true;
            break;
          }
        }
      }
      if (!enrolled && this.tableExists('class_memberships')) {
        for (const lc of linkedCourses) {
          const r = this.db
            .prepare(
              `SELECT id FROM class_memberships WHERE student_id = ? AND course_id = ? AND status = 'approved' LIMIT 1`
            )
            .get(userId, lc.course_id);
          if (r) {
            enrolled = true;
            break;
          }
        }
      }
      if (!enrolled && this.tableExists('student_entitlements')) {
        const nowMs = Date.now();
        const ent = this.db
          .prepare(
            `SELECT id FROM student_entitlements
             WHERE student_id = ? AND status = 'active' AND expires_at_ms > ?
               AND scope_id IN ('sat_math_20', 'tripwire_pack')
             LIMIT 1`
          )
          .get(userId, nowMs);
        if (ent) enrolled = true;
      }
      if (!enrolled) {
        throw new Error('Đề thi Digital SAT này thuộc gói trả phí — em cần kích hoạt gói trước khi làm bài.');
      }
      return;
    }

    // Nếu không thuộc khóa đã ghi danh: chỉ mở đề công khai đã được duyệt
    if (exCols.has('visibility') && String(examRow.visibility ?? 'public') !== 'public') {
      throw new Error('Đề thi Digital SAT này đang ở chế độ riêng tư.');
    }
    if (exCols.has('owner_id') && Number(examRow.owner_id ?? 0) !== 0) {
      if (!exCols.has('owner_approved') || Number(examRow.owner_approved ?? 0) !== 1) {
        throw new Error('Đề thi Digital SAT này chưa được duyệt công khai.');
      }
    }
  }

  /**
   * Bắt đầu (hoặc khôi phục) phiên làm bài Digital SAT Math 2 Module.
   */
  public startOrResumeSatAttempt(
    userId: number,
    examId: number,
    opts?: { isOwner?: boolean }
  ): any {
    this.assertSatExamAccess(userId, examId, opts?.isOwner === true);
    const cfg = this.getExamConfig(examId);
    const nowSec = Math.floor(Date.now() / 1000);

    const active = this.db
      .prepare(
        `SELECT * FROM digital_sat_attempts
         WHERE user_id = ? AND exam_id = ? AND status IN ('IN_MODULE_1', 'IN_MODULE_2')
         ORDER BY id DESC LIMIT 1`
      )
      .get(userId, examId);

    if (active) {
      if (active.status === 'IN_MODULE_1') {
        const m1Rows = this.loadSectionQuestions(examId, cfg.m1Section);
        return {
          attemptId: active.id,
          status: 'IN_MODULE_1',
          moduleIndex: 1,
          remainingSec: Math.max(0, active.module1_deadline_at - nowSec),
          deadlineAtSec: active.module1_deadline_at,
          draft: JSON.parse(active.module1_draft_json || '{}'),
          questions: this.toClientQuestions(m1Rows, 1, cfg.extrasMap),
        };
      }
      const targetSec =
        active.routed_module2 === 'HARD' ? cfg.m2HardSection : cfg.m2EasySection;
      const m2Rows = this.loadSectionQuestions(examId, targetSec);
      return {
        attemptId: active.id,
        status: 'IN_MODULE_2',
        moduleIndex: 2,
        remainingSec: Math.max(0, active.module2_deadline_at - nowSec),
        deadlineAtSec: active.module2_deadline_at,
        draft: JSON.parse(active.module2_draft_json || '{}'),
        questions: this.toClientQuestions(m2Rows, 2, cfg.extrasMap),
      };
    }

    const deadlineSec = nowSec + cfg.moduleDurationSec;
    const info = this.db
      .prepare(
        `INSERT INTO digital_sat_attempts (
           user_id, exam_id, status, module1_started_at, module1_deadline_at
         ) VALUES (?, ?, 'IN_MODULE_1', ?, ?)`
      )
      .run(userId, examId, nowSec, deadlineSec);

    const m1Rows = this.loadSectionQuestions(examId, cfg.m1Section);
    return {
      attemptId: Number(info.lastInsertRowid),
      status: 'IN_MODULE_1',
      moduleIndex: 1,
      remainingSec: cfg.moduleDurationSec,
      deadlineAtSec: deadlineSec,
      draft: {},
      questions: this.toClientQuestions(m1Rows, 1, cfg.extrasMap),
    };
  }

  /**
   * Lưu nháp tự động đáp án, cờ Mark for Review và các phương án đã gạch loại (Option Eliminator).
   */
  public saveModuleDraft(
    userId: number,
    attemptId: number,
    moduleIndex: 1 | 2,
    draftMap: Record<string, SatDraftStateItem>
  ): { saved: boolean } {
    const attempt = this.db
      .prepare(`SELECT * FROM digital_sat_attempts WHERE id = ? AND user_id = ?`)
      .get(attemptId, userId);
    if (!attempt) throw new Error('Không tìm thấy phiên làm bài Digital SAT.');

    const col =
      moduleIndex === 1 && attempt.status === 'IN_MODULE_1'
        ? 'module1_draft_json'
        : moduleIndex === 2 && attempt.status === 'IN_MODULE_2'
        ? 'module2_draft_json'
        : null;
    if (!col) return { saved: false };

    const nowSec = Math.floor(Date.now() / 1000);
    const deadlineAt = Number(
      moduleIndex === 1 ? attempt.module1_deadline_at : attempt.module2_deadline_at
    );
    if (Number.isFinite(deadlineAt) && deadlineAt > 0 && nowSec > deadlineAt + SAT_GRACE_BUFFER_SEC) {
      return { saved: false };
    }

    this.db
      .prepare(
        `UPDATE digital_sat_attempts
         SET ${col} = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(JSON.stringify(draftMap ?? {}), attemptId);
    return { saved: true };
  }

  private gradeRows(
    rows: RawLibQuestionRow[],
    draftMap: Record<string, SatDraftStateItem>,
    extrasMap: Record<string, any>
  ): {
    correctCount: number;
    domainCounts: Record<SatMathDomain, { correct: number; total: number }>;
  } {
    const domainCounts: Record<SatMathDomain, { correct: number; total: number }> = {
      Algebra: { correct: 0, total: 0 },
      'Advanced Math': { correct: 0, total: 0 },
      'Problem-Solving and Data Analysis': { correct: 0, total: 0 },
      'Geometry and Trigonometry': { correct: 0, total: 0 },
    };

    let correctCount = 0;
    rows.forEach((row, idx) => {
      const key = `${row.section.replace(/^PHẦN\s+/i, '').trim()}:${idx + 1}`;
      const extra = extrasMap[key] || extrasMap[String(row.id)] || {};
      const domain = inferSatDomainFromLessonCode(row.lesson_code, extra.satDomain);
      domainCounts[domain].total += 1;

      const item = draftMap[String(row.id)] ?? { answer: '' };
      const studentAns = (item.answer ?? '').trim();
      const qType =
        row.question_type === 'short_answer' ? 'short_answer' : 'multiple_choice';

      let ok = false;
      if (qType === 'multiple_choice') {
        ok =
          studentAns.toUpperCase() !== '' &&
          studentAns.toUpperCase() === (row.answer ?? '').trim().toUpperCase();
      } else {
        ok = evaluateSatSprAnswer(
          studentAns,
          row.answer ?? '',
          extra.sprAcceptedForms ?? []
        );
      }

      if (ok) {
        correctCount += 1;
        domainCounts[domain].correct += 1;
      }
    });

    return { correctCount, domainCounts };
  }

  /**
   * Nộp và khóa vĩnh viễn Module 1 -> Tự động chấm ngầm -> Phân nhánh sang Module 2B (HARD) hoặc 2A (EASY).
   */
  public submitModule1AndRoute(
    userId: number,
    attemptId: number,
    finalDraftMap: Record<string, SatDraftStateItem>
  ): any {
    const attempt = this.db
      .prepare(`SELECT * FROM digital_sat_attempts WHERE id = ? AND user_id = ?`)
      .get(attemptId, userId);
    if (!attempt) throw new Error('Không tìm thấy phiên làm bài Digital SAT.');
    if (attempt.status !== 'IN_MODULE_1') {
      throw new Error('Module 1 đã được khóa trước đó, không thể nộp lại.');
    }

    const cfg = this.getExamConfig(attempt.exam_id);
    const nowSec = Math.floor(Date.now() / 1000);
    const effectiveDraft =
      nowSec <= attempt.module1_deadline_at + SAT_GRACE_BUFFER_SEC
        ? finalDraftMap
        : JSON.parse(attempt.module1_draft_json || '{}');

    const m1Rows = this.loadSectionQuestions(attempt.exam_id, cfg.m1Section);
    const { correctCount } = this.gradeRows(m1Rows, effectiveDraft, cfg.extrasMap);

    // Nếu đề có đủ nhánh II (Easy) và III (Hard) thì rẽ nhánh theo routingThreshold;
    // nếu đề chỉ có 2 phần (44 câu tuyến tính) thì mặc định mở phần II với nhánh HARD.
    const m2HardRows = this.loadSectionQuestions(attempt.exam_id, cfg.m2HardSection);
    const m2EasyRows = this.loadSectionQuestions(attempt.exam_id, cfg.m2EasySection);

    let route: SatModuleRoute =
      correctCount >= cfg.routingThreshold ? 'HARD' : 'EASY';
    let targetRows = route === 'HARD' ? m2HardRows : m2EasyRows;

    if (m2HardRows.length === 0 && m2EasyRows.length > 0) {
      route = 'HARD';
      targetRows = m2EasyRows;
    } else if (targetRows.length === 0) {
      targetRows = m2HardRows.length > 0 ? m2HardRows : m2EasyRows;
    }

    const m2DeadlineSec = nowSec + cfg.moduleDurationSec;
    this.db
      .prepare(
        `UPDATE digital_sat_attempts
         SET status = 'IN_MODULE_2',
             routed_module2 = ?,
             module1_submitted_at = ?,
             module1_draft_json = ?,
             module1_correct = ?,
             module2_started_at = ?,
             module2_deadline_at = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        route,
        nowSec,
        JSON.stringify(effectiveDraft ?? {}),
        correctCount,
        nowSec,
        m2DeadlineSec,
        attemptId
      );

    return {
      attemptId,
      status: 'IN_MODULE_2',
      moduleIndex: 2,
      remainingSec: cfg.moduleDurationSec,
      deadlineAtSec: m2DeadlineSec,
      draft: {},
      questions: this.toClientQuestions(targetRows, 2, cfg.extrasMap),
    };
  }

  /**
   * Nộp Module 2 -> Chấm điểm tổng hợp thang 200-800 -> Mở toàn bộ lời giải tiếng Việt, Video & Desmos.
   */
  public submitModule2AndFinish(
    userId: number,
    attemptId: number,
    finalDraftMap: Record<string, SatDraftStateItem>
  ): any {
    const attempt = this.db
      .prepare(`SELECT * FROM digital_sat_attempts WHERE id = ? AND user_id = ?`)
      .get(attemptId, userId);
    if (!attempt) throw new Error('Không tìm thấy phiên làm bài Digital SAT.');
    if (attempt.status === 'COMPLETED') {
      return this.getAttemptReview(userId, attemptId);
    }
    if (attempt.status !== 'IN_MODULE_2') {
      throw new Error('Phiên thi chưa ở trạng thái Module 2.');
    }

    const cfg = this.getExamConfig(attempt.exam_id);
    const nowSec = Math.floor(Date.now() / 1000);
    const effectiveM2Draft =
      nowSec <= attempt.module2_deadline_at + SAT_GRACE_BUFFER_SEC
        ? finalDraftMap
        : JSON.parse(attempt.module2_draft_json || '{}');
    const m1Draft = JSON.parse(attempt.module1_draft_json || '{}');

    const m1Rows = this.loadSectionQuestions(attempt.exam_id, cfg.m1Section);
    const m2HardRows = this.loadSectionQuestions(attempt.exam_id, cfg.m2HardSection);
    const m2EasyRows = this.loadSectionQuestions(attempt.exam_id, cfg.m2EasySection);
    const route: SatModuleRoute =
      attempt.routed_module2 === 'EASY' ? 'EASY' : 'HARD';
    const m2Rows =
      route === 'HARD' && m2HardRows.length > 0
        ? m2HardRows
        : m2EasyRows.length > 0
        ? m2EasyRows
        : m2HardRows;

    const g1 = this.gradeRows(m1Rows, m1Draft, cfg.extrasMap);
    const g2 = this.gradeRows(m2Rows, effectiveM2Draft, cfg.extrasMap);

    const mergedDomains: Record<SatMathDomain, { correct: number; total: number }> = {
      Algebra: {
        correct: g1.domainCounts.Algebra.correct + g2.domainCounts.Algebra.correct,
        total: g1.domainCounts.Algebra.total + g2.domainCounts.Algebra.total,
      },
      'Advanced Math': {
        correct:
          g1.domainCounts['Advanced Math'].correct +
          g2.domainCounts['Advanced Math'].correct,
        total:
          g1.domainCounts['Advanced Math'].total +
          g2.domainCounts['Advanced Math'].total,
      },
      'Problem-Solving and Data Analysis': {
        correct:
          g1.domainCounts['Problem-Solving and Data Analysis'].correct +
          g2.domainCounts['Problem-Solving and Data Analysis'].correct,
        total:
          g1.domainCounts['Problem-Solving and Data Analysis'].total +
          g2.domainCounts['Problem-Solving and Data Analysis'].total,
      },
      'Geometry and Trigonometry': {
        correct:
          g1.domainCounts['Geometry and Trigonometry'].correct +
          g2.domainCounts['Geometry and Trigonometry'].correct,
        total:
          g1.domainCounts['Geometry and Trigonometry'].total +
          g2.domainCounts['Geometry and Trigonometry'].total,
      },
    };

    const scaledScore = calculateDigitalSatMathScaledScore(
      g1.correctCount,
      g2.correctCount,
      route,
      m1Rows.length || 22,
      m2Rows.length || 22
    );

    this.db
      .prepare(
        `UPDATE digital_sat_attempts
         SET status = 'COMPLETED',
             module2_submitted_at = ?,
             module2_draft_json = ?,
             module1_correct = ?,
             module2_correct = ?,
             scaled_score = ?,
             domain_stats_json = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        nowSec,
        JSON.stringify(effectiveM2Draft ?? {}),
        g1.correctCount,
        g2.correctCount,
        scaledScore,
        JSON.stringify(mergedDomains),
        attemptId
      );

    return this.getAttemptReview(userId, attemptId);
  }

  /**
   * Trả về kết quả chấm thang 200-800, thống kê 4 mảng kiến thức SAT, lời giải tiếng Việt,
   * Video bài giảng kế thừa và cấu hình biểu thức mẫu Desmos từng câu.
   */
  public getAttemptReview(userId: number, attemptId: number): any {
    const attempt = this.db
      .prepare(`SELECT * FROM digital_sat_attempts WHERE id = ? AND user_id = ?`)
      .get(attemptId, userId);
    if (!attempt || attempt.status !== 'COMPLETED') {
      throw new Error('Bài thi chưa hoàn tất nên chưa mở chế độ xem đáp án.');
    }

    const cfg = this.getExamConfig(attempt.exam_id);
    const m1Draft = JSON.parse(attempt.module1_draft_json || '{}');
    const m2Draft = JSON.parse(attempt.module2_draft_json || '{}');
    const route: SatModuleRoute =
      attempt.routed_module2 === 'EASY' ? 'EASY' : 'HARD';

    const m1Rows = this.loadSectionQuestions(attempt.exam_id, cfg.m1Section);
    const m2HardRows = this.loadSectionQuestions(attempt.exam_id, cfg.m2HardSection);
    const m2EasyRows = this.loadSectionQuestions(attempt.exam_id, cfg.m2EasySection);
    const m2Rows =
      route === 'HARD' && m2HardRows.length > 0
        ? m2HardRows
        : m2EasyRows.length > 0
        ? m2EasyRows
        : m2HardRows;

    const buildReviewList = (
      rows: RawLibQuestionRow[],
      moduleIndex: 1 | 2,
      draft: Record<string, SatDraftStateItem>
    ): SatQuestionReviewView[] => {
      const baseViews = this.toClientQuestions(rows, moduleIndex, cfg.extrasMap);
      return rows.map((row, idx) => {
        const base = baseViews[idx]!;
        const key = `${row.section.replace(/^PHẦN\s+/i, '').trim()}:${idx + 1}`;
        const extra = cfg.extrasMap[key] || cfg.extrasMap[String(row.id)] || {};
        const dItem = draft[String(row.id)] ?? { answer: '' };
        const studentAnswer = (dItem.answer ?? '').trim();
        const sprForms: string[] = Array.isArray(extra.sprAcceptedForms)
          ? extra.sprAcceptedForms
          : [];

        const isCorrect =
          base.questionType === 'multiple_choice'
            ? studentAnswer.toUpperCase() !== '' &&
              studentAnswer.toUpperCase() === (row.answer ?? '').trim().toUpperCase()
            : evaluateSatSprAnswer(studentAnswer, row.answer ?? '', sprForms);

        const video = this.resolveSolutionVideo(row.bank_question_id);

        return {
          ...base,
          studentAnswer,
          correctAnswer: row.answer ?? '',
          sprAcceptedForms: sprForms,
          isCorrect,
          markedForReview: Boolean(dItem.markedForReview),
          solutionTex: row.solution_tex ?? '',
          trapNotes: extra.trapNotes ?? '',
          formulaSummaryTex: extra.formulaSummaryTex ?? '',
          desmosExpressions: Array.isArray(extra.desmosExpressions)
            ? extra.desmosExpressions
            : [],
          desmosTipVi: extra.desmosTipVi ?? '',
          videoUrl: video.videoUrl,
          videoTitle: video.videoTitle,
        };
      });
    };

    return {
      attemptId: attempt.id,
      examId: attempt.exam_id,
      examCode: cfg.examCode,
      status: 'COMPLETED',
      routedModule2: route,
      routingThreshold: cfg.routingThreshold,
      scaledScore: attempt.scaledScore ?? attempt.scaled_score,
      module1Correct: attempt.module1_correct,
      module1Total: m1Rows.length,
      module2Correct: attempt.module2_correct,
      module2Total: m2Rows.length,
      domainStats: JSON.parse(attempt.domain_stats_json || '{}'),
      module1Review: buildReviewList(m1Rows, 1, m1Draft),
      module2Review: buildReviewList(m2Rows, 2, m2Draft),
    };
  }
}
