// Dựng HTML bản in (để chuyển PDF) từ nội dung TeX của ngân hàng đề, phía máy chủ.
// Phần tách đoạn (văn bản / công thức / hình TikZ / ảnh) chép nguyên từ
// client/src/MathText.tsx để bản in khớp cách app hiển thị: cùng quy tắc nhận
// diện $...$, $$...$$, lệnh TeX trần, mốc @@TIKZ@@ và ảnh Markdown. Công thức
// được MathJax kết xuất thành file SVG (LibreOffice nhúng SVG qua <img> tốt,
// SVG nội tuyến thì bị bỏ), hình TikZ vẽ lại bằng server/src/tikz.ts.

import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { tikzToSvg } from "./tikz";

export interface MathSegment {
  kind: "text" | "math" | "image" | "tikz";
  value: string;
  display: boolean;
  alt?: string;
}

// Bộ tách đoạn dùng chung cho bản Word (server/src/docx.ts): cùng quy tắc
// nhận diện $...$, $$...$$, lệnh TeX trần, mốc @@TIKZ@@ và ảnh Markdown
// như bản in PDF ở dưới, để hai bản xuất không bao giờ lệch nhau về thứ
// tự đoạn/công thức/hình.
export function parseTexSegments(value: string): MathSegment[] {
  return splitTikzBlocks(value);
}

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const mathJaxDocument = mathjax.document("", {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: "local" }),
});

const nakedCommand = /\\(?:d?frac|tfrac|sqrt|sin|cos|tan|cot|log|ln|lim|sum|prod|int|vec|overline|underline|mathbb|mathcal|mathrm|mathbf|operatorname|infty|alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|Sigma|phi|varphi|omega|Omega|leq|geq|neq|approx|times|cdot|pm|mp|in|notin|subset|subseteq|cup|cap|Rightarrow|Leftrightarrow|begin)\b/g;

function isEscaped(value: string, index: number) {
  let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor -= 1) slashes += 1;
  return slashes % 2 === 1;
}

function findClosing(value: string, from: number, closing: string) {
  for (let cursor = from; cursor <= value.length - closing.length; cursor += 1) {
    if (value.startsWith(closing, cursor) && !isEscaped(value, cursor)) return cursor;
  }
  return -1;
}

function splitNakedMath(value: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let cursor = 0;
  while (cursor < value.length) {
    // Tìm lệnh TeX trần tiếp theo từ vị trí cursor (matchAll thay cho exec —
    // bản phía máy chủ tránh dùng API trùng tên với subprocess).
    const found = value.slice(cursor).matchAll(new RegExp(nakedCommand.source, "g")).next();
    if (found.done) break;
    const match = found.value;
    const start = cursor + (match.index ?? 0);
    if (start > cursor) segments.push({ kind: "text", value: value.slice(cursor, start), display: false });

    let end = start + match[0].length;
    let depth = 0;
    let sawGroup = false;
    while (end < value.length) {
      const char = value[end];
      if (char === "{") { depth += 1; sawGroup = true; end += 1; continue; }
      if (char === "}") { depth = Math.max(0, depth - 1); end += 1; continue; }
      if (depth > 0) { end += 1; continue; }
      if (char === "_" || char === "^") {
        end += 1;
        if (value[end] === "{") continue;
        if (end < value.length) end += 1;
        continue;
      }
      if (char === "\\") {
        const command = value.slice(end).match(/^\\[A-Za-z]+/u)?.[0];
        if (command) { end += command.length; continue; }
      }
      if (!sawGroup && /[A-Za-z0-9]/u.test(char ?? "")) { end += 1; continue; }
      break;
    }
    const candidate = value.slice(start, end);
    segments.push({ kind: "math", value: candidate, display: candidate.includes("\\begin"), });
    cursor = end;
  }
  if (cursor < value.length) segments.push({ kind: "text", value: value.slice(cursor), display: false });
  return segments.length ? segments : [{ kind: "text", value, display: false }];
}

