import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
// ============================================================================
// ĐỘNG CƠ HỌC THÍCH ỨNG KHÉP KÍN V5.0 — HỌC GÌ HỌC ĐI (App Mobile <-> Web <-> Admin)
// 1. Cổng Bài Test Chẩn Đoán Đầu Khóa (Course-Scoped Diagnostic Test) phủ 100% chủ đề
//    của bất kỳ khóa luyện nào (15–18 câu bản Đầy đủ + 6 câu Mini-Test miễn phí Store-Safe).
// 2. Bộ Phân Tích Hồ Sơ Năng Lực M0 & Điều Phối Chính Xác 3 Tầng (Đỏ / Vàng / Xanh):
//    Video (Xem trọn vs Tua đúng mốc bẫy vs Lướt 1.5x) -> Bài tập Đổi số 1–1 -> Đề 3 Nấc.
// 3. Thước Đo Tăng Trưởng Trực Quan (S0 -> S_hiện_tại, +Δ điểm) & 3 Nhiệm Vụ Hôm Nay
//    + Sổ Phục Thù Lỗi Sai Cá Nhân (xóa sạch chồng chéo 5 tab đáy).
// 4. Phase 2A An Toàn 1 Chủ: Bảo lưu gói học tạm thời 15–30 ngày tự cộng bù hạn dùng.
// 5. Admin 1 Cửa: Kho Video Trực Quan Xem Thử + Bảng Gắn Video Hàng Loạt + Hoàn Tác 1 Chạm.
// ============================================================================

import { ensureClassroomV4SchemaAndSeed } from "./classroomV4Service";
import {
  isShortAnswerMatch,
  parseMultipleChoiceIndex,
  parseTrueFalseKey,
  scrubBannedMathTokens,
} from "./lessonStudyPlayerService";

type RawSqliteDb = any;

function tableExists(db: RawSqliteDb, name: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
    .get(name);
  return Boolean(row);
}

function getCols(db: RawSqliteDb, tableName: string): Set<string> {
  if (!tableExists(db, tableName)) return new Set();
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return new Set(rows.map((r) => String(r.name)));
}

function safeJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizePlayableMediaUrlV5(rawUrl: unknown): string {
  const s = String(rawUrl ?? "").trim();
  if (!s) return "";
  const dm = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/i.exec(s);
  if (dm?.[1]) return `/api/media/drive-mp4/${dm[1]}`;
  const dmId = /[?&]id=([A-Za-z0-9_-]{10,})/i.exec(s);
  if (/drive\.google\.com/i.test(s) && dmId?.[1]) return `/api/media/drive-mp4/${dmId[1]}`;
  return s;
}

