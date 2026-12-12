// Kiểm PWA giai đoạn 1 — đọc file thật từ disk (client/public/,
// client/index.html) và logic hiện/ẩn của thẻ gợi ý cài app.
import { describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getPwaHintState } from "./PwaInstallHint";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");
const INDEX_HTML = join(import.meta.dir, "..", "index.html");

// Kích thước PNG: đọc trực tiếp từ header IHDR (rộng ở byte 16–19,
// cao ở byte 20–23, big-endian) — không cần thư viện ảnh.
function pngSize(bytes: Buffer): { width: number; height: number } {
  const signature = bytes.subarray(0, 8);
  expect(Array.from(signature)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("manifest.webmanifest", () => {
  it("parse được và đúng các field bắt buộc", async () => {
    const raw = await readFile(join(PUBLIC_DIR, "manifest.webmanifest"), "utf8");
    const manifest = JSON.parse(raw);
    expect(manifest.name).toBe("Học Toán Online");
    expect(manifest.short_name).toBe("Học Toán");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.theme_color).toBe("#0B6B4F");
    expect(manifest.background_color).toBe("#F4F5F3");
    expect(manifest.lang).toBe("vi");
  });

  it("đủ icon 192 + 512 (any) và 512 maskable", async () => {
    const raw = await readFile(join(PUBLIC_DIR, "manifest.webmanifest"), "utf8");
    const icons = JSON.parse(raw).icons as { src: string; sizes: string; purpose?: string }[];
    const has = (sizes: string, purpose: string) =>
      icons.some((icon) => icon.sizes === sizes && (icon.purpose ?? "any") === purpose);
    expect(has("192x192", "any")).toBe(true);
    expect(has("512x512", "any")).toBe(true);
    expect(has("512x512", "maskable")).toBe(true);
    for (const icon of icons) {
      const bytes = await readFile(join(PUBLIC_DIR, icon.src.replace(/^\//, "")));
      expect(bytes.length).toBeGreaterThan(0);
    }
  });
});

describe("icon PNG + favicon", () => {
  it("icon đúng kích thước 192 / 512 / 512 maskable / 180", async () => {
    expect(pngSize(await readFile(join(PUBLIC_DIR, "icon-192.png")))).toEqual({ width: 192, height: 192 });
    expect(pngSize(await readFile(join(PUBLIC_DIR, "icon-512.png")))).toEqual({ width: 512, height: 512 });
    expect(pngSize(await readFile(join(PUBLIC_DIR, "icon-512-maskable.png")))).toEqual({ width: 512, height: 512 });
    expect(pngSize(await readFile(join(PUBLIC_DIR, "apple-touch-icon.png")))).toEqual({ width: 180, height: 180 });
  });

  it("favicon.ico là file ICO hợp lệ (header 00 00 01 00)", async () => {
    const bytes = await readFile(join(PUBLIC_DIR, "favicon.ico"));
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0x00, 0x00, 0x01, 0x00]);
    expect(bytes.readUInt16LE(4)).toBeGreaterThanOrEqual(1);
  });
});

describe("index.html (PWA)", () => {
  it("lang vi; các thẻ link/meta PWA do build script chèn vào HTML đã build", async () => {
    const html = await readFile(INDEX_HTML, "utf8");
    expect(html).toContain('<html lang="vi">');
    expect(html).not.toContain('href="data:,"');
    // Bun.build coi link file local là asset nên các thẻ này được chèn
    // bởi build-standalone.mjs (xem comment trong client/index.html).
    const buildScript = await readFile(join(import.meta.dir, "..", "build-standalone.mjs"), "utf8");
    expect(buildScript).toContain('<link rel="manifest" href="/manifest.webmanifest"');
    expect(buildScript).toContain('<meta name="theme-color" content="#0B6B4F"');
    expect(buildScript).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(buildScript).toContain('<link rel="icon" href="/favicon.ico"');
  });
});

describe("sw.js (template)", () => {
  it("có placeholder để build script chèn precache + version", async () => {
    const sw = await readFile(join(PUBLIC_DIR, "sw.js"), "utf8");
    expect(sw).toContain("__PRECACHE_URLS__");
    expect(sw).toContain("__SW_VERSION__");
  });

  it("không cache API và media (network-only)", async () => {
    const sw = await readFile(join(PUBLIC_DIR, "sw.js"), "utf8");
    expect(sw).toContain("/actions");
    expect(sw).toContain("/media/");
    expect(sw).toContain("cache.addAll");
  });
});

describe("getPwaHintState", () => {
  const base = { isStandalone: false, dismissed: false, isIOS: false, hasInstallPrompt: false };
  it("đã cài (standalone) → ẩn", () => {
    expect(getPwaHintState({ ...base, isStandalone: true })).toBe("hidden");
  });
  it("đã bấm đóng trước đó → ẩn", () => {
    expect(getPwaHintState({ ...base, dismissed: true })).toBe("hidden");
  });
  it("iOS chưa cài → hiện bản hướng dẫn tay", () => {
    expect(getPwaHintState({ ...base, isIOS: true })).toBe("ios");
  });
  it("Android/Chrome có beforeinstallprompt → hiện nút cài", () => {
    expect(getPwaHintState({ ...base, hasInstallPrompt: true })).toBe("install");
  });
  it("trình duyệt khác, chưa cài, không có prompt → hiện bản chung", () => {
    expect(getPwaHintState(base)).toBe("generic");
  });
  it("đã cài thì prompt cũng không hiện", () => {
    expect(getPwaHintState({ ...base, isStandalone: true, hasInstallPrompt: true })).toBe("hidden");
  });
});
