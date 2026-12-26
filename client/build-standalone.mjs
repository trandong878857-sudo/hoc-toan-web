// Build client cho bản standalone — sao chép SDK buildClient() nhưng chạy
// trực tiếp bằng Bun.build (không cần HATCH_SPACES_BUILD_DRIVER, không qua
// artifact builder). platformVersion = 28 (giống Space gốc) để hành vi lỗi
// của client giữ dạng cũ (READABLE_FAILURES = false).
// Không có pdfjs assets (app không dùng pdfjs).
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const ENTRY = "./client/index.html";
const OUTDIR = "./client/dist";

if (typeof Bun === "undefined" || typeof Bun.build !== "function") {
  throw new Error("build-standalone.mjs must run under Bun");
}

await rm(OUTDIR, { force: true, recursive: true });

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: OUTDIR,
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __HATCH_SPACE_PLATFORM_VERSION__: JSON.stringify(28),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  throw new Error("build-standalone failed; see logged diagnostics");
}

// Bun ghi asset import thành `./<name>-<hash>.<ext>` nhưng file nằm trong
// `assets/` — thêm tiền tố `/assets/` cho các URL asset trần (root-absolute,
// không dùng `./assets/` vì ở URL sâu như /thi/<token> nó sẽ resolve thành
// /thi/assets/... và SPA fallback trả index.html thay vì file thật).
const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  // Bun tự ghi `./assets/<name>` trong HTML cho cả entry JS/CSS (kind
  // "entry-point", không nằm trong danh sách asset) — đổi sang tuyệt đối.
  if (text.includes("./assets/")) {
    text = text.split("./assets/").join("/assets/");
    changed = true;
  }
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`/assets/${name}`);
      changed = true;
    }
  }
  if (changed) await Bun.write(output.path, text);
}

// KaTeX: đừng để CSS của nó vào bundle — pipeline CSS của Bun nhúng toàn
// bộ font base64 vào file CSS (1,6MB), lần đầu mở trang trên 4G tải rất
// chậm. Xuất CSS + fonts ra file riêng để trình duyệt tải riêng (chỉ tải
// định dạng nó dùng) và cache, rồi chèn <link> vào HTML đã build.
await cp("./node_modules/katex/dist/katex.min.css", `${OUTDIR}/katex/katex.min.css`);
await cp("./node_modules/katex/dist/fonts", `${OUTDIR}/katex/fonts`, { recursive: true });
const htmlPath = `${OUTDIR}/index.html`;
let html = await readFile(htmlPath, "utf8");
if (!html.includes("katex/katex.min.css")) {
  html = html.replace("</head>", `  <link rel="stylesheet" href="/katex/katex.min.css"></head>`);
  await writeFile(htmlPath, html);
}

// PWA: chèn các thẻ link/meta vào HTML đã build (không viết trong
// client/index.html vì Bun.build coi link file local là asset và cố
// bundle/hash — manifest, icon và sw.js cần URL ổn định ở gốc).
html = await readFile(htmlPath, "utf8");
if (!html.includes("manifest.webmanifest")) {
  html = html.replace(
    "</head>",
    `  <link rel="icon" href="/favicon.ico" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <meta name="theme-color" content="#0B6B4F" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Học Toán" />
</head>`,
  );
  await writeFile(htmlPath, html);
}

// PWA: copy nguyên vẹn file gốc trong client/public/ (manifest, service
// worker, icon) vào dist — giữ nguyên tên file, KHÔNG qua Bun.build (đặc
// biệt sw.js phải ở URL ổn định /sw.js, không hash, thì scope mới là /).
for (const name of await readdir("./client/public")) {
  await cp(`./client/public/${name}`, `${OUTDIR}/${name}`);
}

// Chèn danh sách precache + version vào dist/sw.js thay placeholder.
// Precache = app shell ("/", "/index.html") + JS/CSS của bản build này.
// Version = 8 ký tự hash của danh sách precache (tên asset đã chứa hash
// nội dung nên đổi code là đổi version, bản mới lan ra sau 1 lần tải lại).
const assetDir = `${OUTDIR}/assets`;
const builtAssets = await readdir(assetDir);
const precacheUrls = [
  ...builtAssets
    .filter((name) => /\.(js|css)$/.test(name))
    .sort()
    .map((name) => `/assets/${name}`),
];
const swPath = `${OUTDIR}/sw.js`;
let sw = await readFile(swPath, "utf8");
if (!sw.includes("__PRECACHE_URLS__") || !sw.includes("__SW_VERSION__")) {
  throw new Error("sw.js template is missing __PRECACHE_URLS__ / __SW_VERSION__ placeholders");
}
const swVersion = createHash("sha256")
  .update(sw)
  .update("\0")
  .update(JSON.stringify(precacheUrls))
  .digest("hex")
  .slice(0, 12);
sw = sw
  .replace('"__SW_VERSION__"', JSON.stringify(swVersion))
  .replace("__PRECACHE_URLS__", JSON.stringify(precacheUrls));
await writeFile(swPath, sw);

console.log(
  `build-standalone ok: ${result.outputs.length} outputs -> ${OUTDIR}`,
);
