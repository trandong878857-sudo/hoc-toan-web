// Dựng file Word (.docx) của một đề thi từ cùng dữ kiện ngân hàng như bản
// .tex/.pdf, phía máy chủ, bằng code thuần (không AI, không gọi API):
//
//   TeX ──MathJax──▶ MathML ──┬─▶ OMML (công thức gốc của Word)
//                             └─▶ MTEF 5.0 ──▶ OLE "Equation.DSMT6"
//                                 (đối tượng MathType thật, server/src/mtef.ts)
//
// Bộ mã hoá MTEF đã được viết lại theo đặc tả MTEF v.5 chính thức và
// đối chiếu với ví dụ mẫu MathType tự sinh trong đặc tả (bản chép từ
// omml-converter trước đó sai lén nhiều chỗ: bản ghi SIZE tường minh
// khiến MathType báo vượt kích thước tối đa, EQN_PREFS 10pt/Arial làm
// chữ to nhỏ lẫn font, mẫu chỉ số trên đảo hai ô, chữ double-struck
// vào nhầm font Symbol nên hiện ô ◆, thiếu END đóng luồng — chi tiết
// trong mtef.ts). Ngoài chế độ MathType mặc định, bộ dựng còn có chế
// độ "omml": mọi công thức là phương trình gốc của Word — giáo viên mở
// trong Word đọc/sửa trực tiếp, hoặc dùng lệnh Convert Equations của
// MathType để biến cả loạt thành đối tượng MathType do chính MathType
// sinh ra (phương án dự phòng khi cần độ tương thích tuyệt đối).
//
// Từ 05/11/2026, nút xuất Word chính của app dùng chế độ "tex" (xem
// texForToggleTex bên dưới): file chỉ chứa mã TeX $...$ — không nhúng
// MTEF/OLE nữa — và giáo viên chạy macro Toggle TeX trên máy mình (nơi
// đã có MathType thật) để chuyển toàn bộ thành đối tượng MathType.
// Hai chế độ "mathtype"/"omml" vẫn còn trong bộ dựng cho các đường gọi
// tường minh khác; nút "Word (Equation)" trên giao diện dùng "omml".
//
// Mỗi công thức được nhúng ĐÚNG HÌNH DẠNG MathType tự ghi vào file
// .docx: một <w:object> trần (KHÔNG bọc mc:AlternateContent) chứa
// <v:shape> + <v:imagedata> trỏ tới ẢNH XEM TRƯỚC PNG của công thức và
// <o:OLEObject ProgID="Equation.DSMT6"> trỏ tới embedding OLE. Word
// hiển thị ảnh xem trước ngay trong trang, nhấp đúp vào công thức là
// MathType mở ra sửa từ dữ liệu OLE — công thức LÀ MathType thật, không
// phải Equation của Word.
//
// Bài học của bản dựng trước (giáo viên thử 04/11: mở ra toàn Equation):
// bản đó chép hình dạng mc:AlternateContent của công cụ tham khảo
// omml-converter — mc:Choice Requires một namespace Word không nhận
// biết, nên theo quy tắc tương thích OOXML, Word LUÔN bỏ qua Choice và
// hiển thị mc:Fallback là OMML; chính README của công cụ đó cũng ghi
// “in plain Word the OMML fallback is what you see”. Hình dạng đó chỉ
// hợp cho các hệ thống nộp bản quét tìm đối tượng DSMT6, không hợp cho
// giáo viên mở file bằng Word + MathType. Ảnh xem trước PNG lấy từ
// chính SVG MathJax của công thức, raster hoá qua tầng privileged
// (cùng đường ống với hình TikZ); công thức nào raster hoá thất bại ở
// phía action thì hạ xuống OMML trần cho riêng công thức đó (vẫn đọc
// được trong Word, được đếm và báo riêng). Công thức nào chuyển không
// sạch (MathJax báo lỗi, hoặc MathML chứa cấu trúc ngoài tập hỗ trợ
// như bảng ma trận/hệ phương trình dạng cases) thì GIỮ NGUYÊN dạng mã
// TeX trong dấu $...$ để giáo viên dùng Toggle TeX của MathType —
// tuyệt đối không sinh công thức sai một cách lặng lẽ.
//
// Trang: A4, lề trên/dưới 1cm, trái/phải 1.5cm — khớp preamble .tex của
// giáo viên. Bố cục phương án (4 cột / 2 cột / 1 cột) dùng chung phép đo
// bề rộng thật và cùng ngưỡng với bản .tex/.pdf (PrintRenderer +
// chooseOptionColumns), nhưng KHÔNG dùng bảng Word để canh cột: các
// phương án trên một dòng nối bằng ký tự tab với tab stop đặt trên đoạn
// văn (1/4–2/4–3/4 bề rộng khi 4 cột, 1/2 khi 2 cột) để giáo viên dễ
// sửa trong Word; ý Đúng/Sai a)–d) mỗi ý một dòng thường. Hình file ảnh được chèn đúng vị trí qua quan hệ
// ảnh của gói .docx (bytes do tầng privileged tải về). Hình TikZ được vẽ
// THÀNH ẢNH THẬT rồi nhúng vào Word, theo thứ tự: (1) bộ vẽ TikZ sẵn có
// của app (server/src/tikz.ts, cùng bộ vẽ bản PDF) vẽ thành SVG rồi tầng
// privileged raster hoá sang PNG; (2) hình bộ vẽ đó không xử lý được thì
// phía client thử TikZJax (TeX WebAssembly trong trình duyệt) và gửi PNG
// về qua tham số tikzImages của action; (3) cả hai cách đều không vẽ
// được thì chèn khung giữ chỗ “[Chưa có hình]” và liệt kê hình thiếu để
// giáo viên bổ sung file ảnh. Mã TikZ KHÔNG BAO GIỜ xuất hiện trong file
// Word (nó chỉ còn trong bản .tex nguồn) và không bao giờ chèn hình sai.

