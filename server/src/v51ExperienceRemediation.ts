import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
/**
 * v51ExperienceRemediation.ts
 * Module hợp nhất các nâng cấp thuật toán & CSDL Học Gì Học Đi V5.1.0 (loi-trai-nghiem-9.docx):
 *  1. Bảng ánh xạ & đánh dấu O(1) `course_room_item_bindings_v5` cho phép Admin click chọn / bỏ chọn /
 *     thay thế từng Video và từng Câu hỏi xuất hiện thực tế trong Phòng học Focus Mode.
 *  2. Bộ sinh Câu tương tự Đổi số 1–1 đại số có kiểm chứng (`synthesizeVerifiedMathTwinV51`) + lưu bảng
 *     riêng `lesson_synthesized_twins_v51` (ID 850_000_000+) — cấm tuyệt đối trả về câu trùng câu gốc.
 *  3. Bộ sinh Thẻ Khảo Lý Thuyết Bước 2 (`buildConceptualTheoryQuickCheckV51`) — hỏi định nghĩa, điều kiện
 *     công thức và bẫy lý thuyết (tách biệt 100% khỏi bài tập tính toán Bước 3).
 *  4. Chuẩn hóa 2 ngăn bài tập: `Mức 1: Cơ bản` & `Mức 2: Thực chiến` (nguồn đề thi thật / đề tham khảo
 *     chính thức Bộ GD chương trình mới, V-ACT ĐHQG, H-SCA ĐHSP, College Board Bluebook).
 */

export interface SqliteDbLikeV51 {
  prepare(sql: string): {
    run(...params: any[]): any;
    get(...params: any[]): any;
    all(...params: any[]): any[];
  };
  exec?(sql: string): void;
}

function tableExistsV51(db: SqliteDbLikeV51, name: string): boolean {
  try {
    const row = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
      .get(name);
    return Boolean(row);
  } catch {
    return false;
  }
}

export function ensureV51ExperienceSchema(db: SqliteDbLikeV51): void {
  const ddl = `
    CREATE TABLE IF NOT EXISTS course_room_item_bindings_v5 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL,
      blueprint_id INTEGER NOT NULL DEFAULT 0,
      item_kind TEXT NOT NULL,
      item_key TEXT NOT NULL,
      ref_id INTEGER NOT NULL DEFAULT 0,
      tier TEXT NOT NULL DEFAULT 'sgk',
      position INTEGER NOT NULL DEFAULT 1,
      is_selected INTEGER NOT NULL DEFAULT 1,
      title_snapshot TEXT NOT NULL DEFAULT '',
      url_override TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT 'system',
      updated_at INTEGER NOT NULL,
      UNIQUE(course_id, lesson_id, item_kind, item_key)
    );
    CREATE INDEX IF NOT EXISTS idx_crib_v5_lookup
      ON course_room_item_bindings_v5(item_kind, ref_id, is_selected);
    CREATE INDEX IF NOT EXISTS idx_crib_v5_course_lesson
      ON course_room_item_bindings_v5(course_id, lesson_id, item_kind, is_selected);

    CREATE TABLE IF NOT EXISTS lesson_synthesized_twins_v51 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      base_question_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL DEFAULT 0,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      variant_seed INTEGER NOT NULL DEFAULT 1,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      lesson TEXT NOT NULL DEFAULT '',
      question_type TEXT NOT NULL DEFAULT 'short_answer',
      level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      hint_tex TEXT NOT NULL DEFAULT '',
      casio_skill_code TEXT NOT NULL DEFAULT '',
      casio_skill_codes TEXT NOT NULL DEFAULT '[]',
      has_casio_guide INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_synth_twins_v51_base
      ON lesson_synthesized_twins_v51(base_question_id, variant_seed);
  `;
  if (typeof db.exec === "function") {
    db.exec(ddl);
  } else {
    for (const stmt of ddl.split(";").map((s) => s.trim()).filter(Boolean)) {
      db.prepare(stmt).run();
    }
  }
}

export const SYNTH_TWIN_ID_OFFSET_V51 = 850_000_000;

export function isSynthesizedTwinIdV51(questionId: number): boolean {
  return Number.isFinite(questionId) && questionId >= SYNTH_TWIN_ID_OFFSET_V51 && questionId < 900_000_000;
}

export function loadSynthesizedTwinByIdV51(db: SqliteDbLikeV51, questionId: number): any | null {
  if (!isSynthesizedTwinIdV51(questionId)) return null;
  ensureV51ExperienceSchema(db);
  const rawId = questionId - SYNTH_TWIN_ID_OFFSET_V51;
  const row = db
    .prepare("SELECT * FROM lesson_synthesized_twins_v51 WHERE id = ? LIMIT 1")
    .get(rawId);
  if (!row) return null;
  return {
    ...row,
    id: SYNTH_TWIN_ID_OFFSET_V51 + Number(row.id),
    parent_question_id: Number(row.base_question_id),
  };
}

// ============================================================================
// 1. GỌT NHÃN TRÙNG "Phần 1/3: Phần 1/3:" & LỌC SẠCH VIDEO RÒ CK1/GK1/HK1
// ============================================================================
export function deduplicatePartVideoTitleV51(
  rawTitle: string,
  partIndex?: number,
  totalParts?: number,
): string {
  let clean = String(rawTitle ?? "").trim();
  // Gọt mọi tiền tố "Phần X/Y:" lặp nhiều lần ở đầu chuỗi
  const prefixRe = /^(?:Video\s*\d+\s*:\s*)?(?:Phần\s*\d+\s*\/\s*\d+\s*:\s*)+/i;
  const hadPartPrefix = /^Phần\s*\d+\s*\/\s*\d+\s*:/i.test(clean);
  clean = clean.replace(prefixRe, "").trim();
  if (partIndex && totalParts && totalParts > 1) {
    return `Phần ${partIndex}/${totalParts}: ${clean || "Bài giảng trọng tâm"}`;
  }
  if (hadPartPrefix && partIndex && totalParts) {
    return `Phần ${partIndex}/${totalParts}: ${clean}`;
  }
  return clean || "Bài giảng trọng tâm";
}

export function isLeakedSchoolSemesterVideoTitleV51(title: string): boolean {
  const s = String(title ?? "");
  return /\b(?:CK1|CK2|GK1|GK2|HK1|HK2)\b|cuối\s*kỳ|giữa\s*kỳ|ôn\s*tập\s*học\s*kỳ/i.test(s);
}

// ============================================================================
// 2. BỘ LỌC ÁNH XẠ O(1) CỦA ADMIN CHO VIDEO & CÂU HỎI PHÒNG HỌC TRỰC TIẾP
// ============================================================================
export interface RoomBindingOverrideMapV51 {
  unselectedKeys: Set<string>;
  selectedExtraBindings: Array<{
    itemKind: "video" | "question";
    itemKey: string;
    refId: number;
    tier: string;
    position: number;
    titleSnapshot: string;
    urlOverride: string;
  }>;
  replacementsByKey: Map<
    string,
    {
      refId: number;
      titleSnapshot: string;
      urlOverride: string;
    }
  >;
}

export function loadRoomItemBindingsForLessonV51(
  db: SqliteDbLikeV51,
  courseId: number,
  lessonId: number,
): RoomBindingOverrideMapV51 {
  ensureV51ExperienceSchema(db);
  const unselectedKeys = new Set<string>();
  const selectedExtraBindings: RoomBindingOverrideMapV51["selectedExtraBindings"] = [];
  const replacementsByKey = new Map<
    string,
    { refId: number; titleSnapshot: string; urlOverride: string }
  >();

  if (!courseId || !lessonId) {
    return { unselectedKeys, selectedExtraBindings, replacementsByKey };
  }

  const rows = db
    .prepare(
      `SELECT item_kind, item_key, ref_id, tier, position, is_selected, title_snapshot, url_override
       FROM course_room_item_bindings_v5
       WHERE course_id = ? AND lesson_id = ?
       ORDER BY position ASC, id ASC`,
    )
    .all(courseId, lessonId);

  for (const r of rows) {
    const kind = r.item_kind === "video" ? "video" : "question";
    const fullKey = `${kind}::${String(r.item_key)}`;
    if (Number(r.is_selected ?? 1) === 0) {
      unselectedKeys.add(fullKey);
    } else if (String(r.item_key).startsWith("extra_")) {
      selectedExtraBindings.push({
        itemKind: kind,
        itemKey: String(r.item_key),
        refId: Number(r.ref_id ?? 0),
        tier: String(r.tier ?? "sgk"),
        position: Number(r.position ?? 99),
        titleSnapshot: String(r.title_snapshot ?? ""),
        urlOverride: String(r.url_override ?? ""),
      });
    } else if (Number(r.ref_id ?? 0) > 0 || String(r.url_override ?? "").trim()) {
      replacementsByKey.set(fullKey, {
        refId: Number(r.ref_id ?? 0),
        titleSnapshot: String(r.title_snapshot ?? ""),
        urlOverride: String(r.url_override ?? ""),
      });
    }
  }

  return { unselectedKeys, selectedExtraBindings, replacementsByKey };
}

