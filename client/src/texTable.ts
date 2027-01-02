export type TexAlign = "left" | "center" | "right"; export interface TexTableCell { content: string; colspan: number; rowspan: number; align: TexAlign;
  bold: boolean; }
export interface TexTableRow { cells: TexTableCell[]; }
export interface TexTable { columns: number; rows: TexTableRow[]; warnings: string[]; }
export interface TabularBlock { start: number; end: number; spec: string; body: string; }
const LAYOUT_COMMANDS =
  /\\begin\{center\}|\\end\{center\}|\\begin\{(?:itemize|enumerate)\}(?:\[[^\]]*\])?|\\end\{(?:itemize|enumerate)\}|\\vspace\*?\{[^{}]*\}|\\hspace\*?\{[^{}]*\}|\\(?:centering|footnotesize|normalsize|noindent|small|large|Large)(?![A-Za-z])/g;
export function stripLayoutCommands(value: string): string {
  return value
    .replace(/\\item\b\s*/g, "\n• ")
    .replace(/\\textbf\{([^{}]*)\}/g, "$1")
    .replace(/\\textit\{([^{}]*)\}/g, "$1")
    .replace(LAYOUT_COMMANDS, "");
}
function readBraced(text: string, start: number): { content: string; end: number } | null { if (text[start] !== "{") return null; let depth = 0;
  for (let i = start; i < text.length; i += 1) { if (text[i] === "{") depth += 1; else if (text[i] === "}") { depth -= 1;
      if (depth === 0) return { content: text.slice(start + 1, i), end: i + 1 }; } }
  return null; }
function skipWhitespace(text: string, from: number): number { let i = from; while (i < text.length && /\s/.test(text[i] ?? "")) i += 1; return i; }
export function parseColumnSpec(spec: string): TexAlign[] { const aligns: TexAlign[] = []; let i = 0; while (i < spec.length) { const ch = spec[i];
    if (ch === "c") { aligns.push("center"); i += 1; continue; }
    if (ch === "l") { aligns.push("left"); i += 1; continue; }
    if (ch === "r") { aligns.push("right"); i += 1; continue; }
    if (ch === "p") { const group = readBraced(spec, skipWhitespace(spec, i + 1)); aligns.push("left"); i = group ? group.end : i + 1; continue; }
    if (ch === "*") { let cursor = skipWhitespace(spec, i + 1); const countGroup = readBraced(spec, cursor); if (countGroup) {
        const n = Number.parseInt(countGroup.content.trim(), 10); cursor = skipWhitespace(spec, countGroup.end); const inner = readBraced(spec, cursor);
        if (inner && Number.isFinite(n) && n > 0 && n <= 100) { const innerAligns = parseColumnSpec(inner.content);
          for (let k = 0; k < n; k += 1) aligns.push(...innerAligns); i = inner.end; continue; } }
      i += 1; continue; }
    if (ch === "@" || ch === "!" || ch === ">" || ch === "<") { const group = readBraced(spec, skipWhitespace(spec, i + 1)); i = group ? group.end : i + 1;
      continue; }
    i += 1; }
  return aligns; }
export function findTabularBlocks(text: string): TabularBlock[] { const blocks: TabularBlock[] = []; const beginRe = /\\begin\{tabular\}/g;
  let match: RegExpExecArray | null; while ((match = beginRe.exec(text)) !== null) { const start = match.index;
    let cursor = skipWhitespace(text, start + match[0].length); const specGroup = readBraced(text, cursor); if (!specGroup) continue; let depth = 1;
    let end = -1; const envRe = /\\(begin|end)\{tabular\}/g; envRe.lastIndex = specGroup.end; let envMatch: RegExpExecArray | null;
    while ((envMatch = envRe.exec(text)) !== null) { if (envMatch[1] === "begin") depth += 1; else { depth -= 1;
        if (depth === 0) { end = envMatch.index + envMatch[0].length; break; } } }
    if (end < 0) continue; blocks.push({ start, end, spec: specGroup.content, body: text.slice(specGroup.end, end - "\\end{tabular}".length), });
    beginRe.lastIndex = end; }
  return blocks; }
interface ParsedCell { content: string; colspan: number; rowspan: number; align: TexAlign | null; bold: boolean; }
function flattenNestedTabular(content: string): string { let out = content; out = out.replace(/\\begin\{tabular\}\s*\{[^{}]*\}/g, "");
  out = out.replace(/\\end\{tabular\}/g, ""); out = out.replace(/\\hline\b/g, " "); out = out.replace(/\\cline\s*\{[^{}]*\}/g, " ");
  out = out.replace(/\\\\/g, " "); return out; }
