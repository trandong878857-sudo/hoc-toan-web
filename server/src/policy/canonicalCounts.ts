// K5-1: Hàm đếm thống kê ĐƠN NGUỒN duy nhất `getCanonicalPlatformCounts(db)`
// Cấp số đồng bộ cho toàn bộ:
// - Hero mặt tiền (`getStorefrontUiConfigV35` / `StorefrontShowcase.tsx`)
// - Dải thống kê chân trang (`getSiteContent` / `App.tsx`)
// - Sidebar Admin / Giáo viên (`App.tsx` `teacherSummary`)
// - Đầu trang `/ngan-hang` (`listQuestionBank`), `/thu-vien` (`getPublicLibraryStats`, `listExamLibrary`), `/video` (`listSolutionVideos`).

import { sql } from "drizzle-orm";
import { countCanonicalApprovedBankQuestionsDb } from "./approvedBankSql";
import { countUnifiedPublicVideosDb } from "../videoFeedService";
import { canonicalExamTypeGroup } from "../uxExperienceRound2Service";

export interface CanonicalPlatformCounts {
  // Ngân hàng câu hỏi
  bankQuestionCount: number; // Câu công khai chuẩn KT2 (đơn nguồn với Hero / Footer / Sidebar / /ngan-hang)
  bankTotalCount: number; // Toàn bộ bản ghi bank_questions của chủ hệ thống
  bankKt2PassCount: number; // Giá trị thật audit_count >= 2 (không gộp NULL/0/1)
  bankKt1HoldCount: number; // Giá trị thật audit_count = 1
  bankUnauditedCount: number; // Giá trị thật audit_count IS NULL OR audit_count = 0

  // Thư viện đề thi công khai
  examCount: number;
  examQuestionCount: number;
  explainedQuestionCount: number;
  fullyExplainedExamCount: number;
  graduationExamCount: number;
  vactExamCount: number;
  hscaExamCount: number;
  examsByType: Array<{ examType: string; examCount: number }>;

  // Khóa học công khai
  courseCount: number;

  // Video công khai (đếm kép thẻ vs tệp video + cặp Casio 580/880)
  videoCount: number; // = videoClipCount (tổng tệp video công khai)
  videoCardCount: number; // tổng thẻ hiển thị (vd 559 thẻ)
  videoClipCount: number; // tổng tệp phát (vd 582 tệp video)
  casioCardCount: number; // số thẻ đôi Casio (vd 23 thẻ đôi)
  casioClipCount: number; // số tệp 580/880 (vd 46 tệp)
  casioTwinBothCount: number;
  publicSolutionVideos: number;
  publishedCourseLessonVideos: number;
  sgkLessonVideoCount: number;
  vactSolutionVideoCount: number;
}

type SqlRunnerLike = {
  all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

function runAll<T = Record<string, unknown>>(db: unknown, q: ReturnType<typeof sql>): T[] {
  const r = db as SqlRunnerLike;
  if (typeof r?.all !== "function") return [];
  try {
    return r.all<T>(q) ?? [];
  } catch {
    return [];
  }
}

function hasTable(db: unknown, name: string): boolean {
  return (
    runAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
    ).length > 0
  );
}

function getCols(db: unknown, table: string): Set<string> {
  if (!hasTable(db, table)) return new Set();
  return new Set(
    runAll<{ name: string }>(db, sql.raw(`PRAGMA table_info(${table})`)).map((c) => c.name),
  );
}

/**
 * Chuẩn hóa chuỗi chứa số cứng cũ ("24.000+", "27.595+") sang số liệu live từ DB.
 */
export function replaceLegacyHardcodedBankCountText(text: string, bankQuestionCount: number): string {
  if (!text) return text;
  const formatted = bankQuestionCount > 0 ? bankQuestionCount.toLocaleString("vi-VN") : "";
  if (!formatted) {
    return text
      .replace(/Kho\s+(?:24\.000|27\.595)\+?\s+câu hỏi/gi, "Kho câu hỏi")
      .replace(/thích ứng\s+(?:24\.000|27\.595)\+?\s+câu/gi, "thích ứng chuẩn KT2")
      .replace(/(?:24\.000|27\.595)\+?/g, "");
  }
  return text.replace(/(?:24\.000|27\.595)\+?/g, formatted);
}

/**
 * Hàm đếm thống kê chuẩn duy nhất cho toàn nền tảng Học Gì Học Đi.
 */
