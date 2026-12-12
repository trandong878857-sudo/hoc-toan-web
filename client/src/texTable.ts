// TeX tabular -> structured table, pure functions (no React) so it can be
// unit-tested with bun in Node.
//
// Why this exists: exam sources store shared data tables as raw LaTeX
// tabular (e.g. the V-ACT questions 65-72, 79-81). The online renderer had
// no tabular handling: `\begin{tabular}` was caught by the naked-math
// splitter, KaTeX/MathJax both failed on it, and students saw literal
// `\hline`, `\multirow`, `\multicolumn`, `\parbox` text plus black bars
// where `\begin{center}` / `\begin{tabular}{...}` were. PDF/Word export is
// untouched (pdflatex handles tabular natively); this is online-only.
//
// TeX the parser understands (enough for real exam sources):
// - column spec letters c/l/r, `|` borders, `p{...}`, `@{...}`, `>{...}`.
// - `\hline` / `\cline{a-b}` as row separators (rendered as plain borders).
// - `\multirow{n}{w}{content}` -> rowspan, `\multicolumn{n}{spec}{content}`
//   -> colspan + alignment, `\parbox{w}{content}` -> unwrapped content.
// - `&` separators and `\\` row ends OUTSIDE braces; nested braces inside
//   cell content. NOTE: real V-ACT sources separate rows with `\hline` /
//   `\cline` and blank lines, with no `\\` at all - so `\hline`/`\cline`
//   are treated as row breaks, not just decorations.
// - empty cells; cell content with $...$ math and **bold** (rendered by
//   MathText recursively - but never as a nested table).

export type TexAlign = "left" | "center" | "right";

export interface TexTableCell {
  content: string;
  colspan: number;
  rowspan: number;
  align: TexAlign;
  /** True when the whole cell was a **bold** span wrapping math — the
      markers are stripped and the view renders it with <strong>. */
  bold: boolean;
}

export interface TexTableRow {
  cells: TexTableCell[];
}

export interface TexTable {
  columns: number;
  rows: TexTableRow[];
  warnings: string[];
}

export interface TabularBlock {
  /** Index of `\begin{tabular}` in the source text. */
  start: number;
  /** Index just past the matching `\end{tabular}`. */
  end: number;
  /** Raw column spec, e.g. `|c|l|c|c|c|c|`. */
  spec: string;
  /** Raw body between the spec and `\end{tabular}`. */
  body: string;
}

// Layout commands that are no-ops online (sizes, centering, indentation).
// Stripped from plain text AFTER TikZ/tabular extraction, so they never
// show up as literal text. Never applied inside TikZ blocks.
// NOTE: the braced forms (\begin{center} / \end{center}) must NOT use \b
// after the closing brace - `}` followed by whitespace has no word
// boundary, so `\b` would silently fail to match (the command then fell
// through to the naked-math splitter and rendered as a MathJax error).
// Letter commands use a (?![A-Za-z]) guard instead of \b for the same
// reason (\small followed by a letter is a different command).
const LAYOUT_COMMANDS =
  /\\begin\{center\}|\\end\{center\}|\\vspace\*?\{[^{}]*\}|\\hspace\*?\{[^{}]*\}|\\(?:centering|footnotesize|normalsize|noindent|small|large|Large)(?![A-Za-z])/g;

export function stripLayoutCommands(value: string): string {
  return value.replace(LAYOUT_COMMANDS, "");
}

/** Read a `{...}` group starting at `start` (which must point at `{`). */
function readBraced(text: string, start: number): { content: string; end: number } | null {
  if (text[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return { content: text.slice(start + 1, i), end: i + 1 };
    }
  }
  return null;
}

function skipWhitespace(text: string, from: number): number {
  let i = from;
  while (i < text.length && /\s/.test(text[i] ?? "")) i += 1;
  return i;
}

