const MCQ_LETTERS = ["A", "B", "C", "D"] as const; const SUB_LETTERS = ["a", "b", "c", "d"] as const;
export function dedupeExplanationVerdict(explanation: string): string { if (!explanation) return explanation; let out = explanation; const dupVerdictRe =
    /((?:\\textbf\{\s*|\*\*\s*)?(?:Vậy\s+)?(?:ta\s+)?[Cc]họn\s+(?:(?:phương\s+án|đáp\s+án|câu|ý)\s+)?(?:\\textbf\{\s*|\*\*\s*|\$)?([A-D])(?:\s*\}|\s*\*\*|\$)?\s*\.?(?:\s*\}|\s*\*\*)?)(\s+)(?:\\textbf\{\s*|\*\*\s*)?[Cc]họn\s+(?:(?:phương\s+án|đáp\s+án|câu|ý)\s+)?(?:\\textbf\{\s*|\*\*\s*|\$)?\2(?:\s*\}|\s*\*\*|\$)?\s*\.?(?:\s*\}|\s*\*\*)?(?=\s*(?:$|\\vspace|\n|%))/g;
  out = out.replace(dupVerdictRe, "$1"); return out; }
function mapMcqLetterByPerm(letter: string, perm?: number[], origFallback?: string, mappedFallback?: string): string { const upper = letter.toUpperCase();
  if (perm && perm.length === 4) { const origIdx = MCQ_LETTERS.indexOf(upper as (typeof MCQ_LETTERS)[number]); if (origIdx >= 0) {
      const dispIdx = perm.indexOf(origIdx); if (dispIdx >= 0) return MCQ_LETTERS[dispIdx] ?? upper; } }
  if (origFallback && mappedFallback && upper === origFallback.toUpperCase()) { return mappedFallback.toUpperCase(); }
  return letter; }
