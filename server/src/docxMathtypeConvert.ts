// Bộ chuyển đổi hai chiều & nâng cấp tài liệu Word (.docx) / LaTeX (.tex) sang
// chuẩn công thức MathType thật (Equation.DSMT4 + MTEF v5 + Vector WMF AppsMFCC):
//
//   1. Giải nén và đóng gói ZIP (.docx) thuần Node zlib (inflateRawSync /
//      deflateRawSync), giữ nguyên 100% bố cục trang, bảng biểu, hình ảnh,
//      header/footer, đánh số tự động và định dạng đoạn văn của tài liệu gốc.
//   2. Chuyển mọi công thức Word Equation (OMML: <m:oMathPara>, <m:oMath>)
//      sang đối tượng MathType (Equation.DSMT4) nhấp đúp sửa được ngay.
//   3. Chuyển mọi công thức mã TeX ($...$, $$...$$, \(...\), \[...\]) nằm trong
//      văn bản Word (kể cả khi bị Word tách vụn qua nhiều thẻ <w:r> do rsid/spellcheck)
//      sang đối tượng MathType (Equation.DSMT4) mà không cần chạy macro Toggle TeX.
//   4. Tự động nâng cấp các đối tượng Equation.DSMT6 / CLSID 0002CE02 cũ (nếu có)
//      lên vỏ OLE2 4 luồng chuẩn Equation.DSMT4 (CLSID 0002CE03).
//   5. Chuyển trực tiếp văn bản .tex tự do thành file .docx có công thức MathType.

import { deflateRawSync, inflateRawSync } from "node:zlib";
import {
  buildMathtypeObjectRunXml,
  CONTENT_TYPES_XML,
  ExamWordBuilder,
  MATHTYPE_SHAPETYPE_75,
  ROOT_RELS_XML,
  STYLES_XML,
  texFormulaToMathtypeParts,
  type MathtypeFormulaBundle,
  type WordSection,
} from "./docx";
import { decodeEntities } from "./mathml";
import {
  extractMtefFromOle,
  makeOle,
  mtefV3ToTex,
  validateMtefV5,
  wrapMtefAsEquationNative,
} from "./mtef";
import { extractMtefFromWmf, renderMtefToPlaceableWmf } from "./wmf";
import { escapeHtml, parseTexSegments } from "./texprint";

