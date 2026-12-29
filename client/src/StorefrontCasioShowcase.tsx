import { useMemo, useRef, useState } from "react";
import { openCasioDrawer, sendCasioHighlight, useCasioEnabled, type CasioModel } from "./CasioDrawer";
import {
  buildCasioCalculators,
  CasioStepsChips,
  resolveActiveCalculator,
  useCasioSkillsCatalog,
  type CasioSkillItem,
} from "./CasioSkillReferenceCard";
import { MathText } from "./MathText";
import { ShareFrameButton } from "./ShareFrameButton";

interface BentoSpotlightSpec {
  id: string;
  gradeBadge: string;
  duration: string;
  tag: string;
  title: string;
  subtitle: string;
  featured?: boolean;
  accent: "indigo" | "amber" | "emerald" | "cyan" | "rose";
  matchKeywords: string[];
  fallbackPrompt: string;
  fallbackSteps580: string;
  fallbackSteps880: string;
  fallbackKeys580: string[];
  fallbackKeys880: string[];
  fallbackExpected: string;
  fallbackTip: string;
}

const BENTO_SPOTLIGHTS: BentoSpotlightSpec[] = [
  {
    id: "mat-cau-4-diem",
    gradeBadge: "Lớp 12",
    duration: "~45s",
    tag: "MENU 9 · Hệ 4 ẩn",
    title: "Mặt cầu qua 4 điểm bằng Hệ 4 ẩn",
    subtitle: "Nhập tọa độ 4 điểm vào hệ bậc nhất 4 ẩn ra ngay tâm $I(a;b;c)$ và bán kính $R$ không cần giải tay.",
    featured: true,
    accent: "indigo",
    matchKeywords: ["mat cau", "4 diem", "he 4 an", "phuong trinh mat cau"],
    fallbackPrompt: "Viết phương trình mặt cầu $(S)$ đi qua 4 điểm $A(1;0;0)$, $B(0;2;0)$, $C(0;0;3)$, $O(0;0;0)$ dạng $x^2+y^2+z^2-2ax-2by-2cz+d=0$.",
    fallbackSteps580: "MENU → 9 → 1 → 4 → nhập 4 phương trình hệ số $(-2x_i, -2y_i, -2z_i, 1, -(x_i^2+y_i^2+z_i^2))$ → nhấn `=` đọc ngay $a, b, c, d$.",
    fallbackSteps880: "HOME → Equation → Simul Equation → 4 Unknowns → nhập hệ số 4 điểm → nhấn `EXE` đọc ngay $a, b, c, d$.",
    fallbackKeys580: ["menu", "9", "1", "4"],
    fallbackKeys880: ["menu", "9", "1", "4"],
    fallbackExpected: "Tâm $I\\left(\\dfrac{1}{2}; 1; \\dfrac{3}{2}\\right)$, $d = 0$, $R = \\dfrac{\\sqrt{14}}{2}$.",
    fallbackTip: "Kiểm tra điều kiện mặt cầu $a^2 + b^2 + c^2 - d > 0$ ngay bằng phép tính thường MENU 1.",
  },
  {
    id: "dao-ham-solve",
    gradeBadge: "Lớp 11–12",
    duration: "~45s",
    tag: "d/dx + SOLVE",
    title: "Đạo hàm d/dx + SOLVE đa điểm mồi",
    subtitle: "Bấm tiếp tuyến song song, cực trị & phương trình đạo hàm bằng nhiều điểm mồi $x_0$ không bỏ sót nghiệm.",
    accent: "amber",
    matchKeywords: ["tiep tuyen", "d/dx", "dao ham", "solve", "diem moi"],
    fallbackPrompt: "Tìm hoành độ tiếp điểm $x_0$ của đồ thị $y = x^3 - 3x + 2$ biết tiếp tuyến song song với đường thẳng $y = 9x - 1$.",
    fallbackSteps580: "MENU → 1 → SHIFT → ∫ (nhập $x^3 - 3x + 2$ tại $x=X$) → ALPHA → = → 9 → SHIFT → CALC (thử mồi $X=5$ rồi $X=-5$) → `=`.",
    fallbackSteps880: "HOME → Equation → Solver → nhập $\\dfrac{d}{dx}(x^3-3x+2)|_{x=X} = 9$ → thử điểm mồi dương & âm → `EXE`.",
    fallbackKeys580: ["menu", "1", "shift", "input-x", "power", "3", "subtract", "3", "input-x", "add", "2"],
    fallbackKeys880: ["menu", "1", "input-x", "power", "3", "subtract", "3", "input-x", "add", "2"],
    fallbackExpected: "$x_0 = 2$ hoặc $x_0 = -2$.",
    fallbackTip: "Luôn thử ít nhất 2–3 điểm mồi (vd $-5; 0; 5$) và kiểm tra lại không trùng tiếp tuyến đã cho.",
  },
  {
    id: "oxyz-vecto",
    gradeBadge: "Lớp 12",
    duration: "~45s",
    tag: "MENU 5 · Vector",
    title: "Khoảng cách & Góc Oxyz bằng Vectơ",
    subtitle: "Nạp $\\text{VctA}, \\text{VctB}, \\text{VctC}$ rồi bấm 1 dòng ra ngay khoảng cách 2 đường chéo nhau & góc không gian.",
    accent: "cyan",
    matchKeywords: ["cheo nhau", "khoang cach", "oxyz", "tich co huong", "vecto"],
    fallbackPrompt: "Tính khoảng cách giữa hai đường thẳng chéo nhau có hai VTCP $\\vec{a}=(1;2;-1)$, $\\vec{b}=(2;-1;3)$ và vectơ nối $\\overrightarrow{MN}=(1;0;1)$.",
    fallbackSteps580: "MENU → 5 → tạo VctA, VctB, VctC (3D) → AC → nhập $\\dfrac{\\operatorname{Abs}((\\text{VctA}\\times\\text{VctB})\\cdot\\text{VctC})}{\\operatorname{Abs}(\\text{VctA}\\times\\text{VctB})}$ bằng phím OPTN → `=`.",
    fallbackSteps880: "HOME → Vector → định nghĩa VctA, VctB, VctC (3D) → TOOLS → Cross Product & Dot Product → bấm phân số chia độ dài → `EXE`.",
    fallbackKeys580: ["menu", "5", "1", "3"],
    fallbackKeys880: ["menu", "5", "1", "3"],
    fallbackExpected: "$d = \\dfrac{|5\\cdot 1 + (-5)\\cdot 0 + (-5)\\cdot 1|}{\\sqrt{5^2+(-5)^2+(-5)^2}} = 0$ (hai đường cắt nhau).",
    fallbackTip: "Khi dùng trên máy tính cầm tay, bấm `Abs` (SHIFT + `(`) để lấy độ dài vectơ tích có hướng và trị tuyệt đối tử số.",
  },
  {
    id: "thong-ke-ghep-nhom",
    gradeBadge: "Lớp 11–12",
    duration: "~45s",
    tag: "MENU 6 · Freq On",
    title: "Thống kê ghép nhóm 1 lần bấm ra Phương sai $s^2$",
    subtitle: "Bật cột tần số Freq, nhập giá trị đại diện $c_i$ & tần số $n_i$ đọc ngay $\\bar{x}$, phương sai $\\sigma_x^2$ và độ lệch chuẩn $\\sigma_x$.",
    accent: "emerald",
    matchKeywords: ["tk-trung-binh-phuong-sai", "phuong sai", "do lech chuan", "ghep nhom"],
    fallbackPrompt: "Cho bảng tần số ghép nhóm: $[10;20)$ có $n_1=4$; $[20;30)$ có $n_2=6$; $[30;40)$ có $n_3=10$. Tính $\\bar{x}$, phương sai và độ lệch chuẩn.",
    fallbackSteps580: "SHIFT → MENU → ▼ → 3 (Thống kê) → 1 (Mở Freq) → MENU → 6 → 1 → nhập $c_i$ và $n_i$ → AC → OPTN → 2.",
    fallbackSteps880: "HOME → Statistics → 1-Variable → TOOLS → Tần số bật (On) → nhập cột $x$ và Freq → `EXE` xem 1-Var Results.",
    fallbackKeys580: ["shift", "menu", "cursor-down", "3", "1", "menu", "6", "1"],
    fallbackKeys880: ["menu", "6", "1"],
    fallbackExpected: "$\\bar{x} = 28$, $\\sigma_x^2 = 56$, $\\sigma_x \\approx 7{,}48$.",
    fallbackTip: "SGK GDPT 2018 dùng phương sai mẫu ghép nhóm $s^2 = \\sigma_x^2$ (dòng $\\sigma_x^2$ trên máy tính), không chép nhầm dòng $s_x^2$ chia $n-1$.",
  },
  {
    id: "verify-luong-giac",
    gradeBadge: "Lớp 10–11",
    duration: "~45s",
    tag: "CALC · Verify Đúng/Sai",
    title: "Kiểm chứng Đúng/Sai Verify lượng giác",
    subtitle: "Chuyển Radian và dùng CALC / hiệu hai vế kiểm tra tức thì đẳng thức & mệnh đề Đúng/Sai lượng giác.",
    accent: "rose",
    matchKeywords: ["verify", "luong giac", "kiem chung", "dang thuc"],
    fallbackPrompt: "Kiểm chứng đẳng thức lượng giác $\\sin^2 x + \\cos^2 x = 1$ hoặc kiểm tra nhanh công thức $\\cos 2x = 2\\cos^2 x - 1$ bằng phím CALC.",
    fallbackSteps580: "SHIFT → MENU → 2 → 2 (Radian) → MENU → 1 → nhập Vế trái $-$ Vế phải → CALC với $X = 1{,}23$ → `=` (bằng $0$ là đúng).",
    fallbackSteps880: "HOME → Calculate → SETTINGS → Angle Unit (Radian) → nhập Vế trái $-$ Vế phải → CALC $X = 1{,}23$ → `EXE`.",
    fallbackKeys580: ["shift", "menu", "2", "2", "menu", "1", "cos", "2", "input-x", "close-paren", "subtract", "2", "cos", "input-x", "close-paren", "square", "add", "1"],
    fallbackKeys880: ["menu", "1", "cos", "2", "input-x", "close-paren", "subtract", "2", "cos", "input-x", "close-paren", "square", "add", "1"],
    fallbackExpected: "Hiệu hai vế $= 0$ tại mọi giá trị $x$ ngẫu nhiên (kết luận Mệnh đề Đúng).",
    fallbackTip: "Luôn kiểm tra ký hiệu chữ **R** (Radian) trên đỉnh màn hình máy tính trước khi bấm hàm lượng giác.",
  },
];

