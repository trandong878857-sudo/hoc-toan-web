import { useState, type ReactNode } from "react";
import { api } from "./api";
import {
  countdownLabel,
  daysUntil,
  EXAM_COUNTDOWN_ENTRIES,
  formatExamDate,
  type ExamCountdownEntry,
  type ShowroomExamTargetFilter,
} from "./examDates";
import {
  DEFAULT_DYNAMIC_EXAM_CARDS,
  parseIsoExamDate,
  type DynamicExamCard,
} from "./SiteBlocks";

type AlertTrackKey = "vact" | "hsca" | "sat" | "tot_nghiep";

const ALERT_TRACK_OPTIONS: Array<{ key: AlertTrackKey; label: string }> = [
  { key: "vact", label: "V-ACT ĐHQG-HCM (Đợt 1 & 2)" },
  { key: "hsca", label: "H-SCA ĐHSP TP.HCM (Báo ngay khi có lịch)" },
  { key: "sat", label: "Digital SAT 2027 (Đợt T3, T5, T6)" },
  { key: "tot_nghiep", label: "Tốt nghiệp THPT 2027 (Cổng QLT)" },
];

const BUYER_EMAIL_CACHE_KEY = "ht-showroom-buyer-email";

function inferAlertTrackKey(card: DynamicExamCard): AlertTrackKey {
  const lower = `${card.id} ${card.name}`.toLowerCase();
  if (lower.includes("sat")) return "sat";
  if (lower.includes("h-sca") || lower.includes("hsca") || lower.includes("chuyên biệt")) return "hsca";
  if (lower.includes("v-act") || lower.includes("vact") || lower.includes("năng lực")) return "vact";
  return "tot_nghiep";
}

function inferTargetFromCard(
  card: DynamicExamCard,
  preset?: ExamCountdownEntry,
): {
  filter: ShowroomExamTargetFilter;
  cta: string;
} | null {
  if (preset?.targetFilter) {
    return {
      filter: preset.targetFilter,
      cta: preset.packCtaLabel || "Luyện đúng kỳ thi em chọn",
    };
  }
  const lower = `${card.id} ${card.name}`.toLowerCase();
  if (lower.includes("sat")) {
    return { filter: "sat_math", cta: "Ôn Bộ 20 Đề SAT" };
  }
  if (lower.includes("h-sca") || lower.includes("hsca") || lower.includes("chuyên biệt") || lower.includes("sư phạm")) {
    return { filter: "hsca_10_10", cta: "Xem Bộ 20 Đề H-SCA" };
  }
  if (lower.includes("v-act") || lower.includes("vact") || lower.includes("năng lực")) {
    return { filter: "vact_20", cta: "Xem Trọn Bộ 20 Đề V-ACT" };
  }
  if (lower.includes("tốt nghiệp") || lower.includes("thpt")) {
    return { filter: "tn_7plus", cta: "Mở Kho Đề Trường & Sở 2026–2027" };
  }
  return null;
}

function badgeToneStyle(id: string): { background: string; color: string } {
  if (id.includes("sat")) return { background: "rgba(124,58,237,0.12)", color: "#6d28d9" };
  if (id.includes("vact")) return { background: "rgba(16,185,129,0.13)", color: "#047857" };
  if (id.includes("hsca")) return { background: "rgba(79,70,229,0.12)", color: "#4338ca" };
  return { background: "rgba(37,99,235,0.12)", color: "#1d4ed8" };
}

