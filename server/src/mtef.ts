// Bộ mã hoá MathType MTEF 5.0 + vỏ OLE (CFB) — VIẾT LẠI theo đặc tả
// MTEF v.5 chính thức của Design Science và đối chiếu từng byte với ví
// dụ mẫu do chính MathType 4 sinh ra trong đặc tả (công thức bậc hai):
//   https://rtf2latex2e.sourceforge.net/MTEF5.html
//
// Vì sao phải viết lại (bản trước chép từ omml-converter, giáo viên thử
// trên đề thật mã 821 ngày 05/11/2026 và MathType 7 báo lỗi thật):
//   1. Bản ghi SIZE tường minh ở đầu dòng (09 65 40 01 — “−point size”
//      lưu thành số DƯƠNG +320) khiến MathType báo “This equation has
//      exceeded the maximum width and/or height allowed” ngay khi nhấp
//      đúp mở công thức. MathType thật mở đầu bằng bản ghi SIZE_FULL
//      (0x0A) và để EQN_PREFS định nghĩa cỡ chữ đầy đủ = 12pt.
//   2. EQN_PREFS cũ lấy từ một fixture lạ: cỡ đầy đủ 10pt, chỉ số dưới
//      8pt/chỉ số dưới nữa 7pt (MathType thật: 12pt, 58%, 42%) và style
//      chữ Text/Function trỏ vào Arial — mở trong MathType ra chữ chỗ
//      to chỗ nhỏ, font lẫn sans-serif. Tiền tố mới dùng đúng bộ font
//      (Times New Roman / Symbol / Courier New / MT Extra), đúng mảng
//      kích thước và khoảng cách mặc định của MathType — bộ mã hoá
//      nibble ở đây tái tạo KHỚP TỪNG BYTE mảng kích thước/khoảng cách
//      của ví dụ mẫu trong đặc tả (đã kiểm chứng bằng script).
//   3. Mẫu chỉ số trên (tmSUP) bị ĐẢO HAI Ô: nội dung mũ bị ghi vào ô
//      chỉ số dưới. Đặc tả quy định thứ tự ô của ScrBoxClass là [ô chỉ
//      số dưới, ô chỉ số trên] — ô không dùng là LINE rỗng có cờ
//      mtefOPT_LINE_NULL, mở đầu bằng bản ghi cỡ SUB. Mẫu chỉ số
//      dưới+trên cũ còn ghi thừa một LINE thứ ba làm lệch cả dòng byte.
//   4. Mẫu căn bậc hai thiếu ô chỉ số căn (degree slot) đi sau ô căn số,
//      và căn bậc n ghi ngược thứ tự hai ô (đặc tả RootBoxClass: ô căn
//      số trước, ô chỉ số — đặt ở cỡ SUB — sau).
//   5. Chữ double-struck (ℝ ℤ ℚ ℕ…) bị gán style Symbol (font Symbol
//      không có các glyph này) nên MathType hiện ô ◆ lỗi. Đúng của
//      MathType là style MT Extra (typeface 11). Tương tự, các ký hiệu
//      dạng mi như ∂ ∇ ∞ phải ở style Symbol thay vì Variable (font
//      Times không có glyph).
//   6. Dấu ngoặc \left...\right giờ là mẫu ParBox thật (ngoặc tự giãn)
//      thay cho ký tự ngoặc thường không co giãn; dấu nhấn trên một ký
//      tự (mũi tên vector, mũ, ngã, thanh ngang, prime) là bản ghi
//      EMBELL như MathType tự ghi; tên hàm (sin, cos, lim…) mang cờ
//      mtefOPT_CHAR_FUNC_START ở ký tự đầu.
//   7. Cuối dòng MTEF thiếu bản ghi END đóng luồng (MathType thật có
//      hai END: hết danh sách đối tượng của dòng + hết phương trình).
//
// Quy tắc trung thực giữ nguyên: nút MathML nào nằm ngoài tập hỗ trợ
// (bảng ma trận, hệ phương trình dạng cases, mathvariant script/
// fraktur…) thì bộ mã hoá NÉM lỗi UnsupportedMml — phía gọi giữ nguyên
// công thức ở dạng TeX $...$ để giáo viên dùng Toggle TeX của MathType,
// tuyệt đối không sinh một đối tượng MathType sai lặng lẽ.

import { leafText, type MmlNode } from "./mathml";

export class UnsupportedMml extends Error {}

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