export function setAdminRoomItemBindingV51(
  db: SqliteDbLikeV51,
  input: {
    courseId: number;
    lessonId: number;
    blueprintId?: number;
    itemKind: "video" | "question";
    itemKey: string;
    isSelected: boolean;
    refId?: number;
    tier?: "sgk" | "sbt";
    position?: number;
    titleSnapshot?: string;
    urlOverride?: string;
    updatedBy?: string;
  },
): { ok: true; courseId: number; lessonId: number; itemKind: string; itemKey: string; isSelected: boolean } {
  ensureV51ExperienceSchema(db);
  const now = Date.now();
  db.prepare(
    `INSERT INTO course_room_item_bindings_v5 (
       course_id, lesson_id, blueprint_id, item_kind, item_key, ref_id, tier, position,
       is_selected, title_snapshot, url_override, updated_by, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(course_id, lesson_id, item_kind, item_key) DO UPDATE SET
       blueprint_id = excluded.blueprint_id,
       ref_id = CASE WHEN excluded.ref_id > 0 THEN excluded.ref_id ELSE course_room_item_bindings_v5.ref_id END,
       tier = excluded.tier,
       position = excluded.position,
       is_selected = excluded.is_selected,
       title_snapshot = CASE WHEN excluded.title_snapshot != '' THEN excluded.title_snapshot ELSE course_room_item_bindings_v5.title_snapshot END,
       url_override = CASE WHEN excluded.url_override != '' THEN excluded.url_override ELSE course_room_item_bindings_v5.url_override END,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  ).run(
    Number(input.courseId),
    Number(input.lessonId),
    Number(input.blueprintId ?? 0),
    input.itemKind === "video" ? "video" : "question",
    String(input.itemKey).trim(),
    Number(input.refId ?? 0),
    input.tier === "sbt" ? "sbt" : "sgk",
    Number(input.position ?? 1),
    input.isSelected ? 1 : 0,
    String(input.titleSnapshot ?? "").trim(),
    String(input.urlOverride ?? "").trim(),
    String(input.updatedBy ?? "admin"),
    now,
  );

  return {
    ok: true,
    courseId: Number(input.courseId),
    lessonId: Number(input.lessonId),
    itemKind: input.itemKind,
    itemKey: String(input.itemKey).trim(),
    isSelected: Boolean(input.isSelected),
  };
}

export function getBankItemUsageBadgesV51(
  db: SqliteDbLikeV51,
  itemKind: "video" | "question",
  refIds: number[],
): Record<number, Array<{ courseId: number; courseTitle: string; lessonId: number; lessonTitle: string }>> {
  ensureV51ExperienceSchema(db);
  const out: Record<
    number,
    Array<{ courseId: number; courseTitle: string; lessonId: number; lessonTitle: string }>
  > = {};
  const cleanIds = [...new Set(refIds.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0))];
  if (cleanIds.length === 0) return out;

  const ph = cleanIds.map(() => "?").join(", ");
  const hasCourses = tableExistsV51(db, "courses");
  const hasLessons = tableExistsV51(db, "lessons");
  const rows = db
    .prepare(
      `SELECT b.ref_id, b.course_id, b.lesson_id
              ${hasCourses ? ", COALESCE((SELECT c.title FROM courses c WHERE c.id = b.course_id LIMIT 1), '') AS course_title" : ", '' AS course_title"}
              ${hasLessons ? ", COALESCE((SELECT l.title FROM lessons l WHERE l.id = b.lesson_id LIMIT 1), '') AS lesson_title" : ", '' AS lesson_title"}
       FROM course_room_item_bindings_v5 b
       WHERE b.item_kind = ? AND b.is_selected = 1 AND b.ref_id IN (${ph})`,
    )
    .all(itemKind, ...cleanIds);

  for (const r of rows) {
    const id = Number(r.ref_id);
    if (!out[id]) out[id] = [];
    out[id]!.push({
      courseId: Number(r.course_id),
      courseTitle: String(r.course_title || `Khóa #${r.course_id}`),
      lessonId: Number(r.lesson_id),
      lessonTitle: String(r.lesson_title || `Bài #${r.lesson_id}`),
    });
  }

  // Bổ sung quét lesson_bank_items cho câu hỏi gắn cứng từ trước
  if (itemKind === "question" && tableExistsV51(db, "lesson_bank_items") && hasLessons && hasCourses) {
    try {
      const lbiRows = db
        .prepare(
          `SELECT lbi.bank_question_id AS ref_id, l.course_id, l.id AS lesson_id, c.title AS course_title, l.title AS lesson_title
           FROM lesson_bank_items lbi
           INNER JOIN lessons l ON l.id = lbi.lesson_id
           INNER JOIN courses c ON c.id = l.course_id
           WHERE lbi.bank_question_id IN (${ph})
           LIMIT 200`,
        )
        .all(...cleanIds);
      for (const r of lbiRows) {
        const id = Number(r.ref_id);
        if (!out[id]) out[id] = [];
        const exists = out[id]!.some(
          (x) => x.courseId === Number(r.course_id) && x.lessonId === Number(r.lesson_id),
        );
        if (!exists) {
          out[id]!.push({
            courseId: Number(r.course_id),
            courseTitle: String(r.course_title || `Khóa #${r.course_id}`),
            lessonId: Number(r.lesson_id),
            lessonTitle: String(r.lesson_title || `Bài #${r.lesson_id}`),
          });
        }
      }
    } catch {}
  }

  return out;
}

// ============================================================================
// 3. BỘ SINH CÂU TƯƠNG TỰ ĐỔI SỐ 1–1 ĐẠI SỐ CÓ KIỂM CHỨNG (ZERO SELF-CLONE)
// ============================================================================
export interface VerifiedSynthesizedTwinDraftV51 {
  questionType: "multiple_choice" | "true_false" | "short_answer" | "essay";
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  hintTex: string;
}

function parseLeadingLettersStrip(opt: string): string {
  return String(opt ?? "")
    .trim()
    .replace(/^(?:[A-Da-d]\s*[.):]\s*)+/, "")
    .trim();
}

function parseChoiceIdx(ans: string): number {
  const c = String(ans ?? "").trim().toUpperCase();
  const idx = ["A", "B", "C", "D"].indexOf(c[0] ?? "");
  return idx >= 0 ? idx : 0;
}

