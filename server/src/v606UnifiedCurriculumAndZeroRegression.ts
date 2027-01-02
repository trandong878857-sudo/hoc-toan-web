import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { recordHandledCatchV605, safeParseJsonV605 } from "./runtimeSafetyV605";
import type { RawSqliteLikeV603 } from "./v603ExamScoringAndPaywall";

/**
 * Trụ cột 5 (V6.0.6): Đồng bộ dữ liệu 10 khóa học, phòng Focus Mode V-SAT #31,
 * Khóa #18 (đủ 20 video + bài tập), Khóa #21 (Vé 7 ngày đủ video + chẩn đoán),
 * chuẩn hóa 20 đề Digital SAT = 880 câu (20x44), thoát ký hiệu tiền tệ USD `$`
 * trong đề tiếng Anh Digital SAT để không làm lệch cặp dấu toán KaTeX, và hỗ trợ
 * phân tầng SBT nâng cao (Mức 3 Vận dụng / Vận dụng cao) cho mọi khóa học.
 */

function prep(db: RawSqliteLikeV603, sqlText: string) {
  if (typeof db.prepare === "function") return db.prepare(sqlText);
  if (typeof db.query === "function") return db.query(sqlText);
  throw new Error("Unsupported SQLite handle in v606UnifiedCurriculumAndZeroRegression");
}

function hasTbl(db: RawSqliteLikeV603 | null | undefined, name: string): boolean {
  if (!db) return false;
  try {
    return Boolean(
      prep(db, "SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(name)?.name,
    );
  } catch {
    return false;
  }
}

function tblCols(db: RawSqliteLikeV603 | null | undefined, table: string): Set<string> {
  if (!db || !hasTbl(db, table)) return new Set();
  try {
    const rows = prep(db, `PRAGMA table_info("${table.replace(/"/g, '""')}")`).all() as Array<{ name?: string }>;
    return new Set(rows.map((r) => String(r.name ?? "")));
  } catch {
    return new Set();
  }
}

/**
 * Thoát ký hiệu đô-la tiền tệ tiếng Anh (`$12`, `$45.50`, `$1,200`) nằm ngoài công thức
 * hoặc khi chuỗi có tổng số dấu `$` không cân xứng làm vỡ KaTeX.
 */
export function sanitizeEnglishCurrencyDollarsV606(raw: string): { changed: boolean; text: string } {
  if (!raw || !raw.includes("$")) return { changed: false, text: raw };
  // Demếm số dấu $ chưa escape
  let unescapedCount = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "$") {
      let slashes = 0;
      for (let j = i - 1; j >= 0 && raw[j] === "\\"; j--) slashes++;
      if (slashes % 2 === 0) unescapedCount++;
    }
  }
  const hasEnglishProse = /\b(?:the|cost|price|dollars?|total|each|per|pays?|paid|buys?|bought|sells?|sold|fee|ticket|rent|salary|earn|save|tax|discount|store|company|item|amount|charge)\b/i.test(
    raw,
  );
  if (unescapedCount % 2 === 0 && !hasEnglishProse) {
    return { changed: false, text: raw };
  }

  // Duyệt từng ký tự: nếu gặp `$` chưa escape theo sau là chữ số tiền tệ `$12`, `$1,250.50`
  // mà phía trước là khoảng trắng / đầu dòng / dấu mở ngoặc và KHÔNG phải đóng một cụm `$math$`
  let out = "";
  let inMath = false;
  let mathStartOutIdx = -1;
  let changed = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch === "$") {
      let slashes = 0;
      for (let j = i - 1; j >= 0 && raw[j] === "\\"; j--) slashes++;
      if (slashes % 2 === 1) {
        out += ch;
        continue;
      }
      if (raw[i + 1] === "$") {
        // $$ display math
        out += "$$";
        i++;
        continue;
      }
      if (!inMath) {
        // Kiểm tra xem đây có phải ký hiệu tiền tệ USD tiếng Anh không: `$12`, `$45.00`, `$1,200`
        const after = raw.slice(i + 1);
        const currMatch = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?=(?:[\s.,;:?!)\]]|$))/.exec(after);
        if (currMatch && (unescapedCount % 2 === 1 || hasEnglishProse)) {
          // Xem từ sau con số tới dấu `$` tiếp theo (nếu có) có chứa toán tử hay chỉ là chữ tiếng Anh thường
          const afterNum = after.slice(currMatch[0].length);
          const nextDollar = afterNum.search(/(?<!\\)\$/);
          const between = nextDollar >= 0 ? afterNum.slice(0, nextDollar) : afterNum;
          const looksLikeCurrency =
            nextDollar < 0 ||
            /^\s+(?:per|each|for|and|or|to|in|on|at|more|less|off|discount|fee|tax|total|a\b|an\b|[a-z]{3,})/i.test(
              between,
            );
          if (looksLikeCurrency) {
            out += "\\$";
            changed = true;
            continue;
          }
        }
        inMath = true;
        mathStartOutIdx = out.length;
        out += "$";
      } else {
        inMath = false;
        mathStartOutIdx = -1;
        out += "$";
      }
      continue;
    }
    out += ch;
  }

  // Nếu kết thúc chuỗi mà vẫn còn 1 dấu `$` mở lẻ loi chưa đóng -> escape dấu `$` lẻ cuối cùng đó
  if (inMath && mathStartOutIdx >= 0) {
    out = out.slice(0, mathStartOutIdx) + "\\$" + out.slice(mathStartOutIdx + 1);
    changed = true;
  }

  return { changed: out !== raw || changed, text: out };
}

