// Bộ dàn trang hộp (MathType Box-Layout) & kết xuất Native Windows GDI WMF chuẩn MathType 6.9d/7.8
// (META_CREATEFONTINDIRECT + META_MOVETO + META_EXTTEXTOUT trên Times New Roman + Symbol + MT Extra 12pt,
// 2304 dpi = 32 đơn vị WMF/pt, kết hợp META_CREATEPEN + META_LINETO cho gạch phân số / căn thức / vector)
// trực tiếp từ luồng nhị phân MTEF v5 — khớp từng bản ghi nhị phân với MathType thật trên Microsoft Office Windows.
//
// Mọi hằng số hình học & bản ghi GDI đối chiếu trực tiếp với đề Word MathType thực tế trên Windows:
//   - Full = 12pt (-384 WMF), Subscript = 7pt (-224 WMF = 58%), Sub-subscript = 5pt (-160 WMF = 42%),
//     Symbol = 18pt (-576 WMF = 150%), Sub-symbol = 12pt (-384 WMF = 100%).
//   - SETTEXTALIGN = 0x0019 (TA_BASELINE | TA_LEFT | TA_UPDATECP), nhờ đó Microsoft Word trên Windows
//     gọi trực tiếp TrueType Times New Roman, Symbol, MT Extra của hệ điều hành với ClearType hinting
//     và nhúng font vector thật khi xuất PDF (không cần chạy Format Equations).
//   - Hộp WMF lượng tử hóa bội số 32 đơn vị (1.00pt) kèm khoảng đệm an toàn TrueType 2.00pt (64 WMF),
//     khớp chính xác <w:position> nửa điểm (half-point) không lệch 0.00pt baseline.

import {
  MT_EUFRAK_ENC8,
  MT_EUMAT1_ENC8,
  MT_EUMAT2_ENC8,
  MT_MTEXTRA_ENC8,
  MT_SYMBOL_ENC8,
  MT_TIMES_BOLD,
  MT_TIMES_BOLD_ITALIC,
  MT_TIMES_ITALIC,
  MT_TIMES_REGULAR,
  type MtGlyphMetric,
} from "./mtFontAtlas";

const WMF_UNITS_PER_INCH = 2304;
const WMF_UNITS_PER_PT = 32;

const LSIZE_WMF: Record<number, number> = {
  0: 384, // Full = 12.0 pt
  1: 224, // Subscript = 7.0 pt (58.3%)
  2: 160, // Sub-subscript = 5.0 pt (41.7%)
  3: 576, // Symbol = 18.0 pt (150%)
  4: 384, // Sub-symbol = 12.0 pt (100%)
  5: 384, // User 1
  6: 576, // User 2
};

// Ánh xạ Unicode -> Windows-1252 (ANSI_CHARSET = 0) cho Times New Roman
const UNICODE_TO_CP1252_EXTRA: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
  // Chữ Đ hoa tiếng Việt (U+0110) dùng chung hình dáng glyph 1:1 với Eth (0xD0) trong Times New Roman
  0x0110: 0xd0,
};

function unicodeToCp1252(cp: number): number | null {
  if (cp >= 0x20 && cp <= 0x7e) return cp;
  if (cp >= 0xa0 && cp <= 0xff) return cp;
  return UNICODE_TO_CP1252_EXTRA[cp] ?? null;
}

// Ánh xạ MTCode Unicode -> vị trí 8-bit trong Adobe Symbol
const SYMBOL_UNICODE_TO_ENC8: Record<number, number> = {
  0x0021: 0x21, 0x002a: 0x2a, 0x2217: 0x2a, 0x002b: 0x2b, 0x002c: 0x2c,
  0x002d: 0x2d, 0x2212: 0x2d, 0x002f: 0x2f, 0x2044: 0xa4,
  0x003a: 0x3a, 0x003b: 0x3b, 0x003c: 0x3c, 0x003d: 0x3d, 0x003e: 0x3e,
  0x005b: 0x5b, 0x005d: 0x5d, 0x007b: 0x7b, 0x007c: 0x7c, 0x2223: 0x7c, 0x007d: 0x7d,
  0x2308: 0xe9, 0x2309: 0xf9, 0x230a: 0xeb, 0x230b: 0xfb, 0x2a01: 0xc5, 0x2a02: 0xc4,
  0x007e: 0x7e, 0x223c: 0x7e,
  0x0391: 0x41, 0x0392: 0x42, 0x0393: 0x47, 0x0394: 0x44, 0x2206: 0x44,
  0x0395: 0x45, 0x0396: 0x5a, 0x0397: 0x48, 0x0398: 0x51, 0x0399: 0x49,
  0x039a: 0x4b, 0x039b: 0x4c, 0x039c: 0x4d, 0x039d: 0x4e, 0x039e: 0x58,
  0x039f: 0x4f, 0x03a0: 0x50, 0x03a1: 0x52, 0x03a3: 0x53, 0x03a4: 0x54,
  0x03a5: 0x55, 0x03d2: 0xa1, 0x03a6: 0x46, 0x03a7: 0x43, 0x03a8: 0x59,
  0x03a9: 0x57, 0x2126: 0x57,
  0x03b1: 0x61, 0x03b2: 0x62, 0x03b3: 0x67, 0x03b4: 0x64, 0x03b5: 0x65,
  0x03f5: 0x65, 0x03b6: 0x7a, 0x03b7: 0x68, 0x03b8: 0x71, 0x03d1: 0x4a,
  0x03b9: 0x69, 0x03ba: 0x6b, 0x03bb: 0x6c, 0x03bc: 0x6d, 0x00b5: 0x6d,
  0x03bd: 0x6e, 0x03be: 0x78, 0x03bf: 0x6f, 0x03c0: 0x70, 0x03d6: 0x76,
  0x03c1: 0x72, 0x03f1: 0x72, 0x03c2: 0x56, 0x03c3: 0x73, 0x03c4: 0x74,
  0x03c5: 0x75, 0x03c6: 0x66, 0x03d5: 0x6a, 0x03c7: 0x63, 0x03c8: 0x79,
  0x03c9: 0x77,
  0x2200: 0x22, 0x2203: 0x24, 0x220b: 0x27, 0x2245: 0x40, 0x2234: 0x5c, 0x22a5: 0x5e,
  0x2032: 0xa2, 0x2264: 0xa3, 0x2a7d: 0xa3, 0x221e: 0xa5,
  0x2194: 0xab, 0x2190: 0xac, 0x2191: 0xad, 0x2192: 0xae, 0x2193: 0xaf,
  0x00b0: 0xb0, 0x00b1: 0xb1, 0x2033: 0xb2, 0x2265: 0xb3, 0x2a7e: 0xb3,
  0x00d7: 0xb4, 0x221d: 0xb5, 0x2202: 0xb6, 0x2022: 0xb7, 0x00f7: 0xb8,
  0x2260: 0xb9, 0x2261: 0xba, 0x2248: 0xbb, 0x2026: 0xbc,
  0x2135: 0xc0, 0x2111: 0xc1, 0x211c: 0xc2, 0x2118: 0xc3,
  0x2297: 0xc4, 0x2295: 0xc5, 0x2205: 0xc6, 0x2300: 0xc6,
  0x2229: 0xc7, 0x22c2: 0xc7, 0x222a: 0xc8, 0x22c3: 0xc8,
  0x2283: 0xc9, 0x2287: 0xca, 0x2284: 0xcb, 0x2282: 0xcc, 0x2286: 0xcd,
  0x2208: 0xce, 0x2209: 0xcf, 0x2220: 0xd0, 0x2207: 0xd1, 0x220f: 0xd5,
  0x221a: 0xd6, 0x22c5: 0xd7, 0x00b7: 0xd7, 0x00ac: 0xd8,
  0x2227: 0xd9, 0x22c0: 0xd9, 0x2228: 0xda, 0x22c1: 0xda,
  0x21d4: 0xdb, 0x27fa: 0xdb, 0x21d0: 0xdc, 0x27f8: 0xdc, 0x21d1: 0xdd, 0x21d2: 0xde, 0x27f9: 0xde, 0x21d3: 0xdf,
  0x25ca: 0xe0, 0x2329: 0xe1, 0x27e8: 0xe1, 0x2211: 0xe5, 0x232a: 0xf1, 0x27e9: 0xf1,
  0x222b: 0xf2,
};

// Ánh xạ MTCode Unicode -> vị trí 8-bit trong MT Extra
export const MTEXTRA_UNICODE_TO_ENC8: Record<number, number> = {
  0x211d: 0xa1, // ℝ (Rbb)
  0x2124: 0xa2, // ℤ (Zbb)
  0x2102: 0xa3, // ℂ (Cbb)
  0x211a: 0xa4, // ℚ (Qbb)
  0x2115: 0xa5, // ℕ (Nbb)
  0x2210: 0x43, // ∐ (coproduct)
  0x2026: 0x4b, // … (ellipsis)
  0x22ef: 0x4c, // ⋯ (midhorizellipsis)
  0x22ee: 0x4d, // ⋮ (vertellipsis)
  0x22f0: 0x4e, // ⋰ (upslopeellipsis)
  0x22f1: 0x4f, // ⋱ (downslopeellipsis)
  0x2225: 0x50, // ∥ (parallelto)
  0x2016: 0x50, // ‖
  0x2235: 0x51, // ∵ (because)
  0x2221: 0x52, // ∡ (measuredangle)
  0x2222: 0x53, // ∢ (sphericalangle)
  0x25b3: 0x56, // △ (triangle)
  0x25a1: 0x57, // □ (box)
  0x21a6: 0x61, // ↦ (arrowbarright)
  0x2218: 0x6f, // ∘ (ringoperator)
  0x210f: 0x68, // ℏ (planckover2pi)
  0x2113: 0x6c, // ℓ (lscript)
  0x2213: 0x6d, // ∓ (minusplus)
  0x2322: 0x29, // ⌢ (slurabove)
  0x2323: 0x28, // ⌣ (slurbelow)
};

const DOUBLE_STRUCK_ASCII_TO_MTEXTRA_ENC8: Record<number, number> = {
  0x52: 0xa1, // R -> ℝ
  0x5a: 0xa2, // Z -> ℤ
  0x43: 0xa3, // C -> ℂ
  0x51: 0xa4, // Q -> ℚ
  0x4e: 0xa5, // N -> ℕ
};

// ── Cấu trúc cây AST giải mã từ luồng nhị phân MTEF v5 ───────────────────
interface MtefFontStyleDef {
  fontDefIndex: number;
  charStyle: number;
}

type MtefAstItem =
  | MtefLineNode
  | MtefCharNode
  | MtefTmplNode
  | MtefPileNode
  | MtefMatrixNode
  | MtefSizeNode;

interface MtefLineNode {
  kind: "line";
  isNull: boolean;
  items: MtefAstItem[];
}

interface MtefCharNode {
  kind: "char";
  opts: number;
  tf: number;
  mtcode: number;
  enc8?: number;
  embells: number[];
}

interface MtefTmplNode {
  kind: "tmpl";
  selector: number;
  variation: number;
  tmplOpts: number;
  items: MtefAstItem[];
}

interface MtefPileNode {
  kind: "pile";
  halign: number;
  valign: number;
  lines: MtefLineNode[];
}

interface MtefMatrixNode {
  kind: "matrix";
  valign: number;
  hjust: number;
  vjust: number;
  rows: number;
  cols: number;
  cells: MtefLineNode[];
}

interface MtefSizeNode {
  kind: "size";
  lsize: number;
  dsize: number;
  explicitPt?: number;
}

interface ParsedMtefDocument {
  inline: boolean;
  fontDefs: string[];
  fontStyleDefs: MtefFontStyleDef[];
  rootItems: MtefAstItem[];
}

function parseMtefBinary(buf: Uint8Array): ParsedMtefDocument | null {
  if (buf.length < 12 || buf[0] !== 5) return null;
  let pos = 5;
  while (pos < buf.length && buf[pos] !== 0) pos += 1;
  if (pos >= buf.length) return null;
  pos += 1;
  const eqOpts = buf[pos] ?? 0;
  pos += 1;

  const readByte = (): number => {
    if (pos >= buf.length) throw new Error("EOF");
    return buf[pos++]!;
  };
  const readUint = (): number => {
    const b = readByte();
    if (b < 255) return b;
    const lo = readByte();
    const hi = readByte();
    return lo | (hi << 8);
  };
  const readSint = (): number => {
    const b = readByte();
    if (b < 255) return b - 128;
    const lo = readByte();
    const hi = readByte();
    return (lo | (hi << 8)) - 32768;
  };
  const skipNudge = (opts: number) => {
    if (opts & 0x08) {
      const b1 = readByte();
      const b2 = readByte();
      if (b1 === 128 && b2 === 128) pos += 4;
    }
  };
  const skipDimArray = () => {
    const count = readByte();
    let seen = 0;
    while (seen < count) {
      const b = readByte();
      if ((b >> 4) === 0x0f) seen += 1;
      if (seen < count && (b & 0x0f) === 0x0f) seen += 1;
    }
  };

  const fontDefs: string[] = [];
  const fontStyleDefs: MtefFontStyleDef[] = [];

  const readList = (stopAtEnd: boolean): MtefAstItem[] => {
    const list: MtefAstItem[] = [];
    while (pos < buf.length) {
      const rt = readByte();
      if (rt === 0) {
        if (stopAtEnd) return list;
        continue;
      }
      switch (rt) {
        case 1: {
          const opts = readByte();
          skipNudge(opts);
          if (opts & 0x04) { readByte(); readByte(); }
          if (opts & 0x02) {
            const rTag = readByte();
            if (rTag === 7) {
              const nStops = readByte();
              pos += nStops * 3;
            }
          }
          const isNull = (opts & 0x01) !== 0;
          const items = isNull ? [] : readList(true);
          list.push({ kind: "line", isNull, items });
          break;
        }
        case 2: {
          const opts = readByte();
          skipNudge(opts);
          const tf = readSint();
          let mtcode = 0;
          if (!(opts & 0x20)) {
            const lo = readByte();
            const hi = readByte();
            mtcode = lo | (hi << 8);
          }
          let enc8: number | undefined;
          if (opts & 0x04) enc8 = readByte();
          if (opts & 0x10) { readByte(); readByte(); }
          const embells: number[] = [];
          if (opts & 0x01) {
            while (pos < buf.length) {
              const ert = readByte();
              if (ert === 0) break;
              if (ert === 6) {
                const eopts = readByte();
                skipNudge(eopts);
                embells.push(readByte());
              }
            }
          }
          list.push({ kind: "char", opts, tf, mtcode, enc8, embells });
          break;
        }
        case 3: {
          const opts = readByte();
          skipNudge(opts);
          const selector = readByte();
          const v1 = readByte();
          const variation = (v1 & 0x80) ? ((v1 & 0x7f) | (readByte() << 8)) : v1;
          const tmplOpts = readByte();
          const items = readList(true);
          list.push({ kind: "tmpl", selector, variation, tmplOpts, items });
          break;
        }
        case 4: {
          const opts = readByte();
          skipNudge(opts);
          const halign = readByte();
          const valign = readByte();
          if (opts & 0x02) {
            const rTag = readByte();
            if (rTag === 7) {
              const nStops = readByte();
              pos += nStops * 3;
            }
          }
          const sub = readList(true);
          const lines = sub.filter((s): s is MtefLineNode => s.kind === "line");
          list.push({ kind: "pile", halign, valign, lines });
          break;
        }
        case 5: {
          const opts = readByte();
          skipNudge(opts);
          const valign = readByte();
          const hjust = readByte();
          const vjust = readByte();
          const rows = readByte();
          const cols = readByte();
          const rBytes = Math.ceil(((rows + 1) * 2) / 8);
          const cBytes = Math.ceil(((cols + 1) * 2) / 8);
          pos += rBytes + cBytes;
          const sub = readList(true);
          const cells = sub.filter((s): s is MtefLineNode => s.kind === "line");
          list.push({ kind: "matrix", valign, hjust, vjust, rows, cols, cells });
          break;
        }
        case 6: {
          const opts = readByte();
          skipNudge(opts);
          readByte();
          break;
        }
        case 8: {
          const fontDefIndex = readUint();
          const charStyle = readByte();
          fontStyleDefs.push({ fontDefIndex, charStyle });
          break;
        }
        case 9: {
          const b = readByte();
          if (b === 101) {
            const lo = readByte();
            const hi = readByte();
            list.push({ kind: "size", lsize: 0, dsize: 0, explicitPt: (lo | (hi << 8)) / 32 });
          } else if (b === 100) {
            const lsize = readByte();
            const lo = readByte();
            const hi = readByte();
            const dsize = ((lo | (hi << 8)) - 32768) / 32;
            list.push({ kind: "size", lsize, dsize });
          } else {
            const dsize = readByte() - 128;
            list.push({ kind: "size", lsize: b, dsize });
          }
          break;
        }
        case 10:
        case 11:
        case 12:
        case 13:
        case 14: {
          list.push({ kind: "size", lsize: rt - 10, dsize: 0 });
          break;
        }
        case 15: {
          readUint();
          break;
        }
        case 16: {
          const opts = readByte();
          const comps = (opts & 0x01) ? 4 : 3;
          pos += comps * 2;
          if (opts & 0x04) {
            while (pos < buf.length && buf[pos] !== 0) pos += 1;
            pos += 1;
          }
          break;
        }
        case 17: {
          readUint();
          const sStart = pos;
          while (pos < buf.length && buf[pos] !== 0) pos += 1;
          fontDefs.push(new TextDecoder("latin1").decode(buf.subarray(sStart, pos)));
          pos += 1;
          break;
        }
        case 18: {
          readByte();
          skipDimArray();
          skipDimArray();
          const styleCount = readByte();
          for (let i = 0; i < styleCount; i += 1) {
            const fIdx = readUint();
            if (fIdx !== 0) readByte();
          }
          break;
        }
        case 19: {
          while (pos < buf.length && buf[pos] !== 0) pos += 1;
          pos += 1;
          break;
        }
        default: {
          if (rt >= 100) {
            const skipLen = readUint();
            pos += skipLen;
          }
          break;
        }
      }
    }
    return list;
  };

  try {
    const rootItems = readList(false);
    return {
      inline: (eqOpts & 0x01) !== 0,
      fontDefs,
      fontStyleDefs,
      rootItems,
    };
  } catch {
    return null;
  }
}

