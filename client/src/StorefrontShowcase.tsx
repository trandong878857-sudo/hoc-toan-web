import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
} from "./LegalFooter";
import { MathText } from "./MathText";
import { isNativeApp } from "./nativeApp";
import { QrCodeImage } from "./QrCode";
import { formatActionError, toast } from "./Toast";

const moneyFmt = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

const fmtVndPlain = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")}đ`;

const BUYER_EMAIL_CACHE_KEY = "ht-showroom-buyer-email";

type CourseTier = "basic" | "advanced";
type TargetFilter = "all" | "tn_7plus" | "dgnl_vact_hsca" | "sat_math" | "sgk";

export interface ShowroomCourseCard {
  id: number;
  title: string;
  grade: string;
  description: string;
  productKind: "tripwire_pack" | "exam_pack" | "course_2tier";
  targetSegment: string;
  storefrontShelf: "none" | "tripwire" | "exam_10_10" | "sgk_sbt";
  badgeText: string;
  listPriceVnd: number;
  priceVnd: number;
  advancedPriceVnd: number;
  earlyUpgradeDiffVnd: number;
  lateUpgradeDiffVnd: number;
  earlyUpgradeDays: number;
  duoPriceVnd: number;
  status: "draft" | "published";
  originalExamCount: number;
  twinExamCount: number;
  lessonCount: number;
  enrolledTier: CourseTier | null;
}

export interface ShowroomBundleCard {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  badgeText: string;
  grade: string;
  listPriceVnd: number;
  priceVnd: number;
  grantPlusDays: number;
  isFeatured: boolean;
  status: "draft" | "published";
  items: Array<{ courseId: number; courseTitle: string; grantedTier: CourseTier }>;
}

type CheckoutTarget = {
  targetKind: "course" | "bundle";
  targetId: number;
  title: string;
  tier: CourseTier;
  orderPurpose: "new_purchase" | "tier_upgrade" | "bundle_purchase";
  duoAvailable: boolean;
  basePriceVnd: number;
  duoPriceVnd: number;
  gradeHint: string;
};

