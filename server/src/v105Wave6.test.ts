import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  formatDraftsForClipboard,
  isChunkLoadError,
} from "../../client/src/lazyWithChunkRecovery";

const ROOT = join(import.meta.dir, "..", "..");

describe("Wave 6 — Code-splitting, Brotli/Gzip, Chunk Recovery, WebP Mascots, SPA & N-1 (R41-050..061)", () => {
  test("W6-1: initial entry JS <= 1,200 KiB raw & <= 330 KiB Brotli, mathjax-full split dynamically", () => {
    const mathTextSrc = readFileSync(join(ROOT, "client/src/MathText.tsx"), "utf8");
    expect(mathTextSrc).not.toContain('from "mathjax-full');
    expect(mathTextSrc).toContain('import("./mathjaxFallback")');

    const distDir = join(ROOT, "client/dist");
    if (!existsSync(join(distDir, "index.html"))) {
      // Nếu test chạy trong repo chưa build dist thì kiểm tra cấu hình build-standalone.mjs
      const buildSrc = readFileSync(join(ROOT, "client/build-standalone.mjs"), "utf8");
      expect(buildSrc).toContain("splitting: true");
      return;
    }

    const indexHtml = readFileSync(join(distDir, "index.html"), "utf8");
    const entryJsPaths = [...indexHtml.matchAll(/src=["'](\/assets\/[^"']+\.js)["']/g)].map((m) => m[1]!);
    expect(entryJsPaths.length).toBeGreaterThanOrEqual(1);

    let totalRaw = 0;
    let totalBr = 0;
    for (const p of entryJsPaths) {
      const full = join(distDir, p.replace(/^\//, ""));
      expect(existsSync(full)).toBe(true);
      totalRaw += statSync(full).size;
      const brPath = `${full}.br`;
      expect(existsSync(brPath)).toBe(true);
      expect(existsSync(`${full}.gz`)).toBe(true);
      totalBr += statSync(brPath).size;
    }

    // Ngân sách W6-1: <= 1.200 KiB raw và <= 330 KiB Brotli
    expect(totalRaw).toBeLessThanOrEqual(1200 * 1024);
    expect(totalBr).toBeLessThanOrEqual(330 * 1024);

    // Kiểm tra có tách nhiều chunk .js (không còn 1 cục 4,5 MB)
    const allJs = readdirSync(join(distDir, "assets")).filter((f) => f.endsWith(".js"));
    expect(allJs.length).toBeGreaterThanOrEqual(5);
  });

  test("W6-2: lazyWithChunkRecovery classifies ONLY chunk/network errors and formats drafts safely", () => {
    expect(isChunkLoadError(new Error("Failed to fetch dynamically imported module: https://hocgihocdi.online/assets/chunk-abc.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(Object.assign(new Error("chunk failed"), { name: "ChunkLoadError" }))).toBe(true);
    expect(isChunkLoadError(new Error("GET /assets/chunk-123.js 404"))).toBe(true);

    // Tuyệt đối không nuốt lỗi runtime của React component
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isChunkLoadError(new ReferenceError("foo is not defined"))).toBe(false);

    const formatted = formatDraftsForClipboard({
      path: "/ngan-hang",
      savedAt: 1000,
      expiresAt: 301000,
      entries: [
        {
          selector: "#q-prompt",
          tag: "TEXTAREA",
          name: "prompt",
          id: "q-prompt",
          ariaLabel: "Đề bài",
          placeholder: "",
          value: "Cho hàm số y = x^3 - 3x",
        },
      ],
    });
    expect(formatted).toContain("[Đề bài]");
    expect(formatted).toContain("y = x^3 - 3x");

    const recoverySrc = readFileSync(join(ROOT, "client/src/lazyWithChunkRecovery.ts"), "utf8");
    expect(recoverySrc).toContain('inputType === "password"');
    expect(recoverySrc).toContain("5 * 60 * 1000");
    expect(recoverySrc).toContain("10 * 1000");
  });

  test("W6-3: handleStatic supports Accept-Encoding br/gzip, Vary & distinct -br/-gz/-raw ETag; skips images/mp4", () => {
    const serverSrc = readFileSync(join(ROOT, "server/src/standalone/server.ts"), "utf8");
    expect(serverSrc).toContain('vary: "Accept-Encoding"');
    expect(serverSrc).toContain('headers["content-encoding"] = chosenEncoding');
    expect(serverSrc).toContain('const etag = `W/"${baseEtagCore}-${etagSuffix}"`');
    expect(serverSrc).toContain("skipPrecompressed");

    const distAssets = join(ROOT, "client/dist/assets");
    if (existsSync(distAssets)) {
      const files = readdirSync(distAssets);
      // Không được có .webp.br hay .png.br hay .mp4.br
      expect(files.some((f) => /\.(?:webp|png|jpg|jpeg|gif|mp4)\.(?:br|gz)$/i.test(f))).toBe(false);
    }
  });

  test("W6-4: 3 Trang Nguyen animated WebP mascots total < 250 KiB and App.tsx uses WebP + lazy + dimensions", () => {
    const avatarDir = join(ROOT, "client/src/avatars");
    const names = ["trang-nguyen-chao.webp", "trang-nguyen-cho.webp", "trang-nguyen-lam-viec.webp"];
    let totalBytes = 0;
    for (const n of names) {
      const full = join(avatarDir, n);
      expect(existsSync(full)).toBe(true);
      const sz = statSync(full).size;
      expect(sz).toBeGreaterThan(5_000); // phải có ảnh thật (không blank)
      totalBytes += sz;
    }
    expect(totalBytes).toBeLessThan(250 * 1024);

    const appSrc = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    expect(appSrc).toContain("trang-nguyen-chao.webp");
    expect(appSrc).toContain("trang-nguyen-cho.webp");
    expect(appSrc).toContain("trang-nguyen-lam-viec.webp");
    expect(appSrc).toContain('loading="lazy"');
  });

  test("W6-5 & W6-6: Storefront SPA history.pushState navigation & 24h N-1 chunk manifest retention", () => {
    const appSrc = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const footerSrc = readFileSync(join(ROOT, "client/src/LegalFooter.tsx"), "utf8");
    const buildSrc = readFileSync(join(ROOT, "client/build-standalone.mjs"), "utf8");

    expect(appSrc).toContain("function handleSpaAnchorClick");
    expect(appSrc).toContain("e.metaKey || e.ctrlKey || e.shiftKey || e.altKey");
    expect(footerSrc).toContain("window.history.pushState");
    expect(buildSrc).toContain("manifest_n_minus_1.json");
    expect(buildSrc).toContain("--purge-tainted-chunks");
    expect(buildSrc).toContain("24 * 60 * 60 * 1000");

    const manifestPath = join(ROOT, "client/dist/manifest_n_minus_1.json");
    if (existsSync(manifestPath)) {
      const parsed = JSON.parse(readFileSync(manifestPath, "utf8")) as { retentionHours?: number; chunks?: unknown[] };
      expect(parsed.retentionHours).toBe(24);
      expect(Array.isArray(parsed.chunks)).toBe(true);
    }
  });
});
