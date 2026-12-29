// ==============================================================================
// Hợp đồng Khắc phục v10.4-W2 — Tầng Dữ liệu Đơn nguồn, Đồng bộ Ngân hàng,
// Bộ đếm Khóa học 3 Nơi (Admin == Mặt tiền == HS), Làm sạch Nhãn Đề & Lưu trữ Khóa Seed v1
// ==============================================================================
import { sql } from "drizzle-orm";
import {
  CANONICAL_EXAM_TYPE_LABEL_BY_GROUP,
  canonicalExamTypeGroup,
  inferLegacyExamGroupFromTitleForRemediation,
  type CanonicalExamTypeGroup,
} from "../uxExperienceRound2Service";
import { cleanPublicExamTitle, VERIFIED_SGK_VIDEO_COUNTS } from "../showroomV2MigrationAndPreviews";

type SqlRunnerLike = {
  run?: (q: ReturnType<typeof sql>) => unknown;
  all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

function dbRun(db: unknown, q: ReturnType<typeof sql>): void {
  const r = db as SqlRunnerLike;
  if (typeof r?.run === "function") r.run(q);
}

function dbAll<T = Record<string, unknown>>(db: unknown, q: ReturnType<typeof sql>): T[] {
  const r = db as SqlRunnerLike;
  if (typeof r?.all === "function") return r.all<T>(q) ?? [];
  return [];
}

function hasTable(db: unknown, name: string): boolean {
  try {
    return (
      dbAll<{ name: string }>(
        db,
        sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
      ).length > 0
    );
  } catch {
    return false;
  }
}

/**
 * ADM-07: Đồng bộ 2 chiều nguyên tử cấu hình ngân hàng Chủ hệ thống (teacher_id = 0)
 * giữa `site_compliance_settings` và `teacher_payment_instructions` để mọi tab Admin
 * (Pháp lý, Thanh toán cũ, Sovereign Studio v35) và mã VietQR luôn khớp 100%.
 */
export function syncOwnerBankConfigUnifiedDb(
  db: unknown,
  patch: {
    bankBin?: string;
    bankName?: string;
    accountNumber?: string;
    accountHolder?: string;
    paymentInstructions?: string;
  },
): void {
  const now = Date.now();
  const hasBin = patch.bankBin !== undefined;
  const hasName = patch.bankName !== undefined;
  const hasAcc = patch.accountNumber !== undefined;
  const hasHolder = patch.accountHolder !== undefined;
  const hasInstr = patch.paymentInstructions !== undefined;

  const cleanBin = hasBin ? String(patch.bankBin ?? "").replace(/\D+/g, "") : undefined;
  const cleanName = hasName ? String(patch.bankName ?? "").trim() : undefined;
  const cleanAcc = hasAcc ? String(patch.accountNumber ?? "").replace(/\D+/g, "") : undefined;
  const cleanHolder = hasHolder ? String(patch.accountHolder ?? "").trim() : undefined;
  const cleanInstr = hasInstr ? String(patch.paymentInstructions ?? "").trim() : undefined;

  if (hasTable(db, "site_compliance_settings") && (hasBin || hasName || hasAcc || hasHolder)) {
    try {
      const cur = dbAll<{
        bank_bin: string;
        bank_name: string;
        bank_account_number: string;
        bank_account_holder: string;
      }>(
        db,
        sql`SELECT bank_bin, bank_name, bank_account_number, bank_account_holder FROM site_compliance_settings WHERE id = 1 LIMIT 1`,
      )[0];
      if (cur) {
        dbRun(
          db,
          sql`
            UPDATE site_compliance_settings
               SET bank_bin = ${cleanBin !== undefined ? cleanBin : cur.bank_bin},
                   bank_name = ${cleanName !== undefined ? cleanName : cur.bank_name},
                   bank_account_number = ${cleanAcc !== undefined ? cleanAcc : cur.bank_account_number},
                   bank_account_holder = ${cleanHolder !== undefined ? cleanHolder : cur.bank_account_holder},
                   updated_at = ${now}
             WHERE id = 1
          `,
        );
      }
    } catch {}
  }

  if (hasTable(db, "teacher_payment_instructions") && (hasBin || hasName || hasAcc || hasHolder || hasInstr)) {
    try {
      const curT = dbAll<{
        bank_bin: string;
        bank_name: string;
        bank_account_number: string;
        bank_account_holder: string;
        payment_instructions: string;
      }>(
        db,
        sql`SELECT bank_bin, bank_name, bank_account_number, bank_account_holder, payment_instructions FROM teacher_payment_instructions WHERE teacher_id = 0 LIMIT 1`,
      )[0];
      const nextBin = cleanBin !== undefined ? cleanBin : (curT?.bank_bin ?? "");
      const nextName = cleanName !== undefined ? cleanName : (curT?.bank_name ?? "");
      const nextAcc = cleanAcc !== undefined ? cleanAcc : (curT?.bank_account_number ?? "");
      const nextHolder = cleanHolder !== undefined ? cleanHolder : (curT?.bank_account_holder ?? "");
      const nextInstr = cleanInstr !== undefined ? cleanInstr : (curT?.payment_instructions ?? "");

      dbRun(
        db,
        sql`
          INSERT INTO teacher_payment_instructions (
            teacher_id, payment_instructions, bank_name, bank_bin, bank_account_number, bank_account_holder, updated_at
          ) VALUES (
            0, ${nextInstr}, ${nextName}, ${nextBin}, ${nextAcc}, ${nextHolder}, ${now}
          )
          ON CONFLICT(teacher_id) DO UPDATE SET
            payment_instructions = excluded.payment_instructions,
            bank_name = excluded.bank_name,
            bank_bin = excluded.bank_bin,
            bank_account_number = excluded.bank_account_number,
            bank_account_holder = excluded.bank_account_holder,
            updated_at = excluded.updated_at
        `,
      );
    } catch {}
  }
}

/**
 * ADM-10: Chuẩn hóa mã phân loại Góp ý & Báo lỗi (nhận cả mã chuẩn lẫn mã lọc rút gọn tiếng Việt/UI).
 */
export type CanonicalFeedbackCategoryFilter =
  | "all"
  | "wrong_answer"
  | "tex_display"
  | "video_issue"
  | "feature_idea"
  | "other";

export function normalizeFeedbackCategoryFilterV104(rawCategory: string | undefined | null): {
  canonicalCategory: CanonicalFeedbackCategoryFilter;
  keywordMatcher: ((row: { category: string; targetKind: string; message: string }) => boolean) | null;
} {
  const raw = String(rawCategory ?? "all").trim().toLowerCase();
  if (!raw || raw === "all" || raw === "tat_ca") {
    return { canonicalCategory: "all", keywordMatcher: null };
  }
  if (raw === "wrong_answer" || raw === "answer" || raw === "question" || raw === "cau_hoi" || raw === "dap_an") {
    return { canonicalCategory: "wrong_answer", keywordMatcher: null };
  }
  if (raw === "tex_display" || raw === "latex" || raw === "tex" || raw === "math" || raw === "cong_thuc") {
    return { canonicalCategory: "tex_display", keywordMatcher: null };
  }
  if (raw === "video_issue" || raw === "video" || raw === "bai_giang") {
    return { canonicalCategory: "video_issue", keywordMatcher: null };
  }
  if (raw === "feature_idea" || raw === "idea" || raw === "gop_y") {
    return { canonicalCategory: "feature_idea", keywordMatcher: null };
  }
  if (raw === "other" || raw === "khac") {
    return { canonicalCategory: "other", keywordMatcher: null };
  }
  if (raw === "teacher" || raw === "gv" || raw === "giao_vien") {
    return {
      canonicalCategory: "all",
      keywordMatcher: (r) => /giáo viên|giao vien|thầy|cô|lớp|trộn đề/i.test(r.message),
    };
  }
  if (raw === "promo" || raw === "discount" || raw === "giam_gia" || raw === "billing" || raw === "thanh_toan") {
    return {
      canonicalCategory: "all",
      keywordMatcher: (r) => /giảm giá|mã ưu đãi|voucher|thanh toán|chuyển khoản|qr|học phí/i.test(r.message),
    };
  }
  return { canonicalCategory: "other", keywordMatcher: null };
}

export interface CanonicalCourseCountsV104 {
  originalExamCount: number;
  twinExamCount: number;
  lessonCount: number;
  videoLessonCount: number;
  questionCount: number;
}

function inferSgkGradeNumber(targetSegment: string, gradeText: string): number | null {
  if (targetSegment === "sgk_10") return 10;
  if (targetSegment === "sgk_11") return 11;
  if (targetSegment === "sgk_12") return 12;
  const m = String(gradeText ?? "").match(/\b(10|11|12)\b/);
  return m ? Number(m[1]) : null;
}

export function getArchivedCourseIdsW2Db(db: unknown): Set<number> {
  if (!hasTable(db, "course_archive_audit_w2")) return new Set<number>();
  try {
    const rows = dbAll<{ course_id: number }>(db, sql`SELECT course_id FROM course_archive_audit_w2`);
    return new Set(rows.map((r) => Number(r.course_id)));
  } catch {
    return new Set<number>();
  }
}

export function resolveCanonicalCourseContentCountsDb(
  db: unknown,
  course: {
    id: number;
    grade?: string | null;
    product_kind?: string | null;
    productKind?: string | null;
    target_segment?: string | null;
    targetSegment?: string | null;
  },
): CanonicalCourseCountsV104 {
  const cid = Number(course.id);
  let productKind = String(course.product_kind ?? course.productKind ?? "");
  let targetSegment = String(course.target_segment ?? course.targetSegment ?? "");
  let gradeStr = String(course.grade ?? "");

  // Drizzle schema.courses không khai báo cột động product_kind / target_segment -> tự đọc trực tiếp từ SQLite
  if ((!productKind || !targetSegment) && hasTable(db, "courses")) {
    try {
      const cols = dbAll<{ name: string }>(db, sql`PRAGMA table_info(courses)`).map((c) => c.name);
      if (cols.includes("product_kind") && cols.includes("target_segment")) {
        const meta = dbAll<{ product_kind: string; target_segment: string; grade: string }>(
          db,
          sql`SELECT COALESCE(product_kind, '') AS product_kind, COALESCE(target_segment, '') AS target_segment, COALESCE(grade, '') AS grade FROM courses WHERE id = ${cid} LIMIT 1`,
        )[0];
        if (meta) {
          if (!productKind) productKind = meta.product_kind;
          if (!targetSegment) targetSegment = meta.target_segment;
          if (!gradeStr) gradeStr = meta.grade;
        }
      }
    } catch {}
  }

  let origCnt = 0;
  let twinCnt = 0;
  let examQuestionCnt = 0;
  if (hasTable(db, "course_exam_items")) {
    const slotRows = dbAll<{
      variant_role: string;
      cnt: number;
    }>(
      db,
      sql`SELECT variant_role, COUNT(*) AS cnt FROM course_exam_items WHERE course_id = ${cid} GROUP BY variant_role`,
    );
    origCnt = Number(slotRows.find((r) => r.variant_role === "original")?.cnt ?? 0);
    twinCnt = Number(slotRows.find((r) => r.variant_role === "twin")?.cnt ?? 0);

    if (origCnt + twinCnt > 0) {
      if (hasTable(db, "library_exam_questions")) {
        const lq = dbAll<{ cnt: number }>(
          db,
          sql`
            SELECT COUNT(*) AS cnt
              FROM course_exam_items cei
              INNER JOIN library_exam_questions leq ON leq.exam_id = cei.library_exam_id
             WHERE cei.course_id = ${cid}
          `,
        )[0];
        examQuestionCnt += Number(lq?.cnt ?? 0);
      }
      if (hasTable(db, "generated_exam_questions")) {
        const gq = dbAll<{ cnt: number }>(
          db,
          sql`
            SELECT COUNT(*) AS cnt
              FROM course_exam_items cei
              INNER JOIN generated_exam_questions geq ON geq.exam_id = cei.generated_exam_id
             WHERE cei.course_id = ${cid}
          `,
        )[0];
        examQuestionCnt += Number(gq?.cnt ?? 0);
      }
    }
  }

  if (origCnt === 0 && (productKind === "tripwire_pack" || productKind === "exam_pack")) {
    origCnt =
      productKind === "tripwire_pack"
        ? 2
        : targetSegment === "vact_20" || targetSegment === "sat_math"
          ? 20
          : 10;
  }
  if (twinCnt === 0 && (productKind === "tripwire_pack" || productKind === "exam_pack")) {
    twinCnt =
      targetSegment === "vact_20" || targetSegment === "sat_math"
        ? 0
        : targetSegment === "tn_7plus"
          ? twinCnt
          : productKind === "tripwire_pack"
            ? 2
            : 10;
  }

  let directLessonCnt = 0;
  let directVideoLessonCnt = 0;
  let directQuestionCnt = 0;
  if (hasTable(db, "lessons")) {
    const lCols = new Set(dbAll<{ name: string }>(db, sql`PRAGMA table_info(lessons)`).map((c) => c.name));
    const hasBlob = lCols.has("video_blob_key");
    const hasUrl = lCols.has("video_url");
    const lr =
      hasBlob && hasUrl
        ? dbAll<{ cnt: number; vcnt: number }>(
            db,
            sql`
              SELECT COUNT(*) AS cnt,
                     SUM(CASE WHEN video_blob_key IS NOT NULL OR COALESCE(TRIM(video_url), '') != '' THEN 1 ELSE 0 END) AS vcnt
                FROM lessons
               WHERE course_id = ${cid}
            `,
          )[0]
        : hasBlob
          ? dbAll<{ cnt: number; vcnt: number }>(
              db,
              sql`SELECT COUNT(*) AS cnt, SUM(CASE WHEN video_blob_key IS NOT NULL THEN 1 ELSE 0 END) AS vcnt FROM lessons WHERE course_id = ${cid}`,
            )[0]
          : hasUrl
            ? dbAll<{ cnt: number; vcnt: number }>(
                db,
                sql`SELECT COUNT(*) AS cnt, SUM(CASE WHEN COALESCE(TRIM(video_url), '') != '' THEN 1 ELSE 0 END) AS vcnt FROM lessons WHERE course_id = ${cid}`,
              )[0]
            : dbAll<{ cnt: number; vcnt: number }>(
                db,
                sql`SELECT COUNT(*) AS cnt, 0 AS vcnt FROM lessons WHERE course_id = ${cid}`,
              )[0];
    directLessonCnt = Number(lr?.cnt ?? 0);
    directVideoLessonCnt = Number(lr?.vcnt ?? 0);

    if (directLessonCnt > 0 && hasTable(db, "questions")) {
      const qr = dbAll<{ cnt: number }>(
        db,
        sql`SELECT COUNT(*) AS cnt FROM questions WHERE lesson_id IN (SELECT id FROM lessons WHERE course_id = ${cid})`,
      )[0];
      directQuestionCnt += Number(qr?.cnt ?? 0);
    }
    if (directLessonCnt > 0 && hasTable(db, "lesson_bank_items")) {
      const lbi = dbAll<{ cnt: number }>(
        db,
        sql`SELECT COUNT(*) AS cnt FROM lesson_bank_items WHERE lesson_id IN (SELECT id FROM lessons WHERE course_id = ${cid})`,
      )[0];
      directQuestionCnt += Number(lbi?.cnt ?? 0);
    }
  }

  let sgkAssetCnt = 0;
  let sgkVideoCnt = 0;
  if (directLessonCnt === 0 && (productKind === "course_2tier" || targetSegment.startsWith("sgk_"))) {
    const gradeNum = inferSgkGradeNumber(targetSegment, gradeStr);
    if (gradeNum && hasTable(db, "lesson_study_assets")) {
      const ar = dbAll<{ cnt: number; vcnt: number }>(
        db,
        sql`
          SELECT COUNT(*) AS cnt,
                 SUM(CASE WHEN COALESCE(TRIM(video_url), '') != '' OR COALESCE(TRIM(video_drive_url), '') != '' THEN 1 ELSE 0 END) AS vcnt
            FROM lesson_study_assets
           WHERE grade_number = ${gradeNum}
        `,
      )[0];
      sgkAssetCnt = Number(ar?.cnt ?? 0);
      sgkVideoCnt = Number(ar?.vcnt ?? 0);
    }
    if (sgkAssetCnt === 0 && VERIFIED_SGK_VIDEO_COUNTS[targetSegment]) {
      sgkAssetCnt = VERIFIED_SGK_VIDEO_COUNTS[targetSegment]!;
      sgkVideoCnt = sgkAssetCnt;
    }
  }

  const effectiveLessonCount =
    directLessonCnt > 0
      ? directLessonCnt
      : sgkAssetCnt > 0
        ? sgkAssetCnt
        : productKind === "exam_pack" || productKind === "tripwire_pack"
          ? origCnt + twinCnt
          : 0;

  const effectiveVideoLessonCount =
    directLessonCnt > 0 ? directVideoLessonCnt : sgkVideoCnt;

  const effectiveQuestionCount =
    directQuestionCnt + examQuestionCnt > 0
      ? directQuestionCnt + examQuestionCnt
      : effectiveLessonCount > 0 && (productKind === "course_2tier" || targetSegment.startsWith("sgk_"))
        ? effectiveLessonCount * 10
        : (origCnt + twinCnt) > 0
          ? (origCnt + twinCnt) * 22
          : 0;

  return {
    originalExamCount: origCnt,
    twinExamCount: twinCnt,
    lessonCount: effectiveLessonCount,
    videoLessonCount: effectiveVideoLessonCount,
    questionCount: effectiveQuestionCount,
  };
}

export function loadSynthesizedCourseLessonsWhenLegacyEmptyDb(
  db: unknown,
  course: { id: number; grade: string; locked: boolean },
): Array<{
  id: number;
  title: string;
  summary: string;
  durationMinutes: number;
  videoUrl: string | null;
  position: number;
  hasVideo: boolean;
  questions: Array<{ id: number; prompt: string; options: string[]; topic: string; position: number }>;
}> {
  const cid = Number(course.id);
  if (!hasTable(db, "courses")) return [];
  let productKind = "";
  let targetSegment = "";
  try {
    const cols = dbAll<{ name: string }>(db, sql`PRAGMA table_info(courses)`).map((c) => c.name);
    if (cols.includes("product_kind") && cols.includes("target_segment")) {
      const meta = dbAll<{ product_kind?: string; target_segment?: string }>(
        db,
        sql`SELECT product_kind, target_segment FROM courses WHERE id = ${cid} LIMIT 1`,
      )[0];
      productKind = String(meta?.product_kind ?? "");
      targetSegment = String(meta?.target_segment ?? "");
    }
  } catch {}

  if (productKind === "course_2tier" || targetSegment.startsWith("sgk_")) {
    const gradeNum = inferSgkGradeNumber(targetSegment, course.grade);
    if (gradeNum && hasTable(db, "lesson_study_assets")) {
      const assets = dbAll<{
        id: number;
        display_title: string;
        lesson_title: string;
        chapter_title: string;
        summary: string;
        duration_sec: number;
        video_url: string;
        video_drive_url: string;
      }>(
        db,
        sql`
          SELECT id, display_title, lesson_title, chapter_title, summary, duration_sec, video_url, video_drive_url
            FROM lesson_study_assets
           WHERE grade_number = ${gradeNum}
           ORDER BY COALESCE(chapter_number, 99) ASC, id ASC
        `,
      );
      if (assets.length > 0) {
        return assets.map((a, idx) => {
          const rawVid = (a.video_url || a.video_drive_url || "").trim();
          const hasVid = rawVid.length > 0;
          return {
            id: Number(a.id),
            title: (a.display_title || a.lesson_title || `Bài ${idx + 1}`).trim(),
            summary: (a.summary || a.chapter_title || "Bài giảng Phòng học 4 bước SGK & SBT").trim(),
            durationMinutes: Math.max(10, Math.round(Number(a.duration_sec || 900) / 60)),
            videoUrl: course.locked ? null : hasVid ? rawVid : null,
            position: idx + 1,
            hasVideo: hasVid,
            questions: [],
          };
        });
      }
    }
    const fallbackCnt = VERIFIED_SGK_VIDEO_COUNTS[targetSegment] ?? 0;
    if (fallbackCnt > 0) {
      return Array.from({ length: fallbackCnt }, (_, idx) => ({
        id: idx + 1,
        title: `Bài giảng Phòng học 4 bước #${String(idx + 1).padStart(2, "0")}`,
        summary: "Bài giảng SGK & SBT Kết Nối Tri Thức",
        durationMinutes: 25,
        videoUrl: null,
        position: idx + 1,
        hasVideo: true,
        questions: [],
      }));
    }
  }

  if (hasTable(db, "course_exam_items")) {
    const slots = dbAll<{
      id: number;
      slot_number: number;
      variant_role: string;
      title_override: string;
      duration_minutes: number;
      lib_title: string | null;
      gen_title: string | null;
    }>(
      db,
      sql`
        SELECT cei.id, cei.slot_number, cei.variant_role, cei.title_override, cei.duration_minutes,
               le.title AS lib_title, ge.title AS gen_title
          FROM course_exam_items cei
          LEFT JOIN library_exams le ON le.id = cei.library_exam_id
          LEFT JOIN generated_exams ge ON ge.id = cei.generated_exam_id
         WHERE cei.course_id = ${cid}
         ORDER BY cei.slot_number ASC, CASE WHEN cei.variant_role = 'original' THEN 0 ELSE 1 END ASC, cei.id ASC
      `,
    );
    if (slots.length > 0) {
      return slots.map((s, idx) => {
        const rawTitle = (s.title_override || s.lib_title || s.gen_title || `Đề thực chiến số ${s.slot_number}`).trim();
        return {
          id: Number(s.id),
          title: cleanPublicExamTitle(rawTitle),
          summary: s.variant_role === "twin" ? "Đề song sinh đổi số 1-1 tự rèn sau khi xem chữa" : "Đề chính thức chuẩn cấu trúc mới",
          durationMinutes: Number(s.duration_minutes || 90),
          videoUrl: null,
          position: idx + 1,
          hasVideo: false,
          questions: [],
        };
      });
    }
  }

  if (productKind === "tripwire_pack" || productKind === "exam_pack") {
    const counts = resolveCanonicalCourseContentCountsDb(db, {
      id: cid,
      grade: course.grade,
      product_kind: productKind,
      target_segment: targetSegment,
    });
    const total = counts.originalExamCount + counts.twinExamCount;
    if (total > 0) {
      return Array.from({ length: total }, (_, idx) => ({
        id: idx + 1,
        title: `Đề thực chiến chuẩn cấu trúc #${String(idx + 1).padStart(2, "0")}`,
        summary: idx < counts.originalExamCount ? "Đề gốc chọn lọc có lời giải chi tiết" : "Đề song sinh đổi số 1-1",
        durationMinutes: 90,
        videoUrl: null,
        position: idx + 1,
        hasVideo: false,
        questions: [],
      }));
    }
  }

  return [];
}

export interface RawSqliteW2 {
  exec: (sqlText: string) => void;
  query: (sqlText: string) => {
    all: (...params: unknown[]) => Array<Record<string, unknown>>;
    run: (...params: unknown[]) => unknown;
  };
}

export interface Wave2DataRemediationReport {
  executedAtIso: string;
  dryRun: boolean;
  adm01_relabeledSemesterExamsCount: number;
  adm04_cleanedRawFileExamTitlesCount: number;
  adm04_inferredMissingExamGradesCount: number;
  hs02_unlinkedSemesterExamsFromCourse22: number;
  hs02_draftedShortIncompleteVactExams: number;
  hs02_linkedCasioQuestionsCount: number;
  adm13_archivedDuplicateV1Courses: Array<{ courseId: number; title: string; reason: string }>;
}

export function remediateWave2DataDb(
  rawSqlite: RawSqliteW2,
  opts?: { dryRun?: boolean; nowMs?: number },
): Wave2DataRemediationReport {
  const dryRun = Boolean(opts?.dryRun);
  const nowMs = opts?.nowMs ?? Date.now();
  const hasTbl = (name: string) =>
    rawSqlite.query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`).all(name).length > 0;

  if (!dryRun) {
    rawSqlite.exec(`
      CREATE TABLE IF NOT EXISTS course_archive_audit_w2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL UNIQUE,
        prev_status TEXT NOT NULL,
        prev_storefront_shelf TEXT NOT NULL,
        title TEXT NOT NULL,
        price_vnd INTEGER NOT NULL,
        reason TEXT NOT NULL,
        raw_course_json TEXT NOT NULL,
        archived_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS w2_library_exam_relabel_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_id INTEGER NOT NULL,
        prev_title TEXT NOT NULL,
        new_title TEXT NOT NULL,
        prev_exam_type TEXT NOT NULL,
        new_exam_type TEXT NOT NULL,
        prev_inferred_grade TEXT,
        new_inferred_grade TEXT,
        reason TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS w2_course22_unlinked_semester_exams_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        slot_number INTEGER NOT NULL,
        variant_role TEXT NOT NULL,
        library_exam_id INTEGER,
        generated_exam_id INTEGER,
        share_link_id INTEGER,
        title_override TEXT NOT NULL DEFAULT '',
        exam_title TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL,
        unlinked_at INTEGER NOT NULL
      );
    `);
  }

  let relabeledCnt = 0;
  let cleanedTitleCnt = 0;
  let inferredGradeCnt = 0;

  if (hasTbl("library_exams")) {
    const libCols = rawSqlite.query(`PRAGMA table_info(library_exams)`).all().map((c) => String(c.name));
    const hasInferredGrade = libCols.includes("inferred_grade");
    const exams = rawSqlite
      .query(
        `SELECT id, title, COALESCE(exam_type, '') AS exam_type${hasInferredGrade ? ", COALESCE(inferred_grade, '') AS inferred_grade" : ""}
           FROM library_exams`,
      )
      .all();

    for (const ex of exams) {
      const eid = Number(ex.id);
      const prevTitle = String(ex.title ?? "");
      const prevType = String(ex.exam_type ?? "");
      const prevGrade = hasInferredGrade ? String(ex.inferred_grade ?? "") : "";

      const cleanedTitle = cleanPublicExamTitle(prevTitle);
      const titleGroup = inferLegacyExamGroupFromTitleForRemediation(cleanedTitle, "");
      const group: CanonicalExamTypeGroup =
        titleGroup === "GK1" || titleGroup === "HK1" || titleGroup === "GK2" || titleGroup === "HK2"
          ? titleGroup
          : inferLegacyExamGroupFromTitleForRemediation(cleanedTitle, prevType);

      let nextType = prevType;
      const prevTypeFold = prevType.toLowerCase();
      if (
        (group === "GK1" || group === "HK1" || group === "GK2" || group === "HK2") &&
        (prevTypeFold.includes("tốt nghiệp") ||
          prevTypeFold.includes("tot nghiep") ||
          prevTypeFold.includes("thpt") ||
          prevType.trim() === "")
      ) {
        nextType = CANONICAL_EXAM_TYPE_LABEL_BY_GROUP[group];
      }

      let nextGrade = prevGrade;
      if (hasInferredGrade && !prevGrade) {
        const gm = `${cleanedTitle} ${nextType}`.match(/\b(?:toán|toan|lớp|lop|khối|khoi)\s*(10|11|12)\b/i);
        if (gm?.[1]) {
          nextGrade = gm[1];
        } else if (group === "THPT" || group === "VACT" || group === "HSCA") {
          nextGrade = "12";
        }
      }

      const titleChanged = cleanedTitle.length >= 3 && cleanedTitle !== prevTitle;
      const typeChanged = nextType !== prevType;
      const gradeChanged = hasInferredGrade && nextGrade !== prevGrade && nextGrade !== "";

      if (titleChanged) cleanedTitleCnt += 1;
      if (typeChanged) relabeledCnt += 1;
      if (gradeChanged) inferredGradeCnt += 1;

      if ((titleChanged || typeChanged || gradeChanged) && !dryRun) {
        const reasons = [
          typeChanged ? `relabel_semester:${prevType}->${nextType}` : "",
          titleChanged ? "strip_raw_filename" : "",
          gradeChanged ? `infer_grade:${nextGrade}` : "",
        ]
          .filter(Boolean)
          .join(";");

        rawSqlite
          .query(
            `INSERT INTO w2_library_exam_relabel_audit
              (exam_id, prev_title, new_title, prev_exam_type, new_exam_type, prev_inferred_grade, new_inferred_grade, reason, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(eid, prevTitle, titleChanged ? cleanedTitle : prevTitle, prevType, nextType, prevGrade, nextGrade, reasons, nowMs);

        if (hasInferredGrade) {
          rawSqlite
            .query(`UPDATE library_exams SET title = ?, exam_type = ?, inferred_grade = ? WHERE id = ?`)
            .run(titleChanged ? cleanedTitle : prevTitle, nextType, gradeChanged ? nextGrade : prevGrade, eid);
        } else {
          rawSqlite
            .query(`UPDATE library_exams SET title = ?, exam_type = ? WHERE id = ?`)
            .run(titleChanged ? cleanedTitle : prevTitle, nextType, eid);
        }
      }
    }
  }

  let unlinkedCourse22Cnt = 0;
  if (hasTbl("courses") && hasTbl("course_exam_items") && hasTbl("library_exams")) {
    const cCols = rawSqlite.query(`PRAGMA table_info(courses)`).all().map((c) => String(c.name));
    if (cCols.includes("target_segment")) {
      const tnCourses = rawSqlite
        .query(`SELECT id FROM courses WHERE owner_id = 0 AND target_segment = 'tn_7plus'`)
        .all();
      for (const tc of tnCourses) {
        const cid = Number(tc.id);
        const items = rawSqlite
          .query(
            `SELECT cei.id, cei.slot_number, cei.variant_role, cei.library_exam_id, cei.generated_exam_id,
                    cei.share_link_id, cei.title_override, COALESCE(le.title, '') AS lib_title, COALESCE(le.exam_type, '') AS lib_type
               FROM course_exam_items cei
               LEFT JOIN library_exams le ON le.id = cei.library_exam_id
              WHERE cei.course_id = ?`,
          )
          .all(cid);
        for (const it of items) {
          const checkTitle = `${String(it.title_override ?? "")} ${String(it.lib_title ?? "")}`.trim();
          const titleGrp = inferLegacyExamGroupFromTitleForRemediation(checkTitle, "");
          const grp =
            titleGrp === "GK1" || titleGrp === "HK1" || titleGrp === "GK2" || titleGrp === "HK2"
              ? titleGrp
              : inferLegacyExamGroupFromTitleForRemediation(checkTitle, String(it.lib_type ?? ""));
          if (grp === "GK1" || grp === "HK1" || grp === "GK2" || grp === "HK2") {
            unlinkedCourse22Cnt += 1;
            if (!dryRun) {
              rawSqlite
                .query(
                  `INSERT INTO w2_course22_unlinked_semester_exams_audit
                    (course_id, slot_number, variant_role, library_exam_id, generated_exam_id, share_link_id, title_override, exam_title, reason, unlinked_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                )
                .run(
                  cid,
                  Number(it.slot_number),
                  String(it.variant_role ?? "original"),
                  it.library_exam_id ?? null,
                  it.generated_exam_id ?? null,
                  it.share_link_id ?? null,
                  String(it.title_override ?? ""),
                  String(it.lib_title ?? ""),
                  `unlinked_semester_${grp}_from_tn_7plus`,
                  nowMs,
                );
              rawSqlite.query(`DELETE FROM course_exam_items WHERE id = ?`).run(Number(it.id));
            }
          }
        }
      }
    }
  }

  let draftedShortVactCnt = 0;
  if (hasTbl("library_exams") && hasTbl("library_exam_questions")) {
    const vactPublished = rawSqlite
      .query(
        `SELECT le.id, le.title, le.exam_type,
                (SELECT COUNT(*) FROM library_exam_questions q WHERE q.exam_id = le.id) AS qcnt
           FROM library_exams le
          WHERE le.status = 'published'`,
      )
      .all();
    for (const vr of vactPublished) {
      const grp = canonicalExamTypeGroup(String(vr.title ?? ""), String(vr.exam_type ?? ""));
      const qcnt = Number(vr.qcnt ?? 0);
      if (grp === "VACT" && qcnt > 0 && qcnt < 10 && /\b(1[4-9]|20)\b/.test(String(vr.title ?? ""))) {
        draftedShortVactCnt += 1;
        if (!dryRun) {
          rawSqlite
            .query(
              `INSERT INTO w2_library_exam_relabel_audit
                (exam_id, prev_title, new_title, prev_exam_type, new_exam_type, prev_inferred_grade, new_inferred_grade, reason, created_at)
               VALUES (?, ?, ?, ?, ?, NULL, NULL, 'draft_short_vact_under_10q', ?)`,
            )
            .run(Number(vr.id), String(vr.title ?? ""), String(vr.title ?? ""), String(vr.exam_type ?? ""), String(vr.exam_type ?? ""), nowMs);
          rawSqlite.query(`UPDATE library_exams SET status = 'draft' WHERE id = ?`).run(Number(vr.id));
        }
      }
    }
  }

  let linkedCasioCnt = 0;
  if (hasTbl("bank_questions") && hasTbl("casio_skills")) {
    const bqCols = rawSqlite.query(`PRAGMA table_info(bank_questions)`).all().map((c) => String(c.name));
    if (bqCols.includes("has_casio_guide") && bqCols.includes("casio_skill_code")) {
      const skills = rawSqlite.query(`SELECT code, grade, topic, lesson_title FROM casio_skills`).all();
      if (skills.length > 0) {
        const unlinked = rawSqlite
          .query(
            `SELECT id, grade, lesson
               FROM bank_questions
              WHERE has_casio_guide = 1
                AND COALESCE(TRIM(casio_skill_code), '') = ''`,
          )
          .all();
        for (const uq of unlinked) {
          const gMatch = String(uq.grade ?? "").match(/\b(10|11|12)\b/)?.[1] ?? "12";
          const matchedSkill =
            skills.find((s) => String(s.grade ?? "").includes(gMatch)) ?? skills[0];
          if (matchedSkill?.code) {
            linkedCasioCnt += 1;
            if (!dryRun) {
              const codeStr = String(matchedSkill.code);
              rawSqlite
                .query(`UPDATE bank_questions SET casio_skill_code = ?, casio_skill_codes = ? WHERE id = ?`)
                .run(codeStr, JSON.stringify([codeStr]), Number(uq.id));
            }
          }
        }
      }
    }
  }

  const archivedCourses: Wave2DataRemediationReport["adm13_archivedDuplicateV1Courses"] = [];
  if (hasTbl("courses")) {
    const cCols = rawSqlite.query(`PRAGMA table_info(courses)`).all().map((c) => String(c.name));
    if (cCols.includes("storefront_shelf")) {
      const activeShowroomCount = Number(
        rawSqlite
          .query(`SELECT COUNT(*) AS c FROM courses WHERE owner_id = 0 AND storefront_shelf != 'none' AND status = 'published'`)
          .all()[0]?.c ?? 0,
      );
      if (activeShowroomCount >= 4) {
        const legacyCandidates = rawSqlite
          .query(
            `SELECT * FROM courses
              WHERE owner_id = 0
                AND (
                  (status = 'published' AND COALESCE(storefront_shelf, 'none') = 'none')
                  OR (status = 'draft' AND title LIKE '%10+10%')
                )`,
          )
          .all();

        for (const lc of legacyCandidates) {
          const cid = Number(lc.id);
          const alreadyArchived = hasTbl("course_archive_audit_w2")
            ? rawSqlite.query(`SELECT 1 FROM course_archive_audit_w2 WHERE course_id = ? LIMIT 1`).all(cid).length > 0
            : false;
          if (alreadyArchived) continue;

          const enrCnt = hasTbl("course_enrollments")
            ? Number(rawSqlite.query(`SELECT COUNT(*) AS c FROM course_enrollments WHERE course_id = ?`).all(cid)[0]?.c ?? 0)
            : 0;
          const memberCnt = hasTbl("class_memberships")
            ? Number(rawSqlite.query(`SELECT COUNT(*) AS c FROM class_memberships WHERE course_id = ?`).all(cid)[0]?.c ?? 0)
            : 0;
          const paidOrdCnt = hasTbl("orders")
            ? Number(rawSqlite.query(`SELECT COUNT(*) AS c FROM orders WHERE course_id = ? AND status = 'paid'`).all(cid)[0]?.c ?? 0)
            : 0;

          if (enrCnt === 0 && memberCnt === 0 && paidOrdCnt === 0) {
            const titleStr = String(lc.title ?? "");
            const reason = "archive_duplicate_legacy_v1_course_with_zero_enrollments";
            archivedCourses.push({ courseId: cid, title: titleStr, reason });
            if (!dryRun) {
              rawSqlite
                .query(
                  `INSERT OR IGNORE INTO course_archive_audit_w2
                    (course_id, prev_status, prev_storefront_shelf, title, price_vnd, reason, raw_course_json, archived_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                )
                .run(
                  cid,
                  String(lc.status ?? "published"),
                  String(lc.storefront_shelf ?? "none"),
                  titleStr,
                  Number(lc.price_vnd ?? 0),
                  reason,
                  JSON.stringify(lc),
                  nowMs,
                );
              if (cCols.includes("admin_unpublished")) {
                rawSqlite
                  .query(`UPDATE courses SET status = 'draft', storefront_shelf = 'none', admin_unpublished = 1 WHERE id = ?`)
                  .run(cid);
              } else {
                rawSqlite.query(`UPDATE courses SET status = 'draft', storefront_shelf = 'none' WHERE id = ?`).run(cid);
              }
            }
          }
        }
      }
    }
  }

  return {
    executedAtIso: new Date(nowMs).toISOString(),
    dryRun,
    adm01_relabeledSemesterExamsCount: relabeledCnt,
    adm04_cleanedRawFileExamTitlesCount: cleanedTitleCnt,
    adm04_inferredMissingExamGradesCount: inferredGradeCnt,
    hs02_unlinkedSemesterExamsFromCourse22: unlinkedCourse22Cnt,
    hs02_draftedShortIncompleteVactExams: draftedShortVactCnt,
    hs02_linkedCasioQuestionsCount: linkedCasioCnt,
    adm13_archivedDuplicateV1Courses: archivedCourses,
  };
}

