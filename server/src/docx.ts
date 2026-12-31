// Dựng file Word (.docx) của một đề thi từ cùng dữ kiện ngân hàng như bản
// .tex/.pdf, phía máy chủ, bằng code thuần (không AI, không gọi API):
//
//   TeX ──MathJax──▶ MathML ──┬─▶ MTEF 5.0 ──▶ OLE2 4 luồng "Equation.DSMT4"
//                             │   + Ảnh xem trước Vector WMF (nhúng AppsMFCC)
//                             └─▶ OMML (công thức gốc của Word)
//
// Đối tượng MathType được nhúng ĐÚNG TỪNG BYTE như MathType 6.9d/7.0 ghi
// vào file .docx (đã đối chiếu 160/160 công thức trong de-mau.docx):
//   - <w:object> trần (không bọc mc:AlternateContent)
//   - <v:shape ... o:ole=""> chứa <v:imagedata> trỏ tới ảnh Vector WMF
//     (2304 dpi, nhúng MFCOMMENT đường cơ sở + AppsMFCC chứa luồng MTEF v5)
//   - <o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ObjectID="_...">
//     trỏ tới file OLE2 Compound File Binary 4 luồng (\x01Ole, \x01CompObj,
//     \x03ObjInfo, Equation Native) mang CLSID {0002CE03-0000-0000-C000-000000000046}.
// Nhờ ảnh xem trước là Vector WMF thuần code (server/src/wmf.ts), file Word
// xuất tức thì (< 0.2s/đề), hiển thị sắc nét tuyệt đối trong cả Microsoft Word
// trên Windows/macOS lẫn LibreOffice Writer/PDF trên Debian 13, và nhấp đúp mở
// thẳng cửa sổ MathType chỉnh sửa mọi công thức (phân số, căn, tích phân, tổng,
// giới hạn, hệ phương trình, ma trận, định thức, vector, cung, ngoặc ngang…).

import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { SerializedMmlVisitor } from "mathjax-full/js/core/MmlTree/SerializedMmlVisitor.js";
import { HTMLMathItem } from "mathjax-full/js/handlers/html/HTMLMathItem.js";
import { leafText, parseMathMl, type MmlNode } from "./mathml";
import { mathmlToMathtype, UnsupportedMml } from "./mtef";
import { renderMtefToPlaceableWmf, svgToPlaceableWmf } from "./wmf";
import { chooseOptionColumns, escapeHtml, parseTexSegments, PrintRenderer } from "./texprint";
import { tikzToSvg } from "./tikz";

// Chuẩn hoá các macro TeX phổ biến trong đề Toán Việt Nam (gói ex_test / SGK)
// sang LaTeX chuẩn trước khi đưa vào MathJax để không công thức nào bị rớt:
export function normalizeVietnameseTexMacros(tex: string): string {
  let out = tex;
  // \heva{ a \\ b } -> hệ phương trình dấu ngoặc nhọn trái
  out = out.replace(/\\heva\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g, "\\left\\{\\begin{aligned}$1\\end{aligned}\\right.");
  // \hoac{ a \\ b } -> hệ tuyển dấu ngoặc vuông trái
  out = out.replace(/\\hoac\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g, "\\left[\\begin{aligned}$1\\end{aligned}\\right.");
  // \wideparen{AB} / \overarc{AB} -> cung tròn trên \overset{\frown}{AB}
  out = out.replace(/\\(?:wideparen|overarc|arc)\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g, "\\overset{\\frown}{$1}");
  return out;
}

// ── TeX → MathML bằng MathJax ───────────────────────────────────────────
const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const texJax = new TeX({ packages: AllPackages });
const mathDocument = mathjax.document("", {
  InputJax: texJax,
  OutputJax: new SVG({ fontCache: "local" }),
});
const mmlVisitor = new SerializedMmlVisitor();

export function texToMathMl(tex: string, display: boolean): MmlNode | null {
  try {
    const normalized = normalizeVietnameseTexMacros(tex);
    const item = new HTMLMathItem(normalized, texJax, display);
    item.compile(mathDocument);
    const mml = mmlVisitor.visitTree(item.root);
    return parseMathMl(mml);
  } catch {
    return null;
  }
}

// ── TeX → SVG (fontCache: "local" cho tương thích cũ & fontCache: "none" cho WMF vector) ─
const svgTexJax = new TeX({ packages: AllPackages });
const svgDocument = mathjax.document("", {
  InputJax: svgTexJax,
  OutputJax: new SVG({ fontCache: "local" }),
});

const pathSvgTexJax = new TeX({ packages: AllPackages });
const pathSvgDocument = mathjax.document("", {
  InputJax: pathSvgTexJax,
  OutputJax: new SVG({ fontCache: "none" }),
});

const PREVIEW_EX_PX = 8.4;
const PREVIEW_PT_PER_EX = PREVIEW_EX_PX * 0.72; // ≈ 6.048 pt/ex ở cỡ thân bài 12pt

export interface FormulaSvg {
  svg: string;
  widthPt: number;
  heightPt: number;
  depthPt: number;
}

function convertWithSvgDoc(doc: ReturnType<typeof mathjax.document>, tex: string, display: boolean): FormulaSvg | null {
  try {
    const normalized = normalizeVietnameseTexMacros(tex);
    const node = doc.convert(normalized, { display });
    const outer = adaptor.outerHTML(node);
    const svgMatch = outer.match(/<svg[\s\S]*<\/svg>/);
    if (!svgMatch) return null;
    const rawSvg = svgMatch[0];
    const widthEx = Number(rawSvg.match(/width="([\d.]+)ex"/)?.[1] ?? Number.NaN);
    const heightEx = Number(rawSvg.match(/height="([\d.]+)ex"/)?.[1] ?? Number.NaN);
    if (!Number.isFinite(widthEx) || !Number.isFinite(heightEx) || widthEx <= 0 || heightEx <= 0) return null;
    const valign = rawSvg.match(/vertical-align:\s*(-?[\d.]+)ex/);
    const depthEx = valign?.[1] ? Math.max(0, -Number(valign[1])) : 0;
    const widthPx = Math.max(4, Math.round(widthEx * PREVIEW_EX_PX));
    const heightPx = Math.max(4, Math.round(heightEx * PREVIEW_EX_PX));
    const svg = rawSvg.replace(/<svg([^>]*)>/, (_whole, attrs: string) => {
      const cleaned = attrs
        .replace(/\s*width="[\d.]+ex"/, "")
        .replace(/\s*height="[\d.]+ex"/, "")
        .replace(/\s*style="[^"]*"/, "")
        .replace(/\s*xmlns="[^"]*"/g, "");
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}"${cleaned}>`;
    });
    return {
      svg,
      widthPt: Math.max(2, widthEx * PREVIEW_PT_PER_EX),
      heightPt: Math.max(4, heightEx * PREVIEW_PT_PER_EX),
      depthPt: depthEx * PREVIEW_PT_PER_EX,
    };
  } catch {
    return null;
  }
}

export function texToFormulaSvg(tex: string, display: boolean): FormulaSvg | null {
  return convertWithSvgDoc(svgDocument, tex, display);
}

export function texToFormulaPathSvg(tex: string, display: boolean): FormulaSvg | null {
  return convertWithSvgDoc(pathSvgDocument, tex, display);
}

export interface MathtypeFormulaBundle {
  mtef: Uint8Array;
  ole: Uint8Array;
  wmf: Uint8Array;
  omml: string;
  widthPt: number;
  heightPt: number;
  depthPt: number;
}

/**
 * Chuyển trực tiếp một biểu thức TeX sang trọn bộ đối tượng MathType (Equation.DSMT4):
 * luồng MTEF v5, gói MS-CFB OLE2 4 luồng, ảnh xem trước Vector WMF (nhúng AppsMFCC), và OMML.
 */
