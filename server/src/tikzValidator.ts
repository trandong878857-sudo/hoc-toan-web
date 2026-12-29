// K5-4: Bộ kiểm định TikZ nghiêm ngặt — KHÔNG cấp PASS nếu câu hỏi/lời giải chứa khối TikZ
// bị lỗi gói/lệnh không hỗ trợ, dính bẫy pgfmath lũy thừa chẵn trên số âm, lỗi cú pháp,
// hoặc dựng ra SVG rỗng/lỗi/cắt cụt khung nhìn -> bắt buộc chuyển trạng thái `needs_review`.

import { tikzToSvg } from "./tikz";
import { isSafeTikzCode } from "./tikzImage";

export type TikzAuditStatus = "no_tikz" | "pass" | "needs_review";

export interface TikzIssue {
  code:
    | "TIKZ_UNSAFE_TEX"
    | "TIKZ_UNBALANCED_ENV"
    | "TIKZ_UNBALANCED_BRACES"
    | "TIKZ_UNSUPPORTED_PACKAGE_OR_ENV"
    | "TIKZ_UNSUPPORTED_COMMAND"
    | "TIKZ_PGFMATH_EVEN_POWER_TRAP"
    | "TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR"
    | "TIKZ_SVG_EMPTY_OR_FAILED"
    | "TIKZ_SVG_CLIPPED_OR_INVALID_VIEWBOX";
  detail: string;
  blockIndex: number;
  snippet?: string;
}

export interface TikzValidationResult {
  hasTikz: boolean;
  blockCount: number;
  status: TikzAuditStatus;
  ok: boolean;
  issues: TikzIssue[];
}

const SUPPORTED_TIKZ_ENVS = new Set([
  "tikzpicture",
  "scope",
  "axis",
  "semilogxaxis",
  "semilogyaxis",
  "loglogaxis",
  "pgfonlayer",
  "array",
  "matrix",
  "pmatrix",
  "bmatrix",
  "Bmatrix",
  "vmatrix",
  "Vmatrix",
  "cases",
  "aligned",
  "gathered",
  "tabular",
  "minipage",
]);

const EXPLICITLY_UNSUPPORTED_ENVS = new Set([
  "pspicture",
  "circuitikz",
  "chemfig",
  "asy",
  "asypicture",
  "gnuplot",
  "mpost",
  "forest",
  "tikzcd",
  "venndiagram",
  "bchart",
  "smartdiagram",
  "bytefield",
  "karnaugh-map",
]);