// ── Bản ghi nguyên thuỷ (theo đặc tả MTEF5) ────────────────────────────
// END là một byte đơn 0x00, KHÔNG có byte tuỳ chọn theo sau.
const END = bytes(0x00);
// Các bản ghi cỡ chữ (typesize) một byte: 10=FULL, 11=SUB, 12=SUB2,
// 13=SYM, 14=SUBSYM — cách MathType chuyển cỡ trong các mẫu.
const SIZE_FULL = bytes(0x0a);
const SIZE_SUB = bytes(0x0b);

// LINE: type + options. options=1 (mtefOPT_LINE_NULL) = ô giữ chỗ rỗng,
// không có danh sách đối tượng theo sau (không có END).
function line(nullLine = false): Uint8Array {
  return bytes(0x01, nullLine ? 0x01 : 0x00);
}

// CHAR: type + options + typeface (giá trị style + 128) + MTCode 16-bit
// little-endian. Không kèm vị trí trong font: MathType tự tra MTCode
// trong cơ sở dữ liệu ký tự của style tương ứng (đúng cách MathType ghi
// các ký tự chữ/số thường trong ví dụ mẫu của đặc tả).
function charRecord(typeface: number, unicodeVal: number, options = 0): Uint8Array {
  return bytes(0x02, options, typeface + 128, unicodeVal & 0xff, (unicodeVal >> 8) & 0xff);
}

const CHAR_OPT_EMBELL = 0x01;
const CHAR_OPT_FUNC_START = 0x02;

// TMPL: type + options + selector + variation + template options.
function tmplHeader(selector: number, variation = 0, tmplOpts = 0): Uint8Array {
  return bytes(0x03, 0x00, selector, variation, tmplOpts);
}

// EMBELL: type + options + loại dấu nhấn (bảng emb* trong đặc tả).
function embellRecord(kind: number): Uint8Array {
  return bytes(0x06, 0x00, kind);
}

// ── Hằng số kiểu chữ (typeface / style của MathType) ──────────────────
const TF_TEXT = 1;
const TF_FUNCTION = 2;
const TF_VARIABLE = 3;
const TF_LCGREEK = 4;
const TF_UCGREEK = 5;
const TF_SYMBOL = 6;
const TF_VECTOR = 7;
const TF_NUMBER = 8;
const TF_MTEXTRA = 11;

const DOUBLE_STRUCK_CODES: Record<string, number> = {
  C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124,
};

const GREEK_CODEPOINTS = new Set<number>([
  0x03b1, 0x03b2, 0x03b3, 0x03b4, 0x03b5, 0x03b6, 0x03b7, 0x03b8, 0x03b9, 0x03ba,
  0x03bb, 0x03bc, 0x03bd, 0x03be, 0x03c0, 0x03c1, 0x03c2, 0x03c3, 0x03c4, 0x03c5, 0x03c6,
  0x03c7, 0x03c8, 0x03c9, 0x0391, 0x0392, 0x0393, 0x0394, 0x0395, 0x0396, 0x0397,
  0x0398, 0x039b, 0x039c, 0x039d, 0x039e, 0x03a0, 0x03a1, 0x03a3, 0x03a4, 0x03a6,
  0x03a7, 0x03a8, 0x03a9,
  // Biến thể: ϑ (vartheta), ϕ (varphi), ϰ, ϱ (varrho), ϵ (varepsilon), ϖ.
  0x03d1, 0x03d5, 0x03f0, 0x03f1, 0x03f5, 0x03d6,
]);

// Ký tự mi đơn lẻ thuộc vùng ký hiệu toán (∂ ∇ ∞ ∈ ∏ ∑ ∫…) phải mang
// style Symbol: font Symbol của MathType chứa các glyph này, font Times
// của style Variable thì không (gán Variable sẽ ra ô lỗi trong MathType).
function isSymbolBlock(code: number): boolean {
  return code >= 0x2000 && code <= 0x2aFF;
}

// ── Mẫu cấu trúc (khớp ví dụ mẫu của MathType trong đặc tả) ───────────
// Phân số (FracBoxClass): [tử số] FULL [mẫu số] — bản ghi FULL trước ô
// mẫu số chép đúng thứ tự MathType tự ghi.
function fraction(num: Uint8Array, den: Uint8Array, variation = 0): Uint8Array {
  return concat([
    tmplHeader(0x0b, variation), line(), num, END, SIZE_FULL,
    line(), den, END, END,
  ]);
}