export function texFormulaToMathtypeParts(tex: string, display: boolean): MathtypeFormulaBundle | null {
  const root = texToMathMl(tex, display);
  if (!root) return null;
  try {
    const { mtef, ole } = mathmlToMathtype(root, { inline: !display });
    const nativePreview = renderMtefToPlaceableWmf(mtef);
    let wmf: Uint8Array | null = nativePreview?.wmf ?? null;
    let widthPt = nativePreview?.widthPt ?? 0;
    let heightPt = nativePreview?.heightPt ?? 0;
    let depthPt = nativePreview?.depthPt ?? 0;
    if (!wmf) {
      const pathPreview = texToFormulaPathSvg(tex, display);
      if (!pathPreview) return null;
      wmf = svgToPlaceableWmf({
        svg: pathPreview.svg,
        widthPt: pathPreview.widthPt,
        heightPt: pathPreview.heightPt,
        depthPt: pathPreview.depthPt,
        mtef,
      });
      widthPt = pathPreview.widthPt;
      heightPt = pathPreview.heightPt;
      depthPt = pathPreview.depthPt;
    }
    if (!wmf) return null;
    let omml = "";
    try {
      omml = ommlNode(root);
    } catch {
      omml = "";
    }
    return {
      mtef,
      ole,
      wmf,
      omml,
      widthPt,
      heightPt,
      depthPt,
    };
  } catch {
    return null;
  }
}

// ── MathML → OMML (mở rộng đầy đủ cho ma trận, hệ phương trình, script, fraktur…) ─
const NARY_CHARS = new Set(["∑", "∏", "∫", "∬", "∭", "∮", "∯", "∰", "∐", "⋀", "⋁", "⋂", "⋃", "⨁", "⨂"]);
const DOUBLE_STRUCK: Record<string, string> = {
  C: "\u2102", H: "\u210D", N: "\u2115", P: "\u2119", Q: "\u211A", R: "\u211D", Z: "\u2124",
};
const SCRIPT_UNICODE: Record<string, string> = {
  B: "\u212C", E: "\u2130", F: "\u2131", H: "\u210B", I: "\u2110", L: "\u2112", M: "\u2133", R: "\u211B",
  e: "\u212F", g: "\u210A", o: "\u2134",
};
const FRAKTUR_UNICODE: Record<string, string> = {
  C: "\u212D", H: "\u210C", I: "\u2111", R: "\u211C", Z: "\u2128",
};

function mapVariantString(text: string, variant: string): string {
  return [...text]
    .map((ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      if (variant === "double-struck") {
        if (DOUBLE_STRUCK[ch]) return DOUBLE_STRUCK[ch]!;
        if (cp >= 0x41 && cp <= 0x5a) return String.fromCodePoint(0x1d538 + (cp - 0x41));
        if (cp >= 0x61 && cp <= 0x7a) return String.fromCodePoint(0x1d552 + (cp - 0x61));
        if (cp >= 0x30 && cp <= 0x39) return String.fromCodePoint(0x1d7d8 + (cp - 0x30));
      }
      if (variant === "script" || variant === "bold-script") {
        if (SCRIPT_UNICODE[ch] && variant === "script") return SCRIPT_UNICODE[ch]!;
        const baseU = variant === "bold-script" ? 0x1d4d0 : 0x1d49c;
        const baseL = variant === "bold-script" ? 0x1d4ea : 0x1d4b6;
        if (cp >= 0x41 && cp <= 0x5a) return String.fromCodePoint(baseU + (cp - 0x41));
        if (cp >= 0x61 && cp <= 0x7a) return String.fromCodePoint(baseL + (cp - 0x61));
      }
      if (variant === "fraktur" || variant === "bold-fraktur") {
        if (FRAKTUR_UNICODE[ch] && variant === "fraktur") return FRAKTUR_UNICODE[ch]!;
        const baseU = variant === "bold-fraktur" ? 0x1d56c : 0x1d504;
        const baseL = variant === "bold-fraktur" ? 0x1d586 : 0x1d51e;
        if (cp >= 0x41 && cp <= 0x5a) return String.fromCodePoint(baseU + (cp - 0x41));
        if (cp >= 0x61 && cp <= 0x7a) return String.fromCodePoint(baseL + (cp - 0x61));
      }
      return ch;
    })
    .join("");
}

const ACCENT_CHARS = new Set(["→", "←", "↔", "¯", "^", "~", "¨", "˙", "`", "´", "⃗", "⏞", "⏟", "ˆ", "˜", "ˉ", "―", "⌢", "⌣"]);

function xmlText(value: string): string {
  return escapeHtml(value);
}

function ommlRun(text: string, style?: "i" | "p" | "b" | "bi"): string {
  if (!text) return "";
  const rPr = style ? `<m:rPr><m:sty m:val="${style}"/></m:rPr>` : "";
  const preserve = /^\s|\s$/.test(text) ? ` xml:space="preserve"` : "";
  return `<m:r>${rPr}<m:t${preserve}>${xmlText(text)}</m:t></m:r>`;
}

function ommlChildren(node: MmlNode): string {
  return node.children.map((child) => ommlNode(child)).join("");
}

function ommlChild(node: MmlNode, index: number): string {
  const child = node.children[index];
  if (!child) throw new UnsupportedMml(`${node.tag} thiếu nút con ${index}`);
  return ommlNode(child);
}