/** Parse a tabular column spec into one alignment per column. */
export function parseColumnSpec(spec: string): TexAlign[] {
  const aligns: TexAlign[] = [];
  let i = 0;
  while (i < spec.length) {
    const ch = spec[i];
    if (ch === "c") { aligns.push("center"); i += 1; continue; }
    if (ch === "l") { aligns.push("left"); i += 1; continue; }
    if (ch === "r") { aligns.push("right"); i += 1; continue; }
    if (ch === "p") {
      // p{width} is one left-aligned column.
      const group = readBraced(spec, skipWhitespace(spec, i + 1));
      aligns.push("left");
      i = group ? group.end : i + 1;
      continue;
    }
    if (ch === "*") {
      // *{n}{inner}: repeat the braced inner spec n times (standard
      // LaTeX column-spec syntax, e.g. |*{10}{c|}). Without this the
      // parser saw one column and dropped every cell past it (seen in
      // CK1 Đề 01 #16: a 20-number table rendered as a single column).
      let cursor = skipWhitespace(spec, i + 1);
      const countGroup = readBraced(spec, cursor);
      if (countGroup) {
        const n = Number.parseInt(countGroup.content.trim(), 10);
        cursor = skipWhitespace(spec, countGroup.end);
        const inner = readBraced(spec, cursor);
        if (inner && Number.isFinite(n) && n > 0 && n <= 100) {
          const innerAligns = parseColumnSpec(inner.content);
          for (let k = 0; k < n; k += 1) aligns.push(...innerAligns);
          i = inner.end;
          continue;
        }
      }
      i += 1;
      continue;
    }
    if (ch === "@" || ch === "!" || ch === ">" || ch === "<") {
      // @{...} / !{...} / >{...} / <{...}: skip the braced argument.
      const group = readBraced(spec, skipWhitespace(spec, i + 1));
      i = group ? group.end : i + 1;
      continue;
    }
    // `|`, whitespace and anything else: not a column.
    i += 1;
  }
  return aligns;
}

/** Find every `\begin{tabular}{spec}...\end{tabular}` block, nesting-aware. */
export function findTabularBlocks(text: string): TabularBlock[] {
  const blocks: TabularBlock[] = [];
  const beginRe = /\\begin\{tabular\}/g;
  let match: RegExpExecArray | null;
  while ((match = beginRe.exec(text)) !== null) {
    const start = match.index;
    let cursor = skipWhitespace(text, start + match[0].length);
    const specGroup = readBraced(text, cursor);
    if (!specGroup) continue;
    // Depth-aware scan for the matching \end{tabular} (a cell may itself
    // contain a nested tabular - it ends the block only at depth 0).
    let depth = 1;
    let end = -1;
    const envRe = /\\(begin|end)\{tabular\}/g;
    envRe.lastIndex = specGroup.end;
    let envMatch: RegExpExecArray | null;
    while ((envMatch = envRe.exec(text)) !== null) {
      if (envMatch[1] === "begin") depth += 1;
      else {
        depth -= 1;
        if (depth === 0) { end = envMatch.index + envMatch[0].length; break; }
      }
    }
    if (end < 0) continue;
    blocks.push({
      start,
      end,
      spec: specGroup.content,
      body: text.slice(specGroup.end, end - "\\end{tabular}".length),
    });
    beginRe.lastIndex = end;
  }
  return blocks;
}

interface ParsedCell {
  content: string;
  colspan: number;
  rowspan: number;
  /** Null means "use the column spec alignment". */
  align: TexAlign | null;
  /** True when the whole cell was a **bold** span wrapping math (see below). */
  bold: boolean;
}

// A nested tabular inside a cell is rendered as plain text, never as a
// nested table: drop its environment markers and row/line commands, keep
// the readable cell text (its `&` / `\\` are then plain text).
function flattenNestedTabular(content: string): string {
  let out = content;
  out = out.replace(/\\begin\{tabular\}\s*\{[^{}]*\}/g, "");
  out = out.replace(/\\end\{tabular\}/g, "");
  out = out.replace(/\\hline\b/g, " ");
  out = out.replace(/\\cline\s*\{[^{}]*\}/g, " ");
  // Row ends of the nested table are meaningless in flat text.
  out = out.replace(/\\\\/g, " ");
  return out;
}

