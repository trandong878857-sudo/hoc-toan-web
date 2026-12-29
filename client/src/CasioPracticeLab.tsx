import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
  setActiveCasioShareContext,
  useCasioEnabled,
  type CasioModel,
} from "./CasioDrawer";
import { ShareFrameButton } from "./ShareFrameButton";
import {
  buildCasioCalculators,
  CasioKeyStrip,
  CasioStepsChips,
  resolveActiveCalculator,
  useCasioSkillsCatalog,
  type CasioAccessTier,
  type CasioCalculators,
} from "./CasioSkillReferenceCard";
import { MathText } from "./MathText";
import { EditableSiteBlock, siteBlockInfo, useSiteContent } from "./SiteBlocks";
import { getPreferredCasioModel, setPreferredCasioModel } from "./StudentCasioHub";
import { openStudentPlusModal } from "./StudentPlusModal";
import { toast } from "./Toast";

interface PracticeDrillCard {
  id: string;
  topic: string;
  badge: string;
  title: string;
  grade: number | null;
  chapterNumber: number | null;
  accessTier: CasioAccessTier;
  locked: boolean;
  lockReason: "login_required" | "plus_required" | null;
  unlockedToday: boolean;
  previewStepTex: string;
  promptTex: string;
  // Dữ liệu V2 theo đời máy (parse từ calculatorsJson):
  // calculators[activeModel] với 580 -> fx580vnx, 880 -> fx880btg,
  // vinacal680ex_plus là khe chờ dữ liệu (null).
  calculators: CasioCalculators;
  expectedTex: string;
  tip: string;
  videoTitle?: string | null;
  certaintyLevel?: "exact" | "heuristic_warning";
  disclaimerShort?: string;
  disclaimerTex?: string;
}

/** Cắt bỏ tiền tố cảnh báo lặp có sẵn trong DB cũ trước khi gắn nhãn đỏ của thẻ bấm máy. */
export function stripCasioDisclaimerPrefix(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/^Cảnh\s+báo\s+giới\s+hạn\s*(?:\\?&|và)\s*miễn\s+trừ\s+sư\s+phạm\s*:\s*/i, "")
    .trim();
}

/** Chuẩn hóa hộp mẹo màu vàng theo đúng đời máy đang chọn (580 vs 880) và xóa câu lặp SGK. */
export function formatCasioTipForModel(rawTip: string, model: CasioModel): string {
  const cleaned = String(rawTip ?? "")
    .replace(/\s*✓\s*Phép tính chính xác chuẩn SGK\.?\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleaned) return "";
  if (model !== "880") return cleaned;
  return cleaned
    .replace(/ALPHA\s*(?:\+|→)\s*(?:\)|X\b)/gi, "phím biến x (riêng trên fx-880BTG)")
    .replace(/ALPHA\s*(?:\+|→)\s*(?:CALC|=)/gi, "SHIFT + ( (dấu =)")
    .replace(/SHIFT\s*(?:\+|→)\s*CALC/gi, "HOME → Equation → Solver")
    .replace(/SHIFT\s+SOLVE/gi, "HOME → Equation → Solver")
    .replace(/SHIFT\s*(?:\+|→)\s*MENU/gi, "SETTINGS")
    .replace(/MENU\s*(?:→|\+)?\s*9\b/gi, "HOME → Equation")
    .replace(/MENU\s*(?:→|\+)?\s*8\b/gi, "HOME → Table")
    .replace(/MENU\s*(?:→|\+)?\s*6\b/gi, "HOME → Statistics")
    .replace(/MENU\s*(?:→|\+)?\s*5\b/gi, "HOME → Vector")
    .replace(/MENU\s*(?:→|\+)?\s*4\b/gi, "HOME → Matrix")
    .replace(/MENU\s*(?:→|\+)?\s*2\b/gi, "HOME → Complex")
    .replace(/MENU\s*(?:→|\+)?\s*1\b/gi, "HOME → Calculate")
    .replace(/MENU\s*(?:→|\+)?\s*A\b/g, "HOME → Inequality")
    .replace(/S\s*(?:⇔|<=>|↔)\s*D/gi, "FORMAT")
    .replace(/\bOPTN\b/g, "TOOLS")
    .replace(/\bSTO\b/g, "VARIABLE");
}

function resolveCardKeys(card: PracticeDrillCard, model: CasioModel): string[] {
  const { calculator } = resolveActiveCalculator(card.calculators, model);
  return calculator?.keys ?? [];
}

