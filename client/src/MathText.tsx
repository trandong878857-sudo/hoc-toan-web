import { Fragment, useMemo, type ReactNode } from "react";
import { TikzFigure } from "./TikzFigure";
import { findTabularBlocks, parseTabularBlock, stripLayoutCommands, type TexTable, type TexTableCell } from "./texTable";
import katex from "katex";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";

interface MathSegment {
  kind: "text" | "math" | "image" | "tikz" | "table";
  value: string;
  display: boolean;
  alt?: string;
  table?: TexTable;
}

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const mathJaxDocument = mathjax.document("", {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: "local" }),
});

const nakedCommand = /\\(?:displaystyle|d?frac|tfrac|sqrt|sin|cos|tan|cot|log|ln|lim|sum|prod|int|vec|overline|underline|widehat|widetilde|mathbb|mathcal|mathrm|mathbf|operatorname|infty|alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|Sigma|phi|varphi|omega|Omega|leq|geq|neq|approx|times|cdot|pm|mp|in|notin|subset|subseteq|cup|cap|parallel|equiv|perp|big|Big|bigg|Bigg|left|right|to|rightarrow|leftarrow|Rightarrow|Leftrightarrow|forall|exists|varnothing|emptyset|angle|triangle|begin)\b/g;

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
  nakedCommand.lastIndex = 0;
  let match = nakedCommand.exec(value);
  while (match) {
    let start = match.index;
    // Nếu ngay trước lệnh quan hệ (\parallel, \equiv, \perp, \in, \notin, \subset, \leq, \geq, \neq, \approx, \to)
    // có 1 ký hiệu biến đơn (vd: "d \parallel c") thì gộp luôn biến đó vào cùng công thức toán.
    if (/^\\(?:parallel|equiv|perp|in|notin|subset|subseteq|cup|cap|leq|geq|neq|approx|to|rightarrow|Rightarrow|Leftrightarrow|cdot|times)\b/.test(match[0])) {
      const before = value.slice(cursor, start);
      const leadVar = /(?:^|[\s(])([A-Za-z](?:_[A-Za-z0-9]|\^[A-Za-z0-9])?\s*)$/.exec(before);
      if (leadVar?.[1]) {
        start -= leadVar[1].length;
      }
    }
    if (start > cursor) segments.push({ kind: "text", value: value.slice(cursor, start), display: false });

    let end = nakedCommand.lastIndex;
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
        const command = value.slice(end).match(/^\\[A-Za-z]+|^\\[,;:! ]/u)?.[0];
        if (command) { end += command.length; continue; }
      }
      if (char === " ") {
        // Tiếp nối khi sau khoảng trắng vẫn là lệnh toán hoặc toán tử / biến đơn (vd: "\parallel c", "\lim_{x\to 1} \frac{...}{...}")
        const rest = value.slice(end + 1);
        if (/^(?:\\[A-Za-z]+|[=+\-*/<>|()[\]]|[A-Za-z0-9](?:[_^](?:\{[^{}]+\}|[A-Za-z0-9]))?(?=$|[\s.,;:?!)=+\-*/<>]))/.test(rest)) {
          end += 1;
          continue;
        }
        break;
      }
      if (/[=+\-*/<>()[\]|]/.test(char ?? "")) { end += 1; continue; }
      if (!sawGroup && /[A-Za-z0-9]/u.test(char ?? "")) { end += 1; continue; }
      if (sawGroup && /[A-Za-z0-9]/u.test(char ?? "") && /[\s=+\-*/<>()[\]]$/.test(value.slice(start, end))) { end += 1; continue; }
      break;
    }
    while (end > start && /\s/.test(value[end - 1] ?? "")) end -= 1;
    const candidate = value.slice(start, end);
    segments.push({ kind: "math", value: candidate, display: candidate.includes("\\begin") });
    cursor = end;
    nakedCommand.lastIndex = end;
    match = nakedCommand.exec(value);
  }
  if (cursor < value.length) segments.push({ kind: "text", value: value.slice(cursor), display: false });
  return segments.length ? segments : [{ kind: "text", value, display: false }];
}

const TIKZ_BLOCK = /@@TIKZ@@([\s\S]*?)@@\/TIKZ@@/g;

// Tách các khối bảng TeX (\begin{tabular}...\end{tabular}) thành đoạn bảng
// riêng để vẽ thành <table> thật; phần chữ/công thức còn lại đi đường cũ.
// Chạy SAU khi tách TikZ và TRƯỚC parseTeXInline để nội dung bảng không
// bao giờ bị bộ tách công thức trần (naked math) xé vụn thành `\hline`,
// `\multirow`... như trước đây.
function splitTabularBlocks(value: string): MathSegment[] {
  const blocks = findTabularBlocks(value);
  if (blocks.length === 0) return parseTeXInline(value);
  const segments: MathSegment[] = [];
  let last = 0;
  for (const block of blocks) {
    if (block.start > last) segments.push(...parseTeXInline(value.slice(last, block.start)));
    const table = parseTabularBlock(block);
    if (table) segments.push({ kind: "table", value: "", display: true, table });
    else segments.push(...parseTeXInline(value.slice(block.start, block.end)));
    last = block.end;
  }
  if (last < value.length) segments.push(...parseTeXInline(value.slice(last)));
  return segments.length ? segments : [{ kind: "text", value, display: false }];
}