const TIKZ_BLOCK = /@@TIKZ@@([\s\S]*?)@@\/TIKZ@@/g;

// Tách các khối hình TikZ (mốc @@TIKZ@@ do máy chủ chèn khi nhập nguồn TeX,
// hoặc giáo viên tự dán \begin{tikzpicture}...\end{tikzpicture}) thành đoạn
// riêng để vẽ lại thành hình; phần chữ/công thức còn lại đi đường cũ.
function splitTikzBlocks(value: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let last = 0;
  for (const match of value.matchAll(TIKZ_BLOCK)) {
    const at = match.index ?? 0;
    if (at > last) segments.push(...parseTeXInline(value.slice(last, at)));
    segments.push({ kind: "tikz", value: (match[1] ?? "").trim(), display: true });
    last = at + match[0].length;
  }
  // Hình TikZ dán thẳng không qua mốc của máy chủ.
  let rest = value.slice(last);
  const direct = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;
  let dLast = 0;
  let found = false;
  for (const dMatch of rest.matchAll(direct)) {
    found = true;
    const at = dMatch.index ?? 0;
    if (at > dLast) segments.push(...parseTeXInline(rest.slice(dLast, at)));
    segments.push({ kind: "tikz", value: dMatch[0].trim(), display: true });
    dLast = at + dMatch[0].length;
  }
  if (found) rest = rest.slice(dLast);
  if (rest) segments.push(...parseTeXInline(rest));
  return segments.length ? segments : [{ kind: "text", value, display: false }];
}

function parseTeXInline(value: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let cursor = 0;
  let textStart = 0;

  const flushText = (end: number) => {
    if (end <= textStart) return;
    segments.push(...splitNakedMath(value.slice(textStart, end)));
  };

  while (cursor < value.length) {
    // Ảnh Markdown kiểu MathExchange: ![chú thích](địa chỉ) — hiện thành hình riêng một dòng.
    if (value.startsWith("![", cursor)) {
      const mid = value.indexOf("](", cursor + 2);
      const endParen = mid >= 0 ? value.indexOf(")", mid + 2) : -1;
      if (mid >= 0 && endParen > mid + 2) {
        flushText(cursor);
        segments.push({ kind: "image", value: value.slice(mid + 2, endParen), alt: value.slice(cursor + 2, mid), display: true });
        cursor = endParen + 1;
        textStart = cursor;
        continue;
      }
    }
    let opening = "";
    let closing = "";
    let display = false;
    if (value.startsWith("$$", cursor) && !isEscaped(value, cursor)) { opening = "$$"; closing = "$$"; display = true; }
    else if (value.startsWith("\\[", cursor)) { opening = "\\["; closing = "\\]"; display = true; }
    else if (value.startsWith("\\(", cursor)) { opening = "\\("; closing = "\\)"; }
    else if (value[cursor] === "$" && !isEscaped(value, cursor)) { opening = "$"; closing = "$"; }

    if (!opening) { cursor += 1; continue; }
    const closeAt = findClosing(value, cursor + opening.length, closing);
    if (closeAt < 0) { cursor += opening.length; continue; }
    flushText(cursor);
    segments.push({ kind: "math", value: value.slice(cursor + opening.length, closeAt), display });
    cursor = closeAt + closing.length;
    textStart = cursor;
  }
  flushText(value.length);
  return segments.length ? segments : [{ kind: "text", value, display: false }];
}

// ===== Kết xuất sang HTML bản in =====

export interface PrintAsset { name: string; content: string }
export interface PrintRemoteImage { token: string; url: string }

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// 1ex trong SVG của MathJax ở cỡ chữ thân bài 12.5pt ≈ 8.4px — công thức in
// ra đúng tỉ lệ với chữ xung quanh (sai lệch nhỏ theo font là chấp nhận được).
const EX_PX = 8.4;

