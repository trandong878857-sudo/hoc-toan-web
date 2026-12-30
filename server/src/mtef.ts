// Bộ mã hoá MathType MTEF 5.0 + vỏ MS-CFB OLE2 (Equation.DSMT4) đầy đủ theo
// đặc tả MTEF v.5 chính thức của Design Science, đối chiếu từng byte với
// 160 đối tượng OLE thực tế của MathType 6.9d/7.0 (de-mau.docx & BlankEqn.doc)
// và bộ quy tắc Presentation MathML input.tdl của MathType 6.9d:
//
//   1. Vỏ OLE2 Compound File Binary chuẩn 4 luồng:
//      - Root Entry mang CLSID {0002CE03-0000-0000-C000-000000000046} (MathType 4–7;
//        CLSID cũ 0002CE02 là Equation Editor 3.0 đã bị Microsoft gỡ bỏ).
//      - Đủ 4 luồng "\x01Ole", "\x01CompObj" (ProgID "Equation.DSMT4"), "\x03ObjInfo"
//        và "Equation Native" (MiniStream/MiniFAT khi < 4096 byte, FAT thường khi >= 4096 byte).
//   2. Ký tự ngoặc co giãn dùng đúng typeface fnEXPAND = 22 (byte 0x96), không dùng
//      fnMTEXTRA = 11 (khiến MathType vẽ sai ký tự lạ).
//   3. Ký tự thuộc style Symbol / Greek ghi kèm mã vị trí font 8-bit chuẩn Adobe Symbol
//      (mtefOPT_CHAR_ENC_CHAR_8 = 0x04) khớp y hệt đầu ra của MathType trên Windows.
//   4. Hỗ trợ đầy đủ mọi cấu trúc công thức Toán phổ thông & đại học:
//      - Phân số (\frac, \dfrac, \tfrac, phân số xiên, tổ hợp \binom)
//      - Căn bậc hai (\sqrt) và căn bậc n (\sqrt[n]{...})
//      - Chỉ số dưới, mũ, dưới+trên, chỉ số trước (<mmultiscripts> / đồng vị / tổ hợp)
//      - Ngoặc co giãn 2 phía, 1 phía (hệ phương trình "{", hệ tuyển "[", cận "|_a^b"),
//        khoảng lệch ([a;b), (a;b], ]a;b[)
//      - Hệ phương trình & cột chồng (PILE) và ma trận / định thức / bảng (MATRIX:
//        cases, pmatrix, bmatrix, Bmatrix, vmatrix, Vmatrix, array, aligned, gathered)
//      - Tích phân đơn, kép, bội ba, tích phân đường cong kín có cận & không cận
//        (tmINTEG, gom biểu thức dưới dấu tích phân vào ô chính)
//      - Tổng, tích, đối tích, hợp, giao và toán tử lớn n-ngôi (tmSUM..tmSUMOP)
//      - Giới hạn & cực trị có cận dưới/trên (tmLIM: \lim, \max, \min, \sup, \inf, \underset, \overset)
//      - Dấu nhấn 1 ký tự (EMBELL: chấm, hai chấm, ba chấm, prime, mũ, ngã, thanh ngang,
//        mũi tên trái/phải/hai chiều, cung) và mẫu nhiều ký tự (tmVEC, tmHAT, tmTILDE, tmARC, tmOBAR, tmUBAR)
//      - Ngoặc ngang trên/dưới (\overbrace, \underbrace -> tmHBRACE)
//      - Mũi tên co giãn mang chữ trên/dưới (\xrightarrow, \xleftarrow, \xleftrightarrow -> tmARROW)
//      - Gạch bỏ (\cancel, \bcancel, \xcancel -> tmSTRIKE) và đóng khung (\boxed -> tmBOX)
//      - Ký hiệu lượng tử Dirac (\langle a | b \rangle -> tmDIRAC) và chia dài (tmLDIV)
//      - Chữ tập số \mathbb (MT Extra + Euclid Math Two), chữ hoa mỹ \mathcal/\mathscr
//        (Euclid Math One), chữ Gothic \mathfrak (Euclid Fraktur), chữ đậm \mathbf,
//        và tiếng Việt có dấu đầy đủ trong \text{...}.

import { leafText, type MmlNode } from "./mathml";

