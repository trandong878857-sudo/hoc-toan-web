import { recordHandledCatchV605, safeParseJsonV605 } from "./runtimeSafetyV605";
import { createElement, lazy, type ComponentType, type LazyExoticComponent } from "react"; declare const __APP_BUILD_ID__: string | undefined;
const DRAFT_STORAGE_KEY = "ht-chunk-recovery-drafts-v1"; const RELOAD_GUARD_PREFIX = "ht-chunk-reload-guard-v1:"; const DRAFT_TTL_MS = 5 * 60 * 1000;
const STABILITY_CLEAR_MS = 10 * 1000; export interface CapturedDraftEntry { selector: string; tag: "INPUT" | "TEXTAREA"; name: string; id: string;
  ariaLabel: string; placeholder: string; value: string; }
export interface StoredDraftPayload { path: string; savedAt: number; expiresAt: number; entries: CapturedDraftEntry[]; }
export function getAppBuildId(): string { try { if (typeof __APP_BUILD_ID__ === "string" && __APP_BUILD_ID__.length > 0) { return __APP_BUILD_ID__; } } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return "dev"; }
export function isChunkLoadError(error: unknown): boolean { if (!error) return false;
  const errObj = error as { name?: unknown; message?: unknown; code?: unknown }; const name = typeof errObj.name === "string" ? errObj.name : "";
  const message = typeof errObj.message === "string" ? errObj.message : String(error); if (name === "ChunkLoadError") return true; return (
    /ChunkLoadError/i.test(message) || /Failed to fetch dynamically imported module/i.test(message) || /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) || /Loading chunk [\w-]+ failed/i.test(message) ||
    /Loading CSS chunk [\w-]+ failed/i.test(message) || /Unable to preload CSS/i.test(message) ||
    (/(?:module|chunk|script|assets\/)/i.test(message) && /\b404\b/.test(message))); }
export function captureActiveDraftsToSession(nowMs = Date.now()): StoredDraftPayload | null {
  if (typeof document === "undefined" || typeof window === "undefined") return null; const entries: CapturedDraftEntry[] = [];
  const nodes = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"); nodes.forEach((el, idx) => {
    const tag = el.tagName === "TEXTAREA" ? "TEXTAREA" : "INPUT"; if (tag === "INPUT") {
      const inputType = ((el as HTMLInputElement).type || "text").toLowerCase(); if (inputType === "password" || inputType === "hidden" ||
        inputType === "file" || inputType === "checkbox" || inputType === "radio" || inputType === "submit" || inputType === "button") { return; } }
    if (el.hasAttribute("data-no-draft") || el.autocomplete === "current-password" || el.autocomplete === "new-password") { return; }
    const val = el.value ?? ""; if (!val.trim()) return; const id = el.id || ""; const name = el.name || "";
    const ariaLabel = el.getAttribute("aria-label") || ""; const placeholder = el.placeholder || ""; const selector = id ? `#${id}`
      : name ? `${tag.toLowerCase()}[name="${name}"]`
        : `${tag.toLowerCase()}:nth(${idx})`; entries.push({ selector, tag, name, id, ariaLabel, placeholder, value: val }); });
  if (entries.length === 0) return null; const payload: StoredDraftPayload = { path: `${window.location.pathname}${window.location.search}`, savedAt: nowMs,
    expiresAt: nowMs + DRAFT_TTL_MS, entries, }; try { window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload)); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return payload; }
export function readStoredDraftsFromSession(nowMs = Date.now()): StoredDraftPayload | null { if (typeof window === "undefined") return null; try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY); if (!raw) return null; const parsed = safeParseJsonV605(raw) as StoredDraftPayload;
    if (!parsed || typeof parsed.expiresAt !== "number" || parsed.expiresAt <= nowMs) { window.sessionStorage.removeItem(DRAFT_STORAGE_KEY); return null; }
    if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) return null; return parsed; } catch { return null; } }
export function formatDraftsForClipboard(payload: StoredDraftPayload | null): string { if (!payload || !payload.entries.length) return "";
  return payload.entries .map((e, i) => { const label = e.ariaLabel || e.placeholder || e.name || e.id || `Ô nhập #${i + 1}`; return `[${label}]\n${e.value}`;
    }) .join("\n\n---\n\n"); }
function applyNativeInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set; if (setter) setter.call(el, value); else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }
export function restoreDraftsIfPresent(): number { if (typeof document === "undefined" || typeof window === "undefined") return 0;
  const payload = readStoredDraftsFromSession(); if (!payload) return 0; const curPath = `${window.location.pathname}${window.location.search}`;
  if (payload.path && payload.path !== curPath) return 0; let restored = 0; for (const entry of payload.entries) {
    let target: HTMLInputElement | HTMLTextAreaElement | null = null; if (entry.id) { const byId = document.getElementById(entry.id);
      if (byId && (byId.tagName === "INPUT" || byId.tagName === "TEXTAREA")) { target = byId as HTMLInputElement | HTMLTextAreaElement; } }
    if (!target && entry.name) { target = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `${entry.tag.toLowerCase()}[name="${CSS.escape(entry.name)}"]`,); }
    if (!target && entry.ariaLabel) { target = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `${entry.tag.toLowerCase()}[aria-label="${CSS.escape(entry.ariaLabel)}"]`,); }
    if (!target) continue; if (target.tagName === "INPUT" && (target as HTMLInputElement).type.toLowerCase() === "password") continue; if (!target.value) {
      applyNativeInputValue(target, entry.value); restored += 1; } }
  if (restored > 0) { try { window.sessionStorage.removeItem(DRAFT_STORAGE_KEY); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  return restored; }
let stabilityInitialized = false; export function initChunkRecoveryLifecycle(): void { if (stabilityInitialized || typeof window === "undefined") return;
  stabilityInitialized = true; const guardKey = `${RELOAD_GUARD_PREFIX}${getAppBuildId()}`; window.setTimeout(() => { try {
      window.sessionStorage.removeItem(guardKey); } catch (_errV605) { recordHandledCatchV605(_errV605); } }, STABILITY_CLEAR_MS); window.setTimeout(() => { restoreDraftsIfPresent(); }, 350);
  window.setTimeout(() => { restoreDraftsIfPresent(); }, 1200); }
function makeChunkFallbackComponent(chunkLabel: string, drafts: StoredDraftPayload | null): ComponentType<any> {
  const draftText = formatDraftsForClipboard(drafts); return function ChunkRecoveryFallbackBanner() { const copyDraft = () => { if (!draftText) return; try {
        void navigator.clipboard?.writeText(draftText); } catch (_errV605) { recordHandledCatchV605(_errV605); } }; const manualReload = () => { try {
        window.sessionStorage.removeItem(`${RELOAD_GUARD_PREFIX}${getAppBuildId()}`); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      window.location.reload(); }; return createElement("div", { role: "alert", className: "chunk-recovery-banner", style: { margin: "18px auto", maxWidth: 620,
          padding: "18px 20px", borderRadius: 14, border: "1.5px solid rgba(217, 119, 6, 0.45)", background: "rgba(254, 243, 199, 0.72)", color: "#78350f",
          display: "flex", flexDirection: "column", gap: 10, }, },
      createElement("strong", { style: { fontSize: 15.5 } }, "Hệ thống vừa cập nhật phiên bản mới"), createElement("span",
        { style: { fontSize: 13.5, lineHeight: 1.5 } },
        `Không thể tải mô-đun "${chunkLabel}" từ bản cũ (hoặc mạng vừa gián đoạn). Vui lòng bấm Tải lại trang để nhận bản mới nhất.`,), createElement("div",
        { style: { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 } }, createElement("button",
          { type: "button", className: "primary", onClick: manualReload }, "🔄 Tải lại trang",), draftText ? createElement("button",
              { type: "button", className: "secondary", onClick: copyDraft }, "📋 Sao chép bản nháp đang gõ",)
          : null,),); }; }
export function lazyWithChunkRecovery<T extends ComponentType<any>>(importer: () => Promise<{ default: T }>, chunkLabel = "màn hình",
): LazyExoticComponent<T> { return lazy(async () => { try { return await importer(); } catch (error) {
      if (!isChunkLoadError(error) || typeof window === "undefined") { throw error; }
      const captured = captureActiveDraftsToSession() ?? readStoredDraftsFromSession(); const guardKey = `${RELOAD_GUARD_PREFIX}${getAppBuildId()}`;
      let alreadyReloaded = false; try { alreadyReloaded = window.sessionStorage.getItem(guardKey) === "1"; } catch (_errV605) { recordHandledCatchV605(_errV605); }
      if (!alreadyReloaded) { try { window.sessionStorage.setItem(guardKey, "1"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
        window.location.reload(); return new Promise<{ default: T }>(() => {}); }
      return { default: makeChunkFallbackComponent(chunkLabel, captured) as T }; } }); }
