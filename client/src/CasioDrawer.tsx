import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { usePublicComplianceConfig } from "./LegalFooter";

export type CasioModel = "580" | "880";
export type CasioScale = 85 | 100 | 115;

const STORAGE_MODEL_KEY = "ht-casio-model";
const STORAGE_SCALE_KEY = "ht-casio-scale";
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
  window.dispatchEvent(new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "open", model: opts?.model } }));
}

export function toggleCasioDrawer(opts?: { model?: CasioModel }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CasioControlDetail>(CONTROL_EVENT, { detail: { action: "toggle", model: opts?.model } }));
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

  // 1) Ưu tiên nhận diện chuỗi bấm rõ ràng kiểu: MENU 9 2 2, MENU 8, SHIFT + log, [MENU] -> [8] ...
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

  // Tìm mẫu chuỗi phím cách nhau bởi →, ->, =>, +, hoặc bọc [...] / `...`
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

  // 2) Nhận diện theo ngữ cảnh bấm máy quen thuộc trong bài Toán THPT (chỉ khi bài có nhắc bấm máy/Casio/Table/Mode/Equation)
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

function readInitialScale(): CasioScale {
  try {
    const saved = Number(window.localStorage.getItem(STORAGE_SCALE_KEY));
    if (saved === 85 || saved === 100 || saved === 115) return saved;
  } catch {
    // ignore
  }
  return 100;
}

/**
 * Ngăn kéo Máy tính Casio ảo đôi (fx-580VN X & fx-880BTG) chạy trực tiếp cùng màn hình.
 * - Desktop (>= 1024px): Ngăn kéo chia đôi bên phải rộng 390px + thu phóng 85%/100%/115% + chế độ khung nổi kéo thả.
 * - Mobile (< 1024px): Bottom-sheet 60vh chừa 40vh phía trên để cuộn đọc đề.
 * - Giữ nguyên iframe mounted khi Thu gọn/Đóng/Chuyển máy để bảo toàn Ans, A–F, Table f(x).
 */