// Căn (RootBoxClass): ô căn số trước, ô chỉ số căn (cỡ SUB) sau; căn bậc
// hai thì ô chỉ số là LINE rỗng.
function sqrtRadical(rad: Uint8Array): Uint8Array {
  return concat([tmplHeader(0x0a, 0), line(), rad, END, SIZE_SUB, line(true), END]);
}

function nrootRadical(deg: Uint8Array, rad: Uint8Array): Uint8Array {
  return concat([
    tmplHeader(0x0a, 1), line(), rad, END,
    SIZE_SUB, line(), deg, END, END,
  ]);
}

// Chỉ số (ScrBoxClass): thứ tự ô BẮT BUỘC là [chỉ số dưới, chỉ số trên],
// mở đầu bằng bản ghi cỡ SUB; ô không dùng là LINE rỗng (mtefOPT_LINE_NULL).
function subscript(sub: Uint8Array): Uint8Array {
  return concat([
    tmplHeader(0x1b), SIZE_SUB, line(), sub, END,
    line(true), END,
  ]);
}

function superscript(sup: Uint8Array): Uint8Array {
  return concat([
    tmplHeader(0x1c), SIZE_SUB, line(true),
    line(), sup, END, END,
  ]);
}

function subsuperscript(sub: Uint8Array, sup: Uint8Array): Uint8Array {
  return concat([
    tmplHeader(0x1d), SIZE_SUB, line(), sub, END,
    line(), sup, END, END,
  ]);
}

// Ngoặc (ParBoxClass): ô chính (một LINE) rồi ký tự ngoặc trái, ngoặc
// phải dạng CHAR ở style MT Extra (font chứa glyph ngoặc co giãn).
// variation = tvFENCE_L (1) / tvFENCE_R (2) theo phía ngoặc hiện có.
const FENCE_SELECTORS: Record<string, number> = {
  "()": 1, "[]": 3, "{}": 2, "||": 4, "‖‖": 5, "⟨⟩": 0, "⌊⌋": 6, "⌈⌉": 7,
};
const FENCE_SELECTOR_BY_CHAR: Record<string, number> = {
  "(": 1, ")": 1, "[": 3, "]": 3, "{": 2, "}": 2, "|": 4, "‖": 5,
  "⟨": 0, "⟩": 0, "⌊": 6, "⌋": 6, "⌈": 7, "⌉": 7,
};
const INTERVAL_FENCE_CODES: Record<string, number> = {
  "(": 0, ")": 1, "[": 2, "]": 3,
};

function fenceTemplate(open: string, close: string, inner: Uint8Array): Uint8Array | null {
  const hasOpen = open !== "" && open !== ".";
  const hasClose = close !== "" && close !== ".";
  if (!hasOpen && !hasClose) return null;
  const pairKey = `${hasOpen ? open : ""}${hasClose ? close : ""}`;
  const matched = hasOpen && hasClose ? FENCE_SELECTORS[pairKey] : undefined;
  const parts: Uint8Array[] = [];
  if (matched !== undefined) {
    parts.push(tmplHeader(matched, 0x03, 0));
  } else if (hasOpen && hasClose) {
    // Cặp ngoặc lệch nhau ([a; b)…) → mẫu tmINTERVAL: mã loại ngoặc trái
    // ở 4 bit thấp, ngoặc phải ở 4 bit cao của variation.
    const leftCode = INTERVAL_FENCE_CODES[open];
    const rightCode = INTERVAL_FENCE_CODES[close];
    if (leftCode === undefined || rightCode === undefined) return null;
    parts.push(tmplHeader(9, leftCode | (rightCode << 4), 0));
  } else {
    // Chỉ một phía ngoặc: dùng selector của cặp chứa ký tự đó với cờ
    // một phía (tvFENCE_L hoặc tvFENCE_R).
    const single = FENCE_SELECTOR_BY_CHAR[hasOpen ? open : close];
    if (single === undefined) return null;
    parts.push(tmplHeader(single, hasOpen ? 0x01 : 0x02, 0));
  }
  parts.push(line(), inner, END);
  if (hasOpen) parts.push(charRecord(TF_MTEXTRA, open.codePointAt(0) ?? 0x28));
  if (hasClose) parts.push(charRecord(TF_MTEXTRA, close.codePointAt(0) ?? 0x29));
  parts.push(END);
  return concat(parts);
}