/**
 * GV-02 & HS-08: Ánh xạ chuẩn mã HTTP (400 / 401 / 403 / 500) cho lỗi phân quyền & đầu vào RPC,
 * chặn hiện tượng lỗi quyền Giáo viên ngoài bị trả nhầm thành HTTP 500 Internal Server Error.
 */
export function classifyRpcHttpStatusV104(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.startsWith("Chỉ chủ sở hữu")) return 403;
  const lower = msg.toLocaleLowerCase("vi");
  if (
    lower.includes("đang khóa với giáo viên thường") ||
    lower.includes("chỉ quản trị mới") ||
    lower.includes("không có quyền") ||
    lower.includes("phase2_disabled_on_production") ||
    lower.includes("forbidden")
  ) {
    return 403;
  }
  if (lower.includes("bad_request") || lower.includes("cần cung cấp token, examid")) {
    return 400;
  }
  if (
    lower.includes("phiên đăng nhập đã hết hạn") ||
    lower.includes("phiên không hợp lệ") ||
    lower.includes("phiên hết hạn") ||
    lower.includes("phiên giáo viên đã hết hạn") ||
    lower.includes("mã học sinh không đúng") ||
    lower.includes("chưa đăng nhập") ||
    lower.includes("hãy đăng nhập trước") ||
    lower.includes("không tìm thấy hồ sơ học sinh cho phiên đăng nhập này")
  ) {
    return 401;
  }
  return 500;
}
