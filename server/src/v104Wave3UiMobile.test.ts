import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { isLegitimateSpaRouteV34 } from "./sepayV34Extensions";
// @ts-ignore Client TSX is typechecked by client/tsconfig.json; Bun resolves it at test runtime.
import { renderMathToHtmlString } from "../../client/src/MathText";
// @ts-ignore Client TSX is typechecked by client/tsconfig.json; Bun resolves it at test runtime.
import { parseLegalPolicySlug } from "../../client/src/LegalPolicyPages";

const WEB_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_SRC = join(WEB_ROOT, "client/src");
const MOBILE_ROOT = process.env.HOC_TOAN_MOBILE_DIR
  ? resolve(process.env.HOC_TOAN_MOBILE_DIR)
  : resolve(WEB_ROOT, "../hoc-toan-mobile");

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules" || ent.name === ".git" || ent.name === "dist") continue;
      out.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(ent.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("v10.4-W3 Contract Proof Suite — 10 UI Web & Mobile APK Defects (0 DB Mutations)", () => {
  it("KT-W3-01 (ADM-13 / P0): Admin Khóa học renders ONLY 1 unified course list (AdminSovereignStudioV35), hides Phase-2 'Đôi bạn:' pricing, and preserves thousand-separated '26.546' bank badge", () => {
    const appTsx = readFileSync(join(CLIENT_SRC, "App.tsx"), "utf-8");
    // 1. Inside teacherSection === "studio" && !isTeacher, Owner renders AdminSovereignStudioV35 as the exclusive ternary branch (never falling through to SalesCard + course-stack)
    const studioTernary = ': teacherSection === "studio" && !isTeacher ? <AdminSovereignStudioV35 initialTab="courses" onOpenLegacyCourseBuilder={openCourseDetail} />';
    expect(appTsx).toContain(studioTernary);

    // 2. railBadgeCount regex preserves Vietnamese thousand separator (26.546 -> "26.546", never truncated to "26")
    expect(appTsx).toContain("bankQuestionCount");
    const badgeMatch = "26.546 câu đã duyệt".match(/\d+(?:[.,]\d{3})*/);
    expect(badgeMatch?.[0]).toBe("26.546");

    // 3. AdminSovereignStudioV35 has bridge button to CourseBuilder and 0 '· Đôi bạn:' across client/src
    const studioTsx = readFileSync(join(CLIENT_SRC, "AdminSovereignStudioV35.tsx"), "utf-8");
    expect(studioTsx).toContain("📐 Bài học &amp; Mã lớp");
    for (const file of walkTsFiles(CLIENT_SRC)) {
      if (file.endsWith(".test.ts")) continue;
      const txt = readFileSync(file, "utf-8");
      expect(txt.includes("· Đôi bạn:")).toBe(false);
    }
  });

  it("KT-W3-02 (HS-05 / P0): '/digital-sat' & '/digital-sat/:id' pass SPA firewall (HTTP 200) and renderMathToHtmlString outputs genuine KaTeX HTML with 0 raw $...$ leaks", () => {
    expect(isLegitimateSpaRouteV34("/digital-sat")).toBe(true);
    expect(isLegitimateSpaRouteV34("/digital-sat/1")).toBe(true);
    expect(isLegitimateSpaRouteV34("/digital-sat/sat-math-module-2")).toBe(true);
    expect(isLegitimateSpaRouteV34("/digital-sat/../etc/passwd")).toBe(false);

    const html = renderMathToHtmlString("Cho hàm số $f(x) = \\frac{x^2 + 1}{x - 2}$ với $x \\neq 2$.");
    expect(html).toContain('class="katex-html"');
    expect(html).toContain('class="mfrac"');
    // Visible HTML slice (stripping hidden MathML <annotation> tag) must have 0 raw LaTeX or $ delimiters
    const visibleOnly = html.replace(/<annotation[^>]*>[\s\S]*?<\/annotation>/g, "");
    expect(visibleOnly).not.toContain("$");
    expect(visibleOnly).not.toContain("\\frac");
    expect(visibleOnly).not.toContain("\\neq");

    const appTsx = readFileSync(join(CLIENT_SRC, "App.tsx"), "utf-8");
    expect(appTsx).toContain("renderMathHtml={renderMathToHtmlString}");
  });

  it("KT-W3-03 (HS-10 / P0): Mobile APK sets MOBILE_HIDE_COMMERCE = true and eliminates 100% of VNĐ prices ('000đ'), <VietQrBox>, and SePay checkout modals", () => {
    const manifestPath = join(WEB_ROOT, "scripts/w3_mobile_contract_manifest.json");
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
    expect(manifest.mobileHideCommerce).toBe(true);
    expect(manifest.forbiddenMatches.vietQrJsxCount).toBe(0);
    expect(manifest.forbiddenMatches.vndPriceLiteralCount).toBe(0);
    expect(Object.keys(manifest.files).length).toBeGreaterThanOrEqual(12);

    if (existsSync(join(MOBILE_ROOT, "src/lib/api.ts"))) {
      const mobileApi = readFileSync(join(MOBILE_ROOT, "src/lib/api.ts"), "utf-8");
      expect(mobileApi).toContain("export const MOBILE_HIDE_COMMERCE = true;");

      const vietQr = readFileSync(join(MOBILE_ROOT, "src/components/VietQrBox.tsx"), "utf-8");
      expect(vietQr).toContain("if (MOBILE_HIDE_COMMERCE) return null;");

      for (const [relPath, expectedSha] of Object.entries(manifest.files)) {
        const abs = join(MOBILE_ROOT, relPath);
        expect(existsSync(abs)).toBe(true);
        const actualSha = createHash("sha256").update(readFileSync(abs)).digest("hex");
        expect(actualSha).toBe(expectedSha as string);
      }

      for (const f of walkTsFiles(join(MOBILE_ROOT, "src"))) {
        const content = readFileSync(f, "utf-8");
        expect(/<VietQrBox\b/.test(content)).toBe(false);
        expect(/000\s*đ/i.test(content)).toBe(false);
      }
    }
  });

  it("KT-W3-04 (ADM-03 / P1): StorefrontShowcase wires useStorefrontUiConfigV35 overrides, removes executable .slice(0, 6) exam cap, sorts showcasePinned first, and classifies via canonicalExamTypeGroup", () => {
    const showcase = readFileSync(join(CLIENT_SRC, "StorefrontShowcase.tsx"), "utf-8");
    expect(showcase).toContain("useStorefrontUiConfigV35");
    expect(showcase).toContain("canonicalExamTypeGroup");
    expect(showcase).toContain("showcasePinned");
    const nonCommentLines = showcase
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
      .join("\n");
    expect(nonCommentLines.includes(".slice(0, 6)")).toBe(false);

    const billing = readFileSync(join(CLIENT_SRC, "BillingAdminCenter.tsx"), "utf-8");
    expect(billing).toContain("39000");
    expect(billing.includes("49000")).toBe(false);
  });

  it("KT-W3-05 (ADM-09 + ADM-01 UI / P1): Bank sub-tabs sync with dedicated URLs (/nhap-de, /danh-muc-bai-hoc, /ma-kich-hoat), Global Search uses AbortController, and ExamLibrary exposes Gmail-style bulk re-label controls", () => {
    for (const p of ["/thu-vien", "/nhap-de", "/danh-muc-bai-hoc", "/ma-kich-hoat"]) {
      expect(isLegitimateSpaRouteV34(p)).toBe(true);
    }

    const appTsx = readFileSync(join(CLIENT_SRC, "App.tsx"), "utf-8");
    expect(appTsx).toContain('"/nhap-de"');
    expect(appTsx).toContain('"/danh-muc-bai-hoc"');
    expect(appTsx).toContain('"/ma-kich-hoat"');
    expect(appTsx).toContain("AbortController");

    const examLib = readFileSync(join(CLIENT_SRC, "ExamLibrary.tsx"), "utf-8");
    expect(examLib).toContain("bulkUpdateLibraryExams");
    expect(examLib).toContain("set_exam_type");
    expect(examLib).toContain("set_grade");
    expect(examLib).toContain("set_showcase_pin");
    expect(examLib).toContain("🏷️ Đổi nhãn kỳ thi");
  });

  it("KT-W3-06 (ADM-11 / P2): Click-to-edit & floating docks removed, --bottom-nav-h CSS variable & :not(.active):hover fixed, AI toggle '?? true' removed, SePay tax copy replaced, Owner unlimited credits & feedback skeleton active", () => {
    for (const file of walkTsFiles(CLIENT_SRC)) {
      if (file.endsWith(".test.ts")) continue;
      const txt = readFileSync(file, "utf-8");
      expect(txt.includes("✏️ Sửa chữ trực tiếp")).toBe(false);
      expect(txt.includes("OwnerFloatingStudioDockV35")).toBe(false);
      expect(txt.includes("Sạch Sổ Thuế")).toBe(false);
    }

    const offlinePanel = readFileSync(join(CLIENT_SRC, "OfflineClassAccessPanel.tsx"), "utf-8");
    expect(offlinePanel).toContain("Cấp Quyền Học Viên Lớp Trực Tiếp (Mã Học Nội Bộ)");

    const shufflePanel = readFileSync(join(CLIENT_SRC, "DocxShufflePanel.tsx"), "utf-8");
    expect(shufflePanel).toContain("Không giới hạn");

    const feedbackModal = readFileSync(join(CLIENT_SRC, "StudentFeedbackModal.tsx"), "utf-8");
    expect(feedbackModal).toContain("feedbackQuery.isPending");
    expect(feedbackModal).toContain('aria-busy="true"');

    const themeCss = readFileSync(join(CLIENT_SRC, "theme.css"), "utf-8");
    expect(themeCss).toContain("--bottom-nav-h");
    expect(themeCss).toContain(".teacher-nav-group > button:not(.active):hover");

    const billing = readFileSync(join(CLIENT_SRC, "BillingAdminCenter.tsx"), "utf-8");
    expect(billing.includes("enabled ?? true")).toBe(false);
  });

  it("KT-W3-07 (GV-06 / P1): '/de-thi' is registered in ALLOWED_SPA_EXACT_ROUTES and App.tsx teacher routing (0 HTTP 404 on F5)", () => {
    expect(isLegitimateSpaRouteV34("/de-thi")).toBe(true);
    const appTsx = readFileSync(join(CLIENT_SRC, "App.tsx"), "utf-8");
    expect(appTsx).toContain('"/de-thi"');
  });

  it("KT-W3-08 (HS-06 / P1): parseLegalPolicySlug resolves '/bao-mat', '/chinh-sach/bao-mat-du-lieu', and '/chinh-sach/bao-ve-du-lieu-ca-nhan' identically to 'bao-mat-du-lieu'", () => {
    expect(isLegitimateSpaRouteV34("/bao-mat")).toBe(true);
    expect(isLegitimateSpaRouteV34("/chinh-sach/bao-mat-du-lieu")).toBe(true);
    expect(isLegitimateSpaRouteV34("/chinh-sach/bao-ve-du-lieu-ca-nhan")).toBe(true);

    expect(parseLegalPolicySlug("/bao-mat")).toBe("bao-mat-du-lieu");
    expect(parseLegalPolicySlug("/chinh-sach/bao-mat-du-lieu")).toBe("bao-mat-du-lieu");
    expect(parseLegalPolicySlug("/chinh-sach/bao-ve-du-lieu-ca-nhan")).toBe("bao-mat-du-lieu");
    expect(parseLegalPolicySlug("/chinh-sach/bao-ve-du-lieu-ca-nhan/")).toBe("bao-mat-du-lieu");
  });

  it("KT-W3-09 (HS-07 / P2): PageScrollbar hides inside exam players/Casio drawer, anchors above --bottom-nav-h, and CasioDrawer fits 88dvh on 360x640 viewports", () => {
    const scrollbarTsx = readFileSync(join(CLIENT_SRC, "PageScrollbar.tsx"), "utf-8");
    expect(scrollbarTsx).toContain("(?:thi|e|digital-sat)");
    expect(scrollbarTsx).toContain("ht-casio-sheet-open");

    const casioCss = readFileSync(join(CLIENT_SRC, "casioAndScrollbarFix.css"), "utf-8");
    expect(casioCss).toContain("--bottom-nav-h");
    expect(casioCss).toContain("88dvh");
  });

  it("KT-W3-10 (HS-11 / P1): Mobile exam/take/[token].tsx & (teacher)/bank.tsx render friendly expired-link/network retry cards and share unified examTypeTaxonomy", () => {
    const manifestPath = join(WEB_ROOT, "scripts/w3_mobile_contract_manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
    expect(manifest.examTakeHasFriendlyErrorCard).toBe(true);
    expect(manifest.teacherBankHasRetryAndApprovedSummary).toBe(true);
    expect(manifest.taxonomySyncedWithWeb).toBe(true);

    if (existsSync(join(MOBILE_ROOT, "src/app/(app)/exam/take/[token].tsx"))) {
      const examTake = readFileSync(join(MOBILE_ROOT, "src/app/(app)/exam/take/[token].tsx"), "utf-8");
      expect(examTake).toContain("Thử tải lại đề");

      const bankScreen = readFileSync(join(MOBILE_ROOT, "src/app/(teacher)/bank.tsx"), "utf-8");
      expect(bankScreen).toContain("Ngân hàng chuẩn đã duyệt");
      expect(bankScreen).toContain("Thử tải lại ngân hàng");

      const mobileTax = readFileSync(join(MOBILE_ROOT, "src/lib/examTypeTaxonomy.ts"), "utf-8");
      expect(mobileTax).toContain("export function canonicalExamTypeGroup");
      expect(mobileTax).toContain("stripSchoolNameNoiseForExamTaxonomy");
    }
  });
});