// Lệnh \dapAn{...} (đáp án trả lời ngắn trong nguồn TeX) chỉ là mốc để máy
// chủ tách đáp án — không bao giờ hiện cho người xem. Đề nhập từ file .tex
// thường giữ lại vỏ rỗng "\dapAn{}" ở cuối đề sau khi đáp án đã tách sang
// answer_tex, nên gỡ nó khi hiển thị (cả trong đề, phương án, lời giải).
function stripDapAn(value: string): string {
  let out = "";
  let cursor = 0;
  while (true) {
    const at = value.indexOf("\\dapAn", cursor);
    if (at < 0) { out += value.slice(cursor); break; }
    out += value.slice(cursor, at);
    let end = at + "\\dapAn".length;
    while (end < value.length && /\s/.test(value[end] ?? "")) end += 1;
    if (value[end] === "{") {
      let depth = 0;
      let i = end;
      let closed = false;
      while (i < value.length) {
        if (value[i] === "{") depth += 1;
        else if (value[i] === "}") { depth -= 1; if (depth === 0) { i += 1; closed = true; break; } }
        i += 1;
      }
      // Không tìm thấy "}" đóng (nguồn TeX lỗi): để nguyên văn bản gốc
      // từ "\dapAn" trở đi, không gỡ gì — tránh nuốt toàn bộ phần còn
      // lại của câu.
      if (!closed) { out += value.slice(at); return out; }
      end = i;
    }
    cursor = end;
  }
  return out;
}

// Tách các khối hình TikZ (mốc @@TIKZ@@ do máy chủ chèn khi nhập nguồn TeX,
// hoặc giáo viên tự dán \begin{tikzpicture}...\end{tikzpicture}) thành đoạn
// riêng để vẽ lại thành hình; phần chữ/công thức còn lại đi đường cũ.
function splitTikzBlocks(value: string, allowTables = true): MathSegment[] {
  value = stripDapAn(value);
  // Văn bản thường: qua bước tách bảng trước rồi mới tách công thức trong
  // dòng. Trong ô bảng, MathText được gọi với allowTables=false để bảng
  // lồng trong ô (nếu có) hiện thành chữ thường, không đệ quy thành bảng.
  const parseText = (text: string) => (allowTables ? splitTabularBlocks(text) : parseTeXInline(text));
  const segments: MathSegment[] = [];
  let last = 0;
  for (const match of value.matchAll(TIKZ_BLOCK)) {
    const at = match.index ?? 0;
    if (at > last) segments.push(...parseText(value.slice(last, at)));
    segments.push({ kind: "tikz", value: (match[1] ?? "").trim(), display: true });
    last = at + match[0].length;
  }
  // Hình TikZ dán thẳng không qua mốc của máy chủ.
  let rest = value.slice(last);
  const direct = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;
  let dLast = 0;
  let dMatch: RegExpExecArray | null;
  let found = false;
  while ((dMatch = direct.exec(rest)) !== null) {
    found = true;
    if (dMatch.index > dLast) segments.push(...parseText(rest.slice(dLast, dMatch.index)));
    segments.push({ kind: "tikz", value: dMatch[0].trim(), display: true });
    dLast = dMatch.index + dMatch[0].length;
  }
  if (found) rest = rest.slice(dLast);
  if (rest) segments.push(...parseText(rest));
  return segments.length ? segments : [{ kind: "text", value, display: false }];
}