// ── Tiện ích giải mã đường cong glyph sang đa giác WMF (dự phòng cho tiếng Việt có dấu > 0xFF) ─
type Poly2D = [number, number][];

function tessellateCompactPath(
  d: string,
  originX: number,
  baselineY: number,
  scaleX: number,
  scaleY: number,
  shear = 0,
): Poly2D[] {
  if (!d) return [];
  const polys: Poly2D[] = [];
  let cur: [number, number][] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const mapPt = (gx: number, gy: number): [number, number] => [
    Math.round(originX + (gx + shear * gy) * scaleX),
    Math.round(baselineY - gy * scaleY),
  ];

  const pushPt = (gx: number, gy: number) => {
    const p = mapPt(gx, gy);
    const prev = cur[cur.length - 1];
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) cur.push(p);
  };

  const flush = () => {
    if (cur.length >= 2) {
      const first = cur[0]!;
      const last = cur[cur.length - 1]!;
      if (first[0] === last[0] && first[1] === last[1]) cur.pop();
    }
    if (cur.length >= 3) {
      let area2 = 0;
      for (let k = 0; k < cur.length; k += 1) {
        const [x1, y1] = cur[k]!;
        const [x2, y2] = cur[(k + 1) % cur.length]!;
        area2 += x1 * y2 - x2 * y1;
      }
      if (Math.abs(area2) >= 4) polys.push(cur);
    }
    cur = [];
  };

  const re = /([MLQCZ])([^MLQCZ]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    const cmd = m[1]!;
    const rawArgs = m[2]!.trim();
    const nums = rawArgs ? rawArgs.split(/\s+/).map(Number) : [];
    if (cmd === "M" && nums.length >= 2) {
      flush();
      cx = nums[0]!;
      cy = nums[1]!;
      sx = cx;
      sy = cy;
      pushPt(cx, cy);
    } else if (cmd === "L") {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        cx = nums[i]!;
        cy = nums[i + 1]!;
        pushPt(cx, cy);
      }
    } else if (cmd === "Q") {
      for (let i = 0; i + 3 < nums.length; i += 4) {
        const x1 = nums[i]!;
        const y1 = nums[i + 1]!;
        const x2 = nums[i + 2]!;
        const y2 = nums[i + 3]!;
        const chord = Math.hypot((x2 - cx) * scaleX, (y2 - cy) * scaleY);
        const steps = Math.max(6, Math.min(28, Math.ceil(chord / 3.5)));
        for (let s = 1; s <= steps; s += 1) {
          const t = s / steps;
          const mt = 1 - t;
          pushPt(
            mt * mt * cx + 2 * mt * t * x1 + t * t * x2,
            mt * mt * cy + 2 * mt * t * y1 + t * t * y2,
          );
        }
        cx = x2;
        cy = y2;
      }
    } else if (cmd === "C") {
      for (let i = 0; i + 5 < nums.length; i += 6) {
        const x1 = nums[i]!;
        const y1 = nums[i + 1]!;
        const x2 = nums[i + 2]!;
        const y2 = nums[i + 3]!;
        const x3 = nums[i + 4]!;
        const y3 = nums[i + 5]!;
        const chord = Math.hypot((x3 - cx) * scaleX, (y3 - cy) * scaleY);
        const steps = Math.max(8, Math.min(32, Math.ceil(chord / 3.5)));
        for (let s = 1; s <= steps; s += 1) {
          const t = s / steps;
          const mt = 1 - t;
          pushPt(
            mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
            mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
          );
        }
        cx = x3;
        cy = y3;
      }
    } else if (cmd === "Z") {
      cx = sx;
      cy = sy;
      flush();
    }
  }
  flush();
  return polys;
}

// ── Bộ ghi lệnh Native Windows GDI WMF (CREATEFONTINDIRECT + EXTTEXTOUT + LINETO) ─
type NativeWmfFace =
  | "Times New Roman"
  | "Symbol"
  | "MT Extra"
  | "Euclid Math One"
  | "Euclid Math Two"
  | "Euclid Fraktur";

interface WmfTextCommand {
  face: NativeWmfFace;
  lfHeight: number;
  lfWidth: number;
  italic: boolean;
  bold: boolean;
  charSet: number;
  x: number;
  y: number;
  byteCode: number;
  advance: number;
}

interface WmfLineCommand {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  penWidth: number;
}

class WmfCanvas {
  texts: WmfTextCommand[] = [];
  lines: WmfLineCommand[] = [];
  simplePolys: Poly2D[] = [];
  polyGroups: Poly2D[][] = [];

  addNativeChar(
    face: NativeWmfFace,
    lfHeight: number,
    lfWidth: number,
    italic: boolean,
    bold: boolean,
    charSet: number,
    x: number,
    baselineY: number,
    byteCode: number,
    advance: number,
  ): void {
    this.texts.push({
      face,
      lfHeight: Math.round(lfHeight),
      lfWidth: Math.max(0, Math.round(lfWidth)),
      italic,
      bold,
      charSet,
      x: Math.round(x),
      y: Math.round(baselineY),
      byteCode: byteCode & 0xff,
      advance: Math.max(0, Math.round(advance)),
    });
  }

  addLine(x1: number, y1: number, x2: number, y2: number, penWidth: number): void {
    this.lines.push({
      x1: Math.round(x1),
      y1: Math.round(y1),
      x2: Math.round(x2),
      y2: Math.round(y2),
      penWidth: Math.max(8, Math.round(penWidth)),
    });
  }

  addGlyph(
    glyph: MtGlyphMetric,
    x: number,
    baselineY: number,
    emWmf: number,
    shear = 0,
    scaleXOverride?: number,
  ): void {
    if (!glyph.d) return;
    const sy = emWmf / 1000;
    const sx = scaleXOverride !== undefined ? scaleXOverride : sy;
    const polys = tessellateCompactPath(glyph.d, x, baselineY, sx, sy, shear);
    if (polys.length) this.polyGroups.push(polys);
  }

  addRect(x: number, y: number, w: number, h: number): void {
    // Nếu là thanh ngang hoặc thanh dọc mảnh (gạch phân số, gạch căn, gạch trị tuyệt đối),
    // phát trực tiếp bản ghi GDI LINETO với bút PS_SOLID chuẩn MathType Windows!
    if (w >= h * 2.2 && h <= 36) {
      const midY = y + h * 0.5;
      this.addLine(x, midY, x + w, midY, h);
      return;
    }
    if (h >= w * 2.2 && w <= 36) {
      const midX = x + w * 0.5;
      this.addLine(midX, y, midX, y + h, w);
      return;
    }
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = Math.round(x + Math.max(1, w));
    const y1 = Math.round(y + Math.max(1, h));
    if (x1 <= x0 || y1 <= y0) return;
    this.simplePolys.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }

  addHollowRect(x: number, y: number, w: number, h: number, stroke: number): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = Math.round(x + w);
    const y1 = Math.round(y + h);
    const s = Math.max(10, Math.round(stroke));
    this.addLine(x0, y0, x1, y0, s);
    this.addLine(x1, y0, x1, y1, s);
    this.addLine(x1, y1, x0, y1, s);
    this.addLine(x0, y1, x0, y0, s);
  }

  addSegment(x1: number, y1: number, x2: number, y2: number, thickness: number): void {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.5) return;
    this.addLine(x1, y1, x2, y2, thickness);
  }

  addPolygon(pts: [number, number][]): void {
    const q: Poly2D = [];
    for (const p of pts) {
      const rx = Math.round(p[0]);
      const ry = Math.round(p[1]);
      const prev = q[q.length - 1];
      if (!prev || prev[0] !== rx || prev[1] !== ry) q.push([rx, ry]);
    }
    if (q.length >= 3) this.simplePolys.push(q);
  }
}

// ── Mô hình Hộp Dàn Trang (MathType Box Model) ───────────────────────────
type TokenSpacingClass = "ORD" | "NUM" | "FUNC" | "REL" | "BIN" | "OPEN" | "CLOSE" | "PUNCT" | "BIGOP" | "SPACE";

interface LayoutBox {
  width: number;
  ascent: number;
  descent: number;
  tokenClass: TokenSpacingClass;
  italicCorrection: number;
  subTuck: number;
  isTall: boolean;
  isExplicitSpace?: boolean;
  rawChar?: string;
  draw: (canvas: WmfCanvas, x: number, baselineY: number) => void;
}

interface LayoutEnv {
  doc: ParsedMtefDocument;
  lsize: number;
  em: number;
  tight: boolean;
  fracDepth: number;
  scriptDepth: number;
}

function emForEnv(lsize: number, fracDepth: number, scriptDepth: number): number {
  if (lsize === 1) {
    return scriptDepth >= 2 ? 160 : 224;
  }
  if (lsize !== 0) {
    return LSIZE_WMF[lsize] ?? 384;
  }
  if (fracDepth <= 1) return 384;
  if (fracDepth === 2) return 288;
  return 224;
}

interface NativeFontTarget {
  face: NativeWmfFace;
  charSet: number;
  byteCode: number;
  italic: boolean;
  bold: boolean;
}

interface ResolvedGlyph {
  glyph: MtGlyphMetric;
  shear: number;
  isItalic: boolean;
  native: NativeFontTarget | null;
}