function ommlDelimiterRow(node: MmlNode): string | null {
  if (node.children.length < 2) return null;
  const first = node.children[0];
  const last = node.children[node.children.length - 1];
  if (!first || !last || first.tag !== "mo" || last.tag !== "mo") return null;
  if (first.attrs["data-mjx-texclass"] !== "OPEN" || last.attrs["data-mjx-texclass"] !== "CLOSE") return null;
  const beg = leafText(first).trim();
  const end = leafText(last).trim();
  if (!beg && !end) return null;
  const inner = node.children.slice(1, -1).map((child) => ommlNode(child)).join("");
  return `<m:d><m:dPr><m:begChr m:val="${xmlText(beg === "." ? "" : beg)}"/><m:endChr m:val="${xmlText(end === "." ? "" : end)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
}

export function ommlNode(node: MmlNode): string {
  switch (node.tag) {
    case "math":
    case "mstyle":
    case "mpadded":
    case "merror":
      return ommlChildren(node);
    case "semantics":
      return node.children[0] ? ommlNode(node.children[0]) : "";
    case "annotation":
    case "annotation-xml":
    case "mphantom":
    case "none":
      return "";
    case "mrow":
      return ommlDelimiterRow(node) ?? ommlChildren(node);
    case "mi": {
      const text = leafText(node);
      const variant = node.attrs.mathvariant ?? "";
      if (variant === "bold") return ommlRun(text, "b");
      if (variant === "bold-italic") return ommlRun(text, "bi");
      if (variant === "normal" || variant === "monospace" || variant === "sans-serif") return ommlRun(text, "p");
      if (variant === "double-struck" || variant === "script" || variant === "bold-script" || variant === "fraktur" || variant === "bold-fraktur") {
        return ommlRun(mapVariantString(text.trim(), variant), "p");
      }
      return ommlRun(text, [...text].length > 1 ? "p" : "i");
    }
    case "mn":
      return ommlRun(leafText(node), "p");
    case "mo": {
      const text = leafText(node);
      if ([...text].every((ch) => ["\u200B", "\u2061", "\u2062", "\u2063", "\u2064"].includes(ch))) return "";
      return ommlRun(text);
    }
    case "mtext":
    case "ms":
      return ommlRun(leafText(node), "p");
    case "mspace":
      return node.attrs.width && !node.attrs.width.startsWith("-") ? ommlRun(" ") : "";
    case "mfrac": {
      const lt = (node.attrs.linethickness ?? "").trim();
      const noBar = lt === "0" || lt === "0pt" || lt === "0px" || lt === "0em";
      const fPr = noBar ? `<m:fPr><m:type m:val="noBar"/></m:fPr>` : "";
      return `<m:f>${fPr}<m:num>${ommlChild(node, 0)}</m:num><m:den>${ommlChild(node, 1)}</m:den></m:f>`;
    }
    case "msqrt":
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg></m:deg><m:e>${ommlChildren(node)}</m:e></m:rad>`;
    case "mroot":
      return `<m:rad><m:radPr><m:degHide m:val="0"/></m:radPr><m:deg>${ommlChild(node, 1)}</m:deg><m:e>${ommlChild(node, 0)}</m:e></m:rad>`;
    case "msub":
      return `<m:sSub><m:e>${ommlChild(node, 0)}</m:e><m:sub>${ommlChild(node, 1)}</m:sub></m:sSub>`;
    case "msup":
      return `<m:sSup><m:e>${ommlChild(node, 0)}</m:e><m:sup>${ommlChild(node, 1)}</m:sup></m:sSup>`;
    case "msubsup":
      return `<m:sSubSup><m:e>${ommlChild(node, 0)}</m:e><m:sub>${ommlChild(node, 1)}</m:sub><m:sup>${ommlChild(node, 2)}</m:sup></m:sSubSup>`;
    case "munder": {
      const base = node.children[0];
      if (base && base.tag === "mo" && NARY_CHARS.has(leafText(base).trim())) {
        return `<m:nary><m:naryPr><m:chr m:val="${xmlText(leafText(base).trim())}"/><m:limLoc m:val="undOvr"/><m:grow m:val="1"/></m:naryPr><m:sub>${ommlChild(node, 1)}</m:sub><m:sup></m:sup><m:e></m:e></m:nary>`;
      }
      return `<m:limLow><m:e>${ommlChild(node, 0)}</m:e><m:lim>${ommlChild(node, 1)}</m:lim></m:limLow>`;
    }
    case "mover": {
      const over = node.children[1];
      const overText = over && over.tag === "mo" ? leafText(over).trim() : "";
      if (over && over.tag === "mo" && ACCENT_CHARS.has(overText)) {
        return `<m:acc><m:accPr><m:chr m:val="${xmlText(overText)}"/></m:accPr><m:e>${ommlChild(node, 0)}</m:e></m:acc>`;
      }
      const base = node.children[0];
      if (base && base.tag === "mo" && NARY_CHARS.has(leafText(base).trim())) {
        return `<m:nary><m:naryPr><m:chr m:val="${xmlText(leafText(base).trim())}"/><m:limLoc m:val="undOvr"/><m:grow m:val="1"/></m:naryPr><m:sub></m:sub><m:sup>${ommlChild(node, 1)}</m:sup><m:e></m:e></m:nary>`;
      }
      return `<m:limUpp><m:e>${ommlChild(node, 0)}</m:e><m:lim>${ommlChild(node, 1)}</m:lim></m:limUpp>`;
    }
    case "munderover": {
      const base = node.children[0];
      if (base && base.tag === "mo" && NARY_CHARS.has(leafText(base).trim())) {
        return `<m:nary><m:naryPr><m:chr m:val="${xmlText(leafText(base).trim())}"/><m:limLoc m:val="undOvr"/><m:grow m:val="1"/></m:naryPr><m:sub>${ommlChild(node, 1)}</m:sub><m:sup>${ommlChild(node, 2)}</m:sup><m:e></m:e></m:nary>`;
      }
      return `<m:limLow><m:e><m:limUpp><m:e>${ommlChild(node, 0)}</m:e><m:lim>${ommlChild(node, 2)}</m:lim></m:limUpp></m:e><m:lim>${ommlChild(node, 1)}</m:lim></m:limLow>`;
    }
    case "mmultiscripts": {
      const baseXml = ommlChild(node, 0);
      let inPre = false;
      const preSub: string[] = [];
      const preSup: string[] = [];
      const postSub: string[] = [];
      const postSup: string[] = [];
      let idx = 1;
      while (idx < node.children.length) {
        const c = node.children[idx]!;
        if (c.tag === "mprescripts") {
          inPre = true;
          idx += 1;
          continue;
        }
        const nC = node.children[idx + 1];
        const subXml = c.tag === "none" ? "" : ommlNode(c);
        const supXml = !nC || nC.tag === "mprescripts" || nC.tag === "none" ? "" : ommlNode(nC);
        if (inPre) {
          if (subXml) preSub.push(subXml);
          if (supXml) preSup.push(supXml);
        } else {
          if (subXml) postSub.push(subXml);
          if (supXml) postSup.push(supXml);
        }
        idx += nC && nC.tag !== "mprescripts" ? 2 : 1;
      }
      let cur = baseXml;
      if (preSub.length || preSup.length) {
        cur = `<m:sPre><m:sub>${preSub.join("")}</m:sub><m:sup>${preSup.join("")}</m:sup><m:e>${cur}</m:e></m:sPre>`;
      }
      if (postSub.length && postSup.length) {
        cur = `<m:sSubSup><m:e>${cur}</m:e><m:sub>${postSub.join("")}</m:sub><m:sup>${postSup.join("")}</m:sup></m:sSubSup>`;
      } else if (postSub.length) {
        cur = `<m:sSub><m:e>${cur}</m:e><m:sub>${postSub.join("")}</m:sub></m:sSub>`;
      } else if (postSup.length) {
        cur = `<m:sSup><m:e>${cur}</m:e><m:sup>${postSup.join("")}</m:sup></m:sSup>`;
      }
      return cur;
    }
    case "mfenced": {
      const open = node.attrs.open ?? "(";
      const close = node.attrs.close ?? ")";
      const inner = node.children.map((child) => ommlNode(child)).join("");
      return `<m:d><m:dPr><m:begChr m:val="${xmlText(open)}"/><m:endChr m:val="${xmlText(close)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
    }
    case "mtable": {
      const rows = node.children.filter((c) => c.tag === "mtr" || c.tag === "mlabeledtr");
      if (!rows.length) return "";
      const maxCols = Math.max(1, ...rows.map((r) => r.children.filter((c) => c.tag === "mtd").length));
      const mrs = rows
        .map((r) => {
          const cells = r.children.filter((c) => c.tag === "mtd");
          const padded: string[] = [];
          for (let c = 0; c < maxCols; c += 1) {
            padded.push(`<m:e>${cells[c] ? ommlChildren(cells[c]!) : ""}</m:e>`);
          }
          return `<m:mr>${padded.join("")}</m:mr>`;
        })
        .join("");
      return `<m:m>${mrs}</m:m>`;
    }
    case "mtr":
    case "mlabeledtr":
    case "mtd":
      return ommlChildren(node);
    case "menclose":
      return `<m:borderBox><m:e>${ommlChildren(node)}</m:e></m:borderBox>`;
    default:
      if (node.children.length) return ommlChildren(node);
      return ommlRun(leafText(node), "p");
  }
}

// ── Bộ dựng thân tài liệu Word ──────────────────────────────────────────
export interface WordRow {
  questionType: string;
  promptTex: string;
  shownOptions: string[];
  answerText: string;
  explanationTex: string;
}

export interface WordSection {
  title: string;
  rows: WordRow[];
}

export interface WordImageRef {
  token: string;
  url: string;
  alt: string;
  paragraphXml: string;
}

export interface WordTikzRef {
  token: string;
  code: string;
  svg: string;
  paragraphXml: string;
}

export interface WordPendingTikz {
  token: string;
  code: string;
}

export interface ProvidedTikzImage {
  dataBase64: string;
  widthPx: number;
  heightPx: number;
  dpi?: number;
}

export interface WordQrVideoHeaderMeta {
  code: string;
  shortUrl: string;
  unlockLabel: string;
  qrPngBase64: string;
  widthPx?: number;
  heightPx?: number;
}

export interface WordFormulaPreview {
  token: string;
  svg: string;
  occurrences: { xml: string; omml: string }[];
}

export interface WordBuildParts {
  documentXml: string;
  contentTypesXml: string;
  rootRelsXml: string;
  stylesXml: string;
  embeddings: { name: string; dataBase64: string }[];
  formulaPreviews: WordFormulaPreview[];
  images: WordImageRef[];
  tikzImages: WordTikzRef[];
  pendingTikz: WordPendingTikz[];
  mediaParts: { name: string; dataBase64: string }[];
  tikzProvidedCount: number;
  mathtypeCount: number;
  ommlCount: number;
  texCount: number;
  texFallbackCount: number;
  relsXmlFor: (imageTargets: Map<string, string>) => string;
}

export function tikzTokenFor(code: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < code.length; index += 1) {
    hash ^= BigInt(code.charCodeAt(index));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return `tikz${hash.toString(16).padStart(16, "0")}`;
}

export function tikzPlaceholderParagraph(): string {
  const border = `<w:pBdr><w:top w:val="single" w:sz="6" w:space="6" w:color="999999"/><w:left w:val="single" w:sz="6" w:space="6" w:color="999999"/><w:bottom w:val="single" w:sz="6" w:space="6" w:color="999999"/><w:right w:val="single" w:sz="6" w:space="6" w:color="999999"/></w:pBdr>`;
  return `<w:p><w:pPr>${border}<w:spacing w:before="120" w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="666666"/></w:rPr><w:t>[Chưa có hình]</w:t></w:r></w:p>`;
}

export function emuFitSize(widthPx: number, heightPx: number, dpi?: number): { cx: number; cy: number } {
  const maxCx = 4572000; // 12.7 cm
  const maxCy = 3240000; // 9.0 cm
  if (widthPx > 0 && heightPx > 0) {
    const effDpi = dpi && dpi > 0 ? dpi : 96;
    const emuPerPx = 914400 / effDpi;
    const nativeCx = widthPx * emuPerPx;
    const nativeCy = heightPx * emuPerPx;
    const scale = Math.min(1, maxCx / nativeCx, maxCy / nativeCy);
    return {
      cx: Math.max(9525, Math.round(nativeCx * scale)),
      cy: Math.max(9525, Math.round(heightPx * emuPerPx * scale)),
    };
  }
  return { cx: 4381200, cy: Math.round(4381200 * 0.66) };
}

export function wordImageMissingNote(alt: string): string {
  const label = alt.trim() ? `“${escapeHtml(alt.trim())}”` : "trong đề";
  return `<w:p><w:pPr><w:spacing w:before="120" w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="666666"/></w:rPr><w:t>[Hình ảnh ${label} chưa tải được khi xuất Word — hãy kiểm tra lại hình trong ngân hàng rồi xuất lại.]</w:t></w:r></w:p>`;
}

export function sanitizeOptionPunctuation(raw: string): string {
  let out = raw.trimEnd();
  out = out.replace(/(?<!\.)\.{2}$/, ".");
  out = out.replace(/(?<!\.)\.{2}(\s*(?:\$|\\\))\s*\.?)$/, ".$1");
  out = out.replace(/(?<![.\\])\.\s*(\$|\\\))\s*\.$/, "$1.");
  return out;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const CONTENT_WIDTH_TWIPS = 11906 - 850 - 850; // A4 trừ lề trái/phải 1.5cm

interface TextRunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  mono?: boolean;
  sizeHalfPt?: number;
  color?: string;
}

function textRun(text: string, opts: TextRunStyle = {}): string {
  if (!text) return "";
  const props: string[] = [];
  if (opts.mono) props.push(`<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>`);
  if (opts.bold) props.push("<w:b/>");
  if (opts.italic) props.push("<w:i/>");
  if (opts.underline) props.push(`<w:u w:val="single"/>`);
  if (opts.sizeHalfPt) props.push(`<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`);
  if (opts.color) props.push(`<w:color w:val="${opts.color}"/>`);
  const rPr = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
  const preserve = /^\s|\s$|\n/.test(text) ? ` xml:space="preserve"` : "";
  return `<w:r>${rPr}<w:t${preserve}>${xmlText(text)}</w:t></w:r>`;
}

function normalizeLatexTextPunctuation(raw: string): string {
  return raw
    .replace(/\\lq\\lq/g, "“")
    .replace(/\\rq\\rq/g, "”")
    .replace(/``/g, "“")
    .replace(/''/g, "”")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/\\%/g, "%")
    .replace(/\\&/g, "&")
    .replace(/\\_/g, "_")
    .replace(/\\#/g, "#")
    .replace(/[\u00a0~]/g, " ");
}

function readBalancedBraces(src: string, openBracePos: number): { content: string; end: number } | null {
  if (src[openBracePos] !== "{") return null;
  let depth = 0;
  for (let i = openBracePos; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content: src.slice(openBracePos + 1, i), end: i + 1 };
      }
    }
  }
  return null;
}

function markdownInlineRuns(value: string, baseStyle: TextRunStyle): string {
  const cleaned = normalizeLatexTextPunctuation(value);
  const pattern = /(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(`[^`\n]+`)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let out = "";
  let last = 0;
  for (const match of cleaned.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) out += textRun(cleaned.slice(last, index), baseStyle);
    const token = match[0];
    if (match[1]) out += textRun(token.slice(2, -2), { ...baseStyle, bold: true });
    else if (match[2]) out += textRun(token.slice(1, -1), { ...baseStyle, italic: true });
    else if (match[3]) out += textRun(token.slice(1, -1), { ...baseStyle, mono: true });
    else if (match[4]) out += textRun(token.slice(1, token.indexOf("](")), baseStyle);
    last = index + token.length;
  }
  if (last < cleaned.length) out += textRun(cleaned.slice(last), baseStyle);
  return out;
}