export default function ExamCountdown({
  titleNode,
  cards,
  editable = false,
}: {
  titleNode?: ReactNode;
  cards?: DynamicExamCard[];
  editable?: boolean;
} = {}) {
  const [showRegNotes, setShowRegNotes] = useState(true);
  const [selectedTracks, setSelectedTracks] = useState<AlertTrackKey[]>([
    "vact",
    "hsca",
    "tot_nghiep",
  ]);
  const [studentName, setStudentName] = useState("");
  const [grade, setGrade] = useState("12_2k9");
  const [email, setEmail] = useState(() => {
    try {
      return window.localStorage.getItem(BUYER_EMAIL_CACHE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [subscribedDone, setSubscribedDone] = useState(false);

  const source = cards && cards.length > 0 ? cards : DEFAULT_DYNAMIC_EXAM_CARDS;
  const displayCards = editable ? source : source.filter((c) => c.visible !== false);
  const todayStr = new Date().toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const handleJumpToPack = (filter: ShowroomExamTargetFilter) => {
    window.dispatchEvent(
      new CustomEvent("ht:showroom-select-filter", { detail: { filter, scrollToShelf: true } }),
    );
    window.setTimeout(() => {
      const el =
        document.getElementById("sr-shelf-exam-10-10") ??
        document.querySelector(".sr-root") ??
        document.querySelector(".public-library-showcase");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  };

  const handleQuickPickAlert = (track: AlertTrackKey) => {
    setSelectedTracks((prev) => (prev.includes(track) ? prev : [...prev, track]));
    setSubscribedDone(false);
    setErrorMsg("");
    const box = document.getElementById("ec-2k9-lead-funnel");
    if (box) box.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      const inp = document.getElementById("ec-alert-email-input") as HTMLInputElement | null;
      inp?.focus();
    }, 320);
  };

  const toggleTrack = (track: AlertTrackKey) => {
    setSelectedTracks((prev) =>
      prev.includes(track) ? prev.filter((k) => k !== track) : [...prev, track],
    );
    setErrorMsg("");
  };

  const handleSubmitAlert = async () => {
    setErrorMsg("");
    const cleanEmail = email.trim().toLowerCase();
    if (selectedTracks.length === 0) {
      setErrorMsg("Em hãy tích chọn ít nhất 1 kỳ thi muốn nhận email nhắc lịch mở cổng nhé.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg("Em vui lòng nhập đúng địa chỉ email đang sử dụng (ví dụ: minhkhoi2k9@gmail.com).");
      return;
    }
    if (!consent) {
      setErrorMsg("Em cần tích ô đồng ý nhận email nhắc lịch theo Chính sách bảo vệ dữ liệu cá nhân.");
      return;
    }

    setSubmitting(true);
    try {
      const rpc = api as unknown as {
        subscribeExamRegistrationAlert: (args: {
          email: string;
          studentName?: string;
          grade?: string;
          examKeys: AlertTrackKey[];
          personalDataConsent: boolean;
        }) => Promise<{ ok: boolean }>;
      };
      await rpc.subscribeExamRegistrationAlert({
        email: cleanEmail,
        studentName: studentName.trim() || undefined,
        grade,
        examKeys: selectedTracks,
        personalDataConsent: true,
      });
      try {
        window.localStorage.setItem(BUYER_EMAIL_CACHE_KEY, cleanEmail);
      } catch {}
      window.dispatchEvent(
        new CustomEvent("ht:showroom-buyer-email-updated", {
          detail: { email: cleanEmail, name: studentName.trim() },
        }),
      );
      setEmail(cleanEmail);
      setSubscribedDone(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu đăng ký nhắc lịch lúc này, em thử lại nhé.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ec-showroom" aria-label="Đếm ngược kỳ thi 2027 và cổng đăng ký chính thức">
      <style>{`
        .ec-showroom { margin: 16px auto 28px; display: flex; flex-direction: column; gap: 18px; }
        .ec-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px; }
        .ec-kicker-row { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 4px; }
        .ec-kicker { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #e11d48; display: inline-flex; align-items: center; gap: 6px; }
        .ec-dot { width: 8px; height: 8px; border-radius: 999px; background: #e11d48; display: inline-block; }
        .ec-today-pill { font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: rgba(148,163,184,0.16); }
        .ec-title { margin: 0; font-size: clamp(20px, 2.5vw, 27px); font-weight: 900; line-height: 1.22; letter-spacing: -0.01em; }
        .ec-sub { margin: 4px 0 0; font-size: 13.5px; opacity: 0.8; max-width: 780px; line-height: 1.5; }
        .ec-toggle-btn { border: 1px solid var(--border, rgba(148,163,184,0.34)); background: var(--surface, var(--panel, #ffffff)); color: inherit; padding: 9px 14px; border-radius: 14px; font-size: 12.5px; font-weight: 750; cursor: pointer; transition: border-color 0.15s ease; }
        .ec-toggle-btn:hover { border-color: #2563eb; }

        .ec-notes-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
        .ec-note-card { border-radius: 18px; padding: 13px 15px; font-size: 12.5px; line-height: 1.48; border: 1px solid rgba(148,163,184,0.25); }
        .ec-note-card.is-amber { background: rgba(245,158,11,0.09); border-color: rgba(245,158,11,0.32); }
        .ec-note-card.is-blue { background: rgba(37,99,235,0.08); border-color: rgba(37,99,235,0.25); }
        .ec-note-card.is-emerald { background: rgba(16,185,129,0.08); border-color: rgba(16,185,129,0.26); }
        .ec-note-card strong.ec-note-head { display: block; font-size: 12.5px; font-weight: 850; margin-bottom: 3px; }

        .ec-cards-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(222px, 1fr)); gap: 14px; }
        .ec-card { background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.28)); border-radius: 22px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; gap: 14px; box-shadow: 0 8px 24px rgba(15,23,42,0.04); transition: transform 0.18s ease, box-shadow 0.18s ease; }
        .ec-card:hover { transform: translateY(-3px); box-shadow: 0 14px 32px rgba(15,23,42,0.08); }
        .ec-card.is-hidden-card { opacity: 0.55; border-style: dashed; }
        .ec-top-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
        .ec-org-badge { font-size: 10.5px; font-weight: 800; padding: 3px 9px; border-radius: 999px; letter-spacing: 0.02em; }
        .ec-days-pill { font-size: 12px; font-weight: 900; padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
        .ec-days-pill.is-urgent { background: #e11d48; color: #ffffff; box-shadow: 0 4px 12px rgba(225,29,72,0.24); }
        .ec-days-pill.is-active { background: #2563eb; color: #ffffff; box-shadow: 0 4px 12px rgba(37,99,235,0.2); }
        .ec-days-pill.is-today { background: #f59e0b; color: #0f172a; }
        .ec-days-pill.is-muted { background: rgba(148,163,184,0.16); color: inherit; opacity: 0.85; font-weight: 750; }

        .ec-card-name { margin: 0; font-size: 16px; font-weight: 900; line-height: 1.32; }
        .ec-meta-list { display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; line-height: 1.42; }
        .ec-date-line { font-weight: 750; }
        .ec-tentative { color: #d97706; font-weight: 700; font-size: 11.5px; }
        .ec-reg-line { color: #047857; font-weight: 750; }
        .ec-extra-line { font-size: 11.5px; opacity: 0.72; }

        .ec-actions { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px solid var(--border, rgba(148,163,184,0.2)); }
        .ec-portal-link { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 11px; border-radius: 12px; background: rgba(148,163,184,0.13); color: inherit; text-decoration: none; font-size: 12px; font-weight: 750; transition: background 0.15s ease; }
        .ec-portal-link:hover { background: rgba(148,163,184,0.24); text-decoration: none; }
        .ec-secondary-link { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 11px; border-radius: 11px; border: 1px solid var(--border, rgba(148,163,184,0.28)); color: inherit; text-decoration: none; font-size: 11.5px; font-weight: 650; opacity: 0.88; }
        .ec-secondary-link:hover { opacity: 1; border-color: #2563eb; }
        .ec-pack-jump-btn { border: 0; width: 100%; padding: 8.5px 11px; border-radius: 12px; background: rgba(37,99,235,0.11); color: #1d4ed8; font-size: 12px; font-weight: 850; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; transition: background 0.15s ease, color 0.15s ease; }
        .ec-pack-jump-btn:hover { background: #2563eb; color: #ffffff; }
        .ec-bell-btn { border: 1px solid rgba(245,158,11,0.45); width: 100%; padding: 6.5px 10px; border-radius: 11px; background: rgba(245,158,11,0.1); color: #b45309; font-size: 11.5px; font-weight: 800; cursor: pointer; transition: background 0.15s ease; }
        .ec-bell-btn:hover { background: rgba(245,158,11,0.2); }

        .ec-funnel-box { border-radius: 26px; background: linear-gradient(130deg, #0f172a 0%, #172554 55%, #1e1b4b 100%); color: #ffffff; padding: 24px 26px; border: 1px solid rgba(59,130,246,0.34); box-shadow: 0 18px 42px rgba(15,23,42,0.18); display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 22px; align-items: start; }
        .ec-funnel-pill { border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.1); color: #e2e8f0; padding: 8px 13px; border-radius: 12px; font-size: 12px; font-weight: 750; cursor: pointer; transition: all 0.15s ease; }
        .ec-funnel-pill.is-selected { background: #34d399; color: #0f172a; border-color: #6ee7b7; font-weight: 850; }
        .ec-funnel-form { background: var(--surface, var(--panel, #ffffff)); color: var(--fg, #0f172a); border-radius: 20px; padding: 18px; border: 1px solid var(--border, rgba(148,163,184,0.28)); display: flex; flex-direction: column; gap: 11px; }
        .ec-funnel-input { width: 100%; box-sizing: border-box; padding: 9.5px 12px; border-radius: 11px; border: 1px solid var(--border, rgba(148,163,184,0.38)); background: transparent; color: inherit; font-size: 13px; }
        .ec-funnel-submit { border: 0; width: 100%; padding: 11.5px 16px; border-radius: 13px; background: #2563eb; color: #ffffff; font-size: 13.5px; font-weight: 900; cursor: pointer; box-shadow: 0 6px 18px rgba(37,99,235,0.28); transition: background 0.15s ease; }
        .ec-funnel-submit:hover { background: #1d4ed8; }
        .ec-funnel-submit:disabled { opacity: 0.6; cursor: wait; }
      `}</style>

      <div className="ec-head">
        <div>
          <div className="ec-kicker-row">
            <span className="ec-kicker">
              <span className="ec-dot" />
              Trạm theo dõi kỳ thi 2027 · Tự động đếm ngược theo ngày thực tế
            </span>
            <span className="ec-today-pill">Hôm nay: {todayStr}</span>
          </div>
          <h2 className="ec-title">
            {titleNode ?? "Đếm Ngược Ngày Thi · Lịch Mở Cổng & Link Đăng Ký Chính Thức"}
          </h2>
          <p className="ec-sub">
            Tra cứu nhanh lịch mở cổng đăng ký chính thống của Bộ GD&amp;ĐT, ĐHQG TP.HCM, ĐHSP TP.HCM và College Board để không lỡ hạn nộp hồ sơ — bấm một chạm vào thẳng bộ đề sát kỳ thi em chọn.
          </p>
        </div>

        <button
          type="button"
          className="ec-toggle-btn"
          onClick={() => setShowRegNotes((v) => !v)}
        >
          {showRegNotes ? "Ẩn lưu ý quy chế 2027" : "Xem lưu ý quy chế 2027"}
        </button>
      </div>

      {showRegNotes ? (
        <div className="ec-notes-grid">
          <article className="ec-note-card is-amber">
            <strong className="ec-note-head">Quy chế tuyển sinh 2027 (TT 95/2026/TT-BGDĐT)</strong>
            <span>
              Hiệu lực từ <b>01/01/2027</b>: mỗi ngành xét tối đa <b>3 phương thức</b>, tổng điểm cộng ưu tiên chứng chỉ/giải thưởng không quá <b>0,5 điểm / thang 30</b> — điểm bài thi thực chất quyết định trực tiếp.
            </span>
          </article>
          <article className="ec-note-card is-blue">
            <strong className="ec-note-head">V-ACT ĐHQG-HCM giữ 2 đợt trước kỳ thi Tốt nghiệp</strong>
            <span>
              Đợt 1 mở đăng ký từ <b>22/01–12/02/2027</b> (120 câu · 150 phút · 360.000đ/lượt). Thí sinh lưu ý hoàn tất cả bước đóng lệ phí đúng hạn trên cổng ĐHQG-HCM.
            </span>
          </article>
          <article className="ec-note-card is-emerald">
            <strong className="ec-note-head">Chỉ dẫn cổng đăng ký chính thống (HTTPS)</strong>
            <span>
              Toàn bộ đường dẫn bên dưới trỏ trực tiếp tới trang chính thức của đơn vị tổ chức thi (<code>vnuhcm.edu.vn</code>, <code>hcmue.edu.vn</code>, <code>moet.gov.vn</code>, <code>collegeboard.org</code>).
            </span>
          </article>
        </div>
      ) : null}

      <div className="ec-cards-grid">
        {displayCards.map((entry) => {
          const preset = EXAM_COUNTDOWN_ENTRIES.find((x) => x.id === entry.id);
          const parsedDate = parseIsoExamDate(entry.examDate);
          const days = parsedDate ? daysUntil(parsedDate) : null;
          const dateDisplay =
            entry.dateText.trim() || (parsedDate ? formatExamDate(parsedDate) : "");
          const safeUrl = /^https?:\/\//i.test(entry.infoUrl.trim()) ? entry.infoUrl.trim() : "";
          const safeSecondaryUrl =
            preset?.secondaryUrl && /^https?:\/\//i.test(preset.secondaryUrl.trim())
              ? preset.secondaryUrl.trim()
              : "";
          const regText = entry.registration.trim() || (preset?.registration ?? "");
          const jumpTarget = inferTargetFromCard(entry, preset);
          const alertTrack = inferAlertTrackKey(entry);
          const tone = badgeToneStyle(entry.id);

          let pillClass = "ec-days-pill is-muted";
          let pillText = entry.dateText.trim() || "Đang chờ lịch chính thức";
          if (days !== null) {
            pillText = countdownLabel(days);
            if (days > 0 && days <= 100) pillClass = "ec-days-pill is-urgent";
            else if (days > 0) pillClass = "ec-days-pill is-active";
            else if (days === 0) pillClass = "ec-days-pill is-today";
          }

          return (
            <article
              key={entry.id}
              className={`ec-card exam-countdown-card${editable && !entry.visible ? " is-hidden-card" : ""}`}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="ec-top-row">
                  <span className="ec-org-badge" style={tone}>
                    {preset?.codeBadge || "KỲ THI 2027"}
                  </span>
                  <span className={pillClass}>{pillText}</span>
                </div>

                <h3 className="ec-card-name">
                  {entry.name.includes("(H-SCA 2027)") ? (
                    <>
                      {entry.name.split("(H-SCA 2027)")[0]}
                      <span style={{ whiteSpace: "nowrap" }}>(H-SCA 2027)</span>
                      {entry.name.split("(H-SCA 2027)").slice(1).join("(H-SCA 2027)")}
                    </>
                  ) : (
                    entry.name
                  )}
                  {editable && !entry.visible ? (
                    <small className="exam-card-hidden-badge"> (đang ẩn)</small>
                  ) : null}
                </h3>

                <div className="ec-meta-list">
                  {dateDisplay ? (
                    <div className="ec-date-line">
                      📅 {dateDisplay}
                      {entry.tentative ? <span className="ec-tentative"> (dự kiến)</span> : null}
                    </div>
                  ) : null}
                  {regText ? <div className="ec-reg-line">⏰ {regText}</div> : null}
                  {preset?.extraNote ? (
                    <div className="ec-extra-line">{preset.extraNote}</div>
                  ) : null}
                </div>
              </div>

              <div className="ec-actions">
                {safeSecondaryUrl ? (
                  <a
                    href={safeSecondaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ec-portal-link"
                  >
                    <span>{preset?.secondaryLabel || "Cổng đăng ký thí sinh"}</span>
                    <span>↗</span>
                  </a>
                ) : null}
                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={safeSecondaryUrl ? "ec-secondary-link" : "ec-portal-link"}
                  >
                    <span>{entry.infoLabel.trim() || "Cổng thông tin chính thức"}</span>
                    <span>↗</span>
                  </a>
                ) : null}
                {jumpTarget ? (
                  <button
                    type="button"
                    className="ec-pack-jump-btn"
                    onClick={() => handleJumpToPack(jumpTarget.filter)}
                  >
                    <span>{jumpTarget.cta}</span>
                    <span>→</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ec-bell-btn"
                  onClick={() => handleQuickPickAlert(alertTrack)}
                >
                  🔔 Nhắc mở cổng qua Email
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Phễu thu hút học sinh 2K9: Đăng ký nhận Email nhắc lịch mở cổng thi miễn phí */}
      <div id="ec-2k9-lead-funnel" className="ec-funnel-box">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <span style={{ padding: "4px 12px", borderRadius: 999, background: "#fbbf24", color: "#0f172a", fontSize: 11.5, fontWeight: 900, textTransform: "uppercase" }}>
              🔔 Miễn phí 100% · Chống trễ hạn đăng ký &amp; đóng lệ phí
            </span>
          </div>
          <h3 style={{ margin: 0, fontSize: "clamp(18px, 2.2vw, 23px)", fontWeight: 900, lineHeight: 1.28 }}>
            Nhận Email Nhắc Mở Cổng Đăng Ký V-ACT, H-SCA, SAT &amp; Tốt Nghiệp THPT 2027
          </h3>
          <p style={{ margin: 0, fontSize: 13.5, color: "#e2e8f0", lineHeight: 1.55 }}>
            Chọn các kỳ thi em dự định tham gia — hệ thống tự động gửi email nhắc <b>trước 3 ngày mở cổng</b>, <b>sáng ngày mở cổng</b>, <b>48 giờ trước khi khóa cổng đóng lệ phí</b> (và báo ngay trong ngày ĐHSP TP.HCM công bố lịch H-SCA chính thức!):
          </p>

          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", color: "#cbd5e1", marginBottom: 8 }}>
              1. Chọn các kỳ thi muốn nhận chuông nhắc ({selectedTracks.length}/4 đã chọn):
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {ALERT_TRACK_OPTIONS.map((opt) => {
                const active = selectedTracks.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={`ec-funnel-pill${active ? " is-selected" : ""}`}
                    onClick={() => toggleTrack(opt.key)}
                  >
                    {active ? "✓ " : "+ "}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ padding: "11px 14px", borderRadius: 14, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.18)", color: "#e2e8f0", fontSize: 12.5, lineHeight: 1.48 }}>
            <b style={{ color: "#fde047" }}>🎁 Gửi kèm ngay trong email xác nhận:</b> Bảng tổng hợp lịch đăng ký + link cổng chính thống 2027 theo kỳ thi em chọn &amp; quyền trải nghiệm 5 câu chốt điểm miễn phí.
          </div>
        </div>

        <div className="ec-funnel-form">
          {subscribedDone ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "6px 2px" }}>
              <span style={{ alignSelf: "flex-start", padding: "4px 11px", borderRadius: 999, background: "rgba(16,185,129,0.16)", color: "#047857", fontSize: 11.5, fontWeight: 900 }}>
                ✓ ĐÃ BẬT CHUÔNG NHẮC LỊCH MỞ CỔNG 2027
              </span>
              <h4 style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>
                Đã gửi bảng tổng hợp lịch thi tới {email}!
              </h4>
              <p style={{ margin: 0, fontSize: 13, opacity: 0.84, lineHeight: 1.5 }}>
                Hệ thống sẽ tự nhắc em trước 3 ngày mở cổng và trước 48 giờ khóa cổng đóng lệ phí. Em nhớ kiểm tra hộp thư đến (hoặc mục Quảng cáo/Cập nhật) nhé!
              </p>
              <button
                type="button"
                className="ec-toggle-btn"
                onClick={() => setSubscribedDone(false)}
              >
                Cập nhật lại kỳ thi nhận nhắc
              </button>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 11.5, fontWeight: 850, textTransform: "uppercase", letterSpacing: "0.04em", color: "#2563eb" }}>
                2. Điền email nhận thông báo tự động
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 8 }}>
                <div>
                  <label htmlFor="ec-alert-name-input" style={{ display: "block", fontSize: 11.5, fontWeight: 700, opacity: 0.78, marginBottom: 4 }}>
                    Tên gọi của em
                  </label>
                  <input
                    id="ec-alert-name-input"
                    data-vn-ime
                    className="ec-funnel-input"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="VD: Minh Khôi"
                  />
                </div>
                <div>
                  <label htmlFor="ec-alert-grade-select" style={{ display: "block", fontSize: 11.5, fontWeight: 700, opacity: 0.78, marginBottom: 4 }}>
                    Khối lớp
                  </label>
                  <select
                    id="ec-alert-grade-select"
                    className="ec-funnel-input"
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                  >
                    <option value="12_2k9">2K9 · Lớp 12</option>
                    <option value="11_2k10">2K10 · Lớp 11</option>
                    <option value="parent_free">Phụ huynh / Tự do</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ec-alert-email-input" style={{ display: "block", fontSize: 11.5, fontWeight: 700, opacity: 0.78, marginBottom: 4 }}>
                  Email nhận chuông nhắc mở cổng (*)
                </label>
                <input
                  id="ec-alert-email-input"
                  type="email"
                  className="ec-funnel-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="VD: minhkhoi2k9@gmail.com"
                />
              </div>

              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 11.5, lineHeight: 1.45, opacity: 0.88, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  Em đồng ý nhận email nhắc lịch mở cổng kỳ thi đã chọn &amp; lộ trình ôn tập theo{" "}
                  <a href="/chinh-sach/bao-mat-du-lieu" target="_blank" rel="noreferrer" style={{ color: "#2563eb", fontWeight: 700 }}>
                    Chính sách bảo vệ dữ liệu cá nhân
                  </a>{" "}
                  (miễn phí, có link hủy 1 chạm trong mọi email).
                </span>
              </label>

              {errorMsg ? (
                <div style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(225,29,72,0.1)", border: "1px solid rgba(225,29,72,0.3)", color: "#be123c", fontSize: 12, fontWeight: 700 }}>
                  {errorMsg}
                </div>
              ) : null}

              <button
                type="button"
                className="ec-funnel-submit"
                disabled={submitting}
                onClick={() => void handleSubmitAlert()}
              >
                {submitting ? "Đang bật chuông nhắc lịch…" : "Bật nhắc lịch mở cổng miễn phí"}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