export function remapMcqExplanation(explanation: string, originalLetter: string, mappedLetter: string, order?: number[],): string {
  if (!explanation) return explanation; let out = dedupeExplanationVerdict(explanation); const isIdentityOrder =
    (!order || order.length !== 4 || order.every((v, idx) => v === idx)) &&
    (!originalLetter || !mappedLetter || originalLetter.toUpperCase() === mappedLetter.toUpperCase()); if (isIdentityOrder) return out;
  const hasFullPerm = Boolean(order && order.length === 4); const forwardVerdictRe =
    /(\b(?:[Cc]họn(?:\s+(?:phương\s+án|đáp\s+án|câu|ý))?|(?:mệnh\s+đề|khẳng\s+định)\s+(?:đúng|sai)\s+là|đáp\s+án(?:\s+(?:đúng|sai|cần\s+chọn|chính\s+xác))?(?:\s+là|\s*[:：])?|phương\s+án(?:\s+(?:đúng|sai|cần\s+chọn|chính\s+xác))?(?:\s+là|\s*[:：])?)\s*(?:\\textbf\{\s*|\*\*\s*|\$)?\s*)([A-D])((?:\s*\}|\s*\*\*|\$)?)(?![0-9A-Za-zÀ-ỹ])/gu;
  let changedAny = false; out = out.replace(forwardVerdictRe, (whole, prefix: string, ltr: string, suffix: string) => {
    const prefixLower = prefix.toLowerCase(); const isExplicitOptionRef = prefixLower.includes("phương án") || prefixLower.includes("đáp án");
    if (!hasFullPerm && !isExplicitOptionRef && originalLetter && ltr.toUpperCase() !== originalLetter.toUpperCase()) { return whole; }
    if (!isExplicitOptionRef && originalLetter && ltr.toUpperCase() !== originalLetter.toUpperCase()) { if (!hasFullPerm) return whole; }
    const mapped = mapMcqLetterByPerm(ltr, order, originalLetter, mappedLetter); if (mapped !== ltr) changedAny = true; return `${prefix}${mapped}${suffix}`;
  }); const reverseVerdictRe =
    /(^|[\s(\[{“"'])((?:\\textbf\{\s*|\*\*\s*|\$)?)([A-D])((?:\s*\}|\s*\*\*|\$)?)(\s+là\s+(?:đáp\s+án|phương\s+án)\s+(?:đúng|chính\s+xác|cần\s+chọn)\b)/gu;
  out = out.replace(reverseVerdictRe, (whole, lead: string, openFmt: string, ltr: string, closeFmt: string, tail: string) => {
    if (!hasFullPerm && originalLetter && ltr.toUpperCase() !== originalLetter.toUpperCase()) { return whole; }
    const mapped = mapMcqLetterByPerm(ltr, order, originalLetter, mappedLetter); if (mapped !== ltr) changedAny = true;
    return `${lead}${openFmt}${mapped}${closeFmt}${tail}`; }); if (changedAny) { out = dedupeExplanationVerdict(out); }
  return out; }
export function remapTrueFalseExplanation(explanation: string, order: number[]): string { if (!explanation || order.length !== 4) return explanation;
  if (order.every((v, idx) => v === idx)) return explanation; const mapSub = (letter: string): string => {
    const origIdx = SUB_LETTERS.indexOf(letter.toLowerCase() as (typeof SUB_LETTERS)[number]); if (origIdx < 0) return letter;
    const dispIdx = order.indexOf(origIdx); const mapped = SUB_LETTERS[dispIdx >= 0 ? dispIdx : origIdx] ?? letter.toLowerCase();
    return letter === letter.toLowerCase() ? mapped : mapped.toUpperCase(); }; const rawLines = explanation.split(/\r?\n/); const lineHeadRe =
    /^(\s*(?:[-+•*]\s+)?(?:\\item\s+)?(?:\\textbf\{\s*|\*\*\s*)?(?:[Ýý]\s+|[Mm]ệnh\s+đề\s+)?)([a-dA-D])(\s*[).](?:\s*\}|\s*\*\*)?)/u; interface TaggedBlock {
    newIdx: number; lines: string[]; }
  const preambleLines: string[] = []; const blocks: TaggedBlock[] = []; const seenOrig = new Set<number>(); for (const ln of rawLines) {
    const m = lineHeadRe.exec(ln); if (m && m[2]) { const origIdx = SUB_LETTERS.indexOf(m[2].toLowerCase() as (typeof SUB_LETTERS)[number]);
      if (origIdx >= 0 && !seenOrig.has(origIdx)) { seenOrig.add(origIdx); const dispIdx = order.indexOf(origIdx); const newLtr = mapSub(m[2]);
        const rewrittenLine = `${m[1]}${newLtr}${m[3]}${ln.slice(m[0].length)}`;
        blocks.push({ newIdx: dispIdx >= 0 ? dispIdx : origIdx, lines: [rewrittenLine] }); continue; } }
    if (blocks.length > 0) { blocks[blocks.length - 1]!.lines.push(ln); } else { preambleLines.push(ln); } }
  const remapInlineRefs = (txt: string): string => txt.replace(
      /(\b(?:[Ýý]|[Mm]ệnh\s+đề|[Kk]hẳng\s+định)\s+(?:\\textbf\{\s*|\*\*\s*)?)([a-d])(\)?(?:\s*\}|\s*\*\*)?)(?![0-9A-Za-zÀ-ỹ])/gu,
      (_w, p1: string, ch: string, p3: string) => `${p1}${mapSub(ch)}${p3}`,); if (blocks.length >= 2) { const footerLines: string[] = [];
    const lastBlock = blocks[blocks.length - 1]!; while (lastBlock.lines.length > 1) { const tail = lastBlock.lines[lastBlock.lines.length - 1]!.trim();
      if (/^(?:Vậy|Tóm\s+lại|Kết\s+luận|Đáp\s+án)\b/iu.test(tail)) { footerLines.unshift(lastBlock.lines.pop()!); } else { break; } }
    blocks.sort((a, b) => a.newIdx - b.newIdx); const joined = [...preambleLines.map(remapInlineRefs), ...blocks.flatMap((b) => b.lines.map(remapInlineRefs)),
      ...footerLines.map(remapInlineRefs),].join("\n"); return joined; }
  const found = new Set<number>(); const inlineRelabeled = explanation.replace(
    /(^|(?:[.;!\n]|\\par\b|\\newline\b|\\\\)\s*)((?:[-+•]\s+)?(?:\\textbf\{\s*|\*\*\s*)?(?:[Ýý]\s+|[Mm]ệnh\s+đề\s+)?)([a-dA-D])(\s*\)(?:\s*\}|\s*\*\*)?)/gu,
    (whole, boundary: string, leadFmt: string, ltr: string, closeParen: string) => {
      const origIdx = SUB_LETTERS.indexOf(ltr.toLowerCase() as (typeof SUB_LETTERS)[number]); if (origIdx < 0) return whole; found.add(origIdx);
      return `${boundary}${leadFmt}${mapSub(ltr)}${closeParen}`; },); if (found.size >= 2) { return remapInlineRefs(inlineRelabeled); }
  return remapInlineRefs(explanation); }