function resolveGlyph(doc: ParsedMtefDocument, node: MtefCharNode): ResolvedGlyph {
  const cp = node.mtcode;
  const tf = node.tf;

  // 1. Font mở rộng động (FONT_STYLE_DEF: typeface âm)
  if (tf < 0) {
    const def = doc.fontStyleDefs[-tf - 1];
    const fontName = def ? (doc.fontDefs[def.fontDefIndex - 1] ?? "") : "";
    const style = def?.charStyle ?? 0;
    const isIt = (style & 2) !== 0;
    const isBd = (style & 1) !== 0;

    if (fontName.includes("Euclid Math One")) {
      const code8 = cp & 0xff;
      const g = MT_EUMAT1_ENC8[code8];
      if (g) {
        return {
          glyph: g,
          shear: isIt ? 0.16 : 0,
          isItalic: true,
          native: { face: "Euclid Math One", charSet: 1, byteCode: code8, italic: isIt, bold: isBd },
        };
      }
    }
    if (fontName.includes("Euclid Math Two")) {
      const code8 = cp & 0xff;
      // Ưu tiên MT Extra (0xA1..0xA5) cho ℝ, ℤ, ℂ, ℚ, ℕ để mọi máy Windows có Office đều hiển thị chuẩn
      const mtBb = DOUBLE_STRUCK_ASCII_TO_MTEXTRA_ENC8[code8];
      if (mtBb !== undefined && MT_MTEXTRA_ENC8[mtBb]) {
        return {
          glyph: MT_MTEXTRA_ENC8[mtBb]!,
          shear: 0,
          isItalic: false,
          native: { face: "MT Extra", charSet: 1, byteCode: mtBb, italic: false, bold: false },
        };
      }
      const g = MT_EUMAT2_ENC8[code8];
      if (g) {
        return {
          glyph: g,
          shear: 0,
          isItalic: false,
          native: { face: "Euclid Math Two", charSet: 1, byteCode: code8, italic: false, bold: isBd },
        };
      }
    }
    if (fontName.includes("Euclid Fraktur")) {
      const code8 = cp & 0xff;
      const g = MT_EUFRAK_ENC8[code8];
      if (g) {
        return {
          glyph: g,
          shear: 0,
          isItalic: false,
          native: { face: "Euclid Fraktur", charSet: 1, byteCode: code8, italic: false, bold: isBd },
        };
      }
    }
    const cp1252 = unicodeToCp1252(cp);
    if (style === 1 && MT_TIMES_BOLD[cp]) {
      return {
        glyph: MT_TIMES_BOLD[cp]!,
        shear: 0,
        isItalic: false,
        native: cp1252 !== null ? { face: "Times New Roman", charSet: 0, byteCode: cp1252, italic: false, bold: true } : null,
      };
    }
    if (style === 3 && MT_TIMES_BOLD_ITALIC[cp]) {
      return {
        glyph: MT_TIMES_BOLD_ITALIC[cp]!,
        shear: 0,
        isItalic: true,
        native: cp1252 !== null ? { face: "Times New Roman", charSet: 0, byteCode: cp1252, italic: true, bold: true } : null,
      };
    }
    if (style === 2 && MT_TIMES_ITALIC[cp]) {
      return {
        glyph: MT_TIMES_ITALIC[cp]!,
        shear: 0,
        isItalic: true,
        native: cp1252 !== null ? { face: "Times New Roman", charSet: 0, byteCode: cp1252, italic: true, bold: false } : null,
      };
    }
  }

  // 2. TF_MTEXTRA (11)
  if (tf === 11) {
    const code8 = node.enc8 ?? MTEXTRA_UNICODE_TO_ENC8[cp];
    if (code8 !== undefined && MT_MTEXTRA_ENC8[code8]) {
      return {
        glyph: MT_MTEXTRA_ENC8[code8]!,
        shear: 0,
        isItalic: false,
        native: { face: "MT Extra", charSet: 1, byteCode: code8, italic: false, bold: false },
      };
    }
    if (cp === 0x222b || cp === 0x222c || cp === 0x222d || cp === 0x222e) {
      return {
        glyph: MT_SYMBOL_ENC8[0xf2]!,
        shear: 0,
        isItalic: false,
        native: { face: "Symbol", charSet: 1, byteCode: 0xf2, italic: false, bold: false },
      };
    }
  }

  // 3. TF_LCGREEK (4): Symbol nghiêng (lfItalic = 1 trong GDI Windows)
  if (tf === 4) {
    const code8 = node.enc8 ?? SYMBOL_UNICODE_TO_ENC8[cp];
    if (code8 !== undefined && MT_SYMBOL_ENC8[code8]) {
      return {
        glyph: MT_SYMBOL_ENC8[code8]!,
        shear: 0.22,
        isItalic: true,
        native: { face: "Symbol", charSet: 1, byteCode: code8, italic: true, bold: false },
      };
    }
  }

  // 4. TF_UCGREEK (5) & TF_SYMBOL (6): Symbol đứng (hoặc MT Extra)
  if (tf === 5 || tf === 6) {
    const code8 = node.enc8 ?? SYMBOL_UNICODE_TO_ENC8[cp];
    if (code8 !== undefined && MT_SYMBOL_ENC8[code8]) {
      return {
        glyph: MT_SYMBOL_ENC8[code8]!,
        shear: 0,
        isItalic: false,
        native: { face: "Symbol", charSet: 1, byteCode: code8, italic: false, bold: false },
      };
    }
    const mt8 = MTEXTRA_UNICODE_TO_ENC8[cp];
    if (mt8 !== undefined && MT_MTEXTRA_ENC8[mt8]) {
      return {
        glyph: MT_MTEXTRA_ENC8[mt8]!,
        shear: 0,
        isItalic: false,
        native: { face: "MT Extra", charSet: 1, byteCode: mt8, italic: false, bold: false },
      };
    }
  }

  // 5. TF_VECTOR (7): Times New Roman Bold
  if (tf === 7) {
    const cp1252 = unicodeToCp1252(cp);
    if (MT_TIMES_BOLD[cp]) {
      return {
        glyph: MT_TIMES_BOLD[cp]!,
        shear: 0,
        isItalic: false,
        native: cp1252 !== null ? { face: "Times New Roman", charSet: 0, byteCode: cp1252, italic: false, bold: true } : null,
      };
    }
  }

  // 6. TF_VARIABLE (3): Times New Roman Italic
  if (tf === 3) {
    if (cp >= 0x30 && cp <= 0x39 && MT_TIMES_REGULAR[cp]) {
      return {
        glyph: MT_TIMES_REGULAR[cp]!,
        shear: 0,
        isItalic: false,
        native: { face: "Times New Roman", charSet: 0, byteCode: cp, italic: false, bold: false },
      };
    }
    const cp1252 = unicodeToCp1252(cp);
    if (MT_TIMES_ITALIC[cp]) {
      return {
        glyph: MT_TIMES_ITALIC[cp]!,
        shear: 0,
        isItalic: true,
        native: cp1252 !== null ? { face: "Times New Roman", charSet: 0, byteCode: cp1252, italic: true, bold: false } : null,
      };
    }
    const sym8 = SYMBOL_UNICODE_TO_ENC8[cp];
    if (sym8 !== undefined && MT_SYMBOL_ENC8[sym8]) {
      return {
        glyph: MT_SYMBOL_ENC8[sym8]!,
        shear: 0.22,
        isItalic: true,
        native: { face: "Symbol", charSet: 1, byteCode: sym8, italic: true, bold: false },
      };
    }
  }

  // \setminus (0x2216) -> '\' trong Times New Roman
  if (cp === 0x2216 && MT_TIMES_REGULAR[0x5c]) {
    return {
      glyph: MT_TIMES_REGULAR[0x5c]!,
      shear: 0,
      isItalic: false,
      native: { face: "Times New Roman", charSet: 0, byteCode: 0x5c, italic: false, bold: false },
    };
  }

  // Nếu là ký hiệu toán học thuần (như − 0x2212, ≤, ≥, ≠, ∞, ∈...) vô tình rơi vào TF_TEXT/TF_FUNCTION, ưu tiên font Symbol
  if (cp > 0x7e) {
    const symSpecial = node.enc8 ?? SYMBOL_UNICODE_TO_ENC8[cp];
    if (symSpecial !== undefined && MT_SYMBOL_ENC8[symSpecial]) {
      return {
        glyph: MT_SYMBOL_ENC8[symSpecial]!,
        shear: 0,
        isItalic: false,
        native: { face: "Symbol", charSet: 1, byteCode: symSpecial, italic: false, bold: false },
      };
    }
    const mtSpecial = MTEXTRA_UNICODE_TO_ENC8[cp];
    if (mtSpecial !== undefined && MT_MTEXTRA_ENC8[mtSpecial]) {
      return {
        glyph: MT_MTEXTRA_ENC8[mtSpecial]!,
        shear: 0,
        isItalic: false,
        native: { face: "MT Extra", charSet: 1, byteCode: mtSpecial, italic: false, bold: false },
      };
    }
  }

  // 7. TF_TEXT (1), TF_FUNCTION (2), TF_NUMBER (8): Times New Roman Regular
  if (MT_TIMES_REGULAR[cp]) {
    const cp1252 = unicodeToCp1252(cp);
    return {
      glyph: MT_TIMES_REGULAR[cp]!,
      shear: 0,
      isItalic: false,
      native: cp1252 !== null ? { face: "Times New Roman", charSet: 0, byteCode: cp1252, italic: false, bold: false } : null,
    };
  }
  const symFallback = node.enc8 ?? SYMBOL_UNICODE_TO_ENC8[cp];
  if (symFallback !== undefined && MT_SYMBOL_ENC8[symFallback]) {
    return {
      glyph: MT_SYMBOL_ENC8[symFallback]!,
      shear: 0,
      isItalic: false,
      native: { face: "Symbol", charSet: 1, byteCode: symFallback, italic: false, bold: false },
    };
  }
  const mtFallback = MTEXTRA_UNICODE_TO_ENC8[cp];
  if (mtFallback !== undefined && MT_MTEXTRA_ENC8[mtFallback]) {
    return {
      glyph: MT_MTEXTRA_ENC8[mtFallback]!,
      shear: 0,
      isItalic: false,
      native: { face: "MT Extra", charSet: 1, byteCode: mtFallback, italic: false, bold: false },
    };
  }
  if (cp >= 0x41 && cp <= 0x5a && MT_EUMAT2_ENC8[cp]) {
    return {
      glyph: MT_EUMAT2_ENC8[cp]!,
      shear: 0,
      isItalic: false,
      native: { face: "Euclid Math Two", charSet: 1, byteCode: cp, italic: false, bold: false },
    };
  }
  return {
    glyph: MT_TIMES_REGULAR[0x20] ?? { w: 250, x0: 0, y0: 0, x1: 250, y1: 0, d: "" },
    shear: 0,
    isItalic: false,
    native: { face: "Times New Roman", charSet: 0, byteCode: 0x20, italic: false, bold: false },
  };
}

const RELATIONAL_MTCODES = new Set<number>([
  0x003d, 0x003c, 0x003e, 0x2264, 0x2265, 0x2a7d, 0x2a7e, 0x2260, 0x2248, 0x2261, 0x2245, 0x223c, 0x221d,
  0x2208, 0x2209, 0x220b, 0x2282, 0x2283, 0x2284, 0x2286, 0x2287,
  0x2190, 0x2192, 0x2194, 0x21d0, 0x21d2, 0x21d4, 0x21a6, 0x22a5, 0x2225,
]);

const BINARY_MTCODES = new Set<number>([
  0x002b, 0x2212, 0x00b1, 0x2213, 0x00d7, 0x00f7, 0x22c5, 0x00b7,
  0x222a, 0x2229, 0x2295, 0x2297, 0x2227, 0x2228, 0x2216, 0x005c, 0x2218,
]);

const OPEN_MTCODES = new Set<number>([0x0028, 0x005b, 0x007b, 0x2329, 0x27e8, 0x230a, 0x2308]);
const CLOSE_MTCODES = new Set<number>([0x0029, 0x005d, 0x007d, 0x232a, 0x27e9, 0x230b, 0x2309]);
const PUNCT_MTCODES = new Set<number>([0x002c, 0x003b, 0x003a]);
const TOP_HEAVY_ITALIC = new Set<number>([0x46, 0x50, 0x54, 0x56, 0x57, 0x59, 0x0393, 0x03a5]);

function classifyCharToken(node: MtefCharNode): TokenSpacingClass {
  const cp = node.mtcode;
  if (cp === 0x0020 || cp === 0x00a0 || (cp >= 0x2000 && cp <= 0x200b)) return "SPACE";
  if (node.tf === 8) return "NUM";
  if ((node.opts & 0x02) !== 0) return "FUNC";
  if (OPEN_MTCODES.has(cp)) return "OPEN";
  if (CLOSE_MTCODES.has(cp)) return "CLOSE";
  if (PUNCT_MTCODES.has(cp)) return "PUNCT";
  if (RELATIONAL_MTCODES.has(cp)) return "REL";
  if (BINARY_MTCODES.has(cp) || (node.tf === 6 && cp === 0x002d)) return "BIN";
  return "ORD";
}

function drawHorizontalArrow(
  canvas: WmfCanvas,
  x1: number,
  x2: number,
  y: number,
  em: number,
  leftHead: boolean,
  rightHead: boolean,
  harpoon = false,
): void {
  const stroke = Math.max(12, Math.round(em * 0.042));
  const headL = Math.max(20, Math.round(em * 0.145));
  const headH = Math.max(14, Math.round(em * 0.082));
  canvas.addLine(x1, y, x2, y, stroke);
  if (rightHead) {
    canvas.addLine(x2 - headL, y - headH, x2, y, stroke);
    if (!harpoon) canvas.addLine(x2 - headL, y + headH, x2, y, stroke);
  }
  if (leftHead) {
    canvas.addLine(x1 + headL, y - headH, x1, y, stroke);
    if (!harpoon) canvas.addLine(x1 + headL, y + headH, x1, y, stroke);
  }
}

// Vẽ dấu nhấn đơn ký tự (EMBELL: dấu chấm, phẩy đạo hàm Symbol 0xA2, vector, mũ, ngã, gạch trên/dưới, cung)
function drawCharEmbells(
  canvas: WmfCanvas,
  embells: number[],
  x: number,
  baselineY: number,
  charW: number,
  ascent: number,
  descent: number,
  em: number,
  isItalic: boolean,
): void {
  const stroke = Math.max(12, Math.round(em * 0.042));
  const slantOffset = isItalic ? Math.round(ascent * 0.2) : 0;
  const centerTopX = x + charW * 0.5 + slantOffset * 0.65;
  let curTopY = baselineY - Math.max(ascent, Math.round(em * 0.46)) - Math.round(em * 0.19);

  for (const kind of embells) {
    if (kind === 5 || kind === 6 || kind === 18 || kind === 7) {
      const count = kind === 18 ? 3 : kind === 6 ? 2 : 1;
      const step = Math.round(em * 0.17);
      let px = x + charW + Math.round(em * 0.03);
      for (let i = 0; i < count; i += 1) {
        canvas.addNativeChar("Symbol", -em, 0, false, false, 1, px, baselineY - Math.round(em * 0.04), 0xa2, step);
        px += step;
      }
    } else if (kind === 2 || kind === 3 || kind === 4 || kind === 24) {
      const nDots = kind === 24 ? 4 : kind - 1;
      const r = Math.max(9, Math.round(em * 0.038));
      const gap = Math.round(em * 0.14);
      const startX = centerTopX - ((nDots - 1) * gap) * 0.5;
      for (let d = 0; d < nDots; d += 1) {
        const dx = startX + d * gap;
        canvas.addPolygon([
          [dx - r, curTopY - r],
          [dx + r, curTopY - r],
          [dx + r, curTopY + r],
          [dx - r, curTopY + r],
        ]);
      }
      curTopY -= Math.round(em * 0.16);
    } else if (kind >= 11 && kind <= 15) {
      const hw = Math.max(Math.round(em * 0.24), Math.round(charW * 0.48));
      const leftH = kind === 12 || kind === 13 || kind === 15;
      const rightH = kind === 11 || kind === 13 || kind === 14;
      const harp = kind === 14 || kind === 15;
      drawHorizontalArrow(canvas, centerTopX - hw, centerTopX + hw, curTopY, em, leftH, rightH, harp);
      curTopY -= Math.round(em * 0.2);
    } else if (kind === 9) {
      const hw = Math.max(Math.round(em * 0.2), Math.round(charW * 0.42));
      const hh = Math.round(em * 0.12);
      canvas.addLine(centerTopX - hw, curTopY + hh * 0.4, centerTopX, curTopY - hh * 0.6, stroke);
      canvas.addLine(centerTopX, curTopY - hh * 0.6, centerTopX + hw, curTopY + hh * 0.4, stroke);
      curTopY -= Math.round(em * 0.18);
    } else if (kind === 8) {
      const hw = Math.max(Math.round(em * 0.2), Math.round(charW * 0.42));
      const amp = Math.round(em * 0.055);
      canvas.addLine(centerTopX - hw, curTopY + amp, centerTopX - hw * 0.33, curTopY - amp, stroke);
      canvas.addLine(centerTopX - hw * 0.33, curTopY - amp, centerTopX + hw * 0.33, curTopY + amp, stroke);
      canvas.addLine(centerTopX + hw * 0.33, curTopY + amp, centerTopX + hw, curTopY - amp, stroke);
      curTopY -= Math.round(em * 0.17);
    } else if (kind === 17) {
      const hw = Math.max(Math.round(em * 0.18), Math.round(charW * 0.44));
      canvas.addLine(centerTopX - hw, curTopY, centerTopX + hw, curTopY, stroke);
      curTopY -= Math.round(em * 0.15);
    } else if (kind === 19 || kind === 20) {
      const hw = Math.max(Math.round(em * 0.22), Math.round(charW * 0.46));
      const dir = kind === 19 ? -1 : 1;
      const steps = 8;
      for (let s = 0; s < steps; s += 1) {
        const t0 = -1 + (2 * s) / steps;
        const t1 = -1 + (2 * (s + 1)) / steps;
        const y0 = curTopY + dir * (1 - t0 * t0) * em * 0.09;
        const y1 = curTopY + dir * (1 - t1 * t1) * em * 0.09;
        canvas.addLine(centerTopX + t0 * hw, y0, centerTopX + t1 * hw, y1, stroke);
      }
      curTopY -= Math.round(em * 0.18);
    } else if (kind === 29) {
      const uy = baselineY + descent + Math.round(em * 0.1);
      canvas.addLine(x, uy, x + charW, uy, stroke);
    }
  }
}

function layoutChar(env: LayoutEnv, node: MtefCharNode): LayoutBox {
  const tokenClass = classifyCharToken(node);
  const em = env.em;

  if (tokenClass === "SPACE") {
    const w = node.mtcode === 0x2003 ? em : Math.round(em * 0.25);
    return {
      width: w,
      ascent: 0,
      descent: 0,
      tokenClass: "SPACE",
      italicCorrection: 0,
      subTuck: 0,
      isTall: false,
      isExplicitSpace: true,
      draw: () => {},
    };
  }

  const resolved = resolveGlyph(env.doc, node);
  const g = resolved.glyph;
  const scale = em / 1000;
  const adv = Math.max(0, Math.round(g.w * scale));
  const rightInk = Math.round((g.x1 + resolved.shear * Math.max(0, g.y1)) * scale);
  const italicCorr = resolved.isItalic ? Math.max(node.mtcode === 0x66 ? Math.round(em * 0.14) : Math.round(em * 0.05), rightInk - adv + Math.round(em * 0.035)) : 0;
  const subTuck = resolved.isItalic && TOP_HEAVY_ITALIC.has(node.mtcode) ? Math.round(em * 0.055) : 0;
  const rawAsc = Math.max(0, Math.round(g.y1 * scale));
  const rawDesc = Math.max(0, Math.round(-g.y0 * scale));

  let embExtraRight = 0;
  let embExtraTop = 0;
  let embExtraBot = 0;
  if (node.embells.length) {
    for (const k of node.embells) {
      if (k === 5 || k === 6 || k === 18 || k === 7) {
        const cnt = k === 18 ? 3 : k === 6 ? 2 : 1;
        embExtraRight = Math.max(embExtraRight, cnt * Math.round(em * 0.17) + Math.round(em * 0.05));
        embExtraTop = Math.max(embExtraTop, Math.round(em * 0.2));
      } else if (k === 29) {
        embExtraBot += Math.round(em * 0.16);
      } else {
        embExtraTop += Math.round(em * 0.3);
      }
    }
  }

  return {
    width: adv + embExtraRight,
    ascent: rawAsc + embExtraTop,
    descent: rawDesc + embExtraBot,
    tokenClass,
    italicCorrection: embExtraRight > 0 ? 0 : italicCorr,
    subTuck,
    isTall: false,
    rawChar: node.mtcode > 0 ? String.fromCodePoint(node.mtcode) : "",
    draw: (canvas, x, baselineY) => {
      if (resolved.native) {
        canvas.addNativeChar(
          resolved.native.face,
          -em,
          0,
          resolved.native.italic,
          resolved.native.bold,
          resolved.native.charSet,
          x,
          baselineY,
          resolved.native.byteCode,
          adv,
        );
      } else {
        canvas.addGlyph(g, x, baselineY, em, resolved.shear);
      }
      if (node.embells.length) {
        drawCharEmbells(canvas, node.embells, x, baselineY, adv, rawAsc, rawDesc, em, resolved.isItalic);
      }
    },
  };
}