export function inlineTextRuns(value: string, baseStyle: TextRunStyle = {}): string {
  if (!value) return "";
  const cmdRe = /\\(textbf|textit|emph|underline|texttt)\b/g;
  let out = "";
  let cursor = 0;
  while (cursor < value.length) {
    cmdRe.lastIndex = cursor;
    const m = cmdRe.exec(value);
    if (!m || m.index === undefined) break;
    const cmdStart = m.index;
    const cmdName = m[1] ?? "";
    let bracePos = cmdStart + m[0].length;
    while (bracePos < value.length && /\s/.test(value[bracePos] ?? "")) bracePos += 1;
    const grp = readBalancedBraces(value, bracePos);
    if (!grp) {
      out += markdownInlineRuns(value.slice(cursor, cmdStart + m[0].length), baseStyle);
      cursor = cmdStart + m[0].length;
      continue;
    }
    if (cmdStart > cursor) {
      out += markdownInlineRuns(value.slice(cursor, cmdStart), baseStyle);
    }
    const nextStyle: TextRunStyle = { ...baseStyle };
    if (cmdName === "textbf") nextStyle.bold = true;
    else if (cmdName === "textit" || cmdName === "emph") nextStyle.italic = true;
    else if (cmdName === "underline") nextStyle.underline = true;
    else if (cmdName === "texttt") nextStyle.mono = true;
    out += inlineTextRuns(grp.content, nextStyle);
    cursor = grp.end;
  }
  if (cursor < value.length) {
    out += markdownInlineRuns(value.slice(cursor), baseStyle);
  }
  return out;
}

export interface WordDocumentMeta {
  title: string;
  grade: string;
  durationMinutes: number;
  versionCode: string;
  province?: string;
  school?: string;
  examPeriodLabel?: string;
  schoolYear?: string;
  subjectLabel?: string;
  headerOnlyAnswerSheet?: boolean;
  qrVideoHeader?: WordQrVideoHeaderMeta;
}

export function defaultSchoolYear(now = new Date()): string {
  const y = now.getFullYear();
  return now.getMonth() >= 7 ? `${y} – ${y + 1}` : `${y - 1} – ${y}`;
}

export function formatProvinceHeaderLine(province?: string): string {
  const trimmed = (province ?? "").trim();
  if (!trimmed) return "SỞ GIÁO DỤC VÀ ĐÀO TẠO ................";
  const upper = trimmed.toLocaleUpperCase("vi");
  if (/^(?:SỞ\s|SỞ\s*GD|UBND\b|ỦY\s+BAN\s+NHÂN\s+DÂN\b|BỘ\s+GIÁO\s+DỤC\b)/.test(upper)) {
    return upper;
  }
  return `SỞ GIÁO DỤC VÀ ĐÀO TẠO ${upper}`;
}

export function formatSchoolHeaderLine(school?: string): string {
  const trimmed = (school ?? "").trim();
  if (!trimmed) return "TRƯỜNG ................................";
  const upper = trimmed.toLocaleUpperCase("vi");
  if (/^TRƯỜNG\b/.test(upper)) return upper;
  return `TRƯỜNG ${upper}`;
}