// ── Giải nén & đóng gói ZIP thuần zlib (không cần thư viện ngoài) ────────
export interface RawZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = (CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function unzipDocx(zipBytes: Uint8Array): Map<string, Uint8Array> {
  const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  // Tìm End of Central Directory (0x06054b50) từ cuối file lùi lại
  let eocdPos = -1;
  const minPos = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minPos; i -= 1) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new Error("Tệp không phải gói ZIP/.docx hợp lệ (thiếu EOCD).");

  const entryCount = dv.getUint16(eocdPos + 10, true);
  const cdOffset = dv.getUint32(eocdPos + 16, true);
  const files = new Map<string, Uint8Array>();

  let pos = cdOffset;
  for (let idx = 0; idx < entryCount && pos + 46 <= zipBytes.length; idx += 1) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const method = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const uncompSize = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOffset = dv.getUint32(pos + 42, true);

    const name = new TextDecoder("utf-8").decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (localOffset + 30 > zipBytes.length || dv.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Mục ZIP bị hỏng tại ${name}.`);
    }
    const localNameLen = dv.getUint16(localOffset + 26, true);
    const localExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compSlice = zipBytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      files.set(name, new Uint8Array(compSlice.subarray(0, uncompSize)));
    } else if (method === 8) {
      const inflated = inflateRawSync(compSlice);
      files.set(name, new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength));
    } else {
      throw new Error(`Phương thức nén ZIP không hỗ trợ (${method}) ở phần ${name}.`);
    }
  }
  return files;
}

export function zipDocx(entriesMap: Map<string, Uint8Array>): Uint8Array {
  interface BuiltEntry {
    nameBytes: Uint8Array;
    raw: Uint8Array;
    comp: Uint8Array;
    crc: number;
    offset: number;
  }
  const list: BuiltEntry[] = [];
  let offset = 0;
  // Đặt [Content_Types].xml lên đầu theo khuyến nghị OPC
  const orderedNames = [...entriesMap.keys()].sort((a, b) => {
    if (a === "[Content_Types].xml") return -1;
    if (b === "[Content_Types].xml") return 1;
    if (a === "_rels/.rels") return -1;
    if (b === "_rels/.rels") return 1;
    return a.localeCompare(b);
  });

  for (const name of orderedNames) {
    if (name.includes("..")) continue;
    const raw = entriesMap.get(name)!;
    const nameBytes = new TextEncoder().encode(name);
    const deflated = deflateRawSync(raw, { level: 9 });
    const comp = new Uint8Array(deflated.buffer, deflated.byteOffset, deflated.byteLength);
    const crc = computeCrc32(raw);
    list.push({ nameBytes, raw, comp, crc, offset });
    offset += 30 + nameBytes.length + comp.length;
  }

  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const chunks: Uint8Array[] = [];

  for (const item of list) {
    const local = new Uint8Array(30);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 8, true);
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, item.crc, true);
    dv.setUint32(18, item.comp.length, true);
    dv.setUint32(22, item.raw.length, true);
    dv.setUint16(26, item.nameBytes.length, true);
    dv.setUint16(28, 0, true);
    chunks.push(local, item.nameBytes, item.comp);
  }

  const centralStart = offset;
  let centralSize = 0;
  for (const item of list) {
    const central = new Uint8Array(46);
    const dv = new DataView(central.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 8, true);
    dv.setUint16(12, dosTime, true);
    dv.setUint16(14, dosDate, true);
    dv.setUint32(16, item.crc, true);
    dv.setUint32(20, item.comp.length, true);
    dv.setUint32(24, item.raw.length, true);
    dv.setUint16(28, item.nameBytes.length, true);
    dv.setUint32(42, item.offset, true);
    chunks.push(central, item.nameBytes);
    centralSize += 46 + item.nameBytes.length;
  }

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, list.length, true);
  edv.setUint16(10, list.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, centralStart, true);
  chunks.push(eocd);

  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

// ── Bộ phân tích cây OMML (<m:oMath> / <m:oMathPara>) -> LaTeX ───────────
interface XmlMiniNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlMiniNode[];
  text: string;
}

function parseMiniXml(xml: string): XmlMiniNode | null {
  const stack: XmlMiniNode[] = [];
  let root: XmlMiniNode | null = null;
  let pos = 0;
  while (pos < xml.length) {
    const lt = xml.indexOf("<", pos);
    if (lt < 0) {
      const top = stack[stack.length - 1];
      if (top) top.text += decodeEntities(xml.slice(pos));
      break;
    }
    if (lt > pos) {
      const top = stack[stack.length - 1];
      if (top) top.text += decodeEntities(xml.slice(pos, lt));
    }
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      if (end < 0) break;
      pos = end + 3;
      continue;
    }
    const gt = xml.indexOf(">", lt + 1);
    if (gt < 0) break;
    const raw = xml.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!raw || raw.startsWith("?")) continue;
    if (raw.startsWith("/")) {
      const cname = raw.slice(1).trim().replace(/^.*:/, "");
      while (stack.length) {
        const popped = stack.pop()!;
        if (!stack.length) root = popped;
        if (popped.tag === cname) break;
      }
      continue;
    }
    const selfClosing = raw.endsWith("/");
    const body = selfClosing ? raw.slice(0, -1) : raw;
    const nm = body.match(/^([A-Za-z][\w:.-]*)/);
    if (!nm) continue;
    const full = nm[1] ?? "";
    const tag = full.replace(/^.*:/, "");
    const attrs: Record<string, string> = {};
    const rest = body.slice(full.length);
    for (const m of rest.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g)) {
      const k = (m[1] ?? m[3] ?? "").replace(/^.*:/, "");
      const v = decodeEntities(m[2] ?? m[4] ?? "");
      if (k) attrs[k] = v;
    }
    const node: XmlMiniNode = { tag, attrs, children: [], text: "" };
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    if (selfClosing) {
      if (!parent) root = node;
    } else {
      stack.push(node);
    }
  }
  while (stack.length) root = stack.pop()!;
  return root;
}

const UNICODE_TO_TEX_MATH: Record<string, string> = {
  "α": "\\alpha ", "β": "\\beta ", "γ": "\\gamma ", "δ": "\\delta ", "ε": "\\varepsilon ", "ϵ": "\\epsilon ",
  "ζ": "\\zeta ", "η": "\\eta ", "θ": "\\theta ", "ϑ": "\\vartheta ", "ι": "\\iota ", "κ": "\\kappa ",
  "λ": "\\lambda ", "μ": "\\mu ", "ν": "\\nu ", "ξ": "\\xi ", "π": "\\pi ", "ϖ": "\\varpi ",
  "ρ": "\\rho ", "ϱ": "\\varrho ", "σ": "\\sigma ", "ς": "\\varsigma ", "τ": "\\tau ", "υ": "\\upsilon ",
  "φ": "\\varphi ", "ϕ": "\\phi ", "χ": "\\chi ", "ψ": "\\psi ", "ω": "\\omega ",
  "Γ": "\\Gamma ", "Δ": "\\Delta ", "∆": "\\Delta ", "Θ": "\\Theta ", "Λ": "\\Lambda ", "Ξ": "\\Xi ",
  "Π": "\\Pi ", "Σ": "\\Sigma ", "Υ": "\\Upsilon ", "Φ": "\\Phi ", "Ψ": "\\Psi ", "Ω": "\\Omega ",
  "∞": "\\infty ", "∂": "\\partial ", "∇": "\\nabla ", "∀": "\\forall ", "∃": "\\exists ", "∄": "\\nexists ",
  "∅": "\\varnothing ", "⌀": "\\varnothing ", "∈": "\\in ", "∉": "\\notin ", "∋": "\\ni ",
  "⊂": "\\subset ", "⊃": "\\supset ", "⊄": "\\not\\subset ", "⊆": "\\subseteq ", "⊇": "\\supseteq ",
  "∩": "\\cap ", "∪": "\\cup ", "∖": "\\setminus ",
  "≤": "\\le ", "⩽": "\\le ", "≥": "\\ge ", "⩾": "\\ge ", "≠": "\\ne ", "≈": "\\approx ", "≡": "\\equiv ", "≅": "\\cong ", "∼": "\\sim ",
  "±": "\\pm ", "∓": "\\mp ", "×": "\\times ", "÷": "\\div ", "·": "\\cdot ", "⋅": "\\cdot ",
  "⊥": "\\perp ", "∥": "\\parallel ", "∠": "\\angle ", "°": "^\\circ ",
  "→": "\\to ", "←": "\\leftarrow ", "↔": "\\leftrightarrow ",
  "⇒": "\\Rightarrow ", "⇐": "\\Leftarrow ", "⇔": "\\Leftrightarrow ", "↦": "\\mapsto ",
  "⟶": "\\longrightarrow ", "⟵": "\\longleftarrow ", "⟷": "\\longleftrightarrow ",
  "⟹": "\\Longrightarrow ", "⟸": "\\Longleftarrow ", "⟺": "\\Longleftrightarrow ",
  "ℝ": "\\mathbb{R}", "ℤ": "\\mathbb{Z}", "ℚ": "\\mathbb{Q}", "ℕ": "\\mathbb{N}", "ℂ": "\\mathbb{C}", "ℙ": "\\mathbb{P}", "ℍ": "\\mathbb{H}",
  "…": "\\ldots ", "⋯": "\\cdots ", "⋮": "\\vdots ", "⋱": "\\ddots ",
  "√": "\\surd ", "′": "'", "″": "''", "‴": "'''", "−": "-",
  "⊕": "\\oplus ", "⊗": "\\otimes ", "∧": "\\wedge ", "∨": "\\vee ", "¬": "\\neg ",
  "△": "\\triangle ", "ℏ": "\\hbar ", "ℓ": "\\ell ",
};

const NARY_TO_TEX: Record<string, string> = {
  "∫": "\\int",
  "∬": "\\iint",
  "∭": "\\iiint",
  "∮": "\\oint",
  "∑": "\\sum",
  "∏": "\\prod",
  "∐": "\\coprod",
  "⋃": "\\bigcup",
  "∪": "\\bigcup",
  "⋂": "\\bigcap",
  "∩": "\\bigcap",
  "⋁": "\\bigvee",
  "⋀": "\\bigwedge",
  "⨁": "\\bigoplus",
  "⨂": "\\bigotimes",
};

const KNOWN_FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan",
  "sinh", "cosh", "tanh", "coth", "ln", "log", "lg", "exp",
  "lim", "liminf", "limsup", "max", "min", "sup", "inf", "det", "gcd", "dim", "ker", "deg",
]);

function findChild(node: XmlMiniNode, tag: string): XmlMiniNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function getPropVal(pr: XmlMiniNode | undefined, childTag: string): string | undefined {
  if (!pr) return undefined;
  const c = findChild(pr, childTag);
  return c?.attrs.val;
}

function hasVietnameseLetters(s: string): boolean {
  return /[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđÀÁẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬÈÉẺẼẸÊẾỀỂỄỆÌÍỈĨỊÒÓỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÙÚỦŨỤƯỨỪỬỮỰỲÝỶỸỴĐ]/.test(s);
}

function convertMathRunText(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const mapped = UNICODE_TO_TEX_MATH[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const cp = ch.codePointAt(0) ?? 0;
    // Chữ cái Toán Plane 1 (double-struck, script, fraktur, bold)
    if (cp >= 0x1d400 && cp <= 0x1d419) { out += `\\mathbf{${String.fromCodePoint(0x41 + cp - 0x1d400)}}`; continue; }
    if (cp >= 0x1d41a && cp <= 0x1d433) { out += `\\mathbf{${String.fromCodePoint(0x61 + cp - 0x1d41a)}}`; continue; }
    if (cp >= 0x1d49c && cp <= 0x1d4b5) { out += `\\mathcal{${String.fromCodePoint(0x41 + cp - 0x1d49c)}}`; continue; }
    if (cp >= 0x1d504 && cp <= 0x1d51d) { out += `\\mathfrak{${String.fromCodePoint(0x41 + cp - 0x1d504)}}`; continue; }
    if (cp >= 0x1d51e && cp <= 0x1d537) { out += `\\mathfrak{${String.fromCodePoint(0x61 + cp - 0x1d51e)}}`; continue; }
    if (cp >= 0x1d538 && cp <= 0x1d551) { out += `\\mathbb{${String.fromCodePoint(0x41 + cp - 0x1d538)}}`; continue; }
    if (ch === "{") { out += "\\{"; continue; }
    if (ch === "}") { out += "\\}"; continue; }
    if (ch === "%") { out += "\\%"; continue; }
    if (ch === "#") { out += "\\#"; continue; }
    if (ch === "&") { out += "\\&"; continue; }
    if (ch === "_") { out += "\\_"; continue; }
    out += ch;
  }
  return out;
}

function ommlAstToTex(node: XmlMiniNode): string {
  const childrenTex = (n: XmlMiniNode): string =>
    n.children
      .filter((c) => !c.tag.endsWith("Pr") && c.tag !== "ctrlPr")
      .map((c) => ommlAstToTex(c))
      .join("");

  switch (node.tag) {
    case "oMathPara":
    case "oMath":
    case "e":
    case "num":
    case "den":
    case "sub":
    case "sup":
    case "deg":
    case "lim":
    case "fName":
    case "box":
      return childrenTex(node);
    case "r": {
      const rPr = findChild(node, "rPr");
      const isNormalText = Boolean(rPr && findChild(rPr, "nor"));
      const sty = getPropVal(rPr, "sty");
      const rawText = node.children
        .filter((c) => c.tag === "t")
        .map((c) => c.text)
        .join("");
      if (!rawText) return "";
      const trimmed = rawText.trim();
      if (KNOWN_FUNCTIONS.has(trimmed)) {
        return `\\${trimmed} `;
      }
      if (isNormalText || hasVietnameseLetters(rawText)) {
        const escaped = rawText.replace(/([\\{}%#$&_])/g, "\\$1");
        return `\\text{${escaped}}`;
      }
      const mathConverted = convertMathRunText(rawText);
      if (sty === "b" || sty === "bi") return `\\mathbf{${mathConverted}}`;
      if (sty === "p" && /^[A-Za-z]{2,}$/.test(trimmed)) {
        return `\\mathrm{${mathConverted}}`;
      }
      return mathConverted;
    }
    case "f": {
      const fPr = findChild(node, "fPr");
      const fType = getPropVal(fPr, "type") ?? "bar";
      const num = findChild(node, "num");
      const den = findChild(node, "den");
      const numTex = num ? ommlAstToTex(num) : "";
      const denTex = den ? ommlAstToTex(den) : "";
      if (fType === "noBar") return `{${numTex} \\choose ${denTex}}`;
      if (fType === "lin" || fType === "skw") return `\\left(${numTex}\\right)/\\left(${denTex}\\right)`;
      return `\\frac{${numTex}}{${denTex}}`;
    }
    case "rad": {
      const radPr = findChild(node, "radPr");
      const degHide = getPropVal(radPr, "degHide");
      const deg = findChild(node, "deg");
      const e = findChild(node, "e");
      const degTex = deg ? ommlAstToTex(deg).trim() : "";
      const eTex = e ? ommlAstToTex(e) : "";
      if (degHide === "1" || !degTex) return `\\sqrt{${eTex}}`;
      return `\\sqrt[${degTex}]{${eTex}}`;
    }
    case "sSub": {
      const e = findChild(node, "e");
      const sub = findChild(node, "sub");
      return `{${e ? ommlAstToTex(e) : ""}}_{${sub ? ommlAstToTex(sub) : ""}}`;
    }
    case "sSup": {
      const e = findChild(node, "e");
      const sup = findChild(node, "sup");
      return `{${e ? ommlAstToTex(e) : ""}}^{${sup ? ommlAstToTex(sup) : ""}}`;
    }
    case "sSubSup": {
      const e = findChild(node, "e");
      const sub = findChild(node, "sub");
      const sup = findChild(node, "sup");
      return `{${e ? ommlAstToTex(e) : ""}}_{${sub ? ommlAstToTex(sub) : ""}}^{${sup ? ommlAstToTex(sup) : ""}}`;
    }
    case "sPre": {
      const sub = findChild(node, "sub");
      const sup = findChild(node, "sup");
      const e = findChild(node, "e");
      return `{}_{${sub ? ommlAstToTex(sub) : ""}}^{${sup ? ommlAstToTex(sup) : ""}}{${e ? ommlAstToTex(e) : ""}}`;
    }
    case "nary": {
      const naryPr = findChild(node, "naryPr");
      const chr = getPropVal(naryPr, "chr") ?? "∫";
      const limLoc = getPropVal(naryPr, "limLoc");
      const subHide = getPropVal(naryPr, "subHide") === "1";
      const supHide = getPropVal(naryPr, "supHide") === "1";
      const opCmd = NARY_TO_TEX[chr] ?? "\\int";
      const limitsCmd = limLoc === "undOvr" ? "\\limits" : "";
      const sub = !subHide ? findChild(node, "sub") : undefined;
      const sup = !supHide ? findChild(node, "sup") : undefined;
      const e = findChild(node, "e");
      const subTex = sub ? ommlAstToTex(sub).trim() : "";
      const supTex = sup ? ommlAstToTex(sup).trim() : "";
      const eTex = e ? ommlAstToTex(e) : "";
      let out = `${opCmd}${limitsCmd}`;
      if (subTex) out += `_{${subTex}}`;
      if (supTex) out += `^{${supTex}}`;
      return `${out} ${eTex}`;
    }
    case "d": {
      const dPr = findChild(node, "dPr");
      const begRaw = getPropVal(dPr, "begChr");
      const endRaw = getPropVal(dPr, "endChr");
      const sepRaw = getPropVal(dPr, "sepChr") ?? "|";
      const beg = begRaw !== undefined ? begRaw : "(";
      const end = endRaw !== undefined ? endRaw : ")";
      const es = node.children.filter((c) => c.tag === "e");
      const inner = es.map((e) => ommlAstToTex(e)).join(` ${sepRaw === "|" ? "\\middle|" : sepRaw} `);
      const fmtDelim = (d: string): string => {
        if (!d) return ".";
        if (d === "{") return "\\{";
        if (d === "}") return "\\}";
        if (d === "⟨" || d === "〈") return "\\langle ";
        if (d === "⟩" || d === "〉") return "\\rangle ";
        if (d === "‖" || d === "∥") return "\\|";
        if (d === "⌊") return "\\lfloor ";
        if (d === "⌋") return "\\rfloor ";
        if (d === "⌈") return "\\lceil ";
        if (d === "⌉") return "\\rceil ";
        return d;
      };
      const leftFmt = fmtDelim(beg);
      const rightFmt = fmtDelim(end);
      if (leftFmt === "." && rightFmt === ".") return inner;
      return `\\left${leftFmt} ${inner} \\right${rightFmt}`;
    }
    case "m": {
      const rows = node.children
        .filter((c) => c.tag === "mr")
        .map((mr) =>
          mr.children
            .filter((c) => c.tag === "e")
            .map((e) => ommlAstToTex(e))
            .join(" & "),
        );
      return `\\begin{matrix} ${rows.join(" \\\\ ")} \\end{matrix}`;
    }
    case "eqArr": {
      const rows = node.children
        .filter((c) => c.tag === "e")
        .map((e) => ommlAstToTex(e).replace(/&(?!amp;)/g, ""));
      return `\\begin{array}{l} ${rows.join(" \\\\ ")} \\end{array}`;
    }
    case "limLow": {
      const e = findChild(node, "e");
      const lim = findChild(node, "lim");
      const eTex = e ? ommlAstToTex(e).trim() : "";
      const limTex = lim ? ommlAstToTex(lim).trim() : "";
      if (/^\\(?:lim|liminf|limsup|max|min|sup|inf|det|gcd)\b/.test(eTex)) {
        return `${eTex}_{${limTex}} `;
      }
      if (KNOWN_FUNCTIONS.has(eTex)) {
        return `\\${eTex}_{${limTex}} `;
      }
      return `\\underset{${limTex}}{${eTex}}`;
    }
    case "limUpp": {
      const e = findChild(node, "e");
      const lim = findChild(node, "lim");
      return `\\overset{${lim ? ommlAstToTex(lim) : ""}}{${e ? ommlAstToTex(e) : ""}}`;
    }
    case "acc": {
      const accPr = findChild(node, "accPr");
      const chr = getPropVal(accPr, "chr") ?? "^";
      const e = findChild(node, "e");
      const eTex = e ? ommlAstToTex(e) : "";
      const multi = [...eTex.replace(/\\[A-Za-z]+|\s+/g, "")].length > 1;
      if (chr === "→" || chr === "\u20d7") return multi ? `\\overrightarrow{${eTex}}` : `\\vec{${eTex}}`;
      if (chr === "←" || chr === "\u20d6") return `\\overleftarrow{${eTex}}`;
      if (chr === "↔" || chr === "\u20e1") return `\\overleftrightarrow{${eTex}}`;
      if (chr === "^" || chr === "ˆ" || chr === "\u0302") return multi ? `\\widehat{${eTex}}` : `\\hat{${eTex}}`;
      if (chr === "~" || chr === "˜" || chr === "\u0303") return multi ? `\\widetilde{${eTex}}` : `\\tilde{${eTex}}`;
      if (chr === "¯" || chr === "ˉ" || chr === "―" || chr === "\u0304" || chr === "\u0305") return `\\overline{${eTex}}`;
      if (chr === "˙" || chr === "\u0307") return `\\dot{${eTex}}`;
      if (chr === "¨" || chr === "\u0308") return `\\ddot{${eTex}}`;
      if (chr === "⌢" || chr === "⌒" || chr === "\u2322") return `\\overset{\\frown}{${eTex}}`;
      return `\\hat{${eTex}}`;
    }
    case "bar": {
      const barPr = findChild(node, "barPr");
      const pos = getPropVal(barPr, "pos") ?? "top";
      const e = findChild(node, "e");
      const eTex = e ? ommlAstToTex(e) : "";
      return pos === "bot" ? `\\underline{${eTex}}` : `\\overline{${eTex}}`;
    }
    case "groupChr": {
      const gPr = findChild(node, "groupChrPr");
      const chr = getPropVal(gPr, "chr") ?? "⏟";
      const pos = getPropVal(gPr, "pos");
      const e = findChild(node, "e");
      const eTex = e ? ommlAstToTex(e) : "";
      if (chr === "⏞" || chr === "︷" || pos === "top") return `\\overbrace{${eTex}}`;
      return `\\underbrace{${eTex}}`;
    }
    case "borderBox": {
      const bPr = findChild(node, "borderBoxPr");
      const bltr = getPropVal(bPr, "strikeBLTR") === "1" || Boolean(bPr && findChild(bPr, "strikeBLTR") && getPropVal(bPr, "strikeBLTR") !== "0");
      const tlbr = getPropVal(bPr, "strikeTLBR") === "1" || Boolean(bPr && findChild(bPr, "strikeTLBR") && getPropVal(bPr, "strikeTLBR") !== "0");
      const e = findChild(node, "e");
      const eTex = e ? ommlAstToTex(e) : "";
      if (bltr && tlbr) return `\\xcancel{${eTex}}`;
      if (bltr) return `\\cancel{${eTex}}`;
      if (tlbr) return `\\bcancel{${eTex}}`;
      return `\\boxed{${eTex}}`;
    }
    case "func": {
      const fName = findChild(node, "fName");
      const e = findChild(node, "e");
      const fnTex = fName ? ommlAstToTex(fName).trim() : "";
      const eTex = e ? ommlAstToTex(e) : "";
      return `${fnTex} {${eTex}}`;
    }
    case "phant": {
      const e = findChild(node, "e");
      return `\\phantom{${e ? ommlAstToTex(e) : ""}}`;
    }
    default:
      if (node.tag.endsWith("Pr")) return "";
      return childrenTex(node);
  }
}

export function ommlXmlToTex(ommlXml: string): string {
  const ast = parseMiniXml(ommlXml);
  if (!ast) return "";
  return ommlAstToTex(ast).replace(/\s+/g, " ").trim();
}

// ── Trình quét & thay thế công thức trong các phần XML của file .docx ────
export interface DocxMathtypeInspection {
  existingMathtypeCount: number;
  validExistingMtefCount: number;
  ommlCount: number;
  inlineTexCount: number;
  legacyDsmt6Count: number;
}

export interface DocxMathtypeConvertResult {
  docxBytes: Uint8Array;
  existingMathtypeCount: number;
  convertedOmmlCount: number;
  convertedTexCount: number;
  upgradedLegacyOleCount: number;
  totalMathtypeCount: number;
  failedCount: number;
}

function findMatchingCloseTag(xml: string, openStart: number, tagName: string): number {
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let depth = 0;
  let pos = openStart;
  while (pos < xml.length) {
    const nextOpen = xml.indexOf(openToken, pos);
    const nextClose = xml.indexOf(closeToken, pos);
    if (nextClose < 0) return -1;
    if (nextOpen >= 0 && nextOpen < nextClose) {
      const after = xml[nextOpen + openToken.length] ?? "";
      if (after === ">" || after === " " || after === "/" || after === "\t" || after === "\n" || after === "\r") {
        const gt = xml.indexOf(">", nextOpen);
        if (gt < 0) return -1;
        if (xml[gt - 1] !== "/") depth += 1;
        pos = gt + 1;
        continue;
      }
      pos = nextOpen + openToken.length;
      continue;
    }
    depth -= 1;
    pos = nextClose + closeToken.length;
    if (depth <= 0) return pos;
  }
  return -1;
}

// Thay toàn bộ <m:oMathPara>...</m:oMathPara> và <m:oMath>...</m:oMath> trong một phần XML
function replaceOmmlBlocks(
  xml: string,
  emitFormula: (tex: string, display: boolean) => string | null,
): { xml: string; converted: number; failed: number } {
  let converted = 0;
  let failed = 0;

  const processTag = (input: string, tagName: "m:oMathPara" | "m:oMath", display: boolean): string => {
    const token = `<${tagName}`;
    let out = "";
    let cursor = 0;
    while (cursor < input.length) {
      const start = input.indexOf(token, cursor);
      if (start < 0) {
        out += input.slice(cursor);
        break;
      }
      const nextCh = input[start + token.length] ?? "";
      if (nextCh !== ">" && nextCh !== " " && nextCh !== "\t" && nextCh !== "\n" && nextCh !== "\r") {
        out += input.slice(cursor, start + token.length);
        cursor = start + token.length;
        continue;
      }
      const end = findMatchingCloseTag(input, start, tagName);
      if (end < 0) {
        out += input.slice(cursor);
        break;
      }
      out += input.slice(cursor, start);
      const block = input.slice(start, end);
      const tex = ommlXmlToTex(block);
      const replacement = tex ? emitFormula(tex, display) : null;
      if (replacement) {
        out += replacement;
        converted += 1;
      } else {
        out += block;
        failed += 1;
      }
      cursor = end;
    }
    return out;
  };

  // Xử lý <m:oMathPara> trước (chứa <m:oMath> bên trong), sau đó xử lý các <m:oMath> inline còn lại
  const afterPara = processTag(xml, "m:oMathPara", true);
  const afterInline = processTag(afterPara, "m:oMath", false);
  return { xml: afterInline, converted, failed };
}

// Quét và chuyển mã TeX ($...$, $$...$$, \(...\), \[...\]) nằm trong các đoạn <w:p>...</w:p>,
// kể cả khi một công thức $...$ bị Word tách vụn qua nhiều thẻ <w:r> liên tiếp!
const PLAIN_TEXT_RUN_RE = /^<w:r(?:\s[^>]*)?>(?:<w:rPr>([\s\S]*?)<\/w:rPr>)?((?:<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>)+)<\/w:r>$/;

function extractRunPlainText(tXml: string): string {
  let out = "";
  for (const m of tXml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    out += decodeEntities(m[1] ?? "");
  }
  return out;
}

function makePlainTextRunWithRPr(text: string, rPrInner: string): string {
  if (!text) return "";
  const rPr = rPrInner ? `<w:rPr>${rPrInner}</w:rPr>` : "";
  const preserve = /^\s|\s$|\n/.test(text) ? ` xml:space="preserve"` : "";
  return `<w:r>${rPr}<w:t${preserve}>${escapeHtml(text)}</w:t></w:r>`;
}

function normalizeInlineMathDelimiters(text: string): string {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_w, body: string) => `$$${body}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_w, body: string) => `$${body}$`);
}

