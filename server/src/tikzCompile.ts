// Biên dịch khối TikZ (\begin{tikzpicture}...\end{tikzpicture}) thành ảnh PNG 300 DPI
// bằng pdflatex + pdftoppm với cache SHA-256 trong /tmp/hoc-toan-tikz-cache và tối đa 2 tiến trình song song.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProvidedTikzImage } from "./docx";
import { tikzTokenFor } from "./docx";
import { parseTexSegments } from "./texprint";
import { buildTikzFigureTex, isSafeTikzCode, TIKZ_RENDER_VERSION } from "./tikzImage";

const TIKZ_CACHE_DIR = join(tmpdir(), "hoc-toan-tikz-cache");
const MAX_CONCURRENT_TIKZ = 2;

export function readPngDimensions(pngBytes: Uint8Array): { widthPx: number; heightPx: number } {
  // PNG signature (8 bytes) + IHDR length (4) + "IHDR" (4) + width (4 BE) + height (4 BE)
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
        return { dataBase64: Buffer.from(cached).toString("base64"), widthPx, heightPx };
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
    const pngBytes = new Uint8Array(readFileSync(pngPath));
    if (pngBytes.byteLength < 24) return null;
    try {
      mkdirSync(TIKZ_CACHE_DIR, { recursive: true });
      writeFileSync(cachePath, pngBytes);
    } catch {
      // bỏ qua lỗi ghi cache
    }
    const { widthPx, heightPx } = readPngDimensions(pngBytes);
    return {
      dataBase64: Buffer.from(pngBytes).toString("base64"),
      widthPx,
      heightPx,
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
 * Quét toàn bộ chuỗi TeX (đề bài, phương án, lời giải), gom các khối TikZ phân biệt
 * và biên dịch sang PNG 300 DPI (tối đa 2 tiến trình song song, có cache SHA-256).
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
