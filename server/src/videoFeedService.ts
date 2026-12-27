import { sql } from "drizzle-orm";

export type VideoFeedSqliteDb = {
  run: (query: ReturnType<typeof sql.raw>) => unknown;
  all: <T = Record<string, unknown>>(query: ReturnType<typeof sql.raw>) => T[];
};

const ensuredDbs = new WeakSet<object>();

export function ensureVideoFeedSchema(db: VideoFeedSqliteDb): void {
  if (ensuredDbs.has(db as unknown as object)) return;
  try {
    db.run(sql.raw(`
      CREATE TABLE IF NOT EXISTS video_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        target_kind TEXT NOT NULL,
        target_id INTEGER NOT NULL,
        author_role TEXT NOT NULL DEFAULT 'student',
        author_id INTEGER NOT NULL DEFAULT 0,
        author_name TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS video_comments_target_idx
      ON video_comments (target_kind, target_id, created_at)
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS video_comments_recent_idx
      ON video_comments (created_at)
    `));
    db.run(sql.raw(`
      CREATE TABLE IF NOT EXISTS student_feed_video_marks (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        target_kind TEXT NOT NULL,
        target_id INTEGER NOT NULL,
        liked INTEGER NOT NULL DEFAULT 0,
        saved INTEGER NOT NULL DEFAULT 0,
        watched_at INTEGER,
        updated_at INTEGER NOT NULL
      )
    `));
    db.run(sql.raw(`
      CREATE UNIQUE INDEX IF NOT EXISTS student_feed_video_marks_unique
      ON student_feed_video_marks (student_id, target_kind, target_id)
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS student_feed_video_marks_target_idx
      ON student_feed_video_marks (target_kind, target_id, liked)
    `));
    ensuredDbs.add(db as unknown as object);
  } catch {
    // Bỏ qua trong fixture test tối giản
  }
}