// Danh sách các lệnh TikZ/PGF/pgfplots/tkz-tab/tkz-euclide/LaTeX hợp lệ trong thân tikzpicture
// (phạm vi ngoài biểu thức toán $...$).
const ALLOWED_TIKZ_BODY_COMMANDS = new Set([
  // Cấu trúc & nhóm
  "begin", "end", "def", "edef", "gdef", "let", "newcommand", "renewcommand", "pgfmathsetmacro",
  "pgfmathparse", "pgfmathresult", "pgfmathtruncatemacro", "pgfmathdeclarefunction",
  "pgfmathprintnumber", "pgfkeys", "pgfplotsset", "tikzset", "tikzstyle", "usetikzlibrary",
  "colorlet", "definecolor", "foreach", "ifnum", "ifdim", "ifx", "else", "fi", "relax",
  // Lệnh vẽ TikZ cốt lõi
  "path", "draw", "fill", "filldraw", "shade", "shadedraw", "clip", "clipdraw", "pattern",
  "node", "coordinate", "pic", "matrix", "graph", "useasboundingbox", "pgfresetboundingbox",
  "plot", "addplot", "addplot3", "addlegendentry", "legend", "addplots", "pgfplotsinvokeforeach",
  "foreach", "x", "y", "z", "t", "r", "i", "j", "k", "n", "m", "a", "b", "c", "d", "p", "q", "u", "v",
  // Tọa độ / hằng / biến thường dùng
  "pi", "pgfpoint", "pgfpointanchor", "pgfextra", "endpgfextra",
  // Kiểu chữ / hộp / căn lề trong node
  "textbf", "textit", "textrm", "textsf", "texttt", "text", "mbox", "hbox", "vbox", "parbox",
  "footnotesize", "scriptsize", "tiny", "small", "normalsize", "large", "Large", "LARGE", "huge",
  "bfseries", "itshape", "rmfamily", "sffamily", "ttfamily", "centering", "raggedright", "raggedleft",
  "color", "textcolor", "colorbox", "fcolorbox", "underline", "overline", "phantom", "hphantom", "vphantom",
  "rule", "strut", "hspace", "vspace", "quad", "qquad", "enspace", "thinspace", "smallskip", "medskip", "bigskip",
  "newline", "cr", "hline", "cline", "multicolumn", "multirow", "arraystretch",
  // Lệnh toán đôi khi viết ngoài $...$
  "dfrac", "frac", "tfrac", "sqrt", "sin", "cos", "tan", "cot", "ln", "log", "exp", "abs", "deg", "rad",
  "vec", "overrightarrow", "widehat", "angle", "circ", "degree", "infty", "pm", "mp", "times", "cdot", "le", "ge", "leq", "geq", "neq",
  // Gói tkz-tab (đã nạp sẵn trong buildTikzFigureTex)
  "tkzTabInit", "tkzTabLine", "tkzTabVar", "tkzTabVal", "tkzTabIma", "tkzTabImaFrom", "tkzTabSetup",
  // Gói tkz-euclide (đã nạp sẵn trong buildTikzFigureTex)
  "tkzInit", "tkzClip", "tkzAxeXY", "tkzAxeX", "tkzAxeY", "tkzGrid", "tkzFct", "tkzDefPoint",
  "tkzDefPoints", "tkzDefShiftPoint", "tkzDefMidPoint", "tkzDefPointBy", "tkzDefLine", "tkzDefCircle",
  "tkzDefTriangleCenter", "tkzDefBarycentricPoint", "tkzInterLL", "tkzInterLC", "tkzInterCC",
  "tkzGetPoint", "tkzGetPoints", "tkzGetFirstPoint", "tkzGetSecondPoint", "tkzGetLength", "tkzGetAngle",
  "tkzCalcLength", "tkzFindAngle", "tkzDrawPoint", "tkzDrawPoints", "tkzDrawSegment", "tkzDrawSegments",
  "tkzDrawLine", "tkzDrawLines", "tkzDrawPolygon", "tkzDrawCircle", "tkzDrawArc", "tkzDrawSector",
  "tkzDrawAltitude", "tkzDrawMedian", "tkzDrawBisector", "tkzFillPolygon", "tkzFillCircle", "tkzFillSector",
  "tkzLabelPoint", "tkzLabelPoints", "tkzLabelSegment", "tkzLabelSegments", "tkzLabelLine", "tkzLabelAngle",
  "tkzMarkRightAngle", "tkzMarkAngle", "tkzMarkAngles", "tkzMarkSegment", "tkzMarkSegments",
  "tkzCompass", "tkzSetUpPoint", "tkzSetUpLine", "tkzSetUpStyle", "tkzText",
  // Một số lệnh pgf / tikz-3dplot phụ trợ an toàn
  "pgfdeclarelayer", "pgfsetlayers", "pgfinterruptboundingbox", "endpgfinterruptboundingbox",
  "spy", "nodepart", "label", "pin", "edge", "child", "to", "controls", "and",
]);

