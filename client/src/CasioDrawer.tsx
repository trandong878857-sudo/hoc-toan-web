import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { usePublicComplianceConfig } from "./LegalFooter";

export type CasioModel = "580" | "880";
export type CasioViewMode = "fit" | "100" | "115";

const STORAGE_MODEL_KEY = "ht-casio-model";
const STORAGE_VIEW_KEY = "ht-casio-view-mode";
const CONTROL_EVENT = "ht-casio-control";

type CasioControlDetail =
  | { action: "open"; model?: CasioModel }
  | { action: "toggle"; model?: CasioModel }
  | { action: "close" }
  | { action: "highlight"; keys: string[]; model?: CasioModel; label?: string };

// Danh sách tên phím hợp lệ chuẩn giao thức bridge.js (dùng chung cho cả fx-580VN X & fx-880BTG PLUS)
const VALID_BITEX_KEYS = new Set<string>([
  "on", "menu", "shift", "optn",
  "cursor-up", "cursor-down", "cursor-left", "cursor-right",
  "clear", "delete", "equals",
  "add", "subtract", "multiply", "divide",
  "dot", "times10", "open-paren", "close-paren",
  "fraction", "sqrt", "square", "power", "logn",
  "sin", "cos", "tan", "ans", "input-x", "toggle-exact",
  "negative", "ln", "log", "reciprocal",
  "asin", "acos", "atan", "abs",
  "mixed-number", "nthroot", "pi", "exp",
  "percent", "comma", "toggle-insertion", "approx",
  "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
]);

function sanitizeKeys(keys: string[]): string[] {
  return keys
    .map((k) => String(k ?? "").trim().toLowerCase())
    .filter((k) => VALID_BITEX_KEYS.has(k));
}

export function openCasioDrawer(opts?: { model?: CasioModel }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "open", model: opts?.model } }),
  );
}

export function toggleCasioDrawer(opts?: { model?: CasioModel }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "toggle", model: opts?.model } }),
  );
}

export function closeCasioDrawer(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "close" } }));
}

/**
 * Gửi danh sách phím cần phát sáng tuần tự tới máy tính Casio đang mở (bridge.js).
 * Tự động mở ngăn kéo nếu đang đóng và chờ bắt tay { bitex: "hello" } rồi gửi { bitex: "highlight" }.
 */
export function sendCasioHighlight(
  keys: string[],
  opts?: { model?: CasioModel; label?: string },
): void {
  if (typeof window === "undefined") return;
  const clean = sanitizeKeys(keys);
  window.dispatchEvent(
    new CustomEvent<CasioControlDetail>(CONTROL_EVENT, {
      detail: {
        action: "highlight",
        keys: clean,
        model: opts?.model,
        label: opts?.label,
      },
    }),
  );
}

/**
 * Tự động nhận diện chuỗi phím bấm Casio gợi ý từ lời giải / hướng dẫn AI Toán
 * để gắn nút "✨ Dẫn phím trên máy" phát sáng tuần tự trên fx-580VN X & fx-880BTG.
 */
