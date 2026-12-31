// Biên dịch khối TikZ (\begin{tikzpicture}...\end{tikzpicture}) và SVG dự phòng sang PNG 300 DPI
// kèm bộ cắt viền trắng chuẩn pixel thuần TypeScript (node:zlib), đảm bảo 100% hình vẽ
// bảng biến thiên tkz-tab, đồ thị hàm số, hình không gian 3D hiển thị sắc nét trong Word.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import type { ProvidedTikzImage } from "./docx";
import { tikzTokenFor } from "./docx";
import { parseTexSegments } from "./texprint";
import { buildTikzFigureTex, isSafeTikzCode, TIKZ_RENDER_VERSION } from "./tikzImage";

const TIKZ_CACHE_DIR = join(tmpdir(), "hoc-toan-tikz-cache");
const MAX_CONCURRENT_TIKZ = 2;

export function readPngDimensions(pngBytes: Uint8Array): { widthPx: number; heightPx: number } {
  if (
    pngBytes.byteLength >= 24 &&
    pngBytes[0] === 0x89 &&
    pngBytes[1] === 0x50 &&
    pngBytes[2] === 0x4e &&
    pngBytes[3] === 0x47
  ) {
    const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
    const widthPx = view.getUint32(16, false);
    const heightPx = view.getUint32(20, false);
    if (widthPx > 0 && heightPx > 0) return { widthPx, heightPx };
  }
  return { widthPx: 0, heightPx: 0 };
}