export function buildStudentIdentityKeyV5(opts: {
  studentId?: number | null;
  email?: string | null;
  guestKey?: string | null;
}): string {
  const sid = Number(opts.studentId ?? 0);
  const em = String(opts.email ?? "").trim().toLowerCase();
  if (sid > 0) return `sid:${sid}`;
  if (em && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return `email:${em}`;
  const gk = String(opts.guestKey ?? "").trim();
  return gk ? `guest:${gk.slice(0, 64)}` : "guest:anonymous";
}

export function ensureClassroomV5Schema(db: RawSqliteDb): void {
  ensureClassroomV4SchemaAndSeed(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS classroom_v5_diagnostic_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_key TEXT NOT NULL,
      student_id INTEGER NOT NULL DEFAULT 0,
      learner_email TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT 'full',
      status TEXT NOT NULL DEFAULT 'draft',
      duration_minutes INTEGER NOT NULL DEFAULT 22,
      questions_json TEXT NOT NULL DEFAULT '[]',
      draft_answers_json TEXT NOT NULL DEFAULT '{}',
      submitted_answers_json TEXT NOT NULL DEFAULT '{}',
      baseline_score_10 REAL NOT NULL DEFAULT 0,
      earned_points REAL NOT NULL DEFAULT 0,
      max_points REAL NOT NULL DEFAULT 10,
      topic_results_json TEXT NOT NULL DEFAULT '[]',
      started_at INTEGER NOT NULL DEFAULT 0,
      submitted_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_v5_diag_student_course
      ON classroom_v5_diagnostic_attempts(student_key, course_id, status);

    CREATE INDEX IF NOT EXISTS idx_v5_diag_email_course
      ON classroom_v5_diagnostic_attempts(learner_email, course_id, status);

    CREATE TABLE IF NOT EXISTS classroom_v5_topic_mastery (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_key TEXT NOT NULL,
      student_id INTEGER NOT NULL DEFAULT 0,
      learner_email TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      lesson_code TEXT NOT NULL,
      topic_title TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 1,
      baseline_pct INTEGER NOT NULL DEFAULT 0,
      current_pct INTEGER NOT NULL DEFAULT 0,
      band TEXT NOT NULL DEFAULT 'amber',
      recommended_level INTEGER NOT NULL DEFAULT 2,
      video_action TEXT NOT NULL DEFAULT 'watch_full',
      recommended_scene_sec REAL NOT NULL DEFAULT 0,
      recommended_scene_label TEXT NOT NULL DEFAULT '',
      error_archetype TEXT NOT NULL DEFAULT '',
      solved_count INTEGER NOT NULL DEFAULT 0,
      twin_solved_count INTEGER NOT NULL DEFAULT 0,
      exam_wrong_streak INTEGER NOT NULL DEFAULT 0,
      revenge_needed INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      UNIQUE(student_key, course_id, lesson_code)
    );

    CREATE INDEX IF NOT EXISTS idx_v5_mastery_course
      ON classroom_v5_topic_mastery(student_key, course_id);

    CREATE TABLE IF NOT EXISTS classroom_v5_mistake_notebook (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_key TEXT NOT NULL,
      student_id INTEGER NOT NULL DEFAULT 0,
      learner_email TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL DEFAULT 0,
      course_title TEXT NOT NULL DEFAULT '',
      lesson_code TEXT NOT NULL DEFAULT '',
      topic_title TEXT NOT NULL DEFAULT '',
      question_uid TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      prompt_tex TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_answer_tex TEXT NOT NULL DEFAULT '',
      student_wrong_answer TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      video_url TEXT NOT NULL DEFAULT '',
      wrong_count INTEGER NOT NULL DEFAULT 1,
      resolved INTEGER NOT NULL DEFAULT 0,
      last_wrong_at INTEGER NOT NULL DEFAULT 0,
      resolved_at INTEGER NOT NULL DEFAULT 0,
      UNIQUE(student_key, question_uid)
    );

    CREATE TABLE IF NOT EXISTS classroom_v5_entitlement_leaves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL DEFAULT 0,
      learner_email TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'paused',
      requested_days INTEGER NOT NULL DEFAULT 15,
      reason TEXT NOT NULL DEFAULT '',
      paused_at INTEGER NOT NULL DEFAULT 0,
      auto_resume_at INTEGER NOT NULL DEFAULT 0,
      resumed_at INTEGER NOT NULL DEFAULT 0,
      extended_ms INTEGER NOT NULL DEFAULT 0,
      actor_role TEXT NOT NULL DEFAULT 'student',
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_v5_leaves_student_course
      ON classroom_v5_entitlement_leaves(student_id, course_id, status);

    CREATE TABLE IF NOT EXISTS classroom_v5_admin_audit_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL DEFAULT 0,
      action_kind TEXT NOT NULL,
      summary_label TEXT NOT NULL,
      target_code TEXT NOT NULL DEFAULT '',
      before_json TEXT NOT NULL,
      restored INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 0
    );
  `);
}

export interface DiagnosticQuestionItemV5 {
  uid: string;
  position: number;
  lessonId: number;
  lessonCode: string;
  topicTitle: string;
  topicPosition: number;
  questionType: "multiple_choice" | "true_false" | "short_answer";
  level: 1 | 2 | 3;
  promptTex: string;
  options: string[];
  /** Chỉ dùng nội bộ server khi chấm, TUYỆT ĐỐI cắt sạch khi trả đề đang làm! */
  _answerTex?: string;
  _explanationTex?: string;
  _videoUrl?: string;
}

export type TopicBandV5 = "red" | "amber" | "green";

export interface AdaptiveTopicStateV5 {
  lessonId: number;
  lessonCode: string;
  topicTitle: string;
  position: number;
  baselinePct: number;
  currentPct: number;
  band: TopicBandV5;
  bandLabel: string;
  recommendedLevel: 1 | 2 | 3;
  videoAction: "watch_full" | "jump_to_trap_scene" | "fast_review_15x_or_pdf";
  videoActionLabel: string;
  recommendedSceneSec: number;
  recommendedSceneLabel: string;
  errorArchetype: string;
  solvedCount: number;
  twinSolvedCount: number;
  revengeNeeded: boolean;
}

function classifyBandV5(pct: number): {
  band: TopicBandV5;
  bandLabel: string;
  recommendedLevel: 1 | 2 | 3;
  videoAction: "watch_full" | "jump_to_trap_scene" | "fast_review_15x_or_pdf";
  videoActionLabel: string;
} {
  if (pct < 45) {
    return {
      band: "red",
      bandLabel: "Đỏ · Cần củng cố gốc",
      recommendedLevel: 1,
      videoAction: "watch_full",
      videoActionLabel: "Xem trọn Video Lý thuyết từ đầu + Mở Sổ tay công thức",
    };
  }
  if (pct <= 75) {
    return {
      band: "amber",
      bandLabel: "Vàng · Lấp bẫy thực chiến",
      recommendedLevel: 2,
      videoAction: "jump_to_trap_scene",
      videoActionLabel: "Tua thẳng Video tới mốc Chiến thuật & Bẫy mất điểm",
    };
  }
  return {
    band: "green",
    bandLabel: "Xanh · Đã vững nền",
    recommendedLevel: 3,
    videoAction: "fast_review_15x_or_pdf",
    videoActionLabel: "Lướt nhanh 1.5x / Phiếu A4 -> Đánh thẳng câu Mức 3",
  };
}

function buildDiagnosticQuestionsForCourseV5(
  db: RawSqliteDb,
  courseId: number,
  mode: "mini6" | "full",
): { durationMinutes: number; questions: DiagnosticQuestionItemV5[] } {
  const blueprints = db
    .prepare(
      `SELECT id, lesson_id, lesson_code, position, title, mandatory_pack_json, video_url, scene_timeline_json
       FROM lesson_v4_blueprints
       WHERE course_id = ? AND status = 'published'
       ORDER BY position ASC, id ASC`,
    )
    .all(courseId) as Array<any>;

  if (blueprints.length === 0) {
    // Fallback cho khóa legacy chưa có blueprint V4
    const hasBank = tableExists(db, "bank_questions");
    const qs: DiagnosticQuestionItemV5[] = [];
    if (hasBank) {
      const cRow = tableExists(db, "courses")
        ? db.prepare("SELECT grade, title FROM courses WHERE id = ? LIMIT 1").get(courseId)
        : null;
      const g = String(cRow?.grade ?? "12").replace(/[^0-9]/g, "") || "12";
      const limitCnt = mode === "mini6" ? 6 : 12;
      const rows = db
        .prepare(
          `SELECT id, lesson, question_type, level, prompt_tex, choices_json, answer_tex, solution_tex
           FROM bank_questions
           WHERE grade = ? AND status = 'approved' AND COALESCE(audit_count, 0) != 1
             AND question_type IN ('multiple_choice', 'true_false', 'short_answer')
           ORDER BY id ASC LIMIT ?`,
        )
        .all(g, limitCnt) as Array<any>;
      rows.forEach((r, idx) => {
        const rawChoices = safeJson<any[]>(r.choices_json, []);
        const opts = rawChoices.map((c) => (typeof c === "string" ? c : String(c?.text ?? c?.tex ?? "")));
        qs.push({
          uid: `bank_${r.id}`,
          position: idx + 1,
          lessonId: idx + 1,
          lessonCode: `TOPIC_${idx + 1}`,
          topicTitle: String(r.lesson || `Chủ đề ${idx + 1}`),
          topicPosition: idx + 1,
          questionType:
            r.question_type === "true_false" || r.question_type === "short_answer"
              ? r.question_type
              : "multiple_choice",
          level: Number(r.level) >= 3 ? 3 : Number(r.level) === 2 ? 2 : 1,
          promptTex: scrubBannedMathTokens(String(r.prompt_tex ?? "")),
          options: opts.map((o) => scrubBannedMathTokens(o)),
          _answerTex: String(r.answer_tex ?? "A"),
          _explanationTex: scrubBannedMathTokens(String(r.solution_tex ?? "")),
          _videoUrl: "",
        });
      });
    }
    return { durationMinutes: mode === "mini6" ? 8 : 20, questions: qs };
  }

  const targetBlueprints =
    mode === "mini6" ? blueprints.slice(0, Math.min(6, blueprints.length)) : blueprints;

  // Số câu mỗi chủ đề để tổng đề full đạt 15–18 câu chuẩn mực bao phủ 100% chủ đề khóa học!
  const perTopic =
    mode === "mini6"
      ? 1
      : targetBlueprints.length <= 5
        ? 3
        : targetBlueprints.length <= 6
          ? 3
          : 2;

  const collected: DiagnosticQuestionItemV5[] = [];
  let pos = 1;

  for (const bp of targetBlueprints) {
    const pack = safeJson<any[]>(bp.mandatory_pack_json, []);
    const objectiveItems = pack.filter((q) =>
      ["multiple_choice", "true_false", "short_answer"].includes(String(q?.questionType ?? "")),
    );
    // Sắp xếp từ cơ bản (MC) -> thông hiểu (TF) -> vận dụng (SA)
    const orderRank = (qt: string) =>
      qt === "multiple_choice" ? 1 : qt === "true_false" ? 2 : 3;
    objectiveItems.sort((a, b) => orderRank(String(a.questionType)) - orderRank(String(b.questionType)));

    const chosen = objectiveItems.slice(0, perTopic);
    // Nếu một chủ đề cần 3 câu mà mandatoryPack chỉ có 3 câu khách quan thì vừa khít; nếu thiếu thì nhân bản từ kho bank cùng mã
    chosen.forEach((q, qIdx) => {
      const qt =
        q.questionType === "true_false" || q.questionType === "short_answer"
          ? q.questionType
          : "multiple_choice";
      const lv: 1 | 2 | 3 = qt === "multiple_choice" ? 1 : qt === "true_false" ? 2 : 3;
      collected.push({
        uid: `${bp.lesson_code}_${q.code || qIdx + 1}`,
        position: pos++,
        lessonId: Number(bp.lesson_id || bp.id),
        lessonCode: String(bp.lesson_code),
        topicTitle: scrubBannedMathTokens(String(bp.title)),
        topicPosition: Number(bp.position || 1),
        questionType: qt,
        level: lv,
        promptTex: scrubBannedMathTokens(String(q.promptTex ?? "")),
        options: Array.isArray(q.options)
          ? q.options.map((o: unknown) => scrubBannedMathTokens(String(o ?? "")))
          : [],
        _answerTex: String(q.answerTex ?? "A"),
        _explanationTex: scrubBannedMathTokens(String(q.explanationTex ?? "")),
        _videoUrl: normalizePlayableMediaUrlV5(q.videoUrl || bp.video_url || ""),
      });
    });

    if (mode === "mini6" && collected.length >= 6) break;
  }

  // Nếu mini6 trên khóa ít hơn 6 chủ đề (VD: H-SCA 5 chuyên đề, SAT 5 chuyên đề, Toán 10/11/12 4 bài mẫu), bù thêm câu số 2 của chủ đề đầu để tròn 6 câu
  if (mode === "mini6" && collected.length < 6) {
    for (const bp of blueprints) {
      if (collected.length >= 6) break;
      const pack = safeJson<any[]>(bp.mandatory_pack_json, []);
      const extra = pack.find(
        (q) =>
          (q.questionType === "short_answer" || q.questionType === "true_false") &&
          !collected.some((c) => c.uid === `${bp.lesson_code}_${q.code}`),
      );
      if (extra) {
        const qt = extra.questionType === "short_answer" ? "short_answer" : "true_false";
        collected.push({
          uid: `${bp.lesson_code}_${extra.code}`,
          position: pos++,
          lessonId: Number(bp.lesson_id || bp.id),
          lessonCode: String(bp.lesson_code),
          topicTitle: scrubBannedMathTokens(String(bp.title)),
          topicPosition: Number(bp.position || 1),
          questionType: qt,
          level: qt === "short_answer" ? 3 : 2,
          promptTex: scrubBannedMathTokens(String(extra.promptTex ?? "")),
          options: Array.isArray(extra.options)
            ? extra.options.map((o: unknown) => scrubBannedMathTokens(String(o ?? "")))
            : [],
          _answerTex: String(extra.answerTex ?? ""),
          _explanationTex: scrubBannedMathTokens(String(extra.explanationTex ?? "")),
          _videoUrl: normalizePlayableMediaUrlV5(extra.videoUrl || bp.video_url || ""),
        });
      }
    }
  }

  const durationMinutes =
    mode === "mini6" ? 8 : collected.length >= 17 ? 25 : 20;
  return { durationMinutes, questions: collected };
}

function sanitizeQuestionsForClient(qs: DiagnosticQuestionItemV5[]): Array<Omit<DiagnosticQuestionItemV5, "_answerTex" | "_explanationTex" | "_videoUrl">> {
  return qs.map(({ _answerTex, _explanationTex, _videoUrl, ...safe }) => safe);
}

export function reconcileEmailDiagnosticToStudentV5(
  db: RawSqliteDb,
  opts: { studentId?: number | null; email?: string | null },
): void {
  const sid = Number(opts.studentId ?? 0);
  const em = String(opts.email ?? "").trim().toLowerCase();
  if (sid <= 0 || !em) return;
  const sidKey = `sid:${sid}`;
  const emailKey = `email:${em}`;
  // Đồng bộ các bài Mini-Test 6 câu hoặc Test Đầu Khóa đã làm bằng Email trên App/Web về tài khoản chính
  db.prepare(
    `UPDATE classroom_v5_diagnostic_attempts
     SET student_key = ?, student_id = ?
     WHERE (student_key = ? OR lower(learner_email) = ?) AND student_id = 0`,
  ).run(sidKey, sid, emailKey, em);

  const orphanMastery = db
    .prepare(
      `SELECT * FROM classroom_v5_topic_mastery WHERE student_key = ? OR (student_id = 0 AND lower(learner_email) = ?)`,
    )
    .all(emailKey, em) as Array<any>;
  for (const m of orphanMastery) {
    const exists = db
      .prepare(
        `SELECT id FROM classroom_v5_topic_mastery WHERE student_key = ? AND course_id = ? AND lesson_code = ? LIMIT 1`,
      )
      .get(sidKey, m.course_id, m.lesson_code);
    if (!exists) {
      db.prepare(
        `UPDATE classroom_v5_topic_mastery SET student_key = ?, student_id = ? WHERE id = ?`,
      ).run(sidKey, sid, m.id);
    }
  }
}

export function getOrStartCourseDiagnosticV5(
  db: RawSqliteDb,
  opts: {
    courseId: number;
    studentId?: number | null;
    email?: string | null;
    guestKey?: string | null;
    mode?: "mini6" | "full";
    forceNew?: boolean;
  },
) {
  ensureClassroomV5Schema(db);
  const courseId = Number(opts.courseId);
  const mode: "mini6" | "full" = opts.mode === "mini6" ? "mini6" : "full";
  reconcileEmailDiagnosticToStudentV5(db, opts);
  const studentKey = buildStudentIdentityKeyV5(opts);
  const cleanEmail = String(opts.email ?? "").trim().toLowerCase();
  const sid = Number(opts.studentId ?? 0);
  const now = Date.now();

  if (!opts.forceNew) {
    const existingDraft = db
      .prepare(
        `SELECT * FROM classroom_v5_diagnostic_attempts
         WHERE student_key = ? AND course_id = ? AND mode = ? AND status = 'draft'
         ORDER BY id DESC LIMIT 1`,
      )
      .get(studentKey, courseId, mode) as any;
    if (existingDraft) {
      const qs = safeJson<DiagnosticQuestionItemV5[]>(existingDraft.questions_json, []);
      return {
        attemptId: Number(existingDraft.id),
        courseId,
        mode,
        status: "draft" as const,
        durationMinutes: Number(existingDraft.duration_minutes || 20),
        questions: sanitizeQuestionsForClient(qs),
        draftAnswers: safeJson<Record<string, any>>(existingDraft.draft_answers_json, {}),
        startedAt: Number(existingDraft.started_at),
      };
    }
  }

  const built = buildDiagnosticQuestionsForCourseV5(db, courseId, mode);
  const ins = db
    .prepare(
      `INSERT INTO classroom_v5_diagnostic_attempts (
        student_key, student_id, learner_email, course_id, mode, status,
        duration_minutes, questions_json, draft_answers_json, started_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, '{}', ?, ?)`,
    )
    .run(
      studentKey,
      sid,
      cleanEmail,
      courseId,
      mode,
      built.durationMinutes,
      JSON.stringify(built.questions),
      now,
      now,
    );

  return {
    attemptId: Number(ins.lastInsertRowid),
    courseId,
    mode,
    status: "draft" as const,
    durationMinutes: built.durationMinutes,
    questions: sanitizeQuestionsForClient(built.questions),
    draftAnswers: {},
    startedAt: now,
  };
}

export function saveCourseDiagnosticDraftV5(
  db: RawSqliteDb,
  opts: {
    attemptId: number;
    draftAnswers: Record<string, any>;
    email?: string | null;
  },
) {
  ensureClassroomV5Schema(db);
  const now = Date.now();
  const cleanEmail = String(opts.email ?? "").trim().toLowerCase();
  if (cleanEmail) {
    db.prepare(
      `UPDATE classroom_v5_diagnostic_attempts
       SET draft_answers_json = ?, learner_email = CASE WHEN learner_email = '' THEN ? ELSE learner_email END, updated_at = ?
       WHERE id = ? AND status = 'draft'`,
    ).run(JSON.stringify(opts.draftAnswers ?? {}), cleanEmail, now, Number(opts.attemptId));
  } else {
    db.prepare(
      `UPDATE classroom_v5_diagnostic_attempts
       SET draft_answers_json = ?, updated_at = ?
       WHERE id = ? AND status = 'draft'`,
    ).run(JSON.stringify(opts.draftAnswers ?? {}), now, Number(opts.attemptId));
  }
  return { ok: true, savedAt: now };
}

function scoreSingleDiagnosticQuestionV5(
  q: DiagnosticQuestionItemV5,
  rawAns: unknown,
): { ratio: number; isFullCorrect: boolean; formattedStudentAns: string; errorTag: string } {
  if (rawAns === undefined || rawAns === null || rawAns === "") {
    return { ratio: 0, isFullCorrect: false, formattedStudentAns: "(Bỏ trống)", errorTag: "Chưa nắm công thức nền" };
  }
  if (q.questionType === "multiple_choice") {
    const expectedIdx = parseMultipleChoiceIndex(q._answerTex);
    const givenIdx =
      typeof rawAns === "number"
        ? rawAns
        : /^[0-3]$/.test(String(rawAns).trim())
          ? Number(String(rawAns).trim())
          : parseMultipleChoiceIndex(String(rawAns));
    const ok = expectedIdx >= 0 && givenIdx === expectedIdx;
    const letters = ["A", "B", "C", "D"];
    return {
      ratio: ok ? 1 : 0,
      isFullCorrect: ok,
      formattedStudentAns: letters[givenIdx] ?? String(rawAns),
      errorTag: ok ? "" : "Nhầm khái niệm / điều kiện cơ bản",
    };
  }

  if (q.questionType === "true_false") {
    const expectedArr = parseTrueFalseKey(q._answerTex, 4);
    let givenArr: Array<boolean | null> = [null, null, null, null];
    if (Array.isArray(rawAns)) {
      givenArr = [0, 1, 2, 3].map((i) =>
        typeof rawAns[i] === "boolean" ? rawAns[i] : rawAns[i] === "Đ" || rawAns[i] === "true" ? true : rawAns[i] === "S" || rawAns[i] === "false" ? false : null,
      );
    } else if (typeof rawAns === "string") {
      const parsed = parseTrueFalseKey(rawAns, 4);
      givenArr = parsed;
    }
    let hit = 0;
    for (let i = 0; i < 4; i++) {
      if (givenArr[i] !== null && givenArr[i] === expectedArr[i]) hit++;
    }
    // Thang điểm lũy tiến chuẩn Bộ GD&ĐT: 1 ý = 0.1, 2 ý = 0.25, 3 ý = 0.5, 4 ý = 1.0
    const moetScale = [0, 0.1, 0.25, 0.5, 1.0];
    const ratio = moetScale[hit] ?? 0;
    return {
      ratio,
      isFullCorrect: hit === 4,
      formattedStudentAns: givenArr.map((b) => (b === null ? "?" : b ? "Đ" : "S")).join(","),
      errorTag: hit === 4 ? "" : hit >= 2 ? "Sập bẫy ở ý phân hóa c, d" : "Hổng bản chất mệnh đề Đúng/Sai",
    };
  }

  // short_answer
  const ok = isShortAnswerMatch(String(rawAns), String(q._answerTex ?? ""));
  return {
    ratio: ok ? 1 : 0,
    isFullCorrect: ok,
    formattedStudentAns: String(rawAns).trim(),
    errorTag: ok ? "" : "Sai bước mô hình hóa thực tế / làm tròn",
  };
}

export function submitCourseDiagnosticV5(
  db: RawSqliteDb,
  opts: {
    attemptId: number;
    answers: Record<string, any>;
    studentId?: number | null;
    email?: string | null;
  },
) {
  ensureClassroomV5Schema(db);
  const row = db
    .prepare(`SELECT * FROM classroom_v5_diagnostic_attempts WHERE id = ? LIMIT 1`)
    .get(Number(opts.attemptId)) as any;
  if (!row) throw new Error("Không tìm thấy phiên làm bài Test Chẩn Đoán.");

  const courseId = Number(row.course_id);
  const cRow = tableExists(db, "courses")
    ? db.prepare("SELECT title FROM courses WHERE id = ? LIMIT 1").get(courseId)
    : null;
  const courseTitle = String(cRow?.title ?? `Khóa học #${courseId}`);

  const sid = Number(opts.studentId || row.student_id || 0);
  const cleanEmail = String(opts.email || row.learner_email || "").trim().toLowerCase();
  const studentKey =
    sid > 0
      ? `sid:${sid}`
      : cleanEmail
        ? `email:${cleanEmail}`
        : String(row.student_key);

  const questions = safeJson<DiagnosticQuestionItemV5[]>(row.questions_json, []);
  const answers = opts.answers ?? safeJson<Record<string, any>>(row.draft_answers_json, {});
  const now = Date.now();

  let totalWeight = 0;
  let earnedWeight = 0;

  const byTopic = new Map<
    string,
    {
      lessonId: number;
      lessonCode: string;
      topicTitle: string;
      position: number;
      earned: number;
      total: number;
      errors: string[];
    }
  >();

  const questionReviews: Array<any> = [];

  for (const q of questions) {
    const w = q.questionType === "true_false" ? 1.5 : q.questionType === "short_answer" ? 1.25 : 1.0;
    const sc = scoreSingleDiagnosticQuestionV5(q, answers[q.uid]);
    totalWeight += w;
    earnedWeight += w * sc.ratio;

    const cur = byTopic.get(q.lessonCode) ?? {
      lessonId: q.lessonId,
      lessonCode: q.lessonCode,
      topicTitle: q.topicTitle,
      position: q.topicPosition,
      earned: 0,
      total: 0,
      errors: [],
    };
    cur.earned += w * sc.ratio;
    cur.total += w;
    if (sc.errorTag) cur.errors.push(sc.errorTag);
    byTopic.set(q.lessonCode, cur);

    questionReviews.push({
      uid: q.uid,
      position: q.position,
      topicTitle: q.topicTitle,
      lessonCode: q.lessonCode,
      questionType: q.questionType,
      promptTex: q.promptTex,
      options: q.options,
      studentAnswer: sc.formattedStudentAns,
      correctAnswer: String(q._answerTex ?? ""),
      explanationTex: String(q._explanationTex ?? ""),
      isFullCorrect: sc.isFullCorrect,
      scoreRatio: sc.ratio,
      videoUrl: String(q._videoUrl ?? ""),
    });

    // Tự động ghi câu sai vào Sổ Phục Thù Lỗi Sai Cá Nhân (Tab Ôn tập)!
    if (!sc.isFullCorrect) {
      db.prepare(
        `INSERT INTO classroom_v5_mistake_notebook (
          student_key, student_id, learner_email, course_id, course_title,
          lesson_code, topic_title, question_uid, question_type, prompt_tex,
          options_json, correct_answer_tex, student_wrong_answer, explanation_tex,
          video_url, wrong_count, resolved, last_wrong_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
        ON CONFLICT(student_key, question_uid) DO UPDATE SET
          student_wrong_answer = excluded.student_wrong_answer,
          wrong_count = classroom_v5_mistake_notebook.wrong_count + 1,
          resolved = 0,
          last_wrong_at = excluded.last_wrong_at`,
      ).run(
        studentKey,
        sid,
        cleanEmail,
        courseId,
        courseTitle,
        q.lessonCode,
        q.topicTitle,
        q.uid,
        q.questionType,
        q.promptTex,
        JSON.stringify(q.options),
        String(q._answerTex ?? ""),
        sc.formattedStudentAns,
        String(q._explanationTex ?? ""),
        String(q._videoUrl ?? ""),
        now,
      );
    }
  }

  const baselineScore10 =
    totalWeight > 0 ? Math.round(((earnedWeight / totalWeight) * 10) * 10) / 10 : 0;

  // Tra toàn bộ chủ đề của khóa (kể cả khi làm Mini-Test 6 câu, các chủ đề chưa hỏi mặc định Vàng 55% chờ học)
  const allBps = db
    .prepare(
      `SELECT id, lesson_id, lesson_code, position, title, scene_timeline_json
       FROM lesson_v4_blueprints
       WHERE course_id = ? AND status = 'published'
       ORDER BY position ASC, id ASC`,
    )
    .all(courseId) as Array<any>;

  const topicResults: AdaptiveTopicStateV5[] = [];
  const bpList = allBps.length > 0
    ? allBps
    : Array.from(byTopic.values()).map((t) => ({
        id: t.lessonId,
        lesson_id: t.lessonId,
        lesson_code: t.lessonCode,
        position: t.position,
        title: t.topicTitle,
        scene_timeline_json: "[]",
      }));

  for (const bp of bpList) {
    const code = String(bp.lesson_code);
    const tested = byTopic.get(code);
    const pct = tested && tested.total > 0
      ? Math.round((tested.earned / tested.total) * 100)
      : Math.round(baselineScore10 * 10);
    const cls = classifyBandV5(pct);
    const scenes = safeJson<Array<{ scene: number; label: string; startSec: number }>>(
      bp.scene_timeline_json,
      [],
    );
    const trapScene = scenes[1] ?? scenes[0] ?? { scene: 1, label: "Lý thuyết cốt lõi", startSec: 0 };
    const recSec = cls.band === "amber" ? Number(trapScene.startSec || 0) : 0;
    const recLabel =
      cls.band === "amber"
        ? String(trapScene.label || "Phân cảnh 2: Chiến thuật & Bẫy")
        : String(scenes[0]?.label || "Phân cảnh 1: Khung & Công thức");
    const errArch = tested?.errors[0] || (cls.band === "green" ? "Nắm vững nền tảng" : "Cần rèn thêm phản xạ");

    db.prepare(
      `INSERT INTO classroom_v5_topic_mastery (
        student_key, student_id, learner_email, course_id, lesson_id, lesson_code,
        topic_title, position, baseline_pct, current_pct, band, recommended_level,
        video_action, recommended_scene_sec, recommended_scene_label, error_archetype,
        revenge_needed, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(student_key, course_id, lesson_code) DO UPDATE SET
        student_id = CASE WHEN excluded.student_id > 0 THEN excluded.student_id ELSE classroom_v5_topic_mastery.student_id END,
        learner_email = CASE WHEN excluded.learner_email != '' THEN excluded.learner_email ELSE classroom_v5_topic_mastery.learner_email END,
        baseline_pct = CASE WHEN ? = 'full' OR classroom_v5_topic_mastery.baseline_pct = 0 THEN excluded.baseline_pct ELSE classroom_v5_topic_mastery.baseline_pct END,
        current_pct = excluded.current_pct,
        band = excluded.band,
        recommended_level = excluded.recommended_level,
        video_action = excluded.video_action,
        recommended_scene_sec = excluded.recommended_scene_sec,
        recommended_scene_label = excluded.recommended_scene_label,
        error_archetype = excluded.error_archetype,
        updated_at = excluded.updated_at`,
    ).run(
      studentKey,
      sid,
      cleanEmail,
      courseId,
      Number(bp.lesson_id || bp.id),
      code,
      scrubBannedMathTokens(String(bp.title)),
      Number(bp.position || 1),
      pct,
      pct,
      cls.band,
      cls.recommendedLevel,
      cls.videoAction,
      recSec,
      recLabel,
      errArch,
      cls.band === "red" ? 1 : 0,
      now,
      String(row.mode),
    );

    topicResults.push({
      lessonId: Number(bp.lesson_id || bp.id),
      lessonCode: code,
      topicTitle: scrubBannedMathTokens(String(bp.title)),
      position: Number(bp.position || 1),
      baselinePct: pct,
      currentPct: pct,
      band: cls.band,
      bandLabel: cls.bandLabel,
      recommendedLevel: cls.recommendedLevel,
      videoAction: cls.videoAction,
      videoActionLabel: cls.videoActionLabel,
      recommendedSceneSec: recSec,
      recommendedSceneLabel: recLabel,
      errorArchetype: errArch,
      solvedCount: 0,
      twinSolvedCount: 0,
      revengeNeeded: cls.band === "red",
    });
  }

  db.prepare(
    `UPDATE classroom_v5_diagnostic_attempts
     SET student_key = ?, student_id = ?, learner_email = ?, status = 'submitted',
         submitted_answers_json = ?, baseline_score_10 = ?, earned_points = ?, max_points = ?,
         topic_results_json = ?, submitted_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    studentKey,
    sid,
    cleanEmail,
    JSON.stringify(answers),
    baselineScore10,
    Math.round(earnedWeight * 100) / 100,
    Math.round(totalWeight * 100) / 100,
    JSON.stringify(topicResults),
    now,
    now,
    Number(opts.attemptId),
  );

  const dashboard = getCourseAdaptiveDashboardV5(db, {
    courseId,
    studentId: sid,
    email: cleanEmail,
    guestKey: studentKey,
  });
  return {
    attemptId: Number(opts.attemptId),
    courseId,
    mode: String(row.mode) as "mini6" | "full",
    baselineScore10,
    currentScore10: baselineScore10,
    deltaScore10: 0,
    redCount: topicResults.filter((t) => t.band === "red").length,
    amberCount: topicResults.filter((t) => t.band === "amber").length,
    greenCount: topicResults.filter((t) => t.band === "green").length,
    topics: topicResults,
    topicBreakdown: topicResults,
    recommendedNextTopic: dashboard.recommendedNextTopic,
    questionReviews,
    dashboard,
  };
}

export function getCourseAdaptiveDashboardV5(
  db: RawSqliteDb,
  opts: {
    courseId: number;
    studentId?: number | null;
    email?: string | null;
    guestKey?: string | null;
  },
) {
  ensureClassroomV5Schema(db);
  reconcileEmailDiagnosticToStudentV5(db, opts);
  const courseId = Number(opts.courseId);
  const studentKey = buildStudentIdentityKeyV5(opts);

  const latestSubmitted = db
    .prepare(
      `SELECT id, mode, baseline_score_10, submitted_at
       FROM classroom_v5_diagnostic_attempts
       WHERE student_key = ? AND course_id = ? AND status = 'submitted'
       ORDER BY CASE WHEN mode = 'full' THEN 0 ELSE 1 END, submitted_at DESC
       LIMIT 1`,
    )
    .get(studentKey, courseId) as any;

  const hasDraft = db
    .prepare(
      `SELECT id, mode, updated_at FROM classroom_v5_diagnostic_attempts
       WHERE student_key = ? AND course_id = ? AND status = 'draft'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(studentKey, courseId) as any;

  const rows = db
    .prepare(
      `SELECT * FROM classroom_v5_topic_mastery
       WHERE student_key = ? AND course_id = ?
       ORDER BY position ASC, id ASC`,
    )
    .all(studentKey, courseId) as Array<any>;

  const topics: AdaptiveTopicStateV5[] = rows.map((r) => {
    const cls = classifyBandV5(Number(r.current_pct ?? 0));
    return {
      lessonId: Number(r.lesson_id || 0),
      lessonCode: String(r.lesson_code),
      topicTitle: String(r.topic_title),
      position: Number(r.position || 1),
      baselinePct: Number(r.baseline_pct ?? 0),
      currentPct: Number(r.current_pct ?? 0),
      band: cls.band,
      bandLabel: cls.bandLabel,
      recommendedLevel: Number(r.recommended_level || cls.recommendedLevel) as 1 | 2 | 3,
      videoAction: cls.videoAction,
      videoActionLabel: cls.videoActionLabel,
      recommendedSceneSec: Number(r.recommended_scene_sec ?? 0),
      recommendedSceneLabel: String(r.recommended_scene_label ?? ""),
      errorArchetype: String(r.error_archetype ?? ""),
      solvedCount: Number(r.solved_count ?? 0),
      twinSolvedCount: Number(r.twin_solved_count ?? 0),
      revengeNeeded: Number(r.revenge_needed ?? 0) === 1,
    };
  });

  // Sắp xếp lộ trình ưu tiên cá nhân hóa: Phục thù -> Đỏ -> Vàng -> Xanh
  const priorityOrder = [...topics].sort((a, b) => {
    if (a.revengeNeeded !== b.revengeNeeded) return a.revengeNeeded ? -1 : 1;
    const rank = (band: TopicBandV5) => (band === "red" ? 0 : band === "amber" ? 1 : 2);
    if (rank(a.band) !== rank(b.band)) return rank(a.band) - rank(b.band);
    return a.position - b.position;
  });

  const baselineScore10 = latestSubmitted
    ? Number(latestSubmitted.baseline_score_10 ?? 0)
    : topics.length > 0
      ? Math.round((topics.reduce((s, t) => s + t.baselinePct, 0) / topics.length / 10) * 10) / 10
      : 0;

  const currentScore10 =
    topics.length > 0
      ? Math.round((topics.reduce((s, t) => s + t.currentPct, 0) / topics.length / 10) * 10) / 10
      : baselineScore10;

  const deltaScore10 = Math.round((currentScore10 - baselineScore10) * 10) / 10;
  const redCount = topics.filter((t) => t.band === "red").length;
  const amberCount = topics.filter((t) => t.band === "amber").length;
  const greenCount = topics.filter((t) => t.band === "green").length;

  const totalTopics = Math.max(1, topics.length);
  const tier2Unlocked = Boolean(latestSubmitted) && redCount <= Math.floor(totalTopics * 0.5);
  const tier3Unlocked = Boolean(latestSubmitted) && (redCount === 0 || currentScore10 >= 7.5);
  const targetMilestoneScore10 = Math.min(10, Math.round((Math.max(4.5, baselineScore10) + 1.5) * 10) / 10);

  const leaveStatus = getCourseLeaveStatusV5(db, {
    courseId,
    studentId: opts.studentId,
    email: opts.email,
  });

  return {
    courseId,
    diagnosticCompleted: Boolean(latestSubmitted && latestSubmitted.mode === "full"),
    miniDiagnosticCompleted: Boolean(latestSubmitted && latestSubmitted.mode === "mini6"),
    hasAnyDiagnostic: Boolean(latestSubmitted),
    draftAttemptId: hasDraft ? Number(hasDraft.id) : null,
    baselineScore10,
    currentScore10,
    deltaScore10,
    targetMilestoneScore10,
    redCount,
    amberCount,
    greenCount,
    recommendedNextTopic: priorityOrder[0] ?? null,
    prioritizedTopics: priorityOrder,
    topicsBySyllabusOrder: topics,
    examTiers: {
      tier1TopicClusterUnlocked: Boolean(latestSubmitted),
      tier2Standard90mUnlocked: tier2Unlocked,
      tier3ProvincialRevengeUnlocked: tier3Unlocked,
      recommendationLabel: !latestSubmitted
        ? "Hoàn thành Bài Test Chẩn Đoán Đầu Khóa để hệ thống mở lộ trình Đề phù hợp trình độ."
        : !tier2Unlocked
          ? `Ưu tiên lấp ${redCount} chủ đề Đỏ trước, sau đó làm Đề Cụm Chủ Đề 30 phút để lên mốc ${targetMilestoneScore10}đ.`
          : !tier3Unlocked
            ? `Đã mở Đề Chuẩn Cấu Trúc 90 phút (mục tiêu ${targetMilestoneScore10}đ). Xóa nốt ${redCount} chủ đề Đỏ để mở Đề Sở/Trường Chuyên 8.5+!`
            : "Đã vững toàn bộ nền tảng (0 chủ đề Đỏ) — Sẵn sàng chinh phục Đề Trường/Sở 90 phút & Đề Song Sinh 1–1 mức 8.5–10đ!",
    },
    leaveStatus,
  };
}

export function recordTopicLearningEscalationV5(
  db: RawSqliteDb,
  opts: {
    courseId: number;
    lessonId?: number | null;
    lessonCode?: string | null;
    studentId?: number | null;
    email?: string | null;
    guestKey?: string | null;
    isCorrect: boolean;
    isTwin1to1?: boolean;
    fromExam90m?: boolean;
    questionMeta?: {
      uid: string;
      questionType?: string;
      promptTex?: string;
      options?: string[];
      correctAnswerTex?: string;
      studentAnswer?: string;
      explanationTex?: string;
      videoUrl?: string;
    };
  },
) {
  ensureClassroomV5Schema(db);
  const courseId = Number(opts.courseId);
  const studentKey = buildStudentIdentityKeyV5(opts);
  const sid = Number(opts.studentId ?? 0);
  const cleanEmail = String(opts.email ?? "").trim().toLowerCase();
  const now = Date.now();

  let bp: any = null;
  if (opts.lessonCode) {
    bp = db
      .prepare("SELECT * FROM lesson_v4_blueprints WHERE course_id = ? AND lesson_code = ? LIMIT 1")
      .get(courseId, String(opts.lessonCode));
  }
  if (!bp && opts.lessonId) {
    bp = db
      .prepare("SELECT * FROM lesson_v4_blueprints WHERE course_id = ? AND (lesson_id = ? OR id = ?) LIMIT 1")
      .get(courseId, Number(opts.lessonId), Number(opts.lessonId));
  }
  const lessonCode = String(bp?.lesson_code || opts.lessonCode || `LESSON_${opts.lessonId || 1}`);
  const topicTitle = scrubBannedMathTokens(String(bp?.title || lessonCode));

  const existing = db
    .prepare(
      `SELECT * FROM classroom_v5_topic_mastery WHERE student_key = ? AND course_id = ? AND lesson_code = ? LIMIT 1`,
    )
    .get(studentKey, courseId, lessonCode) as any;

  const prevPct = existing ? Number(existing.current_pct ?? 50) : 50;
  const prevBase = existing ? Number(existing.baseline_pct ?? prevPct) : prevPct;
  const prevStreak = existing ? Number(existing.exam_wrong_streak ?? 0) : 0;

  let nextPct = prevPct;
  let nextStreak = prevStreak;
  let revenge = existing ? Number(existing.revenge_needed ?? 0) : 0;

  if (opts.isCorrect) {
    const boost = opts.isTwin1to1 ? 16 : opts.fromExam90m ? 14 : 10;
    nextPct = Math.min(100, prevPct + boost);
    nextStreak = 0;
    if (nextPct >= 65) revenge = 0;
    if (opts.questionMeta?.uid) {
      db.prepare(
        `UPDATE classroom_v5_mistake_notebook SET resolved = 1, resolved_at = ? WHERE student_key = ? AND question_uid = ?`,
      ).run(now, studentKey, opts.questionMeta.uid);
    }
  } else {
    const drop = opts.fromExam90m ? 12 : 6;
    nextPct = Math.max(10, prevPct - drop);
    nextStreak = opts.fromExam90m ? prevStreak + 1 : prevStreak;
    if (nextStreak >= 2 || nextPct < 45) revenge = 1;

    if (opts.questionMeta?.uid && opts.questionMeta?.promptTex) {
      const cRow = tableExists(db, "courses")
        ? db.prepare("SELECT title FROM courses WHERE id = ? LIMIT 1").get(courseId)
        : null;
      db.prepare(
        `INSERT INTO classroom_v5_mistake_notebook (
          student_key, student_id, learner_email, course_id, course_title,
          lesson_code, topic_title, question_uid, question_type, prompt_tex,
          options_json, correct_answer_tex, student_wrong_answer, explanation_tex,
          video_url, wrong_count, resolved, last_wrong_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
        ON CONFLICT(student_key, question_uid) DO UPDATE SET
          student_wrong_answer = excluded.student_wrong_answer,
          wrong_count = classroom_v5_mistake_notebook.wrong_count + 1,
          resolved = 0,
          last_wrong_at = excluded.last_wrong_at`,
      ).run(
        studentKey,
        sid,
        cleanEmail,
        courseId,
        String(cRow?.title ?? `Khóa #${courseId}`),
        lessonCode,
        topicTitle,
        opts.questionMeta.uid,
        String(opts.questionMeta.questionType ?? "multiple_choice"),
        scrubBannedMathTokens(opts.questionMeta.promptTex),
        JSON.stringify(opts.questionMeta.options ?? []),
        String(opts.questionMeta.correctAnswerTex ?? ""),
        String(opts.questionMeta.studentAnswer ?? ""),
        scrubBannedMathTokens(String(opts.questionMeta.explanationTex ?? "")),
        normalizePlayableMediaUrlV5(opts.questionMeta.videoUrl || bp?.video_url || ""),
        now,
      );
    }
  }

  const cls = classifyBandV5(nextPct);
  const scenes = safeJson<Array<{ scene: number; label: string; startSec: number }>>(
    bp?.scene_timeline_json,
    [],
  );
  const trapScene = scenes[1] ?? scenes[0] ?? { scene: 1, label: "Lý thuyết cốt lõi", startSec: 0 };

  db.prepare(
    `INSERT INTO classroom_v5_topic_mastery (
      student_key, student_id, learner_email, course_id, lesson_id, lesson_code,
      topic_title, position, baseline_pct, current_pct, band, recommended_level,
      video_action, recommended_scene_sec, recommended_scene_label, error_archetype,
      solved_count, twin_solved_count, exam_wrong_streak, revenge_needed, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_key, course_id, lesson_code) DO UPDATE SET
      current_pct = excluded.current_pct,
      band = excluded.band,
      recommended_level = excluded.recommended_level,
      video_action = excluded.video_action,
      recommended_scene_sec = excluded.recommended_scene_sec,
      recommended_scene_label = excluded.recommended_scene_label,
      solved_count = classroom_v5_topic_mastery.solved_count + ?,
      twin_solved_count = classroom_v5_topic_mastery.twin_solved_count + ?,
      exam_wrong_streak = excluded.exam_wrong_streak,
      revenge_needed = excluded.revenge_needed,
      updated_at = excluded.updated_at`,
  ).run(
    studentKey,
    sid,
    cleanEmail,
    courseId,
    Number(bp?.lesson_id || opts.lessonId || 0),
    lessonCode,
    topicTitle,
    Number(bp?.position || 1),
    prevBase,
    nextPct,
    cls.band,
    cls.recommendedLevel,
    cls.videoAction,
    cls.band === "amber" ? Number(trapScene.startSec || 0) : 0,
    cls.band === "amber" ? String(trapScene.label || "") : String(scenes[0]?.label || ""),
    opts.isCorrect ? "Đang tiến bộ vững chắc" : "Cần làm câu song sinh đổi số 1–1 để khóa lỗi",
    opts.isCorrect ? 1 : 0,
    opts.isCorrect && opts.isTwin1to1 ? 1 : 0,
    nextStreak,
    revenge,
    now,
    opts.isCorrect ? 1 : 0,
    opts.isCorrect && opts.isTwin1to1 ? 1 : 0,
  );

  return getCourseAdaptiveDashboardV5(db, {
    courseId,
    studentId: sid,
    email: cleanEmail,
    guestKey: studentKey,
  });
}

// ============================================================================
// BÀN ĐIỀU HƯỚNG 3 NHIỆM VỤ HÔM NAY & SỔ PHỤC THÙ LỖI SAI (XÓA CHỒNG CHÉO 5 TAB)
// ============================================================================
export function getTop3AdaptiveTodayTasksV5(
  db: RawSqliteDb,
  opts: {
    studentId?: number | null;
    email?: string | null;
    enrolledCourseIds?: number[];
  },
) {
  ensureClassroomV5Schema(db);
  reconcileEmailDiagnosticToStudentV5(db, opts);
  const studentKey = buildStudentIdentityKeyV5(opts);
  const courseIds = Array.from(new Set((opts.enrolledCourseIds ?? []).map(Number).filter((x) => x > 0)));

  const tasks: Array<{
    id: string;
    kind: "diagnostic_gate" | "revenge_10m" | "red_topic" | "amber_topic" | "exam_milestone";
    badge: string;
    title: string;
    subtitle: string;
    courseId: number;
    courseTitle: string;
    lessonId: number | null;
    lessonCode: string | null;
    ctaLabel: string;
  }> = [];

  for (const cid of courseIds) {
    if (tasks.length >= 3) break;
    const cRow = tableExists(db, "courses")
      ? db.prepare("SELECT title FROM courses WHERE id = ? LIMIT 1").get(cid)
      : null;
    const cTitle = String(cRow?.title ?? `Khóa học #${cid}`);
    const dash = getCourseAdaptiveDashboardV5(db, {
      courseId: cid,
      studentId: opts.studentId,
      email: opts.email,
    });
    if (dash.leaveStatus.isPaused) continue;

    if (!dash.diagnosticCompleted) {
      tasks.push({
        id: `diag_${cid}`,
        kind: "diagnostic_gate",
        badge: "🎯 Bước 1 Bắt buộc",
        title: `Làm Bài Test Chẩn Đoán Đầu Khóa — ${cTitle}`,
        subtitle: "Bao phủ 100% chủ đề khóa học để hệ thống đo mốc điểm đầu vào và xếp đúng Video, Bài tập, Đề.",
        courseId: cid,
        courseTitle: cTitle,
        lessonId: null,
        lessonCode: null,
        ctaLabel: dash.draftAttemptId ? "Làm tiếp bài Test đang dở" : "Bắt đầu Test Đầu Khóa",
      });
      continue;
    }

    const next = dash.recommendedNextTopic;
    if (next) {
      if (next.revengeNeeded || next.band === "red") {
        tasks.push({
          id: `red_${cid}_${next.lessonCode}`,
          kind: next.revengeNeeded ? "revenge_10m" : "red_topic",
          badge: next.revengeNeeded ? "🔥 Ôn Phục Thù 10p" : "🔴 Lấp Lỗ Hổng Gốc",
          title: next.topicTitle,
          subtitle: `${cTitle} · Hiện tại ${next.currentPct}% (${next.videoActionLabel})`,
          courseId: cid,
          courseTitle: cTitle,
          lessonId: next.lessonId,
          lessonCode: next.lessonCode,
          ctaLabel: "Vào học & Làm câu đổi số 1–1",
        });
      } else if (next.band === "amber") {
        tasks.push({
          id: `amber_${cid}_${next.lessonCode}`,
          kind: "amber_topic",
          badge: "🟡 Nâng Bậc Thực Chiến",
          title: next.topicTitle,
          subtitle: `${cTitle} · Tua thẳng mốc bẫy (${Math.round(next.recommendedSceneSec)}s) & luyện Mức ${next.recommendedLevel}`,
          courseId: cid,
          courseTitle: cTitle,
          lessonId: next.lessonId,
          lessonCode: next.lessonCode,
          ctaLabel: "Vào lấp bẫy nâng lên Xanh",
        });
      } else {
        tasks.push({
          id: `exam_${cid}`,
          kind: "exam_milestone",
          badge: "🏆 Đã Vững Nền",
          title: `Thử sức Phòng Đề Thực Chiến — ${cTitle}`,
          subtitle: `Điểm năng lực đã tăng từ ${dash.baselineScore10}đ lên ${dash.currentScore10}đ (+${dash.deltaScore10}đ)`,
          courseId: cid,
          courseTitle: cTitle,
          lessonId: next.lessonId,
          lessonCode: next.lessonCode,
          ctaLabel: "Vào Phòng Đề của khóa",
        });
      }
    }
  }

  const unresolvedMistakes = Number(
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM classroom_v5_mistake_notebook WHERE student_key = ? AND resolved = 0`)
      .get(studentKey)?.cnt ?? 0,
  );

  return {
    tasks: tasks.slice(0, 3),
    unresolvedMistakeCount: unresolvedMistakes,
  };
}

export function getUnifiedMistakeNotebookV5(
  db: RawSqliteDb,
  opts: {
    studentId?: number | null;
    email?: string | null;
    includeResolved?: boolean;
  },
) {
  ensureClassroomV5Schema(db);
  reconcileEmailDiagnosticToStudentV5(db, opts);
  const studentKey = buildStudentIdentityKeyV5(opts);
  const cond = opts.includeResolved ? "" : "AND resolved = 0";
  const rows = db
    .prepare(
      `SELECT * FROM classroom_v5_mistake_notebook
       WHERE student_key = ? ${cond}
       ORDER BY resolved ASC, last_wrong_at DESC
       LIMIT 60`,
    )
    .all(studentKey) as Array<any>;

  const mappedItems = rows.map((r) => ({
      id: Number(r.id),
      courseId: Number(r.course_id),
      courseTitle: String(r.course_title),
      lessonCode: String(r.lesson_code),
      topicTitle: String(r.topic_title),
      questionUid: String(r.question_uid),
      questionType: String(r.question_type),
      promptTex: String(r.prompt_tex),
      options: safeJson<string[]>(r.options_json, []),
      correctAnswerTex: String(r.correct_answer_tex),
      studentWrongAnswer: String(r.student_wrong_answer),
      explanationTex: String(r.explanation_tex),
      videoUrl: normalizePlayableMediaUrlV5(r.video_url),
      wrongCount: Number(r.wrong_count || 1),
      resolved: Number(r.resolved) === 1,
      lastWrongAt: Number(r.last_wrong_at || 0),
    }));
  return {
    unresolvedCount: rows.filter((r) => Number(r.resolved) === 0).length,
    items: mappedItems,
    mistakes: mappedItems,
  };
}

// ============================================================================
// PHASE 2A AN TOÀN 1 CHỦ: BẢO LƯU GÓI HỌC TẠM THỜI 15–30 NGÀY (TỰ CỘNG BÙ HẠN)
// ============================================================================
export function getCourseLeaveStatusV5(
  db: RawSqliteDb,
  opts: { courseId: number; studentId?: number | null; email?: string | null },
) {
  ensureClassroomV5Schema(db);
  const sid = Number(opts.studentId ?? 0);
  const em = String(opts.email ?? "").trim().toLowerCase();
  const cid = Number(opts.courseId);
  const now = Date.now();

  const rows = db
    .prepare(
      `SELECT * FROM classroom_v5_entitlement_leaves
       WHERE course_id = ? AND ((? > 0 AND student_id = ?) OR (? != '' AND lower(learner_email) = ?))
       ORDER BY id DESC`,
    )
    .all(cid, sid, sid, em, em) as Array<any>;

  const activePause = rows.find((r) => r.status === "paused");
  // Nếu đã quá hạn auto_resume_at thì tự động mở lại và cộng bù ngày
  if (activePause && Number(activePause.auto_resume_at) > 0 && now >= Number(activePause.auto_resume_at)) {
    const ext = Math.max(0, Number(activePause.auto_resume_at) - Number(activePause.paused_at));
    db.prepare(
      `UPDATE classroom_v5_entitlement_leaves
       SET status = 'resumed', resumed_at = ?, extended_ms = ?, updated_at = ?
       WHERE id = ?`,
    ).run(now, ext, now, activePause.id);
    return {
      isPaused: false,
      usedLeaveCount: rows.length,
      canStudentRequestLeave: rows.length === 0,
      pausedAt: null,
      autoResumeAt: null,
      totalExtendedDays: Math.round(
        rows.reduce((s, r) => s + Number(r.id === activePause.id ? ext : r.extended_ms || 0), 0) / 86_400_000,
      ),
    };
  }

  return {
    isPaused: Boolean(activePause),
    activeLeaveId: activePause ? Number(activePause.id) : null,
    usedLeaveCount: rows.length,
    canStudentRequestLeave: rows.length === 0,
    pausedAt: activePause ? Number(activePause.paused_at) : null,
    autoResumeAt: activePause ? Number(activePause.auto_resume_at) : null,
    requestedDays: activePause ? Number(activePause.requested_days) : 0,
    reason: activePause ? String(activePause.reason ?? "") : "",
    totalExtendedDays: Math.round(
      rows.reduce((s, r) => s + Number(r.extended_ms || 0), 0) / 86_400_000,
    ),
  };
}

export function pauseCourseEntitlementV5(
  db: RawSqliteDb,
  opts: {
    courseId: number;
    studentId?: number | null;
    email?: string | null;
    days?: number;
    reason?: string;
    actorRole?: "student" | "admin";
  },
) {
  ensureClassroomV5Schema(db);
  const cid = Number(opts.courseId);
  const sid = Number(opts.studentId ?? 0);
  const em = String(opts.email ?? "").trim().toLowerCase();
  const actor = opts.actorRole === "admin" ? "admin" : "student";
  if (sid <= 0 && !em) throw new Error("Cần đăng nhập tài khoản học viên để bảo lưu khóa học.");

  const cur = getCourseLeaveStatusV5(db, { courseId: cid, studentId: sid, email: em });
  if (cur.isPaused) throw new Error("Khóa học này đang trong trạng thái bảo lưu tạm thời.");
  if (actor === "student" && cur.usedLeaveCount >= 1) {
    throw new Error("Mỗi khóa học học viên được tự bảo lưu tối đa 1 lần. Liên hệ Thầy/Admin nếu cần hỗ trợ đặc biệt.");
  }

  const days = Math.min(30, Math.max(7, Math.round(Number(opts.days ?? 15))));
  const now = Date.now();
  const autoResumeAt = now + days * 86_400_000;

  db.prepare(
    `INSERT INTO classroom_v5_entitlement_leaves (
      student_id, learner_email, course_id, status, requested_days, reason,
      paused_at, auto_resume_at, actor_role, updated_at
    ) VALUES (?, ?, ?, 'paused', ?, ?, ?, ?, ?, ?)`,
  ).run(
    sid,
    em,
    cid,
    days,
    String(opts.reason ?? "Bận ôn thi định kỳ tại trường").trim().slice(0, 200),
    now,
    autoResumeAt,
    actor,
    now,
  );

  return getCourseLeaveStatusV5(db, { courseId: cid, studentId: sid, email: em });
}

export function resumeCourseEntitlementV5(
  db: RawSqliteDb,
  opts: {
    courseId: number;
    studentId?: number | null;
    email?: string | null;
  },
) {
  ensureClassroomV5Schema(db);
  const cid = Number(opts.courseId);
  const sid = Number(opts.studentId ?? 0);
  const em = String(opts.email ?? "").trim().toLowerCase();
  const now = Date.now();

  const activePause = db
    .prepare(
      `SELECT * FROM classroom_v5_entitlement_leaves
       WHERE course_id = ? AND status = 'paused'
         AND ((? > 0 AND student_id = ?) OR (? != '' AND lower(learner_email) = ?))
       ORDER BY id DESC LIMIT 1`,
    )
    .get(cid, sid, sid, em, em) as any;

  if (!activePause) throw new Error("Khóa học hiện không ở trạng thái bảo lưu.");

  const extMs = Math.max(86_400_000, now - Number(activePause.paused_at));
  db.prepare(
    `UPDATE classroom_v5_entitlement_leaves
     SET status = 'resumed', resumed_at = ?, extended_ms = ?, updated_at = ?
     WHERE id = ?`,
  ).run(now, extMs, now, activePause.id);

  // Cộng bù ngày hết hạn trên student_entitlements / offline_course_email_grants nếu có cột expires_at
  try {
    const entCols = getCols(db, "student_entitlements");
    if (sid > 0 && entCols.has("expires_at_ms")) {
      db.prepare(
        `UPDATE student_entitlements
         SET expires_at_ms = CASE WHEN expires_at_ms > 0 THEN expires_at_ms + ? ELSE expires_at_ms END
         WHERE student_id = ?`,
      ).run(extMs, sid);
    }
  } catch {}

  return getCourseLeaveStatusV5(db, { courseId: cid, studentId: sid, email: em });
}

// ============================================================================
// ADMIN 1 CỬA: KHO VIDEO TRỰC QUAN + BẢNG GẮN HÀNG LOẠT + HOÀN TÁC 1 CHẠM
// ============================================================================
export function adminSearchVideoCatalogV5(
  db: RawSqliteDb,
  opts: { query?: string; grade?: string; limit?: number },
) {
  ensureClassroomV5Schema(db);
  const q = String(opts.query ?? "").trim().toLowerCase();
  const g = String(opts.grade ?? "").trim().replace(/[^0-9]/g, "");
  const limit = Math.min(80, Math.max(10, Number(opts.limit ?? 40)));

  const items: Array<{
    key: string;
    source: "blueprint_distilled" | "solution_bank";
    title: string;
    grade: string;
    rawUrl: string;
    previewUrl: string;
    durationSec: number;
    sceneCount: number;
    sceneTimeline: any[];
  }> = [];

  const seenUrls = new Set<string>();
  const isPlayableCatalogUrl = (u: string): boolean => {
    if (!u) return false;
    if (/drive\.google\.com|\/api\/media\/drive-mp4\//i.test(u)) return true;
    if (/^https?:\/\//i.test(u)) return true;
    if (u.startsWith("/lesson-videos/") || u.startsWith("lesson-videos/")) {
      const rel = u.replace(/^\/+/, "").replace(/^lesson-videos\//, "");
      const candidates = [
        path.join("/srv/hoc-toan/blobs/lesson-videos", rel),
        path.join("/srv/hoc-toan/blobs/lesson-videos", path.basename(rel)),
        path.resolve(process.cwd(), "blobs/lesson-videos", rel),
        path.resolve(process.cwd(), "public/lesson-videos", rel),
      ];
      return candidates.some((p) => {
        try {
          return fs.existsSync(p) && fs.statSync(p).isFile() && fs.statSync(p).size >= 10_000;
        } catch {
          return false;
        }
      });
    }
    return true;
  };

  // 1. Toàn bộ Video Lý thuyết Chưng cất từ lesson_v4_blueprints (ưu tiên 20 video TN THPT + 16 video V-ACT/H-SCA/SAT có part_videos / Drive MP4)
  const bps = db
    .prepare(
      `SELECT b.lesson_code, b.title, b.video_url, b.scene_timeline_json, b.part_videos_json, c.grade
       FROM lesson_v4_blueprints b
       LEFT JOIN courses c ON c.id = b.course_id
       ORDER BY CASE WHEN COALESCE(b.part_videos_json, '[]') != '[]' THEN 0 WHEN b.video_url LIKE '%drive.google.com%' THEN 1 ELSE 2 END, b.course_id ASC, b.position ASC`,
    )
    .all() as Array<any>;

  for (const bp of bps) {
    const bpGrade = String(bp.grade ?? "12").replace(/[^0-9]/g, "") || "12";
    if (g && bpGrade !== g) continue;
    const parts = safeJson<any[]>(bp.part_videos_json, []);
    if (parts.length > 0) {
      for (const pv of parts) {
        const rawUrl = String(pv.videoUrl ?? "").trim();
        if (!rawUrl || seenUrls.has(rawUrl) || !isPlayableCatalogUrl(rawUrl)) continue;
        const fullTitle = `${pv.videoCode || bp.lesson_code} · ${pv.title}`;
        if (q && !fullTitle.toLowerCase().includes(q) && !String(bp.title).toLowerCase().includes(q)) continue;
        seenUrls.add(rawUrl);
        items.push({
          key: `pv_${pv.videoCode || items.length}`,
          source: "blueprint_distilled",
          title: fullTitle,
          grade: bpGrade,
          rawUrl,
          previewUrl: normalizePlayableMediaUrlV5(rawUrl),
          durationSec: Number(pv.durationSec ?? 0),
          sceneCount: Array.isArray(pv.sceneTimeline) ? pv.sceneTimeline.length : 0,
          sceneTimeline: Array.isArray(pv.sceneTimeline) ? pv.sceneTimeline : [],
        });
      }
    } else if (bp.video_url) {
      const rawUrl = String(bp.video_url).trim();
      if (!rawUrl || seenUrls.has(rawUrl) || !isPlayableCatalogUrl(rawUrl)) continue;
      const fullTitle = `${bp.lesson_code} · ${bp.title}`;
      if (q && !fullTitle.toLowerCase().includes(q)) continue;
      seenUrls.add(rawUrl);
      const sc = safeJson<any[]>(bp.scene_timeline_json, []);
      items.push({
        key: `bp_${bp.lesson_code}`,
        source: "blueprint_distilled",
        title: fullTitle,
        grade: bpGrade,
        rawUrl,
        previewUrl: normalizePlayableMediaUrlV5(rawUrl),
        durationSec: sc.length > 0 ? Number(sc[sc.length - 1]?.endSec ?? 0) : 0,
        sceneCount: sc.length,
        sceneTimeline: sc,
      });
    }
  }

  // 2. Kho solution_videos trên máy chủ
  if (tableExists(db, "solution_videos") && items.length < limit) {
    const svCols = getCols(db, "solution_videos");
    const gradeSel = svCols.has("grade") ? ", grade" : "";
    const rows = db
      .prepare(
        `SELECT id, title, video_url${gradeSel}
         FROM solution_videos
         WHERE COALESCE(video_url, '') != ''
         ORDER BY id DESC LIMIT 120`,
      )
      .all() as Array<any>;
    for (const r of rows) {
      if (items.length >= limit) break;
      const rawUrl = String(r.video_url ?? "").trim();
      if (!rawUrl || seenUrls.has(rawUrl) || !isPlayableCatalogUrl(rawUrl)) continue;
      const rGrade = String(r.grade ?? "").replace(/[^0-9]/g, "");
      if (g && rGrade && rGrade !== g) continue;
      const rTitle = String(r.title ?? `Video #${r.id}`);
      if (q && !rTitle.toLowerCase().includes(q) && !rawUrl.toLowerCase().includes(q)) continue;
      seenUrls.add(rawUrl);
      items.push({
        key: `sv_${r.id}`,
        source: "solution_bank",
        title: `#${r.id} · ${rTitle}`,
        grade: rGrade || "12",
        rawUrl,
        previewUrl: normalizePlayableMediaUrlV5(rawUrl),
        durationSec: 0,
        sceneCount: 0,
        sceneTimeline: [],
      });
    }
  }

  return { videos: items.slice(0, limit) };
}

export function recordAdminBlueprintUndoSnapshotV5(
  db: RawSqliteDb,
  opts: { courseId: number; actionKind: string; summaryLabel: string; targetCode?: string },
): number {
  ensureClassroomV5Schema(db);
  const cid = Number(opts.courseId);
  const rows = db
    .prepare(`SELECT * FROM lesson_v4_blueprints WHERE course_id = ? ORDER BY position ASC, id ASC`)
    .all(cid);
  const ins = db
    .prepare(
      `INSERT INTO classroom_v5_admin_audit_snapshots (
        course_id, action_kind, summary_label, target_code, before_json, restored, created_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(
      cid,
      opts.actionKind,
      opts.summaryLabel,
      String(opts.targetCode ?? ""),
      JSON.stringify(rows),
      Date.now(),
    );
  return Number(ins.lastInsertRowid);
}

export function adminBulkBindCourseVideosV5(
  db: RawSqliteDb,
  opts: {
    courseId: number;
    bindings: Array<{
      lessonCode: string;
      videoUrl: string;
      partVideos?: any[];
      sceneTimeline?: any[];
    }>;
  },
) {
  ensureClassroomV5Schema(db);
  const cid = Number(opts.courseId);
  const list = Array.isArray(opts.bindings) ? opts.bindings : [];
  if (list.length === 0) throw new Error("Danh sách gắn video hàng loạt đang trống.");

  const snapshotId = recordAdminBlueprintUndoSnapshotV5(db, {
    courseId: cid,
    actionKind: "bulk_bind_videos",
    summaryLabel: `Gắn video hàng loạt (${list.length} chủ đề/bài học)`,
  });

  const now = Date.now();
  const hasPartCol = getCols(db, "lesson_v4_blueprints").has("part_videos_json");
  let updatedCount = 0;

  for (const item of list) {
    const code = String(item.lessonCode ?? "").trim();
    if (!code) continue;
    const url = String(item.videoUrl ?? "").trim();
    if (hasPartCol && Array.isArray(item.partVideos)) {
      const res = db
        .prepare(
          `UPDATE lesson_v4_blueprints
           SET video_url = ?,
               part_videos_json = ?,
               scene_timeline_json = CASE WHEN ? != '' THEN ? ELSE scene_timeline_json END,
               admin_customized = 1,
               updated_at = ?
           WHERE course_id = ? AND lesson_code = ?`,
        )
        .run(
          url,
          JSON.stringify(item.partVideos),
          Array.isArray(item.sceneTimeline) && item.sceneTimeline.length > 0 ? "1" : "",
          JSON.stringify(item.sceneTimeline ?? []),
          now,
          cid,
          code,
        );
      updatedCount += Number(res.changes ?? 0);
    } else {
      const res = db
        .prepare(
          `UPDATE lesson_v4_blueprints
           SET video_url = ?, admin_customized = 1, updated_at = ?
           WHERE course_id = ? AND lesson_code = ?`,
        )
        .run(url, now, cid, code);
      updatedCount += Number(res.changes ?? 0);
    }
  }

  return { ok: true, updatedCount, snapshotId };
}

export function adminListUndoSnapshotsV5(db: RawSqliteDb, courseId: number) {
  ensureClassroomV5Schema(db);
  const rows = db
    .prepare(
      `SELECT id, course_id, action_kind, summary_label, target_code, restored, created_at
       FROM classroom_v5_admin_audit_snapshots
       WHERE course_id = ?
       ORDER BY id DESC LIMIT 12`,
    )
    .all(Number(courseId)) as Array<any>;
  return {
    snapshots: rows.map((r) => ({
      id: Number(r.id),
      courseId: Number(r.course_id),
      actionKind: String(r.action_kind),
      summaryLabel: String(r.summary_label),
      targetCode: String(r.target_code),
      restored: Number(r.restored) === 1,
      createdAt: Number(r.created_at),
    })),
  };
}

export function adminRestoreUndoSnapshotV5(db: RawSqliteDb, snapshotId: number) {
  ensureClassroomV5Schema(db);
  const snap = db
    .prepare(`SELECT * FROM classroom_v5_admin_audit_snapshots WHERE id = ? LIMIT 1`)
    .get(Number(snapshotId)) as any;
  if (!snap) throw new Error("Không tìm thấy bản ghi hoàn tác.");
  const rows = safeJson<any[]>(snap.before_json, []);
  const hasPartCol = getCols(db, "lesson_v4_blueprints").has("part_videos_json");

  for (const r of rows) {
    if (hasPartCol) {
      db.prepare(
        `UPDATE lesson_v4_blueprints
         SET title = ?, tier1_sgk_summary = ?, dang_list_json = ?, mandatory_pack_json = ?,
             video_url = ?, pdf_one_page_url = ?, scene_timeline_json = ?, part_videos_json = ?,
             updated_at = ?
         WHERE id = ?`,
      ).run(
        r.title,
        r.tier1_sgk_summary,
        r.dang_list_json,
        r.mandatory_pack_json,
        r.video_url,
        r.pdf_one_page_url,
        r.scene_timeline_json ?? "[]",
        r.part_videos_json ?? "[]",
        Date.now(),
        r.id,
      );
    } else {
      db.prepare(
        `UPDATE lesson_v4_blueprints
         SET title = ?, tier1_sgk_summary = ?, dang_list_json = ?, mandatory_pack_json = ?,
             video_url = ?, pdf_one_page_url = ?, scene_timeline_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        r.title,
        r.tier1_sgk_summary,
        r.dang_list_json,
        r.mandatory_pack_json,
        r.video_url,
        r.pdf_one_page_url,
        r.scene_timeline_json ?? "[]",
        Date.now(),
        r.id,
      );
    }
  }

  db.prepare(`UPDATE classroom_v5_admin_audit_snapshots SET restored = 1 WHERE id = ?`).run(
    Number(snapshotId),
  );
  return { ok: true, restoredCount: rows.length, courseId: Number(snap.course_id) };
}


