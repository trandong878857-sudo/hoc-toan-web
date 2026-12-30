// Nhân ánh xạ lời giải & khử trùng lặp kết luận dùng chung duy nhất cho toàn hệ thống:
//   1. exportExamWord (de-ma-XXX-dap-an.docx)
//   2. exportExamsZip (goi-N-de-word-mathtype-kem-dap-an.zip)
//   3. buildExamTex (.tex & .pdf kèm đáp án)
//   4. submitGeneratedExam & gradeShareRow (chấm bài trực tuyến Web + Mobile APK)
//   5. texShuffler.ts (/tron-de xuất gói đề + đáp án Word MathType / LaTeX)

const MCQ_LETTERS = ["A", "B", "C", "D"] as const;
const SUB_LETTERS = ["a", "b", "c", "d"] as const;

/**
 * Khử hiện tượng nhân đôi câu kết luận ở cuối lời giải trong nguồn ngân hàng
 * (ví dụ: "Chọn D. Chọn D.", "\textbf{Chọn D.} Chọn D.", "**Chọn D.** Chọn D.",
 *  "Vậy chọn phương án D. Chọn D.").
 */
export function dedupeExplanationVerdict(explanation: string): string {
  if (!explanation) return explanation;
  let out = explanation;
  // Gộp 2 câu kết luận liền kề cùng chỉ một chữ cái A-D ở cuối/giữa lời giải
  const dupVerdictRe =
    /((?:\\textbf\{\s*|\*\*\s*)?(?:Vậy\s+)?(?:ta\s+)?[Cc]họn\s+(?:(?:phương\s+án|đáp\s+án|câu|ý)\s+)?(?:\\textbf\{\s*|\*\*\s*|\$)?([A-D])(?:\s*\}|\s*\*\*|\$)?\s*\.?(?:\s*\}|\s*\*\*)?)(\s+)(?:\\textbf\{\s*|\*\*\s*)?[Cc]họn\s+(?:(?:phương\s+án|đáp\s+án|câu|ý)\s+)?(?:\\textbf\{\s*|\*\*\s*|\$)?\2(?:\s*\}|\s*\*\*|\$)?\s*\.?(?:\s*\}|\s*\*\*)?(?=\s*(?:$|\\vspace|\n|%))/g;
  out = out.replace(dupVerdictRe, "$1");
  return out;
}

function mapMcqLetterByPerm(letter: string, perm?: number[], origFallback?: string, mappedFallback?: string): string {
  const upper = letter.toUpperCase();
  if (perm && perm.length === 4) {
    const origIdx = MCQ_LETTERS.indexOf(upper as (typeof MCQ_LETTERS)[number]);
    if (origIdx >= 0) {
      const dispIdx = perm.indexOf(origIdx);
      if (dispIdx >= 0) return MCQ_LETTERS[dispIdx] ?? upper;
    }
  }
  if (origFallback && mappedFallback && upper === origFallback.toUpperCase()) {
    return mappedFallback.toUpperCase();
  }
  return letter;
}

/**
 * Đổi chữ cái phương án trắc nghiệm (A/B/C/D) trong lời giải chi tiết theo thứ tự phương án ĐÃ XÁO:
 * - Trước tiên khử trùng lặp "Chọn D. Chọn D.".
 * - Đổi mọi cụm kết luận/đối chứng chỉ định rõ phương án ("Chọn X", "Chọn phương án X",
 *   "Chọn đáp án X", "Vậy mệnh đề đúng là X", "Đáp án đúng là X", "Phương án X sai/đúng...",
 *   "X là đáp án đúng"), kể cả khi bọc \textbf{...}, **...**, $X$.
 * - TUYỆT ĐỐI KHÔNG đụng chữ cái hình học/đại số ("điểm A", "tam giác ABC", "góc B", "cạnh CD",
 *   "tập hợp A", "$A = ...$").
 */
