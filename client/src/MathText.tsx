import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import { Fragment, Suspense, useEffect, useMemo, useState, type ReactNode } from "react"; import { lazyWithChunkRecovery } from "./lazyWithChunkRecovery";
import { findTabularBlocks, parseTabularBlock, stripLayoutCommands, type TexTable, type TexTableCell } from "./texTable"; import katex from "katex";
const TikzFigure = lazyWithChunkRecovery(() => import("./TikzFigure").then((m) => ({ default: m.TikzFigure })), "Hình vẽ TikZ",); interface MathSegment {
  kind: "text" | "math" | "image" | "tikz" | "table"; value: string; display: boolean; alt?: string; table?: TexTable; }
type MathJaxRenderer = (value: string, display: boolean) => string; let cachedMathJaxRenderer: MathJaxRenderer | null = null;
let mathJaxLoadPromise: Promise<MathJaxRenderer | null> | null = null; function loadMathJaxFallback(): Promise<MathJaxRenderer | null> {
  if (cachedMathJaxRenderer) return Promise.resolve(cachedMathJaxRenderer); if (!mathJaxLoadPromise) { mathJaxLoadPromise = import("./mathjaxFallback")
      .then((mod) => { cachedMathJaxRenderer = mod.renderWithMathJaxFallback; return cachedMathJaxRenderer; }) .catch(() => null); }
  return mathJaxLoadPromise; }
const VI_DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/; const MATH_FUNC_WORDS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "log", "ln", "lg", "lim", "max", "min", "sup", "inf",
  "det", "gcd", "lcm", "mod", "deg", "exp",]); function isEscaped(value: string, index: number) { let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor -= 1) slashes += 1; return slashes % 2 === 1; }
function findClosing(value: string, from: number, closing: string) { for (let cursor = from; cursor <= value.length - closing.length; cursor += 1) {
    if (value.startsWith(closing, cursor) && !isEscaped(value, cursor)) return cursor; }
  return -1; }
const mathSegCacheV60 = new Map<string, MathSegment[]>(); const mathHtmlCacheV60 = new Map<string, string>();
function lruGetV60<V>(m: Map<string, V>, k: string): V | undefined { const v = m.get(k); if (v !== undefined) { m.delete(k); m.set(k, v); }
  return v; }
function lruSetV60<V>(m: Map<string, V>, k: string, v: V, cap = 4096): V {
  if (!m.has(k) && m.size >= cap) { const fk = m.keys().next().value; if (fk !== undefined) m.delete(fk); }
  m.set(k, v); return v; }
const LATEX_N_COMMAND_RE =
  /^(?:nabla|natural|ncong|nearrow|neg|neq|ne|nexists|ngeq|ngeqq|ngeqslant|ngtr|ni|nleftarrow|nLeftarrow|nleftrightarrow|nLeftrightarrow|nleq|nleqq|nleqslant|nless|nmid|noindent|nolimits|nonumber|normalsize|notag|notin|not|nparallel|nprec|npreceq|nrightarrow|nRightarrow|nshortmid|nshortparallel|nsim|nsubseteq|nsubseteqq|nsucc|nsucceq|nsupseteq|nsupseteqq|ntriangleleft|ntrianglelefteq|ntriangleright|ntrianglerighteq|nu|nvdash|nvDash|nVdash|nVDash|nwarrow|node|newcommand|newcount|newdimen|newlength|newpage|null|num|newline)(?![A-Za-z])/;
export function stripDuplicateOptionLabel(option: string, letter: string): string { const text = String(option ?? "");
  const escaped = letter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); return text.replace(new RegExp(`^\\s*${escaped}\\s*[.)]\\s*`, "i"), ""); }

export function sanitizeEnglishCurrencyForMathTextV606(raw: string): string {
  if (!raw || !raw.includes("$")) return raw;
  let unescaped = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "$" && !isEscaped(raw, i)) unescaped++;
  }
  const hasEnCurrencyWord = /\b(?:cost|price|dollars?|total|each|per|pays?|paid|buys?|bought|fee|ticket|rent|tax|discount|amount|charge)\b/i.test(raw);
  if (unescaped % 2 === 0 && !hasEnCurrencyWord) return raw;
  return raw.replace(/(^|[\s(\[])\$(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?=[\s.,;:?!)\]]|$)/g, "$1\\$$2");
}

export function normalizeEscapedNewlines(value: string): string { value = sanitizeEnglishCurrencyForMathTextV606(value);
  if (!value || !value.includes("\\")) return value;
  return value.replace(/(\\+)(r\\n|n)/g, (match, slashes: string, tail: string, offset: number, full: string) => { if (slashes.length % 2 === 0) return match;
    if (tail === "r\\n") { return `${slashes.slice(0, -1)}\n`; }
    const afterBackslash = full.slice(offset + slashes.length); if (LATEX_N_COMMAND_RE.test(afterBackslash)) { return match; }
    return `${slashes.slice(0, -1)}\n`; }); }
