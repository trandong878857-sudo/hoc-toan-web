import { selectColsV605, recordHandledCatchV605, safeParseJsonV605 } from "./runtimeSafetyV605";
export type RawSqliteV52 = { exec: (sql: string) => unknown; prepare: (sql: string) => { get: (...args: any[]) => any; all: (...args: any[]) => any[]; run: (...args: any[]) => any }; query?: (sql: string) => any };
import { signDriveMp4StreamUrlV51, signSolutionVideoStreamUrl } from "./commercialShowroomService";
import { synthesizeVerifiedMathTwinV51 } from "./v51ExperienceRemediation";
import { randomBytes } from "node:crypto"; import { getDbWriteGenV60, memoizeByDbGenV60, wrapSqliteTurboV60 } from "./systemTurboKernelV60";
interface V52IndexedVideoRowV60 {
  bqId: number; svId: number; gradeNum: string; promptLower: string; lessonLower: string; titleLower: string; trackLower: string; rawRow: any; }
const v52InvertedCacheV60 = new WeakMap<object, { gen: number; totalIndexed: number; rows: V52IndexedVideoRowV60[]; tokenMap: Map<string, number[]> }>();
function v52InvertedSearchV60(sqlite: RawSqliteV52, buildBqWhere: () => string, buildSvWhere: () => string) { wrapSqliteTurboV60(sqlite as any);
  const gen = getDbWriteGenV60(sqlite); const hit = v52InvertedCacheV60.get(sqlite as object); if (hit && hit.gen === gen) return hit;
  const rows: V52IndexedVideoRowV60[] = []; const tokenMap = new Map<string, number[]>(); let totalIndexed = 0; try { const bqWhere = buildBqWhere();
    const svWhere = buildSvWhere(); const svC = getTableColumnsSqlite(sqlite, "solution_videos"); const bqC = getTableColumnsSqlite(sqlite, "bank_questions");
    const raw = sqlite.prepare(`SELECT bq.id, ${bqC.has("grade") ? "bq.grade" : "'Lớp 12'"} AS grade, ${bqC.has("lesson") ? "bq.lesson" : "''"} AS lesson,
              ${bqC.has("question_type") ? "bq.question_type" : "'multiple_choice'"} AS question_type, bq.prompt_tex,
              ${bqC.has("options_json") ? "bq.options_json" : "'[]'"} AS options_json,
              ${bqC.has("explanation_tex") ? "bq.explanation_tex" : "''"} AS explanation_tex,
              ${bqC.has("tags") ? "bq.tags" : "''"} AS tags,
              sv.id AS sv_id, ${svC.has("title") ? "sv.title" : "''"} AS sv_title, ${svC.has("track") ? "sv.track" : "''"} AS sv_track,
              ${svC.has("video_url") ? "sv.video_url" : "NULL"} AS sv_video_url,
              ${svC.has("video_blob_key") ? "sv.video_blob_key" : svC.has("blob_key") ? "sv.blob_key" : "NULL"} AS sv_video_blob_key
       FROM bank_questions bq
       INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
       WHERE ${bqWhere} AND ${svWhere}
       ORDER BY sv.id DESC`).all(); const seenBq = new Set<number>(); for (const r of raw) { const bqId = Number(r.id); seenBq.add(bqId);
      const idx = rows.length; const gStr = String(r.grade ?? "").replace(/[^0-9]/g, ""); const promptLower = String(r.prompt_tex ?? "").toLowerCase();
      const lessonLower = String(r.lesson ?? "").toLowerCase(); const titleLower = String(r.sv_title ?? "").toLowerCase();
      const trackLower = String(r.sv_track ?? "").toLowerCase();
      rows.push({ bqId, svId: Number(r.sv_id), gradeNum: gStr, promptLower, lessonLower, titleLower, trackLower, rawRow: r });
      const words = new Set(`${promptLower} ${lessonLower} ${titleLower} ${trackLower}`.split(/[^a-z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]+/).filter((w) => w.length >= 2));
      for (const w of words) { let bucket = tokenMap.get(w); if (!bucket) { bucket = []; tokenMap.set(w, bucket); }
        bucket.push(idx); } }
    totalIndexed = seenBq.size; } catch (_errV605) { recordHandledCatchV605(_errV605); }
  const built = { gen, totalIndexed, rows, tokenMap }; v52InvertedCacheV60.set(sqlite as object, built); return built; }
