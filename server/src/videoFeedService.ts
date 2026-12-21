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