function replaceTexInParagraphXml(
  pXml: string,
  emitFormula: (tex: string, display: boolean) => string | null,
): { xml: string; converted: number; failed: number } {
  if (!pXml.includes("$") && !pXml.includes("\\(") && !pXml.includes("\\[")) {
    return { xml: pXml, converted: 0, failed: 0 };
  }
  // Tách các phần tử con cấp 1 bên trong <w:p ...>...</w:p>: đặc biệt gom các <w:r> thuần chữ liên tiếp
  const openMatch = pXml.match(/^<w:p(?:\s[^>]*)?>/);
  if (!openMatch || !pXml.endsWith("</w:p>")) return { xml: pXml, converted: 0, failed: 0 };
  const pOpen = openMatch[0];
  const inner = pXml.slice(pOpen.length, -"</w:p>".length);

  // Tách nhanh theo các thẻ <w:r...>...</w:r> không lồng nhau
  const tokens: { isPlainRun: boolean; raw: string; rPr: string; text: string }[] = [];
  let cursor = 0;
  while (cursor < inner.length) {
    const rStart = inner.indexOf("<w:r", cursor);
    if (rStart < 0) {
      tokens.push({ isPlainRun: false, raw: inner.slice(cursor), rPr: "", text: "" });
      break;
    }
    const after = inner[rStart + 4] ?? "";
    if (after !== ">" && after !== " ") {
      tokens.push({ isPlainRun: false, raw: inner.slice(cursor, rStart + 4), rPr: "", text: "" });
      cursor = rStart + 4;
      continue;
    }
    if (rStart > cursor) {
      tokens.push({ isPlainRun: false, raw: inner.slice(cursor, rStart), rPr: "", text: "" });
    }
    const rEnd = findMatchingCloseTag(inner, rStart, "w:r");
    if (rEnd < 0) {
      tokens.push({ isPlainRun: false, raw: inner.slice(rStart), rPr: "", text: "" });
      break;
    }
    const runXml = inner.slice(rStart, rEnd);
    const pm = runXml.match(PLAIN_TEXT_RUN_RE);
    if (pm) {
      // Loại bỏ <w:position> nếu có trên run chữ thường
      tokens.push({
        isPlainRun: true,
        raw: runXml,
        rPr: pm[1] ?? "",
        text: extractRunPlainText(pm[2] ?? ""),
      });
    } else {
      // Các bookmark rỗng xen giữa <w:r> không được cắt đứt chuỗi $...$!
      tokens.push({ isPlainRun: false, raw: runXml, rPr: "", text: "" });
    }
    cursor = rEnd;
  }

  let converted = 0;
  let failed = 0;
  let outInner = "";
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i]!;
    if (!tok.isPlainRun) {
      outInner += tok.raw;
      i += 1;
      continue;
    }
    // Gom dãy plainRuns liên tiếp (cho phép xen các thẻ bookmarkStart/bookmarkEnd/proofErr rỗng)
    let j = i;
    const textParts: string[] = [];
    const passthroughTags: string[] = [];
    const baseRPr = tok.rPr;
    while (j < tokens.length) {
      const cur = tokens[j]!;
      if (cur.isPlainRun) {
        textParts.push(cur.text);
        j += 1;
      } else if (/^(?:<w:(?:bookmarkStart|bookmarkEnd|proofErr)\b[^>]*\/>|\s*)+$/.test(cur.raw)) {
        passthroughTags.push(cur.raw);
        j += 1;
      } else {
        break;
      }
    }
    const mergedText = textParts.join("");
    if (!mergedText.includes("$") && !mergedText.includes("\\(") && !mergedText.includes("\\[")) {
      // Giữ nguyên y hệt XML gốc của các run không chứa công thức!
      for (let k = i; k < j; k += 1) outInner += tokens[k]!.raw;
      i = j;
      continue;
    }

    const normalized = normalizeInlineMathDelimiters(mergedText);
    const segments = parseTexSegments(normalized);
    const hasMathSegment = segments.some((s) => s.kind === "math" && s.value.trim().length > 0);
    if (!hasMathSegment) {
      for (let k = i; k < j; k += 1) outInner += tokens[k]!.raw;
      i = j;
      continue;
    }

    outInner += passthroughTags.join("");
    for (const seg of segments) {
      if (seg.kind === "math" && seg.value.trim()) {
        const objXml = emitFormula(seg.value.trim(), seg.display);
        if (objXml) {
          outInner += objXml;
          converted += 1;
        } else {
          outInner += makePlainTextRunWithRPr(seg.display ? `$$${seg.value}$$` : `$${seg.value}$`, baseRPr);
          failed += 1;
        }
      } else if (seg.value) {
        outInner += makePlainTextRunWithRPr(seg.value, baseRPr);
      }
    }
    i = j;
  }

  return { xml: `${pOpen}${outInner}</w:p>`, converted, failed };
}