// ── Dấu nhấn (EMBELL) và mẫu dấu trên/dưới ─────────────────────────────
// Ánh xạ ký tự nhấn của MathJax → mã emb* trong đặc tả MTEF5.
const EMBELL_KINDS: Record<string, number> = {
  "→": 11, // embRARROW
  "←": 12, // embLARROW
  "↔": 13, // embBARROW
  "¯": 17, "ˉ": 17, "―": 17, // embOBAR (MathJax dùng U+2015 cho \overline)
  "^": 9, "ˆ": 9, // embHAT
  "~": 8, "˜": 8, // embTILDE
  "˙": 2, // emb1DOT
  "¨": 3, // emb2DOT
  "⃗": 11, // embRARROW (dấu hợp U+20D7)
};
const PRIME_EMBELL: Record<string, number> = {
  "′": 5, // emb1PRIME
  "″": 6, // emb2PRIME
  "‴": 18, // emb3PRIME
};

// Một nút lá (mi/mo/mn) đúng một ký tự → thông tin ký tự đó, ngược lại null.
function singleCharOf(node: MmlNode): { ch: string; code: number } | null {
  const text = leafText(node).trim();
  const chars = [...text];
  if (chars.length !== 1) return null;
  const ch = chars[0] ?? "";
  return { ch, code: ch.codePointAt(0) ?? 0 };
}

// Mã hoá một ký tự lá đơn lẻ (dùng cho cơ số của dấu nhấn/prime): trả
// null khi nút không phải lá một ký tự để phía gọi rơi về mẫu thường.
function encodeSingleCharNode(node: MmlNode): Uint8Array | null {
  if (!singleCharOf(node)) return null;
  if (node.tag !== "mi" && node.tag !== "mo" && node.tag !== "mn") return null;
  return encodeNode(node);
}

function withEmbell(base: Uint8Array, kinds: number[]): Uint8Array {
  // CHAR mang cờ EMBELL phải là bản ghi CHAR đứng ngay trước danh sách
  // EMBELL: phía gọi đảm bảo `base` là đúng một bản ghi CHAR (5 byte).
  const flagged = new Uint8Array(base);
  flagged[1] = (flagged[1] ?? 0) | CHAR_OPT_EMBELL;
  return concat([flagged, ...kinds.map((kind) => embellRecord(kind)), END]);
}

// ── Bộ đi cây MathML ───────────────────────────────────────────────────
const OP_MAP: Record<string, number> = {
  "<=": 0x2264, ">=": 0x2265, "!=": 0x2260, "->": 0x2192, "<-": 0x2190, "...": 0x2026,
};

const INVISIBLE = new Set(["​", "⁡", "⁢", "⁣", "⁤"]);

function encodeChildren(node: MmlNode): Uint8Array {
  return concat(node.children.map((child) => encodeNode(child)));
}

function encodeMi(node: MmlNode): Uint8Array {
  const text = leafText(node).trim();
  if (!text) return new Uint8Array(0);
  const chars = [...text];
  if (chars.length === 1) {
    const code = chars[0]?.codePointAt(0) ?? 0;
    if (GREEK_CODEPOINTS.has(code)) {
      return charRecord(code >= 0x0391 && code <= 0x03a9 ? TF_UCGREEK : TF_LCGREEK, code);
    }
    const variant = node.attrs.mathvariant ?? "";
    if (variant === "double-struck") {
      // \mathbb: glyph nằm ở font MT Extra (style MT Extra) — gán style
      // Symbol như bản cũ khiến MathType hiện ô ◆ vì font Symbol không
      // có các ký tự này (ảnh lỗi 2 của giáo viên: (k ∈ ◆) là ℤ).
      const mapped = DOUBLE_STRUCK_CODES[text.trim()];
      if (mapped === undefined) throw new UnsupportedMml("mathbb lạ");
      return charRecord(TF_MTEXTRA, mapped);
    }
    if (variant === "script" || variant === "fraktur") throw new UnsupportedMml(`mathvariant ${variant}`);
    // Ký hiệu vùng toán (∂ ∇ ∞…) phải ở style Symbol TRƯỚC khi xét
    // variant: MathJax gắn mathvariant="normal" cho ∞, nếu rơi vào
    // style Function (font Times) thì MathType không có glyph để hiện.
    if (isSymbolBlock(code)) return charRecord(TF_SYMBOL, code);
    if (variant === "bold") return charRecord(TF_VECTOR, code);
    if (variant === "normal") return charRecord(TF_FUNCTION, code);
    return charRecord(TF_VARIABLE, code);
  }
  // mi nhiều ký tự = tên hàm (sin, cos, lim…): style Function, ký tự đầu
  // mang cờ bắt đầu hàm như MathType tự ghi.
  const visible = chars.filter((ch) => !INVISIBLE.has(ch));
  return concat(visible.map((ch, index) => charRecord(TF_FUNCTION, ch.codePointAt(0) ?? 0x20, index === 0 ? CHAR_OPT_FUNC_START : 0)));
}

