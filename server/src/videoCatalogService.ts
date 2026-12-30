// ==============================================================================
// Đợt 5.3 (C1 + B7): Dịch vụ Kho Video Phân trang, Lọc & Sắp xếp Server-side
// - Áp RBAC & quyền xem (Guest / Student / Teacher / Owner) TRƯỚC KHI đếm facet, lọc, sort.
// - Chỉ ký streamUrl (blob/casio) cho ĐÚNG <= 24 (tối đa 48) bản ghi của trang hiện tại.
// - Giữ duration_sec = NULL khi chưa đo; lọc durationBucket có "unknown"; sort thời lượng NULLS LAST.
// - Hỗ trợ tìm kiếm không dấu & tra mã câu hỏi Q14956 / #14956 / 14956.
// ==============================================================================
import { sql } from "drizzle-orm";
import {
  ensureCasioSkillsSchema,
  evaluateCasioSkillAccess,
  normalizeCasioAccessTier,
  type CasioViewerRole,
} from "./casioSkillsService";
import { getStudentPlusSettings, getStudentPlusStatus } from "./studentPlusService";

export type VideoCatalogKindFilter = "all" | "solution" | "lesson" | "casio" | "exam_prep" | "vact" | "hsca" | "sat";
export type VideoCatalogGradeFilter = "all" | "10" | "11" | "12" | "unassigned";
export type VideoCatalogVisibilityScope = "all" | "public" | "private";
export type VideoCatalogDurationBucket = "all" | "short" | "medium" | "long" | "xlong" | "unknown";
export type VideoCatalogCasioModelFilter = "all" | "580" | "880" | "both";
export type VideoCatalogWatchStatusFilter = "all" | "watched" | "unwatched" | "saved";
export type VideoCatalogSortBy =
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "duration_asc"
  | "duration_desc"
  | "syllabus_order";

export interface VideoCatalogFilterArgs {
  page?: number;
  cursor?: string;
  limit?: number;
  videoId?: number;
  kind?: VideoCatalogKindFilter;
  grade?: VideoCatalogGradeFilter;
  chapterId?: string;
  lessonId?: number;
  examTrack?: string;
  visibilityScope?: VideoCatalogVisibilityScope;
  durationBucket?: VideoCatalogDurationBucket;
  casioModel?: VideoCatalogCasioModelFilter;
  watchStatus?: VideoCatalogWatchStatusFilter;
  q?: string;
  sortBy?: VideoCatalogSortBy;
}

export interface VideoCatalogViewerContext {
  isOwner: boolean;
  teacherId: number | null;
  studentId: number | null;
  enrolledCourseIds: Set<number>;
  blobs?: {
    getUrl: (key: string, opts?: { expiresInSeconds?: number }) => Promise<string>;
    signPathQuery?: (key: string, expiresInSeconds?: number) => string;
  };
}

export interface VideoCatalogItem {
  cardKey: string;
  cardKind: "solution_video" | "course_lesson" | "casio_twin";
  id: number;
  title: string;
  kind: "solution" | "lesson" | "casio" | "exam_prep" | "vact" | "hsca" | "sat";
  grade: "10" | "11" | "12" | "unassigned";
  gradeLabel: string;
  chapterTitle: string;
  lessonId: number | null;
  lessonTitle: string | null;
  courseId: number | null;
  courseTitle: string | null;
  examTrack: string;
  track: string;
  durationSec: number | null;
  visibility: "public" | "private";
  accessBadge: string;
  locked: boolean;
  casioCode: string | null;
  casioModel: "580" | "880" | "both" | null;
  video580Url: string | null;
  video880Url: string | null;
  steps580Tex: string;
  steps880Tex: string;
  keys580: string[];
  keys880: string[];
  topic: string;
  badge: string;
  promptTex: string;
  expectedTex: string;
  tipTex: string;
  streamUrl: string | null;
  summary: string;
  questionTex: string;
  bankQuestionId: number | null;
  questionCode: string | null;
  likeCount: number;
  watched: boolean;
  completed: boolean;
  saved: boolean;
  liked: boolean;
  ownerId: number;
  canEdit: boolean;
  createdAt: string;
}

export interface VideoCatalogFacetOption {
  value: string;
  label: string;
  count: number;
}

export interface VideoCatalogFacetsResponse {
  totalCards: number;
  totalClips: number;
  publicCards: number;
  publicClips: number;
  privateCards: number;
  isStaffFullCatalog: boolean;
  casioCardCount: number;
  casioClipCount: number;
  casioGuestPreviewCardCount: number;
  kinds: VideoCatalogFacetOption[];
  grades: VideoCatalogFacetOption[];
  chapters: VideoCatalogFacetOption[];
  examTracks: VideoCatalogFacetOption[];
  durationBuckets: VideoCatalogFacetOption[];
  visibilityScopes: VideoCatalogFacetOption[];
  casioModels: VideoCatalogFacetOption[];
  watchStatuses: VideoCatalogFacetOption[];
}

export interface VideoCatalogQueryResponse {
  items: VideoCatalogItem[];
  totalFiltered: number;
  totalCardsInScope: number;
  totalClipsInScope: number;
  publicCardCount: number;
  publicClipCount: number;
  privateCardCount: number;
  isStaffFullCatalog: boolean;
  casioCardCount: number;
  casioClipCount: number;
  casioGuestPreviewCardCount: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
  nextCursor: string | null;
}

// ----- Helpers nội bộ -----

type AnyDb = {
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const runner = db as AnyDb;
  if (typeof runner?.all === "function") {
    return runner.all<T>(query) ?? [];
  }
  return [];
}

function hasTable(db: unknown, name: string): boolean {
  try {
    return dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
    ).length > 0;
  } catch {
    return false;
  }
}

function getCols(db: unknown, table: string): Set<string> {
  if (!hasTable(db, table)) return new Set();
  try {
    return new Set(dbAll<{ name: string }>(db, sql.raw(`PRAGMA table_info(${table})`)).map((c) => c.name));
  } catch {
    return new Set();
  }
}