function exAttr(svg: string, attr: string): number | null {
  const match = svg.match(new RegExp(`${attr}="([\\d.]+)ex"`));
  return match?.[1] ? Number(match[1]) : null;
}

// Markdown trong dòng cho phần văn bản thường, cùng quy tắc với bản hiển thị:
// **đậm**, *nghiêng*, `code`, [chữ](liên kết) — liên kết in ra chỉ giữ chữ.
function inlineTextHtml(value: string): string {
  const pattern = /(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(`[^`\n]+`)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let out = "";
  let last = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) out += escapeHtml(value.slice(last, index));
    const token = match[0];
    if (match[1]) out += `<b>${escapeHtml(token.slice(2, -2))}</b>`;
    else if (match[2]) out += `<i>${escapeHtml(token.slice(1, -1))}</i>`;
    else if (match[3]) out += `<code>${escapeHtml(token.slice(1, -1))}</code>`;
    else if (match[4]) out += escapeHtml(token.slice(1, token.indexOf("](")));
    last = index + token.length;
  }
  if (last < value.length) out += escapeHtml(value.slice(last));
  return out.replace(/\n/g, "<br/>");
}

// Bộ kết xuất một tài liệu in: mỗi công thức/hình thành một file SVG riêng,
// HTML chỉ tham chiếu bằng <img src="tên-file"> vì LibreOffice bỏ SVG nội
// tuyến nhưng nhúng SVG dạng ảnh ngoài rất tốt. Ảnh ngân hàng đề (URL blob)
// được khai báo ở remoteImages để tầng privileged tải về cùng thư mục.
// Bề rộng một ký tự chữ thường (px) ở cỡ chữ in 12.5pt — dùng để ƯỚC LƯỢNG
// bề rộng hiển thị của phần văn bản trong một phương án. Công thức toán
// không ước lượng: bề rộng lấy đúng từ SVG MathJax sẽ in ra (xem
// measureWidthPx), nên phần ước lượng này chỉ là phần phụ nhỏ.
function textWidthPx(text: string): number {
  const printable = text
    .replace(/\[([^\]\n]*)\]\((?:https?:\/\/|mailto:)[^)\s]+\)/g, "$1")
    .replace(/[*`]/g, "");
  let width = 0;
  for (const char of printable) {
    if (char === " " || char === "\n" || char === "\t") width += 4.5;
    else if ("ilj.,:;!'|()[]".includes(char)) width += 4.2;
    else if ("mwMW".includes(char)) width += 13;
    else if (char >= "A" && char <= "Z") width += 10.5;
    else width += 8.4;
  }
  return width;
}

// Bề rộng dành cho nhãn "A." đứng trước mỗi phương án trong bản PDF.
export const OPTION_LABEL_PX = 20;
// Ngân sách bề rộng TỔNG (nội dung phương án + nhãn) cho một ô: trang A4
// lề 1,8cm mỗi bên → vùng in ≈ 657px; bảng phương án thụt vào 18px còn
// ≈ 639px, mỗi ô lại chừa padding phải 12px. 4 cột → mỗi ô ≈ 148px;
// 2 cột → mỗi ô ≈ 312px (kèm một khoảng đệm nhỏ cho sai lệch font).
const FOUR_COLUMN_CELL_PX = 148;
const TWO_COLUMN_CELL_PX = 312;

// Chọn cách xếp phương án trắc nghiệm theo bề rộng hiển thị THẬT của
// phương án dài nhất trong câu: vừa một phần tư trang → 4 phương án trên
// một hàng; vừa nửa trang → 2 + 2 (A, B hàng trên — C, D hàng dưới);
// dài hơn nữa → mỗi phương án một dòng. Cùng quy tắc mà môi trường tasks
// của bản .tex áp dụng, nhưng đo bằng bề rộng in thật thay vì đếm ký tự.
export function chooseOptionColumns(maxOptionWidthPx: number): 1 | 2 | 4 {
  if (maxOptionWidthPx + OPTION_LABEL_PX <= FOUR_COLUMN_CELL_PX) return 4;
  if (maxOptionWidthPx + OPTION_LABEL_PX <= TWO_COLUMN_CELL_PX) return 2;
  return 1;
}