export function cleanStrayTeXSpacingInText(text: string): string { return text .replace(/\\qquad\b/g, "\u2003\u2003") .replace(/\\quad\b/g, "\u2003")
    .replace(/\\ldots\b/g, "…") .replace(/\\dots\b/g, "…") .replace(/\\&/g, "&") .replace(/\\%/g, "%") .replace(/\\_/g, "_") .replace(/\\#/g, "#")
    .replace(/\\\$/g, "$") .replace(/~+/g, (m, offset: number, full: string) => offset > 0 && full[offset - 1] === "/" ? m : " ".repeat(m.length),); }
function readMathTokenForward(value: string, pos: number): number { const n = value.length; if (pos >= n) return -1; const ch = value[pos]!;
  if (VI_DIACRITIC_RE.test(ch)) return -1; if (ch === "\\") { const beginEnv = /^\\begin\{([A-Za-z*]+)\}/.exec(value.slice(pos)); if (beginEnv?.[1] && !/^(?:itemize|enumerate|description|center|flushleft|flushright|quote|quotation|minipage|figure|table)$/i.test(beginEnv[1])) {
      const endTag = `\\end{${beginEnv[1]}}`; const endIdx = value.indexOf(endTag, pos + beginEnv[0].length); if (endIdx >= 0) return endIdx + endTag.length; }
    const cmd = /^\\(?:[A-Za-z]+|[,;:! {}|])/.exec(value.slice(pos))?.[0]; if (!cmd) return -1;
    if (/^\\(?:textbf|textit|emph|newline|dots|ldots)$/.test(cmd)) return -1; let end = pos + cmd.length;
    if (/^\\(?:left|right|middle|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr|biggl|biggr|Biggl|Biggr)$/.test(cmd)) { let d = end;
      while (d < n && value[d] === " ") d += 1; const delim = /^(?:\\(?:[{}|]|[A-Za-z]+)|[.|()[\]<>\/\\])/.exec(value.slice(d))?.[0];
      if (delim) end = d + delim.length; }
    if (end < n && value[end] === "[") { const closeBracket = value.indexOf("]", end + 1);
      if (closeBracket > end && closeBracket - end <= 24) end = closeBracket + 1; }
    while (end < n && value[end] === "{") { let depth = 0; let i = end; while (i < n) { if (value[i] === "{" && !isEscaped(value, i)) depth += 1;
        else if (value[i] === "}" && !isEscaped(value, i)) { depth -= 1; if (depth === 0) { i += 1; break; } }
        i += 1; }
      if (depth !== 0) break; end = i; }
    return end; }
  if (ch === "{") { let depth = 0; let i = pos; while (i < n) { if (value[i] === "{" && !isEscaped(value, i)) depth += 1;
      else if (value[i] === "}" && !isEscaped(value, i)) { depth -= 1; if (depth === 0) return i + 1; }
      i += 1; }
    return -1; }
  if (ch === "_" || ch === "^") { if (pos + 1 >= n) return -1; if (value[pos + 1] === "{") return readMathTokenForward(value, pos + 1);
    const sub = /^[A-Za-z0-9*+-]/.exec(value.slice(pos + 1))?.[0]; return sub ? pos + 1 + sub.length : -1; }
  if (/[0-9]/.test(ch)) { const m = /^\d+(?:[.,]\d+)?/.exec(value.slice(pos))?.[0]; return m ? pos + m.length : pos + 1; }
  if (/[A-Za-z]/.test(ch)) { if (/^(?:https?|mailto):/i.test(value.slice(pos))) return -1; const word = /^[A-Za-z]+/.exec(value.slice(pos))?.[0] ?? "";
    const afterWordPos = pos + word.length; const nextChar = value[afterWordPos] ?? ""; if (VI_DIACRITIC_RE.test(nextChar)) return -1; if (word.length === 1) {
      return afterWordPos; }
    if (MATH_FUNC_WORDS.has(word.toLowerCase())) { return afterWordPos; }
    if (word.length <= 2 && (nextChar === "_" || nextChar === "^")) { return afterWordPos; }
    return -1; }
  if (ch === "*" && (value[pos + 1] === "*" || (pos > 0 && value[pos - 1] === "*"))) { return -1; }
  if (ch === "'") { if (pos > 0 && /[A-Za-z0-9)']/.test(value[pos - 1]!)) return pos + 1; return -1; }
  if (/[=+\-*/<>()[\]|!]/.test(ch)) { return pos + 1; }
  return -1; }
function hasStrongMathSignal(candidate: string): boolean { if (/\\[A-Za-z]+/.test(candidate)) {
    const withoutSpaceCmds = candidate.replace(/\\(?:q?quad|l?dots)\b/g, "").trim(); if (!withoutSpaceCmds) return false; return true; }
  if (/[A-Za-z0-9)\]}][_^](?:\{[^{}]+\}|[A-Za-z0-9*+-])/.test(candidate)) return true; if (/=/.test(candidate)) {
    const sides = candidate.split("=").map((s) => s.trim()); if (sides.length >= 2 && sides.every((s) => s.length > 0 && /[A-Za-z0-9]/.test(s))) { return true;
    } }
  return false; }