function parseTeXInline(value: string): MathSegment[] {
  // Lệnh trình bày TeX (\begin{center}, \centering, \small, ...) là no-op
  // khi xem online - bỏ trước khi tách công thức để chúng không hiện thành
  // chữ thường. TikZ và tabular đã được tách ra trước nên không bị ảnh
  // hưởng (lệnh \small... bên trong hình TikZ vẫn nguyên).
  value = stripLayoutCommands(value);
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

function renderWithMathJax(value: string, display: boolean) {
  const node = mathJaxDocument.convert(value, { display });
  return adaptor.outerHTML(node);
}

function RenderedFormula({ value, display }: { value: string; display: boolean }) {
  const rendered = useMemo(() => {
    try {
      return {
        engine: "katex",
        html: katex.renderToString(value, {
          displayMode: display,
          throwOnError: true,
          strict: "warn",
          trust: false,
          output: "htmlAndMathml",
        }),
      } as const;
    } catch {
      try {
        return { engine: "mathjax", html: renderWithMathJax(value, display) } as const;
      } catch {
        return { engine: "plain", html: "" } as const;
      }
    }
  }, [display, value]);

  if (rendered.engine === "plain") return <code className="tex-unrendered">{value}</code>;
  return <span className={`math-formula ${display ? "display" : "inline"}`} data-math-engine={rendered.engine} dangerouslySetInnerHTML={{ __html: rendered.html }} />;
}

const INLINE_MD = /(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(`[^`\n]+`)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;

// Định dạng Markdown trong dòng cho phần văn bản thường: **đậm**, *nghiêng*, `code`, [chữ](liên kết).
// Thêm hai quy ước TeX ở chế độ văn bản: \\ là ngắt dòng (hiện thành <br/>),
// \textit{...}/\emph{...} thành nghiêng, \textbf{...} thành đậm — đề thi
// trong file .tex ngắt dòng thơ/văn bằng \\ và in nghiêng bằng \textit.
function InlineText({ value }: { value: string }) {
  const nodes = useMemo<ReactNode[]>(() => {
    const parts: ReactNode[] = [];
    let key = 0;
    const pushMarkdown = (text: string) => {
      let last = 0;
      for (const match of text.matchAll(INLINE_MD)) {
        const index = match.index ?? 0;
        if (index > last) parts.push(text.slice(last, index));
        const token = match[0];
        if (match[1]) parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
        else if (match[2]) parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
        else if (match[3]) parts.push(<code key={key++} className="tex-code">{token.slice(1, -1)}</code>);
        else if (match[4]) {
          const closeBracket = token.indexOf("](");
          parts.push(<a key={key++} href={token.slice(closeBracket + 2, -1)} target="_blank" rel="noreferrer">{token.slice(1, closeBracket)}</a>);
        }
        last = index + token.length;
      }
      if (last < text.length) parts.push(text.slice(last));
    };
    value.split("\\\\").forEach((chunk, chunkIndex) => {
      if (chunkIndex > 0) parts.push(<br key={`br-${chunkIndex}`} />);
      const converted = chunk
        .replace(/\\textit\{([^{}]*)\}/g, "*$1*")
        .replace(/\\emph\{([^{}]*)\}/g, "*$1*")
        .replace(/\\textbf\{([^{}]*)\}/g, "**$1**");
      pushMarkdown(converted);
    });
    return parts;
  }, [value]);
  return <Fragment>{nodes}</Fragment>;
}

function TexTableView({ table }: { table: TexTable }) {
  if (table.rows.length === 0) return null;
  const renderCell = (cell: TexTableCell, key: number, header: boolean) => {
    const props = {
      colSpan: cell.colspan > 1 ? cell.colspan : undefined,
      rowSpan: cell.rowspan > 1 ? cell.rowspan : undefined,
      className: `tex-align-${cell.align}`,
    };
    // Nội dung ô đi qua MathText nhưng tắt tách bảng (allowTables=false)
    // để bảng lồng trong ô (nếu có) hiện thành chữ thường, không đệ quy.
    // Ô có cờ bold (cả ô là **...** ôm công thức toán — dấu ** đã được
    // gỡ ở parser vì MathText không vẽ được đậm ôm công thức) thì bọc
    // <strong> ở ngoài.
    const inner = <MathText allowTables={false}>{cell.content}</MathText>;
    const content = cell.bold ? <strong>{inner}</strong> : inner;
    return header ? <th key={key} {...props}>{content}</th> : <td key={key} {...props}>{content}</td>;
  };
  const [first, ...rest] = table.rows;
  return (
    <div className="tex-table-wrap">
      <table className="tex-table">
        {first && (
          <thead>
            <tr>{first.cells.map((cell, index) => renderCell(cell, index, true))}</tr>
          </thead>
        )}
        <tbody>
          {rest.map((row, rowIndex) => (
            <tr key={rowIndex}>{row.cells.map((cell, index) => renderCell(cell, index, false))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MathText({ children, className = "", allowTables = true }: { children: string; className?: string; allowTables?: boolean }) {
  const segments = useMemo(() => splitTikzBlocks(children, allowTables), [children, allowTables]);
  return <span className={`tex-content ${className}`.trim()}>{segments.map((segment, index) => segment.kind === "math" ? <RenderedFormula key={`${index}-${segment.value}`} value={segment.value} display={segment.display} /> : segment.kind === "tikz" ? <TikzFigure key={`${index}-tikz`} code={segment.value} renderLabel={(text) => <MathText>{text}</MathText>} /> : segment.kind === "table" && segment.table ? <TexTableView key={`${index}-table`} table={segment.table} /> : segment.kind === "image" ? <span key={`${index}-${segment.value}`} className="tex-image"><img src={segment.value} alt={segment.alt ?? ""} loading="lazy" /></span> : <InlineText key={`${index}-${segment.value}`} value={segment.value} />)}</span>;
}