export function extractCasioKeysFromText(rawText: string | null | undefined): string[] {
  const text = (rawText ?? "").trim();
  if (!text) return [];

  const tokenMap: Array<[RegExp, string]> = [
    [/^(?:menu|mode|home)$/i, "menu"],
    [/^shift$/i, "shift"],
    [/^(?:optn|option|tools)$/i, "optn"],
    [/^(?:ac|clear)$/i, "clear"],
    [/^(?:del|delete)$/i, "delete"],
    [/^(?:=|exe|equals)$/i, "equals"],
    [/^(?:s<=>d|s⇔d|sd|format)$/i, "toggle-exact"],
    [/^(?:ans)$/i, "ans"],
    [/^(?:x)$/i, "input-x"],
    [/^(?:√|sqrt|can)$/i, "sqrt"],
    [/^(?:x\^2|x²|square)$/i, "square"],
    [/^(?:x\^|power|\^)$/i, "power"],
    [/^(?:log_?a|log□|logn)$/i, "logn"],
    [/^(?:ln)$/i, "ln"],
    [/^(?:log|lg)$/i, "log"],
    [/^(?:sin\^-1|asin|arcsin)$/i, "asin"],
    [/^(?:cos\^-1|acos|arccos)$/i, "acos"],
    [/^(?:tan\^-1|atan|arctan)$/i, "atan"],
    [/^(?:sin)$/i, "sin"],
    [/^(?:cos)$/i, "cos"],
    [/^(?:tan)$/i, "tan"],
    [/^(?:abs|\|x\|)$/i, "abs"],
    [/^(?:pi|π)$/i, "pi"],
    [/^(?:e\^|exp)$/i, "exp"],
    [/^(?:phân số|fraction|a\/b)$/i, "fraction"],
    [/^\+$/, "add"],
    [/^-$/, "subtract"],
    [/^(?:\*|×|x_mul)$/i, "multiply"],
    [/^(?:\/|÷)$/i, "divide"],
    [/^[0-9]$/, "DIGIT"],
  ];

  const explicitSeqRe =
    /(?:MENU|MODE|SHIFT|OPTN)(?:\s*(?:→|->|=>|\+|,|\s)\s*(?:\[?[A-Za-z0-9√²^=<>/+-]+\]?)){1,8}/gi;
  const seqMatch = text.match(explicitSeqRe);
  if (seqMatch && seqMatch[0]) {
    const rawTokens = seqMatch[0]
      .replace(/[\[\]`()]/g, " ")
      .split(/\s*(?:→|->|=>|,|\+)\s*|\s+/)
      .filter(Boolean);
    const keys: string[] = [];
    for (const tok of rawTokens) {
      for (const [re, mapped] of tokenMap) {
        if (re.test(tok)) {
          keys.push(mapped === "DIGIT" ? tok : mapped);
          break;
        }
      }
    }
    const clean = sanitizeKeys(keys);
    if (clean.length >= 2) return clean.slice(0, 12);
  }

  const lower = text.toLocaleLowerCase("vi");
  const mentionsCalc =
    /casio|máy tính|bấm máy|table|fx-?580|fx-?880|mode\s*\d|menu\s*\d|shift\s*solve|calc\b/i.test(lower);
  if (!mentionsCalc) return [];

  if (/table|bảng giá trị|menu\s*8/i.test(lower)) return ["menu", "8"];
  if (/hệ phương trình|menu\s*9\s*1/i.test(lower)) return ["menu", "9", "1"];
  if (/phương trình bậc|phương trình|menu\s*9\s*2/i.test(lower)) return ["menu", "9", "2"];
  if (/bất phương trình|menu\s*a/i.test(lower)) return ["menu", "cursor-down", "equals"];
  if (/số phức|complex|menu\s*2/i.test(lower)) return ["menu", "2"];
  if (/ma trận|matrix|menu\s*4/i.test(lower)) return ["menu", "4"];
  if (/vectơ|vector|menu\s*5/i.test(lower)) return ["menu", "5"];
  if (/thống kê|statistics|menu\s*6/i.test(lower)) return ["menu", "6"];
  if (/logarit|\\log/i.test(lower)) return ["logn"];
  if (/\\ln\b/i.test(lower)) return ["ln"];
  if (/căn bậc|\\sqrt/i.test(lower)) return ["sqrt"];

  return [];
}

/** Kiểm tra quyền hiển thị Máy tính Casio ảo theo cấu hình Admin & chế độ duyệt Bộ Công Thương. */
export function useCasioEnabled(): boolean {
  const compliance = usePublicComplianceConfig();
  return Boolean(compliance.data?.casioVisible);
}

/** Nút mở / đóng Máy tính Casio ảo gắn ở thanh công cụ Đề thi, Hỏi liền, Lời giải. */
export function CasioOpenButton({
  compact = false,
  label,
  className = "",
}: {
  compact?: boolean;
  label?: string;
  className?: string;
}) {
  const enabled = useCasioEnabled();
  if (!enabled) return null;
  return (
    <button
      type="button"
      className={`casio-trigger-btn${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}
      title="Mở / ẩn Máy tính Casio ảo fx-580VN X & fx-880BTG (Phím tắt: Alt+C)"
      onClick={() => toggleCasioDrawer()}
    >
      <span aria-hidden="true">🧮</span>
      <span>{label ?? (compact ? "Máy tính" : "Máy tính (Alt+C)")}</span>
    </button>
  );
}

/** Nút "Dẫn phím trên máy" phát sáng tuần tự các phím trên Casio 580 / 880 qua bridge.js. */
export function CasioGuideButton({
  keys,
  label = "✨ Dẫn phím trên máy",
  guideTitle,
  className = "",
}: {
  keys: string[];
  label?: string;
  guideTitle?: string;
  className?: string;
}) {
  const enabled = useCasioEnabled();
  const clean = sanitizeKeys(keys);
  if (!enabled || clean.length === 0) return null;
  return (
    <button
      type="button"
      className={`casio-guide-trigger-btn${className ? ` ${className}` : ""}`}
      title="Mở máy tính Casio ảo và phát sáng lần lượt từng phím hướng dẫn"
      onClick={() => sendCasioHighlight(clean, { label: guideTitle })}
    >
      {label}
    </button>
  );
}

function readInitialModel(): CasioModel {
  try {
    const saved = window.localStorage.getItem(STORAGE_MODEL_KEY);
    if (saved === "580" || saved === "880") return saved;
  } catch {
    // ignore
  }
  return "580";
}

function readInitialViewMode(): CasioViewMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_VIEW_KEY);
    if (saved === "fit" || saved === "100" || saved === "115") return saved;
  } catch {
    // ignore
  }
  return "100";
}