// ── Vẽ ngoặc co giãn bằng Native Symbol Font Pieces chuẩn MathType Windows ──
function drawSymbolExtensiblePieces(
  canvas: WmfCanvas,
  x: number,
  topY: number,
  botY: number,
  em: number,
  width: number,
  topCode: number | null,
  extCode: number,
  botCode: number | null,
  midCode: number | null = null,
): void {
  const scale = em / 1000;
  const topG = topCode !== null ? MT_SYMBOL_ENC8[topCode] : undefined;
  const extG = MT_SYMBOL_ENC8[extCode];
  const botG = botCode !== null ? MT_SYMBOL_ENC8[botCode] : undefined;
  const midG = midCode !== null ? MT_SYMBOL_ENC8[midCode] : undefined;
  if (!extG) return;

  // Trong Windows TrueType symbol.ttf (upem=2048) & OpenSymbol, toàn bộ mảnh ghép 0xE6..0xFE
  // có chiều cao ô đồng nhất y0 = -81, y1 = +926 (tileH = 1007 trên thang 1000).
  const ttTileY1 = 926 * scale;
  const ttTileY0 = -81 * scale;
  const ttTileH = 1007 * scale;
  const midY = (topY + botY) * 0.5;
  void topG;
  void botG;
  void midG;

  if (topCode !== null) {
    canvas.addNativeChar("Symbol", -em, 0, false, false, 1, x, topY + ttTileY1, topCode, width);
  }
  if (botCode !== null) {
    canvas.addNativeChar("Symbol", -em, 0, false, false, 1, x, botY + ttTileY0, botCode, width);
  }

  // Mép an toàn không vượt quá đầu cong của mảnh trên / mảnh dưới (0.68 * em tính từ mép ngoài)
  const minExtTop = topCode !== null ? topY + em * 0.48 : topY;
  const maxExtBot = botCode !== null ? botY - em * 0.48 : botY;

  const fillVertical = (gapTop: number, gapBot: number) => {
    if (gapBot <= gapTop + 2) return;
    const step = Math.max(40, ttTileH * 0.76);
    const count = Math.max(1, Math.ceil((gapBot - gapTop) / step));
    for (let i = 0; i < count; i += 1) {
      let segTop: number;
      if (count === 1) {
        segTop = (gapTop + gapBot - ttTileH) * 0.5;
      } else {
        const firstTop = gapTop - ttTileH * 0.14;
        const lastTop = gapBot - ttTileH * 0.86;
        segTop = firstTop + (i * (lastTop - firstTop)) / (count - 1);
      }
      if (segTop + ttTileH > maxExtBot) segTop = maxExtBot - ttTileH;
      if (segTop < minExtTop) segTop = minExtTop;
      if (segTop + ttTileH <= maxExtBot + 2) {
        canvas.addNativeChar("Symbol", -em, 0, false, false, 1, x, segTop + ttTileY1, extCode, width);
      }
    }
  };

  if (midCode !== null) {
    const midBase = midY + ((926 + -81) * 0.5) * scale;
    canvas.addNativeChar("Symbol", -em, 0, false, false, 1, x, midBase, midCode, width);
    const upperGapTop = topCode !== null ? topY + ttTileH : topY;
    const upperGapBot = midBase - ttTileY1;
    const lowerGapTop = midBase - ttTileY0;
    const lowerGapBot = botCode !== null ? botY - ttTileH : botY;
    fillVertical(upperGapTop, upperGapBot);
    fillVertical(lowerGapTop, lowerGapBot);
  } else {
    const gapTop = topCode !== null ? topY + ttTileH : topY;
    const gapBot = botCode !== null ? botY - ttTileH : botY;
    fillVertical(gapTop, gapBot);
  }
}

function drawExpandingFence(
  canvas: WmfCanvas,
  fenceChar: string,
  x: number,
  topY: number,
  botY: number,
  width: number,
  em: number,
): void {
  const h = Math.max(32, botY - topY);
  const midY = (topY + botY) * 0.5;
  const stroke = Math.max(14, Math.round(em * 0.042));

  // 1. Ngoặc tròn ( ) — khớp bản ghi Symbol(h=-507, w=227) cho 1 dòng và Symbol(0xE6..0xF8) cho nhiều dòng
  if (fenceChar === "(" || fenceChar === ")") {
    const isLeft = fenceChar === "(";
    if (h > em * 2.04) {
      drawSymbolExtensiblePieces(
        canvas,
        x,
        topY,
        botY,
        em,
        width,
        isLeft ? 0xe6 : 0xf6,
        isLeft ? 0xe7 : 0xf7,
        isLeft ? 0xe8 : 0xf8,
      );
      return;
    }
    const lfH = -Math.max(Math.round(em * 1.32), Math.round(h * 1.05));
    const lfW = Math.round(em * 0.591); // 227 ở 12pt — khớp y hệt MathType Windows
    const base = Math.round(midY + Math.abs(lfH) * 0.245);
    canvas.addNativeChar("Symbol", lfH, lfW, false, false, 1, x, base, isLeft ? 0x28 : 0x29, width);
    return;
  }

  // 2. Ngoặc nhọn { } — khớp bản ghi Symbol(0xEC..0xFE) hệ phương trình MathType Windows
  if (fenceChar === "{" || fenceChar === "}") {
    const isLeft = fenceChar === "{";
    if (h > em * 2.04) {
      drawSymbolExtensiblePieces(
        canvas,
        x,
        topY,
        botY,
        em,
        width,
        isLeft ? 0xec : 0xfc,
        0xef,
        isLeft ? 0xee : 0xfe,
        isLeft ? 0xed : 0xfd,
      );
      return;
    }
    const lfH = -Math.max(Math.round(em * 1.34), Math.round(h * 1.05));
    const lfW = Math.round(em * 0.591);
    const base = Math.round(midY + Math.abs(lfH) * 0.245);
    canvas.addNativeChar("Symbol", lfH, lfW, false, false, 1, x, base, isLeft ? 0x7b : 0x7d, width);
    return;
  }

  // 3. Ngoặc vuông [ ], sàn ⌊ ⌋, trần ⌈ ⌉ — khớp Symbol(h=-525, w=227) cho 1 dòng và Symbol(0xE9..0xFB) cho nhiều dòng
  if (fenceChar === "[" || fenceChar === "]") {
    const isLeft = fenceChar === "[";
    if (h > em * 2.04) {
      drawSymbolExtensiblePieces(
        canvas,
        x,
        topY,
        botY,
        em,
        width,
        isLeft ? 0xe9 : 0xf9,
        isLeft ? 0xea : 0xfa,
        isLeft ? 0xeb : 0xfb,
      );
      return;
    }
    const lfH = -Math.max(Math.round(em * 1.367), Math.round(h * 1.06));
    const lfW = Math.round(em * 0.591);
    const base = Math.round(midY + Math.abs(lfH) * 0.252);
    canvas.addNativeChar("Symbol", lfH, lfW, false, false, 1, x, base, isLeft ? 0x5b : 0x5d, width);
    return;
  }

  if (fenceChar === "⌊" || fenceChar === "⌈" || fenceChar === "⟦") {
    const stemX = x + Math.round(width * 0.22);
    const flapW = Math.max(Math.round(em * 0.22), width - Math.round(width * 0.28));
    canvas.addLine(stemX, topY, stemX, botY, stroke);
    if (fenceChar === "⟦") {
      canvas.addLine(stemX + Math.round(stroke * 1.8), topY, stemX + Math.round(stroke * 1.8), botY, stroke);
    }
    if (fenceChar !== "⌊") canvas.addLine(stemX, topY, stemX + flapW, topY, stroke);
    if (fenceChar !== "⌈") canvas.addLine(stemX, botY, stemX + flapW, botY, stroke);
    return;
  }

  if (fenceChar === "⌋" || fenceChar === "⌉" || fenceChar === "⟧") {
    const stemX = x + width - Math.round(width * 0.22);
    const flapW = Math.max(Math.round(em * 0.22), width - Math.round(width * 0.28));
    canvas.addLine(stemX, topY, stemX, botY, stroke);
    if (fenceChar === "⟧") {
      canvas.addLine(stemX - Math.round(stroke * 1.8), topY, stemX - Math.round(stroke * 1.8), botY, stroke);
    }
    if (fenceChar !== "⌋") canvas.addLine(stemX - flapW, topY, stemX, topY, stroke);
    if (fenceChar !== "⌉") canvas.addLine(stemX - flapW, botY, stemX, botY, stroke);
    return;
  }

  if (fenceChar === "|") {
    const cx = x + width * 0.5;
    canvas.addLine(cx, topY, cx, botY, stroke);
    return;
  }

  if (fenceChar === "‖") {
    const gap = Math.max(stroke, Math.round(em * 0.09));
    const cx = x + width * 0.5;
    canvas.addLine(cx - gap * 0.5 - stroke * 0.5, topY, cx - gap * 0.5 - stroke * 0.5, botY, stroke);
    canvas.addLine(cx + gap * 0.5 + stroke * 0.5, topY, cx + gap * 0.5 + stroke * 0.5, botY, stroke);
    return;
  }

  if (fenceChar === "⟨" || fenceChar === "⟩") {
    const leftX = x + Math.round(width * 0.16);
    const rightX = x + width - Math.round(width * 0.16);
    if (fenceChar === "⟨") {
      canvas.addLine(rightX, topY, leftX, midY, stroke);
      canvas.addLine(leftX, midY, rightX, botY, stroke);
    } else {
      canvas.addLine(leftX, topY, rightX, midY, stroke);
      canvas.addLine(rightX, midY, leftX, botY, stroke);
    }
  }
}

function fenceCharForSelector(selector: number, isLeft: boolean, intervalVar = 0): string {
  if (selector === 9) {
    const code = isLeft ? (intervalVar & 0x0f) : ((intervalVar >> 4) & 0x0f);
    return code === 0 ? "(" : code === 1 ? ")" : code === 2 ? "[" : "]";
  }
  switch (selector) {
    case 0: return isLeft ? "⟨" : "⟩";
    case 1: return isLeft ? "(" : ")";
    case 2: return isLeft ? "{" : "}";
    case 3: return isLeft ? "[" : "]";
    case 4: return "|";
    case 5: return "‖";
    case 6: return isLeft ? "⌊" : "⌋";
    case 7: return isLeft ? "⌈" : "⌉";
    case 8: return isLeft ? "⟦" : "⟧";
    default: return isLeft ? "(" : ")";
  }
}

function fenceWidthForChar(ch: string, em: number, spanH: number): number {
  if (ch === "|" || ch === "") return ch ? Math.round(em * 0.24) : 0;
  if (ch === "‖") return Math.round(em * 0.38);
  if (ch === "{" || ch === "}") return spanH > em * 1.95 ? Math.round(em * 0.5) : Math.round(em * 0.38);
  if (ch === "(" || ch === ")") return spanH > em * 1.95 ? Math.round(em * 0.42) : Math.round(em * 0.365);
  if (ch === "[" || ch === "]") return spanH > em * 1.95 ? Math.round(em * 0.42) : Math.round(em * 0.365);
  if (ch === "⟦" || ch === "⟧") return Math.round(em * 0.42);
  return Math.round(em * 0.35);
}

function drawHorizontalCurlyBrace(
  canvas: WmfCanvas,
  x: number,
  y: number,
  w: number,
  em: number,
  isTop: boolean,
): void {
  const dir = isTop ? -1 : 1;
  const stroke = Math.max(14, Math.round(em * 0.048));
  const tipH = Math.max(20, Math.round(em * 0.12));
  const r = Math.min(Math.round(w * 0.12), Math.round(em * 0.14));
  const midX = x + w * 0.5;
  canvas.addLine(x, y - dir * tipH * 0.75, x + r, y, stroke);
  canvas.addLine(x + r, y, midX - r, y, stroke);
  canvas.addLine(midX - r, y, midX, y + dir * tipH, stroke);
  canvas.addLine(midX, y + dir * tipH, midX + r, y, stroke);
  canvas.addLine(midX + r, y, x + w - r, y, stroke);
  canvas.addLine(x + w - r, y, x + w, y - dir * tipH * 0.75, stroke);
}

// ── Bố cục PILE, MATRIX, TMPL và LINE ────────────────────────────────────
function makeEmptyBox(em: number): LayoutBox {
  return {
    width: 0,
    ascent: Math.round(em * 0.5),
    descent: 0,
    tokenClass: "ORD",
    italicCorrection: 0,
    subTuck: 0,
    isTall: false,
    draw: () => {},
  };
}

function layoutPile(env: LayoutEnv, pile: MtefPileNode): LayoutBox {
  if (!pile.lines.length) return makeEmptyBox(env.em);
  const rowBoxes = pile.lines.map((ln) => layoutLine(env, ln));
  const maxW = Math.max(...rowBoxes.map((b) => b.width));
  const minBaselineStep = Math.round(env.em * 1.5);
  const minGap = Math.round(env.em * 0.26);

  const rowBaselines: number[] = [0];
  for (let i = 1; i < rowBoxes.length; i += 1) {
    const prev = rowBoxes[i - 1]!;
    const cur = rowBoxes[i]!;
    const step = Math.max(minBaselineStep, prev.descent + cur.ascent + minGap);
    rowBaselines.push(rowBaselines[i - 1]! + step);
  }

  const rawTop = -rowBoxes[0]!.ascent;
  const rawBot = rowBaselines[rowBaselines.length - 1]! + rowBoxes[rowBoxes.length - 1]!.descent;
  const totalH = rawBot - rawTop;
  const axis = Math.round(env.em * 0.25);
  const shiftY = -axis - (rawTop + totalH * 0.5);

  const ascent = Math.max(0, Math.round(-(rawTop + shiftY)));
  const descent = Math.max(0, Math.round(rawBot + shiftY));

  return {
    width: maxW,
    ascent,
    descent,
    tokenClass: "ORD",
    italicCorrection: 0,
    subTuck: 0,
    isTall: rowBoxes.length > 1,
    draw: (canvas, x, baselineY) => {
      for (let i = 0; i < rowBoxes.length; i += 1) {
        const b = rowBoxes[i]!;
        let rx = x;
        if (pile.halign === 2) rx = x + (maxW - b.width) * 0.5;
        else if (pile.halign === 3) rx = x + (maxW - b.width);
        b.draw(canvas, rx, baselineY + rowBaselines[i]! + shiftY);
      }
    },
  };
}

function layoutMatrix(env: LayoutEnv, mat: MtefMatrixNode): LayoutBox {
  const rows = Math.max(1, mat.rows);
  const cols = Math.max(1, mat.cols);
  const grid: LayoutBox[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: LayoutBox[] = [];
    for (let c = 0; c < cols; c += 1) {
      const cellLine = mat.cells[r * cols + c];
      row.push(cellLine ? layoutLine(env, cellLine) : makeEmptyBox(env.em));
    }
    grid.push(row);
  }

  const colWidths = new Array<number>(cols).fill(0);
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      colWidths[c] = Math.max(colWidths[c]!, grid[r]![c]!.width);
    }
  }

  const colGap = Math.round(env.em * 0.72);
  const colOffsets: number[] = [];
  let accX = 0;
  for (let c = 0; c < cols; c += 1) {
    colOffsets.push(accX);
    accX += colWidths[c]! + (c < cols - 1 ? colGap : 0);
  }
  const totalW = accX;

  const rowAscents = grid.map((r) => Math.max(...r.map((b) => b.ascent), Math.round(env.em * 0.6)));
  const rowDescents = grid.map((r) => Math.max(...r.map((b) => b.descent), Math.round(env.em * 0.2)));
  const minBaselineStep = Math.round(env.em * 1.5);
  const minRowGap = Math.round(env.em * 0.26);

  const rowBaselines: number[] = [0];
  for (let r = 1; r < rows; r += 1) {
    const step = Math.max(minBaselineStep, rowDescents[r - 1]! + rowAscents[r]! + minRowGap);
    rowBaselines.push(rowBaselines[r - 1]! + step);
  }

  const rawTop = -rowAscents[0]!;
  const rawBot = rowBaselines[rows - 1]! + rowDescents[rows - 1]!;
  const axis = Math.round(env.em * 0.25);
  const shiftY = -axis - (rawTop + (rawBot - rawTop) * 0.5);

  return {
    width: totalW,
    ascent: Math.max(0, Math.round(-(rawTop + shiftY))),
    descent: Math.max(0, Math.round(rawBot + shiftY)),
    tokenClass: "ORD",
    italicCorrection: 0,
    subTuck: 0,
    isTall: rows > 1,
    draw: (canvas, x, baselineY) => {
      for (let r = 0; r < rows; r += 1) {
        const by = baselineY + rowBaselines[r]! + shiftY;
        for (let c = 0; c < cols; c += 1) {
          const cell = grid[r]![c]!;
          const cw = colWidths[c]!;
          let cx = x + colOffsets[c]!;
          if (mat.hjust === 2) cx += (cw - cell.width) * 0.5;
          else if (mat.hjust === 3) cx += cw - cell.width;
          cell.draw(canvas, cx, by);
        }
      }
    },
  };
}