// `\newline` inside a table cell shows up as literal text online (the
// cell renderer only turns `\\` into a line break): convert it to `\\`
// outside math so it renders as a break. Inside math it is left alone
// — a `\\` there would break KaTeX inline math. (Seen in CD01 Q99/Q100/
// Q126 solution tables: 11 occurrences, all in text.)
function replaceNewlineOutsideMath(text: string): string {
  const out: string[] = [];
  let i = 0;
  let mathClose: string | null = null;
  while (i < text.length) {
    if (mathClose) {
      if (text.startsWith(mathClose, i)) {
        out.push(mathClose);
        i += mathClose.length;
        mathClose = null;
        continue;
      }
      if (text[i] === "\\" && i + 1 < text.length) {
        out.push(text.slice(i, i + 2));
        i += 2;
        continue;
      }
      out.push(text[i] ?? "");
      i += 1;
      continue;
    }
    if (text.startsWith("\\$", i)) { out.push("\\$"); i += 2; continue; }
    if (text.startsWith("$$", i) && text.indexOf("$$", i + 2) >= 0) {
      mathClose = "$$"; out.push("$$"); i += 2; continue;
    }
    if (text.startsWith("\\[", i) && text.indexOf("\\]", i + 2) >= 0) {
      mathClose = "\\]"; out.push("\\["); i += 2; continue;
    }
    if (text.startsWith("\\(", i) && text.indexOf("\\)", i + 2) >= 0) {
      mathClose = "\\)"; out.push("\\("); i += 2; continue;
    }
    if (text[i] === "$") {
      const closeAt = findInlineMathClose(text, i + 1);
      if (closeAt >= 0) { mathClose = "$"; out.push("$"); i += 1; continue; }
      out.push("$"); i += 1; continue;
    }
    if (text.startsWith("\\newline", i) && !/[A-Za-z]/.test(text[i + 8] ?? "")) {
      out.push("\\\\");
      i += 8;
      continue;
    }
    out.push(text[i] ?? "");
    i += 1;
  }
  return out.join("");
}