function replaceTexInXmlPart(
  xml: string,
  emitFormula: (tex: string, display: boolean) => string | null,
): { xml: string; converted: number; failed: number } {
  let converted = 0;
  let failed = 0;
  let out = "";
  let cursor = 0;
  while (cursor < xml.length) {
    const pStart = xml.indexOf("<w:p", cursor);
    if (pStart < 0) {
      out += xml.slice(cursor);
      break;
    }
    const nextCh = xml[pStart + 4] ?? "";
    if (nextCh !== ">" && nextCh !== " ") {
      out += xml.slice(cursor, pStart + 4);
      cursor = pStart + 4;
      continue;
    }
    const gt = xml.indexOf(">", pStart);
    if (gt > pStart && xml[gt - 1] === "/") {
      out += xml.slice(cursor, gt + 1);
      cursor = gt + 1;
      continue;
    }
    const pEnd = findMatchingCloseTag(xml, pStart, "w:p");
    if (pEnd < 0) {
      out += xml.slice(cursor);
      break;
    }
    out += xml.slice(cursor, pStart);
    const res = replaceTexInParagraphXml(xml.slice(pStart, pEnd), emitFormula);
    out += res.xml;
    converted += res.converted;
    failed += res.failed;
    cursor = pEnd;
  }
  return { xml: out, converted, failed };
}