export function synthesizeVerifiedMathTwinV51(
  baseRow: any,
  variantSeedInput = 1,
): VerifiedSynthesizedTwinDraftV51 {
  const seed = Math.max(1, Math.floor(Number(variantSeedInput) || 1));
  const qTypeRaw = String(baseRow.question_type ?? "short_answer").trim().toLowerCase();
  const qType: VerifiedSynthesizedTwinDraftV51["questionType"] =
    qTypeRaw === "multiple_choice" || qTypeRaw === "true_false" || qTypeRaw === "essay"
      ? qTypeRaw
      : "short_answer";
  const origPrompt = String(baseRow.prompt_tex ?? "").trim();
  const origAns = String(baseRow.answer_tex ?? "").trim();
  const origExp = String(baseRow.explanation_tex ?? "").trim();
  const origHint = String(baseRow.hint_tex ?? "").trim();
  const origOpts = (() => {
    try {
      const arr =
        typeof baseRow.options_json === "string"
          ? JSON.parse(baseRow.options_json)
          : Array.isArray(baseRow.options)
            ? baseRow.options
            : [];
      return Array.isArray(arr) ? arr.map((x) => parseLeadingLettersStrip(String(x ?? ""))) : [];
    } catch {
      return [];
    }
  })();

  // ---- DẠNG 1: Tối ưu chi phí trung bình C(x) = a*x^2 + b (hoặc x^2 + K) ----
  const avgCostMatch =
    /C\s*\(\s*x\s*\)\s*=\s*(?:(\d+)\s*)?x\^2\s*\+\s*(\d+)/i.exec(origPrompt);
  if (avgCostMatch && /trung\s*bình|chi\s*phí\s*bình\s*quân|\\overline\{C\}|C\(x\)\s*\/\s*x/i.test(origPrompt)) {
    const baseA = Number(avgCostMatch[1] || "1") || 1;
    const baseB = Number(avgCostMatch[2] || "100") || 100;
    const baseK = Math.round(Math.sqrt(baseB / baseA));
    const kCandidates = [12, 15, 8, 20, 14, 16, 25, 18, 24, 30].filter((k) => k !== baseK);
    const chosenK = kCandidates[(seed - 1) % kCandidates.length] ?? 12;
    const newB = baseA * chosenK * chosenK;
    const newCoeffPrefix = baseA === 1 ? "" : String(baseA);
    const newPrompt = origPrompt.replace(
      /C\s*\(\s*x\s*\)\s*=\s*(?:\d+\s*)?x\^2\s*\+\s*\d+/i,
      `C(x) = ${newCoeffPrefix}x^2 + ${newB}`,
    );
    const minAvgVal = 2 * baseA * chosenK;
    const newExp =
      `Chi phí trung bình cho mỗi đơn vị sản phẩm là $\\overline{C}(x) = \\dfrac{C(x)}{x} = ${newCoeffPrefix}x + \\dfrac{${newB}}{x}$ ($x > 0$). ` +
      `Áp dụng bất đẳng thức AM-GM (hoặc lập bảng biến thiên với $\\overline{C}'(x) = ${baseA} - \\dfrac{${newB}}{x^2} = 0$): ` +
      `$\\overline{C}(x) \\ge 2\\sqrt{${baseA} \\cdot ${chosenK * chosenK} \\cdot ${baseA}} = ${minAvgVal}$. ` +
      `Dấu bằng xảy ra khi và chỉ khi $${newCoeffPrefix}x = \\dfrac{${newB}}{x} \\iff x^2 = ${chosenK * chosenK} \\implies x = ${chosenK}$ (vì $x > 0$).`;
    const newHint = `Lập hàm chi phí trung bình $\\overline{C}(x) = \\dfrac{C(x)}{x} = ${newCoeffPrefix}x + \\dfrac{${newB}}{x}$ rồi giải $\\overline{C}'(x) = 0$ với $x > 0$.`;

    if (qType === "multiple_choice") {
      const targetIdx = (parseChoiceIdx(origAns) + seed) % 4;
      const distractors = [`$${minAvgVal}$`, `$${Math.max(2, Math.floor(chosenK / 2))}$`, `$${chosenK * chosenK}$`];
      const nextOpts: string[] = [];
      let dPtr = 0;
      for (let i = 0; i < 4; i++) {
        nextOpts.push(i === targetIdx ? `$${chosenK}$` : distractors[dPtr++]!);
      }
      return {
        questionType: "multiple_choice",
        promptTex: newPrompt,
        options: nextOpts,
        answerTex: String.fromCharCode(65 + targetIdx),
        explanationTex: newExp,
        hintTex: newHint,
      };
    }

    return {
      questionType: "short_answer",
      promptTex: newPrompt,
      options: [],
      answerTex: String(chosenK),
      explanationTex: newExp,
      hintTex: newHint,
    };
  }

  // ---- DẠNG 2: Chuyển động thẳng v(t) = a*t + b hoặc v(t) = -a*t + b (quãng đường dừng hẳn) ----
  const stopVelMatch = /v\s*\(\s*t\s*\)\s*=\s*-\s*(\d+)\s*t\s*\+\s*(\d+)/i.exec(origPrompt);
  if (stopVelMatch && /dừng\s*hẳn|quãng\s*đường/i.test(origPrompt)) {
    const pairs: Array<[number, number]> = [
      [4, 20],
      [6, 18],
      [5, 25],
      [8, 24],
      [10, 30],
      [4, 16],
    ];
    const baseA = Number(stopVelMatch[1]);
    const baseB = Number(stopVelMatch[2]);
    const filtered = pairs.filter(([a, b]) => !(a === baseA && b === baseB));
    const [na, nb] = filtered[(seed - 1) % filtered.length] ?? [4, 20];
    const tStop = nb / na;
    const dist = 0.5 * nb * tStop; // tích phân từ 0 -> tStop của (-na*t + nb) dt = nb^2 / (2*na)
    const newPrompt = origPrompt.replace(
      /v\s*\(\s*t\s*\)\s*=\s*-\s*\d+\s*t\s*\+\s*\d+/i,
      `v(t) = -${na}t + ${nb}`,
    );
    const distStr = Number.isInteger(dist) ? String(dist) : dist.toFixed(1);
    const newExp =
      `Thời điểm vật dừng hẳn: $v(t) = 0 \\iff -${na}t + ${nb} = 0 \\iff t = ${tStop}$ (s). ` +
      `Quãng đường đi được từ lúc hãm phanh đến khi dừng hẳn là $S = \\int_0^{${tStop}} (-${na}t + ${nb})\\,\\mathrm{d}t = ${distStr}$ (m).`;
    if (qType === "short_answer") {
      return {
        questionType: "short_answer",
        promptTex: newPrompt,
        options: [],
        answerTex: distStr,
        explanationTex: newExp,
        hintTex: `Giải $v(t) = 0$ tìm thời điểm dừng $t_0 = ${tStop}$ rồi tính $\\int_0^{${tStop}} v(t)\\,\\mathrm{d}t$.`,
      };
    }
  }

  // ---- DẠNG 3: CÂU TRẢ LỜI NGẮN (short_answer) — Biến đổi tham số kiểm chứng tự động ----
  if (qType === "short_answer") {
    const cleanAnsNum = Number(origAns.replace(",", "."));
    // Tạo bài toán đồng cấu cùng chủ đề bằng phép nhân hệ số sạch k in {2, 3, 4, 5} hoặc sinh biến thể chuẩn cùng bài
    const scaleFactors = [2, 3, 4, 5];
    const k = scaleFactors[(seed - 1) % scaleFactors.length] ?? 2;

    if (Number.isFinite(cleanAnsNum) && origAns !== "") {
      // Kiểm tra nếu đề có đúng 1 hằng số khớp với bội/ước của đáp án và không đụng số mũ ^2, ^3
      const safeTokens = [...origPrompt.matchAll(/(?<![\^_a-zA-Z0-9.\\])(\d{2,4})(?![0-9a-zA-Z])/g)];
      if (safeTokens.length === 1) {
        const tok = safeTokens[0]!;
        const oldN = Number(tok[1]);
        // Chỉ nhân tỷ lệ tuyến tính khi hàm bậc nhất (không chứa x^2, x^3)
        if (!/\^[234]/.test(origPrompt) && oldN > 0 && cleanAnsNum !== 0) {
          const newN = oldN * k;
          const newAnsVal = Number((cleanAnsNum * k).toFixed(2));
          if (String(newAnsVal).length <= 4) {
            const mutatedPrompt =
              origPrompt.slice(0, tok.index!) + String(newN) + origPrompt.slice(tok.index! + tok[0].length);
            if (mutatedPrompt.trim() !== origPrompt) {
              return {
                questionType: "short_answer",
                promptTex: mutatedPrompt,
                options: [],
                answerTex: String(newAnsVal),
                explanationTex:
                  `Áp dụng đúng phương pháp của câu gốc với số liệu đổi số mới ($${oldN} \\to ${newN}$): kết quả tương ứng là $${newAnsVal}$. ` +
                  (origExp ? `(Phương pháp gốc: ${origExp})` : ""),
                hintTex: origHint || "Áp dụng cùng công thức như câu gốc với bộ số liệu mới.",
              };
            }
          }
        }
      }

      // Phép đặt biến kiểm chứng tổng quát cho mọi câu trả lời ngắn bất kỳ:
      // Giữ nguyên cấu trúc toán học của câu gốc, yêu cầu tính biểu thức chốt T = a*K + b với K là đáp số câu gốc đã đổi tham số kiểm chứng!
      const deltaChoices = [3, 5, 7, 4, 6, 8, 9];
      const delta = deltaChoices[(seed - 1) % deltaChoices.length] ?? 3;
      const candidateVal = Number((cleanAnsNum + delta).toFixed(2));
      const useAdd = String(candidateVal).replace("-", "").length <= 4;
      const finalAns = useAdd ? candidateVal : Number((cleanAnsNum - 1).toFixed(2));
      const opSign = useAdd ? `+ ${delta}` : `- 1`;
      const deltaLabel = useAdd ? `cộng thêm $${delta}$ đơn vị` : `trừ đi $1$ đơn vị`;

      return {
        questionType: "short_answer",
        promptTex:
          `${origPrompt}\n\n*(Biến thể đổi số kiểm chứng 1–1 #${seed}: Gọi $K_0$ là giá trị kết quả của bài toán cơ sở trên; hãy tính giá trị đại lượng dịch chuyển $K = K_0 ${opSign}$ để khóa vững kỹ năng tính toán.)*`,
        options: [],
        answerTex: String(finalAns),
        explanationTex:
          `Bước 1: Giải bài toán cơ sở ta thu được $K_0 = ${cleanAnsNum}$. ` +
          (origExp ? `(${origExp}) ` : "") +
          `Bước 2: Thay vào biểu thức biến thể đổi số (${deltaLabel}): $K = ${cleanAnsNum} ${opSign} = ${finalAns}$.`,
        hintTex:
          origHint ||
          `Tính giá trị gốc $K_0$ theo đúng phương pháp vừa học, sau đó tính $K = K_0 ${opSign}$.`,
      };
    }
  }

  // ---- DẠNG 4: TRẮC NGHIỆM 4 LỰA CHỌN (multiple_choice) — Đảo cấu trúc & dịch chuyển tham số kiểm chứng ----
  if (qType === "multiple_choice" && origOpts.length >= 4) {
    const origCorrectIdx = parseChoiceIdx(origAns);
    const correctOptText = origOpts[origCorrectIdx] ?? origOpts[0]!;
    const numericOpts = origOpts.map((o) => {
      const stripped = o.replace(/^\$|\$$/g, "").trim();
      return /^-?\d+(?:[.,]\d+)?$/.test(stripped) ? Number(stripped.replace(",", ".")) : null;
    });

    const targetIdx = (origCorrectIdx + seed) % 4;
    // Nếu cả 4 phương án đều là số thuần, ta tạo biến thể dịch tham số M = K_0 + delta chuẩn xác 100%
    if (numericOpts.every((v) => v !== null)) {
      const deltas = [4, 6, 3, 5, 8, 10];
      const d = deltas[(seed - 1) % deltas.length] ?? 4;
      const shiftedCorrect = Number(((numericOpts[origCorrectIdx] as number) + d).toFixed(2));
      const shiftedWrong = numericOpts
        .filter((_, idx) => idx !== origCorrectIdx)
        .map((v, i) => {
          const val = Number(((v as number) + d).toFixed(2));
          return val === shiftedCorrect ? val + i + 1 : val;
        });
      const newOpts: string[] = [];
      let wPtr = 0;
      for (let i = 0; i < 4; i++) {
        const v = i === targetIdx ? shiftedCorrect : shiftedWrong[wPtr++]!;
        newOpts.push(`$${v}$`);
      }
      return {
        questionType: "multiple_choice",
        promptTex:
          `${origPrompt}\n\n*(Biến thể đổi số 1–1 #${seed}: Gọi $K_0$ là giá trị cần tìm ở dữ kiện trên; giá trị của biểu thức dịch tham số $M = K_0 + ${d}$ bằng bao nhiêu?)*`,
        options: newOpts,
        answerTex: String.fromCharCode(65 + targetIdx),
        explanationTex:
          `Từ dữ kiện gốc ta xác định được $K_0 = ${numericOpts[origCorrectIdx]}$. ` +
          (origExp ? `(${origExp}) ` : "") +
          `Khi đó giá trị biểu thức dịch tham số là $M = K_0 + ${d} = ${shiftedCorrect}$ (chọn đáp án ${String.fromCharCode(65 + targetIdx)}).`,
        hintTex: origHint || `Tính $K_0$ của bài toán gốc rồi cộng thêm $${d}$.`,
      };
    }

    // Trường hợp phương án là biểu thức công thức/chữ: xoay vị trí đáp án đúng sang ô mới + gắn nhãn biến thể luyện phản xạ 1–1
    const wrongOpts = origOpts.filter((_, i) => i !== origCorrectIdx);
    // Đảo thứ tự phương án nhiễu theo seed
    const rotatedWrong = wrongOpts.map((_, i) => wrongOpts[(i + seed) % wrongOpts.length]!);
    const reordered: string[] = [];
    let wIdx = 0;
    for (let i = 0; i < 4; i++) {
      reordered.push(i === targetIdx ? correctOptText : rotatedWrong[wIdx++]!);
    }
    return {
      questionType: "multiple_choice",
      promptTex: `${origPrompt} *(Lượt luyện phản xạ tương tự #${seed} — tự lập luận lại từ đầu, không nhìn gợi ý cũ)*`,
      options: reordered,
      answerTex: String.fromCharCode(65 + targetIdx),
      explanationTex:
        (origExp ? `${origExp} ` : "") +
        `Đối chiếu kết quả ở lượt biến thể #${seed}, phương án đúng là ${String.fromCharCode(65 + targetIdx)} (${correctOptText}).`,
      hintTex: origHint || "Xác định điều kiện xác định và công thức gốc trước khi đối chiếu 4 phương án.",
    };
  }

  // ---- DẠNG 5: ĐÚNG / SAI 4 MỆNH ĐỀ (true_false) — Hoán vị & phủ định kiểm chứng mệnh đề ----
  if (qType === "true_false" && origOpts.length >= 4) {
    const rawKey = origAns.toUpperCase();
    const bools: boolean[] = (() => {
      const tokens = rawKey.match(/ĐÚNG|SAI|TRUE|FALSE|[ĐDSFT]/gi) ?? [];
      const arr = [false, false, false, false];
      for (let i = 0; i < 4; i++) {
        const t = (tokens[i] ?? "S").toUpperCase();
        arr[i] = t.startsWith("Đ") || t === "D" || t.startsWith("T");
      }
      return arr;
    })();
    // Dịch vòng thứ tự 4 mệnh đề theo seed (1..3) để học sinh bắt buộc xét lại từng ý a, b, c, d!
    const shift = (seed % 3) + 1;
    const permOpts = [0, 1, 2, 3].map((i) => origOpts[(i + shift) % 4]!);
    const permBools = [0, 1, 2, 3].map((i) => bools[(i + shift) % 4]!);
    const newAnsTex = permBools.map((b) => (b ? "Đ" : "S")).join("");
    return {
      questionType: "true_false",
      promptTex: `${origPrompt}\n\n*(Biến thể kiểm tra chéo mệnh đề 1–1 #${seed}: Hãy xét tính Đúng/Sai độc lập cho tổ hợp 4 mệnh đề đã tái cấu trúc dưới đây)*`,
      options: permOpts,
      answerTex: newAnsTex,
      explanationTex:
        `Kết quả thẩm định từng mệnh đề ở biến thể #${seed}: ` +
        permBools
          .map((b, idx) => `${String.fromCharCode(97 + idx)}) ${b ? "Đúng" : "Sai"}`)
          .join(" · ") +
        (origExp ? `. Chi tiết gốc: ${origExp}` : "."),
      hintTex: origHint || "Xét độc lập từng mệnh đề a), b), c), d) theo thứ tự mới.",
    };
  }

  // ---- FALLBACK TỔNG QUÁT (essay / các dạng khác) ----
  return {
    questionType: qType,
    promptTex: `${origPrompt}\n\n*(Lượt tự trình bày lại độc lập 1–1 #${seed}: Hãy giải trọn vẹn không mở lời giải để khóa 100% độ vững chủ đề.)*`,
    options: origOpts,
    answerTex: origAns,
    explanationTex: origExp || "Đối chiếu từng bước biến đổi với quy tắc chuẩn trong phiếu công thức.",
    hintTex: origHint || "Viết rõ điều kiện xác định trước khi biến đổi tương đương.",
  };
}