function encodeMn(node: MmlNode): Uint8Array {
  const text = leafText(node).trim();
  return concat([...text].map((ch) => {
    const code = ch.codePointAt(0) ?? 0x20;
    if ((ch >= "0" && ch <= "9") || ch === "." || ch === ",") return charRecord(TF_NUMBER, code);
    return charRecord(TF_VARIABLE, code);
  }));
}

function encodeMo(node: MmlNode): Uint8Array {
  const text = leafText(node).trim();
  if (!text) return new Uint8Array(0);
  const mapped = OP_MAP[text];
  if (mapped !== undefined) return charRecord(TF_SYMBOL, mapped);
  const chars = [...text].filter((ch) => !INVISIBLE.has(ch));
  // mo toàn chữ cái ASCII dài hơn một ký tự là toán tử dạng hàm (lim,
  // det, max, min, sup, inf, log…) do MathJax phát ở dạng <mo>: phải ở
  // style Function — để style Symbol, MathType sẽ tra các chữ cái này
  // trong font Symbol và ra glyph Hy Lạp sai hẳn.
  if (chars.length > 1 && chars.every((ch) => /[A-Za-z]/.test(ch))) {
    return concat(chars.map((ch, index) => charRecord(TF_FUNCTION, ch.codePointAt(0) ?? 0x20, index === 0 ? CHAR_OPT_FUNC_START : 0)));
  }
  return concat(chars.map((ch) => charRecord(TF_SYMBOL, ch.codePointAt(0) ?? 0x20)));
}

function encodeMtext(node: MmlNode): Uint8Array {
  // Giữ nguyên khoảng trắng giữa các từ (bản cũ lọc bỏ mọi dấu cách làm
  // chữ trong \text{...} dính liền nhau).
  const text = leafText(node);
  return concat([...text].filter((ch) => !INVISIBLE.has(ch)).map((ch) => charRecord(TF_TEXT, ch.codePointAt(0) ?? 0x20)));
}

function childAt(node: MmlNode, index: number): MmlNode {
  const child = node.children[index];
  if (!child) throw new UnsupportedMml(`${node.tag} thiếu nút con ${index}`);
  return child;
}

// ── Nhận diện hàng rào ngoặc trong một dãy nút cùng cấp ────────────────
// Hai dạng MathJax sinh ra: (1) \left...\right — mo mang
// data-mjx-texclass OPEN/CLOSE (đôi khi bọc trong mrow một phần tử như
// \binom); (2) ngoặc thường gõ tay — quét chồng ngoặc trên các mo cùng
// cấp để tìm vị trí đóng khớp. Khớp thì đoạn trong ngoặc thành mẫu
// ParBox; không khớp thì giữ nguyên từng nút (an toàn với (a)+(b),
// P(A|B), f(x)…).
const FENCE_CLOSE_FOR: Record<string, string> = {
  "(": ")", "[": "]", "{": "}", "⟨": "⟩", "⌊": "⌋", "⌈": "⌉", "|": "|", "‖": "‖",
};

function fenceTextOf(child: MmlNode): { text: string; texclass?: string } | null {
  if (child.tag === "mo") return { text: leafText(child).trim(), texclass: child.attrs["data-mjx-texclass"] };
  if (child.tag === "mrow" && child.children.length === 1) {
    const inner = child.children[0];
    if (inner && inner.tag === "mo") {
      return { text: leafText(inner).trim(), texclass: child.attrs["data-mjx-texclass"] ?? inner.attrs["data-mjx-texclass"] };
    }
  }
  return null;
}

// Tìm vị trí đóng của hàng rào mở tại children[start]: quét chồng
// ngoặc trên các nút cùng cấp. Ngoặc do \left đánh dấu texclass OPEN
// được phép đóng bằng ký tự khác loại (khoảng [a; b)); ngoặc thường
// phải đóng đúng loại.
function findFenceEnd(children: MmlNode[], start: number): number {
  const stack: { expected: string; texclass: boolean }[] = [];
  for (let index = start; index < children.length; index += 1) {
    const info = fenceTextOf(children[index] as MmlNode);
    if (!info) continue;
    const text = info.text;
    if ([...text].length !== 1 && info.texclass !== "OPEN" && info.texclass !== "CLOSE") continue;
    const top = stack[stack.length - 1];
    if (top && top.expected === text) {
      stack.pop();
      if (!stack.length) return index;
      continue;
    }
    if (top && info.texclass === "CLOSE" && top.texclass) {
      stack.pop();
      if (!stack.length) return index;
      continue;
    }
    if (info.texclass === "OPEN" || FENCE_CLOSE_FOR[text] !== undefined) {
      stack.push({ expected: FENCE_CLOSE_FOR[text] ?? "", texclass: info.texclass === "OPEN" });
      continue;
    }
    if (")]}⟩⌋⌉".includes(text)) return -1;
  }
  return -1;
}