function ensureNamespaceDeclarations(xml: string): string {
  return xml.replace(/<w:(document|hdr|ftr)\b([^>]*)>/, (whole, rootTag: string, attrs: string) => {
    let extra = "";
    if (!attrs.includes("xmlns:v=")) extra += ` xmlns:v="urn:schemas-microsoft-com:vml"`;
    if (!attrs.includes("xmlns:o=")) extra += ` xmlns:o="urn:schemas-microsoft-com:office:office"`;
    if (!attrs.includes("xmlns:r=")) extra += ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
    return extra ? `<w:${rootTag}${attrs}${extra}>` : whole;
  });
}

function ensureContentTypesForMathtype(ctXml: string): string {
  let out = ctXml;
  if (!/Extension="bin"/i.test(out)) {
    out = out.replace(
      /<Types\b[^>]*>/,
      (m) => `${m}<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/>`,
    );
  }
  if (!/Extension="wmf"/i.test(out)) {
    out = out.replace(
      /<Types\b[^>]*>/,
      (m) => `${m}<Default Extension="wmf" ContentType="image/x-wmf"/>`,
    );
  }
  return out;
}

/**
 * Kiểm tra nhanh số lượng công thức các loại (MathType thật, OMML, TeX $...$) trong một file .docx.
 */
