import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { openCasioDrawer, sendCasioHighlight, useCasioEnabled, type CasioModel } from "./CasioDrawer";
import { MathText } from "./MathText";
import { api } from "./api";

interface PracticeDrillCard {
  id: string;
  topic: string;
  badge: string;
  title: string;
  promptTex: string;
  steps580: string;
  steps880: string;
  keys: string[];
  keys580?: string[];
  keys880?: string[];
  expectedTex: string;
  tip: string;
  videoUrl?: string;
  certaintyLevel?: "exact" | "heuristic_warning";
  disclaimerShort?: string;
  disclaimerTex?: string;
}

const CASIO_PRACTICE_CARDS: PracticeDrillCard[] = [
  {
    id: "eq-sys",
    topic: "Chuyên đề 1 · Phương trình & Hệ PT",
    badge: "MENU 9 · Equation",
    title: "Giải nhanh hệ phương trình bậc nhất 2 ẩn",
    promptTex: "Giải hệ phương trình $\\begin{cases} 2x + 3y = 7 \\\\ x - y = 1 \\end{cases}$ và kiểm tra nghiệm $(x; y)$.",
    steps580: "MENU → 9 → 1 → 2 → nhập lần lượt 2, 3, 7, 1, -1, 1 → nhấn =",
    steps880: "HOME → Equation → Hệ PT 2 ẩn → nhập hệ số 2, 3, 7, 1, -1, 1 → nhấn EXE",
    keys: ["menu", "9", "1", "2"],
    expectedTex: "$x = 2,\\; y = 1$",
    tip: "Trong phòng thi trắc nghiệm, dùng MENU 9 giúp tránh nhầm dấu khi cộng đại số.",
  },
  {
    id: "table-extrema",
    topic: "Chuyên đề 2 · Bảng giá trị Table",
    badge: "MENU 8 · Table",
    title: "Tìm GTLN – GTNN của hàm bậc ba trên đoạn",
    promptTex: "Tìm giá trị lớn nhất và nhỏ nhất của $f(x) = x^3 - 3x + 1$ trên đoạn $[-2; 2]$ bằng bảng giá trị Table.",
    steps580: "MENU → 8 → nhập $x^3 - 3x + 1$ → = → Start = -2, End = 2, Step = 0.5 → =",
    steps880: "HOME → Table → nhập $f(x) = x^3 - 3x + 1$ → đặt miền $[-2; 2]$, bước $0.5$ → EXE",
    keys: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"],
    expectedTex: "$\\max_{[-2;2]} f(x) = 3$ (tại $x=-1$ hoặc $x=2$), $\\min_{[-2;2]} f(x) = -1$ (tại $x=1$ hoặc $x=-2$).",
    tip: "Mẹo chia bước nhảy: đặt $\\text{Step} = \\dfrac{\\text{End} - \\text{Start}}{20}$ để quét mượt toàn đoạn.",
  },
  {
    id: "stats-grouped",
    topic: "Chuyên đề 3 · Thống kê mẫu ghép nhóm",
    badge: "MENU 6 · Statistics",
    title: "Tính số trung bình và độ lệch chuẩn",
    promptTex: "Bật chế độ Thống kê 1 biến để tính số trung bình $\\bar{x}$, phương sai $s^2$ và độ lệch chuẩn $s$ cho bảng tần số.",
    steps580: "MENU → 6 → 1 (1-Variable) → nhập giá trị đại diện $x_i$ và tần số $n_i$ → OPTN → 2",
    steps880: "HOME → Statistics → 1-Variable → nhập cột $x$ và Freq → nhấn EXE xem $\\bar{x}, \\sigma_x$",
    keys: ["menu", "6", "1"],
    expectedTex: "Đọc ngay $\\bar{x}$ (số trung bình), $\\sigma_x^2$ (phương sai mẫu ghép nhóm), $\\sigma_x$ (độ lệch chuẩn).",
    tip: "Với bảng ghép nhóm Lớp 11–12, nhớ nhập giá trị đại diện $c_i = \\dfrac{a_i + b_i}{2}$ ở cột $x$.",
  },
  {
    id: "calc-integral",
    topic: "Chuyên đề 4 · Đạo hàm & Tích phân kiểm tra nhanh",
    badge: "Tính biểu thức & Căn thức",
    title: "Tính nhanh giá trị hàm số & biểu thức chứa căn",
    promptTex: "Tính chính xác giá trị biểu thức $A = \\sqrt{3^2 + 4^2} + \\dfrac{15}{3}$ và kiểm tra kết quả bằng phím $S\\Leftrightarrow D$.",
    steps580: "Bấm √ → 3 → x² → + → 4 → x² → → → + → a/b → 15 → ↓ → 3 → =",
    steps880: "Bấm √ → 3 → x² → + → 4 → x² → → → + → phân số → 15 / 3 → EXE",
    keys: ["sqrt", "3", "square", "add", "4", "square", "cursor-right", "add", "fraction", "1", "5", "cursor-down", "3", "equals"],
    expectedTex: "$A = 5 + 5 = 10$",
    tip: "Dùng phím $S\\Leftrightarrow D$ (580) hoặc FORMAT (880) để chuyển nhanh giữa dạng phân số/căn thức và số thập phân.",
  },
  {
    id: "complex-vector",
    topic: "Chuyên đề 5 · Số phức & Vectơ",
    badge: "MENU 2 / MENU 5",
    title: "Chuyển nhanh chế độ Số phức hoặc Vectơ Oxyz",
    promptTex: "Mở chế độ Vectơ (MENU 5) để nhập hai vectơ $\\vec{a} = (1; 2; -1)$, $\\vec{b} = (2; -1; 3)$ và tính tích có hướng $[\\vec{a}, \\vec{b}]$.",
    steps580: "MENU → 5 → 1 (Tạo VctA) → 3 (không gian 3 chiều) → nhập tọa độ → OPTN để gọi tích có hướng/vô hướng.",
    steps880: "HOME → Vector → Define VctA (3D) → nhập tọa độ → TOOLS để tính Dot Product / Cross Product.",
    keys: ["menu", "5", "1", "3"],
    expectedTex: "$[\\vec{a}, \\vec{b}] = (5; -5; -5)$",
    tip: "Kiểm tra nhanh vectơ pháp tuyến mặt phẳng $(ABC)$ bằng tích có hướng $[\\overrightarrow{AB}, \\overrightarrow{AC}]$.",
  },
  {
    id: "log-prob",
    topic: "Chuyên đề 6 · Logarit & Tổ hợp – Xác suất",
    badge: "log□ · ln · Phân số",
    title: "Tính giá trị biểu thức Logarit cơ số bất kỳ",
    promptTex: "Tính nhanh giá trị $P = \\log_2 8 + \\log_3 81$ và rút gọn dạng chuẩn.",
    steps580: "Bấm $\\log_\\square\\square$ → 2 → → → 8 → → → + → $\\log_\\square\\square$ → 3 → → → 81 → =",
    steps880: "Bấm $\\log_\\square\\square$ → 2 → → → 8 → → → + → $\\log_\\square\\square$ → 3 → → → 81 → EXE",
    keys: ["logn", "2", "cursor-right", "8", "cursor-right", "add", "logn", "3", "cursor-right", "8", "1", "equals"],
    expectedTex: "$P = 3 + 4 = 7$",
    tip: "Có thể dùng phím CALC / gán biến nhớ để thử nhanh đáp án trắc nghiệm rút gọn biểu thức mũ – logarit.",
  },
];