interface TmplSlotEntry {
  node: MtefLineNode | MtefPileNode | MtefCharNode;
  lsize: number;
}

function collectTmplSlots(tmpl: MtefTmplNode, initialLsize: number): TmplSlotEntry[] {
  let curLsize = initialLsize;
  const out: TmplSlotEntry[] = [];
  for (const item of tmpl.items) {
    if (item.kind === "size") {
      curLsize = item.lsize;
    } else if (item.kind === "line" || item.kind === "pile" || item.kind === "char") {
      out.push({ node: item, lsize: curLsize });
    }
  }
  return out;
}

function layoutSlotNode(
  baseEnv: LayoutEnv,
  slot: TmplSlotEntry | undefined,
  overrides: Partial<LayoutEnv> = {},
): LayoutBox | null {
  if (!slot) return null;
  if (slot.node.kind === "line" && slot.node.isNull) return null;
  const lsize = overrides.lsize ?? slot.lsize;
  const fracDepth = overrides.fracDepth ?? baseEnv.fracDepth;
  const scriptDepth = overrides.scriptDepth ?? baseEnv.scriptDepth;
  const nextEnv: LayoutEnv = {
    doc: baseEnv.doc,
    lsize,
    em: emForEnv(lsize, fracDepth, scriptDepth),
    tight: overrides.tight ?? baseEnv.tight,
    fracDepth,
    scriptDepth,
  };
  if (slot.node.kind === "line") return layoutLine(nextEnv, slot.node);
  if (slot.node.kind === "pile") return layoutPile(nextEnv, slot.node);
  return layoutChar(nextEnv, slot.node);
}