type PointerAction =
  | {
      kind: "move-float";
      startX: number;
      startY: number;
      origX: number;
      origY: number;
    }
  | {
      kind: "resize-dock-width";
      startX: number;
      origWidth: number;
    }
  | {
      kind: "resize-sheet-height";
      startY: number;
      origHeightVh: number;
    }
  | {
      kind: "resize-float-bottom";
      startY: number;
      origHeight: number;
    }
  | {
      kind: "resize-float-corner";
      startX: number;
      startY: number;
      origWidth: number;
      origHeight: number;
    };

/**
 * Ngăn kéo Máy tính Casio ảo đôi (fx-580VN X & fx-880BTG) chạy trực tiếp cùng màn hình:
 * - Ngăn kéo cạnh phải Desktop (mặc định 390px, kéo mép trái đổi bề rộng) hoặc Bottom-sheet mobile (kéo thanh nắm đổi chiều cao).
 * - Khung nổi kéo thả tự do + kéo góc/mép dưới chỉnh kích thước.
 * - Khi kéo/giãn (isDragging / isResizing): đặt pointer-events: none lên iframe + phủ overlay trong suốt tới pointerup trên window.
 * - Chế độ Vừa khít (Fit) và Phóng rõ 100% / 115% (cuộn con lăn chuột hoặc kéo chuột nền máy xuống đáy phím).
 * - Đóng/Thu gọn chỉ ẩn bằng CSS (display: none), KHÔNG unmount iframe để giữ nguyên Ans, biến nhớ A–F, Table f(x).
 */