export class PrintRenderer {
  assets: PrintAsset[] = [];
  remoteImages: PrintRemoteImage[] = [];
  private mathSeq = 0;
  private tikzSeq = 0;
  private imageSeq = 0;
  private mathCache = new Map<string, { html: string; widthPx: number | null }>();

  private mathSvg(tex: string, display: boolean): { html: string; widthPx: number | null } {
    const cacheKey = `${display ? "d" : "i"}:${tex}`;
    const cached = this.mathCache.get(cacheKey);
    if (cached) return cached;
    let result: { html: string; widthPx: number | null };
    try {
      const node = mathJaxDocument.convert(tex, { display });
      const outer = adaptor.outerHTML(node);
      const svgMatch = outer.match(/<svg[\s\S]*<\/svg>/);
      if (!svgMatch) throw new Error("no svg");
      const rawSvg = svgMatch[0];
      const width = Math.max(4, Math.round((exAttr(rawSvg, "width") ?? 1) * EX_PX));
      const height = Math.max(4, Math.round((exAttr(rawSvg, "height") ?? 1) * EX_PX));
      // LibreOffice không hiểu đơn vị "ex" ở thẻ gốc SVG nên công thức sẽ
      // tàng hình: chuẩn hoá width/height của file SVG sang px (cùng tỉ lệ
      // với thẻ <img> tham chiếu tới nó) trước khi lưu thành file riêng.
      const svg = rawSvg.replace(/<svg([^>]*)>/, (_whole, attrs: string) => {
        const cleaned = attrs
          .replace(/\s*width="[\d.]+ex"/, "")
          .replace(/\s*height="[\d.]+ex"/, "")
          .replace(/\s*style="[^"]*"/, "")
          .replace(/\s*xmlns="[^"]*"/g, "");
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"${cleaned}>`;
      });
      const name = `m${this.mathSeq}.svg`;
      this.mathSeq += 1;
      this.assets.push({ name, content: svg });
      const valign = rawSvg.match(/vertical-align:\s*(-?[\d.]+)ex/);
      const valignPx = valign?.[1] ? Math.round(Number(valign[1]) * EX_PX) : 0;
      const html = display
        ? `<span class="display-math"><img src="${name}" width="${width}" height="${height}" alt=""/></span>`
        : `<img src="${name}" width="${width}" height="${height}" style="vertical-align:${valignPx}px" alt=""/>`;
      result = { html, widthPx: width };
    } catch {
      result = { html: `<code>${escapeHtml(tex)}</code>`, widthPx: null };
    }
    this.mathCache.set(cacheKey, result);
    return result;
  }

  private mathImg(tex: string, display: boolean): string {
    return this.mathSvg(tex, display).html;
  }

  // Bề rộng hiển thị (px, ở cỡ chữ in) của một đoạn TeX — đo THẬT phần công
  // thức bằng chính SVG MathJax dùng để in, cộng ước lượng phần chữ
  // thường. Trả về Infinity khi đoạn chứa hình (TikZ/ảnh: luôn chiếm cả
  // một khối riêng) hoặc công thức không kết xuất được, để phía gọi xếp
  // phương án đó thành dòng riêng thay vì ép vào cột hẹp.
  measureWidthPx(tex: string): number {
    if (tex.includes("@@TIKZ@@") || tex.includes("\\begin{tikzpicture}")) return Number.POSITIVE_INFINITY;
    let width = 0;
    for (const segment of parseTeXInline(tex)) {
      if (segment.kind === "math") {
        if (segment.display) return Number.POSITIVE_INFINITY;
        const { widthPx } = this.mathSvg(segment.value, false);
        if (widthPx === null) return Number.POSITIVE_INFINITY;
        width += widthPx;
      } else if (segment.kind === "image" || segment.kind === "tikz") {
        return Number.POSITIVE_INFINITY;
      } else {
        width += textWidthPx(segment.value);
      }
    }
    return width;
  }