const EXPLICITLY_UNSUPPORTED_CMDS = [
  /\\usepackage(?:\[[^\]]*\])?\{[^}]+\}/i,
  /\\usetikzlibrary\{[^}]*(?:3d|perspective|lindenmayersystems|folding|calendar|datavisualization|graphdrawing|babel|external)[^}]*\}/i,
  /\\ps(?:set|line|plot|frame|circle|arc|grid|axes|dot|polygon|curve)\b/i,
  /\\chemfig\b/i,
  /\\pgfplotstableread\b/i,
  /\\addplot\s+table\s+file\b/i,
  /\\tdplotsetmaincoords\b/i,
  /\\tdplotdrawarc\b/i,
  /\\tdplotsetrotatedcoords\b/i,
  /\\tz(?:axes|fn|dot|line|node|plot)\b/i,
  /\\gnuplot\b/i,
];

/** Tách tất cả khối TikZ từ danh sách trường TeX (đề bài, phương án, lời giải). */
export function extractTikzBlocksFromTex(texts: Array<string | null | undefined>): string[] {
  const blocks: string[] = [];
  for (const raw of texts) {
    if (!raw || (!raw.includes("tikzpicture") && !raw.includes("@@TIKZ@@"))) continue;
    let working = raw;
    // 1) Tách mốc @@TIKZ@@...@@/TIKZ@@
    const markerRe = /@@TIKZ@@([\s\S]*?)@@\/TIKZ@@/g;
    working = working.replace(markerRe, (_m, inner: string) => {
      const trimmed = inner.trim();
      if (trimmed) blocks.push(trimmed);
      return " ";
    });
    // 2) Nếu còn @@TIKZ@@ không đóng cặp -> giữ lại để validator báo lỗi
    if (working.includes("@@TIKZ@@")) {
      const idx = working.indexOf("@@TIKZ@@");
      blocks.push(working.slice(idx));
      continue;
    }
    // 3) Tách khối \begin{tikzpicture}...\end{tikzpicture} trực tiếp
    const envRe = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;
    let match: RegExpExecArray | null;
    while ((match = envRe.exec(working)) !== null) {
      blocks.push(match[0]);
    }
    // 4) Kiểm tra trường hợp \begin{tikzpicture} bị mở mà thiếu \end{tikzpicture}
    const remainder = working.replace(envRe, "");
    if (/\\begin\{tikzpicture\}|\\end\{tikzpicture\}/.test(remainder)) {
      blocks.push(remainder.trim());
    }
  }
  return blocks;
}

/** Xóa chú thích `%...` (không xóa `\%`) khỏi mã TikZ. */
function stripTexComments(code: string): string {
  return code
    .split(/\r?\n/)
    .map((line) => {
      let out = "";
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i]!;
        if (ch === "\\" && i + 1 < line.length) {
          out += ch + line[i + 1]!;
          i += 1;
          continue;
        }
        if (ch === "%") break;
        out += ch;
      }
      return out;
    })
    .join("\n");
}

/** Kiểm tra ngoặc cân bằng `{}` và `[]` (bỏ qua escape `\{`, `\}`, `\[`, `\]`). */
function hasBalancedDelimiters(code: string): { ok: boolean; detail?: string } {
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i]!;
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "{") braceDepth += 1;
    else if (ch === "}") {
      braceDepth -= 1;
      if (braceDepth < 0) return { ok: false, detail: "Thừa dấu ngoặc nhọn đóng '}' trong khối TikZ." };
    } else if (ch === "[") bracketDepth += 1;
    else if (ch === "]") {
      bracketDepth -= 1;
      if (bracketDepth < 0) return { ok: false, detail: "Thừa dấu ngoặc vuông đóng ']' trong khối TikZ." };
    }
  }
  if (braceDepth !== 0) return { ok: false, detail: `Thiếu ${braceDepth} dấu ngoặc nhọn đóng '}' trong khối TikZ.` };
  if (bracketDepth !== 0) return { ok: false, detail: `Thiếu ${bracketDepth} dấu ngoặc vuông đóng ']' trong khối TikZ.` };
  return { ok: true };
}

/**
 * Loại bỏ nội dung nhãn toán `$ ... $` và nội dung text của `node { ... }`
 * để kiểm tra lệnh TikZ ở lớp vẽ không báo nhầm ký hiệu LaTeX toán trong nhãn.
 */
