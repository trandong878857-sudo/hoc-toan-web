// Đợt W4 (R41-032, R41-036, R41-037):
// - Ánh xạ tên tệp/slug cho đủ 46 video Casio (23 cặp fx-580VN X & fx-880BTG)
// - Chuẩn hóa tiêu đề các đề mang tên rác "Sai" (có tạo bảng sao lưu backup_w4_exam_titles trước khi UPDATE)
// - Gộp tên tỉnh/thành TP.HCM bị tách đôi về 1 giá trị chuẩn duy nhất "Thành phố Hồ Chí Minh" (có backup_w4_provinces)
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Database } from "bun:sqlite";

const PROVINCE_ALIAS_MAP = new Map<string, string>([
  ["tp. ho chi minh", "Thành phố Hồ Chí Minh"],
  ["tp ho chi minh", "Thành phố Hồ Chí Minh"],
  ["tp.hcm", "Thành phố Hồ Chí Minh"],
  ["tphcm", "Thành phố Hồ Chí Minh"],
  ["hcm", "Thành phố Hồ Chí Minh"],
  ["ho chi minh", "Thành phố Hồ Chí Minh"],
  ["thanh pho ho chi minh", "Thành phố Hồ Chí Minh"],
  ["sai gon", "Thành phố Hồ Chí Minh"],
  ["tp. ha noi", "Thành phố Hà Nội"],
  ["tp ha noi", "Thành phố Hà Nội"],
  ["ha noi", "Thành phố Hà Nội"],
  ["thanh pho ha noi", "Thành phố Hà Nội"],
  ["tp. da nang", "Thành phố Đà Nẵng"],
  ["tp da nang", "Thành phố Đà Nẵng"],
  ["da nang", "Thành phố Đà Nẵng"],
  ["thanh pho da nang", "Thành phố Đà Nẵng"],
  ["tp. hai phong", "Thành phố Hải Phòng"],
  ["tp hai phong", "Thành phố Hải Phòng"],
  ["hai phong", "Thành phố Hải Phòng"],
  ["thanh pho hai phong", "Thành phố Hải Phòng"],
  ["tp. can tho", "Thành phố Cần Thơ"],
  ["tp can tho", "Thành phố Cần Thơ"],
  ["can tho", "Thành phố Cần Thơ"],
  ["thanh pho can tho", "Thành phố Cần Thơ"],
  ["tp. hue", "Thành phố Huế"],
  ["tp hue", "Thành phố Huế"],
  ["thua thien hue", "Thành phố Huế"],
  ["thanh pho hue", "Thành phố Huế"],
]);