import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { SerializedMmlVisitor } from "mathjax-full/js/core/MmlTree/SerializedMmlVisitor.js";
import { HTMLMathItem } from "mathjax-full/js/handlers/html/HTMLMathItem.js";
import { leafText, parseMathMl, type MmlNode } from "./mathml";
import { mathmlToMathtypeOle, UnsupportedMml } from "./mtef";
import { chooseOptionColumns, escapeHtml, parseTexSegments, PrintRenderer } from "./texprint";
import { tikzToSvg } from "./tikz";

// ── TeX → MathML bằng MathJax (cùng bộ máy như bản in PDF) ─────────────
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
    const item = new HTMLMathItem(tex, texJax, display);
    item.compile(mathDocument);
    const mml = mmlVisitor.visitTree(item.root);
    return parseMathMl(mml);
  } catch {
    return null;
  }
}

// ── TeX → SVG (ảnh xem trước của đối tượng MathType) ───────────────────
// Bộ MathJax riêng cho đường SVG (cùng cách bản in PDF trong texprint.ts
// làm): SVG chuẩn hoá width/height sang px theo tỉ lệ 8.4px cho 1ex ở cỡ
// chữ in 12.5pt để tầng privileged raster hoá sang PNG. Kích thước hiển
// thị trong Word tính bằng point ở cỡ chữ thân bài 12pt của bản Word:
// 8.4px/ex × (72/96)pt/px × (12/12.5) ≈ 6.05pt/ex. depthPt = phần công
// thức nằm dưới đường cơ sở (từ vertical-align của SVG MathJax), dùng
// để hạ run chứa đối tượng xuống đúng đường cơ sở của dòng chữ.
const svgTexJax = new TeX({ packages: AllPackages });
const svgDocument = mathjax.document("", {
  InputJax: svgTexJax,
  OutputJax: new SVG({ fontCache: "local" }),
});
const PREVIEW_EX_PX = 8.4;
const PREVIEW_PT_PER_EX = PREVIEW_EX_PX * 0.72;

