// Hệ thống Mã giảm giá (Voucher) & Tiếp thị liên kết Đại sứ Giáo viên (migration 0078).
// Hoàn toàn additive — khởi tạo bảng an toàn trên app.db hoặc :memory: test DB.

import { sql } from "drizzle-orm";
import { ensureShuffleSchema } from "./shuffleService";

export type PromoDiscountKind = "percent" | "fixed_vnd";
export type PromoScope = "all" | "student_plus" | "course" | "shuffle";
export type PromoOrderKind = "student_plus" | "course" | "shuffle";

export interface PromoCodeRow {
  id: number;
  code: string;
  label: string;
  discountKind: PromoDiscountKind;
  discountValue: number;
  maxDiscountVnd: number | null;
  minOrderVnd: number;
  applicableScopes: PromoScope;
  applicableTiers: string[];
  maxUses: number | null;
  maxUsesPerEmail: number;
  usedCount: number;
  affiliateTeacherId: number | null;
  rewardTeacherCredits: number;
  rewardCommissionPercent: number;
  startsAt: number | null;
  expiresAt: number | null;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PromoValidationResult {
  valid: boolean;
  reason?: string;
  promoId?: number;
  code?: string;
  label?: string;
  originalAmountVnd: number;
  discountAmountVnd: number;
  finalAmountVnd: number;
  affiliateTeacherId?: number | null;
  rewardTeacherCredits?: number;
  rewardCommissionPercent?: number;
}

export interface PromoAdminSummaryRow extends PromoCodeRow {
  affiliateTeacherName: string;
  affiliateTeacherEmail: string;
  paidOrdersCount: number;
  totalRevenueVnd: number;
  totalDiscountVnd: number;
  totalRewardedCredits: number;
  totalCommissionVnd: number;
}

const initializedPromoDbs = new WeakSet<object>();

type AnyDrizzleDb = {
  run: (query: ReturnType<typeof sql>) => unknown;
  all?: <T = Record<string, unknown>>(query: ReturnType<typeof sql>) => T[];
};

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const d = db as AnyDrizzleDb;
  if (typeof d.all === "function") return d.all<T>(query) ?? [];
  return [];
}

function tableExists(db: unknown, name: string): boolean {
  return Boolean(
    dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
    )[0],
  );
}

/** Chuẩn hóa mã giảm giá: bỏ dấu tiếng Việt, IN HOA, giữ A-Z 0-9 _ -, độ dài 3..24. */
export function normalizePromoCode(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 24);
}

