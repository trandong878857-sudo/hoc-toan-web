import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { openCasioDrawer, sendCasioHighlight, useCasioEnabled, type CasioModel } from "./CasioDrawer";
import { MathText } from "./MathText";
import { ShareFrameButton } from "./ShareFrameButton";
import { openStudentPlusModal } from "./StudentPlusModal";
import { toast } from "./Toast";

export type CasioSkillItem = ApiResponse<typeof api, "listCasioSkills">["skills"][number];
export type CasioAccessTier = "storefront" | "free_member" | "plus";
type KnttScanResponse = ApiResponse<typeof api, "scanKnttCasioCandidates">;
type KnttScanItem = KnttScanResponse["items"][number];
type AiCasioDraft = ApiResponse<typeof api, "generateCasioSkillDraftWithAi">["draft"];

export interface CasioSkillPrefillQuestion {
  id: number;
  grade: string;
  lesson: string;
  promptTex: string;
  answerTex: string;
  explanationTex?: string;
  autoAiDraft?: boolean;
}

function readStoredStudentCreds(): { sessionToken?: string; accessCode?: string } {
  if (typeof window === "undefined") return {};
  try {
    const st = (window.localStorage.getItem("ht-student-session") ?? "").trim();
    const ac = (window.localStorage.getItem("ht-student-code") ?? "").trim();
    return {
      sessionToken: st || undefined,
      accessCode: ac || undefined,
    };
  } catch {
    return {};
  }
}

export function useCasioSkillsCatalog(opts?: {
  storefrontOnly?: boolean;
  grade?: number;
  sessionToken?: string;
  accessCode?: string;
  teacherToken?: string;
  enabled?: boolean;
}) {
  const storefrontOnly = Boolean(opts?.storefrontOnly);
  const teacherToken = opts?.teacherToken;
  const stored = !teacherToken && opts?.sessionToken === undefined && opts?.accessCode === undefined
    ? readStoredStudentCreds()
    : {};
  const sessionToken = opts?.sessionToken || stored.sessionToken;
  const accessCode = opts?.accessCode || stored.accessCode;
  const grade = opts?.grade;
  return useQuery({
    queryKey: [
      "casio-skills",
      storefrontOnly ? "storefront" : "all",
      grade ?? "all-grades",
      teacherToken ? "teacher" : sessionToken ? `st:${sessionToken.slice(0, 8)}` : accessCode ? `ac:${accessCode.slice(0, 6)}` : "public",
    ],
    queryFn: () =>
      api.listCasioSkills({
        storefrontOnly: storefrontOnly || undefined,
        grade: grade || undefined,
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        teacherToken: teacherToken || undefined,
      }),
    staleTime: 60_000,
    enabled: opts?.enabled ?? true,
  });
}

/**
 * Dữ liệu V2 theo đời máy: calculatorsJson chứa
 * { fx580vnx: {...}, fx880btg: {...}, vinacal680ex_plus: null }.
 * Tab 580 -> fx580vnx, tab 880 -> fx880btg; Vinacal mới có khe
 * (vinacal680ex_plus) chờ dữ liệu, chưa có máy ảo nên tab bị khóa.
 */
export type CasioCalculatorId = "fx580vnx" | "fx880btg" | "vinacal680ex_plus";

export interface CasioCalculatorEntry {
  calculatorId: CasioCalculatorId;
  displayName: string;
  keys: string[];
  stepsTex: string;
  videoUrl: string | null;
}

export type CasioCalculators = Record<CasioCalculatorId, CasioCalculatorEntry | null>;

export const CASIO_MODEL_TO_CALCULATOR_ID: Record<
  CasioModel,
  Exclude<CasioCalculatorId, "vinacal680ex_plus">
> = {
  "580": "fx580vnx",
  "880": "fx880btg",
};

const CASIO_CALCULATOR_IDS: CasioCalculatorId[] = ["fx580vnx", "fx880btg", "vinacal680ex_plus"];

const CASIO_CALCULATOR_DISPLAY_NAMES: Record<CasioCalculatorId, string> = {
  fx580vnx: "Casio fx-580VN X",
  fx880btg: "Casio fx-880BTG",
  vinacal680ex_plus: "Vinacal 680EX Plus",
};