export function normalizeFeedText(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export interface VideoFeedRankingContext {
  studentGrade: "10" | "11" | "12";
  focusChapters: Set<number>;
  examScopeChapters: Set<number>;
  weakChapters: Set<number>;
  weakKeywords: string[];
}

export function rankVideoCandidate(
  ctx: VideoFeedRankingContext,
  item: {
    grade: string;
    chapterNumber: number | null;
    searchText: string;
    watched: boolean;
    locked: boolean;
    sortOrder?: number;
  },
): { score: number; reasonTag: string } {
  let score = 0;
  let reasonTag = "";

  const itemGrade = item.grade.match(/\b(10|11|12)\b/)?.[1] ?? "";
  if (itemGrade === ctx.studentGrade) {
    score += 45;
  } else if (!itemGrade) {
    score += 12;
  } else {
    // Đẩy clip sai khối xuống dưới cùng
    score -= 80;
  }

  const normText = normalizeFeedText(item.searchText);

  // Ưu tiên chủ đề học sinh hay làm sai (student_skill_mastery / weakness snapshot)
  const hitsWeakChapter = item.chapterNumber !== null && ctx.weakChapters.has(item.chapterNumber);
  const hitsWeakKeyword =
    ctx.weakKeywords.length > 0 && ctx.weakKeywords.some((kw) => kw.length >= 4 && normText.includes(kw));
  if (hitsWeakChapter || hitsWeakKeyword) {
    score += 36;
    reasonTag = "Chủ đề em cần củng cố";
  }

  // Ưu tiên chương đang học / kỳ thi sắp tới
  if (item.chapterNumber !== null && ctx.focusChapters.has(item.chapterNumber)) {
    score += 30;
    if (!reasonTag) reasonTag = "Đúng chương đang học";
  } else if (item.chapterNumber !== null && ctx.examScopeChapters.has(item.chapterNumber)) {
    score += 18;
    if (!reasonTag) reasonTag = "Trọng tâm kỳ thi sắp tới";
  }

  // Ưu tiên clip chưa xem lên trước
  if (!item.watched) {
    score += 24;
    if (!reasonTag) reasonTag = "Chưa xem";
  } else {
    score -= 14;
  }

  // Clip mở sẵn được ưu tiên nhẹ so với clip cần mở khóa
  if (!item.locked) {
    score += 8;
  }

  if (!reasonTag) {
    reasonTag = itemGrade === ctx.studentGrade ? `Toán ${ctx.studentGrade}` : "Gợi ý cho em";
  }

  return { score, reasonTag };
}

/**
 * HS-03: Bộ đếm Video Công Khai ĐƠN NGUỒN duy nhất cho toàn bộ hệ thống
 * (`getSiteContent`, `listSolutionVideos`, `getStudentMissions`):
 * 1) Video bài giải công khai của Owner (`owner_id = 0, visibility = 'public'`) có file hoặc URL thật,
 * 2) Video bài giảng gắn trong các khóa học đã xuất bản của Owner (`owner_id = 0, status = 'published'`) có file hoặc URL thật,
 * 3) Các clip bấm máy Casio song ánh (`fx-580VN X` & `fx-880BTG`) đang hoạt động (`is_active != 0`) có URL/videoId hợp lệ.
 */
export function countUnifiedPublicVideosDb(db: unknown): {
  publicSolutionVideos: number;
  publishedCourseLessonVideos: number;
  casioCardCount: number;
  casioTwinBothCount: number;
  casioClips: number;
  totalPublicVideoCards: number;
  totalPublicVideos: number;
} {
  const runner = db as { all?: <T>(q: ReturnType<typeof sql>) => T[] };
  if (typeof runner?.all !== "function") {
    return {
      publicSolutionVideos: 0,
      publishedCourseLessonVideos: 0,
      casioCardCount: 0,
      casioTwinBothCount: 0,
      casioClips: 0,
      totalPublicVideoCards: 0,
      totalPublicVideos: 0,
    };
  }
  const allFn = runner.all.bind(runner);
  const hasTbl = (name: string) => {
    try {
      return (allFn<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`) ?? []).length > 0;
    } catch {
      return false;
    }
  };
  const tableCols = (tbl: string) => {
    try {
      return new Set((allFn<{ name: string }>(sql.raw(`PRAGMA table_info(${tbl})`)) ?? []).map((c) => c.name));
    } catch {
      return new Set<string>();
    }
  };

  let solCnt = 0;
  const validSolIds = new Set<number>();
  if (hasTbl("solution_videos")) {
    const svCols = tableCols("solution_videos");
    const hasBlob = svCols.has("video_blob_key");
    const hasUrl = svCols.has("video_url");
    if (hasBlob || hasUrl) {
      const ownerPred = svCols.has("owner_id") ? "owner_id = 0" : "1 = 1";
      const visPred = svCols.has("visibility") ? "visibility = 'public'" : "1 = 1";
      const mediaPred =
        hasBlob && hasUrl
          ? "(video_blob_key IS NOT NULL OR COALESCE(TRIM(video_url), '') != '')"
          : hasBlob
            ? "video_blob_key IS NOT NULL"
            : "COALESCE(TRIM(video_url), '') != ''";
      const rows =
        allFn<{ id: number }>(
          sql.raw(`SELECT id FROM solution_videos WHERE ${ownerPred} AND ${visPred} AND ${mediaPred}`),
        ) ?? [];
      solCnt = rows.length;
      for (const r of rows) validSolIds.add(Number(r.id));
    }
  }

  let lessonCnt = 0;
  if (hasTbl("lessons") && hasTbl("courses")) {
    const lCols = tableCols("lessons");
    const cCols = tableCols("courses");
    const hasBlob = lCols.has("video_blob_key");
    const hasUrl = lCols.has("video_url");
    if ((hasBlob || hasUrl) && lCols.has("course_id")) {
      const ownerPred = cCols.has("owner_id") ? "c.owner_id = 0" : "1 = 1";
      const statusPred = cCols.has("status") ? "c.status = 'published'" : "1 = 1";
      const mediaPred =
        hasBlob && hasUrl
          ? "(l.video_blob_key IS NOT NULL OR COALESCE(TRIM(l.video_url), '') != '')"
          : hasBlob
            ? "l.video_blob_key IS NOT NULL"
            : "COALESCE(TRIM(l.video_url), '') != ''";
      const r = (allFn<{ cnt: number }>(
        sql.raw(
          `SELECT COUNT(*) AS cnt FROM lessons l INNER JOIN courses c ON c.id = l.course_id WHERE ${ownerPred} AND ${statusPred} AND ${mediaPred}`,
        ),
      ) ?? [])[0];
      lessonCnt = Number(r?.cnt ?? 0);
    }
  }

  let casioCardCount = 0;
  let casioTwinBothCount = 0;
  let casioCnt = 0;
  if (hasTbl("casio_skills")) {
    const cCols = tableCols("casio_skills");
    const activeFilter = cCols.has("is_active") ? sql`WHERE COALESCE(is_active, 1) != 0` : sql``;
    const cRows = allFn<{
      calculators_json?: string | null;
      video_id?: number | null;
      video_url?: string | null;
    }>(sql`SELECT calculators_json, video_id, video_url FROM casio_skills ${activeFilter}`) ?? [];

    for (const r of cRows) {
      let has580 = false;
      let has880 = false;
      try {
        const parsed: unknown = r.calculators_json ? JSON.parse(r.calculators_json) : null;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const obj = parsed as Record<string, { videoUrl?: unknown } | null>;
          if (typeof obj.fx580vnx?.videoUrl === "string" && obj.fx580vnx.videoUrl.trim()) has580 = true;
          if (typeof obj.fx880btg?.videoUrl === "string" && obj.fx880btg.videoUrl.trim()) has880 = true;
        }
      } catch {}
      const directUrl = String(r.video_url ?? "").trim();
      const linkedValid = r.video_id !== null && r.video_id !== undefined && validSolIds.has(Number(r.video_id));
      if (!has580 && (directUrl.length > 0 || linkedValid)) has580 = true;
      if (has580 || has880) casioCardCount += 1;
      if (has580 && has880) casioTwinBothCount += 1;
      if (has580) casioCnt += 1;
      if (has880) casioCnt += 1;
    }
  }

  const totalPublicVideoCards = solCnt + lessonCnt + casioCardCount;
  const totalPublicVideos = solCnt + lessonCnt + casioCnt;
  return {
    publicSolutionVideos: solCnt,
    publishedCourseLessonVideos: lessonCnt,
    casioCardCount,
    casioTwinBothCount,
    casioClips: casioCnt,
    totalPublicVideoCards,
    totalPublicVideos,
  };
}