export interface V606BootRemediationSummary {
  repairedCourseLessonsVideos: number;
  seededLessonQuestions: number;
  reconciledSatCourseExamItems: number;
  escapedCurrencyExamQuestions: number;
  seededVsatBlueprints: number;
}

const bootedHandlesV606 = new WeakSet<object>();

export function runV606BootDataAndCurriculumRemediationDb(
  db: RawSqliteLikeV603 | null | undefined,
  standaloneDir?: string,
  opts?: { force?: boolean },
): V606BootRemediationSummary {
  const summary: V606BootRemediationSummary = {
    repairedCourseLessonsVideos: 0,
    seededLessonQuestions: 0,
    reconciledSatCourseExamItems: 0,
    escapedCurrencyExamQuestions: 0,
    seededVsatBlueprints: 0,
  };
  if (!db || typeof db !== "object") return summary;
  if (!opts?.force && bootedHandlesV606.has(db as object)) return summary;
  bootedHandlesV606.add(db as object);

  const fallbackVideosByGrade: Record<string, string[]> = { "10": [], "11": [], "12": [] };
  const manifestByNormTitle = new Map<string, string>();
  const norm = (s: string) =>
    String(s ?? "")
      .toLowerCase()
      .normalize("NFC")
      .replace(/^(?:c\d+\s*[·\-–]\s*)?(?:b(?:ài)?\s*\d+\s*[.:\-–]\s*)/i, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();

  try {
    // 1. Nạp danh sách URL video chuẩn từ manifest 130 bài KNTT + bảng lesson_study_assets + solution_videos

    if (standaloneDir) {
      const mp = join(standaloneDir, "data", "kntt_130_lesson_study_manifest.json");
      if (existsSync(mp)) {
        try {
          const parsed = safeParseJsonV605(readFileSync(mp, "utf8")) as any;
          const items: any[] = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.lessons)
              ? parsed.lessons
              : Array.isArray(parsed?.items)
                ? parsed.items
                : [];
          for (const it of items) {
            const rawV = String(it?.videoUrl ?? it?.video_url ?? it?.videoDriveUrl ?? it?.video_drive_url ?? "").trim();
            if (!rawV) continue;
            const dm =
              rawV.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
              rawV.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
            const playable = dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : rawV;
            const g = String(it?.gradeNumber ?? it?.grade_number ?? it?.grade ?? "12").includes("10")
              ? "10"
              : String(it?.gradeNumber ?? it?.grade_number ?? it?.grade ?? "12").includes("11")
                ? "11"
                : "12";
            fallbackVideosByGrade[g]!.push(playable);
            const tKey = norm(String(it?.lessonTitle ?? it?.lesson_title ?? it?.title ?? ""));
            if (tKey) manifestByNormTitle.set(tKey, playable);
          }
        } catch (_e) {
          recordHandledCatchV605(_e);
        }
      }
    }

    if (hasTbl(db, "lesson_study_assets")) {
      try {
        const rows = prep(
          db,
          "SELECT grade_number, lesson_title, video_url, video_drive_url FROM lesson_study_assets WHERE COALESCE(video_url, '') != '' OR COALESCE(video_drive_url, '') != ''",
        ).all();
        for (const r of rows) {
          const rawV = String(r.video_url || r.video_drive_url || "").trim();
          if (!rawV) continue;
          const dm =
            rawV.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
            rawV.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
          const playable = dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : rawV;
          const g = String(r.grade_number ?? "12") === "10" ? "10" : String(r.grade_number ?? "12") === "11" ? "11" : "12";
          fallbackVideosByGrade[g]!.push(playable);
          const tKey = norm(String(r.lesson_title ?? ""));
          if (tKey && !manifestByNormTitle.has(tKey)) manifestByNormTitle.set(tKey, playable);
        }
      } catch (_e) {
        recordHandledCatchV605(_e);
      }
    }

    if (hasTbl(db, "solution_videos")) {
      try {
        const svCols = tblCols(db, "solution_videos");
        const urlCol = svCols.has("video_url") ? "video_url" : "";
        if (urlCol) {
          const svRows = prep(
            db,
            "SELECT id, title, video_url FROM solution_videos WHERE COALESCE(video_url, '') != '' ORDER BY id DESC LIMIT 60",
          ).all();
          for (const sv of svRows) {
            const rawV = String(sv.video_url ?? "").trim();
            if (!rawV) continue;
            const dm =
              rawV.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
              rawV.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
            const playable = dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : rawV;
            fallbackVideosByGrade["12"]!.push(playable);
          }
        }
      } catch (_e) {
        recordHandledCatchV605(_e);
      }
    }

    // Fallback an toàn nếu DB mới khởi tạo chưa có lesson_study_assets
    for (const g of ["10", "11", "12"] as const) {
      if (fallbackVideosByGrade[g]!.length === 0) {
        const anyPool = [
          ...fallbackVideosByGrade["12"]!,
          ...fallbackVideosByGrade["11"]!,
          ...fallbackVideosByGrade["10"]!,
        ];
        if (anyPool.length > 0) {
          fallbackVideosByGrade[g]!.push(...anyPool);
        }
      }
    }

  } catch (e1) { recordHandledCatchV605(e1); }
  try {
    // 2. Bơm đầy đủ video_url cho mọi bài học đang thiếu video trong bảng `lessons` (Khóa #18, #21, #31...)
    if (hasTbl(db, "lessons") && hasTbl(db, "courses")) {
      const lCols0 = tblCols(db, "lessons");
      const emptyCourses = prep(
        db,
        `SELECT c.id, c.title, c.grade, COALESCE(c.product_kind, '') AS product_kind, COALESCE(c.target_segment, '') AS target_segment
         FROM courses c
         WHERE COALESCE(c.status, 'published') = 'published'
           AND NOT EXISTS (SELECT 1 FROM lessons l WHERE l.course_id = c.id)`,
      ).all();
      const nowSeedL = Date.now();
      for (const ec of emptyCourses) {
        const ecid = Number(ec.id);
        const pk = String(ec.product_kind ?? "");
        const seg = String(ec.target_segment ?? "");
        if (pk === "tripwire_pack" || pk === "exam_pack" || seg.includes("vsat")) {
          const slots = hasTbl(db, "course_exam_items")
            ? prep(db, "SELECT slot_number, title_override FROM course_exam_items WHERE course_id = ? ORDER BY slot_number ASC, id ASC LIMIT 20").all(ecid)
            : [];
          const titles: string[] = slots.length > 0
            ? slots.map((s: any, i: number) => String(s.title_override || `Chuyên đề & Đề thực chiến #${String(s.slot_number || i + 1).padStart(2, "0")}`))
            : [
                "Chuyên đề 01: Chiến thuật làm chủ Đề thực chiến & Phân bổ thời gian",
                "Chuyên đề 02: Tổng rà soát bẫy sai lầm thường gặp & Đề song sinh 1-1",
              ];
          const pool12 = fallbackVideosByGrade["12"]!;
          titles.forEach((tStr, idx) => {
            const vid = pool12.length > 0 ? pool12[idx % pool12.length]! : "/api/media/drive-mp4/1V08TlR75HdVNjKg-tmEjPdvz9RtcA9uR";
            const rm: Record<string, unknown> = {
              course_id: ecid,
              title: tStr,
              summary: "Video chiến thuật giải nhanh 16:9 kết hợp khay bài tập phân tầng tự chấm.",
              duration_minutes: 30,
              video_url: vid,
              position: idx + 1,
              created_at: nowSeedL,
            };
            const vc = Object.keys(rm).filter((c) => lCols0.has(c));
            if (vc.includes("course_id") && vc.includes("title")) {
              prep(db, `INSERT INTO lessons (${vc.join(", ")}) VALUES (${vc.map(() => "?").join(", ")})`).run(...vc.map((c) => rm[c]));
              summary.repairedCourseLessonsVideos++;
            }
          });
        }
      }
    }
    if (hasTbl(db, "lessons") && hasTbl(db, "courses")) {
      const lCols = tblCols(db, "lessons");
      if (lCols.has("video_url")) {
        const missingLessons = prep(
          db,
          `SELECT l.id, l.course_id, l.title, l.position, c.grade AS course_grade, c.title AS course_title
           FROM lessons l
           JOIN courses c ON c.id = l.course_id
           WHERE COALESCE(TRIM(l.video_url), '') = ''
             AND (l.video_blob_key IS NULL OR TRIM(COALESCE(l.video_blob_key, '')) = '')
           ORDER BY l.course_id ASC, l.position ASC, l.id ASC`,
        ).all();

        const updVideoStmt = prep(db, "UPDATE lessons SET video_url = ?, duration_minutes = CASE WHEN COALESCE(duration_minutes, 0) <= 0 THEN 28 ELSE duration_minutes END WHERE id = ?");
        missingLessons.forEach((row, idx) => {
          const tKey = norm(String(row.title ?? ""));
          let matchedUrl = tKey ? manifestByNormTitle.get(tKey) : undefined;
          if (!matchedUrl && tKey.length >= 5) {
            for (const [k, v] of manifestByNormTitle.entries()) {
              if (k.includes(tKey) || tKey.includes(k)) {
                matchedUrl = v;
                break;
              }
            }
          }
          const gStr = `${row.course_grade ?? ""} ${row.course_title ?? ""}`;
          const gKey = gStr.includes("10") ? "10" : gStr.includes("11") ? "11" : "12";
          const pool = fallbackVideosByGrade[gKey]!;
          if (!matchedUrl && pool.length > 0) {
            matchedUrl = pool[(Number(row.position ?? idx) + idx) % pool.length];
          }
          if (matchedUrl) {
            updVideoStmt.run(matchedUrl, Number(row.id));
            summary.repairedCourseLessonsVideos++;
          }
        });
      }
    }

  } catch (e2) { recordHandledCatchV605(e2); }
  try {
    // 3. Bơm đầy đủ câu hỏi phân tầng (Mức 1 - 2 - 3) cho các bài học có < 6 câu hỏi trực tiếp
    //    (đặc biệt Khóa #18, Khóa #21 Vé 7 ngày và Khóa #31 V-SAT 20 đề)
    if (hasTbl(db, "lessons") && hasTbl(db, "questions") && hasTbl(db, "courses")) {
      const qCols = tblCols(db, "questions");
      if (qCols.has("lesson_id") && qCols.has("prompt") && qCols.has("option_a")) {
        const allLessons = prep(
          db,
          `SELECT l.id, l.course_id, l.title, l.position, c.title AS course_title, c.grade AS course_grade, COALESCE(c.target_segment, '') AS target_segment
           FROM lessons l
           JOIN courses c ON c.id = l.course_id
           WHERE COALESCE(c.status, 'published') = 'published'
           ORDER BY l.course_id ASC, l.position ASC, l.id ASC`,
        ).all();

        const hasLeq = hasTbl(db, "library_exam_questions") && hasTbl(db, "library_exams");
        const hasBq = hasTbl(db, "bank_questions");

        for (const les of allLessons) {
          const lid = Number(les.id);
          const curCnt = Number(
            prep(db, "SELECT COUNT(*) AS cnt FROM questions WHERE lesson_id = ?").get(lid)?.cnt ?? 0,
          );
          const v4Cnt = hasTbl(db, "lesson_bank_items")
            ? Number(prep(db, "SELECT COUNT(*) AS cnt FROM lesson_bank_items WHERE lesson_id = ?").get(lid)?.cnt ?? 0)
            : 0;
          if (curCnt >= 6 || v4Cnt >= 6) continue;

          const needed = 10 - curCnt;
          const candidates: Array<{
            prompt: string;
            opts: [string, string, string, string];
            correctIndex: number;
            explanation: string;
            topic: string;
          }> = [];

          // Ưu tiên rút từ đề V-SAT / thư viện đề tương ứng nếu bài học là đề thi (VD: VSAT-01..20 hoặc Vé 7 ngày)
          const vsatCodeMatch = /\b(VSAT-\d{2})\b/i.exec(String(les.title ?? ""));
          if (hasLeq && (vsatCodeMatch || String(les.target_segment).includes("vsat"))) {
            const examPrefix = vsatCodeMatch?.[1] ? `${vsatCodeMatch[1].toUpperCase()}:%` : "VSAT-%";
            const leqRows = prep(
              db,
              `SELECT q.prompt_tex, q.options_json, q.answer_tex, q.explanation_tex, q.section
               FROM library_exam_questions q
               JOIN library_exams e ON e.id = q.exam_id
               WHERE e.title LIKE ? AND q.question_type = 'multiple_choice'
               ORDER BY q.position ASC, q.id ASC
               LIMIT 12`,
            ).all(examPrefix);
            for (const rq of leqRows) {
              let parsedOpts: string[] = [];
              try {
                const arr = safeParseJsonV605(String(rq.options_json || "[]"));
                if (Array.isArray(arr)) parsedOpts = arr.map((x) => String(x ?? "").replace(/^\s*[A-D][.)]\s*/, "").trim());
              } catch {
                parsedOpts = [];
              }
              if (parsedOpts.length >= 4 && String(rq.prompt_tex ?? "").trim()) {
                const ans = String(rq.answer_tex ?? "A").trim().toUpperCase().replace(/[^A-D]/g, "")[0] ?? "A";
                candidates.push({
                  prompt: String(rq.prompt_tex).trim(),
                  opts: [parsedOpts[0]!, parsedOpts[1]!, parsedOpts[2]!, parsedOpts[3]!],
                  correctIndex: Math.max(0, "ABCD".indexOf(ans)),
                  explanation: String(rq.explanation_tex ?? "Áp dụng đúng công thức trọng tâm và kiểm tra điều kiện xác định."),
                  topic: String(rq.section || les.title || "Thực chiến V-SAT"),
                });
              }
            }
          }

          // Tiếp theo rút từ bank_questions theo khối lớp và tên bài học
          if (candidates.length < needed && hasBq) {
            const gHint = `${les.course_grade ?? ""} ${les.course_title ?? ""}`;
            const gradeLabel = gHint.includes("10") ? "Lớp 10" : gHint.includes("11") ? "Lớp 11" : "Lớp 12";
            const cleanTopic = String(les.title ?? "")
              .replace(/^(?:C\d+\s*·\s*)?(?:B\d+\.\s*)?/i, "")
              .trim();
            const bqRows = prep(
              db,
              `SELECT prompt_tex, options_json, answer_tex, explanation_tex, lesson
               FROM bank_questions
               WHERE question_type = 'multiple_choice'
                 AND (grade = ? OR grade = ?)
                 AND (lesson LIKE ? OR ? = '')
               ORDER BY COALESCE(level, 2) ASC, id DESC
               LIMIT 16`,
            ).all(gradeLabel, gradeLabel.replace("Lớp ", ""), `%${cleanTopic.slice(0, 18)}%`, cleanTopic);
            const fallbackBqRows =
              bqRows.length >= needed
                ? bqRows
                : prep(
                    db,
                    `SELECT prompt_tex, options_json, answer_tex, explanation_tex, lesson
                     FROM bank_questions
                     WHERE question_type = 'multiple_choice'
                       AND (grade = ? OR grade = ?)
                     ORDER BY id DESC
                     LIMIT 24`,
                  ).all(gradeLabel, gradeLabel.replace("Lớp ", ""));
            for (const rq of [...bqRows, ...fallbackBqRows]) {
              if (candidates.length >= needed) break;
              let parsedOpts: string[] = [];
              try {
                const arr = safeParseJsonV605(String(rq.options_json || "[]"));
                if (Array.isArray(arr)) parsedOpts = arr.map((x) => String(x ?? "").replace(/^\s*[A-D][.)]\s*/, "").trim());
              } catch {
                parsedOpts = [];
              }
              if (parsedOpts.length >= 4 && String(rq.prompt_tex ?? "").trim()) {
                const ans = String(rq.answer_tex ?? "A").trim().toUpperCase().replace(/[^A-D]/g, "")[0] ?? "A";
                candidates.push({
                  prompt: String(rq.prompt_tex).trim(),
                  opts: [parsedOpts[0]!, parsedOpts[1]!, parsedOpts[2]!, parsedOpts[3]!],
                  correctIndex: Math.max(0, "ABCD".indexOf(ans)),
                  explanation: String(rq.explanation_tex ?? "Biến đổi từng bước theo định nghĩa SGK Kết nối tri thức."),
                  topic: String(rq.lesson || les.title || gradeLabel),
                });
              }
            }
          }

          if (candidates.length > 0) {
            const nowQ = Date.now();
            const insCols = ["lesson_id", "prompt", "option_a", "option_b", "option_c", "option_d", "correct_index", "explanation", "topic", "position", "content_tier", "created_at"].filter(
              (c) => qCols.has(c),
            );
            const ph = insCols.map(() => "?").join(", ");
            const insStmt = prep(db, `INSERT INTO questions (${insCols.join(", ")}) VALUES (${ph})`);
            candidates.slice(0, needed).forEach((cand, idx) => {
              const rowMap: Record<string, unknown> = {
                lesson_id: lid,
                prompt: cand.prompt,
                option_a: cand.opts[0],
                option_b: cand.opts[1],
                option_c: cand.opts[2],
                option_d: cand.opts[3],
                correct_index: cand.correctIndex,
                explanation: cand.explanation,
                topic: cand.topic,
                position: curCnt + idx + 1,
                content_tier: idx >= 6 ? "advanced" : "basic",
                created_at: nowQ,
              };
              insStmt.run(...insCols.map((c) => rowMap[c]));
              summary.seededLessonQuestions++;
            });
          }
        }
      }
    }

  } catch (e3) { recordHandledCatchV605(e3); }
  try {
    // 4. Bơm Blueprint Phòng học 4 bước cho Gói V-SAT (#31 / target_segment='vsat_20') nếu đang rỗng
    if (hasTbl(db, "courses") && hasTbl(db, "lesson_v4_blueprints") && hasTbl(db, "lessons")) {
      const vsatCourse = prep(
        db,
        "SELECT id, title FROM courses WHERE COALESCE(target_segment, '') = 'vsat_20' OR title LIKE '%20 Đề Thực Chiến V-SAT%' LIMIT 1",
      ).get();
      if (vsatCourse?.id) {
        const vcid = Number(vsatCourse.id);
        if (hasTbl(db, "course_v4_meta")) {
          const hasMeta = prep(db, "SELECT course_id FROM course_v4_meta WHERE course_id = ? LIMIT 1").get(vcid);
          if (!hasMeta) {
            const mCols = tblCols(db, "course_v4_meta");
            if (mCols.has("course_id") && mCols.has("canonical_key")) {
              prep(
                db,
                `INSERT OR IGNORE INTO course_v4_meta (course_id, canonical_key, summary_four_lines_json, ai_scan_monthly_quota, weekly_schedule_label, default_include_chuyen_de, updated_at)
                 VALUES (?, 'vsat_2027', ?, 20, '3 đề/tuần', 1, ?)`,
              ).run(
                vcid,
                JSON.stringify([
                  "20 đề V-SAT chuẩn máy tính 150 điểm (Đúng/Sai 1-2-3-6đ, Ghép cột A–F, Trả lời ngắn).",
                  "Phòng Focus Mode 4 bước: Video chiến thuật, Khảo công thức nhanh & Luyện câu phân hóa.",
                  "Mở miễn phí trọn vẹn Đề VSAT-01; tự động phân tích lỗ hổng kiến thức sau từng đề.",
                  "Tương thích linh hoạt 3 chế độ: Chắc nền, Vượt trạm 120–150đ & Chỉ giải đề tốc độ.",
                ]),
                Date.now(),
              );
            }
          }
        }

        const existingBpCnt = Number(
          prep(db, "SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ?").get(vcid)?.cnt ?? 0,
        );
        if (existingBpCnt === 0) {
          const bpCols = tblCols(db, "lesson_v4_blueprints");
          const vLessons = prep(
            db,
            "SELECT id, title, position, video_url FROM lessons WHERE course_id = ? ORDER BY position ASC, id ASC",
          ).all(vcid);
          const now = Date.now();
          for (let idx = 0; idx < vLessons.length; idx++) {
            const vl = vLessons[idx]!;
            const lid = Number(vl.id);
            const pos = Number(vl.position || idx + 1);
            const lQs = hasTbl(db, "questions")
              ? prep(
                  db,
                  "SELECT id, prompt, option_a, option_b, option_c, option_d, correct_index, explanation FROM questions WHERE lesson_id = ? ORDER BY position ASC, id ASC LIMIT 12",
                ).all(lid)
              : [];
            const pack = lQs.map((q: any, qIdx: number) => ({
              id: Number(q.id),
              questionType: "multiple_choice",
              level: qIdx >= 7 ? 4 : qIdx >= 3 ? 2 : 1,
              promptTex: String(q.prompt ?? ""),
              options: [String(q.option_a ?? ""), String(q.option_b ?? ""), String(q.option_c ?? ""), String(q.option_d ?? "")],
              answerTex: String.fromCharCode(65 + Number(q.correct_index ?? 0)),
              explanationTex: String(q.explanation ?? ""),
            }));
            const insertMap: Record<string, unknown> = {
              course_id: vcid,
              lesson_id: lid,
              chapter_code: `VSAT_CH_${Math.ceil(pos / 5)}`,
              lesson_code: `VSAT27_L${String(pos).padStart(2, "0")}`,
              position: pos,
              title: String(vl.title ?? `Chuyên đề thực chiến V-SAT #${pos}`),
              video_url: String(vl.video_url ?? fallbackVideosByGrade["12"]?.[0] ?? ""),
              key_formulas_tex_json: JSON.stringify([
                "\\text{Thang V-SAT Toán} = 9\\times 6 + 6\\times 6 + 5\\times 6 + 5\\times 6 = 150\\text{ điểm}",
                "\\text{Đúng/Sai 4 ý V-SAT}: 1\\text{ ý}=1\\text{đ};\\ 2\\text{ ý}=2\\text{đ};\\ 3\\text{ ý}=3\\text{đ};\\ 4\\text{ ý}=6\\text{đ}",
                "\\text{Ghép cột 4 mệnh đề (A--F)}: 1{,}5\\text{ điểm/cặp đúng} \\Rightarrow \\text{tối đa } 6\\text{ điểm/câu}",
              ]),
              mandatory_pack_json: JSON.stringify(pack),
              status: "published",
              updated_at: now,
            };
            const validCols = Object.keys(insertMap).filter((c) => bpCols.has(c));
            if (validCols.includes("course_id") && validCols.includes("title")) {
              prep(
                db,
                `INSERT OR IGNORE INTO lesson_v4_blueprints (${validCols.join(", ")}) VALUES (${validCols.map(() => "?").join(", ")})`,
              ).run(...validCols.map((c) => insertMap[c]));
              summary.seededVsatBlueprints++;
            }
          }
        }
      }
    }

  } catch (e4) { recordHandledCatchV605(e4); }
  try {
    // 5. Chuẩn hóa Gói 20 Đề Digital SAT (#25 trên Live DB) giữ đúng 20 đề chuẩn SAT-01..20 (20 x 44 = 880 câu, sửa UNF-008 & NEW-0030)
    if (hasTbl(db, "courses") && hasTbl(db, "course_exam_items") && hasTbl(db, "library_exams")) {
      const satCourses = prep(
        db,
        "SELECT id FROM courses WHERE LOWER(COALESCE(target_segment, '')) LIKE '%sat%' AND LOWER(COALESCE(target_segment, '')) NOT LIKE '%vsat%' OR title LIKE '%Digital SAT%'",
      ).all();
      const canonicalSatExams = prep(
        db,
        `SELECT id, title FROM library_exams
         WHERE (UPPER(COALESCE(exam_type, '')) = 'TERM:SAT' OR title LIKE '%Digital SAT%' OR title LIKE 'SAT-%')
           AND COALESCE(owner_approved, 1) = 1
         ORDER BY id ASC`,
      ).all();
      // Lọc đúng 20 đề chuẩn 44 câu (ưu tiên đề có đúng 44 câu)
      const withCounts = canonicalSatExams.map((ex: any) => {
        const cnt = hasTbl(db, "library_exam_questions")
          ? Number(prep(db, "SELECT COUNT(*) AS cnt FROM library_exam_questions WHERE exam_id = ?").get(ex.id)?.cnt ?? 0)
          : 44;
        return { id: Number(ex.id), title: String(ex.title ?? ""), cnt };
      });
      const exact44 = withCounts.filter((e) => e.cnt === 44);
      const chosen20 = (exact44.length >= 20 ? exact44.slice(0, 20) : withCounts.slice(0, 20));
      if (chosen20.length === 20) {
        const keepIds = new Set(chosen20.map((e) => e.id));
        for (const sc of satCourses) {
          const scid = Number(sc.id);
          const existingSlots = prep(db, "SELECT id, library_exam_id FROM course_exam_items WHERE course_id = ?").all(scid);
          if (existingSlots.length > 20 || existingSlots.some((s: any) => s.library_exam_id && !keepIds.has(Number(s.library_exam_id)))) {
            prep(db, "DELETE FROM course_exam_items WHERE course_id = ?").run(scid);
            const ceiCols = tblCols(db, "course_exam_items");
            chosen20.forEach((ex, idx) => {
              const nowCei = Date.now();
              const rowMap: Record<string, unknown> = {
                course_id: scid,
                slot_number: idx + 1,
                library_exam_id: ex.id,
                title_override: ex.title,
                exam_flavor: "sat_math",
                duration_minutes: 70,
                is_free_preview: idx === 0 ? 1 : 0,
                created_at: nowCei,
                updated_at: nowCei,
              };
              const validCols = Object.keys(rowMap).filter((c) => ceiCols.has(c));
              prep(
                db,
                `INSERT INTO course_exam_items (${validCols.join(", ")}) VALUES (${validCols.map(() => "?").join(", ")})`,
              ).run(...validCols.map((c) => rowMap[c]));
            });
            summary.reconciledSatCourseExamItems++;
          }
        }
      }
    }

  } catch (e5) { recordHandledCatchV605(e5); }
  try {
    // 6. Quét & escape ký hiệu đô-la Mỹ (`$12`, `$45.50`) trong đề Digital SAT (library_exam_questions) sửa NEW-0732..0743
    if (hasTbl(db, "library_exam_questions")) {
      const leqRows = prep(
        db,
        "SELECT id, prompt_tex, options_json, explanation_tex FROM library_exam_questions WHERE prompt_tex LIKE '%$%' OR options_json LIKE '%$%'",
      ).all();
      const updStmt = prep(
        db,
        "UPDATE library_exam_questions SET prompt_tex = ?, options_json = ?, explanation_tex = ? WHERE id = ?",
      );
      for (const r of leqRows) {
        const pFix = sanitizeEnglishCurrencyDollarsV606(String(r.prompt_tex ?? ""));
        const eFix = sanitizeEnglishCurrencyDollarsV606(String(r.explanation_tex ?? ""));
        let optChanged = false;
        let nextOptsJson = String(r.options_json ?? "[]");
        try {
          const arr = safeParseJsonV605(nextOptsJson);
          if (Array.isArray(arr)) {
            const fixedArr = arr.map((item) => {
              if (typeof item !== "string") return item;
              const oFix = sanitizeEnglishCurrencyDollarsV606(item);
              if (oFix.changed) optChanged = true;
              return oFix.text;
            });
            if (optChanged) nextOptsJson = JSON.stringify(fixedArr);
          }
        } catch (_e) {
          recordHandledCatchV605(_e);
        }
        if (pFix.changed || optChanged || eFix.changed) {
          updStmt.run(pFix.text, nextOptsJson, eFix.text, Number(r.id));
          summary.escapedCurrencyExamQuestions++;
        }
      }
    }
  } catch (err) {
    recordHandledCatchV605(err);
  }

  return summary;
}
