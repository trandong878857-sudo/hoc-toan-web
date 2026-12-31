// Bộ sinh Mã QR chuẩn ISO/IEC 18004 (Byte Mode, ECC Level L, Version 1..6) thuần TypeScript
// không phụ thuộc bất kỳ gói npm ngoài nào — xuất trực tiếp cả SVG lẫn PNG nhị phân (node:zlib)
// để nhúng vào góc phải Header đề thi Word MathType (B1), thẻ Ghép đôi Zalo (B2) và Báo cáo Phụ huynh (B5).

import { deflateSync } from "node:zlib";
import { makePngChunk } from "./tikzCompile";

// Thông số QR Byte Mode, ECC Level L cho Version 1..6: [size, totalCodewords, ecCodewordsPerBlock, numBlocks]
const QR_VER_SPECS: Record<number, { size: number; dataCw: number; ecCw: number; align: number[] }> = {
  1: { size: 21, dataCw: 19, ecCw: 7, align: [] },
  2: { size: 25, dataCw: 34, ecCw: 10, align: [6, 18] },
  3: { size: 29, dataCw: 55, ecCw: 15, align: [6, 22] },
  4: { size: 33, dataCw: 80, ecCw: 20, align: [6, 26] },
  5: { size: 37, dataCw: 108, ecCw: 26, align: [6, 30] },
  6: { size: 41, dataCw: 136, ecCw: 18, align: [6, 34] }, // v6-L uses 2 blocks of (68 data, 18 ec)
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j += 1) {
      next[j]! ^= poly[j]!;
      next[j + 1]! ^= gfMul(poly[j]!, root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i]! ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j += 1) {
      rem[j]! ^= gfMul(gen[j + 1]!, factor);
    }
  }
  return rem;
}

