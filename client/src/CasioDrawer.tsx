import { recordHandledCatchV605, scheduleManagedTimeoutV605 } from "./runtimeSafetyV605";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { usePublicComplianceConfig } from "./LegalFooter"; import { ShareFrameButton } from "./ShareFrameButton";
import { CasioDrawerVideoModal } from "./StudentCasioHub"; import { toast } from "./Toast"; import { useEscapeDismiss } from "./useEscapeDismiss";
export type CasioModel = "580" | "880"; export type CasioViewPreset = "fit" | "scroll-100" | "scroll-115";
const PREFERRED_MODEL_KEY = "ht-preferred-casio-model"; const STORAGE_MODEL_KEY = "ht-casio-model"; const STORAGE_VIEW_KEY = "ht-casio-view-preset";
const CONTROL_EVENT = "ht-casio-control"; const SHARE_CTX_EVENT = "ht-casio-share-ctx";
let currentCasioShareCtx: { slug: string; title?: string } | null = null; let examInProgressLocked = false;
export function setActiveCasioShareContext(ctx: { slug: string; title?: string } | null): void { currentCasioShareCtx = ctx;
  if (typeof window !== "undefined") { window.dispatchEvent(new CustomEvent(SHARE_CTX_EVENT)); } }
export function setExamInProgressLock(locked: boolean): void { examInProgressLocked = Boolean(locked); if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SHARE_CTX_EVENT)); } }
type CasioControlDetail = | { action: "open"; model?: CasioModel } | { action: "toggle"; model?: CasioModel } | { action: "close" }
  | { action: "highlight"; keys: string[]; model?: CasioModel; label?: string }; const VALID_BITEX_KEYS = new Set<string>(["on", "menu", "shift", "optn",
  "cursor-up", "cursor-down", "cursor-left", "cursor-right", "clear", "delete", "equals", "add", "subtract", "multiply", "divide",
  "dot", "times10", "open-paren", "close-paren", "fraction", "sqrt", "square", "power", "logn", "sin", "cos", "tan", "ans", "input-x", "toggle-exact",
  "negative", "ln", "log", "reciprocal", "asin", "acos", "atan", "abs", "mixed-number", "nthroot", "pi", "exp",
  "percent", "comma", "toggle-insertion", "approx", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
  "calc", "sto", "alpha", "dms", "integral", "catalog", "variable", "settings",]); const BUNDLE_KEY_ALIASES: Record<string, string> = { home: "menu",
  tools: "optn", exe: "equals", ok: "equals", x: "input-x", right: "cursor-right", down: "cursor-down", up: "cursor-up", left: "cursor-left", ac: "clear",
  format: "toggle-exact", "times-ten": "times10", open: "open-paren", close: "close-paren", }; function sanitizeKeys(keys: string[]): string[] { return keys
    .map((k) => { const raw = String(k ?? "").trim().toLowerCase(); return BUNDLE_KEY_ALIASES[raw] ?? raw; }) .filter((k) => VALID_BITEX_KEYS.has(k)); }
export function normalizeCasioExportedResult(data: unknown): string { const cleanMinus = (s: string) => s .replace(/[\u2212\u2013\u2014\uFE63\uFF0D]/g, "-")
      .replace(/×/g, "*") .replace(/÷/g, "/") .trim(); if (typeof data === "number" && Number.isFinite(data)) {
    return cleanMinus(String(Number(data.toPrecision(12)))); }
  if (typeof data === "string") { return cleanMinus(data); }
  if (!data || typeof data !== "object") return ""; const obj = data as Record<string, unknown>;
  if (typeof obj.value === "number" && Number.isFinite(obj.value)) { return cleanMinus(String(Number(obj.value.toPrecision(12)))); }
  if (Array.isArray(obj.solutions) && obj.solutions.length > 0) { const parts = obj.solutions .map((sol) => {
        if (typeof sol === "number" && Number.isFinite(sol)) return String(Number(sol.toPrecision(12))); if (typeof sol === "string") return sol.trim();
        if (sol && typeof sol === "object") { const s = sol as Record<string, unknown>; if (typeof s.text === "string" && s.text.trim()) return s.text.trim();
          if (typeof s.re === "number" && Number.isFinite(s.re)) { const im = typeof s.im === "number" && Number.isFinite(s.im) ? s.im : 0;
            const reStr = String(Number(s.re.toPrecision(12))); if (Math.abs(im) > 1e-12) { const imAbs = String(Number(Math.abs(im).toPrecision(12)));
              return `${reStr}${im < 0 ? "-" : "+"}${imAbs}i`; }
            return reStr; } }
        return ""; }) .filter(Boolean); if (parts.length > 0) return cleanMinus(parts.join("; ")); }
  if (typeof obj.text === "string" && obj.text.trim()) { return cleanMinus(obj.text); }
  if (typeof obj.fText === "string" && obj.fText.trim()) { return cleanMinus(obj.fText); }
  return ""; }