function stripDiacriticsLower(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSolutionVideoKindInternal(
  rawKind: unknown,
  track?: string | null,
  bankLessonId?: number | null,
  bankQuestionId?: number | null,
  title?: string | null,
): "solution" | "lesson" | "exam_prep" | "vact" | "hsca" | "sat" {
  const k = String(rawKind ?? "").trim().toLowerCase();
  const t = String(track ?? "").trim().toLowerCase();
  const ttl = String(title ?? "").trim().toLowerCase();
  // Ưu tiên kiểm tra H-SCA và Digital SAT TRƯỚC để không bị gộp nhầm vào exam_prep (TN THPT) hay dgnl (V-ACT)
  if (
    k === "hsca" ||
    k === "h-sca" ||
    t.startsWith("hsca") ||
    t.includes("h-sca") ||
    t.includes("dhsp") ||
    t.includes("đhsp") ||
    /\bh[\s\-_]*sca\b|đhsp/.test(ttl)
  ) {
    return "hsca";
  }
  if (
    k === "sat" ||
    k === "sat_math" ||
    t.startsWith("sat") ||
    t.includes("digital sat") ||
    t.includes("sat_math") ||
    t.includes("sat math") ||
    /\bdigital\s*sat\b|\bsat\s*math\b|\bbluebook\b|\[sat\b/i.test(ttl)
  ) {
    return "sat";
  }
  if (k === "vact" || t.startsWith("vact") || t.includes("v-act") || t.includes("dgnl") || k === "dgnl" || k === "v-act") {
    return "vact";
  }
  if (
    k === "exam_prep" ||
    t.startsWith("hk1") ||
    t.startsWith("hk2") ||
    t.startsWith("thpt") ||
    k === "luyen_de"
  ) {
    return "exam_prep";
  }
  if (k === "solution" || k === "lesson") return k;
  if (
    (bankLessonId != null && bankQuestionId == null) ||
    t.startsWith("kntt") ||
    t.startsWith("sgk") ||
    k === "bai_giang" ||
    k === "sgk" ||
    k === "chuyen_de"
  ) {
    return "lesson";
  }
  return "solution";
}

function normalizeStreamUrl(rawUrl: string | null | undefined): string | null {
  const s = String(rawUrl ?? "").trim();
  if (!s) return null;
  const dm =
    /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,60})/.exec(s) ||
    /(?:drive\.google\.com|drive\.usercontent\.google\.com)\/[^\s]*?[?&]id=([A-Za-z0-9_-]{20,60})/.exec(s);
  if (dm) return `/api/media/drive-mp4/${dm[1]}`;
  if (/^\/?(?:blobs\/)?casio-videos\/[A-Za-z0-9._-]+\.mp4(?:\?.*)?$/i.test(s)) {
    const [pathPart, queryPart] = s.split("?");
    const baseName = pathPart!.split("/").pop();
    return baseName ? `/casio-videos/${baseName}${queryPart ? `?${queryPart}` : ""}` : s;
  }
  if (/^[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/i.test(s)) {
    return `/casio-videos/${s}`;
  }
  return s;
}

function signCasioUrlForPage(
  blobs: VideoCatalogViewerContext["blobs"],
  rawUrl: string | null | undefined,
  accessTier: string,
): string | null {
  const normalized = normalizeStreamUrl(rawUrl);
  if (!normalized) return null;
  if (accessTier === "storefront") return normalized;
  if (!normalized.startsWith("/casio-videos/") || normalized.includes("sig=")) return normalized;
  if (typeof blobs?.signPathQuery !== "function") return normalized;
  const [pathPart, existingQuery] = normalized.split("?");
  const fileName = pathPart?.slice("/casio-videos/".length) ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/i.test(fileName)) return normalized;
  const sigQuery = blobs.signPathQuery(`casio-videos/${fileName}`, 7200);
  return `${pathPart}?${existingQuery ? `${existingQuery}&` : ""}${sigQuery}`;
}

function parseTimestampMs(raw: unknown): number {
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isNaN(t) ? 0 : t > 4e13 ? Math.round(t / 1000) : t;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw > 4e13) return Math.round(raw / 1000);
    if (raw > 0 && raw < 1e11) return raw * 1000;
    return raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    const num = Number(raw);
    if (Number.isFinite(num)) return parseTimestampMs(num);
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function safeIsoFromMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return new Date(0).toISOString();
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

export function extractCanonicalVideoGrade(
  ...hints: Array<string | number | null | undefined>
): "10" | "11" | "12" | "unassigned" {
  for (const h of hints) {
    if (h === 10 || h === 11 || h === 12) return String(h) as "10" | "11" | "12";
    const s = String(h ?? "").trim();
    if (!s) continue;
    // Khớp chuẩn "Lớp 12", "Toán 11", "KNTT 10", "SGK 12", "K12", "G11", hoặc số đứng độc lập "12"
    const m =
      s.match(/(?:lớp|lop|toán|toan|khối|khoi|kntt|sgk|cđ|cd|k|g)\s*[-–_]?\s*(10|11|12)\b/i) ||
      s.match(/^\s*(10|11|12)\s*$/);
    if (m?.[1] === "10" || m?.[1] === "11" || m?.[1] === "12") return m[1];
  }
  return "unassigned";
}

function gradeLabelOf(g: "10" | "11" | "12" | "unassigned"): string {
  if (g === "10") return "Lớp 10";
  if (g === "11") return "Lớp 11";
  if (g === "12") return "Lớp 12";
  return "Chưa gắn lớp";
}

function extractCanonicalExamTrack(
  cardKind: "solution_video" | "course_lesson" | "casio_twin",
  kind: "solution" | "lesson" | "casio" | "exam_prep" | "vact" | "hsca" | "sat",
  track: string,
  title: string,
): string {
  if (cardKind === "casio_twin" || kind === "casio") return "Casio";
  const combined = stripDiacriticsLower(`${track} ${title}`);
  if (kind === "hsca" || /\b(h-?sca|chuyen biet|dhsp)\b/.test(combined)) return "H-SCA";
  if (kind === "sat" || /\b(digital sat|sat math|sat)\b/.test(combined)) return "Digital SAT";
  if (kind === "vact" || /\b(v-?act|dgnl)\b/.test(combined)) return "V-ACT";
  if (
    kind === "exam_prep" ||
    /\b(tn thpt|tot nghiep|thi thu thpt|thpt|hk1|hk2|gk1|gk2)\b/.test(combined)
  ) {
    return "Luyện thi TN THPT";
  }
  if (cardKind === "course_lesson" || kind === "lesson" || /\b(sgk|kntt|chuyen de)\b/.test(combined)) {
    return "Bài giảng SGK";
  }
  return "Bài giải câu hỏi";
}

function durationBucketOf(durationSec: number | null): "short" | "medium" | "long" | "xlong" | "unknown" {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) return "unknown";
  if (durationSec < 180) return "short";
  if (durationSec <= 420) return "medium";
  if (durationSec <= 900) return "long";
  return "xlong";
}

// Bản ghi nhẹ trước khi phân trang (CHƯA ký URL, CHƯA tải question_tex nặng)
interface LightweightCatalogEntry {
  cardKey: string;
  cardKind: "solution_video" | "course_lesson" | "casio_twin";
  id: number;
  title: string;
  kind: "solution" | "lesson" | "casio" | "exam_prep" | "vact" | "hsca" | "sat";
  grade: "10" | "11" | "12" | "unassigned";
  chapterTitle: string;
  chapterKey: string;
  lessonId: number | null;
  lessonTitle: string | null;
  courseId: number | null;
  courseTitle: string | null;
  examTrack: string;
  track: string;
  durationSec: number | null;
  visibility: "public" | "private";
  accessBadge: string;
  locked: boolean;
  casioCode: string | null;
  casioModel: "580" | "880" | "both" | null;
  casioAccessTier: string;
  rawVideoBlobKey: string | null;
  rawVideoUrl: string | null;
  rawVideo580Url: string | null;
  rawVideo880Url: string | null;
  casioRowRef?: Record<string, unknown>;
  summary: string;
  bankQuestionId: number | null;
  questionCode: string | null;
  ownerId: number;
  canEdit: boolean;
  createdAtMs: number;
  sortOrder: number;
  clipCount: number;
  searchFolded: string;
  watched: boolean;
  completed: boolean;
  saved: boolean;
  liked: boolean;
}