function stripMathAndNodeText(code: string): string {
  let out = "";
  let i = 0;
  while (i < code.length) {
    const ch = code[i]!;
    if (ch === "\\" && i + 1 < code.length) {
      out += ch + code[i + 1]!;
      i += 2;
      continue;
    }
    if (ch === "$") {
      const isDouble = code[i + 1] === "$";
      const endToken = isDouble ? "$$" : "$";
      let j = i + endToken.length;
      while (j < code.length) {
        if (code[j] === "\\") {
          j += 2;
          continue;
        }
        if (code.startsWith(endToken, j)) {
          j += endToken.length;
          break;
        }
        j += 1;
      }
      out += " ";
      i = j;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Phát hiện lỗi pgfmath lũy thừa chẵn trên số/biến âm và lỗi miền vẽ đồ thị:
 * 1) `-\x^2`, `-\x^4`, `-x^2`, `-x^4`, `-2^2` trong biểu thức plot/addplot/pgfmath:
 *    Trong pgfmath, dấu trừ 1 ngôi bám chặt hơn `^` nên `-\x^2` bị tính thành `(-\x)^2 = +\x^2` (lật ngược parabol/đồ thị!)
 *    hoặc `-(\x)^2` (an toàn) vs `-\x^2` (SAI NGHIÊM TRỌNG trong pgfmath!).
 * 2) `(\x)^(1/2)`, `pow(\x, 0.5)`, `sqrt(\x)`, `ln(\x)` trên miền có giá trị âm (domain=-a:b với a>0).
 * 3) `(\x)^(2/3)` / `pow(x, 1/3)` trên miền âm (pgfmath báo `Cannot compute ...` với cơ số âm mũ không nguyên).
 * 4) Chia cho 0 tại tiệm cận nằm gọn trong miền `domain=a:b` (vd `1/\x` với `domain=-2:2`).
 */