function stripAccents(input: string): string {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function matchSkillForSpotlight(spec: BentoSpotlightSpec, skills: CasioSkillItem[]): CasioSkillItem | null {
  for (const kw of spec.matchKeywords) {
    const found = skills.find((s) => {
      const hay = stripAccents(`${s.code} ${s.title} ${s.topic} ${s.badge}`);
      return hay.includes(kw);
    });
    if (found) return found;
  }
  return null;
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

export function StorefrontCasioShowcase({
  onOpenCasioLab,
}: {
  onOpenCasioLab?: () => void;
}) {
  const casioVisible = useCasioEnabled();
  const skillsQuery = useCasioSkillsCatalog({ storefrontOnly: false, enabled: casioVisible });
  const [model, setModel] = useState<CasioModel>("580");
  const [previewSpecId, setPreviewSpecId] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const requestPreviewFullscreen = () => {
    const vid = previewVideoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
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

  const resolvedItems = useMemo(() => {
    const allSkills = skillsQuery.data?.skills ?? [];
    return BENTO_SPOTLIGHTS.map((spec) => {
      const matched = matchSkillForSpotlight(spec, allSkills);
      const calculators = matched ? buildCasioCalculators(matched) : null;
      const resolved = calculators ? resolveActiveCalculator(calculators, model) : null;
      const otherCalc = calculators ? calculators[model === "580" ? "fx880btg" : "fx580vnx"] : null;
      const stepsTex =
        resolved?.calculator?.stepsTex ||
        otherCalc?.stepsTex ||
        (model === "580" ? spec.fallbackSteps580 : spec.fallbackSteps880);
      const keys =
        (resolved?.calculator?.keys?.length ? resolved.calculator.keys : null) ??
        (model === "580" ? spec.fallbackKeys580 : spec.fallbackKeys880);
      const video580Url = calculators?.fx580vnx?.videoUrl ?? null;
      const video880Url = calculators?.fx880btg?.videoUrl ?? null;
      const activeVideoUrl = model === "580" ? (video580Url || video880Url) : (video880Url || video580Url);
      return {
        spec,
        matched,
        promptTex: matched?.promptTex || spec.fallbackPrompt,
        stepsTex,
        keys,
        expectedTex: matched?.expectedTex || spec.fallbackExpected,
        tipTex: matched?.tipTex || spec.fallbackTip || "",
        video580Url,
        video880Url,
        activeVideoUrl,
      };
    });
  }, [skillsQuery.data?.skills, model]);

  if (!casioVisible) return null;

  const activePreview = previewSpecId
    ? resolvedItems.find((item) => item.spec.id === previewSpecId) ?? null
    : null;

  return (
    <section className="bento-casio-showcase" aria-label="Phòng bấm máy & Video Thực chiến 30s">
      <div className="bento-casio-header">
        <div>
          <span className="bento-casio-kicker">⚡ MIỄN PHÍ TRẢI NGHIỆM NGAY — KHÔNG CẦN ĐĂNG NHẬP</span>
          <h2>⚡ Hướng dẫn Bấm máy Thực chiến 30s — Cầm máy bấm thử ngay</h2>
          <p>
            Kho đầy đủ <strong>23 thẻ đôi (46 tệp 580/880)</strong> · Khách xem thử miễn phí{" "}
            <strong>6 bài đôi (12 tệp)</strong> và bấm thử trực tiếp trên máy tính cầm tay ngay trên trang này.
          </p>
        </div>
        <div className="bento-casio-controls">
          <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy trải nghiệm">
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
          </div>
          {onOpenCasioLab ? (
            <button type="button" className="secondary" onClick={onOpenCasioLab}>
              Xem đủ bộ chuyên đề →
            </button>
          ) : null}
        </div>
      </div>

      <div className="bento-casio-grid">
        {resolvedItems.map((entry) => {
          const { spec } = entry;
          const hasVideo = Boolean(entry.activeVideoUrl);
          return (
            <article
              key={spec.id}
              className={`bento-casio-card accent-${spec.accent}${spec.featured ? " is-featured" : ""}`}
            >
              <div className="bento-casio-card-top">
                <span className="bento-badge-grade">{spec.gradeBadge}</span>
                <span className="bento-badge-time">⏱ {spec.duration}</span>
                <span className="bento-badge-tag">{spec.tag}</span>
                {entry.matched?.code ? (
                  <span style={{ marginLeft: "auto" }}>
                    <ShareFrameButton
                      type="casio"
                      slug={entry.matched.code}
                      calc={model}
                      title={spec.title}
                      subtitle={spec.gradeBadge}
                      stemTex={entry.promptTex}
                      compact
                    />
                  </span>
                ) : null}
              </div>
              <h3><MathText>{spec.title}</MathText></h3>
              <p className="bento-casio-desc"><MathText>{spec.subtitle}</MathText></p>
              <div className="bento-casio-card-actions">
                <button
                  type="button"
                  className="bento-play-btn"
                  onClick={() => setPreviewSpecId(spec.id)}
                >
                  {hasVideo ? "▶ Xem video 9:16" : "👁 Xem nhanh cách bấm"}
                </button>
                <button
                  type="button"
                  className="bento-try-btn"
                  onClick={() => sendCasioHighlight(entry.keys, { model, label: spec.title })}
                >
                  ✨ Bấm thử {model}
                </button>
              </div>
            </article>
          );
        })}

        {/* Ô 6: Máy tính cầm tay 2 đời máy fx-580VN X | fx-880BTG */}
        <article className="bento-casio-card bento-casio-launchpad">
          <div className="bento-casio-card-top">
            <span className="bento-badge-grade">TRỰC TIẾP TRÊN WEB</span>
            <span className="bento-badge-time">2 ĐỜI MÁY 580 &amp; 880</span>
          </div>
          <h3>🧮 Máy tính cầm tay trực tuyến</h3>
          <p className="bento-casio-desc">
            Mở ngay máy <b>fx-580VN X</b> hoặc <b>fx-880BTG</b> chạy mượt cùng màn hình, tự do bấm thử không cần cài app.
          </p>
          <div className="bento-launchpad-btns">
            <button
              type="button"
              className="primary"
              onClick={() => openCasioDrawer({ model: "580" })}
            >
              🧮 Mở máy ảo 580VN X
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => openCasioDrawer({ model: "880" })}
            >
              🧮 Mở máy ảo 880BTG
            </button>
          </div>
          {onOpenCasioLab ? (
            <button type="button" className="text-button bento-launchpad-link" onClick={onOpenCasioLab}>
              Mở Phòng bấm máy đầy đủ &amp; đèn dẫn phím →
            </button>
          ) : null}
        </article>
      </div>

      {activePreview ? (
        <div
          className="casio-ref-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={activePreview.spec.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewSpecId(null);
          }}
        >
          <div className="casio-ref-modal">
            <div className="casio-ref-modal-head">
              <div>
                <div className="casio-lab-card-head" style={{ marginBottom: 4 }}>
                  <span className="library-chip strong">{activePreview.spec.gradeBadge}</span>
                  <span className="library-chip">⏱ {activePreview.spec.duration}</span>
                  <span className="library-chip">{activePreview.spec.tag}</span>
                </div>
                <h3><MathText>{activePreview.spec.title}</MathText></h3>
              </div>
              <div className="row-actions" style={{ gap: 6, flexShrink: 0 }}>
                {activePreview.matched?.code ? (
                  <ShareFrameButton
                    type="casio"
                    slug={activePreview.matched.code}
                    calc={model}
                    title={activePreview.spec.title}
                    subtitle={activePreview.spec.gradeBadge}
                    stemTex={activePreview.promptTex}
                    compact
                  />
                ) : null}
                <button type="button" className="secondary" onClick={() => setPreviewSpecId(null)}>
                  Đóng ✕
                </button>
              </div>
            </div>

            <div className="casio-ref-modal-body">
              <div className="casio-ref-model-bar">
                <span className="casio-ref-section-label" style={{ margin: 0 }}>Đời máy đang xem:</span>
                <div className="casio-model-tabs" role="tablist">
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
                </div>
              </div>

              {activePreview.activeVideoUrl ? (() => {
                const yt = youtubeEmbedUrl(activePreview.activeVideoUrl);
                return (
                  <div className="casio-twin-video-player">
                    {yt ? (
                      <iframe
                        key={`${activePreview.spec.id}-${model}`}
                        src={yt}
                        title={activePreview.spec.title}
                        className="casio-lab-video"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        allowFullScreen
                      />
                    ) : (
                      <>
                        <video
                          ref={previewVideoRef}
                          key={`${activePreview.spec.id}-${model}`}
                          src={activePreview.activeVideoUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="casio-lab-video"
                        />
                        <button
                          type="button"
                          className="secondary video-fullscreen-btn"
                          onClick={requestPreviewFullscreen}
                          aria-label={`Xem toàn màn hình video ${activePreview.spec.title}`}
                        >
                          ⛶ Toàn màn hình
                        </button>
                      </>
                    )}
                  </div>
                );
              })() : null}

              <div className="casio-lab-prompt">
                <b>Bài tập mẫu:</b> <MathText>{activePreview.promptTex}</MathText>
              </div>

              <CasioStepsChips
                label={`Thao tác ${model === "580" ? "fx-580VN X" : "fx-880BTG"}`}
                stepsTex={activePreview.stepsTex}
              />

              {activePreview.expectedTex ? (
                <div className="casio-lab-answer">
                  <b>Đáp số:</b> <MathText>{activePreview.expectedTex}</MathText>
                </div>
              ) : null}

              {activePreview.tipTex ? (
                <div className="casio-lab-tip">
                  💡 <MathText>{activePreview.tipTex}</MathText>
                </div>
              ) : null}
            </div>

            <div className="casio-ref-modal-foot">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  sendCasioHighlight(activePreview.keys, { model, label: activePreview.spec.title });
                }}
              >
                ✨ Hướng dẫn bấm máy {model === "580" ? "580" : "880"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => openCasioDrawer({ model })}
              >
                🧮 Mở máy ảo tự do
              </button>
              {onOpenCasioLab ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setPreviewSpecId(null);
                    onOpenCasioLab();
                  }}
                >
                  Vào Phòng bấm máy →
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
