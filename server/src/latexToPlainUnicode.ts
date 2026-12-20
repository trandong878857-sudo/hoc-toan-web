// Chuyển đổi biểu thức LaTeX phổ biến sang chuỗi Unicode sạch cho thẻ xem trước OpenGraph (Zalo / Messenger / Facebook)
// và ảnh thẻ chia sẻ bài tập, tuyệt đối không còn dấu $ hay lệnh TeX thô.

const SUPERSCRIPT_MAP: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  "=": "⁼",
  "(": "⁽",
  ")": "⁾",
  "n": "ⁿ",
  "i": "ⁱ",
  "x": "ˣ",
};

const SUBSCRIPT_MAP: Record<string, string> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
  "+": "₊",
  "-": "₋",
  "=": "₌",
  "(": "₍",
  ")": "₎",
  "a": "ₐ",
  "e": "ₑ",
  "i": "ᵢ",
  "j": "ⱼ",
  "k": "ₖ",
  "m": "ₘ",
  "n": "ₙ",
  "o": "ₒ",
  "p": "ₚ",
  "r": "ᵣ",
  "s": "ₛ",
  "t": "ₜ",
  "u": "ᵤ",
  "v": "ᵥ",
  "x": "ₓ",
};

function mapChars(raw: string, table: Record<string, string>): string | null {
  let out = "";
  for (const ch of raw) {
    const mapped = table[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

/** Đọc một nhóm {...} bắt đầu tại vị trí start (phải là '{'), hỗ trợ ngoặc lồng nhau. */
function readBraceGroup(src: string, start: number): { content: string; end: number } | null {
  if (src[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length) {
      i++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return { content: src.slice(start + 1, i), end: i + 1 };
      }
    }
  }
  return null;
}

function skipSpaces(src: string, idx: number): number {
  let i = idx;
  while (i < src.length && (src[i] === " " || src[i] === "\t")) i++;
  return i;
}

function needsParensForFrac(part: string): boolean {
  const s = part.trim();
  if (!s) return false;
  if (s.startsWith("(") && s.endsWith(")")) return false;
  return /[+\-\s=<>]/.test(s);
}

/** Thay toàn bộ \frac / \dfrac / \tfrac (hỗ trợ lồng nhau). */
function replaceFractions(input: string): string {
  let s = input;
  const cmdRe = /\\(?:d|t)?frac(?![A-Za-z])/g;
  for (let pass = 0; pass < 8; pass++) {
    cmdRe.lastIndex = 0;
    const m = cmdRe.exec(s);
    if (!m) break;
    const afterCmd = skipSpaces(s, m.index + m[0].length);
    const num = readBraceGroup(s, afterCmd);
    if (!num) {
      s = s.slice(0, m.index) + s.slice(m.index + m[0].length);
      continue;
    }
    const afterNum = skipSpaces(s, num.end);
    const den = readBraceGroup(s, afterNum);
    if (!den) {
      s = s.slice(0, m.index) + num.content + s.slice(num.end);
      continue;
    }
    const a = replaceFractions(num.content).trim();
    const b = replaceFractions(den.content).trim();
    const aTxt = needsParensForFrac(a) ? `(${a})` : a;
    const bTxt = needsParensForFrac(b) ? `(${b})` : b;
    s = s.slice(0, m.index) + `${aTxt}/${bTxt}` + s.slice(den.end);
  }
  return s;
}

/** Thay toàn bộ \sqrt[n]{x} và \sqrt{x} (hỗ trợ lồng nhau). */
function replaceSqrts(input: string): string {
  let s = input;
  const cmdRe = /\\sqrt(?![A-Za-z])/g;
  for (let pass = 0; pass < 8; pass++) {
    cmdRe.lastIndex = 0;
    const m = cmdRe.exec(s);
    if (!m) break;
    let cursor = skipSpaces(s, m.index + m[0].length);
    let degree = "";
    if (s[cursor] === "[") {
      const closeBracket = s.indexOf("]", cursor + 1);
      if (closeBracket > cursor) {
        degree = s.slice(cursor + 1, closeBracket).trim();
        cursor = skipSpaces(s, closeBracket + 1);
      }
    }
    const arg = readBraceGroup(s, cursor);
    if (!arg) {
      s = s.slice(0, m.index) + "√" + s.slice(cursor);
      continue;
    }
    const inner = replaceSqrts(arg.content).trim();
    const prefix = degree ? `${mapChars(degree, SUPERSCRIPT_MAP) ?? degree}√` : "√";
    s = s.slice(0, m.index) + `${prefix}(${inner})` + s.slice(arg.end);
  }
  return s;
}

/** Thay \overrightarrow{AB}, \vec{u}, \overline{z}, \widehat{ABC}, \text{...}, \mathrm{...}, \mathbf{...}. */
function replaceUnaryCommands(input: string): string {
  let s = input;
  const rules: Array<{ re: RegExp; format: (inner: string) => string }> = [
    { re: /\\(?:over)?rightarrow(?![A-Za-z])/g, format: (inner) => `vectơ ${inner.trim()}` },
    { re: /\\overrightarrow(?![A-Za-z])/g, format: (inner) => `vectơ ${inner.trim()}` },
    { re: /\\vec(?![A-Za-z])/g, format: (inner) => `vectơ ${inner.trim()}` },
    { re: /\\mathbb(?![A-Za-z])/g, format: (inner) => {
      const key = inner.trim();
      if (key === "R") return "ℝ";
      if (key === "N") return "ℕ";
      if (key === "Z") return "ℤ";
      if (key === "Q") return "ℚ";
      if (key === "C") return "ℂ";
      return key;
    } },
    { re: /\\(?:text|textbf|textit|textrm|mathrm|mathbf|mathit|operatorname|mbox|boxed)(?![A-Za-z])/g, format: (inner) => inner },
    { re: /\\(?:overline|bar|widehat|hat|widetilde|tilde)(?![A-Za-z])/g, format: (inner) => inner.trim() },
  ];

  for (const rule of rules) {
    for (let pass = 0; pass < 16; pass++) {
      rule.re.lastIndex = 0;
      const m = rule.re.exec(s);
      if (!m) break;
      const after = skipSpaces(s, m.index + m[0].length);
      const grp = readBraceGroup(s, after);
      if (!grp) {
        // Nếu là \mathbb R không có ngoặc
        const nextChar = s[after];
        if (m[0] === "\\mathbb" && nextChar && /[A-Z]/.test(nextChar)) {
          s = s.slice(0, m.index) + rule.format(nextChar) + s.slice(after + 1);
          continue;
        }
        break;
      }
      s = s.slice(0, m.index) + rule.format(grp.content) + s.slice(grp.end);
    }
  }
  return s;
}

/** Đổi chuỗi LaTeX sang văn bản Unicode tự nhiên, sạch dấu $ và lệnh TeX thô. */
export function latexToPlainUnicode(tex: string, maxLen?: number): string {
  let s = String(tex ?? "");
  if (!s.trim()) return "";

  // Gỡ đánh dấu môi trường & dấu phân cách toán học
  s = s
    .replace(/\\begin\{(?:cases|aligned|align\*?|array|pmatrix|bmatrix|vmatrix)\}(?:\{[^{}]*\})?/g, " ")
    .replace(/\\end\{(?:cases|aligned|align\*?|array|pmatrix|bmatrix|vmatrix)\}/g, " ")
    .replace(/\\\[|\\\]|\\\(|\\\)/g, " ")
    .replace(/\$\$?/g, "")
    .replace(/\{\s*,\s*\}/g, ",")
    .replace(/\\\\/g, "; ")
    .replace(/&/g, " ");

  s = replaceUnaryCommands(s);
  s = replaceFractions(s);
  s = replaceSqrts(s);

  // Ký hiệu toán học chuẩn (lưu ý: không phát sinh ký hiệu tổng chữ cái Hy Lạp viết hoa)
  const symbolPairs: ReadonlyArray<readonly [RegExp, string]> = [
    [/\\leqslant(?![A-Za-z])|\\leq(?![A-Za-z])|\\le(?![A-Za-z])/g, "≤"],
    [/\\geqslant(?![A-Za-z])|\\geq(?![A-Za-z])|\\ge(?![A-Za-z])/g, "≥"],
    [/\\neq(?![A-Za-z])|\\ne(?![A-Za-z])/g, "≠"],
    [/\\approx(?![A-Za-z])/g, "≈"],
    [/\\equiv(?![A-Za-z])/g, "≡"],
    [/\\pm(?![A-Za-z])/g, "±"],
    [/\\mp(?![A-Za-z])/g, "∓"],
    [/\\times(?![A-Za-z])/g, "×"],
    [/\\cdot(?![A-Za-z])/g, "·"],
    [/\\div(?![A-Za-z])/g, "÷"],
    [/\\infty(?![A-Za-z])/g, "∞"],
    [/\\Leftrightarrow(?![A-Za-z])|\\iff(?![A-Za-z])/g, "⇔"],
    [/\\Rightarrow(?![A-Za-z])|\\implies(?![A-Za-z])/g, "⇒"],
    [/\\to(?![A-Za-z])|\\rightarrow(?![A-Za-z])/g, "→"],
    [/\\leftarrow(?![A-Za-z])/g, "←"],
    [/\\notin(?![A-Za-z])/g, "∉"],
    [/\\in(?![A-Za-z])/g, "∈"],
    [/\\subset(?![A-Za-z])|\\subseteq(?![A-Za-z])/g, "⊂"],
    [/\\cup(?![A-Za-z])/g, "∪"],
    [/\\cap(?![A-Za-z])/g, "∩"],
    [/\\emptyset(?![A-Za-z])|\\varnothing(?![A-Za-z])/g, "∅"],
    [/\\forall(?![A-Za-z])/g, "∀"],
    [/\\exists(?![A-Za-z])/g, "∃"],
    [/\\perp(?![A-Za-z])/g, "⊥"],
    [/\\parallel(?![A-Za-z])/g, "∥"],
    [/\\angle(?![A-Za-z])/g, "góc "],
    [/\\circ(?![A-Za-z])/g, "°"],
    [/\\pi(?![A-Za-z])/g, "π"],
    [/\\Delta(?![A-Za-z])/g, "Δ"],
    [/\\alpha(?![A-Za-z])/g, "α"],
    [/\\beta(?![A-Za-z])/g, "β"],
    [/\\gamma(?![A-Za-z])/g, "γ"],
    [/\\theta(?![A-Za-z])/g, "θ"],
    [/\\omega(?![A-Za-z])/g, "ω"],
    [/\\varphi(?![A-Za-z])|\\phi(?![A-Za-z])/g, "φ"],
    [/\\lambda(?![A-Za-z])/g, "λ"],
    [/\\sigma(?![A-Za-z])/g, "σ"],
    [/\\mu(?![A-Za-z])/g, "μ"],
    [/\\sum(?![A-Za-z])/g, "tổng "],
    [/\\int(?![A-Za-z])/g, "∫"],
    [/\\lim(?![A-Za-z])/g, "lim"],
    [/\\sin(?![A-Za-z])/g, "sin"],
    [/\\cos(?![A-Za-z])/g, "cos"],
    [/\\tan(?![A-Za-z])/g, "tan"],
    [/\\cot(?![A-Za-z])/g, "cot"],
    [/\\ln(?![A-Za-z])/g, "ln"],
    [/\\log(?![A-Za-z])/g, "log"],
    [/\\max(?![A-Za-z])/g, "max"],
    [/\\min(?![A-Za-z])/g, "min"],
    [/\\left\s*\./g, ""],
    [/\\right\s*\./g, ""],
    [/\\left(?![A-Za-z])|\\right(?![A-Za-z])|\\middle(?![A-Za-z])|\\big[lr]?(?![A-Za-z])|\\Big[lr]?(?![A-Za-z])|\\bigg[lr]?(?![A-Za-z])|\\Bigg[lr]?(?![A-Za-z])/g, ""],
    [/\\limits(?![A-Za-z])|\\displaystyle(?![A-Za-z])|\\textstyle(?![A-Za-z])/g, ""],
    [/\\q?quad(?![A-Za-z])/g, " "],
    [/\\[,;:! ]/g, " "],
    [/\\\{/g, "{"],
    [/\\\}/g, "}"],
    [/\\\|/g, "||"],
    [/\\%/g, "%"],
  ];

  for (const [re, rep] of symbolPairs) {
    s = s.replace(re, rep);
  }

  // Số mũ: ^{...} và ^x
  s = s.replace(/\^\{([^{}]+)\}/g, (_m, inner: string) => {
    const clean = inner.trim();
    const mapped = mapChars(clean, SUPERSCRIPT_MAP);
    return mapped ?? `^(${clean})`;
  });
  s = s.replace(/\^([0-9a-zA-Z+\-])/g, (_m, ch: string) => SUPERSCRIPT_MAP[ch] ?? `^${ch}`);

  // Chỉ số dưới: _{...} và _x
  s = s.replace(/_\{([^{}]+)\}/g, (_m, inner: string) => {
    const clean = inner.trim();
    const mapped = mapChars(clean, SUBSCRIPT_MAP);
    return mapped ?? `_${clean}`;
  });
  s = s.replace(/_([0-9a-zA-Z])/g, (_m, ch: string) => SUBSCRIPT_MAP[ch] ?? `_${ch}`);

  // Dọn nốt lệnh TeX còn sót và dấu ngoặc nhọn bọc cú pháp
  s = s
    .replace(/\\[A-Za-z]+/g, "")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();

  if (typeof maxLen === "number" && maxLen > 3 && s.length > maxLen) {
    return `${s.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return s;
}