function bchFormatInfo(mask: number): number {
  // ECC Level L = 01
  const data = (0b01 << 3) | (mask & 0x07);
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const utf8 = new TextEncoder().encode(text);
  let ver = 1;
  while (ver <= 6) {
    const spec = QR_VER_SPECS[ver]!;
    // Byte mode header: 4 bits mode (0100) + 8 bits length = 12 bits -> max bytes = dataCw - 2
    if (utf8.length <= spec.dataCw - 2) break;
    ver += 1;
  }
  if (ver > 6) ver = 6;
  const spec = QR_VER_SPECS[ver]!;
  const payload = utf8.length <= spec.dataCw - 2 ? utf8 : utf8.subarray(0, spec.dataCw - 2);

  // Build bit stream
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = spec.dataCw * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(spec.dataCw);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let v = 0;
    for (let k = 0; k < 8; k += 1) v = (v << 1) | bits[i * 8 + k]!;
    dataBytes[i] = v;
  }
  const padBytes = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < spec.dataCw; i += 1, p += 1) {
    dataBytes[i] = padBytes[p % 2]!;
  }

  let finalCodewords: Uint8Array;
  if (ver === 6) {
    const b1 = dataBytes.subarray(0, 68);
    const b2 = dataBytes.subarray(68, 136);
    const e1 = rsEncode(b1, 18);
    const e2 = rsEncode(b2, 18);
    finalCodewords = new Uint8Array(136 + 36);
    let idx = 0;
    for (let i = 0; i < 68; i += 1) {
      finalCodewords[idx++] = b1[i]!;
      finalCodewords[idx++] = b2[i]!;
    }
    for (let i = 0; i < 18; i += 1) {
      finalCodewords[idx++] = e1[i]!;
      finalCodewords[idx++] = e2[i]!;
    }
  } else {
    const ec = rsEncode(dataBytes, spec.ecCw);
    finalCodewords = new Uint8Array(dataBytes.length + ec.length);
    finalCodewords.set(dataBytes, 0);
    finalCodewords.set(ec, dataBytes.length);
  }

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r]![c] = dark;
    isFunc[r]![c] = true;
  };

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const rr = top + dr;
        const cc = left + dc;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(rr, cc, inOuter && (onBorder || inCore));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  if (spec.align.length >= 2) {
    for (const ar of spec.align) {
      for (const ac of spec.align) {
        if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            setFunc(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
          }
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      if (!isFunc[8]![i]) setFunc(8, i, false);
      if (!isFunc[i]![8]) setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(8, size - 1 - i, false);
    if (i < 7) setFunc(size - 1 - i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Place data bits zigzag
  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = right - dc;
        if (!isFunc[r]![c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((finalCodewords[bitIdx >> 3]! >> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx += 1;
          }
          // Mask 0: (r + c) % 2 === 0
          if ((r + c) % 2 === 0) dark = !dark;
          modules[r]![c] = dark;
        }
      }
    }
    upward = !upward;
  }

  // Write Format Information for Mask 0, Level L
  const fmt = bchFormatInfo(0);
  const fmtBit = (idx: number) => ((fmt >> idx) & 1) === 1;
  const rCoords1 = [8, 8, 8, 8, 8, 8, 8, 8, 7, 5, 4, 3, 2, 1, 0];
  const cCoords1 = [0, 1, 2, 3, 4, 5, 7, 8, 8, 8, 8, 8, 8, 8, 8];
  for (let i = 0; i < 15; i += 1) {
    modules[rCoords1[i]!]![cCoords1[i]!] = fmtBit(14 - i);
  }
  for (let i = 0; i < 7; i += 1) {
    modules[size - 1 - i]![8] = fmtBit(14 - i);
  }
  for (let i = 7; i < 15; i += 1) {
    modules[8]![size - 15 + i] = fmtBit(14 - i);
  }

  return modules;
}

export function renderQrCodeSvg(text: string, sizePx = 140, quietModules = 3): string {
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const total = n + quietModules * 2;
  const rects: string[] = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (mat[r]![c]) {
        rects.push(`<rect x="${c + quietModules}" y="${r + quietModules}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#0f172a">${rects.join("")}</g></svg>`;
}

export function renderQrCodePng(text: string, modulePx = 6, quietModules = 3): { pngBytes: Uint8Array; widthPx: number; heightPx: number } {
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const totalMods = n + quietModules * 2;
  const sizePx = totalMods * modulePx;
  const stride = sizePx * 3;
  const raw = new Uint8Array(sizePx * (1 + stride));

  for (let y = 0; y < sizePx; y += 1) {
    const mr = Math.floor(y / modulePx) - quietModules;
    const rowOff = y * (1 + stride);
    raw[rowOff] = 0;
    for (let x = 0; x < sizePx; x += 1) {
      const mc = Math.floor(x / modulePx) - quietModules;
      const dark = mr >= 0 && mr < n && mc >= 0 && mc < n && mat[mr]![mc]!;
      const p = rowOff + 1 + x * 3;
      if (dark) {
        raw[p] = 15;
        raw[p + 1] = 23;
        raw[p + 2] = 42;
      } else {
        raw[p] = 255;
        raw[p + 1] = 255;
        raw[p + 2] = 255;
      }
    }
  }

  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, sizePx, false);
  dv.setUint32(4, sizePx, false);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const phys = new Uint8Array(9);
  const pdv = new DataView(phys.buffer);
  pdv.setUint32(0, 11811, false);
  pdv.setUint32(4, 11811, false);
  phys[8] = 1;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cIhdr = makePngChunk("IHDR", ihdr);
  const cPhys = makePngChunk("pHYs", phys);
  const cIdat = makePngChunk("IDAT", new Uint8Array(deflateSync(raw)));
  const cIend = makePngChunk("IEND", new Uint8Array(0));

  const pngBytes = new Uint8Array(sig.length + cIhdr.length + cPhys.length + cIdat.length + cIend.length);
  let cursor = 0;
  for (const part of [sig, cIhdr, cPhys, cIdat, cIend]) {
    pngBytes.set(part, cursor);
    cursor += part.length;
  }
  return { pngBytes, widthPx: sizePx, heightPx: sizePx };
}
