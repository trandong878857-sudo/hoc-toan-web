import { sql } from "drizzle-orm";

const initializedBundleDbs = new WeakSet<object>();

/**
 * Migration cộng thêm an toàn (idempotent) cho 2 bảng:
 * - exam_share_bundles: gói chia sẻ gộp nhiều đề (mã GOI-XXXXXX)
 * - exam_direct_shares: hộp thư gửi đề trực tiếp qua Email giáo viên
 */
export function ensureExamBundleSchema(db: { run?: (query: unknown) => unknown } | unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedBundleDbs.has(db)) return;
  const runner = db as { run?: (query: unknown) => unknown };
  if (typeof runner.run !== "function") return;
  const safeRun = (stmt: unknown) => {
    try {
      runner.run!(stmt);
    } catch {
      // Bỏ qua nếu bảng/chỉ mục đã tồn tại
    }
  };
  safeRun(sql`
    CREATE TABLE IF NOT EXISTS exam_share_bundles (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      owner_teacher_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL DEFAULT '',
      exam_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      expires_at INTEGER
    )
  `);
  safeRun(sql`CREATE UNIQUE INDEX IF NOT EXISTS exam_share_bundles_code_unique ON exam_share_bundles (code)`);
  safeRun(sql`CREATE INDEX IF NOT EXISTS exam_share_bundles_owner_idx ON exam_share_bundles (owner_teacher_id)`);
  safeRun(sql`
    CREATE TABLE IF NOT EXISTS exam_direct_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      bundle_id INTEGER NOT NULL REFERENCES exam_share_bundles(id) ON DELETE CASCADE,
      sender_teacher_id INTEGER NOT NULL DEFAULT 0,
      recipient_email TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    )
  `);
  safeRun(sql`CREATE INDEX IF NOT EXISTS exam_direct_shares_recipient_idx ON exam_direct_shares (recipient_email, status)`);
  safeRun(sql`CREATE INDEX IF NOT EXISTS exam_direct_shares_bundle_idx ON exam_direct_shares (bundle_id)`);
  initializedBundleDbs.add(db);
}

export type ExamBundleRef = { kind: "library" | "generated"; id: number };

export function parseBundleExamRefs(raw: string): ExamBundleRef[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: ExamBundleRef[] = [];
    for (const item of parsed) {
      if (typeof item === "number" && Number.isInteger(item) && item > 0) {
        const key = `library:${item}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ kind: "library", id: item });
        }
      } else if (item && typeof item === "object") {
        const kindRaw = (item as { kind?: unknown }).kind;
        const idRaw = Number((item as { id?: unknown }).id);
        const kind = kindRaw === "generated" ? "generated" : "library";
        if (Number.isInteger(idRaw) && idRaw > 0) {
          const key = `${kind}:${idRaw}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ kind, id: idRaw });
          }
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

const BUNDLE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomBundleShareCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += BUNDLE_CODE_ALPHABET[(bytes[i] ?? 0) % BUNDLE_CODE_ALPHABET.length];
  }
  return `GOI-${suffix}`;
}
