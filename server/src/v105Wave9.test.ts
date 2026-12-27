import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");

describe("Wave 9 — Escape/focus, Casio 580/880 Lab, /diem-so table, Student Header & multi-viewport polish (R41-084..104)", () => {
  test("W9-1 (R41-084..087): LIFO Escape dismiss & focus restoration wired across drawers, modals & floating assistant", () => {
    const hook = readFileSync(join(ROOT, "client/src/useEscapeDismiss.ts"), "utf8");
    const casioDrawer = readFileSync(join(ROOT, "client/src/CasioDrawer.tsx"), "utf8");
    const appTsx = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const adminStudio = readFileSync(join(ROOT, "client/src/AdminSovereignStudioV35.tsx"), "utf8");
    const plusModal = readFileSync(join(ROOT, "client/src/StudentPlusModal.tsx"), "utf8");
    const feedbackModal = readFileSync(join(ROOT, "client/src/StudentFeedbackModal.tsx"), "utf8");
    const storefront = readFileSync(join(ROOT, "client/src/StorefrontShowcase.tsx"), "utf8");
    const pricing = readFileSync(join(ROOT, "client/src/PublicPricingPage.tsx"), "utf8");
    const siteBlocks = readFileSync(join(ROOT, "client/src/SiteBlocks.tsx"), "utf8");
    const checkout = readFileSync(join(ROOT, "client/src/CheckoutSepayV34.tsx"), "utf8");

    expect(hook).toContain("activeLayerStack");
    expect(hook).toContain('event.key !== "Escape"');
    expect(hook).toContain("opener.focus()");

    expect(casioDrawer).toContain("useEscapeDismiss(");
    expect(appTsx).toContain("useEscapeDismiss(open, onClose)");
    expect(appTsx).toContain("useEscapeDismiss(teacherPanelOpen");
    expect(appTsx).toContain("useEscapeDismiss(moreOpen");
    expect(adminStudio).toContain("useEscapeDismiss(open, onClose)");
    expect(plusModal).toContain("useEscapeDismiss(open,");
    expect(feedbackModal).toContain("useEscapeDismiss(open,");
    expect(storefront).toContain("useEscapeDismiss(reviewNoticeOpen");
    expect(storefront).toContain("useEscapeDismiss(true, onClose)");
    expect(pricing).toContain("useEscapeDismiss(selectedPlan !== null, closeModal)");
    expect(siteBlocks).toContain("useEscapeDismiss(open, onClose)");
    expect(checkout).toContain("useEscapeDismiss(true, onClose)");
  });

  test("W9-2 (R41-088..091): /luyen-bam-may hides 2nd CasioDrawer, adds free-practice toggle, fixes chip/title & removes duplicate exact line", () => {
    const appTsx = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const lab = readFileSync(join(ROOT, "client/src/CasioPracticeLab.tsx"), "utf8");
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");

    // /luyen-bam-may standalone & VisitorHome casio-lab MUST NOT mount a second CasioDrawer
    const standaloneIdx = appTsx.indexOf('if (cleanPublicRoute === "/luyen-bam-may")');
    expect(standaloneIdx).toBeGreaterThan(0);
    const standaloneSlice = appTsx.slice(standaloneIdx, standaloneIdx + 2000);
    expect(standaloneSlice).not.toContain("<CasioDrawer");

    const visitorCasioIdx = appTsx.indexOf('if (view === "casio-lab")');
    expect(visitorCasioIdx).toBeGreaterThan(0);
    const visitorCasioSlice = appTsx.slice(visitorCasioIdx, visitorCasioIdx + 1200);
    expect(visitorCasioSlice).not.toContain("<CasioDrawer");

    // No 2nd Casio drawer button inside CasioPracticeLab top actions
    expect(lab).not.toContain("openCasioDrawer({ model })");
    // Free-practice mode toggle exists for fx-580VN X & fx-880BTG
    expect(lab).toContain('data-free-practice-toggle="true"');
    expect(lab).toContain("Tự bấm thực hành");
    // Duplicate static exact line removed
    expect(lab).not.toContain('<p className="casio-lab-exact">✓ Phép tính chính xác chuẩn SGK</p>');

    // CSS chip gap/border, widened stage-now & offset minimized pill
    expect(themeCss).toMatch(/\.casio-lab-stage-tools\s*\{[^}]*gap:\s*6px/);
    expect(themeCss).toMatch(/\.casio-view-chip\s*\{[^}]*border:\s*1px solid/);
    expect(themeCss).toMatch(/\.casio-lab-stage-now b\s*\{[^}]*white-space:\s*normal/);
    expect(themeCss).toMatch(/\.casio-minimized-pill\s*\{[^}]*right:\s*16px/);
  });

  test("W9-3 (R41-092..093): /diem-so uses dedicated .scores-flat-table with horizontal scroll & clean email wrap", () => {
    const scores = readFileSync(join(ROOT, "client/src/TeacherScoresDashboard.tsx"), "utf8");
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");

    expect(scores).toContain('className="scores-flat-table-wrap"');
    expect(scores).toContain('className="scores-flat-table"');
    expect(scores).toContain('className="scores-email-cell"');
    expect(scores).not.toContain('className="bank-flat-table"');
    expect(themeCss).toMatch(/\.scores-flat-table-wrap\s*\{[^}]*overflow-x:\s*auto/);
    expect(themeCss).toMatch(/\.scores-flat-table\s*\{[^}]*min-width:\s*980px/);
    expect(themeCss).toMatch(/\.scores-email-cell\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  test("W9-4 (R41-094): Storefront PublicHeader shows logged-in student name, Góc học tập & Đăng xuất", () => {
    const appTsx = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");

    expect(appTsx).toContain("ph-student-session-bar");
    expect(appTsx).toContain("Góc học tập");
    expect(appTsx).toContain("hasActiveStudentSession");
    expect(appTsx).toContain("/hoc/hom-nay");
    expect(themeCss).toContain(".ph-student-session-bar");
  });

  test("W9-5 (R41-095..104): Contrast AA, Hero single H1, 2x2 Combo grid, Toast z-index, ThemeToggle offset, 5-digit KPI & Login/Exam UX", () => {
    const storefront = readFileSync(join(ROOT, "client/src/StorefrontShowcase.tsx"), "utf8");
    const countdown = readFileSync(join(ROOT, "client/src/ExamCountdown.tsx"), "utf8");
    const pricing = readFileSync(join(ROOT, "client/src/PublicPricingPage.tsx"), "utf8");
    const examLink = readFileSync(join(ROOT, "client/src/ExamLink.tsx"), "utf8");
    const appTsx = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");

    // Contrast & single Hero H1 & consistent (20 đề)
    expect(storefront).toContain('className="sr-hero-main-h1"');
    expect(storefront).toContain('color: "#e2e8f0"');
    expect(storefront).toContain('color: "#cbd5e1"');
    expect(countdown).toContain('color: "#e2e8f0"');
    expect(countdown).toContain('color: "#cbd5e1"');
    expect(storefront).toContain("V-ACT ĐHQG TP.HCM (20 đề)");
    expect(storefront).not.toContain("(20 Đề)");

    // Balanced 2x2 Combo grid, CTA margin-top auto, (H-SCA 2027) nowrap, compact pricing unit
    expect(storefront).toContain(".sr-grid-2 { display: grid; grid-template-columns: 1fr; gap: 20px; }");
    expect(storefront).toContain("@media (min-width: 780px) { .sr-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }");
    expect(storefront).toContain(".sr-card > :last-child { margin-top: auto; }");
    expect(storefront).toContain("sr-nowrap-token");
    expect(pricing).toContain('className="pricing-unit-sub"');
    expect(themeCss).toMatch(/\.pricing-card-foot\s*\{[^}]*margin-top:\s*auto/);

    // Toast z-index above header, ThemeToggle rail clearance, 5-digit KPI auto-fit, widened filters & dropdown
    expect(themeCss).toMatch(/\.toast-viewport\s*\{[^}]*z-index:\s*2500/);
    expect(themeCss).toMatch(/\.teacher-rail-right\s*\{[^}]*padding-top:\s*40px/);
    expect(themeCss).toMatch(/\.question-summary\s*\{[^}]*repeat\(auto-fit/);
    expect(themeCss).toMatch(/\.public-auth-dropdown\s*\{[^}]*min-width:\s*224px/);

    // Free exam back button & Email hint moved under Email field (not under Password)
    expect(examLink).toContain("← Quay lại thư viện");
    expect(appTsx).toContain('label="Email đăng nhập" hint="Email đã dùng khi đăng ký tài khoản."');
    expect(appTsx).not.toContain('<small className="gate-note">Email đã dùng khi đăng ký tài khoản.</small>');

    // Production safety guardrail: never revive OwnerFloatingStudioDockV35
    expect(appTsx).not.toContain("OwnerFloatingStudioDockV35");
  });
});