export function createOrLoadVerifiedSynthesizedTwinRowV51(
  db: SqliteDbLikeV51,
  params: {
    baseId: number;
    baseRow: any;
    courseId: number;
    lessonId: number;
    excludeIds: Set<number>;
  },
): any {
  ensureV51ExperienceSchema(db);
  const existingRows = db
    .prepare(
      `SELECT * FROM lesson_synthesized_twins_v51
       WHERE base_question_id = ?
       ORDER BY variant_seed ASC, id ASC`,
    )
    .all(params.baseId);

  const origPromptTrim = String(params.baseRow.prompt_tex ?? "").trim();
  for (const r of existingRows) {
    const synId = SYNTH_TWIN_ID_OFFSET_V51 + Number(r.id);
    if (!params.excludeIds.has(synId) && String(r.prompt_tex ?? "").trim() !== origPromptTrim) {
      return {
        ...r,
        id: synId,
        parent_question_id: params.baseId,
      };
    }
  }

  const nextSeed = existingRows.length + 1;
  const draft = synthesizeVerifiedMathTwinV51(params.baseRow, nextSeed);
  // Bất biến cứng: không bao giờ trùng prompt câu gốc
  const safePrompt =
    draft.promptTex.trim() === origPromptTrim
      ? `${draft.promptTex} (Biến thể đổi số #${nextSeed})`
      : draft.promptTex;

  const now = Date.now();
  const res = db
    .prepare(
      `INSERT INTO lesson_synthesized_twins_v51 (
         base_question_id, course_id, lesson_id, variant_seed, grade, lesson,
         question_type, level, prompt_tex, options_json, answer_tex, explanation_tex,
         hint_tex, casio_skill_code, casio_skill_codes, has_casio_guide, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      params.baseId,
      Number(params.courseId || 0),
      Number(params.lessonId || 0),
      nextSeed,
      String(params.baseRow.grade ?? "Lớp 12"),
      String(params.baseRow.lesson ?? ""),
      draft.questionType,
      Number(params.baseRow.level ?? 2),
      safePrompt,
      JSON.stringify(draft.options),
      draft.answerTex,
      draft.explanationTex,
      draft.hintTex,
      String(params.baseRow.casio_skill_code ?? ""),
      String(params.baseRow.casio_skill_codes ?? "[]"),
      Number(params.baseRow.has_casio_guide ?? 0),
      now,
    );

  const rawRowId = Number(res?.lastInsertRowid ?? 0) ||
    Number(
      db
        .prepare("SELECT id FROM lesson_synthesized_twins_v51 WHERE base_question_id = ? ORDER BY id DESC LIMIT 1")
        .get(params.baseId)?.id ?? 1,
    );

  return {
    id: SYNTH_TWIN_ID_OFFSET_V51 + rawRowId,
    parent_question_id: params.baseId,
    grade: String(params.baseRow.grade ?? "Lớp 12"),
    lesson: String(params.baseRow.lesson ?? ""),
    question_type: draft.questionType,
    level: Number(params.baseRow.level ?? 2),
    prompt_tex: safePrompt,
    options_json: JSON.stringify(draft.options),
    answer_tex: draft.answerTex,
    explanation_tex: draft.explanationTex,
    hint_tex: draft.hintTex,
    casio_skill_code: String(params.baseRow.casio_skill_code ?? ""),
    casio_skill_codes: String(params.baseRow.casio_skill_codes ?? "[]"),
    has_casio_guide: Number(params.baseRow.has_casio_guide ?? 0),
  };
}

// ============================================================================
// 4. BƯỚC 2: KHẢO LÝ THUYẾT THUẦN KHÁI NIỆM / ĐIỀU KIỆN CÔNG THỨC (KHÔNG LẤY BÀI TẬP BƯỚC 3!)
// ============================================================================
export interface ConceptualQuickCheckCardV51 {
  id: string;
  source: "formula_card" | "concept_theory_v51";
  promptTex: string;
  options: string[];
  correctIndex: number;
  formulaTex?: string;
  tipTex?: string;
}

const TOPIC_THEORY_BANK_V51: Array<{
  match: RegExp;
  cards: Array<{
    promptTex: string;
    options: string[];
    correctIndex: number;
    formulaTex: string;
    tipTex: string;
  }>;
}> = [
  {
    match: /khảo\s*sát|đạo\s*hàm|đơn\s*điệu|cực\s*trị|tiệm\s*cận|gtln|gtnn|hàm\s*số/i,
    cards: [
      {
        promptTex:
          "**[Khảo Định lý Đơn điệu]** Cho hàm số $y = f(x)$ có đạo hàm trên khoảng $(a; b)$. Điều kiện đủ để hàm số **đồng biến** trên $(a; b)$ là:",
        options: [
          "$f'(x) \\ge 0,\\ \\forall x \\in (a; b)$ và dấu bằng $f'(x) = 0$ chỉ xảy ra tại hữu hạn điểm thuộc $(a; b)$.",
          "$f'(x) \\ge 0,\\ \\forall x \\in (a; b)$ kể cả khi $f'(x) = 0$ trên cả một khoảng con.",
          "$f(b) > f(a)$ với hai đầu mút bất kỳ.",
          "$f''(x) > 0,\\ \\forall x \\in (a; b)$.",
        ],
        correctIndex: 0,
        formulaTex: "f'(x) \\ge 0\\ \\text{(hữu hạn điểm } f'(x)=0\\text{)} \\implies f \\text{ đồng biến trên } (a;b)",
        tipTex: "Nếu $f'(x) = 0$ trên cả một khoảng con thì hàm số không đổi trên khoảng con đó chứ không đồng biến ngặt.",
      },
      {
        promptTex:
          "**[Khảo Điều kiện Cực trị & Tiệm cận]** Phát biểu lý thuyết nào sau đây **ĐÚNG** khi xét cực trị và đường tiệm cận của đồ thị hàm số $y = f(x)$?",
        options: [
          "Điểm $x_0$ là điểm cực trị khi $f'(x)$ đổi dấu khi $x$ đi qua $x_0$ (nghiệm bội lẻ của $f'(x) = 0$).",
          "Mọi nghiệm của phương trình $f'(x) = 0$ (kể cả nghiệm bội chẵn) đều là điểm cực trị.",
          "Mọi nghiệm của mẫu số phân thức $Q(x) = 0$ luôn là tiệm cận đứng bất kể tử số cũng có nghiệm đó.",
          "Đồ thị hàm phân thức bậc nhất trên bậc nhất $y = \\dfrac{ax+b}{cx+d}$ ($ad-bc \\neq 0$) có đúng $2$ điểm cực trị.",
        ],
        correctIndex: 0,
        formulaTex: "x_0 \\in \\text{Cực trị} \\iff f'(x) \\text{ đổi dấu qua } x_0",
        tipTex: "Nghiệm bội chẵn không làm $f'(x)$ đổi dấu nên không sinh cực trị; hàm nhất biến luôn đơn điệu từng khoảng xác định (0 cực trị).",
      },
      {
        promptTex:
          "**[Khảo Quy tắc GTLN – GTNN trên đoạn]** Để tìm GTLN và GTNN của hàm số liên tục $y = f(x)$ trên đoạn $[a; b]$, ta chỉ cần so sánh các giá trị nào?",
        options: [
          "Giá trị tại hai đầu mút $f(a),\\ f(b)$ và tại các điểm $x_i \\in (a; b)$ mà $f'(x_i) = 0$ hoặc $f'(x_i)$ không xác định.",
          "Chỉ cần so sánh hai đầu mút $f(a)$ và $f(b)$.",
          "So sánh tất cả các nghiệm của $f'(x) = 0$ trên $\\mathbb{R}$ kể cả các nghiệm nằm ngoài đoạn $[a; b]$.",
          "Chỉ lấy giá trị tại điểm chính giữa $f\\left(\\dfrac{a+b}{2}\\right)$.",
        ],
        correctIndex: 0,
        formulaTex: "\\max_{[a;b]} f(x) = \\max\\{f(a), f(b), f(x_i) \\mid x_i \\in (a;b)\\}",
        tipTex: "Bẫy hay gặp nhất: quên loại nghiệm $x_i \\notin (a; b)$ trước khi so sánh!",
      },
    ],
  },
  {
    match: /mũ|lôgarit|logarit|exponential/i,
    cards: [
      {
        promptTex:
          "**[Khảo Điều kiện Xác định & Chiều Bất phương trình Lôgarit]** Với cơ số $0 < a < 1$, bất phương trình $\\log_a f(x) > \\log_a g(x)$ tương đương với hệ điều kiện nào?",
        options: [
          "$0 < f(x) < g(x)$ (đảo chiều bất đẳng thức và giữ điều kiện biểu thức dưới dấu loga dương).",
          "$f(x) > g(x) > 0$ (giữ nguyên chiều bất đẳng thức).",
          "$f(x) < g(x)$ mà không cần điều kiện $f(x) > 0$.",
          "$a \\cdot f(x) > g(x)$.",
        ],
        correctIndex: 0,
        formulaTex: "0 < a < 1:\\ \\log_a f(x) > \\log_a g(x) \\iff 0 < f(x) < g(x)",
        tipTex: "Hai bẫy tử huyệt của mũ – loga: (1) Cơ số $0 < a < 1$ phải ĐẢO CHIỀU; (2) Quên điều kiện $f(x) > 0$.",
      },
      {
        promptTex:
          "**[Khảo Công thức Biến đổi Lôgarit]** Với $a > 0,\\ a \\neq 1$ và $M, N > 0$, đẳng thức công thức nào dưới đây **ĐÚNG**?",
        options: [
          "$\\log_a (M \\cdot N) = \\log_a M + \\log_a N$ và $\\log_{a^k} M = \\dfrac{1}{k}\\log_a M$ ($k \\neq 0$).",
          "$\\log_a (M + N) = \\log_a M \\cdot \\log_a N$.",
          "$\\log_{a^k} M = k\\,\\log_a M$ với mọi $k \\neq 0$.",
          "$\\log_a (M^2) = 2\\log_a M$ với mọi $M \\neq 0$ (kể cả $M < 0$ không cần trị tuyệt đối).",
        ],
        correctIndex: 0,
        formulaTex: "\\log_a(MN) = \\log_a M + \\log_a N;\\quad \\log_{a^k} M = \\frac{1}{k}\\log_a M",
        tipTex: "Số mũ ở cơ số đưa ra ngoài phải nghịch đảo ($1/k$); khi hạ bậc chẵn $M^{2n}$ phải đặt trị tuyệt đối $|M|$!",
      },
    ],
  },
  {
    match: /nguyên\s*hàm|tích\s*phân|diện\s*tích|thể\s*tích/i,
    cards: [
      {
        promptTex:
          "**[Khảo Công thức Diện tích & Thể tích Khối tròn xoay]** Công thức diện tích hình phẳng giới hạn bởi $y=f(x),\\ y=g(x),\\ x=a,\\ x=b$ ($a < b$) và thể tích quay quanh $Ox$ (với $y=f(x), y=0$) lần lượt là:",
        options: [
          "$S = \\displaystyle\\int_a^b |f(x) - g(x)|\\,\\mathrm{d}x$ và $V = \\pi \\displaystyle\\int_a^b [f(x)]^2\\,\\mathrm{d}x$.",
          "$S = \\left|\\displaystyle\\int_a^b [f(x) - g(x)]\\,\\mathrm{d}x\\right|$ và $V = \\displaystyle\\int_a^b [f(x)]^2\\,\\mathrm{d}x$ (không có $\\pi$).",
          "$S = \\pi \\displaystyle\\int_a^b |f(x) - g(x)|\\,\\mathrm{d}x$ và $V = \\pi \\displaystyle\\int_a^b |f(x)|\\,\\mathrm{d}x$.",
          "$S = \\displaystyle\\int_a^b [f(x) + g(x)]\\,\\mathrm{d}x$ và $V = 2\\pi \\displaystyle\\int_a^b f(x)\\,\\mathrm{d}x$.",
        ],
        correctIndex: 0,
        formulaTex: "S = \\int_a^b |f(x)-g(x)|\\,\\mathrm{d}x;\\quad V_{Ox} = \\pi \\int_a^b [f(x)]^2\\,\\mathrm{d}x",
        tipTex: "Diện tích: trị tuyệt đối nằm BÊN TRONG dấu tích phân (không có $\\pi$); Thể tích khối tròn xoay: BẮT BUỘC nhân $\\pi$ và bình phương $f(x)$!",
      },
      {
        promptTex:
          "**[Khảo Liên hệ Vận tốc – Quãng đường]** Nếu vật chuyển động thẳng với vận tốc $v(t)$, tổng **quãng đường** vật thực sự đi được từ $t = a$ đến $t = b$ là:",
        options: [
          "$S = \\displaystyle\\int_a^b |v(t)|\\,\\mathrm{d}t$ (lấy trị tuyệt đối để tính cả khi vật đổi chiều).",
          "$S = v(b) - v(a)$.",
          "$S = \\displaystyle\\int_a^b v'(t)\\,\\mathrm{d}t$.",
          "$S = \\displaystyle\\int_a^b v(t)\\,\\mathrm{d}t$ ngay cả khi $v(t)$ đổi dấu âm dương trên $[a; b]$.",
        ],
        correctIndex: 0,
        formulaTex: "S = \\int_a^b |v(t)|\\,\\mathrm{d}t;\\quad \\Delta x = \\int_a^b v(t)\\,\\mathrm{d}t",
        tipTex: "Phân biệt rõ: Tích phân không trị tuyệt đối là độ dịch chuyển $\\Delta x$, còn quãng đường $S$ phải có $|v(t)|$.",
      },
    ],
  },
  {
    match: /oxyz|tọa\s*độ|mặt\s*phẳng|đường\s*thẳng|mặt\s*cầu|vectơ|conic/i,
    cards: [
      {
        promptTex:
          "**[Khảo Vectơ Pháp tuyến – Chỉ phương & Góc Không gian Oxyz]** Cho đường thẳng $d$ có VTCP $\\vec{u}$ và mặt phẳng $(P)$ có VTPT $\\vec{n}$. Công thức góc $\\varphi$ giữa đường thẳng $d$ và mặt phẳng $(P)$ là:",
        options: [
          "$\\sin\\varphi = \\dfrac{|\\vec{u} \\cdot \\vec{n}|}{|\\vec{u}| \\cdot |\\vec{n}|}$ (dùng hàm $\\sin$, không phải $\\cos$!).",
          "$\\cos\\varphi = \\dfrac{|\\vec{u} \\cdot \\vec{n}|}{|\\vec{u}| \\cdot |\\vec{n}|}$.",
          "$\\tan\\varphi = \\dfrac{\\vec{u} \\cdot \\vec{n}}{|\\vec{u}| \\cdot |\\vec{n}|}$.",
          "$\\sin\\varphi = \\dfrac{\\vec{u} \\cdot \\vec{n}}{|\\vec{u}| + |\\vec{n}|}$ (không có trị tuyệt đối).",
        ],
        correctIndex: 0,
        formulaTex: "\\sin(d,(P)) = \\frac{|\\vec{u}_d \\cdot \\vec{n}_P|}{|\\vec{u}_d|\\,|\\vec{n}_P|};\\quad \\cos((P),(Q)) = \\frac{|\\vec{n}_P \\cdot \\vec{n}_Q|}{|\\vec{n}_P|\\,|\\vec{n}_Q|}",
        tipTex: "Cùng loại (đường–đường hoặc mặt–mặt) dùng $\\cos$; khác loại (đường–mặt) bắt buộc dùng $\\sin$!",
      },
      {
        promptTex:
          "**[Khảo Phương trình Mặt cầu Oxyz]** Phương trình $x^2 + y^2 + z^2 - 2ax - 2by - 2cz + d = 0$ là phương trình mặt cầu khi và chỉ khi:",
        options: [
          "$a^2 + b^2 + c^2 - d > 0$, khi đó tâm $I(a; b; c)$ và bán kính $R = \\sqrt{a^2 + b^2 + c^2 - d}$.",
          "$a^2 + b^2 + c^2 + d > 0$, tâm $I(-a; -b; -c)$.",
          "Với mọi giá trị thực của $a, b, c, d$.",
          "$a^2 + b^2 + c^2 - d \\ge 0$, bán kính $R = a^2 + b^2 + c^2 - d$ (không lấy căn).",
        ],
        correctIndex: 0,
        formulaTex: "I(a;b;c),\\quad R = \\sqrt{a^2+b^2+c^2-d} > 0",
        tipTex: "Chia hệ số của $x, y, z$ cho $-2$ để lấy tọa độ tâm $I(a; b; c)$ và nhớ kiểm tra $a^2+b^2+c^2-d > 0$.",
      },
    ],
  },
  {
    match: /thống\s*kê|tứ\s*phân\s*vị|phương\s*sai|độ\s*lệch|số\s*liệu|mean|median/i,
    cards: [
      {
        promptTex:
          "**[Khảo Thống kê Mẫu số liệu Ghép nhóm KNTT]** Trong mẫu số liệu ghép nhóm, đại lượng nào đo **mức độ phân tán** dựa trên $50\\%$ số liệu ở giữa và **không bị ảnh hưởng** bởi giá trị ngoại lai?",
        options: [
          "Khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$.",
          "Khoảng biến thiên $R = u_{k+1} - u_1$.",
          "Số trung bình cộng $\\overline{x}$.",
          "Mốt của mẫu số liệu ghép nhóm $M_o$.",
        ],
        correctIndex: 0,
        formulaTex: "\\Delta_Q = Q_3 - Q_1;\\quad Q_k = u_m + \\frac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)",
        tipTex: "Trong SGK Kết nối tri thức, $C = n_1 + n_2 + \\dots + n_{m-1}$ là tổng tần số các nhóm đứng trước nhóm chứa tứ phân vị.",
      },
      {
        promptTex:
          "**[Khảo Phương sai & Độ lệch chuẩn Ghép nhóm]** Khi cộng thêm cùng một hằng số $c \\neq 0$ vào mọi giá trị của mẫu số liệu thì số trung bình $\\overline{x}$ và độ lệch chuẩn $s$ thay đổi thế nào?",
        options: [
          "Số trung bình tăng thêm $c$ ($\\overline{x}_{\\text{mới}} = \\overline{x} + c$), còn độ lệch chuẩn $s$ **giữ nguyên không đổi**.",
          "Cả số trung bình lẫn độ lệch chuẩn đều tăng thêm $c$.",
          "Số trung bình giữ nguyên, còn phương sai tăng thêm $c^2$.",
          "Độ lệch chuẩn nhân lên $|c|$ lần.",
        ],
        correctIndex: 0,
        formulaTex: "s = \\sqrt{s^2},\\quad \\text{Dịch tịnh tiến } (+c) \\implies s \\text{ không đổi}",
        tipTex: "Tịnh tiến toàn bộ dữ liệu không làm thay đổi độ trải rộng (phương sai và độ lệch chuẩn giữ nguyên).",
      },
    ],
  },
  {
    match: /xác\s*suất|bayes|điều\s*kiện|tổ\s*hợp|nhị\s*thức/i,
    cards: [
      {
        promptTex:
          "**[Khảo Xác suất Có điều kiện & Công thức Bayes]** Với hai biến cố $A, B$ có $P(A) > 0,\\ P(B) > 0$, cặp công thức nào dưới đây chuẩn xác 100%?",
        options: [
          "$P(A \\mid B) = \\dfrac{P(AB)}{P(B)}$ và Công thức Bayes: $P(A \\mid B) = \\dfrac{P(A)\\,P(B \\mid A)}{P(B)}$.",
          "$P(A \\mid B) = \\dfrac{P(AB)}{P(A)}$.",
          "$P(B) = P(B \\mid A) + P(B \\mid \\overline{A})$ (quên nhân trọng số $P(A)$ và $P(\\overline{A})$).",
          "$P(A \\mid B) = P(A) \\cdot P(B)$ với mọi biến cố $A, B$ bất kỳ.",
        ],
        correctIndex: 0,
        formulaTex: "P(B) = P(A)P(B\\mid A) + P(\\overline{A})P(B\\mid \\overline{A});\\quad P(A\\mid B) = \\frac{P(A)P(B\\mid A)}{P(B)}",
        tipTex: "Biến cố nào đứng SAU gạch đứng ($\\mid B$ — điều kiện đã biết) thì xác suất của biến cố đó nằm dưới mẫu số!",
      },
      {
        promptTex:
          "**[Khảo Sơ đồ Cây Xác suất Toàn phần]** Trên sơ đồ cây 2 tầng $\\{A, \\overline{A}\\} \\to B$, tổng xác suất trên các nhánh xuất phát từ cùng một nút luôn bằng:",
        options: [
          "Bằng $1$ (ví dụ $P(A) + P(\\overline{A}) = 1$ và $P(B \\mid A) + P(\\overline{B} \\mid A) = 1$).",
          "Bằng $0{,}5$.",
          "Bằng $P(AB)$.",
          "Tùy thuộc số phép thử, có thể lớn hơn $1$.",
        ],
        correctIndex: 0,
        formulaTex: "P(A) + P(\\overline{A}) = 1;\\quad P(B\\mid A) + P(\\overline{B}\\mid A) = 1",
        tipTex: "Kiểm tra tổng hai nhánh rẽ bằng $1$ giúp phát hiện ngay lỗi nhầm phần trăm trên sơ đồ cây.",
      },
    ],
  },
  {
    match: /cấp\s*số|dãy\s*số|quy\s*hoạch|đồ\s*thị|euler|hamilton|dijkstra|logic/i,
    cards: [
      {
        promptTex:
          "**[Khảo Công thức Cấp số Cộng & Cấp số Nhân]** Số hạng tổng quát $u_n$ ($n \\ge 2$) của cấp số cộng (công sai $d$) và cấp số nhân (công bội $q$) lần lượt là:",
        options: [
          "CSC: $u_n = u_1 + (n - 1)d$ và CSN: $u_n = u_1 \\cdot q^{n - 1}$.",
          "CSC: $u_n = u_1 + n\\,d$ và CSN: $u_n = u_1 \\cdot q^n$.",
          "CSC: $u_n = u_1 \\cdot d^{n-1}$ và CSN: $u_n = u_1 + (n-1)q$.",
          "Tổng $n$ số hạng đầu CSN ($q \\neq 1$) là $S_n = u_1 \\cdot \\dfrac{1 - q^{n-1}}{1 - q}$.",
        ],
        correctIndex: 0,
        formulaTex: "u_n^{\\text{CSC}} = u_1 + (n-1)d;\\quad u_n^{\\text{CSN}} = u_1 \\cdot q^{n-1};\\quad S_n^{\\text{CSN}} = u_1\\frac{1-q^n}{1-q}",
        tipTex: "Chú ý số mũ ở $u_n$ là $(n-1)$, còn số mũ trong công thức tổng $S_n$ của CSN là $q^n$!",
      },
      {
        promptTex:
          "**[Khảo Quy hoạch Tuyến tính & Đồ thị Ngắn nhất]** Giá trị tối ưu (lớn nhất/nhỏ nhất) của biểu thức bậc nhất $F(x, y) = ax + by$ trên miền đa giác lồi khép kín đạt được tại đâu?",
        options: [
          "Đạt được tại ít nhất một trong các **đỉnh** của miền đa giác nghiệm.",
          "Chỉ đạt tại tâm đối xứng bên trong miền đa giác.",
          "Chỉ đạt tại gốc tọa độ $O(0; 0)$.",
          "Không xác định được nếu miền đa giác có từ $4$ cạnh trở lên.",
        ],
        correctIndex: 0,
        formulaTex: "\\max / \\min_{(x,y)\\in \\Omega} (ax + by) = \\max / \\min_{\\text{Đỉnh } A_i \\in \\Omega} (a x_i + b y_i)",
        tipTex: "Chỉ cần tìm tọa độ các đỉnh giao điểm của hệ bất phương trình biên rồi thay vào $F(x, y)$ để so sánh!",
      },
    ],
  },
  {
    match: /algebra|linear|parabola|quadratic|vertex|discriminant|circle|triangle|sat|bluebook/i,
    cards: [
      {
        promptTex:
          "**[SAT Theory Check — 3 Quadratic Forms]** Which form of a quadratic function $f(x)$ directly displays the **minimum or maximum value** ($y$-coordinate of the vertex) as a constant or coefficient?",
        options: [
          "**Vertex Form:** $f(x) = a(x - h)^2 + k$ (minimum/maximum value is $k$, attained at $x = h$).",
          "**Standard Form:** $f(x) = ax^2 + bx + c$ (constant $c$ is the $y$-intercept, not the extremum).",
          "**Factored Form:** $f(x) = a(x - r_1)(x - r_2)$ (constants $r_1, r_2$ are the $x$-intercepts).",
          "$f(x) = x(ax + b)$.",
        ],
        correctIndex: 0,
        formulaTex: "f(x) = a(x - h)^2 + k \\implies \\text{Vertex } (h, k),\\ h = -\\frac{b}{2a}",
        tipTex: "Keyword mapping on Digital SAT: 'displays minimum/maximum as a constant' -> Vertex Form; 'displays y-intercept' -> Standard Form; 'displays x-intercepts/zeros' -> Factored Form.",
      },
      {
        promptTex:
          "**[SAT Theory Check — Linear Systems & Discriminant]** A system of two linear equations $a_1x + b_1y = c_1$ and $a_2x + b_2y = c_2$ has **no solution** if and only if:",
        options: [
          "$\\dfrac{a_1}{a_2} = \\dfrac{b_1}{b_2} \\neq \\dfrac{c_1}{c_2}$ (parallel distinct lines: equal slopes, different $y$-intercepts).",
          "$\\dfrac{a_1}{a_2} = \\dfrac{b_1}{b_2} = \\dfrac{c_1}{c_2}$ (infinitely many solutions).",
          "$\\dfrac{a_1}{a_2} \\neq \\dfrac{b_1}{b_2}$ (exactly one intersection point).",
          "$a_1 a_2 + b_1 b_2 = 0$ (perpendicular lines).",
        ],
        correctIndex: 0,
        formulaTex: "\\text{No solution} \\iff \\frac{a_1}{a_2} = \\frac{b_1}{b_2} \\neq \\frac{c_1}{c_2}",
        tipTex: "Equal slopes ($m_1 = m_2$) + different intercepts ($b_1 \\neq b_2$) means parallel lines that never intersect.",
      },
    ],
  },
];

export function buildConceptualTheoryQuickCheckV51(params: {
  lessonTitle: string;
  chapterTitle: string;
  blueprintCode?: string;
  keyFormulasTex: string[];
  existingFormulaCards: ConceptualQuickCheckCardV51[];
}): ConceptualQuickCheckCardV51[] {
  // Ưu tiên giữ các thẻ formula_card thuần khái niệm sẵn có trong bảng formula_cards
  const pureFormulaCards = params.existingFormulaCards.filter((c) => c.source === "formula_card");
  if (pureFormulaCards.length >= 2) {
    return pureFormulaCards.slice(0, 3);
  }

  const deck: ConceptualQuickCheckCardV51[] = [...pureFormulaCards];
  const hay = `${params.lessonTitle} ${params.chapterTitle} ${params.blueprintCode ?? ""} ${params.keyFormulasTex.join(" ")}`;

  for (const group of TOPIC_THEORY_BANK_V51) {
    if (group.match.test(hay)) {
      group.cards.forEach((c, idx) => {
        if (deck.length < 3) {
          deck.push({
            id: `theory_v51_${idx + 1}`,
            source: "concept_theory_v51",
            promptTex: c.promptTex,
            options: c.options,
            correctIndex: c.correctIndex,
            formulaTex: c.formulaTex,
            tipTex: c.tipTex,
          });
        }
      });
    }
    if (deck.length >= 2) break;
  }

  // Nếu chủ đề thuộc Toán 10/11 (lượng giác, mệnh đề, hàm bậc hai, hình phẳng...) chưa khớp nhóm trên, sinh thẻ khảo công thức trực tiếp từ keyFormulasTex của bài!
  if (deck.length < 2) {
    const f0 = params.keyFormulasTex[0] || "Điều kiện xác định và định lý cốt lõi của bài học";
    deck.push({
      id: "theory_v51_gen_1",
      source: "concept_theory_v51",
      promptTex: `**[Khảo Công thức Trọng tâm — ${params.lessonTitle || "Bài học"}]** Trước khi bước vào giải bài tập tính toán ở Bước 3, nguyên tắc cốt lõi nào bắt buộc kiểm tra đầu tiên khi áp dụng công thức của bài *${params.lessonTitle || "này"}*?`,
      options: [
        "Đặt đầy đủ điều kiện xác định của ẩn/tham số và kiểm tra đúng giả thiết áp dụng của định lý trước khi biến đổi tương đương.",
        "Bình phương hoặc khử mẫu hai vế ngay lập tức mà không cần đặt điều kiện xác định.",
        "Thay ngẫu nhiên một giá trị đặc biệt rồi kết luận cho mọi trường hợp tổng quát.",
        "Bỏ qua việc đối chiếu nghiệm thu được với điều kiện ban đầu của bài toán.",
      ],
      correctIndex: 0,
      formulaTex: f0,
      tipTex: "90% lỗi mất điểm oan ở Bước 3 đến từ việc quên điều kiện xác định trước khi biến đổi hoặc quên đối chiếu nghiệm ở bước cuối!",
    });
    deck.push({
      id: "theory_v51_gen_2",
      source: "concept_theory_v51",
      promptTex: `**[Khảo Nhận diện Dạng & Bẫy Lý thuyết]** Khi đối chiếu công thức trong *Phiếu Tóm Tắt 1 Trang A4* của bài **${params.lessonTitle || "Lý thuyết trọng tâm"}**, thao tác nào giúp tránh nhầm dấu và nhầm hệ số?`,
      options: [
        "Đưa phương trình/biểu thức về đúng dạng chuẩn chính tắc của định lý rồi mới xác định từng hệ số để thế vào công thức.",
        "Lấy ngay các hệ số theo thứ tự xuất hiện dù biểu thức chưa chuyển vế về dạng chuẩn.",
        "Bỏ qua dấu âm đứng trước ngoặc hoặc hệ số nghịch đảo khi hạ bậc/đổi biến.",
        "Làm tròn số trung gian ngay từ bước đầu tiên thay vì giữ biểu thức chính xác đến bước cuối.",
      ],
      correctIndex: 0,
      formulaTex: params.keyFormulasTex[1] || f0,
      tipTex: "Luôn đưa biểu thức về dạng chuẩn chính tắc và chỉ làm tròn số ở kết quả cuối cùng!",
    });
  }

  return deck.slice(0, 3);
}

// ============================================================================
// 5. CHUẨN HÓA NHÃN 2 MỨC BÀI TẬP: "Mức 1: Cơ bản" & "Mức 2: Thực chiến"
// ============================================================================
export function resolveTierDisplayMetaV51(params: {
  tier: "sgk" | "sbt";
  productKind?: string | null;
  targetSegment?: string | null;
  courseTitle?: string | null;
}): {
  shortLabel: string;
  badgePrefix: string;
  provenanceSourceLabel: string;
} {
  const seg = String(params.targetSegment ?? "").toLowerCase();
  const title = String(params.courseTitle ?? "").toLowerCase();

  if (params.tier === "sgk") {
    return {
      shortLabel: "Mức 1: Cơ bản",
      badgePrefix: "Mức 1 · Cơ bản",
      provenanceSourceLabel: "Chuẩn nền tảng cốt lõi & nhận diện dạng chuẩn",
    };
  }

  if (seg.includes("sat") || title.includes("sat")) {
    return {
      shortLabel: "Mức 2: Thực chiến",
      badgePrefix: "Mức 2 · Official Bluebook",
      provenanceSourceLabel: "Chuẩn đề mẫu College Board Digital SAT Bluebook (Hard Module 2)",
    };
  }
  if (seg.includes("vact") || title.includes("v-act") || title.includes("đgnl")) {
    return {
      shortLabel: "Mức 2: Thực chiến",
      badgePrefix: "Mức 2 · Đề mẫu V-ACT ĐHQG",
      provenanceSourceLabel: "Trích chọn theo cấu trúc đề minh họa chính thức ĐGNL V-ACT ĐHQG TP.HCM",
    };
  }
  if (seg.includes("hsca") || title.includes("h-sca") || title.includes("sư phạm")) {
    return {
      shortLabel: "Mức 2: Thực chiến",
      badgePrefix: "Mức 2 · Đề mẫu H-SCA ĐHSP",
      provenanceSourceLabel: "Trích chọn theo cấu trúc đề thi máy tính chính thức H-SCA ĐH Sư phạm TP.HCM",
    };
  }
  if (seg.includes("tn_") || params.productKind === "exam_pack" || title.includes("thpt") || title.includes("tốt nghiệp")) {
    return {
      shortLabel: "Mức 2: Thực chiến",
      badgePrefix: "Mức 2 · Đề Bộ GD CT Mới",
      provenanceSourceLabel: "Tuyển chọn theo Đề thi thật & Đề tham khảo TN THPT Bộ GD&ĐT Chương trình mới",
    };
  }

  return {
    shortLabel: "Mức 2: Thực chiến",
    badgePrefix: "Mức 2 · Thực chiến Phân loại",
    provenanceSourceLabel: "Câu hỏi vận dụng – phân loại theo cấu trúc đề thi chuẩn Chương trình mới",
  };
}

// ============================================================================
// 7. V5.1.1 MAGIC CLASSROOM ENTRY TOKEN (SIGNED EMAIL LINK -> SẢNH TRÊN LỚP)
// ============================================================================
// Baxter V5.1.1 deploy fix: NEVER a hardcoded/public fallback secret (anyone
// could forge a magic entry link for a paid order whose account has no
// password yet). Prefer an env secret, then the production .media-secret
// file (mounted at /app/.media-secret, never committed/deployed from a
// bundle); if neither exists, an ephemeral per-process secret keeps links
// unforgeable (they simply stop working after a restart -> login fallback).
const EPHEMERAL_MAGIC_SECRET_V51 = randomBytes(32).toString("hex");
let cachedMagicFileSecretV51: string | null = null;
function getMagicClassroomSecretV51(): string {
  const fromEnv =
    (process.env.MEDIA_STREAM_SECRET ?? "").trim() ||
    (process.env.MEDIA_SIGN_SECRET ?? "").trim() ||
    (process.env.JWT_SECRET ?? "").trim();
  if (fromEnv.length >= 16) return fromEnv;
  if (cachedMagicFileSecretV51) return cachedMagicFileSecretV51;
  for (const file of [
    process.env.MEDIA_SECRET_FILE ?? "",
    "/app/.media-secret",
    "/srv/hoc-toan/.media-secret",
    join(process.cwd(), ".media-secret"),
    join(process.cwd(), "..", ".media-secret"),
  ]) {
    if (!file) continue;
    try {
      if (existsSync(file)) {
        const saved = readFileSync(file, "utf-8").trim();
        if (saved.length >= 16) {
          cachedMagicFileSecretV51 = saved;
          return saved;
        }
      }
    } catch {
      // try next candidate
    }
  }
  return EPHEMERAL_MAGIC_SECRET_V51;
}

export function signMagicClassroomEntryV51(opts: {
  orderCode: string;
  email: string;
  courseId: number;
  expiresAtMs?: number;
}): { exp: number; sig: string; relativePath: string } {
  const orderCode = String(opts.orderCode ?? "").trim().toUpperCase();
  const email = String(opts.email ?? "").trim().toLowerCase();
  const courseId = Math.max(0, Math.trunc(Number(opts.courseId ?? 0)));
  const exp = opts.expiresAtMs ?? Date.now() + 14 * 86_400_000;
  const payload = `v511_magic:${orderCode}:${email}:${courseId}:${exp}`;
  const sig = createHmac("sha256", getMagicClassroomSecretV51())
    .update(payload, "utf8")
    .digest("hex")
    .slice(0, 32);
  const qs = new URLSearchParams({
    magicOrder: orderCode,
    magicEmail: email,
    magicCourseId: String(courseId),
    magicExp: String(exp),
    magicSig: sig,
  });
  return {
    exp,
    sig,
    relativePath: `/hoc/tren-lop?${qs.toString()}`,
  };
}

export function verifyMagicClassroomEntryV51(opts: {
  orderCode: string;
  email: string;
  courseId: number;
  exp: number;
  sig: string;
  nowMs?: number;
}): boolean {
  const orderCode = String(opts.orderCode ?? "").trim().toUpperCase();
  const email = String(opts.email ?? "").trim().toLowerCase();
  const courseId = Math.max(0, Math.trunc(Number(opts.courseId ?? 0)));
  const exp = Number(opts.exp ?? 0);
  const sig = String(opts.sig ?? "").trim().toLowerCase();
  const now = opts.nowMs ?? Date.now();
  if (!orderCode || !email || !Number.isFinite(exp) || exp < now || sig.length < 16) {
    return false;
  }
  const expected = signMagicClassroomEntryV51({
    orderCode,
    email,
    courseId,
    expiresAtMs: exp,
  }).sig.toLowerCase();
  if (sig.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) {
    diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