export function remapMcqExplanation(
  explanation: string,
  originalLetter: string,
  mappedLetter: string,
  order?: number[],
): string {
  if (!explanation) return explanation;
  let out = dedupeExplanationVerdict(explanation);

  const isIdentityOrder =
    (!order || order.length !== 4 || order.every((v, idx) => v === idx)) &&
    (!originalLetter || !mappedLetter || originalLetter.toUpperCase() === mappedLetter.toUpperCase());
  if (isIdentityOrder) return out;

  const hasFullPerm = Boolean(order && order.length === 4);

  // 1. Các cụm từ khóa chỉ định đích danh phương án trắc nghiệm đứng TRƯỚC chữ cái A-D:
  //    - "Chọn [phương án|đáp án|câu|ý] X"
  //    - "mệnh đề đúng là X", "khẳng định đúng là X", "khẳng định sai là X"
  //    - "đáp án [đúng|cần chọn] [là|:] X", "phương án [đúng|sai|cần chọn] [là|:] X"
  //    - Khi có đủ mảng hoán vị 4 phương án (order), đổi luôn cả các vế phân tích phương án
  //      như "Phương án A sai", "Ở phương án B", "Loại đáp án C" (nhưng KHÔNG đổi "mệnh đề A"
  //      nếu không có chữ "đúng là/sai là", tránh nhầm tên mệnh đề toán học P, Q, A, B).
  const forwardVerdictRe =
    /(\b(?:[Cc]họn(?:\s+(?:phương\s+án|đáp\s+án|câu|ý))?|(?:mệnh\s+đề|khẳng\s+định)\s+(?:đúng|sai)\s+là|đáp\s+án(?:\s+(?:đúng|sai|cần\s+chọn|chính\s+xác))?(?:\s+là|\s*[:：])?|phương\s+án(?:\s+(?:đúng|sai|cần\s+chọn|chính\s+xác))?(?:\s+là|\s*[:：])?)\s*(?:\\textbf\{\s*|\*\*\s*|\$)?\s*)([A-D])((?:\s*\}|\s*\*\*|\$)?)(?![0-9A-Za-zÀ-ỹ])/gu;

  let changedAny = false;
  out = out.replace(forwardVerdictRe, (whole, prefix: string, ltr: string, suffix: string) => {
    const prefixLower = prefix.toLowerCase();
    const isExplicitOptionRef =
      prefixLower.includes("phương án") || prefixLower.includes("đáp án");
    if (!hasFullPerm && !isExplicitOptionRef && originalLetter && ltr.toUpperCase() !== originalLetter.toUpperCase()) {
      return whole;
    }
    if (!isExplicitOptionRef && originalLetter && ltr.toUpperCase() !== originalLetter.toUpperCase()) {
      // Với từ khóa trần "Chọn X" trong ghi chú phụ (vd "Lưu ý: dễ chọn nhầm B"), nếu có đủ perm 4 chiều thì đổi đúng cả B!
      if (!hasFullPerm) return whole;
    }
    const mapped = mapMcqLetterByPerm(ltr, order, originalLetter, mappedLetter);
    if (mapped !== ltr) changedAny = true;
    return `${prefix}${mapped}${suffix}`;
  });

  // 2. Mẫu đảo ngược: "X là đáp án đúng" / "X là phương án đúng"
  const reverseVerdictRe =
    /(^|[\s(\[{“"'])((?:\\textbf\{\s*|\*\*\s*|\$)?)([A-D])((?:\s*\}|\s*\*\*|\$)?)(\s+là\s+(?:đáp\s+án|phương\s+án)\s+(?:đúng|chính\s+xác|cần\s+chọn)\b)/gu;
  out = out.replace(reverseVerdictRe, (whole, lead: string, openFmt: string, ltr: string, closeFmt: string, tail: string) => {
    if (!hasFullPerm && originalLetter && ltr.toUpperCase() !== originalLetter.toUpperCase()) {
      return whole;
    }
    const mapped = mapMcqLetterByPerm(ltr, order, originalLetter, mappedLetter);
    if (mapped !== ltr) changedAny = true;
    return `${lead}${openFmt}${mapped}${closeFmt}${tail}`;
  });

  // 3. Khử lần nữa nếu sau khi ánh xạ phát sinh 2 câu "Chọn B. Chọn B." trùng nhau
  if (changedAny) {
    out = dedupeExplanationVerdict(out);
  }
  return out;
}

/**
 * Đổi nhãn ý a)/b)/c)/d) trong lời giải Phần II (Đúng/Sai) theo thứ tự ý ĐÃ XÁO (`order`),
 * đồng thời tự động sắp xếp lại các dòng giải theo thứ tự hiển thị mới a) -> b) -> c) -> d)
 * khi lời giải được tách thành từng dòng theo ý.
 */
export function remapTrueFalseExplanation(explanation: string, order: number[]): string {
  if (!explanation || order.length !== 4) return explanation;
  if (order.every((v, idx) => v === idx)) return explanation;

  const mapSub = (letter: string): string => {
    const origIdx = SUB_LETTERS.indexOf(letter.toLowerCase() as (typeof SUB_LETTERS)[number]);
    if (origIdx < 0) return letter;
    const dispIdx = order.indexOf(origIdx);
    const mapped = SUB_LETTERS[dispIdx >= 0 ? dispIdx : origIdx] ?? letter.toLowerCase();
    return letter === letter.toLowerCase() ? mapped : mapped.toUpperCase();
  };

  // Trường hợp 1: Lời giải chia theo từng dòng cho các ý a), b), c), d) -> đổi nhãn VÀ sắp xếp lại dòng a -> b -> c -> d
  const rawLines = explanation.split(/\r?\n/);
  const lineHeadRe =
    /^(\s*(?:[-+•*]\s+)?(?:\\item\s+)?(?:\\textbf\{\s*|\*\*\s*)?(?:[Ýý]\s+|[Mm]ệnh\s+đề\s+)?)([a-dA-D])(\s*[).](?:\s*\}|\s*\*\*)?)/u;

  interface TaggedBlock {
    newIdx: number;
    lines: string[];
  }
  const preambleLines: string[] = [];
  const blocks: TaggedBlock[] = [];
  const seenOrig = new Set<number>();

  for (const ln of rawLines) {
    const m = lineHeadRe.exec(ln);
    if (m && m[2]) {
      const origIdx = SUB_LETTERS.indexOf(m[2].toLowerCase() as (typeof SUB_LETTERS)[number]);
      if (origIdx >= 0 && !seenOrig.has(origIdx)) {
        seenOrig.add(origIdx);
        const dispIdx = order.indexOf(origIdx);
        const newLtr = mapSub(m[2]);
        const rewrittenLine = `${m[1]}${newLtr}${m[3]}${ln.slice(m[0].length)}`;
        blocks.push({ newIdx: dispIdx >= 0 ? dispIdx : origIdx, lines: [rewrittenLine] });
        continue;
      }
    }
    if (blocks.length > 0) {
      blocks[blocks.length - 1]!.lines.push(ln);
    } else {
      preambleLines.push(ln);
    }
  }

  // Đổi các tham chiếu chéo bên trong thân câu kiểu "ý a", "mệnh đề b", "ở câu c)"
  const remapInlineRefs = (txt: string): string =>
    txt.replace(
      /(\b(?:[Ýý]|[Mm]ệnh\s+đề|[Kk]hẳng\s+định)\s+(?:\\textbf\{\s*|\*\*\s*)?)([a-d])(\)?(?:\s*\}|\s*\*\*)?)(?![0-9A-Za-zÀ-ỹ])/gu,
      (_w, p1: string, ch: string, p3: string) => `${p1}${mapSub(ch)}${p3}`,
    );

  if (blocks.length >= 2) {
    // Nếu dòng cuối của block cuối chứa câu kết luận chung (vd "Vậy đáp án: Đ-S-Đ-S"), tách ra footer trước khi sort!
    const footerLines: string[] = [];
    const lastBlock = blocks[blocks.length - 1]!;
    while (lastBlock.lines.length > 1) {
      const tail = lastBlock.lines[lastBlock.lines.length - 1]!.trim();
      if (/^(?:Vậy|Tóm\s+lại|Kết\s+luận|Đáp\s+án)\b/iu.test(tail)) {
        footerLines.unshift(lastBlock.lines.pop()!);
      } else {
        break;
      }
    }
    blocks.sort((a, b) => a.newIdx - b.newIdx);
    const joined = [
      ...preambleLines.map(remapInlineRefs),
      ...blocks.flatMap((b) => b.lines.map(remapInlineRefs)),
      ...footerLines.map(remapInlineRefs),
    ].join("\n");
    return joined;
  }

  // Trường hợp 2: Lời giải viết gộp trên cùng 1 đoạn ("a) Đúng. b) Sai. c) Đúng. d) Sai.")
  const found = new Set<number>();
  const inlineRelabeled = explanation.replace(
    /(^|(?:[.;!\n]|\\par\b|\\newline\b|\\\\)\s*)((?:[-+•]\s+)?(?:\\textbf\{\s*|\*\*\s*)?(?:[Ýý]\s+|[Mm]ệnh\s+đề\s+)?)([a-dA-D])(\s*\)(?:\s*\}|\s*\*\*)?)/gu,
    (whole, boundary: string, leadFmt: string, ltr: string, closeParen: string) => {
      const origIdx = SUB_LETTERS.indexOf(ltr.toLowerCase() as (typeof SUB_LETTERS)[number]);
      if (origIdx < 0) return whole;
      found.add(origIdx);
      return `${boundary}${leadFmt}${mapSub(ltr)}${closeParen}`;
    },
  );

  if (found.size >= 2) {
    return remapInlineRefs(inlineRelabeled);
  }
  return remapInlineRefs(explanation);
}