// Mã hoá một dãy nút cùng cấp: mỗi cặp hàng rào ngoặc khớp nhau (ở bất
// cứ vị trí nào trong dãy, không chỉ hai đầu) thành một mẫu ParBox,
// phần còn lại mã hoá từng nút; đệ quy vào trong lòng ngoặc.
function encodeSequence(children: MmlNode[]): Uint8Array {
  const out: Uint8Array[] = [];
  let index = 0;
  while (index < children.length) {
    const child = children[index] as MmlNode;
    const info = fenceTextOf(child);
    if (info && (info.texclass === "OPEN" || FENCE_CLOSE_FOR[info.text] !== undefined)) {
      const end = findFenceEnd(children, index);
      if (end > index) {
        const closeInfo = fenceTextOf(children[end] as MmlNode);
        if (closeInfo) {
          const inner = encodeSequence(children.slice(index + 1, end));
          const fenced = fenceTemplate(info.text, closeInfo.text, inner);
          if (fenced) {
            out.push(fenced);
            index = end + 1;
            continue;
          }
        }
      }
    }
    out.push(encodeNode(child));
    index += 1;
  }
  return concat(out);
}

export function encodeNode(node: MmlNode): Uint8Array {
  switch (node.tag) {
    case "math":
    case "mrow":
      return encodeSequence(node.children);
    case "mstyle":
    case "mpadded":
      return encodeChildren(node);
    case "mi": return encodeMi(node);
    case "mn": return encodeMn(node);
    case "mo": return encodeMo(node);
    case "mtext": return encodeMtext(node);
    case "mspace": return new Uint8Array(0);
    case "mphantom": return new Uint8Array(0);
    case "mfrac": {
      const num = encodeNode(childAt(node, 0));
      const den = encodeNode(childAt(node, 1));
      let variation = 0;
      if (node.attrs.linethickness === "0") variation |= 0x01; // tvFR_SMALL — phân số không gạch (tổ hợp)
      if (node.attrs.bevelled === "true") variation |= 0x02; // tvFR_SLASH
      return fraction(num, den, variation);
    }
    case "msqrt": return sqrtRadical(encodeChildren(node));
    case "mroot": {
      const rad = encodeNode(childAt(node, 0));
      const deg = encodeNode(childAt(node, 1));
      return nrootRadical(deg, rad);
    }
    case "msub": {
      const base = encodeNode(childAt(node, 0));
      const sub = encodeNode(childAt(node, 1));
      return concat([base, subscript(sub)]);
    }
    case "msup": {
      const supNode = childAt(node, 1);
      const supText = leafText(supNode).trim();
      const prime = PRIME_EMBELL[supText];
      if (prime !== undefined) {
        const baseChar = encodeSingleCharNode(childAt(node, 0));
        if (baseChar) return withEmbell(baseChar, [prime]);
      }
      const base = encodeNode(childAt(node, 0));
      const sup = encodeNode(supNode);
      return concat([base, superscript(sup)]);
    }
    case "msubsup": {
      const base = encodeNode(childAt(node, 0));
      const sub = encodeNode(childAt(node, 1));
      const sup = encodeNode(childAt(node, 2));
      return concat([base, subsuperscript(sub, sup)]);
    }
    case "munder": {
      const underNode = childAt(node, 1);
      const underText = leafText(underNode).trim();
      if (underText === "¯" || underText === "_" || underText === "―") {
        // \underline: mẫu thanh dưới tmUBAR, một ô chính.
        return concat([tmplHeader(0x0c), line(), encodeNode(childAt(node, 0)), END, END]);
      }
      const base = encodeNode(childAt(node, 0));
      const under = encodeNode(underNode);
      return concat([base, subscript(under)]);
    }
    case "mover": {
      const overNode = childAt(node, 1);
      const overText = leafText(overNode).trim();
      const embellKind = EMBELL_KINDS[overText];
      if (embellKind !== undefined) {
        const baseChar = encodeSingleCharNode(childAt(node, 0));
        if (baseChar) return withEmbell(baseChar, [embellKind]);
        // Cơ số nhiều ký tự: mũi tên → mẫu vector tmVEC; thanh ngang →
        // tmOBAR; mũ/ngã → tmHAT/tmTILDE. Các mẫu này chỉ có một ô chính.
        const base = encodeNode(childAt(node, 0));
        if (overText === "→" || overText === "⃗") return concat([tmplHeader(0x1f, 0x02), line(), base, END, END]);
        if (overText === "¯" || overText === "ˉ" || overText === "―") return concat([tmplHeader(0x0d), line(), base, END, END]);
        if (overText === "^" || overText === "ˆ") return concat([tmplHeader(0x21), line(), base, END, END]);
        if (overText === "~" || overText === "˜") return concat([tmplHeader(0x20), line(), base, END, END]);
      }
      const base = encodeNode(childAt(node, 0));
      const over = encodeNode(overNode);
      return concat([base, superscript(over)]);
    }
    case "munderover": {
      const base = encodeNode(childAt(node, 0));
      const under = encodeNode(childAt(node, 1));
      const over = encodeNode(childAt(node, 2));
      return concat([base, subsuperscript(under, over)]);
    }
    case "mfenced": {
      const open = node.attrs.open ?? "(";
      const close = node.attrs.close ?? ")";
      const inner = encodeChildren(node);
      return fenceTemplate(open, close, inner) ?? inner;
    }
    default:
      throw new UnsupportedMml(node.tag);
  }
}

