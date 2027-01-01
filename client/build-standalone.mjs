import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"; import { createHash } from "node:crypto";
import { basename, extname, join } from "node:path"; import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import tailwindPlugin from "bun-plugin-tailwind"; const ENTRY = "./client/index.html"; const OUTDIR = "./client/dist";
const MANIFEST_N_MINUS_1 = `${OUTDIR}/manifest_n_minus_1.json`; const N_MINUS_1_TTL_MS = 24 * 60 * 60 * 1000;
const PURGE_TAINTED = process.argv.includes("--purge-tainted-chunks"); const COMPRESSIBLE_EXTS = new Set([".js", ".mjs", ".css", ".svg", ".json",
  ".webmanifest", ".ttf", ".otf", ".woff", ".woff2", ".xml", ".txt",]); const NEVER_COMPRESS_EXTS = new Set([".mp4", ".webm", ".png", ".jpg", ".jpeg", ".webp",
  ".gif", ".ico", ".br", ".gz",]); if (typeof Bun === "undefined" || typeof Bun.build !== "function") {
  throw new Error("build-standalone.mjs must run under Bun"); }
const nowMs = Date.now(); const buildId = createHash("sha256") .update(`${nowMs}:${process.pid}:${Math.random()}`) .digest("hex") .slice(0, 12);
const retainedFiles = new Map(); if (!PURGE_TAINTED) { let prevManifestChunks = new Map(); try { const rawManifest = await readFile(MANIFEST_N_MINUS_1, "utf8");
    const parsed = JSON.parse(rawManifest); if (Array.isArray(parsed?.chunks)) { for (const item of parsed.chunks) {
        if (typeof item?.file === "string" && typeof item?.expiresAt === "number" && item.expiresAt > nowMs) {
          prevManifestChunks.set(item.file, item.expiresAt); } } } } catch { }
  try { const prevAssets = await readdir(`${OUTDIR}/assets`); for (const file of prevAssets) { if (!/\.(?:js|css|br|gz)$/i.test(file)) continue;
      const baseWithoutComp = file.replace(/\.(?:br|gz)$/i, ""); if (!/-[A-Za-z0-9_-]{6,}\.(?:js|css)$/i.test(baseWithoutComp)) continue;
      const existingExpiry = prevManifestChunks.get(file) ?? prevManifestChunks.get(baseWithoutComp);
      const expiresAt = existingExpiry ?? nowMs + N_MINUS_1_TTL_MS; if (expiresAt <= nowMs) continue; try {
        const bytes = await readFile(`${OUTDIR}/assets/${file}`); retainedFiles.set(file, { bytes, expiresAt }); } catch {} } } catch { } }
await rm(OUTDIR, { force: true, recursive: true }); const result = await Bun.build({ entrypoints: [ENTRY], outdir: OUTDIR, format: "esm", splitting: true,
  minify: true, define: { "process.env.NODE_ENV": JSON.stringify("production"), __HATCH_SPACE_PLATFORM_VERSION__: JSON.stringify(28),
    __APP_BUILD_ID__: JSON.stringify(buildId), }, naming: { asset: "assets/[name]-[hash].[ext]", chunk: "assets/chunk-[name]-[hash].[ext]",
    entry: "[name].[ext]", }, plugins: [tailwindPlugin], }); if (!result.success) { for (const log of result.logs) { console.error(log); }
  throw new Error("build-standalone failed; see logged diagnostics"); }
const emittedAssetBasenames = result.outputs .filter((output) => output.kind === "asset" || output.kind === "chunk") .map((output) => basename(output.path));
const STATIC_MEDIA_ASSET_RE = /\.(?:webp|png|jpe?g|gif|svg|ico|avif|woff2?|ttf|otf)$/i; const emittedStaticAssetBasenames = result.outputs
  .filter((output) => output.kind === "asset" && STATIC_MEDIA_ASSET_RE.test(output.path)) .map((output) => basename(output.path)); let realJsEntryName = "";
