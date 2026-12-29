// Đợt 5 (Nhân K5): Chuẩn hóa dữ liệu SQLite an toàn (expand-only + bắt buộc tạo bảng backup_dot5_* trước mọi UPDATE)
// - backup_dot5_lessons_questions (+ backup_dot5_bank_lessons): Nối lại khóa lesson_id & tên bài học cho bộ câu hỏi Chuyên đề SGK bị trống/lệch chương
// - backup_dot5_exams (+ backup_dot5_exams_dedup): Gộp TP.HCM, sửa đề tên "Sai", đồng bộ badge khối từ exam_type/grade (chặn đề Toán 11 mang badge 12 & chặn HK/GK lọt kệ TN), khử đề trùng
// - backup_dot5_tikz_audit: Quét & hạ mọi câu có hình TikZ lỗi khỏi tập KT2·PASS về needs_review (audit_count = 1)
// Bảo toàn nguyên vẹn 21 SQLite triggers (19 trg_v103_* + 2 trg_v104_*), chỉ dùng CREATE INDEX IF NOT EXISTS.

import type { Database } from "bun:sqlite";
import { isGarbageExamTitleW4, normalizeCanonicalProvinceW4 } from "./w4DataHygiene";
import {
  CANONICAL_EXAM_TYPE_LABEL_BY_GROUP,
  inferLegacyExamGroupFromTitleForRemediation,
} from "../uxExperienceRound2Service";
import { validateQuestionTikz } from "../tikzValidator";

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