export function getCanonicalPlatformCounts(db: unknown): CanonicalPlatformCounts {
  const bankQuestionCount = countCanonicalApprovedBankQuestionsDb(db);

  // 1) Phân tách rạch ròi theo giá trị thật của audit_count (>=2: KT2·PASS, =1: KT1·HOLD, null/0: Chưa kiểm)
  let bankTotalCount = 0;
  let bankKt2PassCount = 0;
  let bankKt1HoldCount = 0;
  let bankUnauditedCount = 0;
  if (hasTable(db, "bank_questions")) {
    const bqCols = getCols(db, "bank_questions");
    const hasAudit = bqCols.has("audit_count");
    const ownerPred = bqCols.has("owner_id") ? "WHERE COALESCE(owner_id, 0) = 0" : "";
    const row = runAll<{ total: number; kt2: number; kt1: number; un: number }>(
      db,
      sql.raw(
        hasAudit
          ? `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN audit_count >= 2 THEN 1 ELSE 0 END) AS kt2,
                    SUM(CASE WHEN audit_count = 1 THEN 1 ELSE 0 END) AS kt1,
                    SUM(CASE WHEN audit_count IS NULL OR audit_count = 0 THEN 1 ELSE 0 END) AS un
               FROM bank_questions ${ownerPred}`
          : `SELECT COUNT(*) AS total, 0 AS kt2, 0 AS kt1, COUNT(*) AS un FROM bank_questions ${ownerPred}`,
      ),
    )[0];
    bankTotalCount = Number(row?.total ?? 0);
    bankKt2PassCount = Number(row?.kt2 ?? 0);
    bankKt1HoldCount = Number(row?.kt1 ?? 0);
    bankUnauditedCount = Number(row?.un ?? 0);
  }

  // 2) Thư viện đề thi công khai đã duyệt
  let examCount = 0;
  let examQuestionCount = 0;
  let explainedQuestionCount = 0;
  let fullyExplainedExamCount = 0;
  let graduationExamCount = 0;
  let vactExamCount = 0;
  let hscaExamCount = 0;
  let examsByType: Array<{ examType: string; examCount: number }> = [];

  if (hasTable(db, "library_exams")) {
    const leCols = getCols(db, "library_exams");
    const preds: string[] = [];
    if (leCols.has("status")) preds.push("status = 'published'");
    if (leCols.has("visibility")) preds.push("visibility = 'public'");
    if (leCols.has("owner_id") && leCols.has("owner_approved")) {
      preds.push("(COALESCE(owner_id, 0) = 0 OR COALESCE(owner_approved, 0) = 1)");
    } else if (leCols.has("owner_approved")) {
      preds.push("COALESCE(owner_approved, 1) = 1");
    }
    const whereClause = preds.length ? `WHERE ${preds.join(" AND ")}` : "";
    const hasInferredTerm = leCols.has("inferred_term");
    const exams = runAll<{ id: number; title: string; exam_type: string; inferred_term?: string }>(
      db,
      sql.raw(
        `SELECT id, COALESCE(title, '') AS title, COALESCE(exam_type, '') AS exam_type${hasInferredTerm ? ", COALESCE(inferred_term, '') AS inferred_term" : ""}
           FROM library_exams ${whereClause}`,
      ),
    );
    examCount = exams.length;
    const byTypeMap = new Map<string, number>();
    const examIds: number[] = [];
    for (const ex of exams) {
      examIds.push(Number(ex.id));
      byTypeMap.set(ex.exam_type, (byTypeMap.get(ex.exam_type) ?? 0) + 1);
      const grp = canonicalExamTypeGroup(ex.title, ex.exam_type, ex.inferred_term ?? "");
      if (grp === "THPT") graduationExamCount += 1;
      else if (grp === "VACT") vactExamCount += 1;
      else if (grp === "HSCA") hscaExamCount += 1;
    }
    examsByType = [...byTypeMap.entries()]
      .map(([examType, cnt]) => ({ examType, examCount: cnt }))
      .sort((a, b) => b.examCount - a.examCount);

    if (examIds.length > 0 && hasTable(db, "library_exam_questions")) {
      const qCols = getCols(db, "library_exam_questions");
      const hasExpl = qCols.has("explanation_tex");
      const idList = examIds.join(",");
      const perExamRows = runAll<{ exam_id: number; total: number; explained: number }>(
        db,
        sql.raw(
          hasExpl
            ? `SELECT exam_id,
                      COUNT(*) AS total,
                      SUM(CASE WHEN TRIM(COALESCE(explanation_tex, '')) != '' THEN 1 ELSE 0 END) AS explained
                 FROM library_exam_questions
                WHERE exam_id IN (${idList})
                GROUP BY exam_id`
            : `SELECT exam_id, COUNT(*) AS total, 0 AS explained
                 FROM library_exam_questions
                WHERE exam_id IN (${idList})
                GROUP BY exam_id`,
        ),
      );
      for (const r of perExamRows) {
        const tot = Number(r.total ?? 0);
        const exp = Number(r.explained ?? 0);
        examQuestionCount += tot;
        explainedQuestionCount += exp;
        if (tot > 0 && exp === tot) fullyExplainedExamCount += 1;
      }
    }
  }

  // 3) Khóa học công khai của Owner
  let courseCount = 0;
  if (hasTable(db, "courses")) {
    const cCols = getCols(db, "courses");
    const preds: string[] = [];
    if (cCols.has("status")) preds.push("status = 'published'");
    if (cCols.has("owner_id")) preds.push("COALESCE(owner_id, 0) = 0");
    const whereClause = preds.length ? `WHERE ${preds.join(" AND ")}` : "";
    const row = runAll<{ c: number }>(
      db,
      sql.raw(`SELECT COUNT(*) AS c FROM courses ${whereClause}`),
    )[0];
    courseCount = Number(row?.c ?? 0);
  }

  // 4) Video công khai (đơn nguồn kép: số thẻ vs số tệp video + Casio 580/880)
  const unifiedVideos = countUnifiedPublicVideosDb(db);

  // 5) Đếm bài giảng SGK & video V-ACT thật (phục vụ ô Hero mặt tiền)
  let sgkLessonVideoCount = unifiedVideos.publishedCourseLessonVideos;
  if (hasTable(db, "lesson_study_assets")) {
    const lsaCols = getCols(db, "lesson_study_assets");
    const hasVidUrl = lsaCols.has("video_url");
    const hasDrive = lsaCols.has("video_drive_url");
    if (hasVidUrl || hasDrive) {
      const pred =
        hasVidUrl && hasDrive
          ? "COALESCE(TRIM(video_url), '') != '' OR COALESCE(TRIM(video_drive_url), '') != ''"
          : hasVidUrl
            ? "COALESCE(TRIM(video_url), '') != ''"
            : "COALESCE(TRIM(video_drive_url), '') != ''";
      const r = runAll<{ c: number }>(
        db,
        sql.raw(`SELECT COUNT(*) AS c FROM lesson_study_assets WHERE ${pred}`),
      )[0];
      if (Number(r?.c ?? 0) > sgkLessonVideoCount) {
        sgkLessonVideoCount = Number(r?.c ?? 0);
      }
    }
  }

  let vactSolutionVideoCount = 0;
  if (hasTable(db, "solution_videos")) {
    const svCols = getCols(db, "solution_videos");
    const ownerPred = svCols.has("owner_id") ? "COALESCE(owner_id, 0) = 0" : "1 = 1";
    const visPred = svCols.has("visibility") ? "visibility = 'public'" : "1 = 1";
    const kindPred = svCols.has("kind") ? "kind = 'vact'" : "1 = 0";
    const r = runAll<{ c: number }>(
      db,
      sql.raw(`SELECT COUNT(*) AS c FROM solution_videos WHERE ${ownerPred} AND ${visPred} AND ${kindPred}`),
    )[0];
    vactSolutionVideoCount = Number(r?.c ?? 0);
  }

  return {
    bankQuestionCount,
    bankTotalCount,
    bankKt2PassCount,
    bankKt1HoldCount,
    bankUnauditedCount,
    examCount,
    examQuestionCount,
    explainedQuestionCount,
    fullyExplainedExamCount,
    graduationExamCount,
    vactExamCount,
    hscaExamCount,
    examsByType,
    courseCount,
    videoCount: unifiedVideos.totalPublicVideos,
    videoCardCount: unifiedVideos.totalPublicVideoCards,
    videoClipCount: unifiedVideos.totalPublicVideos,
    casioCardCount: unifiedVideos.casioCardCount,
    casioClipCount: unifiedVideos.casioClips,
    casioTwinBothCount: unifiedVideos.casioTwinBothCount,
    publicSolutionVideos: unifiedVideos.publicSolutionVideos,
    publishedCourseLessonVideos: unifiedVideos.publishedCourseLessonVideos,
    sgkLessonVideoCount,
    vactSolutionVideoCount,
  };
}