export interface FormulaSvg {
  svg: string;
  widthPt: number;
  heightPt: number;
  depthPt: number;
}

export function texToFormulaSvg(tex: string, display: boolean): FormulaSvg | null {
  try {
    const node = svgDocument.convert(tex, { display });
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

// ── MathML → OMML ───────────────────────────────────────────────────────
const NARY_CHARS = new Set(["∑", "∏", "∫", "∮", "∐", "⋀", "⋁", "⋂", "⋃", "⨁", "⨂"]);
const DOUBLE_STRUCK: Record<string, string> = {
  C: "\u2102", H: "\u210D", N: "\u2115", P: "\u2119", Q: "\u211A", R: "\u211D", Z: "\u2124",
};
const ACCENT_CHARS = new Set(["→", "←", "↔", "¯", "^", "~", "¨", "˙", "`", "´", "⃗", "⏞", "⏟", "ˆ", "˜", "ˉ"]);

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

// mrow dạng delimiter của MathJax: <mo OPEN>...</mo> <mo CLOSE> → m:d.
function ommlDelimiterRow(node: MmlNode): string | null {
  if (node.children.length < 2) return null;
  const first = node.children[0];
  const last = node.children[node.children.length - 1];
  if (!first || !last || first.tag !== "mo" || last.tag !== "mo") return null;
  if (first.attrs["data-mjx-texclass"] !== "OPEN" || last.attrs["data-mjx-texclass"] !== "CLOSE") return null;
  const beg = leafText(first).trim();
  const end = leafText(last).trim();
  if (!beg || !end) return null;
  const inner = node.children.slice(1, -1).map((child) => ommlNode(child)).join("");
  return `<m:d><m:dPr><m:begChr m:val="${xmlText(beg)}"/><m:endChr m:val="${xmlText(end)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
}

export function ommlNode(node: MmlNode): string {
  switch (node.tag) {
    case "math":
    case "mstyle":
    case "mpadded":
      return ommlChildren(node);
    case "mrow": {
      return ommlDelimiterRow(node) ?? ommlChildren(node);
    }
    case "mi": {
      const text = leafText(node);
      const variant = node.attrs.mathvariant ?? "";
      if (variant === "bold") return ommlRun(text, "b");
      if (variant === "normal") return ommlRun(text, "p");
      if (variant === "double-struck") {
        const glyph = DOUBLE_STRUCK[text.trim()] ;
        if (!glyph) throw new UnsupportedMml("double-struck lạ");
        return ommlRun(glyph, "p");
      }
      if (variant === "script" || variant === "fraktur") {
        throw new UnsupportedMml(`mathvariant ${variant}`);
      }
      // mi một ký tự = biến (nghiêng); nhiều ký tự = tên hàm (đứng).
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
      return ommlRun(leafText(node), "p");
    case "mspace":
      return ommlRun(" ");
    case "mphantom":
      return "";
    case "mfrac": {
      const noBar = node.attrs.linethickness === "0";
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
    case "mfenced": {
      const open = node.attrs.open ?? "(";
      const close = node.attrs.close ?? ")";
      const inner = node.children.map((child) => ommlNode(child)).join("");
      return `<m:d><m:dPr><m:begChr m:val="${xmlText(open)}"/><m:endChr m:val="${xmlText(close)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
    }
    default:
      throw new UnsupportedMml(node.tag);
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
  // Toàn bộ đoạn <w:p>…</w:p> của hình này trong documentXml — action
  // thay nguyên đoạn bằng ghi chú khi không tải được file hình.
  paragraphXml: string;
}

// Một hình TikZ đã vẽ được bằng bộ vẽ TikZ của app (SVG): action raster
// hoá SVG này sang PNG qua tầng privileged rồi nhúng vào file Word.
export interface WordTikzRef {
  token: string;
  code: string;
  svg: string;
  paragraphXml: string;
}

// Một hình TikZ chưa vẽ được ở phía máy chủ: file Word mang khung giữ
// chỗ “[Chưa có hình]”, đồng thời action trả token + mã gốc về để phía
// client thử TikZJax và gọi lại với ảnh PNG đã vẽ (tikzImages).
export interface WordPendingTikz {
  token: string;
  code: string;
}

// Ảnh PNG của một hình TikZ do phía client vẽ bằng TikZJax gửi lên.
export interface ProvidedTikzImage {
  dataBase64: string;
  widthPx: number;
  heightPx: number;
}

// Ảnh xem trước của các công thức MathType: mỗi công thức phân biệt (theo
// mã TeX + kiểu hiển thị) có một SVG MathJax để action raster hoá thành
// PNG một lần rồi dùng chung cho mọi lần xuất hiện (quan hệ ảnh
// rId{token}). occurrences ghi lại XML đầy đủ của từng <w:r> chứa
// <w:object> kèm bản OMML của công thức đó: nếu raster hoá thất bại,
// action thay từng occurrence bằng OMML trần để công thức vẫn đọc được
// trong Word thay vì để quan hệ ảnh trỏ vào phần không tồn tại.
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

// Token ổn định của một hình TikZ = hàm băm FNV-1a 64-bit của mã gốc:
// hai lần xuất cùng một đề cho cùng token nên ảnh TikZJax phía client gửi
// lên ở lần gọi thứ hai khớp đúng hình ở lần gọi thứ nhất.
export function tikzTokenFor(code: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < code.length; index += 1) {
    hash ^= BigInt(code.charCodeAt(index));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return `tikz${hash.toString(16).padStart(16, "0")}`;
}

// Khung giữ chỗ cho hình chưa vẽ được: viền mảnh + chữ “Chưa có hình” —
// học sinh nhìn thấy rõ là thiếu hình, giáo viên được liệt kê riêng qua
// kết quả xuất để bổ sung file ảnh.
export function tikzPlaceholderParagraph(): string {
  const border = `<w:pBdr><w:top w:val="single" w:sz="6" w:space="6" w:color="999999"/><w:left w:val="single" w:sz="6" w:space="6" w:color="999999"/><w:bottom w:val="single" w:sz="6" w:space="6" w:color="999999"/><w:right w:val="single" w:sz="6" w:space="6" w:color="999999"/></w:pBdr>`;
  return `<w:p><w:pPr>${border}<w:spacing w:before="120" w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="666666"/></w:rPr><w:t>[Chưa có hình]</w:t></w:r></w:p>`;
}

// Khung hình EMU vừa vùng in (rộng tối đa ≈ 12,17cm), giữ đúng tỉ lệ gốc.
export function emuFitSize(widthPx: number, heightPx: number): { cx: number; cy: number } {
  const maxCx = 4381200;
  if (widthPx > 0 && heightPx > 0) {
    const nativeCx = widthPx * 9525;
    const scale = Math.min(1, maxCx / nativeCx);
    return { cx: Math.max(9525, Math.round(nativeCx * scale)), cy: Math.max(9525, Math.round(heightPx * 9525 * scale)) };
  }
  return { cx: maxCx, cy: Math.round(maxCx * 0.66) };
}

export function wordImageMissingNote(alt: string): string {
  const label = alt.trim() ? `“${escapeHtml(alt.trim())}”` : "trong đề";
  return `<w:p><w:pPr><w:spacing w:before="120" w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="666666"/></w:rPr><w:t>[Hình ảnh ${label} chưa tải được khi xuất Word — hãy kiểm tra lại hình trong ngân hàng rồi xuất lại.]</w:t></w:r></w:p>`;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const CONTENT_WIDTH_TWIPS = 11906 - 850 - 850; // A4 trừ lề trái/phải 1.5cm

function textRun(text: string, opts: { bold?: boolean; italic?: boolean; mono?: boolean; sizeHalfPt?: number; color?: string } = {}): string {
  if (!text) return "";
  const props: string[] = [];
  if (opts.mono) props.push(`<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>`);
  if (opts.bold) props.push("<w:b/>");
  if (opts.italic) props.push("<w:i/>");
  if (opts.sizeHalfPt) props.push(`<w:sz w:val="${opts.sizeHalfPt}"/>`);
  if (opts.color) props.push(`<w:color w:val="${opts.color}"/>`);
  const rPr = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
  const preserve = /^\s|\s$|\n/.test(text) ? ` xml:space="preserve"` : "";
  return `<w:r>${rPr}<w:t${preserve}>${xmlText(text)}</w:t></w:r>`;
}

// Văn bản thường có markdown nhẹ (**đậm**, *nghiêng*, `code`, [chữ](link)
// chỉ giữ chữ) — cùng quy tắc với bản hiển thị và bản PDF của app.
function inlineTextRuns(value: string): string {
  const pattern = /(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(`[^`\n]+`)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let out = "";
  let last = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) out += textRun(value.slice(last, index));
    const token = match[0];
    if (match[1]) out += textRun(token.slice(2, -2), { bold: true });
    else if (match[2]) out += textRun(token.slice(1, -1), { italic: true });
    else if (match[3]) out += textRun(token.slice(1, -1), { mono: true });
    else if (match[4]) out += textRun(token.slice(1, token.indexOf("](")));
    last = index + token.length;
  }
  if (last < value.length) out += textRun(value.slice(last));
  return out;
}

function paragraph(runsXml: string, opts: { align?: "center" | "left"; before?: number; after?: number; leftIndent?: number; sizeHalfPt?: number; tabStopsTwips?: number[] } = {}): string {
  // Thứ tự con của w:pPr phải theo đúng dãy ECMA-376 (tabs → spacing →
  // ind → jc), sai thứ tự Word có thể báo sửa file khi mở.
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
  svg: string;
  widthPt: number;
  heightPt: number;
  depthPt: number;
}

// Định nghĩa shapetype _x0000_t75 chuẩn mà Word tự ghi kèm đối tượng
// OLE đầu tiên trong tài liệu — các <v:shape type="#_x0000_t75"> của mọi
// công thức tham chiếu tới nó.
const SHAPETYPE_75 = `<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>`;

// Định dạng công thức trong file Word: "tex" = mã TeX nguyên trong dấu
// $...$ (chế độ xuất mặc định từ 05/11/2026 — giáo viên mở file bằng
// Word rồi chạy macro Toggle TeX một lần để MathType thật tự chuyển
// mọi công thức thành đối tượng MathType; đường MTEF/OLE tự nhúng đã
// bỏ khỏi luồng xuất này vì payload sai lén trên máy thật); "mathtype"
// = đối tượng Equation.DSMT6 tự nhúng (chỉ còn khi gọi tường minh);
// "omml" = phương trình gốc của Word (mở/sửa ngay trong Word, hoặc
// Convert Equations của MathType để đổi sang đối tượng MathType hàng
// loạt).
export type WordFormulaFormat = "mathtype" | "omml" | "tex";

// Chuẩn hoá một công thức cho đường xuất TeX + Toggle TeX. Toggle TeX
// của MathType kẹt ở các đoạn CHỈ gồm chữ cái trơn từ 2 ký tự trở lên
// ($ABC$, $AB$ không chuyển được — đã kiểm chứng bằng macro trên máy
// thật ngày 05/11/2026), trong khi $\mathit{ABC}$ chuyển được ngay.
// Đoạn chữ trơn ngắt bởi dấu phẩy/khoảng trắng ($a, b$, $AB, CD$) cũng
// kẹt vì dấu phẩy/khoảng trắng không phải mốc toán học. Nên lúc xuất:
// nội dung TeX (đã trim) mà mọi ký tự đều thuộc tập {chữ cái A–Z/a–z,
// khoảng trắng, dấu phẩy, dấu chấm phẩy, dấu chấm} và tổng số chữ cái
// ≥ 2 thì gói toàn bộ (giữ nguyên dấu phẩy/khoảng trắng bên trong)
// thành \mathit{...} (cũng đúng trình bày: ABC là một tên gọi, chữ
// nghiêng liền nhau, không phải tích A×B×C). Công thức đúng 1 chữ cái,
// công thức có lệnh (\triangle, \frac…), toán tử, mũ, chỉ số, chữ số
// giữ nguyên.
export function texForToggleTex(tex: string): string {
  const trimmed = tex.trim();
  if (/^[A-Za-z]$/.test(trimmed)) return tex;
  if (/^[A-Za-z\s,;.]+$/.test(trimmed)) {
    const letterCount = (trimmed.match(/[A-Za-z]/g) ?? []).length;
    if (letterCount >= 2) return `\\mathit{${trimmed}}`;
  }
  return tex;
}

// Công thức mà TOÀN BỘ nội dung (sau khi trim) chỉ là một khối
// \text{...} duy nhất: Toggle TeX chuyển $\text{ví dụ}$ thành
// ". ví dụ ." — thừa dấu chấm hai đầu, xấu. Lúc xuất TeX thì bóc bao
// \text{} và để nội dung bên trong thành chữ thường trong Word (không
// còn dấu $, không thành đối tượng MathType). CHỈ áp dụng khi toàn bộ
// công thức là đúng một khối \text{...}: nội dung trong {} không chứa
// $, \, {, } (fail-safe — có các ký tự đó thì giữ nguyên). \text{} lồng
// trong công thức lớn hơn ($x + \text{cm}$, $\text{a} + \text{b}$)
// GIỮ NGUYÊN, vì bóc ở đó sẽ để chữ thường rơi vào chế độ toán.
export function wholeTextContent(tex: string): string | null {
  const match = tex.trim().match(/^\\text\s*\{([^$\\{}]*)\}$/);
  return match ? (match[1] ?? null) : null;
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
  private previewByKey = new Map<string, WordFormulaPreview>();
  private shapetypeEmitted = false;
  private imgSeq = 0;
  private docPrSeq = 9000;
  private shapeSeq = 1024;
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
    const root = texToMathMl(tex, display);
    if (root) {
      try {
        const omml = ommlNode(root);
        const ole = mathmlToMathtypeOle(root, { inline: !display });
        const preview = texToFormulaSvg(tex, display);
        // Thiếu ảnh xem trước thì không dựng đối tượng MathType (Word sẽ
        // chỉ thấy khung rỗng): để convertFormula trả null, công thức hạ
        // xuống dạng TeX $...$ như các ca chuyển không sạch khác.
        if (omml.trim() && preview) {
          result = { omml, ole, svg: preview.svg, widthPt: preview.widthPt, heightPt: preview.heightPt, depthPt: preview.depthPt };
        }
      } catch {
        result = null;
      }
    }
    this.formulaCache.set(key, result);
    return result;
  }

  // XML của một công thức: một <w:object> trần đúng hình dạng MathType
  // tự ghi (shape mang ảnh xem trước PNG qua v:imagedata, OLEObject
  // ProgID="Equation.DSMT6" trỏ tới embedding MTEF), hoặc mã TeX $...$
  // khi chuyển không sạch. Công thức hiển thị (display) nằm giữa đoạn
  // riêng nên không cần căn đường cơ sở; công thức trong dòng được hạ
  // run xuống đúng phần dưới đường cơ sở (w:position âm, nửa point) để
  // đường cơ sở của công thức trùng đường cơ sở của chữ xung quanh.
  private formulaXml(tex: string, display: boolean): string {
    if (this.formulaFormat === "tex") {
      // Xuất TeX + Toggle TeX: công thức ghi thẳng dạng mã TeX trong
      // dấu $...$ (display giữ $$...$$), nhãn chữ trơn 2+ chữ cái gói
      // \mathit theo quy tắc texForToggleTex. Không nhúng đối tượng
      // MathType/OLE nào — việc chuyển sang MathType do chính MathType
      // trên máy giáo viên làm qua macro Toggle TeX sau khi tải file.
      // Ngoại lệ: công thức toàn bộ là một khối \text{...} thì bóc bao
      // thành chữ thường (wholeTextContent) — không còn là công thức
      // nên không đếm vào texCount.
      const plainText = wholeTextContent(tex);
      if (plainText !== null) return textRun(plainText);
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
    let preview = this.previewByKey.get(cacheKey);
    if (!preview) {
      preview = { token: `eqprev${this.previewByKey.size}`, svg: converted.svg, occurrences: [] };
      this.previewByKey.set(cacheKey, preview);
      this.formulaPreviews.push(preview);
    }
    this.shapeSeq += 1;
    const shapeId = `_x0000_i${this.shapeSeq}`;
    const objectId = `{${crypto.randomUUID().toUpperCase()}}`;
    const shapetype = this.shapetypeEmitted ? "" : SHAPETYPE_75;
    this.shapetypeEmitted = true;
    const dxaOrig = Math.max(20, Math.round(converted.widthPt * 20));
    const dyaOrig = Math.max(20, Math.round(converted.heightPt * 20));
    const lower = !display && converted.depthPt >= 0.75
      ? `<w:rPr><w:position w:val="${-Math.round(converted.depthPt * 2)}"/></w:rPr>`
      : "";
    const xml = `<w:r>${lower}<w:object w:dxaOrig="${dxaOrig}" w:dyaOrig="${dyaOrig}">${shapetype}<v:shape id="${shapeId}" type="#_x0000_t75" style="width:${converted.widthPt.toFixed(2)}pt;height:${converted.heightPt.toFixed(2)}pt"><v:imagedata r:id="rId${preview.token}" o:title=""/></v:shape><o:OLEObject Type="Embed" ProgID="Equation.DSMT6" ShapeID="${shapeId}" DrawAspect="Content" ObjectID="${objectId}" r:id="${relId}"/></w:object></w:r>`;
    preview.occurrences.push({ xml, omml: converted.omml });
    return xml;
  }

  // Các đoạn nội dung TeX → danh sách đoạn văn Word. Công thức hiển thị
  // (display), hình ảnh và hình TikZ tách thành đoạn riêng ở giữa; phần
  // trong dòng gom vào đoạn hiện tại. firstPrefix = XML chạy trước (nhãn
  // "Câu N." đậm) gắn vào đoạn đầu tiên.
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

  // Đoạn hình vẽ dùng chung cho mọi loại hình (ảnh ngân hàng, hình
  // TikZ): quan hệ ảnh mang id rId{token}; W{token}/H{token} là chỗ giữ
  // kích thước (EMU) để action điền số thật sau khi có bytes + kích
  // thước gốc của file hình sẽ nhúng.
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

  // Một hình TikZ → đúng một đoạn hình/khung trong file Word:
  // (ưu tiên 0) ảnh PNG phía client đã vẽ bằng TikZJax gửi lên → nhúng
  // thẳng; (1) bộ vẽ TikZ của app vẽ được SVG → đăng ký để action raster
  // hoá sang PNG rồi nhúng; (3) không vẽ được → khung “[Chưa có hình]” +
  // ghi vào pendingTikz để client thử TikZJax / giáo viên bổ sung ảnh.
  private tikzParagraph(code: string): string {
    const token = tikzTokenFor(code);
    const provided = this.providedTikz.get(token);
    if (provided) {
      const name = `word/media/${token}.png`;
      this.mediaParts.push({ name, dataBase64: provided.dataBase64 });
      this.providedTargets.set(token, `media/${token}.png`);
      this.tikzProvidedCount += 1;
      const { cx, cy } = emuFitSize(provided.widthPx, provided.heightPx);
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

  // Một dòng phương án canh bằng TAB (không dùng bảng): các phương án
  // trên cùng dòng nối nhau bằng ký tự tab <w:tab/>, vị trí dừng tab
  // (tab stop) đặt trên đoạn văn tại các mốc bằng nhau của chiều rộng
  // nội dung dùng được — giáo viên sửa/thêm bớt phương án trong Word
  // dễ hơn hẳn so với ô bảng. Chỉ gọi khi mọi phương án của dòng đều
  // nằm gọn trong một đoạn (không có công thức hiển thị / hình / TikZ
  // buộc tách đoạn); phép chọn số cột theo bề rộng (chooseOptionColumns)
  // bảo đảm nội dung không tràn qua mốc tab tiếp theo nên cột không lệch.
  // Nội dung trong dòng của MỘT phương án (nhãn đậm + chữ/công thức
  // trong dòng). Trả null khi phương án chứa công thức hiển thị, hình
  // ảnh hoặc hình TikZ — những thứ đó buộc tách đoạn riêng, không dồn
  // lên dòng tab được; người gọi hạ xuống mỗi phương án một dòng.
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
    const shown = row.shownOptions;
    if (row.questionType === "multiple_choice" && shown.length) {
      const maxWidth = Math.max(...shown.map((option) => this.measurer.measureWidthPx(option)));
      const columns = chooseOptionColumns(maxWidth);
      const labelled = shown.map((option, optionIndex) => ({ option, label: `${OPTION_LETTERS[optionIndex] ?? ""}.` }));
      // Canh cột bằng TAB thay cho bảng: 4 cột → một dòng, tab stop ở
      // 1/4, 2/4, 3/4 bề rộng nội dung; 2 cột → hai dòng, tab stop ở
      // 1/2. Dòng nào không dồn được (phương án chứa hình/công thức
      // hiển thị) thì hạ xuống mỗi phương án một dòng thường.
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

  buildDocument(meta: { title: string; grade: string; durationMinutes: number; versionCode: string }, sections: WordSection[], includeAnswers: boolean): WordBuildParts {
    const body: string[] = [];
    body.push(paragraph(textRun(meta.title, { bold: true, sizeHalfPt: 34 }), { align: "center", after: 40 }));
    body.push(paragraph(textRun(`${meta.grade} — Thời gian: ${meta.durationMinutes} phút — Mã đề: `) + textRun(meta.versionCode, { bold: true }), { align: "center", after: 120 }));
    body.push(paragraph(textRun("Họ và tên: …………………………………………………………") + textRun("\t") + textRun("Lớp: ……………"), { after: 160 }));

    for (const section of sections) {
      body.push(paragraph(textRun(section.title, { bold: true, sizeHalfPt: 27 }), { before: 200, after: 100 }));
      section.rows.forEach((row, index) => {
        body.push(...this.questionBlocks(row, index));
      });
    }

    if (includeAnswers) {
      body.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
      body.push(paragraph(textRun(`Đáp án và lời giải — Mã đề ${meta.versionCode}`, { bold: true, sizeHalfPt: 30 }), { before: 0, after: 140 }));
      for (const section of sections) {
        body.push(paragraph(textRun(section.title, { bold: true, sizeHalfPt: 25 }), { before: 160, after: 80 }));
        section.rows.forEach((row, index) => {
          const answerRuns = textRun(`Câu ${index + 1}. `, { bold: true }) + textRun("Đáp án: ", { bold: true }) + this.inlineRuns(row.answerText);
          body.push(paragraph(answerRuns, { after: 40 }));
          if (row.explanationTex.trim()) {
            body.push(...this.contentParagraphs(row.explanationTex, textRun("Lời giải: ", { bold: true })));
          }
        });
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

  // Các đoạn trong dòng của một chuỗi TeX (dùng cho đáp án trả lời ngắn,
  // nơi đáp án có thể chứa công thức $...$).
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


const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="webp" ContentType="image/webp"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