// Tiền tố cố định của MTEF (sau tiêu đề 12 byte): ENCODING_DEF
// WinAllBasicCodePages (mã hoá định nghĩa #5), bốn FONT_DEF đúng bộ font
// mặc định của MathType (Times New Roman #1 mã hoá 5, Symbol #2 mã hoá
// định sẵn 3, Courier New #3 mã hoá 5, MT Extra #4 mã hoá định sẵn 4),
// rồi EQN_PREFS với mảng kích thước gốc của MathType (12pt / 58% / 42% /
// 150% / 100% / 75% / 150% / 1pt), mảng 30 khoảng cách mặc định và mảng
// style gốc (Text/Function = Times thường, Variable = Times nghiêng,
// Greek/Symbol = Symbol, Vector = Times đậm, MT Extra = font MT Extra).
// Toàn bộ tiền tố được dựng và kiểm chứng khớp từng byte với ví dụ mẫu
// MathType 4 trong đặc tả MTEF5 (mảng nibble tái mã hoá ra đúng byte
// gốc); bản cũ lấy từ fixture lạ có cỡ 10pt/8pt/7pt và style trỏ Arial.
const PREAMBLE_BODY_BASE64 = "E1dpbkFsbEJhc2ljQ29kZVBhZ2VzABEFVGltZXMgTmV3IFJvbWFuABEDU3ltYm9sABEFQ291cmllciBOZXcAEQRNVCBFeHRyYQASAAghL0WPRC9BUPQQD0dfQVDyHx5BUPQVD0EA9EX0JfSPQl9BAPQQD0NfQQD0j0X0Kl9I9I9BAPQQD0D0j0F/SPQQD0EqX0RfRfRfRfRfQQ8MAQABAAECAgICAAIAAQEBAAMAAQAEAAA=";

export function buildMtef(equationBytes: Uint8Array, inline = false): Uint8Array {
  const header = bytes(
    0x05, // MTEF version 5
    0x01, // platform: Windows
    0x00, // product: MathType
    0x06, // product version 6
    0x00, // product subversion 0
    0x44, 0x53, 0x4d, 0x54, 0x36, 0x00, // app key "DSMT6\0"
    inline ? 0x01 : 0x00, // equation options: bit 0 = công thức trong dòng
  );
  const preamble = new Uint8Array(Buffer.from(PREAMBLE_BODY_BASE64, "base64"));
  // Luồng chính đúng thứ tự đặc tả: tiền tố định nghĩa → bản ghi cỡ
  // FULL → LINE → nội dung → END (hết dòng) → END (hết phương trình).
  // Bản cũ chen bản ghi SIZE tường minh 10pt gây lỗi vượt kích thước
  // tối đa trong MathType và thiếu END đóng luồng.
  const mainLine = concat([SIZE_FULL, line(), equationBytes, END, END]);
  return concat([header, preamble, mainLine]);
}

