import { sql } from "drizzle-orm";

const MAX_HANDLED_CATCH_RING_V605 = 200;
const handledCatchRingV605: Array<{ at: number; msg: string }> = [];

export function recordHandledCatchV605(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (handledCatchRingV605.length >= MAX_HANDLED_CATCH_RING_V605) {
    handledCatchRingV605.shift();
  }
  handledCatchRingV605.push({ at: Date.now(), msg: msg.slice(0, 240) });
}

export function getHandledCatchRingSnapshotV605(): Array<{ at: number; msg: string }> {
  return [...handledCatchRingV605];
}

(globalThis as unknown as { __hghdCatchV605?: (e: unknown) => void }).__hghdCatchV605 = recordHandledCatchV605;

export function safeParseJsonV605<T = any>(raw: string, fallback?: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    recordHandledCatchV605(err);
    if (arguments.length >= 2) {
      return fallback as T;
    }
    throw err;
  }
}

const tableColsCacheV605 = new WeakMap<object, Map<string, string>>();

function extractRawSqliteHandleV605(dbOrRaw: unknown): any {
  if (!dbOrRaw || typeof dbOrRaw !== "object") return null;
  const anyDb = dbOrRaw as any;
  return anyDb.$client ?? anyDb.session?.client ?? (typeof anyDb.prepare === "function" || typeof anyDb.query === "function" ? anyDb : null);
}

export function selectColsV605(dbOrRaw: unknown, tableName: string, excludeCols?: readonly string[]): string {
  const safeTable = tableName.replace(/[^A-Za-z0-9_]/g, "");
  if (!safeTable) return "rowid";
  const raw = extractRawSqliteHandleV605(dbOrRaw);
  if (!raw || typeof raw !== "object") return "rowid";
  let perDb = tableColsCacheV605.get(raw);
  if (!perDb) {
    perDb = new Map<string, string>();
    tableColsCacheV605.set(raw, perDb);
  }
  const cacheKey = excludeCols && excludeCols.length > 0 ? `${safeTable}:-${excludeCols.join(",")}` : safeTable;
  const cached = perDb.get(cacheKey);
  if (cached) return cached;
  try {
    const stmt = typeof raw.prepare === "function" ? raw.prepare(`PRAGMA table_info("${safeTable}")`) : raw.query(`PRAGMA table_info("${safeTable}")`);
    const rows = (stmt.all() ?? []) as Array<{ name?: string }>;
    const excl = excludeCols && excludeCols.length > 0 ? new Set(excludeCols) : null;
    const names = rows
      .map((r) => String(r?.name ?? "").trim())
      .filter((n) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && (!excl || !excl.has(n)));
    if (names.length > 0) {
      const joined = names.map((n) => `"${n}"`).join(", ");
      perDb.set(cacheKey, joined);
      return joined;
    }
  } catch (err) {
    recordHandledCatchV605(err);
  }
  return "rowid";
}

export function clearSelectColsCacheV605(dbOrRaw: unknown): void {
  const raw = extractRawSqliteHandleV605(dbOrRaw);
  if (raw && typeof raw === "object") {
    tableColsCacheV605.delete(raw);
  }
}

export function selectColsSqlRawV605(dbOrRaw: unknown, tableName: string, excludeCols?: readonly string[]) {
  return sql.raw(selectColsV605(dbOrRaw, tableName, excludeCols));
}
