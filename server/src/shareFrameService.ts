// Dịch vụ Chia sẻ Khung nội dung 3 tầng (/s/:loai/:slug):
// - "Đề bài luôn mở để hỏi bài nhau — Lời giải, Video & Máy tính mở khóa động theo 3 tầng quyền hạn".
// - Cắt sạch dữ liệu lời giải / đáp án / bước bấm máy / link video .mp4 ngay tại Server khi unlocked === false.
// - ZERO-MIGRATION: kế thừa trực tiếp từ cờ động sẵn có (showOnStorefront, storefrontFeatured, level, visibility, ownerApproved, formulaCards.tier).

import { eq, or, sql } from "drizzle-orm";
import * as schema from "./schema";
import { getArchivedCourseIdsW2Db } from "./policy/w2DataAndCatalog";
import {
  ensureCasioSkillsSchema,
  extractCasioPreviewStepTex,
  normalizeCasioAccessTier,
  parseCasioKeys,
  resolveDefaultCasioAccessTier,
} from "./casioSkillsService";
import { latexToPlainUnicode } from "./latexToPlainUnicode";
import {
  buildSharePath,
  decodeQuestionSlug,
  encodeQuestionSlug,
  isValidPublicSlug,
  resolveShareSecret,
  type ShareFrameType,
} from "./shareSlug";

export type ShareTier = "public" | "login" | "paid";
export type ShareViewerRole = "guest" | "student_free" | "student_plus" | "teacher" | "owner";

export interface SharedFormulaCardPreview {
  slug: string;
  title: string;
  tier: "core" | "fast_trick" | "param_m";
  formulaTex: string;
  tipTex: string;
}

export interface SharedFrameFound {
  found: true;
  type: ShareFrameType;
  slug: string;
  canonicalPath: string;
  tier: ShareTier;
  unlocked: boolean;
  requiredTier?: "login" | "paid";
  viewerRole: ShareViewerRole;
  title: string;
  grade: string;
  topicName: string;
  badge: string;
  stem: string;
  sharedStemTex?: string;
  questionType?: "multiple_choice" | "true_false" | "short_answer" | "essay";
  choices: string[];
  activeCalc: "580" | "880";
  certaintyLevel?: "exact" | "heuristic_warning";
  teaserLine?: string;
  // Các trường dưới đây CHỈ tồn tại khi unlocked === true (bị cắt sạch ở server khi bị khóa)
  correctAnswer?: string;
  solution?: string;
  steps580?: string;
  steps880?: string;
  keys580?: string[];
  keys880?: string[];
  warningNote?: string;
  videoUrl580?: string;
  videoUrl880?: string;
  casioSkillCode?: string;
  formulaCards?: SharedFormulaCardPreview[];
}

export interface SharedFrameNotFound {
  found: false;
  reason: string;
}

export type SharedFrameResult = SharedFrameFound | SharedFrameNotFound;

export interface SharedFrameOgMeta {
  title: string;
  description: string;
  url: string;
  image: string;
  type: "article";
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && typeof (item as { text?: unknown }).text === "string") {
          return (item as { text: string }).text;
        }
        return "";
      })
      .filter((x) => x.length > 0);
  } catch {
    return [];
  }
}

interface ParsedCalcEntry {
  stepsTex: string;
  keys: string[];
  videoUrl: string;
}

function parseCalculatorsFromRow(row: typeof schema.casioSkills.$inferSelect): {
  c580: ParsedCalcEntry;
  c880: ParsedCalcEntry;
} {
  let raw580: Partial<ParsedCalcEntry> | null = null;
  let raw880: Partial<ParsedCalcEntry> | null = null;
  if (row.calculatorsJson) {
    try {
      const parsed = JSON.parse(row.calculatorsJson) as Record<string, any>;
      if (parsed && typeof parsed === "object") {
        const entry580 = parsed.fx580vnx ?? parsed["580"] ?? null;
        const entry880 = parsed.fx880btg ?? parsed["880"] ?? null;
        if (entry580 && typeof entry580 === "object") {
          raw580 = {
            stepsTex: typeof entry580.stepsTex === "string" ? entry580.stepsTex : "",
            keys: Array.isArray(entry580.keys) ? entry580.keys.filter((x: unknown): x is string => typeof x === "string") : [],
            videoUrl: typeof entry580.videoUrl === "string" ? entry580.videoUrl.trim() : "",
          };
        }
        if (entry880 && typeof entry880 === "object") {
          raw880 = {
            stepsTex: typeof entry880.stepsTex === "string" ? entry880.stepsTex : "",
            keys: Array.isArray(entry880.keys) ? entry880.keys.filter((x: unknown): x is string => typeof x === "string") : [],
            videoUrl: typeof entry880.videoUrl === "string" ? entry880.videoUrl.trim() : "",
          };
        }
      }
    } catch {
      // Fallback sang cột phẳng bên dưới
    }
  }

  const steps580 = (raw580?.stepsTex || row.steps580Tex || row.steps580TexKntt || "").trim();
  const steps880 = (raw880?.stepsTex || row.steps880Tex || row.steps880TexKntt || "").trim();
  const keys580 = raw580?.keys?.length
    ? raw580.keys
    : parseCasioKeys(row.keys580Json || row.keys580JsonKntt);
  const keys880 = raw880?.keys?.length
    ? raw880.keys
    : parseCasioKeys(row.keys880Json || row.keys880JsonKntt);
  const fallbackVideo = (row.videoUrl || "").trim();
  const videoUrl580 = raw580?.videoUrl || (row.showcaseModel === "580" ? fallbackVideo : "");
  const videoUrl880 = raw880?.videoUrl || (row.showcaseModel === "880" ? fallbackVideo : "");

  return {
    c580: { stepsTex: steps580, keys: keys580, videoUrl: videoUrl580 },
    c880: { stepsTex: steps880, keys: keys880, videoUrl: videoUrl880 },
  };
}