export function formatExamPeriodLine(examPeriodLabel?: string, title?: string, schoolYear?: string): string {
  const base = (examPeriodLabel?.trim() || title?.trim() || "ĐỀ KIỂM TRA").toLocaleUpperCase("vi");
  const year = (schoolYear?.trim() || defaultSchoolYear()).replace(/\s*-\s*/g, " – ");
  if (base.includes("NĂM HỌC")) return base;
  return `${base} NĂM HỌC ${year}`;
}

export function formatSubjectGradeLine(grade?: string, subjectLabel?: string): string {
  const custom = (subjectLabel ?? "").trim();
  if (custom) {
    return /^môn\s*:/i.test(custom) ? custom : `Môn: ${custom.toLocaleUpperCase("vi")}`;
  }
  const rawGrade = (grade ?? "").trim();
  const numMatch = /\b(10|11|12|[6-9])\b/.exec(rawGrade);
  if (numMatch?.[1]) return `Môn: TOÁN ${numMatch[1]}`;
  if (rawGrade) {
    const up = rawGrade.toLocaleUpperCase("vi").replace(/^LỚP\s+|^KHỐI\s+/, "");
    return up.startsWith("TOÁN") ? `Môn: ${up}` : `Môn: TOÁN ${up}`;
  }
  return "Môn: TOÁN";
}