export function ensurePromoSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedPromoDbs.has(db)) return;
  const d = db as AnyDrizzleDb;
  if (typeof d.run !== "function") return;

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS promo_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        code TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL DEFAULT '',
        discount_kind TEXT NOT NULL DEFAULT 'percent',
        discount_value INTEGER NOT NULL,
        max_discount_vnd INTEGER,
        min_order_vnd INTEGER NOT NULL DEFAULT 0,
        applicable_scopes TEXT NOT NULL DEFAULT 'all',
        applicable_tiers_json TEXT NOT NULL DEFAULT '[]',
        max_uses INTEGER,
        max_uses_per_email INTEGER NOT NULL DEFAULT 1,
        used_count INTEGER NOT NULL DEFAULT 0,
        affiliate_teacher_id INTEGER,
        reward_teacher_credits INTEGER NOT NULL DEFAULT 0,
        reward_commission_percent INTEGER NOT NULL DEFAULT 0,
        starts_at INTEGER,
        expires_at INTEGER,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua nếu đã tồn tại
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS promo_redemptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        promo_code_id INTEGER NOT NULL,
        code TEXT NOT NULL,
        order_kind TEXT NOT NULL,
        order_code TEXT NOT NULL UNIQUE,
        buyer_email TEXT NOT NULL DEFAULT '',
        original_amount_vnd INTEGER NOT NULL,
        discount_amount_vnd INTEGER NOT NULL,
        final_amount_vnd INTEGER NOT NULL,
        affiliate_teacher_id INTEGER,
        rewarded_credits INTEGER NOT NULL DEFAULT 0,
        commission_vnd INTEGER NOT NULL DEFAULT 0,
        paid_at INTEGER NOT NULL
      )
    `);
    d.run(sql`CREATE INDEX IF NOT EXISTS promo_redemptions_code_email_idx ON promo_redemptions (promo_code_id, buyer_email)`);
    d.run(sql`CREATE INDEX IF NOT EXISTS promo_redemptions_affiliate_idx ON promo_redemptions (affiliate_teacher_id, paid_at)`);
  } catch {
    // Bỏ qua
  }

  for (const alterSql of [
    sql`ALTER TABLE student_plus_orders ADD COLUMN promo_code TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN original_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN discount_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE orders ADD COLUMN promo_code TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN original_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE orders ADD COLUMN discount_amount_vnd INTEGER NOT NULL DEFAULT 0`,
  ]) {
    try {
      d.run(alterSql);
    } catch {
      // Cột đã tồn tại hoặc bảng chưa tạo trong unit test cô lập
    }
  }

  initializedPromoDbs.add(db);
}

function parseTiersJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => String(v).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function mapPromoRow(r: Record<string, unknown>): PromoCodeRow {
  return {
    id: Number(r.id),
    code: String(r.code ?? ""),
    label: String(r.label ?? ""),
    discountKind: r.discount_kind === "fixed_vnd" ? "fixed_vnd" : "percent",
    discountValue: Math.max(0, Number(r.discount_value ?? 0)),
    maxDiscountVnd: r.max_discount_vnd !== null && r.max_discount_vnd !== undefined ? Number(r.max_discount_vnd) : null,
    minOrderVnd: Math.max(0, Number(r.min_order_vnd ?? 0)),
    applicableScopes:
      r.applicable_scopes === "student_plus" || r.applicable_scopes === "course" || r.applicable_scopes === "shuffle"
        ? r.applicable_scopes
        : "all",
    applicableTiers: parseTiersJson(r.applicable_tiers_json as string | undefined),
    maxUses: r.max_uses !== null && r.max_uses !== undefined ? Number(r.max_uses) : null,
    maxUsesPerEmail: Math.max(1, Number(r.max_uses_per_email ?? 1)),
    usedCount: Math.max(0, Number(r.used_count ?? 0)),
    affiliateTeacherId:
      r.affiliate_teacher_id !== null && r.affiliate_teacher_id !== undefined
        ? Number(r.affiliate_teacher_id)
        : null,
    rewardTeacherCredits: Math.max(0, Number(r.reward_teacher_credits ?? 0)),
    rewardCommissionPercent: Math.max(0, Math.min(100, Number(r.reward_commission_percent ?? 0))),
    startsAt: r.starts_at !== null && r.starts_at !== undefined ? Number(r.starts_at) : null,
    expiresAt: r.expires_at !== null && r.expires_at !== undefined ? Number(r.expires_at) : null,
    enabled: Boolean(r.enabled),
    createdAt: Number(r.created_at ?? 0),
    updatedAt: Number(r.updated_at ?? 0),
  };
}

/** Kiểm tra điều kiện & tính số tiền sau khi áp mã giảm giá (khóa sàn VietQR >= 10.000đ). */
export function validatePromoCodeForAmount(
  db: unknown,
  opts: {
    code: string;
    scope: PromoOrderKind;
    baseAmountVnd: number;
    tier?: string;
    buyerEmail?: string;
    nowMs?: number;
  },
): PromoValidationResult {
  ensurePromoSchema(db);
  const base = Math.max(0, Math.round(opts.baseAmountVnd));
  const cleanCode = normalizePromoCode(opts.code);
  if (cleanCode.length < 3) {
    return { valid: false, reason: "Mã giảm giá phải có từ 3 ký tự trở lên.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }

  const rawRow = dbAll<Record<string, unknown>>(
    db,
    sql`SELECT * FROM promo_codes WHERE code = ${cleanCode} LIMIT 1`,
  )[0];
  if (!rawRow) {
    return { valid: false, reason: "Không tìm thấy mã ưu đãi này.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }
  const promo = mapPromoRow(rawRow);
  const now = opts.nowMs ?? Date.now();

  if (!promo.enabled) {
    return { valid: false, reason: "Mã ưu đãi này hiện đang tạm tắt.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }
  if (promo.startsAt !== null && now < promo.startsAt) {
    return { valid: false, reason: "Mã ưu đãi chưa đến thời gian áp dụng.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }
  if (promo.expiresAt !== null && now > promo.expiresAt) {
    return { valid: false, reason: "Mã ưu đãi đã hết hạn sử dụng.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }
  if (promo.applicableScopes !== "all" && promo.applicableScopes !== opts.scope) {
    return { valid: false, reason: "Mã ưu đãi không áp dụng cho loại sản phẩm này.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }
  if (promo.applicableTiers.length > 0 && opts.tier && !promo.applicableTiers.includes(opts.tier)) {
    return { valid: false, reason: "Mã ưu đãi chỉ áp dụng cho một số gói nhất định.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }
  if (base < promo.minOrderVnd) {
    return {
      valid: false,
      reason: `Mã ưu đãi áp dụng cho đơn từ ${promo.minOrderVnd.toLocaleString("vi-VN")}đ trở lên.`,
      originalAmountVnd: base,
      discountAmountVnd: 0,
      finalAmountVnd: base,
    };
  }
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
    return { valid: false, reason: "Mã ưu đãi đã hết tổng số lượt sử dụng.", originalAmountVnd: base, discountAmountVnd: 0, finalAmountVnd: base };
  }

  const cleanEmail = (opts.buyerEmail ?? "").trim().toLowerCase();
  if (cleanEmail) {
    const emailRow = dbAll<{ cnt: number }>(
      db,
      sql`SELECT COUNT(*) AS cnt FROM promo_redemptions WHERE promo_code_id = ${promo.id} AND LOWER(TRIM(buyer_email)) = ${cleanEmail}`,
    )[0];
    const usedByEmail = Math.max(0, Number(emailRow?.cnt ?? 0));
    if (usedByEmail >= promo.maxUsesPerEmail) {
      return {
        valid: false,
        reason: `Email này đã dùng hết ${promo.maxUsesPerEmail} lượt áp mã ${promo.code}.`,
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
  }

  let rawDiscount = 0;
  if (promo.discountKind === "percent") {
    const pct = Math.max(1, Math.min(90, promo.discountValue));
    rawDiscount = Math.floor(((base * pct) / 100) / 1000) * 1000;
    if (promo.maxDiscountVnd !== null && promo.maxDiscountVnd > 0) {
      rawDiscount = Math.min(rawDiscount, promo.maxDiscountVnd);
    }
  } else {
    rawDiscount = Math.floor(Math.max(0, promo.discountValue) / 1000) * 1000;
  }

  // Khóa sàn VietQR >= 10.000đ chuẩn NAPAS
  const minFloor = base >= 10_000 ? 10_000 : base;
  const finalAmountVnd = Math.max(minFloor, base - rawDiscount);
  const discountAmountVnd = Math.max(0, base - finalAmountVnd);

  return {
    valid: true,
    promoId: promo.id,
    code: promo.code,
    label: promo.label || `Giảm ${discountAmountVnd.toLocaleString("vi-VN")}đ`,
    originalAmountVnd: base,
    discountAmountVnd,
    finalAmountVnd,
    affiliateTeacherId: promo.affiliateTeacherId,
    rewardTeacherCredits: promo.rewardTeacherCredits,
    rewardCommissionPercent: promo.rewardCommissionPercent,
  };
}

/** Ghi nhận đơn 'paid' đã dùng mã (idempotent theo order_code), tăng used_count và thưởng lượt trộn đề cho Đại sứ GV. */
export function recordPaidPromoRedemption(
  db: unknown,
  opts: {
    code: string;
    orderKind: PromoOrderKind;
    orderCode: string;
    buyerEmail: string;
    originalAmountVnd: number;
    discountAmountVnd: number;
    finalAmountVnd: number;
    nowMs?: number;
  },
): { recorded: boolean; rewardedCredits: number; affiliateTeacherId: number | null } {
  ensurePromoSchema(db);
  const cleanCode = normalizePromoCode(opts.code);
  if (!cleanCode) return { recorded: false, rewardedCredits: 0, affiliateTeacherId: null };

  const rawRow = dbAll<Record<string, unknown>>(
    db,
    sql`SELECT * FROM promo_codes WHERE code = ${cleanCode} LIMIT 1`,
  )[0];
  if (!rawRow) return { recorded: false, rewardedCredits: 0, affiliateTeacherId: null };
  const promo = mapPromoRow(rawRow);
  const now = opts.nowMs ?? Date.now();
  const cleanEmail = (opts.buyerEmail ?? "").trim().toLowerCase();
  const original = Math.max(0, Math.round(opts.originalAmountVnd || opts.finalAmountVnd + opts.discountAmountVnd));
  const discount = Math.max(0, Math.round(opts.discountAmountVnd));
  const finalAmt = Math.max(0, Math.round(opts.finalAmountVnd));
  const commissionVnd =
    promo.affiliateTeacherId && promo.affiliateTeacherId > 0 && promo.rewardCommissionPercent > 0
      ? Math.floor(((finalAmt * promo.rewardCommissionPercent) / 100) / 1000) * 1000
      : 0;
  const rewardedCredits =
    promo.affiliateTeacherId && promo.affiliateTeacherId > 0 ? Math.max(0, promo.rewardTeacherCredits) : 0;

  const d = db as AnyDrizzleDb;
  const res = d.run(sql`
    INSERT OR IGNORE INTO promo_redemptions (
      promo_code_id, code, order_kind, order_code, buyer_email,
      original_amount_vnd, discount_amount_vnd, final_amount_vnd,
      affiliate_teacher_id, rewarded_credits, commission_vnd, paid_at
    ) VALUES (
      ${promo.id}, ${promo.code}, ${opts.orderKind}, ${opts.orderCode}, ${cleanEmail},
      ${original}, ${discount}, ${finalAmt},
      ${promo.affiliateTeacherId}, ${rewardedCredits}, ${commissionVnd}, ${now}
    )
  `) as { changes?: number } | undefined;

  if (res && typeof res.changes === "number" && res.changes === 0) {
    return { recorded: false, rewardedCredits: 0, affiliateTeacherId: promo.affiliateTeacherId };
  }

  d.run(sql`
    UPDATE promo_codes
    SET used_count = used_count + 1, updated_at = ${now}
    WHERE id = ${promo.id}
  `);

  // Tự động thưởng lượt trộn đề Word/LaTeX vào ví giáo viên đại sứ
  if (promo.affiliateTeacherId && promo.affiliateTeacherId > 0 && rewardedCredits > 0) {
    try {
      ensureShuffleSchema(db);
      d.run(sql`
        INSERT INTO teacher_shuffle_wallets (teacher_id, credits, total_purchased, free_grant_claimed, canonical_email, updated_at)
        VALUES (${promo.affiliateTeacherId}, ${rewardedCredits}, 0, 0, '', ${now})
        ON CONFLICT(teacher_id) DO UPDATE SET
          credits = credits + ${rewardedCredits},
          updated_at = ${now}
      `);
    } catch {
      // Bỏ qua nếu môi trường test không khởi tạo bảng ví trộn đề
    }
  }

  return { recorded: true, rewardedCredits, affiliateTeacherId: promo.affiliateTeacherId };
}

export function listPromoCodesAdmin(db: unknown): {
  promos: PromoAdminSummaryRow[];
  totals: { totalRedemptions: number; totalRevenueVnd: number; totalRewardedCredits: number; totalCommissionVnd: number };
} {
  ensurePromoSchema(db);
  const rows = dbAll<Record<string, unknown>>(db, sql`SELECT * FROM promo_codes ORDER BY id DESC LIMIT 200`);
  const aggRows = dbAll<{
    promo_code_id: number;
    cnt: number;
    rev: number;
    disc: number;
    creds: number;
    comm: number;
  }>(
    db,
    sql`
      SELECT promo_code_id,
             COUNT(*) AS cnt,
             COALESCE(SUM(final_amount_vnd), 0) AS rev,
             COALESCE(SUM(discount_amount_vnd), 0) AS disc,
             COALESCE(SUM(rewarded_credits), 0) AS creds,
             COALESCE(SUM(commission_vnd), 0) AS comm
      FROM promo_redemptions
      GROUP BY promo_code_id
    `,
  );
  const aggById = new Map(aggRows.map((a) => [Number(a.promo_code_id), a]));

  const teacherMap = new Map<number, { name: string; email: string }>();
  if (tableExists(db, "teachers")) {
    try {
      const tRows = dbAll<{ id: number; name: string; email: string }>(
        db,
        sql`SELECT id, name, email FROM teachers LIMIT 500`,
      );
      for (const t of tRows) teacherMap.set(Number(t.id), { name: t.name ?? "", email: t.email ?? "" });
    } catch {
      // Bỏ qua
    }
  }

  let totalRedemptions = 0;
  let totalRevenueVnd = 0;
  let totalRewardedCredits = 0;
  let totalCommissionVnd = 0;

  const promos: PromoAdminSummaryRow[] = rows.map((raw) => {
    const p = mapPromoRow(raw);
    const agg = aggById.get(p.id);
    const t = p.affiliateTeacherId ? teacherMap.get(p.affiliateTeacherId) : undefined;
    const paidOrdersCount = Number(agg?.cnt ?? 0);
    const rev = Number(agg?.rev ?? 0);
    const disc = Number(agg?.disc ?? 0);
    const creds = Number(agg?.creds ?? 0);
    const comm = Number(agg?.comm ?? 0);
    totalRedemptions += paidOrdersCount;
    totalRevenueVnd += rev;
    totalRewardedCredits += creds;
    totalCommissionVnd += comm;
    return {
      ...p,
      affiliateTeacherName: t?.name ?? "",
      affiliateTeacherEmail: t?.email ?? "",
      paidOrdersCount,
      totalRevenueVnd: rev,
      totalDiscountVnd: disc,
      totalRewardedCredits: creds,
      totalCommissionVnd: comm,
    };
  });

  return {
    promos,
    totals: { totalRedemptions, totalRevenueVnd, totalRewardedCredits, totalCommissionVnd },
  };
}

export function savePromoCodeAdmin(
  db: unknown,
  input: {
    id?: number;
    code: string;
    label?: string;
    discountKind: PromoDiscountKind;
    discountValue: number;
    maxDiscountVnd?: number | null;
    minOrderVnd?: number;
    applicableScopes?: PromoScope;
    applicableTiers?: string[];
    maxUses?: number | null;
    maxUsesPerEmail?: number;
    affiliateTeacherId?: number | null;
    affiliateTeacherEmail?: string;
    rewardTeacherCredits?: number;
    rewardCommissionPercent?: number;
    startsAt?: number | null;
    expiresAt?: number | null;
    enabled?: boolean;
  },
): PromoCodeRow {
  ensurePromoSchema(db);
  const code = normalizePromoCode(input.code);
  if (code.length < 3 || code.length > 24) {
    throw new Error("Mã giảm giá phải gồm 3–24 ký tự chữ/số không dấu.");
  }
  const discountKind: PromoDiscountKind = input.discountKind === "fixed_vnd" ? "fixed_vnd" : "percent";
  const discountValue =
    discountKind === "percent"
      ? Math.max(1, Math.min(90, Math.round(input.discountValue)))
      : Math.max(1000, Math.min(10_000_000, Math.round(input.discountValue)));
  const maxDiscountVnd =
    input.maxDiscountVnd !== undefined && input.maxDiscountVnd !== null && input.maxDiscountVnd > 0
      ? Math.round(input.maxDiscountVnd)
      : null;
  const minOrderVnd = Math.max(0, Math.round(input.minOrderVnd ?? 0));
  const applicableScopes: PromoScope =
    input.applicableScopes === "student_plus" ||
    input.applicableScopes === "course" ||
    input.applicableScopes === "shuffle"
      ? input.applicableScopes
      : "all";
  const tiersJson = JSON.stringify((input.applicableTiers ?? []).filter(Boolean));
  const maxUses =
    input.maxUses !== undefined && input.maxUses !== null && input.maxUses > 0
      ? Math.round(input.maxUses)
      : null;
  const maxUsesPerEmail = Math.max(1, Math.min(100, Math.round(input.maxUsesPerEmail ?? 1)));

  let affiliateTeacherId: number | null =
    input.affiliateTeacherId && input.affiliateTeacherId > 0 ? Math.round(input.affiliateTeacherId) : null;
  if (!affiliateTeacherId && input.affiliateTeacherEmail?.trim() && tableExists(db, "teachers")) {
    const tEmail = input.affiliateTeacherEmail.trim().toLowerCase();
    const hit = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM teachers WHERE LOWER(TRIM(email)) = ${tEmail} LIMIT 1`,
    )[0];
    if (!hit) {
      throw new Error(`Không tìm thấy giáo viên nào có email ${input.affiliateTeacherEmail.trim()}.`);
    }
    affiliateTeacherId = Number(hit.id);
  }
  const rewardTeacherCredits = Math.max(0, Math.min(500, Math.round(input.rewardTeacherCredits ?? 0)));
  const rewardCommissionPercent = Math.max(0, Math.min(50, Math.round(input.rewardCommissionPercent ?? 0)));
  const startsAt = input.startsAt ?? null;
  const expiresAt = input.expiresAt ?? null;
  const enabled = input.enabled !== false ? 1 : 0;
  const label = (input.label ?? "").trim().slice(0, 140);
  const now = Date.now();
  const d = db as AnyDrizzleDb;

  if (input.id && input.id > 0) {
    d.run(sql`
      UPDATE promo_codes
      SET code = ${code},
          label = ${label},
          discount_kind = ${discountKind},
          discount_value = ${discountValue},
          max_discount_vnd = ${maxDiscountVnd},
          min_order_vnd = ${minOrderVnd},
          applicable_scopes = ${applicableScopes},
          applicable_tiers_json = ${tiersJson},
          max_uses = ${maxUses},
          max_uses_per_email = ${maxUsesPerEmail},
          affiliate_teacher_id = ${affiliateTeacherId},
          reward_teacher_credits = ${rewardTeacherCredits},
          reward_commission_percent = ${rewardCommissionPercent},
          starts_at = ${startsAt},
          expires_at = ${expiresAt},
          enabled = ${enabled},
          updated_at = ${now}
      WHERE id = ${input.id}
    `);
  } else {
    d.run(sql`
      INSERT INTO promo_codes (
        code, label, discount_kind, discount_value, max_discount_vnd, min_order_vnd,
        applicable_scopes, applicable_tiers_json, max_uses, max_uses_per_email, used_count,
        affiliate_teacher_id, reward_teacher_credits, reward_commission_percent,
        starts_at, expires_at, enabled, created_at, updated_at
      ) VALUES (
        ${code}, ${label}, ${discountKind}, ${discountValue}, ${maxDiscountVnd}, ${minOrderVnd},
        ${applicableScopes}, ${tiersJson}, ${maxUses}, ${maxUsesPerEmail}, 0,
        ${affiliateTeacherId}, ${rewardTeacherCredits}, ${rewardCommissionPercent},
        ${startsAt}, ${expiresAt}, ${enabled}, ${now}, ${now}
      )
      ON CONFLICT(code) DO UPDATE SET
        label = excluded.label,
        discount_kind = excluded.discount_kind,
        discount_value = excluded.discount_value,
        max_discount_vnd = excluded.max_discount_vnd,
        min_order_vnd = excluded.min_order_vnd,
        applicable_scopes = excluded.applicable_scopes,
        applicable_tiers_json = excluded.applicable_tiers_json,
        max_uses = excluded.max_uses,
        max_uses_per_email = excluded.max_uses_per_email,
        affiliate_teacher_id = excluded.affiliate_teacher_id,
        reward_teacher_credits = excluded.reward_teacher_credits,
        reward_commission_percent = excluded.reward_commission_percent,
        starts_at = excluded.starts_at,
        expires_at = excluded.expires_at,
        enabled = excluded.enabled,
        updated_at = excluded.updated_at
    `);
  }

  const saved = dbAll<Record<string, unknown>>(db, sql`SELECT * FROM promo_codes WHERE code = ${code} LIMIT 1`)[0];
  if (!saved) throw new Error("Không lưu được mã giảm giá.");
  return mapPromoRow(saved);
}

export function togglePromoCodeAdmin(db: unknown, id: number, enabled: boolean): { ok: boolean } {
  ensurePromoSchema(db);
  const d = db as AnyDrizzleDb;
  d.run(sql`UPDATE promo_codes SET enabled = ${enabled ? 1 : 0}, updated_at = ${Date.now()} WHERE id = ${id}`);
  return { ok: true };
}