export function canRoleUnlockTier(role: ShareViewerRole, tier: ShareTier): boolean {
  if (tier === "public") return true;
  if (tier === "login") return role !== "guest";
  return role === "student_plus" || role === "teacher" || role === "owner";
}

function isAdvancedTagOrText(text: string): boolean {
  const s = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /\b(plus|vip|paid|vdc|van dung cao|van-dung-cao|nang cao|nang-cao|tham so m|9\+)\b/.test(s);
}

/** Chốt chặn đề riêng: xác minh câu hỏi ngân hàng có được phép chia sẻ công khai link /s/cau-hoi/:slug không. */
export async function isBankQuestionShareable(
  db: any,
  q: typeof schema.bankQuestions.$inferSelect,
): Promise<boolean> {
  if (q.status !== "approved") return false;
  if (q.visibility !== "public") return false;

  // Câu thuộc ngân hàng chung của hệ thống (ownerId = 0) đã duyệt & visibility = public -> luôn hợp lệ
  if (q.ownerId === 0) return true;

  // Câu do giáo viên ngoài tạo (ownerId > 0): CHỈ cho phép nếu đã gắn vào ít nhất 1 đề thư viện được Admin duyệt công khai (ownerApproved = 1 && visibility = 'public')
  try {
    const linked = await db
      .select({
        examVisibility: schema.libraryExams.visibility,
        ownerApproved: schema.libraryExams.ownerApproved,
      })
      .from(schema.libraryExamQuestions)
      .innerJoin(schema.libraryExams, eq(schema.libraryExamQuestions.examId, schema.libraryExams.id))
      .where(eq(schema.libraryExamQuestions.bankQuestionId, q.id));

    return linked.some(
      (row: { examVisibility: string; ownerApproved: boolean | number }) =>
        row.examVisibility === "public" && Boolean(row.ownerApproved),
    );
  } catch {
    return false;
  }
}

export async function getShareableQuestionSlug(
  db: any,
  questionId: number,
  opts?: { secret?: string; standaloneDir?: string },
): Promise<string | null> {
  if (!Number.isInteger(questionId) || questionId < 1) return null;
  const [q] = await db
    .select()
    .from(schema.bankQuestions)
    .where(eq(schema.bankQuestions.id, questionId))
    .limit(1);
  if (!q) return null;
  if (!(await isBankQuestionShareable(db, q))) return null;
  const secret = resolveShareSecret(opts);
  return encodeQuestionSlug(q.id, secret);
}

async function resolveCasioSkillByCode(db: any, code: string) {
  const clean = code.trim();
  if (!clean) return null;
  const rows = await db
    .select()
    .from(schema.casioSkills)
    .where(
      or(
        eq(schema.casioSkills.code, clean),
        eq(schema.casioSkills.skillCode, clean),
        eq(schema.casioSkills.slug, clean),
      ),
    )
    .limit(1);
  if (rows[0]) return rows[0] as typeof schema.casioSkills.$inferSelect;

  // Fallback so khớp không phân biệt hoa/thường cho mã như bm_short_12_23
  const all = (await db.select().from(schema.casioSkills)) as Array<typeof schema.casioSkills.$inferSelect>;
  const lower = clean.toLowerCase();
  return (
    all.find(
      (r) =>
        r.code.toLowerCase() === lower ||
        r.skillCode.toLowerCase() === lower ||
        r.slug.toLowerCase() === lower,
    ) ?? null
  );
}

/**
 * Truy xuất dữ liệu khung chia sẻ 3 tầng (/s/:loai/:slug) kèm cắt payload nghiêm ngặt phía server.
 */
