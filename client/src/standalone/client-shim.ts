import { safeParseJsonV605, recordHandledCatchV605 } from "../runtimeSafetyV605";
import "./space-styles.css"; import { QueryClient } from "@tanstack/react-query"; import { createElement } from "react";
import type { CSSProperties } from "react"; import type { ZodType } from "zod"; declare const __HATCH_SPACE_PLATFORM_VERSION__: number | undefined;
export class SpaceActionError extends Error { status: number; retryAfterMs?: number; retrySafe: boolean; code?: string;
  issues: Array<{ path: string[]; message: string }>; detail: string; constructor(message: string, status: number, retryAfterMs?: number, retrySafe = false,
    code?: string, issues: Array<{ path: string[]; message: string }> = [], detail: string = message,) { super(message); this.status = status;
    this.retryAfterMs = retryAfterMs; this.retrySafe = retrySafe; this.code = code; this.issues = issues; this.detail = detail; this.name = "SpaceActionError";
  }
  override toString(): string { return this.message; } }
export const PERMANENT_ACTION_STATUSES = new Set([400, 401, 402, 403, 404, 409, 413, 415, 422,]); export const MAX_ACTION_RETRIES = 3; const RETRY_BASE_MS = 1_000;
const RETRY_CAP_MS = 30_000; export function shouldRetryAction(failureCount: number, error: unknown): boolean { if (error instanceof SpaceActionError &&
    PERMANENT_ACTION_STATUSES.has(error.status)) { return false; }
  return (error instanceof SpaceActionError && error.retrySafe && failureCount < MAX_ACTION_RETRIES); }
export function actionRetryDelay(failureCount: number, error: unknown): number { const ceiling = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** failureCount);
  const floor = error instanceof SpaceActionError && error.retryAfterMs != null ? Math.min(RETRY_CAP_MS, Math.max(0, error.retryAfterMs))
      : 0; return floor + Math.random() * ceiling; }
export const spaceQueryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetryAction, retryDelay: actionRetryDelay, staleTime: 30_000,
      refetchOnWindowFocus: false, }, }, }); type ClientActionShape = { request: ZodType; response: ZodType; };
export type ActionClient<A extends Record<string, ClientActionShape>> = { [K in keyof A]: (args: import("zod").input<A[K]["request"]>,
  ) => Promise<import("zod").output<A[K]["response"]>>; }; export type ApiRequest<
  C extends Record<string, (args: never) => Promise<unknown>>, K extends keyof C, > = Parameters<C[K]>[0]; export type ApiResponse<
  C extends Record<string, (args: never) => Promise<unknown>>, K extends keyof C, > = Awaited<ReturnType<C[K]>>; interface ClientOptions { endpoint?: string;
  fetch?: typeof globalThis.fetch; }
const DEFAULT_ENDPOINT = "/actions"; function resolveEndpoint(relative: string): string { const href = globalThis.location?.href;
  if (typeof href !== "string" || href.length === 0) return relative; const base = new URL(href); base.hash = ""; base.search = "";
  return new URL(relative, base).toString(); }
function createActionCallId(): string { if (typeof globalThis.crypto?.randomUUID === "function") { return globalThis.crypto.randomUUID(); }
  return `space-action-${Date.now().toString(36)}-${Math.random() .toString(36) .slice(2)}`; }
const INVALID_ARGS_PREFIX = "invalid args: "; function requestSchemaIssues(body: unknown,): Array<{ path: string[]; message: string }> {
  if (body === null || typeof body !== "object") return []; const b = body as Record<string, unknown>; let raw: unknown = "issues" in b ? b.issues : undefined;
  const error = "error" in b ? b.error : undefined; if (raw === undefined && typeof error === "string" && error.startsWith(INVALID_ARGS_PREFIX)) { try {
      raw = safeParseJsonV605(error.slice(INVALID_ARGS_PREFIX.length)); } catch { return []; } }
  if (!Array.isArray(raw)) return []; return raw .filter((issue) => issue !== null && typeof issue === "object") .map((issue: any) => {
      const path = Array.isArray(issue.path) ? issue.path.map(String) : []; const message = typeof issue.message === "string" && issue.message.trim().length > 0
          ? issue.message.trim()
          : "This value is invalid."; return { path, message }; }); }