const jsEntryOutputs = result.outputs.filter((output) => output.kind === "entry-point" && output.path.endsWith(".js"),); for (const output of jsEntryOutputs) {
  const txt = await output.text(); if (txt.includes("createRoot") || txt.includes("data-generated-space-root")) { realJsEntryName = basename(output.path);
    break; } }
if (!realJsEntryName && jsEntryOutputs.length === 1) { realJsEntryName = basename(jsEntryOutputs[0].path); }
if (!realJsEntryName) { for (const output of result.outputs) { if (!output.path.endsWith(".js")) continue; const txt = await output.text();
    if (txt.includes("createRoot") && txt.includes("data-generated-space-root")) { realJsEntryName = basename(output.path); break; } } }
if (!realJsEntryName) { throw new Error("build-standalone: could not locate real JS entry-point containing createRoot"); }
for (const output of result.outputs) { if (!/\.(js|css|html)$/.test(output.path)) continue; let text = await output.text(); let changed = false;
  if (text.includes("./assets/")) { text = text.split("./assets/").join("/assets/"); changed = true; }
  if (output.path.endsWith(".html") || output.path.endsWith(".css")) { for (const name of emittedAssetBasenames) { const bare = `./${name}`;
      if (text.includes(bare)) { text = text.split(bare).join(`/assets/${name}`); changed = true; } } } else if (output.path.endsWith(".js")) {
    for (const name of emittedStaticAssetBasenames) { for (const quote of ['"', "'"]) { const quoted = `${quote}./${name}${quote}`; if (text.includes(quoted)) {
          text = text.split(quoted).join(`${quote}/assets/${name}${quote}`); changed = true; } } } }
  if (output.path.endsWith(".html")) { const fixedHtml = text.replace(/<script\s+type="module"\s+crossorigin\s+src="\/assets\/[^"]+\.js"><\/script>/,
      `<script type="module" crossorigin src="/assets/${realJsEntryName}"></script>`,); if (fixedHtml !== text) { text = fixedHtml; changed = true; } }
  if (text.includes("/assets/assets/")) { text = text.replace(/\/assets(?:\/assets)+\//g, "/assets/");
    changed = true; }
  if (changed) await Bun.write(output.path, text); }
await cp("./node_modules/katex/dist/katex.min.css", `${OUTDIR}/katex/katex.min.css`);
await cp("./node_modules/katex/dist/fonts", `${OUTDIR}/katex/fonts`, { recursive: true }); const htmlPath = `${OUTDIR}/index.html`;
let html = await readFile(htmlPath, "utf8"); if (!html.includes(`/assets/${realJsEntryName}`)) {
  throw new Error(`build-standalone: index.html does not reference real entry JS /assets/${realJsEntryName}`); }
if (!html.includes("katex/katex.min.css")) { html = html.replace("</head>", `  <link rel="stylesheet" href="/katex/katex.min.css"></head>`);
  await writeFile(htmlPath, html); }
html = await readFile(htmlPath, "utf8"); if (!html.includes("manifest.webmanifest")) { html = html.replace("</head>", `  <link rel="icon" href="/favicon.ico" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <meta name="theme-color" content="#0B6B4F" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Học Toán" />
</head>`,); await writeFile(htmlPath, html); }
for (const name of await readdir("./client/public")) { await cp(`./client/public/${name}`, `${OUTDIR}/${name}`); }
const assetDir = `${OUTDIR}/assets`; await mkdir(assetDir, { recursive: true }); const currentAssets = new Set(await readdir(assetDir));
if (html.includes("/assets/assets/")) { throw new Error("build-standalone: detected broken /assets/assets/ path in dist/index.html"); }
for (const file of currentAssets) { if (!/\.(?:js|css)$/i.test(file)) continue; const body = await readFile(`${assetDir}/${file}`, "utf8");
  if (body.includes("/assets/assets/")) { throw new Error(`build-standalone: detected broken /assets/assets/ path in dist/assets/${file}`); } }