export class UnsupportedMml extends Error {}

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function concat(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// ── Hằng số bản ghi MTEF v5 ─────────────────────────────────────────────
const END = bytes(0x00);
const SIZE_FULL = bytes(0x0a);
const SIZE_SUB = bytes(0x0b);
const SIZE_SYM = bytes(0x0d);

function line(nullLine = false): Uint8Array {
  return bytes(0x01, nullLine ? 0x01 : 0x00);
}

// Mã hoá số nguyên không dấu theo đặc tả MTEF v5 (< 255: 1 byte; >= 255: 0xFF + uint16LE).
function encodeMtefUint(val: number): Uint8Array {
  if (val < 255) return bytes(val & 0xff);
  return bytes(0xff, val & 0xff, (val >> 8) & 0xff);
}

// Mã hoá số nguyên có dấu theo đặc tả MTEF v5 (-128..126: val+128; ngoài khoảng: 0xFF + uint16LE(val+32768)).
function encodeMtefSint(val: number): Uint8Array {
  if (val >= -128 && val < 127) return bytes((val + 128) & 0xff);
  const biased = (val + 32768) & 0xffff;
  return bytes(0xff, biased & 0xff, (biased >> 8) & 0xff);
}

// Mã hoá variation 1 hoặc 2 byte của TMPL (bit 7 bật khi >= 0x80).
function encodeVariation(variation: number): Uint8Array {
  if (variation < 0x80) return bytes(variation & 0x7f);
  return bytes((variation & 0x7f) | 0x80, (variation >> 8) & 0xff);
}

function tmplHeader(selector: number, variation = 0, tmplOpts = 0): Uint8Array {
  return concat([bytes(0x03, 0x00, selector), encodeVariation(variation), bytes(tmplOpts)]);
}

function embellRecord(kind: number): Uint8Array {
  return bytes(0x06, 0x00, kind);
}

const CHAR_OPT_EMBELL = 0x01;
const CHAR_OPT_FUNC_START = 0x02;
const CHAR_OPT_ENC_CHAR_8 = 0x04;

// ── Kiểu chữ (typeface) chuẩn của MathType ──────────────────────────────
const TF_TEXT = 1;
const TF_FUNCTION = 2;
const TF_VARIABLE = 3;
const TF_LCGREEK = 4;
const TF_UCGREEK = 5;
const TF_SYMBOL = 6;
const TF_VECTOR = 7;
const TF_NUMBER = 8;
const TF_MTEXTRA = 11;
const TF_EXPAND = 22; // BẮT BUỘC cho các ký tự ngoặc/mũi tên/mũ co giãn trong template

// Bảng mã vị trí 8-bit chuẩn của font Adobe Symbol (ENCODING_DEF #3).
// Khi xuất kèm cờ CHAR_OPT_ENC_CHAR_8 (0x04), MathType và các trình đọc MTEF
// hiển thị đúng 100% dấu toán tử và chữ Hy Lạp ngay lập tức.
const SYMBOL_ENC8: Record<number, number> = {
  // Toán tử ASCII & dấu câu trong font Symbol
  0x0021: 0x21, 0x002a: 0x2a, 0x2217: 0x2a, 0x002b: 0x2b, 0x002c: 0x2c,
  0x002d: 0x2d, 0x2212: 0x2d, // dấu trừ toán − -> '-' (0x2d) trong Symbol
  0x002f: 0x2f, 0x2044: 0xa4,
  0x003a: 0x3a, 0x003b: 0x3b, 0x003c: 0x3c, 0x003d: 0x3d, 0x003e: 0x3e,
  0x005b: 0x5b, 0x005d: 0x5d, 0x007b: 0x7b, 0x007c: 0x7c, 0x2223: 0x7c, 0x007d: 0x7d,
  0x2308: 0xe9, 0x2309: 0xf9, 0x230a: 0xeb, 0x230b: 0xfb, 0x2a01: 0xc5, 0x2a02: 0xc4,
  0x007e: 0x7e, 0x223c: 0x7e,
  // Chữ Hy Lạp hoa
  0x0391: 0x41, 0x0392: 0x42, 0x0393: 0x47, 0x0394: 0x44, 0x2206: 0x44,
  0x0395: 0x45, 0x0396: 0x5a, 0x0397: 0x48, 0x0398: 0x51, 0x0399: 0x49,
  0x039a: 0x4b, 0x039b: 0x4c, 0x039c: 0x4d, 0x039d: 0x4e, 0x039e: 0x58,
  0x039f: 0x4f, 0x03a0: 0x50, 0x03a1: 0x52, 0x03a3: 0x53, 0x03a4: 0x54,
  0x03a5: 0x55, 0x03d2: 0xa1, 0x03a6: 0x46, 0x03a7: 0x43, 0x03a8: 0x59,
  0x03a9: 0x57, 0x2126: 0x57,
  // Chữ Hy Lạp thường & biến thể
  0x03b1: 0x61, 0x03b2: 0x62, 0x03b3: 0x67, 0x03b4: 0x64, 0x03b5: 0x65,
  0x03f5: 0x65, 0x03b6: 0x7a, 0x03b7: 0x68, 0x03b8: 0x71, 0x03d1: 0x4a,
  0x03b9: 0x69, 0x03ba: 0x6b, 0x03bb: 0x6c, 0x03bc: 0x6d, 0x00b5: 0x6d,
  0x03bd: 0x6e, 0x03be: 0x78, 0x03bf: 0x6f, 0x03c0: 0x70, 0x03d6: 0x76,
  0x03c1: 0x72, 0x03f1: 0x72, 0x03c2: 0x56, 0x03c3: 0x73, 0x03c4: 0x74,
  0x03c5: 0x75, 0x03c6: 0x66, 0x03d5: 0x6a, 0x03c7: 0x63, 0x03c8: 0x79,
  0x03c9: 0x77,
  // Ký hiệu toán học trong Adobe Symbol
  0x2200: 0x22, // ∀
  0x2203: 0x24, // ∃
  0x220b: 0x27, // ∋
  0x2245: 0x40, // ≅
  0x2234: 0x5c, // ∴
  0x22a5: 0x5e, // ⊥
  0x2032: 0xa2, // ′
  0x2264: 0xa3, 0x2a7d: 0xa3, // ≤ / ⩽
  0x221e: 0xa5, // ∞
  0x2194: 0xab, // ↔
  0x2190: 0xac, // ←
  0x2191: 0xad, // ↑
  0x2192: 0xae, // →
  0x2193: 0xaf, // ↓
  0x00b0: 0xb0, // °
  0x00b1: 0xb1, // ±
  0x2033: 0xb2, // ″
  0x2265: 0xb3, 0x2a7e: 0xb3, // ≥ / ⩾
  0x00d7: 0xb4, // ×
  0x221d: 0xb5, // ∝
  0x2202: 0xb6, // ∂
  0x2022: 0xb7, // •
  0x00f7: 0xb8, // ÷
  0x2260: 0xb9, // ≠
  0x2261: 0xba, // ≡
  0x2248: 0xbb, // ≈
  0x2026: 0xbc, // …
  0x2135: 0xc0, // ℵ
  0x2111: 0xc1, // ℑ
  0x211c: 0xc2, // ℜ
  0x2118: 0xc3, // ℘
  0x2297: 0xc4, // ⊗
  0x2295: 0xc5, // ⊕
  0x2205: 0xc6, 0x2300: 0xc6, // ∅
  0x2229: 0xc7, 0x22c2: 0xc7, // ∩ / ⋂
  0x222a: 0xc8, 0x22c3: 0xc8, // ∪ / ⋃
  0x2283: 0xc9, // ⊃
  0x2287: 0xca, // ⊇
  0x2284: 0xcb, // ⊄
  0x2282: 0xcc, // ⊂
  0x2286: 0xcd, // ⊆
  0x2208: 0xce, // ∈
  0x2209: 0xcf, // ∉
  0x2220: 0xd0, // ∠
  0x2207: 0xd1, // ∇
  0x220f: 0xd5, // ∏
  0x221a: 0xd6, // √
  0x22c5: 0xd7, 0x00b7: 0xd7, // ⋅ / ·
  0x00ac: 0xd8, // ¬
  0x2227: 0xd9, 0x22c0: 0xd9, // ∧ / ⋀
  0x2228: 0xda, 0x22c1: 0xda, // ∨ / ⋁
  0x21d4: 0xdb, 0x27fa: 0xdb, // ⇔ / ⟺
  0x21d0: 0xdc, 0x27f8: 0xdc, // ⇐ / ⟸
  0x21d1: 0xdd, // ⇑
  0x21d2: 0xde, 0x27f9: 0xde, // ⇒ / ⟹
  0x21d3: 0xdf, // ⇓
  0x25ca: 0xe0, // ◊
  0x2329: 0xe1, 0x27e8: 0xe1, // ⟨
  0x2211: 0xe5, // ∑
  0x232a: 0xf1, 0x27e9: 0xf1, // ⟩
  0x222b: 0xf2, // ∫
};

// Ghi một bản ghi CHAR chuẩn MTEF v5. Với style Symbol/Greek mà ký tự có trong
// bảng Adobe Symbol 8-bit, ghi kèm byte vị trí font (CHAR_OPT_ENC_CHAR_8 = 0x04)
// giống hệt MathType 6.9d/7.0 trên Windows.
const MTEXTRA_ENC8: Record<number, number> = {
  0x211d: 0xa1, 0x2124: 0xa2, 0x2102: 0xa3, 0x211a: 0xa4, 0x2115: 0xa5,
  0x2210: 0x43, 0x2026: 0x4b, 0x22ef: 0x4c, 0x22ee: 0x4d, 0x22f0: 0x4e, 0x22f1: 0x4f,
  0x2225: 0x50, 0x2235: 0x51, 0x2221: 0x52, 0x2222: 0x53, 0x25b3: 0x56, 0x25a1: 0x57,
  0x21a6: 0x61, 0x2218: 0x6f, 0x210f: 0x68, 0x2113: 0x6c, 0x2213: 0x6d, 0x2322: 0x29, 0x2323: 0x28,
};

function charRecord(typeface: number, mtcode: number, options = 0, explicitEnc8?: number): Uint8Array {
  const tfBytes = encodeMtefSint(typeface);
  const codeLo = mtcode & 0xff;
  const codeHi = (mtcode >> 8) & 0xff;
  let enc8 = explicitEnc8;
  if (enc8 === undefined && (typeface === TF_SYMBOL || typeface === TF_LCGREEK || typeface === TF_UCGREEK)) {
    enc8 = SYMBOL_ENC8[mtcode];
  } else if (enc8 === undefined && typeface === TF_MTEXTRA) {
    enc8 = MTEXTRA_ENC8[mtcode];
  }
  if (enc8 !== undefined) {
    return concat([bytes(0x02, options | CHAR_OPT_ENC_CHAR_8), tfBytes, bytes(codeLo, codeHi, enc8 & 0xff)]);
  }
  return concat([bytes(0x02, options), tfBytes, bytes(codeLo, codeHi)]);
}

// ── Quản lý font mở rộng động (Euclid Math One / Euclid Fraktur / Euclid Math Two)
type ExtraFontKey = "euclid_math_one" | "euclid_fraktur" | "euclid_math_two";

const EXTRA_FONT_NAMES: Record<ExtraFontKey, string> = {
  euclid_math_one: "Euclid Math One",
  euclid_fraktur: "Euclid Fraktur",
  euclid_math_two: "Euclid Math Two",
};

interface EncodeContext {
  inline: boolean;
  scriptDepth: number;
  extraFontIds: Map<ExtraFontKey, number>;
  fontStyleDefs: { fontDefIndex: number; charStyle: number }[];
  styleKeyToExplicitTf: Map<string, number>;
}

function createEncodeContext(inline: boolean): EncodeContext {
  return {
    inline,
    scriptDepth: 0,
    extraFontIds: new Map(),
    fontStyleDefs: [],
    styleKeyToExplicitTf: new Map(),
  };
}

function encodeInScript<T>(ctx: EncodeContext, fn: () => T): T {
  ctx.scriptDepth += 1;
  try {
    return fn();
  } finally {
    ctx.scriptDepth -= 1;
  }
}

function getExplicitTypeface(ctx: EncodeContext, fontKey: ExtraFontKey, charStyle = 0): number {
  const key = `${fontKey}:${charStyle}`;
  const existing = ctx.styleKeyToExplicitTf.get(key);
  if (existing !== undefined) return existing;
  let fontDefIndex = ctx.extraFontIds.get(fontKey);
  if (fontDefIndex === undefined) {
    // 4 FONT_DEF mặc định là #1 Times New Roman, #2 Symbol, #3 Courier New, #4 MT Extra
    fontDefIndex = 5 + ctx.extraFontIds.size;
    ctx.extraFontIds.set(fontKey, fontDefIndex);
  }
  ctx.fontStyleDefs.push({ fontDefIndex, charStyle });
  const explicitTf = -ctx.fontStyleDefs.length; // âm: tham chiếu FONT_STYLE_DEF 1-based
  ctx.styleKeyToExplicitTf.set(key, explicitTf);
  return explicitTf;
}

// ── Bảng ánh xạ chữ cái Toán đặc biệt (Unicode Plane 1 & Letterlike) ────
const DOUBLE_STRUCK_ASCII_TO_MTEXTRA: Record<string, number> = {
  C: 0x2102, N: 0x2115, Q: 0x211a, R: 0x211d, Z: 0x2124,
};
const DOUBLE_STRUCK_UNICODE_MTEXTRA = new Set<number>([0x2102, 0x2115, 0x211a, 0x211d, 0x2124]);
const DOUBLE_STRUCK_LETTERLIKE: Record<number, number> = {
  0x210d: 0x48, // ℍ -> H (Euclid Math Two)
  0x2119: 0x50, // ℙ -> P (Euclid Math Two)
};

const SCRIPT_LETTERLIKE: Record<number, number> = {
  0x212c: 0x42, // ℬ -> B
  0x2130: 0x45, // ℰ -> E
  0x2131: 0x46, // ℱ -> F
  0x210b: 0x48, // ℋ -> H
  0x2110: 0x49, // ℐ -> I
  0x2112: 0x4c, // ℒ -> L
  0x2133: 0x4d, // ℳ -> M
  0x211b: 0x52, // ℛ -> R
  0x212f: 0x65, // ℯ -> e
  0x210a: 0x67, // ℊ -> g
  0x2134: 0x6f, // ℴ -> o
};

const FRAKTUR_LETTERLIKE: Record<number, number> = {
  0x212d: 0x43, // ℭ -> C
  0x210c: 0x48, // ℌ -> H
  0x2111: 0x49, // ℑ -> I
  0x211c: 0x52, // ℜ -> R
  0x2128: 0x5a, // ℨ -> Z
};

interface Plane1Decoded {
  asciiCode: number;
  variant: "bold" | "italic" | "bold-italic" | "script" | "bold-script" | "fraktur" | "bold-fraktur" | "double-struck" | "sans" | "mono";
}

function decodeMathAlphanumeric(cp: number): Plane1Decoded | null {
  // Bold A-Z, a-z (1D400..1D433)
  if (cp >= 0x1d400 && cp <= 0x1d419) return { asciiCode: 0x41 + (cp - 0x1d400), variant: "bold" };
  if (cp >= 0x1d41a && cp <= 0x1d433) return { asciiCode: 0x61 + (cp - 0x1d41a), variant: "bold" };
  // Italic A-Z, a-z (1D434..1D467)
  if (cp >= 0x1d434 && cp <= 0x1d44d) return { asciiCode: 0x41 + (cp - 0x1d434), variant: "italic" };
  if (cp >= 0x1d44e && cp <= 0x1d467) return { asciiCode: 0x61 + (cp - 0x1d44e), variant: "italic" };
  // Bold Italic (1D468..1D49B)
  if (cp >= 0x1d468 && cp <= 0x1d481) return { asciiCode: 0x41 + (cp - 0x1d468), variant: "bold-italic" };
  if (cp >= 0x1d482 && cp <= 0x1d49b) return { asciiCode: 0x61 + (cp - 0x1d482), variant: "bold-italic" };
  // Script (1D49C..1D4CF)
  if (cp >= 0x1d49c && cp <= 0x1d4b5) return { asciiCode: 0x41 + (cp - 0x1d49c), variant: "script" };
  if (cp >= 0x1d4b6 && cp <= 0x1d4cf) return { asciiCode: 0x61 + (cp - 0x1d4b6), variant: "script" };
  // Bold Script (1D4D0..1D503)
  if (cp >= 0x1d4d0 && cp <= 0x1d4e9) return { asciiCode: 0x41 + (cp - 0x1d4d0), variant: "bold-script" };
  if (cp >= 0x1d4ea && cp <= 0x1d503) return { asciiCode: 0x61 + (cp - 0x1d4ea), variant: "bold-script" };
  // Fraktur (1D504..1D537)
  if (cp >= 0x1d504 && cp <= 0x1d51d) return { asciiCode: 0x41 + (cp - 0x1d504), variant: "fraktur" };
  if (cp >= 0x1d51e && cp <= 0x1d537) return { asciiCode: 0x61 + (cp - 0x1d51e), variant: "fraktur" };
  // Double-Struck (1D538..1D56B) & Digits (1D7D8..1D7E1)
  if (cp >= 0x1d538 && cp <= 0x1d551) return { asciiCode: 0x41 + (cp - 0x1d538), variant: "double-struck" };
  if (cp >= 0x1d552 && cp <= 0x1d56b) return { asciiCode: 0x61 + (cp - 0x1d552), variant: "double-struck" };
  if (cp >= 0x1d7d8 && cp <= 0x1d7e1) return { asciiCode: 0x30 + (cp - 0x1d7d8), variant: "double-struck" };
  // Bold Fraktur (1D56C..1D59F)
  if (cp >= 0x1d56c && cp <= 0x1d585) return { asciiCode: 0x41 + (cp - 0x1d56c), variant: "bold-fraktur" };
  if (cp >= 0x1d586 && cp <= 0x1d59f) return { asciiCode: 0x61 + (cp - 0x1d586), variant: "bold-fraktur" };
  // Sans-serif / Monospace -> ánh xạ gọn về chữ cái thường/đậm/code
  if (cp >= 0x1d5a0 && cp <= 0x1d5b9) return { asciiCode: 0x41 + (cp - 0x1d5a0), variant: "sans" };
  if (cp >= 0x1d5ba && cp <= 0x1d5d3) return { asciiCode: 0x61 + (cp - 0x1d5ba), variant: "sans" };
  if (cp >= 0x1d5d4 && cp <= 0x1d5ed) return { asciiCode: 0x41 + (cp - 0x1d5d4), variant: "bold" };
  if (cp >= 0x1d5ee && cp <= 0x1d607) return { asciiCode: 0x61 + (cp - 0x1d5ee), variant: "bold" };
  if (cp >= 0x1d670 && cp <= 0x1d689) return { asciiCode: 0x41 + (cp - 0x1d670), variant: "mono" };
  if (cp >= 0x1d68a && cp <= 0x1d6a3) return { asciiCode: 0x61 + (cp - 0x1d68a), variant: "mono" };
  if (cp >= 0x1d7ce && cp <= 0x1d7d7) return { asciiCode: 0x30 + (cp - 0x1d7ce), variant: "bold" };
  if (DOUBLE_STRUCK_LETTERLIKE[cp] !== undefined) return { asciiCode: DOUBLE_STRUCK_LETTERLIKE[cp]!, variant: "double-struck" };
  if (SCRIPT_LETTERLIKE[cp] !== undefined) return { asciiCode: SCRIPT_LETTERLIKE[cp]!, variant: "script" };
  if (FRAKTUR_LETTERLIKE[cp] !== undefined) return { asciiCode: FRAKTUR_LETTERLIKE[cp]!, variant: "fraktur" };
  return null;
}

const GREEK_UPPER = new Set<number>([
  0x0391, 0x0392, 0x0393, 0x0394, 0x0395, 0x0396, 0x0397, 0x0398, 0x0399, 0x039a,
  0x039b, 0x039c, 0x039d, 0x039e, 0x039f, 0x03a0, 0x03a1, 0x03a3, 0x03a4, 0x03a5,
  0x03a6, 0x03a7, 0x03a8, 0x03a9, 0x03d2, 0x2206, 0x2126,
]);

const GREEK_LOWER = new Set<number>([
  0x03b1, 0x03b2, 0x03b3, 0x03b4, 0x03b5, 0x03b6, 0x03b7, 0x03b8, 0x03b9, 0x03ba,
  0x03bb, 0x03bc, 0x03bd, 0x03be, 0x03bf, 0x03c0, 0x03c1, 0x03c2, 0x03c3, 0x03c4,
  0x03c5, 0x03c6, 0x03c7, 0x03c8, 0x03c9, 0x03d1, 0x03d5, 0x03d6, 0x03f0, 0x03f1, 0x03f5,
]);

// Ký hiệu nằm trong font MT Extra (style TF_MTEXTRA = 11) thay vì Adobe Symbol:
const MTEXTRA_CODEPOINTS = new Set<number>([
  0x210f, // ℏ (\hbar)
  0x2113, // ℓ (\ell)
  0x2210, // ∐ (\coprod)
  0x2213, // ∓ (\mp)
  0x2221, // ∡ (\measuredangle)
  0x2222, // ∢ (\sphericalangle)
  0x2225, // ∥ (\parallel)
  0x2226, // ∦ (\nparallel)
  0x222c, // ∬
  0x222d, // ∭
  0x222e, // ∮
  0x22ee, // ⋮ (\vdots)
  0x22ef, // ⋯ (\cdots)
  0x22f0, // ⋰ (\iddots)
  0x22f1, // ⋱ (\ddots)
  0x25b3, // △ (\triangle / \vartriangle)
  0x25a1, // □ (\square)
]);

// Ánh xạ các ký tự Unicode mở rộng > 0xFFFF hoặc biến thể MathJax sang MTCode 16-bit chuẩn
const MTCODE_NORMALIZE: Record<number, number> = {
  0x2a7d: 0x2264, // ⩽ -> ≤
  0x2a7e: 0x2265, // ⩾ -> ≥
  0x27f5: 0x2190, // ⟵ -> ←
  0x27f6: 0x2192, // ⟶ -> →
  0x27f7: 0x2194, // ⟷ -> ↔
  0x27f8: 0x21d0, // ⟸ -> ⇐
  0x27f9: 0x21d2, // ⟹ -> ⇒
  0x27fa: 0x21d4, // ⟺ -> ⇔
  0x27fc: 0x21a6, // ⟼ -> ↦
  0x27e8: 0x2329, // ⟨ -> 〈 (MTCode chuẩn của ngoặc nhọn trái)
  0x27e9: 0x232a, // ⟩ -> 〉
  0x2206: 0x0394, // ∆ -> Δ
  0x2205: 0x2205, // ∅
  0x2300: 0x2205, // ⌀ (\varnothing) -> ∅
  0x2061: 0, 0x2062: 0, 0x2063: 0, 0x2064: 0, 0x200b: 0,
  0x2146: 0x0064, // ⅆ -> d
  0x2147: 0x0065, // ⅇ -> e
  0x2148: 0x0069, // ⅈ -> i
  0x2217: 0x002a, // ∗ -> *
  0x2223: 0x007c, // ∣ -> |
};

function isSymbolBlock(code: number): boolean {
  return (code >= 0x2000 && code <= 0x2bff) || code === 0x00b0 || code === 0x00b1 || code === 0x00d7 || code === 0x00f7 || code === 0x00ac || code === 0x00b7;
}

// ── Các hàm dựng mẫu (Template Builders) chuẩn MTEF v5 ──────────────────

function fraction(num: Uint8Array, den: Uint8Array, variation = 0): Uint8Array {
  return concat([
    tmplHeader(11, variation),
    line(), num, END,
    SIZE_FULL,
    line(), den, END,
    END,
    SIZE_FULL,
  ]);
}

function sqrtRadical(rad: Uint8Array): Uint8Array {
  return concat([
    tmplHeader(10, 0),
    line(), rad, END,
    SIZE_SUB, line(true),
    END,
    SIZE_FULL,
  ]);
}

function nrootRadical(deg: Uint8Array, rad: Uint8Array): Uint8Array {
  return concat([
    tmplHeader(10, 1),
    line(), rad, END,
    SIZE_SUB, line(), deg, END,
    END,
    SIZE_FULL,
  ]);
}

function subscript(sub: Uint8Array, precedes = false): Uint8Array {
  return concat([
    tmplHeader(27, precedes ? 0x01 : 0x00),
    SIZE_SUB,
    line(), sub, END,
    line(true),
    END,
    SIZE_FULL,
  ]);
}

function superscript(sup: Uint8Array, precedes = false): Uint8Array {
  return concat([
    tmplHeader(28, precedes ? 0x01 : 0x00),
    SIZE_SUB,
    line(true),
    line(), sup, END,
    END,
    SIZE_FULL,
  ]);
}

function subsuperscript(sub: Uint8Array | null, sup: Uint8Array | null, precedes = false): Uint8Array {
  if (sub && !sup) return subscript(sub, precedes);
  if (!sub && sup) return superscript(sup, precedes);
  return concat([
    tmplHeader(29, precedes ? 0x01 : 0x00),
    SIZE_SUB,
    sub ? concat([line(), sub, END]) : line(true),
    sup ? concat([line(), sup, END]) : line(true),
    END,
    SIZE_FULL,
  ]);
}

// ── Mẫu ngoặc co giãn (ParBoxClass — BẮT BUỘC dùng TF_EXPAND = 22) ──────
const FENCE_SELECTORS: Record<string, number> = {
  "⟨⟩": 0, "〈〉": 0, "<>": 0,
  "()": 1,
  "{}": 2,
  "[]": 3,
  "||": 4, "∣∣": 4,
  "‖‖": 5, "∥∥": 5,
  "⌊⌋": 6,
  "⌈⌉": 7,
  "⟦⟧": 8,
};

const FENCE_SELECTOR_BY_CHAR: Record<string, number> = {
  "(": 1, ")": 1,
  "{": 2, "}": 2,
  "[": 3, "]": 3,
  "|": 4, "∣": 4,
  "‖": 5, "∥": 5,
  "⟨": 0, "⟩": 0, "〈": 0, "〉": 0,
  "⌊": 6, "⌋": 6,
  "⌈": 7, "⌉": 7,
  "⟦": 8, "⟧": 8,
};

const INTERVAL_FENCE_CODES: Record<string, number> = {
  "(": 0, ")": 1, "[": 2, "]": 3,
};

function expandFenceMtCode(ch: string): number {
  if (ch === "⟨" || ch === "〈") return 0x2329;
  if (ch === "⟩" || ch === "〉") return 0x232a;
  if (ch === "∣") return 0x007c;
  if (ch === "∥" || ch === "‖") return 0x2016;
  if (ch === "⟦") return 0x301a;
  if (ch === "⟧") return 0x301b;
  return ch.codePointAt(0) ?? 0x28;
}

// innerIsRawPile = true khi nội dung là bản ghi PILE trực tiếp (ví dụ hệ phương trình 1 cột
// trong de-mau.docx oleObject66.bin: TMPL -> PILE -> CHAR '{' -> END).
function fenceTemplate(openRaw: string, closeRaw: string, inner: Uint8Array, innerIsRawPile = false): Uint8Array | null {
  const open = openRaw.trim();
  const close = closeRaw.trim();
  const hasOpen = open !== "" && open !== ".";
  const hasClose = close !== "" && close !== ".";
  if (!hasOpen && !hasClose) return null;

  const parts: Uint8Array[] = [];
  const pairKey = `${hasOpen ? open : ""}${hasClose ? close : ""}`;
  const matched = hasOpen && hasClose ? FENCE_SELECTORS[pairKey] : undefined;

  if (matched !== undefined) {
    parts.push(tmplHeader(matched, 0x03, 0));
  } else if (hasOpen && hasClose) {
    const leftCode = INTERVAL_FENCE_CODES[open];
    const rightCode = INTERVAL_FENCE_CODES[close];
    if (leftCode === undefined || rightCode === undefined) return null;
    parts.push(tmplHeader(9, leftCode | (rightCode << 4), 0));
  } else {
    const single = FENCE_SELECTOR_BY_CHAR[hasOpen ? open : close];
    if (single === undefined) return null;
    parts.push(tmplHeader(single, hasOpen ? 0x01 : 0x02, 0));
  }

  if (innerIsRawPile) {
    parts.push(inner);
  } else {
    parts.push(line(), inner, END);
  }
  if (hasOpen) parts.push(charRecord(TF_EXPAND, expandFenceMtCode(open)));
  if (hasClose) parts.push(charRecord(TF_EXPAND, expandFenceMtCode(close)));
  parts.push(END);
  return concat(parts);
}

// ── Mẫu PILE (cột chồng các dòng) & MATRIX (bảng / ma trận / định thức) ─
function buildPile(linesBytes: Uint8Array[], halign = 1, valign = 1): Uint8Array {
  const parts: Uint8Array[] = [bytes(0x04, 0x00, halign, valign)];
  for (const l of linesBytes) {
    parts.push(line(), l, END);
  }
  parts.push(END);
  return concat(parts);
}

function parsePartitionLines(spec: string | undefined, countPlusOne: number): Uint8Array {
  const byteCount = Math.ceil((countPlusOne * 2) / 8);
  const out = new Uint8Array(byteCount);
  if (!spec || !spec.trim() || spec.trim() === "none") return out;
  const tokens = spec.trim().split(/\s+/);
  // Trong MathML rowlines/columnlines liệt kê vạch ngăn GIỮA các hàng/cột (index 1..count-1)
  for (let i = 1; i < countPlusOne - 1; i += 1) {
    const tok = tokens[Math.min(i - 1, tokens.length - 1)] ?? "none";
    const code = tok === "solid" ? 1 : tok === "dashed" ? 2 : tok === "dotted" ? 3 : 0;
    if (code) {
      const bitPos = i * 2;
      const byteIdx = bitPos >> 3;
      const shift = bitPos & 7;
      out[byteIdx] = (out[byteIdx] ?? 0) | (code << shift);
    }
  }
  return out;
}

function encodeMtable(ctx: EncodeContext, node: MmlNode, asRawSingleColPile = false): { bytes: Uint8Array; isRawPile: boolean } {
  const rowNodes = node.children.filter((c) => c.tag === "mtr" || c.tag === "mlabeledtr");
  if (!rowNodes.length) return { bytes: new Uint8Array(0), isRawPile: false };

  const grid: MmlNode[][] = rowNodes.map((tr) => {
    const cells = tr.children.filter((c) => c.tag === "mtd");
    if (tr.tag === "mlabeledtr" && cells.length > 1) {
      // Nhãn phương trình nằm ở cột đầu của mlabeledtr -> chuyển xuống cột cuối
      return [...cells.slice(1), cells[0]!];
    }
    return cells;
  });

  const rows = Math.min(250, grid.length);
  const cols = Math.min(250, Math.max(1, ...grid.map((r) => r.length)));

  const colAlignAttr = (node.attrs.columnalign ?? "").trim().split(/\s+/)[0] ?? "";
  const halign = colAlignAttr === "left" ? 1 : colAlignAttr === "right" ? 3 : 2;

  // Hệ phương trình 1 cột (như oleObject66.bin trong de-mau.docx) -> dùng PILE gọn nhẹ chuẩn MathType!
  if (asRawSingleColPile && cols === 1 && !node.attrs.rowlines && !node.attrs.frame) {
    const linesBytes = grid.slice(0, rows).map((r) => (r[0] ? encodeChildren(ctx, r[0]) : new Uint8Array(0)));
    return { bytes: buildPile(linesBytes, 1, 1), isRawPile: true };
  }

  const rowParts = parsePartitionLines(node.attrs.rowlines, rows + 1);
  const colParts = parsePartitionLines(node.attrs.columnlines, cols + 1);
  if (node.attrs.frame === "solid") {
    // Đóng khung ngoài bảng: biên 0 và biên cuối = solid (1)
    rowParts[0] = (rowParts[0] ?? 0) | 0x01;
    const rLastBit = rows * 2;
    rowParts[rLastBit >> 3] = (rowParts[rLastBit >> 3] ?? 0) | (1 << (rLastBit & 7));
    colParts[0] = (colParts[0] ?? 0) | 0x01;
    const cLastBit = cols * 2;
    colParts[cLastBit >> 3] = (colParts[cLastBit >> 3] ?? 0) | (1 << (cLastBit & 7));
  }

  // MATRIX record (5): options=0, valign=4 (math axis), h_just, v_just=1 (center baseline), rows, cols
  const parts: Uint8Array[] = [
    bytes(0x05, 0x00, 4, halign, 1, rows, cols),
    rowParts,
    colParts,
  ];
  for (let r = 0; r < rows; r += 1) {
    const row = grid[r] ?? [];
    for (let c = 0; c < cols; c += 1) {
      const cell = row[c];
      const cellBytes = cell ? encodeChildren(ctx, cell) : new Uint8Array(0);
      parts.push(line(), cellBytes, END);
    }
  }
  parts.push(END);
  return { bytes: concat(parts), isRawPile: false };
}

// ── Toán tử lớn N-ngôi (BigOpBoxClass: tích phân, tổng, tích, hợp, giao) ─
// ĐÃ KIỂM CHỨNG TRỰC TIẾP TRÊN de-mau.docx (oleObject8, 13, 51, 87) VÀ
// Presentation MathML input.tdl dòng 808–813:
//   Thứ tự ô con BẮT BUỘC là:
//     1) main LINE (biểu thức dưới dấu tích phân/tổng; LINE rỗng 01 00 00 nếu đứng độc lập)
//     2) SIZE_SUB (0x0B) + lower LINE (cận dưới, hoặc LINE NULL 01 01 nếu không có)
//     3) upper LINE (cận trên, hoặc LINE NULL 01 01 nếu không có)
//     4) SIZE_SYM (0x0D) + CHAR của dấu toán tử lớn (∫, ∑, ∏, ∪, ∩…)
//     5) END (0x00) rồi SIZE_FULL (0x0A)
interface BigOpInfo {
  selector: number;
  baseVariation: number;
  opTypeface: number;
  opMtCode: number;
  isIntegral: boolean;
}

const BIGOP_BY_CHAR: Record<string, BigOpInfo> = {
  "∫": { selector: 15, baseVariation: 0x01, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true },
  "∬": { selector: 15, baseVariation: 0x02, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true },
  "∭": { selector: 15, baseVariation: 0x03, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true },
  "∮": { selector: 15, baseVariation: 0x05, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true }, // tvINT_1 | tvINT_LOOP
  "∯": { selector: 15, baseVariation: 0x06, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true }, // tvINT_2 | tvINT_LOOP
  "∰": { selector: 15, baseVariation: 0x07, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true }, // tvINT_3 | tvINT_LOOP
  "∲": { selector: 15, baseVariation: 0x09, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true }, // tvINT_1 | tvINT_CW_LOOP
  "∳": { selector: 15, baseVariation: 0x0d, opTypeface: TF_SYMBOL, opMtCode: 0x222b, isIntegral: true }, // tvINT_1 | tvINT_CCW_LOOP
  "∑": { selector: 16, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2211, isIntegral: false },
  "∏": { selector: 17, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x220f, isIntegral: false },
  "∐": { selector: 18, baseVariation: 0x00, opTypeface: TF_MTEXTRA, opMtCode: 0x2210, isIntegral: false },
  "⋃": { selector: 19, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x222a, isIntegral: false },
  "∪": { selector: 19, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x222a, isIntegral: false },
  "⋂": { selector: 20, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2229, isIntegral: false },
  "∩": { selector: 20, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2229, isIntegral: false },
  "⨁": { selector: 22, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2295, isIntegral: false },
  "⨂": { selector: 22, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2297, isIntegral: false },
  "⋁": { selector: 22, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2228, isIntegral: false },
  "⋀": { selector: 22, baseVariation: 0x00, opTypeface: TF_SYMBOL, opMtCode: 0x2227, isIntegral: false },
};

interface ExtractedBigOp {
  info: BigOpInfo;
  lowerNode: MmlNode | null;
  upperNode: MmlNode | null;
  sumStyleLimits: boolean;
}

function extractBigOp(node: MmlNode, inline: boolean): ExtractedBigOp | null {
  const unwrapMo = (n: MmlNode): string | null => {
    if (n.tag === "mo" || n.tag === "mi") return leafText(n).trim();
    if (n.tag === "mrow" && n.children.length === 1 && n.children[0]) return unwrapMo(n.children[0]);
    return null;
  };
  if (node.tag === "mo") {
    const ch = leafText(node).trim();
    const info = BIGOP_BY_CHAR[ch];
    // Chỉ biến <mo> trần thành mẫu BigOp cho tích phân & ∑/∏/∐/⋃/⋂ (tránh biến A ∪ B nhị ngôi thành mẫu hợp n-ngôi!)
    if (info && ch !== "∪" && ch !== "∩") {
      return { info, lowerNode: null, upperNode: null, sumStyleLimits: !info.isIntegral && !inline };
    }
    return null;
  }
  if (node.tag === "msub" || node.tag === "msup" || node.tag === "msubsup" || node.tag === "munder" || node.tag === "mover" || node.tag === "munderover") {
    const base = node.children[0];
    if (!base) return null;
    const ch = unwrapMo(base);
    if (!ch) return null;
    const info = BIGOP_BY_CHAR[ch];
    if (!info) return null;
    const isUnderOverTag = node.tag === "munder" || node.tag === "mover" || node.tag === "munderover";
    // Trong SGK Việt Nam (de-mau.docx oleObject51, 87), tích phân dùng variation 0x71 (cận đặt trên/dưới hoặc theo munderover);
    // msubsup trên tích phân mà không ép \limits vẫn có thể dùng 0x71 (chuẩn SGK VN) hoặc 0x31 (cận bên).
    // Đặt 0x71 khi munderover (hoặc tích phân chuẩn SGK VN!) — khớp byte-for-byte với de-mau.docx!
    const sumStyleLimits = isUnderOverTag || info.isIntegral || !inline;
    if (node.tag === "msub" || node.tag === "munder") {
      return { info, lowerNode: node.children[1] ?? null, upperNode: null, sumStyleLimits };
    }
    if (node.tag === "msup" || node.tag === "mover") {
      return { info, lowerNode: null, upperNode: node.children[1] ?? null, sumStyleLimits };
    }
    return { info, lowerNode: node.children[1] ?? null, upperNode: node.children[2] ?? null, sumStyleLimits };
  }
  return null;
}

function buildBigOpTemplate(
  ctx: EncodeContext,
  bigop: ExtractedBigOp,
  mainBytes: Uint8Array,
): Uint8Array {
  const lowerBytes = bigop.lowerNode ? encodeInScript(ctx, () => encodeNode(ctx, bigop.lowerNode!)) : null;
  const upperBytes = bigop.upperNode ? encodeInScript(ctx, () => encodeNode(ctx, bigop.upperNode!)) : null;
  let variation = bigop.info.baseVariation;
  if (lowerBytes) variation |= 0x10;
  if (upperBytes) variation |= 0x20;
  if ((lowerBytes || upperBytes) && bigop.sumStyleLimits) variation |= 0x40;

  return concat([
    tmplHeader(bigop.info.selector, variation, 0),
    line(), mainBytes, END,
    SIZE_SUB,
    lowerBytes ? concat([line(), lowerBytes, END]) : line(true),
    upperBytes ? concat([line(), upperBytes, END]) : line(true),
    SIZE_SYM,
    charRecord(bigop.info.opTypeface, bigop.info.opMtCode),
    END,
    SIZE_FULL,
  ]);
}

// Mẫu giới hạn LimBoxClass (tmLIM = 23): [main LINE, SIZE_SUB, lower LINE/NULL, upper LINE/NULL, END, SIZE_FULL]
function buildLimTemplate(mainBytes: Uint8Array, lowerBytes: Uint8Array | null, upperBytes: Uint8Array | null): Uint8Array {
  let variation = 0;
  if (lowerBytes) variation |= 0x10;
  if (upperBytes) variation |= 0x20;
  if (lowerBytes || upperBytes) variation |= 0x40;
  return concat([
    tmplHeader(23, variation, 0),
    line(), mainBytes, END,
    SIZE_SUB,
    lowerBytes ? concat([line(), lowerBytes, END]) : line(true),
    upperBytes ? concat([line(), upperBytes, END]) : line(true),
    END,
    SIZE_FULL,
  ]);
}

// Mẫu ngoặc ngang HFenceBoxClass (tmHBRACE = 24, tmHBRACK = 25):
// [main LINE, SIZE_SUB, small LINE/NULL, CHAR(TF_EXPAND, braceChar), END, SIZE_FULL]
function buildHFenceTemplate(
  selector: 24 | 25,
  isTop: boolean,
  mainBytes: Uint8Array,
  labelBytes: Uint8Array | null,
  fenceCharCode: number,
): Uint8Array {
  const variation = isTop ? 0x01 : 0x00; // tvHB_TOP = 0x01
  return concat([
    tmplHeader(selector, variation, 0),
    line(), mainBytes, END,
    SIZE_SUB,
    labelBytes ? concat([line(), labelBytes, END]) : line(true),
    charRecord(TF_EXPAND, fenceCharCode),
    END,
    SIZE_FULL,
  ]);
}

// Mẫu mũi tên mang chữ ArroBoxClass (tmARROW = 14):
// [SIZE_SUB, top LINE/NULL, bottom LINE/NULL, SIZE_FULL, CHAR(TF_EXPAND, arrowCode), END, SIZE_FULL]
function buildArrowTemplate(
  arrowText: string,
  topBytes: Uint8Array | null,
  bottomBytes: Uint8Array | null,
): Uint8Array {
  let variation = 0x00;
  let arrowCode = 0x2192;
  if (arrowText.includes("↔") || arrowText.includes("⟷") || arrowText.includes("⇔") || arrowText.includes("⟺")) {
    variation |= 0x10 | 0x20; // cả trái lẫn phải
    arrowCode = 0x2194;
  } else if (arrowText.includes("←") || arrowText.includes("⟵") || arrowText.includes("⇐") || arrowText.includes("⟸")) {
    variation |= 0x10; // tvAR_LEFT
    arrowCode = 0x2190;
  } else {
    variation |= 0x20; // tvAR_RIGHT
    arrowCode = 0x2192;
  }
  if (topBytes) variation |= 0x04; // tvAR_TOP
  if (bottomBytes) variation |= 0x08; // tvAR_BOTTOM
  return concat([
    tmplHeader(14, variation, 0),
    SIZE_SUB,
    topBytes ? concat([line(), topBytes, END]) : line(true),
    bottomBytes ? concat([line(), bottomBytes, END]) : line(true),
    SIZE_FULL,
    charRecord(TF_EXPAND, arrowCode),
    END,
    SIZE_FULL,
  ]);
}

// Mẫu HatBoxClass (tmVEC=31, tmTILDE=32, tmHAT=33, tmARC=34):
// [main LINE, CHAR(TF_EXPAND, hatCharCode), END]
function buildHatBoxTemplate(selector: number, variation: number, mainBytes: Uint8Array, expandMtCode: number): Uint8Array {
  return concat([
    tmplHeader(selector, variation, 0),
    line(), mainBytes, END,
    charRecord(TF_EXPAND, expandMtCode),
    END,
  ]);
}

// ── Dấu nhấn một ký tự (EMBELL) & nhận diện mũi tên / thanh / mũ / cung ─
const EMBELL_KINDS: Record<string, number> = {
  "˙": 2, ".": 2, "\u0307": 2, // emb1DOT
  "¨": 3, "\u0308": 3, // emb2DOT
  "\u20db": 4, // emb3DOT
  "\u20dc": 24, // emb4DOT
  "~": 8, "˜": 8, "∼": 8, "\u0303": 8, // embTILDE
  "^": 9, "ˆ": 9, "∧": 9, "\u0302": 9, // embHAT
  "→": 11, "⟶": 11, "\u20d7": 11, // embRARROW
  "←": 12, "⟵": 12, "\u20d6": 12, // embLARROW
  "↔": 13, "⟷": 13, "\u20e1": 13, // embBARROW
  "⇀": 14, "\u20d1": 14, // embR1ARROW
  "↼": 15, "\u20d0": 15, // embL1ARROW
  "¯": 17, "ˉ": 17, "―": 17, "−": 17, "-": 17, "‾": 17, "\u0304": 17, "\u0305": 17, // embOBAR
  "\u2322": 19, "\u2312": 19, "\u2040": 19, // embFROWN (cung lượng giác \overset{\frown}{...})
  "\u2323": 20, "\u203f": 20, // embSMILE
};

const UNDER_EMBELL_KINDS: Record<string, number> = {
  "_": 29, "¯": 29, "ˉ": 29, "―": 29, "−": 29, "-": 29, "̲": 29, // embU_BAR
  "~": 30, "˜": 30, "∼": 30, // embU_TILDE
  "⌢": 31, "⌒": 31, // embU_FROWN
  "⌣": 32, // embU_SMILE
  "→": 33, "⟶": 33, "\u20ef": 33, // embU_RARROW
  "←": 34, "⟵": 34, "\u20ee": 34, // embU_LARROW
  "↔": 35, "⟷": 35, // embU_BARROW
};

const PRIME_EMBELL: Record<string, number[]> = {
  "′": [5], "'": [5], "ʹ": [5],
  "″": [6], "''": [6], "′′": [6],
  "‴": [18], "'''": [18], "′′′": [18],
  "⁗": [6, 6], "''''": [6, 6],
  "‵": [7],
};

function singleCharOf(node: MmlNode): { ch: string; code: number } | null {
  if (node.tag === "mrow" && node.children.length === 1 && node.children[0]) {
    return singleCharOf(node.children[0]);
  }
  if (node.tag !== "mi" && node.tag !== "mo" && node.tag !== "mn") return null;
  const text = leafText(node).trim();
  const chars = [...text];
  if (chars.length !== 1) return null;
  const ch = chars[0] ?? "";
  return { ch, code: ch.codePointAt(0) ?? 0 };
}

function encodeSingleCharNode(ctx: EncodeContext, node: MmlNode): Uint8Array | null {
  if (node.tag === "mrow" && node.children.length === 1 && node.children[0]) {
    return encodeSingleCharNode(ctx, node.children[0]);
  }
  if (!singleCharOf(node)) return null;
  const encoded = encodeNode(ctx, node);
  // Bản ghi CHAR đơn có byte đầu là 0x02 (5 hoặc 6 byte, chưa có EMBELL).
  if (encoded.length >= 5 && encoded.length <= 8 && encoded[0] === 0x02 && ((encoded[1] ?? 0) & CHAR_OPT_EMBELL) === 0) {
    return encoded;
  }
  return null;
}

function withEmbell(baseCharRecord: Uint8Array, kinds: number[]): Uint8Array {
  const flagged = new Uint8Array(baseCharRecord);
  flagged[1] = (flagged[1] ?? 0) | CHAR_OPT_EMBELL;
  return concat([flagged, ...kinds.map((kind) => embellRecord(kind)), END]);
}

// ── Bộ đi cây MathML -> MTEF v5 ──────────────────────────────────────────
const OP_MAP: Record<string, number> = {
  "<=": 0x2264, ">=": 0x2265, "!=": 0x2260, "->": 0x2192, "<-": 0x2190, "...": 0x2026,
};

const INVISIBLE = new Set(["\u200b", "\u2061", "\u2062", "\u2063", "\u2064", "\ufeff"]);

const LIMIT_OPERATOR_NAMES = new Set([
  "lim", "liminf", "limsup", "lim inf", "lim sup",
  "max", "min", "sup", "inf", "det", "gcd", "Pr", "hom", "ker", "arg", "deg", "dim",
]);

function isArrowText(s: string): boolean {
  return /^(?:→|←|↔|⟶|⟵|⟷|⇒|⇐|⇔|⟹|⟸|⟺|↦|⟼|⇀|↼)$/.test(s);
}

function encodeStyledCodePoint(ctx: EncodeContext, cpInput: number, variantAttr: string, defaultItalic: boolean): Uint8Array {
  const plane1 = decodeMathAlphanumeric(cpInput);
  const cp = plane1 ? plane1.asciiCode : (MTCODE_NORMALIZE[cpInput] ?? cpInput);
  if (cp === 0) return new Uint8Array(0);
  const variant = plane1 ? plane1.variant : variantAttr;

  if (GREEK_UPPER.has(cp)) return charRecord(TF_UCGREEK, cp);
  if (GREEK_LOWER.has(cp)) return charRecord(TF_LCGREEK, cp);

  const ch = String.fromCodePoint(cp);
  if (DOUBLE_STRUCK_UNICODE_MTEXTRA.has(cp)) {
    return charRecord(TF_MTEXTRA, cp);
  }
  if (variant === "double-struck") {
    const mtExtraCode = DOUBLE_STRUCK_ASCII_TO_MTEXTRA[ch];
    if (mtExtraCode !== undefined) {
      return charRecord(TF_MTEXTRA, mtExtraCode);
    }
    const tf = getExplicitTypeface(ctx, "euclid_math_two", 0);
    return charRecord(tf, cp <= 0xffff ? cp : 0x3f);
  }
  if (variant === "script" || variant === "caligraphic") {
    const tf = getExplicitTypeface(ctx, "euclid_math_one", 0);
    return charRecord(tf, cp <= 0xffff ? cp : 0x41);
  }
  if (variant === "bold-script") {
    const tf = getExplicitTypeface(ctx, "euclid_math_one", 1);
    return charRecord(tf, cp <= 0xffff ? cp : 0x41);
  }
  if (variant === "fraktur") {
    const tf = getExplicitTypeface(ctx, "euclid_fraktur", 0);
    return charRecord(tf, cp <= 0xffff ? cp : 0x41);
  }
  if (variant === "bold-fraktur") {
    const tf = getExplicitTypeface(ctx, "euclid_fraktur", 1);
    return charRecord(tf, cp <= 0xffff ? cp : 0x41);
  }
  if (MTEXTRA_CODEPOINTS.has(cp)) return charRecord(TF_MTEXTRA, cp);
  if (isSymbolBlock(cp)) return charRecord(TF_SYMBOL, cp);
  if (cp > 0xffff) return charRecord(TF_TEXT, 0x3f);

  if (variant === "bold" || variant === "bold-italic" || variant === "bold-sans-serif") {
    return charRecord(TF_VECTOR, cp);
  }
  if (variant === "monospace" || variant === "mono") {
    return charRecord(9, cp); // fnUSER1 = Courier New
  }
  if (variant === "normal" || variant === "sans-serif" || variant === "sans") {
    if (cp >= 0x30 && cp <= 0x39) return charRecord(TF_NUMBER, cp);
    return charRecord(TF_FUNCTION, cp);
  }
  if (variant === "italic") {
    return charRecord(TF_VARIABLE, cp);
  }
  if ((cp >= 0x30 && cp <= 0x39)) return charRecord(TF_NUMBER, cp);
  return charRecord(defaultItalic ? TF_VARIABLE : TF_TEXT, cp);
}

function encodeMi(ctx: EncodeContext, node: MmlNode): Uint8Array {
  const text = leafText(node).trim();
  if (!text) return new Uint8Array(0);
  const chars = [...text].filter((ch) => !INVISIBLE.has(ch));
  if (!chars.length) return new Uint8Array(0);
  const variant = node.attrs.mathvariant ?? "";

  if (chars.length === 1) {
    const code = chars[0]!.codePointAt(0) ?? 0;
    return encodeStyledCodePoint(ctx, code, variant, true);
  }
  // Nếu có mathvariant đặc biệt trên chuỗi nhiều ký tự (\mathbf{AB}, \mathcal{AB}, \mathrm{dx})
  if (variant && variant !== "normal") {
    return concat(chars.map((ch) => encodeStyledCodePoint(ctx, ch.codePointAt(0) ?? 0x20, variant, false)));
  }
  // mi nhiều ký tự = tên hàm (sin, cos, ln, log, tan, cot, arcsin…): style Function + cờ FUNC_START
  return concat(
    chars.map((ch, idx) => {
      const cp = ch.codePointAt(0) ?? 0x20;
      if (GREEK_UPPER.has(cp)) return charRecord(TF_UCGREEK, cp);
      if (GREEK_LOWER.has(cp)) return charRecord(TF_LCGREEK, cp);
      if (cp <= 0xffff && !/[A-Za-z0-9]/.test(ch) && cp > 0x7f) return charRecord(TF_TEXT, cp);
      return charRecord(TF_FUNCTION, cp <= 0xffff ? cp : 0x20, idx === 0 ? CHAR_OPT_FUNC_START : 0);
    }),
  );
}

function encodeMn(ctx: EncodeContext, node: MmlNode): Uint8Array {
  const text = leafText(node).trim();
  const variant = node.attrs.mathvariant ?? "";
  return concat(
    [...text]
      .filter((ch) => !INVISIBLE.has(ch))
      .map((ch) => {
        const code = ch.codePointAt(0) ?? 0x20;
        if (variant && variant !== "normal") return encodeStyledCodePoint(ctx, code, variant, false);
        if ((ch >= "0" && ch <= "9") || ch === "." || ch === ",") return charRecord(TF_NUMBER, code);
        return encodeStyledCodePoint(ctx, code, "", true);
      }),
  );
}

function encodeMo(_ctx: EncodeContext, node: MmlNode): Uint8Array {
  const text = leafText(node).trim();
  if (!text) return new Uint8Array(0);
  const mapped = OP_MAP[text];
  if (mapped !== undefined) return charRecord(TF_SYMBOL, mapped);
  const chars = [...text].filter((ch) => !INVISIBLE.has(ch));
  if (!chars.length) return new Uint8Array(0);

  // Toán tử nhiều chữ cái (lim, max, min, sup, inf, det, mod…)
  if (chars.length > 1 && chars.every((ch) => /[A-Za-z ]/.test(ch))) {
    return concat(
      chars.map((ch, index) =>
        charRecord(TF_FUNCTION, ch.codePointAt(0) ?? 0x20, index === 0 ? CHAR_OPT_FUNC_START : 0),
      ),
    );
  }
  return concat(
    chars.map((ch) => {
      const rawCp = ch.codePointAt(0) ?? 0x20;
      const cp = MTCODE_NORMALIZE[rawCp] ?? rawCp;
      if (cp === 0) return new Uint8Array(0);
      // Dấu trừ ASCII '-' ở thẻ <mo> là dấu trừ toán học U+2212
      if (cp === 0x002d) return charRecord(TF_SYMBOL, 0x2212);
      if (cp === 0x2216) return charRecord(TF_FUNCTION, 0x005c);
      if (MTEXTRA_CODEPOINTS.has(cp)) return charRecord(TF_MTEXTRA, cp);
      if (GREEK_UPPER.has(cp)) return charRecord(TF_UCGREEK, cp);
      if (GREEK_LOWER.has(cp)) return charRecord(TF_LCGREEK, cp);
      // Các dấu ngoặc thường, dấu phẩy, chấm phẩy, dấu chấm câu không có trong Symbol
      // hoặc chuẩn MathType đặt ở style Function/Text (xem de-mau.docx oleObject51: '(' -> 82 28 00, ';' -> 82 3b 00)
      if (ch === "(" || ch === ")" || ch === "[" || ch === "]" || ch === "{" || ch === "}" || ch === ";" || ch === "," || ch === ":" || ch === "?" || ch === "!") {
        return charRecord(TF_FUNCTION, cp);
      }
      if (SYMBOL_ENC8[cp] !== undefined || isSymbolBlock(cp)) {
        return charRecord(TF_SYMBOL, cp <= 0xffff ? cp : 0x20);
      }
      return charRecord(TF_FUNCTION, cp <= 0xffff ? cp : 0x20);
    }),
  );
}

function encodeMtext(_ctx: EncodeContext, node: MmlNode): Uint8Array {
  const text = leafText(node);
  return concat(
    [...text]
      .filter((ch) => !INVISIBLE.has(ch))
      .map((ch) => {
        const cp = ch.codePointAt(0) ?? 0x20;
        // UTF-16 BMP (gồm toàn bộ tiếng Việt có dấu U+00C0..U+1EF9) lưu trực tiếp
        // trong MTCode 16-bit với style TF_TEXT (Times New Roman).
        return charRecord(TF_TEXT, cp <= 0xffff ? cp : 0x20);
      }),
  );
}

function encodeMspace(node: MmlNode): Uint8Array {
  const w = node.attrs.width ?? "";
  if (!w) return new Uint8Array(0);
  if (w.startsWith("-")) return new Uint8Array(0); // khoảng âm \! bỏ qua an toàn
  const val = Number.parseFloat(w);
  if (Number.isFinite(val) && val >= 0.12) {
    // \quad, \qquad, \; -> khoảng trắng không ngắt dòng (0x00A0 ở style Function, khớp oleObject13.bin!)
    return charRecord(TF_FUNCTION, 0x00a0);
  }
  return new Uint8Array(0);
}

function encodeChildren(ctx: EncodeContext, node: MmlNode): Uint8Array {
  return encodeSequence(ctx, node.children);
}

function childAt(node: MmlNode, index: number): MmlNode {
  const child = node.children[index];
  if (!child) throw new UnsupportedMml(`${node.tag} thiếu nút con ${index}`);
  return child;
}

// ── Nhận diện cặp ngoặc & gom tích phân/tổng trong dãy nút cùng cấp ──────
const FENCE_CLOSE_FOR: Record<string, string> = {
  "(": ")", "[": "]", "{": "}", "⟨": "⟩", "〈": "〉", "⌊": "⌋", "⌈": "⌉", "⟦": "⟧", "|": "|", "∣": "∣", "‖": "‖", "∥": "∥",
};

interface FenceTokenInfo {
  text: string;
  texclass?: string;
  // Khi nút đóng ngoặc bị bọc trong <msub>/<msup>/<msubsup> (ví dụ \left. \frac{x^2}{2} \right|_0^1)
  scriptWrapper?: { tag: "msub" | "msup" | "msubsup"; sub?: MmlNode; sup?: MmlNode };
}

function fenceTextOf(child: MmlNode): FenceTokenInfo | null {
  if (child.tag === "mo") {
    return { text: leafText(child).trim(), texclass: child.attrs["data-mjx-texclass"] };
  }
  if (child.tag === "mrow" && child.children.length === 1 && child.children[0]) {
    const inner = fenceTextOf(child.children[0]);
    if (inner) {
      return {
        ...inner,
        texclass: child.attrs["data-mjx-texclass"] ?? inner.texclass,
      };
    }
  }
  if ((child.tag === "msub" || child.tag === "msup" || child.tag === "msubsup") && child.children[0]) {
    const baseInfo = fenceTextOf(child.children[0]);
    if (baseInfo && (baseInfo.texclass === "CLOSE" || ")]}|∣‖∥⟩〉⌋⌉⟧.".includes(baseInfo.text))) {
      return {
        text: baseInfo.text,
        texclass: baseInfo.texclass ?? "CLOSE",
        scriptWrapper: {
          tag: child.tag,
          sub: child.tag === "msub" || child.tag === "msubsup" ? child.children[1] : undefined,
          sup: child.tag === "msup" ? child.children[1] : child.tag === "msubsup" ? child.children[2] : undefined,
        },
      };
    }
  }
  return null;
}

function findFenceEnd(children: MmlNode[], start: number): number {
  const stack: { expected: string; texclass: boolean }[] = [];
  for (let index = start; index < children.length; index += 1) {
    const info = fenceTextOf(children[index]!);
    if (!info) continue;
    const text = info.text;
    const isExplicitOpen = info.texclass === "OPEN";
    const isExplicitClose = info.texclass === "CLOSE";
    if ([...text].length > 1 && !isExplicitOpen && !isExplicitClose) continue;

    const top = stack[stack.length - 1];
    if (index > start && top) {
      if ((isExplicitClose && top.texclass) || (!top.texclass && !isExplicitOpen && top.expected === text)) {
        stack.pop();
        if (!stack.length) return index;
        continue;
      }
    }
    if (isExplicitOpen || (!isExplicitClose && FENCE_CLOSE_FOR[text] !== undefined)) {
      stack.push({ expected: FENCE_CLOSE_FOR[text] ?? "", texclass: isExplicitOpen });
      continue;
    }
    if (")]}⟩〉⌋⌉⟧".includes(text)) return -1;
  }
  return -1;
}

const RELATIONAL_STOP_OPS = new Set([
  "=", "<", ">", "≤", "≥", "⩽", "⩾", "≠", "≈", "≡", "≅", "∼", "∝",
  "→", "←", "↔", "⇒", "⇐", "⇔", "⟶", "⟵", "⟷", "⟹", "⟸", "⟺",
  "∈", "∉", "⊂", "⊃", "⊆", "⊇", ";", ",", ":",
]);

// Tìm điểm kết thúc biểu thức dưới dấu tích phân / tổng (integrand / summand)
// trong một dãy nút cùng cấp: dừng trước dấu quan hệ (=, <=, >=, ->, ;, ,) hoặc
// trước một dấu tích phân mới cùng cấp (trừ trường hợp tích phân bội \int \int).
function findBigOpOperandEnd(children: MmlNode[], opIndex: number, isIntegral: boolean): number {
  let depth = 0;
  for (let i = opIndex + 1; i < children.length; i += 1) {
    const child = children[i]!;
    const fInfo = fenceTextOf(child);
    if (fInfo) {
      if (fInfo.texclass === "OPEN" || (FENCE_CLOSE_FOR[fInfo.text] && fInfo.text !== "|" && fInfo.text !== "‖")) {
        depth += 1;
        continue;
      }
      if (fInfo.texclass === "CLOSE" || ")]}⟩〉⌋⌉⟧".includes(fInfo.text)) {
        if (depth === 0) return i;
        depth = Math.max(0, depth - 1);
        continue;
      }
    }
    if (depth === 0 && child.tag === "mo") {
      const opText = leafText(child).trim();
      if (RELATIONAL_STOP_OPS.has(opText)) return i;
      // Với tổng/tích (\sum a_k + b), dừng ở dấu +/- cấp ngoài sau khi đã có ít nhất 1 hạng tử
      if (!isIntegral && i > opIndex + 1 && (opText === "+" || opText === "−" || opText === "-" || opText === "±" || opText === "∓")) {
        return i;
      }
    }
  }
  return children.length;
}

function encodeSequence(ctx: EncodeContext, children: MmlNode[]): Uint8Array {
  const out: Uint8Array[] = [];
  let index = 0;
  while (index < children.length) {
    const child = children[index]!;

    // 1. Kiểm tra hàng rào ngoặc khớp cặp (\left...\right, \left\{ ... \right., \left. ... \right|_a^b, hoặc ngoặc thường)
    const info = fenceTextOf(child);
    if (info && (info.texclass === "OPEN" || FENCE_CLOSE_FOR[info.text] !== undefined)) {
      const end = findFenceEnd(children, index);
      if (end > index) {
        const closeInfo = fenceTextOf(children[end]!);
        if (closeInfo) {
          const innerSlice = children.slice(index + 1, end);
          // Đặc biệt: hệ phương trình 1 cột \begin{cases} x=1 \\ y=2 \end{cases} hoặc \left\{ \begin{array}{l}...\end{array} \right.
          let innerBytes: Uint8Array;
          let isRawPile = false;
          if (innerSlice.length === 1 && innerSlice[0]?.tag === "mtable") {
            const tbl = encodeMtable(ctx, innerSlice[0], true);
            innerBytes = tbl.bytes;
            isRawPile = tbl.isRawPile;
          } else {
            innerBytes = encodeSequence(ctx, innerSlice);
          }
          const openTrim = info.text.trim();
          const closeTrim = closeInfo.text.trim();
          const isInvisibleFencePair =
            (openTrim === "" || openTrim === ".") && (closeTrim === "" || closeTrim === ".");
          if (isInvisibleFencePair) {
            out.push(innerBytes);
            if (closeInfo.scriptWrapper) {
              const subB = closeInfo.scriptWrapper.sub ? encodeNode(ctx, closeInfo.scriptWrapper.sub) : null;
              const supB = closeInfo.scriptWrapper.sup ? encodeNode(ctx, closeInfo.scriptWrapper.sup) : null;
              if (subB || supB) out.push(subsuperscript(subB, supB));
            }
            index = end + 1;
            continue;
          }
          const fenced = fenceTemplate(info.text, closeInfo.text, innerBytes, isRawPile);
          if (fenced) {
            out.push(fenced);
            if (closeInfo.scriptWrapper) {
              const subB = closeInfo.scriptWrapper.sub ? encodeNode(ctx, closeInfo.scriptWrapper.sub) : null;
              const supB = closeInfo.scriptWrapper.sup ? encodeNode(ctx, closeInfo.scriptWrapper.sup) : null;
              if (subB || supB) out.push(subsuperscript(subB, supB));
            }
            index = end + 1;
            continue;
          }
        }
      }
    }

    // 2. Kiểm tra toán tử lớn N-ngôi (tích phân \int, \iint, \oint, tổng \sum, tích \prod…)
    //    Gom phần biểu thức đi sau vào ô chính (main slot) đúng chuẩn MathType!
    const bigop = extractBigOp(child, ctx.inline);
    if (bigop) {
      const operandEnd = findBigOpOperandEnd(children, index, bigop.info.isIntegral);
      const operandSlice = children.slice(index + 1, operandEnd);
      const mainBytes = operandSlice.length ? encodeSequence(ctx, operandSlice) : new Uint8Array(0);
      out.push(buildBigOpTemplate(ctx, bigop, mainBytes));
      index = operandEnd;
      continue;
    }

    out.push(encodeNode(ctx, child));
    if (ctx.scriptDepth === 0 && child.tag === "mo" && index + 1 < children.length) {
      const punct = leafText(child).trim();
      if (punct === "," || punct === ";") {
        const prevSib = index > 0 ? children[index - 1] : undefined;
        const nextSib = children[index + 1]!;
        const nextFence = fenceTextOf(nextSib);
        const nextIsClose = Boolean(nextFence && (nextFence.texclass === "CLOSE" || ")]}⟩〉⌋⌉⟧".includes(nextFence.text)));
        const isDecimalComma = punct === "," && prevSib?.tag === "mn" && nextSib.tag === "mn";
        if (nextSib.tag !== "mspace" && !nextIsClose && !isDecimalComma) {
          out.push(charRecord(TF_FUNCTION, 0x00a0));
        }
      }
    }
    index += 1;
  }
  return concat(out);
}

export function encodeNode(ctx: EncodeContext, node: MmlNode): Uint8Array {
  switch (node.tag) {
    case "math":
    case "mrow":
    case "mstyle":
    case "mpadded":
    case "merror":
      return encodeSequence(ctx, node.children);
    case "semantics": {
      const first = node.children[0];
      return first ? encodeNode(ctx, first) : new Uint8Array(0);
    }
    case "annotation":
    case "annotation-xml":
    case "mphantom":
    case "maligngroup":
    case "malignmark":
    case "none":
      return new Uint8Array(0);
    case "mspace":
      return encodeMspace(node);
    case "mi":
      return encodeMi(ctx, node);
    case "mn":
      return encodeMn(ctx, node);
    case "mo": {
      // Nếu một <mo> tích phân/tổng đứng đơn độc ngoài encodeSequence
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      return encodeMo(ctx, node);
    }
    case "mtext":
    case "ms":
      return encodeMtext(ctx, node);
    case "mfrac": {
      const num = encodeNode(ctx, childAt(node, 0));
      const den = encodeNode(ctx, childAt(node, 1));
      const lt = (node.attrs.linethickness ?? "").trim();
      if (lt === "0" || lt === "0pt" || lt === "0px" || lt === "0em") {
        // Tổ hợp \binom{n}{k} / \choose: theo Presentation MathML input.tdl dòng 664,
        // MathType biểu diễn phân số không gạch bằng PILE 2 dòng căn giữa!
        return buildPile([num, den], 2, 1);
      }
      let variation = 0;
      if (node.attrs.bevelled === "true") variation |= 0x02; // tvFR_SLASH
      return fraction(num, den, variation);
    }
    case "msqrt":
      return sqrtRadical(encodeChildren(ctx, node));
    case "mroot": {
      const rad = encodeNode(ctx, childAt(node, 0));
      const deg = encodeInScript(ctx, () => encodeNode(ctx, childAt(node, 1)));
      return nrootRadical(deg, rad);
    }
    case "msub": {
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      const baseNode = childAt(node, 0);
      const subNode = childAt(node, 1);
      const base = encodeNode(ctx, baseNode);
      const sub = encodeInScript(ctx, () => encodeNode(ctx, subNode));
      return concat([base, subscript(sub)]);
    }
    case "msup": {
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      const baseNode = childAt(node, 0);
      const supNode = childAt(node, 1);
      const supText = leafText(supNode).trim();
      const primes = PRIME_EMBELL[supText];
      if (primes !== undefined) {
        const baseChar = encodeSingleCharNode(ctx, baseNode);
        if (baseChar) return withEmbell(baseChar, primes);
      }
      const base = encodeNode(ctx, baseNode);
      const sup = encodeInScript(ctx, () => encodeNode(ctx, supNode));
      return concat([base, superscript(sup)]);
    }
    case "msubsup": {
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      const base = encodeNode(ctx, childAt(node, 0));
      const sub = encodeInScript(ctx, () => encodeNode(ctx, childAt(node, 1)));
      const sup = encodeInScript(ctx, () => encodeNode(ctx, childAt(node, 2)));
      return concat([base, subsuperscript(sub, sup)]);
    }
    case "munder": {
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      const baseNode = childAt(node, 0);
      const underNode = childAt(node, 1);
      const baseText = leafText(baseNode).trim();
      const underText = leafText(underNode).trim();

      // 1. \underbrace{expr} không nhãn: base là expr, under là dấu ⏟ (U+23DF / U+FE38)
      if (underText === "⏟" || underText === "︸") {
        return buildHFenceTemplate(24, false, encodeNode(ctx, baseNode), null, 0x23df);
      }
      if (underText === "⎵") {
        return buildHFenceTemplate(25, false, encodeNode(ctx, baseNode), null, 0x23b5);
      }
      // 2. \xleftarrow[sub]{} (base là mũi tên, under là chữ dưới)
      if (isArrowText(baseText)) {
        return buildArrowTemplate(baseText, null, encodeNode(ctx, underNode));
      }
      // 3. \underline, vector dưới, dấu nhấn dưới
      const underEmbell = UNDER_EMBELL_KINDS[underText];
      if (underEmbell !== undefined) {
        if (underText === "_" || underText === "¯" || underText === "ˉ" || underText === "―" || underText === "−" || underText === "-" || underText === "̲") {
          // tmUBAR (selector 12)
          return concat([tmplHeader(12, 0), line(), encodeNode(ctx, baseNode), END, END]);
        }
        const single = encodeSingleCharNode(ctx, baseNode);
        if (single) return withEmbell(single, [underEmbell]);
        if (underText === "→" || underText === "⟶" || underText === "\u20ef") {
          return buildHatBoxTemplate(31, 0x02 | 0x04, encodeNode(ctx, baseNode), 0x2192);
        }
        if (underText === "←" || underText === "⟵" || underText === "\u20ee") {
          return buildHatBoxTemplate(31, 0x01 | 0x04, encodeNode(ctx, baseNode), 0x2190);
        }
      }
      // 4. \lim_{x \to 0}, \max_{...}, \min_{...}, \underset{b}{a} -> mẫu tmLIM (selector 23)!
      return buildLimTemplate(encodeNode(ctx, baseNode), encodeNode(ctx, underNode), null);
    }
    case "mover": {
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      const baseNode = childAt(node, 0);
      const overNode = childAt(node, 1);
      const baseText = leafText(baseNode).trim();
      const overText = leafText(overNode).trim();

      // 1. \overbrace{expr}^{label}: MathJax bọc <mover><mover><expr><mo>⏞</mo></mover><label></mover>
      if (baseNode.tag === "mover" && baseNode.children.length >= 2) {
        const innerOverText = leafText(baseNode.children[1]!).trim();
        if (innerOverText === "⏞" || innerOverText === "︷") {
          return buildHFenceTemplate(
            24,
            true,
            encodeNode(ctx, baseNode.children[0]!),
            encodeNode(ctx, overNode),
            0x23de,
          );
        }
        if (innerOverText === "⎴") {
          return buildHFenceTemplate(
            25,
            true,
            encodeNode(ctx, baseNode.children[0]!),
            encodeNode(ctx, overNode),
            0x23b4,
          );
        }
      }
      if (overText === "⏞" || overText === "︷") {
        return buildHFenceTemplate(24, true, encodeNode(ctx, baseNode), null, 0x23de);
      }
      if (overText === "⎴") {
        return buildHFenceTemplate(25, true, encodeNode(ctx, baseNode), null, 0x23b4);
      }

      // 2. \xrightarrow{top} (base là mũi tên, over là chữ trên)
      if (isArrowText(baseText)) {
        return buildArrowTemplate(baseText, encodeNode(ctx, overNode), null);
      }

      // 3. Dấu nhấn 1 ký tự (EMBELL) hoặc mẫu nhiều ký tự (tmVEC / tmOBAR / tmHAT / tmTILDE / tmARC)
      const embellKind = EMBELL_KINDS[overText];
      if (embellKind !== undefined) {
        const baseChar = encodeSingleCharNode(ctx, baseNode);
        if (baseChar) return withEmbell(baseChar, [embellKind]);
        const base = encodeNode(ctx, baseNode);
        if (overText === "→" || overText === "⟶" || overText === "\u20d7") {
          return buildHatBoxTemplate(31, 0x02, base, 0x2192); // tmVEC right
        }
        if (overText === "←" || overText === "⟵" || overText === "\u20d6") {
          return buildHatBoxTemplate(31, 0x01, base, 0x2190); // tmVEC left
        }
        if (overText === "↔" || overText === "⟷" || overText === "\u20e1") {
          return buildHatBoxTemplate(31, 0x03, base, 0x2194); // tmVEC left-right
        }
        if (overText === "⇀" || overText === "\u20d1") {
          return buildHatBoxTemplate(31, 0x02 | 0x08, base, 0x21c0); // tmVEC harpoon
        }
        if (overText === "¯" || overText === "ˉ" || overText === "―" || overText === "−" || overText === "-" || overText === "‾" || overText === "\u0304" || overText === "\u0305") {
          return concat([tmplHeader(13, 0), line(), base, END, END]); // tmOBAR
        }
        if (overText === "^" || overText === "ˆ" || overText === "∧" || overText === "\u0302") {
          return buildHatBoxTemplate(33, 0, base, 0x0302); // tmHAT (\widehat{ABC})
        }
        if (overText === "~" || overText === "˜" || overText === "∼" || overText === "\u0303") {
          return buildHatBoxTemplate(32, 0, base, 0x0303); // tmTILDE (\widetilde{ABC})
        }
        if (overText === "⌢" || overText === "⌒" || overText === "\u2322" || overText === "\u2312" || overText === "\u2040") {
          return buildHatBoxTemplate(34, 0, base, 0x2322); // tmARC (\overset{\frown}{AB})
        }
      }

      // 4. \overset{top}{base} tổng quát -> tmLIM có ô trên!
      return buildLimTemplate(encodeNode(ctx, baseNode), null, encodeNode(ctx, overNode));
    }
    case "munderover": {
      const bigop = extractBigOp(node, ctx.inline);
      if (bigop) return buildBigOpTemplate(ctx, bigop, new Uint8Array(0));
      const baseNode = childAt(node, 0);
      const underNode = childAt(node, 1);
      const overNode = childAt(node, 2);
      const baseText = leafText(baseNode).trim();
      const underText = leafText(underNode).trim();
      const overText = leafText(overNode).trim();

      // \underbrace{expr}_{label} khi MathJax phát <munder><munder><expr><mo>⏟</mo></munder><label></munder>
      // hoặc <munderover>
      if (underText === "⏟" || underText === "︸") {
        return buildHFenceTemplate(24, false, encodeNode(ctx, baseNode), encodeNode(ctx, overNode), 0x23df);
      }
      if (overText === "⏞" || overText === "︷") {
        return buildHFenceTemplate(24, true, encodeNode(ctx, baseNode), encodeNode(ctx, underNode), 0x23de);
      }
      if (isArrowText(baseText)) {
        return buildArrowTemplate(baseText, encodeNode(ctx, overNode), encodeNode(ctx, underNode));
      }
      if (LIMIT_OPERATOR_NAMES.has(baseText)) {
        return buildLimTemplate(encodeNode(ctx, baseNode), encodeNode(ctx, underNode), encodeNode(ctx, overNode));
      }
      return buildLimTemplate(encodeNode(ctx, baseNode), encodeNode(ctx, underNode), encodeNode(ctx, overNode));
    }
    case "munder_nested_check":
      return new Uint8Array(0);
    case "mmultiscripts": {
      // <mmultiscripts> base (sub sup)* [<mprescripts/> (presub presup)*] </mmultiscripts>
      const baseNode = childAt(node, 0);
      const postPairs: [MmlNode | null, MmlNode | null][] = [];
      const prePairs: [MmlNode | null, MmlNode | null][] = [];
      let inPre = false;
      let i = 1;
      while (i < node.children.length) {
        const c = node.children[i]!;
        if (c.tag === "mprescripts") {
          inPre = true;
          i += 1;
          continue;
        }
        const subN = c.tag === "none" ? null : c;
        const nextC = node.children[i + 1];
        const supN = !nextC || nextC.tag === "mprescripts" || nextC.tag === "none" ? null : nextC;
        if (inPre) prePairs.push([subN, supN]);
        else postPairs.push([subN, supN]);
        i += nextC && nextC.tag !== "mprescripts" ? 2 : 1;
      }
      const parts: Uint8Array[] = [];
      for (const [pSub, pSup] of prePairs) {
        const subB = pSub ? encodeNode(ctx, pSub) : null;
        const supB = pSup ? encodeNode(ctx, pSup) : null;
        if (subB || supB) parts.push(subsuperscript(subB, supB, true));
      }
      parts.push(encodeNode(ctx, baseNode));
      for (const [sSub, sSup] of postPairs) {
        const subB = sSub ? encodeNode(ctx, sSub) : null;
        const supB = sSup ? encodeNode(ctx, sSup) : null;
        if (subB || supB) parts.push(subsuperscript(subB, supB, false));
      }
      return concat(parts);
    }
    case "mfenced": {
      const open = node.attrs.open ?? "(";
      const close = node.attrs.close ?? ")";
      const seps = node.attrs.separators ?? ",";
      // Ký hiệu Dirac bra-ket: <mfenced open="⟨" close="⟩" separators="|"> a b </mfenced>
      if ((open === "<" || open === "⟨" || open === "〈") && (close === ">" || close === "⟩" || close === "〉") && seps.trim() === "|" && node.children.length === 2) {
        const leftB = encodeNode(ctx, node.children[0]!);
        const rightB = encodeNode(ctx, node.children[1]!);
        return concat([
          tmplHeader(30, 0x03, 0), // tmDIRAC: tvDI_LEFT | tvDI_RIGHT
          line(), leftB, END,
          line(), rightB, END,
          charRecord(TF_EXPAND, 0x2329),
          charRecord(TF_EXPAND, 0x007c),
          charRecord(TF_EXPAND, 0x232a),
          END,
        ]);
      }
      const innerParts: Uint8Array[] = [];
      const sepChars = seps.length ? [...seps] : [];
      node.children.forEach((child, idx) => {
        if (idx > 0 && sepChars.length) {
          const sep = sepChars[Math.min(idx - 1, sepChars.length - 1)] ?? ",";
          if (sep.trim()) innerParts.push(charRecord(TF_FUNCTION, sep.codePointAt(0) ?? 0x2c));
        }
        innerParts.push(encodeNode(ctx, child));
      });
      const inner = concat(innerParts);
      return fenceTemplate(open, close, inner) ?? inner;
    }
    case "mtable": {
      return encodeMtable(ctx, node, false).bytes;
    }
    case "mtr":
    case "mlabeledtr":
    case "mtd":
      return encodeChildren(ctx, node);
    case "menclose": {
      const notations = new Set((node.attrs.notation ?? "box").trim().split(/\s+/).filter(Boolean));
      const inner = encodeChildren(ctx, node);
      if (notations.has("radical")) return sqrtRadical(inner);
      if (notations.has("longdiv")) {
        // tmLDIV (26), variation=0 (không có ô thương ở trên): [dividend LINE, END]
        return concat([tmplHeader(26, 0, 0), line(), inner, END, END]);
      }
      if (notations.has("updiagonalstrike") || notations.has("downdiagonalstrike") || notations.has("horizontalstrike")) {
        let strikeVar = 0;
        if (notations.has("horizontalstrike")) strikeVar |= 0x01; // tvST_HORIZ
        if (notations.has("updiagonalstrike")) strikeVar |= 0x02; // tvST_UP (\cancel)
        if (notations.has("downdiagonalstrike")) strikeVar |= 0x04; // tvST_DOWN (\bcancel)
        return concat([tmplHeader(36, strikeVar, 0), line(), inner, END, END]);
      }
      if (notations.has("top") && notations.size === 1) {
        return concat([tmplHeader(13, 0), line(), inner, END, END]); // tmOBAR
      }
      if (notations.has("bottom") && notations.size === 1) {
        return concat([tmplHeader(12, 0), line(), inner, END, END]); // tmUBAR
      }
      // Mặc định: đóng khung tmBOX (selector 37) (\boxed, actuarial, roundedbox…)
      let boxVar = 0;
      if (notations.has("roundedbox") || notations.has("circle")) boxVar |= 0x01; // tvBX_ROUND
      if (notations.has("box") || notations.has("roundedbox") || notations.has("circle")) {
        boxVar |= 0x02 | 0x04 | 0x08 | 0x10; // đủ 4 cạnh
      } else {
        if (notations.has("left")) boxVar |= 0x02;
        if (notations.has("right") || notations.has("actuarial")) boxVar |= 0x04;
        if (notations.has("top") || notations.has("actuarial")) boxVar |= 0x08;
        if (notations.has("bottom")) boxVar |= 0x10;
        if (boxVar === 0) boxVar = 0x1e;
      }
      return concat([tmplHeader(37, boxVar, 0), line(), inner, END, END]);
    }
    default:
      // Bất kỳ thẻ bao lạ nào có nút con đều cố mã hoá nút con thay vì sập;
      // chỉ báo lỗi nếu rỗng hoàn toàn.
      if (node.children.length) return encodeChildren(ctx, node);
      if (node.text.trim()) return encodeMtext(ctx, node);
      return new Uint8Array(0);
  }
}

// Xử lý đặc biệt cho \underbrace{expr}_{label}: MathJax sinh <munder><munder><expr><mo>⏟</mo></munder><label></munder>
// Ta chuẩn hoá nhẹ cây MathML trước khi mã hoá để nhận diện lồng nhau sạch sẽ.
function normalizeMathMlForMtef(node: MmlNode): MmlNode {
  const children = node.children.map((c) => normalizeMathMlForMtef(c));
  const copy: MmlNode = { tag: node.tag, attrs: { ...node.attrs }, children, text: node.text };
  if (copy.tag === "munder" && copy.children.length === 2) {
    const base = copy.children[0]!;
    const label = copy.children[1]!;
    if (base.tag === "munder" && base.children.length === 2) {
      const braceText = leafText(base.children[1]!).trim();
      if (braceText === "⏟" || braceText === "︸") {
        // Biến thành <munderover><expr><mo>⏟</mo><label></munderover> để nhánh munderover xử lý gọn!
        return {
          tag: "munderover",
          attrs: copy.attrs,
          children: [base.children[0]!, base.children[1]!, label],
          text: "",
        };
      }
    }
  }
  return copy;
}

// ── Dựng luồng MTEF v5 hoàn chỉnh (Header + Preamble + Extra Fonts + Body) ─
const ENCODING_AND_BASE_FONTS = concat([
  // ENCODING_DEF #5: "WinAllBasicCodePages\0"
  bytes(0x13),
  new TextEncoder().encode("WinAllBasicCodePages\0"),
  // FONT_DEF #1: enc=5, "Times New Roman\0"
  bytes(0x11, 0x05),
  new TextEncoder().encode("Times New Roman\0"),
  // FONT_DEF #2: enc=3 (Symbol), "Symbol\0"
  bytes(0x11, 0x03),
  new TextEncoder().encode("Symbol\0"),
  // FONT_DEF #3: enc=5, "Courier New\0"
  bytes(0x11, 0x05),
  new TextEncoder().encode("Courier New\0"),
  // FONT_DEF #4: enc=4 (MTExtra), "MT Extra\0"
  bytes(0x11, 0x04),
  new TextEncoder().encode("MT Extra\0"),
]);

// Bản ghi EQN_PREFS chuẩn (12pt / 58% / 42% / 150% / 100% / 75% / 150% / 1pt + 30 khoảng cách + 12 style)
// khớp từng byte với đặc tả MTEF5 và oleObject8/10 trong de-mau.docx.
const EQN_PREFS_BYTES = new Uint8Array(
  Buffer.from(
    "EgAIIS9Fj0QvQVD0EA9HX0FQ8h8eQVD0FQ9BAPRF9CX0j0JfQQD0EA9DX0EA9I9F9CpfSPSPQQD0EA9A9I9Bf0j0EA9BKl9EX0X0X0X0X0EPDAEA AQABAgICAgACAAEBAAADAAEABAAA".replace(/\s+/g, ""),
    "base64",
  ),
);

// Khớp chính xác mảng EQN_PREFS của PREAMBLE_BODY_BASE64 đã kiểm chứng trước đó:
const VERIFIED_PREAMBLE = new Uint8Array(
  Buffer.from(
    "E1dpbkFsbEJhc2ljQ29kZVBhZ2VzABEFVGltZXMgTmV3IFJvbWFuABEDU3ltYm9sABEFQ291cmllciBOZXcAEQRNVCBFeHRyYQASAAghL0WPRC9BUPQQD0dfQVDyHx5BUPQVD0EA9EX0JfSPQl9BAPQQD0NfQQD0j0X0Kl9I9I9BAPQQD0D0j0F/SPQQD0EqX0RfRfRfRfRfQQ8MAQABAAECAgICAAIAAQEBAAMAAQAEAAA=",
    "base64",
  ),
);
const VERIFIED_EQN_PREFS_ONLY = VERIFIED_PREAMBLE.subarray(ENCODING_AND_BASE_FONTS.length);
void EQN_PREFS_BYTES;

export function buildMtef(
  equationBytes: Uint8Array,
  inline = false,
  extraFonts?: { extraFontIds: Map<ExtraFontKey, number>; fontStyleDefs: { fontDefIndex: number; charStyle: number }[] },
): Uint8Array {
  const header = bytes(
    0x05, // MTEF version 5
    0x01, // platform: Windows
    0x00, // product: MathType
    0x06, // product major version: 6
    0x09, // product minor version: 9 (MathType 6.9d — khớp oleObject10.bin trong de-mau.docx!)
    0x44, 0x53, 0x4d, 0x54, 0x36, 0x00, // app key "DSMT6\0"
    inline ? 0x01 : 0x00,
  );

  if (!extraFonts || (extraFonts.extraFontIds.size === 0 && extraFonts.fontStyleDefs.length === 0)) {
    return concat([header, VERIFIED_PREAMBLE, SIZE_FULL, line(), equationBytes, END, END]);
  }

  // Khi công thức có dùng thêm font Euclid (\mathcal, \mathfrak, \mathbb mở rộng),
  // chèn FONT_DEF (#5..) ngay trước EQN_PREFS và FONT_STYLE_DEF (record 8) ngay đầu dòng.
  const orderedExtras = [...extraFonts.extraFontIds.entries()].sort((a, b) => a[1] - b[1]);
  const extraFontDefs = orderedExtras.map(([key]) =>
    concat([bytes(0x11, 0x05), new TextEncoder().encode(`${EXTRA_FONT_NAMES[key]}\0`)]),
  );
  const styleDefRecords = extraFonts.fontStyleDefs.map((def) =>
    concat([bytes(0x08), encodeMtefUint(def.fontDefIndex), bytes(def.charStyle & 0x03)]),
  );
  return concat([
    header,
    ENCODING_AND_BASE_FONTS,
    ...extraFontDefs,
    VERIFIED_EQN_PREFS_ONLY,
    SIZE_FULL,
    line(),
    ...styleDefRecords,
    equationBytes,
    END,
    END,
  ]);
}

export function mathmlToMtef(mathRoot: MmlNode, opts: { inline?: boolean } = {}): Uint8Array {
  const inline = opts.inline ?? true;
  const ctx = createEncodeContext(inline);
  const normalized = normalizeMathMlForMtef(mathRoot);
  const equationBytes = encodeNode(ctx, normalized);
  if (!equationBytes.length) throw new UnsupportedMml("empty");
  return buildMtef(equationBytes, inline, ctx);
}

// Dòng "Equation Native" hoàn chỉnh: EQNOLEFILEHDR (28 byte) + MTEF v5.
export function wrapMtefAsEquationNative(mtefData: Uint8Array): Uint8Array {
  const header = new Uint8Array(28);
  const view = new DataView(header.buffer);
  view.setUint16(0, 28, true); // cbHdr = 28
  view.setUint32(2, 0x00020000, true); // version = 0x00020000
  view.setUint16(6, 0xc1c8, true); // cf ("MathType EF" clipboard format ID chuẩn)
  view.setUint32(8, mtefData.length, true); // cbObject = độ dài MTEF chính xác
  return concat([header, mtefData]);
}

export function makeEquationNative(equationBytes: Uint8Array, inline = false): Uint8Array {
  return wrapMtefAsEquationNative(buildMtef(equationBytes, inline));
}

// ── Vỏ MS-CFB OLE2 4 luồng chuẩn Equation.DSMT4 (khớp 100% de-mau.docx) ──
const SECTOR = 512;
const MINI_SECTOR = 64;
const FREESECT = 0xffffffff;
const ENDOFCHAIN = 0xfffffffe;
const FATSECT = 0xfffffffd;
const MINI_CUTOFF = 4096;

// CLSID {0002CE03-0000-0000-C000-000000000046} = Design Science MathType 4.0–7.x (Equation.DSMT4)
const MATHTYPE_DSMT4_CLSID = new Uint8Array([
  0x03, 0xce, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
  0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46,
]);

// 3 luồng metadata OLE bắt buộc để Microsoft Word & MathType nhận diện đối tượng Equation.DSMT4
const OLE_STREAM_BYTES = new Uint8Array([
  0x01, 0x00, 0x00, 0x02, 0x08, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00,
]); // 20 bytes

const COMPOBJ_STREAM_BYTES = (() => {
  // 105 bytes khớp từng byte với oleObject10.bin trong de-mau.docx
  const prefix = new Uint8Array([0x01, 0x00, 0xfe, 0xff, 0x03, 0x0a, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff]);
  const lpStr = (s: string): Uint8Array => {
    const strBytes = new TextEncoder().encode(`${s}\0`);
    const buf = new Uint8Array(4 + strBytes.length);
    new DataView(buf.buffer).setUint32(0, strBytes.length, true);
    buf.set(strBytes, 4);
    return buf;
  };
  const unicodeMarkerAndTail = new Uint8Array([
    0xf4, 0x39, 0xb2, 0x71,
    0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  return concat([
    prefix,
    MATHTYPE_DSMT4_CLSID,
    lpStr("MathType 6.0 Equation"),
    lpStr("MathType EF"),
    lpStr("Equation.DSMT4"),
    unicodeMarkerAndTail,
  ]);
})();

const OBJINFO_STREAM_BYTES = new Uint8Array([0x00, 0x00, 0x03, 0x00, 0x01, 0x00]); // 6 bytes

function padTo(data: Uint8Array, align: number): Uint8Array {
  const rem = data.length % align;
  if (!rem) return data;
  const out = new Uint8Array(data.length + (align - rem));
  out.set(data, 0);
  return out;
}

function dirEntry(opts: {
  name: string;
  entryType: number;
  color: number;
  child: number;
  left: number;
  right: number;
  startSect: number;
  size: number;
  clsid?: Uint8Array;
}): Uint8Array {
  const entry = new Uint8Array(128);
  const nameBytes: number[] = [];
  for (let i = 0; i < opts.name.length; i += 1) {
    const code = opts.name.charCodeAt(i);
    nameBytes.push(code & 0xff, (code >> 8) & 0xff);
  }
  nameBytes.push(0, 0);
  entry.set(nameBytes.slice(0, 64), 0);
  const view = new DataView(entry.buffer);
  view.setUint16(64, Math.min(64, nameBytes.length), true);
  entry[66] = opts.entryType;
  entry[67] = opts.color;
  view.setUint32(68, opts.left, true);
  view.setUint32(72, opts.right, true);
  view.setUint32(76, opts.child, true);
  if (opts.clsid) entry.set(opts.clsid.slice(0, 16), 80);
  view.setUint32(116, opts.startSect, true);
  view.setUint32(120, opts.size, true);
  return entry;
}

/**
 * Đóng gói dòng "Equation Native" vào file MS-CFB OLE2 4 luồng chuẩn MathType (Equation.DSMT4).
 * KHÔNG độn byte 0 giả vào Equation Native: giữ đúng kích thước thật của luồng ở MiniStream (< 4096B)
 * hoặc FAT thường (>= 4096B).
 */
export function makeOle(equationNativeStream: Uint8Array): Uint8Array {
  const eqnInMini = equationNativeStream.length < MINI_CUTOFF;

  // MiniStream luôn chứa 3 luồng nhỏ (\x01Ole: 1 mini-sect [0], \x01CompObj: 2 mini-sect [1..2], \x03ObjInfo: 1 mini-sect [3])
  // và chứa thêm Equation Native [4..4+k-1] khi < 4096 byte.
  const miniParts: Uint8Array[] = [
    padTo(OLE_STREAM_BYTES, MINI_SECTOR), // miniSect 0 (64B)
    padTo(COMPOBJ_STREAM_BYTES, MINI_SECTOR), // miniSect 1..2 (128B)
    padTo(OBJINFO_STREAM_BYTES, MINI_SECTOR), // miniSect 3 (64B)
  ];
  const miniFat: number[] = [
    ENDOFCHAIN, // 0: \x01Ole
    2, ENDOFCHAIN, // 1->2: \x01CompObj
    ENDOFCHAIN, // 3: \x03ObjInfo
  ];

  let eqnStart = 4;
  if (eqnInMini) {
    const paddedMiniEqn = padTo(equationNativeStream, MINI_SECTOR);
    const nMini = paddedMiniEqn.length / MINI_SECTOR;
    eqnStart = 4;
    for (let i = 0; i < nMini; i += 1) {
      miniFat.push(i < nMini - 1 ? 4 + i + 1 : ENDOFCHAIN);
    }
    miniParts.push(paddedMiniEqn);
  }

  const miniStreamRaw = concat(miniParts);
  const miniStreamPadded = padTo(miniStreamRaw, SECTOR);
  const miniStreamSectors = miniStreamPadded.length / SECTOR;

  // MiniFAT (128 entry / sector = tới 8192B MiniStream, luôn vừa trong 1 sector 512B)
  const miniFatSectorCount = Math.ceil((miniFat.length * 4) / SECTOR);
  const miniFatBytes = new Uint8Array(miniFatSectorCount * SECTOR);
  miniFatBytes.fill(0xff);
  const mfView = new DataView(miniFatBytes.buffer);
  miniFat.forEach((v, idx) => mfView.setUint32(idx * 4, v, true));

  const largeEqnPadded = eqnInMini ? new Uint8Array(0) : padTo(equationNativeStream, SECTOR);
  const largeEqnSectors = largeEqnPadded.length / SECTOR;

  // Bố trí các sector 512B (sau header 512B):
  //   Sector 0        : FAT (1 sector quản lý tới 128 sector = 64KB; mở rộng tự động nếu lớn hơn)
  //   Sector 1..2     : Directory (2 sector = 8 slot cho 5 entry Dir[0..4])
  //   Sector 3..3+M-1 : MiniFAT
  //   Sector 3+M..    : MiniStream (dữ liệu của Root Entry)
  //   Tiếp theo       : Equation Native (chỉ khi >= 4096B)
  const totalPayloadSectors = 2 + miniFatSectorCount + miniStreamSectors + largeEqnSectors;
  const fatSectorCount = Math.max(1, Math.ceil((totalPayloadSectors + 2) / 128));

  const dirSect0 = fatSectorCount;
  const dirSect1 = fatSectorCount + 1;
  const miniFatStartSect = fatSectorCount + 2;
  const miniStreamStartSect = miniFatStartSect + miniFatSectorCount;
  const largeEqnStartSect = miniStreamStartSect + miniStreamSectors;
  if (!eqnInMini) eqnStart = largeEqnStartSect;

  const totalSectors = largeEqnStartSect + largeEqnSectors;
  const fatEntries = new Array<number>(fatSectorCount * 128).fill(FREESECT);
  for (let i = 0; i < fatSectorCount; i += 1) fatEntries[i] = FATSECT;
  fatEntries[dirSect0] = dirSect1;
  fatEntries[dirSect1] = ENDOFCHAIN;
  for (let i = 0; i < miniFatSectorCount; i += 1) {
    fatEntries[miniFatStartSect + i] = i < miniFatSectorCount - 1 ? miniFatStartSect + i + 1 : ENDOFCHAIN;
  }
  for (let i = 0; i < miniStreamSectors; i += 1) {
    fatEntries[miniStreamStartSect + i] = i < miniStreamSectors - 1 ? miniStreamStartSect + i + 1 : ENDOFCHAIN;
  }
  for (let i = 0; i < largeEqnSectors; i += 1) {
    fatEntries[largeEqnStartSect + i] = i < largeEqnSectors - 1 ? largeEqnStartSect + i + 1 : ENDOFCHAIN;
  }
  void totalSectors;

  const fatBytes = new Uint8Array(fatSectorCount * SECTOR);
  const fatView = new DataView(fatBytes.buffer);
  fatEntries.forEach((v, idx) => fatView.setUint32(idx * 4, v, true));

  // Header CFB 512 byte
  const header = new Uint8Array(SECTOR);
  header.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  const hv = new DataView(header.buffer);
  hv.setUint16(24, 0x003e, true); // minor version
  hv.setUint16(26, 0x0003, true); // major version 3 (512B sectors)
  hv.setUint16(28, 0xfffe, true); // little-endian
  hv.setUint16(30, 9, true); // sector shift (2^9 = 512)
  hv.setUint16(32, 6, true); // mini sector shift (2^6 = 64)
  hv.setUint32(44, fatSectorCount, true); // number of FAT sectors
  hv.setUint32(48, dirSect0, true); // first directory sector
  hv.setUint32(56, MINI_CUTOFF, true); // 4096
  hv.setUint32(60, miniFatStartSect, true); // first MiniFAT sector
  hv.setUint32(64, miniFatSectorCount, true); // number of MiniFAT sectors
  hv.setUint32(68, ENDOFCHAIN, true); // first DIFAT sector
  hv.setUint32(72, 0, true); // number of DIFAT sectors
  for (let i = 0; i < 109; i += 1) {
    hv.setUint32(76 + i * 4, i < fatSectorCount ? i : FREESECT, true);
  }

  // Cây đỏ-đen thư mục 5 mục khớp chuẩn thứ tự so sánh tên CFB (độ dài trước, UTF-16 sau):
  //   Dir[1] "\x01Ole" (len 4) < Dir[2] "\x01CompObj" (len 8) == Dir[3] "\x03ObjInfo" (len 8, 1 < 3) < Dir[4] "Equation Native" (len 15)
  //   Gốc cây con của Root Entry là Dir[2] ("\x01CompObj"), trái = Dir[1], phải = Dir[3], phải của Dir[3] = Dir[4] — khớp y hệt oleObject10.bin!
  const d0 = dirEntry({
    name: "Root Entry", entryType: 5, color: 0, child: 2,
    left: FREESECT, right: FREESECT,
    startSect: miniStreamStartSect, size: miniStreamRaw.length,
    clsid: MATHTYPE_DSMT4_CLSID,
  });
  const d1 = dirEntry({
    name: "\x01Ole", entryType: 2, color: 1, child: FREESECT,
    left: FREESECT, right: FREESECT, startSect: 0, size: OLE_STREAM_BYTES.length,
  });
  const d2 = dirEntry({
    name: "\x01CompObj", entryType: 2, color: 1, child: FREESECT,
    left: 1, right: 3, startSect: 1, size: COMPOBJ_STREAM_BYTES.length,
  });
  const d3 = dirEntry({
    name: "\x03ObjInfo", entryType: 2, color: 1, child: FREESECT,
    left: FREESECT, right: 4, startSect: 3, size: OBJINFO_STREAM_BYTES.length,
  });
  const d4 = dirEntry({
    name: "Equation Native", entryType: 2, color: 0, child: FREESECT,
    left: FREESECT, right: FREESECT, startSect: eqnStart, size: equationNativeStream.length,
  });
  const emptyEntry = new Uint8Array(128);
  const dirBytes = concat([d0, d1, d2, d3, d4, emptyEntry, emptyEntry, emptyEntry]);

  return concat([header, fatBytes, dirBytes, miniFatBytes, miniStreamPadded, largeEqnPadded]);
}

export interface MathtypeBuildResult {
  mtef: Uint8Array;
  ole: Uint8Array;
}

export function mathmlToMathtype(mathRoot: MmlNode, opts: { inline?: boolean } = {}): MathtypeBuildResult {
  const mtef = mathmlToMtef(mathRoot, opts);
  const ole = makeOle(wrapMtefAsEquationNative(mtef));
  return { mtef, ole };
}

export function mathmlToMathtypeOle(mathRoot: MmlNode, opts: { inline?: boolean } = {}): Uint8Array {
  return mathmlToMathtype(mathRoot, opts).ole;
}

// ── Bộ giải mã & kiểm định nhị phân nghiêm ngặt CFB + MTEF v5 ────────────
export interface ExtractedOleInfo {
  clsidHex: string;
  streams: string[];
  progId: string;
  mtef: Uint8Array;
}

export function extractMtefFromOle(oleBytes: Uint8Array): ExtractedOleInfo {
  if (oleBytes.length < 512) throw new Error("File OLE quá ngắn (< 512 byte).");
  const dv = new DataView(oleBytes.buffer, oleBytes.byteOffset, oleBytes.byteLength);
  if (dv.getUint32(0, false) !== 0xd0cf11e0 || dv.getUint32(4, false) !== 0xa1b11ae1) {
    throw new Error("Thiếu chữ ký MS-CFB OLE2.");
  }
  const secShift = dv.getUint16(30, true);
  const miniShift = dv.getUint16(32, true);
  const secSize = 1 << secShift;
  const miniSize = 1 << miniShift;
  const firstDirSect = dv.getUint32(48, true);
  const miniCutoff = dv.getUint32(56, true);
  const firstMiniFatSect = dv.getUint32(60, true);
  const numMiniFatSect = dv.getUint32(64, true);

  const fat: number[] = [];
  for (let i = 0; i < 109; i += 1) {
    const s = dv.getUint32(76 + i * 4, true);
    if (s >= 0xfffffffc) break;
    const off = (s + 1) * secSize;
    for (let k = 0; k < secSize / 4; k += 1) {
      fat.push(dv.getUint32(off + k * 4, true));
    }
  }

  const readChain = (startSect: number): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let cur = startSect;
    let guard = 0;
    while (cur < 0xfffffffc && guard < 10000) {
      const off = (cur + 1) * secSize;
      if (off + secSize > oleBytes.length) throw new Error(`Sector ${cur} vượt kích thước OLE.`);
      chunks.push(oleBytes.subarray(off, off + secSize));
      cur = fat[cur] ?? ENDOFCHAIN;
      guard += 1;
    }
    return concat(chunks);
  };

  const dirBytes = readChain(firstDirSect);
  const miniFat: number[] = [];
  if (firstMiniFatSect < 0xfffffffc && numMiniFatSect > 0) {
    const mfBytes = readChain(firstMiniFatSect);
    const mfDv = new DataView(mfBytes.buffer, mfBytes.byteOffset, mfBytes.byteLength);
    for (let i = 0; i < mfBytes.length / 4; i += 1) {
      miniFat.push(mfDv.getUint32(i * 4, true));
    }
  }

  interface ParsedDir {
    name: string;
    type: number;
    start: number;
    size: number;
    clsidHex: string;
  }
  const entries: ParsedDir[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const edv = new DataView(dirBytes.buffer, dirBytes.byteOffset + off, 128);
    const nlen = edv.getUint16(64, true);
    const etype = dirBytes[off + 66] ?? 0;
    if (nlen < 2 || etype === 0) continue;
    let name = "";
    for (let k = 0; k + 1 < nlen - 2; k += 2) {
      name += String.fromCharCode(edv.getUint16(k, true));
    }
    const clsidHex = Array.from(dirBytes.subarray(off + 80, off + 96))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    entries.push({
      name,
      type: etype,
      start: edv.getUint32(116, true),
      size: edv.getUint32(120, true),
      clsidHex,
    });
  }

  const root = entries.find((e) => e.type === 5);
  if (!root) throw new Error("Thiếu Root Entry trong CFB.");
  const miniStream = root.size > 0 && root.start < 0xfffffffc ? readChain(root.start) : new Uint8Array(0);

  const readEntryStream = (e: ParsedDir): Uint8Array => {
    if (e.size < miniCutoff) {
      const parts: Uint8Array[] = [];
      let cur = e.start;
      let collected = 0;
      let guard = 0;
      while (cur < 0xfffffffc && collected < e.size && guard < 10000) {
        const off = cur * miniSize;
        parts.push(miniStream.subarray(off, off + miniSize));
        collected += miniSize;
        cur = miniFat[cur] ?? ENDOFCHAIN;
        guard += 1;
      }
      return concat(parts).subarray(0, e.size);
    }
    return readChain(e.start).subarray(0, e.size);
  };

  let progId = "";
  const compObj = entries.find((e) => e.name === "\x01CompObj");
  if (compObj) {
    const compBytes = readEntryStream(compObj);
    const text = new TextDecoder("latin1").decode(compBytes);
    const m = text.match(/Equation\.DSMT\d+/);
    if (m) progId = m[0];
  }

  const eqEntry = entries.find((e) => e.name === "Equation Native");
  if (!eqEntry) throw new Error("Thiếu luồng Equation Native trong OLE.");
  const eqRaw = readEntryStream(eqEntry);
  if (eqRaw.length < 28) throw new Error("Equation Native ngắn hơn header 28 byte.");
  const eqDv = new DataView(eqRaw.buffer, eqRaw.byteOffset, eqRaw.byteLength);
  const cbHdr = eqDv.getUint16(0, true);
  const cbObj = eqDv.getUint32(8, true);
  if (cbHdr < 28 || cbHdr + cbObj > eqRaw.length) {
    throw new Error(`EQNOLEFILEHDR không khớp kích thước: cbHdr=${cbHdr}, cbObj=${cbObj}, stream=${eqRaw.length}.`);
  }
  return {
    clsidHex: root.clsidHex,
    streams: entries.filter((e) => e.type === 2).map((e) => e.name),
    progId,
    mtef: eqRaw.subarray(cbHdr, cbHdr + cbObj),
  };
}

export interface ValidatedMtefSummary {
  version: number;
  platform: number;
  product: number;
  major: number;
  minor: number;
  appKey: string;
  inline: boolean;
  fontDefs: string[];
  templates: { selector: number; variation: number; tmplOpts: number }[];
  charCount: number;
  pileCount: number;
  matrixCount: number;
}

/**
 * Kiểm định đệ quy toàn bộ luồng nhị phân MTEF v5 theo đặc tả Design Science:
 * bảo đảm tiêu đề, các bảng định nghĩa, mảng nibble EQN_PREFS, mọi bản ghi
 * LINE / CHAR / TMPL / PILE / MATRIX / EMBELL / END khớp 100% đến byte cuối cùng,
 * và không có bất kỳ ngoặc co giãn nào dùng nhầm typeface != fnEXPAND (22).
 */
export function validateMtefV5(buf: Uint8Array): ValidatedMtefSummary {
  if (buf.length < 20) throw new Error("Luồng MTEF quá ngắn.");
  const version = buf[0] ?? 0;
  const platform = buf[1] ?? 0;
  const product = buf[2] ?? 0;
  const major = buf[3] ?? 0;
  const minor = buf[4] ?? 0;
  if (version !== 5) throw new Error(`Phiên bản MTEF không phải v5: ${version}`);

  let pos = 5;
  let keyEnd = pos;
  while (keyEnd < buf.length && buf[keyEnd] !== 0) keyEnd += 1;
  if (keyEnd >= buf.length) throw new Error("Chuỗi appKey không có byte kết thúc 0.");
  const appKey = new TextDecoder("ascii").decode(buf.subarray(pos, keyEnd));
  pos = keyEnd + 1;
  const eqOpts = buf[pos] ?? 0;
  pos += 1;

  const readByte = (): number => {
    if (pos >= buf.length) throw new Error(`Đọc vượt cuối luồng MTEF tại byte ${pos}.`);
    const b = buf[pos]!;
    pos += 1;
    return b;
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
    return ((lo | (hi << 8)) - 32768);
  };
  const skipNudge = (opts: number) => {
    if (opts & 0x08) {
      const b1 = readByte();
      const b2 = readByte();
      if (b1 === 128 && b2 === 128) {
        pos += 4;
        if (pos > buf.length) throw new Error("Nudge 16-bit vượt cuối luồng.");
      }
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
  const templates: { selector: number; variation: number; tmplOpts: number }[] = [];
  let charCount = 0;
  let pileCount = 0;
  let matrixCount = 0;

  const walkObjectList = (stopAtEnd: boolean): { lines: number; chars: { tf: number; mtcode: number }[]; piles: number } => {
    let lines = 0;
    let piles = 0;
    const chars: { tf: number; mtcode: number }[] = [];

    while (pos < buf.length) {
      const rt = readByte();
      if (rt === 0) {
        if (stopAtEnd) return { lines, chars, piles };
        continue;
      }
      switch (rt) {
        case 1: {
          lines += 1;
          const opts = readByte();
          skipNudge(opts);
          if (opts & 0x04) { readByte(); readByte(); }
          if (opts & 0x02) {
            const rulerTag = readByte();
            if (rulerTag !== 7) throw new Error(`Thiếu RULER sau LINE tại ${pos}.`);
            const nStops = readByte();
            pos += nStops * 3;
          }
          if (!(opts & 0x01)) {
            walkObjectList(true);
          }
          break;
        }
        case 2: {
          charCount += 1;
          const opts = readByte();
          skipNudge(opts);
          const tf = readSint();
          let mtcode = 0;
          if (!(opts & 0x20)) {
            const lo = readByte();
            const hi = readByte();
            mtcode = lo | (hi << 8);
          }
          if (opts & 0x04) readByte();
          if (opts & 0x10) { readByte(); readByte(); }
          if (opts & 0x01) {
            walkObjectList(true);
          }
          chars.push({ tf, mtcode });
          break;
        }
        case 3: {
          const opts = readByte();
          skipNudge(opts);
          const selector = readByte();
          const v1 = readByte();
          const variation = (v1 & 0x80) ? ((v1 & 0x7f) | (readByte() << 8)) : v1;
          const tmplOpts = readByte();
          templates.push({ selector, variation, tmplOpts });
          const sub = walkObjectList(true);
          // Kiểm tra ràng buộc sống còn của ParBoxClass (0..9): mọi CHAR trực tiếp là ký tự ngoặc
          // co giãn PHẢI mang typeface fnEXPAND = 22!
          if (selector >= 0 && selector <= 9) {
            if (sub.lines + sub.piles !== 1) {
              throw new Error(`ParBox selector=${selector} phải có đúng 1 ô chính (nhận ${sub.lines} LINE, ${sub.piles} PILE).`);
            }
            for (const ch of sub.chars) {
              if (ch.tf !== TF_EXPAND) {
                throw new Error(`Ký tự ngoặc co giãn trong ParBox selector=${selector} mang typeface=${ch.tf} (bắt buộc fnEXPAND=22)!`);
              }
            }
          }
          break;
        }
        case 4: {
          piles += 1;
          pileCount += 1;
          const opts = readByte();
          skipNudge(opts);
          readByte(); // halign
          readByte(); // valign
          if (opts & 0x02) {
            const rulerTag = readByte();
            if (rulerTag !== 7) throw new Error("Thiếu RULER sau PILE.");
            const nStops = readByte();
            pos += nStops * 3;
          }
          walkObjectList(true);
          break;
        }
        case 5: {
          matrixCount += 1;
          const opts = readByte();
          skipNudge(opts);
          readByte(); // valign
          readByte(); // h_just
          readByte(); // v_just
          const rows = readByte();
          const cols = readByte();
          const rBytes = Math.ceil(((rows + 1) * 2) / 8);
          const cBytes = Math.ceil(((cols + 1) * 2) / 8);
          pos += rBytes + cBytes;
          const sub = walkObjectList(true);
          if (sub.lines !== rows * cols) {
            throw new Error(`MATRIX ${rows}x${cols} yêu cầu ${rows * cols} ô LINE, nhận ${sub.lines}.`);
          }
          break;
        }
        case 6: {
          const opts = readByte();
          skipNudge(opts);
          readByte();
          break;
        }
        case 8: {
          readUint();
          readByte();
          break;
        }
        case 9: {
          const b = readByte();
          if (b === 101) { readByte(); readByte(); }
          else if (b === 100) { readByte(); readByte(); readByte(); }
          else readByte();
          break;
        }
        case 10:
        case 11:
        case 12:
        case 13:
        case 14:
          break;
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
          } else {
            throw new Error(`Mã bản ghi MTEF không hợp lệ: ${rt} tại vị trí ${pos - 1}.`);
          }
        }
      }
    }
    if (stopAtEnd) throw new Error("Thiếu bản ghi END đóng danh sách đối tượng MTEF.");
    return { lines, chars, piles };
  };

  walkObjectList(false);
  if (pos !== buf.length) {
    throw new Error(`Còn dư byte chưa đọc ở cuối luồng MTEF: pos=${pos}, len=${buf.length}.`);
  }
  return {
    version,
    platform,
    product,
    major,
    minor,
    appKey,
    inline: (eqOpts & 0x01) !== 0,
    fontDefs,
    templates,
    charCount,
    pileCount,
    matrixCount,
  };
}


// ── Bộ giải mã MTEF v3 (Equation.3 / CLSID 0002CE02 / LibreOffice WriteAsMathType3) -> LaTeX ──
const MTEF_V3_CHAR_TO_TEX: Record<number, string> = {
  0x00b0: "^\\circ ",
  0x00b1: "\\pm ",
  0x00b7: "\\cdot ",
  0x00d7: "\\times ",
  0x00f7: "\\div ",
  0x0393: "\\Gamma ", 0x0394: "\\Delta ", 0x0398: "\\Theta ", 0x039b: "\\Lambda ",
  0x039e: "\\Xi ", 0x03a0: "\\Pi ", 0x03a3: "\\Sigma ", 0x03a5: "\\Upsilon ",
  0x03a6: "\\Phi ", 0x03a8: "\\Psi ", 0x03a9: "\\Omega ",
  0x03b1: "\\alpha ", 0x03b2: "\\beta ", 0x03b3: "\\gamma ", 0x03b4: "\\delta ",
  0x03b5: "\\varepsilon ", 0x03f5: "\\epsilon ", 0x03b6: "\\zeta ", 0x03b7: "\\eta ",
  0x03b8: "\\theta ", 0x03d1: "\\vartheta ", 0x03b9: "\\iota ", 0x03ba: "\\kappa ",
  0x03bb: "\\lambda ", 0x03bc: "\\mu ", 0x03bd: "\\nu ", 0x03be: "\\xi ",
  0x03c0: "\\pi ", 0x03d6: "\\varpi ", 0x03c1: "\\rho ", 0x03c3: "\\sigma ",
  0x03c2: "\\varsigma ", 0x03c4: "\\tau ", 0x03c5: "\\upsilon ", 0x03c6: "\\varphi ",
  0x03d5: "\\phi ", 0x03c7: "\\chi ", 0x03c8: "\\psi ", 0x03c9: "\\omega ",
  0x2026: "\\ldots ", 0x22ef: "\\cdots ", 0x22ee: "\\vdots ", 0x22f1: "\\ddots ",
  0x2032: "'", 0x2033: "''", 0x2034: "'''",
  0x2102: "\\mathbb{C}", 0x210d: "\\mathbb{H}", 0x2115: "\\mathbb{N}",
  0x2119: "\\mathbb{P}", 0x211a: "\\mathbb{Q}", 0x211d: "\\mathbb{R}", 0x2124: "\\mathbb{Z}",
  0x2190: "\\leftarrow ", 0x2192: "\\to ", 0x2194: "\\leftrightarrow ",
  0x21d0: "\\Leftarrow ", 0x21d2: "\\Rightarrow ", 0x21d4: "\\Leftrightarrow ",
  0x21a6: "\\mapsto ",
  0x2200: "\\forall ", 0x2203: "\\exists ", 0x2205: "\\varnothing ",
  0x2206: "\\Delta ", 0x2207: "\\nabla ", 0x2208: "\\in ", 0x2209: "\\notin ",
  0x220b: "\\ni ", 0x220f: "\\prod ", 0x2210: "\\coprod ", 0x2211: "\\sum ",
  0x2212: "-", 0x2213: "\\mp ", 0x2216: "\\setminus ", 0x2217: "*",
  0x2218: "\\circ ", 0x221a: "\\surd ", 0x221d: "\\propto ", 0x221e: "\\infty ",
  0x2220: "\\angle ", 0x2223: "\\mid ", 0x2225: "\\parallel ",
  0x2227: "\\wedge ", 0x2228: "\\vee ", 0x2229: "\\cap ", 0x222a: "\\cup ",
  0x222b: "\\int ", 0x222c: "\\iint ", 0x222d: "\\iiint ", 0x222e: "\\oint ",
  0x2245: "\\cong ", 0x2248: "\\approx ", 0x2260: "\\ne ", 0x2261: "\\equiv ",
  0x2264: "\\le ", 0x2265: "\\ge ", 0x2282: "\\subset ", 0x2283: "\\supset ",
  0x2284: "\\not\\subset ", 0x2286: "\\subseteq ", 0x2287: "\\supseteq ",
  0x2295: "\\oplus ", 0x2297: "\\otimes ", 0x22a5: "\\perp ", 0x22c5: "\\cdot ",
  0x2308: "\\lceil ", 0x2309: "\\rceil ", 0x230a: "\\lfloor ", 0x230b: "\\rfloor ",
  0x2329: "\\langle ", 0x232a: "\\rangle ", 0x27e8: "\\langle ", 0x27e9: "\\rangle ",
  0x25b3: "\\triangle ",
};

const MTEF_V3_KNOWN_FUNCS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan",
  "sinh", "cosh", "tanh", "coth", "ln", "log", "lg", "exp",
  "lim", "liminf", "limsup", "max", "min", "sup", "inf", "det", "gcd", "dim", "ker", "deg",
]);