function replaceNewlineOutsideMath(text: string): string { const out: string[] = []; let i = 0; let mathClose: string | null = null; while (i < text.length) {
    if (mathClose) { if (text.startsWith(mathClose, i)) { out.push(mathClose); i += mathClose.length; mathClose = null; continue; }
      if (text[i] === "\\" && i + 1 < text.length) { out.push(text.slice(i, i + 2)); i += 2; continue; }
      out.push(text[i] ?? ""); i += 1; continue; }
    if (text.startsWith("\\$", i)) { out.push("\\$"); i += 2; continue; }
    if (text.startsWith("$$", i) && text.indexOf("$$", i + 2) >= 0) { mathClose = "$$"; out.push("$$"); i += 2; continue; }
    if (text.startsWith("\\[", i) && text.indexOf("\\]", i + 2) >= 0) { mathClose = "\\]"; out.push("\\["); i += 2; continue; }
    if (text.startsWith("\\(", i) && text.indexOf("\\)", i + 2) >= 0) { mathClose = "\\)"; out.push("\\("); i += 2; continue; }
    if (text[i] === "$") { const closeAt = findInlineMathClose(text, i + 1); if (closeAt >= 0) { mathClose = "$"; out.push("$"); i += 1; continue; }
      out.push("$"); i += 1; continue; }
    if (text.startsWith("\\newline", i) && !/[A-Za-z]/.test(text[i + 8] ?? "")) { out.push("\\\\"); i += 8; continue; }
    out.push(text[i] ?? ""); i += 1; }
  return out.join(""); }