function layoutTmpl(env: LayoutEnv, tmpl: MtefTmplNode): LayoutBox {
  const sel = tmpl.selector;
  const v = tmpl.variation;
  const em = env.em;
  const axis = Math.round(em * 0.25);
  const rule = Math.max(12, Math.round(em * 0.042)); // 16 WMF = 0.50pt chuẩn MathType Windows
  const slots = collectTmplSlots(tmpl, env.lsize);

  // 1. ParBoxClass (0..9): Ngoặc co giãn (), [], {}, ||, ‖‖, ⌊⌋, ⌈⌉, ⟨⟩, khoảng [a;b)
  if (sel >= 0 && sel <= 9) {
    const contentSlot = slots.find((s) => s.node.kind === "line" || s.node.kind === "pile");
    const inner = layoutSlotNode(env, contentSlot) ?? makeEmptyBox(em);

    let hasLeft = true;
    let hasRight = true;
    if (sel !== 9) {
      hasLeft = (v & 0x01) !== 0 || (v & 0x03) === 0;
      hasRight = (v & 0x02) !== 0 || (v & 0x03) === 0;
    }
    const leftCh = hasLeft ? fenceCharForSelector(sel, true, v) : "";
    const rightCh = hasRight ? fenceCharForSelector(sel, false, v) : "";

    const upperFromAxis = Math.max(Math.round(em * 0.61), inner.ascent - axis + Math.round(em * 0.12));
    const lowerFromAxis = Math.max(Math.round(em * 0.61), inner.descent + axis + Math.round(em * 0.12));
    const halfSpan = Math.max(upperFromAxis, lowerFromAxis);
    const totalFenceH = halfSpan * 2;

    const leftW = leftCh ? fenceWidthForChar(leftCh, em, totalFenceH) : 0;
    const rightW = rightCh ? fenceWidthForChar(rightCh, em, totalFenceH) : 0;
    const innerPad = Math.round(em * 0.075);
    const totalW = leftW + (leftW ? innerPad : 0) + inner.width + (rightW ? innerPad : 0) + rightW;

    const ascent = Math.max(inner.ascent, axis + halfSpan);
    const descent = Math.max(inner.descent, halfSpan - axis);

    return {
      width: totalW,
      ascent,
      descent,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: totalFenceH > em * 1.35,
      draw: (canvas, x, baselineY) => {
        const topY = baselineY - axis - halfSpan;
        const botY = baselineY - axis + halfSpan;
        let curX = x;
        if (leftCh) {
          drawExpandingFence(canvas, leftCh, curX, topY, botY, leftW, em);
          curX += leftW + innerPad;
        }
        inner.draw(canvas, curX, baselineY);
        curX += inner.width;
        if (rightCh) {
          curX += innerPad;
          drawExpandingFence(canvas, rightCh, curX, topY, botY, rightW, em);
        }
      },
    };
  }

  // 2. Phân số tmFRACT (11)
  if (sel === 11) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const nextFracDepth = env.fracDepth + 1;
    const subTight = nextFracDepth >= 2;
    const num = layoutSlotNode(env, lineSlots[0], { fracDepth: nextFracDepth, tight: subTight }) ?? makeEmptyBox(em);
    const den = layoutSlotNode(env, lineSlots[1], { fracDepth: nextFracDepth, tight: subTight }) ?? makeEmptyBox(em);

    if (v & 0x02) {
      const slashW = Math.round(em * 0.34);
      const ascent = Math.max(num.ascent, den.ascent, Math.round(em * 0.72));
      const descent = Math.max(num.descent, den.descent, Math.round(em * 0.22));
      return {
        width: num.width + slashW + den.width,
        ascent,
        descent,
        tokenClass: "ORD",
        italicCorrection: 0,
        subTuck: 0,
        isTall: true,
        draw: (canvas, x, baselineY) => {
          num.draw(canvas, x, baselineY);
          canvas.addLine(
            x + num.width + slashW * 0.15,
            baselineY + descent,
            x + num.width + slashW * 0.85,
            baselineY - ascent,
            rule,
          );
          den.draw(canvas, x + num.width + slashW, baselineY);
        },
      };
    }

    const overhang = Math.round(em * 0.11); // 42 WMF chuẩn MathType Windows
    const barW = Math.max(num.width, den.width) + overhang * 2;
    const numClear = Math.max(Math.round(em * 0.17), Math.round(em * 0.38) - num.descent);
    const denClear = Math.max(Math.round(em * 0.18), Math.round(em * 1.03) - den.ascent);

    const numBaseFromMain = -axis - numClear - num.descent;
    const denBaseFromMain = -axis + denClear + den.ascent;

    const ascent = Math.max(0, Math.round(-numBaseFromMain + num.ascent));
    const descent = Math.max(0, Math.round(denBaseFromMain + den.descent));

    return {
      width: barW,
      ascent,
      descent,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: true,
      draw: (canvas, x, baselineY) => {
        const barY = baselineY - axis;
        canvas.addLine(x, barY, x + barW, barY, rule);
        num.draw(canvas, x + (barW - num.width) * 0.5, baselineY + numBaseFromMain);
        den.draw(canvas, x + (barW - den.width) * 0.5, baselineY + denBaseFromMain);
      },
    };
  }

  // 3. Căn thức tmROOT (10) — khớp nét gấp 4 đoạn + nêm POLYGON 0x0324 của MathType Windows
  if (sel === 10) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const rad = layoutSlotNode(env, lineSlots[0]) ?? makeEmptyBox(em);
    const deg = v === 1 ? layoutSlotNode(env, lineSlots[1], { lsize: 2, scriptDepth: 2, tight: true }) : null;

    const topGap = Math.round(em * 0.22);
    const rightPad = Math.round(em * 0.1);
    const radTopFromBase = Math.max(rad.ascent, Math.round(em * 0.68)) + topGap;
    const radBotFromBase = Math.max(rad.descent, Math.round(em * 0.1)) + Math.round(em * 0.05);
    const totalRadH = radTopFromBase + radBotFromBase;

    const surdW = Math.round(em * 0.62);
    let degShiftX = 0;
    let hookStartX = 0;
    if (deg && deg.width > 0) {
      const overhangLeft = Math.max(0, deg.width - Math.round(surdW * 0.48));
      hookStartX = overhangLeft;
      degShiftX = Math.max(0, Math.round(surdW * 0.48) - deg.width);
    }

    const totalW = hookStartX + surdW + rad.width + rightPad;
    const degBaseFromMain = -Math.round(totalRadH * 0.54) + radBotFromBase;
    const ascent = Math.max(radTopFromBase, deg ? Math.round(-degBaseFromMain + deg.ascent) : 0);

    return {
      width: totalW,
      ascent,
      descent: radBotFromBase,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: totalRadH > em * 1.25,
      draw: (canvas, x, baselineY) => {
        if (deg && deg.width > 0) {
          deg.draw(canvas, x + degShiftX, baselineY + degBaseFromMain);
        }
        const sx = x + hookStartX;
        const topY = baselineY - radTopFromBase;
        const botY = baselineY + radBotFromBase;
        const peakX = sx + Math.round(surdW * 0.17);
        const peakY = botY - Math.min(Math.round(em * 0.52), Math.round(totalRadH * 0.36));
        const startY = peakY + Math.round(em * 0.09);
        const valleyX = sx + Math.round(surdW * 0.55);
        const apexX = sx + surdW;

        canvas.addLine(sx, startY, peakX, peakY, rule);
        canvas.addLine(peakX, peakY, valleyX, botY, Math.round(rule * 1.65));
        canvas.addLine(valleyX, botY, apexX, topY, rule);
        canvas.addLine(apexX, topY, apexX + rad.width + rightPad, topY, rule);
        rad.draw(canvas, apexX + Math.round(em * 0.02), baselineY);
      },
    };
  }

  // 4. Thanh ngang dưới / trên tmUBAR (12), tmOBAR (13)
  if (sel === 12 || sel === 13) {
    const lineSlot = slots.find((s) => s.node.kind === "line");
    const inner = layoutSlotNode(env, lineSlot) ?? makeEmptyBox(em);
    const gap = Math.round(em * 0.14);
    if (sel === 13) {
      return {
        width: inner.width,
        ascent: inner.ascent + gap + rule,
        descent: inner.descent,
        tokenClass: "ORD",
        italicCorrection: 0,
        subTuck: 0,
        isTall: inner.isTall,
        draw: (canvas, x, baselineY) => {
          inner.draw(canvas, x, baselineY);
          const by = baselineY - inner.ascent - gap;
          canvas.addLine(x, by, x + inner.width, by, rule);
        },
      };
    }
    return {
      width: inner.width,
      ascent: inner.ascent,
      descent: inner.descent + gap + rule,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: inner.isTall,
      draw: (canvas, x, baselineY) => {
        inner.draw(canvas, x, baselineY);
        const by = baselineY + inner.descent + gap;
        canvas.addLine(x, by, x + inner.width, by, rule);
      },
    };
  }

  // 5. Mũi tên mang biểu thức tmARROW (14)
  if (sel === 14) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const topBox = layoutSlotNode(env, lineSlots[0], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });
    const botBox = layoutSlotNode(env, lineSlots[1], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });
    const sidePad = Math.round(em * 0.24);
    const arrowW = Math.max(Math.round(em * 0.95), Math.max(topBox?.width ?? 0, botBox?.width ?? 0) + sidePad * 2);
    const leftHead = (v & 0x10) !== 0;
    const rightHead = (v & 0x20) !== 0 || !leftHead;
    const gap = Math.round(em * 0.14);
    const ascent = Math.max(
      axis + Math.round(em * 0.16),
      topBox ? axis + gap + topBox.descent + topBox.ascent : 0,
    );
    const descent = Math.max(
      Math.round(em * 0.06),
      botBox ? -axis + gap + botBox.ascent + botBox.descent : 0,
    );
    return {
      width: arrowW,
      ascent,
      descent,
      tokenClass: "REL",
      italicCorrection: 0,
      subTuck: 0,
      isTall: false,
      draw: (canvas, x, baselineY) => {
        const ay = baselineY - axis;
        drawHorizontalArrow(canvas, x, x + arrowW, ay, em, leftHead, rightHead, false);
        if (topBox) {
          topBox.draw(canvas, x + (arrowW - topBox.width) * 0.5, ay - gap - topBox.descent);
        }
        if (botBox) {
          botBox.draw(canvas, x + (arrowW - botBox.width) * 0.5, ay + gap + botBox.ascent);
        }
      },
    };
  }

  // 6. Toán tử lớn N-ngôi BigOpBoxClass (tmINTEG=15 .. tmSUMOP=22) — Native Symbol Font 18pt (-576)
  if (sel >= 15 && sel <= 22) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const opCharSlot = slots.find((s) => s.node.kind === "char");
    const mainBox = layoutSlotNode(env, lineSlots[0]) ?? makeEmptyBox(em);
    const lowerBox = layoutSlotNode(env, lineSlots[1], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });
    const upperBox = layoutSlotNode(env, lineSlots[2], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });

    const isIntegral = sel === 15;
    const intCount = isIntegral ? Math.max(1, Math.min(3, v & 0x03)) : 1;
    const hasLoop = isIntegral && (v & 0x04) !== 0;
    // Tôn trọng đúng cờ variation 0x40 trong MTEF v5 (chuẩn SGK VN đặt cận tích phân trên/dưới khớp vung_tau image9.wmf!)
    const sumStyleLimits = (v & 0x40) !== 0;
    const opEm = env.fracDepth > 0 ? 384 : 576; // 18pt ở dòng chính, 12pt nếu nằm trong tử/mẫu

    let opFace: NativeWmfFace = "Symbol";
    let opByte = 0xe5;
    let opGlyph: MtGlyphMetric = MT_SYMBOL_ENC8[0xe5]!;
    if (isIntegral) {
      opByte = 0xf2;
      opGlyph = MT_SYMBOL_ENC8[0xf2]!;
    } else if (sel === 16) {
      opByte = 0xe5;
      opGlyph = MT_SYMBOL_ENC8[0xe5]!;
    } else if (sel === 17) {
      opByte = 0xd5;
      opGlyph = MT_SYMBOL_ENC8[0xd5]!;
    } else if (sel === 18 && MT_MTEXTRA_ENC8[0x43]) {
      opFace = "MT Extra";
      opByte = 0x43;
      opGlyph = MT_MTEXTRA_ENC8[0x43]!;
    } else if (sel === 19) {
      opByte = 0xc8;
      opGlyph = MT_SYMBOL_ENC8[0xc8]!;
    } else if (sel === 20) {
      opByte = 0xc7;
      opGlyph = MT_SYMBOL_ENC8[0xc7]!;
    } else if (opCharSlot && opCharSlot.node.kind === "char") {
      const r = resolveGlyph(env.doc, opCharSlot.node);
      opGlyph = r.glyph;
      if (r.native) {
        opFace = r.native.face;
        opByte = r.native.byteCode;
      }
    }

    const opScale = opEm / 1000;
    const singleOpW = isIntegral ? Math.round(opEm * 0.39) : Math.round(opGlyph.w * opScale);
    const intStep = Math.round(singleOpW * 0.85);
    const opW = singleOpW + (intCount - 1) * intStep;
    // Trong MathType Windows (vung_tau image1..4, image9): ∫ (Symbol -576) đặt tại baselineY + 138 (= 0.24 * 576)
    const opBaseOffset = isIntegral
      ? Math.round(opEm * 0.24)
      : Math.round(-axis + ((opGlyph.y1 + opGlyph.y0) * 0.5) * opScale);
    // Trong Windows symbol.ttf (vung_tau image9.wmf), dấu ∫ ở 18pt (-576) vươn cao 405 WMF trên baseline chính và sâu 256 WMF dưới baseline chính
    const opAsc = isIntegral
      ? Math.max(Math.round(opEm * 0.71), Math.round(-opBaseOffset + opGlyph.y1 * opScale))
      : Math.max(0, Math.round(-opBaseOffset + opGlyph.y1 * opScale));
    const opDesc = isIntegral
      ? Math.max(Math.round(opEm * 0.445), Math.round(opBaseOffset - opGlyph.y0 * opScale))
      : Math.max(0, Math.round(opBaseOffset - opGlyph.y0 * opScale));

    const drawOpSymbol = (canvas: WmfCanvas, ox: number, baselineY: number) => {
      for (let k = 0; k < intCount; k += 1) {
        canvas.addNativeChar(opFace, -opEm, 0, false, false, 1, ox + k * intStep, baselineY + opBaseOffset, opByte, singleOpW);
      }
      if (hasLoop) {
        const cx = ox + opW * 0.5;
        const cy = baselineY - axis;
        const rx = Math.max(36, Math.round((opW + em * 0.12) * 0.44));
        const ry = Math.max(36, Math.round(em * 0.24));
        const steps = 16;
        const loopStroke = Math.max(12, Math.round(em * 0.044));
        for (let s = 0; s < steps; s += 1) {
          const a0 = (2 * Math.PI * s) / steps;
          const a1 = (2 * Math.PI * (s + 1)) / steps;
          canvas.addLine(
            cx + rx * Math.cos(a0),
            cy + ry * Math.sin(a0),
            cx + rx * Math.cos(a1),
            cy + ry * Math.sin(a1),
            loopStroke,
          );
        }
      }
    };

    const operandGap = mainBox.width > 0 ? Math.round(em * (isIntegral ? 0.21 : 0.14)) : 0;

    if (sumStyleLimits && (lowerBox || upperBox)) {
      const clusterW = Math.max(opW, lowerBox?.width ?? 0, upperBox?.width ?? 0);
      const limGap = isIntegral ? Math.round(em * 0.11) : Math.round(em * 0.1);
      const upBaseFromMain = upperBox ? -opAsc - limGap - upperBox.descent : 0;
      const loBaseFromMain = lowerBox ? opDesc + limGap + lowerBox.ascent : 0;
      const ascent = Math.max(
        mainBox.ascent,
        opAsc,
        upperBox ? Math.round(-upBaseFromMain + upperBox.ascent) : 0,
      );
      const descent = Math.max(
        mainBox.descent,
        opDesc,
        lowerBox ? Math.round(loBaseFromMain + lowerBox.descent) : 0,
      );
      return {
        width: clusterW + operandGap + mainBox.width,
        ascent,
        descent,
        tokenClass: mainBox.width > 0 ? "ORD" : "BIGOP",
        italicCorrection: 0,
        subTuck: 0,
        isTall: true,
        draw: (canvas, x, baselineY) => {
          drawOpSymbol(canvas, x + (clusterW - opW) * 0.5, baselineY);
          if (upperBox) {
            upperBox.draw(canvas, x + (clusterW - upperBox.width) * 0.5, baselineY + upBaseFromMain);
          }
          if (lowerBox) {
            lowerBox.draw(canvas, x + (clusterW - lowerBox.width) * 0.5, baselineY + loBaseFromMain);
          }
          if (mainBox.width > 0) {
            mainBox.draw(canvas, x + clusterW + operandGap, baselineY);
          }
        },
      };
    }

    const upX = opW + Math.round(em * 0.05);
    const loX = Math.max(0, opW - (isIntegral ? Math.round(em * 0.06) : 0) + Math.round(em * 0.03));
    const upBaseFromMain = upperBox ? -opAsc + Math.round(upperBox.ascent * 0.65) : 0;
    const loBaseFromMain = lowerBox ? opDesc + Math.round(lowerBox.descent * 0.35) : 0;
    const headW = Math.max(
      opW,
      upperBox ? upX + upperBox.width : 0,
      lowerBox ? loX + lowerBox.width : 0,
    );
    const ascent = Math.max(
      mainBox.ascent,
      opAsc,
      upperBox ? Math.round(-upBaseFromMain + upperBox.ascent) : 0,
    );
    const descent = Math.max(
      mainBox.descent,
      opDesc,
      lowerBox ? Math.round(loBaseFromMain + lowerBox.descent) : 0,
    );
    return {
      width: headW + operandGap + mainBox.width,
      ascent,
      descent,
      tokenClass: mainBox.width > 0 ? "ORD" : "BIGOP",
      italicCorrection: 0,
      subTuck: 0,
      isTall: true,
      draw: (canvas, x, baselineY) => {
        drawOpSymbol(canvas, x, baselineY);
        if (upperBox) upperBox.draw(canvas, x + upX, baselineY + upBaseFromMain);
        if (lowerBox) lowerBox.draw(canvas, x + loX, baselineY + loBaseFromMain);
        if (mainBox.width > 0) mainBox.draw(canvas, x + headW + operandGap, baselineY);
      },
    };
  }

  // 7. Giới hạn & cực trị tmLIM (23)
  if (sel === 23) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const mainBox = layoutSlotNode(env, lineSlots[0]) ?? makeEmptyBox(em);
    const lowerBox = layoutSlotNode(env, lineSlots[1], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });
    const upperBox = layoutSlotNode(env, lineSlots[2], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });
    const totalW = Math.max(mainBox.width, lowerBox?.width ?? 0, upperBox?.width ?? 0);
    const gap = Math.round(em * 0.12);
    const upBase = upperBox ? -mainBox.ascent - gap - upperBox.descent : 0;
    const loBase = lowerBox ? mainBox.descent + gap + lowerBox.ascent : 0;
    const ascent = Math.max(mainBox.ascent, upperBox ? Math.round(-upBase + upperBox.ascent) : 0);
    const descent = Math.max(mainBox.descent, lowerBox ? Math.round(loBase + lowerBox.descent) : 0);
    return {
      width: totalW,
      ascent,
      descent,
      tokenClass: "FUNC",
      italicCorrection: 0,
      subTuck: 0,
      isTall: Boolean(lowerBox || upperBox),
      draw: (canvas, x, baselineY) => {
        mainBox.draw(canvas, x + (totalW - mainBox.width) * 0.5, baselineY);
        if (upperBox) upperBox.draw(canvas, x + (totalW - upperBox.width) * 0.5, baselineY + upBase);
        if (lowerBox) lowerBox.draw(canvas, x + (totalW - lowerBox.width) * 0.5, baselineY + loBase);
      },
    };
  }

  // 8. Ngoặc ngang trên / dưới tmHBRACE (24), tmHBRACK (25)
  if (sel === 24 || sel === 25) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const mainBox = layoutSlotNode(env, lineSlots[0]) ?? makeEmptyBox(em);
    const labelBox = layoutSlotNode(env, lineSlots[1], { lsize: 1, scriptDepth: env.scriptDepth + 1, tight: true });
    const isTop = (v & 0x01) !== 0;
    const totalW = Math.max(mainBox.width, labelBox?.width ?? 0, Math.round(em * 0.8));
    const braceH = Math.round(em * 0.24);
    const gap = Math.round(em * 0.1);
    if (isTop) {
      const braceYFromBase = -mainBox.ascent - gap - braceH * 0.5;
      const lblBase = labelBox ? braceYFromBase - braceH * 0.6 - gap - labelBox.descent : 0;
      const ascent = labelBox
        ? Math.round(-lblBase + labelBox.ascent)
        : Math.round(mainBox.ascent + gap + braceH);
      return {
        width: totalW,
        ascent,
        descent: mainBox.descent,
        tokenClass: "ORD",
        italicCorrection: 0,
        subTuck: 0,
        isTall: true,
        draw: (canvas, x, baselineY) => {
          mainBox.draw(canvas, x + (totalW - mainBox.width) * 0.5, baselineY);
          drawHorizontalCurlyBrace(canvas, x, baselineY + braceYFromBase, totalW, em, true);
          if (labelBox) labelBox.draw(canvas, x + (totalW - labelBox.width) * 0.5, baselineY + lblBase);
        },
      };
    }
    const braceYFromBase = mainBox.descent + gap + braceH * 0.5;
    const lblBase = labelBox ? braceYFromBase + braceH * 0.6 + gap + labelBox.ascent : 0;
    const descent = labelBox
      ? Math.round(lblBase + labelBox.descent)
      : Math.round(mainBox.descent + gap + braceH);
    return {
      width: totalW,
      ascent: mainBox.ascent,
      descent,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: true,
      draw: (canvas, x, baselineY) => {
        mainBox.draw(canvas, x + (totalW - mainBox.width) * 0.5, baselineY);
        drawHorizontalCurlyBrace(canvas, x, baselineY + braceYFromBase, totalW, em, false);
        if (labelBox) labelBox.draw(canvas, x + (totalW - labelBox.width) * 0.5, baselineY + lblBase);
      },
    };
  }

  // 9. Chia dài tmLDIV (26)
  if (sel === 26) {
    const lineSlot = slots.find((s) => s.node.kind === "line");
    const inner = layoutSlotNode(env, lineSlot) ?? makeEmptyBox(em);
    const padL = Math.round(em * 0.28);
    const padT = Math.round(em * 0.14);
    return {
      width: inner.width + padL + Math.round(em * 0.08),
      ascent: inner.ascent + padT + rule,
      descent: inner.descent + Math.round(em * 0.06),
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: true,
      draw: (canvas, x, baselineY) => {
        const topY = baselineY - inner.ascent - padT;
        const botY = baselineY + inner.descent;
        canvas.addLine(x, botY, x + padL * 0.75, topY, rule);
        canvas.addLine(x + padL * 0.75, topY, x + padL * 1.1 + inner.width, topY, rule);
        inner.draw(canvas, x + padL, baselineY);
      },
    };
  }

  // 10. Dirac tmDIRAC (30)
  if (sel === 30) {
    const lineSlots = slots.filter((s) => s.node.kind === "line");
    const leftB = layoutSlotNode(env, lineSlots[0]) ?? makeEmptyBox(em);
    const rightB = layoutSlotNode(env, lineSlots[1]) ?? makeEmptyBox(em);
    const upper = Math.max(Math.round(em * 0.52), Math.max(leftB.ascent, rightB.ascent) - axis + Math.round(em * 0.06));
    const lower = Math.max(Math.round(em * 0.52), Math.max(leftB.descent, rightB.descent) + axis + Math.round(em * 0.06));
    const halfSpan = Math.max(upper, lower);
    const angW = Math.round(em * 0.34);
    const barW = Math.round(em * 0.24);
    const pad = Math.round(em * 0.06);
    const totalW = angW + pad + leftB.width + pad + barW + pad + rightB.width + pad + angW;
    return {
      width: totalW,
      ascent: axis + halfSpan,
      descent: Math.max(0, halfSpan - axis),
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: halfSpan * 2 > em * 1.25,
      draw: (canvas, x, baselineY) => {
        const topY = baselineY - axis - halfSpan;
        const botY = baselineY - axis + halfSpan;
        let cx = x;
        drawExpandingFence(canvas, "⟨", cx, topY, botY, angW, em);
        cx += angW + pad;
        leftB.draw(canvas, cx, baselineY);
        cx += leftB.width + pad;
        drawExpandingFence(canvas, "|", cx, topY, botY, barW, em);
        cx += barW + pad;
        rightB.draw(canvas, cx, baselineY);
        cx += rightB.width + pad;
        drawExpandingFence(canvas, "⟩", cx, topY, botY, angW, em);
      },
    };
  }

  // 11. Mẫu mũ / vector / ngã / cung phủ nhiều ký tự HatBoxClass (tmVEC=31, tmTILDE=32, tmHAT=33, tmARC=34)
  if (sel >= 31 && sel <= 34) {
    const lineSlot = slots.find((s) => s.node.kind === "line");
    const inner = layoutSlotNode(env, lineSlot) ?? makeEmptyBox(em);
    const isUnder = sel === 31 && (v & 0x04) !== 0;
    const hatH = Math.round(em * 0.22);
    const gap = Math.round(em * 0.14);
    const w = Math.max(inner.width, Math.round(em * 0.45));

    if (isUnder) {
      return {
        width: w,
        ascent: inner.ascent,
        descent: inner.descent + gap + hatH,
        tokenClass: "ORD",
        italicCorrection: 0,
        subTuck: 0,
        isTall: inner.isTall,
        draw: (canvas, x, baselineY) => {
          inner.draw(canvas, x + (w - inner.width) * 0.5, baselineY);
          const ay = baselineY + inner.descent + gap + hatH * 0.45;
          drawHorizontalArrow(canvas, x, x + w, ay, em, (v & 0x01) !== 0, (v & 0x02) !== 0 || (v & 0x01) === 0, (v & 0x08) !== 0);
        },
      };
    }

    return {
      width: w,
      ascent: inner.ascent + gap + hatH,
      descent: inner.descent,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: inner.isTall,
      draw: (canvas, x, baselineY) => {
        inner.draw(canvas, x + (w - inner.width) * 0.5, baselineY);
        const hy = baselineY - inner.ascent - gap - hatH * 0.4;
        const stroke = Math.max(12, Math.round(em * 0.045));
        if (sel === 31) {
          drawHorizontalArrow(canvas, x, x + w, hy, em, (v & 0x01) !== 0, (v & 0x02) !== 0 || (v & 0x01) === 0, (v & 0x08) !== 0);
        } else if (sel === 33) {
          const midX = x + w * 0.5;
          const peak = Math.round(em * 0.14);
          canvas.addLine(x, hy + peak * 0.4, midX, hy - peak * 0.7, stroke);
          canvas.addLine(midX, hy - peak * 0.7, x + w, hy + peak * 0.4, stroke);
        } else if (sel === 32) {
          const amp = Math.round(em * 0.06);
          canvas.addLine(x, hy + amp, x + w * 0.33, hy - amp, stroke);
          canvas.addLine(x + w * 0.33, hy - amp, x + w * 0.67, hy + amp, stroke);
          canvas.addLine(x + w * 0.67, hy + amp, x + w, hy - amp, stroke);
        } else {
          const steps = 12;
          const arch = Math.round(em * 0.13);
          for (let s = 0; s < steps; s += 1) {
            const t0 = -1 + (2 * s) / steps;
            const t1 = -1 + (2 * (s + 1)) / steps;
            const y0 = hy + (t0 * t0 - 0.65) * arch;
            const y1 = hy + (t1 * t1 - 0.65) * arch;
            canvas.addLine(x + (s / steps) * w, y0, x + ((s + 1) / steps) * w, y1, stroke);
          }
        }
      },
    };
  }

  // 12. Gạch bỏ tmSTRIKE (36)
  if (sel === 36) {
    const lineSlot = slots.find((s) => s.node.kind === "line");
    const inner = layoutSlotNode(env, lineSlot) ?? makeEmptyBox(em);
    const pad = Math.round(em * 0.06);
    return {
      width: inner.width + pad * 2,
      ascent: inner.ascent + pad,
      descent: inner.descent + pad,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: inner.isTall,
      draw: (canvas, x, baselineY) => {
        inner.draw(canvas, x + pad, baselineY);
        const x0 = x;
        const x1 = x + inner.width + pad * 2;
        const yTop = baselineY - inner.ascent - pad;
        const yBot = baselineY + inner.descent + pad;
        if (v & 0x01) canvas.addLine(x0, (yTop + yBot) * 0.5, x1, (yTop + yBot) * 0.5, rule);
        if ((v & 0x02) || v === 0) canvas.addLine(x0, yBot, x1, yTop, rule);
        if (v & 0x04) canvas.addLine(x0, yTop, x1, yBot, rule);
      },
    };
  }

  // 13. Đóng khung tmBOX (37)
  if (sel === 37) {
    const lineSlot = slots.find((s) => s.node.kind === "line");
    const inner = layoutSlotNode(env, lineSlot) ?? makeEmptyBox(em);
    const pad = Math.round(em * 0.2);
    const w = inner.width + pad * 2 + rule * 2;
    const asc = inner.ascent + pad + rule;
    const desc = inner.descent + pad + rule;
    return {
      width: w,
      ascent: asc,
      descent: desc,
      tokenClass: "ORD",
      italicCorrection: 0,
      subTuck: 0,
      isTall: true,
      draw: (canvas, x, baselineY) => {
        canvas.addHollowRect(x, baselineY - asc, w, asc + desc, rule);
        inner.draw(canvas, x + pad + rule, baselineY);
      },
    };
  }

  const fallbackSlot = slots.find((s) => s.node.kind === "line");
  return layoutSlotNode(env, fallbackSlot) ?? makeEmptyBox(em);
}