function requestSchemaMessage(issues: Array<{ message: string }>): string { return [...new Set(issues.map((issue) => issue.message))].join("\n"); }
const SHOWN_REFUSAL_CODES = new Set(["view_only", "peer_artifact_view_only"]); function actionErrorText(body: unknown): string | undefined { const error =
    body !== null && typeof body === "object" && "error" in body ? (body as Record<string, unknown>).error
      : undefined; const message = typeof error === "string" ? error
      : (error as { message?: unknown } | null | undefined)?.message; return typeof message === "string" ? message.replace(/^Error: /, "").trim()
    : undefined; }
function actionErrorCode(body: unknown): string | undefined { if (body === null || typeof body !== "object") return undefined;
  const b = body as Record<string, unknown>; if ("code" in b && typeof b.code === "string") return b.code; const error = "error" in b ? b.error : undefined;
  const nested = error !== null && typeof error === "object" && "code" in (error as Record<string, unknown>) ? (error as Record<string, unknown>).code
      : undefined; return typeof nested === "string" && SHOWN_REFUSAL_CODES.has(nested) ? nested
    : undefined; }
function actionFailureDetail(name: string, failure: string, status: number, body: unknown,): string {
  const text = typeof body === "string" ? body : JSON.stringify(body ?? null); return `action ${name} ${failure}: ${status} ${text}`; }
const RETRY_MESSAGE = "Đã xảy ra lỗi. Vui lòng thử lại."; const BUSY_MESSAGE = "Máy chủ đang bận. Vui lòng thử lại sau ít phút.";
const OUTCOME_UNKNOWN_MESSAGE = "Chưa xác nhận được kết quả. Hãy tải lại trang để kiểm tra trước khi thử lại."; const CRASH_TEXT =
  /^[A-Za-z]*(?:Error|Exception)\b|^invalid args\b|^Failed query\b|^\s*[{[]|\bat \S+:\d+:\d+/; function isActionsOwnMessage(text: string): boolean {
  return text.length > 0 && text.length <= 500 && !text.includes("\n") && !CRASH_TEXT.test(text); }
function actionFailureMessage(status: number, body: unknown): string { const text = actionErrorText(body); const code = actionErrorCode(body); if (
    code !== undefined && SHOWN_REFUSAL_CODES.has(code) && text !== undefined && text.length > 0) { return text; }
  if (code === "shared_artifact_vm_capability_unavailable") { return "Tính năng này hiện không khả dụng."; }
  if (code === "action_outcome_unknown") { return OUTCOME_UNKNOWN_MESSAGE; }
  if (text !== undefined && /^response validation failed\b/.test(text)) { return OUTCOME_UNKNOWN_MESSAGE; }
  if (status < 502 && text !== undefined && isActionsOwnMessage(text)) { return text; }
  return status === 429 || status >= 502 ? BUSY_MESSAGE : RETRY_MESSAGE; }
function isActionRetrySafe(body: unknown): boolean { return (body !== null && typeof body === "object" && "retrySafe" in body &&
    (body as Record<string, unknown>).retrySafe === true); }
function parseRetryAfterMs(response: Response): number | undefined { const raw = response.headers.get("retry-after"); if (raw == null) return undefined;
  const seconds = Number(raw); if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000); const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) return Math.max(0, dateMs - Date.now()); return undefined; }
async function readActionErrorBody(response: Response): Promise<unknown> { const text = await response.text(); if (text.length === 0) return ""; try {
    return safeParseJsonV605(text); } catch { return text; } }
function failedActionError(name: string, failure: string, response: Response, body: unknown,): SpaceActionError { const issues = requestSchemaIssues(body);
  const detail = actionFailureDetail(name, failure, response.status, body); return new SpaceActionError(issues.length > 0 ? requestSchemaMessage(issues)
      : actionFailureMessage(response.status, body), response.status, parseRetryAfterMs(response), isActionRetrySafe(body), actionErrorCode(body), issues,
    detail,); }