export function CasioDrawer() {
  const enabled = useCasioEnabled();
  const [drawerState, setDrawerState] = useState<"closed" | "open" | "minimized">("closed");
  const [model, setModel] = useState<CasioModel>(readInitialModel);
  const [scale, setScale] = useState<CasioScale>(readInitialScale);
  const [mountedModels, setMountedModels] = useState<{ "580": boolean; "880": boolean }>({
    "580": false,
    "880": false,
  });
  const [floating, setFloating] = useState<boolean>(false);
  const [floatPos, setFloatPos] = useState<{ x: number; y: number }>({ x: 24, y: 72 });
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true,
  );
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
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const ensureModelMounted = useCallback((m: CasioModel) => {
    setMountedModels((prev) => (prev[m] ? prev : { ...prev, [m]: true }));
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
    },
    [ensureModelMounted],
  );

  const selectScale = (next: CasioScale) => {
    setScale(next);
    try {
      window.localStorage.setItem(STORAGE_SCALE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  // Gửi bắt tay { bitex: "hello" } tới iframe để xác nhận bridge.js sẵn sàng
  const sendHello = useCallback((targetModel: CasioModel) => {
    const win = iframeRefs.current[targetModel]?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        { bitex: "hello", id: Date.now() },
        window.location.origin,
      );
    } catch {
      // iframe chưa sẵn sàng
    }
  }, []);

  // Gửi lệnh tô sáng phím tuần tự qua bridge.js
  const postHighlightToModel = useCallback(
    (targetModel: CasioModel, keys: string[], label?: string) => {
      const win = iframeRefs.current[targetModel]?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(
          { bitex: "highlight", id: Date.now(), keys },
          window.location.origin,
        );
        setActiveGuideLabel(keys.length > 0 ? label || `Đang dẫn ${keys.length} phím` : "");
      } catch {
        // ignore
      }
    },
    [],
  );

  // Theo dõi kích thước màn hình để phân biệt Desktop (>= 1024px) và Mobile (< 1024px)
  useEffect(() => {
    const onResize = () => {
      const desk = window.innerWidth >= 1024;
      setIsDesktop(desk);
      if (!desk) setFloating(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Khi mở ngăn kéo ở chế độ ghim bên phải trên Desktop: chừa lề phải 390px để chia đôi màn hình không che đề
  useEffect(() => {
    const docked = enabled && drawerState === "open" && isDesktop && !floating;
    document.body.classList.toggle("ht-casio-docked", docked);
    return () => {
      document.body.classList.remove("ht-casio-docked");
    };
  }, [enabled, drawerState, isDesktop, floating]);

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

  // Lắng nghe lệnh toàn cục (mở/đóng/dẫn phím) & phím tắt Alt+C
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
        setDrawerState((cur) => {
          if (cur === "open") return "closed";
          ensureModelMounted(target);
          return "open";
        });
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

  // Kéo thả khung nổi trên Desktop
  const onDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDesktop || !floating) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: floatPos.x,
      origY: floatPos.y,
    };
  };

  const onDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextX = Math.max(8, Math.min(window.innerWidth - 360, dragRef.current.origX + dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - 160, dragRef.current.origY + dy));
    setFloatPos({ x: nextX, y: nextY });
  };

  const onDragEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = null;
  };

  if (!enabled) return null;

  const hasMountedAny = mountedModels["580"] || mountedModels["880"];
  const isOpen = drawerState === "open";
  const isMinimized = drawerState === "minimized";

  const scaleFactor = scale / 100;
  const floatingStyle =
    isDesktop && floating
      ? {
          left: `${floatPos.x}px`,
          top: `${floatPos.y}px`,
          right: "auto",
          bottom: "auto",
        }
      : undefined;

  return (
    <>
      {/* Nút nổi nhỏ khi học sinh bấm "Thu gọn" — bấm mở lại giữ nguyên 100% Ans/A–F/Table */}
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

      {/* Ngăn kéo máy tính: luôn giữ DOM iframe sau khi mở lần đầu, chỉ ẩn bằng CSS khi Thu gọn/Đóng */}
      {hasMountedAny ? (
        <aside
          className={`casio-drawer${isOpen ? " is-open" : " is-hidden"}${
            isDesktop && floating ? " is-floating" : ""
          }`}
          style={floatingStyle}
          aria-label="Máy tính Casio ảo"
          aria-hidden={!isOpen}
        >
          <div
            className={`casio-drawer-head${isDesktop && floating ? " is-draggable" : ""}`}
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            onPointerCancel={onDragEnd}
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
              {isDesktop ? (
                <>
                  <div className="casio-scale-group" role="group" aria-label="Thu phóng mặt máy">
                    {([85, 100, 115] as const).map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={scale === pct ? "active" : ""}
                        title={`Thu phóng ${pct}%`}
                        onClick={() => selectScale(pct)}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`casio-icon-btn${floating ? " active" : ""}`}
                    title={floating ? "Ghim lại cạnh phải" : "Chuyển sang khung nổi kéo thả tự do"}
                    onClick={() => {
                      if (!floating) {
                        setFloatPos({
                          x: Math.max(16, window.innerWidth - 410),
                          y: 68,
                        });
                      }
                      setFloating((v) => !v);
                    }}
                  >
                    {floating ? "◫" : "⧉"}
                  </button>
                </>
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
            <div
              className="casio-scale-canvas"
              style={
                isDesktop && scale !== 100
                  ? {
                      transform: `scale(${scaleFactor})`,
                      transformOrigin: "top center",
                      width: `${Math.round(100 / scaleFactor)}%`,
                      height: `${Math.round(100 / scaleFactor)}%`,
                    }
                  : undefined
              }
            >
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
                      allow="clipboard-write"
                      onLoad={() => {
                        sendHello(m);
                        window.setTimeout(() => sendHello(m), 500);
                      }}
                    />
                  </div>
                ) : null,
              )}
            </div>
          </div>
        </aside>
      ) : null}
    </>
  );
}