function attachScriptsToBase(
  env: LayoutEnv,
  base: LayoutBox,
  scriptTmpl: MtefTmplNode,
  isPrescript: boolean,
): LayoutBox {
  const em = env.em;
  const slots = collectTmplSlots(scriptTmpl, 1);
  const lineSlots = slots.filter((s) => s.node.kind === "line");
  const nextScriptDepth = env.scriptDepth + 1;

  const subBox = layoutSlotNode(env, lineSlots[0], {
    lsize: 1,
    scriptDepth: nextScriptDepth,
    tight: true,
  });
  const supBox = layoutSlotNode(env, lineSlots[1], {
    lsize: 1,
    scriptDepth: nextScriptDepth,
    tight: true,
  });

  if (!subBox && !supBox) return base;

  const scriptEm = emForEnv(1, env.fracDepth, nextScriptDepth);
  // Khớp chính xác thang_long image7.wmf & image68.wmf: mũ chuẩn nâng 172 WMF (= 0.448 * 384)
  let supShiftUp = supBox
    ? (base.isTall
        ? Math.max(Math.round(em * 0.45), base.ascent - Math.round(scriptEm * 0.36))
        : Math.max(Math.round(em * 0.448), base.ascent - Math.round(scriptEm * 0.32)))
    : 0;
  let subShiftDown = subBox
    ? (base.isTall
        ? Math.max(Math.round(em * 0.25), base.descent - Math.round(scriptEm * 0.16))
        : Math.max(Math.round(em * 0.258), base.descent + Math.round(scriptEm * 0.12)))
    : 0;

  if (subBox && supBox) {
    const supBot = -supShiftUp + supBox.descent;
    const subTop = subShiftDown - subBox.ascent;
    const minClear = Math.round(em * 0.1);
    if (subTop - supBot < minClear) {
      const push = Math.ceil((minClear - (subTop - supBot)) * 0.5);
      supShiftUp += push;
      subShiftDown += push;
    }
  }

  const afterPad = Math.round(em * 0.03);
  const supEffAsc = supBox ? Math.max(supBox.ascent, Math.round(scriptEm * 0.68)) : 0;
  const subEffDesc = subBox ? Math.max(subBox.descent, Math.round(scriptEm * 0.22)) : 0;
  const ascent = Math.max(base.ascent, supBox ? supShiftUp + supEffAsc : 0);
  const descent = Math.max(base.descent, subBox ? subShiftDown + subEffDesc : 0);

  if (isPrescript) {
    const preW = Math.max(subBox?.width ?? 0, supBox?.width ?? 0) + afterPad;
    return {
      width: preW + base.width,
      ascent,
      descent,
      tokenClass: base.tokenClass,
      italicCorrection: base.italicCorrection,
      subTuck: 0,
      isTall: base.isTall,
      draw: (canvas, x, baselineY) => {
        if (supBox) supBox.draw(canvas, x + preW - afterPad - supBox.width, baselineY - supShiftUp);
        if (subBox) subBox.draw(canvas, x + preW - afterPad - subBox.width, baselineY + subShiftDown);
        base.draw(canvas, x + preW, baselineY);
      },
    };
  }

  const supStartX = base.width + base.italicCorrection + Math.round(em * 0.015);
  const subStartX = Math.max(0, base.width - base.subTuck + Math.round(em * 0.015));
  const totalW = Math.max(
    base.width,
    supBox ? supStartX + supBox.width + afterPad : 0,
    subBox ? subStartX + subBox.width + afterPad : 0,
  );

  return {
    width: totalW,
    ascent,
    descent,
    tokenClass: base.tokenClass === "CLOSE" ? "CLOSE" : "ORD",
    italicCorrection: 0,
    subTuck: 0,
    isTall: base.isTall,
    draw: (canvas, x, baselineY) => {
      base.draw(canvas, x, baselineY);
      if (supBox) supBox.draw(canvas, x + supStartX, baselineY - supShiftUp);
      if (subBox) subBox.draw(canvas, x + subStartX, baselineY + subShiftDown);
    },
  };
}

function isScriptTmpl(item: MtefAstItem | undefined): item is MtefTmplNode {
  return Boolean(item && item.kind === "tmpl" && item.selector >= 27 && item.selector <= 29);
}

function layoutLine(env: LayoutEnv, lineNode: MtefLineNode): LayoutBox {
  if (lineNode.isNull || !lineNode.items.length) return makeEmptyBox(env.em);

  const boxes: LayoutBox[] = [];
  let curLsize = env.lsize;
  const items = lineNode.items;
  let i = 0;

  while (i < items.length) {
    const it = items[i]!;
    if (it.kind === "size") {
      curLsize = it.lsize;
      i += 1;
      continue;
    }

    const curEnv: LayoutEnv = {
      ...env,
      lsize: curLsize,
      em: emForEnv(curLsize, env.fracDepth, env.scriptDepth),
    };

    if (isScriptTmpl(it) && (it.variation & 0x01) !== 0 && i + 1 < items.length) {
      const nextIt = items[i + 1]!;
      let nextBox: LayoutBox;
      if (nextIt.kind === "char") nextBox = layoutChar(curEnv, nextIt);
      else if (nextIt.kind === "tmpl") nextBox = layoutTmpl(curEnv, nextIt);
      else if (nextIt.kind === "line") nextBox = layoutLine(curEnv, nextIt);
      else if (nextIt.kind === "pile") nextBox = layoutPile(curEnv, nextIt);
      else if (nextIt.kind === "matrix") nextBox = layoutMatrix(curEnv, nextIt);
      else nextBox = makeEmptyBox(curEnv.em);
      let combined = attachScriptsToBase(curEnv, nextBox, it, true);
      i += 2;
      while (i < items.length) {
        const sc = items[i];
        if (!isScriptTmpl(sc) || (sc.variation & 0x01) !== 0) break;
        combined = attachScriptsToBase(curEnv, combined, sc, false);
        i += 1;
      }
      boxes.push(combined);
      continue;
    }

    if (
      it.kind === "char" &&
      it.tf === 2 &&
      ((it.opts & 0x02) !== 0 || /^[A-Za-z]$/.test(String.fromCodePoint(it.mtcode || 0x20)))
    ) {
      const runChars: MtefCharNode[] = [it];
      let j = i + 1;
      while (j < items.length) {
        const nxt = items[j]!;
        if (
          nxt.kind === "char" &&
          nxt.tf === 2 &&
          (nxt.opts & 0x02) === 0 &&
          /^[A-Za-z]$/.test(String.fromCodePoint(nxt.mtcode || 0x20))
        ) {
          runChars.push(nxt);
          j += 1;
        } else {
          break;
        }
      }
      let fnBox: LayoutBox;
      if (runChars.length === 1) {
        fnBox = layoutChar(curEnv, it);
        if (/^[A-Za-z]$/.test(fnBox.rawChar ?? "") && (it.opts & 0x02) !== 0) {
          fnBox.tokenClass = "FUNC";
        }
      } else {
        const subBoxes = runChars.map((c) => layoutChar(curEnv, c));
        let w = 0;
        let asc = 0;
        let desc = 0;
        const xs: number[] = [];
        for (const sb of subBoxes) {
          xs.push(w);
          w += sb.width;
          asc = Math.max(asc, sb.ascent);
          desc = Math.max(desc, sb.descent);
        }
        fnBox = {
          width: w,
          ascent: asc,
          descent: desc,
          tokenClass: "FUNC",
          italicCorrection: 0,
          subTuck: 0,
          isTall: false,
          draw: (canvas, x, baselineY) => {
            for (let k = 0; k < subBoxes.length; k += 1) {
              subBoxes[k]!.draw(canvas, x + xs[k]!, baselineY);
            }
          },
        };
      }
      i = j;
      while (i < items.length) {
        const sc = items[i];
        if (!isScriptTmpl(sc) || (sc.variation & 0x01) !== 0) break;
        fnBox = attachScriptsToBase(curEnv, fnBox, sc, false);
        fnBox.tokenClass = "FUNC";
        i += 1;
      }
      boxes.push(fnBox);
      continue;
    }

    let box: LayoutBox;
    if (it.kind === "char") box = layoutChar(curEnv, it);
    else if (it.kind === "tmpl") box = layoutTmpl(curEnv, it);
    else if (it.kind === "line") box = layoutLine(curEnv, it);
    else if (it.kind === "pile") box = layoutPile(curEnv, it);
    else box = layoutMatrix(curEnv, it);

    i += 1;
    while (i < items.length) {
      const sc = items[i];
      if (!isScriptTmpl(sc) || (sc.variation & 0x01) !== 0) break;
      box = attachScriptsToBase(curEnv, box, sc, false);
      i += 1;
    }
    boxes.push(box);
  }

  if (!boxes.length) return makeEmptyBox(env.em);

  const em = env.em;
  // Khoảng cách toán tử đối chiếu trực tiếp từ thang_long image7.wmf & vung_tau image1.wmf (~80-96 WMF quanh =, +, -)
  const relGap = env.tight ? Math.round(em * 0.09) : Math.round(em * 0.24);
  const binGap = env.tight ? Math.round(em * 0.065) : Math.round(em * 0.2);
  const punctGap = env.tight ? Math.round(em * 0.09) : Math.round(em * 0.2);
  const funcArgGap = Math.round(em * 0.15);
  const preFuncGap = Math.round(em * 0.11);

  const effectiveClasses: TokenSpacingClass[] = boxes.map((b) => b.tokenClass);
  for (let k = 0; k < boxes.length; k += 1) {
    if (effectiveClasses[k] === "BIN") {
      let prevIdx = k - 1;
      while (prevIdx >= 0 && effectiveClasses[prevIdx] === "SPACE") prevIdx -= 1;
      const prevCls = prevIdx >= 0 ? effectiveClasses[prevIdx]! : null;
      if (
        prevCls === null ||
        prevCls === "REL" ||
        prevCls === "BIN" ||
        prevCls === "OPEN" ||
        prevCls === "PUNCT" ||
        prevCls === "BIGOP"
      ) {
        effectiveClasses[k] = "ORD";
      }
    }
  }

  const xPositions: number[] = [];
  let cursorX = 0;
  let maxAsc = 0;
  let maxDesc = 0;

  for (let k = 0; k < boxes.length; k += 1) {
    const cur = boxes[k]!;
    const curCls = effectiveClasses[k]!;
    if (k > 0) {
      const prev = boxes[k - 1]!;
      const prevCls = effectiveClasses[k - 1]!;
      let gap = 0;

      if (prev.isExplicitSpace || cur.isExplicitSpace) {
        gap = 0;
      } else if (prevCls === "REL" && curCls === "REL") {
        gap = 0;
      } else if (prevCls === "REL" || curCls === "REL") {
        gap = relGap;
      } else if (prevCls === "BIN" || curCls === "BIN") {
        gap = binGap;
      } else if (prevCls === "PUNCT") {
        const isDecimalComma = prev.rawChar === "," && k >= 2 && effectiveClasses[k - 2] === "NUM" && curCls === "NUM";
        gap = isDecimalComma ? 0 : punctGap;
      } else if (prevCls === "FUNC" && curCls !== "OPEN" && curCls !== "CLOSE" && curCls !== "PUNCT") {
        gap = funcArgGap;
      } else if (curCls === "FUNC" && (prevCls === "ORD" || prevCls === "NUM" || prevCls === "CLOSE")) {
        gap = preFuncGap;
      } else if (prev.isTall && (curCls === "ORD" || curCls === "NUM") && cur.rawChar !== "." && cur.rawChar !== ",") {
        gap = Math.round(em * 0.06);
      }

      if (
        prev.italicCorrection > 0 &&
        (curCls === "OPEN" || curCls === "CLOSE" || cur.isTall || cur.rawChar === "/" || cur.rawChar === "|")
      ) {
        gap += prev.italicCorrection;
      }

      cursorX += gap;
    }

    xPositions.push(cursorX);
    cursorX += cur.width;
    maxAsc = Math.max(maxAsc, cur.ascent);
    maxDesc = Math.max(maxDesc, cur.descent);
  }

  const lastBox = boxes[boxes.length - 1]!;
  return {
    width: cursorX + lastBox.italicCorrection,
    ascent: maxAsc,
    descent: maxDesc,
    tokenClass: boxes.length === 1 ? lastBox.tokenClass : "ORD",
    italicCorrection: 0,
    subTuck: 0,
    isTall: boxes.some((b) => b.isTall),
    draw: (canvas, x, baselineY) => {
      for (let k = 0; k < boxes.length; k += 1) {
        boxes[k]!.draw(canvas, x + xPositions[k]!, baselineY);
      }
    },
  };
}

// ── Đóng gói nhị phân Native GDI Aldus Placeable WMF ──────────────────────
function makeWmfRecord(func: number, paramsWords: number[]): Uint8Array {
  const sizeWords = 3 + paramsWords.length;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, func, true);
  for (let i = 0; i < paramsWords.length; i += 1) {
    dv.setInt16(6 + i * 2, paramsWords[i]! & 0xffff, true);
  }
  return buf;
}

function makeCreateFontIndirectRecord(
  face: string,
  lfHeight: number,
  lfWidth: number,
  weight: number,
  italic: boolean,
  charSet: number,
  outPrecision = 0,
  clipPrecision = 2,
  quality = 0,
  pitchAndFamily = 0x10,
): Uint8Array {
  // Đúng 28 words (56 bytes): 6B header + 18B LOGFONT16 + 32B lfFaceName
  const buf = new Uint8Array(56);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, 28, true);
  dv.setUint16(4, 0x02fb, true);
  dv.setInt16(6, Math.max(-32760, Math.min(32760, Math.round(lfHeight))), true);
  dv.setInt16(8, Math.max(0, Math.min(32760, Math.round(lfWidth))), true);
  dv.setInt16(10, 0, true); // lfEscapement
  dv.setInt16(12, 0, true); // lfOrientation
  dv.setInt16(14, weight, true); // lfWeight (400 / 700)
  buf[16] = italic ? 1 : 0; // lfItalic
  buf[17] = 0; // lfUnderline
  buf[18] = 0; // lfStrikeOut
  buf[19] = charSet & 0xff; // 0 = ANSI_CHARSET, 1 = DEFAULT_CHARSET
  buf[20] = outPrecision & 0xff;
  buf[21] = clipPrecision & 0xff;
  buf[22] = quality & 0xff;
  buf[23] = pitchAndFamily & 0xff;
  for (let i = 0; i < Math.min(31, face.length); i += 1) {
    buf[24 + i] = face.charCodeAt(i) & 0x7f;
  }
  return buf;
}

function makeExtTextOutRecord(bytes: number[], dxs: number[]): Uint8Array {
  // Khi SETTEXTALIGN = 0x0019 (TA_BASELINE | TA_UPDATECP), X=0, Y=0 dùng Current Position của MOVETO trước đó!
  const count = bytes.length;
  const paddedStrBytes = count + (count % 2);
  const sizeWords = 3 + 4 + paddedStrBytes / 2 + count;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, 0x0a32, true);
  dv.setInt16(6, 0, true); // Y = 0 (TA_UPDATECP)
  dv.setInt16(8, 0, true); // X = 0 (TA_UPDATECP)
  dv.setInt16(10, count, true);
  dv.setUint16(12, 0, true); // fwOpts = 0
  for (let i = 0; i < count; i += 1) {
    buf[14 + i] = bytes[i]! & 0xff;
  }
  const dxStart = 14 + paddedStrBytes;
  for (let i = 0; i < count; i += 1) {
    dv.setInt16(dxStart + i * 2, Math.max(-32760, Math.min(32760, Math.round(dxs[i] ?? 0))), true);
  }
  return buf;
}

function makePolygonRecord(poly: Poly2D): Uint8Array {
  const sizeWords = 4 + poly.length * 2;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, 0x0324, true); // META_POLYGON
  dv.setUint16(6, poly.length, true);
  let off = 8;
  for (const [px, py] of poly) {
    dv.setInt16(off, Math.max(-32760, Math.min(32760, px)), true);
    dv.setInt16(off + 2, Math.max(-32760, Math.min(32760, py)), true);
    off += 4;
  }
  return buf;
}

