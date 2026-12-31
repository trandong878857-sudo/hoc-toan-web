// Phân hệ Giao diện V5.2.0 — Khai Hỏa Kho 20.000 Câu Hỏi Video SEO,
// Thanh Dán Đề Ra Video Thầy Giải 3 Giây Trên Mặt Tiền & Thách Đấu Bạn Cùng Bàn Qua Zalo.
// Đảm bảo:
// - Chống bàn phím điện thoại che ô nhập (font-size: 16px + scrollIntoView center khi focus).
// - Ẩn hoàn toàn giá tiền / nút thanh toán khi chạy trong Native App (isNativeApp() Store-Safe).

import { useEffect, useRef, useState } from "react";
import { MathText, stripDuplicateOptionLabel } from "./MathText";
import { isNativeApp } from "./nativeApp";
import { toast } from "./Toast";
import { InlineVideoCasioToggleButtonV53, SameLessonTrapReelSectionV53, SideBySideCasioPanelV53 } from "./UnifiedGrowthV53";

type TargetKeyV52 = "tn" | "vact" | "hsca" | "sat" | "sgk";

const FREE_DAILY_VIDEO_CAP = 2;

function getTodayKeyLocalV52(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function readWatchedVideoIdsTodayV52(): number[] {
  try {
    const raw = window.localStorage.getItem(`hghd_v52_free_videos_${getTodayKeyLocalV52()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((n) => Number(n)).filter((n) => n > 0) : [];
  } catch {
    return [];
  }
}

function recordWatchedVideoIdTodayV52(questionId: number): number[] {
  const cur = readWatchedVideoIdsTodayV52();
  if (cur.includes(questionId)) return cur;
  const next = [...cur, questionId];
  try {
    window.localStorage.setItem(`hghd_v52_free_videos_${getTodayKeyLocalV52()}`, JSON.stringify(next));
  } catch {}
  return next;
}

function ensureInputVisibleAboveMobileKeyboard(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  setTimeout(() => {
    try {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {}
  }, 180);
}

async function copyTextSafeV52(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

async function postJsonV52<T = any>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi kết nối (${res.status})`);
  }
  return data as T;
}

// ============================================================================
// 1. THANH DÁN ĐỀ BÀI RA NGAY VIDEO THẦY GIẢI TRONG 3 GIÂY (ĐẦU MẶT TIỀN)
// ============================================================================
export function StorefrontInstantVideoSearchV52({
  isUnlockedLearner = false,
  onNavigate,
  onOpenTripwireCheckout,
}: {
  isUnlockedLearner?: boolean;
  onNavigate?: (path: string) => void;
  onOpenTripwireCheckout?: (targetKey: TargetKeyV52) => void;
}) {
  const nativeStoreSafe = isNativeApp();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [totalIndexed, setTotalIndexed] = useState<number>(19615);
  const [hits, setHits] = useState<any[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [watchedToday, setWatchedToday] = useState<number[]>(() => readWatchedVideoIdsTodayV52());
  const [openVideoQuestionId, setOpenVideoQuestionId] = useState<number | null>(null);
  const [openSummaryQuestionId, setOpenSummaryQuestionId] = useState<number | null>(null);
  const [softPaywallTarget, setSoftPaywallTarget] = useState<TargetKeyV52 | null>(null);
  const [duelCreated, setDuelCreated] = useState<{ code: string; duelUrl: string; zaloShareText: string } | null>(null);
  const [creatingDuelId, setCreatingDuelId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const remainingFree = isUnlockedLearner
    ? 9999
    : Math.max(0, FREE_DAILY_VIDEO_CAP - watchedToday.length);

  const runSearch = async (qText: string) => {
    setLoading(true);
    setSearchedOnce(true);
    try {
      const res = await postJsonV52<{
        ok: boolean;
        totalIndexedVideoQuestions: number;
        hits: any[];
      }>("/api/v52/instant-video-search", { query: qText, limit: 4 });
      if (typeof res.totalIndexedVideoQuestions === "number" && res.totalIndexedVideoQuestions > 0) {
        setTotalIndexed(res.totalIndexedVideoQuestions);
      }
      setHits(Array.isArray(res.hits) ? res.hits : []);
    } catch (err) {
      toast.error("Chưa tra cứu được video", err instanceof Error ? err.message : "Hãy thử lại sau giây lát.");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestWatchVideo = (hit: any) => {
    const qid = Number(hit.questionId);
    const alreadyWatched = watchedToday.includes(qid);
    if (!isUnlockedLearner && !alreadyWatched && watchedToday.length >= FREE_DAILY_VIDEO_CAP) {
      setSoftPaywallTarget((hit.targetKey as TargetKeyV52) || "tn");
      setOpenSummaryQuestionId(qid);
      return;
    }
    if (!isUnlockedLearner) {
      const next = recordWatchedVideoIdTodayV52(qid);
      setWatchedToday(next);
    }
    setSoftPaywallTarget(null);
    setOpenVideoQuestionId((prev) => (prev === qid ? null : qid));
  };

  const handleCreateQuickDuel = async (hit: any) => {
    setCreatingDuelId(Number(hit.questionId));
    try {
      const out = await postJsonV52("/api/v52/duel/create", {
        senderName: "Bạn cùng lớp",
        seedQuestionId: Number(hit.questionId),
        lessonHint: String(hit.lesson || ""),
        gradeHint: String(hit.grade || "Lớp 12"),
        senderScore: 3,
        senderTimeSec: 48,
      });
      setDuelCreated(out);
      const copied = await copyTextSafeV52(out.zaloShareText);
      if (copied) {
        toast.success("Đã sao chép lời thách đấu Zalo!", "Dán ngay vào nhóm Zalo lớp hoặc gửi cho bạn cùng bàn.");
      }
    } catch (err) {
      toast.error("Không tạo được phòng thách đấu", err instanceof Error ? err.message : "");
    } finally {
      setCreatingDuelId(null);
    }
  };

  const goPath = (path: string) => {
    if (onNavigate) onNavigate(path);
    else window.location.assign(path);
  };

  const QUICK_CHIPS = [
    { label: "Đạo hàm & Cực trị", q: "cực trị hàm số" },
    { label: "Mũ & Lôgarit", q: "log" },
    { label: "Tiệm cận H-SCA", q: "tiệm cận" },
    { label: "Tích phân & Oxyz", q: "tích phân" },
    { label: "Xác suất & Số liệu V-ACT", q: "xác suất" },
  ];

  return (
    <section
      aria-label="Tra cứu nhanh kho 20.000 câu hỏi có Video giải chi tiết"
      style={{
        background: "linear-gradient(135deg, rgba(15, 61, 46, 0.06), rgba(37, 99, 235, 0.07))",
        border: "1.5px solid rgba(16, 185, 129, 0.34)",
        borderRadius: 20,
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div>
          <span
            style={{
              display: "inline-block",
              fontSize: 11,
              fontWeight: 850,
              color: "#047857",
              background: "#d1fae5",
              padding: "3px 10px",
              borderRadius: 999,
              marginBottom: 4,
            }}
          >
            🎬 KHO {totalIndexed.toLocaleString("vi-VN")}+ CÂU HỎI ĐÃ CÓ VIDEO GIẢI CHI TIẾT 1080P
          </span>
          <h2 style={{ margin: 0, fontSize: "clamp(16px, 2vw, 20px)", fontWeight: 900, lineHeight: 1.3 }}>
            Bí bài tập về nhà? Dán đề bài vào đây — Xem ngay Video thầy giải trong 3 giây
          </h2>
        </div>
        {!isUnlockedLearner ? (
          <span
            style={{
              fontSize: 12,
              fontWeight: 800,
              padding: "5px 12px",
              borderRadius: 999,
              background: remainingFree > 0 ? "#ecfdf5" : "#fef3c7",
              color: remainingFree > 0 ? "#065f46" : "#92400e",
              border: `1px solid ${remainingFree > 0 ? "#6ee7b7" : "#fcd34d"}`,
            }}
          >
            Xem miễn phí hôm nay: Còn {remainingFree}/{FREE_DAILY_VIDEO_CAP} Video
          </span>
        ) : null}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
      >
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => ensureInputVisibleAboveMobileKeyboard(inputRef.current)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Dán câu Toán đang bí (VD: cực trị hàm bậc ba, bất phương trình log, tiệm cận xiên, xác suất)..."
          aria-label="Ô dán đề bài tìm Video bài giải 1080p"
          style={{
            flex: "1 1 260px",
            minHeight: 46,
            padding: "10px 14px",
            borderRadius: 13,
            border: "1.5px solid rgba(37, 99, 235, 0.38)",
            fontSize: 16,
            background: "var(--card, #ffffff)",
            color: "var(--fg, #0f172a)",
          }}
        />
        <button
          type="submit"
          className="sr-btn-primary"
          disabled={loading}
          style={{ minHeight: 46, padding: "0 18px", borderRadius: 13, fontWeight: 850, fontSize: 14 }}
        >
          {loading ? "Đang tìm Video…" : "🔍 Tìm Video Giải Ngay"}
        </button>
      </form>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <small style={{ fontWeight: 750, opacity: 0.75 }}>Thử tìm nhanh:</small>
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip.q}
            type="button"
            onClick={() => {
              setQuery(chip.q);
              void runSearch(chip.q);
            }}
            style={{
              padding: "4px 11px",
              borderRadius: 999,
              border: "1px solid rgba(148, 163, 184, 0.38)",
              background: "var(--card, #ffffff)",
              color: "var(--fg, #1e293b)",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {duelCreated ? (
        <div
          style={{
            background: "#0f172a",
            color: "#f8fafc",
            borderRadius: 14,
            padding: "12px 14px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
            <strong style={{ color: "#fde047" }}>⚡ Đã tạo Phòng Thách Đấu Zalo #{duelCreated.code}!</strong> Đã chép sẵn tin nhắn mời bạn cùng bàn đua tốc độ 3 câu.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => void copyTextSafeV52(duelCreated.zaloShareText).then(() => toast.success("Đã chép lại tin nhắn Zalo!"))}
              style={{
                padding: "6px 12px",
                borderRadius: 9,
                border: "1px solid #38bdf8",
                background: "#0284c7",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Chép lại link Zalo
            </button>
            <button
              type="button"
              onClick={() => goPath(`/thach-dau/${duelCreated.code}`)}
              style={{
                padding: "6px 12px",
                borderRadius: 9,
                border: "1px solid #10b981",
                background: "#059669",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Mở phòng thi đấu →
            </button>
          </div>
        </div>
      ) : null}

      {softPaywallTarget && !nativeStoreSafe ? (
        <div
          style={{
            background: "linear-gradient(135deg, #0f172a, #064e3b)",
            color: "#f8fafc",
            borderRadius: 16,
            padding: "16px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 900,
                background: "#fbbf24",
                color: "#0f172a",
                padding: "2px 10px",
                borderRadius: 999,
              }}
            >
              ĐÃ XEM HẾT {FREE_DAILY_VIDEO_CAP}/{FREE_DAILY_VIDEO_CAP} VIDEO MIỄN PHÍ HÔM NAY
            </span>
            <span style={{ fontSize: 12, color: "#6ee7b7", fontWeight: 700 }}>
              ✓ Lời giải chữ tóm tắt vẫn mở miễn phí 100%
            </span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 900 }}>
            Mở ngay Vé Học &amp; Thi Thử Thực Chiến 7 Ngày (39.000đ) để xem không giới hạn trọn kho 20.000 Video 1080p!
          </div>
          <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.5 }}>
            Làm Bài Test Chẩn Đoán Đầu Khóa, luyện Phòng học Focus Mode 4 bước và được <b>trừ lại nguyên 100% (39.000đ)</b> khi nâng cấp lên khóa chính thức.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
            <button
              type="button"
              onClick={() => {
                if (onOpenTripwireCheckout) onOpenTripwireCheckout(softPaywallTarget);
                else goPath("/?tripwire=1");
              }}
              style={{
                padding: "9px 16px",
                borderRadius: 11,
                border: "none",
                background: "#fbbf24",
                color: "#0f172a",
                fontWeight: 900,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              ⚡ Mở Vé 7 Ngày 39.000đ · Quét VietQR 3 giây
            </button>
            <button
              type="button"
              onClick={() => setSoftPaywallTarget(null)}
              style={{
                padding: "9px 14px",
                borderRadius: 11,
                border: "1px solid rgba(255,255,255,0.25)",
                background: "rgba(255,255,255,0.1)",
                color: "#fff",
                fontWeight: 700,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              Tiếp tục xem lời giải chữ miễn phí
            </button>
          </div>
        </div>
      ) : null}

      {searchedOnce && !loading && hits.length === 0 ? (
        <div style={{ fontSize: 13, opacity: 0.8 }}>
          Chưa thấy câu khớp nguyên văn — em thử gõ từ khóa ngắn hơn (ví dụ: <b>cực trị</b>, <b>tiệm cận</b>, <b>log</b>, <b>tích phân</b>).
        </div>
      ) : null}

      {hits.length > 0 ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 12 }}>
          {hits.map((hit) => {
            const qid = Number(hit.questionId);
            const isVideoOpen = openVideoQuestionId === qid;
            const isSummaryOpen = openSummaryQuestionId === qid;
            return (
              <article
                key={qid}
                style={{
                  background: "var(--card, #ffffff)",
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  borderRadius: 15,
                  padding: 13,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        background: "#eff6ff",
                        color: "#1d4ed8",
                        padding: "2px 8px",
                        borderRadius: 999,
                      }}
                    >
                      {hit.grade} · {hit.lesson}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#059669" }}>🎬 Video 1080p</span>
                  </div>

                  <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>
                    <MathText>{String(hit.promptTex ?? "")}</MathText>
                  </div>

                  {isVideoOpen && hit.streamUrl ? (
                    <div style={{ marginTop: 4 }}>
                      <video
                        src={hit.streamUrl}
                        controls
                        autoPlay
                        controlsList="nodownload"
                        playsInline
                        style={{ width: "100%", borderRadius: 10, maxHeight: 240, background: "#000" }}
                      />
                    </div>
                  ) : null}

                  {isSummaryOpen && hit.explanationSummaryTex ? (
                    <div
                      style={{
                        background: "rgba(16, 185, 129, 0.08)",
                        border: "1px solid rgba(16, 185, 129, 0.25)",
                        borderRadius: 10,
                        padding: "8px 10px",
                        fontSize: 12.5,
                      }}
                    >
                      <b>Tóm tắt phương pháp:</b> <MathText>{String(hit.explanationSummaryTex)}</MathText>
                    </div>
                  ) : null}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => handleRequestWatchVideo(hit)}
                    style={{
                      padding: "6px 11px",
                      borderRadius: 9,
                      border: "none",
                      background: "#047857",
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {isVideoOpen ? "Ẩn Video" : "▶ Xem Video Thầy Giải"}
                  </button>
                  <button
                    type="button"
                    onClick={() => goPath(hit.path)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 9,
                      border: "1px solid rgba(37, 99, 235, 0.35)",
                      background: "transparent",
                      color: "#2563eb",
                      fontSize: 12,
                      fontWeight: 750,
                      cursor: "pointer",
                    }}
                  >
                    Luyện câu Đổi số 1–1 →
                  </button>
                  <button
                    type="button"
                    disabled={creatingDuelId === qid}
                    onClick={() => void handleCreateQuickDuel(hit)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 9,
                      border: "1px solid rgba(148, 163, 184, 0.4)",
                      background: "transparent",
                      fontSize: 11.5,
                      fontWeight: 750,
                      cursor: "pointer",
                    }}
                  >
                    {creatingDuelId === qid ? "Đang tạo…" : "⚡ Thách đấu Zalo"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

// ============================================================================
// 2. TRANG ĐÍCH GOOGLE SEO CHO 20.000 CÂU HỎI VIDEO (/cau-hoi/:slug)
// ============================================================================
export function PublicQuestionVideoSeoPageV52({
  slug,
  isUnlockedLearner = false,
  onNavigate,
}: {
  slug: string;
  isUnlockedLearner?: boolean;
  onNavigate: (path: string) => void;
}) {
  const nativeStoreSafe = isNativeApp();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [watchedToday, setWatchedToday] = useState<number[]>(() => readWatchedVideoIdsTodayV52());
  const [videoUnlockedHere, setVideoUnlockedHere] = useState(false);
  const [paywallBlocked, setPaywallBlocked] = useState(false);
  const [pickedTwinIdx, setPickedTwinIdx] = useState<number | null>(null);
  const [duelBox, setDuelBox] = useState<{ code: string; zaloShareText: string } | null>(null);
  const [sideCasioOpenV53, setSideCasioOpenV53] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg("");
    setPickedTwinIdx(null);
    setDuelBox(null);
    fetch(`/api/v52/public-question/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.found) {
          throw new Error(j?.error || "Câu hỏi không tồn tại hoặc chưa mở công khai.");
        }
        return j;
      })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        const qid = Number(data.questionId);
        const cur = readWatchedVideoIdsTodayV52();
        if (isUnlockedLearner || cur.includes(qid) || cur.length < FREE_DAILY_VIDEO_CAP) {
          const next = isUnlockedLearner ? cur : recordWatchedVideoIdTodayV52(qid);
          setWatchedToday(next);
          setVideoUnlockedHere(true);
          setPaywallBlocked(false);
        } else {
          setVideoUnlockedHere(false);
          setPaywallBlocked(true);
        }
      })
      .catch((err) => {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : "Không tải được bài giải.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, isUnlockedLearner]);

  if (loading) {
    return (
      <div style={{ maxWidth: 920, margin: "28px auto", padding: "0 16px" }}>
        <p>Đang tải đề bài và Video bài giảng 1080p…</p>
      </div>
    );
  }

  if (errorMsg || !detail) {
    return (
      <div style={{ maxWidth: 760, margin: "32px auto", padding: 20, borderRadius: 16, border: "1px solid #cbd5e1" }}>
        <h1 style={{ fontSize: 20, marginTop: 0 }}>Không tìm thấy trang bài giải này</h1>
        <p>{errorMsg}</p>
        <button type="button" className="sr-btn-primary" onClick={() => onNavigate("/")}>
          ← Về Mặt tiền Học Gì Học Đi
        </button>
      </div>
    );
  }

  const twin = detail.twinChallenge;
  const letters = ["A", "B", "C", "D"];

  return (
    <main style={{ maxWidth: 940, margin: "20px auto 40px", padding: "0 16px", display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Breadcrumb SEO */}
      <nav aria-label="Đường dẫn chuyên mục" style={{ fontSize: 13, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <button
          type="button"
          onClick={() => onNavigate("/")}
          style={{ background: "none", border: "none", color: "#2563eb", fontWeight: 750, cursor: "pointer", padding: 0 }}
        >
          Trang chủ
        </button>
        <span>›</span>
        <span style={{ fontWeight: 700 }}>{detail.grade}</span>
        <span>›</span>
        <span style={{ color: "#047857", fontWeight: 800 }}>{detail.lesson}</span>
      </nav>

      {/* Khối Đề bài chuẩn SGK KNTT */}
      <section
        style={{
          background: "var(--card, #ffffff)",
          border: "1.5px solid rgba(148, 163, 184, 0.35)",
          borderRadius: 18,
          padding: "18px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
          <span
            style={{
              fontSize: 12,
              fontWeight: 850,
              background: "#dbeafe",
              color: "#1e40af",
              padding: "4px 11px",
              borderRadius: 999,
            }}
          >
            {detail.grade} · {detail.lesson} · Mã câu #{detail.questionId}
          </span>
          <span style={{ fontSize: 12, fontWeight: 750, color: "#059669" }}>
            ✓ Chuẩn SGK Kết nối tri thức · Đã kiểm duyệt 2 vòng
          </span>
        </div>

        {detail.sharedStemTex ? (
          <div style={{ padding: 12, borderRadius: 12, background: "rgba(148,163,184,0.1)", fontSize: 14.5 }}>
            <MathText>{String(detail.sharedStemTex)}</MathText>
          </div>
        ) : null}

        <h1 style={{ margin: 0, fontSize: "clamp(16px, 2vw, 19px)", fontWeight: 800, lineHeight: 1.55 }}>
          <MathText>{String(detail.promptTex)}</MathText>
        </h1>

        {Array.isArray(detail.options) && detail.options.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            {detail.options.map((opt: string, idx: number) => (
              <div
                key={idx}
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  background: "rgba(248, 250, 252, 0.7)",
                  fontSize: 14,
                }}
              >
                <strong style={{ color: "#047857", marginRight: 6 }}>{letters[idx] ?? idx + 1}.</strong>
                <MathText>{stripDuplicateOptionLabel(opt, letters[idx] ?? "")}</MathText>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Khối Video Bài Giải 1080p hoặc Chốt Chuyển Đổi Mềm */}
      <section
        style={{
          background: "linear-gradient(145deg, #0f172a, #1e293b 65%, #0f3d2e)",
          color: "#f8fafc",
          borderRadius: 20,
          padding: "18px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
          <div>
            <small style={{ color: "#6ee7b7", fontWeight: 850, letterSpacing: "0.04em" }}>
              🎬 VIDEO BÀI GIẢNG &amp; CHỮA CHI TIẾT TỪNG BƯỚC 1080P
            </small>
            <h2 style={{ margin: "2px 0 0", fontSize: 17, fontWeight: 900 }}>
              {detail.video?.title || `Hướng dẫn giải chi tiết câu #${detail.questionId}`}
            </h2>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <InlineVideoCasioToggleButtonV53
              active={sideCasioOpenV53}
              onToggle={() => setSideCasioOpenV53((v) => !v)}
              onNavigateGraphCalc={() => onNavigate("/may-tinh-do-thi")}
            />
            {!isUnlockedLearner ? (
              <span style={{ fontSize: 12, background: "rgba(255,255,255,0.12)", padding: "4px 10px", borderRadius: 999 }}>
                Miễn phí hôm nay: Đã dùng {Math.min(FREE_DAILY_VIDEO_CAP, watchedToday.length)}/{FREE_DAILY_VIDEO_CAP} Video
              </span>
            ) : null}
          </div>
        </div>

        {detail.video && videoUnlockedHere ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: sideCasioOpenV53 ? "minmax(280px, 1.35fr) minmax(280px, 1fr)" : "1fr",
              gap: 12,
              alignItems: "start",
            }}
          >
            <video
              src={detail.video.streamUrl}
              controls
              controlsList="nodownload"
              playsInline
              style={{ width: "100%", maxHeight: 460, borderRadius: 14, background: "#000" }}
            />
            {sideCasioOpenV53 ? <SideBySideCasioPanelV53 /> : null}
          </div>
        ) : paywallBlocked && !nativeStoreSafe ? (
          <div
            style={{
              background: "rgba(15, 23, 42, 0.72)",
              border: "1.5px solid #fbbf24",
              borderRadius: 15,
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <strong style={{ color: "#fde047", fontSize: 15.5 }}>
              Em vừa xem hết {FREE_DAILY_VIDEO_CAP} Video giải chi tiết miễn phí hôm nay!
            </strong>
            <p style={{ margin: 0, fontSize: 13.5, color: "#e2e8f0", lineHeight: 1.5 }}>
              Mở ngay <b>Vé Học &amp; Thi Thử Thực Chiến 7 Ngày (chỉ 39.000đ)</b> để mở khóa không giới hạn trọn kho{" "}
              <b>20.000 Video bài giải 1080p</b>, làm Bài Test Chẩn Đoán Đầu Khóa và được <b>khấu trừ lại 100% (39.000đ)</b> khi đăng ký khóa chính thức.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button
                type="button"
                onClick={() => onNavigate("/?tripwire=1")}
                style={{
                  padding: "10px 18px",
                  borderRadius: 11,
                  border: "none",
                  background: "#fbbf24",
                  color: "#0f172a",
                  fontWeight: 900,
                  fontSize: 13.5,
                  cursor: "pointer",
                }}
              >
                ⚡ Mở Vé 7 Ngày 39.000đ · Mở khóa Video sau 3 giây
              </button>
              <button
                type="button"
                onClick={() => onNavigate("/?auth=login")}
                style={{
                  padding: "10px 15px",
                  borderRadius: 11,
                  border: "1px solid rgba(255,255,255,0.28)",
                  background: "transparent",
                  color: "#fff",
                  fontWeight: 750,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Đã có tài khoản? Đăng nhập
              </button>
            </div>
          </div>
        ) : null}

        {detail.explanationSummaryTex ? (
          <div
            style={{
              background: "rgba(255, 255, 255, 0.08)",
              borderRadius: 12,
              padding: "11px 14px",
              fontSize: 13.5,
              lineHeight: 1.55,
            }}
          >
            <strong style={{ color: "#a7f3d0" }}>Tóm tắt hướng giải chuẩn (Miễn phí): </strong>
            <MathText>{String(detail.explanationSummaryTex)}</MathText>
          </div>
        ) : null}
      </section>

      {/* Cầu Nối Chuyển Đổi Thông Minh: Luyện Ngay 1 Câu Đổi Số 1-1 Trong 30 Giây */}
      {twin && Array.isArray(twin.options) && twin.options.length >= 2 ? (
        <section
          style={{
            background: "linear-gradient(135deg, #ecfdf5, #eff6ff)",
            border: "2px solid rgba(16, 185, 129, 0.45)",
            borderRadius: 18,
            padding: "18px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 900,
                background: "#059669",
                color: "#ffffff",
                padding: "3px 11px",
                borderRadius: 999,
              }}
            >
              🔁 KIỂM TRA HIỂU BÀI TRONG 30 GIÂY · ĐỔI SỐ SONG SINH 1–1
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  const out = await postJsonV52("/api/v52/duel/create", {
                    senderName: "Bạn cùng lớp",
                    seedQuestionId: Number(detail.questionId),
                    lessonHint: String(detail.lesson || ""),
                    gradeHint: String(detail.grade || "Lớp 12"),
                    senderScore: 3,
                    senderTimeSec: 45,
                  });
                  setDuelBox(out);
                  await copyTextSafeV52(out.zaloShareText);
                  toast.success("Đã chép link Thách đấu Zalo!", "Dán gửi cho bạn cùng bàn ngay nhé.");
                } catch {}
              }}
              style={{
                padding: "6px 12px",
                borderRadius: 9,
                border: "1px solid #0284c7",
                background: "#e0f2fe",
                color: "#0369a1",
                fontSize: 12,
                fontWeight: 850,
                cursor: "pointer",
              }}
            >
              ⚡ Thách đấu bạn cùng bàn 3 câu qua Zalo
            </button>
          </div>

          <p style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
            Xem hiểu Video rồi — em thử tự chọn đáp án câu Đổi số 1–1 dưới đây xem mai lên lớp có ăn chắc điểm câu này không nhé:
          </p>

          <div style={{ background: "#ffffff", padding: 13, borderRadius: 13, border: "1px solid #cbd5e1", fontSize: 14.5, color: "#0f172a" }}>
            <MathText>{String(twin.promptTex)}</MathText>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 9 }}>
            {twin.options.map((opt: string, idx: number) => {
              const chosen = pickedTwinIdx === idx;
              const isCorrect = idx === twin.correctIndex;
              const bg =
                pickedTwinIdx === null
                  ? "#ffffff"
                  : isCorrect
                    ? "#dcfce7"
                    : chosen
                      ? "#fee2e2"
                      : "#ffffff";
              const bd =
                pickedTwinIdx === null
                  ? "#cbd5e1"
                  : isCorrect
                    ? "#16a34a"
                    : chosen
                      ? "#dc2626"
                      : "#cbd5e1";
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPickedTwinIdx(idx)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 11,
                    border: `2px solid ${bd}`,
                    background: bg,
                    color: "#0f172a",
                    fontSize: 13.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <strong style={{ marginRight: 6 }}>{letters[idx] ?? idx + 1}.</strong>
                  <MathText>{stripDuplicateOptionLabel(opt, letters[idx] ?? "")}</MathText>
                </button>
              );
            })}
          </div>

          {pickedTwinIdx !== null ? (
            <div
              style={{
                background: pickedTwinIdx === twin.correctIndex ? "#064e3b" : "#1e293b",
                color: "#f8fafc",
                borderRadius: 14,
                padding: "14px 16px",
                display: "flex",
                flexDirection: "column",
                gap: 9,
              }}
            >
              <strong style={{ fontSize: 14.5, color: pickedTwinIdx === twin.correctIndex ? "#6ee7b7" : "#fde047" }}>
                {pickedTwinIdx === twin.correctIndex
                  ? "🎉 Chính xác! Em đã nắm vững dạng toán này rồi!"
                  : `Chưa trúng bẫy rồi — Đáp án đúng của câu Đổi số là ${letters[twin.correctIndex] ?? twin.answerTex}.`}
              </strong>
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                <MathText>{String(twin.explanationTex)}</MathText>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 9, marginTop: 2 }}>
                <button
                  type="button"
                  onClick={() => onNavigate("/hoc/tren-lop")}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 10,
                    border: "none",
                    background: "#10b981",
                    color: "#052e16",
                    fontWeight: 900,
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  🏫 Vào Phòng học Focus Mode &amp; Bài Test Đầu Khóa →
                </button>
                {!nativeStoreSafe ? (
                  <button
                    type="button"
                    onClick={() => onNavigate("/?tripwire=1")}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 10,
                      border: "none",
                      background: "#fbbf24",
                      color: "#0f172a",
                      fontWeight: 900,
                      fontSize: 12.5,
                      cursor: "pointer",
                    }}
                  >
                    ⚡ Mở Vé 7 Ngày 39.000đ ({detail.recommendedCourse?.courseTitle})
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {duelBox ? (
            <div style={{ background: "#0f172a", color: "#fff", padding: 12, borderRadius: 12, fontSize: 12.5, display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
              <span>Đã tạo phòng <b>#{duelBox.code}</b> — gửi vào Zalo để so tốc độ 3 câu với bạn cùng lớp!</span>
              <button
                type="button"
                onClick={() => onNavigate(`/thach-dau/${duelBox.code}`)}
                style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#38bdf8", color: "#082f49", fontWeight: 850, cursor: "pointer" }}
              >
                Mở phòng #{duelBox.code} →
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* V5.3 B4: Chuỗi lướt nhanh 5 câu bẫy cùng bài (Trap Reel giữ chân người học) */}
      <SameLessonTrapReelSectionV53
        questionId={Number(detail.questionId)}
        lesson={String(detail.lesson || "Chuyên đề Toán")}
        onNavigate={onNavigate}
      />

      {/* Mạng lưới liên kết nội bộ SEO: 4 Câu hỏi cùng chuyên đề có Video */}
      {Array.isArray(detail.relatedQuestions) && detail.relatedQuestions.length > 0 ? (
        <section
          aria-label="Bài tập cùng chuyên đề có Video"
          style={{
            background: "var(--card, #ffffff)",
            border: "1px solid rgba(148, 163, 184, 0.35)",
            borderRadius: 18,
            padding: "16px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 900 }}>
            📚 Bài tập cùng chuyên đề "{detail.lesson}" đã có Video giải chi tiết 1080p
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            {detail.relatedQuestions.map((rq: any) => (
              <a
                key={rq.questionId}
                href={rq.path}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(rq.path);
                }}
                style={{
                  textDecoration: "none",
                  color: "inherit",
                  padding: 12,
                  borderRadius: 12,
                  border: "1px solid rgba(148, 163, 184, 0.32)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 800, color: "#047857" }}>
                  🎬 Câu #{rq.questionId} · {rq.grade}
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.4 }}>{rq.plainPreview}</span>
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}

// ============================================================================
// 3. TRANG THÁCH ĐẤU BẠN CÙNG BÀN 3 CÂU TỐC ĐỘ QUA ZALO (/thach-dau/:code)
// ============================================================================
export function PublicClassmateDuelPageV52({
  code,
  onNavigate,
}: {
  code: string;
  onNavigate: (path: string) => void;
}) {
  const nativeStoreSafe = isNativeApp();
  const [loading, setLoading] = useState(true);
  const [duel, setDuel] = useState<any | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [openVideoSlot, setOpenVideoSlot] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setResult(null);
    setAnswers({});
    setElapsedSec(0);
    fetch(`/api/v52/duel/${encodeURIComponent(code)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled && j?.ok) setDuel(j);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  useEffect(() => {
    if (!duel || result) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [duel, result]);

  if (loading) {
    return (
      <div style={{ maxWidth: 880, margin: "28px auto", padding: "0 16px" }}>
        <p>Đang mở phòng thách đấu #{code}…</p>
      </div>
    );
  }

  if (!duel) {
    return (
      <div style={{ maxWidth: 720, margin: "32px auto", padding: 20, borderRadius: 16, border: "1px solid #cbd5e1" }}>
        <h1 style={{ fontSize: 19, marginTop: 0 }}>Không tìm thấy phòng thách đấu #{code}</h1>
        <button type="button" className="sr-btn-primary" onClick={() => onNavigate("/")}>
          ← Về Mặt tiền Học Gì Học Đi
        </button>
      </div>
    );
  }

  const letters = ["A", "B", "C", "D"];
  const answeredCount = Object.keys(answers).length;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await postJsonV52(`/api/v52/duel/${encodeURIComponent(duel.code)}/submit`, {
        answers,
        elapsedSec: Math.max(3, elapsedSec),
      });
      setResult(res);
    } catch (err) {
      toast.error("Chưa nộp được bài thi đấu", err instanceof Error ? err.message : "");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main style={{ maxWidth: 960, margin: "20px auto 40px", padding: "0 16px", display: "flex", flexDirection: "column", gap: 16 }}>
      <section
        style={{
          background: "linear-gradient(135deg, #0f172a, #064e3b)",
          color: "#f8fafc",
          borderRadius: 18,
          padding: "16px 20px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div>
          <span style={{ fontSize: 11.5, fontWeight: 900, color: "#fde047" }}>
            ⚡ PHÒNG THÁCH ĐẤU TỐC ĐỘ 3 CÂU · MÃ #{duel.code} · {duel.gradeLabel}
          </span>
          <h1 style={{ margin: "3px 0 4px", fontSize: "clamp(17px, 2.2vw, 22px)", fontWeight: 900 }}>
            Lời thách đấu từ {duel.senderName}: {duel.senderScore}/{duel.senderTotal} câu đúng trong {duel.senderTimeSec} giây!
          </h1>
          <div style={{ fontSize: 13, color: "#cbd5e1" }}>
            Chuyên đề: <b>{duel.topicTitle}</b> · Giải nhanh 3 câu dưới đây để so bảng điểm &amp; mở Video thầy chữa!
          </div>
        </div>
        <div
          style={{
            background: "rgba(255,255,255,0.12)",
            border: "1px solid rgba(255,255,255,0.22)",
            borderRadius: 13,
            padding: "8px 15px",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 11, color: "#a7f3d0", fontWeight: 800 }}>ĐỒNG HỒ TỐC ĐỘ</div>
          <div style={{ fontSize: 22, fontWeight: 900, fontFamily: "monospace" }}>{elapsedSec}s</div>
        </div>
      </section>

      <div style={{ display: "grid", gap: 14 }}>
        {(duel.questions ?? []).map((q: any) => {
          const gradedItem = result?.graded?.find((g: any) => g.slot === q.slot);
          const picked = answers[String(q.slot)] ?? "";
          return (
            <article
              key={q.slot}
              style={{
                background: "var(--card, #ffffff)",
                border: "1.5px solid rgba(148, 163, 184, 0.35)",
                borderRadius: 16,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 11,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ color: "#047857" }}>Câu tốc độ 0{q.slot}/03</strong>
                {gradedItem ? (
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 850,
                      padding: "3px 10px",
                      borderRadius: 999,
                      background: gradedItem.isCorrect ? "#dcfce7" : "#fee2e2",
                      color: gradedItem.isCorrect ? "#166534" : "#991b1b",
                    }}
                  >
                    {gradedItem.isCorrect ? "✓ Chính xác" : `✕ Đáp án đúng: ${gradedItem.correctLetter}`}
                  </span>
                ) : null}
              </div>

              <div style={{ fontSize: 14.5, lineHeight: 1.55 }}>
                <MathText>{String(q.promptTex)}</MathText>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 8 }}>
                {(q.options ?? []).map((opt: string, idx: number) => {
                  const letter = letters[idx] ?? "A";
                  const isChosen = picked === letter;
                  const isRightAfter = gradedItem && gradedItem.correctLetter === letter;
                  const isWrongChosen = gradedItem && isChosen && !gradedItem.isCorrect;
                  const bg = isRightAfter
                    ? "#dcfce7"
                    : isWrongChosen
                      ? "#fee2e2"
                      : isChosen
                        ? "#dbeafe"
                        : "rgba(248, 250, 252, 0.85)";
                  const bd = isRightAfter
                    ? "#16a34a"
                    : isWrongChosen
                      ? "#dc2626"
                      : isChosen
                        ? "#2563eb"
                        : "#cbd5e1";
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={Boolean(result)}
                      onClick={() => setAnswers((prev) => ({ ...prev, [String(q.slot)]: letter }))}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 11,
                        border: `2px solid ${bd}`,
                        background: bg,
                        color: "#0f172a",
                        fontSize: 13.5,
                        fontWeight: 700,
                        cursor: result ? "default" : "pointer",
                      }}
                    >
                      <strong style={{ marginRight: 6 }}>{letter}.</strong>
                      <MathText>{stripDuplicateOptionLabel(opt, letter)}</MathText>
                    </button>
                  );
                })}
              </div>

              {gradedItem ? (
                <div
                  style={{
                    background: "rgba(15, 23, 42, 0.04)",
                    borderRadius: 12,
                    padding: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <div>
                    <b>Giải thích nhanh:</b> <MathText>{String(gradedItem.explanationTex)}</MathText>
                  </div>
                  {gradedItem.videoStreamUrl ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => setOpenVideoSlot((s) => (s === q.slot ? null : q.slot))}
                        style={{
                          padding: "6px 12px",
                          borderRadius: 8,
                          border: "none",
                          background: "#047857",
                          color: "#fff",
                          fontWeight: 800,
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        {openVideoSlot === q.slot ? "Ẩn Video bài giải" : "🎬 Xem Video thầy chữa câu này (1080p)"}
                      </button>
                      {openVideoSlot === q.slot ? (
                        <video
                          src={gradedItem.videoStreamUrl}
                          controls
                          autoPlay
                          controlsList="nodownload"
                          playsInline
                          style={{ width: "100%", marginTop: 8, borderRadius: 10, maxHeight: 300, background: "#000" }}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      {!result ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 750 }}>Đã chọn: {answeredCount}/3 câu</span>
          <button
            type="button"
            className="sr-btn-primary"
            disabled={submitting || answeredCount === 0}
            onClick={() => void handleSubmit()}
            style={{ padding: "12px 24px", fontSize: 14.5, fontWeight: 900, borderRadius: 13 }}
          >
            {submitting ? "Đang chấm tốc độ…" : `⚡ Chấm Điểm & So Tốc Độ Với ${duel.senderName}`}
          </button>
        </div>
      ) : (
        <section
          style={{
            background: "linear-gradient(135deg, #064e3b, #0f172a)",
            color: "#f8fafc",
            borderRadius: 18,
            padding: "18px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 11,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18.5, fontWeight: 900, color: "#fde047" }}>{result.verdictTitle}</h2>
          {!nativeStoreSafe && result.duoOffer ? (
            <>
              <div style={{ fontSize: 14.5, fontWeight: 850, color: "#a7f3d0" }}>{result.duoOffer.headline}</div>
              <p style={{ margin: 0, fontSize: 13.5, color: "#e2e8f0", lineHeight: 1.55 }}>{result.duoOffer.detail}</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => onNavigate("/#sr-shelf-exams")}
                  style={{
                    padding: "10px 18px",
                    borderRadius: 11,
                    border: "none",
                    background: "#10b981",
                    color: "#052e16",
                    fontWeight: 900,
                    fontSize: 13.5,
                    cursor: "pointer",
                  }}
                >
                  👯 Xem Gói Đôi Bạn Cùng Bàn (2 Gmail riêng) →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("/?tripwire=1")}
                  style={{
                    padding: "10px 16px",
                    borderRadius: 11,
                    border: "none",
                    background: "#fbbf24",
                    color: "#0f172a",
                    fontWeight: 900,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  ⚡ Mở Vé Học &amp; Thi Thử 7 Ngày (39.000đ)
                </button>
              </div>
            </>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => onNavigate("/hoc/tren-lop")}
                style={{
                  padding: "10px 18px",
                  borderRadius: 11,
                  border: "none",
                  background: "#10b981",
                  color: "#052e16",
                  fontWeight: 900,
                  fontSize: 13.5,
                  cursor: "pointer",
                }}
              >
                🏫 Vào Sảnh Trên Lớp Luyện Tiếp →
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