export function parseCasioCalculators(calculatorsJson?: string | null): CasioCalculators {
  const calculators: CasioCalculators = {
    fx580vnx: null,
    fx880btg: null,
    vinacal680ex_plus: null,
  };
  if (!calculatorsJson) return calculators;
  try {
    const parsed: unknown = JSON.parse(calculatorsJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return calculators;
    const record = parsed as Record<string, unknown>;
    for (const calculatorId of CASIO_CALCULATOR_IDS) {
      const raw = record[calculatorId];
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const entry = raw as Record<string, unknown>;
      calculators[calculatorId] = {
        calculatorId,
        displayName:
          typeof entry.displayName === "string" && entry.displayName.trim()
            ? entry.displayName.trim()
            : CASIO_CALCULATOR_DISPLAY_NAMES[calculatorId],
        keys: Array.isArray(entry.keys)
          ? entry.keys.filter((k): k is string => typeof k === "string" && k.trim().length > 0).map((k) => k.trim())
          : [],
        stepsTex: typeof entry.stepsTex === "string" ? entry.stepsTex : "",
        videoUrl:
          typeof entry.videoUrl === "string" && entry.videoUrl.trim() ? entry.videoUrl.trim() : null,
      };
    }
  } catch {
    // calculatorsJson hỏng -> coi như chưa có dữ liệu V2, dùng cột cũ bên dưới.
  }
  return calculators;
}

/**
 * Parse calculatorsJson rồi lấp chỗ trống bằng cột cũ (steps580Tex/keys580/
 * videoUrl cho 580, steps880Tex/keys880 cho 880) để bài cũ chưa có V2 vẫn
 * hiện đúng theo đời; video đơn cũ chỉ thuộc 580, không gán sang 880.
 */
export function buildCasioCalculators(
  skill: Pick<
    CasioSkillItem,
    "calculatorsJson" | "steps580Tex" | "steps880Tex" | "keys580" | "keys880" | "videoUrl"
  >,
): CasioCalculators {
  const calculators = parseCasioCalculators(skill.calculatorsJson);
  const fill = (
    calculatorId: Exclude<CasioCalculatorId, "vinacal680ex_plus">,
    fallback: { keys: string[]; stepsTex: string; videoUrl: string | null },
  ): CasioCalculatorEntry => {
    const entry = calculators[calculatorId];
    return {
      calculatorId,
      displayName: entry?.displayName ?? CASIO_CALCULATOR_DISPLAY_NAMES[calculatorId],
      keys: entry && entry.keys.length > 0 ? entry.keys : fallback.keys,
      stepsTex: entry?.stepsTex || fallback.stepsTex,
      videoUrl: entry?.videoUrl ?? fallback.videoUrl,
    };
  };
  calculators.fx580vnx = fill("fx580vnx", {
    keys: skill.keys580,
    stepsTex: skill.steps580Tex,
    videoUrl: skill.videoUrl,
  });
  calculators.fx880btg = fill("fx880btg", {
    keys: skill.keys880,
    stepsTex: skill.steps880Tex,
    videoUrl: null,
  });
  return calculators;
}

export function resolveActiveCalculator(calculators: CasioCalculators, model: CasioModel) {
  const activeModel = CASIO_MODEL_TO_CALCULATOR_ID[model];
  return { calculators, activeModel, calculator: calculators[activeModel] };
}

const CASIO_KEY_LABELS: Record<string, string> = {
  menu: "MENU",
  home: "HOME",
  shift: "SHIFT",
  alpha: "ALPHA",
  calc: "CALC",
  sto: "STO",
  optn: "OPTN",
  tools: "TOOLS",
  variable: "VARIABLE",
  catalog: "CATALOG",
  settings: "SETTINGS",
  "input-x": "x",
  x: "x",
  equals: "=",
  exe: "EXE",
  ok: "OK",
  clear: "AC",
  ac: "AC",
  delete: "DEL",
  add: "+",
  subtract: "\u2212",
  multiply: "\u00d7",
  divide: "\u00f7",
  fraction: "a/b",
  sqrt: "\u221a",
  square: "x\u00b2",
  power: "x^",
  reciprocal: "x\u207b\u00b9",
  "toggle-exact": "S\u21d4D",
  format: "FORMAT",
  "cursor-up": "\u25b2",
  "cursor-down": "\u25bc",
  "cursor-left": "\u25c0",
  "cursor-right": "\u25b6",
  up: "\u25b2",
  down: "\u25bc",
  left: "\u25c0",
  right: "\u25b6",
  ans: "Ans",
  sin: "sin",
  cos: "cos",
  tan: "tan",
  asin: "sin\u207b\u00b9",
  acos: "cos\u207b\u00b9",
  atan: "tan\u207b\u00b9",
  ln: "ln",
  log: "log",
  logn: "log\u25a1",
  pi: "\u03c0",
  exp: "e^",
  dot: ".",
  comma: ",",
  "open-paren": "(",
  open: "(",
  "close-paren": ")",
  close: ")",
  negative: "(\u2212)",
  times10: "\u00d710^",
  "times-ten": "\u00d710^",
  percent: "%",
  approx: "\u2248",
  abs: "|x|",
  dms: "\u00b0\u2032\u2033",
  integral: "\u222b",
  on: "ON",
};

/**
 * Tách chuỗi hướng dẫn bấm máy (`stepsTex`) theo mũi tên `\to` / `→` / `->` thành
 * từng dòng gồm các chip thao tác ngắn gọn để xuống dòng tự nhiên (`flex-wrap: wrap`)
 * trong thẻ 3 cột, không bị KaTeX gom thành 1 khối inline dài đâm tràn viền thẻ.
 */
export function splitCasioStepsIntoLines(stepsTex: string): string[][] {
  const raw = String(stepsTex ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return [];

  // Nếu một đoạn $...$ chứa chuỗi phím nối bằng \to / \rightarrow / → (không phải \lim)
  // thì tháo vỏ $...$ bên ngoài để mỗi phím tách thành 1 chip riêng, tránh tràn ngang.
  const unwrapped = raw.replace(/\$([^$]+)\$/g, (whole, inner: string) => {
    const hasArrow = /\\(?:long)?rightarrow\b|\\to\b|→|->/.test(inner);
    if (!hasArrow) return whole;
    if (/\\lim\b/.test(inner)) return whole;
    const arrowCount = (inner.match(/\\(?:long)?rightarrow\b|\\to\b|→|->/g) ?? []).length;
    const looksLikeKeyChain =
      arrowCount >= 2 ||
      /^\s*(?:\\text\{)?\s*(?:MENU|HOME|SHIFT|OPTN|TOOLS|ALPHA|CALC|AC|EXE|STAT|EQN|TABLE|VECTOR|Vct|Bước)\b/i.test(inner);
    if (!looksLikeKeyChain) return whole;
    return inner
      .replace(/\\text\{([^{}]*)\}/g, "$1")
      .replace(/\\(?:long)?rightarrow\b|\\to\b|-->|->/g, " → ");
  });

  // Tách dòng tại \n hoặc mốc "Bước 2:" sau dấu chấm/chấm phẩy.
  const lineSplit = unwrapped
    .replace(/([.;])\s+(?=Bước\s*\d+)/gi, "$1\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const splitLineOnArrows = (line: string): string[] => {
    const tokens: string[] = [];
    let buf = "";
    let inMath = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (ch === "$" && (i === 0 || line[i - 1] !== "\\")) {
        inMath = !inMath;
        buf += ch;
        continue;
      }
      if (!inMath) {
        const rest = line.slice(i);
        const arrowMatch = /^(?:\\longrightarrow\b|\\rightarrow\b|\\to\b|→|-->|->)/.exec(rest);
        if (arrowMatch) {
          if (buf.trim()) tokens.push(buf.trim());
          buf = "";
          i += arrowMatch[0].length - 1;
          continue;
        }
      }
      buf += ch;
    }
    if (buf.trim()) tokens.push(buf.trim());
    return tokens
      .map((tok) =>
        tok
          .replace(/^`+|`+$/g, "")
          .replace(/`([^`\n]+)`/g, "$1")
          .replace(/^[,;·]+\s*/, "")
          .trim(),
      )
      .filter(Boolean);
  };

  return lineSplit.map(splitLineOnArrows).filter((line) => line.length > 0);
}

function tokenNeedsMathText(token: string): boolean {
  return /\$|\\[A-Za-z]+|[_^]/.test(token);
}

export type CasioTwinVideoItem = ApiResponse<typeof api, "listSolutionVideos">["casioVideos"][number];

/**
 * Thẻ Video bấm máy Casio song ánh (fx-580VN X & fx-880BTG) dùng chung cho
 * Kho video của Giáo viên và Học sinh: chuyển tab mượt giữa 2 đời máy ngay trên thẻ,
 * kèm dải bước chip xuống dòng gọn đẹp, đề bài liên quan và nút thử bấm trên máy ảo.
 */
export function CasioTwinVideoCard({ item }: { item: CasioTwinVideoItem }) {
  const defaultModel: CasioModel = item.video580Url ? "580" : "880";
  const [model, setModel] = useState<CasioModel>(defaultModel);
  const [showDetail, setShowDetail] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [activated, setActivated] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerIdRef = useRef<string>(`casio-${item.code}-${Math.random().toString(36).slice(2, 9)}`);

  const activeUrl = model === "580" ? (item.video580Url || item.video880Url) : (item.video880Url || item.video580Url);
  const rawEffectiveUrl = activeUrl && retryNonce > 0 ? `${activeUrl}${activeUrl.includes("?") ? "&" : "?"}r=${retryNonce}` : activeUrl;
  const effectiveUrl = rawEffectiveUrl && !rawEffectiveUrl.includes("#") ? `${rawEffectiveUrl}#t=0.1` : rawEffectiveUrl;
  const activeSteps = model === "580" ? (item.steps580Tex || item.steps880Tex) : (item.steps880Tex || item.steps580Tex);
  const activeKeys = model === "580" ? (item.keys580.length ? item.keys580 : item.keys880) : (item.keys880.length ? item.keys880 : item.keys580);
  const yt = activeUrl ? youtubeEmbedUrl(activeUrl) : null;
  const clipCount = (item.video580Url ? 1 : 0) + (item.video880Url ? 1 : 0);

  useEffect(() => {
    const onOtherPlay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id?: string }>).detail;
      if (detail?.id && detail.id !== playerIdRef.current && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    };
    window.addEventListener("ht-video-exclusive-play", onOtherPlay);
    return () => window.removeEventListener("ht-video-exclusive-play", onOtherPlay);
  }, []);

  const switchModel = (next: CasioModel) => {
    setModel(next);
    setMediaError(false);
    setRetryNonce(0);
  };

  const handleFullscreen = () => {
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    if (vid && typeof vid.requestFullscreen === "function") {
      void vid.requestFullscreen().catch(() => vid.webkitEnterFullscreen?.());
    } else {
      vid?.webkitEnterFullscreen?.();
    }
  };

  return (
    <article className="casio-twin-video-card">
      <div className="casio-twin-video-head">
        <div className="casio-lab-card-head" style={{ marginBottom: 0 }}>
          <span className="library-chip strong">{typeof item.topic === "string" && (item.topic.includes("$") || item.topic.includes("\\")) ? <MathText>{item.topic}</MathText> : item.topic}</span>
          {item.badge ? <span className="library-chip">{typeof item.badge === "string" && (item.badge.includes("$") || item.badge.includes("\\")) ? <MathText>{item.badge}</MathText> : item.badge}</span> : null}
          <span className="library-chip">🎬 {clipCount === 2 ? "2 đời máy 580 & 880" : model === "580" ? "fx-580VN X" : "fx-880BTG"}</span>
        </div>
        <div className="casio-model-tabs" role="tablist" aria-label={`Chọn đời máy cho video ${item.title}`}>
          <button
            type="button"
            role="tab"
            aria-selected={model === "580"}
            className={model === "580" ? "active" : ""}
            disabled={!item.video580Url}
            title={item.video580Url ? "Xem bản fx-580VN X" : "Chưa có video bản fx-580VN X"}
            onClick={() => switchModel("580")}
          >
            fx-580VN X
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={model === "880"}
            className={model === "880" ? "active" : ""}
            disabled={!item.video880Url}
            title={item.video880Url ? "Xem bản fx-880BTG" : "Chưa có video bản fx-880BTG"}
            onClick={() => switchModel("880")}
          >
            fx-880BTG
          </button>
        </div>
      </div>

      <h4 className="casio-twin-video-title"><MathText>{item.title}</MathText></h4>

      {activeUrl ? (
        <div className="casio-twin-video-player">
          {yt ? (
            <iframe
              key={`${item.code}-${model}`}
              src={yt}
              title={`${item.title} (${model === "580" ? "fx-580VN X" : "fx-880BTG"})`}
              className="casio-lab-video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : !activated ? (
            <div className="direct-player direct-player-poster" role="region" aria-label={`Xem trước video ${item.title}`}>
              <button
                type="button"
                className="direct-poster-btn"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("ht-video-exclusive-play", { detail: { id: playerIdRef.current } }));
                  setActivated(true);
                }}
                aria-label={`Phát video ${item.title} (${model === "580" ? "fx-580VN X" : "fx-880BTG"})`}
              >
                <div className="direct-poster-badges">
                  <span className="direct-poster-badge">🧮 Bấm máy Casio</span>
                  <span className="direct-poster-badge">{model === "580" ? "fx-580VN X" : "fx-880BTG"}</span>
                </div>
                <span className="direct-poster-play" aria-hidden="true">▶</span>
                <span className="direct-poster-title">{item.title}</span>
                <span className="direct-poster-hint">Bấm để tải & phát clip hướng dẫn</span>
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                key={`${item.code}-${model}-${retryNonce}`}
                src={effectiveUrl ?? undefined}
                controls
                autoPlay
                playsInline
                preload="metadata"
                className="casio-lab-video"
                onPlay={() => {
                  window.dispatchEvent(new CustomEvent("ht-video-exclusive-play", { detail: { id: playerIdRef.current } }));
                }}
                onLoadedMetadata={() => setMediaError(false)}
                onCanPlay={() => setMediaError(false)}
                onError={() => setMediaError(true)}
              />
              <button
                type="button"
                className="secondary video-fullscreen-btn"
                onClick={handleFullscreen}
                aria-label={`Xem toàn màn hình video ${item.title}`}
              >
                ⛶ Toàn màn hình
              </button>
              {mediaError ? (
                <div className="form-note" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 6 }}>
                  <span>Chưa tải được clip {model === "580" ? "fx-580VN X" : "fx-880BTG"}.</span>
                  <button type="button" className="secondary" onClick={() => { setMediaError(false); setRetryNonce((n) => n + 1); }}>Thử tải lại</button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      <div className="casio-lab-prompt" style={{ marginTop: 6 }}>
        <b>Đề bài mẫu:</b> <MathText>{item.promptTex}</MathText>
      </div>

      {activeSteps ? (
        <CasioStepsChips label={model === "580" ? "fx-580VN X" : "fx-880BTG"} stepsTex={activeSteps} />
      ) : null}

      {showDetail ? (
        <>
          {item.expectedTex ? (
            <div className="casio-lab-answer">
              <b>Đáp số:</b> <MathText>{item.expectedTex}</MathText>
            </div>
          ) : null}
          {item.tipTex ? (
            <div className="casio-lab-tip">
              💡 <MathText>{item.tipTex}</MathText>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="row-actions" style={{ marginTop: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (activeKeys.length > 0) {
              sendCasioHighlight(activeKeys, { model, label: item.title });
            } else {
              openCasioDrawer({ model });
            }
          }}
        >
          ✨ Bấm thử trên máy {model === "580" ? "580" : "880"}
        </button>
        {(item.expectedTex || item.tipTex) ? (
          <button
            type="button"
            className="secondary"
            onClick={() => setShowDetail((v) => !v)}
          >
            {showDetail ? "Ẩn đáp số & mẹo" : "Xem đáp số & mẹo"}
          </button>
        ) : null}
        <ShareFrameButton
          type="casio"
          slug={item.code}
          calc={model}
          title={item.title}
          subtitle={item.topic}
          stemTex={item.promptTex}
          compact
        />
      </div>
    </article>
  );
}

/** Hiển thị chuỗi hướng dẫn bấm máy dưới dạng dải chip tự động xuống dòng, không bao giờ tràn viền hay tạo vệt đen. */
export function CasioStepsChips({
  stepsTex,
  label,
  className = "",
}: {
  stepsTex: string;
  label?: string;
  className?: string;
}) {
  const lines = useMemo(() => splitCasioStepsIntoLines(stepsTex), [stepsTex]);
  if (!lines.length) return null;

  return (
    <div className={`casio-lab-steps ${className}`.trim()}>
      {label ? <span className="casio-steps-heading">{label}:</span> : null}
      <div className="casio-steps-lines">
        {lines.map((tokens, lineIdx) => (
          <div key={lineIdx} className="casio-steps-flow">
            {tokens.map((tok, tokIdx) => (
              <Fragment key={`${lineIdx}-${tokIdx}`}>
                {tokIdx > 0 ? (
                  <span className="casio-step-arrow" aria-hidden="true">→</span>
                ) : null}
                <span className="casio-step-chip">
                  {tokenNeedsMathText(tok) ? <MathText allowTables={false}>{tok}</MathText> : tok}
                </span>
              </Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Dải phím chip đồng bộ theo đời máy đang chọn (calculators[activeModel].keys). */
export function CasioKeyStrip({
  keys,
  activeModel,
}: {
  keys: string[];
  activeModel: CasioCalculatorId;
}) {
  if (keys.length === 0) return null;
  return (
    <div
      className="casio-key-strip"
      aria-label={`Dải phím ${CASIO_CALCULATOR_DISPLAY_NAMES[activeModel]}`}
    >
      {keys.map((key, index) => (
        <span key={`${key}-${index}`} className="casio-key-chip">
          {CASIO_KEY_LABELS[key.trim().toLowerCase()] ?? key.trim().toUpperCase()}
        </span>
      ))}
    </div>
  );
}

function resolveSkillKeys(skill: CasioSkillItem, model: CasioModel): string[] {
  const { calculator } = resolveActiveCalculator(buildCasioCalculators(skill), model);
  return calculator?.keys ?? [];
}

function parseKeyCsv(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function youtubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.startsWith("/embed/")) return url;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Thẻ tham chiếu nhỏ đặt dưới lời giải bài thi/luyện tập khi câu hỏi được gắn 1 hoặc nhiều Bài tập nền bấm máy.
 * Bấm vào mở ngay khung xem tại chỗ (modal) không rời trang, kèm nút hướng dẫn bấm máy và video ngắn (nếu có).
 */
export function CasioSkillReferenceStrip({
  skillCodes,
  compact = false,
}: {
  skillCodes?: string[];
  compact?: boolean;
}) {
  const casioVisible = useCasioEnabled();
  const normalized = useMemo(
    () => (skillCodes ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean),
    [skillCodes],
  );
  const catalog = useCasioSkillsCatalog({ enabled: normalized.length > 0 && casioVisible });
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [model, setModel] = useState<CasioModel>("580");
  // Đã bấm "Hướng dẫn bấm máy" cho bài nào thì chuyển tab đời máy sẽ tự
  // phát highlight lại bằng dải phím của đời mới (calculators[activeModel]).
  const guidedCodeRef = useRef<string | null>(null);
  const prevModelRef = useRef<CasioModel>(model);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);

  const requestModalFullscreen = () => {
    const vid = modalVideoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    if (vid && typeof vid.requestFullscreen === "function") {
      void vid.requestFullscreen().catch(() => vid.webkitEnterFullscreen?.());
    } else {
      vid?.webkitEnterFullscreen?.();
    }
  };

  const matchedSkills = useMemo(() => {
    const all = catalog.data?.skills ?? [];
    if (!all.length || !normalized.length) return [];
    const byCode = new Map(all.map((s) => [s.code, s]));
    return normalized.map((code) => byCode.get(code)).filter((item): item is CasioSkillItem => Boolean(item));
  }, [catalog.data?.skills, normalized]);

  const activeSkill = activeCode ? matchedSkills.find((s) => s.code === activeCode) ?? null : null;

  useEffect(() => {
    if (prevModelRef.current === model) return;
    prevModelRef.current = model;
    if (!activeSkill || guidedCodeRef.current !== activeSkill.code) return;
    const keys = resolveSkillKeys(activeSkill, model);
    if (keys.length > 0) {
      sendCasioHighlight(keys, { model, label: activeSkill.title });
    }
  }, [model, activeSkill]);

  if (!casioVisible || !normalized.length || !matchedSkills.length) return null;

  const { calculators, activeModel, calculator } = activeSkill
    ? resolveActiveCalculator(buildCasioCalculators(activeSkill), model)
    : { calculators: parseCasioCalculators(null), activeModel: CASIO_MODEL_TO_CALCULATOR_ID[model], calculator: null };
  const otherCalculator =
    calculators[model === "580" ? "fx880btg" : "fx580vnx"];
  const activeStepsTex = calculator?.stepsTex || otherCalculator?.stepsTex || "";
  const activeVideoUrl = calculator?.videoUrl ?? null;

  return (
    <>
      <div className={`casio-ref-strip${compact ? " compact" : ""}`} role="region" aria-label="Cách bấm máy nhanh dạng này">
        <span className="casio-ref-strip-label">🧮 Cách bấm máy nhanh dạng này:</span>
        <div className="casio-ref-strip-links">
          {matchedSkills.map((skill) => (
            <button
              key={skill.code}
              type="button"
              className="casio-ref-chip"
              onClick={() => setActiveCode(skill.code)}
            >
              <span><MathText text={skill.title} inline allowTables={false} /></span>
              <span aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      </div>

      {activeSkill ? (
        <div
          className="casio-ref-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Hướng dẫn bấm máy: ${activeSkill.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveCode(null);
          }}
        >
          <div className="casio-ref-modal">
            <div className="casio-ref-modal-head">
              <div>
                <div className="casio-lab-card-head" style={{ marginBottom: 4 }}>
                  <span className="library-chip strong">{typeof activeSkill.topic === "string" && (activeSkill.topic.includes("$") || activeSkill.topic.includes("\\")) ? <MathText>{activeSkill.topic}</MathText> : activeSkill.topic}</span>
                  {activeSkill.badge ? <span className="library-chip">{typeof activeSkill.badge === "string" && (activeSkill.badge.includes("$") || activeSkill.badge.includes("\\")) ? <MathText>{activeSkill.badge}</MathText> : activeSkill.badge}</span> : null}
                </div>
                <h3><MathText>{activeSkill.title}</MathText></h3>
              </div>
              <div className="row-actions" style={{ gap: 6, flexShrink: 0 }}>
                <ShareFrameButton
                  type="casio"
                  slug={activeSkill.code}
                  calc={model}
                  title={activeSkill.title}
                  subtitle={activeSkill.topic}
                  stemTex={activeSkill.promptTex}
                  compact
                />
                <button
                  type="button"
                  className="secondary"
                  aria-label="Đóng hướng dẫn bấm máy"
                  onClick={() => setActiveCode(null)}
                >
                  Đóng ✕
                </button>
              </div>
            </div>

            <div className="casio-ref-modal-body">
              <div className="casio-ref-section">
                <span className="casio-ref-section-label">Bài tập nền chuẩn SGK</span>
                <div className="casio-lab-prompt">
                  <MathText>{activeSkill.promptTex}</MathText>
                </div>
              </div>

              {activeSkill.locked ? (
                <div className="casio-lock-cta-box">
                  {activeSkill.previewStepTex ? (
                    <div className="casio-preview-step-box">
                      <b>Định hướng bước 1:</b> <MathText>{activeSkill.previewStepTex}</MathText>
                    </div>
                  ) : null}
                  {activeSkill.lockReason === "login_required" ? (
                    <>
                      <p className="form-note" style={{ margin: 0 }}>
                        Đăng nhập tài khoản học sinh miễn phí để mở trọn video hướng dẫn 2 đời máy 580 &amp; 880 và đèn dẫn phím.
                      </p>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => window.location.assign("/?auth=login")}
                      >
                        🔓 Đăng nhập miễn phí để mở
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="form-note" style={{ margin: 0 }}>
                        Chuyên đề thuộc bộ Hướng dẫn Bấm máy Thực chiến (Học Tốt Plus). Em có thể mở miễn phí 1 bài mỗi ngày tại mục Ôn tập hoặc nâng cấp Plus để mở toàn bộ.
                      </p>
                      <button
                        type="button"
                        className="primary"
                        onClick={() =>
                          openStudentPlusModal("Mở trọn bộ hướng dẫn bấm máy Thực chiến cùng Học Tốt Plus.")
                        }
                      >
                        ⚡ Mở khóa với Học Tốt Plus
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="casio-ref-model-bar">
                    <span className="casio-ref-section-label" style={{ margin: 0 }}>Đời máy đang dùng:</span>
                    <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy Casio">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={model === "580"}
                        className={model === "580" ? "active" : ""}
                        onClick={() => setModel("580")}
                      >
                        fx-580VN X
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={model === "880"}
                        className={model === "880" ? "active" : ""}
                        onClick={() => setModel("880")}
                      >
                        fx-880BTG
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={false}
                        aria-disabled="true"
                        disabled
                        title="Vinacal 680EX Plus — sắp có"
                      >
                        Vinacal · Sắp có
                      </button>
                    </div>
                  </div>

                  <div className="casio-ref-section">
                    <span className="casio-ref-section-label">
                      Thao tác {model === "580" ? "Casio fx-580VN X" : "Casio fx-880BTG"}
                    </span>
                    <CasioStepsChips stepsTex={activeStepsTex} />
                    <CasioKeyStrip keys={calculator?.keys ?? []} activeModel={activeModel} />
                  </div>

                  {activeSkill.expectedTex ? (
                    <div className="casio-lab-answer">
                      <b>Đáp số:</b> <MathText>{activeSkill.expectedTex}</MathText>
                    </div>
                  ) : null}

                  {activeSkill.tipTex ? (
                    <div className="casio-ref-tip">
                      <b>💡 Mẹo nhớ &amp; Lưu ý SGK:</b> <MathText>{activeSkill.tipTex}</MathText>
                    </div>
                  ) : null}

                  {activeVideoUrl ? (() => {
                    const yt = youtubeEmbedUrl(activeVideoUrl);
                    return (
                      <div className="casio-ref-section">
                        <span className="casio-ref-section-label">
                          🎬 Video bấm máy ngắn {model === "580" ? "fx-580VN X" : "fx-880BTG"}
                          {activeSkill.videoTitle ? ` · ${activeSkill.videoTitle}` : ""}
                        </span>
                        {yt ? (
                          <iframe
                            key={`${activeSkill.code}-${activeModel}`}
                            src={yt}
                            title={activeSkill.videoTitle ?? activeSkill.title}
                            className="casio-lab-video"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                            allowFullScreen
                          />
                        ) : (
                          <div className="casio-twin-video-player">
                            <video
                              ref={modalVideoRef}
                              key={`${activeSkill.code}-${activeModel}`}
                              src={activeVideoUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="casio-lab-video"
                            />
                            <button
                              type="button"
                              className="secondary video-fullscreen-btn"
                              onClick={requestModalFullscreen}
                              aria-label={`Xem toàn màn hình video ${activeSkill.videoTitle ?? activeSkill.title}`}
                            >
                              ⛶ Toàn màn hình
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })() : null}
                </>
              )}
            </div>

            <div className="casio-ref-modal-foot">
              {!activeSkill.locked ? (
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    guidedCodeRef.current = activeSkill.code;
                    const keys = calculator?.keys ?? [];
                    if (keys.length > 0) {
                      sendCasioHighlight(keys, { model, label: activeSkill.title });
                    } else {
                      openCasioDrawer({ model });
                    }
                  }}
                >
                  ✨ Hướng dẫn bấm máy
                </button>
              ) : null}
              <button
                type="button"
                className="secondary"
                onClick={() => openCasioDrawer({ model })}
              >
                🧮 Mở máy tính
              </button>
              <button type="button" className="text-button" onClick={() => setActiveCode(null)}>
                Quay lại bài làm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

interface ScannerDraftState {
  candidateId: number;
  draft: AiCasioDraft;
  showOnStorefront: boolean;
}

/**
 * Công cụ dành riêng cho Admin: Quét 83 bài SGK Kết nối tri thức (Lớp 10–11–12),
 * lọc ~17 bài có kỹ thuật bấm Casio thiết thực, chọn câu Mức 1 (Nhận biết) tiêu biểu nhất,
 * gọi AI soạn nháp 580 & 880 khóa theo sơ đồ phím thật, bấm thử đèn dẫn phím rồi Duyệt & Gán 1 chạm cho toàn bài học.
 */
function KnttCasioScannerPanel() {
  const queryClient = useQueryClient();
  const [scanOpen, setScanOpen] = useState(false);
  const [gradeFilter, setGradeFilter] = useState<"all" | "missing" | "10" | "11" | "12">("missing");
  const [pickedCandidateByKey, setPickedCandidateByKey] = useState<Record<string, number>>({});
  const [draftsByKey, setDraftsByKey] = useState<Record<string, ScannerDraftState>>({});
  const [draftingKey, setDraftingKey] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; currentLabel: string } | null>(null);
  const batchAbortRef = useRef(false);

  const scanQuery = useQuery({
    queryKey: ["kntt-casio-scan"],
    queryFn: () => api.scanKnttCasioCandidates({}),
    enabled: scanOpen,
    staleTime: 30_000,
  });

  const approveMut = useMutation({
    mutationFn: (vars: { item: KnttScanItem; state: ScannerDraftState }) =>
      api.approveAndAssignCasioSkillToLesson({
        id: vars.item.existingSkill?.id,
        code: vars.state.draft.code,
        topic: vars.state.draft.topic,
        badge: vars.state.draft.badge,
        title: vars.state.draft.title,
        anchorQuestionId: vars.state.candidateId,
        promptTex: vars.state.draft.promptTex,
        steps580Tex: vars.state.draft.steps580Tex,
        steps880Tex: vars.state.draft.steps880Tex,
        keys580: vars.state.draft.keys580,
        keys880: vars.state.draft.keys880,
        expectedTex: vars.state.draft.expectedTex,
        tipTex: vars.state.draft.tipTex,
        showOnStorefront: vars.state.showOnStorefront,
        grade: vars.item.grade,
        lesson: vars.item.lesson,
      }),
    onSuccess: (res, vars) => {
      const key = `${vars.item.grade}\u0000${vars.item.lesson}`;
      toast.success(
        `Đã duyệt & gán cho ${res.assignedCount}/${res.totalLessonQuestions} câu`,
        `Bài tập nền "${vars.state.draft.title}" (${res.code}) đã được gắn tự động cho toàn bộ câu hỏi của bài "${vars.item.lesson}".`,
      );
      setDraftsByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      void queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      void queryClient.invalidateQueries({ queryKey: ["kntt-casio-scan"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const saveDraftOnlyMut = useMutation({
    mutationFn: (vars: { item: KnttScanItem; state: ScannerDraftState }) =>
      api.saveCasioSkill({
        id: vars.item.existingSkill?.id,
        code: vars.state.draft.code,
        topic: vars.state.draft.topic,
        badge: vars.state.draft.badge,
        title: vars.state.draft.title,
        anchorQuestionId: vars.state.candidateId,
        promptTex: vars.state.draft.promptTex,
        steps580Tex: vars.state.draft.steps580Tex,
        steps880Tex: vars.state.draft.steps880Tex,
        keys580: vars.state.draft.keys580,
        keys880: vars.state.draft.keys880,
        expectedTex: vars.state.draft.expectedTex,
        tipTex: vars.state.draft.tipTex,
        showOnStorefront: false,
      }),
    onSuccess: (res, vars) => {
      toast.success("Đã lưu nháp chờ duyệt", `Bài nền "${vars.state.draft.title}" (${res.code}) đã lưu vào kho nội bộ (chưa hiện Mặt tiền).`);
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      void queryClient.invalidateQueries({ queryKey: ["kntt-casio-scan"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const getSelectedCandidate = (item: KnttScanItem) => {
    const key = `${item.grade}\u0000${item.lesson}`;
    const pickedId = pickedCandidateByKey[key];
    return item.candidates.find((c) => c.id === pickedId) ?? item.candidates[0] ?? null;
  };

  const generateDraftForItem = async (item: KnttScanItem): Promise<boolean> => {
    const cand = getSelectedCandidate(item);
    if (!cand) {
      toast.info("Bài học chưa có câu hỏi mẫu trong Ngân hàng", `Hãy thêm ít nhất 1 câu Mức 1 cho "${item.lesson}" trước.`);
      return false;
    }
    const key = `${item.grade}\u0000${item.lesson}`;
    setDraftingKey(key);
    try {
      const res = await api.generateCasioSkillDraftWithAi({
        questionId: cand.id,
        promptTex: cand.promptTex,
        answerTex: cand.answerTex,
        explanationTex: cand.explanationTex,
        grade: item.grade,
        lesson: item.lesson,
      });
      setDraftsByKey((prev) => ({
        ...prev,
        [key]: {
          candidateId: cand.id,
          draft: res.draft,
          showOnStorefront: item.existingSkill?.showOnStorefront ?? false,
        },
      }));
      return true;
    } catch (err) {
      toast.error("Không soạn nháp AI được", err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setDraftingKey((cur) => (cur === key ? null : cur));
    }
  };

  const runBatchDraft = async () => {
    const items = (scanQuery.data?.items ?? []).filter(
      (item) => (!item.existingSkill || item.linkedQuestionsCount === 0) && item.candidates.length > 0 && !draftsByKey[`${item.grade}\u0000${item.lesson}`],
    );
    const batch = items.slice(0, 5);
    if (!batch.length) {
      toast.info("Không còn bài nào cần AI soạn nháp", "Tất cả bài chưa có bài nền đã có nháp hoặc đã được gán.");
      return;
    }
    batchAbortRef.current = false;
    let okCount = 0;
    for (let i = 0; i < batch.length; i += 1) {
      if (batchAbortRef.current) break;
      const item = batch[i]!;
      setBatchProgress({ done: i, total: batch.length, currentLabel: `${item.grade} · ${item.lesson}` });
      const ok = await generateDraftForItem(item);
      if (ok) okCount += 1;
    }
    setBatchProgress(null);
    if (okCount > 0) {
      toast.success(`AI đã soạn xong ${okCount}/${batch.length} bản nháp`, "Thầy/cô hãy bấm thử đèn phím 580/880 rồi nhấn “✓ Duyệt & Gán cho toàn bài học”.");
    }
  };

  const allItems = scanQuery.data?.items ?? [];
  const filteredItems = allItems.filter((item) => {
    if (gradeFilter === "missing") return !item.existingSkill || item.linkedQuestionsCount === 0;
    if (gradeFilter === "10" || gradeFilter === "11" || gradeFilter === "12") return String(item.gradeNum) === gradeFilter;
    return true;
  });

  return (
    <section className="data-panel kntt-scanner-panel">
      <div className="kntt-scanner-head">
        <div>
          <h3 style={{ margin: 0 }}>📚 Quét gợi ý Bài tập nền theo khung SGK Kết nối tri thức (Lớp 10–11–12)</h3>
          <p className="form-note" style={{ margin: "4px 0 0" }}>
            Tự động lọc ~17 bài học Toán 10–11–12 có kỹ thuật bấm Casio thiết thực từ 83 bài SGK, chọn sẵn câu Mức 1 (Nhận biết) ngắn gọn nhất để AI soạn cách bấm chuẩn cả fx-580VN X &amp; fx-880BTG rồi duyệt + gán cho toàn bài chỉ với 1 chạm.
          </p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className={scanOpen ? "secondary" : "primary"}
            onClick={() => {
              if (!scanOpen) setScanOpen(true);
              else void scanQuery.refetch();
            }}
            disabled={scanQuery.isFetching}
          >
            {scanQuery.isFetching
              ? "Đang quét danh mục SGK…"
              : scanOpen
                ? "↻ Quét lại danh mục SGK"
                : "🔍 Quét gợi ý từ 83 bài SGK"}
          </button>
          {scanOpen ? (
            <button type="button" className="text-button" onClick={() => setScanOpen(false)}>
              Thu gọn
            </button>
          ) : null}
        </div>
      </div>

      {scanOpen ? (
        <div className="kntt-scanner-body">
          {scanQuery.error ? <p className="error">{String(scanQuery.error)}</p> : null}
          {scanQuery.data ? (
            <>
              <div className="kntt-scanner-stats">
                <span>Đã quét <b>{scanQuery.data.stats.totalLessonsScanned}</b> bài SGK</span>
                <span>Khớp <b>{scanQuery.data.stats.matchedLessonsCount}</b> bài bấm Casio</span>
                <span>Đã duyệt &amp; gán: <b>{scanQuery.data.stats.coveredCount}</b></span>
                <span>Cần bổ sung: <b>{scanQuery.data.stats.needSkillCount}</b></span>
                <span>Tổng câu Mức 1: <b>{scanQuery.data.stats.totalLevel1Questions.toLocaleString("vi-VN")}</b></span>
              </div>

              <div className="kntt-scanner-toolbar">
                <div className="bank-sort-pills" role="group" aria-label="Lọc danh sách gợi ý SGK">
                  {([
                    ["missing", `Cần bổ sung (${scanQuery.data.stats.needSkillCount})`],
                    ["all", `Tất cả (${allItems.length})`],
                    ["10", "Lớp 10"],
                    ["11", "Lớp 11"],
                    ["12", "Lớp 12"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`bank-sort-btn${gradeFilter === key ? " active" : ""}`}
                      onClick={() => setGradeFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="row-actions">
                  {batchProgress ? (
                    <>
                      <span className="form-note">
                        🤖 Đang soạn {batchProgress.done + 1}/{batchProgress.total}: <b>{batchProgress.currentLabel}</b>…
                      </span>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          batchAbortRef.current = true;
                        }}
                      >
                        Dừng lô
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="primary"
                      disabled={Boolean(draftingKey) || scanQuery.data.stats.needSkillCount === 0}
                      onClick={() => void runBatchDraft()}
                    >
                      🤖 AI soạn nháp hàng loạt (tối đa 5 bài/lượt)
                    </button>
                  )}
                </div>
              </div>

              {filteredItems.length === 0 ? (
                <p className="form-note">Không có bài học nào trong bộ lọc này.</p>
              ) : (
                <div className="kntt-scanner-list">
                  {filteredItems.map((item) => {
                    const key = `${item.grade}\u0000${item.lesson}`;
                    const cand = getSelectedCandidate(item);
                    const draftState = draftsByKey[key];
                    const isDrafting = draftingKey === key;

                    return (
                      <article key={key} className={`kntt-scan-card${item.existingSkill && item.linkedQuestionsCount > 0 ? " is-covered" : ""}`}>
                        <div className="kntt-scan-card-top">
                          <div className="casio-lab-card-head" style={{ marginBottom: 0 }}>
                            <span className="library-chip strong">{item.grade}</span>
                            <span className="library-chip">{item.suggestedBadge}</span>
                            <span className="library-chip">
                              {item.totalQuestions} câu ({item.level1Count} câu M1)
                            </span>
                            {item.linkedQuestionsCount > 0 ? (
                              <span className="library-chip strong">✓ Đã gắn {item.linkedQuestionsCount}/{item.totalQuestions} câu</span>
                            ) : item.existingSkill ? (
                              <span className="library-chip">📌 Đã có bài nền "{item.existingSkill.code}" (chưa gắn vào bài)</span>
                            ) : (
                              <span className="library-chip">Chưa có bài nền</span>
                            )}
                          </div>
                        </div>

                        <h4 style={{ margin: "6px 0 2px" }}>{item.lesson}</h4>
                        <p className="form-note" style={{ margin: "0 0 8px" }}>
                          <b>Kỹ thuật trọng tâm:</b> <MathText>{item.casioHint}</MathText>
                        </p>

                        {cand ? (
                          <div className="kntt-candidate-box">
                            <div className="kntt-candidate-head">
                              <span>
                                <b>Câu gốc ứng viên #{cand.id}</b> · <small>{cand.reason}</small>
                              </span>
                              {item.candidates.length > 1 ? (
                                <select
                                  aria-label={`Chọn câu mẫu Mức 1 cho ${item.lesson}`}
                                  value={cand.id}
                                  onChange={(e) =>
                                    setPickedCandidateByKey((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                                  }
                                >
                                  {item.candidates.map((c, idx) => (
                                    <option key={c.id} value={c.id}>
                                      Ứng viên {idx + 1} · #{c.id} (M{c.level})
                                    </option>
                                  ))}
                                </select>
                              ) : null}
                            </div>
                            <div className="casio-lab-prompt" style={{ marginTop: 4 }}>
                              <MathText>{cand.promptTex}</MathText>
                            </div>
                            {cand.answerTex ? (
                              <div className="form-note" style={{ marginTop: 4 }}>
                                <b>Đáp án gốc:</b> <MathText>{cand.answerTex}</MathText>
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <p className="form-note">Bài học này chưa có câu hỏi nào trong Ngân hàng để chọn làm câu gốc.</p>
                        )}

                        <div className="row-actions" style={{ marginTop: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="secondary"
                            disabled={!cand || isDrafting || Boolean(batchProgress)}
                            onClick={() => void generateDraftForItem(item)}
                          >
                            {isDrafting ? "🤖 AI đang soạn 580 & 880…" : draftState ? "↻ AI soạn lại nháp" : "🤖 AI soạn nháp cách bấm"}
                          </button>
                        </div>

                        {draftState ? (
                          <div className="kntt-draft-review">
                            <div className="kntt-draft-review-head">
                              <b>📝 Bản nháp AI (đã lọc chặt phím bridge.js) — kiểm tra đèn dẫn phím trước khi duyệt</b>
                              <div className="row-actions">
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() =>
                                    sendCasioHighlight(draftState.draft.keys580, {
                                      model: "580",
                                      label: draftState.draft.title,
                                    })
                                  }
                                >
                                  ✨ Thử đèn 580 ({draftState.draft.keys580.length} phím)
                                </button>
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() =>
                                    sendCasioHighlight(draftState.draft.keys880, {
                                      model: "880",
                                      label: draftState.draft.title,
                                    })
                                  }
                                >
                                  ✨ Thử đèn 880 ({draftState.draft.keys880.length} phím)
                                </button>
                              </div>
                            </div>

                            <div className="casio-skill-form-grid">
                              <label className="field">
                                <span>Tiêu đề</span>
                                <input
                                  value={draftState.draft.title}
                                  onChange={(e) =>
                                    setDraftsByKey((prev) => ({
                                      ...prev,
                                      [key]: { ...draftState, draft: { ...draftState.draft, title: e.target.value } },
                                    }))
                                  }
                                />
                              </label>
                              <label className="field">
                                <span>Nhãn thao tác &amp; Mã slug</span>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                                  <input
                                    value={draftState.draft.badge}
                                    onChange={(e) =>
                                      setDraftsByKey((prev) => ({
                                        ...prev,
                                        [key]: { ...draftState, draft: { ...draftState.draft, badge: e.target.value } },
                                      }))
                                    }
                                  />
                                  <input
                                    value={draftState.draft.code}
                                    onChange={(e) =>
                                      setDraftsByKey((prev) => ({
                                        ...prev,
                                        [key]: { ...draftState, draft: { ...draftState.draft, code: e.target.value } },
                                      }))
                                    }
                                  />
                                </div>
                              </label>
                            </div>

                            <div className="casio-skill-preview" style={{ marginTop: 6 }}>
                              <CasioStepsChips label="fx-580VN X" stepsTex={draftState.draft.steps580Tex} />
                              <CasioStepsChips label="fx-880BTG" stepsTex={draftState.draft.steps880Tex} />
                              {draftState.draft.expectedTex ? (
                                <div className="casio-lab-answer" style={{ margin: "6px 0" }}>
                                  <b>Đáp số:</b> <MathText>{draftState.draft.expectedTex}</MathText>
                                </div>
                              ) : null}
                              {draftState.draft.tipTex ? (
                                <div className="casio-lab-tip">
                                  💡 <MathText>{draftState.draft.tipTex}</MathText>
                                </div>
                              ) : null}
                            </div>

                            <div className="kntt-draft-approve-bar">
                              <label className="checkbox-inline" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.86rem" }}>
                                <input
                                  type="checkbox"
                                  checked={draftState.showOnStorefront}
                                  onChange={(e) =>
                                    setDraftsByKey((prev) => ({
                                      ...prev,
                                      [key]: { ...draftState, showOnStorefront: e.target.checked },
                                    }))
                                  }
                                />
                                <span>Đưa luôn ra Phòng bấm máy ngoài Mặt tiền</span>
                              </label>
                              <div className="row-actions">
                                <button
                                  type="button"
                                  className="primary"
                                  disabled={approveMut.isPending}
                                  onClick={() => approveMut.mutate({ item, state: draftState })}
                                >
                                  {approveMut.isPending
                                    ? "Đang duyệt & gán…"
                                    : `✓ Duyệt & Gán cho toàn bài học (${item.totalQuestions} câu)`}
                                </button>
                                <button
                                  type="button"
                                  className="secondary"
                                  disabled={saveDraftOnlyMut.isPending}
                                  onClick={() => saveDraftOnlyMut.mutate({ item, state: draftState })}
                                >
                                  Lưu nháp kho nội bộ
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Giao diện quản trị "Bài tập nền bấm máy" đặt trong Ngân hàng câu hỏi.
 * Giáo viên thường tạo/sửa bài nội bộ để gắn cho câu hỏi của mình; CHỈ Admin được bật hiển thị ngoài Mặt tiền.
 */
export function CasioSkillsManagerPanel({
  teacherToken,
  prefillQuestion,
  onClearPrefill,
  videos = [],
}: {
  teacherToken?: string;
  prefillQuestion?: CasioSkillPrefillQuestion | null;
  onClearPrefill?: () => void;
  videos?: Array<{ id: number; title: string }>;
}) {
  const queryClient = useQueryClient();
  const list = useCasioSkillsCatalog({ teacherToken });
  const isOwner = Boolean(list.data?.isOwner);
  const viewerTeacherId = list.data?.viewerTeacherId ?? null;
  const skills = list.data?.skills ?? [];

  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [code, setCode] = useState("");
  const [topic, setTopic] = useState("");
  const [badge, setBadge] = useState("");
  const [title, setTitle] = useState("");
  const [anchorQuestionId, setAnchorQuestionId] = useState<number | null>(null);
  const [sourceGrade, setSourceGrade] = useState("");
  const [sourceLesson, setSourceLesson] = useState("");
  const [sourceExplanation, setSourceExplanation] = useState("");
  const [promptTex, setPromptTex] = useState("");
  const [steps580Tex, setSteps580Tex] = useState("");
  const [steps880Tex, setSteps880Tex] = useState("");
  const [keys580Raw, setKeys580Raw] = useState("");
  const [keys880Raw, setKeys880Raw] = useState("");
  const [expectedTex, setExpectedTex] = useState("");
  const [tipTex, setTipTex] = useState("");
  const [videoId, setVideoId] = useState<number | null>(null);
  const [accessTier, setAccessTier] = useState<CasioAccessTier>("free_member");
  const [gradeNum, setGradeNum] = useState<string>("");
  const [chapterNum, setChapterNum] = useState<string>("");
  const [sortOrder, setSortOrder] = useState(100);

  const resetForm = () => {
    setEditingId(null);
    setCode("");
    setTopic("");
    setBadge("");
    setTitle("");
    setAnchorQuestionId(null);
    setSourceGrade("");
    setSourceLesson("");
    setSourceExplanation("");
    setPromptTex("");
    setSteps580Tex("");
    setSteps880Tex("");
    setKeys580Raw("");
    setKeys880Raw("");
    setExpectedTex("");
    setTipTex("");
    setVideoId(null);
    setAccessTier("free_member");
    setGradeNum("");
    setChapterNum("");
    setSortOrder(100);
    setPreviewOpen(false);
  };

  const aiDraftMut = useMutation({
    mutationFn: (override?: {
      promptTex?: string;
      answerTex?: string;
      explanationTex?: string;
      grade?: string;
      lesson?: string;
      questionId?: number;
    }) =>
      api.generateCasioSkillDraftWithAi({
        promptTex: (override?.promptTex ?? promptTex).trim(),
        answerTex: (override?.answerTex ?? expectedTex).trim() || undefined,
        explanationTex: (override?.explanationTex ?? sourceExplanation).trim() || undefined,
        grade: (override?.grade ?? sourceGrade).trim() || undefined,
        lesson: (override?.lesson ?? sourceLesson).trim() || undefined,
        questionId: override?.questionId ?? anchorQuestionId ?? undefined,
        teacherToken,
      }),
    onSuccess: ({ draft }) => {
      if (!editingId && draft.code) setCode(draft.code);
      if (draft.topic) setTopic(draft.topic);
      if (draft.badge) setBadge(draft.badge);
      if (draft.title) setTitle(draft.title);
      if (draft.steps580Tex) setSteps580Tex(draft.steps580Tex);
      if (draft.steps880Tex) setSteps880Tex(draft.steps880Tex);
      if (draft.keys580.length > 0) setKeys580Raw(draft.keys580.join(", "));
      if (draft.keys880.length > 0) setKeys880Raw(draft.keys880.join(", "));
      if (draft.expectedTex) setExpectedTex(draft.expectedTex);
      if (draft.tipTex) setTipTex(draft.tipTex);
      setPreviewOpen(true);
      toast.success(
        "AI đã soạn xong cách bấm fx-580VN X & fx-880BTG",
        "Thầy/cô hãy bấm thử đèn dẫn phím trên máy ảo ngay bên dưới trước khi lưu.",
      );
    },
    onError: (err) => toast.error("AI chưa soạn được cách bấm", err instanceof Error ? err.message : String(err)),
  });

  useEffect(() => {
    if (!prefillQuestion) return;
    resetForm();
    setAnchorQuestionId(prefillQuestion.id);
    setSourceGrade(prefillQuestion.grade);
    setSourceLesson(prefillQuestion.lesson);
    setSourceExplanation(prefillQuestion.explanationTex ?? "");
    setTopic(`${prefillQuestion.grade} · ${prefillQuestion.lesson}`);
    setTitle(`Bài mẫu bấm máy: ${prefillQuestion.lesson}`);
    setPromptTex(prefillQuestion.promptTex);
    setExpectedTex(prefillQuestion.answerTex || "");
    setTipTex("");
    setFormOpen(true);
    if (prefillQuestion.autoAiDraft) {
      aiDraftMut.mutate({
        questionId: prefillQuestion.id,
        promptTex: prefillQuestion.promptTex,
        answerTex: prefillQuestion.answerTex,
        explanationTex: prefillQuestion.explanationTex,
        grade: prefillQuestion.grade,
        lesson: prefillQuestion.lesson,
      });
    }
    onClearPrefill?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillQuestion]);

  const openEdit = (skill: CasioSkillItem) => {
    setEditingId(skill.id);
    setCode(skill.code);
    setTopic(skill.topic);
    setBadge(skill.badge);
    setTitle(skill.title);
    setAnchorQuestionId(skill.anchorQuestionId);
    setSourceGrade("");
    setSourceLesson("");
    setSourceExplanation("");
    setPromptTex(skill.promptTex);
    setSteps580Tex(skill.steps580Tex);
    setSteps880Tex(skill.steps880Tex);
    setKeys580Raw(skill.keys580.join(", "));
    setKeys880Raw(skill.keys880.join(", "));
    setExpectedTex(skill.expectedTex);
    setTipTex(skill.tipTex);
    setVideoId(skill.videoId);
    setAccessTier(skill.accessTier ?? (skill.showOnStorefront ? "storefront" : "free_member"));
    setGradeNum(skill.grade ? String(skill.grade) : "");
    setChapterNum(skill.chapterNumber ? String(skill.chapterNumber) : "");
    setSortOrder(skill.sortOrder);
    setFormOpen(true);
  };

  const canManageSkill = (skill: CasioSkillItem): boolean => {
    if (isOwner) return true;
    if (skill.showOnStorefront || skill.accessTier === "storefront") return false;
    return viewerTeacherId !== null && skill.createdByTeacherId === viewerTeacherId;
  };

  const saveMut = useMutation({
    mutationFn: () =>
      api.saveCasioSkill({
        id: editingId ?? undefined,
        code: code.trim() || undefined,
        topic: topic.trim(),
        badge: badge.trim(),
        title: title.trim(),
        anchorQuestionId,
        promptTex: promptTex.trim(),
        steps580Tex: steps580Tex.trim(),
        steps880Tex: steps880Tex.trim(),
        keys580: parseKeyCsv(keys580Raw),
        keys880: parseKeyCsv(keys880Raw),
        expectedTex: expectedTex.trim(),
        tipTex: tipTex.trim(),
        videoId,
        showOnStorefront: isOwner ? accessTier === "storefront" : false,
        accessTier: isOwner ? accessTier : undefined,
        grade: gradeNum ? Number(gradeNum) : undefined,
        chapterNumber: chapterNum ? Number(chapterNum) : null,
        sortOrder: isOwner ? sortOrder : undefined,
        teacherToken,
      }),
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật bài tập nền bấm máy." : "Đã tạo bài tập nền bấm máy mới.");
      setFormOpen(false);
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const setTierMut = useMutation({
    mutationFn: ({ skill, nextTier }: { skill: CasioSkillItem; nextTier: CasioAccessTier }) =>
      api.setCasioSkillAccessTier({
        id: skill.id,
        accessTier: nextTier,
      }),
    onSuccess: (_res, { skill, nextTier }) => {
      const label =
        nextTier === "storefront"
          ? "🏠 Mặt tiền"
          : nextTier === "plus"
            ? "⚡ Học Tốt Plus"
            : "📘 Thành viên Free";
      toast.success(`Đã chuyển "${skill.title}" sang tầng ${label}.`);
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => api.deleteCasioSkill({ id, teacherToken }),
    onSuccess: () => {
      toast.success("Đã xóa bài tập nền bấm máy.");
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const testKeys580 = parseKeyCsv(keys580Raw);
  const testKeys880 = parseKeyCsv(keys880Raw);

  return (
    <div className="casio-skills-manager">
      <div className="casio-skills-manager-head">
        <div>
          <h2 style={{ margin: 0 }}>🧮 Bài tập nền bấm máy SGK ({skills.length})</h2>
          <p className="form-note" style={{ margin: "4px 0 0" }}>
            Soạn 1 bài tập nền chuẩn SGK tại đây rồi gán hàng loạt cho hàng nghìn câu hỏi cùng dạng trong Ngân hàng.
            {isOwner
              ? " Bạn là Quản trị viên: có thể quét 83 bài SGK, dùng AI soạn cách bấm 580/880 và chọn bài hiển thị ở Phòng bấm máy ngoài Mặt tiền."
              : " Thầy/cô có thể tạo bài nền hoặc nhờ AI soạn cách bấm 580/880 cho lớp mình; quyền đưa lên Mặt tiền chỉ dành cho Quản trị viên."}
          </p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
        >
          + Thêm bài tập nền bấm máy
        </button>
      </div>

      {isOwner ? <KnttCasioScannerPanel /> : null}

      {formOpen ? (
        <form
          className="data-panel casio-skill-form"
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
        >
          <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
            <h3 style={{ margin: 0 }}>{editingId ? "Sửa bài tập nền bấm máy" : "Tạo bài tập nền bấm máy mới"}</h3>
            <div className="row-actions" style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className="primary"
                disabled={aiDraftMut.isPending || promptTex.trim().length < 3}
                onClick={() => aiDraftMut.mutate(undefined)}
                title="Đọc đề bài TeX và tự động sinh cách bấm chuẩn fx-580VN X & fx-880BTG khóa theo sơ đồ phím thật"
              >
                {aiDraftMut.isPending ? "🤖 AI đang soạn 580 & 880…" : "🤖 AI soạn cách bấm 580 & 880"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setPreviewOpen((v) => !v)}
              >
                {previewOpen ? "Ẩn xem trước công thức" : "👁 Xem trước công thức"}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setFormOpen(false);
                  resetForm();
                }}
              >
                Đóng
              </button>
            </div>
          </div>

          {anchorQuestionId ? (
            <div className="casio-skill-anchor-note">
              <span>📌 Đang liên kết với câu hỏi ngân hàng <b>#{anchorQuestionId}</b></span>
              <button type="button" className="text-button" onClick={() => setAnchorQuestionId(null)}>
                Gỡ liên kết câu mẫu
              </button>
            </div>
          ) : null}

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Tiêu đề bài tập nền *</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Vd: Tìm tứ phân vị Q1, Q2, Q3 và Mốt mẫu ghép nhóm"
              />
            </label>
            <label className="field">
              <span>Chuyên đề *</span>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                required
                placeholder="Vd: Chuyên đề 3 · Thống kê mẫu ghép nhóm (SGK 11–12)"
              />
            </label>
            <label className="field">
              <span>Nhãn thao tác ngắn</span>
              <input
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="Vd: MENU 6 · Statistics hoặc CALC · Công thức SGK"
              />
            </label>
            <label className="field">
              <span>Mã định danh (không dấu, tự sinh nếu để trống)</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Vd: tk-trung-binh-phuong-sai"
              />
            </label>
          </div>

          <label className="field">
            <span>Đề bài tập nền SGK (hỗ trợ LaTeX $...$) *</span>
            <textarea
              rows={3}
              required
              value={promptTex}
              onChange={(e) => setPromptTex(e.target.value)}
              placeholder="Nhập đề bài mẫu chuẩn SGK để học sinh thực hành trực tiếp trên máy tính (sau đó có thể bấm '🤖 AI soạn cách bấm 580 & 880')..."
            />
          </label>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Hướng dẫn bấm Casio fx-580VN X</span>
              <textarea
                rows={3}
                value={steps580Tex}
                onChange={(e) => setSteps580Tex(e.target.value)}
                placeholder="Vd: SHIFT → MENU → ▼ → 3 → 1 (Bật tần số). Sau đó MENU → 6 → 1..."
              />
            </label>
            <label className="field">
              <span>Hướng dẫn bấm Casio fx-880BTG</span>
              <textarea
                rows={3}
                value={steps880Tex}
                onChange={(e) => setSteps880Tex(e.target.value)}
                placeholder="Vd: HOME → Statistics → 1-Variable → TOOLS → Tần số bật (On)..."
              />
            </label>
          </div>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Chuỗi phím sáng đèn fx-580 (cách nhau dấu phẩy)</span>
              <input
                value={keys580Raw}
                onChange={(e) => setKeys580Raw(e.target.value)}
                placeholder="shift, menu, cursor-down, 3, 1, menu, 6, 1"
              />
            </label>
            <label className="field">
              <span>Chuỗi phím sáng đèn fx-880 (cách nhau dấu phẩy)</span>
              <input
                value={keys880Raw}
                onChange={(e) => setKeys880Raw(e.target.value)}
                placeholder="menu, 6, 1"
              />
            </label>
          </div>

          {(testKeys580.length > 0 || testKeys880.length > 0) ? (
            <div className="row-actions" style={{ flexWrap: "wrap" }}>
              {testKeys580.length > 0 ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => sendCasioHighlight(testKeys580, { model: "580", label: title || "Thử phím fx-580VN X" })}
                >
                  ✨ Thử đèn dẫn phím 580 ({testKeys580.length} phím)
                </button>
              ) : null}
              {testKeys880.length > 0 ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => sendCasioHighlight(testKeys880, { model: "880", label: title || "Thử phím fx-880BTG" })}
                >
                  ✨ Thử đèn dẫn phím 880 ({testKeys880.length} phím)
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Đáp số đối chiếu (hỗ trợ LaTeX)</span>
              <textarea
                rows={2}
                value={expectedTex}
                onChange={(e) => setExpectedTex(e.target.value)}
                placeholder="Vd: $x = 2,\\; y = 1$"
              />
            </label>
            <label className="field">
              <span>Mẹo nhớ &amp; Lưu ý tránh bẫy SGK (hỗ trợ LaTeX)</span>
              <textarea
                rows={2}
                value={tipTex}
                onChange={(e) => setTipTex(e.target.value)}
                placeholder="Vd: Nhớ phân biệt $\\sigma_x$ với $s_x$, hoặc không chép Q1/Med/Q3 từ MENU 6 cho bảng ghép nhóm..."
              />
            </label>
          </div>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Video hướng dẫn ngắn từ Kho video (tuỳ chọn)</span>
              <select
                value={videoId ?? ""}
                onChange={(e) => setVideoId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">— Không gắn video —</option>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    #{v.id} · {v.title}
                  </option>
                ))}
              </select>
            </label>

            {isOwner ? (
              <div className="casio-skill-owner-box">
                <label className="field">
                  <span>Tầng quyền truy cập</span>
                  <select
                    value={accessTier}
                    onChange={(e) => {
                      const next = e.target.value as CasioAccessTier;
                      setAccessTier(next);
                    }}
                  >
                    <option value="storefront">🏠 Mặt tiền (Khách xem miễn phí)</option>
                    <option value="free_member">📘 Thành viên Free (Đăng nhập miễn phí)</option>
                    <option value="plus">⚡ Học Tốt Plus (Trả phí / 1 bài miễn phí mỗi ngày)</option>
                  </select>
                </label>
                <div className="casio-skill-form-grid" style={{ marginTop: 8 }}>
                  <label className="field">
                    <span>Khối lớp (10 / 11 / 12)</span>
                    <select value={gradeNum} onChange={(e) => setGradeNum(e.target.value)}>
                      <option value="">Tự nhận diện</option>
                      <option value="10">Lớp 10</option>
                      <option value="11">Lớp 11</option>
                      <option value="12">Lớp 12</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Số chương SGK (1–12)</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={chapterNum}
                      onChange={(e) => setChapterNum(e.target.value)}
                      placeholder="Vd: 1"
                    />
                  </label>
                </div>
                <label className="field" style={{ marginTop: 8 }}>
                  <span>Thứ tự hiển thị (nhỏ lên trước)</span>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
              </div>
            ) : null}
          </div>

          {previewOpen ? (
            <div className="casio-skill-preview">
              <b>Xem trước hiển thị công thức:</b>
              <div className="casio-lab-prompt" style={{ marginTop: 6 }}>
                <MathText>{promptTex || "(Chưa nhập đề bài)"}</MathText>
              </div>
              {steps580Tex ? (
                <CasioStepsChips label="fx-580VN X" stepsTex={steps580Tex} />
              ) : null}
              {steps880Tex ? (
                <CasioStepsChips label="fx-880BTG" stepsTex={steps880Tex} />
              ) : null}
              {expectedTex ? (
                <div className="casio-lab-answer">
                  <b>Đáp số:</b> <MathText>{expectedTex}</MathText>
                </div>
              ) : null}
              {tipTex ? (
                <div className="casio-lab-tip">
                  💡 <MathText>{tipTex}</MathText>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="submit" className="primary" disabled={saveMut.isPending}>
              {saveMut.isPending ? "Đang lưu…" : editingId ? "Lưu thay đổi" : "Lưu bài tập nền"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
            >
              Hủy
            </button>
          </div>
        </form>
      ) : null}

      {list.isLoading ? (
        <p className="form-note">Đang tải danh sách bài tập nền bấm máy…</p>
      ) : skills.length === 0 ? (
        <p className="form-note">Chưa có bài tập nền nào. Bấm "+ Thêm bài tập nền bấm máy" để tạo bài đầu tiên.</p>
      ) : (
        <div className="casio-skills-admin-grid">
          {skills.map((skill) => {
            const editable = canManageSkill(skill);
            const tier: CasioAccessTier =
              skill.accessTier ?? (skill.showOnStorefront ? "storefront" : "free_member");
            const tierChipLabel =
              tier === "storefront"
                ? `🏠 Mặt tiền (#${skill.sortOrder})`
                : tier === "plus"
                  ? "⚡ Học Tốt Plus"
                  : "📘 Thành viên Free";
            const tierChipClass =
              tier === "storefront"
                ? "casio-tier-storefront"
                : tier === "plus"
                  ? "casio-tier-plus"
                  : "casio-tier-free";
            return (
              <article key={skill.id} className={`casio-skill-admin-card${tier === "storefront" ? " is-storefront" : ""}`}>
                <div className="casio-skill-admin-top">
                  <div className="casio-lab-card-head" style={{ marginBottom: 0 }}>
                    <span className={`library-chip ${tierChipClass}`}>{tierChipLabel}</span>
                    {skill.grade ? <span className="library-chip">Toán {skill.grade}{skill.chapterNumber ? ` · Ch.${skill.chapterNumber}` : ""}</span> : null}
                    <span className="library-chip">{typeof skill.topic === "string" && (skill.topic.includes("$") || skill.topic.includes("\\")) ? <MathText>{skill.topic}</MathText> : skill.topic}</span>
                    {skill.badge ? <span className="library-chip">{typeof skill.badge === "string" && (skill.badge.includes("$") || skill.badge.includes("\\")) ? <MathText>{skill.badge}</MathText> : skill.badge}</span> : null}
                    <span className="library-chip">🔗 {skill.linkedQuestionCount} câu tham chiếu</span>
                  </div>
                  <code className="casio-skill-code">{skill.code}</code>
                </div>

                <h3 style={{ margin: "6px 0 4px" }}><MathText>{skill.title}</MathText></h3>
                <div className="casio-lab-prompt">
                  <MathText>{skill.promptTex}</MathText>
                </div>
                {skill.steps580Tex ? (
                  <CasioStepsChips label="fx-580VN X" stepsTex={skill.steps580Tex} />
                ) : null}
                {skill.tipTex ? (
                  <div className="casio-lab-tip">
                    💡 <MathText>{skill.tipTex}</MathText>
                  </div>
                ) : null}

                {isOwner ? (
                  <div className="casio-admin-tier-group" role="group" aria-label={`Phân tầng quyền cho ${skill.title}`}>
                    <span className="form-note" style={{ margin: 0 }}>Tầng quyền:</span>
                    {(
                      [
                        { id: "storefront" as const, label: "🏠 Mặt tiền" },
                        { id: "free_member" as const, label: "📘 Thành viên Free" },
                        { id: "plus" as const, label: "⚡ Học Tốt Plus" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={tier === opt.id ? "primary" : "secondary"}
                        disabled={setTierMut.isPending || tier === opt.id}
                        onClick={() => setTierMut.mutate({ skill, nextTier: opt.id })}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="row-actions" style={{ marginTop: 8, flexWrap: "wrap" }}>
                  {skill.keys580.length > 0 ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => sendCasioHighlight(skill.keys580, { model: "580", label: skill.title })}
                    >
                      ✨ Thử phím 580
                    </button>
                  ) : null}
                  <ShareFrameButton
                    type="casio"
                    slug={skill.code}
                    calc="580"
                    title={skill.title}
                    subtitle={skill.topic}
                    stemTex={skill.promptTex}
                    compact
                  />
                  {editable ? (
                    <>
                      <button type="button" className="secondary" onClick={() => openEdit(skill)}>
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="text-button danger"
                        disabled={deleteMut.isPending}
                        onClick={() => {
                          if (window.confirm(`Xóa bài tập nền "${skill.title}"? Các câu hỏi trong ngân hàng sẽ giữ nguyên nội dung, chỉ ngừng hiển thị tham chiếu mã này.`)) {
                            deleteMut.mutate(skill.id);
                          }
                        }}
                      >
                        Xóa
                      </button>
                    </>
                  ) : (
                    <span className="form-note">Bài chuẩn chung (chỉ Admin chỉnh sửa)</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
