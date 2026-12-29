// K7-4: Màn Mặt tiền công khai nhẹ dành cho khách ghé `/` — không kéo toàn bộ App.tsx (7.300 dòng quản trị/GV/phòng học)
// ở lần tải đầu tiên. Nếu phát hiện phiên Owner/Giáo viên từ getWorkspace nền hoặc người dùng bấm đăng nhập / mở khóa / xem đề,
// chuyển mượt sang FullApp (lazy chunk) bằng SPA history.pushState không reload trang.
import { Suspense, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { lazyWithChunkRecovery } from "./lazyWithChunkRecovery";
import { LegalFooter, usePublicComplianceConfig } from "./LegalFooter";
import { MathText } from "./MathText";
import { useEscapeDismiss } from "./useEscapeDismiss";
import {
  EditableSiteBlock,
  parseExamCardsFromBlocks,
  siteBlockInfo,
  SiteSection,
  useSiteContent,
  type SiteBlockKey,
} from "./SiteBlocks";
import { SafeAreaTopScrim } from "./standalone/client-shim";
import { StorefrontShowcase } from "./StorefrontShowcase";
import { ThemeToggle } from "./ThemeToggle";

const ExamCountdown = lazyWithChunkRecovery(
  () => import("./ExamCountdown"),
  "Đếm ngược kỳ thi",
);
const StorefrontCasioShowcase = lazyWithChunkRecovery(
  () => import("./StorefrontCasioShowcase").then((m) => ({ default: m.StorefrontCasioShowcase })),
  "Trình diễn bấm máy",
);
const LibraryStats = lazyWithChunkRecovery(
  () => import("./LibraryStats"),
  "Thống kê kho đề",
);
const CasioDrawerLazy = lazyWithChunkRecovery(
  () => import("./CasioDrawer").then((m) => ({ default: m.CasioDrawer })),
  "Máy tính Casio",
);

function LazySlot({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="loading">Đang tải…</div>}>{children}</Suspense>;
}

function formatSiteDate(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  const raw = value.trim();
  if (!raw) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

export interface PublicFastLandingProps {
  onNavigate: (path: string) => void;
  onElevateToFullApp: (nextPath?: string) => void;
}

export function PublicFastLanding({
  onNavigate,
  onElevateToFullApp,
}: PublicFastLandingProps) {
  const compliance = usePublicComplianceConfig();
  const hideSalesUi = (compliance.data?.commerceMode ?? "review") === "hidden";
  const site = useSiteContent();
  const blocks = site.data?.blocks;
  const stats = site.data?.stats;
  const news = site.data?.news ?? [];
  const [authMenuOpen, setAuthMenuOpen] = useState(false);
  const authMenuRef = useRef<HTMLDivElement | null>(null);

  // Kiểm tra phiên nhân sự ở nền với cùng queryKey ["workspace"] để nếu là Owner/GV thì bàn giao tức thì sang FullApp (0 request dư).
  const workspaceProbe = useQuery({
    queryKey: ["workspace"],
    queryFn: () => api.getWorkspace({}),
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (workspaceProbe.data?.isOwner || workspaceProbe.data?.teacher) {
      onElevateToFullApp();
    }
  }, [workspaceProbe.data?.isOwner, workspaceProbe.data?.teacher, onElevateToFullApp]);

  useEscapeDismiss(authMenuOpen, () => setAuthMenuOpen(false));
  useEffect(() => {
    if (!authMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (authMenuRef.current && !authMenuRef.current.contains(e.target as Node)) {
        setAuthMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [authMenuOpen]);

  const handleSpaAnchorClick = (e: ReactMouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const showNav = (key: SiteBlockKey) => siteBlockInfo(blocks, key).visible;
  const format = (value: number) => value.toLocaleString("vi-VN");
  const statCards = stats
    ? [
        { value: stats.examCount, labelKey: "statExamLabel" as SiteBlockKey },
        { value: stats.questionCount, labelKey: "statQuestionLabel" as SiteBlockKey },
        { value: stats.bankQuestionCount, labelKey: "statBankLabel" as SiteBlockKey },
        { value: stats.videoCount, labelKey: "statVideoLabel" as SiteBlockKey },
        { value: stats.courseCount, labelKey: "statCourseLabel" as SiteBlockKey },
        { value: stats.graduationExamCount, labelKey: "statGraduationLabel" as SiteBlockKey },
        { value: stats.vactExamCount, labelKey: "statVactLabel" as SiteBlockKey },
        { value: stats.hscaExamCount ?? 0, labelKey: "statHscaLabel" as SiteBlockKey },
      ].filter((item) => item.value > 0)
    : [];
  const featureKeys = [
    ["feature1Title", "feature1Text"],
    ["feature2Title", "feature2Text"],
    ["feature3Title", "feature3Text"],
  ] as Array<[SiteBlockKey, SiteBlockKey]>;
  const dynamicExamCards = parseExamCardsFromBlocks(blocks);
  const casioVisible = compliance.data?.casioVisible ?? true;

  return (
    <div className="app-shell">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="public-header public-header-v38">
        <div className="ph-top-row-v38">
          <button
            type="button"
            className="public-brand"
            onClick={() => onNavigate("/")}
            aria-label="Học Gì Học Đi, về trang chính"
          >
            <span className="public-logo" aria-hidden="true">Σ</span>
            <span className="public-brand-copy">
              <EditableSiteBlock blockKey="headerBrand" blocks={blocks} editable={false} as="span" className="public-brand-name" multiline={false} />
            </span>
          </button>
          <div className="ph-right-actions-v38">
            {showNav("navLogin") ? (
              <div className="public-auth-menu" ref={authMenuRef}>
                <button
                  type="button"
                  className="primary public-login-button"
                  aria-haspopup="menu"
                  aria-expanded={authMenuOpen}
                  onClick={() => setAuthMenuOpen((v) => !v)}
                >
                  <EditableSiteBlock blockKey="navLogin" blocks={blocks} editable={false} as="span" multiline={false} />
                  <span aria-hidden="true">▾</span>
                </button>
                {authMenuOpen ? (
                  <div className="public-auth-dropdown" role="menu" aria-label="Đăng nhập hoặc đăng ký">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAuthMenuOpen(false);
                        onElevateToFullApp("/?auth=login");
                      }}
                    >
                      🔑 Đăng nhập (HS / GV)
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAuthMenuOpen(false);
                        onElevateToFullApp("/?auth=register");
                      }}
                    >
                      ✨ Đăng ký tài khoản mới
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <ThemeToggle />
          </div>
        </div>
        <nav className="public-nav ph-nav-row-v38" aria-label="Menu mặt tiền">
          {!hideSalesUi && showNav("navCourses") ? (
            <button type="button" className="public-nav-link" onClick={() => onElevateToFullApp("/?courses=1")}>
              <EditableSiteBlock blockKey="navCourses" blocks={blocks} editable={false} as="span" multiline={false} />
            </button>
          ) : null}
          {showNav("navLibrary") ? (
            <button type="button" className="public-nav-link" onClick={() => onElevateToFullApp("/?library=1")}>
              <EditableSiteBlock blockKey="navLibrary" blocks={blocks} editable={false} as="span" multiline={false} />
            </button>
          ) : null}
          {casioVisible && showNav("navCasio") ? (
            <button type="button" className="public-nav-link" onClick={() => onElevateToFullApp("/luyen-bam-may")}>
              <EditableSiteBlock blockKey="navCasio" blocks={blocks} editable={false} as="span" multiline={false} />
            </button>
          ) : null}
          {showNav("navShuffle") ? (
            <button
              type="button"
              className="public-nav-link"
              onClick={() => {
                if (workspaceProbe.data?.isOwner || workspaceProbe.data?.teacher) {
                  onElevateToFullApp("/tron-de");
                  return;
                }
                try {
                  window.sessionStorage.setItem("ht-post-auth-redirect", "/tron-de");
                } catch {}
                onElevateToFullApp("/?teacher-register=1");
              }}
            >
              <EditableSiteBlock blockKey="navShuffle" blocks={blocks} editable={false} as="span" multiline={false} />
            </button>
          ) : null}
          {!hideSalesUi && showNav("navPricing") ? (
            <a className="public-nav-link" href="/bang-gia" onClick={(e) => handleSpaAnchorClick(e, "/bang-gia")}>
              <EditableSiteBlock blockKey="navPricing" blocks={blocks} editable={false} as="span" multiline={false} />
            </a>
          ) : null}
        </nav>
      </header>

      <div className="page-wrap">
        <StorefrontShowcase
          ownerPreview={false}
          onOpenCourse={(courseId) => onElevateToFullApp(`/?course=${courseId}`)}
          onClaimedSession={(tok, courseId) => {
            try {
              window.localStorage.setItem("ht-student-session", tok);
            } catch {}
            onElevateToFullApp(`/?course=${courseId}`);
          }}
        />
        <SiteSection sectionKey="examSection" label="Kỳ thi sắp tới" blocks={blocks} editable={false} className="storefront-exam-wrap">
          <LazySlot>
            <ExamCountdown
              titleNode={<EditableSiteBlock blockKey="examTitle" blocks={blocks} editable={false} as="span" multiline={false} />}
              cards={dynamicExamCards}
              editable={false}
            />
          </LazySlot>
        </SiteSection>
        {news.length > 0 ? (
          <SiteSection sectionKey="newsSection" label="Tin tức thi cử" blocks={blocks} editable={false} className="storefront-news" ariaLabel="Tin tức">
            <EditableSiteBlock blockKey="newsTitle" blocks={blocks} editable={false} as="h2" />
            <div className="storefront-news-list">
              {news.map((item) => (
                <article key={item.id} className="storefront-news-card">
                  <h3>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</h3>
                  {item.body ? <p>{item.body}</p> : null}
                  <small>
                    {item.source ? (
                      <>Nguồn: {item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.source}</a> : item.source}</>
                    ) : item.sourceUrl ? (
                      <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceUrl}</a>
                    ) : null}
                    {formatSiteDate(item.publishedAt) ? `${item.source || item.sourceUrl ? " · " : ""}${formatSiteDate(item.publishedAt)}` : ""}
                  </small>
                </article>
              ))}
            </div>
          </SiteSection>
        ) : null}
        <SiteSection sectionKey="featuresSection" label="Thẻ tính năng" blocks={blocks} editable={false} className="storefront-features">
          <div className="storefront-points">
            {featureKeys.map(([titleKey, textKey]) => (
              <article key={titleKey}>
                <EditableSiteBlock blockKey={titleKey} blocks={blocks} editable={false} as="span" className="storefront-point-title" />
                <EditableSiteBlock blockKey={textKey} blocks={blocks} editable={false} as="p" />
              </article>
            ))}
          </div>
        </SiteSection>
        <LazySlot>
          <StorefrontCasioShowcase onOpenCasioLab={() => onElevateToFullApp("/luyen-bam-may")} />
        </LazySlot>
        <SiteSection sectionKey="librarySection" label="Thư viện đề thi" blocks={blocks} editable={false} id="thu-vien-de-thi" className="library-stats" ariaLabel="Thư viện đề thi">
          <EditableSiteBlock blockKey="libraryTitle" blocks={blocks} editable={false} as="h2" />
          <EditableSiteBlock blockKey="introInfo" blocks={blocks} editable={false} as="p" className="storefront-block-text" />
          {statCards.length ? (
            <div className="library-stats-grid">
              {statCards.map((card) => (
                <article key={card.labelKey} className="library-stats-card">
                  <span className="library-stats-num">{format(card.value)}</span>
                  <EditableSiteBlock blockKey={card.labelKey} blocks={blocks} editable={false} as="span" className="library-stats-label" />
                </article>
              ))}
            </div>
          ) : (
            <LazySlot>
              <LibraryStats />
            </LazySlot>
          )}
          <div>
            <button type="button" className="secondary" onClick={() => onElevateToFullApp("/?library=1")}>
              <EditableSiteBlock blockKey="libraryButton" blocks={blocks} editable={false} as="span" />
            </button>
          </div>
        </SiteSection>
        <SiteSection sectionKey="teacherRegisterSection" label="Giáo viên tự đăng ký — dịch vụ cơ bản" blocks={blocks} editable={false} className="storefront-how" ariaLabel="Giáo viên tự đăng ký dịch vụ cơ bản">
          <EditableSiteBlock blockKey="teacherRegisterTitle" blocks={blocks} editable={false} as="h2" multiline={false} />
          <EditableSiteBlock blockKey="teacherRegisterIntro" blocks={blocks} editable={false} as="p" className="storefront-block-text" />
          <div className="row-actions">
            <a
              className="primary teacher-register-login-link"
              href="/?teacher-register=1"
              onClick={(e) => handleSpaAnchorClick(e, "/?teacher-register=1")}
            >
              <EditableSiteBlock blockKey="teacherRegisterBtn" blocks={blocks} editable={false} as="span" multiline={false} showToggle={false} />
            </a>
            <a
              className="text-button"
              href="/?teacher-login=1"
              onClick={(e) => handleSpaAnchorClick(e, "/?teacher-login=1")}
            >
              <EditableSiteBlock blockKey="teacherLoginBtn" blocks={blocks} editable={false} as="span" multiline={false} showToggle={false} />
            </a>
          </div>
        </SiteSection>
      </div>

      {casioVisible ? (
        <LazySlot>
          <CasioDrawerLazy />
        </LazySlot>
      ) : null}
      <LegalFooter onNavigate={onNavigate} />
    </div>
  );
}
