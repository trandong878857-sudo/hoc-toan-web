import { recordHandledCatchV605, safeParseJsonV605 } from "./runtimeSafetyV605";
export class BoundedLruV60<V> { private readonly map = new Map<string, V>(); constructor(private readonly maxEntries = 4096) {}
  get(key: string): V | undefined { const val = this.map.get(key); if (val === undefined) return undefined; this.map.delete(key); this.map.set(key, val);
    return val; }
  set(key: string, val: V): V { if (this.map.has(key)) this.map.delete(key); else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value; if (oldest !== undefined) this.map.delete(oldest); }
    this.map.set(key, val); return val; }
  clear(): void { this.map.clear(); }
  get size(): number { return this.map.size; } }
const wrappedSqlites = new WeakSet<object>(); const sqliteWriteGen = new WeakMap<object, number>(); const sqliteIdMap = new WeakMap<object, number>();
let nextSqliteInstanceId = 1; const MUTATING_SQL_RE =
  /^\s*(?:\/\*[\s\S]*?\*\/\s*|--[^\n]*\n\s*)*(?:(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|UPSERT|TRUNCATE|REINDEX|VACUUM)\b|WITH\b[\s\S]*?\b(?:INSERT|UPDATE|DELETE|REPLACE|UPSERT)\b)|\bRETURNING\b/i;
export function isMutatingSqlV60(sqlText: string): boolean { return MUTATING_SQL_RE.test(sqlText); }
export function extractRawSqliteV60(dbOrSqlite: unknown): any | null { if (!dbOrSqlite || typeof dbOrSqlite !== "object") return null;
  const anyObj = dbOrSqlite as any; if (typeof anyObj.prepare === "function" && typeof anyObj.exec === "function") return anyObj;
  if (anyObj.$client && typeof anyObj.$client.prepare === "function") return anyObj.$client;
  if (anyObj.session?.client && typeof anyObj.session.client.prepare === "function") return anyObj.session.client; return null; }
export function getSqliteInstanceIdV60(dbOrSqlite: unknown): number {
  const raw = extractRawSqliteV60(dbOrSqlite) ?? (dbOrSqlite && typeof dbOrSqlite === "object" ? dbOrSqlite : null); if (!raw) return 0;
  let id = sqliteIdMap.get(raw); if (!id) { id = nextSqliteInstanceId++; sqliteIdMap.set(raw, id); }
  return id; }
export function getDbWriteGenV60(dbOrSqlite: unknown): number { const raw = extractRawSqliteV60(dbOrSqlite); if (!raw) return 0; wrapSqliteTurboV60(raw);
  return sqliteWriteGen.get(raw) ?? 1; }
export function bumpDbWriteGenV60(dbOrSqlite: unknown): number { const raw = extractRawSqliteV60(dbOrSqlite); if (!raw) return 0;
  const next = (sqliteWriteGen.get(raw) ?? 1) + 1; sqliteWriteGen.set(raw, next); return next; }