let pendingActionAbortSignal: AbortSignal | undefined; export function runActionWithTimeout<T>(invoke: () => Promise<T>, timeoutMs = 15_000,
  timeoutMessage = "Máy chủ phản hồi quá 15 giây. Vui lòng bấm Thử lại.",): Promise<T> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null; let timedOut = false;
  let timerId: ReturnType<typeof setTimeout> | null = null; const timeoutPromise = new Promise<never>((_resolve, reject) => { timerId = setTimeout(() => {
      timedOut = true; try { controller?.abort(); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      reject(new SpaceActionError(timeoutMessage, 408, undefined, false, "REQUEST_TIMEOUT", [], `action timed out after ${timeoutMs}ms`,),); }, timeoutMs); });
  let callPromise: Promise<T>; const prevSignal = pendingActionAbortSignal; pendingActionAbortSignal = controller?.signal; try { callPromise = invoke();
  } finally { pendingActionAbortSignal = prevSignal; }
  return Promise.race([callPromise, timeoutPromise]).then((value) => { if (timerId !== null) clearTimeout(timerId); return value; }, (error) => {
      if (timerId !== null) clearTimeout(timerId); if (timedOut) { throw new SpaceActionError(timeoutMessage, 408, undefined, false, "REQUEST_TIMEOUT", [],
          `action timed out after ${timeoutMs}ms`,); }
      throw error; },); }
const CLIENT_PURE_READ_RE_V60 = /^(?:list|get|count|search|query|fetch|load|preview|find)[A-Z]/;
const CLIENT_NON_CACHE_RE_V60 = /(?:OrCreate|OrStart|OrInit|Otp|Login|Logout|Verify|Auth|Session|Nonce|Random|Quota|Consume|Redeem|Webhook|Ipn|Fulfill|Transfer|Checkout|Mutat|Update|Delete|Create|Save|Submit|Record|Grant|Revoke|Mark|Toggle|Sync|Upload|Unlock|Pause|Resume|Join|Approve|Reject|Assign|Build|Generate|Shuffle|Convert|Compile|Ai|Chat|Ask|Start|Attempt|Heartbeat|Ping|Track|Telemetry)/i;
function isClientPureReadV60(name: string): boolean { return CLIENT_PURE_READ_RE_V60.test(name) && !CLIENT_NON_CACHE_RE_V60.test(name); }
let clientWriteGenV60 = 1; const clientReadCacheV60 = new Map<string, { gen: number; expiresAt: number; data: unknown }>();
const clientInFlightV60 = new Map<string, Promise<unknown>>(); export function clearClientActionTurboCacheV60(): void { clientWriteGenV60++;
  clientReadCacheV60.clear(); clientInFlightV60.clear(); }
export function createActionClient<
  A extends Record<string, ClientActionShape>, >(options: ClientOptions = {}): ActionClient<A> {
  const endpoint = options.endpoint ?? resolveEndpoint(DEFAULT_ENDPOINT); const fetchImpl = options.fetch ?? globalThis.fetch; const callAction = (
    action: string, args: unknown, actionEndpoint: string, actionCallId: string, signal?: AbortSignal,) => fetchImpl(actionEndpoint, { method: "POST",
      credentials: "same-origin", signal, headers: { "content-type": "application/json", "x-request-id": actionCallId, "x-requested-with": "XMLHttpRequest", },
      body: JSON.stringify({ action, args: args ?? {}, actionCallId, }), }); const readActionData = async (response: Response) => {
    const body: any = await response.json(); if (body && typeof body === "object" && "error" in body && body.error) {
      throw new Error(actionErrorText(body) ?? RETRY_MESSAGE); }
    return body.data; }; return new Proxy({} as ActionClient<A>, { get(_target, name) { if (typeof name !== "string") return undefined;
      if (name === "then" || name === "catch" || name === "finally") { return undefined; }
      const invokeAction = async (args: unknown, signal?: AbortSignal) => { const useTurbo = !options.fetch && !signal && isClientPureReadV60(name);
        const cacheKey = useTurbo ? `${endpoint}:${name}:${JSON.stringify(args ?? {})}` : ""; if (useTurbo) { const hit = clientReadCacheV60.get(cacheKey);
          if (hit && hit.gen === clientWriteGenV60 && hit.expiresAt > Date.now()) return hit.data; const inf = clientInFlightV60.get(cacheKey);
          if (inf) return inf; }
        const startGen = clientWriteGenV60; const run = (async () => { const actionCallId = createActionCallId();
          const response = await callAction(name, args, endpoint, actionCallId, signal); if (!response.ok) { const body = await readActionErrorBody(response);
            throw failedActionError(name, "failed", response, body); }
          const data = await readActionData(response); if (!isClientPureReadV60(name)) { clientWriteGenV60++; clientReadCacheV60.clear();
          } else if (useTurbo && clientWriteGenV60 === startGen) { if (clientReadCacheV60.size >= 1024) { const fk = clientReadCacheV60.keys().next().value;
              if (fk !== undefined) clientReadCacheV60.delete(fk); }
            clientReadCacheV60.set(cacheKey, { gen: startGen, expiresAt: Date.now() + 15_000, data }); }
          return data; })(); if (useTurbo) { clientInFlightV60.set(cacheKey, run); run.finally(() => clientInFlightV60.delete(cacheKey)).catch(() => {}); }
        return run; }; return (args: unknown) => { const capturedSignal = pendingActionAbortSignal; pendingActionAbortSignal = undefined;
        return invokeAction(args, capturedSignal).catch((error: unknown) => { if (error instanceof SpaceActionError) { throw error; }
          if (capturedSignal?.aborted) { throw new SpaceActionError("Máy chủ phản hồi quá 15 giây. Vui lòng bấm Thử lại.", 408, undefined, false,
              "REQUEST_TIMEOUT", [], String(error),); }
          throw new SpaceActionError("Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.", 0, undefined, false, undefined, [], String(error),); }); };
    }, }); }