export function inspectDocxFormulas(docxBytes: Uint8Array): DocxMathtypeInspection {
  const files = unzipDocx(docxBytes);
  let existingMathtypeCount = 0;
  let validExistingMtefCount = 0;
  let ommlCount = 0;
  let inlineTexCount = 0;
  let legacyXmlCount = 0;
  let legacyBinaryOleCount = 0;

  for (const [name, data] of files) {
    if (name.startsWith("word/embeddings/") && name.endsWith(".bin")) {
      try {
        const info = extractMtefFromOle(data);
        if (info.mtef[0] === 3) {
          legacyBinaryOleCount += 1;
        } else {
          validateMtefV5(info.mtef);
          validExistingMtefCount += 1;
          if (info.clsidHex === "02ce020000000000c000000000000046" || info.progId !== "Equation.DSMT4") {
            legacyBinaryOleCount += 1;
          }
        }
      } catch {
        // Bỏ qua các OLE không phải MathType (ví dụ Excel nhúng)
      }
    }
    if (/^word\/(?:document|header\d*|footer\d*)\.xml$/.test(name)) {
      const xml = new TextDecoder("utf-8").decode(data);
      const dsmt4Matches = xml.match(/ProgID="Equation\.DSMT4"/g);
      const dsmt6Matches = xml.match(/ProgID="Equation\.DSMT6"/g);
      const eq3Matches = xml.match(/ProgID="Equation\.3"/g);
      existingMathtypeCount += (dsmt4Matches?.length ?? 0) + (dsmt6Matches?.length ?? 0);
      legacyXmlCount += (dsmt6Matches?.length ?? 0) + (eq3Matches?.length ?? 0);

      // Đếm <m:oMath> (mỗi <m:oMathPara> chứa 1 <m:oMath>)
      const oMathMatches = xml.match(/<m:oMath(?:\s|>)/g);
      ommlCount += oMathMatches?.length ?? 0;

      // Đếm nhanh các biểu thức TeX $...$
      const strippedText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
        .map((m) => decodeEntities(m[1] ?? ""))
        .join("");
      const segs = parseTexSegments(normalizeInlineMathDelimiters(strippedText));
      inlineTexCount += segs.filter((s) => s.kind === "math" && s.value.trim().length > 0).length;
    }
  }

  return {
    existingMathtypeCount,
    validExistingMtefCount,
    ommlCount,
    inlineTexCount,
    legacyDsmt6Count: Math.max(legacyXmlCount, legacyBinaryOleCount),
  };
}

export interface ConvertDocxOptions {
  convertOmml?: boolean;
  convertTex?: boolean;
  upgradeLegacyDsmt6?: boolean;
}

/**
 * Chuyển đổi mọi công thức Word Equation (OMML) và/hoặc mã TeX ($...$) trong file .docx
 * bất kỳ thành đối tượng MathType thật (Equation.DSMT4 + MTEF v5 + Vector WMF AppsMFCC).
 */