function detectPgfmathTraps(cleanCode: string, blockIndex: number): TikzIssue[] {
  const issues: TikzIssue[] = [];
  const exprContexts: Array<{ expr: string; domainMin: number | null; domainMax: number | null; snippet: string }> = [];

  // Tìm các lệnh plot / \addplot / \tkzFct / \pgfmathparse / \pgfmathsetmacro
  const plotRe = /(?:\\addplot3?(?:\s*\[([^\]]*)\])?\s*(?:coordinates\s*\{[^}]*\}|\{([^}]*)\}|([^;]+))|plot\s*(?:\[([^\]]*)\])?\s*\(([^)]+)\)|\\tkzFct\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}|\\pgfmath(?:parse|setmacro(?:\s*\{\\[A-Za-z]+\})?)\s*\{([^}]*)\})/g;
  let m: RegExpExecArray | null;
  while ((m = plotRe.exec(cleanCode)) !== null) {
    const opts = m[1] || m[4] || m[6] || "";
    const expr = (m[2] || m[3] || m[5] || m[7] || m[8] || "").trim();
    if (!expr) continue;
    let domainMin: number | null = null;
    let domainMax: number | null = null;
    const domMatch = opts.match(/domain\s*=\s*(-?\d+(?:\.\d+)?)\s*:\s*(-?\d+(?:\.\d+)?)/);
    if (domMatch) {
      domainMin = Number(domMatch[1]);
      domainMax = Number(domMatch[2]);
    }
    exprContexts.push({ expr, domainMin, domainMax, snippet: m[0].slice(0, 120) });
  }

  for (const ctx of exprContexts) {
    // 1) Bẫy lũy thừa chẵn pgfmath: `-\x^2`, `-x^2`, `-\x^4`, `-2^2`, `-\t^2`, `(-x)^2` không sai, nhưng `-\x^2` hoặc `-\x^{2}` hoặc `-x^2` SAI!
    // Cũng kiểm tra `-\x^2` ở dạng `(..., -\x^2)` hoặc `{-\x^2 + 2*\x}`.
    // Lưu ý: `-(\x)^2` có ngoặc nên pgfmath vẫn tính `-((\x)^2)` nếu viết `-1*(\x)^2`, còn `-(\x)^2` trong pgfmath thực tế VẪN có bản cũ hiểu thành `(-(\x))^2` nếu không có `-1*` hoặc `-((\x)^2)`!
    // Cụ thể: `-\x^2`, `-x^2`, `-\x^{2}`, `-x^{4}`, `-\t^2`, `-(\d+)^2` (số mũ chẵn 2,4,6,8).
    const evenPowerTrapRe = /(?:^|[,({=+\s])-\s*(?:\\?[xt]|(?:\d+(?:\.\d+)?))\s*\^\s*\{?\s*(?:[2468]|\d*[02468])\s*\}?(?![\d.])/;
    if (evenPowerTrapRe.test(ctx.expr)) {
      issues.push({
        code: "TIKZ_PGFMATH_EVEN_POWER_TRAP",
        detail: `Biểu thức TikZ dính lỗi pgfmath lũy thừa chẵn trên dấu trừ 1 ngôi ("${ctx.expr.slice(0, 80)}") — trong pgfmath, -x^2 bị tính thành (-x)^2 = +x^2 làm lật ngược đồ thị. Hãy viết dạng -1*(x)^2 hoặc -(pow(x,2)).`,
        blockIndex,
        snippet: ctx.snippet,
      });
    }

    // 2) Lũy thừa số âm không đóng ngoặc hoặc mũ phân số trên miền âm (vd `domain=-3:3` với `\x^(1/3)` hoặc `sqrt(\x)` hoặc `ln(\x)`)
    if (ctx.domainMin !== null && ctx.domainMax !== null) {
      if (ctx.domainMin > ctx.domainMax) {
        issues.push({
          code: "TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR",
          detail: `Miền domain=${ctx.domainMin}:${ctx.domainMax} bị ngược (min > max).`,
          blockIndex,
          snippet: ctx.snippet,
        });
      }
      if (ctx.domainMin < 0) {
        if (/(?:sqrt|ln|log10|log2)\s*\(\s*\\?[xt]\s*\)/.test(ctx.expr)) {
          issues.push({
            code: "TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR",
            detail: `Miền vẽ chứa x < 0 (domain=${ctx.domainMin}:${ctx.domainMax}) nhưng biểu thức gọi sqrt/ln/log trực tiếp của x gây lỗi pgfmath.`,
            blockIndex,
            snippet: ctx.snippet,
          });
        }
        if (/\\?[xt]\s*\^\s*\(\s*\d+\s*\/\s*\d+\s*\)/.test(ctx.expr) || /pow\s*\(\s*\\?[xt]\s*,\s*(?:0?\.\d+|\d+\/\d+)\s*\)/.test(ctx.expr)) {
          issues.push({
            code: "TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR",
            detail: `Miền vẽ chứa x < 0 với lũy thừa số mũ không nguyên gây lỗi pgfmath (Cannot compute negative base to fractional power).`,
            blockIndex,
            snippet: ctx.snippet,
          });
        }
      }
      // 3) Chia cho 0 tại tiệm cận x = 0 nằm trong miền liên tục (domainMin <= 0 && domainMax >= 0)
      if (ctx.domainMin <= 0 && ctx.domainMax >= 0 && /\/\s*(?:\(\s*)?\\?[xt](?:\s*\))?(?![A-Za-z0-9_])/.test(ctx.expr)) {
        issues.push({
          code: "TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR",
          detail: `Đồ thị có phép chia cho x trên miền đi qua 0 (domain=${ctx.domainMin}:${ctx.domainMax}) gây tràn số pgfmath (Division by zero / Dimension too large).`,
          blockIndex,
          snippet: ctx.snippet,
        });
      }
    }

    // 4) Phép chia trực tiếp cho 0 tường minh `/0` hoặc `sqrt(-...)`
    if (/\/\s*0(?![.\d])/.test(ctx.expr) || /sqrt\s*\(\s*-\s*\d/.test(ctx.expr)) {
      issues.push({
        code: "TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR",
        detail: `Biểu thức pgfmath có phép toán bất hợp lệ (chia cho 0 hoặc căn số âm): "${ctx.expr.slice(0, 80)}".`,
        blockIndex,
        snippet: ctx.snippet,
      });
    }
  }

  return issues;
}

/** Kiểm tra chất lượng SVG sinh ra từ `tikzToSvg`: không rỗng, không lỗi viewBox, không nổ kích thước / cắt cụt. */
export function inspectRenderedTikzSvg(svg: string | null, blockIndex: number): TikzIssue | null {
  if (!svg || !svg.trim()) {
    return {
      code: "TIKZ_SVG_EMPTY_OR_FAILED",
      detail: "Bộ dựng SVG TikZ trả về rỗng hoặc không hỗ trợ lệnh vẽ trong hình này.",
      blockIndex,
    };
  }
  const hasVisiblePrimitive = /<(?:polyline|polygon|path|circle|rect|ellipse|line|text)\b/i.test(svg);
  if (!hasVisiblePrimitive) {
    return {
      code: "TIKZ_SVG_EMPTY_OR_FAILED",
      detail: "SVG TikZ sinh ra không có phần tử hình học nào (hình trắng).",
      blockIndex,
    };
  }
  if (/\b(?:NaN|Infinity|-Infinity)\b/.test(svg)) {
    return {
      code: "TIKZ_SVG_CLIPPED_OR_INVALID_VIEWBOX",
      detail: "SVG TikZ chứa tọa độ NaN/Infinity gây vỡ hoặc cắt cụt khung hình.",
      blockIndex,
    };
  }
  const vbMatch = svg.match(/viewBox="([^"]+)"/);
  const widthMatch = svg.match(/\bwidth="([\d.]+)"/);
  const heightMatch = svg.match(/\bheight="([\d.]+)"/);
  const w = Number(widthMatch?.[1] ?? 0);
  const h = Number(heightMatch?.[1] ?? 0);
  if (!vbMatch || !Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16) {
    return {
      code: "TIKZ_SVG_CLIPPED_OR_INVALID_VIEWBOX",
      detail: `Khung nhìn SVG TikZ bị suy biến hoặc quá nhỏ (width=${w}, height=${h}).`,
      blockIndex,
    };
  }
  const vbNums = vbMatch[1]!.trim().split(/\s+/).map(Number);
  if (vbNums.length !== 4 || vbNums.some((n) => !Number.isFinite(n)) || vbNums[2]! <= 0 || vbNums[3]! <= 0) {
    return {
      code: "TIKZ_SVG_CLIPPED_OR_INVALID_VIEWBOX",
      detail: `Thuộc tính viewBox SVG TikZ không hợp lệ ("${vbMatch[1]}").`,
      blockIndex,
    };
  }
  // Bùng nổ kích thước hoặc tỉ lệ méo cực đoan (triệu chứng Dimension too large / tọa độ văng khỏi khung)
  if (w > 4000 || h > 4000 || w / h > 25 || h / w > 25) {
    return {
      code: "TIKZ_SVG_CLIPPED_OR_INVALID_VIEWBOX",
      detail: `Kích thước SVG TikZ bất thường (${w}×${h}px — nghi tràn/cắt cụt khung nhìn).`,
      blockIndex,
    };
  }
  return null;
}

/** Kiểm định 1 khối TikZ độc lập. */
export function validateSingleTikzBlock(rawBlock: string, blockIndex = 0): TikzIssue[] {
  const issues: TikzIssue[] = [];
  const trimmed = rawBlock.trim();

  if (!trimmed) {
    issues.push({
      code: "TIKZ_SVG_EMPTY_OR_FAILED",
      detail: "Khối TikZ trống rỗng.",
      blockIndex,
    });
    return issues;
  }

  if (!isSafeTikzCode(trimmed)) {
    issues.push({
      code: "TIKZ_UNSAFE_TEX",
      detail: "Khối TikZ chứa lệnh TeX không được phép (\\usepackage, \\input, \\write, \\documentclass...).",
      blockIndex,
      snippet: trimmed.slice(0, 100),
    });
  }

  const cleanCode = stripTexComments(trimmed);

  // Kiểm tra cặp mở/đóng môi trường \begin{...} / \end{...}
  const envStack: string[] = [];
  const envTokenRe = /\\(begin|end)\{([^}]+)\}/g;
  let envMatch: RegExpExecArray | null;
  let sawTikzPicture = false;
  while ((envMatch = envTokenRe.exec(cleanCode)) !== null) {
    const kind = envMatch[1]!;
    const envName = envMatch[2]!.trim();
    if (envName === "tikzpicture") sawTikzPicture = true;
    if (EXPLICITLY_UNSUPPORTED_ENVS.has(envName)) {
      issues.push({
        code: "TIKZ_UNSUPPORTED_PACKAGE_OR_ENV",
        detail: `Môi trường \\begin{${envName}} không được hỗ trợ trong trình biên dịch TikZ chuẩn.`,
        blockIndex,
        snippet: envMatch[0],
      });
    } else if (!SUPPORTED_TIKZ_ENVS.has(envName)) {
      issues.push({
        code: "TIKZ_UNSUPPORTED_PACKAGE_OR_ENV",
        detail: `Môi trường \\begin{${envName}} chưa nằm trong danh sách môi trường TikZ được hỗ trợ.`,
        blockIndex,
        snippet: envMatch[0],
      });
    }
    if (kind === "begin") {
      envStack.push(envName);
    } else {
      const top = envStack.pop();
      if (top !== envName) {
        issues.push({
          code: "TIKZ_UNBALANCED_ENV",
          detail: `Lệch cặp môi trường TikZ: gặp \\end{${envName}} khi đang mở ${top ? `\\begin{${top}}` : "(trống)"}.`,
          blockIndex,
        });
      }
    }
  }
  if (!sawTikzPicture) {
    issues.push({
      code: "TIKZ_UNBALANCED_ENV",
      detail: "Khối @@TIKZ@@ thiếu cặp \\begin{tikzpicture}...\\end{tikzpicture}.",
      blockIndex,
    });
  }
  if (envStack.length > 0) {
    issues.push({
      code: "TIKZ_UNBALANCED_ENV",
      detail: `Thiếu lệnh đóng \\end{${envStack[envStack.length - 1]}} trong khối TikZ.`,
      blockIndex,
    });
  }

  // Kiểm tra ngoặc cân bằng
  const balance = hasBalancedDelimiters(cleanCode);
  if (!balance.ok) {
    issues.push({
      code: "TIKZ_UNBALANCED_BRACES",
      detail: balance.detail ?? "Ngoặc trong khối TikZ không cân bằng.",
      blockIndex,
    });
  }

  // Kiểm tra gói / lệnh cấm rõ ràng
  for (const re of EXPLICITLY_UNSUPPORTED_CMDS) {
    const hit = cleanCode.match(re);
    if (hit) {
      issues.push({
        code: "TIKZ_UNSUPPORTED_PACKAGE_OR_ENV",
        detail: `Khối TikZ dùng gói/lệnh ngoài hỗ trợ: "${hit[0]}".`,
        blockIndex,
        snippet: hit[0],
      });
    }
  }

  // Thu thập macro tự định nghĩa (\def\foo, \pgfmathsetmacro{\hA}, \newcommand{\bar}) để không báo nhầm
  const localMacros = new Set<string>();
  const defRe = /\\(?:def|edef|gdef|let|pgfmathsetmacro|pgfmathtruncatemacro|newcommand|renewcommand)\s*\{?\\([A-Za-z@]+)/g;
  let dm: RegExpExecArray | null;
  while ((dm = defRe.exec(cleanCode)) !== null) {
    if (dm[1]) localMacros.add(dm[1]);
  }
  const foreachRe = /\\foreach\s+\\([A-Za-z]+)/g;
  let fm: RegExpExecArray | null;
  while ((fm = foreachRe.exec(cleanCode)) !== null) {
    if (fm[1]) localMacros.add(fm[1]);
  }

  // Kiểm tra các lệnh lạ trong lớp vẽ (ngoài $...$)
  const strippedDrawCode = stripMathAndNodeText(cleanCode);
  const cmdRe = /\\([A-Za-z]{2,})/g;
  const seenUnknown = new Set<string>();
  let cm: RegExpExecArray | null;
  while ((cm = cmdRe.exec(strippedDrawCode)) !== null) {
    const cmdName = cm[1]!;
    if (ALLOWED_TIKZ_BODY_COMMANDS.has(cmdName) || localMacros.has(cmdName)) continue;
    // Bỏ qua chữ cái viết tắt trong label không kẹp $ (nhưng vẫn chặn các lệnh lạ rõ ràng)
    if (seenUnknown.has(cmdName)) continue;
    seenUnknown.add(cmdName);
    issues.push({
      code: "TIKZ_UNSUPPORTED_COMMAND",
      detail: `Khối TikZ chứa lệnh không nằm trong danh mục hỗ trợ: "\\${cmdName}".`,
      blockIndex,
      snippet: `\\${cmdName}`,
    });
  }

  // Kiểm tra bẫy pgfmath lũy thừa chẵn & miền xác định
  issues.push(...detectPgfmathTraps(cleanCode, blockIndex));

  // Với khối TikZ thuần (không dùng pgfplots/tkz-tab/tkz-euclide vốn cần pdflatex biên dịch):
  // bắt buộc kiểm tra dựng SVG thật bằng `tikzToSvg` — SVG rỗng/null/lỗi khung nhìn -> `needs_review`!
  const usesLatexOnlyPackages =
    /\\begin\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis)\}|\\addplot|\\tkz[A-Za-z]+/.test(cleanCode);

  if (!usesLatexOnlyPackages && issues.length === 0) {
    const svg = tikzToSvg(trimmed);
    const svgIssue = inspectRenderedTikzSvg(svg, blockIndex);
    if (svgIssue) {
      issues.push(svgIssue);
    }
  }

  return issues;
}