interface ScopedCatalogBundle {
  entries: LightweightCatalogEntry[];
  totalCardsInScope: number;
  totalClipsInScope: number;
  publicCardCount: number;
  publicClipCount: number;
  privateCardCount: number;
  isStaffFullCatalog: boolean;
  casioCardCount: number;
  casioClipCount: number;
  casioGuestPreviewCardCount: number;
}

/**
 * Tải toàn bộ danh mục nhẹ trong ĐÚNG phạm vi RBAC của người gọi.
 * - Tuyệt đối không ký URL ở bước này (O(0) chữ ký).
 * - Tuyệt đối không trả video private / khóa có phí chưa ghi danh cho khách hoặc học sinh.
 */
function loadScopedCatalogEntries(
  db: unknown,
  viewer: VideoCatalogViewerContext,
  singleSolutionVideoId?: number,
): ScopedCatalogBundle {
  const isStaff = viewer.isOwner || (viewer.teacherId !== null && viewer.teacherId > 0);
  const entries: LightweightCatalogEntry[] = [];

  // Tập trạng thái xem & lưu của học sinh (nếu có)
  const watchedSet = new Set<number>();
  const completedSet = new Set<number>();
  const savedSet = new Set<number>();
  const likedSet = new Set<number>();
  if (viewer.studentId && viewer.studentId > 0) {
    if (hasTable(db, "student_video_progress")) {
      const pRows = dbAll<{ video_id: number; completed?: number; watch_count?: number }>(
        db,
        sql`SELECT video_id, COALESCE(completed, 0) AS completed, COALESCE(watch_count, 0) AS watch_count
              FROM student_video_progress WHERE student_id = ${viewer.studentId}`,
      );
      for (const r of pRows) {
        if (Number(r.watch_count ?? 0) > 0 || Number(r.completed ?? 0) > 0) watchedSet.add(Number(r.video_id));
        if (Number(r.completed ?? 0) > 0) completedSet.add(Number(r.video_id));
      }
    }
    if (hasTable(db, "student_video_marks")) {
      const mRows = dbAll<{ video_id: number; saved?: number; liked?: number }>(
        db,
        sql`SELECT video_id, COALESCE(saved, 0) AS saved, COALESCE(liked, 0) AS liked
              FROM student_video_marks WHERE student_id = ${viewer.studentId}`,
      );
      for (const r of mRows) {
        if (Number(r.saved ?? 0) > 0) savedSet.add(Number(r.video_id));
        if (Number(r.liked ?? 0) > 0) likedSet.add(Number(r.video_id));
      }
    }
  }

  let publicCardCount = 0;
  let publicClipCount = 0;
  let privateCardCount = 0;
  let casioCardCount = 0;
  let casioClipCount = 0;
  let casioGuestPreviewCardCount = 0;

  // 1) solution_videos (áp RBAC ngay trong SQL WHERE!)
  if (hasTable(db, "solution_videos")) {
    const svCols = getCols(db, "solution_videos");
    const hasDurationSec = svCols.has("duration_sec");
    const hasBlTable = hasTable(db, "bank_lessons");
    const hasBqTable = hasTable(db, "bank_questions");

    const whereParts: string[] = [];
    if (singleSolutionVideoId && singleSolutionVideoId > 0) {
      whereParts.push(`sv.id = ${Math.trunc(singleSolutionVideoId)}`);
    }
    if (viewer.isOwner) {
      // Owner xem toàn bộ
    } else if (viewer.teacherId && viewer.teacherId > 0) {
      whereParts.push(`(sv.owner_id = ${Math.trunc(viewer.teacherId)} OR (COALESCE(sv.owner_id, 0) = 0 AND sv.visibility = 'public'))`);
    } else {
      whereParts.push(
        `COALESCE(sv.owner_id, 0) = 0 AND sv.visibility = 'public' AND (sv.video_blob_key IS NOT NULL OR COALESCE(TRIM(sv.video_url), '') != '')`,
      );
    }
    const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

    const solRows = dbAll<{
      id: number;
      owner_id: number;
      title: string;
      kind: string;
      track: string;
      summary: string;
      bank_lesson_id: number | null;
      bank_question_id: number | null;
      visibility: string;
      duration_sec: number | null;
      video_blob_key: string | null;
      video_url: string | null;
      created_at: number | string | null;
      bl_grade: string | null;
      bl_chapter: string | null;
      bl_title: string | null;
      bq_grade: string | null;
      bq_lesson: string | null;
    }>(
      db,
      sql.raw(`
        SELECT
          sv.id,
          COALESCE(sv.owner_id, 0) AS owner_id,
          COALESCE(sv.title, '') AS title,
          COALESCE(sv.kind, 'solution') AS kind,
          COALESCE(sv.track, '') AS track,
          COALESCE(sv.summary, '') AS summary,
          sv.bank_lesson_id,
          sv.bank_question_id,
          COALESCE(sv.visibility, 'public') AS visibility,
          ${hasDurationSec ? "sv.duration_sec" : "NULL"} AS duration_sec,
          sv.video_blob_key,
          sv.video_url,
          sv.created_at,
          ${hasBlTable ? "bl.grade" : "NULL"} AS bl_grade,
          ${hasBlTable ? "bl.chapter" : "NULL"} AS bl_chapter,
          ${hasBlTable ? "bl.title" : "NULL"} AS bl_title,
          ${hasBqTable ? "bq.grade" : "NULL"} AS bq_grade,
          ${hasBqTable ? "bq.lesson" : "NULL"} AS bq_lesson
        FROM solution_videos sv
        ${hasBlTable ? "LEFT JOIN bank_lessons bl ON bl.id = sv.bank_lesson_id" : ""}
        ${hasBqTable ? "LEFT JOIN bank_questions bq ON bq.id = sv.bank_question_id" : ""}
        ${whereSql}
      `),
    );

    for (const r of solRows) {
      const vis: "public" | "private" = String(r.visibility).toLowerCase() === "private" ? "private" : "public";
      const isPublicPool = vis === "public" && Number(r.owner_id) === 0;
      if (isPublicPool) {
        publicCardCount += 1;
        publicClipCount += 1;
      } else {
        privateCardCount += 1;
      }

      const normKind = normalizeSolutionVideoKindInternal(r.kind, r.track, r.bank_lesson_id, r.bank_question_id);
      const grade = extractCanonicalVideoGrade(r.bl_grade, r.bq_grade, r.track, r.title);
      const chapterTitle = String(r.bl_chapter ?? "").trim();
      const lessonTitle = String(r.bl_title ?? r.bq_lesson ?? "").trim() || null;
      const examTrack = extractCanonicalExamTrack("solution_video", normKind, r.track, r.title);
      const rawDur = r.duration_sec !== null && r.duration_sec !== undefined ? Number(r.duration_sec) : null;
      const durationSec = rawDur !== null && Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : null;
      const bqId = r.bank_question_id !== null && r.bank_question_id !== undefined ? Number(r.bank_question_id) : null;
      const questionCode = bqId && bqId > 0 ? `Q${bqId}` : null;
      const createdAtMs = parseTimestampMs(r.created_at);
      const summaryTrim = String(r.summary ?? "").trim();
      const searchFolded = stripDiacriticsLower(
        `${r.title} ${summaryTrim} ${r.track} ${chapterTitle} ${lessonTitle ?? ""} ${gradeLabelOf(grade)} ${questionCode ?? ""} #${r.id}`,
      );

      entries.push({
        cardKey: `solution:${r.id}`,
        cardKind: "solution_video",
        id: Number(r.id),
        title: r.title,
        kind: normKind,
        grade,
        chapterTitle,
        chapterKey: stripDiacriticsLower(chapterTitle),
        lessonId: r.bank_lesson_id ? Number(r.bank_lesson_id) : null,
        lessonTitle,
        courseId: null,
        courseTitle: null,
        examTrack,
        track: r.track,
        durationSec,
        visibility: vis,
        accessBadge: vis === "private" ? "🔒 Nội bộ GV" : "🌐 Công khai",
        locked: false,
        casioCode: null,
        casioModel: null,
        casioAccessTier: "storefront",
        rawVideoBlobKey: r.video_blob_key,
        rawVideoUrl: r.video_url,
        rawVideo580Url: null,
        rawVideo880Url: null,
        summary: summaryTrim.length > 260 ? `${summaryTrim.slice(0, 257)}…` : summaryTrim,
        bankQuestionId: bqId,
        questionCode,
        ownerId: Number(r.owner_id),
        canEdit: viewer.isOwner || (viewer.teacherId !== null && Number(r.owner_id) === viewer.teacherId),
        createdAtMs,
        sortOrder: 0,
        clipCount: 1,
        searchFolded,
        watched: watchedSet.has(Number(r.id)),
        completed: completedSet.has(Number(r.id)),
        saved: savedSet.has(Number(r.id)),
        liked: likedSet.has(Number(r.id)),
      });
    }
  }

  // Nếu đang tra duy nhất 1 solution_video theo ID -> không cần tải lessons/casio
  if (singleSolutionVideoId && singleSolutionVideoId > 0) {
    return {
      entries,
      totalCardsInScope: entries.length,
      totalClipsInScope: entries.length,
      publicCardCount,
      publicClipCount,
      privateCardCount,
      isStaffFullCatalog: isStaff,
      casioCardCount: 0,
      casioClipCount: 0,
      casioGuestPreviewCardCount: 0,
    };
  }

  // 2) Video bài giảng gắn trong khóa học (`lessons` INNER JOIN `courses`)
  if (hasTable(db, "lessons") && hasTable(db, "courses")) {
    const lCols = getCols(db, "lessons");
    const hasBlob = lCols.has("video_blob_key");
    const hasUrl = lCols.has("video_url");
    if (hasBlob || hasUrl) {
      const mediaCond =
        hasBlob && hasUrl
          ? "(l.video_blob_key IS NOT NULL OR COALESCE(TRIM(l.video_url), '') != '')"
          : hasBlob
            ? "l.video_blob_key IS NOT NULL"
            : "COALESCE(TRIM(l.video_url), '') != ''";
      const statusCond = viewer.isOwner ? "COALESCE(c.owner_id, 0) = 0" : "c.status = 'published' AND COALESCE(c.owner_id, 0) = 0";
      const courseRows = dbAll<{
        id: number;
        course_id: number;
        course_title: string;
        grade: string;
        price_vnd: number;
        title: string;
        summary: string;
        position: number;
        video_blob_key: string | null;
        video_url: string | null;
        created_at: number | string | null;
      }>(
        db,
        sql.raw(`
          SELECT
            l.id,
            c.id AS course_id,
            COALESCE(c.title, '') AS course_title,
            COALESCE(c.grade, '') AS grade,
            COALESCE(c.price_vnd, 0) AS price_vnd,
            COALESCE(l.title, '') AS title,
            COALESCE(l.summary, '') AS summary,
            COALESCE(l.position, 0) AS position,
            ${hasBlob ? "l.video_blob_key" : "NULL"} AS video_blob_key,
            ${hasUrl ? "l.video_url" : "NULL"} AS video_url,
            l.created_at
          FROM lessons l
          INNER JOIN courses c ON c.id = l.course_id
          WHERE ${statusCond} AND ${mediaCond}
        `),
      );

      for (const r of courseRows) {
        const allowed = isStaff || Number(r.price_vnd) <= 0 || viewer.enrolledCourseIds.has(Number(r.course_id));
        if (!allowed) continue;
        publicCardCount += 1;
        publicClipCount += 1;
        const grade = extractCanonicalVideoGrade(r.grade, r.course_title, r.title);
        const createdAtMs = parseTimestampMs(r.created_at);
        const summaryTrim = String(r.summary ?? "").trim();
        entries.push({
          cardKey: `course-lesson:${r.id}`,
          cardKind: "course_lesson",
          id: Number(r.id),
          title: r.title,
          kind: "lesson",
          grade,
          chapterTitle: r.course_title,
          chapterKey: stripDiacriticsLower(r.course_title),
          lessonId: null,
          lessonTitle: r.title,
          courseId: Number(r.course_id),
          courseTitle: r.course_title,
          examTrack: "Bài giảng SGK",
          track: r.course_title,
          durationSec: null,
          visibility: "public",
          accessBadge: Number(r.price_vnd) > 0 ? "🎓 Khóa học đã mở" : "📘 Bài giảng khóa học",
          locked: false,
          casioCode: null,
          casioModel: null,
          casioAccessTier: "storefront",
          rawVideoBlobKey: r.video_blob_key,
          rawVideoUrl: r.video_url,
          rawVideo580Url: null,
          rawVideo880Url: null,
          summary: summaryTrim.length > 260 ? `${summaryTrim.slice(0, 257)}…` : summaryTrim,
          bankQuestionId: null,
          questionCode: null,
          ownerId: 0,
          canEdit: false,
          createdAtMs,
          sortOrder: Number(r.position ?? 0),
          clipCount: 1,
          searchFolded: stripDiacriticsLower(`${r.title} ${summaryTrim} ${r.course_title} ${gradeLabelOf(grade)}`),
          watched: false,
          completed: false,
          saved: false,
          liked: false,
        });
      }
    }
  }

  // 3) Video bấm máy Casio song ánh (`casio_skills`)
  if (hasTable(db, "casio_skills")) {
    try {
      ensureCasioSkillsSchema(db);
    } catch {}
    const casioSettings = getStudentPlusSettings(db);
    const casioPlusStatus = viewer.studentId ? getStudentPlusStatus(db, viewer.studentId) : null;
    const casioViewerRole: CasioViewerRole = viewer.isOwner
      ? "owner"
      : viewer.teacherId
        ? "teacher"
        : viewer.studentId
          ? casioPlusStatus?.isPlus
            ? "student_plus"
            : "student_free"
          : "guest";
    const enforceCasioPlus = Boolean(casioSettings.billingEnabled && casioSettings.lockAdvancedCasio);
    const unlockedCasioToday = new Set<string>(
      (casioPlusStatus?.quotasToday.unlockedCasioSkillCodes ?? []).map((c: string) => c.toUpperCase()),
    );

    const activeWhere = viewer.isOwner ? "" : "WHERE COALESCE(is_active, 1) != 0";
    const cRows = dbAll<Record<string, unknown>>(
      db,
      sql.raw(`SELECT * FROM casio_skills ${activeWhere} ORDER BY COALESCE(sort_order, 0) ASC, id ASC`),
    );

    // Tạo map link video_id (nếu có) — chỉ lookup URL raw, chưa ký
    const linkedIds = [
      ...new Set(
        cRows
          .map((r) => Number(r.video_id ?? 0))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];
    const linkedRawUrlById = new Map<number, { blobKey: string | null; videoUrl: string | null }>();
    if (linkedIds.length && hasTable(db, "solution_videos")) {
      const lRows = dbAll<{ id: number; video_blob_key: string | null; video_url: string | null }>(
        db,
        sql.raw(
          `SELECT id, video_blob_key, video_url FROM solution_videos WHERE id IN (${linkedIds.map((x) => Math.trunc(x)).join(",")})`,
        ),
      );
      for (const lr of lRows) {
        linkedRawUrlById.set(Number(lr.id), { blobKey: lr.video_blob_key, videoUrl: lr.video_url });
      }
    }

    for (const row of cRows) {
      let calcObj: Record<string, { videoUrl?: unknown; stepsTex?: unknown; keys?: unknown } | null> = {};
      try {
        const parsed: unknown = row.calculators_json ? JSON.parse(String(row.calculators_json)) : null;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          calcObj = parsed as typeof calcObj;
        }
      } catch {}

      const v580Raw = typeof calcObj.fx580vnx?.videoUrl === "string" ? calcObj.fx580vnx.videoUrl.trim() : "";
      const v880Raw = typeof calcObj.fx880btg?.videoUrl === "string" ? calcObj.fx880btg.videoUrl.trim() : "";
      const directRowUrl = String(row.video_url ?? "").trim();
      const linkedInfo = row.video_id ? linkedRawUrlById.get(Number(row.video_id)) : undefined;
      const fallbackUrl = directRowUrl || String(linkedInfo?.videoUrl ?? "").trim();
      const raw580 = normalizeStreamUrl(v580Raw || fallbackUrl || null);
      const raw880 = normalizeStreamUrl(v880Raw || null);
      if (!raw580 && !raw880) continue;

      const rowCode = String(row.code || row.skill_code || `casio-${row.id}`).trim();
      const isStorefrontFlag = Boolean(Number(row.show_on_storefront ?? 0) || Number(row.storefront_featured ?? 0));
      if (Number(row.storefront_featured ?? 0) > 0) casioGuestPreviewCardCount += 1;
      const accessTier = normalizeCasioAccessTier(String(row.access_tier ?? ""), isStorefrontFlag);
      const access = evaluateCasioSkillAccess({
        code: rowCode,
        accessTier,
        viewerRole: casioViewerRole,
        enforcePlusLock: enforceCasioPlus,
        unlockedCodesToday: unlockedCasioToday,
      });

      const has580 = Boolean(raw580);
      const has880 = Boolean(raw880);
      const clipsHere = (has580 ? 1 : 0) + (has880 ? 1 : 0);
      casioCardCount += 1;
      casioClipCount += clipsHere;
      publicCardCount += 1;
      publicClipCount += clipsHere;

      const casioModel: "580" | "880" | "both" = has580 && has880 ? "both" : has580 ? "580" : "880";
      const grade = extractCanonicalVideoGrade(
        Number(row.grade ?? 0) || null,
        String(row.badge ?? ""),
        String(row.topic ?? ""),
        String(row.title ?? ""),
      );
      const chapterTitle = String(row.chapter_title || row.topic || "").trim();
      const rawDur = row.duration_sec !== null && row.duration_sec !== undefined ? Number(row.duration_sec) : null;
      const durationSec = rawDur !== null && Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : null;
      const bqId = row.sample_bank_question_id ? Number(row.sample_bank_question_id) : null;
      const createdAtMs = parseTimestampMs(row.updated_at ?? row.created_at);

      entries.push({
        cardKey: `casio:${rowCode}`,
        cardKind: "casio_twin",
        id: Number(row.id),
        title: String(row.title ?? ""),
        kind: "casio",
        grade,
        chapterTitle,
        chapterKey: stripDiacriticsLower(chapterTitle),
        lessonId: null,
        lessonTitle: String(row.lesson_title ?? "").trim() || null,
        courseId: null,
        courseTitle: null,
        examTrack: "Casio",
        track: "Bấm máy Casio",
        durationSec,
        visibility: "public",
        accessBadge: access.locked
          ? "🔒 Plus"
          : isStorefrontFlag
            ? "🆓 Xem thử miễn phí"
            : "🧮 Casio 580/880",
        locked: access.locked,
        casioCode: rowCode,
        casioModel,
        casioAccessTier: accessTier,
        rawVideoBlobKey: linkedInfo?.blobKey ?? null,
        rawVideoUrl: raw580 || raw880,
        rawVideo580Url: access.locked ? null : raw580,
        rawVideo880Url: access.locked ? null : raw880,
        casioRowRef: row,
        summary: String(row.topic ?? "").trim(),
        bankQuestionId: bqId,
        questionCode: bqId && bqId > 0 ? `Q${bqId}` : null,
        ownerId: 0,
        canEdit: false,
        createdAtMs,
        sortOrder: Number(row.sort_order ?? 0),
        clipCount: clipsHere,
        searchFolded: stripDiacriticsLower(
          `${row.title ?? ""} ${row.topic ?? ""} ${row.badge ?? ""} ${row.chapter_title ?? ""} ${row.lesson_title ?? ""} ${rowCode} casio 580 880 ${bqId ? `q${bqId}` : ""}`,
        ),
        watched: false,
        completed: false,
        saved: false,
        liked: false,
      });
    }
    if (casioGuestPreviewCardCount === 0 && casioCardCount > 0) {
      casioGuestPreviewCardCount = Math.min(6, casioCardCount);
    }
  }

  return {
    entries,
    totalCardsInScope: entries.length,
    totalClipsInScope: entries.reduce((sum, e) => sum + e.clipCount, 0),
    publicCardCount,
    publicClipCount,
    privateCardCount: isStaff ? privateCardCount : 0,
    isStaffFullCatalog: isStaff,
    casioCardCount,
    casioClipCount,
    casioGuestPreviewCardCount,
  };
}

