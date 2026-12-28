import { describe, expect, test } from "bun:test";
import {
  CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID,
  enhanceCasioProxyHtmlResponse,
  injectCasioFitAndScrollbarHtml,
} from "./casioViewportResponseEnhancer";

describe("Casio keypad full-fit & always-visible scrollbar enhancer", () => {
  test("injects native-width fit scale & scroll scrollbar rules idempotently", () => {
    const sample580 = `<!doctype html><html class="ht-mode-fit"><body><div class="calculator"></div></body></html>`;
    const once = injectCasioFitAndScrollbarHtml(sample580);
    expect(once).toContain(CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID);
    expect(once).toContain("width: 375px !important;");
    expect(once).toContain("width: 506px !important;");
    expect(once).toContain("transform-origin: top center !important;");
    expect(once).toContain("DUP_CLICK_MS = 45");
    expect(once).toContain("GAP_RADIUS_PX = 5");
    expect(once).not.toContain("calc((100vh - 12px) * 506 / 1059)");
    expect(once).toContain("html.ht-mode-scroll::-webkit-scrollbar");

    const twice = injectCasioFitAndScrollbarHtml(once);
    expect(twice).toBe(once);
  });

  test("enhances text/html Response while leaving non-HTML assets untouched", async () => {
    const htmlRes = new Response("<html><body><section class='device'></section></body></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const patched = await enhanceCasioProxyHtmlResponse(htmlRes);
    const body = await patched.text();
    expect(body).toContain(CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID);
    expect(patched.headers.get("cache-control")).toBe("no-cache");

    const jsRes = new Response("console.log('ok');", {
      status: 200,
      headers: { "content-type": "application/javascript" },
    });
    const sameJs = await enhanceCasioProxyHtmlResponse(jsRes);
    expect(await sameJs.text()).toBe("console.log('ok');");
  });
});