export function resolveStudentContextFromAuthV5(
  db: RawSqliteDb,
  opts: {
    studentId?: number | null;
    email?: string | null;
    guestKey?: string | null;
    sessionToken?: string | null;
    accessCode?: string | null;
    cookieHeader?: string | null;
  },
): { studentId: number | null; email: string; guestKey: string } {
  let sid = Number(opts.studentId ?? 0) > 0 ? Number(opts.studentId) : null;
  let email = String(opts.email ?? "").trim().toLowerCase();
  const guestKey = String(opts.guestKey ?? "").trim();

  let tok = String(opts.sessionToken ?? "").trim();
  if (!tok && opts.cookieHeader) {
    const m = /(?:^|;\s*)ht-student-session=([^;]+)/.exec(String(opts.cookieHeader));
    if (m?.[1]) {
      try {
        tok = decodeURIComponent(m[1].trim());
      } catch {
        tok = m[1].trim();
      }
    }
  }

  if (!sid && tok) {
    const tokHash = createHash("sha256").update(tok).digest("hex");
    const nowMs = Date.now();
    for (const tbl of ["student_sessions", "sessions"]) {
      if (!tableExists(db, tbl)) continue;
      const cols = getCols(db, tbl);
      const stuCol = cols.has("student_id") ? "student_id" : cols.has("user_id") ? "user_id" : "";
      if (!stuCol) continue;
      const expSel = cols.has("expires_at") ? ", expires_at AS exp" : "";
      let row: any = null;
      if (cols.has("token_hash")) {
        row = db.prepare(`SELECT ${stuCol} AS sid${expSel} FROM ${tbl} WHERE token_hash = ? LIMIT 1`).get(tokHash);
      } else if (cols.has("token")) {
        row = db.prepare(`SELECT ${stuCol} AS sid${expSel} FROM ${tbl} WHERE token = ? LIMIT 1`).get(tok);
      } else if (cols.has("session_token")) {
        row = db.prepare(`SELECT ${stuCol} AS sid${expSel} FROM ${tbl} WHERE session_token = ? LIMIT 1`).get(tok);
      }
      if (row?.sid) {
        if (row.exp != null) {
          const expMs = typeof row.exp === "number" ? row.exp : Date.parse(String(row.exp));
          if (Number.isFinite(expMs) && expMs <= nowMs) continue;
        }
        sid = Number(row.sid);
        break;
      }
    }
  }

  const acc = String(opts.accessCode ?? "").trim();
  if (!sid && acc && tableExists(db, "students")) {
    const sCols = getCols(db, "students");
    if (sCols.has("access_code")) {
      const r: any = db.prepare("SELECT id, email FROM students WHERE access_code = ? LIMIT 1").get(acc);
      if (r?.id) {
        sid = Number(r.id);
        if (!email && r.email) email = String(r.email).trim().toLowerCase();
      }
    }
  }

  if (sid && !email && tableExists(db, "students")) {
    const sCols = getCols(db, "students");
    if (sCols.has("email")) {
      const r: any = db.prepare("SELECT email FROM students WHERE id = ? LIMIT 1").get(sid);
      if (r?.email) email = String(r.email).trim().toLowerCase();
    }
  }

  return { studentId: sid, email, guestKey };
}

export function markMistakeResolvedV5(
  db: RawSqliteDb,
  opts: {
    studentId?: number | null;
    email?: string | null;
    guestKey?: string | null;
    mistakeId?: number | null;
    questionUid?: string | null;
  },
) {
  ensureClassroomV5Schema(db);
  const studentKey = buildStudentIdentityKeyV5(opts);
  const now = Date.now();
  let changes = 0;
  if (Number(opts.mistakeId ?? 0) > 0) {
    const r = db
      .prepare(
        `UPDATE classroom_v5_mistake_notebook
         SET resolved = 1, resolved_at = ?
         WHERE id = ? AND (student_key = ? OR (? > 0 AND student_id = ?))`,
      )
      .run(now, Number(opts.mistakeId), studentKey, Number(opts.studentId ?? 0), Number(opts.studentId ?? 0));
    changes = Number(r.changes ?? 0);
  } else if (opts.questionUid) {
    const r = db
      .prepare(
        `UPDATE classroom_v5_mistake_notebook
         SET resolved = 1, resolved_at = ?
         WHERE question_uid = ? AND student_key = ?`,
      )
      .run(now, String(opts.questionUid), studentKey);
    changes = Number(r.changes ?? 0);
  }
  return { ok: true, updated: changes };
}