function buildInlinePngDrawingXml(relId: string, docPrId: number, name: string, cx: number, cy: number): string {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${name}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function buildExamHeaderTablesXml(meta: WordDocumentMeta, qrRelId?: string): string {
  const leftW = Math.round(CONTENT_WIDTH_TWIPS * 0.46);
  const rightW = CONTENT_WIDTH_TWIPS - leftW;
  const noBorders = `<w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders>`;
  const cellMar = `<w:tblCellMar><w:top w:w="30" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar>`;

  const leftParas = [
    paragraph(textRun(formatProvinceHeaderLine(meta.province), { sizeHalfPt: 22 }), { align: "center", after: 20 }),
    paragraph(textRun(formatSchoolHeaderLine(meta.school), { bold: true, sizeHalfPt: 22 }), { align: "center", after: 20 }),
    paragraph(textRun("------------------", { sizeHalfPt: 22 }), { align: "center", after: 20 }),
  ].join("");

  const numPagesField =
    textRun("Đề thi có ", { sizeHalfPt: 21, italic: true }) +
    `<w:fldSimple w:instr="NUMPAGES"><w:r><w:rPr><w:i/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>` +
    textRun(" trang", { sizeHalfPt: 21, italic: true });

  const rightParas = [
    paragraph(textRun(formatExamPeriodLine(meta.examPeriodLabel, meta.title, meta.schoolYear), { bold: true, sizeHalfPt: 23 }), { align: "center", after: 20 }),
    paragraph(textRun(formatSubjectGradeLine(meta.grade, meta.subjectLabel), { bold: true, sizeHalfPt: 23 }), { align: "center", after: 20 }),
    paragraph(textRun(`Thời gian: ${meta.durationMinutes} phút`, { sizeHalfPt: 22 }), { align: "center", after: 10 }),
    paragraph(textRun("(không kể thời gian giao đề)", { sizeHalfPt: 21, italic: true }), { align: "center", after: 10 }),
    paragraph(numPagesField, { align: "center", after: 20 }),
  ].join("");

  const headerTbl = `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${noBorders}${cellMar}</w:tblPr><w:tblGrid><w:gridCol w:w="${leftW}"/><w:gridCol w:w="${rightW}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${leftW}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>${leftParas}</w:tc><w:tc><w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>${rightParas}</w:tc></w:tr></w:tbl>`;

  const codeBoxBorders = `<w:tcBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:tcBorders>`;
  let infoTbl: string;
  if (meta.qrVideoHeader && qrRelId) {
    const qrColW = Math.round(CONTENT_WIDTH_TWIPS * 0.25);
    const codeBoxW = Math.round(CONTENT_WIDTH_TWIPS * 0.19);
    const nameColW = CONTENT_WIDTH_TWIPS - codeBoxW - qrColW;
    const qrSizeEmu = 571500; // 1.59 cm vuông gọn sắc nét
    const qrCellContent = [
      paragraph(buildInlinePngDrawingXml(qrRelId, 8999, "qrVideoHeader", qrSizeEmu, qrSizeEmu), { align: "center", after: 10 }),
      paragraph(textRun(meta.qrVideoHeader.shortUrl, { bold: true, sizeHalfPt: 16 }), { align: "center", after: 6 }),
      paragraph(textRun(meta.qrVideoHeader.unlockLabel, { italic: true, sizeHalfPt: 15, color: "334155" }), { align: "center", after: 0 }),
    ].join("");
    const qrBorders = `<w:tcBorders><w:top w:val="dashed" w:sz="4" w:space="0" w:color="475569"/><w:left w:val="dashed" w:sz="4" w:space="0" w:color="475569"/><w:bottom w:val="dashed" w:sz="4" w:space="0" w:color="475569"/><w:right w:val="dashed" w:sz="4" w:space="0" w:color="475569"/></w:tcBorders>`;
    infoTbl = `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${noBorders}<w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${nameColW}"/><w:gridCol w:w="${codeBoxW}"/><w:gridCol w:w="${qrColW}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${nameColW}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${paragraph(textRun("Họ và tên: ...........................................", { sizeHalfPt: 22 }), { after: 20 })}${paragraph(textRun("Số báo danh / Lớp: .............................", { sizeHalfPt: 21 }), { after: 0 })}</w:tc><w:tc><w:tcPr><w:tcW w:w="${codeBoxW}" w:type="dxa"/>${codeBoxBorders}<w:vAlign w:val="center"/></w:tcPr>${paragraph(textRun(`Mã đề: ${meta.versionCode}`, { bold: true, sizeHalfPt: 23 }), { align: "center", after: 0 })}</w:tc><w:tc><w:tcPr><w:tcW w:w="${qrColW}" w:type="dxa"/>${qrBorders}<w:vAlign w:val="center"/></w:tcPr>${qrCellContent}</w:tc></w:tr></w:tbl>`;
  } else {
    const codeBoxW = Math.round(CONTENT_WIDTH_TWIPS * 0.22);
    const nameColW = CONTENT_WIDTH_TWIPS - codeBoxW;
    infoTbl = `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${noBorders}<w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${nameColW}"/><w:gridCol w:w="${codeBoxW}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${nameColW}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${paragraph(textRun("Họ và tên học sinh: ........................................................", { sizeHalfPt: 22 }), { after: 0 })}</w:tc><w:tc><w:tcPr><w:tcW w:w="${codeBoxW}" w:type="dxa"/>${codeBoxBorders}<w:vAlign w:val="center"/></w:tcPr>${paragraph(textRun(`Mã đề: ${meta.versionCode}`, { bold: true, sizeHalfPt: 23 }), { align: "center", after: 0 })}</w:tc></w:tr></w:tbl>`;
  }

  return `${headerTbl}${paragraph("", { before: 40, after: 40 })}${infoTbl}${paragraph("", { after: 80 })}`;
}

function buildQuickAnswerGridXml(section: WordSection): string {
  const rows = section.rows;
  if (!rows.length) return "";
  const gridBorders = `<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="444444"/><w:left w:val="single" w:sz="4" w:space="0" w:color="444444"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="444444"/><w:right w:val="single" w:sz="4" w:space="0" w:color="444444"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="444444"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="444444"/></w:tblBorders>`;
  const cellMar = `<w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar>`;
  const headerShd = `<w:shd w:val="clear" w:color="auto" w:fill="F2F4F7"/>`;

  const isTrueFalse = rows.every((r) => r.questionType === "true_false");
  if (isTrueFalse) {
    const colW = Math.floor(CONTENT_WIDTH_TWIPS / 5);
    const cols = `<w:tblGrid>${Array.from({ length: 5 }, () => `<w:gridCol w:w="${colW}"/>`).join("")}</w:tblGrid>`;
    const headRow = `<w:tr>${["Câu", "a)", "b)", "c)", "d)"]
      .map((h) => `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${headerShd}</w:tcPr>${paragraph(textRun(h, { bold: true, sizeHalfPt: 22 }), { align: "center", after: 0 })}</w:tc>`)
      .join("")}</w:tr>`;
    const bodyRows = rows
      .map((r, idx) => {
        const chars: string[] = [];
        // Gỡ nhãn ý 'a)', 'b)', 'c)', 'd)' trước khi bóc Đ/S để ký tự 'd)' không bị nhận nhầm là 'D' -> 'Đúng'!
        const cleanedAns = (r.answerText || "").replace(/(?:^|[\s,;])([a-dA-D])\s*[).:-]\s*/g, " ");
        const tokenRe = /đúng|dung|sai|[đds]/gi;
        for (const m of cleanedAns.matchAll(tokenRe)) {
          const tok = (m[0] || "").toUpperCase();
          if (tok.startsWith("S")) chars.push("Sai");
          else if (tok.startsWith("Đ") || tok.startsWith("D")) chars.push("Đúng");
          if (chars.length === 4) break;
        }
        while (chars.length < 4) chars.push("-");
        return `<w:tr>${[`Câu ${idx + 1}`, chars[0], chars[1], chars[2], chars[3]]
          .map((cell, ci) => `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${paragraph(textRun(cell ?? "-", { bold: ci === 0, sizeHalfPt: 22 }), { align: "center", after: 0 })}</w:tc>`)
          .join("")}</w:tr>`;
      })
      .join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${gridBorders}${cellMar}</w:tblPr>${cols}${headRow}${bodyRows}</w:tbl>`;
  }

  const perRow = Math.min(rows.length, rows.some((r) => (r.answerText || "").length > 4) ? 5 : 10);
  const colW = Math.floor(CONTENT_WIDTH_TWIPS / Math.max(1, perRow));
  const cols = `<w:tblGrid>${Array.from({ length: perRow }, () => `<w:gridCol w:w="${colW}"/>`).join("")}</w:tblGrid>`;
  const trList: string[] = [];
  for (let start = 0; start < rows.length; start += perRow) {
    const slice = rows.slice(start, start + perRow);
    const hdrCells: string[] = [];
    const valCells: string[] = [];
    for (let c = 0; c < perRow; c++) {
      const item = slice[c];
      const qLabel = item ? `Câu ${start + c + 1}` : "";
      const ansLabel = item ? (item.answerText?.trim() || "-") : "";
      hdrCells.push(`<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${headerShd}</w:tcPr>${paragraph(textRun(qLabel, { bold: true, sizeHalfPt: 21 }), { align: "center", after: 0 })}</w:tc>`);
      valCells.push(`<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${paragraph(textRun(ansLabel, { bold: true, sizeHalfPt: 22 }), { align: "center", after: 0 })}</w:tc>`);
    }
    trList.push(`<w:tr>${hdrCells.join("")}</w:tr><w:tr>${valCells.join("")}</w:tr>`);
  }
  return `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${gridBorders}${cellMar}</w:tblPr>${cols}${trList.join("")}</w:tbl>`;
}

function paragraph(runsXml: string, opts: { align?: "center" | "left"; before?: number; after?: number; leftIndent?: number; sizeHalfPt?: number; tabStopsTwips?: number[] } = {}): string {
  const pPr: string[] = [];
  if (opts.tabStopsTwips?.length) {
    pPr.push(`<w:tabs>${opts.tabStopsTwips.map((pos) => `<w:tab w:val="left" w:pos="${pos}"/>`).join("")}</w:tabs>`);
  }
  pPr.push(`<w:spacing w:before="${opts.before ?? 0}" w:after="${opts.after ?? 0}"/>`);
  if (opts.leftIndent) pPr.push(`<w:ind w:left="${opts.leftIndent}"/>`);
  if (opts.align === "center") pPr.push(`<w:jc w:val="center"/>`);
  return `<w:p><w:pPr>${pPr.join("")}</w:pPr>${runsXml}</w:p>`;
}

interface ConvertedFormula {
  omml: string;
  ole: Uint8Array;
  wmf: Uint8Array;
  wmfBase64: string;
  widthPt: number;
  heightPt: number;
  depthPt: number;
}

// Định nghĩa shapetype _x0000_t75 khớp chính xác cấu trúc VML của Word + MathType (de-mau.docx).
export const MATHTYPE_SHAPETYPE_75 = `<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>`;

export type WordFormulaFormat = "mathtype" | "omml" | "tex";

export function texForToggleTex(tex: string): string {
  const trimmed = tex.trim();
  if (/^[A-Za-z]$/.test(trimmed)) return tex;
  if (/^[A-Za-z\s,;.]+$/.test(trimmed)) {
    const letterCount = (trimmed.match(/[A-Za-z]/g) ?? []).length;
    if (letterCount >= 2) return `\\mathit{${trimmed}}`;
  }
  return tex;
}

export function wholeTextContent(tex: string): string | null {
  const match = tex.trim().match(/^\\text\s*\{([^$\\{}]*)\}$/);
  return match ? (match[1] ?? null) : null;
}

export function buildMathtypeObjectRunXml(opts: {
  shapeId: string;
  objectId: string;
  imageRelId: string;
  oleRelId: string;
  widthPt: number;
  heightPt: number;
  depthPt: number;
  display: boolean;
  includeShapetype: boolean;
  maxWidthPt?: number;
}): string {
  const limitPt = opts.maxWidthPt ?? 495;
  const scale = opts.widthPt > limitPt ? limitPt / opts.widthPt : 1;
  const wPt = opts.widthPt * scale;
  const hPt = opts.heightPt * scale;
  const dPt = opts.depthPt * scale;
  const dxaOrig = Math.max(20, Math.round(wPt * 20));
  const dyaOrig = Math.max(20, Math.round(hPt * 20));
  const lowerHalfPt = Math.round(dPt * 2);
  const lower = !opts.display && lowerHalfPt >= 1
    ? `<w:rPr><w:position w:val="${-lowerHalfPt}"/></w:rPr>`
    : "";
  const st = opts.includeShapetype ? MATHTYPE_SHAPETYPE_75 : "";
  return `<w:r>${lower}<w:object w:dxaOrig="${dxaOrig}" w:dyaOrig="${dyaOrig}">${st}<v:shape id="${opts.shapeId}" type="#_x0000_t75" style="width:${wPt.toFixed(2)}pt;height:${hPt.toFixed(2)}pt" o:ole=""><v:imagedata r:id="${opts.imageRelId}" o:title=""/></v:shape><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="${opts.shapeId}" DrawAspect="Content" ObjectID="${opts.objectId}" r:id="${opts.oleRelId}"/></w:object></w:r>`;
}

export class ExamWordBuilder {
  embeddings: { name: string; dataBase64: string }[] = [];
  formulaPreviews: WordFormulaPreview[] = [];
  images: WordImageRef[] = [];
  tikzImages: WordTikzRef[] = [];
  pendingTikz: WordPendingTikz[] = [];
  mediaParts: { name: string; dataBase64: string }[] = [];
  tikzProvidedCount = 0;
  mathtypeCount = 0;
  ommlCount = 0;
  texCount = 0;
  texFallbackCount = 0;
  private oleRels: { relId: string; target: string }[] = [];
  private oleSeq = 0;
  private wmfPreviewTokenByKey = new Map<string, string>();
  private shapetypeEmitted = false;
  private imgSeq = 0;
  private docPrSeq = 9000;
  private shapeSeq = 1024;
  private objectIdSeq = 1765800000;
  private providedTargets = new Map<string, string>();

  constructor(
    private providedTikz: Map<string, ProvidedTikzImage> = new Map(),
    private formulaFormat: WordFormulaFormat = "mathtype",
  ) {}
  private measurer = new PrintRenderer();
  private formulaCache = new Map<string, ConvertedFormula | null>();
  private ommlCache = new Map<string, string | null>();

  private convertOmml(tex: string, display: boolean): string | null {
    const key = `${display ? "d" : "i"}:${tex}`;
    const cached = this.ommlCache.get(key);
    if (cached !== undefined) return cached;
    let result: string | null = null;
    const root = texToMathMl(tex, display);
    if (root) {
      try {
        const omml = ommlNode(root);
        if (omml.trim()) result = omml;
      } catch {
        result = null;
      }
    }
    this.ommlCache.set(key, result);
    return result;
  }

  private convertFormula(tex: string, display: boolean): ConvertedFormula | null {
    const key = `${display ? "d" : "i"}:${tex}`;
    const cached = this.formulaCache.get(key);
    if (cached !== undefined) return cached;
    let result: ConvertedFormula | null = null;
    const bundle = texFormulaToMathtypeParts(tex, display);
    if (bundle) {
      result = {
        omml: bundle.omml,
        ole: bundle.ole,
        wmf: bundle.wmf,
        wmfBase64: Buffer.from(bundle.wmf).toString("base64"),
        widthPt: bundle.widthPt,
        heightPt: bundle.heightPt,
        depthPt: bundle.depthPt,
      };
    }
    this.formulaCache.set(key, result);
    return result;
  }

  private formulaXml(tex: string, display: boolean): string {
    // Khối \text{...} thuần văn bản (không chứa ký hiệu toán) -> xuất thẳng chữ thường
    // ở mọi chế độ để không tạo đối tượng công thức thừa cho chữ đơn thuần.
    const plainText = wholeTextContent(tex);
    if (plainText !== null && this.formulaFormat === "tex") return textRun(plainText);

    if (this.formulaFormat === "tex") {
      this.texCount += 1;
      const body = texForToggleTex(tex);
      return textRun(display ? `$$${body}$$` : `$${body}$`);
    }
    if (this.formulaFormat === "omml") {
      const omml = this.convertOmml(tex, display);
      if (!omml) {
        this.texFallbackCount += 1;
        return textRun(display ? `$$${tex}$$` : `$${tex}$`, { mono: false });
      }
      this.ommlCount += 1;
      return display ? `<m:oMathPara><m:oMath>${omml}</m:oMath></m:oMathPara>` : `<m:oMath>${omml}</m:oMath>`;
    }

    const converted = this.convertFormula(tex, display);
    if (!converted) {
      this.texFallbackCount += 1;
      return textRun(display ? `$$${tex}$$` : `$${tex}$`, { mono: false });
    }
    this.mathtypeCount += 1;
    this.oleSeq += 1;
    const binName = `oleObject${this.oleSeq}.bin`;
    this.embeddings.push({ name: `word/embeddings/${binName}`, dataBase64: Buffer.from(converted.ole).toString("base64") });
    const relId = `rIdOle${this.oleSeq}`;
    this.oleRels.push({ relId, target: `embeddings/${binName}` });

    const cacheKey = `${display ? "d" : "i"}:${tex}`;
    let previewToken = this.wmfPreviewTokenByKey.get(cacheKey);
    if (!previewToken) {
      previewToken = `eqprev${this.wmfPreviewTokenByKey.size}`;
      this.wmfPreviewTokenByKey.set(cacheKey, previewToken);
      const wmfFile = `${previewToken}.wmf`;
      this.mediaParts.push({ name: `word/media/${wmfFile}`, dataBase64: converted.wmfBase64 });
      this.providedTargets.set(previewToken, `media/${wmfFile}`);
    }

    this.shapeSeq += 1;
    this.objectIdSeq += 1;
    const shapeId = `_x0000_i${this.shapeSeq}`;
    const objectId = `_${this.objectIdSeq}`;
    const includeShapetype = !this.shapetypeEmitted;
    this.shapetypeEmitted = true;

    return buildMathtypeObjectRunXml({
      shapeId,
      objectId,
      imageRelId: `rId${previewToken}`,
      oleRelId: relId,
      widthPt: converted.widthPt,
      heightPt: converted.heightPt,
      depthPt: converted.depthPt,
      display,
      includeShapetype,
    });
  }

  private contentParagraphs(tex: string, firstPrefix = "", indentTwips = 0): string[] {
    const segments = parseTexSegments(tex);
    const paragraphs: string[] = [];
    let current = firstPrefix;
    let currentHasContent = Boolean(firstPrefix);
    const flush = () => {
      if (currentHasContent) paragraphs.push(paragraph(current, { after: 60, leftIndent: indentTwips }));
      current = "";
      currentHasContent = false;
    };
    for (const segment of segments) {
      if (segment.kind === "math" && !segment.display) {
        current += this.formulaXml(segment.value, false);
        currentHasContent = true;
      } else if (segment.kind === "math" && segment.display) {
        flush();
        paragraphs.push(paragraph(this.formulaXml(segment.value, true), { align: "center", before: 60, after: 60 }));
      } else if (segment.kind === "image") {
        flush();
        paragraphs.push(this.imageParagraph(segment.value, segment.alt ?? ""));
      } else if (segment.kind === "tikz") {
        flush();
        paragraphs.push(this.tikzParagraph(segment.value));
      } else {
        current += inlineTextRuns(segment.value);
        if (segment.value.trim()) currentHasContent = true;
      }
    }
    flush();
    return paragraphs.length ? paragraphs : [paragraph(firstPrefix, { after: 60, leftIndent: indentTwips })];
  }

  private drawingParagraph(token: string): string {
    this.docPrSeq += 1;
    const relId = `rId${token}`;
    return `<w:p><w:pPr><w:spacing w:before="120" w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="W${token}" cy="H${token}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${this.docPrSeq}" name="${token}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${token}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="W${token}" cy="H${token}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }

  private imageParagraph(url: string, alt: string): string {
    const token = `bankimg${this.imgSeq}`;
    this.imgSeq += 1;
    const xml = this.drawingParagraph(token);
    this.images.push({ token, url, alt, paragraphXml: xml });
    return xml;
  }

  private tikzParagraph(code: string): string {
    const token = tikzTokenFor(code);
    const provided = this.providedTikz.get(token);
    if (provided) {
      const name = `word/media/${token}.png`;
      this.mediaParts.push({ name, dataBase64: provided.dataBase64 });
      this.providedTargets.set(token, `media/${token}.png`);
      this.tikzProvidedCount += 1;
      const { cx, cy } = emuFitSize(provided.widthPx, provided.heightPx, provided.dpi);
      return this.drawingParagraph(token).split(`W${token}`).join(String(cx)).split(`H${token}`).join(String(cy));
    }
    const svg = tikzToSvg(code);
    if (svg) {
      const xml = this.drawingParagraph(token);
      this.tikzImages.push({ token, code, svg, paragraphXml: xml });
      return xml;
    }
    if (!this.pendingTikz.some((item) => item.token === token)) this.pendingTikz.push({ token, code });
    return tikzPlaceholderParagraph();
  }

  private optionInlineRuns(option: string, label: string): string | null {
    let runs = textRun(`${label} `, { bold: true });
    for (const segment of parseTexSegments(option)) {
      if (segment.kind === "math" && !segment.display) {
        runs += this.formulaXml(segment.value, false);
      } else if (segment.kind === "text") {
        runs += inlineTextRuns(segment.value);
      } else {
        return null;
      }
    }
    return runs;
  }

  private optionsTabLine(options: { option: string; label: string }[], tabStopsTwips: number[]): string | null {
    const parts: string[] = [];
    for (const [index, { option, label }] of options.entries()) {
      const runs = this.optionInlineRuns(option, label);
      if (runs === null) return null;
      if (index > 0) parts.push("<w:r><w:tab/></w:r>");
      parts.push(runs);
    }
    return paragraph(parts.join(""), { after: 60, tabStopsTwips });
  }

  private questionBlocks(row: WordRow, index: number): string[] {
    const blocks: string[] = [];
    const label = textRun(`Câu ${index + 1}. `, { bold: true });
    blocks.push(...this.contentParagraphs(row.promptTex, label));
    const shown = row.shownOptions.map((opt) => sanitizeOptionPunctuation(opt));
    if (row.questionType === "multiple_choice" && shown.length) {
      const maxWidth = Math.max(...shown.map((option) => this.measurer.measureWidthPx(option)));
      const columns = chooseOptionColumns(maxWidth);
      const labelled = shown.map((option, optionIndex) => ({ option, label: `${OPTION_LETTERS[optionIndex] ?? ""}.` }));
      let tabLines: string[] | null = null;
      if (columns === 4) {
        const stops = [1, 2, 3].map((k) => Math.round((CONTENT_WIDTH_TWIPS * k) / 4));
        const line = this.optionsTabLine(labelled, stops);
        if (line !== null) tabLines = [line];
      } else if (columns === 2) {
        const stops = [Math.round(CONTENT_WIDTH_TWIPS / 2)];
        const first = this.optionsTabLine(labelled.slice(0, 2), stops);
        const second = this.optionsTabLine(labelled.slice(2), stops);
        if (first !== null && second !== null) tabLines = [first, second];
      }
      if (tabLines) {
        blocks.push(...tabLines);
      } else {
        shown.forEach((option, optionIndex) => {
          blocks.push(...this.contentParagraphs(option, textRun(`${OPTION_LETTERS[optionIndex] ?? ""}. `, { bold: true }), 360));
        });
      }
      blocks.push(paragraph("", { after: 80 }));
    } else if (row.questionType === "true_false" && shown.length) {
      shown.forEach((option, optionIndex) => {
        blocks.push(...this.contentParagraphs(option, textRun(`${"abcd"[optionIndex] ?? ""}) `, { bold: true }), 360));
      });
      blocks.push(paragraph("", { after: 80 }));
    } else {
      blocks.push(paragraph("", { after: 40 }));
    }
    return blocks;
  }

  buildDocument(meta: WordDocumentMeta, sections: WordSection[], includeAnswers: boolean): WordBuildParts {
    const body: string[] = [];

    if (meta.headerOnlyAnswerSheet) {
      body.push(
        paragraph(
          textRun(`ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI CHI TIẾT — MÃ ĐỀ ${meta.versionCode}`, { bold: true, sizeHalfPt: 28 }),
          { align: "center", after: 60 },
        ),
      );
      const subParts = [meta.school?.trim() ? formatSchoolHeaderLine(meta.school) : "", meta.title?.trim() || ""].filter(Boolean);
      if (subParts.length) {
        body.push(paragraph(textRun(subParts.join(" · "), { italic: true, sizeHalfPt: 21 }), { align: "center", after: 120 }));
      }
      for (const section of sections) {
        if (!section.rows.length) continue;
        body.push(paragraph(textRun(section.title, { bold: true, sizeHalfPt: 25 }), { before: 140, after: 80 }));
        const hasGridRows = section.rows.some((r) => r.questionType !== "essay");
        if (hasGridRows) {
          body.push(buildQuickAnswerGridXml(section));
          body.push(paragraph("", { after: 60 }));
        }
      }
      const hasAnyExplanation = sections.some((s) => s.rows.some((r) => r.explanationTex.trim().length > 0));
      if (hasAnyExplanation) {
        body.push(paragraph(textRun("HƯỚNG DẪN GIẢI CHI TIẾT", { bold: true, sizeHalfPt: 26 }), { align: "center", before: 180, after: 100 }));
        for (const section of sections) {
          const withSolutions = section.rows
            .map((row, idx) => ({ row, idx }))
            .filter(({ row }) => row.explanationTex.trim().length > 0 || row.questionType === "essay");
          if (!withSolutions.length) continue;
          body.push(paragraph(textRun(section.title, { bold: true, sizeHalfPt: 24 }), { before: 120, after: 60 }));
          for (const { row, idx } of withSolutions) {
            const ansRuns = row.answerText.trim()
              ? textRun(`Câu ${idx + 1}. `, { bold: true }) + textRun("Đáp án: ", { bold: true }) + this.inlineRuns(row.answerText)
              : textRun(`Câu ${idx + 1}.`, { bold: true });
            body.push(paragraph(ansRuns, { before: 60, after: 30 }));
            if (row.explanationTex.trim()) {
              body.push(...this.contentParagraphs(row.explanationTex, textRun("Lời giải: ", { bold: true })));
            }
          }
        }
      }
    } else {
      let qrRelId: string | undefined;
      if (meta.qrVideoHeader?.qrPngBase64) {
        const qrToken = "qrvidhdr0";
        this.mediaParts.push({ name: `word/media/${qrToken}.png`, dataBase64: meta.qrVideoHeader.qrPngBase64 });
        this.providedTargets.set(qrToken, `media/${qrToken}.png`);
        qrRelId = `rId${qrToken}`;
      }
      body.push(buildExamHeaderTablesXml(meta, qrRelId));

      for (const section of sections) {
        body.push(paragraph(textRun(section.title, { bold: true, sizeHalfPt: 24 }), { before: 160, after: 80 }));
        section.rows.forEach((row, index) => {
          body.push(...this.questionBlocks(row, index));
        });
      }

      if (includeAnswers) {
        body.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
        body.push(paragraph(textRun(`ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI CHI TIẾT — MÃ ĐỀ ${meta.versionCode}`, { bold: true, sizeHalfPt: 28 }), { align: "center", before: 0, after: 120 }));
        for (const section of sections) {
          body.push(paragraph(textRun(section.title, { bold: true, sizeHalfPt: 25 }), { before: 140, after: 80 }));
          if (section.rows.some((r) => r.questionType !== "essay")) {
            body.push(buildQuickAnswerGridXml(section));
            body.push(paragraph("", { after: 60 }));
          }
          section.rows.forEach((row, index) => {
            const answerRuns = textRun(`Câu ${index + 1}. `, { bold: true }) + textRun("Đáp án: ", { bold: true }) + this.inlineRuns(row.answerText);
            body.push(paragraph(answerRuns, { after: 40 }));
            if (row.explanationTex.trim()) {
              body.push(...this.contentParagraphs(row.explanationTex, textRun("Lời giải: ", { bold: true })));
            }
          });
        }
      }
    }

    const sectPr = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="850" w:bottom="567" w:left="850" w:header="284" w:footer="284" w:gutter="0"/><w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join("")}${sectPr}</w:body></w:document>`;

    const oleRelsSnapshot = [...this.oleRels];
    const providedTargetsSnapshot = new Map(this.providedTargets);
    const relsXmlFor = (imageTargets: Map<string, string>): string => {
      const rels: string[] = [
        `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
      ];
      for (const ole of oleRelsSnapshot) {
        rels.push(`<Relationship Id="${ole.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="${ole.target}"/>`);
      }
      const merged = new Map<string, string>([...providedTargetsSnapshot, ...imageTargets]);
      for (const [token, target] of merged) {
        rels.push(`<Relationship Id="rId${token}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`);
      }
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
    };
    return {
      documentXml,
      contentTypesXml: CONTENT_TYPES_XML,
      rootRelsXml: ROOT_RELS_XML,
      stylesXml: STYLES_XML,
      embeddings: this.embeddings,
      formulaPreviews: this.formulaPreviews,
      images: this.images,
      tikzImages: this.tikzImages,
      pendingTikz: this.pendingTikz,
      mediaParts: this.mediaParts,
      tikzProvidedCount: this.tikzProvidedCount,
      mathtypeCount: this.mathtypeCount,
      ommlCount: this.ommlCount,
      texCount: this.texCount,
      texFallbackCount: this.texFallbackCount,
      relsXmlFor,
    };
  }

  private inlineRuns(tex: string): string {
    const segments = parseTexSegments(tex);
    let out = "";
    for (const segment of segments) {
      if (segment.kind === "math") out += this.formulaXml(segment.value, segment.display);
      else if (segment.kind === "text") out += inlineTextRuns(segment.value);
      else if (segment.kind === "image") out += textRun("[Hình ảnh]", { italic: true });
      else if (segment.kind === "tikz") out += textRun("[Chưa có hình]", { italic: true });
    }
    return out || textRun(tex);
  }
}

export const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/><Default Extension="wmf" ContentType="image/x-wmf"/><Default Extension="emf" ContentType="image/x-emf"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="webp" ContentType="image/webp"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;

export const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

export const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
