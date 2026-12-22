-- Giai doan 2: Ma giam gia (Voucher), Dai su Giao vien (Affiliate) va luu vet giam gia tren don hang.
-- Hoan toan additive, an toan 100% cho du lieu song app.db.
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
);
--> statement-breakpoint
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS promo_redemptions_code_email_idx ON promo_redemptions (promo_code_id, buyer_email);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS promo_redemptions_affiliate_idx ON promo_redemptions (affiliate_teacher_id, paid_at);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN promo_code TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN original_amount_vnd INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN discount_amount_vnd INTEGER NOT NULL DEFAULT 0;
