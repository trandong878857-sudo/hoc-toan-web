// Đối soát bù giao dịch SePay tự động sau khi máy chủ mất điện / rớt mạng (SePay Catch-up Poller).
// Chỉ gọi SePay API khi: (1) có SEPAY_API_TOKEN, (2) đang có ít nhất 1 đơn pending trong 48h gần nhất,
// và (3) cách lần gọi trước ít nhất 20 giây (chống chạm rate-limit).
// Dùng chung quy trình idempotent qua sepay_webhook_logs (sepay_transaction_id UNIQUE) để không bao giờ cộng đúp.

import { sql } from "drizzle-orm";
import type { Ctx } from "./standalone/shim";
import type { SepayWebhookPayload } from "./sepay";
import { processVerifiedSepayPayload } from "./actions";

const MIN_POLL_INTERVAL_MS = 20_000;
const PENDING_WINDOW_MS = 48 * 3600_000;
const SEPAY_LIST_URL = "https://my.sepay.vn/userapi/transactions/list?limit=50";

let lastPollAtMs = 0;

export function resetSepayReconcileThrottle(): void {
  lastPollAtMs = 0;
}

type AnyDrizzleDb = {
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

/** Kiểm tra nội bộ SQLite (0 tốn request mạng) xem có đơn pending nào trong 48h qua không. */
export function hasRecentPendingOrders(db: unknown, nowMs: number = Date.now()): boolean {
  const sinceMs = nowMs - PENDING_WINDOW_MS;
  if (tableExists(db, "student_plus_orders")) {
    try {
      const hit = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM student_plus_orders WHERE status = 'pending' AND created_at >= ${sinceMs} AND expires_at > ${nowMs} LIMIT 1`,
      )[0];
      if (hit) return true;
    } catch {
      // Bỏ qua
    }
  }
  if (tableExists(db, "orders")) {
    try {
      const hit = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM orders WHERE status = 'pending' AND created_at >= ${sinceMs} AND (expires_at IS NULL OR expires_at > ${nowMs}) LIMIT 1`,
      )[0];
      if (hit) return true;
    } catch {
      // Bỏ qua
    }
  }
  if (tableExists(db, "shuffle_credit_orders")) {
    try {
      const hit = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM shuffle_credit_orders WHERE status = 'pending' AND created_at >= ${sinceMs} AND expires_at > ${nowMs} LIMIT 1`,
      )[0];
      if (hit) return true;
    } catch {
      // Bỏ qua
    }
  }
  return false;
}

export interface SepayReconcileResult {
  ran: boolean;
  reason?: "unconfigured" | "no_pending_orders" | "throttled" | "http_error" | "network_error";
  checkedCount: number;
  fulfilledCount: number;
  duplicateCount: number;
}

interface SepayApiTxItem {
  id?: string | number;
  bank_brand_name?: string;
  gateway?: string;
  account_number?: string;
  sub_account?: string | null;
  transaction_date?: string;
  amount_in?: string | number;
  amount_out?: string | number;
  accumulated?: string | number;
  code?: string | null;
  transaction_content?: string;
  content?: string;
  reference_number?: string;
  reference_code?: string;
  body?: string;
}

export async function reconcilePendingOrdersWithSepayApi(
  ctx: Ctx,
  opts?: {
    apiToken?: string;
    fetchFn?: typeof fetch;
    bypassThrottle?: boolean;
    nowMs?: number;
  },
): Promise<SepayReconcileResult> {
  const token = (opts?.apiToken ?? process.env.SEPAY_API_TOKEN ?? "").trim();
  if (!token) {
    return { ran: false, reason: "unconfigured", checkedCount: 0, fulfilledCount: 0, duplicateCount: 0 };
  }

  const now = opts?.nowMs ?? Date.now();
  const db = ctx.db();
  if (!hasRecentPendingOrders(db, now)) {
    return { ran: false, reason: "no_pending_orders", checkedCount: 0, fulfilledCount: 0, duplicateCount: 0 };
  }

  if (!opts?.bypassThrottle && now - lastPollAtMs < MIN_POLL_INTERVAL_MS) {
    return { ran: false, reason: "throttled", checkedCount: 0, fulfilledCount: 0, duplicateCount: 0 };
  }
  lastPollAtMs = now;

  const fetchImpl = opts?.fetchFn ?? fetch;
  let list: SepayApiTxItem[] = [];
  try {
    const res = await fetchImpl(SEPAY_LIST_URL, {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return { ran: false, reason: "http_error", checkedCount: 0, fulfilledCount: 0, duplicateCount: 0 };
    }
    const json = (await res.json()) as { transactions?: SepayApiTxItem[]; data?: SepayApiTxItem[] };
    list = Array.isArray(json.transactions)
      ? json.transactions
      : Array.isArray(json.data)
        ? json.data
        : [];
  } catch {
    return { ran: false, reason: "network_error", checkedCount: 0, fulfilledCount: 0, duplicateCount: 0 };
  }

  let checkedCount = 0;
  let fulfilledCount = 0;
  let duplicateCount = 0;

  for (const tx of list) {
    const amountIn = Math.round(Number(tx.amount_in ?? 0));
    const txIdNum = Number(tx.id ?? 0);
    if (!Number.isFinite(amountIn) || amountIn <= 0 || !Number.isFinite(txIdNum) || txIdNum <= 0) {
      continue;
    }
    checkedCount += 1;
    const payload: SepayWebhookPayload = {
      id: txIdNum,
      gateway: String(tx.bank_brand_name ?? tx.gateway ?? ""),
      transactionDate: String(tx.transaction_date ?? ""),
      accountNumber: String(tx.account_number ?? ""),
      subAccount: String(tx.sub_account ?? ""),
      code: tx.code ? String(tx.code) : null,
      content: String(tx.transaction_content ?? tx.content ?? ""),
      transferType: "in",
      description: String(tx.body ?? ""),
      transferAmount: amountIn,
      accumulated: Number(tx.accumulated ?? 0) || 0,
      referenceCode: String(tx.reference_number ?? tx.reference_code ?? ""),
    };
    const outcome = await processVerifiedSepayPayload(ctx, payload, JSON.stringify(tx));
    const msg = String(outcome.body?.message ?? "");
    if (msg === "fulfilled") fulfilledCount += 1;
    else if (msg === "duplicate") duplicateCount += 1;
  }

  return { ran: true, checkedCount, fulfilledCount, duplicateCount };
}
