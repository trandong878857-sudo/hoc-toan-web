import { describe, expect, test } from "bun:test";
import { staticCacheHeaders } from "./staticCacheHeaders";

describe("staticCacheHeaders", () => {
  test("sw.js luôn no-cache và bypass cache Cloudflare", () => {
    expect(staticCacheHeaders("sw.js")).toEqual({
      "cache-control": "no-cache",
      "cloudflare-cdn-cache-control": "no-store",
    });
  });

  test("asset có hash vẫn immutable dài hạn", () => {
    expect(staticCacheHeaders("assets/index-abc123.js")).toEqual({
      "cache-control": "public, max-age=31536000, immutable",
    });
  });

  test("file static thường vẫn no-cache", () => {
    expect(staticCacheHeaders("manifest.webmanifest")).toEqual({
      "cache-control": "no-cache",
    });
  });
});