function trimUnbalancedBoundaryParens(text: string): { lead: string; core: string; trail: string } { let start = 0; let end = text.length; while (end > start) {
    const slice = text.slice(start, end); const trailingSpaceCmd = /(\s*\\q?quad\s*)+$/.exec(slice); if (trailingSpaceCmd) { end -= trailingSpaceCmd[0].length;
      continue; }
    if (/[.,;:?!\s]$/.test(slice) && !/\\(?:left|right)\s*\.$/.test(slice)) { end -= 1; continue; }
    break; }
  while (start < end) { const slice = text.slice(start, end); const leadingSpaceCmd = /^(\s*\\q?quad\s*)+/.exec(slice); if (leadingSpaceCmd) {
      start += leadingSpaceCmd[0].length; continue; }
    if (/^\s/.test(slice)) { start += 1; continue; }
    break; }
  let open = 0; let minOpen = 0; for (let i = start; i < end; i++) { if (text[i] === "(") open++; else if (text[i] === ")") { open--;
      if (open < minOpen) minOpen = open; } }
  while (minOpen < 0 && end > start && text[end - 1] === ")") { end -= 1; minOpen += 1; open += 1; }
  while (open > 0 && start < end && text[start] === "(") { start += 1; open -= 1; }
  return { lead: text.slice(0, start), core: text.slice(start, end), trail: text.slice(end), }; }