function normalizeMatchKey(raw: string): string {
  return stripDiacriticsLower(raw)
    .replace(/^(?:bai|chuyen de|cd|chuong)\s*\d+\s*[:.\-–—]?\s*/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hasTable(sqlite: Database, table: string): boolean {
  try {
    const r = sqlite
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
      .get(table) as { name?: string } | null;
    return Boolean(r?.name);
  } catch {
    return false;
  }
}

function hasColumn(sqlite: Database, table: string, col: string): boolean {
  if (!hasTable(sqlite, table)) return false;
  try {
    const cols = sqlite.query(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    return cols.some((c) => c.name === col);
  } catch {
    return false;
  }
}

/** Danh mục Chuyên đề học tập SGK Kết nối tri thức (Toán 10, 11, 12) chuẩn để suy chương & nối bài. */
export const KNTT_CHUYEN_DE_MAP: Record<string, Array<{ chapter: string; keywords: string[]; lessonNumbers?: number[] }>> = {
  "Lớp 10": [
    {
      chapter: "Chuyên đề 1: Hệ phương trình bậc nhất ba ẩn",
      keywords: ["he phuong trinh bac nhat ba an", "bac nhat ba an", "cd1", "chuyen de 1"],
    },
    {
      chapter: "Chuyên đề 2: Phương pháp quy nạp toán học. Nhị thức Newton",
      keywords: ["quy nap toan hoc", "nhi thuc newton", "cd2", "chuyen de 2"],
    },
    {
      chapter: "Chuyên đề 3: Ba đường conic và ứng dụng",
      keywords: ["ba duong conic", "elip", "hypebol", "parabol", "su thong nhat giua ba duong conic", "cd3", "chuyen de 3"],
    },
  ],
  "Lớp 11": [
    {
      chapter: "Chuyên đề 1: Phép biến hình trong mặt phẳng",
      keywords: ["phep bien hinh", "phep doi hinh", "phep tinh tien", "phep doi xung", "phep quay", "phep vi tu", "phep dong dang", "cd1", "chuyen de 1"],
    },
    {
      chapter: "Chuyên đề 2: Làm quen với một vài khái niệm của lí thuyết đồ thị",
      keywords: ["li thuyet do thi", "ly thuyet do thi", "duong di euler", "hamilton", "duong di ngan nhat", "cd2", "chuyen de 2"],
    },
    {
      chapter: "Chuyên đề 3: Một số yếu tố vẽ kĩ thuật",
      keywords: ["ve ki thuat", "ve ky thuat", "hinh chieu vuong goc", "hinh chieu truc do", "ban ve ki thuat", "cd3", "chuyen de 3"],
    },
  ],
  "Lớp 12": [
    {
      chapter: "Chuyên đề 1: Biến ngẫu nhiên rời rạc. Các số đặc trưng của biến ngẫu nhiên rời rạc",
      keywords: ["bien ngau nhien roi rac", "phan bo bernoulli", "phan bo nhi thuc", "bernoulli", "cd1", "chuyen de 1"],
    },
    {
      chapter: "Chuyên đề 2: Ứng dụng toán học để giải quyết một số bài toán tối ưu",
      keywords: ["quy hoach tuyen tinh", "bai toan toi uu", "giai quyet mot so bai toan toi uu", "cd2", "chuyen de 2"],
    },
    {
      chapter: "Chuyên đề 3: Ứng dụng toán học trong một số vấn đề liên quan đến tài chính",
      keywords: ["tien te", "lai suat", "tin dung", "vay no", "dau tu tai chinh", "ke hoach tai chinh", "tai chinh", "cd3", "chuyen de 3"],
    },
  ],
};

/** Suy tên Chuyên đề chuẩn từ khối + tên bài / thẻ khi cột chapter bị trống hoặc lệch. */
export function inferChuyenDeChapterKntt(gradeRaw: string, titleOrHint: string): string {
  const gradeNorm = normalizeCanonicalGradeLabel(gradeRaw);
  const defs = KNTT_CHUYEN_DE_MAP[gradeNorm];
  if (!defs) return "";
  const folded = stripDiacriticsLower(titleOrHint);
  if (!folded) return "";
  for (const def of defs) {
    if (def.keywords.some((kw) => folded.includes(kw))) {
      return def.chapter;
    }
  }
  return "";
}

export function normalizeCanonicalGradeLabel(raw: string): string {
  const s = String(raw ?? "").trim();
  const m = s.match(/^(?:lớp|lop|toán|toan|khối|khoi|g)?\s*(10|11|12)$/i);
  if (m?.[1]) return `Lớp ${m[1]}`;
  return s;
}

export interface RelinkChuyenDeReportDot5 {
  backupTable: "backup_dot5_lessons_questions";
  backupRowCount: number;
  updatedLessonChapters: number;
  relinkedTotal: number;
  relinkedChuyenDeCount: number;
  relinkedQuestionIds: number[];
  relinkedChuyenDeIds: number[];
}

/**
 * K5-3: Sao lưu `backup_dot5_lessons_questions` (và `backup_dot5_bank_lessons`),
 * thêm cột expand-only `bank_questions.lesson_id` + chỉ mục `CREATE INDEX IF NOT EXISTS`,
 * chuẩn hóa chương cho các bài Chuyên đề SGK và nối lại đúng `lesson_id` + `lesson` cho câu hỏi Chuyên đề.
 */
export function relinkChuyenDeQuestionsDot5Db(sqlite: Database): RelinkChuyenDeReportDot5 {
  if (!hasTable(sqlite, "bank_questions") || !hasTable(sqlite, "bank_lessons")) {
    return {
      backupTable: "backup_dot5_lessons_questions",
      backupRowCount: 0,
      updatedLessonChapters: 0,
      relinkedTotal: 0,
      relinkedChuyenDeCount: 0,
      relinkedQuestionIds: [],
      relinkedChuyenDeIds: [],
    };
  }

  // 1) Expand-only: thêm cột lesson_id + chỉ mục nếu chưa có
  if (!hasColumn(sqlite, "bank_questions", "lesson_id")) {
    sqlite.exec(`ALTER TABLE bank_questions ADD COLUMN lesson_id INTEGER`);
  }
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_bank_questions_lesson_id ON bank_questions(lesson_id)`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_bank_questions_grade_lesson ON bank_questions(grade, lesson)`);

  // 2) BẮT BUỘC sao lưu trước mọi UPDATE
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_dot5_lessons_questions AS
    SELECT id AS question_id, owner_id, grade, lesson, lesson_id AS old_lesson_id, tags
      FROM bank_questions;
  `);
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_dot5_bank_lessons AS
    SELECT id AS lesson_id, owner_id, grade, chapter, title
      FROM bank_lessons;
  `);

  const backupRowCount = Number(
    (sqlite.query(`SELECT COUNT(*) AS c FROM backup_dot5_lessons_questions`).get() as { c?: number } | null)?.c ?? 0,
  );

  // 3) Chuẩn hóa tên chương cho các bài Chuyên đề SGK trong bank_lessons bị trống hoặc lệch tên
  const lessons = sqlite
    .query(`SELECT id, owner_id, grade, chapter, title FROM bank_lessons ORDER BY id ASC`)
    .all() as Array<{ id: number; owner_id: number; grade: string; chapter: string; title: string }>;

  let updatedLessonChapters = 0;
  for (const l of lessons) {
    const canonGrade = normalizeCanonicalGradeLabel(l.grade);
    const inferredCd = inferChuyenDeChapterKntt(canonGrade, `${l.chapter} ${l.title}`);
    const curChapFold = stripDiacriticsLower(l.chapter);
    const isCurrentlyWrongOrBlank =
      !l.chapter.trim() ||
      (Boolean(inferredCd) && !curChapFold.startsWith("chuyen de") && (curChapFold.startsWith("chuong") || curChapFold.includes("chuyen de") || curChapFold.includes("cd")));

    if (inferredCd && isCurrentlyWrongOrBlank && inferredCd !== l.chapter) {
      sqlite.query(`UPDATE bank_lessons SET chapter = ? WHERE id = ?`).run(inferredCd, l.id);
      l.chapter = inferredCd;
      updatedLessonChapters += 1;
    }
  }

  // Xây bảng tra nhanh theo (owner_id, grade, title) và chuẩn hóa
  const exactMap = new Map<string, (typeof lessons)[number]>();
  const normMap = new Map<string, (typeof lessons)[number]>();
  const byGrade = new Map<string, Array<(typeof lessons)[number]>>();

  for (const l of lessons) {
    const gNorm = normalizeCanonicalGradeLabel(l.grade);
    const exactKey = `${l.owner_id}|${l.grade}|${l.title}`;
    if (!exactMap.has(exactKey)) exactMap.set(exactKey, l);
    const exactKey0 = `0|${gNorm}|${l.title}`;
    if (l.owner_id === 0 && !exactMap.has(exactKey0)) exactMap.set(exactKey0, l);

    const nTitle = normalizeMatchKey(l.title);
    const fullFold = stripDiacriticsLower(l.title);
    for (const k of [
      `${l.owner_id}|${gNorm}|${fullFold}`,
      `${l.owner_id}|${gNorm}|${nTitle}`,
      `0|${gNorm}|${fullFold}`,
      `0|${gNorm}|${nTitle}`,
    ]) {
      if (nTitle && !normMap.has(k)) normMap.set(k, l);
    }

    const bucket = byGrade.get(gNorm) ?? [];
    bucket.push(l);
    byGrade.set(gNorm, bucket);
  }

  const hasExtCode = hasColumn(sqlite, "bank_questions", "external_code");
  const questions = sqlite
    .query(
      `SELECT id, owner_id, grade, lesson, lesson_id, COALESCE(tags, '') AS tags${hasExtCode ? ", COALESCE(external_code, '') AS external_code" : ""}
         FROM bank_questions`,
    )
    .all() as Array<{
      id: number;
      owner_id: number;
      grade: string;
      lesson: string;
      lesson_id: number | null;
      tags: string;
      external_code?: string;
    }>;

  const relinkedQuestionIds: number[] = [];
  const relinkedChuyenDeIds: number[] = [];

  for (const q of questions) {
    const gNorm = normalizeCanonicalGradeLabel(q.grade);
    const qLessonTrim = String(q.lesson ?? "").trim();
    const hintText = `${qLessonTrim} ${q.tags} ${q.external_code ?? ""}`;
    const isChuyenDeQuestion = /chuyen de|chuyên đề|\bcd[123]\b|\bcđ[123]\b/i.test(hintText) || Boolean(inferChuyenDeChapterKntt(gNorm, hintText));

    // Tìm bài học khớp theo thứ tự ưu tiên:
    // (1) Khớp chính xác (owner, grade, title)
    let matched =
      exactMap.get(`${q.owner_id}|${q.grade}|${qLessonTrim}`) ??
      exactMap.get(`0|${gNorm}|${qLessonTrim}`);

    // (2) Khớp chuẩn hóa (bỏ dấu / dấu câu / tiền tố "Bài N:" vs "Bài N." / "CĐ1 - ...")
    if (!matched && qLessonTrim) {
      const f = stripDiacriticsLower(qLessonTrim);
      const nk = normalizeMatchKey(qLessonTrim);
      matched =
        normMap.get(`${q.owner_id}|${gNorm}|${f}`) ??
        normMap.get(`0|${gNorm}|${f}`) ??
        (nk ? normMap.get(`${q.owner_id}|${gNorm}|${nk}`) ?? normMap.get(`0|${gNorm}|${nk}`) : undefined);
    }

    // (3) Khớp chuyên đề SGK theo từ khóa / tên chuyên đề hoặc số bài trong cùng khối
    if (!matched) {
      const candidates = (byGrade.get(gNorm) ?? []).filter(
        (l) => l.owner_id === q.owner_id || l.owner_id === 0,
      );
      const nk = normalizeMatchKey(qLessonTrim);
      const inferredCd = inferChuyenDeChapterKntt(gNorm, hintText);

      // Ưu tiên khớp bài thuộc đúng Chuyên đề suy ra
      if (inferredCd) {
        const cdLessons = candidates.filter(
          (l) => stripDiacriticsLower(l.chapter) === stripDiacriticsLower(inferredCd) || inferChuyenDeChapterKntt(gNorm, `${l.chapter} ${l.title}`) === inferredCd,
        );
        if (cdLessons.length > 0) {
          // So độ trùng từ giữa q.lesson và l.title
          let best: (typeof lessons)[number] | undefined;
          let bestScore = 0;
          const qTokens = new Set((nk || stripDiacriticsLower(hintText)).split(/\s+/).filter((t) => t.length >= 2));
          for (const cand of cdLessons) {
            const cTokens = normalizeMatchKey(cand.title).split(/\s+/).filter((t) => t.length >= 2);
            const overlap = cTokens.filter((t) => qTokens.has(t)).length;
            const score = cTokens.length > 0 ? overlap / cTokens.length : 0;
            if (score > bestScore) {
              bestScore = score;
              best = cand;
            }
          }
          matched = bestScore >= 0.4 ? best : cdLessons[0];
        }
      }

      // Khớp substring an toàn trong cùng khối nếu chưa có
      if (!matched && nk.length >= 6) {
        matched = candidates.find((cand) => {
          const ck = normalizeMatchKey(cand.title);
          return ck.length >= 6 && (ck.includes(nk) || nk.includes(ck));
        });
      }
    }

    if (!matched) continue;

    const needsUpdate =
      Number(q.lesson_id ?? 0) !== matched.id ||
      q.lesson !== matched.title ||
      q.grade !== matched.grade;

    if (needsUpdate) {
      sqlite
        .query(`UPDATE bank_questions SET lesson_id = ?, grade = ?, lesson = ? WHERE id = ?`)
        .run(matched.id, matched.grade, matched.title, q.id);
      relinkedQuestionIds.push(q.id);
      const matchedIsCd =
        isChuyenDeQuestion ||
        stripDiacriticsLower(matched.chapter).startsWith("chuyen de");
      if (matchedIsCd) {
        relinkedChuyenDeIds.push(q.id);
      }
    }
  }

  return {
    backupTable: "backup_dot5_lessons_questions",
    backupRowCount,
    updatedLessonChapters,
    relinkedTotal: relinkedQuestionIds.length,
    relinkedChuyenDeCount: relinkedChuyenDeIds.length,
    relinkedQuestionIds,
    relinkedChuyenDeIds,
  };
}

export interface NormalizeExamsReportDot5 {
  backupTable: "backup_dot5_exams";
  backupRowCount: number;
  normalizedProvincesCount: number;
  normalizedProvinceExamIds: number[];
  renamedGarbageTitleCount: number;
  renamedExamDetails: Array<{ id: number; oldTitle: string; newTitle: string }>;
  syncedGradeOrTypeCount: number;
  syncedGradeOrTypeDetails: Array<{
    id: number;
    title: string;
    oldGrade: string;
    newGrade: string;
    oldExamType: string;
    newExamType: string;
  }>;
  unlinkedSemesterFromTnShelfCount: number;
  deduplicatedCount: number;
  dedupGroups: Array<{
    canonicalExamId: number;
    mergedDuplicateIds: number[];
    dedupKey: string;
    titles: string[];
  }>;
}

function inferTitleForGarbageExamDot5(
  sqlite: Database,
  row: {
    id: number;
    exam_type: string;
    inferred_grade: string;
    school: string;
    province: string;
    school_year: string;
  },
): string {
  let sampleLessons: string[] = [];
  let samplePrompts: string[] = [];
  if (hasTable(sqlite, "library_exam_questions")) {
    const hasPrompt = hasColumn(sqlite, "library_exam_questions", "prompt_tex");
    const hasBankQId = hasColumn(sqlite, "library_exam_questions", "bank_question_id");
    if (hasPrompt) {
      const qs = sqlite
        .query(`SELECT prompt_tex FROM library_exam_questions WHERE exam_id = ? LIMIT 8`)
        .all(row.id) as Array<{ prompt_tex?: string }>;
      samplePrompts = qs.map((x) => String(x.prompt_tex ?? "")).filter(Boolean);
    }
    if (hasBankQId && hasTable(sqlite, "bank_questions")) {
      const ls = sqlite
        .query(
          `SELECT DISTINCT b.grade, b.lesson
             FROM library_exam_questions lq
             INNER JOIN bank_questions b ON b.id = lq.bank_question_id
            WHERE lq.exam_id = ?
            LIMIT 5`,
        )
        .all(row.id) as Array<{ grade?: string; lesson?: string }>;
      sampleLessons = ls.map((x) => String(x.lesson ?? "")).filter(Boolean);
      if (!row.inferred_grade && ls[0]?.grade) {
        const gm = ls[0].grade.match(/\b(10|11|12)\b/);
        if (gm?.[1]) row.inferred_grade = gm[1];
      }
    }
  }

  const rawType = String(row.exam_type ?? "").trim();
  const typeLabel = rawType && !isGarbageExamTitleW4(rawType) ? rawType : "Đề kiểm tra";
  let gradeNum = String(row.inferred_grade ?? "").match(/\b(10|11|12)\b/)?.[1] ?? "";
  if (!gradeNum) {
    const joined = [...sampleLessons, ...samplePrompts].join(" ");
    if (/(?:tích phân|nguyên hàm|ox\s*yz|khảo sát hàm số|cực trị|tiệm cận|xác suất có điều kiện)/i.test(joined)) {
      gradeNum = "12";
    } else if (/(?:lượng giác|dãy số|cấp số|giới hạn|đạo hàm|quan hệ vuông góc|lôgarit|logarit)/i.test(joined)) {
      gradeNum = "11";
    } else if (/(?:mệnh đề|tập hợp|vectơ|bất phương trình|tam thức bậc hai|tổ hợp)/i.test(joined)) {
      gradeNum = "10";
    }
  }
  const gradeLabel = gradeNum ? `Toán ${gradeNum}` : "Toán THPT";
  const topLesson = sampleLessons.find((l) => l.trim().length >= 3)?.trim() ?? "";
  const school = String(row.school ?? "").trim();
  const province = normalizeCanonicalProvinceW4(row.province);
  const year = String(row.school_year ?? "").trim();

  const main = topLesson
    ? `${typeLabel} ${gradeLabel} — ${topLesson.slice(0, 60)}`
    : `${typeLabel} ${gradeLabel} (Mã #${row.id})`;
  const origin = [school || province, year].filter(Boolean).join(" · ");
  return origin ? `${main} (${origin})` : main;
}

function extractWaveToken(title: string): string {
  const folded = stripDiacriticsLower(title);
  const wave = folded.match(/\b(?:dot|lan|de so|ma de|de)\s*(\d{1,3})\b/);
  return wave ? `${wave[0].replace(/\s+/g, "_")}` : "";
}

/**
 * K5-3: Sao lưu `backup_dot5_exams`, rồi chuẩn hóa toàn bộ Thư viện đề:
 * 1) Gộp tỉnh/thành TP.HCM về "Thành phố Hồ Chí Minh"
 * 2) Đặt lại tiêu đề đúng cho các đề mang tên rác "Sai"
 * 3) Đồng bộ badge khối từ nguồn duy nhất (sửa đề Toán 11 mang badge 12; chặn HK/GK lọt kệ Thi thử TN)
 * 4) Khử đề trùng (cùng trường + năm + đợt + khối) và xuất báo cáo danh sách ID đã gộp.
 */
export function normalizeDot5ExamsDb(sqlite: Database): NormalizeExamsReportDot5 {
  const empty: NormalizeExamsReportDot5 = {
    backupTable: "backup_dot5_exams",
    backupRowCount: 0,
    normalizedProvincesCount: 0,
    normalizedProvinceExamIds: [],
    renamedGarbageTitleCount: 0,
    renamedExamDetails: [],
    syncedGradeOrTypeCount: 0,
    syncedGradeOrTypeDetails: [],
    unlinkedSemesterFromTnShelfCount: 0,
    deduplicatedCount: 0,
    dedupGroups: [],
  };
  if (!hasTable(sqlite, "library_exams")) return empty;

  const now = Date.now();
  // 1) BẮT BUỘC sao lưu trước mọi UPDATE
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_dot5_exams AS
    SELECT * FROM library_exams;
  `);
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_dot5_exams_dedup (
      canonical_exam_id INTEGER NOT NULL,
      duplicate_exam_id INTEGER PRIMARY KEY,
      dedup_key TEXT NOT NULL,
      old_title TEXT NOT NULL,
      old_status TEXT NOT NULL,
      old_visibility TEXT NOT NULL,
      merged_at_ms INTEGER NOT NULL
    );
  `);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_library_exams_province ON library_exams(province)`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_library_exams_grade_type ON library_exams(exam_type, school_year)`);

  const backupRowCount = Number(
    (sqlite.query(`SELECT COUNT(*) AS c FROM backup_dot5_exams`).get() as { c?: number } | null)?.c ?? 0,
  );

  const hasInferredGrade = hasColumn(sqlite, "library_exams", "inferred_grade");
  const hasInferredTerm = hasColumn(sqlite, "library_exams", "inferred_term");
  const hasOwnerId = hasColumn(sqlite, "library_exams", "owner_id");
  const hasVisibility = hasColumn(sqlite, "library_exams", "visibility");
  const hasStatus = hasColumn(sqlite, "library_exams", "status");
  const hasSchool = hasColumn(sqlite, "library_exams", "school");
  const hasProvince = hasColumn(sqlite, "library_exams", "province");
  const hasSchoolYear = hasColumn(sqlite, "library_exams", "school_year");

  // 2) Chuẩn hóa tỉnh/thành trên bảng phụ (students, teachers, school_exam_schedules) nếu có
  for (const auxTbl of ["students", "teachers", "school_exam_schedules"]) {
    if (!hasColumn(sqlite, auxTbl, "province") || !hasColumn(sqlite, auxTbl, "id")) continue;
    const auxRows = sqlite
      .query(`SELECT id, province FROM ${auxTbl} WHERE COALESCE(TRIM(province), '') != ''`)
      .all() as Array<{ id: number; province: string }>;
    for (const ar of auxRows) {
      const canon = normalizeCanonicalProvinceW4(ar.province);
      if (canon && canon !== ar.province) {
        sqlite.query(`UPDATE ${auxTbl} SET province = ? WHERE id = ?`).run(canon, ar.id);
      }
    }
  }

  const rows = sqlite
    .query(
      `SELECT id,
              ${hasOwnerId ? "COALESCE(owner_id, 0)" : "0"} AS owner_id,
              COALESCE(title, '') AS title,
              COALESCE(exam_type, '') AS exam_type,
              ${hasSchool ? "COALESCE(school, '')" : "''"} AS school,
              ${hasProvince ? "COALESCE(province, '')" : "''"} AS province,
              ${hasSchoolYear ? "COALESCE(school_year, '')" : "''"} AS school_year,
              ${hasStatus ? "COALESCE(status, 'published')" : "'published'"} AS status,
              ${hasVisibility ? "COALESCE(visibility, 'public')" : "'public'"} AS visibility,
              ${hasInferredGrade ? "COALESCE(inferred_grade, '')" : "''"} AS inferred_grade,
              ${hasInferredTerm ? "COALESCE(inferred_term, '')" : "''"} AS inferred_term
         FROM library_exams
        ORDER BY id ASC`,
    )
    .all() as Array<{
      id: number;
      owner_id: number;
      title: string;
      exam_type: string;
      school: string;
      province: string;
      school_year: string;
      status: string;
      visibility: string;
      inferred_grade: string;
      inferred_term: string;
    }>;

  const normalizedProvinceExamIds: number[] = [];
  const renamedExamDetails: NormalizeExamsReportDot5["renamedExamDetails"] = [];
  const syncedGradeOrTypeDetails: NormalizeExamsReportDot5["syncedGradeOrTypeDetails"] = [];

  for (const r of rows) {
    // 2a) Gộp TP.HCM -> "Thành phố Hồ Chí Minh"
    if (hasProvince && r.province.trim()) {
      const canonProv = normalizeCanonicalProvinceW4(r.province);
      if (canonProv && canonProv !== r.province) {
        sqlite.query(`UPDATE library_exams SET province = ? WHERE id = ?`).run(canonProv, r.id);
        r.province = canonProv;
        normalizedProvinceExamIds.push(r.id);
      }
    }

    // 2b) Đặt lại tiêu đề đúng cho các đề mang tên rác ("Sai", v.v.)
    if (isGarbageExamTitleW4(r.title)) {
      const cleanTitle = inferTitleForGarbageExamDot5(sqlite, r);
      sqlite.query(`UPDATE library_exams SET title = ? WHERE id = ?`).run(cleanTitle, r.id);
      renamedExamDetails.push({ id: r.id, oldTitle: r.title, newTitle: cleanTitle });
      r.title = cleanTitle;
    }

    // 2c) Đồng bộ badge khối & loại kỳ thi từ nguồn duy nhất (chặn Toán 11 mang badge 12; chặn HK/GK lọt kệ TN)
    const oldGrade = r.inferred_grade.trim();
    const oldExamType = r.exam_type.trim();
    const titleFold = stripDiacriticsLower(r.title);
    const typeFold = stripDiacriticsLower(oldExamType);

    const explicit10InTitle = /\b(?:toan|lop|khoi)\s*10\b/.test(titleFold);
    const explicit11InTitle = /\b(?:toan|lop|khoi)\s*11\b/.test(titleFold);
    const explicit12InTitle = /\b(?:toan|lop|khoi)\s*12\b/.test(titleFold);

    const group = inferLegacyExamGroupFromTitleForRemediation(r.title, oldExamType, r.inferred_term);
    let nextExamType = oldExamType;
    let nextTerm = r.inferred_term.trim();

    if (group === "GK1" || group === "HK1" || group === "GK2" || group === "HK2") {
      nextTerm = group;
      // Nếu đề là HK/GK nhưng đang mang nhãn Thi thử tốt nghiệp / THPT / rỗng -> chuẩn hóa về nhãn học kỳ đúng
      if (
        !oldExamType ||
        typeFold.includes("tot nghiep") ||
        typeFold.includes("thpt") ||
        typeFold.includes("thi thu")
      ) {
        nextExamType = CANONICAL_EXAM_TYPE_LABEL_BY_GROUP[group];
      }
    } else if ((explicit10InTitle || explicit11InTitle) && !explicit12InTitle) {
      // Đề Toán 10/11 không được nằm trong loại kỳ thi Thi thử TN THPT
      if (typeFold.includes("tot nghiep") || typeFold.includes("thpt")) {
        nextExamType = "Đề kiểm tra";
      }
    }

    let nextGrade = oldGrade;
    if (explicit11InTitle && !explicit12InTitle && !explicit10InTitle) {
      nextGrade = "11";
    } else if (explicit10InTitle && !explicit12InTitle && !explicit11InTitle) {
      nextGrade = "10";
    } else if (explicit12InTitle && !explicit11InTitle && !explicit10InTitle) {
      nextGrade = "12";
    } else if (!nextGrade) {
      const mType = oldExamType.match(/\b(?:toán|toan|lớp|lop|khối|khoi)\s*(10|11|12)\b/i);
      if (mType?.[1]) nextGrade = mType[1];
      else if (group === "THPT" || group === "VACT" || group === "HSCA") nextGrade = "12";
    }

    const gradeChanged = hasInferredGrade && nextGrade !== oldGrade && nextGrade !== "";
    const typeChanged = nextExamType !== oldExamType;
    const termChanged = hasInferredTerm && nextTerm !== r.inferred_term.trim() && nextTerm !== "";

    if (gradeChanged || typeChanged || termChanged) {
      const sets: string[] = [];
      const params: Array<string | number | null> = [];
      if (typeChanged) {
        sets.push("exam_type = ?");
        params.push(nextExamType);
      }
      if (gradeChanged) {
        sets.push("inferred_grade = ?");
        params.push(nextGrade);
      }
      if (termChanged) {
        sets.push("inferred_term = ?");
        params.push(nextTerm);
      }
      params.push(r.id);
      sqlite.query(`UPDATE library_exams SET ${sets.join(", ")} WHERE id = ?`).run(...params);
      syncedGradeOrTypeDetails.push({
        id: r.id,
        title: r.title,
        oldGrade,
        newGrade: nextGrade,
        oldExamType,
        newExamType: nextExamType,
      });
      r.inferred_grade = nextGrade;
      r.exam_type = nextExamType;
      r.inferred_term = nextTerm;
    }
  }

  // 3) Gỡ đề HK/GK hoặc đề Toán 10/11 bị lọt vào kệ Thi thử TN (`courses.target_segment = 'tn_7plus'`)
  let unlinkedSemesterFromTnShelfCount = 0;
  if (hasTable(sqlite, "courses") && hasTable(sqlite, "course_exam_items") && hasColumn(sqlite, "courses", "target_segment")) {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS backup_dot5_unlinked_tn_items AS
      SELECT * FROM course_exam_items WHERE 1 = 0;
    `);
    const tnItems = sqlite
      .query(
        `SELECT cei.id, cei.title_override, COALESCE(le.title, '') AS lib_title, COALESCE(le.exam_type, '') AS lib_type,
                ${hasInferredGrade ? "COALESCE(le.inferred_grade, '')" : "''"} AS lib_grade
           FROM course_exam_items cei
           INNER JOIN courses c ON c.id = cei.course_id
           LEFT JOIN library_exams le ON le.id = cei.library_exam_id
          WHERE c.owner_id = 0 AND c.target_segment = 'tn_7plus'`,
      )
      .all() as Array<{ id: number; title_override: string; lib_title: string; lib_type: string; lib_grade: string }>;

    for (const it of tnItems) {
      const combined = `${it.title_override} ${it.lib_title}`.trim();
      const grp = inferLegacyExamGroupFromTitleForRemediation(combined, it.lib_type);
      const isSemester = grp === "GK1" || grp === "HK1" || grp === "GK2" || grp === "HK2";
      const isNon12 = it.lib_grade === "10" || it.lib_grade === "11";
      if (isSemester || isNon12) {
        sqlite.query(`INSERT OR IGNORE INTO backup_dot5_unlinked_tn_items SELECT * FROM course_exam_items WHERE id = ?`).run(it.id);
        sqlite.query(`DELETE FROM course_exam_items WHERE id = ?`).run(it.id);
        unlinkedSemesterFromTnShelfCount += 1;
      }
    }
  }

  // 4) Khử các đề trùng (cùng owner + trường + năm học + đợt/kỳ + khối)
  const qCountByExam = new Map<number, number>();
  if (hasTable(sqlite, "library_exam_questions")) {
    const qCntRows = sqlite
      .query(`SELECT exam_id, COUNT(*) AS c FROM library_exam_questions GROUP BY exam_id`)
      .all() as Array<{ exam_id: number; c: number }>;
    for (const qc of qCntRows) qCountByExam.set(Number(qc.exam_id), Number(qc.c ?? 0));
  }

  const dedupBuckets = new Map<string, Array<(typeof rows)[number]>>();
  for (const r of rows) {
    if (r.status !== "published") continue;
    const normSchool = stripDiacriticsLower(r.school).replace(/^(?:truong\s+)?(?:thpt|thcs)\s+/i, "").trim();
    const normYear = stripDiacriticsLower(r.school_year).replace(/\s+/g, "");
    if (!normSchool || !normYear) continue;
    const grp = inferLegacyExamGroupFromTitleForRemediation(r.title, r.exam_type, r.inferred_term);
    const wave = extractWaveToken(r.title);
    const grade = r.inferred_grade.trim() || "all";
    const key = `${r.owner_id}|${normSchool}|${normYear}|${grp}|${wave}|${grade}`;
    const list = dedupBuckets.get(key) ?? [];
    list.push(r);
    dedupBuckets.set(key, list);
  }

  const dedupGroups: NormalizeExamsReportDot5["dedupGroups"] = [];
  let deduplicatedCount = 0;

  for (const [dedupKey, groupRows] of dedupBuckets.entries()) {
    if (groupRows.length < 2) continue;
    // Chọn đề chuẩn nhất giữ lại: nhiều câu hỏi nhất -> public -> id nhỏ nhất
    const sorted = [...groupRows].sort((a, b) => {
      const qa = qCountByExam.get(a.id) ?? 0;
      const qb = qCountByExam.get(b.id) ?? 0;
      if (qb !== qa) return qb - qa;
      const pubA = a.visibility === "public" ? 1 : 0;
      const pubB = b.visibility === "public" ? 1 : 0;
      if (pubB !== pubA) return pubB - pubA;
      return a.id - b.id;
    });
    const winner = sorted[0]!;
    const losers = sorted.slice(1);
    const mergedIds: number[] = [];

    for (const dup of losers) {
      sqlite
        .query(
          `INSERT OR IGNORE INTO backup_dot5_exams_dedup
            (canonical_exam_id, duplicate_exam_id, dedup_key, old_title, old_status, old_visibility, merged_at_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(winner.id, dup.id, dedupKey, dup.title, dup.status, dup.visibility, now);

      if (hasStatus && hasVisibility) {
        sqlite.query(`UPDATE library_exams SET status = 'draft', visibility = 'private' WHERE id = ?`).run(dup.id);
      } else if (hasStatus) {
        sqlite.query(`UPDATE library_exams SET status = 'draft' WHERE id = ?`).run(dup.id);
      }
      mergedIds.push(dup.id);
      deduplicatedCount += 1;
    }

    if (mergedIds.length > 0) {
      dedupGroups.push({
        canonicalExamId: winner.id,
        mergedDuplicateIds: mergedIds,
        dedupKey,
        titles: sorted.map((x) => `#${x.id}: ${x.title}`),
      });
    }
  }

  return {
    backupTable: "backup_dot5_exams",
    backupRowCount,
    normalizedProvincesCount: normalizedProvinceExamIds.length,
    normalizedProvinceExamIds,
    renamedGarbageTitleCount: renamedExamDetails.length,
    renamedExamDetails,
    syncedGradeOrTypeCount: syncedGradeOrTypeDetails.length,
    syncedGradeOrTypeDetails,
    unlinkedSemesterFromTnShelfCount,
    deduplicatedCount,
    dedupGroups,
  };
}

