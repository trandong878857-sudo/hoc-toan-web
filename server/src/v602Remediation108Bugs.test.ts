import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { evaluateSatWorkspace, extractMissingSliderParams } from "../../client/src/satBluebookCalcEngine";
import { parseMathTextSegments } from "../../client/src/MathText";
import { buildVietQrPayload } from "./vietqr";
import { extractTikzBlocksFromTex, validateSingleTikzBlock } from "./tikzValidator";
import { isLegitimateSpaRouteV34 } from "./sepayV34Extensions";
import { buildAndroidAssetLinks, buildAppleAppSiteAssociation } from "./shareFrameService";

const WEB_ROOT = join(import.meta.dir, "..", "..");
const MOB_ROOT = join(WEB_ROOT, "..", "hoc-toan-mobile");

describe("Học Gì Học Đi V6.0.2 (Web/Server/Python) & V6.0.1 (Mobile) — 108-Bug Remediation Suite", () => {
  test("1. Security, Auth, CSRF, SePay Webhook, PBKDF2 & Promo Scope Guards (#001-#024, #030)", () => {
    const serverTs = readFileSync(join(WEB_ROOT, "server/src/standalone/server.ts"), "utf8");
    const ctxTs = readFileSync(join(WEB_ROOT, "server/src/standalone/ctx.ts"), "utf8");
    const secW3 = readFileSync(join(WEB_ROOT, "server/src/standalone/securityW3.ts"), "utf8");
    const sepayExt = readFileSync(join(WEB_ROOT, "server/src/sepayV34Extensions.ts"), "utf8");
    const v53 = readFileSync(join(WEB_ROOT, "server/src/v53UnifiedGrowthAndCompliance.ts"), "utf8");
    const v54 = readFileSync(join(WEB_ROOT, "server/src/v54UnifiedClassroomAndMinistryOmr.ts"), "utf8");
    const promo = readFileSync(join(WEB_ROOT, "server/src/promoService.ts"), "utf8");
    const capCfg = readFileSync(join(WEB_ROOT, "capacitor.config.ts"), "utf8");

    expect(ctxTs).toContain("secure_delete=ON");
    expect(sepayExt).toContain("timingSafeEqual");
    expect(secW3).toContain("timingSafeEqual");
    expect(secW3).toContain("CLI_PAT_AUTH_RE");
    expect(secW3).toContain("authorizeLessonVideoAccessW3");
    expect(sepayExt).toContain("verifyHmacCandidate");
    expect(sepayExt).toContain("WEBHOOK_SECRET_NOT_CONFIGURED");
    expect(serverTs).toContain("consumeValidShuffleDownloadTicket");
    expect(serverTs).toContain("buildAndroidAssetLinks");
    expect(JSON.stringify(buildAppleAppSiteAssociation())).toContain("online.hocgihocdi.app");
    expect(Array.isArray(buildAndroidAssetLinks())).toBe(true);
    expect(v53).toContain('makeShortCode("PH", 6)');
    expect(serverTs).toContain('duoViewer.role === "guest"');
    expect(v54).toContain("teacherManageToken");
    expect(/applicableTiers|applicable_tiers/.test(promo)).toBe(true);
    expect(capCfg).not.toContain("cleartext: true");
    expect(isLegitimateSpaRouteV34("/thanh-toan")).toBe(true);
    expect(isLegitimateSpaRouteV34("/bang-gia")).toBe(true);
    expect(isLegitimateSpaRouteV34("/chinh-sach/khong-ton-tai")).toBe(false);
  });

  test("2. Python tron-de-api CORS, Auth & Storage Cleanup + TikZ/LaTeX Delimiters (#027-#029, #032-#038, #062-#063)", () => {
    const pyCfg = readFileSync(join(WEB_ROOT, "tron-de-api/app/config.py"), "utf8");
    const pyMain = readFileSync(join(WEB_ROOT, "tron-de-api/app/main.py"), "utf8");
    const pyApi = readFileSync(join(WEB_ROOT, "tron-de-api/app/api.py"), "utf8");
    const pyStore = readFileSync(join(WEB_ROOT, "tron-de-api/app/storage.py"), "utf8");
    expect(pyCfg).not.toContain('["*"]');
    expect(pyMain).toContain("allow_credentials=False");
    expect(pyApi).toContain("X-API-Key");
    expect(pyStore).toContain("shutil.rmtree");

    const sampleTex = "Hình vẽ: @@TIKZ@@\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}@@/TIKZ@@ xong.";
    const segs = parseMathTextSegments(sampleTex);
    expect(segs.some((s) => s.kind === "tikz")).toBe(true);
    expect(extractTikzBlocksFromTex([sampleTex]).length).toBe(1);

    const tikzOk = validateSingleTikzBlock("\\begin{tikzpicture}\\draw (0,0) -- (2,1);\\end{tikzpicture}", 0);
    expect(tikzOk.length).toBe(0);
    const tikzBad = validateSingleTikzBlock("\\begin{tikzpicture}\\input{/etc/passwd}\\end{tikzpicture}", 0);
    expect(tikzBad.length).toBeGreaterThan(0);
  });

  test("3. Web Client XSS Sanitization, EMVCo VietQR, SAT Graphing Engine & Form Buttons (#025-#026, #042, #045-#048, #068)", () => {
    const lessonPlayer = readFileSync(join(WEB_ROOT, "client/src/LessonStudyPlayer.tsx"), "utf8");
    const legalFooter = readFileSync(join(WEB_ROOT, "client/src/LegalFooter.tsx"), "utf8");
    const checkout = readFileSync(join(WEB_ROOT, "client/src/CheckoutSepayV34.tsx"), "utf8");
    expect(lessonPlayer).toContain("escHtmlV60");
    expect(legalFooter).toContain("sanitizeBctHtml");
    expect(checkout).toContain("buildVietQrPayload");

    const qr = buildVietQrPayload({ bin: "970422", accountNumber: "0123456789", amount: 79000, purpose: "HGHD123" });
    expect(qr.startsWith("000201")).toBe(true);
    expect(qr.includes("A000000727")).toBe(true);

    const wsV = evaluateSatWorkspace(
      [
        { id: "1", itemKind: "expression", raw: "v = 3", color: "#c74440", visible: true },
        { id: "2", itemKind: "expression", raw: "y = v*x + 2", color: "#2d70b3", visible: true },
      ],
      false,
    );
    expect(wsV.evaluated[1]?.kind).toBe("explicit_y");
    expect(Math.abs((wsV.evaluated[1]?.fnX?.(4) ?? 0) - 14)).toBeLessThan(1e-9);

    const wsSlider = evaluateSatWorkspace(
      [{ id: "1", itemKind: "expression", raw: "y = a*x + 1", color: "#c74440", visible: true }],
      false,
    );
    expect(extractMissingSliderParams([{ id: "1", itemKind: "expression", raw: "y = a*x + 1", color: "#c74440", visible: true }], wsSlider.env)).toEqual(["a"]);
    expect(Number.isNaN(wsSlider.evaluated[0]?.fnX?.(2) ?? NaN)).toBe(true);

    const wsDomain = evaluateSatWorkspace(
      [
        { id: "1", itemKind: "expression", raw: "y = x^2 {x > 0}", color: "#c74440", visible: true },
        { id: "2", itemKind: "expression", raw: "-2 < x < 5", color: "#2d70b3", visible: true },
      ],
      false,
    );
    expect(Number.isNaN(wsDomain.evaluated[0]?.fnX?.(-2) ?? NaN)).toBe(true);
    expect(wsDomain.evaluated[0]?.fnX?.(3)).toBe(9);
    expect((wsDomain.evaluated[1]?.fnXY?.(0, 0) ?? 1) < 0).toBe(true);
    expect((wsDomain.evaluated[1]?.fnXY?.(-3, 0) ?? -1) > 0).toBe(true);
    expect((wsDomain.evaluated[1]?.fnXY?.(6, 0) ?? -1) > 0).toBe(true);
  });

  test("4. Mobile V6.0.1 Native iOS/Android, Deep-Links, OTP, Timezone & Store-Safe Parity (#072-#108)", () => {
    if (existsSync(MOB_ROOT)) {
      const appJson = JSON.parse(readFileSync(join(MOB_ROOT, "app.json"), "utf8"));
      expect(["6.0.1", "6.0.2", "6.0.3", "6.0.4"]).toContain(appJson.expo.version);
      const prefixes = appJson.expo.android.intentFilters[0].data.map((d: any) => d.pathPrefix);
      expect(prefixes).toEqual(["/s", "/thi", "/cau-hoi", "/phieu", "/thach-dau", "/ghep-doi", "/hoc"]);

      const plist = readFileSync(join(MOB_ROOT, "ios/HocGiHocDJi/Info.plist"), "utf8");
      expect(plist).toContain("NSCameraUsageDescription");
      expect(plist).toContain("NSMicrophoneUsageDescription");

      const manifestXml = readFileSync(join(MOB_ROOT, "android/app/src/main/AndroidManifest.xml"), "utf8");
      expect(manifestXml).not.toContain("SYSTEM_ALERT_WINDOW");
      expect(manifestXml).toContain('android:autoVerify="true"');

      const otpTsx = readFileSync(join(MOB_ROOT, "src/components/OtpSixDigitsInput.tsx"), "utf8");
      expect(otpTsx).toContain("hiddenOverlayInput");

      const precTs = readFileSync(join(MOB_ROOT, "src/lib/precisionCatalog.ts"), "utf8");
      expect(precTs).toContain("Asia/Ho_Chi_Minh");

      const rootLayout = readFileSync(join(MOB_ROOT, "src/app/_layout.tsx"), "utf8");
      expect(rootLayout).toContain("handleDeepLink");
    }
  });
});