export async function resolveSharedFrame(
  db: any,
  viewerRole: ShareViewerRole,
  input: {
    type: ShareFrameType;
    slug: string;
    calc?: "580" | "880";
  },
  opts?: {
    secret?: string;
    standaloneDir?: string;
    lockAdvancedFormulas?: boolean;
    lockAdvancedCasio?: boolean;
    unlockedCasioCodes?: ReadonlySet<string>;
  },
): Promise<SharedFrameResult> {
  const cleanSlug = (input.slug ?? "").trim();
  if (!cleanSlug) return { found: false, reason: "Thiếu mã nội dung chia sẻ." };

  // ===== 1. LOẠI: CASIO =====
  if (input.type === "casio") {
    if (!isValidPublicSlug(cleanSlug)) {
      return { found: false, reason: "Mã kỹ năng Casio không hợp lệ." };
    }
    ensureCasioSkillsSchema(db);
    const row = await resolveCasioSkillByCode(db, cleanSlug);
    if (!row || row.isActive === false) {
      return { found: false, reason: "Không tìm thấy kỹ năng bấm máy Casio." };
    }

    const sampleQId = row.sampleBankQuestionId ?? row.anchorQuestionId ?? null;
    let sampleQ: typeof schema.bankQuestions.$inferSelect | null = null;
    if (sampleQId && sampleQId > 0) {
      const [foundQ] = await db
        .select()
        .from(schema.bankQuestions)
        .where(eq(schema.bankQuestions.id, sampleQId))
        .limit(1);
      sampleQ = foundQ ?? null;
    }

    const isStorefrontFlag = Boolean(row.showOnStorefront || row.storefrontFeatured);
    const rawAccessTier = (row as { accessTier?: unknown }).accessTier;
    const accessTier =
      rawAccessTier === "storefront" || rawAccessTier === "free_member" || rawAccessTier === "plus"
        ? normalizeCasioAccessTier(rawAccessTier, isStorefrontFlag)
        : resolveDefaultCasioAccessTier(row.skillCode || row.code, isStorefrontFlag);
    const enforcePlusCasio = opts?.lockAdvancedCasio !== false;
    const isFallbackAdvanced =
      !isStorefrontFlag &&
      accessTier === "free_member" &&
      (row.certaintyLevel === "heuristic_warning" ||
        (sampleQ && sampleQ.level >= 4) ||
        isAdvancedTagOrText(`${row.topic} ${row.badge} ${row.title}`));
    let tier: ShareTier;
    if (accessTier === "storefront" || isStorefrontFlag) {
      tier = "public";
    } else if (accessTier === "plus" || isFallbackAdvanced) {
      tier = enforcePlusCasio ? "paid" : "login";
    } else {
      tier = "login";
    }

    const canonicalCode = (row.skillCode || row.code || cleanSlug).trim();
    const unlockedByDailyQuota =
      viewerRole === "student_free" &&
      Boolean(opts?.unlockedCasioCodes?.has(canonicalCode.toUpperCase()));
    const unlocked = unlockedByDailyQuota || canRoleUnlockTier(viewerRole, tier);
    const activeCalc: "580" | "880" = input.calc ?? (row.showcaseModel === "880" ? "880" : "580");
    const { c580, c880 } = parseCalculatorsFromRow(row);
    const stem = (row.promptTex || sampleQ?.promptTex || "").trim();
    const choices = sampleQ ? parseJsonStringArray(sampleQ.optionsJson) : [];
    const grade = row.grade > 0 ? `Lớp ${row.grade}` : sampleQ?.grade || "";
    const topicName = (row.topic || row.chapterTitle || row.lessonTitle || "Kỹ năng bấm máy Casio").trim();

    const base: SharedFrameFound = {
      found: true,
      type: "casio",
      slug: canonicalCode,
      canonicalPath: buildSharePath("casio", canonicalCode, activeCalc),
      tier,
      unlocked,
      viewerRole,
      title: row.title,
      grade,
      topicName,
      badge: row.badge || "Casio 580 & 880",
      stem,
      questionType: sampleQ?.questionType,
      choices,
      activeCalc,
      certaintyLevel: row.certaintyLevel === "heuristic_warning" ? "heuristic_warning" : "exact",
    };

    if (!unlocked) {
      base.requiredTier = tier === "paid" ? "paid" : "login";
      const previewStep =
        tier === "paid" ? extractCasioPreviewStepTex(c580.stepsTex || c880.stepsTex) : "";
      const badgeHint = row.badge ? ` (${row.badge})` : "";
      base.teaserLine =
        previewStep ||
        `Định hướng: Dùng chế độ máy tính Casio${badgeHint} để bấm trực tiếp kết quả trong chưa đầy 1 phút.`;
      return base;
    }

    base.casioSkillCode = canonicalCode;
    if (row.expectedTex.trim()) base.correctAnswer = row.expectedTex.trim();
    if (row.tipTex.trim()) base.solution = row.tipTex.trim();
    if (c580.stepsTex) base.steps580 = c580.stepsTex;
    if (c880.stepsTex) base.steps880 = c880.stepsTex;
    if (c580.keys.length) base.keys580 = c580.keys;
    if (c880.keys.length) base.keys880 = c880.keys;
    if (row.certaintyLevel === "heuristic_warning") {
      const warn = (row.disclaimerTex || row.disclaimerShort || "").trim();
      if (warn) base.warningNote = warn;
    }
    if (c580.videoUrl) base.videoUrl580 = c580.videoUrl;
    if (c880.videoUrl) base.videoUrl880 = c880.videoUrl;
    return base;
  }

  // ===== 2. LOẠI: CÂU HỎI =====
  if (input.type === "cau-hoi") {
    const secret = resolveShareSecret(opts);
    const questionId = decodeQuestionSlug(cleanSlug, secret);
    if (!questionId) {
      return { found: false, reason: "Liên kết câu hỏi không hợp lệ hoặc đã hết hạn." };
    }

    const [q] = await db
      .select()
      .from(schema.bankQuestions)
      .where(eq(schema.bankQuestions.id, questionId))
      .limit(1);
    if (!q) {
      return { found: false, reason: "Không tìm thấy câu hỏi." };
    }

    if (!(await isBankQuestionShareable(db, q))) {
      return { found: false, reason: "Câu hỏi thuộc đề nội bộ riêng tư." };
    }

    let tier: ShareTier;
    if (q.storefrontFeatured) {
      tier = "public";
    } else if (q.level >= 4 || isAdvancedTagOrText(q.tags || "")) {
      tier = "paid";
    } else {
      tier = "login";
    }

    const unlocked = canRoleUnlockTier(viewerRole, tier);
    const choices = parseJsonStringArray(q.optionsJson);
    const activeCalc: "580" | "880" = input.calc ?? "580";
    const levelLabel =
      q.level === 1
        ? "Nhận biết"
        : q.level === 2
          ? "Thông hiểu"
          : q.level === 3
            ? "Vận dụng"
            : "Vận dụng cao";

    const base: SharedFrameFound = {
      found: true,
      type: "cau-hoi",
      slug: cleanSlug,
      canonicalPath: buildSharePath("cau-hoi", cleanSlug, input.calc),
      tier,
      unlocked,
      viewerRole,
      title: q.lesson ? `${q.grade} · ${q.lesson}` : `${q.grade} · Câu hỏi luyện tập`,
      grade: q.grade,
      topicName: q.lesson,
      badge: levelLabel,
      stem: q.promptTex,
      sharedStemTex: q.sharedStemTex?.trim() ? q.sharedStemTex.trim() : undefined,
      questionType: q.questionType,
      choices,
      activeCalc,
      certaintyLevel: q.certaintyLevel === "heuristic_warning" ? "heuristic_warning" : "exact",
    };

    if (!unlocked) {
      base.requiredTier = tier === "paid" ? "paid" : "login";
      base.teaserLine =
        tier === "paid"
          ? `Câu ${levelLabel.toLowerCase()} chuyên đề ${q.lesson || q.grade} — mở khóa để xem trọn lời giải từng bước và cách bấm máy.`
          : `Chuyên đề ${q.lesson || q.grade} — đăng nhập miễn phí để xem đáp án và lời giải chi tiết.`;
      return base;
    }

    if (q.answerTex.trim()) base.correctAnswer = q.answerTex.trim();
    if (q.explanationTex.trim()) base.solution = q.explanationTex.trim();

    // Đính kèm hướng dẫn bấm máy Casio nếu câu có liên kết casioSkillCode(s)
    const skillCodes: string[] = [];
    if (q.casioSkillCode?.trim()) skillCodes.push(q.casioSkillCode.trim());
    for (const c of parseJsonStringArray(q.casioSkillCodes)) {
      if (!skillCodes.includes(c)) skillCodes.push(c);
    }
    if (skillCodes.length > 0) {
      ensureCasioSkillsSchema(db);
      const skill = await resolveCasioSkillByCode(db, skillCodes[0]!);
      if (skill && skill.isActive !== false) {
        const { c580, c880 } = parseCalculatorsFromRow(skill);
        base.casioSkillCode = (skill.skillCode || skill.code).trim();
        if (c580.stepsTex) base.steps580 = c580.stepsTex;
        if (c880.stepsTex) base.steps880 = c880.stepsTex;
        if (c580.keys.length) base.keys580 = c580.keys;
        if (c880.keys.length) base.keys880 = c880.keys;
        if (c580.videoUrl) base.videoUrl580 = c580.videoUrl;
        if (c880.videoUrl) base.videoUrl880 = c880.videoUrl;
        if (skill.certaintyLevel === "heuristic_warning") {
          const warn = (skill.disclaimerTex || skill.disclaimerShort || "").trim();
          if (warn) base.warningNote = warn;
        }
      }
    }
    if (!base.warningNote && q.certaintyLevel === "heuristic_warning") {
      const warn = (q.disclaimerTex || q.disclaimerShort || "").trim();
      if (warn) base.warningNote = warn;
    }
    return base;
  }

  // ===== 3. LOẠI: KIẾN THỨC =====
  if (input.type === "kien-thuc") {
    if (!isValidPublicSlug(cleanSlug)) {
      return { found: false, reason: "Mã khung kiến thức không hợp lệ." };
    }
    const activeCalc: "580" | "880" = input.calc ?? "580";
    const lockAdvanced = opts?.lockAdvancedFormulas !== false;

    // Ưu tiên tìm theo knowledge_nodes.code
    const [node] = await db
      .select()
      .from(schema.knowledgeNodes)
      .where(eq(schema.knowledgeNodes.code, cleanSlug))
      .limit(1);

    if (node) {
      const cards = (await db
        .select()
        .from(schema.formulaCards)
        .where(eq(schema.formulaCards.knowledgeCode, node.code))) as Array<
        typeof schema.formulaCards.$inferSelect
      >;

      // Kế thừa tầng tự động:
      // - Nếu có thẻ mặt tiền / gắn cờ trải nghiệm -> public (không có cột storefront trên knowledge_nodes nên mặc định SGK chuẩn là login, chuyên đề nâng cao/tầng fast_trick|param_m toàn bộ là paid)
      const allCardsAdvanced =
        cards.length > 0 && cards.every((c) => c.tier === "fast_trick" || c.tier === "param_m");
      const tier: ShareTier =
        lockAdvanced && (allCardsAdvanced || isAdvancedTagOrText(`${node.chapter} ${node.title}`))
          ? "paid"
          : "login";

      const unlocked = canRoleUnlockTier(viewerRole, tier);
      const base: SharedFrameFound = {
        found: true,
        type: "kien-thuc",
        slug: node.code,
        canonicalPath: buildSharePath("kien-thuc", node.code, input.calc),
        tier,
        unlocked,
        viewerRole,
        title: node.title,
        grade: node.grade,
        topicName: node.chapter || node.title,
        badge: `Kiến thức ${node.code}`,
        stem: `Trọng tâm kiến thức ${node.grade ? `${node.grade} · ` : ""}${node.chapter ? `${node.chapter} — ` : ""}${node.title}.`,
        choices: [],
        activeCalc,
      };

      if (!unlocked) {
        base.requiredTier = tier === "paid" ? "paid" : "login";
        base.teaserLine =
          tier === "paid"
            ? `Chuyên đề giải nhanh & mẹo thi ${node.title} — mở khóa để xem trọn bộ công thức và ví dụ.`
            : `Tóm tắt công thức chuẩn SGK ${node.title} — đăng nhập miễn phí để xem trọn khung kiến thức.`;
        return base;
      }

      if (node.formulaSummaryTex?.trim()) {
        base.solution = node.formulaSummaryTex.trim();
      }
      if (cards.length > 0) {
        base.formulaCards = cards.map((c) => ({
          slug: c.slug,
          title: c.title,
          tier: c.tier,
          formulaTex: c.formulaTex,
          tipTex: c.tipTex,
        }));
      }
      return base;
    }

    // Fallback: tìm trực tiếp theo formula_cards.slug (chia sẻ 1 thẻ công thức từ Sổ tay công thức)
    const [card] = await db
      .select()
      .from(schema.formulaCards)
      .where(eq(schema.formulaCards.slug, cleanSlug))
      .limit(1);

    if (!card) {
      return { found: false, reason: "Không tìm thấy khung kiến thức." };
    }

    const tier: ShareTier =
      card.tier === "core" ? "login" : lockAdvanced ? "paid" : "login";
    const unlocked = canRoleUnlockTier(viewerRole, tier);
    const tierBadge =
      card.tier === "core"
        ? "Công thức chuẩn SGK"
        : card.tier === "fast_trick"
          ? "Giải nhanh 9+"
          : "Chuyên đề Tham số m";

    const base: SharedFrameFound = {
      found: true,
      type: "kien-thuc",
      slug: card.slug,
      canonicalPath: buildSharePath("kien-thuc", card.slug, input.calc),
      tier,
      unlocked,
      viewerRole,
      title: card.title,
      grade: card.grade,
      topicName: `Mã kiến thức ${card.knowledgeCode}`,
      badge: tierBadge,
      stem: card.quizPromptTex || `Công thức trọng tâm: ${card.title}`,
      choices: parseJsonStringArray(card.quizOptionsJson),
      activeCalc,
    };

    if (!unlocked) {
      base.requiredTier = tier === "paid" ? "paid" : "login";
      base.teaserLine =
        tier === "paid"
          ? `Thẻ ${tierBadge} — mở khóa bằng Học Tốt Plus để xem đầy đủ công thức rút gọn và mẹo nhớ.`
          : `Thẻ công thức chuẩn SGK — đăng nhập miễn phí để xem công thức chuẩn và mẹo nhớ nhanh.`;
      return base;
    }

    base.correctAnswer = card.formulaTex;
    base.solution = card.tipTex;
    base.formulaCards = [
      {
        slug: card.slug,
        title: card.title,
        tier: card.tier,
        formulaTex: card.formulaTex,
        tipTex: card.tipTex,
      },
    ];
    return base;
  }

  return { found: false, reason: "Loại nội dung chia sẻ không hợp lệ." };
}