export function bytesToBase64(bytes: Uint8Array): string { const native = bytes as Uint8Array & { toBase64?: () => string };
  if (typeof native.toBase64 === "function") { return native.toBase64(); }
  const chunkSize = 0x8000; let binary = ""; for (let i = 0; i < bytes.length; i += chunkSize) { const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]); }
  return btoa(binary); }
export async function fileToBase64(file: File | Blob): Promise<{ dataBase64: string; mimeType: string; }> {
  const bytes = new Uint8Array(await file.arrayBuffer()); return { dataBase64: bytesToBase64(bytes), mimeType: file.type || "application/octet-stream", }; }
const TOP_SAFE_AREA_SCRIM_HEIGHT = "calc(var(--twsa-safe-area-inset-top) + min(2rem, var(--twsa-safe-area-inset-top)))";
const TOP_SAFE_AREA_INSET_HEIGHT = "var(--twsa-safe-area-inset-top)"; const TOP_SAFE_AREA_GRADIENT_MASK =
  "linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.99) 10%, rgba(0, 0, 0, 0.96) 20%, rgba(0, 0, 0, 0.90) 30%, rgba(0, 0, 0, 0.80) 40%, rgba(0, 0, 0, 0.67) 50%, rgba(0, 0, 0, 0.52) 60%, rgba(0, 0, 0, 0.36) 70%, rgba(0, 0, 0, 0.20) 80%, rgba(0, 0, 0, 0.08) 90%, rgba(0, 0, 0, 0) 100%)";
export function SafeAreaTopScrim({ variant = "gradient", backgroundColor, zIndex = 40, className, style, ...props }: { variant?: "gradient" | "blur" | "inset";
  backgroundColor?: string; zIndex?: number; className?: string; style?: CSSProperties; [key: string]: unknown; }) { const resolvedBackgroundColor =
    backgroundColor ?? (style as CSSProperties | undefined)?.backgroundColor ?? "var(--bg)"; const managedStyle: CSSProperties = { ...style, position: "fixed",
    top: 0, left: 0, right: 0, zIndex, pointerEvents: "none", height: variant === "gradient" ? TOP_SAFE_AREA_SCRIM_HEIGHT
        : TOP_SAFE_AREA_INSET_HEIGHT, backgroundColor: resolvedBackgroundColor, }; if (variant === "gradient") {
    managedStyle.maskImage = TOP_SAFE_AREA_GRADIENT_MASK; managedStyle.WebkitMaskImage = TOP_SAFE_AREA_GRADIENT_MASK; } else if (variant === "blur") {
    managedStyle.backdropFilter = (style as CSSProperties | undefined)?.backdropFilter ?? "blur(12px)"; managedStyle.WebkitBackdropFilter =
      (style as CSSProperties | undefined)?.WebkitBackdropFilter ?? "blur(12px)"; }
  return createElement("div", { ...props, "aria-hidden": (props as Record<string, unknown>)["aria-hidden"] ?? true, className, style: managedStyle, }); }
export async function getSpaceViewer(): Promise<null> { return null; }
export function subscribeSpaceViewer(_listener: (viewer: null, event?: unknown) => void,): () => void { return () => {}; }
export function useSpaceViewer(): null { return null; }