async function copyTextSafe(text: string): Promise<boolean> { if (!text) return false; try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") { await navigator.clipboard.writeText(text); return true; } } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", "true"); ta.style.position = "fixed";
    ta.style.left = "-9999px"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); document.body.removeChild(ta); return ok;
  } catch { return false; } }
export function openCasioDrawer(opts?: { model?: CasioModel }): void { if (typeof window === "undefined") return; window.dispatchEvent(
    new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "open", model: opts?.model } }),); }
export function toggleCasioDrawer(opts?: { model?: CasioModel }): void { if (typeof window === "undefined") return; window.dispatchEvent(
    new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "toggle", model: opts?.model } }),); }
export function closeCasioDrawer(): void { if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "close" } })); }
export function sendCasioHighlight(keys: string[], opts?: { model?: CasioModel; label?: string },): void { if (typeof window === "undefined") return;
  const clean = sanitizeKeys(keys); window.dispatchEvent(new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "highlight", keys: clean,
        model: opts?.model, label: opts?.label, }, }),); }
export function extractCasioKeysFromText(rawText: string | null | undefined): string[] { const text = (rawText ?? "").trim(); if (!text) return [];
  const tokenMap: Array<[RegExp, string]> = [[/^(?:menu|mode|home)$/i, "menu"], [/^shift$/i, "shift"], [/^(?:optn|option|tools)$/i, "optn"],
    [/^(?:ac|clear)$/i, "clear"], [/^(?:del|delete)$/i, "delete"], [/^(?:=|exe|equals)$/i, "equals"], [/^(?:s<=>d|s⇔d|sd|format)$/i, "toggle-exact"],
    [/^(?:ans)$/i, "ans"], [/^(?:x)$/i, "input-x"], [/^(?:√|sqrt|can)$/i, "sqrt"], [/^(?:x\^2|x²|square)$/i, "square"], [/^(?:x\^|power|\^)$/i, "power"],
    [/^(?:log_?a|log□|logn)$/i, "logn"], [/^(?:ln)$/i, "ln"], [/^(?:log|lg)$/i, "log"], [/^(?:sin\^-1|asin|arcsin)$/i, "asin"],
    [/^(?:cos\^-1|acos|arccos)$/i, "acos"], [/^(?:tan\^-1|atan|arctan)$/i, "atan"], [/^(?:sin)$/i, "sin"], [/^(?:cos)$/i, "cos"], [/^(?:tan)$/i, "tan"],
    [/^(?:abs|\|x\|)$/i, "abs"], [/^(?:pi|π)$/i, "pi"], [/^(?:e\^|exp)$/i, "exp"], [/^(?:phân số|fraction|a\/b)$/i, "fraction"], [/^\+$/, "add"],
    [/^-$/, "subtract"], [/^(?:\*|×|x_mul)$/i, "multiply"], [/^(?:\/|÷)$/i, "divide"], [/^[0-9]$/, "DIGIT"],]; const explicitSeqRe =
    /(?:MENU|MODE|SHIFT|OPTN)(?:\s*(?:→|->|=>|\+|,|\s)\s*(?:\[?[A-Za-z0-9√²^=<>/+-]+\]?)){1,8}/gi; const seqMatch = text.match(explicitSeqRe);
  if (seqMatch && seqMatch[0]) { const rawTokens = seqMatch[0] .replace(/[\[\]`()]/g, " ") .split(/\s*(?:→|->|=>|,|\+)\s*|\s+/) .filter(Boolean);
    const keys: string[] = []; for (const tok of rawTokens) { for (const [re, mapped] of tokenMap) { if (re.test(tok)) {
          keys.push(mapped === "DIGIT" ? tok : mapped); break; } } }
    const clean = sanitizeKeys(keys); if (clean.length >= 2) return clean.slice(0, 12); }
  const lower = text.toLocaleLowerCase("vi"); const mentionsCalc =
    /casio|máy tính|bấm máy|table|fx-?580|fx-?880|mode\s*\d|menu\s*\d|shift\s*solve|calc\b/i.test(lower); if (!mentionsCalc) return [];
  if (/table|bảng giá trị|menu\s*8/i.test(lower)) return ["menu", "8"]; if (/hệ phương trình|menu\s*9\s*1/i.test(lower)) return ["menu", "9", "1"];
  if (/phương trình bậc|phương trình|menu\s*9\s*2/i.test(lower)) return ["menu", "9", "2"];
  if (/bất phương trình|menu\s*a/i.test(lower)) return ["menu", "cursor-down", "equals"]; if (/số phức|complex|menu\s*2/i.test(lower)) return ["menu", "2"];
  if (/ma trận|matrix|menu\s*4/i.test(lower)) return ["menu", "4"]; if (/vectơ|vector|menu\s*5/i.test(lower)) return ["menu", "5"];
  if (/thống kê|statistics|menu\s*6/i.test(lower)) return ["menu", "6"]; if (/logarit|\\log/i.test(lower)) return ["logn"];
  if (/\\ln\b/i.test(lower)) return ["ln"]; if (/căn bậc|\\sqrt/i.test(lower)) return ["sqrt"]; return []; }
export function useCasioEnabled(): boolean { const compliance = usePublicComplianceConfig(); return Boolean(compliance.data?.casioVisible); }
function isCasioPracticeLabRoute(): boolean { if (typeof window === "undefined") return false;
  return window.location.pathname === "/luyen-bam-may" || window.location.pathname.startsWith("/luyen-bam-may/"); }
export function CasioOpenButton({ compact = false, label, className = "", }: { compact?: boolean; label?: string; className?: string; }) {
  const enabled = useCasioEnabled(); if (!enabled || isCasioPracticeLabRoute()) return null; return (<button
      type="button"
      className={`casio-trigger-btn${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}
      title="Mở / ẩn Máy tính Casio ảo fx-580VN X & fx-880BTG (Phím tắt: Alt+C)"
      onClick={() => toggleCasioDrawer()}
    >
      <span aria-hidden="true">🧮</span>
      <span>{label ?? "Mở máy tính"}</span>
    </button>); }
export function CasioGuideButton({ keys, label = "✨ Hướng dẫn bấm máy", guideTitle, className = "", }: { keys: string[]; label?: string; guideTitle?: string;
  className?: string; }) { const enabled = useCasioEnabled(); const clean = sanitizeKeys(keys); if (!enabled || clean.length === 0) return null; return (
    <button
      type="button"
      className={`casio-guide-trigger-btn${className ? ` ${className}` : ""}`}
      title="Mở máy tính Casio ảo và phát sáng lần lượt từng phím hướng dẫn"
      onClick={() => sendCasioHighlight(clean, { label: guideTitle })}
    >
      {label}
    </button>); }
function readInitialModel(): CasioModel { try { const preferred = window.localStorage.getItem(PREFERRED_MODEL_KEY);
    if (preferred === "580" || preferred === "880") return preferred; const saved = window.localStorage.getItem(STORAGE_MODEL_KEY);
    if (saved === "580" || saved === "880") return saved; } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return "580"; }
function readInitialViewPreset(): CasioViewPreset { try { const saved = window.localStorage.getItem(STORAGE_VIEW_KEY);
    if (saved === "fit" || saved === "scroll-100" || saved === "scroll-115") return saved; } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return "fit"; }
function presetToMessage(preset: CasioViewPreset,): { hocgihocdi: "setViewMode"; mode: "fit" | "scroll"; zoom: number; forceResize: boolean } {
  if (preset === "scroll-115") return { hocgihocdi: "setViewMode", mode: "scroll", zoom: 1.15, forceResize: true };
  if (preset === "scroll-100") return { hocgihocdi: "setViewMode", mode: "scroll", zoom: 1, forceResize: true };
  return { hocgihocdi: "setViewMode", mode: "fit", zoom: 1, forceResize: true }; }
type PointerAction = | { kind: "move-float"; startX: number; startY: number; origX: number; origY: number }
  | { kind: "resize-dock-width"; startX: number; origWidth: number } | { kind: "resize-sheet-height"; startY: number; origHeightVh: number }
  | { kind: "resize-float-bottom"; startY: number; origHeight: number }
  | { kind: "resize-float-corner"; startX: number; startY: number; origWidth: number; origHeight: number }; export function CasioDrawer() {
  const enabled = useCasioEnabled(); const [drawerState, setDrawerState] = useState<"closed" | "open" | "minimized">("closed");
  const [model, setModel] = useState<CasioModel>(readInitialModel); const [viewPreset, setViewPreset] = useState<CasioViewPreset>(readInitialViewPreset);
  const [mountedModels, setMountedModels] = useState<{ "580": boolean; "880": boolean }>({ "580": false, "880": false, });
  const [isDesktop, setIsDesktop] = useState<boolean>(() => typeof window !== "undefined" ? window.innerWidth >= 1024 : true,);
  const [dockWidth, setDockWidth] = useState<number>(390); const [sheetHeightVh, setSheetHeightVh] = useState<number>(60);
  const [floating, setFloating] = useState<boolean>(() => typeof window !== "undefined" ? window.innerWidth >= 1024 : true,);
  const [peeking, setPeeking] = useState<boolean>(false); const [vinacalDrawerMode, setVinacalDrawerMode] = useState(false);
  const [shareCtx, setShareCtx] = useState<{ slug: string; title?: string } | null>(() => currentCasioShareCtx);
  const [shareBlockedByExam, setShareBlockedByExam] = useState<boolean>(() => examInProgressLocked); useEffect(() => { const sync = () => {
      setShareCtx(currentCasioShareCtx); setShareBlockedByExam(examInProgressLocked); }; window.addEventListener(SHARE_CTX_EVENT, sync);
    return () => window.removeEventListener(SHARE_CTX_EVENT, sync); }, []); const [floatPos, setFloatPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === "undefined") return { x: 824, y: 64 }; return { x: Math.max(16, window.innerWidth - 432 - 20), y: 64 }; });
  const [floatSize, setFloatSize] = useState<{ w: number; h: number }>(() => { if (typeof window === "undefined") return { w: 432, h: 660 };
    return { w: 432, h: Math.min(680, Math.max(500, window.innerHeight - 88)) }; }); const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isResizing, setIsResizing] = useState<boolean>(false); const pointerActionRef = useRef<PointerAction | null>(null);
  const [bridgeReady, setBridgeReady] = useState<{ "580": boolean; "880": boolean }>({ "580": false, "880": false, });
  const [iframeFocused, setIframeFocused] = useState<boolean>(false); const [copyingResult, setCopyingResult] = useState<boolean>(false);
  const [activeGuideLabel, setActiveGuideLabel] = useState<string>(""); const [videoModalOpen, setVideoModalOpen] = useState<boolean>(false);
  const iframeRefs = useRef<{ "580": HTMLIFrameElement | null; "880": HTMLIFrameElement | null }>({ "580": null, "880": null, });
  const pendingHighlightRef = useRef<{ model: CasioModel; keys: string[]; label?: string } | null>(null);
  const pendingExportIdRef = useRef<number | null>(null); const exportTimeoutRef = useRef<number | null>(null);
  const ensureModelMounted = useCallback((m: CasioModel) => { setMountedModels((prev) => (prev[m] ? prev : { ...prev, [m]: true })); }, []);
  const postViewPresetToModel = useCallback((targetModel: CasioModel, preset: CasioViewPreset) => { const win = iframeRefs.current[targetModel]?.contentWindow;
    if (!win) return; try { win.postMessage(presetToMessage(preset), window.location.origin); } catch (_errV605) { recordHandledCatchV605(_errV605); } }, []); const syncModelViewport = useCallback(
    (targetModel: CasioModel, preset: CasioViewPreset) => { const dispatchSync = () => { try { window.dispatchEvent(new Event("resize")); } catch (_errV605) { recordHandledCatchV605(_errV605); }
        postViewPresetToModel(targetModel, preset); }; if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(dispatchSync); } else { dispatchSync(); }
      scheduleManagedTimeoutV605(() => postViewPresetToModel(targetModel, preset), 180); scheduleManagedTimeoutV605(() => postViewPresetToModel(targetModel, preset), 450); },
    [postViewPresetToModel],); const selectModel = useCallback((next: CasioModel) => { setModel(next); ensureModelMounted(next); try {
        window.localStorage.setItem(STORAGE_MODEL_KEY, next); window.localStorage.setItem(PREFERRED_MODEL_KEY, next); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      syncModelViewport(next, viewPreset); }, [ensureModelMounted, syncModelViewport, viewPreset],); const selectViewPreset = (next: CasioViewPreset) => {
    setViewPreset(next); try { window.localStorage.setItem(STORAGE_VIEW_KEY, next); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    syncModelViewport("580", next); syncModelViewport("880", next); }; const sendHello = useCallback((targetModel: CasioModel) => {
    const win = iframeRefs.current[targetModel]?.contentWindow; if (!win) return; try {
      win.postMessage({ bitex: "hello", id: Date.now() }, window.location.origin); } catch (_errV605) { recordHandledCatchV605(_errV605); } }, []); const postHighlightToModel = useCallback(
    (targetModel: CasioModel, keys: string[], label?: string) => { const win = iframeRefs.current[targetModel]?.contentWindow; if (!win) return; try {
        win.postMessage({ bitex: "highlight", id: Date.now(), keys }, window.location.origin);
        setActiveGuideLabel(keys.length > 0 ? label || `Đang dẫn ${keys.length} phím` : ""); } catch (_errV605) { recordHandledCatchV605(_errV605); } }, [],); const handleCopyResult = useCallback(() => {
    const win = iframeRefs.current[model]?.contentWindow; if (!win) { toast.info("Máy tính đang khởi tạo", "Đợi một chút rồi bấm Chép kết quả lại nhé.");
      return; }
    const reqId = Date.now(); pendingExportIdRef.current = reqId; setCopyingResult(true); if (exportTimeoutRef.current !== null) {
      window.clearTimeout(exportTimeoutRef.current); }
    exportTimeoutRef.current = window.setTimeout(() => { if (pendingExportIdRef.current === reqId) { pendingExportIdRef.current = null; setCopyingResult(false);
        toast.info("Chưa lấy được kết quả", "Hãy bấm phím = (hoặc EXE) trên máy trước khi bấm Chép kết quả nhé."); } }, 1800); try {
      win.postMessage({ bitex: "export", id: reqId }, window.location.origin); } catch { pendingExportIdRef.current = null; setCopyingResult(false); }
  }, [model]); useEffect(() => { const onResize = () => { const desk = window.innerWidth >= 1024; setIsDesktop(desk); if (!desk) { setFloating(false);
        setPeeking(false); } else { setFloating(true); setFloatPos((prev) => ({ x: Math.max(16, Math.min(prev.x, window.innerWidth - floatSize.w - 16)),
          y: Math.max(56, Math.min(prev.y, window.innerHeight - 160)), })); } }; window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize); }, [floatSize.w]); useEffect(() => {
    const openMobileSheet = enabled && drawerState === "open" && !isDesktop; document.body.classList.remove("ht-casio-docked");
    document.body.classList.toggle("ht-casio-sheet-open", openMobileSheet); document.documentElement.style.removeProperty("--casio-drawer-width");
    if (openMobileSheet) { document.documentElement.style.setProperty("--casio-sheet-height", `${sheetHeightVh}vh`); } else {
      document.documentElement.style.removeProperty("--casio-sheet-height"); }
    return () => { document.body.classList.remove("ht-casio-docked"); document.body.classList.remove("ht-casio-sheet-open");
      document.documentElement.style.removeProperty("--casio-drawer-width"); document.documentElement.style.removeProperty("--casio-sheet-height"); };
  }, [enabled, drawerState, isDesktop, sheetHeightVh]); useEffect(() => { if (!enabled) return; const onDocFocusIn = (ev: FocusEvent) => {
      const target = ev.target as HTMLElement | null; if (!target) return; if (target.matches("input, textarea, select, [contenteditable='true']")) {
        setIframeFocused(false); (["580", "880"] as const).forEach((m) => { const ifr = iframeRefs.current[m]; if (ifr && document.activeElement === ifr) {
            try { ifr.blur(); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
          try { ifr?.contentWindow?.postMessage({ hocgihocdi: "blurSelf" }, window.location.origin); } catch (_errV605) { recordHandledCatchV605(_errV605); } }); } };
    document.addEventListener("focusin", onDocFocusIn, true); return () => document.removeEventListener("focusin", onDocFocusIn, true); }, [enabled]);
  useEffect(() => { if (drawerState === "open") { syncModelViewport(model, viewPreset); }
  }, [drawerState, viewPreset, model, dockWidth, sheetHeightVh, floatSize, floating, syncModelViewport]); useEffect(() => {
    if (!isDragging && !isResizing) return; const onMove = (e: PointerEvent) => { const act = pointerActionRef.current; if (!act) return;
      if (act.kind === "move-float") { const dx = e.clientX - act.startX; const dy = e.clientY - act.startY;
        const maxX = Math.max(8, window.innerWidth - Math.min(floatSize.w, 340)); const maxY = Math.max(8, window.innerHeight - 120); setFloatPos({
          x: Math.max(8, Math.min(maxX, act.origX + dx)), y: Math.max(8, Math.min(maxY, act.origY + dy)), }); } else if (act.kind === "resize-dock-width") {
        const dx = act.startX - e.clientX; const nextW = Math.max(300, Math.min(Math.min(560, window.innerWidth - 340), act.origWidth + dx));
        setDockWidth(Math.round(nextW)); } else if (act.kind === "resize-sheet-height") { const dy = act.startY - e.clientY;
        const deltaVh = (dy / Math.max(320, window.innerHeight)) * 100; const nextVh = Math.max(32, Math.min(86, act.origHeightVh + deltaVh));
        setSheetHeightVh(Math.round(nextVh)); } else if (act.kind === "resize-float-bottom") { const dy = e.clientY - act.startY;
        const maxH = Math.max(400, window.innerHeight - floatPos.y - 12); const nextH = Math.max(360, Math.min(maxH, act.origHeight + dy));
        setFloatSize((prev) => ({ ...prev, h: Math.round(nextH) })); } else if (act.kind === "resize-float-corner") { const dx = e.clientX - act.startX;
        const dy = e.clientY - act.startY; const maxW = Math.max(320, window.innerWidth - floatPos.x - 12);
        const maxH = Math.max(360, window.innerHeight - floatPos.y - 12); setFloatSize({
          w: Math.round(Math.max(320, Math.min(Math.min(580, maxW), act.origWidth + dx))), h: Math.round(Math.max(360, Math.min(maxH, act.origHeight + dy))),
        }); } }; const stopAll = () => { pointerActionRef.current = null; setIsDragging(false); setIsResizing(false); };
    window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", stopAll); window.addEventListener("pointercancel", stopAll);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", stopAll);
      window.removeEventListener("pointercancel", stopAll); }; }, [isDragging, isResizing, floatSize.w, floatPos.x, floatPos.y]); useEffect(() => {
    const onMessage = (event: MessageEvent) => { if (event.origin !== window.location.origin) return; const msg = event.data;
      if (!msg || typeof msg !== "object") return; let sourceModel: CasioModel | null = null;
      if (event.source === iframeRefs.current["580"]?.contentWindow) sourceModel = "580";
      else if (event.source === iframeRefs.current["880"]?.contentWindow) sourceModel = "880"; if (!sourceModel) return; if (msg.hocgihocdi === "focusState") {
        setIframeFocused(Boolean(msg.focused)); return; }
      if (typeof msg.bitex !== "string") return; if (msg.bitex === "hello" && msg.ok) {
        setBridgeReady((prev) => (prev[sourceModel!] ? prev : { ...prev, [sourceModel!]: true })); const pending = pendingHighlightRef.current;
        if (pending && pending.model === sourceModel) { pendingHighlightRef.current = null; postHighlightToModel(sourceModel, pending.keys, pending.label); }
        return; }
      if (msg.bitex === "export" && pendingExportIdRef.current !== null && msg.id === pendingExportIdRef.current) { pendingExportIdRef.current = null;
        if (exportTimeoutRef.current !== null) { window.clearTimeout(exportTimeoutRef.current); exportTimeoutRef.current = null; }
        setCopyingResult(false); if (!msg.ok) { toast.info("Chưa có kết quả để chép", "Hãy thực hiện phép tính và bấm = (hoặc EXE) trước nhé."); return; }
        const normalized = normalizeCasioExportedResult(msg.data); if (!normalized) {
          toast.info("Màn hình chưa có giá trị số", "Hãy bấm = (hoặc EXE) để ra kết quả rồi bấm Chép kết quả nhé."); return; }
        void copyTextSafe(normalized).then((copied) => { if (copied) { toast.success("Đã chép kết quả", `${normalized} — sẵn sàng dán vào ô Trả lời ngắn.`);
          } else { toast.info("Kết quả hiện tại", normalized); } }); } }; window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage); }, [postHighlightToModel]); useEffect(() => { if (!enabled) return;
    const onControl = (ev: Event) => { const detail = (ev as CustomEvent<CasioControlDetail>).detail; if (!detail) return; if (detail.action === "close") {
        setDrawerState("closed"); setIframeFocused(false); return; }
      if (detail.action === "open") { const target = detail.model ?? model; if (detail.model) selectModel(detail.model); else ensureModelMounted(target);
        setDrawerState("open"); return; }
      if (detail.action === "toggle") { const target = detail.model ?? model; if (detail.model) selectModel(detail.model); else ensureModelMounted(target);
        setDrawerState((cur) => (cur === "open" ? "closed" : "open")); return; }
      if (detail.action === "highlight") { const target = detail.model ?? model; if (detail.model) selectModel(detail.model); else ensureModelMounted(target);
        if (typeof window !== "undefined" && window.innerWidth < 768) { setSheetHeightVh(74); selectViewPreset("fit"); }
        setDrawerState("open"); if (bridgeReady[target]) { postHighlightToModel(target, detail.keys, detail.label); } else {
          pendingHighlightRef.current = { model: target, keys: detail.keys, label: detail.label }; sendHello(target);
          scheduleManagedTimeoutV605(() => sendHello(target), 600); } } }; const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "c") { e.preventDefault(); setDrawerState((cur) => { if (cur === "open") {
            setIframeFocused(false); return "closed"; }
          ensureModelMounted(model); return "open"; }); } }; window.addEventListener(CONTROL_EVENT, onControl); window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener(CONTROL_EVENT, onControl); window.removeEventListener("keydown", onKeyDown); };
  }, [enabled, model, bridgeReady, ensureModelMounted, selectModel, selectViewPreset, postHighlightToModel, sendHello]);
  const startFloatMove = (e: ReactPointerEvent<HTMLDivElement>) => { if (!isDesktop || !floating) return;
    if ((e.target as HTMLElement).closest("button")) return; e.preventDefault(); pointerActionRef.current = { kind: "move-float", startX: e.clientX,
      startY: e.clientY, origX: floatPos.x, origY: floatPos.y, }; setIsDragging(true); };
  const startDockWidthResize = (e: ReactPointerEvent<HTMLDivElement>) => { if (!isDesktop || floating) return; e.preventDefault(); pointerActionRef.current = {
      kind: "resize-dock-width", startX: e.clientX, origWidth: dockWidth, }; setIsResizing(true); };
  const startSheetHeightResize = (e: ReactPointerEvent<HTMLDivElement>) => { if (isDesktop) return; e.preventDefault(); pointerActionRef.current = {
      kind: "resize-sheet-height", startY: e.clientY, origHeightVh: sheetHeightVh, }; setIsResizing(true); };
  const startFloatBottomResize = (e: ReactPointerEvent<HTMLDivElement>) => { if (!isDesktop || !floating) return; e.preventDefault();
    pointerActionRef.current = { kind: "resize-float-bottom", startY: e.clientY, origHeight: floatSize.h, }; setIsResizing(true); };
  const startFloatCornerResize = (e: ReactPointerEvent<HTMLDivElement>) => { if (!isDesktop || !floating) return; e.preventDefault();
    pointerActionRef.current = { kind: "resize-float-corner", startX: e.clientX, startY: e.clientY, origWidth: floatSize.w, origHeight: floatSize.h, };
    setIsResizing(true); }; const isOpen = drawerState === "open"; const closeDrawerForEscape = useCallback(() => { setIframeFocused(false);
    setDrawerState("closed"); }, []); useEscapeDismiss(enabled && isOpen && !videoModalOpen, closeDrawerForEscape);
  if (!enabled || isCasioPracticeLabRoute()) return null; const isExamScreen = typeof window !== "undefined" && (window.location.pathname === "/de" ||
      window.location.pathname.startsWith("/de/") || window.location.pathname.startsWith("/thi/"));
  const hasMountedAny = mountedModels["580"] || mountedModels["880"]; const isMinimized = drawerState === "minimized";
  const isInteracting = isDragging || isResizing; const dynamicStyle = isDesktop ? floating ? { left: `${floatPos.x}px`, top: `${floatPos.y}px`,
          width: `${floatSize.w}px`, height: `${floatSize.h}px`, right: "auto", bottom: "auto", }
      : { width: `${dockWidth}px`, }
    : { height: `${sheetHeightVh}dvh`, maxHeight: "88dvh", }; return (<>
      { }
      {isInteracting ? (<div
          className="casio-drag-shield"
          style={{ cursor: isDragging ? "grabbing"
              : pointerActionRef.current?.kind === "resize-dock-width" ? "ew-resize"
                : pointerActionRef.current?.kind === "resize-float-corner" ? "nwse-resize"
                  : "ns-resize", }}
        />) : null}
      { }
      {isMinimized ? (<button
          type="button"
          className="casio-minimized-pill"
          title="Mở lại Máy tính cầm tay đang dùng (Phím tắt: Alt+C)"
          onClick={() => setDrawerState("open")}
        >
          <span aria-hidden="true">🧮</span>
          <span>{model === "580" ? "fx-580VN X" : "fx-880BTG"}</span>
        </button>) : null}
      { }
      {hasMountedAny ? (<aside
          className={`casio-drawer${isOpen ? " is-open" : " is-hidden"}${ isDesktop && floating ? " is-floating" : ""
          }${isInteracting ? " is-interacting" : ""}${peeking && floating ? " is-peeking" : ""}`}
          style={dynamicStyle}
          aria-label="Máy tính cầm tay"
          aria-hidden={!isOpen}
        >
          { }
          {isDesktop && !floating ? (<div
              className="casio-resize-left"
              title="Kéo mép để thay đổi bề rộng khung máy tính"
              onPointerDown={startDockWidthResize}
            />) : null}
          { }
          {!isDesktop ? (<div
              className="casio-sheet-handle"
              title="Kéo lên / xuống để chỉnh chiều cao khung máy tính"
              onPointerDown={startSheetHeightResize}
            >
              <span className="casio-sheet-handle-pill" />
            </div>) : null}
          { }
          <div
            className={`casio-drawer-head${isDesktop && floating ? " is-draggable" : ""}`}
            onPointerDown={startFloatMove}
          >
            <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy tính cầm tay">
              <button
                type="button"
                role="tab"
                aria-selected={model === "580" && !vinacalDrawerMode}
                className={model === "580" && !vinacalDrawerMode ? "active" : ""}
                onClick={() => { setVinacalDrawerMode(false); selectModel("580"); }}
              >
                fx-580VN X
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={model === "880" && !vinacalDrawerMode}
                className={model === "880" && !vinacalDrawerMode ? "active" : ""}
                onClick={() => { setVinacalDrawerMode(false); selectModel("880"); }}
              >
                fx-880BTG
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vinacalDrawerMode}
                className={vinacalDrawerMode ? "active" : ""}
                title="Chế độ tương thích phím Vinacal 680EX Plus"
                onClick={() => { setVinacalDrawerMode(true); selectModel("580"); }}
              >
                Vinacal 680EX+
              </button>
            </div>
            <div className="casio-head-controls">
              {!shareBlockedByExam && !isExamScreen ? (<>
                  <button
                    type="button"
                    className="casio-video-sample-btn"
                    title="Mở nhanh danh sách video bấm máy mẫu cho cả 2 đời máy fx-580VN X & fx-880BTG"
                    onClick={() => setVideoModalOpen(true)}
                  >
                    🎬 Video mẫu
                  </button>
                  <ShareFrameButton
                    type="casio"
                    slug={shareCtx?.slug || "tk-trung-binh-phuong-sai"}
                    calc={model}
                    title={shareCtx?.title || `Hướng dẫn bấm máy ${model === "880" ? "fx-880BTG" : "fx-580VN X"}`}
                    compact
                  />
                </>) : null}
              {isDesktop && floating ? (<button
                  type="button"
                  className={`casio-peek-btn${peeking ? " active" : ""}`}
                  title="Giữ chuột để nhìn đề bài phía sau máy tính"
                  onPointerDown={() => setPeeking(true)}
                  onPointerUp={() => setPeeking(false)}
                  onPointerLeave={() => setPeeking(false)}
                  onPointerCancel={() => setPeeking(false)}
                >
                  👁 Xem đề
                </button>) : null}
              <button
                type="button"
                className="casio-min-btn"
                title="Tạm cất máy tính xuống góc màn hình, vẫn giữ phép tính đang bấm"
                onClick={() => { setIframeFocused(false); setDrawerState("minimized"); }}
              >
                Ẩn tạm
              </button>
              <button
                type="button"
                className="casio-close-btn"
                aria-label="Đóng máy tính Casio"
                title="Đóng máy tính (Phím tắt: Alt+C mở lại vẫn giữ nguyên phép tính)"
                onClick={() => { setIframeFocused(false); setDrawerState("closed"); }}
              >
                Đóng
              </button>
            </div>
          </div>
          { }
          <div className="casio-subbar">
            <div className="casio-scale-group" role="group" aria-label="Chế độ hiển thị máy tính">
              {([{ id: "fit" as const, label: "Trọn máy", title: "Hiển thị trọn vẹn toàn thân máy trong khung" },
                  { id: "scroll-100" as const, label: "Vừa", title: "Cỡ chữ vừa rõ — cuộn lên xuống để bấm từng hàng phím" },
                  { id: "scroll-115" as const, label: "To rõ", title: "Phóng to rõ — cuộn lên xuống để bấm dễ hơn" },]).map((item) => (<button
                  key={item.id}
                  type="button"
                  className={viewPreset === item.id ? "active" : ""}
                  title={item.title}
                  onClick={() => selectViewPreset(item.id)}
                >
                  {item.label}
                </button>))}
            </div>
            <div className="casio-subbar-right">
              <button
                type="button"
                className="casio-copy-btn"
                disabled={copyingResult}
                title="Chép kết quả hiện hành từ máy tính vào clipboard (chuẩn dấu trừ cho ô Trả lời ngắn)"
                onClick={handleCopyResult}
              >
                {copyingResult ? ("…") : (<>
                    <span className="casio-copy-full">📋 Chép kết quả</span>
                    <span className="casio-copy-short">📋 Chép số</span>
                  </>)}
              </button>
              {isDesktop ? (<span
                  className={`casio-kb-lamp${iframeFocused ? " is-active" : ""}`}
                  title={ iframeFocused ? "Đang nhận phím số bàn phím máy tính (bấm vào ô đáp án để nhả)"
                      : "Bấm vào máy tính để dùng bàn phím số PC" }
                >
                  ⌨ Phím số
                </span>) : null}
            </div>
          </div>
          {activeGuideLabel ? (<div className="casio-guide-bar" role="status">
              <span className="casio-guide-text">✨ Bấm theo phím đang sáng trên máy</span>
              <button
                type="button"
                className="text-button casio-guide-stop-btn"
                onClick={() => postHighlightToModel(model, [])}
              >
                Tắt
              </button>
            </div>) : null}
          <div className="casio-stage-viewport">
            {(["580", "880"] as const).map((m) => mountedModels[m] ? (<div
                  key={m}
                  className={`casio-iframe-layer${model === m ? " is-active" : " is-inactive"}`}
                >
                  <iframe
                    ref={(el) => { iframeRefs.current[m] = el; }}
                    src={`/casio-proxy/${m}/`}
                    title={m === "580" ? "Máy tính ảo Casio fx-580VN X" : "Máy tính ảo Casio fx-880BTG"}
                    className="casio-iframe"
                    scrolling="yes"
                    style={isInteracting ? { pointerEvents: "none" } : undefined}
                    allow="clipboard-write"
                    onLoad={() => { sendHello(m); syncModelViewport(m, viewPreset); scheduleManagedTimeoutV605(() => sendHello(m), 450); }}
                  />
                </div>) : null,)}
            {isInteracting ? <div className="casio-iframe-shield" /> : null}
          </div>
          { }
          {isDesktop && floating ? (<>
              <div
                className="casio-resize-bottom"
                title="Kéo mép dưới để chỉnh chiều cao khung máy tính"
                onPointerDown={startFloatBottomResize}
              />
              <div
                className="casio-resize-corner"
                title="Kéo góc để thay đổi chiều rộng & chiều cao khung máy tính"
                onPointerDown={startFloatCornerResize}
              />
            </>) : null}
        </aside>) : null}
      <CasioDrawerVideoModal
        open={videoModalOpen}
        activeModel={model}
        onSelectModel={selectModel}
        onClose={() => setVideoModalOpen(false)}
      />
    </>); }