export interface AuditTikzReportDot5 {
  backupTable: "backup_dot5_tikz_audit";
  scannedTikzQuestions: number;
  passedCount: number;
  demotedToNeedsReviewCount: number;
  demotedDetails: Array<{ id: number; issues: string[] }>;
}

/**
 * K5-4: Quét toàn bộ câu hỏi có chứa khối TikZ (`tikzpicture` / `@@TIKZ@@`),
 * sao lưu vào `backup_dot5_tikz_audit`, và hạ ngay các câu TikZ lỗi khỏi `KT2 · PASS`
 * xuống `audit_count = 1` + gắn thẻ `needs_review`.
 */
export function auditAndDemoteBrokenTikzQuestionsDb(sqlite: Database): AuditTikzReportDot5 {
  if (!hasTable(sqlite, "bank_questions")) {
    return {
      backupTable: "backup_dot5_tikz_audit",
      scannedTikzQuestions: 0,
      passedCount: 0,
      demotedToNeedsReviewCount: 0,
      demotedDetails: [],
    };
  }

  const hasAudit = hasColumn(sqlite, "bank_questions", "audit_count");
  const hasSharedStem = hasColumn(sqlite, "bank_questions", "shared_stem_tex");
  const hasTags = hasColumn(sqlite, "bank_questions", "tags");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_dot5_tikz_audit AS
    SELECT id AS question_id, status, ${hasAudit ? "audit_count" : "NULL AS audit_count"}, ${hasTags ? "tags" : "'' AS tags"}
      FROM bank_questions
     WHERE prompt_tex LIKE '%tikzpicture%' OR prompt_tex LIKE '%@@TIKZ@@%'
        OR explanation_tex LIKE '%tikzpicture%' OR explanation_tex LIKE '%@@TIKZ@@%'
        OR options_json LIKE '%tikzpicture%' OR options_json LIKE '%@@TIKZ@@%';
  `);

  const rows = sqlite
    .query(
      `SELECT id, prompt_tex, options_json, explanation_tex,
              ${hasSharedStem ? "COALESCE(shared_stem_tex, '')" : "''"} AS shared_stem_tex,
              ${hasAudit ? "audit_count" : "NULL"} AS audit_count,
              ${hasTags ? "COALESCE(tags, '')" : "''"} AS tags
         FROM bank_questions
        WHERE prompt_tex LIKE '%tikzpicture%' OR prompt_tex LIKE '%@@TIKZ@@%'
           OR explanation_tex LIKE '%tikzpicture%' OR explanation_tex LIKE '%@@TIKZ@@%'
           OR options_json LIKE '%tikzpicture%' OR options_json LIKE '%@@TIKZ@@%'`,
    )
    .all() as Array<{
      id: number;
      prompt_tex: string;
      options_json: string;
      explanation_tex: string;
      shared_stem_tex: string;
      audit_count: number | null;
      tags: string;
    }>;

  let passedCount = 0;
  const demotedDetails: Array<{ id: number; issues: string[] }> = [];

  for (const r of rows) {
    let options: string[] = [];
    try {
      const parsed = JSON.parse(r.options_json);
      if (Array.isArray(parsed)) options = parsed.map((x) => String(x ?? ""));
    } catch {}
    const check = validateQuestionTikz({
      promptTex: r.prompt_tex,
      sharedStemTex: r.shared_stem_tex,
      options,
      explanationTex: r.explanation_tex,
    });
    if (check.ok) {
      passedCount += 1;
      continue;
    }
    const existingTags = String(r.tags ?? "").trim();
    const hasTag = /\bneeds_review\b/i.test(existingTags);
    const nextTags = hasTag ? existingTags : existingTags ? `${existingTags}, needs_review` : "needs_review";
    const nextAudit = r.audit_count === null || Number(r.audit_count) >= 2 ? 1 : Number(r.audit_count);

    if (hasAudit && hasTags) {
      sqlite.query(`UPDATE bank_questions SET audit_count = ?, tags = ? WHERE id = ?`).run(nextAudit, nextTags, r.id);
    } else if (hasAudit) {
      sqlite.query(`UPDATE bank_questions SET audit_count = ? WHERE id = ?`).run(nextAudit, r.id);
    } else if (hasTags) {
      sqlite.query(`UPDATE bank_questions SET tags = ? WHERE id = ?`).run(nextTags, r.id);
    }
    demotedDetails.push({ id: r.id, issues: check.issues.map((i) => `${i.code}: ${i.detail}`) });
  }

  return {
    backupTable: "backup_dot5_tikz_audit",
    scannedTikzQuestions: rows.length,
    passedCount,
    demotedToNeedsReviewCount: demotedDetails.length,
    demotedDetails,
  };
}