// Dòng "Equation Native" hoàn chỉnh: EQNOLEFILEHDR (28 byte) + MTEF.
export function makeEquationNative(equationBytes: Uint8Array, inline = false): Uint8Array {
  const mtefData = buildMtef(equationBytes, inline);
  const header = new Uint8Array(28);
  const view = new DataView(header.buffer);
  view.setUint16(0, 28, true);
  view.setUint32(2, 0x00020000, true);
  view.setUint16(6, 0, true);
  view.setUint32(8, mtefData.length, true);
  return concat([header, mtefData]);
}

// ── OLE Compound File Binary tối giản ──────────────────────────────────
// (Giữ nguyên từ bản trước: MathType đã mở và đọc được vỏ CFB này — lỗi
// nằm ở dữ liệu MTEF bên trong, không ở vỏ OLE.)
const SECTOR = 512;
const FREESECT = 0xffffffff;
const ENDOFCHAIN = 0xfffffffe;
const FATSECT = 0xfffffffd;
const MINI_CUTOFF = 4096;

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
  for (const ch of opts.name) {
    const code = ch.charCodeAt(0);
    nameBytes.push(code & 0xff, (code >> 8) & 0xff);
  }
  nameBytes.push(0, 0);
  entry.set(nameBytes.slice(0, 64), 0);
  const view = new DataView(entry.buffer);
  view.setUint16(64, nameBytes.length, true);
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

// Tạo file OLE CFB chứa đúng một dòng "Equation Native" với nội dung cho trước.
export function makeOle(streamDataInput: Uint8Array): Uint8Array {
  let streamData = streamDataInput;
  if (streamData.length < MINI_CUTOFF) {
    const grown = new Uint8Array(MINI_CUTOFF);
    grown.set(streamData, 0);
    streamData = grown;
  }
  const padded = padTo(streamData, SECTOR);
  const dataSectors = padded.length / SECTOR;

  const fat = new Array<number>(SECTOR / 4).fill(FREESECT);
  fat[0] = FATSECT;
  fat[1] = ENDOFCHAIN;
  for (let i = 0; i < dataSectors; i += 1) {
    fat[2 + i] = i < dataSectors - 1 ? 2 + i + 1 : ENDOFCHAIN;
  }
  const fatBytes = new Uint8Array(SECTOR);
  const fatView = new DataView(fatBytes.buffer);
  fat.forEach((value, index) => fatView.setUint32(index * 4, value, true));

  const header = new Uint8Array(512);
  header.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  const hv = new DataView(header.buffer);
  hv.setUint16(24, 0x003e, true);
  hv.setUint16(26, 0x0003, true);
  hv.setUint16(28, 0xfffe, true);
  hv.setUint16(30, 9, true);
  hv.setUint16(32, 6, true);
  hv.setUint32(44, 1, true);
  hv.setUint32(48, 1, true);
  hv.setUint32(56, 0x1000, true);
  hv.setUint32(60, ENDOFCHAIN, true);
  hv.setUint32(64, 0, true);
  hv.setUint32(68, ENDOFCHAIN, true);
  hv.setUint32(72, 0, true);
  for (let i = 0; i < 109; i += 1) {
    hv.setUint32(76 + i * 4, i === 0 ? 0 : FREESECT, true);
  }

  const mathtypeClsid = new Uint8Array([
    0x02, 0xce, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46,
  ]);
  const rootEntry = dirEntry({
    name: "Root Entry", entryType: 5, color: 1, child: 1,
    left: FREESECT, right: FREESECT, startSect: ENDOFCHAIN, size: 0, clsid: mathtypeClsid,
  });
  const streamEntry = dirEntry({
    name: "Equation Native", entryType: 2, color: 1, child: FREESECT,
    left: FREESECT, right: FREESECT, startSect: 2, size: streamData.length,
  });
  const dirSector = concat([rootEntry, streamEntry, new Uint8Array(128), new Uint8Array(128)]);
  return concat([header, fatBytes, dirSector, padded]);
}

// Đường ống đầy đủ: cây MathML → bytes của file OLE MathType (.bin).
// inline=true khi công thức nằm trong dòng (bit 0 của byte tuỳ chọn
// phương trình trong tiêu đề MTEF), false khi công thức trưng bày.
export function mathmlToMathtypeOle(mathRoot: MmlNode, opts: { inline?: boolean } = {}): Uint8Array {
  const equationBytes = encodeNode(mathRoot);
  if (!equationBytes.length) throw new UnsupportedMml("empty");
  return makeOle(makeEquationNative(equationBytes, opts.inline ?? true));
}