/**
 * Kiểm định toàn bộ khối TikZ trong 1 câu hỏi (đề bài, đề chung, phương án, lời giải).
 * - Nếu không có khối TikZ -> `status: "no_tikz"`, `ok: true`.
 * - Nếu mọi khối TikZ hợp lệ -> `status: "pass"`, `ok: true`.
 * - Nếu có BẤT KỲ lỗi gói/lệnh, bẫy pgfmath lũy thừa chẵn, hoặc SVG rỗng/cắt cụt -> `status: "needs_review"`, `ok: false`.
 */
export function validateQuestionTikz(fields: {
  promptTex?: string | null;
  sharedStemTex?: string | null;
  options?: Array<string | null | undefined>;
  explanationTex?: string | null;
}): TikzValidationResult {
  const texts: Array<string | null | undefined> = [
    fields.sharedStemTex,
    fields.promptTex,
    ...(fields.options ?? []),
    fields.explanationTex,
  ];
  const blocks = extractTikzBlocksFromTex(texts);
  if (blocks.length === 0) {
    return { hasTikz: false, blockCount: 0, status: "no_tikz", ok: true, issues: [] };
  }
  const issues: TikzIssue[] = [];
  blocks.forEach((block, idx) => {
    issues.push(...validateSingleTikzBlock(block, idx));
  });
  return {
    hasTikz: true,
    blockCount: blocks.length,
    status: issues.length === 0 ? "pass" : "needs_review",
    ok: issues.length === 0,
    issues,
  };
}