const entryScriptsInHtml = [...html.matchAll(/["'](\/assets\/[^"']+\.(?:js|css))["']/g)].map((m) => m[1]);
const precacheUrls = [...new Set(entryScriptsInHtml)].sort(); const swPath = `${OUTDIR}/sw.js`; let sw = await readFile(swPath, "utf8");
if (!sw.includes("__PRECACHE_URLS__") || !sw.includes("__SW_VERSION__")) {
  throw new Error("sw.js template is missing __PRECACHE_URLS__ / __SW_VERSION__ placeholders"); }
const swVersion = createHash("sha256") .update(sw) .update("\0") .update(JSON.stringify(precacheUrls)) .update("\0") .update(buildId) .digest("hex")
  .slice(0, 12); sw = sw .replace('"__SW_VERSION__"', JSON.stringify(swVersion)) .replace("__PRECACHE_URLS__", JSON.stringify(precacheUrls));
await writeFile(swPath, sw); const manifestChunks = []; if (!PURGE_TAINTED) { for (const [file, info] of retainedFiles.entries()) {
    if (currentAssets.has(file)) continue; await writeFile(`${assetDir}/${file}`, info.bytes); if (!file.endsWith(".br") && !file.endsWith(".gz")) {
      manifestChunks.push({ file, expiresAt: info.expiresAt }); } } }
await writeFile(MANIFEST_N_MINUS_1, JSON.stringify({ buildId, generatedAt: nowMs, retentionHours: 24, purged: PURGE_TAINTED,
      chunks: manifestChunks.sort((a, b) => a.file.localeCompare(b.file)), }, null, 2,),); let compressedCount = 0; async function precompressDir(dirPath) {
  const entries = await readdir(dirPath, { withFileTypes: true }); for (const ent of entries) { const fullPath = join(dirPath, ent.name);
    if (ent.isDirectory()) { await precompressDir(fullPath); continue; }
    if (!ent.isFile()) continue; const ext = extname(ent.name).toLowerCase(); if (NEVER_COMPRESS_EXTS.has(ext) || !COMPRESSIBLE_EXTS.has(ext)) continue;
    const raw = await readFile(fullPath); if (raw.length < 256) continue; const brBytes = brotliCompressSync(raw, { params: {
        [zlibConstants.BROTLI_PARAM_QUALITY]: 6, }, }); if (brBytes.length < raw.length) { await writeFile(`${fullPath}.br`, brBytes); }
    const gzBytes = gzipSync(raw, { level: 9 }); if (gzBytes.length < raw.length) { await writeFile(`${fullPath}.gz`, gzBytes); }
    compressedCount += 1; } }
await precompressDir(OUTDIR); const visitedJs = new Set(); const jsQueue = [realJsEntryName]; while (jsQueue.length > 0) { const fname = jsQueue.shift();
  if (!fname || visitedJs.has(fname)) continue; const fpath = `${assetDir}/${fname}`; try { const body = await readFile(fpath, "utf8"); visitedJs.add(fname);
    const re = /(?:\bfrom|\bimport)\s*["'](?:\.\/|\/assets\/)([^"']+\.js)["']/g; let m; while ((m = re.exec(body))) {
      if (m[1] && !visitedJs.has(m[1])) jsQueue.push(m[1]); } } catch {} }
let initialJsRaw = 0; let initialJsBr = 0; for (const fname of visitedJs) { const diskPath = `${assetDir}/${fname}`; try {
    initialJsRaw += (await stat(diskPath)).size; } catch {}
  try { initialJsBr += (await stat(`${diskPath}.br`)).size; } catch { try { initialJsBr += (await stat(diskPath)).size; } catch {} } }
console.log(
  `build-standalone ok: ${result.outputs.length} outputs, ${compressedCount} precompressed (.br/.gz), ${manifestChunks.length} N-1 retained, entry=${realJsEntryName}, entryGraphJS(${visitedJs.size} files)=${(initialJsRaw / 1024).toFixed(1)} KiB raw / ${(initialJsBr / 1024).toFixed(1)} KiB br -> ${OUTDIR}`,
);