export function CasioDrawer() {
  const enabled = useCasioEnabled();
  const [drawerState, setDrawerState] = useState<"closed" | "open" | "minimized">("closed");
  const [model, setModel] = useState<CasioModel>(readInitialModel);
  const [viewMode, setViewMode] = useState<CasioViewMode>(readInitialViewMode);
  const [mountedModels, setMountedModels] = useState<{ "580": boolean; "880": boolean }>({
    "580": false,
    "880": false,
  });

  // Kích thước & vị trí linh hoạt
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true,
  );
  const [dockWidth, setDockWidth] = useState<number>(390);
  const [sheetHeightVh, setSheetHeightVh] = useState<number>(60);
  const [floating, setFloating] = useState<boolean>(false);
  const [floatPos, setFloatPos] = useState<{ x: number; y: number }>({ x: 24, y: 68 });
  const [floatSize, setFloatSize] = useState<{ w: number; h: number }>({ w: 396, h: 680 });

  // Cờ chống kẹt chuột trên iframe khi kéo di chuyển hoặc kéo giãn kích thước
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const pointerActionRef = useRef<PointerAction | null>(null);

  const [bridgeReady, setBridgeReady] = useState<{ "580": boolean; "880": boolean }>({
    "580": false,
    "880": false,
  });
  const [activeGuideLabel, setActiveGuideLabel] = useState<string>("");

  const iframeRefs = useRef<{ "580": HTMLIFrameElement | null; "880": HTMLIFrameElement | null }>({
    "580": null,
    "880": null,
  });
  const pendingHighlightRef = useRef<{ model: CasioModel; keys: string[]; label?: string } | null>(null);

  const ensureModelMounted = useCallback((m: CasioModel) => {
    setMountedModels((prev) => (prev[m] ? prev : { ...prev, [m]: true }));
  }, []);

  const postViewModeToModel = useCallback((targetModel: CasioModel, nextMode: CasioViewMode) => {
    const win = iframeRefs.current[targetModel]?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ bitex: "ht-view", mode: nextMode }, window.location.origin);
    } catch {
      // iframe chưa tải xong
    }
  }, []);

  const selectModel = useCallback(
    (next: CasioModel) => {
      setModel(next);
      ensureModelMounted(next);
      try {
        window.localStorage.setItem(STORAGE_MODEL_KEY, next);
      } catch {
        // ignore
      }
      window.setTimeout(() => postViewModeToModel(next, viewMode), 120);
    },
    [ensureModelMounted, postViewModeToModel, viewMode],
  );

  const selectViewMode = (next: CasioViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem(STORAGE_VIEW_KEY, next);
    } catch {
      // ignore
    }
    postViewModeToModel("580", next);
    postViewModeToModel("880", next);
  };

  // Gửi bắt tay { bitex: "hello" } tới iframe để xác nhận bridge.js sẵn sàng
  const sendHello = useCallback((targetModel: CasioModel) => {
    const win = iframeRefs.current[targetModel]?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ bitex: "hello", id: Date.now() }, window.location.origin);
    } catch {
      // iframe chưa sẵn sàng
    }
  }, []);

  const postHighlightToModel = useCallback(
    (targetModel: CasioModel, keys: string[], label?: string) => {
      const win = iframeRefs.current[targetModel]?.contentWindow;
      if (!win) return;
      try {
        win.postMessage({ bitex: "highlight", id: Date.now(), keys }, window.location.origin);
        setActiveGuideLabel(keys.length > 0 ? label || `Đang dẫn ${keys.length} phím` : "");
      } catch {
        // ignore
      }
    },
    [],
  );

  // Theo dõi kích thước màn hình Desktop (>= 1024px) vs Mobile (< 1024px)
  useEffect(() => {
    const onResize = () => {
      const desk = window.innerWidth >= 1024;
      setIsDesktop(desk);
      if (!desk) setFloating(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Cập nhật lề phải chia đôi màn hình khi ghim ngăn kéo cạnh phải trên Desktop
  useEffect(() => {
    const docked = enabled && drawerState === "open" && isDesktop && !floating;
    document.body.classList.toggle("ht-casio-docked", docked);
    if (docked) {
      document.documentElement.style.setProperty("--casio-drawer-width", `${dockWidth}px`);
    } else {
      document.documentElement.style.removeProperty("--casio-drawer-width");
    }
    return () => {
      document.body.classList.remove("ht-casio-docked");
      document.documentElement.style.removeProperty("--casio-drawer-width");
    };
  }, [enabled, drawerState, isDesktop, floating, dockWidth]);

  // Đồng bộ chế độ Fit khi đổi kích thước khung
  useEffect(() => {
    if (drawerState === "open" && viewMode === "fit") {
      const t = window.setTimeout(() => postViewModeToModel(model, "fit"), 60);
      return () => window.clearTimeout(t);
    }
  }, [drawerState, viewMode, model, dockWidth, sheetHeightVh, floatSize, floating, postViewModeToModel]);

  // Xử lý kéo di chuyển & kéo giãn kích thước mượt trên window (KHÔNG bao giờ kẹt vào iframe)
  useEffect(() => {
    if (!isDragging && !isResizing) return;

    const onMove = (e: PointerEvent) => {
      const act = pointerActionRef.current;
      if (!act) return;
      if (act.kind === "move-float") {
        const dx = e.clientX - act.startX;
        const dy = e.clientY - act.startY;
        const maxX = Math.max(8, window.innerWidth - Math.min(floatSize.w, 340));
        const maxY = Math.max(8, window.innerHeight - 120);
        setFloatPos({
          x: Math.max(8, Math.min(maxX, act.origX + dx)),
          y: Math.max(8, Math.min(maxY, act.origY + dy)),
        });
      } else if (act.kind === "resize-dock-width") {
        const dx = act.startX - e.clientX;
        const nextW = Math.max(300, Math.min(Math.min(560, window.innerWidth - 360), act.origWidth + dx));
        setDockWidth(Math.round(nextW));
      } else if (act.kind === "resize-sheet-height") {
        const dy = act.startY - e.clientY;
        const deltaVh = (dy / Math.max(320, window.innerHeight)) * 100;
        const nextVh = Math.max(32, Math.min(88, act.origHeightVh + deltaVh));
        setSheetHeightVh(Math.round(nextVh));
      } else if (act.kind === "resize-float-bottom") {
        const dy = e.clientY - act.startY;
        const maxH = Math.max(420, window.innerHeight - floatPos.y - 12);
        const nextH = Math.max(360, Math.min(maxH, act.origHeight + dy));
        setFloatSize((prev) => ({ ...prev, h: Math.round(nextH) }));
      } else if (act.kind === "resize-float-corner") {
        const dx = e.clientX - act.startX;
        const dy = e.clientY - act.startY;
        const maxW = Math.max(320, window.innerWidth - floatPos.x - 12);
        const maxH = Math.max(360, window.innerHeight - floatPos.y - 12);
        setFloatSize({
          w: Math.round(Math.max(320, Math.min(Math.min(580, maxW), act.origWidth + dx))),
          h: Math.round(Math.max(360, Math.min(maxH, act.origHeight + dy))),
        });
      }
    };

    const stopAll = () => {
      pointerActionRef.current = null;
      setIsDragging(false);
      setIsResizing(false);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stopAll);
    window.addEventListener("pointercancel", stopAll);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stopAll);
      window.removeEventListener("pointercancel", stopAll);
    };
  }, [isDragging, isResizing, floatSize.w, floatPos.x, floatPos.y]);

  // Lắng nghe phản hồi từ bridge.js trong iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || typeof msg !== "object" || typeof msg.bitex !== "string") return;

      let sourceModel: CasioModel | null = null;
      if (event.source === iframeRefs.current["580"]?.contentWindow) sourceModel = "580";
      else if (event.source === iframeRefs.current["880"]?.contentWindow) sourceModel = "880";
      if (!sourceModel) return;

      if (msg.bitex === "hello" && msg.ok) {
        setBridgeReady((prev) => (prev[sourceModel!] ? prev : { ...prev, [sourceModel!]: true }));
        const pending = pendingHighlightRef.current;
        if (pending && pending.model === sourceModel) {
          pendingHighlightRef.current = null;
          postHighlightToModel(sourceModel, pending.keys, pending.label);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [postHighlightToModel]);

  // Lắng nghe lệnh toàn cục & phím tắt Alt+C
  useEffect(() => {
    if (!enabled) return;

    const onControl = (ev: Event) => {
      const detail = (ev as CustomEvent<CasioControlDetail>).detail;
      if (!detail) return;
      if (detail.action === "close") {
        setDrawerState("closed");
        return;
      }
      if (detail.action === "open") {
        const target = detail.model ?? model;
        if (detail.model) selectModel(detail.model);
        else ensureModelMounted(target);
        setDrawerState("open");
        return;
      }
      if (detail.action === "toggle") {
        const target = detail.model ?? model;
        if (detail.model) selectModel(detail.model);
        else ensureModelMounted(target);
        setDrawerState((cur) => (cur === "open" ? "closed" : "open"));
        return;
      }
      if (detail.action === "highlight") {
        const target = detail.model ?? model;
        if (detail.model) selectModel(detail.model);
        else ensureModelMounted(target);
        setDrawerState("open");

        if (bridgeReady[target]) {
          postHighlightToModel(target, detail.keys, detail.label);
        } else {
          pendingHighlightRef.current = { model: target, keys: detail.keys, label: detail.label };
          sendHello(target);
          window.setTimeout(() => sendHello(target), 600);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        setDrawerState((cur) => {
          if (cur === "open") return "closed";
          ensureModelMounted(model);
          return "open";
        });
      }
    };

    window.addEventListener(CONTROL_EVENT, onControl);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(CONTROL_EVENT, onControl);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [enabled, model, bridgeReady, ensureModelMounted, selectModel, postHighlightToModel, sendHello]);

  const startFloatMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDesktop || !floating) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    pointerActionRef.current = {
      kind: "move-float",
      startX: e.clientX,
      startY: e.clientY,
      origX: floatPos.x,
      origY: floatPos.y,
    };
    setIsDragging(true);
  };

  const startDockWidthResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDesktop || floating) return;
    e.preventDefault();
    pointerActionRef.current = {
      kind: "resize-dock-width",
      startX: e.clientX,
      origWidth: dockWidth,
    };
    setIsResizing(true);
  };

  const startSheetHeightResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDesktop) return;
    e.preventDefault();
    pointerActionRef.current = {
      kind: "resize-sheet-height",
      startY: e.clientY,
      origHeightVh: sheetHeightVh,
    };
    setIsResizing(true);
  };

  const startFloatBottomResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDesktop || !floating) return;
    e.preventDefault();
    pointerActionRef.current = {
      kind: "resize-float-bottom",
      startY: e.clientY,
      origHeight: floatSize.h,
    };
    setIsResizing(true);
  };

  const startFloatCornerResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDesktop || !floating) return;
    e.preventDefault();
    pointerActionRef.current = {
      kind: "resize-float-corner",
      startX: e.clientX,
      startY: e.clientY,
      origWidth: floatSize.w,
      origHeight: floatSize.h,
    };
    setIsResizing(true);
  };

  if (!enabled) return null;

  const hasMountedAny = mountedModels["580"] || mountedModels["880"];
  const isOpen = drawerState === "open";
  const isMinimized = drawerState === "minimized";
  const isInteracting = isDragging || isResizing;

  const dynamicStyle = isDesktop
    ? floating
      ? {
          left: `${floatPos.x}px`,
          top: `${floatPos.y}px`,
          width: `${floatSize.w}px`,
          height: `${floatSize.h}px`,
          right: "auto",
          bottom: "auto",
        }
      : {
          width: `${dockWidth}px`,
        }
    : {
        height: `${sheetHeightVh}vh`,
        maxHeight: `${sheetHeightVh}dvh`,
      };

  return (
    <>
      {/* Lớp phủ trong suốt toàn màn hình khi đang kéo / giãn khung để iframe KHÔNG BAO GIỜ nuốt mất chuột */}
      {isInteracting ? (
        <div
          className="casio-drag-shield"
          style={{
            cursor: isDragging
              ? "grabbing"
              : pointerActionRef.current?.kind === "resize-dock-width"
                ? "ew-resize"
                : pointerActionRef.current?.kind === "resize-float-corner"
                  ? "nwse-resize"
                  : "ns-resize",
          }}
        />
      ) : null}

      {/* Nút nổi nhỏ khi bấm "Thu gọn" — bấm mở lại giữ nguyên 100% Ans/A–F/Table */}
      {isMinimized ? (
        <button
          type="button"
          className="casio-minimized-pill"
          title="Mở lại Máy tính Casio đang dùng (Alt+C)"
          onClick={() => setDrawerState("open")}
        >
          <span aria-hidden="true">🧮</span>
          <span>Casio {model === "580" ? "fx-580VN X" : "fx-880BTG"}</span>
        </button>
      ) : null}

      {/* Ngăn kéo máy tính: chỉ ẩn bằng CSS (display: none) khi đóng/thu gọn, KHÔNG unmount iframe */}
      {hasMountedAny ? (
        <aside
          className={`casio-drawer${isOpen ? " is-open" : " is-hidden"}${
            isDesktop && floating ? " is-floating" : ""
          }${isInteracting ? " is-interacting" : ""}`}
          style={dynamicStyle}
          aria-label="Máy tính Casio ảo"
          aria-hidden={!isOpen}
        >
          {/* Mép kéo đổi bề rộng trên Desktop (chế độ ghim cạnh phải) */}
          {isDesktop && !floating ? (
            <div
              className="casio-resize-left"
              title="Kéo mép để thay đổi bề rộng khung máy tính"
              onPointerDown={startDockWidthResize}
            />
          ) : null}

          {/* Thanh nắm kéo chiều cao trên màn hình nhỏ / Mobile */}
          {!isDesktop ? (
            <div
              className="casio-sheet-handle"
              title="Kéo lên / xuống để chỉnh chiều cao khung máy tính"
              onPointerDown={startSheetHeightResize}
            >
              <span className="casio-sheet-handle-pill" />
            </div>
          ) : null}

          <div
            className={`casio-drawer-head${isDesktop && floating ? " is-draggable" : ""}`}
            onPointerDown={startFloatMove}
          >
            <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy tính Casio">
              <button
                type="button"
                role="tab"
                aria-selected={model === "580"}
                className={model === "580" ? "active" : ""}
                onClick={() => selectModel("580")}
              >
                fx-580VN X
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={model === "880"}
                className={model === "880" ? "active" : ""}
                onClick={() => selectModel("880")}
              >
                fx-880BTG
              </button>
            </div>

            <div className="casio-head-controls">
              <div className="casio-scale-group" role="group" aria-label="Chế độ vừa khít hoặc phóng rõ">
                {(
                  [
                    { id: "fit" as const, label: "Fit", title: "Vừa khít toàn thân máy không cần cuộn" },
                    { id: "100" as const, label: "100%", title: "Phóng rõ 100% — lăn chuột hoặc kéo cuộn xuống đáy phím" },
                    { id: "115" as const, label: "115%", title: "Phóng lớn 115% — lăn chuột hoặc kéo cuộn xuống đáy phím" },
                  ]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={viewMode === item.id ? "active" : ""}
                    title={item.title}
                    onClick={() => selectViewMode(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {isDesktop ? (
                <button
                  type="button"
                  className={`casio-icon-btn${floating ? " active" : ""}`}
                  title={floating ? "Ghim lại cạnh phải" : "Chuyển sang Khung nổi kéo thả tự do"}
                  onClick={() => {
                    if (!floating) {
                      setFloatPos({
                        x: Math.max(16, window.innerWidth - floatSize.w - 20),
                        y: 64,
                      });
                    }
                    setFloating((v) => !v);
                  }}
                >
                  {floating ? "◫" : "⧉"}
                </button>
              ) : null}
              <button
                type="button"
                className="casio-icon-btn"
                title="Thu gọn (giữ nguyên biến nhớ & phép tính)"
                onClick={() => setDrawerState("minimized")}
              >
                —
              </button>
              <button
                type="button"
                className="casio-icon-btn"
                title="Đóng ngăn kéo (Alt+C mở lại vẫn giữ nguyên phép tính)"
                onClick={() => setDrawerState("closed")}
              >
                ✕
              </button>
            </div>
          </div>

          {activeGuideLabel ? (
            <div className="casio-guide-bar" role="status">
              <span>✨ {activeGuideLabel} — bấm phím đang phát sáng trên máy</span>
              <button
                type="button"
                className="text-button"
                onClick={() => postHighlightToModel(model, [])}
              >
                Tắt dẫn phím
              </button>
            </div>
          ) : null}

          <div className="casio-stage-viewport">
            {(["580", "880"] as const).map((m) =>
              mountedModels[m] ? (
                <div
                  key={m}
                  className={`casio-iframe-layer${model === m ? " is-active" : " is-inactive"}`}
                >
                  <iframe
                    ref={(el) => {
                      iframeRefs.current[m] = el;
                    }}
                    src={`/casio-proxy/${m}/`}
                    title={m === "580" ? "Máy tính ảo Casio fx-580VN X" : "Máy tính ảo Casio fx-880BTG"}
                    className="casio-iframe"
                    scrolling="yes"
                    style={isInteracting ? { pointerEvents: "none" } : undefined}
                    allow="clipboard-write"
                    onLoad={() => {
                      sendHello(m);
                      postViewModeToModel(m, viewMode);
                      window.setTimeout(() => {
                        sendHello(m);
                        postViewModeToModel(m, viewMode);
                      }, 450);
                    }}
                  />
                </div>
              ) : null,
            )}
            {/* Lớp phủ trong suốt ngay trên mặt máy khi đang kéo/giãn */}
            {isInteracting ? <div className="casio-iframe-shield" /> : null}
          </div>

          {/* Mép dưới & góc dưới-phải để kéo giãn chiều cao / kích thước khi ở chế độ Khung nổi */}
          {isDesktop && floating ? (
            <>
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
            </>
          ) : null}
        </aside>
      ) : null}
    </>
  );
}