function unwrapCellContent(raw: string): ParsedCell {
  let content = raw.trim();
  let colspan = 1;
  let rowspan = 1;
  let align: TexAlign | null = null;

  // Unwrap \parbox{w}{inner} / \multirow / \multicolumn repeatedly: the
  // fixtures nest them (\multirow{2}{*}{\parbox{2.2cm}{\centering...}}).
  // Loop because \parbox may sit inside \multirow content and vice versa.
  for (let guard = 0; guard < 5; guard += 1) {
    const before = content;
    // Leading layout commands inside the cell (\centering, \small, ...).
    content = stripLayoutCommands(content).trim();
    // \multirow{n}{width}{inner}
    let m = content.match(/^\\multirow\s*\{(\d+)\}/);
    if (m) {
      const n = Number.parseInt(m[1] ?? "1", 10);
      let cursor = skipWhitespace(content, m[0].length);
      const width = readBraced(content, cursor);
      if (width) {
        cursor = skipWhitespace(content, width.end);
        const inner = readBraced(content, cursor);
        if (inner) {
          rowspan = Number.isFinite(n) && n > 0 ? n : 1;
          content = inner.content.trim();
          continue;
        }
      }
    }
    // \multicolumn{n}{spec}{inner}
    m = content.match(/^\\multicolumn\s*\{(\d+)\}/);
    if (m) {
      const n = Number.parseInt(m[1] ?? "1", 10);
      let cursor = skipWhitespace(content, m[0].length);
      const spec = readBraced(content, cursor);
      if (spec) {
        cursor = skipWhitespace(content, spec.end);
        const inner = readBraced(content, cursor);
        if (inner) {
          colspan = Number.isFinite(n) && n > 0 ? n : 1;
          const specAlign = parseColumnSpec(spec.content)[0];
          if (specAlign) align = specAlign;
          content = inner.content.trim();
          continue;
        }
      }
    }
    // \parbox{width}{inner}
    m = content.match(/^\\parbox\s*\{/);
    if (m) {
      const width = readBraced(content, m[0].length - 1);
      if (width) {
        const inner = readBraced(content, skipWhitespace(content, width.end));
        if (inner) {
          content = inner.content.trim();
          continue;
        }
      }
    }
    if (content === before) break;
  }

  // A whole-cell **bold** span wrapping math ($...$) cannot be rendered by
  // MathText: its math splitter runs first and breaks the ** markers, so
  // the markers would show literally (seen in the Q79 header:
  // "**Mật độ khí khổng (khí khổng/mm$^2$)**"). Unwrap it here and carry
  // bold as a flag; the view renders it with <strong>. A bold span with
  // no math inside keeps its markers (MathText renders those fine), and
  // a cell with several bold spans is left alone.
  let bold = false;
  const boldWrap = content.match(/^\*\*([\s\S]*?)\*\*$/);
  if (boldWrap && boldWrap[1] !== undefined && boldWrap[1].includes("$") && !boldWrap[1].includes("**")) {
    bold = true;
    content = boldWrap[1].trim();
  }

  if (content.includes("\\begin{tabular}")) content = flattenNestedTabular(content);
  content = replaceNewlineOutsideMath(content);
  return { content: content.trim(), colspan, rowspan, align, bold };
}

interface RawRow {
  cells: string[];
}

// Math environments whose `\\` / `&` are math row/column breaks, never
// separators of an enclosing tabular (mirrors TEXT_MODE_MATH_ENVS in
// server/src/actions.ts).
const MATH_ENVS = new Set([
  "align", "align*", "aligned", "cases", "array", "matrix", "pmatrix",
  "bmatrix", "vmatrix", "Bmatrix", "gather", "gathered", "multline",
  "multline*", "eqnarray", "eqnarray*", "equation", "equation*",
]);

/** Index of the `$` closing an inline-math run starting at `from`, or -1. */
function findInlineMathClose(text: string, from: number): number {
  for (let j = from; j < text.length; j += 1) {
    if (text[j] === "\\") { j += 1; continue; }
    if (text[j] === "$") return j;
  }
  return -1;
}

/** Split a tabular body into rows of raw cell strings. */
function splitBodyRows(body: string): RawRow[] {
  // TeX `%` comments run to end of line (a `\%` is a literal percent).
  const uncommented = body.replace(/(^|[^\\])%[^\n]*/g, "$1");
  const clean = stripLayoutCommands(uncommented);
  const rows: RawRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let depth = 0;
  // A tabular nested inside a cell: its `&`, `\\`, `\hline` are cell
  // content, not separators of the outer table.
  let tabularDepth = 0;
  // Math mode inside a cell ($...$, $$...$$, \[...\], \(...\), or a math
  // environment): `\\`, `\hline`, `\cline` and `&` there are content
  // (row breaks of aligned/cases/array), never separators of the outer
  // table — see the loop below. mathClose holds the matching closer.
  let mathClose: string | null = null;

  const flushRow = (explicit: boolean) => {
    cells.push(cell);
    cell = "";
    const hasContent = cells.some((c) => c.trim() !== "");
    if (cells.length > 0 && (hasContent || explicit)) {
      rows.push({ cells });
    }
    cells = [];
  };

  let i = 0;
  while (i < clean.length) {
    // Inside math: only the matching closer ends it; everything else
    // (including `\\`, `\hline`, `&` and braces) is cell content. Without
    // this, a `\\` inside $\begin{aligned}...\end{aligned}$ split the row
    // mid-cell (CD01 Q109: the cell was truncated to
    // "$x^{2}+x-2=0 \left[ x=1" and KaTeX reported "Missing
    // \end{aligned}"), and a `\left\{` brace left the naive brace counter
    // unbalanced so every later `\\ \hline` and `&` was swallowed into
    // one cell (CD01 Q99: rows c)/d) collapsed into cell b) with a
    // literal "\hline").
    if (mathClose) {
      if (clean.startsWith(mathClose, i)) {
        cell += mathClose;
        i += mathClose.length;
        mathClose = null;
        continue;
      }
      if (clean[i] === "\\" && i + 1 < clean.length) {
        cell += clean.slice(i, i + 2);
        i += 2;
        continue;
      }
      cell += clean[i] ?? "";
      i += 1;
      continue;
    }
    // Escaped dollar: literal, never opens math.
    if (clean.startsWith("\\$", i)) {
      cell += "\\$";
      i += 2;
      continue;
    }
    // Math openers — only when a matching closer exists ahead; an
    // unclosed `$` is treated as literal text so it cannot swallow the
    // rest of the table.
    if (clean.startsWith("$$", i) && clean.indexOf("$$", i + 2) >= 0) {
      mathClose = "$$";
      cell += "$$";
      i += 2;
      continue;
    }
    if (clean.startsWith("\\[", i) && clean.indexOf("\\]", i + 2) >= 0) {
      mathClose = "\\]";
      cell += "\\[";
      i += 2;
      continue;
    }
    if (clean.startsWith("\\(", i) && clean.indexOf("\\)", i + 2) >= 0) {
      mathClose = "\\)";
      cell += "\\(";
      i += 2;
      continue;
    }
    if (clean[i] === "$") {
      const closeAt = findInlineMathClose(clean, i + 1);
      if (closeAt >= 0) {
        mathClose = "$";
        cell += "$";
        i += 1;
        continue;
      }
      cell += "$";
      i += 1;
      continue;
    }
    if (clean.startsWith("\\begin{", i)) {
      const envMatch = /^\\begin\{([a-zA-Z*]+)\}/.exec(clean.slice(i));
      if (envMatch && MATH_ENVS.has(envMatch[1] ?? "")) {
        const endTag = `\\end{${envMatch[1]}}`;
        if (clean.indexOf(endTag, i + envMatch[0].length) >= 0) {
          mathClose = endTag;
          cell += envMatch[0];
          i += envMatch[0].length;
          continue;
        }
      }
    }
    const ch = clean[i] ?? "";
    if (clean.startsWith("\\begin{tabular}", i)) {
      tabularDepth += 1;
      cell += "\\begin{tabular}";
      i += "\\begin{tabular}".length;
      continue;
    }
    if (clean.startsWith("\\end{tabular}", i)) {
      tabularDepth = Math.max(0, tabularDepth - 1);
      cell += "\\end{tabular}";
      i += "\\end{tabular}".length;
      continue;
    }
    if (ch === "{") { depth += 1; cell += ch; i += 1; continue; }
    if (ch === "}") { depth = Math.max(0, depth - 1); cell += ch; i += 1; continue; }
    if (depth === 0 && tabularDepth === 0) {
      if (clean.startsWith("\\hline", i) && !/[A-Za-z]/.test(clean[i + 6] ?? "")) {
        flushRow(false);
        i += 6;
        continue;
      }
      if (clean.startsWith("\\cline", i) && !/[A-Za-z]/.test(clean[i + 6] ?? "")) {
        flushRow(false);
        let cursor = skipWhitespace(clean, i + 6);
        const arg = readBraced(clean, cursor);
        i = arg ? arg.end : cursor;
        continue;
      }
      if (ch === "\\" && clean[i + 1] === "\\") {
        flushRow(true);
        i += 2;
        // Optional `\\[length]` spacing argument.
        let cursor = skipWhitespace(clean, i);
        if (clean[cursor] === "[") {
          const close = clean.indexOf("]", cursor + 1);
          if (close >= 0) i = close + 1;
          else i = cursor;
        }
        continue;
      }
      if (ch === "&") {
        cells.push(cell);
        cell = "";
        i += 1;
        continue;
      }
    }
    cell += ch;
    i += 1;
  }
  flushRow(false);
  return rows;
}

/**
 * Parse one tabular block into a structured table. Returns null when the
 * block has no usable column spec or no rows.
 */
export function parseTabularBlock(block: TabularBlock): TexTable | null {
  const colAligns = parseColumnSpec(block.spec);
  const columns = colAligns.length;
  if (columns === 0) return null;
  const rawRows = splitBodyRows(block.body);
  if (rawRows.length === 0) return null;

  const warnings: string[] = [];
  // occupiedUntil[col] = index of the last row this column is covered by a
  // rowspan started in an earlier row. Snapshot per row so cells placed in
  // this row do not affect the current row's occupancy.
  const occupiedUntil: number[] = new Array<number>(columns).fill(-1);
  const rows: TexTableRow[] = [];

  interface PlacedCell extends TexTableCell {
    col: number;
  }
  const placeRow = (parsed: ParsedCell[], occupied: boolean[], positional: boolean) => {
    const placed: PlacedCell[] = [];
    const rowWarnings: string[] = [];
    let col = 0;
    for (const pc of parsed) {
      if (positional) {
        if (col >= columns) {
          rowWarnings.push(`extra cell "${pc.content}" past column ${columns} dropped`);
          break;
        }
        if (occupied[col]) {
          if (pc.content !== "") {
            rowWarnings.push(`non-empty cell "${pc.content}" under a rowspan dropped`);
          }
          col += pc.colspan;
          continue;
        }
      } else {
        while (col < columns && occupied[col]) col += 1;
        if (col >= columns) {
          rowWarnings.push(`extra cell "${pc.content}" past column ${columns} dropped`);
          break;
        }
      }
      placed.push({
        content: pc.content,
        colspan: pc.colspan,
        rowspan: pc.rowspan,
        align: pc.align ?? colAligns[col] ?? "center",
        bold: pc.bold,
        col,
      });
      col += pc.colspan;
    }
    // Coverage: occupied columns + columns that received a cell.
    const filled = new Set<number>();
    for (let c = 0; c < columns; c += 1) if (occupied[c]) filled.add(c);
    for (const p of placed) {
      for (let k = 0; k < p.colspan; k += 1) filled.add(p.col + k);
    }
    return { placed, covered: filled.size, warnings: rowWarnings };
  };

  rawRows.forEach((rawRow, rowIndex) => {
    const occupied = occupiedUntil.map((until) => until >= rowIndex);
    const parsed = rawRow.cells.map((c) => unwrapCellContent(c));
    // Full-width rows (span == column count) list explicit empty
    // placeholders under rowspan cells - place cells positionally and DROP
    // the ones landing on an occupied column. If positional placement
    // leaves gaps, the source probably omitted the placeholders - retry
    // placing each cell at the next free column instead.
    let result = placeRow(parsed, occupied, true);
    if (result.covered < columns) {
      const alt = placeRow(parsed, occupied, false);
      if (alt.covered > result.covered) result = alt;
    }
    for (const w of result.warnings) warnings.push(`row ${rowIndex + 1}: ${w}`);
    for (const p of result.placed) {
      if (p.rowspan > 1) {
        for (let k = 0; k < p.colspan && p.col + k < columns; k += 1) {
          occupiedUntil[p.col + k] = rowIndex + p.rowspan - 1;
        }
      }
    }
    rows.push({
      cells: result.placed.map(({ col: _col, ...cell }) => cell),
    });
  });

  return { columns, rows, warnings };
}

/** Parse the first tabular block found in `text`, or null. */
export function parseTabularText(text: string): TexTable | null {
  const block = findTabularBlocks(text)[0];
  return block ? parseTabularBlock(block) : null;
}
