import { recordHandledCatchV605, safeParseJsonV605 } from "./runtimeSafetyV605";
export const QUICK_ASK_DRAFT_KEY = "ht-quick-ask-draft"; const QUICK_ASK_DRAFT_TTL_MS = 30 * 60_000; export interface QuickAskDraftContext { promptText: string;
  contextKind?: "general" | "bank" | "library" | "lesson"; contextId?: number; contextLabel?: string; returnExamUrl?: string; }
export function clearPendingQuickAskDraft(): void { try { window.sessionStorage.removeItem(QUICK_ASK_DRAFT_KEY); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { window.localStorage.removeItem(QUICK_ASK_DRAFT_KEY); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function readPendingQuickAskDraft(): QuickAskDraftContext | null { try { const raw = window.sessionStorage.getItem(QUICK_ASK_DRAFT_KEY) ||
      window.localStorage.getItem(QUICK_ASK_DRAFT_KEY); if (!raw) return null; const parsed = safeParseJsonV605(raw) as QuickAskDraftContext & { ts?: number };
    if (parsed?.promptText && (!parsed.ts || Date.now() - parsed.ts < QUICK_ASK_DRAFT_TTL_MS)) { return parsed; }
    clearPendingQuickAskDraft(); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return null; }
export function openQuickAskWithContext(payload: QuickAskDraftContext): void {
  const onExamPage = typeof window !== "undefined" && window.location.pathname.startsWith("/thi/"); const enriched: QuickAskDraftContext & { ts: number } = {
    ...payload, returnExamUrl: payload.returnExamUrl ?? (onExamPage ? `${window.location.pathname}${window.location.search}` : undefined), ts: Date.now(), };
  const serialized = JSON.stringify(enriched); try { window.sessionStorage.setItem(QUICK_ASK_DRAFT_KEY, serialized); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { window.localStorage.setItem(QUICK_ASK_DRAFT_KEY, serialized); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  window.dispatchEvent(new CustomEvent<QuickAskDraftContext>("ht-open-quick-ask", { detail: enriched })); if (onExamPage) { let hasStudentAuth = false; try {
      hasStudentAuth = Boolean(window.localStorage.getItem("ht-student-session") || window.localStorage.getItem("ht-student-code"),); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    window.location.assign(hasStudentAuth ? "/hoc/hoi-lien" : "/?auth=login&next=ask"); } }