function isVietnameseChar(cp: number): boolean {
  if (cp === 0x0110 || cp === 0x0111) return true;
  if (cp >= 0x00c0 && cp <= 0x00ff && cp !== 0x00d7 && cp !== 0x00f7) return true;
  if (cp >= 0x0102 && cp <= 0x01b0) return true;
  if (cp >= 0x1ea0 && cp <= 0x1ef9) return true;
  return false;
}

/**
 * Giải mã trực tiếp luồng nhị phân MTEF v3 (Equation.3 / LibreOffice StarMath WriteAsMathType3 /
 * Microsoft Equation Editor 3.0) sang chuỗi LaTeX sạch để tái tạo đối tượng Equation.DSMT4 (MTEF v5 + Vector WMF).
 * Tự động khử sạch các ký tự rào rỗng 0x0000 và cặp dấu rác “.” do StarMath sinh ra.
 */
export function mtefV3ToTex(buf: Uint8Array): string | null {
  if (buf.length < 6 || buf[0] !== 3) return null;
  let pos = 5;

  const readByte = (): number => {
    if (pos >= buf.length) throw new Error("EOF");
    return buf[pos++]!;
  };
  const readUint16 = (): number => {
    const lo = readByte();
    const hi = readByte();
    return lo | (hi << 8);
  };
  const skipNudge = (opts: number) => {
    if (opts & 0x08) {
      const b1 = readByte();
      const b2 = readByte();
      if (b1 === 128 && b2 === 128) pos += 4;
    }
  };
  const skipRuler = () => {
    const nStops = readByte();
    pos += nStops * 3;
  };

  interface V3CharToken {
    kind: "char";
    tf: number;
    mtcode: number;
    embells: number[];
  }
  interface V3TexToken {
    kind: "tex";
    tex: string;
    isExpandFence?: boolean;
    fenceChar?: string;
  }
  interface V3SlotToken {
    kind: "line";
    isNull: boolean;
    tex: string;
  }
  type V3Item = V3CharToken | V3TexToken | V3SlotToken;

  const wrapEmbells = (base: string, embells: number[]): string => {
    let cur = base;
    for (const emb of embells) {
      if (emb === 2) cur = `\\dot{${cur}}`;
      else if (emb === 3) cur = `\\ddot{${cur}}`;
      else if (emb === 4) cur = `\\dddot{${cur}}`;
      else if (emb === 5) cur = `${cur}'`;
      else if (emb === 6) cur = `${cur}''`;
      else if (emb === 7) cur = `${cur}^{\\backprime}`;
      else if (emb === 8) cur = `\\tilde{${cur}}`;
      else if (emb === 9) cur = `\\hat{${cur}}`;
      else if (emb === 11) cur = `\\vec{${cur}}`;
      else if (emb === 12) cur = `\\overleftarrow{${cur}}`;
      else if (emb === 13) cur = `\\overleftrightarrow{${cur}}`;
      else if (emb === 17) cur = `\\bar{${cur}}`;
    }
    return cur;
  };

  const charToTex = (c: V3CharToken): string => {
    const cp = c.mtcode;
    if (cp === 0 || cp === 0x201c || cp === 0x201d) return "";
    if (c.tf === 24 || (cp >= 0xeb00 && cp <= 0xeb0f) || (cp >= 0xef00 && cp <= 0xef0f)) {
      return "\\,";
    }
    const mapped = MTEF_V3_CHAR_TO_TEX[cp];
    if (mapped !== undefined) return wrapEmbells(mapped, c.embells);
    if (cp === 0x007b) return "\\{";
    if (cp === 0x007d) return "\\}";
    if (cp === 0x0025) return "\\%";
    if (cp === 0x0023) return "\\#";
    if (cp === 0x0026) return "\\&";
    if (cp === 0x005f) return "\\_";
    if (cp === 0x005c) return "\\setminus ";
    const ch = String.fromCodePoint(cp);
    return wrapEmbells(ch, c.embells);
  };

  const renderItemsToTex = (items: V3Item[]): string => {
    const out: string[] = [];
    let i = 0;
    while (i < items.length) {
      const it = items[i]!;
      if (it.kind === "char") {
        // 1. Gom chuỗi chữ tiếng Việt liên tiếp (LibreOffice gán nhầm tf=3 nghiêng và xoá khoảng trắng)
        if (
          it.embells.length === 0 &&
          (isVietnameseChar(it.mtcode) || (it.mtcode >= 0x41 && it.mtcode <= 0x5a) || (it.mtcode >= 0x61 && it.mtcode <= 0x7a) || it.mtcode === 0x20)
        ) {
          let j = i;
          let hasVn = false;
          let rawStr = "";
          while (j < items.length) {
            const cj = items[j]!;
            if (
              cj.kind === "char" &&
              cj.embells.length === 0 &&
              (isVietnameseChar(cj.mtcode) ||
                (cj.mtcode >= 0x41 && cj.mtcode <= 0x5a) ||
                (cj.mtcode >= 0x61 && cj.mtcode <= 0x7a) ||
                cj.mtcode === 0x20)
            ) {
              if (isVietnameseChar(cj.mtcode)) hasVn = true;
              rawStr += String.fromCodePoint(cj.mtcode);
              j += 1;
            } else {
              break;
            }
          }
          if (hasVn) {
            out.push(`\\text{${rawStr} }`);
            i = j;
            continue;
          }
          // 2. Nhận diện tên hàm chuẩn (sin, cos, lim, ln, log...) ở TF_FUNCTION (tf === 2)
          if (it.tf === 2 && MTEF_V3_KNOWN_FUNCS.has(rawStr.trim())) {
            out.push(`\\${rawStr.trim()} `);
            i = j;
            continue;
          }
        }
        out.push(charToTex(it));
        i += 1;
        continue;
      }
      if (it.kind === "tex") {
        out.push(it.tex);
      } else if (!it.isNull && it.tex) {
        out.push(it.tex);
      }
      i += 1;
    }
    return out.join("").replace(/\s{2,}/g, " ").trim();
  };

  const fmtFenceDelim = (ch: string | undefined, defaultCh: string): string => {
    if (ch === undefined) return defaultCh;
    if (ch === "" || ch === "\u0000" || ch === ".") return ".";
    if (ch === "{") return "\\{";
    if (ch === "}") return "\\}";
    if (ch === "⟨" || ch === "〈" || ch === "<") return "\\langle ";
    if (ch === "⟩" || ch === "〉" || ch === ">") return "\\rangle ";
    if (ch === "‖" || ch === "∥") return "\\|";
    if (ch === "⌊") return "\\lfloor ";
    if (ch === "⌋") return "\\rfloor ";
    if (ch === "⌈") return "\\lceil ";
    if (ch === "⌉") return "\\rceil ";
    return ch;
  };

  const readObjectList = (stopAtEnd: boolean): V3Item[] => {
    const items: V3Item[] = [];
    while (pos < buf.length) {
      const raw = readByte();
      if (raw === 0x00) {
        if (stopAtEnd) return items;
        continue;
      }
      if (raw >= 0x0a && raw <= 0x0e) {
        continue;
      }
      if (raw === 0x0f) {
        pos += 2;
        continue;
      }
      const rt = raw & 0x0f;
      const opts = (raw >> 4) & 0x0f;
      if (rt === 0) {
        if (stopAtEnd) return items;
        continue;
      }
      skipNudge(opts);

      switch (rt) {
        case 1: {
          if (opts & 0x02) skipRuler();
          if (opts & 0x04) pos += 2;
          if (opts & 0x01) {
            items.push({ kind: "line", isNull: true, tex: "" });
          } else {
            const subItems = readObjectList(true);
            items.push({ kind: "line", isNull: false, tex: renderItemsToTex(subItems) });
          }
          break;
        }
        case 2: {
          const tfByte = readByte();
          const tf = tfByte - 128;
          const mtcode = (opts & 0x04) ? readByte() : readUint16();
          const embells: number[] = [];
          if (opts & 0x02) {
            while (pos < buf.length) {
              const eb = readByte();
              if (eb === 0) break;
              const eOpts = (eb >> 4) & 0x0f;
              skipNudge(eOpts);
              embells.push(readByte());
            }
          }
          if (tf === 22) {
            const fch = mtcode === 0 ? "." : String.fromCodePoint(mtcode);
            items.push({ kind: "tex", tex: "", isExpandFence: true, fenceChar: fch });
          } else {
            items.push({ kind: "char", tf, mtcode, embells });
          }
          break;
        }
        case 3: {
          const selector = readByte();
          const variation = readUint16();
          const sub = readObjectList(true);
          const slots = sub.filter((s): s is V3SlotToken => s.kind === "line");
          const fences = sub.filter((s): s is V3TexToken => s.kind === "tex" && Boolean(s.isExpandFence));

          let tmplTex = "";
          if (selector >= 0 && selector <= 9) {
            const body = slots[0]?.tex ?? renderItemsToTex(sub.filter((s) => !(s.kind === "tex" && s.isExpandFence)));
            const defaults: Record<number, [string, string]> = {
              0: ["\\langle ", "\\rangle "],
              1: ["(", ")"],
              2: ["\\{", "\\}"],
              3: ["[", "]"],
              4: ["|", "|"],
              5: ["\\|", "\\|"],
              6: ["\\lfloor ", "\\rfloor "],
              7: ["\\lceil ", "\\rceil "],
              8: ["[", "]"],
              9: ["(", ")"],
            };
            const [dL, dR] = defaults[selector] ?? ["(", ")"];
            let leftD = dL;
            let rightD = dR;
            if (fences.length >= 2) {
              leftD = fmtFenceDelim(fences[0]?.fenceChar, dL);
              rightD = fmtFenceDelim(fences[1]?.fenceChar, dR);
            } else if (fences.length === 1) {
              if (variation & 0x02 && !(variation & 0x01)) {
                leftD = ".";
                rightD = fmtFenceDelim(fences[0]?.fenceChar, dR);
              } else {
                leftD = fmtFenceDelim(fences[0]?.fenceChar, dL);
                rightD = ".";
              }
            }
            if (leftD === "." && rightD === ".") {
              tmplTex = body;
            } else {
              tmplTex = `\\left${leftD} ${body} \\right${rightD}`;
            }
          } else if (selector === 13) {
            const rad = slots[0]?.tex ?? "";
            const deg = slots[1] && !slots[1].isNull ? slots[1].tex.trim() : "";
            tmplTex = variation === 1 && deg ? `\\sqrt[${deg}]{${rad}}` : `\\sqrt{${rad}}`;
          } else if (selector === 14) {
            const num = slots[0]?.tex ?? "";
            const den = slots[1]?.tex ?? "";
            tmplTex = `\\frac{${num}}{${den}}`;
          } else if (selector === 15) {
            const subTex = slots[0] && !slots[0].isNull ? slots[0].tex.trim() : "";
            const supTex = slots[1] && !slots[1].isNull ? slots[1].tex.trim() : "";
            const prev = items.length > 0 ? items.pop()! : null;
            const baseTex =
              prev === null
                ? "{}"
                : prev.kind === "char"
                  ? charToTex(prev)
                  : prev.tex;
            const wrappedBase = baseTex.length > 1 && !baseTex.startsWith("\\") ? `{${baseTex}}` : baseTex;
            tmplTex = wrappedBase;
            if (subTex) tmplTex += `_{${subTex}}`;
            if (supTex) tmplTex += `^{${supTex}}`;
          } else if (selector === 16) {
            tmplTex = `\\underline{${slots[0]?.tex ?? ""}}`;
          } else if (selector === 17) {
            tmplTex = `\\overline{${slots[0]?.tex ?? ""}}`;
          } else if (selector >= 18 && selector <= 20) {
            const topT = slots[0] && !slots[0].isNull ? slots[0].tex.trim() : "";
            const botT = slots[1] && !slots[1].isNull ? slots[1].tex.trim() : "";
            const cmd = selector === 18 ? "\\xleftarrow" : selector === 20 ? "\\xleftrightarrow" : "\\xrightarrow";
            tmplTex = `${cmd}${botT ? `[${botT}]` : ""}{${topT}}`;
          } else if (selector >= 21 && selector <= 39) {
            const opBySel: Record<number, string> = {
              21: "\\int", 22: "\\iint", 23: "\\iiint", 24: "\\oint",
              29: "\\sum", 31: "\\prod", 33: "\\coprod", 35: "\\bigcup", 37: "\\bigcap",
            };
            const opCmd = opBySel[selector] ?? "\\int";
            const mainS = slots[0] && !slots[0].isNull ? slots[0].tex.trim() : "";
            const lowS = slots[1] && !slots[1].isNull ? slots[1].tex.trim() : "";
            const upS = slots[2] && !slots[2].isNull ? slots[2].tex.trim() : "";
            tmplTex = opCmd;
            if (lowS) tmplTex += `_{${lowS}}`;
            if (upS) tmplTex += `^{${upS}}`;
            if (mainS) tmplTex += ` ${mainS}`;
          } else if (selector === 43) {
            const nonNull = slots.filter((s) => !s.isNull && s.tex.trim().length > 0);
            const opSlot = nonNull.find((s) => /\\(?:lim|max|min|sup|inf)\b|^(?:lim|max|min|sup|inf)$/i.test(s.tex.trim()));
            const limSlot = nonNull.find((s) => s !== opSlot);
            const opTex = opSlot ? (opSlot.tex.trim().startsWith("\\") ? opSlot.tex.trim() : `\\${opSlot.tex.trim()}`) : "\\lim";
            tmplTex = limSlot ? `${opTex}_{${limSlot.tex.trim()}} ` : `${opTex} `;
          } else if (selector === 44 || selector === 45) {
            const mainS = slots[0]?.tex ?? "";
            const lblS = slots[1] && !slots[1].isNull ? slots[1].tex.trim() : "";
            const isTop = (variation & 0x01) !== 0;
            tmplTex = isTop
              ? `\\overbrace{${mainS}}${lblS ? `^{${lblS}}` : ""}`
              : `\\underbrace{${mainS}}${lblS ? `_{${lblS}}` : ""}`;
          } else if (selector === 47) {
            tmplTex = `\\overrightarrow{${slots[0]?.tex ?? ""}}`;
          } else if (selector === 48) {
            tmplTex = `\\widetilde{${slots[0]?.tex ?? ""}}`;
          } else if (selector === 49) {
            tmplTex = `\\widehat{${slots[0]?.tex ?? ""}}`;
          } else if (selector === 50) {
            tmplTex = `\\overset{\\frown}{${slots[0]?.tex ?? ""}}`;
          } else {
            tmplTex = slots.map((s) => s.tex).filter(Boolean).join(" ");
          }
          items.push({ kind: "tex", tex: tmplTex });
          break;
        }
        case 4: {
          pos += 2; // halign, valign
          if (opts & 0x02) skipRuler();
          const sub = readObjectList(true);
          const rows = sub.filter((s): s is V3SlotToken => s.kind === "line" && !s.isNull).map((s) => s.tex);
          items.push({ kind: "tex", tex: `\\begin{array}{l} ${rows.join(" \\\\ ")} \\end{array}` });
          break;
        }
        case 5: {
          pos += 3; // valign, h_just, v_just
          const rows = readByte();
          const cols = readByte();
          pos += Math.ceil(((rows + 1) * 2) / 8);
          pos += Math.ceil(((cols + 1) * 2) / 8);
          const sub = readObjectList(true);
          const cells = sub.filter((s): s is V3SlotToken => s.kind === "line");
          const rowStrs: string[] = [];
          for (let r = 0; r < rows; r += 1) {
            const cStrs: string[] = [];
            for (let c = 0; c < cols; c += 1) {
              cStrs.push(cells[r * cols + c]?.tex ?? "");
            }
            rowStrs.push(cStrs.join(" & "));
          }
          const env = cols === 1 ? "array}{l" : "matrix";
          const closeEnv = cols === 1 ? "array" : "matrix";
          items.push({ kind: "tex", tex: `\\begin{${env}} ${rowStrs.join(" \\\\ ")} \\end{${closeEnv}}` });
          break;
        }
        case 7: {
          skipRuler();
          break;
        }
        case 8: {
          readByte();
          readByte();
          break;
        }
        case 9: {
          pos += 2;
          break;
        }
        default:
          break;
      }
    }
    return items;
  };

  try {
    const rootItems = readObjectList(false);
    const tex = renderItemsToTex(rootItems).trim();
    return tex.length > 0 ? tex : null;
  } catch {
    return null;
  }
}