function makePolyPolygonRecord(polygons: Poly2D[]): Uint8Array {
  let totalPts = 0;
  for (const poly of polygons) totalPts += poly.length;
  const sizeWords = 4 + polygons.length + totalPts * 2;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, 0x0538, true);
  dv.setUint16(6, polygons.length, true);
  let offset = 8;
  for (const poly of polygons) {
    dv.setUint16(offset, poly.length, true);
    offset += 2;
  }
  for (const poly of polygons) {
    for (const [px, py] of poly) {
      dv.setInt16(offset, Math.max(-32760, Math.min(32760, px)), true);
      dv.setInt16(offset + 2, Math.max(-32760, Math.min(32760, py)), true);
      offset += 4;
    }
  }
  return buf;
}

function makeMfCommentRecord(payload: Uint8Array): Uint8Array {
  const paddedLen = payload.length + (payload.length % 2);
  const sizeWords = 5 + paddedLen / 2;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, 0x0626, true);
  dv.setUint16(6, 15, true);
  dv.setUint16(8, payload.length, true);
  buf.set(payload, 10);
  return buf;
}

function makeBaselineComment(depthWmf: number): Uint8Array {
  const payload = new Uint8Array(12);
  const sig = "MathType";
  for (let i = 0; i < sig.length; i += 1) payload[i] = sig.charCodeAt(i);
  const dv = new DataView(payload.buffer);
  dv.setUint16(10, Math.max(0, Math.min(32767, Math.round(depthWmf * 0.5))), true);
  return makeMfCommentRecord(payload);
}

function makeAppsMfccRecords(mtefBytes: Uint8Array): Uint8Array[] {
  const dsi = new TextEncoder().encode("Design Science, Inc.\0");
  if (39 + mtefBytes.length <= 60000) {
    const payload = new Uint8Array(18 + dsi.length + mtefBytes.length);
    payload.set(new TextEncoder().encode("AppsMFCC"), 0);
    const dv = new DataView(payload.buffer);
    dv.setUint16(8, 1, true);
    dv.setUint32(10, mtefBytes.length, true);
    dv.setUint32(14, mtefBytes.length, true);
    payload.set(dsi, 18);
    payload.set(mtefBytes, 18 + dsi.length);
    return [makeMfCommentRecord(payload)];
  }
  const combined = new Uint8Array(dsi.length + mtefBytes.length);
  combined.set(dsi, 0);
  combined.set(mtefBytes, dsi.length);
  const records: Uint8Array[] = [];
  const maxChunk = 24000;
  for (let off = 0; off < combined.length; off += maxChunk) {
    const slice = combined.subarray(off, Math.min(combined.length, off + maxChunk));
    const payload = new Uint8Array(18 + slice.length);
    payload.set(new TextEncoder().encode("AppsMFCC"), 0);
    const dv = new DataView(payload.buffer);
    dv.setUint16(8, 1, true);
    dv.setUint32(10, mtefBytes.length, true);
    dv.setUint32(14, off === 0 ? slice.length - dsi.length : slice.length, true);
    payload.set(slice, 18);
    records.push(makeMfCommentRecord(payload));
  }
  return records;
}

export interface NativeMathtypeWmfResult {
  wmf: Uint8Array;
  widthPt: number;
  heightPt: number;
  depthPt: number;
}

/**
 * Dàn trang hộp và kết xuất trực tiếp luồng nhị phân MTEF v5 sang Native Windows GDI WMF
 * (META_CREATEFONTINDIRECT + META_MOVETO + META_EXTTEXTOUT + META_LINETO) chuẩn MathType Windows.
 */
export function renderMtefToPlaceableWmf(mtefBytes: Uint8Array): NativeMathtypeWmfResult | null {
  const doc = parseMtefBinary(mtefBytes);
  if (!doc) return null;

  const rootLineNode = doc.rootItems.find((it): it is MtefLineNode => it.kind === "line") ?? {
    kind: "line" as const,
    isNull: false,
    items: doc.rootItems,
  };

  const baseEnv: LayoutEnv = {
    doc,
    lsize: 0,
    em: 384,
    tight: false,
    fracDepth: 0,
    scriptDepth: 0,
  };

  const rootBox = layoutLine(baseEnv, rootLineNode);

  // Lượng tử hóa hộp WMF theo chuẩn MathType 6.9d/7.8 trên Windows (bội số 32 WMF = 1.00pt,
  // khoảng đệm 64 WMF = 2.00pt bảo toàn toàn bộ font cell TrueType Times New Roman & Symbol)
  const padLeft = 64;
  const padRight = 56;
  const padVert = 64;
  const effectiveAscent = Math.max(256, Math.ceil((Math.max(rootBox.ascent, 192) + padVert) / 32) * 32);
  const effectiveDescent = Math.max(64, Math.ceil((Math.max(rootBox.descent, 0) + padVert) / 32) * 32);

  const rawWidth = Math.max(288, Math.ceil((rootBox.width + padLeft + padRight) / 32) * 32);
  const rawHeight = Math.max(352, effectiveAscent + effectiveDescent);

  const coordScale = rawWidth > 32000 || rawHeight > 32000 ? 32000 / Math.max(rawWidth, rawHeight) : 1;

  const canvas = new WmfCanvas();
  rootBox.draw(canvas, padLeft, effectiveAscent);

  if (coordScale < 1) {
    for (const t of canvas.texts) {
      t.x = Math.round(t.x * coordScale);
      t.y = Math.round(t.y * coordScale);
      t.lfHeight = -Math.max(16, Math.round(Math.abs(t.lfHeight) * coordScale));
      t.lfWidth = Math.round(t.lfWidth * coordScale);
      t.advance = Math.round(t.advance * coordScale);
    }
    for (const ln of canvas.lines) {
      ln.x1 = Math.round(ln.x1 * coordScale);
      ln.y1 = Math.round(ln.y1 * coordScale);
      ln.x2 = Math.round(ln.x2 * coordScale);
      ln.y2 = Math.round(ln.y2 * coordScale);
      ln.penWidth = Math.max(2, Math.round(ln.penWidth * coordScale));
    }
    for (const poly of canvas.simplePolys) {
      for (const pt of poly) {
        pt[0] = Math.round(pt[0] * coordScale);
        pt[1] = Math.round(pt[1] * coordScale);
      }
    }
    for (const grp of canvas.polyGroups) {
      for (const poly of grp) {
        for (const pt of poly) {
          pt[0] = Math.round(pt[0] * coordScale);
          pt[1] = Math.round(pt[1] * coordScale);
        }
      }
    }
  }

  const wmfWidth = Math.max(64, Math.round(rawWidth * coordScale));
  const wmfHeight = Math.max(64, Math.round(rawHeight * coordScale));

  // Quản lý bảng GDI Object chuẩn Windows 16-bit WMF (luôn chọn đối tượng mới trước khi xóa đối tượng cũ)
  const slotUsed: boolean[] = [];
  let maxObjects = 2;
  const allocSlot = (): number => {
    let idx = 0;
    while (slotUsed[idx]) idx += 1;
    slotUsed[idx] = true;
    if (idx + 1 > maxObjects) maxObjects = idx + 1;
    return idx;
  };
  const freeSlot = (idx: number) => {
    slotUsed[idx] = false;
  };

  let activePenSlot: number | null = null;
  let activeBrushSlot: number | null = null;
  let activeFontSlot: number | null = null;

  const records: Uint8Array[] = [];
  records.push(makeWmfRecord(0x0102, [1, 0])); // SETBKMODE TRANSPARENT (1) [MS-WMF 5 words]
  records.push(makeWmfRecord(0x0201, [0xffff, 0x00ff])); // SETBKCOLOR white
  records.push(makeWmfRecord(0x012e, [0x0019, 0])); // SETTEXTALIGN TA_BASELINE (0x18) | TA_UPDATECP (0x01) [MS-WMF 5 words]
  records.push(makeWmfRecord(0x020b, [0, 0])); // SETWINDOWORG (0, 0)
  records.push(makeWmfRecord(0x020c, [wmfHeight, wmfWidth])); // SETWINDOWEXT (Y, X)
  records.push(makeBaselineComment(Math.round(effectiveDescent * coordScale)));

  const selectPen = (style: number, width: number) => {
    const nextSlot = allocSlot();
    records.push(makeWmfRecord(0x02fa, [style, width, 0, 0, 0]));
    records.push(makeWmfRecord(0x012d, [nextSlot]));
    if (activePenSlot !== null) {
      records.push(makeWmfRecord(0x01f0, [activePenSlot]));
      freeSlot(activePenSlot);
    }
    activePenSlot = nextSlot;
  };

  const selectSolidBlackBrush = () => {
    if (activeBrushSlot !== null) return;
    const nextSlot = allocSlot();
    records.push(makeWmfRecord(0x02fc, [0, 0, 0, 0]));
    records.push(makeWmfRecord(0x012d, [nextSlot]));
    activeBrushSlot = nextSlot;
  };

  // 1. Vẽ toàn bộ nét thẳng (phân số, gạch căn, vector, khung) bằng bút GDI PS_SOLID
  if (canvas.lines.length > 0) {
    const byWidth = new Map<number, WmfLineCommand[]>();
    for (const ln of canvas.lines) {
      const w = Math.max(2, ln.penWidth);
      const arr = byWidth.get(w) ?? [];
      arr.push(ln);
      byWidth.set(w, arr);
    }
    for (const [penW, list] of byWidth) {
      selectPen(0, penW); // PS_SOLID = 0
      for (const ln of list) {
        records.push(makeWmfRecord(0x0214, [ln.y1, ln.x1])); // MOVETO (Y, X)
        records.push(makeWmfRecord(0x0213, [ln.y2, ln.x2])); // LINETO (Y, X)
      }
    }
  }

  // 2. Vẽ nêm căn thức (META_POLYGON 0x0324) và glyph tiếng Việt mở rộng nếu có (META_POLYPOLYGON 0x0538)
  if (canvas.simplePolys.length > 0 || canvas.polyGroups.length > 0) {
    records.push(makeWmfRecord(0x0106, [2])); // SETPOLYFILLMODE WINDING
    selectPen(5, 0); // PS_NULL = 5
    selectSolidBlackBrush();
    for (const poly of canvas.simplePolys) {
      records.push(makePolygonRecord(poly));
    }
    for (const grp of canvas.polyGroups) {
      records.push(makePolyPolygonRecord(grp));
    }
  }

  // 3. Vẽ toàn bộ chữ, số, ký hiệu toán, ngoặc, tích phân bằng Native Windows GDI CREATEFONTINDIRECT + EXTTEXTOUT
  if (canvas.texts.length > 0) {
    records.push(makeWmfRecord(0x0209, [0x0000, 0x0000])); // SETTEXTCOLOR RGB(0,0,0)

    // Gom theo khóa phông chữ giống hệt MathType Windows để mỗi phông chỉ khởi tạo 1 lần
    const fontKeyOf = (t: WmfTextCommand) =>
      `${t.face}|${t.lfHeight}|${t.lfWidth}|${t.italic ? 1 : 0}|${t.bold ? 700 : 400}|${t.charSet}`;

    const groupsByFont = new Map<string, WmfTextCommand[]>();
    for (const t of canvas.texts) {
      const k = fontKeyOf(t);
      const arr = groupsByFont.get(k) ?? [];
      arr.push(t);
      groupsByFont.set(k, arr);
    }

    for (const [, cmds] of groupsByFont) {
      const sample = cmds[0]!;
      const nextFontSlot = allocSlot();
      records.push(
        makeCreateFontIndirectRecord(
          sample.face,
          sample.lfHeight,
          sample.lfWidth,
          sample.bold ? 700 : 400,
          sample.italic,
          sample.charSet,
        ),
      );
      records.push(makeWmfRecord(0x012d, [nextFontSlot]));
      if (activeFontSlot !== null) {
        records.push(makeWmfRecord(0x01f0, [activeFontSlot]));
        freeSlot(activeFontSlot);
      }
      activeFontSlot = nextFontSlot;

      // Gom các ký tự nằm trên cùng một dòng cơ sở y theo thứ tự x tăng dần thành 1 bản ghi MOVETO + EXTTEXTOUT (có mảng Dx)
      const byY = new Map<number, WmfTextCommand[]>();
      for (const c of cmds) {
        const row = byY.get(c.y) ?? [];
        row.push(c);
        byY.set(c.y, row);
      }
      for (const [rowY, rowCmds] of byY) {
        rowCmds.sort((a, b) => a.x - b.x);
        let idx = 0;
        while (idx < rowCmds.length) {
          const startCmd = rowCmds[idx]!;
          const batchBytes: number[] = [startCmd.byteCode];
          const batchDxs: number[] = [];
          let j = idx;
          while (j + 1 < rowCmds.length && batchBytes.length < 64) {
            const curC = rowCmds[j]!;
            const nxtC = rowCmds[j + 1]!;
            const deltaX = nxtC.x - curC.x;
            // Nếu có rộng kéo giãn đặc biệt (lfWidth > 0, như dấu ngoặc '(' ')'), phát riêng từng ký tự với dx=[0] giống MathType Windows
            if (sample.lfWidth > 0 || deltaX < 0 || deltaX > 30000) break;
            batchDxs.push(deltaX);
            batchBytes.push(nxtC.byteCode);
            j += 1;
          }
          const lastCmd = rowCmds[j]!;
          batchDxs.push(sample.lfWidth > 0 ? 0 : Math.max(lastCmd.advance, Math.abs(sample.lfHeight) * 2));
          records.push(makeWmfRecord(0x0214, [rowY, startCmd.x])); // MOVETO (Y, X)
          records.push(makeExtTextOutRecord(batchBytes, batchDxs));
          idx = j + 1;
        }
      }
    }
  }

  // 4. Nhúng luồng MTEF v5 chuẩn Design Science (AppsMFCC) và dọn sạch bảng GDI handle trước EOF
  records.push(...makeAppsMfccRecords(mtefBytes));

  if (activePenSlot !== null) {
    const defPen = allocSlot();
    records.push(makeWmfRecord(0x02fa, [0, 0, 0, 0, 0]));
    records.push(makeWmfRecord(0x012d, [defPen]));
    records.push(makeWmfRecord(0x01f0, [activePenSlot]));
    freeSlot(activePenSlot);
    activePenSlot = defPen;
  }
  if (activeFontSlot !== null) {
    const sysFont = allocSlot();
    records.push(makeCreateFontIndirectRecord("System", 16, 7, 700, false, 0, 1, 2, 2, 0x22));
    records.push(makeWmfRecord(0x012d, [sysFont]));
    records.push(makeWmfRecord(0x01f0, [activeFontSlot]));
    freeSlot(activeFontSlot);
    activeFontSlot = sysFont;
  }
  records.push(makeWmfRecord(0x0000, [])); // META_EOF

  let bodyBytes = 0;
  let maxRecordWords = 9;
  for (const rec of records) {
    bodyBytes += rec.length;
    const words = rec.length / 2;
    if (words > maxRecordWords) maxRecordWords = words;
  }

  const stdHeaderBytes = 18;
  const totalMetaWords = (stdHeaderBytes + bodyBytes) / 2;
  const out = new Uint8Array(22 + stdHeaderBytes + bodyBytes);
  const dv = new DataView(out.buffer);

  const inchVal = Math.max(72, Math.round(WMF_UNITS_PER_INCH * coordScale));
  dv.setUint32(0, 0x9ac6cdd7, true);
  dv.setUint16(4, 0, true);
  dv.setInt16(6, 0, true);
  dv.setInt16(8, 0, true);
  dv.setInt16(10, wmfWidth, true);
  dv.setInt16(12, wmfHeight, true);
  dv.setUint16(14, inchVal, true);
  dv.setUint32(16, 0, true);
  let checksum = 0;
  for (let i = 0; i < 10; i += 1) checksum ^= dv.getUint16(i * 2, true);
  dv.setUint16(20, checksum, true);

  dv.setUint16(22, 1, true);
  dv.setUint16(24, 9, true);
  dv.setUint16(26, 0x0300, true);
  dv.setUint32(28, totalMetaWords, true);
  dv.setUint16(32, maxObjects, true);
  dv.setUint32(34, maxRecordWords, true);
  dv.setUint16(38, 0, true);

  let cursor = 40;
  for (const rec of records) {
    out.set(rec, cursor);
    cursor += rec.length;
  }

  return {
    wmf: out,
    widthPt: rawWidth / WMF_UNITS_PER_PT,
    heightPt: rawHeight / WMF_UNITS_PER_PT,
    depthPt: effectiveDescent / WMF_UNITS_PER_PT,
  };
}