export function convertDocxToMathtype(
  docxBytes: Uint8Array,
  opts: ConvertDocxOptions = {},
): DocxMathtypeConvertResult {
  const convertOmml = opts.convertOmml ?? true;
  const convertTex = opts.convertTex ?? true;
  const upgradeLegacyDsmt6 = opts.upgradeLegacyDsmt6 ?? true;

  const files = unzipDocx(docxBytes);
  const dec = new TextDecoder("utf-8");
  const enc = new TextEncoder();

  // Tìm chỉ số lớn nhất của oleObjectN.bin, imageN.wmf và _x0000_iN hiện có để không bao giờ đụng tên!
  let maxOleIdx = 0;
  let maxMediaIdx = 0;
  let maxShapeIdx = 2048;
  let objectIdCounter = 1890000000;

  for (const name of files.keys()) {
    const om = name.match(/oleObject(\d+)\.bin$/i);
    if (om?.[1]) maxOleIdx = Math.max(maxOleIdx, Number(om[1]));
    const mm = name.match(/(?:image|eqprev|mtwmf)(\d+)\.\w+$/i);
    if (mm?.[1]) maxMediaIdx = Math.max(maxMediaIdx, Number(mm[1]));
  }

  let existingMathtypeCount = 0;
  let upgradedLegacyOleCount = 0;
  let convertedOmmlCount = 0;
  let convertedTexCount = 0;
  let failedCount = 0;

  // 1. Nếu có embedding OLE cũ mang CLSID 0002CE02 hoặc thiếu CompObj Equation.DSMT4 -> nâng cấp vỏ CFB!
  if (upgradeLegacyDsmt6) {
    for (const [name, data] of files) {
      if (!name.startsWith("word/embeddings/") || !name.endsWith(".bin")) continue;
      try {
        const info = extractMtefFromOle(data);
        if (info.clsidHex === "02ce020000000000c000000000000046" || info.progId !== "Equation.DSMT4") {
          validateMtefV5(info.mtef);
          files.set(name, makeOle(wrapMtefAsEquationNative(info.mtef)));
          upgradedLegacyOleCount += 1;
        }
      } catch {
        // Không phải MTEF v5 thì giữ nguyên tuyệt đối
      }
    }
  }

  const bundleCache = new Map<string, MathtypeFormulaBundle | null>();
  const getBundle = (tex: string, display: boolean): MathtypeFormulaBundle | null => {
    const key = `${display ? "D" : "I"}:${tex}`;
    if (bundleCache.has(key)) return bundleCache.get(key)!;
    const b = texFormulaToMathtypeParts(tex, display);
    bundleCache.set(key, b);
    return b;
  };

  // 2. Xử lý word/document.xml và mọi word/header*.xml, word/footer*.xml
  const xmlPartNames = [...files.keys()].filter((n) => /^word\/(?:document|header\d*|footer\d*)\.xml$/.test(n));

  for (const partName of xmlPartNames) {
    let xml = dec.decode(files.get(partName)!);
    for (const sm of xml.matchAll(/_x0000_i(\d+)/g)) {
      if (sm[1]) maxShapeIdx = Math.max(maxShapeIdx, Number(sm[1]));
    }

    const dsmt4Count = (xml.match(/ProgID="Equation\.DSMT4"/g) ?? []).length;
    existingMathtypeCount += dsmt4Count;

    if (upgradeLegacyDsmt6 && xml.includes(`ProgID="Equation.DSMT6"`)) {
      const legacyMatches = (xml.match(/ProgID="Equation\.DSMT6"/g) ?? []).length;
      existingMathtypeCount += legacyMatches;
      xml = xml.split(`ProgID="Equation.DSMT6"`).join(`ProgID="Equation.DSMT4"`);
    }

    const baseFile = partName.slice("word/".length); // e.g. "document.xml"
    const relsPartName = `word/_rels/${baseFile}.rels`;
    let relsXml = files.has(relsPartName)
      ? dec.decode(files.get(relsPartName)!)
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

    let maxRelIdNum = 10;
    for (const rm of relsXml.matchAll(/Id="rId(\d+)"/g)) {
      if (rm[1]) maxRelIdNum = Math.max(maxRelIdNum, Number(rm[1]));
    }

    const newRelTags: string[] = [];
    const wmfRelByCacheKey = new Map<string, string>();
    let shapetypePresent = xml.includes(`id="_x0000_t75"`);
    let partChanged = false;

    const emitFormulaForPart = (tex: string, display: boolean): string | null => {
      const bundle = getBundle(tex, display);
      if (!bundle) return null;

      maxOleIdx += 1;
      const oleFileName = `oleObject${maxOleIdx}.bin`;
      files.set(`word/embeddings/${oleFileName}`, bundle.ole);
      maxRelIdNum += 1;
      const oleRelId = `rId${maxRelIdNum}`;
      newRelTags.push(
        `<Relationship Id="${oleRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="embeddings/${oleFileName}"/>`,
      );

      const cacheKey = `${display ? "D" : "I"}:${tex}`;
      let imgRelId = wmfRelByCacheKey.get(cacheKey);
      if (!imgRelId) {
        maxMediaIdx += 1;
        const wmfFileName = `mtwmf${maxMediaIdx}.wmf`;
        files.set(`word/media/${wmfFileName}`, bundle.wmf);
        maxRelIdNum += 1;
        imgRelId = `rId${maxRelIdNum}`;
        wmfRelByCacheKey.set(cacheKey, imgRelId);
        newRelTags.push(
          `<Relationship Id="${imgRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${wmfFileName}"/>`,
        );
      }

      maxShapeIdx += 1;
      objectIdCounter += 1;
      const includeShapetype = !shapetypePresent;
      shapetypePresent = true;
      partChanged = true;

      return buildMathtypeObjectRunXml({
        shapeId: `_x0000_i${maxShapeIdx}`,
        objectId: `_${objectIdCounter}`,
        imageRelId: imgRelId,
        oleRelId,
        widthPt: bundle.widthPt,
        heightPt: bundle.heightPt,
        depthPt: bundle.depthPt,
        display,
        includeShapetype,
      });
    };

    // 2a. Nâng cấp triệt để các đối tượng <w:object> công thức cũ (Equation.3 / MTEF v3 do LibreOffice
    //     hoặc Equation Editor 3.0 sinh ra kèm ảnh EMF+ OpenSymbol/Liberation Serif & lệch baseline,
    //     hoặc MTEF v5 thiếu ảnh xem trước Vector WMF AppsMFCC chuẩn Times+Symbol 12pt):
    if (upgradeLegacyDsmt6 && xml.includes("<w:object") && xml.includes("OLEObject")) {
      const relTargetById = new Map<string, string>();
      for (const rm of relsXml.matchAll(/<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"/g)) {
        if (rm[1] && rm[2]) relTargetById.set(rm[1], rm[2]);
      }
      for (const rm of relsXml.matchAll(/<Relationship\b[^>]*\bTarget="([^"]+)"[^>]*\bId="([^"]+)"/g)) {
        if (rm[1] && rm[2]) relTargetById.set(rm[2], rm[1]);
      }
      const resolveWordPartPath = (target: string | undefined): string | null => {
        if (!target) return null;
        const clean = target.replace(/^\/+/, "");
        return clean.startsWith("word/") ? clean : `word/${clean}`;
      };

      const candidateObsoleteRids = new Map<string, string>();
      const objectRunRe = /<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:object\b[\s\S]*?<\/w:object>(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/g;
      xml = xml.replace(objectRunRe, (runXml) => {
        const oleTag = runXml.match(/<o:OLEObject\b[^>]*>/)?.[0];
        if (!oleTag) return runXml;
        const progId = oleTag.match(/\bProgID="([^"]*)"/)?.[1] ?? "";
        if (progId !== "" && !progId.startsWith("Equation.")) return runXml;
        const oleRid = oleTag.match(/\br:id="([^"]+)"/)?.[1];
        const imgRid = runXml.match(/<v:imagedata\b[^>]*\br:id="([^"]+)"/)?.[1];
        const olePath = resolveWordPartPath(oleRid ? relTargetById.get(oleRid) : undefined);
        const imgPath = resolveWordPartPath(imgRid ? relTargetById.get(imgRid) : undefined);
        const oleBytes = olePath ? files.get(olePath) : undefined;
        if (!oleBytes) return runXml;

        try {
          const info = extractMtefFromOle(oleBytes);
          if (info.mtef[0] === 3) {
            const decodedTex = mtefV3ToTex(info.mtef);
            if (!decodedTex) return runXml;
            const rebuiltRun = emitFormulaForPart(decodedTex, false);
            if (!rebuiltRun) return runXml;
            if (oleRid && olePath) candidateObsoleteRids.set(oleRid, olePath);
            if (imgRid && imgPath) candidateObsoleteRids.set(imgRid, imgPath);
            upgradedLegacyOleCount += 1;
            existingMathtypeCount += 1;
            return rebuiltRun;
          }
          if (info.mtef[0] === 5) {
            const imgBytes = imgPath ? files.get(imgPath) : undefined;
            const validAppsMfccWmf = imgBytes ? extractMtefFromWmf(imgBytes) !== null : false;
            if (!validAppsMfccWmf || progId !== "Equation.DSMT4") {
              const nativeWmf = renderMtefToPlaceableWmf(info.mtef);
              if (nativeWmf && olePath) {
                files.set(olePath, makeOle(wrapMtefAsEquationNative(info.mtef)));
                maxMediaIdx += 1;
                const wmfFileName = `mtwmf${maxMediaIdx}.wmf`;
                files.set(`word/media/${wmfFileName}`, nativeWmf.wmf);
                maxRelIdNum += 1;
                const newImgRelId = `rId${maxRelIdNum}`;
                newRelTags.push(
                  `<Relationship Id="${newImgRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${wmfFileName}"/>`,
                );
                if (imgRid && imgPath) candidateObsoleteRids.set(imgRid, imgPath);
                maxShapeIdx += 1;
                objectIdCounter += 1;
                const includeShapetype = !shapetypePresent;
                shapetypePresent = true;
                partChanged = true;
                if (!validAppsMfccWmf) upgradedLegacyOleCount += 1;
                return buildMathtypeObjectRunXml({
                  shapeId: `_x0000_i${maxShapeIdx}`,
                  objectId: `_${objectIdCounter}`,
                  imageRelId: newImgRelId,
                  oleRelId: oleRid!,
                  widthPt: nativeWmf.widthPt,
                  heightPt: nativeWmf.heightPt,
                  depthPt: nativeWmf.depthPt,
                  display: false,
                  includeShapetype,
                });
              }
            }
          }
        } catch {
          // Không phải OLE MathType/Equation hợp lệ -> giữ nguyên run gốc
        }
        return runXml;
      });

      if (candidateObsoleteRids.size > 0) {
        for (const [oldRid, oldPartPath] of candidateObsoleteRids) {
          if (!xml.includes(`"${oldRid}"`)) {
            const escRid = oldRid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            relsXml = relsXml.replace(new RegExp(`<Relationship\\b[^>]*\\bId="${escRid}"[^>]*/>`, "g"), "");
            const stillReferencedElsewhere = [...files.entries()].some(([k, v]) => {
              if (k === partName || !k.endsWith(".rels")) return false;
              const txt = dec.decode(v);
              const shortTarget = oldPartPath.replace(/^word\//, "");
              return txt.includes(shortTarget);
            });
            if (!stillReferencedElsewhere) {
              files.delete(oldPartPath);
            }
          }
        }
      }
    }

    if (convertOmml && (xml.includes("<m:oMath") || xml.includes("<oMath"))) {
      const ommlRes = replaceOmmlBlocks(xml, emitFormulaForPart);
      xml = ommlRes.xml;
      convertedOmmlCount += ommlRes.converted;
      failedCount += ommlRes.failed;
    }

    if (convertTex && (xml.includes("$") || xml.includes("\\(") || xml.includes("\\["))) {
      const texRes = replaceTexInXmlPart(xml, emitFormulaForPart);
      xml = texRes.xml;
      convertedTexCount += texRes.converted;
      failedCount += texRes.failed;
    }

    if (partChanged || upgradedLegacyOleCount > 0) {
      if (!shapetypePresent && xml.includes(`type="#_x0000_t75"`)) {
        xml = xml.replace(/<w:object\b([^>]*)>/, `<w:object$1>${MATHTYPE_SHAPETYPE_75}`);
      }
      xml = ensureNamespaceDeclarations(xml);
      files.set(partName, enc.encode(xml));
      if (newRelTags.length) {
        relsXml = relsXml.replace("</Relationships>", `${newRelTags.join("")}</Relationships>`);
        files.set(relsPartName, enc.encode(relsXml));
      }
    }
  }

  if (files.has("[Content_Types].xml")) {
    const ct = dec.decode(files.get("[Content_Types].xml")!);
    files.set("[Content_Types].xml", enc.encode(ensureContentTypesForMathtype(ct)));
  }

  return {
    docxBytes: zipDocx(files),
    existingMathtypeCount,
    convertedOmmlCount,
    convertedTexCount,
    upgradedLegacyOleCount,
    totalMathtypeCount: existingMathtypeCount + convertedOmmlCount + convertedTexCount,
    failedCount,
  };
}