const FALLBACK_PRACTICE_CARDS: PracticeDrillCard[] = [
  {
    id: "he-phuong-trinh-menu-9",
    topic: "Chuyên đề 1 · Phương trình & Hệ PT",
    badge: "MENU 9 · Equation",
    title: "Giải nhanh hệ phương trình bậc nhất 2 ẩn",
    grade: 10,
    chapterNumber: 2,
    accessTier: "storefront",
    locked: false,
    lockReason: null,
    unlockedToday: false,
    previewStepTex: "",
    promptTex: "Giải hệ phương trình $\\begin{cases} 2x + 3y = 7 \\\\ x - y = 1 \\end{cases}$ và kiểm tra nghiệm $(x; y)$.",
    calculators: {
      fx580vnx: { calculatorId: "fx580vnx", displayName: "Casio fx-580VN X", keys: ["menu", "9", "1", "2"], stepsTex: "MENU → 9 → 1 → 2 → nhập lần lượt $2, 3, 7, 1, -1, 1$ → nhấn `=`.", videoUrl: null },
      fx880btg: { calculatorId: "fx880btg", displayName: "Casio fx-880BTG", keys: ["menu", "9", "1", "2"], stepsTex: "HOME → Equation → Hệ PT 2 ẩn → nhập hệ số $2, 3, 7, 1, -1, 1$ → nhấn `EXE`.", videoUrl: null },
      vinacal680ex_plus: null,
    },
    expectedTex: "$x = 2,\\; y = 1$",
    tip: "Trong phòng thi trắc nghiệm, dùng MENU 9 giúp tránh nhầm dấu khi cộng đại số.",
  },
  {
    id: "table-gtln-gtnn-menu-8",
    topic: "Chuyên đề 2 · Bảng giá trị Table",
    badge: "MENU 8 · Table",
    title: "Tìm GTLN – GTNN của hàm bậc ba trên đoạn",
    grade: 12,
    chapterNumber: 1,
    accessTier: "storefront",
    locked: false,
    lockReason: null,
    unlockedToday: false,
    previewStepTex: "",
    promptTex: "Tìm giá trị lớn nhất và nhỏ nhất của $f(x) = x^3 - 3x + 1$ trên đoạn $[-2; 2]$ bằng bảng giá trị Table.",
    calculators: {
      fx580vnx: { calculatorId: "fx580vnx", displayName: "Casio fx-580VN X", keys: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"], stepsTex: "MENU → 8 → nhập $x^3 - 3x + 1$ → `=` → Start $= -2$, End $= 2$, Step $= 0.5$ → `=`.", videoUrl: null },
      fx880btg: { calculatorId: "fx880btg", displayName: "Casio fx-880BTG", keys: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"], stepsTex: "HOME → Table → nhập $f(x) = x^3 - 3x + 1$ → đặt miền $[-2; 2]$, bước $0.5$ → `EXE`.", videoUrl: null },
      vinacal680ex_plus: null,
    },
    expectedTex: "$\\max_{[-2;2]} f(x) = 3$ (tại $x=-1$ hoặc $x=2$), $\\min_{[-2;2]} f(x) = -1$ (tại $x=1$ hoặc $x=-2$).",
    tip: "Mẹo chia bước nhảy: đặt $\\text{Step} = \\dfrac{\\text{End} - \\text{Start}}{20}$ để quét mượt toàn đoạn.",
  },
  {
    id: "tk-trung-binh-phuong-sai",
    topic: "Chuyên đề 3 · Thống kê mẫu ghép nhóm (SGK 11–12)",
    badge: "MENU 6 · Statistics",
    title: "Tính số trung bình, phương sai và độ lệch chuẩn",
    grade: 11,
    chapterNumber: 3,
    accessTier: "storefront",
    locked: false,
    lockReason: null,
    unlockedToday: false,
    previewStepTex: "",
    promptTex: "Cho bảng tần số ghép nhóm: $[10; 20)$ tần số $4$; $[20; 30)$ tần số $6$; $[30; 40)$ tần số $10$. Tính số trung bình $\\bar{x}$, phương sai $\\sigma_x^2$ và độ lệch chuẩn $\\sigma_x$.",
    calculators: {
      fx580vnx: { calculatorId: "fx580vnx", displayName: "Casio fx-580VN X", keys: ["shift", "menu", "cursor-down", "3", "1", "menu", "6", "1"], stepsTex: "Bước 1 (Bật cột tần số): SHIFT → MENU → ▼ → 3 (Thống kê) → 1 (Mở/On). Bước 2: MENU → 6 → 1 (1-Variable) → nhập giá trị đại diện $c_i$ ($15; 25; 35$) vào cột $x$ và tần số $n_i$ ($4; 6; 10$) vào cột Freq → AC → OPTN → 2.", videoUrl: null },
      fx880btg: { calculatorId: "fx880btg", displayName: "Casio fx-880BTG", keys: ["menu", "6", "1"], stepsTex: "HOME → Statistics → 1-Variable → bấm TOOLS → Tần số bật (Frequency) → Mở (On) → nhập cột $x$ ($15; 25; 35$) và Freq ($4; 6; 10$) → nhấn `EXE` chọn 1-Var Results.", videoUrl: null },
      vinacal680ex_plus: null,
    },
    expectedTex: "$\\bar{x} = 28$, $\\sigma_x^2 = 56$, $\\sigma_x \\approx 7{,}48$.",
    tip: "Với bảng ghép nhóm Lớp 11–12, nhớ nhập giá trị đại diện $c_i = \\dfrac{a_i + b_i}{2}$ ở cột $x$; khi đọc kết quả lấy $\\sigma_x$ (độ lệch chuẩn mẫu không hiệu chỉnh theo SGK GDPT 2018), tránh nhầm với $s_x$.",
  },
  {
    id: "tk-tu-phan-vi-mot-ghep-nhom",
    topic: "Chuyên đề 4 · Thống kê mẫu ghép nhóm (SGK 11–12)",
    badge: "CALC · Công thức SGK",
    title: "Tìm tứ phân vị Q1, Q2, Q3 và Mốt mẫu ghép nhóm",
    grade: 12,
    chapterNumber: 3,
    accessTier: "storefront",
    locked: false,
    lockReason: null,
    unlockedToday: false,
    previewStepTex: "",
    promptTex: "Với bảng ghép nhóm $n = 20$: $[10; 20)$ tần số $4$; $[20; 30)$ tần số $6$; $[30; 40)$ tần số $10$. Tính tứ phân vị thứ ba $Q_3$ và mốt $M_o$ theo đúng công thức SGK.",
    calculators: {
      fx580vnx: { calculatorId: "fx580vnx", displayName: "Casio fx-580VN X", keys: ["menu", "1", "3", "0", "add", "fraction", "1", "5", "subtract", "1", "0", "cursor-down", "1", "0", "cursor-right", "multiply", "1", "0", "equals"], stepsTex: "Không chép $Q_1, \\text{Med}, Q_3$ trong MENU 6! Xác định nhóm chứa $Q_3$ là $[30; 40)$ vì $\\dfrac{3n}{4} = 15$ vượt tần số tích lũy trước $C = 10$. Vào MENU → 1 nhập công thức $A + \\dfrac{B - C}{D} \\cdot E$ rồi bấm CALC: $A = 30, B = 15, C = 10, D = 10, E = 10$ → `=`.", videoUrl: null },
      fx880btg: { calculatorId: "fx880btg", displayName: "Casio fx-880BTG", keys: ["menu", "1", "3", "0", "add", "fraction", "1", "5", "subtract", "1", "0", "cursor-down", "1", "0", "cursor-right", "multiply", "1", "0", "equals"], stepsTex: "Không chép $Q_1, \\text{Med}, Q_3$ trong Statistics! Vào HOME → Calculate, nhập $30 + \\dfrac{15 - 10}{10} \\cdot 10$ (hoặc công thức $Q_k$ chuẩn SGK) rồi nhấn `EXE`.", videoUrl: null },
      vinacal680ex_plus: null,
    },
    expectedTex: "$Q_3 = 30 + \\dfrac{15 - 10}{10} \\cdot 10 = 35$; nhóm chứa mốt là $[30; 40)$ nên $M_o = 30 + \\dfrac{10 - 6}{(10 - 6) + (10 - 0)} \\cdot 10 \\approx 32{,}86$.",
    tip: "TUYỆT ĐỐI KHÔNG chép $Q_1, \\text{Med}, Q_3$ từ màn hình MENU 6 cho bảng ghép nhóm (vì máy tính coi dữ liệu là rời rạc tại $c_i$). Phải dùng công thức nội suy SGK: $Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)$.",
  },
];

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

export function CasioPracticeLab({
  onBackHome,
  onOpenLibrary,
  editable = false,
  isOwner = false,
  onManageSkills,
  studentSession,
  studentCode,
  isStudentLoggedIn = false,
  onBackToStudentPortal,
}: {
  onBackHome: () => void;
  onOpenLibrary: () => void;
  editable?: boolean;
  isOwner?: boolean;
  onManageSkills?: () => void;
  studentSession?: string;
  studentCode?: string;
  isStudentLoggedIn?: boolean;
  onBackToStudentPortal?: () => void;
}) {
  const queryClient = useQueryClient();
  const casioVisible = useCasioEnabled();
  const site = useSiteContent();
  const blocks = site.data?.blocks;
  const guideBtnText = siteBlockInfo(blocks, "casioLabGuideBtn").value.trim() || "✨ Hướng dẫn bấm máy";
  const libraryBtnText = siteBlockInfo(blocks, "casioLabLibraryBtn").value.trim() || "📚 Làm thử đề thi thật →";

  const catalog = useCasioSkillsCatalog({
    storefrontOnly: false,
    sessionToken: studentSession || undefined,
    accessCode: studentCode || undefined,
    enabled: casioVisible,
  });

  const [gradeFilter, setGradeFilter] = useState<"all" | "10" | "11" | "12">("all");
  const allCards: PracticeDrillCard[] = useMemo(() => {
    const rows = catalog.data?.skills;
    if (rows && rows.length > 0) {
      return rows.map((row) => ({
        id: row.code,
        topic: row.topic,
        badge: row.badge,
        title: row.title,
        grade: row.grade ?? null,
        chapterNumber: row.chapterNumber ?? null,
        accessTier: row.accessTier ?? (row.showOnStorefront ? "storefront" : "free_member"),
        locked: Boolean(row.locked),
        lockReason: row.lockReason ?? null,
        unlockedToday: Boolean(row.unlockedToday),
        previewStepTex: row.previewStepTex ?? "",
        promptTex: row.promptTex,
        calculators: buildCasioCalculators(row),
        expectedTex: row.expectedTex,
        tip: row.tipTex,
        videoTitle: row.videoTitle,
        certaintyLevel: row.certaintyLevel,
        disclaimerShort: row.disclaimerShort,
        disclaimerTex: row.disclaimerTex,
      }));
    }
    return FALLBACK_PRACTICE_CARDS;
  }, [catalog.data?.skills]);

  const cards = useMemo(() => {
    if (gradeFilter === "all") return allCards;
    const g = Number(gradeFilter);
    return allCards.filter((c) => c.grade === g);
  }, [allCards, gradeFilter]);

  const remainingFreeUnlocksToday = catalog.data?.remainingFreeUnlocksToday ?? 0;

  const unlockMutation = useMutation({
    mutationFn: (code: string) =>
      api.unlockCasioSkillForToday({
        code,
        sessionToken: studentSession || undefined,
        accessCode: studentCode || undefined,
      }),
    onSuccess: (res) => {
      if (res.unlocked) {
        toast.success("Đã mở bài hướng dẫn bấm máy hôm nay!", "Em có thể xem trọn video 580 & 880 và bật đèn dẫn phím ngay bây giờ.");
        void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
        void queryClient.invalidateQueries({ queryKey: ["student-review-hub"] });
      } else {
        openStudentPlusModal("Hôm nay em đã dùng hết lượt mở thử miễn phí bài hướng dẫn bấm máy Plus.");
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("NEED_PLUS_UPGRADE")) {
        openStudentPlusModal("Hôm nay em đã dùng hết lượt mở thử miễn phí bài hướng dẫn bấm máy Plus.");
        return;
      }
      toast.error(msg);
    },
  });

  const [model, setModelState] = useState<CasioModel>(() => getPreferredCasioModel());
  const setModel = useCallback((next: CasioModel) => {
    setModelState(next);
    setPreferredCasioModel(next);
  }, []);
  const [viewMode, setViewMode] = useState<"fit" | "scroll">("fit");
  // W9-2 (R41-089): Công tắc "Tự bấm thực hành" cho phép học sinh bấm tự do trên máy ảo 580/880 ngoài kịch bản bước.
  const [freePracticeMode, setFreePracticeMode] = useState<boolean>(false);
  const [activeCardId, setActiveCardId] = useState<string>("");
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [videoOpenIds, setVideoOpenIds] = useState<Record<string, boolean>>({});
  // Bài đã bấm "Hướng dẫn bấm máy": chuyển tab đời máy sẽ tự phát highlight
  // lại bằng dải phím của đời mới (calculators[activeModel].keys).
  const [guidedCardId, setGuidedCardId] = useState<string>("");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const prevModelRef = useRef<CasioModel>(model);
  const pendingReplayRef = useRef<{ cardId: string; model: CasioModel } | null>(null);

  const effectiveActiveId = cards.some((c) => c.id === activeCardId) ? activeCardId : (cards[0]?.id ?? "");

  const postToEmbedded = useCallback((msg: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(msg, window.location.origin);
    } catch {
      // ignore cross-frame init race
    }
  }, []);

  const syncEmbeddedViewport = useCallback(
    (nextViewMode: "fit" | "scroll") => {
      const fire = () => {
        try {
          window.dispatchEvent(new Event("resize"));
        } catch {
          // ignore
        }
        postToEmbedded({
          hocgihocdi: "setViewMode",
          mode: nextViewMode,
          zoom: 1,
          forceResize: true,
        });
      };
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(fire);
      } else {
        fire();
      }
      window.setTimeout(() => {
        postToEmbedded({
          hocgihocdi: "setViewMode",
          mode: nextViewMode,
          zoom: 1,
          forceResize: true,
        });
      }, 180);
      window.setTimeout(() => {
        postToEmbedded({
          hocgihocdi: "setViewMode",
          mode: nextViewMode,
          zoom: 1,
          forceResize: true,
        });
      }, 450);
    },
    [postToEmbedded],
  );

  useEffect(() => {
    syncEmbeddedViewport(viewMode);
  }, [model, viewMode, syncEmbeddedViewport]);

  const sendHighlightToEmbedded = useCallback(
    (keys: string[]) => {
      if (keys.length === 0) return;
      postToEmbedded({ bitex: "hello", id: Date.now() });
      window.setTimeout(() => {
        postToEmbedded({ bitex: "highlight", id: Date.now(), keys });
      }, 120);
    },
    [postToEmbedded],
  );

  // Chuyển tab 580 <-> 880: dải phím/steps/video tự đổi theo
  // calculators[activeModel]; nếu đã hướng dẫn một bài (và không ở chế độ Tự bấm thực hành)
  // thì phát highlight lại trên đời máy mới.
  useEffect(() => {
    if (prevModelRef.current === model) return;
    prevModelRef.current = model;
    if (freePracticeMode) return;
    const card = cards.find((c) => c.id === guidedCardId);
    if (!card) return;
    const keys = resolveCardKeys(card, model);
    if (keys.length === 0) return;
    pendingReplayRef.current = { cardId: card.id, model };
    const t = window.setTimeout(() => {
      if (pendingReplayRef.current?.model === model) {
        pendingReplayRef.current = null;
        sendHighlightToEmbedded(keys);
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [model, cards, guidedCardId, freePracticeMode, sendHighlightToEmbedded]);

  const handleToggleFreePractice = () => {
    setFreePracticeMode((prev) => {
      const next = !prev;
      if (next) {
        postToEmbedded({ bitex: "highlight", id: Date.now(), keys: [] });
        toast.info(
          "Đã bật Tự bấm thực hành",
          `Em có thể bấm tự do trên máy ảo ${model === "880" ? "fx-880BTG" : "fx-580VN X"} ngoài kịch bản từng bước.`,
        );
      }
      return next;
    });
  };

  const handleGuideCard = (card: PracticeDrillCard) => {
    setFreePracticeMode(false);
    setActiveCardId(card.id);
    setGuidedCardId(card.id);
    setActiveCasioShareContext({ slug: card.id, title: card.title });
    const activeKeys = resolveCardKeys(card, model);
    // W9-2 (R41-088): Không mở CasioDrawer thứ 2 trên /luyen-bam-may; cuộn mượt tới máy ảo nhúng sẵn trên trang và phát đèn dẫn phím.
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    sendHighlightToEmbedded(activeKeys);
  };

  if (!casioVisible) {
    return (
      <section className="casio-lab-page" aria-label="Phòng bấm máy & Video">
        <div className="data-panel" style={{ maxWidth: 640, margin: "32px auto", textAlign: "center" }}>
          <h1>🧮 Phòng bấm máy &amp; Video tạm ẩn</h1>
          <p className="form-note">
            Quản trị viên hiện đang tạm tắt công cụ Máy tính cầm tay. Em vẫn có thể vào Thư viện đề thi để luyện đề miễn phí nhé!
          </p>
          <div className="row-actions" style={{ justifyContent: "center", marginTop: 14 }}>
            <button type="button" className="primary" onClick={onOpenLibrary}>
              Vào Thư viện đề thi →
            </button>
            <button type="button" className="secondary" onClick={onBackHome}>
              ← Về trang chính
            </button>
          </div>
        </div>
      </section>
    );
  }

  const activeCard = cards.find((c) => c.id === effectiveActiveId) ?? cards[0];
  const activeStage = activeCard && !activeCard.locked
    ? resolveActiveCalculator(activeCard.calculators, model)
    : null;
  const canShowManageBtn = (isOwner || editable || Boolean(catalog.data?.isOwner)) && Boolean(onManageSkills);

  return (
    <section className="casio-lab-page" aria-label="Phòng bấm máy & Video 580 và 880">
      <div className="public-showcase-top">
        <div className="row-actions" style={{ gap: 8, flexWrap: "wrap" }}>
          {isStudentLoggedIn && onBackToStudentPortal ? (
            <button type="button" className="secondary" onClick={onBackToStudentPortal}>
              ← Quay về Cổng học tập
            </button>
          ) : (
            <button type="button" className="text-button" onClick={onBackHome}>
              ← Về trang chính
            </button>
          )}
        </div>
        <div className="public-showcase-top-actions">
          {canShowManageBtn ? (
            <button
              type="button"
              className="secondary"
              onClick={onManageSkills}
              title="Mở Ngân hàng câu hỏi → Bài tập nền bấm máy để thêm, sửa hoặc chọn bài hiển thị ngoài Mặt tiền"
            >
              ⚙ Quản lý danh sách bài nền
            </button>
          ) : null}
          <button type="button" className="primary" onClick={onOpenLibrary}>
            <EditableSiteBlock blockKey="casioLabLibraryBtn" blocks={blocks} editable={editable} as="span" multiline={false} showToggle={false} />
          </button>
        </div>
      </div>

      <header className="public-showcase-hero">
        <EditableSiteBlock blockKey="casioLabKicker" blocks={blocks} editable={editable} as="span" className="public-showcase-kicker" multiline={false} />
        <EditableSiteBlock blockKey="casioLabTitle" blocks={blocks} editable={editable} as="h1" multiline={false} />
        <EditableSiteBlock blockKey="casioLabIntro" blocks={blocks} editable={editable} as="p" />
        <p className="form-note" style={{ marginTop: 6 }} data-casio-scope-note="true">
          Kho đầy đủ <strong>{allCards.length} thẻ đôi ({allCards.length * 2} tệp 580/880)</strong> · Khách xem thử miễn phí{" "}
          <strong>
            {allCards.filter((c) => !c.locked).length || Math.min(6, allCards.length)} bài đôi (
            {(allCards.filter((c) => !c.locked).length || Math.min(6, allCards.length)) * 2} tệp)
          </strong>
          .
        </p>
        <div className="student-casio-grade-bar" role="tablist" aria-label="Lọc bài hướng dẫn bấm máy theo khối" style={{ marginTop: 10 }}>
          {(["all", "10", "11", "12"] as const).map((g) => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={gradeFilter === g}
              className={gradeFilter === g ? "active" : ""}
              onClick={() => setGradeFilter(g)}
            >
              {g === "all" ? `Tất cả (${allCards.length})` : `Toán ${g}`}
            </button>
          ))}
        </div>
        {editable ? (
          <div style={{ marginTop: 6 }}>
            <small className="form-note">Nhãn nút trên từng chuyên đề: </small>
            <EditableSiteBlock blockKey="casioLabGuideBtn" blocks={blocks} editable={editable} as="span" multiline={false} showToggle={false} />
          </div>
        ) : null}
      </header>

      <div className="casio-lab-grid">
        {/* Cột trái: Danh sách bài tập nền SGK tải động từ CSDL */}
        <div className="casio-lab-cards" role="list">
          {cards.map((card) => {
            const isActive = card.id === effectiveActiveId;
            const revealed = Boolean(revealedIds[card.id]);
            const videoOpen = Boolean(videoOpenIds[card.id]);
            const { activeModel, calculator } = resolveActiveCalculator(card.calculators, model);
            const otherCalculator =
              card.calculators[model === "580" ? "fx880btg" : "fx580vnx"];
            const stepsTex = calculator?.stepsTex || otherCalculator?.stepsTex || "";
            const videoUrl = calculator?.videoUrl ?? null;
            const formattedTip = formatCasioTipForModel(card.tip, model);
            const tierBadge =
              card.accessTier === "plus"
                ? { label: card.unlockedToday ? "🎁 Đã mở hôm nay" : "⚡ Học Tốt Plus", cls: "casio-tier-plus" }
                : card.accessTier === "free_member"
                  ? { label: "📘 Thành viên Free", cls: "casio-tier-free" }
                  : { label: "🏠 Trải nghiệm ngay", cls: "casio-tier-storefront" };
            return (
              <article
                key={card.id}
                role="listitem"
                className={`casio-lab-card${isActive ? " is-active" : ""}${card.locked ? " is-locked" : ""}`}
              >
                <div className="casio-lab-card-head">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                    <span className={`library-chip ${tierBadge.cls}`}>{tierBadge.label}</span>
                    {card.grade ? <span className="library-chip">Toán {card.grade}</span> : null}
                    <span className="library-chip strong">{typeof card.topic === "string" && (card.topic.includes("$") || card.topic.includes("\\")) ? <MathText>{card.topic}</MathText> : card.topic}</span>
                    {card.badge ? <span className="library-chip">{typeof card.badge === "string" && (card.badge.includes("$") || card.badge.includes("\\")) ? <MathText>{card.badge}</MathText> : card.badge}</span> : null}
                  </div>
                  <ShareFrameButton
                    type="casio"
                    slug={card.id}
                    calc={model}
                    title={card.title}
                    subtitle={card.topic}
                    stemTex={card.promptTex}
                    compact
                  />
                </div>
                <h2><MathText>{card.title}</MathText></h2>
                <div className="casio-lab-prompt">
                  <MathText>{card.promptTex}</MathText>
                </div>

                {card.locked ? (
                  <div className="casio-locked-card-body">
                    {card.previewStepTex ? (
                      <div className="casio-preview-step-box">
                        <b>Định hướng bước 1:</b> <MathText>{card.previewStepTex}</MathText>
                      </div>
                    ) : null}
                    <div className="casio-lock-cta-box">
                      {card.lockReason === "login_required" ? (
                        <>
                          <p className="form-note" style={{ margin: 0 }}>
                            Đăng nhập tài khoản học sinh miễn phí để mở trọn video hướng dẫn 2 đời máy 580 &amp; 880 và đèn dẫn phím.
                          </p>
                          <div className="row-actions" style={{ flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="primary"
                              onClick={() => window.location.assign("/?auth=login")}
                            >
                              🔓 Đăng nhập miễn phí để mở video &amp; đèn dẫn phím
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="form-note" style={{ margin: 0 }}>
                            Chuyên đề thuộc bộ Tuyệt kỹ Bấm máy Thực chiến (Học Tốt Plus).
                          </p>
                          <div className="row-actions" style={{ flexWrap: "wrap" }}>
                            {isStudentLoggedIn && remainingFreeUnlocksToday > 0 ? (
                              <button
                                type="button"
                                className="primary"
                                disabled={unlockMutation.isPending}
                                onClick={() => unlockMutation.mutate(card.id)}
                              >
                                {unlockMutation.isPending
                                  ? "Đang mở…"
                                  : `🎁 Mở miễn phí hôm nay (còn ${remainingFreeUnlocksToday})`}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={isStudentLoggedIn && remainingFreeUnlocksToday > 0 ? "secondary" : "primary"}
                              onClick={() => {
                                if (isStudentLoggedIn) {
                                  openStudentPlusModal("Mở trọn bộ hướng dẫn bấm máy Thực chiến cùng Học Tốt Plus.");
                                } else {
                                  window.location.assign("/?auth=login");
                                }
                              }}
                            >
                              {isStudentLoggedIn ? "⚡ Mở khóa với Học Tốt Plus" : "🔓 Đăng nhập để mở thử 1 bài miễn phí/ngày"}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <CasioStepsChips
                      label={`Thao tác ${model === "580" ? "fx-580VN X" : "fx-880BTG"}`}
                      stepsTex={stepsTex}
                    />
                    {isActive ? (
                      <CasioKeyStrip keys={calculator?.keys ?? []} activeModel={activeModel} />
                    ) : null}
                    {card.certaintyLevel === "heuristic_warning" && (card.disclaimerShort || card.disclaimerTex) ? (
                      <div className="casio-lab-disclaimer" role="alert">
                        <b>⚠️ Cảnh báo giới hạn của phép bấm dò:</b>{" "}
                        <MathText>{stripCasioDisclaimerPrefix(card.disclaimerTex || card.disclaimerShort || "")}</MathText>
                      </div>
                    ) : null}
                    {formattedTip ? (
                      <div className="casio-lab-tip" data-casio-tip-model={model}>
                        <b>💡 Mẹo {model === "880" ? "fx-880BTG" : "fx-580VN X"}:</b>{" "}
                        <MathText>{formattedTip}</MathText>
                      </div>
                    ) : null}
                    {revealed && card.expectedTex ? (
                      <div className="casio-lab-answer">
                        <b>Đáp số:</b> <MathText>{card.expectedTex}</MathText>
                      </div>
                    ) : null}
                    {videoOpen && videoUrl ? (() => {
                      const yt = youtubeEmbedUrl(videoUrl);
                      return (
                        <div className="casio-ref-section" style={{ marginTop: 8 }}>
                          {yt ? (
                            <iframe
                              key={`${card.id}-${activeModel}`}
                              src={yt}
                              title={card.videoTitle ?? card.title}
                              className="casio-lab-video"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          ) : (
                            <CasioLabInlineVideo
                              key={`${card.id}-${activeModel}`}
                              src={videoUrl}
                              title={card.videoTitle ?? card.title}
                            />
                          )}
                        </div>
                      );
                    })() : null}
                    <div className="row-actions" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => handleGuideCard(card)}
                      >
                        {guideBtnText}
                      </button>
                      {card.expectedTex ? (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                          }
                        >
                          {revealed ? "Ẩn đáp số" : "Xem đáp số"}
                        </button>
                      ) : null}
                      {videoUrl ? (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() =>
                            setVideoOpenIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                          }
                        >
                          {videoOpen ? "Ẩn video" : "🎬 Video bấm máy"}
                        </button>
                      ) : null}
                    </div>
                  </>
                )}
              </article>
            );
          })}

          <div className="data-panel casio-lab-bottom-cta">
            <div>
              <b>Thành thạo bấm máy rồi?</b>
              <p className="form-note" style={{ margin: "4px 0 0" }}>
                Áp dụng ngay vào hàng trăm đề thật của các trường THPT &amp; V-ACT đã được kiểm duyệt trong Thư viện đề thi (có sẵn Casio ngay trong phòng thi).
              </p>
            </div>
            <button type="button" className="primary" onClick={onOpenLibrary}>
              {libraryBtnText}
            </button>
          </div>
        </div>

        {/* Cột phải (sticky trên Desktop): Máy tính Casio đôi chạy song song trực tiếp */}
        <aside ref={stageRef} className="casio-lab-stage" aria-label="Máy tính Casio thực hành trực tiếp">
          <div className="casio-lab-stage-bar">
            <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy Casio thực hành">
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
                title="Đang hoàn thiện bộ giả lập Vinacal 680EX Plus"
              >
                Vinacal · Sắp có
              </button>
            </div>
            <div className="casio-lab-stage-tools">
              <button
                type="button"
                className={`casio-view-chip${freePracticeMode ? " active" : ""}`}
                aria-pressed={freePracticeMode}
                data-free-practice-toggle="true"
                onClick={handleToggleFreePractice}
                title="Tắt đèn dẫn phím kịch bản để tự bấm thực hành tự do trên máy ảo fx-580VN X & fx-880BTG"
              >
                <span aria-hidden="true">🎹</span>
                <span>Tự bấm thực hành</span>
              </button>
              <button
                type="button"
                className={`casio-view-chip${viewMode === "fit" ? " active" : ""}`}
                onClick={() => setViewMode("fit")}
                title="Thu gọn trọn thân máy trong khung nhìn"
              >
                <span>Trọn máy</span>
              </button>
              <button
                type="button"
                className={`casio-view-chip${viewMode === "scroll" ? " active" : ""}`}
                onClick={() => setViewMode("scroll")}
                title="Phóng to phím rõ nét, lăn chuột cuộn dọc thân máy"
              >
                <span>Phóng to</span>
              </button>
            </div>
            <small className="casio-vinacal-note">
              Vinacal 680EX Plus đang khóa tạm để hoàn thiện giả lập — hiện hỗ trợ đầy đủ fx-580VN X &amp; fx-880BTG.
            </small>
          </div>

          {freePracticeMode ? (
            <div className="casio-lab-stage-now is-free-practice" role="status">
              <span>Chế độ tự do:</span>{" "}
              <b>Tự bấm thực hành trên {model === "880" ? "fx-880BTG" : "fx-580VN X"} (không khóa theo kịch bản)</b>
            </div>
          ) : activeCard ? (
            <div className="casio-lab-stage-now">
              <div className="casio-lab-stage-title-row">
                <span>Đang luyện:</span> <b><MathText>{activeCard.title}</MathText></b>
              </div>
              {activeCard.promptTex ? (
                <div className="casio-lab-stage-prompt" data-pinned-prompt="true">
                  <b>Đề bài đang bấm:</b> <MathText>{activeCard.promptTex}</MathText>
                </div>
              ) : null}
              {activeStage ? (
                <CasioKeyStrip
                  keys={activeStage.calculator?.keys ?? []}
                  activeModel={activeStage.activeModel}
                />
              ) : null}
            </div>
          ) : null}

          <div className="casio-lab-iframe-wrap">
            <iframe
              key={model}
              ref={iframeRef}
              src={`/casio-proxy/${model}/`}
              title={`Máy tính Casio fx-${model === "580" ? "580VN X" : "880BTG"} trực tiếp`}
              className="casio-lab-iframe"
              onLoad={() => {
                syncEmbeddedViewport(viewMode);
                const pending = pendingReplayRef.current;
                if (pending && pending.model === model) {
                  pendingReplayRef.current = null;
                  const card = cards.find((c) => c.id === pending.cardId);
                  if (card) {
                    const keys = resolveCardKeys(card, model);
                    window.setTimeout(() => sendHighlightToEmbedded(keys), 180);
                  }
                }
              }}
            />
          </div>
        </aside>
      </div>
    </section>
  );
}

const CASIO_VIDEO_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function CasioLabInlineVideo({ src, title }: { src: string; title: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [retryCount, setRetryCount] = useState<number>(0);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);

  const effectiveSrc = useMemo(() => {
    if (retryCount === 0) return src;
    const sep = src.includes("?") ? "&" : "?";
    return `${src}${sep}_retry=${retryCount}`;
  }, [src, retryCount]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed, retryCount]);

  const handleFullscreen = () => {
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const wrap = wrapRef.current;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    if (vid && typeof vid.requestFullscreen === "function") {
      void vid.requestFullscreen().catch(() => {
        if (typeof vid.webkitEnterFullscreen === "function") {
          vid.webkitEnterFullscreen();
        } else if (wrap && typeof wrap.requestFullscreen === "function") {
          void wrap.requestFullscreen().catch(() => undefined);
        }
      });
    } else if (vid?.webkitEnterFullscreen) {
      vid.webkitEnterFullscreen();
    } else if (wrap && typeof wrap.requestFullscreen === "function") {
      void wrap.requestFullscreen().catch(() => undefined);
    }
  };

  return (
    <div ref={wrapRef} className="casio-lab-video-shell">
      {loadFailed ? (
        <div className="video-error-box" role="alert">
          <b>Không tải được video mẫu lúc này</b>
          <span>Kiểm tra kết nối mạng rồi bấm thử tải lại.</span>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setLoadFailed(false);
              setRetryCount((n) => n + 1);
            }}
          >
            ↻ Tải lại video
          </button>
        </div>
      ) : (
        <video
          key={effectiveSrc}
          ref={videoRef}
          src={effectiveSrc}
          aria-label={title}
          controls
          playsInline
          preload="metadata"
          className="casio-lab-video"
          onLoadedMetadata={() => {
            setLoadFailed(false);
            if (videoRef.current) videoRef.current.playbackRate = speed;
          }}
          onError={() => setLoadFailed(true)}
        />
      )}
      <div className="casio-lab-video-controls">
        <div className="video-speed-group" role="group" aria-label="Tốc độ phát video">
          {CASIO_VIDEO_SPEEDS.map((r) => (
            <button
              key={r}
              type="button"
              className={`video-speed-chip${speed === r ? " active" : ""}`}
              onClick={() => setSpeed(r)}
            >
              {r}×
            </button>
          ))}
        </div>
        <button
          type="button"
          className="secondary video-fullscreen-btn"
          onClick={handleFullscreen}
        >
          ⛶ Toàn màn hình
        </button>
      </div>
    </div>
  );
}