function escapeHtmlAttr(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function normalizeCourseShareSlug(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

/**
 * W3-M5: Trả metadata OpenGraph cho /s/khoa-hoc/:slug CHỈ KHI khóa học có
 * status = 'published' VÀ không nằm trong danh sách khóa đã lưu trữ (archived).
 * Mọi khóa draft / archived / không tồn tại trả null (-> HTTP 404 + noindex, nofollow).
 */
export function getPublishedCourseShareOgMeta(
  db: unknown,
  slug: string,
  origin: string,
): SharedFrameOgMeta | null {
  const cleanSlug = String(slug ?? "").trim();
  if (!cleanSlug || cleanSlug.length > 120) return null;
  const d = db as { all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[] };
  if (typeof d?.all !== "function") return null;

  try {
    const hasCourses = d.all<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'courses' LIMIT 1`,
    )[0];
    if (!hasCourses) return null;

    const archivedIds = getArchivedCourseIdsW2Db(db);
    const idPrefixMatch = /^(\d+)(?:-|$)/.exec(cleanSlug);
    const parsedId = idPrefixMatch ? Number(idPrefixMatch[1]) : null;

    const rows = parsedId && Number.isInteger(parsedId) && parsedId > 0
      ? d.all<{ id: number; title: string; grade?: string; description?: string; status: string }>(
          sql`SELECT id, title, grade, description, status FROM courses WHERE id = ${parsedId} LIMIT 1`,
        )
      : d.all<{ id: number; title: string; grade?: string; description?: string; status: string }>(
          sql`SELECT id, title, grade, description, status FROM courses WHERE status = 'published' ORDER BY id DESC LIMIT 500`,
        );

    let matched: { id: number; title: string; grade?: string; description?: string; status: string } | null = null;
    if (parsedId && rows[0]) {
      const c = rows[0];
      if (c.status === "published" && !archivedIds.has(Number(c.id))) {
        matched = c;
      }
    } else {
      const targetNorm = normalizeCourseShareSlug(cleanSlug);
      if (targetNorm) {
        for (const c of rows) {
          if (c.status !== "published" || archivedIds.has(Number(c.id))) continue;
          const titleSlug = normalizeCourseShareSlug(c.title);
          if (titleSlug === targetNorm || `${c.id}-${titleSlug}` === targetNorm) {
            matched = c;
            break;
          }
        }
      }
    }

    if (!matched) return null;

    const cleanOrigin = origin.replace(/\/+$/, "") || "https://hocgihocdi.online";
    const plainTitle = latexToPlainUnicode(matched.title, 90);
    const plainDesc = latexToPlainUnicode(matched.description ?? "", 180);
    const gradePart = matched.grade ? `${matched.grade} · ` : "";
    return {
      title: `${gradePart}${plainTitle} — Khóa học | Học Gì Học Đi`,
      description: plainDesc || `Khóa học ${plainTitle} trên nền tảng Toán THPT Học Gì Học Đi.`,
      url: `${cleanOrigin}/s/khoa-hoc/${encodeURIComponent(cleanSlug)}`,
      image: `${cleanOrigin}/og-banner.svg`,
      type: "article",
    };
  } catch {
    return null;
  }
}

export interface SharedCourseSyllabusItem {
  kind: "exam" | "lesson";
  position: number;
  title: string;
  isFreePreview: boolean;
  locked: boolean;
  previewToken: string | null;
  durationMinutes: number;
}

export interface SharedCoursePreviewPayload {
  found: true;
  id: number;
  slug: string;
  canonicalPath: string;
  title: string;
  grade: string;
  description: string;
  audienceText: string;
  badgeText: string;
  productKind: string;
  targetSegment: string;
  priceVnd: number;
  listPriceVnd: number;
  syllabus: SharedCourseSyllabusItem[];
  freePreviewCount: number;
  totalItemCount: number;
}

export function isCourseShareFeatureEnabledW7(): boolean {
  return process.env.FF_COURSE_SHARE_V105 !== "0";
}

/**
 * W7-3 (R41-067..068 | Yêu cầu A3): Xem trước công khai khóa học qua /s/khoa-hoc/:slug.
 * Giữ chặt 100% chốt bảo mật từ W3-M5:
 * - Khóa học draft / private / archived trả null (-> HTTP 404).
 * - TUYỆT ĐỐI 0 ghi vào `course_enrollments` (chỉ đọc SELECT thuần túy).
 * - Khách chưa mua chỉ nhận thông tin giới thiệu + danh sách đề mục và CHỈ nhận token học thử cho mục `isFreePreview = true`.
 */
export function getPublicSharedCoursePreviewDb(
  db: unknown,
  slug: string,
): SharedCoursePreviewPayload | null {
  if (!isCourseShareFeatureEnabledW7()) return null;
  const cleanSlug = String(slug ?? "").trim();
  if (!cleanSlug || cleanSlug.length > 120) return null;
  const d = db as { all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[] };
  if (typeof d?.all !== "function") return null;

  try {
    const tables = new Set(
      (d.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`) ?? []).map((t) => String(t.name)),
    );
    if (!tables.has("courses")) return null;

    const archivedIds = getArchivedCourseIdsW2Db(db);
    const idPrefixMatch = /^(\d+)(?:-|$)/.exec(cleanSlug);
    const parsedId = idPrefixMatch ? Number(idPrefixMatch[1]) : null;

    const rows = parsedId && Number.isInteger(parsedId) && parsedId > 0
      ? d.all<Record<string, unknown>>(sql`SELECT * FROM courses WHERE id = ${parsedId} LIMIT 1`)
      : d.all<Record<string, unknown>>(sql`SELECT * FROM courses WHERE status = 'published' ORDER BY id DESC LIMIT 500`);

    let matched: Record<string, unknown> | null = null;
    if (parsedId && rows[0]) {
      const c = rows[0];
      if (String(c.status ?? "") === "published" && !archivedIds.has(Number(c.id))) {
        matched = c;
      }
    } else {
      const targetNorm = normalizeCourseShareSlug(cleanSlug);
      if (targetNorm) {
        for (const c of rows) {
          if (String(c.status ?? "") !== "published" || archivedIds.has(Number(c.id))) continue;
          const titleSlug = normalizeCourseShareSlug(String(c.title ?? ""));
          if (titleSlug === targetNorm || `${Number(c.id)}-${titleSlug}` === targetNorm) {
            matched = c;
            break;
          }
        }
      }
    }
    if (!matched) return null;

    const courseId = Number(matched.id);
    const title = String(matched.title ?? "");
    const canonicalSlug = `${courseId}-${normalizeCourseShareSlug(title) || "khoa-hoc"}`;
    const syllabus: SharedCourseSyllabusItem[] = [];

    if (tables.has("course_exam_items")) {
      const examItems = d.all<Record<string, unknown>>(
        sql`
          SELECT cei.slot_number, cei.title_override, cei.is_free_preview, cei.duration_minutes,
                 cei.library_exam_id, cei.generated_exam_id,
                 le.title AS lib_title, ge.title AS gen_title
          FROM course_exam_items cei
          LEFT JOIN library_exams le ON le.id = cei.library_exam_id
          LEFT JOIN generated_exams ge ON ge.id = cei.generated_exam_id
          WHERE cei.course_id = ${courseId}
          ORDER BY cei.slot_number ASC, cei.id ASC
          LIMIT 60
        `,
      );

      // Chỉ tra shareToken công khai cho các mục có is_free_preview = 1
      const freeTokenByLibId = new Map<number, string>();
      const freeTokenByGenId = new Map<number, string>();
      if (tables.has("exam_share_links")) {
        const freeLibIds = examItems
          .filter((r) => Number(r.is_free_preview ?? 0) === 1 && Number(r.library_exam_id ?? 0) > 0)
          .map((r) => Number(r.library_exam_id));
        const freeGenIds = examItems
          .filter((r) => Number(r.is_free_preview ?? 0) === 1 && Number(r.generated_exam_id ?? 0) > 0)
          .map((r) => Number(r.generated_exam_id));
        if (freeLibIds.length > 0) {
          const linkRows = d.all<{ library_exam_id: number; token: string }>(
            sql`SELECT library_exam_id, token FROM exam_share_links WHERE library_exam_id IN (${sql.join(freeLibIds.map((x) => sql`${x}`), sql`, `)}) ORDER BY id DESC`,
          );
          for (const lr of linkRows) {
            if (!freeTokenByLibId.has(Number(lr.library_exam_id))) {
              freeTokenByLibId.set(Number(lr.library_exam_id), String(lr.token));
            }
          }
        }
        if (freeGenIds.length > 0) {
          const linkRows = d.all<{ exam_id: number; token: string }>(
            sql`SELECT exam_id, token FROM exam_share_links WHERE exam_id IN (${sql.join(freeGenIds.map((x) => sql`${x}`), sql`, `)}) ORDER BY id DESC`,
          );
          for (const lr of linkRows) {
            if (!freeTokenByGenId.has(Number(lr.exam_id))) {
              freeTokenByGenId.set(Number(lr.exam_id), String(lr.token));
            }
          }
        }
      }

      for (let i = 0; i < examItems.length; i++) {
        const r = examItems[i]!;
        const isFree = Number(r.is_free_preview ?? 0) === 1;
        const libId = Number(r.library_exam_id ?? 0);
        const genId = Number(r.generated_exam_id ?? 0);
        const token = isFree
          ? (libId > 0 ? freeTokenByLibId.get(libId) ?? null : genId > 0 ? freeTokenByGenId.get(genId) ?? null : null)
          : null;
        syllabus.push({
          kind: "exam",
          position: Number(r.slot_number ?? i + 1),
          title: String(r.title_override || r.lib_title || r.gen_title || `Đề luyện số ${i + 1}`),
          isFreePreview: isFree,
          locked: !isFree,
          previewToken: token,
          durationMinutes: Number(r.duration_minutes ?? 90),
        });
      }
    }

    if (syllabus.length === 0 && tables.has("lessons")) {
      const lCols = new Set((d.all<{ name: string }>(sql`PRAGMA table_info(lessons)`) ?? []).map((c) => c.name));
      const freeExpr = lCols.has("is_free_preview") ? sql`COALESCE(is_free_preview, 0)` : sql`0`;
      const lessonRows = d.all<{ id: number; position: number; title: string; duration_minutes: number; is_free_preview: number }>(
        sql`
          SELECT id, position, title, COALESCE(duration_minutes, 15) AS duration_minutes,
                 ${freeExpr} AS is_free_preview
          FROM lessons
          WHERE course_id = ${courseId}
          ORDER BY position ASC, id ASC
          LIMIT 80
        `,
      );
      for (let i = 0; i < lessonRows.length; i++) {
        const l = lessonRows[i]!;
        const isFree = Number(l.is_free_preview ?? 0) === 1;
        syllabus.push({
          kind: "lesson",
          position: Number(l.position ?? i + 1),
          title: String(l.title ?? `Bài ${i + 1}`),
          isFreePreview: isFree,
          locked: !isFree,
          previewToken: null,
          durationMinutes: Number(l.duration_minutes ?? 15),
        });
      }
    }

    return {
      found: true,
      id: courseId,
      slug: canonicalSlug,
      canonicalPath: `/s/khoa-hoc/${canonicalSlug}`,
      title,
      grade: String(matched.grade ?? "Lớp 12"),
      description: String(matched.description ?? ""),
      audienceText: String(matched.audience_text ?? ""),
      badgeText: String(matched.badge_text ?? ""),
      productKind: String(matched.product_kind ?? "exam_pack"),
      targetSegment: String(matched.target_segment ?? "tn_7plus"),
      priceVnd: Number(matched.price_vnd ?? 0),
      listPriceVnd: Number(matched.list_price_vnd ?? 0),
      syllabus,
      freePreviewCount: syllabus.filter((s) => s.isFreePreview).length,
      totalItemCount: syllabus.length,
    };
  } catch {
    return null;
  }
}