/**
 * Dựng trực tiếp một file Word (.docx) chuẩn công thức MathType (Equation.DSMT4)
 * từ nội dung nguồn LaTeX / văn bản Toán tự do (hỗ trợ cả đoạn văn có $...$, $$...$$,
 * \(...\), \[...\] hoặc tài liệu .tex có \begin{document}...\end{document}).
 */
export function convertTexDocumentToMathtypeDocx(opts: {
  texSource: string;
  title?: string;
}): { docxBytes: Uint8Array; mathtypeCount: number; texFallbackCount: number } {
  let bodyTex = opts.texSource;
  const docBegin = bodyTex.indexOf("\\begin{document}");
  const docEnd = bodyTex.lastIndexOf("\\end{document}");
  if (docBegin >= 0) {
    bodyTex = bodyTex.slice(docBegin + "\\begin{document}".length, docEnd > docBegin ? docEnd : undefined);
  }
  bodyTex = normalizeInlineMathDelimiters(bodyTex)
    .replace(/\\maketitle\b/g, "")
    .replace(/\\section\*?\s*\{([^{}]*)\}/g, "\n\n**$1**\n\n")
    .replace(/\\subsection\*?\s*\{([^{}]*)\}/g, "\n\n**$1**\n\n")
    .replace(/\\textbf\s*\{([^{}]*)\}/g, "**$1**")
    .replace(/\\textit\s*\{([^{}]*)\}/g, "*$1*")
    .trim();

  // Chia thành các đoạn văn theo dòng trống để giữ trình bày thoáng, sạch sẽ
  const paragraphs = bodyTex
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const builder = new ExamWordBuilder(new Map(), "mathtype");
  const sections: WordSection[] = [
    {
      title: opts.title?.trim() || "Tài liệu Toán (MathType)",
      rows: paragraphs.map((p) => ({
        questionType: "short_answer",
        promptTex: p,
        shownOptions: [],
        answerText: "",
        explanationTex: "",
      })),
    },
  ];

  // Nếu chỉ là văn bản tự do (không phải đề thi đánh số Câu 1, Câu 2),
  // dựng trực tiếp qua convertDocxToMathtype trên khung tài liệu chuẩn sạch!
  void sections;
  void builder;

  const pXmlList = paragraphs.map((p) => {
    const lines = p.split(/\r?\n/).map((l) => escapeHtml(l));
    const runs = lines
      .map((line, idx) => (idx > 0 ? `<w:r><w:br/></w:r><w:r><w:t xml:space="preserve">${line}</w:t></w:r>` : `<w:r><w:t xml:space="preserve">${line}</w:t></w:r>`))
      .join("");
    return `<w:p><w:pPr><w:spacing w:before="40" w:after="100"/></w:pPr>${runs}</w:p>`;
  });

  const titleXml = opts.title?.trim()
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="160"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>${escapeHtml(opts.title.trim())}</w:t></w:r></w:p>`
    : "";
  const sectPr = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr>`;
  const rawDocXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><w:body>${titleXml}${pXmlList.join("")}${sectPr}</w:body></w:document>`;
  const rawRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const enc = new TextEncoder();
  const baseZip = zipDocx(
    new Map<string, Uint8Array>([
      ["[Content_Types].xml", enc.encode(CONTENT_TYPES_XML)],
      ["_rels/.rels", enc.encode(ROOT_RELS_XML)],
      ["word/document.xml", enc.encode(rawDocXml)],
      ["word/_rels/document.xml.rels", enc.encode(rawRelsXml)],
      ["word/styles.xml", enc.encode(STYLES_XML)],
    ]),
  );

  const converted = convertDocxToMathtype(baseZip, { convertOmml: false, convertTex: true });
  return {
    docxBytes: converted.docxBytes,
    mathtypeCount: converted.convertedTexCount,
    texFallbackCount: converted.failedCount,
  };
}