function stripVnDiacriticsLower(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** W4-6 (R41-037): Quy chuẩn tên tỉnh/thành về 1 giá trị chuẩn duy nhất (đặc biệt TP. Hồ Chí Minh -> Thành phố Hồ Chí Minh). */
export function normalizeCanonicalProvinceW4(raw: string | null | undefined): string {
  const trimmed = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  const key = stripVnDiacriticsLower(trimmed).replace(/\s*\.\s*/g, ". ");
  const compactKey = key.replace(/\.\s+/g, " ");
  return PROVINCE_ALIAS_MAP.get(key) ?? PROVINCE_ALIAS_MAP.get(compactKey) ?? trimmed;
}

/** W4-1 (R41-032): Tìm tệp .mp4 Casio thật trên đĩa theo tên chính xác, không phân biệt hoa thường hoặc ánh xạ alias 580/880. */
export function resolveCasioMp4OnDiskW4(rawName: string, candidateDirs: string[]): string | null {
  const cleanName = String(rawName ?? "").trim();
  if (!cleanName || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/i.test(cleanName) || cleanName.includes("..")) {
    return null;
  }

  const isNonEmptyFile = (p: string): boolean => {
    try {
      return existsSync(p) && statSync(p).isFile() && statSync(p).size > 0;
    } catch {
      return false;
    }
  };

  // 1) Khớp đúng tên tệp
  for (const dir of candidateDirs) {
    const full = join(dir, cleanName);
    if (isNonEmptyFile(full)) return full;
  }

  // 2) Khớp không phân biệt hoa/thường & biến thể hậu tố đời máy (580 <-> fx580 <-> fx580vnx, 880 <-> fx880 <-> fx880btg)
  const lowerTarget = cleanName.toLowerCase();
  const normalizeStem = (filename: string): string =>
    filename
      .toLowerCase()
      .replace(/\.mp4$/, "")
      .replace(/fx[-_]?580(?:vnx)?/g, "580")
      .replace(/fx[-_]?880(?:btg)?/g, "880")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");

  const targetNorm = normalizeStem(cleanName);
  const targetModel = /880/.test(targetNorm)
    ? "880"
    : /580/.test(targetNorm) || /(?:^|_)calc$/.test(targetNorm)
      ? "580"
      : "";
  const targetCodePrefixMatch = /^([a-z]+_[a-z]+_\d+_\d+)/.exec(targetNorm);
  const targetCodePrefix = targetCodePrefixMatch?.[1] ?? "";

  for (const dir of candidateDirs) {
    if (!existsSync(dir)) continue;
    let entries: string[];
    try {
      entries = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".mp4"));
    } catch {
      continue;
    }
    // 2a) Khớp tên không phân biệt chữ hoa/thường
    const ciHit = entries.find((f) => f.toLowerCase() === lowerTarget);
    if (ciHit && isNonEmptyFile(join(dir, ciHit))) return join(dir, ciHit);

    // 2b) Khớp chuẩn hóa stem (580/880)
    const normHit = entries.find((f) => normalizeStem(f) === targetNorm);
    if (normHit && isNonEmptyFile(join(dir, normHit))) return join(dir, normHit);

    // 2c) Khớp theo mã bài chuẩn (ví dụ bm_kntt_10_01 / bm_short_12_18 + model 580/880)
    if (targetCodePrefix && targetModel) {
      const prefixHit = entries.find((f) => {
        const nf = normalizeStem(f);
        if (!nf.startsWith(targetCodePrefix)) return false;
        if (targetModel === "880") return nf.includes("880");
        return nf.includes("580") || /(?:^|_)calc$/.test(nf);
      });
      if (prefixHit && isNonEmptyFile(join(dir, prefixHit))) return join(dir, prefixHit);
    }
  }

  return null;
}

const GARBAGE_EXAM_TITLES = new Set(["sai", "dung", "đúng", "true", "false", "a", "b", "c", "d", "n/a", "null", "undefined", ""]);

export function isGarbageExamTitleW4(title: string | null | undefined): boolean {
  const norm = stripVnDiacriticsLower(String(title ?? ""));
  if (GARBAGE_EXAM_TITLES.has(norm)) return true;
  if (norm.length <= 3 && !/\d/.test(norm)) return true;
  return false;
}

function sqliteHasTable(sqlite: Database, table: string): boolean {
  try {
    const row = sqlite
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
      .get(table) as { name?: string } | null;
    return Boolean(row?.name);
  } catch {
    return false;
  }
}