// ── Bảng CRC32 chuẩn PNG & bộ cắt viền trắng thuần TypeScript ──────────────
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32Bytes(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function makePngChunk(typeAscii: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = typeAscii.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32Bytes(out.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc, false);
  return out;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Cắt tự động khoảng giấy trắng bao quanh ảnh PNG 8-bit RGB/RGBA/Grayscale do pdftoppm
 * sinh ra khi dùng article.cls fallback, giữ viền đệm `padPx` sạch sẽ như standalone.cls.
 */
export function autoCropWhiteBorderPng(pngBytes: Uint8Array, padPx = 16): Uint8Array {
  try {
    if (pngBytes.byteLength < 44 || pngBytes[0] !== 0x89 || pngBytes[1] !== 0x50) return pngBytes;
    const dv = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
    let pos = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idatChunks: Uint8Array[] = [];

    while (pos + 12 <= pngBytes.byteLength) {
      const len = dv.getUint32(pos, false);
      const type = String.fromCharCode(
        pngBytes[pos + 4]!,
        pngBytes[pos + 5]!,
        pngBytes[pos + 6]!,
        pngBytes[pos + 7]!,
      );
      if (pos + 12 + len > pngBytes.byteLength) break;
      const chunkData = pngBytes.subarray(pos + 8, pos + 8 + len);
      if (type === "IHDR" && len >= 13) {
        const cdv = new DataView(chunkData.buffer, chunkData.byteOffset, chunkData.byteLength);
        width = cdv.getUint32(0, false);
        height = cdv.getUint32(4, false);
        bitDepth = chunkData[8]!;
        colorType = chunkData[9]!;
        interlace = chunkData[12]!;
      } else if (type === "IDAT") {
        idatChunks.push(chunkData);
      } else if (type === "IEND") {
        break;
      }
      pos += 12 + len;
    }

    const bpp = colorType === 2 ? 3 : colorType === 6 ? 4 : colorType === 0 ? 1 : colorType === 4 ? 2 : 0;
    if (!width || !height || bitDepth !== 8 || interlace !== 0 || bpp === 0 || !idatChunks.length) {
      return pngBytes;
    }

    let totalIdat = 0;
    for (const c of idatChunks) totalIdat += c.length;
    const compressed = new Uint8Array(totalIdat);
    let off = 0;
    for (const c of idatChunks) {
      compressed.set(c, off);
      off += c.length;
    }

    const raw = new Uint8Array(inflateSync(compressed));
    const stride = width * bpp;
    if (raw.length < height * (1 + stride)) return pngBytes;

    const pixels = new Uint8Array(height * stride);
    for (let y = 0; y < height; y += 1) {
      const filter = raw[y * (1 + stride)]!;
      const srcBase = y * (1 + stride) + 1;
      const dstBase = y * stride;
      const prevBase = (y - 1) * stride;
      for (let i = 0; i < stride; i += 1) {
        const xByte = raw[srcBase + i]!;
        const left = i >= bpp ? pixels[dstBase + i - bpp]! : 0;
        const up = y > 0 ? pixels[prevBase + i]! : 0;
        const upLeft = y > 0 && i >= bpp ? pixels[prevBase + i - bpp]! : 0;
        let val = xByte;
        if (filter === 1) val = (xByte + left) & 0xff;
        else if (filter === 2) val = (xByte + up) & 0xff;
        else if (filter === 3) val = (xByte + ((left + up) >> 1)) & 0xff;
        else if (filter === 4) val = (xByte + paethPredictor(left, up, upLeft)) & 0xff;
        pixels[dstBase + i] = val;
      }
    }

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y += 1) {
      const rowOff = y * stride;
      for (let x = 0; x < width; x += 1) {
        const p = rowOff + x * bpp;
        let isInk = false;
        if (bpp === 1) {
          isInk = pixels[p]! < 250;
        } else if (bpp === 2) {
          isInk = pixels[p + 1]! > 10 && pixels[p]! < 250;
        } else if (bpp === 3) {
          isInk = pixels[p]! < 250 || pixels[p + 1]! < 250 || pixels[p + 2]! < 250;
        } else {
          isInk = pixels[p + 3]! > 10 && (pixels[p]! < 250 || pixels[p + 1]! < 250 || pixels[p + 2]! < 250);
        }
        if (isInk) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) return pngBytes;
    const x0 = Math.max(0, minX - padPx);
    const y0 = Math.max(0, minY - padPx);
    const x1 = Math.min(width - 1, maxX + padPx);
    const y1 = Math.min(height - 1, maxY + padPx);
    const cropW = x1 - x0 + 1;
    const cropH = y1 - y0 + 1;

    // Nếu đã gần khít sẵn (standalone.cls) thì giữ nguyên để không nén lại không cần thiết
    if (cropW >= width - padPx * 2 && cropH >= height - padPx * 2) return pngBytes;

    const cropStride = cropW * bpp;
    const outRaw = new Uint8Array(cropH * (1 + cropStride));
    for (let cy = 0; cy < cropH; cy += 1) {
      const srcOff = (y0 + cy) * stride + x0 * bpp;
      const dstOff = cy * (1 + cropStride);
      outRaw[dstOff] = 0; // Filter 0 (None)
      outRaw.set(pixels.subarray(srcOff, srcOff + cropStride), dstOff + 1);
    }

    const ihdr = new Uint8Array(13);
    const idv = new DataView(ihdr.buffer);
    idv.setUint32(0, cropW, false);
    idv.setUint32(4, cropH, false);
    ihdr[8] = 8;
    ihdr[9] = colorType;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    // pHYs chunk giữ mật độ 300 DPI (11811 px/m)
    const phys = new Uint8Array(9);
    const pdv = new DataView(phys.buffer);
    pdv.setUint32(0, 11811, false);
    pdv.setUint32(4, 11811, false);
    phys[8] = 1;

    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const cIhdr = makePngChunk("IHDR", ihdr);
    const cPhys = makePngChunk("pHYs", phys);
    const cIdat = makePngChunk("IDAT", new Uint8Array(deflateSync(outRaw)));
    const cIend = makePngChunk("IEND", new Uint8Array(0));

    const result = new Uint8Array(sig.length + cIhdr.length + cPhys.length + cIdat.length + cIend.length);
    let cursor = 0;
    for (const part of [sig, cIhdr, cPhys, cIdat, cIend]) {
      result.set(part, cursor);
      cursor += part.length;
    }
    return result;
  } catch {
    return pngBytes;
  }
}

function runSubprocess(bin: string, args: string[], cwd: string, timeoutMs: number): Promise<number> {
  return new Promise((resolve) => {
    try {
      const child = spawn(bin, args, {
        cwd,
        stdio: ["ignore", "ignore", "ignore"],
        env: { ...process.env, HOME: cwd, TMPDIR: cwd },
      });
      let settled = false;
      const done = (code: number) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(code);
      };
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
        done(-1);
      }, timeoutMs);
      child.on("error", () => done(-1));
      child.on("close", (code) => done(code ?? -1));
    } catch {
      resolve(-1);
    }
  });
}