function unwrapCellContent(raw: string): ParsedCell { let content = raw.trim(); let colspan = 1; let rowspan = 1; let align: TexAlign | null = null;
  for (let guard = 0; guard < 5; guard += 1) { const before = content; content = stripLayoutCommands(content).trim();
    let m = content.match(/^\\multirow\s*\{(\d+)\}/); if (m) { const n = Number.parseInt(m[1] ?? "1", 10); let cursor = skipWhitespace(content, m[0].length);
      const width = readBraced(content, cursor); if (width) { cursor = skipWhitespace(content, width.end); const inner = readBraced(content, cursor);
        if (inner) { rowspan = Number.isFinite(n) && n > 0 ? n : 1; content = inner.content.trim(); continue; } } }
    m = content.match(/^\\multicolumn\s*\{(\d+)\}/); if (m) { const n = Number.parseInt(m[1] ?? "1", 10); let cursor = skipWhitespace(content, m[0].length);
      const spec = readBraced(content, cursor); if (spec) { cursor = skipWhitespace(content, spec.end); const inner = readBraced(content, cursor); if (inner) {
          colspan = Number.isFinite(n) && n > 0 ? n : 1; const specAlign = parseColumnSpec(spec.content)[0]; if (specAlign) align = specAlign;
          content = inner.content.trim(); continue; } } }
    m = content.match(/^\\parbox\s*\{/); if (m) { const width = readBraced(content, m[0].length - 1); if (width) {
        const inner = readBraced(content, skipWhitespace(content, width.end)); if (inner) { content = inner.content.trim(); continue; } } }
    if (content === before) break; }
  let bold = false; const boldWrap = content.match(/^\*\*([\s\S]*?)\*\*$/);
  if (boldWrap && boldWrap[1] !== undefined && boldWrap[1].includes("$") && !boldWrap[1].includes("**")) { bold = true; content = boldWrap[1].trim(); }
  if (content.includes("\\begin{tabular}")) content = flattenNestedTabular(content); content = replaceNewlineOutsideMath(content);
  return { content: content.trim(), colspan, rowspan, align, bold }; }
interface RawRow { cells: string[]; }
const MATH_ENVS = new Set(["align", "align*", "aligned", "cases", "array", "matrix", "pmatrix",
  "bmatrix", "vmatrix", "Bmatrix", "gather", "gathered", "multline", "multline*", "eqnarray", "eqnarray*", "equation", "equation*",]);
function findInlineMathClose(text: string, from: number): number { for (let j = from; j < text.length; j += 1) { if (text[j] === "\\") { j += 1; continue; }
    if (text[j] === "$") return j; }
  return -1; }
function splitBodyRows(body: string): RawRow[] { const uncommented = body.replace(/(^|[^\\])%[^\n]*/g, "$1"); const clean = stripLayoutCommands(uncommented);
  const rows: RawRow[] = []; let cells: string[] = []; let cell = ""; let depth = 0; let tabularDepth = 0; let mathClose: string | null = null;
  const flushRow = (explicit: boolean) => { cells.push(cell); cell = ""; const hasContent = cells.some((c) => c.trim() !== "");
    if (cells.length > 0 && (hasContent || explicit)) { rows.push({ cells }); }
    cells = []; }; let i = 0; while (i < clean.length) { if (mathClose) { if (clean.startsWith(mathClose, i)) { cell += mathClose; i += mathClose.length;
        mathClose = null; continue; }
      if (clean[i] === "\\" && i + 1 < clean.length) { cell += clean.slice(i, i + 2); i += 2; continue; }
      cell += clean[i] ?? ""; i += 1; continue; }
    if (clean.startsWith("\\$", i)) { cell += "\\$"; i += 2; continue; }
    if (clean.startsWith("$$", i) && clean.indexOf("$$", i + 2) >= 0) { mathClose = "$$"; cell += "$$"; i += 2; continue; }
    if (clean.startsWith("\\[", i) && clean.indexOf("\\]", i + 2) >= 0) { mathClose = "\\]"; cell += "\\["; i += 2; continue; }
    if (clean.startsWith("\\(", i) && clean.indexOf("\\)", i + 2) >= 0) { mathClose = "\\)"; cell += "\\("; i += 2; continue; }
    if (clean[i] === "$") { const closeAt = findInlineMathClose(clean, i + 1); if (closeAt >= 0) { mathClose = "$"; cell += "$"; i += 1; continue; }
      cell += "$"; i += 1; continue; }
    if (clean.startsWith("\\begin{", i)) { const envMatch = /^\\begin\{([a-zA-Z*]+)\}/.exec(clean.slice(i)); if (envMatch && MATH_ENVS.has(envMatch[1] ?? "")) {
        const endTag = `\\end{${envMatch[1]}}`; if (clean.indexOf(endTag, i + envMatch[0].length) >= 0) { mathClose = endTag; cell += envMatch[0];
          i += envMatch[0].length; continue; } } }
    const ch = clean[i] ?? ""; if (clean.startsWith("\\begin{tabular}", i)) { tabularDepth += 1; cell += "\\begin{tabular}"; i += "\\begin{tabular}".length;
      continue; }
    if (clean.startsWith("\\end{tabular}", i)) { tabularDepth = Math.max(0, tabularDepth - 1); cell += "\\end{tabular}"; i += "\\end{tabular}".length; continue;
    }
    if (ch === "{") { depth += 1; cell += ch; i += 1; continue; }
    if (ch === "}") { depth = Math.max(0, depth - 1); cell += ch; i += 1; continue; }
    if (depth === 0 && tabularDepth === 0) { if (clean.startsWith("\\hline", i) && !/[A-Za-z]/.test(clean[i + 6] ?? "")) { flushRow(false); i += 6; continue; }
      if (clean.startsWith("\\cline", i) && !/[A-Za-z]/.test(clean[i + 6] ?? "")) { flushRow(false); let cursor = skipWhitespace(clean, i + 6);
        const arg = readBraced(clean, cursor); i = arg ? arg.end : cursor; continue; }
      if (ch === "\\" && clean[i + 1] === "\\") { flushRow(true); i += 2; let cursor = skipWhitespace(clean, i); if (clean[cursor] === "[") {
          const close = clean.indexOf("]", cursor + 1); if (close >= 0) i = close + 1; else i = cursor; }
        continue; }
      if (ch === "&") { cells.push(cell); cell = ""; i += 1; continue; } }
    cell += ch; i += 1; }
  flushRow(false); return rows; }
export function parseTabularBlock(block: TabularBlock): TexTable | null { const colAligns = parseColumnSpec(block.spec); const columns = colAligns.length;
  if (columns === 0) return null; const rawRows = splitBodyRows(block.body); if (rawRows.length === 0) return null; const warnings: string[] = [];
  const occupiedUntil: number[] = new Array<number>(columns).fill(-1); const rows: TexTableRow[] = []; interface PlacedCell extends TexTableCell { col: number;
  }
  const placeRow = (parsed: ParsedCell[], occupied: boolean[], positional: boolean) => { const placed: PlacedCell[] = []; const rowWarnings: string[] = [];
    let col = 0; for (const pc of parsed) { if (positional) { if (col >= columns) {
          rowWarnings.push(`extra cell "${pc.content}" past column ${columns} dropped`); break; }
        if (occupied[col]) { if (pc.content !== "") { rowWarnings.push(`non-empty cell "${pc.content}" under a rowspan dropped`); }
          col += pc.colspan; continue; } } else { while (col < columns && occupied[col]) col += 1; if (col >= columns) {
          rowWarnings.push(`extra cell "${pc.content}" past column ${columns} dropped`); break; } }
      placed.push({ content: pc.content, colspan: pc.colspan, rowspan: pc.rowspan, align: pc.align ?? colAligns[col] ?? "center", bold: pc.bold, col, });
      col += pc.colspan; }
    const filled = new Set<number>(); for (let c = 0; c < columns; c += 1) if (occupied[c]) filled.add(c); for (const p of placed) {
      for (let k = 0; k < p.colspan; k += 1) filled.add(p.col + k); }
    return { placed, covered: filled.size, warnings: rowWarnings }; }; rawRows.forEach((rawRow, rowIndex) => {
    const occupied = occupiedUntil.map((until) => until >= rowIndex); const parsed = rawRow.cells.map((c) => unwrapCellContent(c));
    let result = placeRow(parsed, occupied, true); if (result.covered < columns) { const alt = placeRow(parsed, occupied, false);
      if (alt.covered > result.covered) result = alt; }
    for (const w of result.warnings) warnings.push(`row ${rowIndex + 1}: ${w}`); for (const p of result.placed) { if (p.rowspan > 1) {
        for (let k = 0; k < p.colspan && p.col + k < columns; k += 1) { occupiedUntil[p.col + k] = rowIndex + p.rowspan - 1; } } }
    rows.push({ cells: result.placed.map(({ col: _col, ...cell }) => cell), }); }); return { columns, rows, warnings }; }
export function parseTabularText(text: string): TexTable | null { const block = findTabularBlocks(text)[0]; return block ? parseTabularBlock(block) : null; }