function matchesFilters(
  entry: LightweightCatalogEntry,
  filters: VideoCatalogFilterArgs,
  omit?: keyof VideoCatalogFilterArgs,
  isStaff = false,
): boolean {
  if (omit !== "kind" && filters.kind && filters.kind !== "all") {
    if (filters.kind === "lesson") {
      // Tab Bài học gồm lesson + course_lesson (không gộp exam_prep/vact nếu chọn riêng)
      if (entry.kind !== "lesson") return false;
    } else if (entry.kind !== filters.kind) {
      return false;
    }
  }

  if (omit !== "grade" && filters.grade && filters.grade !== "all") {
    if (entry.grade !== filters.grade) return false;
  }

  if (omit !== "chapterId" && filters.chapterId && filters.chapterId !== "all") {
    const wanted = stripDiacriticsLower(filters.chapterId);
    if (wanted && entry.chapterKey !== wanted) return false;
  }

  if (omit !== "lessonId" && filters.lessonId && filters.lessonId > 0) {
    if (entry.lessonId !== filters.lessonId) return false;
  }

  if (omit !== "examTrack" && filters.examTrack && filters.examTrack !== "all") {
    if (stripDiacriticsLower(entry.examTrack) !== stripDiacriticsLower(filters.examTrack)) return false;
  }

  if (omit !== "visibilityScope" && filters.visibilityScope && filters.visibilityScope !== "all") {
    if (!isStaff && filters.visibilityScope === "private") {
      // Khách/Học sinh tuyệt đối không xem được private
      return false;
    }
    if (entry.visibility !== filters.visibilityScope) return false;
  }

  if (omit !== "durationBucket" && filters.durationBucket && filters.durationBucket !== "all") {
    if (durationBucketOf(entry.durationSec) !== filters.durationBucket) return false;
  }

  if (omit !== "casioModel" && filters.casioModel && filters.casioModel !== "all") {
    if (entry.cardKind !== "casio_twin") return false;
    if (filters.casioModel === "both" && entry.casioModel !== "both") return false;
    if (filters.casioModel === "580" && entry.casioModel !== "580" && entry.casioModel !== "both") return false;
    if (filters.casioModel === "880" && entry.casioModel !== "880" && entry.casioModel !== "both") return false;
  }

  if (omit !== "watchStatus" && filters.watchStatus && filters.watchStatus !== "all") {
    if (filters.watchStatus === "watched" && !entry.watched && !entry.completed) return false;
    if (filters.watchStatus === "unwatched" && (entry.watched || entry.completed)) return false;
    if (filters.watchStatus === "saved" && !entry.saved) return false;
  }

  if (omit !== "q" && filters.q && filters.q.trim()) {
    const rawQ = filters.q.trim();
    const qCodeMatch = rawQ.match(/^[q#]?\s*(\d{1,8})$/i);
    if (qCodeMatch?.[1]) {
      const targetNum = Number(qCodeMatch[1]);
      if (
        entry.bankQuestionId === targetNum ||
        entry.id === targetNum ||
        entry.searchFolded.includes(stripDiacriticsLower(rawQ))
      ) {
        return true;
      }
      return false;
    }
    const tokens = stripDiacriticsLower(rawQ).split(" ").filter(Boolean);
    for (const tok of tokens) {
      if (!entry.searchFolded.includes(tok)) return false;
    }
  }

  return true;
}

function sortEntries(entries: LightweightCatalogEntry[], sortBy: VideoCatalogSortBy): LightweightCatalogEntry[] {
  const arr = [...entries];
  const gradeRank = (g: LightweightCatalogEntry["grade"]) =>
    g === "10" ? 10 : g === "11" ? 11 : g === "12" ? 12 : 99;

  arr.sort((a, b) => {
    switch (sortBy) {
      case "oldest": {
        const d = a.createdAtMs - b.createdAtMs;
        return d !== 0 ? d : a.id - b.id;
      }
      case "title_asc": {
        const d = a.title.localeCompare(b.title, "vi");
        return d !== 0 ? d : a.id - b.id;
      }
      case "title_desc": {
        const d = b.title.localeCompare(a.title, "vi");
        return d !== 0 ? d : b.id - a.id;
      }
      case "duration_asc": {
        // BẮT BUỘC NULLS LAST: video chưa đo thời lượng luôn nằm sau cùng
        const aNull = a.durationSec === null;
        const bNull = b.durationSec === null;
        if (aNull !== bNull) return aNull ? 1 : -1;
        if (!aNull && !bNull) {
          const d = a.durationSec! - b.durationSec!;
          if (d !== 0) return d;
        }
        return b.id - a.id;
      }
      case "duration_desc": {
        // BẮT BUỘC NULLS LAST: video chưa đo thời lượng luôn nằm sau cùng
        const aNull = a.durationSec === null;
        const bNull = b.durationSec === null;
        if (aNull !== bNull) return aNull ? 1 : -1;
        if (!aNull && !bNull) {
          const d = b.durationSec! - a.durationSec!;
          if (d !== 0) return d;
        }
        return b.id - a.id;
      }
      case "syllabus_order": {
        const gDiff = gradeRank(a.grade) - gradeRank(b.grade);
        if (gDiff !== 0) return gDiff;
        const cDiff = a.chapterTitle.localeCompare(b.chapterTitle, "vi");
        if (cDiff !== 0) return cDiff;
        const lDiff = (a.lessonId ?? 999_999) - (b.lessonId ?? 999_999);
        if (lDiff !== 0) return lDiff;
        const sDiff = a.sortOrder - b.sortOrder;
        return sDiff !== 0 ? sDiff : a.id - b.id;
      }
      case "newest":
      default: {
        // Ưu tiên Casio nổi bật khi cùng mốc hoặc sắp mới nhất toàn cục theo createdAtMs DESC, id DESC
        const d = b.createdAtMs - a.createdAtMs;
        return d !== 0 ? d : b.id - a.id;
      }
    }
  });
  return arr;
}

function parseKeysArr(raw: unknown): string[] {
  try {
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
      : [];
  } catch {
    return [];
  }
}

/**
 * Truy vấn kho video phân trang & lọc trên server.
 * CHỈ ký URL và nạp question_tex / likeCount cho <= 48 mục của trang hiện tại!
 */
export async function queryVideoCatalogDb(
  db: unknown,
  viewer: VideoCatalogViewerContext,
  args: VideoCatalogFilterArgs,
): Promise<VideoCatalogQueryResponse> {
  const bundle = loadScopedCatalogEntries(db, viewer, args.videoId);
  const limit = Math.min(48, Math.max(1, Math.trunc(args.limit ?? 24)));
  let page = Math.max(1, Math.trunc(args.page ?? 1));
  if (args.cursor) {
    const m = String(args.cursor).trim().match(/^(?:p:)?(\d+)$/i);
    if (m?.[1]) page = Math.max(1, Number(m[1]));
  }
  const sortBy: VideoCatalogSortBy = args.sortBy ?? "newest";

  const filtered = bundle.entries.filter((e) => matchesFilters(e, args, undefined, bundle.isStaffFullCatalog));
  const sorted = sortEntries(filtered, sortBy);

  const totalFiltered = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;
  const slice = sorted.slice(offset, offset + limit);

  // Nạp question_tex + likeCount CHỈ cho các solution_videos thuộc trang hiện tại (<= 48 dòng)
  const pageSolIds = slice.filter((e) => e.cardKind === "solution_video").map((e) => e.id);
  const questionTexBySolId = new Map<number, string>();
  const likeCountBySolId = new Map<number, number>();
  if (pageSolIds.length > 0) {
    const idList = pageSolIds.map((x) => Math.trunc(x)).join(",");
    if (hasTable(db, "solution_videos")) {
      const qRows = dbAll<{ id: number; question_tex: string | null }>(
        db,
        sql.raw(`SELECT id, COALESCE(question_tex, '') AS question_tex FROM solution_videos WHERE id IN (${idList})`),
      );
      const maxTexLen = args.videoId ? 8000 : 420;
      for (const r of qRows) {
        const t = String(r.question_tex ?? "").trim();
        questionTexBySolId.set(Number(r.id), t.length > maxTexLen ? `${t.slice(0, maxTexLen - 1)}…` : t);
      }
    }
    if (hasTable(db, "student_video_marks")) {
      const lRows = dbAll<{ video_id: number; cnt: number }>(
        db,
        sql.raw(
          `SELECT video_id, COUNT(*) AS cnt FROM student_video_marks WHERE liked = 1 AND video_id IN (${idList}) GROUP BY video_id`,
        ),
      );
      for (const r of lRows) {
        likeCountBySolId.set(Number(r.video_id), Number(r.cnt ?? 0));
      }
    }
  }

  // Ký streamUrl CHỈ cho trang hiện tại!
  const items: VideoCatalogItem[] = await Promise.all(
    slice.map(async (e): Promise<VideoCatalogItem> => {
      let streamUrl: string | null = null;
      let video580Url: string | null = null;
      let video880Url: string | null = null;
      let steps580Tex = "";
      let steps880Tex = "";
      let keys580: string[] = [];
      let keys880: string[] = [];
      let topic = "";
      let badge = "";
      let promptTex = "";
      let expectedTex = "";
      let tipTex = "";

      if (e.cardKind === "casio_twin") {
        video580Url = e.locked ? null : signCasioUrlForPage(viewer.blobs, e.rawVideo580Url, e.casioAccessTier);
        video880Url = e.locked ? null : signCasioUrlForPage(viewer.blobs, e.rawVideo880Url, e.casioAccessTier);
        streamUrl = video580Url || video880Url;
        const row = e.casioRowRef ?? {};
        let calcObj: Record<string, { stepsTex?: unknown; keys?: unknown } | null> = {};
        try {
          const parsed: unknown = row.calculators_json ? JSON.parse(String(row.calculators_json)) : null;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            calcObj = parsed as typeof calcObj;
          }
        } catch {}
        topic = String(row.topic ?? "") || (e.grade !== "unassigned" ? `Toán ${e.grade}` : "Bấm máy Casio");
        badge = String(row.badge ?? "") || (e.lessonTitle ?? "");
        promptTex = String(row.prompt_tex ?? "").slice(0, 600);
        if (!e.locked) {
          expectedTex = String(row.expected_tex ?? "").slice(0, 400);
          tipTex = String(row.tip_tex ?? "").slice(0, 400);
          steps580Tex =
            (typeof calcObj.fx580vnx?.stepsTex === "string" && calcObj.fx580vnx.stepsTex.trim()) ||
            String(row.steps_580_tex ?? row.steps580_tex ?? "");
          steps880Tex =
            (typeof calcObj.fx880btg?.stepsTex === "string" && calcObj.fx880btg.stepsTex.trim()) ||
            String(row.steps_880_tex ?? row.steps880_tex ?? "");
          keys580 =
            Array.isArray(calcObj.fx580vnx?.keys) && calcObj.fx580vnx.keys.length
              ? parseKeysArr(calcObj.fx580vnx.keys)
              : parseKeysArr(row.keys_580_json);
          keys880 =
            Array.isArray(calcObj.fx880btg?.keys) && calcObj.fx880btg.keys.length
              ? parseKeysArr(calcObj.fx880btg.keys)
              : parseKeysArr(row.keys_880_json);
        }
      } else {
        if (e.rawVideoBlobKey && typeof viewer.blobs?.getUrl === "function") {
          const resolved = await viewer.blobs
            .getUrl(e.rawVideoBlobKey, { expiresInSeconds: 3600 })
            .catch(() => e.rawVideoUrl?.trim() ?? "");
          streamUrl = normalizeStreamUrl(resolved);
        } else {
          streamUrl = normalizeStreamUrl(e.rawVideoUrl);
        }
      }

      return {
        cardKey: e.cardKey,
        cardKind: e.cardKind,
        id: e.id,
        title: e.title,
        kind: e.kind,
        grade: e.grade,
        gradeLabel: gradeLabelOf(e.grade),
        chapterTitle: e.chapterTitle,
        lessonId: e.lessonId,
        lessonTitle: e.lessonTitle,
        courseId: e.courseId,
        courseTitle: e.courseTitle,
        examTrack: e.examTrack,
        track: e.track,
        durationSec: e.durationSec,
        visibility: e.visibility,
        accessBadge: e.accessBadge,
        locked: e.locked,
        casioCode: e.casioCode,
        casioModel: e.casioModel,
        video580Url,
        video880Url,
        steps580Tex,
        steps880Tex,
        keys580,
        keys880,
        topic,
        badge,
        promptTex,
        expectedTex,
        tipTex,
        streamUrl,
        summary: e.summary,
        questionTex: e.cardKind === "solution_video" ? (questionTexBySolId.get(e.id) ?? "") : "",
        bankQuestionId: e.bankQuestionId,
        questionCode: e.questionCode,
        likeCount: e.cardKind === "solution_video" ? (likeCountBySolId.get(e.id) ?? 0) : 0,
        watched: e.watched,
        completed: e.completed,
        saved: e.saved,
        liked: e.liked,
        ownerId: e.ownerId,
        canEdit: e.canEdit,
        createdAt: safeIsoFromMs(e.createdAtMs),
      };
    }),
  );

  const hasMore = safePage < totalPages;
  return {
    items,
    totalFiltered,
    totalCardsInScope: bundle.totalCardsInScope,
    totalClipsInScope: bundle.totalClipsInScope,
    publicCardCount: bundle.publicCardCount,
    publicClipCount: bundle.publicClipCount,
    privateCardCount: bundle.privateCardCount,
    isStaffFullCatalog: bundle.isStaffFullCatalog,
    casioCardCount: bundle.casioCardCount,
    casioClipCount: bundle.casioClipCount,
    casioGuestPreviewCardCount: bundle.casioGuestPreviewCardCount,
    page: safePage,
    limit,
    totalPages,
    hasMore,
    nextCursor: hasMore ? `p:${safePage + 1}` : null,
  };
}

/**
 * Đếm số lượng chính xác cho từng chip bộ lọc (facet) theo ĐÚNG quyền xem của người gọi.
 * - Cross-filtering chuẩn: đếm mỗi chiều sau khi áp tất cả bộ lọc KHÁC chiều đó.
 * - Danh sách `chapters` tự thu gọn theo `grade` đang chọn!
 */
export function getVideoCatalogFacetsDb(
  db: unknown,
  viewer: VideoCatalogViewerContext,
  args: VideoCatalogFilterArgs,
): VideoCatalogFacetsResponse {
  const bundle = loadScopedCatalogEntries(db, viewer);
  const isStaff = bundle.isStaffFullCatalog;

  // 1) Kind facet (bỏ lọc kind)
  const forKind = bundle.entries.filter((e) => matchesFilters(e, args, "kind", isStaff));
  const kindCounts: Record<string, number> = { all: forKind.length, solution: 0, lesson: 0, casio: 0, exam_prep: 0, vact: 0, hsca: 0, sat: 0 };
  for (const e of forKind) {
    kindCounts[e.kind] = (kindCounts[e.kind] ?? 0) + 1;
  }

  // 2) Grade facet (bỏ lọc grade)
  const forGrade = bundle.entries.filter((e) => matchesFilters(e, args, "grade", isStaff));
  const gradeCounts: Record<string, number> = { all: forGrade.length, "12": 0, "11": 0, "10": 0, unassigned: 0 };
  for (const e of forGrade) {
    gradeCounts[e.grade] = (gradeCounts[e.grade] ?? 0) + 1;
  }

  // 3) Chapter facet (bỏ lọc chapterId, GIỮ lọc grade đang chọn để chương tự thu gọn theo khối!)
  const forChapter = bundle.entries.filter((e) => matchesFilters(e, args, "chapterId", isStaff));
  const chapterMap = new Map<string, { label: string; count: number }>();
  for (const e of forChapter) {
    if (!e.chapterTitle) continue;
    const prev = chapterMap.get(e.chapterKey);
    if (prev) prev.count += 1;
    else chapterMap.set(e.chapterKey, { label: e.chapterTitle, count: 1 });
  }
  const chapters: VideoCatalogFacetOption[] = [...chapterMap.values()]
    .sort((a, b) => a.label.localeCompare(b.label, "vi"))
    .map((c) => ({ value: c.label, label: c.label, count: c.count }));

  // 4) ExamTrack facet
  const forTrack = bundle.entries.filter((e) => matchesFilters(e, args, "examTrack", isStaff));
  const trackMap = new Map<string, number>();
  for (const e of forTrack) {
    trackMap.set(e.examTrack, (trackMap.get(e.examTrack) ?? 0) + 1);
  }
  const examTracks: VideoCatalogFacetOption[] = [
    { value: "all", label: "Tất cả lộ trình", count: forTrack.length },
    ...[...trackMap.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
      .map(([label, count]) => ({ value: label, label, count })),
  ];

  // 5) Duration buckets facet (<3p / 3-7p / 7-15p / >15p + unknown)
  const forDur = bundle.entries.filter((e) => matchesFilters(e, args, "durationBucket", isStaff));
  const durCounts = { all: forDur.length, short: 0, medium: 0, long: 0, xlong: 0, unknown: 0 };
  for (const e of forDur) {
    durCounts[durationBucketOf(e.durationSec)] += 1;
  }

  // 6) Visibility scopes facet (chỉ cấp cho Staff; khách/HS chỉ có public)
  const forVis = bundle.entries.filter((e) => matchesFilters(e, args, "visibilityScope", isStaff));
  let visPublic = 0;
  let visPrivate = 0;
  for (const e of forVis) {
    if (e.visibility === "private") visPrivate += 1;
    else visPublic += 1;
  }
  const visibilityScopes: VideoCatalogFacetOption[] = isStaff
    ? [
        { value: "all", label: "Tất cả phạm vi", count: forVis.length },
        { value: "public", label: "🌐 Công khai", count: visPublic },
        { value: "private", label: "🔒 Nội bộ GV", count: visPrivate },
      ]
    : [{ value: "public", label: "🌐 Công khai", count: visPublic }];

  // 7) Casio model facet
  const forCasio = bundle.entries.filter((e) => matchesFilters(e, args, "casioModel", isStaff) && e.cardKind === "casio_twin");
  let c580 = 0;
  let c880 = 0;
  let cBoth = 0;
  for (const e of forCasio) {
    if (e.casioModel === "both") {
      cBoth += 1;
      c580 += 1;
      c880 += 1;
    } else if (e.casioModel === "580") c580 += 1;
    else if (e.casioModel === "880") c880 += 1;
  }

  // 8) Watch status facet (học sinh đã đăng nhập)
  const forWatch = bundle.entries.filter((e) => matchesFilters(e, args, "watchStatus", isStaff));
  let wWatched = 0;
  let wUnwatched = 0;
  let wSaved = 0;
  for (const e of forWatch) {
    if (e.watched || e.completed) wWatched += 1;
    else wUnwatched += 1;
    if (e.saved) wSaved += 1;
  }

  return {
    totalCards: bundle.totalCardsInScope,
    totalClips: bundle.totalClipsInScope,
    publicCards: bundle.publicCardCount,
    publicClips: bundle.publicClipCount,
    privateCards: bundle.privateCardCount,
    isStaffFullCatalog: isStaff,
    casioCardCount: bundle.casioCardCount,
    casioClipCount: bundle.casioClipCount,
    casioGuestPreviewCardCount: bundle.casioGuestPreviewCardCount,
    kinds: [
      { value: "all", label: "Tất cả", count: kindCounts.all! },
      { value: "casio", label: "🧮 Bấm máy Casio", count: kindCounts.casio! },
      { value: "solution", label: "📝 Video bài giải câu hỏi", count: kindCounts.solution! },
      { value: "lesson", label: "📘 Bài học chuyên đề", count: kindCounts.lesson! },
      { value: "exam_prep", label: "🎯 Luyện đề TN THPT", count: kindCounts.exam_prep! },
      { value: "vact", label: "⚡ ĐGNL V-ACT", count: kindCounts.vact! },
      { value: "hsca", label: "🏛️ ĐGNL H-SCA", count: kindCounts.hsca! },
      { value: "sat", label: "🌐 Digital SAT", count: kindCounts.sat! },
    ],
    grades: [
      { value: "all", label: "Tất cả khối", count: gradeCounts.all! },
      { value: "12", label: "Lớp 12", count: gradeCounts["12"]! },
      { value: "11", label: "Lớp 11", count: gradeCounts["11"]! },
      { value: "10", label: "Lớp 10", count: gradeCounts["10"]! },
      { value: "unassigned", label: "Chưa gắn lớp", count: gradeCounts.unassigned! },
    ],
    chapters,
    examTracks,
    durationBuckets: [
      { value: "all", label: "Mọi thời lượng", count: durCounts.all },
      { value: "short", label: "Ngắn (< 3 phút)", count: durCounts.short },
      { value: "medium", label: "Vừa (3–7 phút)", count: durCounts.medium },
      { value: "long", label: "Khá dài (7–15 phút)", count: durCounts.long },
      { value: "xlong", label: "Dài (> 15 phút)", count: durCounts.xlong },
      { value: "unknown", label: "Chưa đo thời lượng", count: durCounts.unknown },
    ],
    visibilityScopes,
    casioModels: [
      { value: "all", label: "Tất cả đời máy", count: forCasio.length },
      { value: "both", label: "Song song 580 & 880", count: cBoth },
      { value: "580", label: "fx-580VN X", count: c580 },
      { value: "880", label: "fx-880BTG", count: c880 },
    ],
    watchStatuses: [
      { value: "all", label: "Tất cả", count: forWatch.length },
      { value: "unwatched", label: "Chưa xem", count: wUnwatched },
      { value: "watched", label: "Đã xem", count: wWatched },
      { value: "saved", label: "Đã lưu", count: wSaved },
    ],
  };
}
