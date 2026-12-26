import { describe, expect, test } from "bun:test";
import {
  buildStaticPlain404Response,
  isStaticAssetLikePath,
  resolveStaticContentType,
  respondTextWithHeadParity,
  staticCacheHeaders,
} from "./staticCacheHeaders";

describe("staticCacheHeaders (v10.5-W1 P0-03, P0-04, P0-07, P0-08)", () => {
  test("sw.js luôn no-cache, no-store, must-revalidate và bypass cache Cloudflare", () => {
    expect(staticCacheHeaders("sw.js")).toEqual({
      "cache-control": "no-cache, no-store, must-revalidate",
      "cloudflare-cdn-cache-control": "no-store",
    });
  });

  test("tệp .html tĩnh cũng luôn no-cache, no-store, must-revalidate và bypass cache Cloudflare", () => {
    expect(staticCacheHeaders("index.html")).toEqual({
      "cache-control": "no-cache, no-store, must-revalidate",
      "cloudflare-cdn-cache-control": "no-store",
    });
    expect(staticCacheHeaders("privacy.html")).toEqual({
      "cache-control": "no-cache, no-store, must-revalidate",
      "cloudflare-cdn-cache-control": "no-store",
    });
  });

  test("asset có hash vẫn immutable dài hạn", () => {
    expect(staticCacheHeaders("assets/index-abc123.js")).toEqual({
      "cache-control": "public, max-age=31536000, immutable",
    });
  });

  test("file static thường ở gốc vẫn no-cache", () => {
    expect(staticCacheHeaders("manifest.webmanifest")).toEqual({
      "cache-control": "no-cache",
    });
  });

  test("nhận diện chuẩn đường dẫn tệp tĩnh vs đường dẫn SPA hợp lệ", () => {
    expect(isStaticAssetLikePath("/assets/index-missing.js")).toBe(true);
    expect(isStaticAssetLikePath("/thi/assets/chunk-123.js")).toBe(true);
    expect(isStaticAssetLikePath("/s/casio/missing.js")).toBe(true);
    expect(isStaticAssetLikePath("/katex/fonts/KaTeX_Main-Regular.woff2")).toBe(true);
    expect(isStaticAssetLikePath("/casio-videos/demo.mp4")).toBe(true);
    expect(isStaticAssetLikePath("/bang-gia")).toBe(false);
    expect(isStaticAssetLikePath("/thi/de-toan-12-hk1")).toBe(false);
  });

  test("buildStaticPlain404Response & respondTextWithHeadParity khớp tuyệt đối GET và HEAD", async () => {
    const getRes = buildStaticPlain404Response(new Request("http://127.0.0.1/assets/missing.js"));
    const headRes = buildStaticPlain404Response(
      new Request("http://127.0.0.1/assets/missing.js", { method: "HEAD" }),
    );
    expect(getRes.status).toBe(404);
    expect(headRes.status).toBe(404);
    expect(getRes.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(headRes.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(getRes.headers.get("cache-control")).toBe("no-store");
    expect(headRes.headers.get("cache-control")).toBe("no-store");
    expect(getRes.headers.get("cloudflare-cdn-cache-control")).toBe("no-store");
    expect(getRes.headers.get("content-length")).toBe("9");
    expect(headRes.headers.get("content-length")).toBe("9");
    expect(await getRes.text()).toBe("Not Found");
    expect((await headRes.arrayBuffer()).byteLength).toBe(0);

    expect(resolveStaticContentType("assets/index-abc.css")).toBe("text/css; charset=utf-8");
    const htmlGet = respondTextWithHeadParity(
      new Request("http://127.0.0.1/"),
      "<html>Xin chào</html>",
      200,
      { "content-type": "text/html; charset=utf-8" },
    );
    const htmlHead = respondTextWithHeadParity(
      new Request("http://127.0.0.1/", { method: "HEAD" }),
      "<html>Xin chào</html>",
      200,
      { "content-type": "text/html; charset=utf-8" },
    );
    expect(htmlGet.headers.get("content-length")).toBe(String(Buffer.byteLength("<html>Xin chào</html>", "utf8")));
    expect(htmlHead.headers.get("content-length")).toBe(htmlGet.headers.get("content-length"));
    expect((await htmlHead.arrayBuffer()).byteLength).toBe(0);
  });
});