  private tikzImg(code: string): string {
    const svg = tikzToSvg(code);
    // Hình chưa dựng lại đúng được (kể cả nhãn chứa lệnh chưa chuyển được
    // thành chữ in thường): hiện ghi chú kèm MÃ TIKZ GỐC ngay tại chỗ —
    // tuyệt đối không xuất một hình sai một cách im lặng.
    if (!svg) return `<p class="figure-note">[Hình vẽ chưa được hỗ trợ đầy đủ trong bản PDF này — mã TikZ gốc được in ngay bên dưới để đối chiếu; bản .tex của đề chứa hình gốc đầy đủ.]</p><pre class="tikz-source">${escapeHtml(code)}</pre>`;
    const name = `t${this.tikzSeq}.svg`;
    this.tikzSeq += 1;
    this.assets.push({ name, content: svg });
    const width = Number(svg.match(/width="(\d+)"/)?.[1] ?? 320);
    const height = Number(svg.match(/height="(\d+)"/)?.[1] ?? 200);
    const scaledWidth = Math.min(width, 460);
    const scaledHeight = Math.round((height * scaledWidth) / Math.max(1, width));
    return `<span class="figure"><img src="${name}" width="${scaledWidth}" height="${scaledHeight}" alt=""/></span>`;
  }

  private bankImg(url: string, alt: string): string {
    const token = `bankimg${this.imageSeq}`;
    this.imageSeq += 1;
    this.remoteImages.push({ token, url });
    return `<span class="figure"><img src="${token}" alt="${escapeHtml(alt)}" style="max-width:460px"/></span>`;
  }

  // Chuyển một đoạn nội dung TeX (đề bài / phương án / lời giải) thành HTML.
  texToHtml(tex: string): string {
    const segments = splitTikzBlocks(tex);
    const parts = segments.map((segment) => {
      if (segment.kind === "math") return { kind: segment.display ? "math-display" : "math-inline", html: this.mathImg(segment.value, segment.display), raw: segment.value };
      if (segment.kind === "tikz") return { kind: "tikz", html: this.tikzImg(segment.value), raw: segment.value };
      if (segment.kind === "image") return { kind: "image", html: this.bankImg(segment.value, segment.alt ?? ""), raw: segment.value };
      return { kind: "text", html: inlineTextHtml(segment.value), raw: segment.value };
    });
    // Dấu câu mồ côi: quy tắc soạn đề của giáo viên đặt dấu chấm NGOÀI công
    // thức ở cuối mỗi phương án ($...$.). Nếu đoạn chữ bắt đầu bằng dấu câu
    // đứng ngay sau một công thức trong dòng, dấu câu đó bị ngắt xuống dòng
    // một mình khi dòng hết chỗ. Gắn chặt cụm "công thức + dấu câu" trong
    // một span không ngắt dòng để chúng luôn đi cùng nhau.
    const out: string[] = [];
    let prevKind = "";
    for (const part of parts) {
      if (part.kind === "text" && prevKind === "math-inline" && out.length) {
        const lead = part.raw.match(/^\s*[.,;:!?…%)\]]+/);
        if (lead) {
          out[out.length - 1] = `<span class="nb">${out[out.length - 1]}${inlineTextHtml(lead[0])}</span>`;
          const rest = inlineTextHtml(part.raw.slice(lead[0].length));
          if (rest) out.push(rest);
          prevKind = "text";
          continue;
        }
      }
      out.push(part.html);
      prevKind = part.kind;
    }
    return out.join("");
  }
}