function splitNakedMath(value: string): MathSegment[] { if (!value) return [];
  if (!/[\\_ ^ =]/.test(value) || (!value.includes("\\") && !/[_^=]/.test(value))) {
    return [{ kind: "text", value: cleanStrayTeXSpacingInText(value), display: false }]; }
  const segments: MathSegment[] = []; const pushText = (t: string) => { if (!t) return; const prev = segments[segments.length - 1];
    if (prev && prev.kind === "text") prev.value += t; else segments.push({ kind: "text", value: t, display: false }); }; let cursor = 0;
  const n = value.length; while (cursor < n) { if (/^(?:https?|mailto):\/\//i.test(value.slice(cursor))) {
      let urlEnd = cursor; while (urlEnd < n && !/\s/.test(value[urlEnd]!)) urlEnd++; pushText(value.slice(cursor, urlEnd)); cursor = urlEnd; continue; }
    if (value[cursor] === "\\") { const escMatch = /^\\(?:[&%_#$]|l?dots\b)/.exec(value.slice(cursor)); if (escMatch) { pushText(escMatch[0]);
        cursor += escMatch[0].length; continue; } }
    const firstEnd = readMathTokenForward(value, cursor); const prevChar = cursor > 0 ? value[cursor - 1]! : " ";
    const startsWithBackslash = value[cursor] === "\\"; const atWordBoundary =
      startsWithBackslash || cursor === 0 || !/[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]/.test(prevChar); if (firstEnd > cursor && atWordBoundary) {
      let end = firstEnd; while (end < n) { let probe = end; while (probe < n && value[probe] === " ") probe += 1;
        if (probe < n && (value[probe] === "," || value[probe] === ";")) { const afterPunct = probe + 1; let probe2 = afterPunct;
          while (probe2 < n && value[probe2] === " ") probe2 += 1; const nextTok = readMathTokenForward(value, probe2); if (nextTok > probe2) { end = nextTok;
            continue; } }
        const nextTok = readMathTokenForward(value, probe); if (nextTok > probe) { end = nextTok; continue; }
        break; }
      const rawSlice = value.slice(cursor, end); const { lead, core, trail } = trimUnbalancedBoundaryParens(rawSlice); if (core && hasStrongMathSignal(core)) {
        if (lead) pushText(lead); segments.push({ kind: "math", value: core, display: core.includes("\\begin"), }); if (trail) pushText(trail); cursor = end;
        continue; } }
    pushText(value[cursor]!); cursor += 1; }
  if (segments.length === 0) { return [{ kind: "text", value: cleanStrayTeXSpacingInText(value), display: false }]; }
  for (const seg of segments) { if (seg.kind === "text") { seg.value = cleanStrayTeXSpacingInText(seg.value); } }
  return segments; }
export function parseMathTextSegments(value: string, allowTables = true): MathSegment[] { const ck = `${allowTables ? 1 : 0}:${value}`;
  const hit = lruGetV60(mathSegCacheV60, ck); if (hit !== undefined) return hit;
  return lruSetV60(mathSegCacheV60, ck, parseMathTextSegmentsUncachedV60(value, allowTables)); }
function parseMathTextSegmentsUncachedV60(value: string, allowTables = true): MathSegment[] { return splitTikzBlocks(value, allowTables); }
const TIKZ_BLOCK = /@@TIKZ@@([\s\S]*?)@@(?:END_TIKZ|\/TIKZ)@@/g; function splitTabularBlocks(value: string): MathSegment[] { const blocks = findTabularBlocks(value);
  if (blocks.length === 0) return parseTeXInline(value); const segments: MathSegment[] = []; let last = 0; for (const block of blocks) {
    if (block.start > last) segments.push(...parseTeXInline(value.slice(last, block.start))); const table = parseTabularBlock(block);
    if (table) segments.push({ kind: "table", value: "", display: true, table }); else segments.push(...parseTeXInline(value.slice(block.start, block.end)));
    last = block.end; }
  if (last < value.length) segments.push(...parseTeXInline(value.slice(last))); return segments.length ? segments : [{ kind: "text", value, display: false }]; }
function stripDapAn(value: string): string { let out = ""; let cursor = 0; while (true) { const at = value.indexOf("\\dapAn", cursor);
    if (at < 0) { out += value.slice(cursor); break; }
    out += value.slice(cursor, at); let end = at + "\\dapAn".length; while (end < value.length && /\s/.test(value[end] ?? "")) end += 1;
    if (value[end] === "{") { let depth = 0; let i = end; let closed = false; while (i < value.length) { if (value[i] === "{") depth += 1;
        else if (value[i] === "}") { depth -= 1; if (depth === 0) { i += 1; closed = true; break; } }
        i += 1; }
      if (!closed) { out += value.slice(at); return out; }
      end = i; }
    cursor = end; }
  return out; }
function splitTikzBlocks(value: string, allowTables = true): MathSegment[] { value = stripDapAn(normalizeEscapedNewlines(value));
  const parseText = (text: string) => (allowTables ? splitTabularBlocks(text) : parseTeXInline(text)); const segments: MathSegment[] = []; let last = 0;
  for (const match of value.matchAll(TIKZ_BLOCK)) { const at = match.index ?? 0; if (at > last) segments.push(...parseText(value.slice(last, at)));
    segments.push({ kind: "tikz", value: (match[1] ?? "").trim(), display: true }); last = at + match[0].length; }
  let rest = value.slice(last); const direct = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g; let dLast = 0; let dMatch: RegExpExecArray | null;
  let found = false; while ((dMatch = direct.exec(rest)) !== null) { found = true;
    if (dMatch.index > dLast) segments.push(...parseText(rest.slice(dLast, dMatch.index)));
    segments.push({ kind: "tikz", value: dMatch[0].trim(), display: true }); dLast = dMatch.index + dMatch[0].length; }
  if (found) rest = rest.slice(dLast); if (rest) segments.push(...parseText(rest));
  return segments.length ? segments : [{ kind: "text", value, display: false }]; }
function parseTeXInline(value: string): MathSegment[] { value = stripLayoutCommands(value); const segments: MathSegment[] = []; let cursor = 0;
  let textStart = 0; const flushText = (end: number) => { if (end <= textStart) return; segments.push(...splitNakedMath(value.slice(textStart, end))); };
  while (cursor < value.length) { if (value.startsWith("![", cursor)) { const mid = value.indexOf("](", cursor + 2);
      const endParen = mid >= 0 ? value.indexOf(")", mid + 2) : -1; if (mid >= 0 && endParen > mid + 2) { flushText(cursor);
        segments.push({ kind: "image", value: value.slice(mid + 2, endParen), alt: value.slice(cursor + 2, mid), display: true }); cursor = endParen + 1;
        textStart = cursor; continue; } }
    let opening = ""; let closing = ""; let display = false;
    if (value.startsWith("$$", cursor) && !isEscaped(value, cursor)) { opening = "$$"; closing = "$$"; display = true; }
    else if (value.startsWith("\\[", cursor)) { opening = "\\["; closing = "\\]"; display = true; }
    else if (value.startsWith("\\(", cursor)) { opening = "\\("; closing = "\\)"; }
    else if (value[cursor] === "$" && !isEscaped(value, cursor)) { opening = "$"; closing = "$"; }
    if (!opening) { cursor += 1; continue; }
    const closeAt = findClosing(value, cursor + opening.length, closing); if (closeAt < 0) { if (opening === "$" &&
        /^\\(?:text|vec|overrightarrow|to|Rightarrow|Leftrightarrow|dfrac|frac|sqrt|int|lim|sum|overline)\b/.test(value.slice(cursor + 1).trimStart(),)) {
        flushText(cursor); cursor += 1; textStart = cursor; continue; }
      cursor += opening.length; continue; }
    flushText(cursor); segments.push({ kind: "math", value: value.slice(cursor + opening.length, closeAt), display }); cursor = closeAt + closing.length;
    textStart = cursor; }
  flushText(value.length); return segments.length ? segments : [{ kind: "text", value: cleanStrayTeXSpacingInText(value), display: false }]; }
function renderWithLoadedMathJax(value: string, display: boolean): string | null { if (!cachedMathJaxRenderer) return null; try {
    return cachedMathJaxRenderer(value, display); } catch { return null; } }
function sanitizeMathForKatex(raw: string): string { let out = normalizeEscapedNewlines(raw) .replace(/\u2022/g, " \\cdot ") .replace(/\u00d7/g, " \\times ")
    .replace(/\u00f7/g, " \\div ") .replace(/\u2264/g, " \\le ") .replace(/\u2265/g, " \\ge ") .replace(/\u2260/g, " \\ne ") .replace(/\u00b1/g, " \\pm ")
    .replace(/\u221e/g, " \\infty ") .replace(/\u2192/g, " \\to ") .replace(/\u21d2/g, " \\Rightarrow ") .replace(/\u21d4/g, " \\Leftrightarrow ")
    .replace(/\u2212/g, "-") .replace(/(^|[^\\A-Za-z])left\.\s*(?=\\)/g, "$1\\left.")
    .replace(/\\text\{([^{}]*)\}/g, (_m, inner: string) => `\\text{${inner.replace(/#/g, "\\#")}}`);
  const leftCount = (out.match(/\\left(?![A-Za-z])/g) ?? []).length; const rightCount = (out.match(/\\right(?![A-Za-z])/g) ?? []).length;
  if (rightCount > leftCount) { out = `${"\\left.".repeat(rightCount - leftCount)}${out}`; } else if (leftCount > rightCount) {
    out = `${out}${"\\right.".repeat(leftCount - rightCount)}`; }
  return out; }
function RenderedFormula({ value, display }: { value: string; display: boolean }) { const [mjxFallbackHtml, setMjxFallbackHtml] = useState<string | null>(null);
  const cleaned = useMemo(() => sanitizeMathForKatex(value), [value]); const rendered = useMemo(() => { try { return { engine: "katex", needsMathJax: false,
        html: katex.renderToString(cleaned, { displayMode: display, throwOnError: true, strict: "ignore", trust: false, output: "htmlAndMathml", }), } as const;
    } catch { const syncMjx = renderWithLoadedMathJax(cleaned, display); if (syncMjx && !syncMjx.includes('data-mml-node="merror"')) {
        return { engine: "mathjax", needsMathJax: false, html: syncMjx } as const; }
      try { return { engine: "katex", needsMathJax: cachedMathJaxRenderer === null, html: katex.renderToString(cleaned, { displayMode: display,
            throwOnError: false, errorColor: "#b45309", strict: "ignore", trust: false, output: "htmlAndMathml", }), } as const; } catch {
        return { engine: "plain", needsMathJax: cachedMathJaxRenderer === null, html: "" } as const; } } }, [cleaned, display]); useEffect(() => {
    setMjxFallbackHtml(null); if (!rendered.needsMathJax) return; let alive = true; void loadMathJaxFallback().then((renderFn) => {
      if (!alive || !renderFn) return; try { const mjxHtml = renderFn(cleaned, display); if (mjxHtml && !mjxHtml.includes('data-mml-node="merror"')) {
          setMjxFallbackHtml(mjxHtml); } } catch (_errV605) { recordHandledCatchV605(_errV605); } }); return () => { alive = false; }; }, [cleaned, display, rendered.needsMathJax]); if (mjxFallbackHtml) {
    return <span className={`math-formula ${display ? "display" : "inline"}`} data-math-engine="mathjax" dangerouslySetInnerHTML={{ __html: mjxFallbackHtml }} />;
  }
  if (rendered.engine === "plain") return <code className="tex-unrendered">{value}</code>;
  return <span className={`math-formula ${display ? "display" : "inline"}`} data-math-engine={rendered.engine} dangerouslySetInnerHTML={{ __html: rendered.html }} />;
}
const INLINE_MD = /(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(`[^`\n]+`)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
function InlineText({ value }: { value: string }) { const nodes = useMemo<ReactNode[]>(() => { const parts: ReactNode[] = []; let key = 0;
    const pushMarkdown = (text: string) => { let last = 0; for (const match of text.matchAll(INLINE_MD)) { const index = match.index ?? 0;
        if (index > last) parts.push(text.slice(last, index)); const token = match[0];
        if (match[1]) parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>); else if (match[2]) parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
        else if (match[3]) parts.push(<code key={key++} className="tex-code">{token.slice(1, -1)}</code>); else if (match[4]) {
          const closeBracket = token.indexOf("](");
          parts.push(<a key={key++} href={token.slice(closeBracket + 2, -1)} target="_blank" rel="noreferrer">{token.slice(1, closeBracket)}</a>); }
        last = index + token.length; }
      if (last < text.length) parts.push(text.slice(last)); }; value.split("\\\\").forEach((chunk, chunkIndex) => {
      if (chunkIndex > 0) parts.push(<br key={`br-${chunkIndex}`} />); const converted = chunk .replace(/\\textit\{([^{}]*)\}/g, "*$1*")
        .replace(/\\emph\{([^{}]*)\}/g, "*$1*") .replace(/\\textbf\{([^{}]*)\}/g, "**$1**"); pushMarkdown(converted); }); return parts; }, [value]);
  return <Fragment>{nodes}</Fragment>; }
function TexTableView({ table }: { table: TexTable }) { if (table.rows.length === 0) return null;
  const renderCell = (cell: TexTableCell, key: number, header: boolean) => { const props = { colSpan: cell.colspan > 1 ? cell.colspan : undefined,
      rowSpan: cell.rowspan > 1 ? cell.rowspan : undefined, className: `tex-align-${cell.align}`, };
    const inner = <MathText allowTables={false}>{cell.content}</MathText>; const content = cell.bold ? <strong>{inner}</strong> : inner;
    return header ? <th key={key} {...props}>{content}</th> : <td key={key} {...props}>{content}</td>; }; const [first, ...rest] = table.rows; return (
    <div className="tex-table-wrap">
      <table className="tex-table">
        {first && (<thead>
            <tr>{first.cells.map((cell, index) => renderCell(cell, index, true))}</tr>
          </thead>)}
        <tbody>
          {rest.map((row, rowIndex) => (<tr key={rowIndex}>{row.cells.map((cell, index) => renderCell(cell, index, false))}</tr>))}
        </tbody>
      </table>
    </div>); }
type MathRenderAtom = | { kind: "bold_delim" } | { kind: "newline" } | { kind: "text"; value: string } | { kind: "inline_math"; value: string }
  | { kind: "block"; segment: MathSegment }; function renderBlockSegment(segment: MathSegment, key: string): ReactNode { if (segment.kind === "math") {
    return <RenderedFormula key={key} value={segment.value} display={segment.display} />; }
  if (segment.kind === "tikz") { return (<Suspense key={key} fallback={null}>
        <TikzFigure code={segment.value} renderLabel={(label) => <MathText>{label}</MathText>} />
      </Suspense>); }
  if (segment.kind === "table" && segment.table) { return <TexTableView key={key} table={segment.table} />; }
  if (segment.kind === "image") { return (<span key={key} className="tex-image">
        <img src={segment.value} alt={segment.alt ?? ""} loading="lazy" />
      </span>); }
  return <InlineText key={key} value={segment.value} />; }
function renderMathSegmentsWithBold(segments: MathSegment[]): ReactNode[] { const atoms: MathRenderAtom[] = []; for (const seg of segments) {
    if (seg.kind === "text") { const normalized = seg.value.replace(/\\textbf\{([^{}]*)\}/g, "**$1**"); const lines = normalized.split("\n");
      lines.forEach((line, lineIdx) => { if (lineIdx > 0) atoms.push({ kind: "newline" }); if (!line) return; let pos = 0; while (pos < line.length) {
          const hit = line.indexOf("**", pos); if (hit < 0) { atoms.push({ kind: "text", value: line.slice(pos) }); break; }
          if (hit > pos) { atoms.push({ kind: "text", value: line.slice(pos, hit) }); }
          atoms.push({ kind: "bold_delim" }); pos = hit + 2; } }); } else if (seg.kind === "math" && !seg.display) {
      atoms.push({ kind: "inline_math", value: seg.value }); } else { atoms.push({ kind: "block", segment: seg }); } }
  const out: ReactNode[] = []; let keySeq = 0; let i = 0; while (i < atoms.length) { const atom = atoms[i]!; if (atom.kind === "bold_delim") {
      let closeIdx = -1; for (let j = i + 1; j < atoms.length; j++) { const probe = atoms[j]!; if (probe.kind === "newline" || probe.kind === "block") break;
        if (probe.kind === "bold_delim") { closeIdx = j; break; } }
      if (closeIdx > i + 1) { const innerNodes: ReactNode[] = []; for (let k = i + 1; k < closeIdx; k++) { const inner = atoms[k]!;
          if (inner.kind === "inline_math") { innerNodes.push(<RenderedFormula key={`bm-${keySeq++}`} value={inner.value} display={false} />);
          } else if (inner.kind === "text") { innerNodes.push(<InlineText key={`bt-${keySeq++}`} value={inner.value} />); } }
        out.push(<strong key={`b-${keySeq++}`}>{innerNodes}</strong>); i = closeIdx + 1; continue; }
      out.push(<Fragment key={`rawb-${keySeq++}`}>**</Fragment>); i += 1; continue; }
    if (atom.kind === "newline") { out.push(<Fragment key={`nl-${keySeq++}`}>{"\n"}</Fragment>); } else if (atom.kind === "inline_math") {
      out.push(<RenderedFormula key={`im-${keySeq++}`} value={atom.value} display={false} />); } else if (atom.kind === "text") {
      out.push(<InlineText key={`tx-${keySeq++}`} value={atom.value} />); } else { out.push(renderBlockSegment(atom.segment, `blk-${keySeq++}`)); }
    i += 1; }
  return out; }
export function MathText({ children, text, inline = false, className = "", allowTables = true, }: { children?: string; text?: string; inline?: boolean;
  className?: string; allowTables?: boolean; }) { const source = normalizeLatexListEnvironmentsV34(text ?? children ?? "");
  const segments = useMemo(() => splitTikzBlocks(source, allowTables), [source, allowTables]);
  const renderedNodes = useMemo(() => renderMathSegmentsWithBold(segments), [segments]); return (
    <span className={`tex-content${inline ? " is-inline" : ""} ${className}`.trim()}>
      {renderedNodes}
    </span>); }
function normalizeLatexListEnvironmentsV34(rawInput: string): string {
  if (!rawInput || (!rawInput.includes("\\item") && !rawInput.includes("itemize") && !rawInput.includes("enumerate"))) { return rawInput; }
  const tikzVault: string[] = []; let text = rawInput.replace(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g, (m) => { tikzVault.push(m);
    return `@@V34_TIKZ_${tikzVault.length - 1}@@`; }); const convertInnerList = (env: "itemize" | "enumerate", body: string): string => {
    const parts = body.split(/\\item(?:\s*\[([^\]]*)\])?\s*/); const outLines: string[] = []; const lead = (parts[0] ?? "").trim();
    if (lead) outLines.push(lead); let idx = 1; for (let i = 1; i < parts.length; i += 2) { const customLabel = parts[i];
      const content = (parts[i + 1] ?? "").trim(); if (!content) continue;
      const prefix = customLabel ? `${customLabel.trim()} ` : env === "enumerate" ? `${idx}. ` : "• "; outLines.push(`${prefix}${content}`); idx += 1; }
    return "\n" + outLines.join("\n") + "\n"; }; for (let pass = 0; pass < 4; pass += 1) { const prev = text; text = text.replace(
      /\\begin\{(itemize|enumerate)\}((?:(?!\\begin\{(?:itemize|enumerate)\})[\s\S])*?)\\end\{\1\}/g,
      (_, env: "itemize" | "enumerate", body: string) => convertInnerList(env, body),); if (text === prev) break; }
  text = text .replace(/\\(?:begin|end)\{(?:itemize|enumerate)\}/g, "\n")
    .replace(/(?:^|\n)\s*\\item(?:\s*\[([^\]]*)\])?\s+/g, (_, lbl) => `\n${lbl ? lbl + " " : "• "}`);
  return text.replace(/@@V34_TIKZ_(\d+)@@/g, (_, i) => tikzVault[Number(i)] ?? ""); }
if (typeof document !== "undefined" && !document.getElementById("ht-v34-katex-mobile-fix")) { const st = document.createElement("style");
  st.id = "ht-v34-katex-mobile-fix"; st.textContent = `
    .katex-display { max-width: 100%; overflow-x: auto; overflow-y: hidden; padding: 4px 0; -webkit-overflow-scrolling: touch; }
    .katex { max-width: 100%; text-transform: none !important; letter-spacing: normal !important; }\n    .katex * { text-transform: none !important; letter-spacing: normal !important; }
  `; document.head.appendChild(st); }
function escapeHtmlForMathText(raw: string): string { return raw .replace(/&/g, "&amp;") .replace(/</g, "&lt;") .replace(/>/g, "&gt;") .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;"); }
function renderInlineTextToHtmlString(value: string): string { return value .split("\\\\") .map((chunk) => { const converted = chunk
        .replace(/\\textit\{([^{}]*)\}/g, "*$1*") .replace(/\\emph\{([^{}]*)\}/g, "*$1*") .replace(/\\textbf\{([^{}]*)\}/g, "**$1**"); let out = "";
      let last = 0; for (const match of converted.matchAll(INLINE_MD)) { const index = match.index ?? 0;
        if (index > last) out += escapeHtmlForMathText(converted.slice(last, index)); const token = match[0];
        if (match[1]) out += `<strong>${escapeHtmlForMathText(token.slice(2, -2))}</strong>`;
        else if (match[2]) out += `<em>${escapeHtmlForMathText(token.slice(1, -1))}</em>`;
        else if (match[3]) out += `<code class="tex-code">${escapeHtmlForMathText(token.slice(1, -1))}</code>`; else if (match[4]) {
          const closeBracket = token.indexOf("]("); const href = escapeHtmlForMathText(token.slice(closeBracket + 2, -1));
          const lbl = escapeHtmlForMathText(token.slice(1, closeBracket)); out += `<a href="${href}" target="_blank" rel="noreferrer">${lbl}</a>`; }
        last = index + token.length; }
      if (last < converted.length) out += escapeHtmlForMathText(converted.slice(last)); return out.replace(/\n/g, "<br/>"); }) .join("<br/>"); }
function renderFormulaToHtmlString(value: string, display: boolean): string { const cleaned = sanitizeMathForKatex(value); try {
    const html = katex.renderToString(cleaned, { displayMode: display, throwOnError: true, strict: "ignore", trust: false, output: "htmlAndMathml", });
    return `<span class="math-formula ${display ? "display" : "inline"}" data-math-engine="katex">${html}</span>`; } catch {
    const mjxHtml = renderWithLoadedMathJax(cleaned, display); if (mjxHtml && !mjxHtml.includes('data-mml-node="merror"')) {
      return `<span class="math-formula ${display ? "display" : "inline"}" data-math-engine="mathjax">${mjxHtml}</span>`; }
    if (!cachedMathJaxRenderer) { void loadMathJaxFallback(); }
    try { const html = katex.renderToString(cleaned, { displayMode: display, throwOnError: false, errorColor: "#b45309", strict: "ignore", trust: false,
        output: "htmlAndMathml", }); return `<span class="math-formula ${display ? "display" : "inline"}" data-math-engine="katex">${html}</span>`; } catch {
      return `<code class="tex-unrendered">${escapeHtmlForMathText(value)}</code>`; } } }
export function renderMathToHtmlString(rawInput: string, allowTables = true): string { const ck = `${allowTables ? 1 : 0}:${rawInput}`;
  const hit = lruGetV60(mathHtmlCacheV60, ck); if (hit !== undefined) return hit;
  return lruSetV60(mathHtmlCacheV60, ck, renderMathToHtmlStringUncachedV60(rawInput, allowTables)); }
function renderMathToHtmlStringUncachedV60(rawInput: string, allowTables = true): string {
  const source = normalizeLatexListEnvironmentsV34(String(rawInput ?? "")); if (!source) return ""; const segments = splitTikzBlocks(source, allowTables);
  return segments .map((segment) => { if (segment.kind === "math") { return renderFormulaToHtmlString(segment.value, segment.display); }
      if (segment.kind === "table" && segment.table && segment.table.rows.length > 0) { const [first, ...rest] = segment.table.rows;
        const renderCellHtml = (cell: TexTableCell, tag: "th" | "td") => {
          const spanAttrs = `${cell.colspan > 1 ? ` colspan="${cell.colspan}"` : ""}${cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : ""}`;
          const inner = renderMathToHtmlString(cell.content, false);
          return `<${tag}${spanAttrs} class="tex-align-${cell.align}">${cell.bold ? `<strong>${inner}</strong>` : inner}</${tag}>`; };
        const thead = first ? `<thead><tr>${first.cells.map((c) => renderCellHtml(c, "th")).join("")}</tr></thead>` : ""; const tbody = rest.length
          ? `<tbody>${rest.map((r) => `<tr>${r.cells.map((c) => renderCellHtml(c, "td")).join("")}</tr>`).join("")}</tbody>`
          : ""; return `<div class="tex-table-wrap"><table class="tex-table">${thead}${tbody}</table></div>`; }
      if (segment.kind === "image") {
        return `<span class="tex-image"><img src="${escapeHtmlForMathText(segment.value)}" alt="${escapeHtmlForMathText(segment.alt ?? "")}" loading="lazy" /></span>`;
      }
      if (segment.kind === "tikz") { return `<pre class="tex-tikz-fallback">${escapeHtmlForMathText(segment.value)}</pre>`; }
      return renderInlineTextToHtmlString(segment.value); }) .join(""); }