export function wrapSqliteTurboV60<T extends object>(sqliteInput: T): T { const sqlite = extractRawSqliteV60(sqliteInput) ?? (sqliteInput as any);
  if (!sqlite || typeof sqlite !== "object" || wrappedSqlites.has(sqlite)) return sqliteInput; wrappedSqlites.add(sqlite);
  if (!sqliteWriteGen.has(sqlite)) sqliteWriteGen.set(sqlite, 1); const origExec = typeof sqlite.exec === "function" ? sqlite.exec.bind(sqlite) : null;
  const origRun = typeof sqlite.run === "function" ? sqlite.run.bind(sqlite) : null;
  const origPrepare = typeof sqlite.prepare === "function" ? sqlite.prepare.bind(sqlite) : null;
  const origQuery = typeof sqlite.query === "function" ? sqlite.query.bind(sqlite) : null; if (origExec) { try { origExec("PRAGMA cache_size = -65536");
      origExec("PRAGMA temp_store = MEMORY"); origExec("PRAGMA mmap_size = 268435456"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    sqlite.exec = (sqlText: string, ...rest: any[]) => { const res = origExec(sqlText, ...rest);
      if (typeof sqlText === "string" && isMutatingSqlV60(sqlText)) bumpDbWriteGenV60(sqlite); return res; }; }
  if (origRun) { sqlite.run = (sqlText: string, ...rest: any[]) => { const res = origRun(sqlText, ...rest);
      if (typeof sqlText === "string" && isMutatingSqlV60(sqlText)) bumpDbWriteGenV60(sqlite); return res; }; }
  const stmtCache = new BoundedLruV60<any>(2048); const wrapStmt = (stmt: any, sqlText: string, cacheKey: string, factory: ((s: string) => any) | null) => {
    if (!stmt || typeof stmt !== "object" || stmt.__v60Wrapped) return stmt; const mutating = isMutatingSqlV60(sqlText);
    const sRun = typeof stmt.run === "function" ? stmt.run.bind(stmt) : null; const sGet = typeof stmt.get === "function" ? stmt.get.bind(stmt) : null;
    const sAll = typeof stmt.all === "function" ? stmt.all.bind(stmt) : null; const sVal = typeof stmt.values === "function" ? stmt.values.bind(stmt) : null;
    const sFin = typeof stmt.finalize === "function" ? stmt.finalize.bind(stmt) : null;
    const sIter = typeof stmt.iterate === "function" ? stmt.iterate.bind(stmt) : null; if (sRun) { stmt.run = (...args: any[]) => { const out = sRun(...args);
        if (mutating) bumpDbWriteGenV60(sqlite); return out; }; }
    if (sGet && mutating) { stmt.get = (...args: any[]) => { const out = sGet(...args); bumpDbWriteGenV60(sqlite); return out; }; }
    if (sAll && mutating) { stmt.all = (...args: any[]) => { const out = sAll(...args); bumpDbWriteGenV60(sqlite); return out; }; }
    if (sVal && mutating) { stmt.values = (...args: any[]) => { const out = sVal(...args); bumpDbWriteGenV60(sqlite); return out; }; }
    if (sIter && factory) { stmt.iterate = (...args: any[]) => factory(sqlText).iterate(...args); }
    if (sFin) { stmt.finalize = (...args: any[]) => { stmt.__v60Finalized = true; return sFin(...args); }; }
    stmt.__v60Wrapped = true; stmt.__v60CacheKey = cacheKey; return stmt; }; if (origPrepare) { sqlite.prepare = (sqlText: string, ...rest: any[]) => {
      if (rest.length === 0 && typeof sqlText === "string") { const key = `p:${sqlText}`; const hit = stmtCache.get(key);
        if (hit && !hit.__v60Finalized) return hit; const fresh = wrapStmt(origPrepare(sqlText), sqlText, key, origPrepare); stmtCache.set(key, fresh);
        return fresh; }
      return wrapStmt(origPrepare(sqlText, ...rest), String(sqlText), "", null); }; }
  if (origQuery) { sqlite.query = (sqlText: string, ...rest: any[]) => { if (rest.length === 0 && typeof sqlText === "string") { const key = `q:${sqlText}`;
        const hit = stmtCache.get(key); if (hit && !hit.__v60Finalized) return hit; const fresh = wrapStmt(origQuery(sqlText), sqlText, key, origQuery);
        stmtCache.set(key, fresh); return fresh; }
      return wrapStmt(origQuery(sqlText, ...rest), String(sqlText), "", null); }; }
  return sqliteInput; }
const namespaceCaches = new Map<string, BoundedLruV60<{ gen: number; expiresAt: number; value: any }>>();
function getNamespaceLru(ns: string, maxEntries = 2048): BoundedLruV60<{ gen: number; expiresAt: number; value: any }> { let lru = namespaceCaches.get(ns);
  if (!lru) { lru = new BoundedLruV60(maxEntries); namespaceCaches.set(ns, lru); }
  return lru; }
export function memoizeByDbGenV60<T>(dbOrSqlite: unknown, namespace: string, subKey: string, compute: () => T, ttlMs = 30_000,): T {
  const raw = extractRawSqliteV60(dbOrSqlite); if (!raw) return compute(); wrapSqliteTurboV60(raw); const dbId = getSqliteInstanceIdV60(raw);
  const gen = getDbWriteGenV60(raw); const cacheKey = `${dbId}:${subKey}`; const lru = getNamespaceLru(namespace); const now = Date.now();
  const hit = lru.get(cacheKey); if (hit && hit.gen === gen && hit.expiresAt > now) return hit.value as T; const value = compute();
  lru.set(cacheKey, { gen, expiresAt: now + ttlMs, value }); return value; }
export async function memoizeAsyncByDbGenV60<T>(dbOrSqlite: unknown, namespace: string, subKey: string, compute: () => Promise<T>, ttlMs = 30_000,
): Promise<T> { const raw = extractRawSqliteV60(dbOrSqlite); if (!raw) return compute(); wrapSqliteTurboV60(raw); const dbId = getSqliteInstanceIdV60(raw);
  const gen = getDbWriteGenV60(raw); const cacheKey = `${dbId}:${subKey}`; const lru = getNamespaceLru(namespace); const now = Date.now();
  const hit = lru.get(cacheKey); if (hit && hit.gen === gen && hit.expiresAt > now) return hit.value as T; const value = await compute();
  if (getDbWriteGenV60(raw) === gen) { lru.set(cacheKey, { gen, expiresAt: now + ttlMs, value }); }
  return value; }
const PURE_READ_PREFIX_RE = /^(?:list|get|count|search|query|fetch|load|preview|find)[A-Z]/; const NON_CACHEABLE_ACTION_RE =
  /(?:OrCreate|OrStart|OrInit|Otp|Login|Logout|Verify|Auth|Session|Nonce|Random|Quota|Consume|Redeem|Webhook|Ipn|Fulfill|Transfer|Checkout|Mutat|Update|Delete|Create|Save|Submit|Record|Grant|Revoke|Mark|Toggle|Sync|Upload|Unlock|Pause|Resume|Join|Approve|Reject|Assign|Build|Generate|Shuffle|Convert|Compile|Ai|Chat|Ask|Start|Attempt|Heartbeat|Ping|Track|Telemetry)/i;
export function isPureReadActionNameV60(actionName: string): boolean { if (!actionName || !PURE_READ_PREFIX_RE.test(actionName)) return false;
  return !NON_CACHEABLE_ACTION_RE.test(actionName); }
type ActionCacheEntryV60 = { gen: number; expiresAt: number; jsonText: string; value?: unknown; }; const actionResultCacheV60 = new BoundedLruV60<ActionCacheEntryV60>(4096);
export function clearAllTurboCachesV60(): void { actionResultCacheV60.clear(); for (const lru of namespaceCaches.values()) lru.clear(); }
function resolveCtxRawSqlite(ctx: any): any | null {
  if (!ctx || typeof ctx !== "object") return null;
  if (ctx.__v60RawSqlite !== undefined) return ctx.__v60RawSqlite;
  try {
    const raw = ctx.sqlite ? extractRawSqliteV60(ctx.sqlite) : typeof ctx.db === "function" ? extractRawSqliteV60(ctx.db()) : null;
    ctx.__v60RawSqlite = raw;
    return raw;
  } catch { return null; }
}
function deriveViewerScopeV60(isOwner: boolean, viewerOrScope?: unknown, args?: unknown): string {
  if (isOwner) return "owner";
  if (typeof viewerOrScope === "string" && viewerOrScope) return viewerOrScope;
  const v = viewerOrScope && typeof viewerOrScope === "object" ? (viewerOrScope as Record<string, unknown>) : null;
  if (v) {
    if (v.teacherId != null) return `t:${v.teacherId}`;
    if (v.studentId != null) return `s:${v.studentId}`;
    if (v.id != null) return `u:${v.id}`;
  }
  const a = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : null;
  if (a) {
    if (typeof a.teacherToken === "string" && a.teacherToken) return `tt:${a.teacherToken.slice(0, 24)}`;
    if (typeof a.sessionToken === "string" && a.sessionToken) return `st:${a.sessionToken.slice(0, 24)}`;
    if (typeof a.accessCode === "string" && a.accessCode) return `ac:${a.accessCode}`;
  }
  return "anon";
}
export function buildActionCacheKeyV60(rawSqlite: any, isOwner: boolean, actionName: string, args: unknown, viewerScope?: unknown): string {
  const dbId = getSqliteInstanceIdV60(rawSqlite); const scope = deriveViewerScopeV60(isOwner, viewerScope, args);
  return `${dbId}:${isOwner ? "1" : "0"}:${scope}:${actionName}:${JSON.stringify(args ?? {})}`; }
export function lookupCachedActionJsonV60(rawSqlite: any, isOwner: boolean, actionName: string, args: unknown, viewerScope?: unknown): string | null {
  if (!rawSqlite || !isPureReadActionNameV60(actionName)) return null; wrapSqliteTurboV60(rawSqlite); const gen = getDbWriteGenV60(rawSqlite);
  const key = buildActionCacheKeyV60(rawSqlite, isOwner, actionName, args, viewerScope); const hit = actionResultCacheV60.get(key);
  if (hit && hit.gen === gen && hit.expiresAt > Date.now()) return hit.jsonText; return null; }
export function storeCachedActionJsonV60(rawSqlite: any, genAtStart: number, isOwner: boolean, actionName: string, args: unknown, value: unknown,
  ttlMs = 30_000, viewerScope?: unknown): string | null { if (!rawSqlite || !isPureReadActionNameV60(actionName)) return null;
  if (getDbWriteGenV60(rawSqlite) !== genAtStart) return null; try { const jsonText = JSON.stringify(value);
    if (typeof jsonText !== "string" || jsonText.length > 4_194_304) return null; const key = buildActionCacheKeyV60(rawSqlite, isOwner, actionName, args, viewerScope);
    actionResultCacheV60.set(key, { gen: genAtStart, expiresAt: Date.now() + ttlMs, jsonText, value, }); return jsonText; } catch { return null; } }
export function instrumentActionsModuleTurboV60<T extends Record<string, any>>(actions: T): T { for (const [name, def] of Object.entries(actions)) {
    if (!def || typeof def !== "object" || typeof def.handler !== "function" || def.__v60Instrumented) continue; const origHandler = def.handler;
    const pureRead = isPureReadActionNameV60(name); def.handler = async (ctx: any, args: any) => { const rawSqlite = resolveCtxRawSqlite(ctx);
      if (rawSqlite) wrapSqliteTurboV60(rawSqlite); if (!pureRead || !rawSqlite) { const res = await origHandler(ctx, args);
        if (rawSqlite && !pureRead) bumpDbWriteGenV60(rawSqlite); return res; }
      const isOwner = Boolean(ctx?.viewer?.isOwner); const viewerScope = deriveViewerScopeV60(isOwner, ctx?.viewer, args);
      const genBefore = getDbWriteGenV60(rawSqlite);
      const cacheKey = buildActionCacheKeyV60(rawSqlite, isOwner, name, args, viewerScope);
      const hit = actionResultCacheV60.get(cacheKey);
      if (hit && hit.gen === genBefore && hit.expiresAt > Date.now()) { return hit.value !== undefined ? hit.value : safeParseJsonV605(hit.jsonText); }
      const res = await origHandler(ctx, args);
      storeCachedActionJsonV60(rawSqlite, genBefore, isOwner, name, args, res, 30_000, viewerScope); return res; }; def.__v60Instrumented = true; }
  return actions; }