async function compileSingleTikzToPng(code: string): Promise<ProvidedTikzImage | null> {
  if (!isSafeTikzCode(code)) return null;
  const sha = createHash("sha256").update(`${TIKZ_RENDER_VERSION}\n${code.trim()}`).digest("hex");
  const cachePath = join(TIKZ_CACHE_DIR, `${sha}.png`);

  try {
    mkdirSync(TIKZ_CACHE_DIR, { recursive: true });
    if (existsSync(cachePath)) {
      const cached = new Uint8Array(readFileSync(cachePath));
      if (cached.byteLength > 24) {
        const { widthPx, heightPx } = readPngDimensions(cached);
        if (widthPx > 0 && heightPx > 0) {
          return { dataBase64: Buffer.from(cached).toString("base64"), widthPx, heightPx, dpi: 300 };
        }
      }
    }
  } catch {
    // tiếp tục biên dịch mới nếu cache lỗi
  }

  const workDir = mkdtempSync(join(tmpdir(), "hoc-toan-tikz-run-"));
  const texPath = join(workDir, "figure.tex");
  const pdfPath = join(workDir, "figure.pdf");
  const pngPath = join(workDir, "figure.png");
  try {
    writeFileSync(texPath, buildTikzFigureTex(code), "utf-8");
    const pdfCode = await runSubprocess(
      "pdflatex",
      ["-no-shell-escape", "-interaction=nonstopmode", "-halt-on-error", "figure.tex"],
      workDir,
      25_000,
    );
    if (pdfCode !== 0 || !existsSync(pdfPath)) return null;
    const ppmCode = await runSubprocess(
      "pdftoppm",
      ["-png", "-r", "300", "-singlefile", "figure.pdf", "figure"],
      workDir,
      20_000,
    );
    if (ppmCode !== 0 || !existsSync(pngPath)) return null;
    const rawPngBytes = new Uint8Array(readFileSync(pngPath));
    if (rawPngBytes.byteLength < 24) return null;
    const pngBytes = autoCropWhiteBorderPng(rawPngBytes, 16);
    try {
      mkdirSync(TIKZ_CACHE_DIR, { recursive: true });
      writeFileSync(cachePath, pngBytes);
    } catch {
      // bỏ qua lỗi ghi cache
    }
    const { widthPx, heightPx } = readPngDimensions(pngBytes);
    if (widthPx <= 0 || heightPx <= 0) return null;
    return {
      dataBase64: Buffer.from(pngBytes).toString("base64"),
      widthPx,
      heightPx,
      dpi: 300,
    };
  } catch {
    return null;
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

/**
 * Raster hoá dự phòng một chuỗi SVG sang PNG 300 DPI ngay trên server
 * (dùng rsvg-convert hoặc libreoffice + pdftoppm + autoCropWhiteBorderPng)
 * phòng trường hợp máy chủ không cài pdflatex nhưng bộ vẽ nội bộ tikzToSvg đã dựng xong SVG.
 */
export async function rasterizeSvgFallbackToPng(svg: string): Promise<ProvidedTikzImage | null> {
  if (!svg.trim()) return null;
  const sha = createHash("sha256").update(`svg-v3\n${svg}`).digest("hex");
  const cachePath = join(TIKZ_CACHE_DIR, `svg-${sha}.png`);
  try {
    mkdirSync(TIKZ_CACHE_DIR, { recursive: true });
    if (existsSync(cachePath)) {
      const cached = new Uint8Array(readFileSync(cachePath));
      const { widthPx, heightPx } = readPngDimensions(cached);
      if (widthPx > 0 && heightPx > 0) {
        return { dataBase64: Buffer.from(cached).toString("base64"), widthPx, heightPx, dpi: 300 };
      }
    }
  } catch {
    // ignore cache error
  }

  const workDir = mkdtempSync(join(tmpdir(), "hoc-toan-svg-run-"));
  const svgPath = join(workDir, "fig.svg");
  const pngPath = join(workDir, "fig.png");
  const pdfPath = join(workDir, "fig.pdf");
  try {
    writeFileSync(svgPath, svg, "utf-8");
    let ok = false;
    const rsvgCode = await runSubprocess("rsvg-convert", ["-d", "300", "-p", "300", "-b", "white", "-o", "fig.png", "fig.svg"], workDir, 12_000);
    if (rsvgCode === 0 && existsSync(pngPath)) {
      ok = true;
    } else {
      const loCode = await runSubprocess("libreoffice", ["--headless", "--convert-to", "pdf", "--outdir", workDir, svgPath], workDir, 20_000);
      if (loCode === 0 && existsSync(pdfPath)) {
        const ppmCode = await runSubprocess("pdftoppm", ["-png", "-r", "300", "-singlefile", "fig.pdf", "fig"], workDir, 15_000);
        if (ppmCode === 0 && existsSync(pngPath)) ok = true;
      }
    }
    if (!ok || !existsSync(pngPath)) return null;
    const cropped = autoCropWhiteBorderPng(new Uint8Array(readFileSync(pngPath)), 14);
    const { widthPx, heightPx } = readPngDimensions(cropped);
    if (widthPx <= 0 || heightPx <= 0) return null;
    try {
      writeFileSync(cachePath, cropped);
    } catch {
      // ignore
    }
    return { dataBase64: Buffer.from(cropped).toString("base64"), widthPx, heightPx, dpi: 300 };
  } catch {
    return null;
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

/**
 * Quét toàn bộ chuỗi TeX (đề chung, đề bài, phương án, lời giải), gom các khối TikZ phân biệt
 * và biên dịch sang PNG 300 DPI đã cắt khít viền trắng (tối đa 2 tiến trình song song, có cache SHA-256).
 */
export async function compileTikzBlocksToPngMap(texStrings: string[]): Promise<Map<string, ProvidedTikzImage>> {
  const uniqueByToken = new Map<string, string>();
  for (const raw of texStrings) {
    if (!raw || (!raw.includes("tikzpicture") && !raw.includes("@@TIKZ@@"))) continue;
    for (const seg of parseTexSegments(raw)) {
      if (seg.kind === "tikz" && seg.value.trim()) {
        const token = tikzTokenFor(seg.value);
        if (!uniqueByToken.has(token)) uniqueByToken.set(token, seg.value);
      }
    }
  }

  const out = new Map<string, ProvidedTikzImage>();
  if (uniqueByToken.size === 0) return out;

  const queue = Array.from(uniqueByToken.entries());
  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const idx = cursor;
      cursor += 1;
      const entry = queue[idx];
      if (!entry) break;
      const [token, code] = entry;
      const compiled = await compileSingleTikzToPng(code);
      if (compiled) out.set(token, compiled);
    }
  };

  const workers = Array.from({ length: Math.min(MAX_CONCURRENT_TIKZ, queue.length) }, () => worker());
  await Promise.all(workers);
  return out;
}