/** Tạo metadata OpenGraph Unicode sạch cho GET /s/:loai/:slug (luôn chạy với vai trò guest để không bao giờ lộ đáp án/lời giải). */
export async function getSharedFrameOgMeta(
  db: any,
  input: {
    type: ShareFrameType;
    slug: string;
    calc?: "580" | "880";
    origin: string;
  },
  opts?: { secret?: string; standaloneDir?: string },
): Promise<SharedFrameOgMeta | null> {
  const res = await resolveSharedFrame(db, "guest", input, opts);
  if (!res.found) return null;

  const cleanOrigin = input.origin.replace(/\/+$/, "") || "https://hocgihocdi.online";
  const plainTitle = latexToPlainUnicode(res.title, 90);
  const plainStem = latexToPlainUnicode(res.stem, 180);
  const typeLabel =
    res.type === "casio"
      ? `Bấm máy Casio ${res.activeCalc === "880" ? "fx-880BTG" : "fx-580VN X"}`
      : res.type === "cau-hoi"
        ? "Bài tập Toán"
        : "Khung kiến thức Toán";

  const gradePart = res.grade ? `${res.grade} · ` : "";
  const title = `${gradePart}${plainTitle} — ${typeLabel} | Học Gì Học Đi`;
  const description =
    plainStem ||
    `${typeLabel} ${res.topicName ? `(${res.topicName}) ` : ""}trên nền tảng Toán THPT Học Gì Học Đi.`;

  return {
    title,
    description,
    url: `${cleanOrigin}${res.canonicalPath}`,
    image: `${cleanOrigin}/icon-512.png`,
    type: "article",
  };
}