export function CasioPracticeLab({
  onBackHome,
  onOpenLibrary,
}: {
  onBackHome: () => void;
  onOpenLibrary: () => void;
}) {
  const casioVisible = useCasioEnabled();
  // Bài nền SGK KNTT do Admin ghim Mặt tiền (storefront_featured); chưa
  // nạp/chưa ghim bài nào thì giữ 6 thẻ luyện nhanh mặc định bên dưới.
  const skillsQuery = useQuery({
    queryKey: ["casio-skills-storefront"],
    queryFn: () => api.listCasioSkills({ storefrontOnly: true }),
    retry: false,
    staleTime: 60_000,
  });
  const skillCards: PracticeDrillCard[] = (skillsQuery.data?.skills ?? []).map((skill) => ({
    id: skill.skillCode,
    topic: `Toán ${skill.grade} · ${skill.lessonTitle}`,
    badge: skill.certaintyLevel === "heuristic_warning" ? "⚠️ Dò xấp xỉ — có cảnh báo" : "✓ Phép tính chính xác chuẩn SGK",
    title: skill.title,
    promptTex: skill.samplePromptTex,
    steps580: skill.steps580Tex,
    steps880: skill.steps880Tex,
    keys: skill.keys580,
    keys580: skill.keys580,
    keys880: skill.keys880,
    expectedTex: skill.expectedTex,
    tip: skill.tipTex,
    videoUrl: skill.videoUrl,
    certaintyLevel: skill.certaintyLevel,
    disclaimerShort: skill.disclaimerShort,
    disclaimerTex: skill.disclaimerTex,
  }));
  const practiceCards = skillCards.length > 0 ? skillCards : CASIO_PRACTICE_CARDS;
  const [model, setModel] = useState<CasioModel>("580");
  const [viewMode, setViewMode] = useState<"fit" | "scroll">("fit");
  const [activeCardId, setActiveCardId] = useState<string>("");
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const postToEmbedded = useCallback((msg: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(msg, window.location.origin);
    } catch {
      // ignore cross-frame init race
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      postToEmbedded({
        hocgihocdi: "setViewMode",
        mode: viewMode,
        zoom: viewMode === "scroll" ? 1 : 1,
      });
    }, 180);
    return () => window.clearTimeout(t);
  }, [model, viewMode, postToEmbedded]);

  const handleGuideCard = (card: PracticeDrillCard) => {
    setActiveCardId(card.id);
    const keys = model === "880" ? (card.keys880 ?? card.keys) : (card.keys580 ?? card.keys);
    // Nếu màn hình hẹp (< 1024px), mở luôn máy tính để bấm trực tiếp; trên desktop highlight ngay máy nhúng cạnh bên
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      sendCasioHighlight(keys, { model, label: card.title });
      return;
    }
    postToEmbedded({ bitex: "hello", id: Date.now() });
    window.setTimeout(() => {
      postToEmbedded({ bitex: "highlight", id: Date.now(), keys });
    }, 120);
  };

  if (!casioVisible) {
    return (
      <section className="casio-lab-page" aria-label="Phòng bấm máy Casio">
        <div className="data-panel" style={{ maxWidth: 640, margin: "32px auto", textAlign: "center" }}>
          <h1>🧮 Phòng bấm máy Casio tạm ẩn</h1>
          <p className="form-note">
            Quản trị viên hiện đang tạm tắt công cụ Máy tính Casio ảo. Em vẫn có thể vào Thư viện đề thi để luyện đề miễn phí nhé!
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

  const activeCard = practiceCards.find((c) => c.id === activeCardId) ?? practiceCards[0];

  return (
    <section className="casio-lab-page" aria-label="Phòng bấm máy Casio fx-580VN X và fx-880BTG">
      <div className="public-showcase-top">
        <button type="button" className="text-button" onClick={onBackHome}>
          ← Về trang chính
        </button>
        <div className="public-showcase-top-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => openCasioDrawer({ model })}
          >
            ⧉ Mở máy tính (Alt+C)
          </button>
          <button type="button" className="primary" onClick={onOpenLibrary}>
            📚 Luyện thêm đề thật trong Thư viện →
          </button>
        </div>
      </div>

      <header className="public-showcase-hero">
        <span className="public-showcase-kicker">🧮 Thực hành miễn phí · Hỗ trợ cả fx-580VN X &amp; fx-880BTG</span>
        <h1>Phòng bấm máy Casio THPT</h1>
        <p>
          {skillCards.length > 0
            ? <>Luyện {skillCards.length} bài tập nền bấm máy theo SGK Toán 10–11–12 Kết nối tri thức, kèm video hướng dẫn từng phím. Bấm <b>✨ Dẫn sáng từng phím trên máy</b> để máy tính tự phát sáng đúng thứ tự phím cần nhấn.</>
            : <>Luyện thao tác 6 chuyên đề bấm máy ăn điểm nhanh nhất Toán THPT &amp; ĐGNL. Bấm <b>✨ Dẫn sáng từng phím trên máy</b> để máy tính tự phát sáng đúng thứ tự phím cần nhấn.</>}
        </p>
      </header>

      <div className="casio-lab-grid">
        {/* Cột trái: thẻ bài tập nền Mặt tiền (hoặc 6 thẻ mặc định) */}
        <div className="casio-lab-cards" role="list">
          {practiceCards.map((card) => {
            const isActive = card.id === activeCardId;
            const revealed = Boolean(revealedIds[card.id]);
            return (
              <article
                key={card.id}
                role="listitem"
                className={`casio-lab-card${isActive ? " is-active" : ""}`}
              >
                <div className="casio-lab-card-head">
                  <span className="library-chip strong">{card.topic}</span>
                  <span className="library-chip">{card.badge}</span>
                </div>
                <h2>{card.title}</h2>
                <div className="casio-lab-prompt">
                  <MathText>{card.promptTex}</MathText>
                </div>
                {card.videoUrl ? (
                  <video
                    className="casio-lab-video"
                    src={card.videoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={`Video hướng dẫn bấm máy: ${card.title}`}
                  />
                ) : null}
                <p className="casio-lab-steps">
                  <b>Thao tác {model === "580" ? "fx-580VN X" : "fx-880BTG"}:</b>{" "}
                  <MathText>{model === "580" ? card.steps580 : card.steps880}</MathText>
                </p>
                {card.certaintyLevel === "heuristic_warning" && (card.disclaimerShort || card.disclaimerTex) ? (
                  <div className="casio-lab-disclaimer" role="alert">
                    <b>⚠️ Cảnh báo giới hạn của phép bấm dò:</b>{" "}
                    <MathText>{card.disclaimerTex || card.disclaimerShort || ""}</MathText>
                  </div>
                ) : card.certaintyLevel === "exact" ? (
                  <p className="casio-lab-exact">✓ Phép tính chính xác chuẩn SGK</p>
                ) : null}
                {card.tip ? (
                  <p className="form-note" style={{ margin: "4px 0 8px" }}>
                    💡 <MathText>{card.tip}</MathText>
                  </p>
                ) : null}
                {revealed ? (
                  <div className="casio-lab-answer">
                    <b>Kết quả đối chiếu:</b> <MathText>{card.expectedTex}</MathText>
                  </div>
                ) : null}
                <div className="row-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => handleGuideCard(card)}
                  >
                    ✨ Dẫn sáng từng phím trên máy
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setRevealedIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                    }
                  >
                    {revealed ? "Ẩn đáp số" : "Xem đáp số đối chiếu"}
                  </button>
                </div>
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
              Luyện thêm đề thật trong Thư viện →
            </button>
          </div>
        </div>

        {/* Cột phải (sticky trên Desktop): Máy tính Casio đôi chạy song song trực tiếp */}
        <aside className="casio-lab-stage" aria-label="Máy tính Casio thực hành trực tiếp">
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
            </div>
            <div className="casio-scale-group" role="group" aria-label="Chế độ hiển thị máy tính">
              <button
                type="button"
                className={viewMode === "fit" ? "active" : ""}
                onClick={() => setViewMode("fit")}
              >
                Vừa khít
              </button>
              <button
                type="button"
                className={viewMode === "scroll" ? "active" : ""}
                onClick={() => setViewMode("scroll")}
              >
                Phóng rõ
              </button>
            </div>
          </div>
          <div className="casio-lab-stage-note">
            Đang thực hành: <b>{activeCard?.title ?? "Máy tính Casio THPT"}</b>
          </div>
          <div className="casio-lab-iframe-wrap">
            <iframe
              ref={iframeRef}
              key={model}
              src={`/casio-proxy/${model}/`}
              title={`Máy tính Casio ${model === "580" ? "fx-580VN X" : "fx-880BTG"}`}
              className="casio-lab-iframe"
              onLoad={() => {
                postToEmbedded({
                  hocgihocdi: "setViewMode",
                  mode: viewMode,
                  zoom: 1,
                });
              }}
            />
          </div>
        </aside>
      </div>
    </section>
  );
}