function sqliteHasColumn(sqlite: Database, table: string, col: string): boolean {
  if (!sqliteHasTable(sqlite, table)) return false;
  try {
    const cols = sqlite.query(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    return cols.some((c) => c.name === col);
  } catch {
    return false;
  }
}

function inferCleanExamTitleFromQuestions(opts: {
  examId: number;
  examType?: string | null;
  grade?: string | null;
  school?: string | null;
  province?: string | null;
  schoolYear?: string | null;
  samplePrompts: string[];
  sampleLessons: string[];
}): string {
  const rawType = String(opts.examType ?? "").trim();
  const typeLabel = rawType && !isGarbageExamTitleW4(rawType) ? rawType : "Đề luyện tập";

  let gradeLabel = String(opts.grade ?? "").trim();
  if (!gradeLabel) {
    const joined = [...opts.sampleLessons, ...opts.samplePrompts].join(" ");
    if (/(?:tích phân|nguyên hàm|ox\s*yz|số phức|khảo sát hàm số|cực trị|tiệm cận|logarit|mũ)/i.test(joined)) {
      gradeLabel = "Toán 12";
    } else if (/(?:lượng giác|dãy số|cấp số|giới hạn|đạo hàm|quan hệ vuông góc|xác suất)/i.test(joined)) {
      gradeLabel = "Toán 11";
    } else if (/(?:mệnh đề|tập hợp|vectơ|bất phương trình|tam thức bậc hai|tổ hợp)/i.test(joined)) {
      gradeLabel = "Toán 10";
    } else {
      gradeLabel = "Toán THPT";
    }
  } else if (/^(10|11|12)$/.test(gradeLabel)) {
    gradeLabel = `Toán ${gradeLabel}`;
  } else if (/^Lớp\s*(10|11|12)$/i.test(gradeLabel)) {
    gradeLabel = gradeLabel.replace(/^Lớp/i, "Toán");
  }

  const topLesson = opts.sampleLessons.find((l) => l && l.trim().length >= 3)?.trim() ?? "";
  const school = String(opts.school ?? "").trim();
  const province = normalizeCanonicalProvinceW4(opts.province);
  const year = String(opts.schoolYear ?? "").trim();

  const mainPart = topLesson
    ? `${typeLabel} ${gradeLabel} — ${topLesson.slice(0, 60)}`
    : `${typeLabel} ${gradeLabel} (Mã #${opts.examId})`;
  const originMeta = [school || province, year].filter(Boolean).join(" · ");
  return originMeta ? `${mainPart} (${originMeta})` : mainPart;
}

/**
 * W4-5 & W4-6: Chuẩn hóa dữ liệu gốc an toàn, idempotent:
 * - Tạo bảng backup `backup_w4_exam_titles` trước khi sửa tiêu đề rác "Sai" ở library_exams / generated_exams.
 * - Tạo bảng backup `backup_w4_provinces` trước khi gộp tên tỉnh/thành TP.HCM bị tách đôi.
 */
export function repairW4ExamTitlesAndProvincesDb(sqlite: Database): {
  renamedExams: number;
  normalizedProvinces: number;
} {
  let renamedExams = 0;
  let normalizedProvinces = 0;
  const now = Date.now();

  // 1) W4-5: Chuẩn hóa tiêu đề đề thi rác ("Sai", v.v.) kèm bảng backup_w4_exam_titles
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_w4_exam_titles (
      table_name TEXT NOT NULL,
      exam_id INTEGER NOT NULL,
      old_title TEXT NOT NULL,
      new_title TEXT NOT NULL,
      backed_up_at_ms INTEGER NOT NULL,
      PRIMARY KEY (table_name, exam_id)
    );
  `);

  if (sqliteHasTable(sqlite, "library_exams")) {
    const hasInferredGrade = sqliteHasColumn(sqlite, "library_exams", "inferred_grade");
    const hasExamType = sqliteHasColumn(sqlite, "library_exams", "exam_type");
    const hasSchool = sqliteHasColumn(sqlite, "library_exams", "school");
    const hasProvince = sqliteHasColumn(sqlite, "library_exams", "province");
    const hasSchoolYear = sqliteHasColumn(sqlite, "library_exams", "school_year");

    const rows = sqlite
      .query(
        `SELECT id, title${hasExamType ? ", exam_type" : ""}${hasInferredGrade ? ", inferred_grade" : ""}${hasSchool ? ", school" : ""}${hasProvince ? ", province" : ""}${hasSchoolYear ? ", school_year" : ""}
         FROM library_exams`,
      )
      .all() as Array<{
      id: number;
      title: string;
      exam_type?: string;
      inferred_grade?: string;
      school?: string;
      province?: string;
      school_year?: string;
    }>;

    const hasLibQ = sqliteHasTable(sqlite, "library_exam_questions");
    for (const r of rows) {
      if (!isGarbageExamTitleW4(r.title)) continue;
      let samplePrompts: string[] = [];
      let sampleLessons: string[] = [];
      if (hasLibQ) {
        const hasBankQId = sqliteHasColumn(sqlite, "library_exam_questions", "bank_question_id");
        const hasPrompt = sqliteHasColumn(sqlite, "library_exam_questions", "prompt_tex");
        if (hasPrompt) {
          const qRows = sqlite
            .query(`SELECT prompt_tex FROM library_exam_questions WHERE exam_id = ? LIMIT 8`)
            .all(r.id) as Array<{ prompt_tex?: string }>;
          samplePrompts = qRows.map((q) => String(q.prompt_tex ?? "")).filter(Boolean);
        }
        if (hasBankQId && sqliteHasTable(sqlite, "bank_questions")) {
          const lRows = sqlite
            .query(
              `SELECT DISTINCT b.grade, b.lesson
               FROM library_exam_questions lq
               INNER JOIN bank_questions b ON b.id = lq.bank_question_id
               WHERE lq.exam_id = ?
               LIMIT 5`,
            )
            .all(r.id) as Array<{ grade?: string; lesson?: string }>;
          sampleLessons = lRows.map((x) => String(x.lesson ?? "")).filter(Boolean);
          if (!r.inferred_grade && lRows[0]?.grade) r.inferred_grade = lRows[0].grade;
        }
      }
      const cleanTitle = inferCleanExamTitleFromQuestions({
        examId: r.id,
        examType: r.exam_type,
        grade: r.inferred_grade,
        school: r.school,
        province: r.province,
        schoolYear: r.school_year,
        samplePrompts,
        sampleLessons,
      });
      sqlite
        .query(
          `INSERT OR IGNORE INTO backup_w4_exam_titles (table_name, exam_id, old_title, new_title, backed_up_at_ms)
           VALUES ('library_exams', ?, ?, ?, ?)`,
        )
        .run(r.id, r.title ?? "", cleanTitle, now);
      sqlite.query(`UPDATE library_exams SET title = ? WHERE id = ?`).run(cleanTitle, r.id);
      renamedExams += 1;
    }
  }

  if (sqliteHasTable(sqlite, "generated_exams")) {
    const hasGrade = sqliteHasColumn(sqlite, "generated_exams", "grade");
    const rows = sqlite
      .query(`SELECT id, title${hasGrade ? ", grade" : ""} FROM generated_exams`)
      .all() as Array<{ id: number; title: string; grade?: string }>;
    for (const r of rows) {
      if (!isGarbageExamTitleW4(r.title)) continue;
      let sampleLessons: string[] = [];
      let samplePrompts: string[] = [];
      if (sqliteHasTable(sqlite, "generated_exam_questions") && sqliteHasTable(sqlite, "bank_questions")) {
        const qRows = sqlite
          .query(
            `SELECT b.lesson, b.prompt_tex
             FROM generated_exam_questions gq
             INNER JOIN bank_questions b ON b.id = gq.bank_question_id
             WHERE gq.exam_id = ?
             LIMIT 6`,
          )
          .all(r.id) as Array<{ lesson?: string; prompt_tex?: string }>;
        sampleLessons = qRows.map((x) => String(x.lesson ?? "")).filter(Boolean);
        samplePrompts = qRows.map((x) => String(x.prompt_tex ?? "")).filter(Boolean);
      }
      const cleanTitle = inferCleanExamTitleFromQuestions({
        examId: r.id,
        examType: "Đề tự sinh",
        grade: r.grade,
        samplePrompts,
        sampleLessons,
      });
      sqlite
        .query(
          `INSERT OR IGNORE INTO backup_w4_exam_titles (table_name, exam_id, old_title, new_title, backed_up_at_ms)
           VALUES ('generated_exams', ?, ?, ?, ?)`,
        )
        .run(r.id, r.title ?? "", cleanTitle, now);
      sqlite.query(`UPDATE generated_exams SET title = ? WHERE id = ?`).run(cleanTitle, r.id);
      renamedExams += 1;
    }
  }

  // 2) W4-6: Chuẩn hóa tên tỉnh/thành (gộp "TP. Hồ Chí Minh" -> "Thành phố Hồ Chí Minh") kèm backup_w4_provinces
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS backup_w4_provinces (
      table_name TEXT NOT NULL,
      row_id INTEGER NOT NULL,
      old_province TEXT NOT NULL,
      new_province TEXT NOT NULL,
      backed_up_at_ms INTEGER NOT NULL,
      PRIMARY KEY (table_name, row_id)
    );
  `);

  const provinceTables = ["library_exams", "students", "teachers", "school_exam_schedules"];
  for (const tbl of provinceTables) {
    if (!sqliteHasColumn(sqlite, tbl, "province") || !sqliteHasColumn(sqlite, tbl, "id")) continue;
    const rows = sqlite
      .query(`SELECT id, province FROM ${tbl} WHERE COALESCE(TRIM(province), '') != ''`)
      .all() as Array<{ id: number; province: string }>;
    for (const r of rows) {
      const normalized = normalizeCanonicalProvinceW4(r.province);
      if (normalized && normalized !== r.province) {
        sqlite
          .query(
            `INSERT OR IGNORE INTO backup_w4_provinces (table_name, row_id, old_province, new_province, backed_up_at_ms)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(tbl, r.id, r.province, normalized, now);
        sqlite.query(`UPDATE ${tbl} SET province = ? WHERE id = ?`).run(normalized, r.id);
        normalizedProvinces += 1;
      }
    }
  }

  return { renamedExams, normalizedProvinces };
}