/** Bơm động các thẻ <title>, OpenGraph và Twitter Card vào index.html của SPA. */
export function buildSharedFrameOgHtml(indexHtml: string, meta: SharedFrameOgMeta): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeUrl = escapeHtmlAttr(meta.url);
  const safeImage = escapeHtmlAttr(meta.image);

  // Gỡ thẻ <title> và og:/twitter: cũ nếu có để tránh trùng lặp khi crawler Zalo/FB đọc
  let html = indexHtml
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\b[^>]*(?:property|name)\s*=\s*["'](?:og:|twitter:|description)[^"']*["'][^>]*>\s*/gi, "");

  const headTags = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:site_name" content="Học Gì Học Đi" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
  ].join("\n  ");

  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (openHead) => `${openHead}\n  ${headTags}`);
  }
  return `${headTags}\n${html}`;
}

/** Cấu hình Apple Universal Links cho /.well-known/apple-app-site-association. */
export function buildAppleAppSiteAssociation(): Record<string, unknown> {
  const teamId = (process.env.APPLE_TEAM_ID ?? "TEAMID0000").trim() || "TEAMID0000";
  const bundleId = (process.env.APPLE_BUNDLE_ID ?? "online.hocgihocdi.app").trim() || "online.hocgihocdi.app";
  const appId = `${teamId}.${bundleId}`;
  return {
    applinks: {
      apps: [],
      details: [
        {
          appID: appId,
          appIDs: [appId],
          paths: ["/s/*"],
          components: [{ "/": "/s/*", comment: "Khung chia sẻ 3 tầng Học Gì Học Đi" }],
        },
      ],
    },
  };
}

/** Cấu hình Android App Links cho /.well-known/assetlinks.json. */
export function buildAndroidAssetLinks(): Array<Record<string, unknown>> {
  const pkg = (process.env.ANDROID_PACKAGE_NAME ?? "online.hocgihocdi.app").trim() || "online.hocgihocdi.app";
  const rawPrints = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS ?? "").trim();
  const fingerprints = rawPrints
    ? rawPrints
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : ["00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00"];
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: pkg,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
