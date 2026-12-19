import { describe, expect, test } from "bun:test";
import {
  handleCasioProxyRequest,
  isNoOpCasioScriptPath,
  normalizeCasioRelPath,
  rewriteCasioIndexHtml,
} from "./casioProxy";
import { isCasioEmulatorVisible } from "./complianceService";

describe("casioProxy", () => {
  test("chuyển hướng 301 khi thiếu dấu gạch chéo cuối", async () => {
    const req580 = new Request("https://hocgihocdi.online/casio-proxy/580");
    const res580 = await handleCasioProxyRequest(req580, new URL(req580.url), process.cwd());
    expect(res580.status).toBe(301);
    expect(res580.headers.get("location")).toBe("/casio-proxy/580/");

    const req880 = new Request("https://hocgihocdi.online/casio-proxy/880?v=1");
    const res880 = await handleCasioProxyRequest(req880, new URL(req880.url), process.cwd());
    expect(res880.status).toBe(301);
    expect(res880.headers.get("location")).toBe("/casio-proxy/880/?v=1");
  });

  test("trả HTTP 200 no-op cho sw.js và .netlify/scripts/*", async () => {
    expect(isNoOpCasioScriptPath("sw.js")).toBe(true);
    expect(isNoOpCasioScriptPath(".netlify/scripts/rum.js")).toBe(true);

    const req = new Request("https://hocgihocdi.online/casio-proxy/580/sw.js");
    const res = await handleCasioProxyRequest(req, new URL(req.url), process.cwd());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/javascript");
    expect(res.headers.get("x-frame-options")).toBeNull();
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
  });

  test("chống path traversal", () => {
    expect(normalizeCasioRelPath("../secret")).toBeNull();
    expect(normalizeCasioRelPath("assets/device-face.svg")).toBe("assets/device-face.svg");
    expect(normalizeCasioRelPath("")).toBe("index.html");
  });

  test("viết lại index.html: xóa telemetry Netlify, chèn <base>, mở khóa bitex-export-origins", () => {
    const sample = `<!doctype html><html><head>
      <meta charset="utf-8" />
      <meta name="bitex-export-origins" content="" />
      <script src="/.netlify/scripts/telemetry.js"></script>
    </head><body></body></html>`;
    const out = rewriteCasioIndexHtml(sample, "880", "https://staging.hocgihocdi.online");
    expect(out).not.toContain(".netlify/scripts/");
    expect(out).toContain('<base href="/casio-proxy/880/" />');
    expect(out).toContain("https://hocgihocdi.online");
    expect(out).toContain("https://staging.hocgihocdi.online");
    expect(out).toContain("http://localhost:5173");
    expect(out).toContain("http://localhost:3000");
    // bitex-export-origins phải ngăn cách bằng dấu cách, tuyệt đối không dùng dấu phẩy
    const metaMatch = out.match(/<meta name="bitex-export-origins" content="([^"]+)"/);
    expect(metaMatch?.[1]).toBeDefined();
    expect(metaMatch?.[1]).not.toContain(",");
    expect(out).toContain(".app-toolbar, #install-shortcut, #app-menu-button, #utility-dialog");
    expect(out).toContain("overflow-y: auto !important");
    expect(out).toContain("overscroll-behavior: contain !important");
    expect(out).toContain("--device-width: calc(340px * var(--hg-zoom, 1)) !important");
    expect(out).toContain("ht-mini-lcd");
    expect(out).toContain("MutationObserver");
    expect(out).toContain("window.scrollBy");
    expect(out).toContain("setViewMode");
  });

  test("quy tắc hiển thị Casio theo chế độ duyệt Bộ Công Thương", () => {
    expect(
      isCasioEmulatorVisible({ commerceMode: "live", enableCasioEmulator: true, forceCasioInReview: false }),
    ).toBe(true);
    expect(
      isCasioEmulatorVisible({ commerceMode: "hidden", enableCasioEmulator: true, forceCasioInReview: false }),
    ).toBe(true);
    expect(
      isCasioEmulatorVisible({ commerceMode: "review", enableCasioEmulator: true, forceCasioInReview: false }),
    ).toBe(false);
    expect(
      isCasioEmulatorVisible({ commerceMode: "review", enableCasioEmulator: true, forceCasioInReview: true }),
    ).toBe(true);
    expect(
      isCasioEmulatorVisible({ commerceMode: "live", enableCasioEmulator: false, forceCasioInReview: true }),
    ).toBe(false);
  });
});