function readCachedBuyerEmail(): string {
  try {
    return window.localStorage.getItem(BUYER_EMAIL_CACHE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveCachedBuyerEmail(email: string): void {
  try {
    if (email) window.localStorage.setItem(BUYER_EMAIL_CACHE_KEY, email.trim().toLowerCase());
  } catch {}
}

function segmentBadgeTone(seg: string): string {
  if (seg === "tn_85plus") return "sr-badge-indigo";
  if (seg === "dgnl_vact_hsca") return "sr-badge-emerald";
  if (seg === "sat_math") return "sr-badge-purple";
  if (seg.startsWith("sgk")) return "sr-badge-emerald";
  return "sr-badge-blue";
}

export function StorefrontShowcase({
  accessCode,
  sessionToken,
  ownerPreview = false,
  onOpenCourse,
  onClaimedSession,
}: {
  accessCode?: string;
  sessionToken?: string;
  ownerPreview?: boolean;
  onOpenCourse?: (courseId: number) => void;
  onClaimedSession?: (token: string, courseId: number) => void;
}) {
  const compliance = usePublicComplianceConfig();
  const commerceMode = compliance.data?.commerceMode ?? "review";
  const native = isNativeApp();
  const [filter, setFilter] = useState<TargetFilter>("all");
  const [tierChoiceByCourse, setTierChoiceByCourse] = useState<Record<number, CourseTier>>({});
  const [previewCourseId, setPreviewCourseId] = useState<number | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
  const [cachedEmail, setCachedEmail] = useState<string>(() => readCachedBuyerEmail());

  useEffect(() => {
    const onSelectFilter = (ev: Event) => {
      const custom = ev as CustomEvent<{ filter?: TargetFilter; scrollToShelf?: boolean }>;
      const next = custom.detail?.filter;
      if (next === "all" || next === "tn_7plus" || next === "dgnl_vact_hsca" || next === "sat_math" || next === "sgk") {
        setFilter(next);
        window.requestAnimationFrame(() => {
          window.setTimeout(() => {
            const shelf = document.getElementById("sr-shelf-exam-10-10");
            if (shelf) {
              shelf.scrollIntoView({ behavior: "smooth", block: "start" });
              shelf.classList.add("sr-shelf-highlighted");
              window.setTimeout(() => shelf.classList.remove("sr-shelf-highlighted"), 1600);
            }
          }, 70);
        });
      }
    };
    const onBuyerEmailUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<{ email?: string }>;
      if (custom.detail?.email) {
        setCachedEmail(custom.detail.email.trim().toLowerCase());
      }
    };
    window.addEventListener("ht:showroom-select-filter", onSelectFilter);
    window.addEventListener("ht:showroom-buyer-email-updated", onBuyerEmailUpdated);
    return () => {
      window.removeEventListener("ht:showroom-select-filter", onSelectFilter);
      window.removeEventListener("ht:showroom-buyer-email-updated", onBuyerEmailUpdated);
    };
  }, []);

  const catalogQuery = useQuery({
    queryKey: ["showroom-catalog", accessCode ?? "", sessionToken ?? "", cachedEmail, ownerPreview],
    queryFn: () =>
      api.getShowroomCatalog({
        accessCode,
        sessionToken,
        buyerEmail: cachedEmail || undefined,
        ownerPreview,
      }),
  });

  if (native || commerceMode === "hidden" || compliance.data?.enableCourseSales === false) {
    return null;
  }

  const data = catalogQuery.data as
    | {
        activeTripwireCredit: { id: number; creditAmountVnd: number; remainingHours: number } | null;
        tripwireCard: ShowroomCourseCard | null;
        examPacks: ShowroomCourseCard[];
        twoTierCourses: ShowroomCourseCard[];
        bundles: ShowroomBundleCard[];
      }
    | undefined;

  if (!data) return null;

  const hasAnyVisible =
    Boolean(data.tripwireCard) ||
    data.examPacks.length > 0 ||
    data.twoTierCourses.length > 0 ||
    data.bundles.length > 0;
  if (!hasAnyVisible) return null;

  const activeCreditVnd = data.activeTripwireCredit?.creditAmountVnd ?? 0;
  const calcCredit = (price: number, isTripwire: boolean, isUpgrade: boolean) =>
    !isTripwire && !isUpgrade && activeCreditVnd > 0
      ? Math.min(activeCreditVnd, Math.max(0, price - 30_000))
      : 0;

  const filteredExamPacks = data.examPacks.filter((c) => {
    if (filter === "all") return true;
    if (filter === "sgk") return false;
    if (filter === "tn_7plus") return c.targetSegment === "tn_7plus" || c.targetSegment === "tn_85plus";
    return c.targetSegment === filter;
  });

  const filteredCourses = data.twoTierCourses.filter(() => filter === "all" || filter === "sgk");
  const showBundles = filter === "all" || filter === "tn_7plus" || filter === "dgnl_vact_hsca";

  return (
    <section className="sr-root" aria-label="Showroom lộ trình luyện đề 10+10 và khóa học SGK - SBT">
      <style>{`
        .sr-root { margin: 24px auto 40px; display: flex; flex-direction: column; gap: 36px; }
        .sr-wallet-banner { background: linear-gradient(90deg, rgba(245,158,11,0.16), rgba(16,185,129,0.15), rgba(37,99,235,0.14)); border: 1.5px solid rgba(245,158,11,0.45); border-radius: 20px; padding: 14px 20px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
        .sr-wallet-coin { width: 34px; height: 34px; border-radius: 999px; background: #f59e0b; color: #ffffff; font-weight: 900; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .sr-mech-card { background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.28)); border-radius: 24px; padding: 20px 22px; box-shadow: 0 12px 32px rgba(15,23,42,0.05); display: flex; flex-direction: column; gap: 14px; }
        .sr-mech-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
        .sr-mech-step { display: flex; align-items: flex-start; gap: 12px; padding: 12px 14px; border-radius: 16px; background: rgba(148,163,184,0.08); }
        .sr-mech-step.is-blue { background: rgba(37,99,235,0.08); border: 1px solid rgba(37,99,235,0.2); }
        .sr-mech-step.is-emerald { background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.22); }
        .sr-mech-num { width: 28px; height: 28px; border-radius: 9px; color: #ffffff; font-weight: 800; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; }
        .sr-filter-wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding-top: 4px; }
        .sr-filter-bar { display: flex; flex-wrap: wrap; gap: 8px; }
        .sr-pill { border: 1px solid var(--border, rgba(148,163,184,0.32)); background: var(--surface, var(--panel, #ffffff)); color: inherit; padding: 9px 16px; border-radius: 999px; font-size: 13.5px; font-weight: 700; cursor: pointer; transition: all 0.18s ease; }
        .sr-pill:hover { border-color: #3b82f6; }
        .sr-pill.is-active { background: #2563eb; color: #ffffff; border-color: #2563eb; box-shadow: 0 6px 18px rgba(37,99,235,0.26); }

        .sr-tripwire-hero { position: relative; overflow: hidden; border-radius: 26px; background: linear-gradient(125deg, #1d4ed8 0%, #4338ca 52%, #0f172a 100%); color: #ffffff; padding: 26px 28px; box-shadow: 0 18px 42px rgba(29,78,216,0.22); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 22px; }
        .sr-tripwire-tag { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #fbbf24; color: #0f172a; font-size: 11.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.03em; }
        .sr-tripwire-subtag { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,0.16); color: #ffffff; font-size: 11.5px; font-weight: 600; }
        .sr-amber-btn { border: 0; background: #fbbf24; color: #0f172a; font-weight: 900; font-size: 13.5px; padding: 11px 20px; border-radius: 14px; cursor: pointer; box-shadow: 0 8px 20px rgba(251,191,36,0.28); transition: transform 0.15s ease, background 0.15s ease; }
        .sr-amber-btn:hover { background: #fcd34d; transform: translateY(-1px); }
        .sr-ghost-white-btn { border: 1px solid rgba(255,255,255,0.28); background: rgba(255,255,255,0.14); color: #ffffff; font-weight: 700; font-size: 13px; padding: 11px 16px; border-radius: 14px; cursor: pointer; transition: background 0.15s ease; }
        .sr-ghost-white-btn:hover { background: rgba(255,255,255,0.24); }

        .sr-shelf-head { display: flex; flex-direction: column; gap: 4px; margin-bottom: 16px; }
        .sr-kicker { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.07em; }
        .sr-kicker.is-blue { color: #2563eb; }
        .sr-kicker.is-emerald { color: #059669; }
        .sr-kicker.is-purple { color: #7c3aed; }
        .sr-shelf-title { font-size: clamp(21px, 2.6vw, 28px); font-weight: 900; margin: 0; line-height: 1.22; letter-spacing: -0.01em; }
        .sr-shelf-desc { margin: 2px 0 0; font-size: 14px; opacity: 0.78; max-width: 820px; }

        .sr-grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(262px, 1fr)); gap: 18px; }
        .sr-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(292px, 1fr)); gap: 20px; }

        .sr-card { position: relative; background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.28)); border-radius: 24px; padding: 22px; display: flex; flex-direction: column; justify-content: space-between; gap: 16px; box-shadow: 0 10px 28px rgba(15,23,42,0.04); transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease; }
        .sr-card:hover { transform: translateY(-4px); box-shadow: 0 16px 38px rgba(15,23,42,0.09); }
        .sr-card.is-hot { border: 2px solid #2563eb; box-shadow: 0 16px 38px rgba(37,99,235,0.13); }
        .sr-card.is-upgrade { border: 2px solid #10b981; box-shadow: 0 16px 38px rgba(16,185,129,0.12); }
        .sr-ribbon { position: absolute; top: -12px; right: 18px; padding: 3px 12px; border-radius: 999px; background: linear-gradient(90deg, #2563eb, #4f46e5); color: #ffffff; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; box-shadow: 0 4px 12px rgba(37,99,235,0.3); }
        .sr-ribbon.is-left { right: auto; left: 20px; }

        .sr-badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: 0.02em; }
        .sr-badge-blue { background: rgba(37,99,235,0.12); color: #1d4ed8; }
        .sr-badge-indigo { background: rgba(79,70,229,0.12); color: #4338ca; }
        .sr-badge-emerald { background: rgba(16,185,129,0.14); color: #047857; }
        .sr-badge-purple { background: rgba(124,58,237,0.13); color: #6d28d9; }
        .sr-draft-pill { font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: rgba(245,158,11,0.18); color: #b45309; }

        .sr-pipeline { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; background: rgba(148,163,184,0.11); padding: 10px 8px; border-radius: 16px; text-align: center; font-size: 11.5px; }
        .sr-pipeline-col { padding: 0 4px; }
        .sr-pipeline-col.is-mid { border-left: 1px solid rgba(148,163,184,0.28); border-right: 1px solid rgba(148,163,184,0.28); }
        .sr-pipeline-col strong { display: block; font-size: 12.5px; font-weight: 800; margin-bottom: 1px; }

        .sr-price-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
        .sr-price-now { font-size: 26px; font-weight: 900; color: #2563eb; letter-spacing: -0.02em; }
        .sr-price-now.is-emerald { color: #059669; }
        .sr-price-old { font-size: 13px; text-decoration: line-through; opacity: 0.52; }
        .sr-unit-tag { font-size: 11.5px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: rgba(16,185,129,0.15); color: #047857; }
        .sr-credit-note { font-size: 11.5px; font-weight: 700; color: #d97706; margin-top: 2px; }
        .sr-duo-line { font-size: 12.5px; margin-top: 4px; opacity: 0.88; }

        .sr-switch-track { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border-radius: 16px; background: rgba(148,163,184,0.14); }
        .sr-switch-btn { border: 0; background: transparent; color: inherit; padding: 8px 10px; border-radius: 12px; font-size: 12.5px; font-weight: 800; cursor: pointer; transition: all 0.16s ease; }
        .sr-switch-btn.is-active-basic { background: var(--surface, #ffffff); color: #2563eb; box-shadow: 0 2px 8px rgba(15,23,42,0.08); }
        .sr-switch-btn.is-active-adv { background: #2563eb; color: #ffffff; box-shadow: 0 4px 12px rgba(37,99,235,0.25); }

        .sr-checklist { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 13px; line-height: 1.45; }
        .sr-checklist li { display: flex; align-items: flex-start; gap: 8px; }
        .sr-checklist li.is-highlight { background: rgba(37,99,235,0.08); border: 1px solid rgba(37,99,235,0.18); padding: 8px 10px; border-radius: 12px; font-weight: 700; }

        .sr-cta-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }
        @media (max-width: 460px) { .sr-cta-pair { grid-template-columns: 1fr; } }
        .sr-btn-outline { border: 1px solid var(--border, rgba(148,163,184,0.38)); background: transparent; color: inherit; padding: 10px 12px; border-radius: 13px; font-size: 12.5px; font-weight: 750; cursor: pointer; transition: background 0.15s ease; }
        .sr-btn-outline:hover { background: rgba(148,163,184,0.12); }
        .sr-btn-primary { border: 0; background: #2563eb; color: #ffffff; padding: 10px 14px; border-radius: 13px; font-size: 12.5px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 14px rgba(37,99,235,0.22); transition: background 0.15s ease; }
        .sr-btn-primary:hover { background: #1d4ed8; }
        .sr-btn-emerald { border: 0; background: #059669; color: #ffffff; padding: 10px 14px; border-radius: 13px; font-size: 12.5px; font-weight: 800; cursor: pointer; transition: background 0.15s ease; }
        .sr-btn-emerald:hover { background: #047857; }

        .sr-trust-bar { border-radius: 24px; background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.26)); padding: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; }
        .sr-trust-item { display: flex; align-items: flex-start; gap: 14px; }
        .sr-trust-icon { width: 42px; height: 42px; border-radius: 14px; display: inline-flex; align-items: center; justify-content: center; font-weight: 900; font-size: 15px; flex-shrink: 0; }

        .showroom-overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.62); backdrop-filter: blur(5px); z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 14px; overflow-y: auto; }
        .showroom-modal { background: var(--surface, var(--panel, #ffffff)); color: inherit; width: min(720px, 100%); max-height: 92vh; overflow-y: auto; border-radius: 26px; padding: 24px; box-shadow: 0 25px 65px rgba(15,23,42,0.34); border: 1px solid var(--border, rgba(148,163,184,0.25)); display: flex; flex-direction: column; gap: 16px; }
      `}</style>

      {/* Banner Ví nâng cấp 39.000đ tự động bật khi học sinh có gói mồi còn hạn 7 ngày */}
      {data.activeTripwireCredit ? (
        <div className="sr-wallet-banner" role="status">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className="sr-wallet-coin">39K</span>
            <div style={{ fontSize: 13.5 }}>
              <strong>
                Ví nâng cấp của em đang có sẵn{" "}
                {fmtVndPlain(data.activeTripwireCredit.creditAmountVnd)} tiền cọc!
              </strong>{" "}
              <span style={{ opacity: 0.88 }}>
                Còn <b>{data.activeTripwireCredit.remainingHours} giờ</b> hiệu lực — Toàn bộ giá Gói
                10+10 Đề, Khóa SGK/SBT và Combo bên dưới đều được tự động trừ thẳng{" "}
                {fmtVndPlain(data.activeTripwireCredit.creditAmountVnd)}.
              </span>
            </div>
          </div>
          <span className="sr-unit-tag">TỰ ĐỘNG KHẤU TRỪ 100%</span>
        </div>
      ) : null}

      {/* Khối Cơ chế học không rơi điểm (01 -> 02 -> 03) */}
      <div className="sr-mech-card">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span className="sr-kicker is-blue">Cơ chế học không rơi điểm tại Học Gì Học Đi</span>
          <span className="sr-unit-tag">100% Làm Online · Mở khóa VietQR sau 3 giây</span>
        </div>
        <div className="sr-mech-grid">
          <div className="sr-mech-step">
            <span className="sr-mech-num" style={{ background: "#2563eb" }}>01</span>
            <div style={{ fontSize: 13 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>Làm 10 Đề Chuẩn Bấm Giờ Trực Tuyến</strong>
              <span style={{ opacity: 0.78 }}>Đủ 4 dạng: Trắc nghiệm, Đúng/Sai, Trả lời ngắn 4 ô chuẩn Bộ, ĐGNL &amp; Digital SAT.</span>
            </div>
          </div>
          <div className="sr-mech-step is-blue">
            <span className="sr-mech-num" style={{ background: "#4f46e5" }}>02</span>
            <div style={{ fontSize: 13 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>Xem Video Chọn Lọc Đúng Câu Chốt Điểm</strong>
              <span style={{ opacity: 0.82 }}>Câu dễ đọc lời giải chữ trong 5 giây; câu vừa chạm ngưỡng mục tiêu có video thầy gỡ từng bước.</span>
            </div>
          </div>
          <div className="sr-mech-step is-emerald">
            <span className="sr-mech-num" style={{ background: "#059669" }}>03</span>
            <div style={{ fontSize: 13 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>Làm Tiếp 10 Đề Tương Tự Chỉ Đổi Số 1–1</strong>
              <span style={{ opacity: 0.82 }}>Quên cách làm ở đề đổi số? Nút kế thừa video câu gốc bật ngay tại chỗ để xem lại phương pháp!</span>
            </div>
          </div>
        </div>

        {/* Thanh Pill lọc mục tiêu */}
        <div className="sr-filter-wrap">
          <span style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.65 }}>
            Chọn nhanh mục tiêu của em:
          </span>
          <div className="sr-filter-bar" role="tablist" aria-label="Chọn mục tiêu điểm số">
            {(
              [
                ["all", "Tất cả kệ hàng"],
                ["tn_7plus", "Chắc điểm 7+ & 8.5+ Tốt nghiệp"],
                ["dgnl_vact_hsca", "ĐGNL V-ACT & Chuyên biệt"],
                ["sat_math", "Digital SAT Math"],
                ["sgk", "Khóa ghi sẵn SGK & SBT 10–11–12"],
              ] as Array<[TargetFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`sr-pill${filter === key ? " is-active" : ""}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* BẬC 1: VÉ KHỞI ĐỘNG PHÁ BĂNG NIỀM TIN 39.000Đ */}
      {data.tripwireCard && filter === "all" ? (
        <article className="sr-tripwire-hero">
          <div style={{ flex: "1 1 380px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span className="sr-tripwire-tag">Bậc 1 · Vé Khởi Động Phá Băng Niềm Tin</span>
              <span className="sr-tripwire-subtag">Hoàn 100% ({fmtVndPlain(data.tripwireCard.priceVnd)}) vào Ví nâng cấp trong 7 ngày</span>
              {data.tripwireCard.status === "draft" ? (
                <span className="sr-draft-pill" style={{ background: "rgba(251,191,36,0.25)", color: "#fde68a" }}>
                  Bản nháp Admin
                </span>
              ) : null}
            </div>
            <h2 style={{ margin: 0, fontSize: "clamp(19px, 2.3vw, 24px)", fontWeight: 900, lineHeight: 1.28 }}>
              {data.tripwireCard.title}
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, opacity: 0.9, lineHeight: 1.55, maxWidth: 680 }}>
              {data.tripwireCard.description}
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
            <div style={{ textAlign: "right" }}>
              {data.tripwireCard.listPriceVnd > data.tripwireCard.priceVnd ? (
                <div style={{ fontSize: 12, textDecoration: "line-through", opacity: 0.72 }}>
                  Giá lẻ: {fmtVndPlain(data.tripwireCard.listPriceVnd)}
                </div>
              ) : null}
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 30, fontWeight: 900, color: "#fde047" }}>
                  {fmtVndPlain(data.tripwireCard.priceVnd)}
                </span>
                <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(16,185,129,0.28)", color: "#a7f3d0" }}>
                  9.750đ / đề
                </span>
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                className="sr-ghost-white-btn"
                onClick={() => setPreviewCourseId(data.tripwireCard!.id)}
              >
                Làm thử đề mẫu
              </button>
              {data.tripwireCard.enrolledTier ? (
                <button
                  type="button"
                  className="sr-amber-btn"
                  style={{ background: "#34d399" }}
                  onClick={() => onOpenCourse?.(data.tripwireCard!.id)}
                >
                  Vào 2+2 Đề đã mở
                </button>
              ) : (
                <button
                  type="button"
                  className="sr-amber-btn"
                  onClick={() =>
                    setCheckoutTarget({
                      targetKind: "course",
                      targetId: data.tripwireCard!.id,
                      title: data.tripwireCard!.title,
                      tier: "advanced",
                      orderPurpose: "new_purchase",
                      duoAvailable: false,
                      basePriceVnd: data.tripwireCard!.priceVnd,
                      duoPriceVnd: 0,
                      gradeHint: "12",
                    })
                  }
                >
                  Quét QR {fmtVndPlain(data.tripwireCard.priceVnd)}
                </button>
              )}
            </div>
          </div>
        </article>
      ) : null}

      {/* KỆ 01: TỔ HỢP LUYỆN ĐỀ THỰC CHIẾN 10 + 10 */}
      {filteredExamPacks.length > 0 ? (
        <div id="sr-shelf-exam-10-10">
          <div className="sr-shelf-head">
            <span className="sr-kicker is-blue">Kệ 01 · Sản phẩm chủ lực · Chỉ làm trực tuyến bảo vệ bản quyền</span>
            <h2 className="sr-shelf-title">
              Tổ Hợp 10 Đề Chuẩn + Video Câu Chốt Điểm + 10 Đề Đổi Số 1–1
            </h2>
            <p className="sr-shelf-desc">
              Mỗi gói gồm đúng <b>20 lượt đề thực chiến</b>. Hỗ trợ mua lẻ 1 mình hoặc{" "}
              <b>Đôi bạn cùng bàn (cấp 2 tài khoản email độc lập, mỗi bạn một bảng điểm riêng)</b>.
            </p>
          </div>

          <div className="sr-grid-4">
            {filteredExamPacks.map((pack, idx) => {
              const isHot = pack.targetSegment === "tn_7plus" || idx === 0;
              const credit = calcCredit(pack.priceVnd, false, false);
              const shownPrice = pack.priceVnd - credit;
              const totalExams = Math.max(1, pack.originalExamCount + pack.twinExamCount);
              const perExamVnd = Math.round(shownPrice / totalExams);
              const duoPerFriend = pack.duoPriceVnd > 0 ? Math.round(pack.duoPriceVnd / 2) : 0;

              return (
                <article key={pack.id} className={`sr-card${isHot ? " is-hot" : ""}`}>
                  {isHot ? <span className="sr-ribbon">Bán chạy số 1</span> : null}
                  <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span className={`sr-badge ${segmentBadgeTone(pack.targetSegment)}`}>
                        {pack.badgeText || pack.grade}
                      </span>
                      {pack.status === "draft" ? (
                        <span className="sr-draft-pill">Nháp Admin</span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.65 }}>{pack.grade}</div>
                    <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, lineHeight: 1.32 }}>
                      {pack.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, opacity: 0.8, lineHeight: 1.5 }}>
                      {pack.description}
                    </p>

                    <div className="sr-pipeline">
                      <div className="sr-pipeline-col">
                        <strong>{pack.originalExamCount} Đề gốc</strong>
                        <span style={{ opacity: 0.7 }}>Online 100%</span>
                      </div>
                      <div className="sr-pipeline-col is-mid">
                        <strong style={{ color: "#2563eb" }}>Video chữa</strong>
                        <span style={{ opacity: 0.7 }}>Câu vừa sức</span>
                      </div>
                      <div className="sr-pipeline-col">
                        <strong style={{ color: "#059669" }}>+{pack.twinExamCount} Đổi số</strong>
                        <span style={{ opacity: 0.7 }}>Song sinh 1–1</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.18)" }}>
                    <div className="sr-price-row">
                      <span className="sr-price-now">{fmtVndPlain(shownPrice)}</span>
                      {pack.listPriceVnd > shownPrice ? (
                        <span className="sr-price-old">{fmtVndPlain(pack.listPriceVnd)}</span>
                      ) : null}
                      <span className="sr-unit-tag">Chỉ {fmtVndPlain(perExamVnd)}/đề</span>
                    </div>
                    {credit > 0 ? (
                      <div className="sr-credit-note">
                        Đã tự trừ -{fmtVndPlain(credit)} từ Ví gói khởi động!
                      </div>
                    ) : null}
                    {duoPerFriend > 0 ? (
                      <div className="sr-duo-line">
                        <b style={{ color: "#4f46e5" }}>Đôi bạn cùng bàn:</b>{" "}
                        <strong>{fmtVndPlain(duoPerFriend)}/bạn</strong> (2 tài khoản riêng)
                      </div>
                    ) : null}

                    <div className="sr-cta-pair">
                      <button
                        type="button"
                        className="sr-btn-outline"
                        onClick={() => setPreviewCourseId(pack.id)}
                      >
                        Làm thử + Video
                      </button>
                      {pack.enrolledTier ? (
                        <button
                          type="button"
                          className="sr-btn-emerald"
                          onClick={() => onOpenCourse?.(pack.id)}
                        >
                          Vào Phòng Đề
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="sr-btn-primary"
                          onClick={() =>
                            setCheckoutTarget({
                              targetKind: "course",
                              targetId: pack.id,
                              title: pack.title,
                              tier: "advanced",
                              orderPurpose: "new_purchase",
                              duoAvailable: pack.duoPriceVnd > 0,
                              basePriceVnd: pack.priceVnd,
                              duoPriceVnd: pack.duoPriceVnd,
                              gradeHint: pack.grade.includes("10")
                                ? "10"
                                : pack.grade.includes("11")
                                  ? "11"
                                  : "12",
                            })
                          }
                        >
                          Mở trọn bộ · QR
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* KỆ 02: KHÓA HỌC THÊM GHI SẴN CẢ NĂM (GẠT CƠ BẢN SGK <-> NÂNG CAO +SBT) */}
      {filteredCourses.length > 0 ? (
        <div>
          <div className="sr-shelf-head">
            <span className="sr-kicker is-emerald">Kệ 02 · Khóa học thêm ghi sẵn cả năm · Chuẩn SGK Kết Nối Tri Thức</span>
            <h2 className="sr-shelf-title">
              Học Chắc Gốc Sách Giáo Khoa — Gạt Lên Nâng Cao (+Sách Bài Tập) Bất Cứ Lúc Nào
            </h2>
            <p className="sr-shelf-desc">
              Gạt thử công tắc ngay trên thẻ: học sinh mua gói <b>Cơ bản SGK (249.000đ)</b> được mở
              thử 2 câu SBT mỗi chương, nâng cấp trong <b>14 ngày đầu chỉ bù đúng +150.000đ</b> và{" "}
              <b>giữ nguyên 100% tiến độ học</b>!
            </p>
          </div>

          <div className="sr-grid-3">
            {filteredCourses.map((course) => {
              const isBasicEnrolled = course.enrolledTier === "basic";
              const isAdvEnrolled = course.enrolledTier === "advanced";
              const selectedTier = isBasicEnrolled
                ? "advanced"
                : (tierChoiceByCourse[course.id] ?? "basic");
              const advPrice =
                course.advancedPriceVnd > 0
                  ? course.advancedPriceVnd
                  : course.priceVnd + course.earlyUpgradeDiffVnd;
              const rawPrice = isBasicEnrolled
                ? course.earlyUpgradeDiffVnd
                : selectedTier === "advanced"
                  ? advPrice
                  : course.priceVnd;
              const credit = calcCredit(rawPrice, false, isBasicEnrolled);
              const finalPrice = rawPrice - credit;

              return (
                <article
                  key={course.id}
                  className={`sr-card${isBasicEnrolled ? " is-upgrade" : ""}`}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span className="sr-badge sr-badge-emerald">{course.badgeText || course.grade}</span>
                      {course.status === "draft" ? (
                        <span className="sr-draft-pill">Nháp Admin</span>
                      ) : (
                        <small style={{ fontWeight: 600, opacity: 0.65 }}>{course.grade} · Cả năm</small>
                      )}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, lineHeight: 1.3 }}>
                      {course.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, opacity: 0.78 }}>{course.description}</p>

                    {isBasicEnrolled ? (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 16,
                          background: "rgba(16,185,129,0.1)",
                          border: "1px solid rgba(16,185,129,0.28)",
                          fontSize: 12.5,
                        }}
                      >
                        <strong style={{ color: "#047857", display: "block", marginBottom: 3 }}>
                          Đang ở Gói Cơ bản SGK · Giữ 100% tiến độ đã học
                        </strong>
                        <span>
                          Nâng cấp mở trọn bộ Sách bài tập cả năm chỉ bù từ{" "}
                          <b>+{fmtVndPlain(course.earlyUpgradeDiffVnd)}</b> (trong{" "}
                          {course.earlyUpgradeDays} ngày đầu).
                        </span>
                      </div>
                    ) : isAdvEnrolled ? (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 16,
                          background: "rgba(37,99,235,0.1)",
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: "#1d4ed8",
                        }}
                      >
                        ✓ Đã mở khóa trọn gói Nâng cao (Cả SGK &amp; Sách bài tập)
                      </div>
                    ) : (
                      <div className="sr-switch-track" role="group" aria-label="Chọn tầng học SGK hoặc SBT">
                        <button
                          type="button"
                          className={`sr-switch-btn${selectedTier === "basic" ? " is-active-basic" : ""}`}
                          onClick={() =>
                            setTierChoiceByCourse((prev) => ({ ...prev, [course.id]: "basic" }))
                          }
                        >
                          Cơ bản SGK · {Math.round(course.priceVnd / 1000)}k
                        </button>
                        <button
                          type="button"
                          className={`sr-switch-btn${selectedTier === "advanced" ? " is-active-adv" : ""}`}
                          onClick={() =>
                            setTierChoiceByCourse((prev) => ({ ...prev, [course.id]: "advanced" }))
                          }
                        >
                          Nâng cao +SBT · {Math.round(advPrice / 1000)}k
                        </button>
                      </div>
                    )}

                    <ul className="sr-checklist">
                      <li>
                        <span style={{ color: "#059669", fontWeight: 900 }}>✓</span>
                        <span>Video bài giảng SGK 16:9 Full HD + Tóm tắt 1 trang từng bài</span>
                      </li>
                      <li>
                        <span style={{ color: "#059669", fontWeight: 900 }}>✓</span>
                        <span>Hệ thống Ví dụ minh họa &amp; Bài tập chuẩn Sách giáo khoa</span>
                      </li>
                      {selectedTier === "advanced" || isBasicEnrolled || isAdvEnrolled ? (
                        <li className="is-highlight">
                          <span style={{ color: "#2563eb", fontWeight: 900 }}>★</span>
                          <span>Mở khóa trọn bộ Bài tập Sách bài tập (SBT) độ khó cao &amp; câu vận dụng</span>
                        </li>
                      ) : (
                        <li style={{ opacity: 0.76 }}>
                          <span style={{ fontWeight: 800 }}>↗</span>
                          <span>
                            Mở thử sẵn 2 câu SBT/chương · Bù +{fmtVndPlain(course.earlyUpgradeDiffVnd)}{" "}
                            trong {course.earlyUpgradeDays} ngày đầu khi muốn lên Nâng cao
                          </span>
                        </li>
                      )}
                    </ul>
                  </div>

                  <div style={{ paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.18)" }}>
                    <div className="sr-price-row">
                      <span className={`sr-price-now${isBasicEnrolled ? " is-emerald" : ""}`}>
                        {isBasicEnrolled ? `+${fmtVndPlain(finalPrice)}` : fmtVndPlain(finalPrice)}
                      </span>
                      {!isBasicEnrolled && selectedTier === "advanced" ? (
                        <span className="sr-price-old">
                          {fmtVndPlain(course.priceVnd + course.lateUpgradeDiffVnd)}
                        </span>
                      ) : null}
                      <span className="sr-unit-tag">
                        {isBasicEnrolled
                          ? "Bù chênh lệch chuyển gói"
                          : selectedTier === "basic"
                            ? "~27.000đ / tháng"
                            : "Tiết kiệm 29k so với nâng muộn"}
                      </span>
                    </div>
                    {credit > 0 ? (
                      <div className="sr-credit-note">
                        Đã tự trừ -{fmtVndPlain(credit)} từ Ví gói khởi động!
                      </div>
                    ) : null}

                    <div className="sr-cta-pair">
                      <button
                        type="button"
                        className="sr-btn-outline"
                        onClick={() => setPreviewCourseId(course.id)}
                      >
                        Học thử Bài 1
                      </button>
                      {isAdvEnrolled ? (
                        <button
                          type="button"
                          className="sr-btn-emerald"
                          onClick={() => onOpenCourse?.(course.id)}
                        >
                          Vào học tiếp
                        </button>
                      ) : isBasicEnrolled ? (
                        <button
                          type="button"
                          className="sr-btn-emerald"
                          onClick={() =>
                            setCheckoutTarget({
                              targetKind: "course",
                              targetId: course.id,
                              title: course.title,
                              tier: "advanced",
                              orderPurpose: "tier_upgrade",
                              duoAvailable: false,
                              basePriceVnd: course.earlyUpgradeDiffVnd,
                              duoPriceVnd: 0,
                              gradeHint: "12",
                            })
                          }
                        >
                          Chuyển gói +SBT
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="sr-btn-primary"
                          onClick={() =>
                            setCheckoutTarget({
                              targetKind: "course",
                              targetId: course.id,
                              title: course.title,
                              tier: selectedTier,
                              orderPurpose: "new_purchase",
                              duoAvailable: selectedTier === "basic" && course.duoPriceVnd > 0,
                              basePriceVnd: selectedTier === "advanced" ? advPrice : course.priceVnd,
                              duoPriceVnd: course.duoPriceVnd,
                              gradeHint: course.grade.includes("10")
                                ? "10"
                                : course.grade.includes("11")
                                  ? "11"
                                  : "12",
                            })
                          }
                        >
                          {selectedTier === "advanced" ? "Mở gói Nâng cao" : "Mở gói Cơ bản"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* KỆ 03: BỘ 3 GÓI COMBO TIẾT KIỆM TỐI ĐA */}
      {showBundles && data.bundles.length > 0 ? (
        <div>
          <div className="sr-shelf-head">
            <span className="sr-kicker is-purple">Kệ 03 · Mua gộp trọn lộ trình · Khấu trừ khóa lẻ đã mua trong 30 ngày</span>
            <h2 className="sr-shelf-title">
              Bộ 3 Gói Combo Tối Ưu Túi Tiền Học Sinh &amp; Phụ Huynh THPT
            </h2>
          </div>

          <div className="sr-grid-3">
            {data.bundles.map((b) => {
              const saved = Math.max(0, b.listPriceVnd - b.priceVnd);
              const credit = calcCredit(b.priceVnd, false, false);
              const shownPrice = b.priceVnd - credit;

              return (
                <article key={b.id} className={`sr-card${b.isFeatured ? " is-hot" : ""}`}>
                  {b.isFeatured ? (
                    <span className="sr-ribbon is-left">
                      Điểm neo vàng 499K · Phụ huynh chọn nhiều nhất
                    </span>
                  ) : null}
                  <div style={{ display: "flex", flexDirection: "column", gap: 11, paddingTop: b.isFeatured ? 6 : 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span className="sr-badge sr-badge-purple">
                        {b.badgeText || (saved > 0 ? `TIẾT KIỆM ${fmtVndPlain(saved)}` : b.grade)}
                      </span>
                      {b.status === "draft" ? (
                        <span className="sr-draft-pill">Nháp Admin</span>
                      ) : null}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, lineHeight: 1.3 }}>
                      {b.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, opacity: 0.8, lineHeight: 1.5 }}>{b.subtitle}</p>
                    <ul className="sr-checklist">
                      {b.items.map((it) => (
                        <li key={it.courseId}>
                          <span style={{ color: "#2563eb", fontWeight: 900 }}>✓</span>
                          <span>
                            {it.courseTitle}{" "}
                            <small style={{ opacity: 0.7 }}>
                              ({it.grantedTier === "advanced" ? "Tầng Nâng cao" : "Tầng Cơ bản"})
                            </small>
                          </span>
                        </li>
                      ))}
                      {b.grantPlusDays > 0 ? (
                        <li style={{ fontWeight: 700, color: "#1d4ed8" }}>
                          <span>★</span>
                          <span>Tặng kèm {b.grantPlusDays} ngày Học Tốt Plus &amp; 46 video Casio V3</span>
                        </li>
                      ) : null}
                    </ul>
                  </div>

                  <div style={{ paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.18)", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div>
                      <div className="sr-price-row">
                        <span className="sr-price-now">{fmtVndPlain(shownPrice)}</span>
                        {b.listPriceVnd > shownPrice ? (
                          <span className="sr-price-old">{fmtVndPlain(b.listPriceVnd)}</span>
                        ) : null}
                      </div>
                      {credit > 0 ? (
                        <div className="sr-credit-note">
                          Đã tự trừ -{fmtVndPlain(credit)} từ Ví gói khởi động!
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="sr-btn-primary"
                      style={{ width: "100%", padding: "12px 16px", fontSize: 13.5 }}
                      onClick={() =>
                        setCheckoutTarget({
                          targetKind: "bundle",
                          targetId: b.id,
                          title: b.title,
                          tier: "advanced",
                          orderPurpose: "bundle_purchase",
                          duoAvailable: false,
                          basePriceVnd: b.priceVnd,
                          duoPriceVnd: 0,
                          gradeHint: "12",
                        })
                      }
                    >
                      Mở trọn gói Combo · Quét VietQR
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* DẢI CAM KẾT 3 BƯỚC TỰ ĐỘNG */}
      <div className="sr-trust-bar">
        <div className="sr-trust-item">
          <span className="sr-trust-icon" style={{ background: "rgba(37,99,235,0.12)", color: "#2563eb" }}>1</span>
          <div style={{ fontSize: 13 }}>
            <strong style={{ display: "block", fontSize: 14.5, marginBottom: 3 }}>Làm thử &amp; Xem video trước</strong>
            <span style={{ opacity: 0.78 }}>Trải nghiệm trực tiếp 5 câu mẫu và xem video thầy chữa ngay trên mặt tiền mà không bắt đăng ký trước.</span>
          </div>
        </div>
        <div className="sr-trust-item">
          <span className="sr-trust-icon" style={{ background: "rgba(16,185,129,0.14)", color: "#059669" }}>2</span>
          <div style={{ fontSize: 13 }}>
            <strong style={{ display: "block", fontSize: 14.5, marginBottom: 3 }}>Quét VietQR 1 bước duy nhất</strong>
            <span style={{ opacity: 0.78 }}>Tự động điền sẵn số tiền (đã trừ ví mồi 39k hoặc mã ưu đãi) và nội dung mã đơn chuẩn NAPAS.</span>
          </div>
        </div>
        <div className="sr-trust-item">
          <span className="sr-trust-icon" style={{ background: "rgba(79,70,229,0.13)", color: "#4f46e5" }}>3</span>
          <div style={{ fontSize: 13 }}>
            <strong style={{ display: "block", fontSize: 14.5, marginBottom: 3 }}>Mở khóa tức thì sau 3 giây</strong>
            <span style={{ opacity: 0.78 }}>SePay tự động kích hoạt thẳng vào phòng đề (không chặn modal khảo sát, không cần gõ mã kích hoạt thủ công).</span>
          </div>
        </div>
      </div>

      {previewCourseId !== null ? (
        <InstantPreviewDrawer
          courseId={previewCourseId}
          onClose={() => setPreviewCourseId(null)}
          onUnlockNow={(cId, title, priceVnd) => {
            setPreviewCourseId(null);
            setCheckoutTarget({
              targetKind: "course",
              targetId: cId,
              title,
              tier: "advanced",
              orderPurpose: "new_purchase",
              duoAvailable: false,
              basePriceVnd: priceVnd,
              duoPriceVnd: 0,
              gradeHint: "12",
            });
          }}
        />
      ) : null}

      {checkoutTarget ? (
        <ShowroomQuickCheckoutModal
          target={checkoutTarget}
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => setCheckoutTarget(null)}
          onEmailEntered={(em) => {
            saveCachedBuyerEmail(em);
            setCachedEmail(em);
          }}
          onUnlocked={(token, courseId) => {
            setCheckoutTarget(null);
            if (token && onClaimedSession) {
              onClaimedSession(token, courseId);
            } else if (onOpenCourse) {
              onOpenCourse(courseId);
            }
          }}
        />
      ) : null}
    </section>
  );
}

// Mẫu câu hỏi dự phòng khi Admin xem thử gói Nháp chưa gắn đề thật vào DB
const FALLBACK_DEMO_QUESTIONS = [
  {
    questionId: -101,
    questionType: "multiple_choice",
    level: 1,
    contentTier: "basic",
    promptTex: "Tập nghiệm của bất phương trình $\\log_2(x - 1) < 3$ là:",
    sharedStemTex: "",
    options: ["$(1; 9)$", "$(-\\infty; 9)$", "$(1; 7)$", "$(0; 9)$"],
    answerTex: "A",
    explanationTex:
      "Điều kiện xác định: $x > 1$. Khi đó $\\log_2(x - 1) < 3 \\Leftrightarrow x - 1 < 8 \\Leftrightarrow x < 9$. Vậy $x \\in (1; 9)$.",
    solutionVideo: null,
  },
  {
    questionId: -102,
    questionType: "multiple_choice",
    level: 3,
    contentTier: "basic",
    promptTex:
      "Một xưởng sản xuất $x$ lô hàng mỗi tuần ($1 \\le x \\le 11$) với lợi nhuận (triệu đồng) $P(x) = -x^3 + 12x^2 - 36x + 64$. Giá trị lợi nhuận cực đại với $x > 3$ bằng bao nhiêu triệu đồng?",
    sharedStemTex: "",
    options: ["$64$", "$32$", "$48$", "$72$"],
    answerTex: "A",
    explanationTex:
      "Giải $P'(x) = -3x^2 + 24x - 36 = 0 \\Leftrightarrow x = 2$ hoặc $x = 6$. Với $x > 3$, hàm số đạt cực đại tại $x = 6$ và $P(6) = 64$ triệu đồng.",
    solutionVideo: null,
  },
];

// ===== Drawer Học Thử & Làm Thử Tức Thì 5 Câu + Xem Video Chữa (Không Cần Đăng Nhập) =====
export function InstantPreviewDrawer({
  courseId,
  onClose,
  onUnlockNow,
}: {
  courseId: number;
  onClose: () => void;
  onUnlockNow: (courseId: number, title: string, priceVnd: number) => void;
}) {
  const preview = useQuery({
    queryKey: ["showroom-preview", courseId],
    queryFn: () => api.getShowroomPreview({ courseId }),
  });
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [graded, setGraded] = useState(false);

  const data = preview.data as
    | {
        courseId: number;
        title: string;
        productKind: string;
        sampleLessonVideoUrl: string | null;
        totalQuestionsInFullPack: number;
        previewQuestions: Array<{
          questionId: number;
          questionType: string;
          level: number;
          contentTier: string;
          promptTex: string;
          sharedStemTex: string;
          options: string[];
          answerTex: string;
          explanationTex: string;
          solutionVideo: {
            videoId: number;
            title: string;
            streamUrl: string;
            inheritedFromOriginal: boolean;
          } | null;
        }>;
      }
    | undefined;

  const shownQuestions =
    data && data.previewQuestions.length > 0
      ? data.previewQuestions
      : data && !data.sampleLessonVideoUrl
        ? FALLBACK_DEMO_QUESTIONS
        : [];

  return (
    <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="showroom-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <small style={{ fontWeight: 800, color: "#2563eb", letterSpacing: "0.05em" }}>
              HỌC THỬ TRỰC TIẾP KHÔNG CẦN ĐĂNG NHẬP
            </small>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              {data?.title ?? "Đang tải nội dung thử…"}
            </h2>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            Đóng
          </button>
        </div>

        {preview.isPending ? <p>Đang tải câu hỏi và video mẫu…</p> : null}
        {preview.error ? <p className="error">{formatActionError(preview.error)}</p> : null}

        {data?.sampleLessonVideoUrl ? (
          <div style={{ background: "rgba(15,23,42,0.04)", padding: 12, borderRadius: 16 }}>
            <strong style={{ display: "block", marginBottom: 8 }}>Video bài giảng SGK 16:9 mẫu:</strong>
            <video
              src={data.sampleLessonVideoUrl}
              controls
              controlsList="nodownload"
              playsInline
              style={{ width: "100%", borderRadius: 12, maxHeight: 320, background: "#000" }}
            />
          </div>
        ) : null}

        {data && shownQuestions.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                padding: "11px 14px",
                borderRadius: 14,
                background: "rgba(37,99,235,0.08)",
                border: "1px solid rgba(37,99,235,0.2)",
                fontSize: 13,
              }}
            >
              <b>Điểm khác biệt của Học Gì Học Đi:</b> Chọn nhanh đáp án rồi bấm{" "}
              <b>Chấm thử &amp; Mở lời giải / Video</b> — câu cơ bản chỉ hiện lời giải chữ gọn sạch;
              nhóm câu chốt điểm vừa sức bật ngay video thầy chữa chi tiết!
            </div>

            {shownQuestions.map((q, idx) => {
              const letters = ["A", "B", "C", "D"];
              const chosen = picked[q.questionId] ?? "";
              return (
                <div
                  key={q.questionId}
                  style={{
                    border: "1px solid rgba(148,163,184,0.3)",
                    borderRadius: 16,
                    padding: 15,
                    display: "flex",
                    flexDirection: "column",
                    gap: 9,
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
                    <strong>Câu mẫu 0{idx + 1}</strong>
                    <span className={`sr-badge ${q.solutionVideo ? "sr-badge-blue" : "sr-badge-emerald"}`}>
                      {q.solutionVideo
                        ? "Câu chốt điểm · Có video thầy chữa"
                        : q.contentTier === "advanced"
                          ? "Mẫu Sách bài tập (Nâng cao)"
                          : "Câu cơ bản · Đọc nhanh lời giải"}
                    </span>
                  </div>
                  {q.sharedStemTex ? (
                    <div style={{ fontSize: 13.5, padding: 10, background: "rgba(148,163,184,0.1)", borderRadius: 10 }}>
                      <MathText>{q.sharedStemTex}</MathText>
                    </div>
                  ) : null}
                  <div>
                    <MathText>{q.promptTex}</MathText>
                  </div>
                  {q.questionType === "multiple_choice" && q.options.length > 0 ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                      {q.options.map((opt, oIdx) => {
                        const letter = letters[oIdx] ?? String(oIdx + 1);
                        const active = chosen === letter;
                        return (
                          <button
                            key={letter}
                            type="button"
                            className={active ? "primary" : "secondary"}
                            style={{ textAlign: "left", justifyContent: "flex-start" }}
                            onClick={() => setPicked((p) => ({ ...p, [q.questionId]: letter }))}
                          >
                            <strong style={{ marginRight: 8 }}>{letter}.</strong>
                            <MathText>{opt}</MathText>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      value={chosen}
                      onChange={(e) => setPicked((p) => ({ ...p, [q.questionId]: e.target.value }))}
                      placeholder="Nhập đáp án của em…"
                    />
                  )}

                  {graded ? (
                    <div style={{ marginTop: 6, paddingTop: 10, borderTop: "1px dashed rgba(148,163,184,0.35)" }}>
                      <div>
                        <strong style={{ color: "#059669" }}>Đáp án đúng:</strong>{" "}
                        <MathText>{q.answerTex}</MathText>
                      </div>
                      {q.explanationTex ? (
                        <div style={{ marginTop: 4 }}>
                          <MathText>{q.explanationTex}</MathText>
                        </div>
                      ) : null}
                      {q.solutionVideo ? (
                        <div style={{ marginTop: 10, background: "#0f172a", color: "#f8fafc", padding: 12, borderRadius: 14 }}>
                          <strong style={{ display: "block", marginBottom: 6, color: "#fde047", fontSize: 13 }}>
                            ▶ Video thầy chữa câu chốt điểm này:
                          </strong>
                          <video
                            src={q.solutionVideo.streamUrl}
                            controls
                            controlsList="nodownload"
                            disablePictureInPicture
                            playsInline
                            style={{ width: "100%", borderRadius: 10, maxHeight: 280, background: "#000" }}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
              {!graded ? (
                <button type="button" className="sr-btn-emerald" onClick={() => setGraded(true)}>
                  Chấm thử &amp; Mở lời giải / Video
                </button>
              ) : (
                <span style={{ fontSize: 13, color: "#059669", fontWeight: 700 }}>
                  Trong gói đầy đủ, làm xong đề gốc em có ngay Đề đổi số 1–1 tương tự để tự luyện lại!
                </span>
              )}
              <button
                type="button"
                className="sr-btn-primary"
                onClick={() => onUnlockNow(data.courseId, data.title, 199000)}
              >
                Mở trọn bộ · Quét QR
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ===== Modal Thanh Toán VietQR 1 Bước (Solo vs Đôi Bạn Cùng Bàn, Ví Mồi 39k, Voucher & Tự Mở Sau 3 Giây) =====
export function ShowroomQuickCheckoutModal({
  target,
  accessCode,
  sessionToken,
  onClose,
  onEmailEntered,
  onUnlocked,
}: {
  target: CheckoutTarget;
  accessCode?: string;
  sessionToken?: string;
  onClose: () => void;
  onEmailEntered?: (email: string) => void;
  onUnlocked: (claimedSessionToken: string | null, courseId: number) => void;
}) {
  const queryClient = useQueryClient();
  const compliance = usePublicComplianceConfig();
  const loggedIn = Boolean(accessCode || sessionToken);
  const [isDuo, setIsDuo] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => readCachedBuyerEmail());
  const [grade, setGrade] = useState(target.gradeHint || "12");
  const [partnerName, setPartnerName] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [promoDraft, setPromoDraft] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [consent, setConsent] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{
    orderId: number;
    orderCode: string;
    amountVnd: number;
    claimToken: string;
    qrPayload: string | null;
    bank: { bankName: string; accountNumber: string; accountHolder: string; configured: boolean };
  } | null>(null);

  const quoteQuery = useQuery({
    queryKey: [
      "showroom-quote",
      target.targetKind,
      target.targetId,
      target.tier,
      target.orderPurpose,
      isDuo,
      email.trim().toLowerCase(),
      appliedPromo,
      accessCode ?? "",
      sessionToken ?? "",
    ],
    queryFn: () =>
      api.previewShowroomOrder({
        targetKind: target.targetKind,
        targetId: target.targetId,
        tier: target.tier,
        orderPurpose: target.orderPurpose,
        isDuo,
        buyerEmail: email.trim() || undefined,
        promoCode: appliedPromo || undefined,
        accessCode,
        sessionToken,
      }),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.placeShowroomOrder({
        targetKind: target.targetKind,
        targetId: target.targetId,
        tier: target.tier,
        orderPurpose: target.orderPurpose,
        isDuo,
        learnerName: name.trim() || undefined,
        learnerEmail: email.trim() || undefined,
        buyerGrade: grade,
        partnerName: isDuo ? partnerName.trim() : undefined,
        partnerEmail: isDuo ? partnerEmail.trim() : undefined,
        promoCode: appliedPromo || undefined,
        accessCode,
        sessionToken,
      }),
    onSuccess: (res) => {
      if (email.trim()) onEmailEntered?.(email.trim());
      setCreatedOrder(res);
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được mã QR thanh toán"),
  });

  useEffect(() => {
    if (!createdOrder) return;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const res = await api.pollShowroomOrderStatus({
          orderCode: createdOrder.orderCode,
          claimToken: createdOrder.claimToken,
          deviceHint: navigator.userAgent.slice(0, 100),
        });
        if (!alive || res.status !== "paid") return;
        clearInterval(timer);
        await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
        await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
        await queryClient.invalidateQueries({ queryKey: ["course-commercial-detail"] });
        if (res.claim?.claimed && res.claim.sessionToken) {
          toast.success(
            "Đã mở khóa tự động thành công!",
            "Chào mừng em vào thẳng phòng luyện đề & bài giảng.",
          );
          onUnlocked(res.claim.sessionToken, res.courseId);
        } else {
          toast.success(
            "Thanh toán thành công!",
            loggedIn
              ? "Gói học đã được kích hoạt vào tài khoản của em."
              : `Gói học đã mở cho ${res.claim?.learnerEmail ?? email} — em đăng nhập bằng email để vào học ngay nhé.`,
          );
          onUnlocked(null, res.courseId);
        }
      } catch {}
    }, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [createdOrder, email, loggedIn, onUnlocked, queryClient]);

  const quote = quoteQuery.data as
    | {
        commerceMode: "live" | "review" | "hidden";
        reviewNotice: string | null;
        basePriceVnd: number;
        priorEnrollmentDeductionVnd: number;
        tripwireDiscountVnd: number;
        promoCode: string;
        promoLabel: string;
        promoDiscountVnd: number;
        promoError: string | null;
        finalAmountVnd: number;
      }
    | undefined;

  return (
    <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="showroom-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div>
            <small style={{ fontWeight: 800, color: "#2563eb", letterSpacing: "0.04em" }}>
              {target.orderPurpose === "tier_upgrade"
                ? "CHUYỂN GÓI NÂNG CAO (+SÁCH BÀI TẬP) · GIỮ NGUYÊN 100% TIẾN ĐỘ SGK"
                : "THANH TOÁN VIETQR 1 BƯỚC · KHÔNG ÉP CHUYỂN TRANG ĐĂNG NHẬP"}
            </small>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>{target.title}</h2>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            Đóng
          </button>
        </div>

        {!createdOrder ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!consent) return;
              const mode = quote?.commerceMode ?? compliance.data?.commerceMode ?? "review";
              if (mode === "review") {
                setReviewNoticed(true);
                return;
              }
              createMut.mutate();
            }}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            {target.duoAvailable ? (
              <div className="sr-switch-track" role="group" aria-label="Chọn mua đơn hoặc mua đôi">
                <button
                  type="button"
                  className={`sr-switch-btn${!isDuo ? " is-active-basic" : ""}`}
                  onClick={() => setIsDuo(false)}
                >
                  Mua 1 mình · {fmtVndPlain(target.basePriceVnd)}
                </button>
                <button
                  type="button"
                  className={`sr-switch-btn${isDuo ? " is-active-adv" : ""}`}
                  style={isDuo ? { background: "#059669" } : undefined}
                  onClick={() => setIsDuo(true)}
                >
                  Đôi bạn cùng bàn · {fmtVndPlain(Math.round(target.duoPriceVnd / 2))}/bạn
                </button>
              </div>
            ) : null}

            {!loggedIn ? (
              <div style={{ display: "grid", gap: 10 }}>
                <label className="field">
                  <span>Họ và tên học sinh *</span>
                  <input
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Minh Khôi"
                  />
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
                  <label className="field">
                    <span>Email mở khóa tự động &amp; nhận biên lai *</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@gmail.com"
                    />
                  </label>
                  <label className="field">
                    <span>Khối lớp</span>
                    <select value={grade} onChange={(e) => setGrade(e.target.value)}>
                      <option value="12">Lớp 12</option>
                      <option value="11">Lớp 11</option>
                      <option value="10">Lớp 10</option>
                    </select>
                  </label>
                </div>
              </div>
            ) : (
              <p className="gate-note" style={{ margin: 0 }}>
                Em đang đăng nhập — gói sẽ được kích hoạt thẳng vào tài khoản hiện tại ngay khi quét
                xong mã QR.
              </p>
            )}

            {isDuo ? (
              <div
                style={{
                  background: "rgba(16,185,129,0.09)",
                  border: "1px solid rgba(16,185,129,0.3)",
                  borderRadius: 14,
                  padding: 12,
                  display: "grid",
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 13, color: "#047857" }}>
                  Tài khoản độc lập thứ 2 cho bạn cùng lớp (mỗi bạn một bảng điểm &amp; cây tiến độ riêng):
                </strong>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    required
                    minLength={2}
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder="Họ tên bạn cùng lớp *"
                  />
                  <input
                    type="email"
                    required
                    value={partnerEmail}
                    onChange={(e) => setPartnerEmail(e.target.value)}
                    placeholder="Email bạn cùng lớp *"
                  />
                </div>
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={promoDraft}
                onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                placeholder="Mã ưu đãi / Mã thầy cô giới thiệu (nếu có)"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="secondary"
                onClick={() => setAppliedPromo(promoDraft.trim().toUpperCase())}
              >
                Áp dụng
              </button>
            </div>
            {quote?.promoError ? <small className="error">{quote.promoError}</small> : null}

            {quote ? (
              <div
                style={{
                  background: "rgba(148,163,184,0.1)",
                  borderRadius: 16,
                  padding: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  fontSize: 13.5,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Giá gói{isDuo ? " (2 tài khoản riêng)" : ""}:</span>
                  <strong>{fmtVndPlain(quote.basePriceVnd)}</strong>
                </div>
                {quote.priorEnrollmentDeductionVnd > 0 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#059669", fontWeight: 700 }}>
                    <span>Trừ khóa lẻ đã mở trong 30 ngày:</span>
                    <span>-{fmtVndPlain(quote.priorEnrollmentDeductionVnd)}</span>
                  </div>
                ) : null}
                {quote.tripwireDiscountVnd > 0 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#d97706", fontWeight: 700 }}>
                    <span>Khấu trừ 100% Ví gói khởi động (7 ngày):</span>
                    <span>-{fmtVndPlain(quote.tripwireDiscountVnd)}</span>
                  </div>
                ) : null}
                {quote.promoDiscountVnd > 0 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#059669", fontWeight: 700 }}>
                    <span>Mã ưu đãi ({quote.promoCode}):</span>
                    <span>-{fmtVndPlain(quote.promoDiscountVnd)}</span>
                  </div>
                ) : null}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 17,
                    fontWeight: 900,
                    paddingTop: 8,
                    borderTop: "1px solid rgba(148,163,184,0.28)",
                  }}
                >
                  <span>Số tiền quét VietQR:</span>
                  <span style={{ color: "#2563eb" }}>{fmtVndPlain(quote.finalAmountVnd)}</span>
                </div>
              </div>
            ) : null}

            <PersonalDataConsentCheckbox
              id={`showroom-consent-${target.targetKind}-${target.targetId}`}
              checked={consent}
              onChange={(next) => {
                setConsent(next);
                if (!next) setReviewNoticed(false);
              }}
            />

            {reviewNoticed ? (
              <div className="pricing-review-notice-box" role="alert">
                <strong>Thông báo trạng thái thẩm định Bộ Công Thương</strong>
                <p>{quote?.reviewNotice || REVIEW_BLOCK_FALLBACK_MESSAGE}</p>
              </div>
            ) : null}

            <button
              type="submit"
              className="sr-btn-primary"
              style={{ width: "100%", padding: "13px 16px", fontSize: 14, opacity: !consent ? 0.5 : 1 }}
              disabled={!consent || createMut.isPending}
            >
              {createMut.isPending
                ? "Đang tạo mã VietQR…"
                : `Hiện mã VietQR thanh toán (${fmtVndPlain(quote?.finalAmountVnd ?? target.basePriceVnd)})`}
            </button>
          </form>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
            {createdOrder.qrPayload ? (
              <QrCodeImage
                payload={createdOrder.qrPayload}
                alt={`Mã VietQR ${createdOrder.orderCode}`}
              />
            ) : (
              <p className="error">
                Chủ nền tảng chưa hoàn tất khai báo mã BIN ngân hàng — vui lòng liên hệ hỗ trợ ở chân trang.
              </p>
            )}
            <div style={{ width: "100%", background: "rgba(148,163,184,0.1)", borderRadius: 14, padding: 14, textAlign: "left", fontSize: 14 }}>
              <div>
                Số tiền chính xác: <strong style={{ color: "#2563eb" }}>{fmtVndPlain(createdOrder.amountVnd)}</strong>
              </div>
              <div>
                Nội dung chuyển khoản (tự điền khi quét QR):{" "}
                <code style={{ fontWeight: 900, fontSize: 15 }}>{createdOrder.orderCode}</code>
              </div>
              {createdOrder.bank.configured ? (
                <div>
                  Ngân hàng: <strong>{createdOrder.bank.bankName}</strong> · STK{" "}
                  <code>{createdOrder.bank.accountNumber}</code> ({createdOrder.bank.accountHolder})
                </div>
              ) : null}
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: "#2563eb", fontWeight: 700 }}>
              Đang chờ xác nhận tự động từ SePay (3–5 giây sau khi chuyển khoản màn hình sẽ tự mở khóa,
              không cần nhập mã thủ công)…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Không Gian Học Bên Trong Gói Đề 10+10 Đổi Số 1-1 & Khóa 2 Tầng SGK/SBT =====
export function CourseCommercialWorkspacePanel({
  courseId,
  activeLessonId,
  accessCode,
  sessionToken,
}: {
  courseId: number;
  activeLessonId?: number | null;
  accessCode?: string;
  sessionToken?: string;
}) {
  const native = isNativeApp();
  const [sbtTab, setSbtTab] = useState<"sgk" | "sbt">("sgk");
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const queryClient = useQueryClient();

  const wsQuery = useQuery({
    queryKey: ["course-commercial-detail", courseId, accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.getCourseCommercialDetail({ courseId, accessCode, sessionToken }),
  });

  const data = wsQuery.data as
    | {
        courseId: number;
        title: string;
        productKind: "tripwire_pack" | "exam_pack" | "course_2tier";
        enrolled: boolean;
        enrolledTier: CourseTier | null;
        upgradeOffer: {
          upgradePriceVnd: number;
          isWithinEarlyWindow: boolean;
          earlyDaysRemaining: number | null;
        } | null;
        examSlots: Array<{
          slotNumber: number;
          original: { title: string; shareToken: string | null; durationMinutes: number } | null;
          twin: { title: string; shareToken: string | null; durationMinutes: number } | null;
        }>;
        lessonItemsByLesson: Record<
          number,
          {
            basicQuestions: Array<{
              questionId: number;
              promptTex: string;
              options: string[];
              answerTex: string;
              explanationTex: string;
            }>;
            advancedPreviewAndUnlocked: Array<{
              questionId: number;
              promptTex: string;
              options: string[];
              answerTex: string;
              explanationTex: string;
              isFreeSample: boolean;
            }>;
            lockedAdvancedCount: number;
          }
        >;
      }
    | undefined;

  if (!data || !data.enrolled) return null;

  if (data.productKind === "exam_pack" || data.productKind === "tripwire_pack") {
    return (
      <section style={{ margin: "18px 0", display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            background: "rgba(37,99,235,0.08)",
            borderRadius: 18,
            padding: "16px 20px",
            border: "1px solid rgba(37,99,235,0.2)",
          }}
        >
          <h3 style={{ margin: "0 0 4px", fontWeight: 900 }}>
            Phòng Đề Thực Chiến Cặp Song Sinh (Gốc &amp; Đổi Số 1–1)
          </h3>
          <p style={{ margin: 0, fontSize: 13.5, opacity: 0.85 }}>
            Quy trình đạt hiệu quả cao nhất: Làm <b>Đề chuẩn</b> bấm giờ trực tuyến -&gt; Xem video thầy
            chữa các câu chốt điểm bị vướng -&gt; Mở ngay <b>Đề tương tự đổi số 1–1</b> bên cạnh để khóa
            chắc phản xạ!
          </p>
        </div>

        {data.examSlots.length === 0 ? (
          <p className="gate-note">Các cặp đề thực chiến của gói này đang được thầy xuất bản lên kệ.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {data.examSlots.map((slot) => (
              <div
                key={slot.slotNumber}
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                  gap: 12,
                  padding: 14,
                  border: "1px solid rgba(148,163,184,0.28)",
                  borderRadius: 16,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div>
                    <small style={{ fontWeight: 800, color: "#2563eb" }}>
                      CHẶNG 1 · ĐỀ GỐC #{String(slot.slotNumber).padStart(2, "0")}
                    </small>
                    <div style={{ fontWeight: 800 }}>{slot.original?.title ?? "Chưa gắn đề gốc"}</div>
                    {slot.original ? (
                      <small style={{ opacity: 0.72 }}>
                        {slot.original.durationMinutes} phút · Có video câu chốt điểm
                      </small>
                    ) : null}
                  </div>
                  {slot.original?.shareToken ? (
                    <a className="primary" href={`/?exam=${encodeURIComponent(slot.original.shareToken)}`}>
                      Làm đề gốc
                    </a>
                  ) : null}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div>
                    <small style={{ fontWeight: 800, color: "#059669" }}>
                      CHẶNG 2 · ĐỀ ĐỔI SỐ #{String(slot.slotNumber).padStart(2, "0")}B
                    </small>
                    <div style={{ fontWeight: 800 }}>
                      {slot.twin?.title ?? "Đề tương tự đổi số 1–1"}
                    </div>
                    {slot.twin ? (
                      <small style={{ opacity: 0.72 }}>
                        {slot.twin.durationMinutes} phút · Tự kế thừa video phương pháp
                      </small>
                    ) : null}
                  </div>
                  {slot.twin?.shareToken ? (
                    <a className="secondary" href={`/?exam=${encodeURIComponent(slot.twin.shareToken)}`}>
                      Làm đổi số
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  const lessonBundle = activeLessonId ? data.lessonItemsByLesson[activeLessonId] : undefined;
  const showSbtSection =
    data.enrolledTier === "basic" ||
    Boolean(
      lessonBundle &&
        (lessonBundle.advancedPreviewAndUnlocked.length > 0 || lessonBundle.lockedAdvancedCount > 0),
    );

  if (!showSbtSection) return null;

  return (
    <section style={{ margin: "16px 0", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <button
          type="button"
          className={sbtTab === "sgk" ? "primary" : "secondary"}
          onClick={() => setSbtTab("sgk")}
        >
          Ngăn 1: Nền tảng SGK (Cơ bản)
        </button>
        <button
          type="button"
          className={sbtTab === "sbt" ? "primary" : "secondary"}
          onClick={() => setSbtTab("sbt")}
        >
          Ngăn 2: Sách bài tập &amp; Vận dụng{" "}
          {data.enrolledTier === "basic" ? "(Đang mở thử)" : "(Đã mở trọn bộ)"}
        </button>
      </div>

      {sbtTab === "sbt" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {lessonBundle?.advancedPreviewAndUnlocked.map((q, idx) => (
            <div
              key={q.questionId}
              style={{
                border: "1px solid rgba(148,163,184,0.3)",
                borderRadius: 16,
                padding: 14,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <strong>Bài tập SBT #{idx + 1}</strong>
                {q.isFreeSample ? (
                  <span className="sr-badge sr-badge-emerald">Mở thử miễn phí cho Gói Cơ bản</span>
                ) : null}
              </div>
              <MathText>{q.promptTex}</MathText>
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setRevealedIds((p) => ({ ...p, [q.questionId]: !p[q.questionId] }))
                  }
                >
                  {revealedIds[q.questionId] ? "Ẩn đáp án & lời giải" : "Xem đáp án & lời giải"}
                </button>
              </div>
              {revealedIds[q.questionId] ? (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed rgba(148,163,184,0.3)" }}>
                  <div>
                    <strong>Đáp án:</strong> <MathText>{q.answerTex}</MathText>
                  </div>
                  {q.explanationTex ? <MathText>{q.explanationTex}</MathText> : null}
                </div>
              ) : null}
            </div>
          ))}

          {!native && data.enrolledTier === "basic" && data.upgradeOffer ? (
            <div
              style={{
                background: "linear-gradient(135deg, rgba(37,99,235,0.11), rgba(16,185,129,0.11))",
                border: "1.5px solid rgba(16,185,129,0.4)",
                borderRadius: 18,
                padding: 18,
                display: "flex",
                flexWrap: "wrap",
                gap: 14,
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ flex: "1 1 320px" }}>
                <strong style={{ fontSize: 16, display: "block", marginBottom: 4 }}>
                  {data.upgradeOffer.isWithinEarlyWindow
                    ? `Chuyển gói lên Nâng cao (+Sách bài tập cả năm) — Chỉ bù đúng chênh lệch ${moneyFmt.format(data.upgradeOffer.upgradePriceVnd)}`
                    : `Chuyển gói lên Nâng cao (+Sách bài tập cả năm) — Quét QR bù ${moneyFmt.format(data.upgradeOffer.upgradePriceVnd)}`}
                </strong>
                <span style={{ fontSize: 13.5, opacity: 0.86 }}>
                  {data.upgradeOffer.isWithinEarlyWindow
                    ? `Em còn ${data.upgradeOffer.earlyDaysRemaining} ngày hưởng mức bù không phí mở lẻ. Giữ nguyên 100% điểm số và tiến độ SGK đang học!`
                    : "Mở khóa ngay toàn bộ bài tập độ khó cao từ Sách bài tập của tất cả các chương và giữ nguyên 100% tiến độ SGK!"}
                </span>
              </div>
              <button type="button" className="sr-btn-emerald" onClick={() => setUpgradeModalOpen(true)}>
                Quét QR chuyển gói ({fmtVndPlain(data.upgradeOffer.upgradePriceVnd)})
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {upgradeModalOpen && data.upgradeOffer ? (
        <ShowroomQuickCheckoutModal
          target={{
            targetKind: "course",
            targetId: data.courseId,
            title: data.title,
            tier: "advanced",
            orderPurpose: "tier_upgrade",
            duoAvailable: false,
            basePriceVnd: data.upgradeOffer.upgradePriceVnd,
            duoPriceVnd: 0,
            gradeHint: "12",
          }}
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => setUpgradeModalOpen(false)}
          onUnlocked={() => {
            setUpgradeModalOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["course-commercial-detail", courseId] });
          }}
        />
      ) : null}
    </section>
  );
}

// ===== Tab Quản Trị Kệ Hàng Showroom, Nhân Bản Đề Song Sinh 1-1 & Mã Giảm Giá Đại Sứ GV =====
export function ShowroomAdminTab() {
  const queryClient = useQueryClient();
  const catalog = useQuery({
    queryKey: ["showroom-catalog", "", "", "", true],
    queryFn: () => api.getShowroomCatalog({ ownerPreview: true }),
  });
  const promos = useQuery({
    queryKey: ["admin-promo-codes"],
    queryFn: () => api.listPromoCodesAdmin({}),
  });
  const alertFunnel = useQuery({
    queryKey: ["admin-exam-alert-funnel"],
    queryFn: () =>
      (
        api as unknown as {
          getExamAlertFunnelOverviewAdmin: (args: Record<string, never>) => Promise<{
            totalActive: number;
            totalUnsubscribed: number;
            totalConvertedPaid: number;
            byExam: { vact: number; hsca: number; sat: number; tot_nghiep: number };
            csvContent: string;
          }>;
        }
      ).getExamAlertFunnelOverviewAdmin({}),
  });
  const [broadcastExam, setBroadcastExam] = useState<"hsca" | "vact" | "sat" | "tot_nghiep">("hsca");
  const [broadcastHeadline, setBroadcastHeadline] = useState("");
  const [broadcastBody, setBroadcastBody] = useState("");
  const broadcastMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          broadcastExamAlertAdmin: (args: {
            examKey: "vact" | "hsca" | "sat" | "tot_nghiep";
            milestoneKey: string;
            headline: string;
            bodyText: string;
          }) => Promise<{ sentCount: number }>;
        }
      ).broadcastExamAlertAdmin({
        examKey: broadcastExam,
        milestoneKey: `manual_${broadcastExam}_${new Date().toISOString().slice(0, 10)}`,
        headline: broadcastHeadline,
        bodyText: broadcastBody,
      }),
    onSuccess: (res) => {
      toast.success(`Đã bắn email nhắc lịch tới ${res.sentCount} học sinh theo dõi kỳ thi này!`);
      setBroadcastHeadline("");
      setBroadcastBody("");
    },
    onError: (err) => toast.fromError(err, "Không bắn được thông báo nhắc lịch"),
  });

  const [cloneSourceId, setCloneSourceId] = useState("");
  const [cloneCourseId, setCloneCourseId] = useState("");
  const [cloneSlot, setCloneSlot] = useState("1");
  const [promoCode, setPromoCode] = useState("");
  const [promoLabel, setPromoLabel] = useState("");
  const [promoPct, setPromoPct] = useState("10");
  const [promoTeacherId, setPromoTeacherId] = useState("");
  const [promoCredits, setPromoCredits] = useState("5");

  const toggleCourseStatus = useMutation({
    mutationFn: (c: ShowroomCourseCard) =>
      api.saveShowroomCourseMeta({
        courseId: c.id,
        status: c.status === "published" ? "draft" : "published",
        productKind: c.productKind,
        targetSegment: c.targetSegment as
          | "tn_7plus"
          | "tn_85plus"
          | "dgnl_vact_hsca"
          | "sat_math"
          | "sgk_10"
          | "sgk_11"
          | "sgk_12",
        storefrontShelf: c.storefrontShelf,
        listPriceVnd: c.listPriceVnd,
        priceVnd: c.priceVnd,
        advancedPriceVnd: c.advancedPriceVnd,
        earlyUpgradeDiffVnd: c.earlyUpgradeDiffVnd,
        lateUpgradeDiffVnd: c.lateUpgradeDiffVnd,
        earlyUpgradeDays: c.earlyUpgradeDays,
        duoPriceVnd: c.duoPriceVnd,
        badgeText: c.badgeText,
      }),
    onSuccess: () => {
      toast.success("Đã cập nhật trạng thái hiển thị trên Mặt tiền Showroom");
      void queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
    },
    onError: (err) => toast.fromError(err, "Không đổi được trạng thái gói"),
  });

  const toggleBundleStatus = useMutation({
    mutationFn: (b: ShowroomBundleCard) =>
      api.upsertShowroomBundle({
        bundleId: b.id,
        title: b.title,
        subtitle: b.subtitle,
        badgeText: b.badgeText,
        listPriceVnd: b.listPriceVnd,
        priceVnd: b.priceVnd,
        grantPlusDays: b.grantPlusDays,
        status: b.status === "published" ? "draft" : "published",
      }),
    onSuccess: () => {
      toast.success("Đã cập nhật gói Combo");
      void queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
    },
    onError: (err) => toast.fromError(err, "Không lưu được Combo"),
  });

  const cloneTwinMut = useMutation({
    mutationFn: () =>
      api.cloneExamWithNumberSwap({
        sourceGeneratedExamId: Number(cloneSourceId),
        autoLinkCourseId: cloneCourseId ? Number(cloneCourseId) : undefined,
        slotNumber: cloneSlot ? Number(cloneSlot) : undefined,
        approveImmediately: false,
      }),
    onSuccess: (res: { newGeneratedExamId: number; questionCount: number; warningCount: number }) => {
      toast.success(
        `Đã sinh Đề Song Sinh #${res.newGeneratedExamId} (${res.questionCount} câu)`,
        res.warningCount > 0
          ? `Có ${res.warningCount} câu cần thầy rà lại định dạng trong Ngân hàng câu hỏi trước khi duyệt.`
          : "Toàn bộ câu đổi số đạt chuẩn định dạng và đã nối kế thừa video phương pháp từ đề gốc!",
      );
      void queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
    },
    onError: (err) => toast.fromError(err, "Không nhân bản được đề đổi số"),
  });

  const savePromoMut = useMutation({
    mutationFn: () =>
      api.upsertPromoCodeAdmin({
        code: promoCode,
        label: promoLabel,
        discountKind: "percent",
        discountValue: Number(promoPct) || 10,
        affiliateTeacherId: promoTeacherId ? Number(promoTeacherId) : null,
        rewardTeacherCredits: Number(promoCredits) || 0,
        enabled: true,
      }),
    onSuccess: (res) => {
      toast.success(`Đã lưu mã ưu đãi ${res.code}`);
      setPromoCode("");
      void queryClient.invalidateQueries({ queryKey: ["admin-promo-codes"] });
    },
    onError: (err) => toast.fromError(err, "Không lưu được mã ưu đãi"),
  });

  const data = catalog.data as
    | {
        tripwireCard: ShowroomCourseCard | null;
        examPacks: ShowroomCourseCard[];
        twoTierCourses: ShowroomCourseCard[];
        bundles: ShowroomBundleCard[];
      }
    | undefined;

  const allShelfCourses = useMemo(() => {
    if (!data) return [];
    return [
      ...(data.tripwireCard ? [data.tripwireCard] : []),
      ...data.examPacks,
      ...data.twoTierCourses,
    ];
  }, [data]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div>
        <h3>1. Kệ hàng Showroom 5 Bậc (Bật Mở bán khi đã gắn đủ đề &amp; video)</h3>
        <div style={{ display: "grid", gap: 10 }}>
          {allShelfCourses.map((c) => (
            <div
              key={c.id}
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                padding: 12,
                border: "1px solid rgba(148,163,184,0.3)",
                borderRadius: 12,
              }}
            >
              <div>
                <strong>
                  #{c.id} · {c.title}
                </strong>
                <div style={{ fontSize: 13, opacity: 0.8 }}>
                  Giá bán: <b>{fmtVndPlain(c.priceVnd)}</b>
                  {c.advancedPriceVnd > 0 ? ` · Nâng cao +SBT: ${fmtVndPlain(c.advancedPriceVnd)}` : ""}
                  {c.duoPriceVnd > 0 ? ` · Mua đôi: ${fmtVndPlain(c.duoPriceVnd)}` : ""} · Trạng
                  thái: <b>{c.status === "published" ? "Đang mở bán" : "Nháp"}</b>
                </div>
              </div>
              <button
                type="button"
                className={c.status === "published" ? "secondary" : "primary"}
                onClick={() => toggleCourseStatus.mutate(c)}
              >
                {c.status === "published" ? "Chuyển về Nháp" : "Bật Mở bán lên Mặt tiền"}
              </button>
            </div>
          ))}
        </div>
      </div>

      {data && data.bundles.length > 0 ? (
        <div>
          <h3>2. Bộ 3 Gói Combo Tiết Kiệm Nhất (Kệ 03)</h3>
          <div style={{ display: "grid", gap: 10 }}>
            {data.bundles.map((b) => (
              <div
                key={b.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: 12,
                  border: "1px solid rgba(148,163,184,0.3)",
                  borderRadius: 12,
                }}
              >
                <div>
                  <strong>{b.title}</strong>
                  <div style={{ fontSize: 13, opacity: 0.8 }}>
                    Giá Combo: <b>{fmtVndPlain(b.priceVnd)}</b> (Giá lẻ:{" "}
                    {fmtVndPlain(b.listPriceVnd)}) · Tặng {b.grantPlusDays} ngày Plus
                  </div>
                </div>
                <button
                  type="button"
                  className={b.status === "published" ? "secondary" : "primary"}
                  onClick={() => toggleBundleStatus.mutate(b)}
                >
                  {b.status === "published" ? "Ẩn về Nháp" : "Bật Mở bán Combo"}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div style={{ padding: 16, border: "1px solid rgba(37,99,235,0.3)", borderRadius: 14 }}>
        <h3 style={{ marginTop: 0 }}>3. Nhân Bản Đề Song Sinh (Đổi Số 1–1 &amp; Tự Kế Thừa Video Chữa)</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          <input
            value={cloneSourceId}
            onChange={(e) => setCloneSourceId(e.target.value)}
            placeholder="ID Đề gốc (generated_exams.id)"
          />
          <input
            value={cloneCourseId}
            onChange={(e) => setCloneCourseId(e.target.value)}
            placeholder="ID Gói đề 10+10 (tùy chọn)"
          />
          <input
            value={cloneSlot}
            onChange={(e) => setCloneSlot(e.target.value)}
            placeholder="Vị trí Slot (1..10)"
          />
          <button
            type="button"
            className="primary"
            disabled={!cloneSourceId.trim() || cloneTwinMut.isPending}
            onClick={() => cloneTwinMut.mutate()}
          >
            {cloneTwinMut.isPending ? "AI đang sinh đề đổi số 1–1…" : "Sinh Đề Đổi Số 1–1"}
          </button>
        </div>
      </div>

      <div style={{ padding: 16, border: "1px solid rgba(148,163,184,0.3)", borderRadius: 14 }}>
        <h3 style={{ marginTop: 0 }}>4. Mã Giảm Giá (Voucher) &amp; Đại Sứ Giáo Viên</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
          <input
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
            placeholder="Mã (VD: THAYDONG10)"
          />
          <input
            value={promoLabel}
            onChange={(e) => setPromoLabel(e.target.value)}
            placeholder="Nhãn hiển thị"
          />
          <input
            value={promoPct}
            onChange={(e) => setPromoPct(e.target.value)}
            placeholder="% giảm (VD: 10)"
          />
          <input
            value={promoTeacherId}
            onChange={(e) => setPromoTeacherId(e.target.value)}
            placeholder="ID GV đại sứ (tùy chọn)"
          />
          <input
            value={promoCredits}
            onChange={(e) => setPromoCredits(e.target.value)}
            placeholder="Thưởng lượt trộn/đơn"
          />
          <button
            type="button"
            className="primary"
            disabled={!promoCode.trim() || savePromoMut.isPending}
            onClick={() => savePromoMut.mutate()}
          >
            Lưu mã
          </button>
        </div>
        {Array.isArray(promos.data?.promos) && promos.data.promos.length > 0 ? (
          <div style={{ marginTop: 10, fontSize: 13 }}>
            {promos.data.promos.map((p) => (
              <span key={p.code} className="sr-badge sr-badge-blue" style={{ marginRight: 6, marginBottom: 6 }}>
                {p.code} (-{p.discountKind === "percent" ? `${p.discountValue}%` : `${p.discountValue.toLocaleString("vi-VN")}đ`} · đã dùng {p.usedCount} · thưởng {p.rewardTeacherCredits} lượt)
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div style={{ padding: 16, border: "1px solid rgba(148,163,184,0.3)", borderRadius: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h3 style={{ margin: 0 }}>5. Phễu Học Sinh 2K9 Nhận Nhắc Lịch Mở Cổng Thi (Lead Funnel)</h3>
          {alertFunnel.data?.csvContent ? (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                const blob = new Blob([alertFunnel.data!.csvContent], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `pheu-2k9-nhac-lich-thi-${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Tải danh sách CSV ({alertFunnel.data.totalActive} học sinh)
            </button>
          ) : null}
        </div>

        {alertFunnel.data ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10, fontSize: 13 }}>
            <span className="sr-badge sr-badge-emerald">Đang nhận nhắc: {alertFunnel.data.totalActive}</span>
            <span className="sr-badge sr-badge-blue">Đã mua gói (Lead → Paid): {alertFunnel.data.totalConvertedPaid}</span>
            <span className="sr-badge sr-badge-indigo">V-ACT: {alertFunnel.data.byExam.vact}</span>
            <span className="sr-badge sr-badge-indigo">H-SCA: {alertFunnel.data.byExam.hsca}</span>
            <span className="sr-badge sr-badge-purple">Digital SAT: {alertFunnel.data.byExam.sat}</span>
            <span className="sr-badge sr-badge-blue">TN THPT: {alertFunnel.data.byExam.tot_nghiep}</span>
          </div>
        ) : null}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginTop: 12 }}>
          <select
            value={broadcastExam}
            onChange={(e) => setBroadcastExam(e.target.value as "hsca" | "vact" | "sat" | "tot_nghiep")}
          >
            <option value="hsca">Tệp theo dõi H-SCA (ĐHSP TP.HCM)</option>
            <option value="vact">Tệp theo dõi V-ACT (ĐHQG-HCM)</option>
            <option value="sat">Tệp theo dõi Digital SAT</option>
            <option value="tot_nghiep">Tệp theo dõi Tốt nghiệp THPT</option>
          </select>
          <input
            value={broadcastHeadline}
            onChange={(e) => setBroadcastHeadline(e.target.value)}
            placeholder="Tiêu đề (VD: ĐHSP vừa chốt ngày mở cổng H-SCA 2027!)"
          />
          <input
            value={broadcastBody}
            onChange={(e) => setBroadcastBody(e.target.value)}
            placeholder="Nội dung ngắn gửi kèm link cổng chính thức"
          />
          <button
            type="button"
            className="primary"
            disabled={!broadcastHeadline.trim() || !broadcastBody.trim() || broadcastMut.isPending}
            onClick={() => broadcastMut.mutate()}
          >
            {broadcastMut.isPending ? "Đang gửi…" : "Bắn Email Nhắc Lịch"}
          </button>
        </div>
      </div>
    </div>
  );
}