const QUESTIONS_PER_SITEMAP_SHARD = 1000; const SITEMAP_V52_TTL_MS = 60 * 60 * 1000; const v52EnsuredDbs = new WeakSet<object>();
const v52SitemapShardCache = new Map<string, { xml: string; expiresAt: number }>(); export function clearV52SitemapCache(): void { v52SitemapShardCache.clear();
}
function escapeXml(str: string): string { return String(str ?? "") .replace(/&/g, "&amp;") .replace(/</g, "&lt;") .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;") .replace(/'/g, "&apos;"); }
function escapeHtml(str: string): string { return String(str ?? "") .replace(/&/g, "&amp;") .replace(/</g, "&lt;") .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;") .replace(/'/g, "&#39;"); }
function scrubPedagogicalBansV52(raw: string): string { return String(raw ?? "") .replace(/\\sum\b|∑|Σ/g, "S") .replace(/tần\s*số\s*tích\s*lũy/gi, "tần số")
    .trim(); }
function normalizeOrigin(origin?: string): string { const clean = (origin || process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online")
    .trim() .replace(/\/+$/, ""); return clean || "https://hocgihocdi.online";
}
function tableExistsSqlite(sqlite: RawSqliteV52, name: string): boolean { try { const row = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1") .get(name); return Boolean(row); } catch { return false; } }
function getTableColumnsSqlite(sqlite: RawSqliteV52, table: string): Set<string> { if (!tableExistsSqlite(sqlite, table)) return new Set(); try {
    const safe = table.replace(/"/g, '""'); const rows = sqlite.prepare(`PRAGMA table_info("${safe}")`).all();
    return new Set(rows.map((r: any) => String(r.name))); } catch { return new Set(); } }
export function ensureV52GrowthSchema(sqlite: RawSqliteV52): void { if (!sqlite || typeof sqlite !== "object") return;
  if (v52EnsuredDbs.has(sqlite as object)) return; try { sqlite.exec(`
      CREATE TABLE IF NOT EXISTS classmate_duels_v52 (
        code TEXT PRIMARY KEY NOT NULL,
        sender_name TEXT NOT NULL,
        topic_title TEXT NOT NULL,
        grade_label TEXT NOT NULL DEFAULT 'Lớp 12',
        target_course_key TEXT NOT NULL DEFAULT 'tn',
        sender_score INTEGER NOT NULL DEFAULT 3,
        sender_total INTEGER NOT NULL DEFAULT 3,
        sender_time_sec INTEGER NOT NULL DEFAULT 48,
        questions_json TEXT NOT NULL,
        plays_count INTEGER NOT NULL DEFAULT 0,
        created_at_ms INTEGER NOT NULL
      );
    `); if (tableExistsSqlite(sqlite, "solution_videos")) { sqlite.exec(`
        CREATE INDEX IF NOT EXISTS idx_sv_public_bq_v52
        ON solution_videos(bank_question_id, visibility);
      `); }
    v52EnsuredDbs.add(sqlite as object); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function stripTexToPlainVietnameseV52(tex: string, maxLen = 180): string { const clean = scrubPedagogicalBansV52(tex)
    .replace(/@@TIKZ@@[\s\S]*?(?:@@END_TIKZ@@|@@\/TIKZ@@|\\end\{tikzpicture\})/gi, " [Hình vẽ trực quan] ")
    .replace(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/gi, " [Đồ thị minh họa] ") .replace(/\$\$/g, " ") .replace(/\$/g, " ")
    .replace(/\\dfrac|\\frac/g, " phân số ") .replace(/\\sqrt/g, " căn ") .replace(/\\int/g, " tích phân ") .replace(/\\log/g, " log ")
    .replace(/\\ln/g, " ln ") .replace(/\\mathbb\{R\}/g, "R") .replace(/\\[a-zA-Z]+/g, " ") .replace(/[{}]/g, " ") .replace(/\s+/g, " ") .trim();
  if (clean.length <= maxLen) return clean; return `${clean.slice(0, Math.max(20, maxLen - 1)).trim()}…`; }
export function toAsciiSlugPartV52(input: string, maxLen = 58): string { const ascii = String(input ?? "") .normalize("NFD") .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d") .toLowerCase() .replace(/[^a-z0-9]+/g, "-") .replace(/^-+|-+$/g, ""); const trimmed = ascii.slice(0, maxLen).replace(/-+$/g, "");
  return trimmed || "bai-toan-thpt"; }
export function buildPublicQuestionSeoSlugV52(questionId: number, lesson: string, promptTex: string,): string {
  const plainPrompt = stripTexToPlainVietnameseV52(promptTex, 90); const seed = `${lesson || ""} ${plainPrompt}`.trim();
  const baseSlug = toAsciiSlugPartV52(seed, 56); return `${baseSlug}-q${Math.abs(Math.trunc(Number(questionId) || 0))}`; }
export function parseQuestionIdFromSeoSlugV52(rawSlug: string): number | null {
  const clean = decodeURIComponent(String(rawSlug ?? "").trim()).replace(/\/+$/, ""); if (!clean || clean.includes("..")) return null;
  const mEnd = /(?:^|-)q(\d{1,9})$/i.exec(clean); if (mEnd?.[1]) { const id = Number(mEnd[1]); return Number.isInteger(id) && id > 0 ? id : null; }
  if (/^\d{1,9}$/.test(clean)) { const id = Number(clean); return Number.isInteger(id) && id > 0 ? id : null; }
  return null; }
function buildApprovedPublicWhereSqlV52(sqlite: RawSqliteV52, alias = "bq"): string { const cols = getTableColumnsSqlite(sqlite, "bank_questions");
  const conds: string[] = []; if (cols.has("status")) { conds.push(`COALESCE(${alias}.status, 'approved') = 'approved'`); }
  if (cols.has("visibility")) { conds.push(`COALESCE(${alias}.visibility, 'public') IN ('public', 'public_free')`); }
  if (cols.has("round2_audit_status")) { conds.push(`COALESCE(${alias}.round2_audit_status, 'PASS') IN ('PASS', 'PASS_AUTOFIXED')`); }
  if (cols.has("audit_count")) { if (cols.has("round2_audit_status")) { conds.push(
        `(${alias}.audit_count IS NULL OR ${alias}.audit_count >= 2 OR COALESCE(${alias}.round2_audit_status, '') IN ('PASS', 'PASS_AUTOFIXED'))`,); } else {
      conds.push(`(${alias}.audit_count IS NULL OR ${alias}.audit_count >= 2)`); } }
  if (cols.has("needs_teacher_review")) { conds.push(`COALESCE(${alias}.needs_teacher_review, 0) = 0`); }
  return conds.length > 0 ? conds.join(" AND ") : "1 = 1"; }
function buildPublicSolutionVideoWhereSqlV52(sqlite: RawSqliteV52, alias = "sv"): string { const cols = getTableColumnsSqlite(sqlite, "solution_videos");
  const conds: string[] = []; if (cols.has("visibility")) { conds.push(`COALESCE(${alias}.visibility, 'public') = 'public'`); }
  if (cols.has("owner_id")) { conds.push(`COALESCE(${alias}.owner_id, 0) = 0`); }
  if (cols.has("video_url") && cols.has("video_blob_key")) {
    conds.push(`(COALESCE(${alias}.video_url, '') != '' OR COALESCE(${alias}.video_blob_key, '') != '')`); } else if (cols.has("video_url")) {
    conds.push(`COALESCE(${alias}.video_url, '') != ''`); }
  return conds.length > 0 ? conds.join(" AND ") : "1 = 1"; }
export function resolveSignedPublicVideoUrlV52(sv: { id?: unknown; video_url?: unknown; video_blob_key?: unknown } | null | undefined,
  viewerTag = "guest:seo_v52",): string { if (!sv) return ""; const rawUrl = String(sv.video_url ?? "").trim();
  const rawBlob = String(sv.video_blob_key ?? "").trim(); const dm = rawUrl.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
    rawUrl.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i) || rawUrl.match(/^\/api\/media\/drive-mp4\/([A-Za-z0-9_-]{20,64})/i);
  if (dm?.[1]) { return signDriveMp4StreamUrlV51(`/api/media/drive-mp4/${dm[1]}`, { viewerTag }); }
  if (rawUrl.startsWith("/lesson-videos/") || rawUrl.startsWith("/media/")) { return rawUrl; }
  const vidId = Number(sv.id ?? 0); if (vidId > 0 && (rawBlob || rawUrl)) { try { return signSolutionVideoStreamUrl({ videoId: vidId, viewerTag }); } catch {
      if (rawBlob) { const cleanKey = rawBlob.replace(/^\/+/, "").replace(/^media\//, "");
        return `/media/${cleanKey.split("/").map((seg) => encodeURIComponent(seg)).join("/")}`; } } }
  return rawUrl; }
function parseOptionsJsonSafe(raw: unknown): string[] { if (Array.isArray(raw)) return raw.map((x) => scrubPedagogicalBansV52(String(x ?? "")));
  if (typeof raw !== "string" || !raw.trim()) return []; try { const parsed = safeParseJsonV605(raw); if (Array.isArray(parsed)) {
      return parsed.map((x) => scrubPedagogicalBansV52(String(x ?? ""))); } } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return []; }
function inferRecommendedCourseMetaV52(sqlite: RawSqliteV52, grade: string, lesson: string, tags: string, track: string,
): { targetKey: "tn" | "vact" | "hsca" | "sat" | "sgk"; courseId: number | null; courseTitle: string; tripwireCourseId: number | null } {
  const hay = `${grade} ${lesson} ${tags} ${track}`.toLowerCase(); let targetKey: "tn" | "vact" | "hsca" | "sat" | "sgk" = "tn";
  if (hay.includes("sat") || hay.includes("parabola") || hay.includes("bluebook")) targetKey = "sat";
  else if (hay.includes("h-sca") || hay.includes("hsca") || hay.includes("sư phạm")) targetKey = "hsca";
  else if (hay.includes("v-act") || hay.includes("vact") || hay.includes("đgnl") || hay.includes("số liệu")) targetKey = "vact";
  else if (hay.includes("10") || hay.includes("11")) targetKey = "sgk"; let courseId: number | null = null;
  let courseTitle = "Vé Học & Thi Thử Thực Chiến 7 Ngày (39.000đ)"; let tripwireCourseId: number | null = null; if (tableExistsSqlite(sqlite, "courses")) {
    try { const cCols = getTableColumnsSqlite(sqlite, "courses"); const whereOwner = cCols.has("owner_id") ? "AND COALESCE(owner_id, 0) = 0" : "";
      const rows = sqlite .prepare(`SELECT id, title FROM courses WHERE status = 'published' ${whereOwner} ORDER BY id ASC LIMIT 30`) .all();
      for (const r of rows) { const t = String(r.title ?? ""); const tl = t.toLowerCase();
        if (tl.includes("39") || tl.includes("7 ngày") || tl.includes("vé học")) { tripwireCourseId = Number(r.id); }
        if (targetKey === "sat" && tl.includes("sat")) { courseId = Number(r.id); courseTitle = t;
        } else if (targetKey === "hsca" && (tl.includes("h-sca") || tl.includes("sư phạm"))) { courseId = Number(r.id); courseTitle = t;
        } else if (targetKey === "vact" && (tl.includes("v-act") || tl.includes("đhqg"))) { courseId = Number(r.id); courseTitle = t;
        } else if (targetKey === "sgk" && hay.includes("11") && tl.includes("toán 11")) { courseId = Number(r.id); courseTitle = t;
        } else if (targetKey === "sgk" && hay.includes("10") && tl.includes("toán 10")) { courseId = Number(r.id); courseTitle = t;
        } else if (targetKey === "tn" && (tl.includes("tốt nghiệp") || tl.includes("thpt"))) { courseId = Number(r.id); courseTitle = t; } }
      if (!courseId && rows[0]) { courseId = Number(rows[0].id); courseTitle = String(rows[0].title ?? courseTitle); } } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  return { targetKey, courseId, courseTitle, tripwireCourseId }; }
export function countApprovedVideoQuestionsV52(sqlite: RawSqliteV52): number {
  if (!tableExistsSqlite(sqlite, "bank_questions") || !tableExistsSqlite(sqlite, "solution_videos")) { return 0; }
  try { const bqWhere = buildApprovedPublicWhereSqlV52(sqlite, "bq"); const svWhere = buildPublicSolutionVideoWhereSqlV52(sqlite, "sv"); const row = sqlite
      .prepare(`SELECT COUNT(DISTINCT bq.id) AS cnt
         FROM bank_questions bq
         INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
         WHERE ${bqWhere} AND ${svWhere}`,) .get(); return Math.max(0, Number(row?.cnt ?? 0)); } catch { return 0; } }
export function buildQuestionsSitemapIndexXmlV52(sqlite: RawSqliteV52, origin?: string, nowMs = Date.now(),): string { const base = normalizeOrigin(origin);
  const cacheKey = `index::${base}`; const cached = v52SitemapShardCache.get(cacheKey); if (cached && cached.expiresAt > nowMs) return cached.xml;
  const total = countApprovedVideoQuestionsV52(sqlite); const shardCount = Math.max(1, Math.ceil(total / QUESTIONS_PER_SITEMAP_SHARD));
  const todayIso = new Date(nowMs).toISOString().slice(0, 10); const items: string[] = []; for (let p = 1; p <= shardCount; p++) { items.push(
      `  <sitemap>\n    <loc>${escapeXml(`${base}/sitemap-questions-${p}.xml`)}</loc>\n    <lastmod>${todayIso}</lastmod>\n  </sitemap>`,); }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join("\n")}\n</sitemapindex>\n`;
  v52SitemapShardCache.set(cacheKey, { xml, expiresAt: nowMs + SITEMAP_V52_TTL_MS }); return xml; }
export function buildQuestionsSitemapShardXmlV52(sqlite: RawSqliteV52, page: number, origin?: string, nowMs = Date.now(),): string | null {
  if (!Number.isInteger(page) || page < 1 || page > 100) return null; const base = normalizeOrigin(origin); const cacheKey = `shard::${base}::${page}`;
  const cached = v52SitemapShardCache.get(cacheKey); if (cached && cached.expiresAt > nowMs) return cached.xml;
  if (!tableExistsSqlite(sqlite, "bank_questions") || !tableExistsSqlite(sqlite, "solution_videos")) { if (page > 1) return null;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n`;
  }
  const bqWhere = buildApprovedPublicWhereSqlV52(sqlite, "bq"); const svWhere = buildPublicSolutionVideoWhereSqlV52(sqlite, "sv");
  const offset = (page - 1) * QUESTIONS_PER_SITEMAP_SHARD; let rows: any[] = []; try { rows = sqlite .prepare(
        `SELECT bq.id, bq.grade, bq.lesson, bq.prompt_tex, MAX(sv.id) AS sv_id, MAX(sv.title) AS sv_title, MAX(sv.updated_at) AS sv_updated
         FROM bank_questions bq
         INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
         WHERE ${bqWhere} AND ${svWhere}
         GROUP BY bq.id
         ORDER BY bq.id ASC
         LIMIT ? OFFSET ?`,) .all(QUESTIONS_PER_SITEMAP_SHARD, offset); } catch { rows = []; }
  if (rows.length === 0 && page > 1) return null; const todayIso = new Date(nowMs).toISOString().slice(0, 10); const thumbUrl = `${base}/og-banner.svg`;
  const urlNodes = rows.map((r) => { const qid = Number(r.id);
    const slug = buildPublicQuestionSeoSlugV52(qid, String(r.lesson ?? ""), String(r.prompt_tex ?? "")); const loc = `${base}/cau-hoi/${slug}`; const lm =
      r.sv_updated && Number(r.sv_updated) > 1_000_000_000_000 ? new Date(Number(r.sv_updated)).toISOString().slice(0, 10)
        : todayIso; const plainTitle = stripTexToPlainVietnameseV52(String(r.sv_title || `${r.lesson || "Bài tập Toán"} — Câu #${qid}`), 110,);
    const plainDesc = stripTexToPlainVietnameseV52(String(r.prompt_tex ?? ""), 165); return ["  <url>", `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${escapeXml(lm)}</lastmod>`, "    <changefreq>monthly</changefreq>", "    <priority>0.7</priority>", "    <video:video>",
      `      <video:thumbnail_loc>${escapeXml(thumbUrl)}</video:thumbnail_loc>`, `      <video:title>${escapeXml(plainTitle)}</video:title>`,
      `      <video:description>${escapeXml(plainDesc || plainTitle)}</video:description>`, `      <video:player_loc>${escapeXml(loc)}</video:player_loc>`,
      "    </video:video>", "  </url>",].join("\n"); });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${urlNodes.join("\n")}\n</urlset>\n`;
  v52SitemapShardCache.set(cacheKey, { xml, expiresAt: nowMs + SITEMAP_V52_TTL_MS }); return xml; }
export interface PublicQuestionSeoPayloadV52 { found: boolean; questionId: number; canonicalSlug: string; canonicalPath: string; grade: string; lesson: string;
  questionType: string; level: number; sharedStemTex: string; promptTex: string; options: string[]; shortAnswerHint: string; explanationSummaryTex: string;
  video: { videoId: number; title: string; track: string; streamUrl: string; } | null; twinChallenge: { promptTex: string; options: string[];
    questionType: string; correctIndex: number; answerTex: string; explanationTex: string; } | null; recommendedCourse: {
    targetKey: "tn" | "vact" | "hsca" | "sat" | "sgk"; courseId: number | null; courseTitle: string; tripwireCourseId: number | null; };
  relatedQuestions: Array<{ questionId: number; slug: string; path: string; grade: string; lesson: string; plainPreview: string; hasVideo: boolean; }>; }
export function getPublicQuestionVideoDetailV52(sqlite: RawSqliteV52, rawSlug: string, viewerTag = "guest:seo_v52",): PublicQuestionSeoPayloadV52 | null {
  ensureV52GrowthSchema(sqlite); return memoizeByDbGenV60(sqlite, "v52SeoDetailV60", `${rawSlug}|${viewerTag}`, () =>
    getPublicQuestionVideoDetailUncachedV52(sqlite, rawSlug, viewerTag),); }
function getPublicQuestionVideoDetailUncachedV52(sqlite: RawSqliteV52, rawSlug: string, viewerTag = "guest:seo_v52",): PublicQuestionSeoPayloadV52 | null {
  ensureV52GrowthSchema(sqlite); const qid = parseQuestionIdFromSeoSlugV52(rawSlug); if (!qid || !tableExistsSqlite(sqlite, "bank_questions")) return null;
  const bqWhere = buildApprovedPublicWhereSqlV52(sqlite, "bq"); let row: any = null; try { row = sqlite
      .prepare(`SELECT bq.* FROM bank_questions bq WHERE bq.id = ? AND ${bqWhere} LIMIT 1`) .get(qid); } catch { row = null; }
  if (!row) return null; let svRow: any = null; if (tableExistsSqlite(sqlite, "solution_videos")) {
    const svWhere = buildPublicSolutionVideoWhereSqlV52(sqlite, "sv"); try { svRow = sqlite .prepare(`SELECT sv.* FROM solution_videos sv
           WHERE sv.bank_question_id = ? AND ${svWhere}
           ORDER BY sv.id DESC LIMIT 1`,) .get(qid); } catch { svRow = null; } }
  const promptTex = scrubPedagogicalBansV52(String(row.prompt_tex ?? "")); const sharedStemTex = scrubPedagogicalBansV52(String(row.shared_stem_tex ?? ""));
  const lesson = scrubPedagogicalBansV52(String(row.lesson ?? "Chuyên đề Toán THPT")); const grade = String(row.grade ?? "Lớp 12");
  const options = parseOptionsJsonSafe(row.options_json); const canonicalSlug = buildPublicQuestionSeoSlugV52(qid, lesson, promptTex);
  const canonicalPath = `/cau-hoi/${canonicalSlug}`; const streamUrl = svRow ? resolveSignedPublicVideoUrlV52(svRow, viewerTag) : ""; const video =
    svRow && streamUrl ? { videoId: Number(svRow.id), title: scrubPedagogicalBansV52(String(svRow.title || `Video giải chi tiết câu #${qid}`)),
          track: String(svRow.track ?? ""), streamUrl, }
      : null; let twinChallenge: PublicQuestionSeoPayloadV52["twinChallenge"] = null; try { const synth = synthesizeVerifiedMathTwinV51({ baseId: qid,
      promptTex, options, answerTex: String(row.answer_tex ?? ""), explanationTex: String(row.explanation_tex ?? ""),
      questionType: String(row.question_type ?? "multiple_choice"), variantSeed: 1, });
    if (synth && synth.promptTex && synth.promptTex.trim() !== promptTex.trim()) {
      const twinOpts = Array.isArray(synth.options) ? synth.options.map((o) => scrubPedagogicalBansV52(String(o))) : [];
      const ansRaw = String(synth.answerTex ?? "").trim().toUpperCase(); const idxMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
      const correctIndex = idxMap[ansRaw] ?? 0; twinChallenge = { promptTex: scrubPedagogicalBansV52(synth.promptTex), options: twinOpts,
        questionType: String(row.question_type ?? "multiple_choice"), correctIndex, answerTex: String(synth.answerTex ?? "A"),
        explanationTex: scrubPedagogicalBansV52(String(synth.explanationTex || "Áp dụng đúng phương pháp trong video bài giảng trên với bộ số mới."),), }; }
  } catch (_errV605) { recordHandledCatchV605(_errV605); }
  let relatedQuestions: PublicQuestionSeoPayloadV52["relatedQuestions"] = []; if (tableExistsSqlite(sqlite, "solution_videos")) { try {
      const svWhere = buildPublicSolutionVideoWhereSqlV52(sqlite, "sv"); const relRows = sqlite .prepare(`SELECT bq.id, bq.grade, bq.lesson, bq.prompt_tex
           FROM bank_questions bq
           INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
           WHERE bq.id != ? AND bq.lesson = ? AND ${bqWhere} AND ${svWhere}
           GROUP BY bq.id
           ORDER BY bq.id DESC
           LIMIT 4`,) .all(qid, row.lesson); relatedQuestions = relRows.map((rr: any) => { const rid = Number(rr.id);
        const rSlug = buildPublicQuestionSeoSlugV52(rid, String(rr.lesson ?? ""), String(rr.prompt_tex ?? "")); return { questionId: rid, slug: rSlug,
          path: `/cau-hoi/${rSlug}`, grade: String(rr.grade ?? grade), lesson: scrubPedagogicalBansV52(String(rr.lesson ?? lesson)),
          plainPreview: stripTexToPlainVietnameseV52(String(rr.prompt_tex ?? ""), 115), hasVideo: true, }; }); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  const explanationFull = scrubPedagogicalBansV52(String(row.explanation_tex ?? "")); const explanationSummaryTex =
    explanationFull.length > 420 ? `${explanationFull.slice(0, 415).trim()}…` : explanationFull; const recommendedCourse = inferRecommendedCourseMetaV52(
    sqlite, grade, lesson, String(row.tags ?? ""), video?.track ?? "",); return { found: true, questionId: qid, canonicalSlug, canonicalPath, grade, lesson,
    questionType: String(row.question_type ?? "multiple_choice"), level: Number(row.level ?? 2), sharedStemTex, promptTex, options,
    shortAnswerHint: row.question_type === "short_answer" ? "Nhập số nguyên hoặc số thập phân chuẩn cấu trúc mới." : "", explanationSummaryTex, video,
    twinChallenge, recommendedCourse, relatedQuestions, }; }
export function buildSsrPublicQuestionSeoMetaV52(sqlite: RawSqliteV52, rawSlug: string, origin?: string,): { title: string; description: string;
  canonicalUrl: string; imageUrl: string; jsonLd: Record<string, unknown>; ssrBodyHtml: string; } | null {
  const detail = getPublicQuestionVideoDetailV52(sqlite, rawSlug, "googlebot:ssr_v52"); if (!detail) return null; const base = normalizeOrigin(origin);
  const canonicalUrl = `${base}${detail.canonicalPath}`; const imageUrl = `${base}/og-banner.svg`; const plainStem = stripTexToPlainVietnameseV52(
    `${detail.sharedStemTex ? `${detail.sharedStemTex} ` : ""}${detail.promptTex}`, 155,); const titlePrefix = detail.video ? "[Video 1080p] " : "";
  const title = `${titlePrefix}${stripTexToPlainVietnameseV52(detail.promptTex, 68)} | ${detail.lesson} (${detail.grade}) — Học Gì Học Đi`;
  const description = `Lời giải chi tiết & Video thầy giảng từng bước 1080p chuẩn SGK Kết nối tri thức (${detail.grade} · ${detail.lesson}): ${plainStem}`;
  const graph: Array<Record<string, unknown>> = [{ "@type": "QAPage", mainEntity: { "@type": "Question",
        name: stripTexToPlainVietnameseV52(detail.promptTex, 140), text: plainStem, answerCount: 1, acceptedAnswer: { "@type": "Answer", text:
            stripTexToPlainVietnameseV52(detail.explanationSummaryTex, 260) || `Xem video bài giải chi tiết 1080p tại ${canonicalUrl}`, url: canonicalUrl, }, },
    }, { "@type": "LearningResource", name: `${detail.lesson} — Câu #${detail.questionId}`, educationalLevel: detail.grade,
      learningResourceType: "Math Exercise & Solution Video", inLanguage: "vi", url: canonicalUrl, },]; if (detail.video) { graph.unshift({
      "@type": "VideoObject", name: detail.video.title, description, thumbnailUrl: [imageUrl], uploadDate: "2026-12-01T00:00:00+07:00", embedUrl: canonicalUrl,
      contentUrl: `${base}${detail.video.streamUrl}`, inLanguage: "vi", }); }
  const optsHtml = detail.options.length > 0 ? `<ul>${detail.options
          .map((opt, idx) => `<li><strong>${["A", "B", "C", "D"][idx] ?? idx + 1}.</strong> ${escapeHtml(opt)}</li>`) .join("")}</ul>`
      : ""; const relHtml = detail.relatedQuestions.length > 0
      ? `<nav aria-label="Câu hỏi cùng chuyên đề có video"><h2>Bài tập cùng chuyên đề có Video giải chi tiết</h2><ul>${detail.relatedQuestions .map((rq) =>
              `<li><a href="${escapeHtml(rq.path)}">${escapeHtml(rq.lesson)}: ${escapeHtml(rq.plainPreview)}</a></li>`,) .join("")}</ul></nav>`
      : ""; const ssrBodyHtml = [`<main class="seo-question-ssr-v52" data-v52-ssr-question="${detail.questionId}">`, `  <article>`,
    `    <p><a href="/">Học Gì Học Đi</a> &rsaquo; <span>${escapeHtml(detail.grade)}</span> &rsaquo; <span>${escapeHtml(detail.lesson)}</span></p>`,
    `    <h1>${escapeHtml(stripTexToPlainVietnameseV52(detail.promptTex, 120))}</h1>`,
    detail.sharedStemTex ? `    <p>${escapeHtml(detail.sharedStemTex)}</p>` : "", `    <div class="question-stem">${escapeHtml(detail.promptTex)}</div>`,
    optsHtml ? `    ${optsHtml}` : "", detail.video ? `    <section><h2>Video bài giải chi tiết 1080p: ${escapeHtml(detail.video.title)}</h2></section>`
      : "", detail.explanationSummaryTex ? `    <section><h2>Hướng dẫn phương pháp</h2><p>${escapeHtml(detail.explanationSummaryTex)}</p></section>`
      : "", `    <p><a href="/?tripwire=1">Mở Vé Học &amp; Thi Thử Thực Chiến 7 Ngày (39.000đ — Trọn kho 20.000 Video 1080p)</a></p>`,
    relHtml ? `    ${relHtml}` : "", `  </article>`, `</main>`,] .filter(Boolean) .join("\n"); return { title, description, canonicalUrl, imageUrl, jsonLd: {
      "@context": "https://schema.org",
      "@graph": graph, }, ssrBodyHtml, }; }
export interface InstantVideoSearchHitV52 { questionId: number; slug: string; path: string; grade: string; lesson: string; questionType: string;
  promptTex: string; options: string[]; explanationSummaryTex: string; videoId: number; videoTitle: string; track: string; streamUrl: string;
  targetKey: "tn" | "vact" | "hsca" | "sat" | "sgk"; }
function extractSearchKeywordsV52(rawQuery: string): string[] { const cleaned = String(rawQuery ?? "") .replace(/\$/g, " ") .replace(/[{}()[\],.;:!?"]/g, " ")
    .trim(); if (!cleaned) return []; const stopWords = new Set(["cho", "ham", "so", "cua", "tren", "trong", "tim", "tinh", "biet", "voi", "khi", "nao", "sau",
    "day", "bang", "mot", "hai", "các", "của", "cho", "hàm", "trên", "trong", "tìm", "tính", "biết", "với", "nào", "sau", "đây", "bằng",]);
  const tokens = cleaned .split(/\s+/) .map((t) => t.trim()) .filter((t) => t.length >= 2 && !stopWords.has(t.toLowerCase()));
  return Array.from(new Set(tokens)).slice(0, 6); }
export function searchInstantQuestionVideosV52(sqlite: RawSqliteV52, input: { query?: string; grade?: string; limit?: number; viewerTag?: string },
): { ok: true; totalIndexedVideoQuestions: number; query: string; hits: InstantVideoSearchHitV52[] } { ensureV52GrowthSchema(sqlite); return memoizeByDbGenV60(
    sqlite, "v52InstantSearchV60", `${input.query ?? ""}|${input.grade ?? ""}|${input.limit ?? 4}|${input.viewerTag ?? ""}`, () => {
      const query = String(input.query ?? "").trim().slice(0, 320); const limit = Math.min(8, Math.max(1, Number(input.limit ?? 4)));
      const viewerTag = input.viewerTag || "guest:instant_v52";
      if (!tableExistsSqlite(sqlite, "bank_questions") || !tableExistsSqlite(sqlite, "solution_videos")) {
        return { ok: true as const, totalIndexedVideoQuestions: 0, query, hits: [] }; }
      const idx = v52InvertedSearchV60(sqlite, () => buildApprovedPublicWhereSqlV52(sqlite, "bq"), () => buildPublicSolutionVideoWhereSqlV52(sqlite, "sv"),);
      const tokens = extractSearchKeywordsV52(query).map((t) => t.toLowerCase());
      const wantGrade = input.grade && /^(10|11|12)$/.test(String(input.grade).trim()) ? String(input.grade).trim() : ""; const candidates = new Set<number>();
      if (tokens.length === 0) { for (let i = 0; i < idx.rows.length && candidates.size < limit * 6; i++) candidates.add(i); } else {
        for (const tok of tokens) { const direct = idx.tokenMap.get(tok); if (direct) for (const rIdx of direct) candidates.add(rIdx);
          for (const [w, bucket] of idx.tokenMap) { if (w !== tok && w.includes(tok)) for (const rIdx of bucket) candidates.add(rIdx); } }
        if (candidates.size === 0) { for (let i = 0; i < idx.rows.length; i++) candidates.add(i); } }
      const scored: Array<{ score: number; svId: number; row: any }> = []; for (const rIdx of candidates) { const item = idx.rows[rIdx]!;
        if (wantGrade && item.gradeNum !== wantGrade) continue; let sc = 0; if (tokens.length === 0) sc = item.svId; else { let matchedAny = false;
          for (const tok of tokens) { const pHit = item.promptLower.includes(tok); const lHit = item.lessonLower.includes(tok);
            const tHit = item.titleLower.includes(tok); const kHit = item.trackLower.includes(tok); if (pHit || lHit || tHit || kHit) matchedAny = true;
            sc += (pHit ? 4 : 0) + (lHit ? 3 : 0) + (tHit ? 2 : 0); }
          if (!matchedAny) continue; }
        scored.push({ score: sc, svId: item.svId, row: item.rawRow }); }
      if (scored.length === 0 && tokens.length > 0 && !wantGrade) { for (let i = 0; i < idx.rows.length && scored.length < limit * 3; i++) {
          scored.push({ score: idx.rows[i]!.svId, svId: idx.rows[i]!.svId, row: idx.rows[i]!.rawRow }); } }
      scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.svId - a.svId)); const seenQ = new Set<number>(); const chosenRows: any[] = [];
      for (const s of scored) { const qid = Number(s.row.id); if (seenQ.has(qid)) continue; seenQ.add(qid); chosenRows.push(s.row);
        if (chosenRows.length >= limit) break; }
      const hits: InstantVideoSearchHitV52[] = chosenRows.map((r) => { const qid = Number(r.id);
        const lesson = scrubPedagogicalBansV52(String(r.lesson ?? "Chuyên đề Toán")); const promptTex = scrubPedagogicalBansV52(String(r.prompt_tex ?? ""));
        const slug = buildPublicQuestionSeoSlugV52(qid, lesson, promptTex); const streamUrl = resolveSignedPublicVideoUrlV52(
          { id: r.sv_id, video_url: r.sv_video_url, video_blob_key: r.sv_video_blob_key }, viewerTag,); const rec = inferRecommendedCourseMetaV52(sqlite,
          String(r.grade ?? "Lớp 12"), lesson, String(r.tags ?? ""), String(r.sv_track ?? ""),);
        const expClean = scrubPedagogicalBansV52(String(r.explanation_tex ?? "")); return { questionId: qid, slug, path: `/cau-hoi/${slug}`,
          grade: String(r.grade ?? "Lớp 12"), lesson, questionType: String(r.question_type ?? "multiple_choice"), promptTex,
          options: parseOptionsJsonSafe(r.options_json), explanationSummaryTex: expClean.length > 260 ? `${expClean.slice(0, 255).trim()}…` : expClean,
          videoId: Number(r.sv_id ?? 0), videoTitle: scrubPedagogicalBansV52(String(r.sv_title || `Video chữa chi tiết câu #${qid}`)),
          track: String(r.sv_track ?? ""), streamUrl, targetKey: rec.targetKey, }; });
      return { ok: true as const, totalIndexedVideoQuestions: idx.totalIndexed, query, hits }; },); }
export function searchInstantQuestionVideosUncachedV52(sqlite: RawSqliteV52, input: { query?: string; grade?: string; limit?: number; viewerTag?: string },): {
  ok: true; totalIndexedVideoQuestions: number; query: string; hits: InstantVideoSearchHitV52[]; } { ensureV52GrowthSchema(sqlite);
  const query = String(input.query ?? "").trim().slice(0, 320); const limit = Math.min(8, Math.max(1, Number(input.limit ?? 4)));
  const viewerTag = input.viewerTag || "guest:instant_v52"; const totalIndexed = countApprovedVideoQuestionsV52(sqlite);
  if (!tableExistsSqlite(sqlite, "bank_questions") || !tableExistsSqlite(sqlite, "solution_videos")) {
    return { ok: true, totalIndexedVideoQuestions: totalIndexed, query, hits: [] }; }
  const bqWhere = buildApprovedPublicWhereSqlV52(sqlite, "bq"); const svWhere = buildPublicSolutionVideoWhereSqlV52(sqlite, "sv");
  const tokens = extractSearchKeywordsV52(query); const params: any[] = []; let tokenWhere = ""; let scoreExpr = "sv.id"; if (tokens.length > 0) {
    const orParts: string[] = []; const scoreParts: string[] = []; for (const tok of tokens) { const likePat = `%${tok}%`;
      orParts.push("(bq.prompt_tex LIKE ? OR bq.lesson LIKE ? OR sv.title LIKE ? OR sv.track LIKE ?)"); params.push(likePat, likePat, likePat, likePat);
      scoreParts.push(
        "(CASE WHEN bq.prompt_tex LIKE ? THEN 4 ELSE 0 END + CASE WHEN bq.lesson LIKE ? THEN 3 ELSE 0 END + CASE WHEN sv.title LIKE ? THEN 2 ELSE 0 END)",); }
    const scoreParams: any[] = []; for (const tok of tokens) { const lp = `%${tok}%`; scoreParams.push(lp, lp, lp); }
    tokenWhere = `AND (${orParts.join(" OR ")})`; scoreExpr = `(${scoreParts.join(" + ")})`; params.unshift(...scoreParams); }
  if (input.grade && /^(10|11|12)$/.test(String(input.grade).trim())) { const g = String(input.grade).trim();
    tokenWhere += " AND (bq.grade = ? OR bq.grade = ?)"; params.push(g, `Lớp ${g}`); }
  params.push(limit); let rows: any[] = []; try { rows = sqlite .prepare(`SELECT bq.id, bq.grade, bq.lesson, bq.question_type, bq.prompt_tex, bq.options_json,
                bq.explanation_tex, bq.tags,
                sv.id AS sv_id, sv.title AS sv_title, sv.track AS sv_track,
                sv.video_url AS sv_video_url, sv.video_blob_key AS sv_video_blob_key,
                ${scoreExpr} AS match_score
         FROM bank_questions bq
         INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
         WHERE ${bqWhere} AND ${svWhere} ${tokenWhere}
         GROUP BY bq.id
         ORDER BY match_score DESC, sv.id DESC
         LIMIT ?`,) .all(...params); } catch { rows = []; }
  if (rows.length === 0 && tokens.length > 0) { try { rows = sqlite .prepare(
          `SELECT bq.id, bq.grade, bq.lesson, bq.question_type, bq.prompt_tex, bq.options_json,
                  bq.explanation_tex, bq.tags,
                  sv.id AS sv_id, sv.title AS sv_title, sv.track AS sv_track,
                  sv.video_url AS sv_video_url, sv.video_blob_key AS sv_video_blob_key
           FROM bank_questions bq
           INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
           WHERE ${bqWhere} AND ${svWhere}
           GROUP BY bq.id
           ORDER BY sv.id DESC
           LIMIT ?`,) .all(limit); } catch { rows = []; } }
  const hits: InstantVideoSearchHitV52[] = rows.map((r) => { const qid = Number(r.id);
    const lesson = scrubPedagogicalBansV52(String(r.lesson ?? "Chuyên đề Toán")); const promptTex = scrubPedagogicalBansV52(String(r.prompt_tex ?? ""));
    const slug = buildPublicQuestionSeoSlugV52(qid, lesson, promptTex); const streamUrl = resolveSignedPublicVideoUrlV52(
      { id: r.sv_id, video_url: r.sv_video_url, video_blob_key: r.sv_video_blob_key }, viewerTag,); const rec = inferRecommendedCourseMetaV52(sqlite,
      String(r.grade ?? "Lớp 12"), lesson, String(r.tags ?? ""), String(r.sv_track ?? ""),);
    const expClean = scrubPedagogicalBansV52(String(r.explanation_tex ?? "")); return { questionId: qid, slug, path: `/cau-hoi/${slug}`,
      grade: String(r.grade ?? "Lớp 12"), lesson, questionType: String(r.question_type ?? "multiple_choice"), promptTex,
      options: parseOptionsJsonSafe(r.options_json), explanationSummaryTex: expClean.length > 260 ? `${expClean.slice(0, 255).trim()}…` : expClean,
      videoId: Number(r.sv_id ?? 0), videoTitle: scrubPedagogicalBansV52(String(r.sv_title || `Video chữa chi tiết câu #${qid}`)),
      track: String(r.sv_track ?? ""), streamUrl, targetKey: rec.targetKey, }; }); return { ok: true, totalIndexedVideoQuestions: totalIndexed, query, hits, };
}
interface StoredDuelQuestionV52 { slot: number; baseQuestionId: number; promptTex: string; options: string[]; correctLetter: "A" | "B" | "C" | "D";
  explanationTex: string; videoId: number | null; videoUrlRaw: string; videoBlobKeyRaw: string; seoPath: string; }
const FALLBACK_DUEL_QUESTIONS_V52: StoredDuelQuestionV52[] = [{ slot: 1, baseQuestionId: 900001,
    promptTex: "Tiệm cận ngang của đồ thị hàm số $y = \\frac{3x - 2}{x + 1}$ là đường thẳng:", options: ["$y = 3$", "$y = -2$", "$x = -1$", "$y = 1$"],
    correctLetter: "A", explanationTex: "Ta có $\\lim_{x \\to \\pm\\infty} \\frac{3x - 2}{x + 1} = 3$ nên tiệm cận ngang là $y = 3$.", videoId: null,
    videoUrlRaw: "", videoBlobKeyRaw: "", seoPath: "/", }, { slot: 2, baseQuestionId: 900002, promptTex: "Hàm số $y = x^3 - 3x + 2$ đạt cực đại tại điểm:",
    options: ["$x = 1$", "$x = -1$", "$x = 0$", "$x = 2$"], correctLetter: "B",
    explanationTex: "$y' = 3x^2 - 3 = 0 \\Leftrightarrow x = \\pm 1$. Đạo hàm đổi dấu từ $+$ sang $-$ qua $x = -1$ nên hàm đạt cực đại tại $x = -1$.",
    videoId: null, videoUrlRaw: "", videoBlobKeyRaw: "", seoPath: "/", }, { slot: 3, baseQuestionId: 900003,
    promptTex: "Nghiệm của phương trình $\\log_2(x - 1) = 3$ là:", options: ["$x = 7$", "$x = 8$", "$x = 9$", "$x = 10$"], correctLetter: "C",
    explanationTex: "Điều kiện $x > 1$. Phương trình tương đương $x - 1 = 2^3 = 8 \\Leftrightarrow x = 9$.", videoId: null, videoUrlRaw: "",
    videoBlobKeyRaw: "", seoPath: "/", },]; function normalizeAnswerLetterV52(rawAns: string, options: string[]): "A" | "B" | "C" | "D" {
  const clean = String(rawAns ?? "").trim(); const upper = clean.toUpperCase();
  if (upper === "A" || upper === "B" || upper === "C" || upper === "D") return upper; const m = /^([ABCD])[.):\s]/i.exec(clean);
  if (m?.[1]) return m[1].toUpperCase() as "A" | "B" | "C" | "D"; const idx = options.findIndex((o) => o.trim() === clean);
  if (idx >= 0 && idx < 4) return (["A", "B", "C", "D"] as const)[idx] ?? "A"; return "A"; }
function generateDuelCodeV52(sqlite: RawSqliteV52): string { const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  for (let attempt = 0; attempt < 8; attempt++) { const bytes = randomBytes(4); let suffix = ""; for (let i = 0; i < 4; i++) {
      suffix += alphabet[bytes[i]! % alphabet.length]; }
    const code = `TD${suffix}`; try { const exists = sqlite.prepare("SELECT code FROM classmate_duels_v52 WHERE code = ? LIMIT 1").get(code);
      if (!exists) return code; } catch { return code; } }
  return `TD${Date.now().toString(36).slice(-4).toUpperCase()}`; }
export function createClassmateDuelV52(sqlite: RawSqliteV52, input: { senderName?: string; seedQuestionId?: number; lessonHint?: string; gradeHint?: string;
    senderScore?: number; senderTimeSec?: number; origin?: string; },): { ok: true; code: string; duelPath: string; duelUrl: string; topicTitle: string;
  gradeLabel: string; senderName: string; senderScore: number; senderTotal: number; senderTimeSec: number; zaloShareText: string; } {
  ensureV52GrowthSchema(sqlite); const base = normalizeOrigin(input.origin); const senderName = String(input.senderName ?? "") .trim() .replace(/[<>]/g, "")
      .slice(0, 36) || "Bạn cùng lớp"; const senderScore = Math.min(3, Math.max(0, Math.round(Number(input.senderScore ?? 3))));
  const senderTimeSec = Math.min(600, Math.max(12, Math.round(Number(input.senderTimeSec ?? 48)))); let pickedRows: any[] = [];
  let topicTitle = scrubPedagogicalBansV52(String(input.lessonHint ?? "").trim()) || "Chuyên đề Toán Thực Chiến";
  let gradeLabel = String(input.gradeHint ?? "").trim() || "Lớp 12"; if (tableExistsSqlite(sqlite, "bank_questions")) {
    const bqWhere = buildApprovedPublicWhereSqlV52(sqlite, "bq"); const hasSv = tableExistsSqlite(sqlite, "solution_videos"); const svJoin = hasSv
      ? `LEFT JOIN solution_videos sv ON sv.bank_question_id = bq.id AND ${buildPublicSolutionVideoWhereSqlV52(sqlite, "sv")}`
      : ""; const svSelect = hasSv ? ", MAX(sv.id) AS sv_id, MAX(sv.video_url) AS sv_video_url, MAX(sv.video_blob_key) AS sv_video_blob_key"
      : ", NULL AS sv_id, '' AS sv_video_url, '' AS sv_video_blob_key"; try { if (input.seedQuestionId && Number(input.seedQuestionId) > 0) {
        const seedRow = sqlite .prepare(`SELECT bq.* ${svSelect}
             FROM bank_questions bq ${svJoin}
             WHERE bq.id = ? AND bq.question_type = 'multiple_choice' AND ${bqWhere}
             GROUP BY bq.id LIMIT 1`,) .get(Number(input.seedQuestionId)); if (seedRow) { pickedRows.push(seedRow);
          topicTitle = scrubPedagogicalBansV52(String(seedRow.lesson || topicTitle)); gradeLabel = String(seedRow.grade || gradeLabel); } }
      if (pickedRows.length < 3) { const excludeId = pickedRows[0]?.id ? Number(pickedRows[0].id) : -1;
        const lessonFilter = pickedRows[0]?.lesson ? String(pickedRows[0].lesson) : input.lessonHint ? String(input.lessonHint) : ""; if (lessonFilter) {
          const sameLesson = sqlite .prepare(`SELECT bq.* ${svSelect}
               FROM bank_questions bq ${svJoin}
               WHERE bq.id != ? AND bq.lesson = ? AND bq.question_type = 'multiple_choice' AND ${bqWhere}
               GROUP BY bq.id
               ORDER BY (CASE WHEN sv_id IS NOT NULL THEN 1 ELSE 0 END) DESC, bq.id DESC
               LIMIT ?`,) .all(excludeId, lessonFilter, 3 - pickedRows.length); pickedRows.push(...sameLesson); } }
      if (pickedRows.length < 3) { const usedIds = new Set(pickedRows.map((r) => Number(r.id))); const more = sqlite .prepare(`SELECT bq.* ${svSelect}
             FROM bank_questions bq ${svJoin}
             WHERE bq.question_type = 'multiple_choice' AND ${bqWhere}
             GROUP BY bq.id
             ORDER BY (CASE WHEN sv_id IS NOT NULL THEN 1 ELSE 0 END) DESC, bq.id DESC
             LIMIT 10`,) .all(); for (const m of more) { if (pickedRows.length >= 3) break; if (!usedIds.has(Number(m.id))) { pickedRows.push(m);
            usedIds.add(Number(m.id)); } } } } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  const storedQuestions: StoredDuelQuestionV52[] = pickedRows.length >= 3 ? pickedRows.slice(0, 3).map((r, idx) => { const qid = Number(r.id);
          const opts = parseOptionsJsonSafe(r.options_json).slice(0, 4); while (opts.length < 4) opts.push(`Phương án ${["A", "B", "C", "D"][opts.length]}`);
          const promptTex = scrubPedagogicalBansV52(String(r.prompt_tex ?? "")); const lesson = scrubPedagogicalBansV52(String(r.lesson ?? topicTitle));
          const slug = buildPublicQuestionSeoSlugV52(qid, lesson, promptTex); return { slot: idx + 1, baseQuestionId: qid, promptTex, options: opts,
            correctLetter: normalizeAnswerLetterV52(String(r.answer_tex ?? "A"), opts), explanationTex: scrubPedagogicalBansV52(
              String(r.explanation_tex || "Xem video bài giải từng bước để nắm vững quy tắc tránh bẫy."),), videoId: r.sv_id ? Number(r.sv_id) : null,
            videoUrlRaw: String(r.sv_video_url ?? ""), videoBlobKeyRaw: String(r.sv_video_blob_key ?? ""), seoPath: `/cau-hoi/${slug}`, }; })
      : FALLBACK_DUEL_QUESTIONS_V52; const rec = inferRecommendedCourseMetaV52(sqlite, gradeLabel, topicTitle, "", "");
  const code = generateDuelCodeV52(sqlite); try { sqlite .prepare(`INSERT INTO classmate_duels_v52 (
          code, sender_name, topic_title, grade_label, target_course_key,
          sender_score, sender_total, sender_time_sec, questions_json, plays_count, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, 3, ?, ?, 0, ?)`,) .run(code, senderName, topicTitle, gradeLabel, rec.targetKey, senderScore, senderTimeSec,
        JSON.stringify(storedQuestions), Date.now(),); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  const duelPath = `/thach-dau/${code}`; const duelUrl = `${base}${duelPath}`;
  const zaloShareText = `⚡ Thách đấu Toán 3 câu tốc độ (${topicTitle})! Mình vừa giải đúng ${senderScore}/3 câu trong ${senderTimeSec} giây trên Học Gì Học Đi. Cậu bấm vào làm thử không cần tải app xem có vượt mình không nhé: ${duelUrl}`;
  return { ok: true, code, duelPath, duelUrl, topicTitle, gradeLabel, senderName, senderScore, senderTotal: 3, senderTimeSec, zaloShareText, }; }
export function getClassmateDuelPublicV52(sqlite: RawSqliteV52, rawCode: string) { ensureV52GrowthSchema(sqlite);
  const code = String(rawCode ?? "").trim().toUpperCase(); if (!/^TD[A-Z0-9]{3,10}$/.test(code)) return null; try {
    const row = sqlite.prepare(`SELECT ${selectColsV605(sqlite, "classmate_duels_v52")} FROM classmate_duels_v52 WHERE code = ? LIMIT 1`).get(code); if (!row) return null;
    const stored = safeParseJsonV605(String(row.questions_json || "[]")) as StoredDuelQuestionV52[]; return { ok: true as const, code: String(row.code),
      senderName: String(row.sender_name), topicTitle: String(row.topic_title), gradeLabel: String(row.grade_label),
      targetCourseKey: String(row.target_course_key || "tn"), senderScore: Number(row.sender_score ?? 3), senderTotal: Number(row.sender_total ?? 3),
      senderTimeSec: Number(row.sender_time_sec ?? 48), playsCount: Number(row.plays_count ?? 0), questions: stored.map((q) => ({ slot: q.slot,
        baseQuestionId: q.baseQuestionId, promptTex: q.promptTex, options: q.options, hasVideo: Boolean(q.videoId || q.videoUrlRaw || q.videoBlobKeyRaw),
        seoPath: q.seoPath, })), }; } catch { return null; } }
export function submitClassmateDuelV52(sqlite: RawSqliteV52, rawCode: string,
  input: { answers?: Record<string, string>; elapsedSec?: number; playerName?: string; viewerTag?: string },) { ensureV52GrowthSchema(sqlite);
  const code = String(rawCode ?? "").trim().toUpperCase(); if (!/^TD[A-Z0-9]{3,10}$/.test(code)) return null; let row: any = null; try {
    row = sqlite.prepare(`SELECT ${selectColsV605(sqlite, "classmate_duels_v52")} FROM classmate_duels_v52 WHERE code = ? LIMIT 1`).get(code); } catch { row = null; }
  if (!row) return null; const stored = safeParseJsonV605(String(row.questions_json || "[]")) as StoredDuelQuestionV52[]; const answers = input.answers ?? {};
  const elapsedSec = Math.min(900, Math.max(3, Math.round(Number(input.elapsedSec ?? 45)))); const viewerTag = input.viewerTag || `guest:duel_${code}`;
  let score = 0; const graded = stored.map((q) => { const picked = String(answers[String(q.slot)] ?? "").trim().toUpperCase();
    const isCorrect = picked === q.correctLetter; if (isCorrect) score += 1; const streamUrl = resolveSignedPublicVideoUrlV52(
      { id: q.videoId, video_url: q.videoUrlRaw, video_blob_key: q.videoBlobKeyRaw }, viewerTag,); return { slot: q.slot, baseQuestionId: q.baseQuestionId,
      pickedLetter: picked || null, correctLetter: q.correctLetter, isCorrect, explanationTex: q.explanationTex, videoStreamUrl: streamUrl || null,
      seoPath: q.seoPath, }; }); try { sqlite.prepare("UPDATE classmate_duels_v52 SET plays_count = COALESCE(plays_count, 0) + 1 WHERE code = ?").run(code);
  } catch (_errV605) { recordHandledCatchV605(_errV605); }
  const senderScore = Number(row.sender_score ?? 3); const senderTimeSec = Number(row.sender_time_sec ?? 48);
  const senderName = String(row.sender_name || "Bạn cùng lớp"); const won = score > senderScore || (score === senderScore && elapsedSec < senderTimeSec);
  const tied = score === senderScore && elapsedSec === senderTimeSec; const verdictTitle = won
    ? `Xuất sắc! Em thắng ${senderName} (${score}/3 câu · ${elapsedSec}s so với ${senderScore}/3 câu · ${senderTimeSec}s)!`
    : tied ? `Ngang tài ngang sức với ${senderName} (${score}/3 câu · ${elapsedSec}s)!`
      : `Sát nút! Em đạt ${score}/3 câu (${elapsedSec}s) — ${senderName} đạt ${senderScore}/3 câu (${senderTimeSec}s).`; return { ok: true as const, code,
    score, total: stored.length, elapsedSec, verdictTitle, won, graded, duoOffer: { headline: "Gói Đôi Bạn Cùng Bàn (2 Gmail Độc Lập — Tiết Kiệm Tới 160.000đ)",
      detail:
        "Hai bạn đăng ký chung Gói Đôi Bạn Cùng Bàn trên Mặt tiền Học Gì Học Đi: mỗi bạn nhận 1 tài khoản Gmail riêng, cây tiến độ riêng và mở trọn bộ đề thực chiến + 20.000 Video giải chi tiết!",
      storefrontHref: "/#sr-shelf-exams", tripwireHref: "/?tripwire=1", }, }; }
export function buildSsrClassmateDuelSeoMetaV52(sqlite: RawSqliteV52, rawCode: string, origin?: string,): { title: string; description: string;
  canonicalUrl: string; imageUrl: string; jsonLd: Record<string, unknown>; ssrBodyHtml: string; } | null {
  const duel = getClassmateDuelPublicV52(sqlite, rawCode); if (!duel) return null; const base = normalizeOrigin(origin);
  const canonicalUrl = `${base}/thach-dau/${duel.code}`; const imageUrl = `${base}/og-banner.svg`;
  const title = `THÁCH ĐẤU TOÁN #${duel.code} — ${duel.senderName} vừa giải đúng ${duel.senderScore}/${duel.senderTotal} câu trong ${duel.senderTimeSec} giây!`;
  const description = `Chủ đề: ${duel.topicTitle} (${duel.gradeLabel}). Bấm vào làm thử 3 câu tốc độ không cần tải app — xem ngay Video thầy giải 1080p câu nào làm sai!`;
  return { title, description, canonicalUrl, imageUrl, jsonLd: { "@context": "https://schema.org",
      "@type": "Quiz", name: title, description, educationalLevel: duel.gradeLabel, inLanguage: "vi", url: canonicalUrl, },
    ssrBodyHtml: `<main class="seo-duel-ssr-v52" data-v52-duel="${escapeHtml(duel.code)}"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></main>`,
  }; }
