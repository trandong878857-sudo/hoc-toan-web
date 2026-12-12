// Vẽ lại hình TikZ thành SVG dạng chuỗi, phía máy chủ — dùng khi xuất PDF.
// Phần parser được chép nguyên từ client/src/TikzFigure.tsx (cùng một bộ
// lệnh hỗ trợ: \node, \coordinate, \draw --/|-/-|, khung rectangle, lưới
// grid, \fill, circle, plot, \foreach, tọa độ calc) để hình trong PDF khớp
// với hình xem trước trong app. Hình dùng cấu trúc chưa hỗ trợ (đường
// cong, arc/ellipse, gói tkz-tab…) thì parser đánh dấu unsupported và
// tikzToSvg trả null để phía gọi hiện ghi chú thay vì một hình sai. Nhãn
// được rút gọn thành chữ thường (bỏ $, thay lệnh Hy Lạp bằng ký tự
// Unicode) vì trong file SVG in ấn không có bộ gõ công thức chạy kèm.

// cài LaTeX + gói tikz.

type Pt = { x: number; y: number };
type LineEl = { kind: "line"; pts: Pt[]; closed: boolean; arrow: boolean; dashed: boolean; stroke: string; width: number; fill: string | null };
type CircleEl = { kind: "circle"; c: Pt; r: number; stroke: string; fill: string | null; dashed: boolean };
type BoxEl = { kind: "box"; c: Pt; w: number; h: number; fill: string; stroke: string };
type El = LineEl | CircleEl | BoxEl;
type LabelEl = { pos: Pt; text: string; anchor: string };
interface Ctx {
  points: Map<string, Pt>;
  macros: Map<string, string>;
  styles: Map<string, string>;
  els: El[];
  labels: LabelEl[];
  unsupported: boolean;
}

const BASE_COLORS: Record<string, string> = {
  orange: "#e8833a", blue: "#2563eb", red: "#dc2626", green: "#15803d",
  gray: "#6b7280", grey: "#6b7280", black: "#1f2937", white: "#ffffff",
  yellow: "#ca8a04", purple: "#7c3aed", brown: "#92400e", cyan: "#0891b2", magenta: "#c026d3",
};

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
function mixHex(a: string, b: string, pctA: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const t = Math.max(0, Math.min(100, pctA)) / 100;
  const mix = (x: number, y: number) => Math.round(x * t + y * (1 - t));
  return `rgb(${mix(r1, r2)}, ${mix(g1, g2)}, ${mix(b1, b2)})`;
}
// "orange!12" -> orange pha 12% với trắng; "red!80!black" -> 80% đỏ + 20% đen.
function tikzColor(spec: string, fallback = "#374151"): string {
  const parts = spec.split("!").map((part) => part.trim());
  const base = BASE_COLORS[parts[0] ?? ""];
  if (!base) return fallback;
  if (parts.length === 1) return base;
  const pct = Number(parts[1]);
  if (!Number.isFinite(pct)) return base;
  const other = parts[2] ? (BASE_COLORS[parts[2]] ?? "#ffffff") : "#ffffff";
  return mixHex(base, other, pct);
}
function colorFromOptions(options: string, fallback?: string): string | undefined {
  const match = options.match(/(?:^|[,\s])(orange|blue|red|green|gray|grey|black|white|yellow|purple|brown|cyan|magenta)(!\d+(?:!(?:black|white|gray|grey|red|blue|green|orange))?)?/);
  return match ? tikzColor(match[0].trim().replace(/^[,\s]+/, ""), fallback) : undefined;
}
function fillFromOptions(options: string): string | null {
  const match = options.match(/fill\s*=\s*([A-Za-z]+(?:!\d+(?:![A-Za-z]+)?)?)/);
  return match?.[1] ? tikzColor(match[1], "#e5e7eb") : null;
}

// Đọc nhóm { ... } / [ ... ] cân bằng ngoặc, tôn trọng ký tự thoát \.
function readBalanced(text: string, start: number, open: string, close: string): { content: string; end: number } | null {
  if (text[start] !== open) return null;
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\") { i += 1; continue; }
    if (char === open) depth += 1;
    if (char === close) { depth -= 1; if (depth === 0) return { content: text.slice(start + 1, i), end: i + 1 }; }
  }
  return null;
}
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\") { i += 1; continue; }
    if (char === "{" || char === "(" || char === "[") depth += 1;
    if (char === "}" || char === ")" || char === "]") depth -= 1;
    if (char === separator && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts;
}

function preprocessTrig(expr: string): string {
  let out = "";
  let i = 0;
  while (i < expr.length) {
    const match = expr.slice(i).match(/^(sin|cos|tan)\(/);
    if (!match) { out += expr[i]; i += 1; continue; }
    const fn = match[1] ?? "sin";
    const openAt = i + match[0].length - 1;
    const group = readBalanced(expr, openAt, "(", ")");
    if (!group) { out += expr[i]; i += 1; continue; }
    let inner = preprocessTrig(group.content).trim();
    let radians = false;
    if (/\s+r$/.test(inner)) { radians = true; inner = inner.replace(/\s+r$/, "").trim(); }
    out += `${fn}${radians ? "r" : "d"}(${inner})`;
    i = group.end;
  }
  return out;
}

function evalExpr(raw: string, ctx: Ctx, xVar?: number): number {
  let expr = raw.trim();
  if (!expr) return 0;
  // Thay macro \hA -> (1.2)… trước, tên dài thay trước.
  const names = [...ctx.macros.keys()].sort((a, b) => b.length - a.length);
  for (const name of names) expr = expr.replace(new RegExp(`\\\\${name}(?![A-Za-z])`, "g"), `(${ctx.macros.get(name)})`);
  expr = expr.replace(/\\pi\b/g, `(${Math.PI})`);
  if (xVar !== undefined) expr = expr.replace(/\\x\b/g, `(${xVar})`);
  expr = preprocessTrig(expr);
  expr = expr.replace(/(\d+(?:\.\d+)?)\s*(cm|mm|pt|em)\b/g, "$1");
  const value = evaluateArithmetic(expr);
  return value !== null && Number.isFinite(value) ? value : 0;
}

const ARITH_FUNCTIONS: Record<string, (value: number) => number> = {
  sind: (deg) => Math.sin((deg * Math.PI) / 180),
  cosd: (deg) => Math.cos((deg * Math.PI) / 180),
  tand: (deg) => Math.tan((deg * Math.PI) / 180),
  sinr: Math.sin, cosr: Math.cos, tanr: Math.tan,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log,
};

// Bộ tính biểu thức số học nhỏ (cộng/trừ/nhân/chia/lũy thừa/ngoặc/hàm lượng
// giác) — thay cho eval để tính tọa độ và đồ thị TikZ ngay trên trình duyệt.
function evaluateArithmetic(source: string): number | null {
  const tokens: (number | string)[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i] ?? "";
    if (/\s/.test(char)) { i += 1; continue; }
    if (/[\d.]/.test(char)) {
      let j = i;
      while (j < source.length && /[\d.]/.test(source[j] ?? "")) j += 1;
      const num = Number(source.slice(i, j));
      if (!Number.isFinite(num)) return null;
      tokens.push(num);
      i = j;
      continue;
    }
    if (/[A-Za-z]/.test(char)) {
      let j = i;
      while (j < source.length && /[A-Za-z]/.test(source[j] ?? "")) j += 1;
      tokens.push(source.slice(i, j));
      i = j;
      continue;
    }
    if ("+-*/^(),".includes(char)) { tokens.push(char); i += 1; continue; }
    return null;
  }
  let pos = 0;
  const peek = () => tokens[pos];
  function parseExpr(): number | null {
    let value = parseTerm();
    if (value === null) return null;
    while (peek() === "+" || peek() === "-") {
      const op = tokens[pos++] as string;
      const rhs = parseTerm();
      if (rhs === null) return null;
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }
  function parseTerm(): number | null {
    let value = parseFactor();
    if (value === null) return null;
    while (peek() === "*" || peek() === "/") {
      const op = tokens[pos++] as string;
      const rhs = parseFactor();
      if (rhs === null) return null;
      value = op === "*" ? value * rhs : value / rhs;
    }
    return value;
  }
  function parseFactor(): number | null {
    if (peek() === "-") { pos += 1; const inner = parseFactor(); return inner === null ? null : -inner; }
    if (peek() === "+") { pos += 1; return parseFactor(); }
    const base = parseAtom();
    if (base === null) return null;
    if (peek() === "^") {
      pos += 1;
      const exponent = parseFactor();
      if (exponent === null) return null;
      return Math.pow(base, exponent);
    }
    return base;
  }
  function parseAtom(): number | null {
    const token = tokens[pos++];
    if (typeof token === "number") return token;
    if (token === "(") {
      const value = parseExpr();
      if (tokens[pos++] !== ")") return null;
      return value;
    }
    if (typeof token === "string" && ARITH_FUNCTIONS[token]) {
      if (tokens[pos++] !== "(") return null;
      const arg = parseExpr();
      if (arg === null || tokens[pos++] !== ")") return null;
      return ARITH_FUNCTIONS[token]?.(arg) ?? null;
    }
    return null;
  }
  const result = parseExpr();
  return result !== null && pos >= tokens.length ? result : null;
}

function parsePointAtom(spec: string, ctx: Ctx): Pt | null {
  const text = spec.trim();
  if (!text) return null;
  if (text.startsWith("(")) {
    const group = readBalanced(text, 0, "(", ")");
    if (group && group.end === text.length) {
      const inner = group.content.trim();
      const parts = splitTop(inner, ",");
      if (parts.length === 2) return { x: evalExpr(parts[0] ?? "", ctx), y: evalExpr(parts[1] ?? "", ctx) };
      const named = ctx.points.get(inner);
      if (named) return { ...named };
      return parsePoint(inner, ctx);
    }
  }
  const named = ctx.points.get(text.replace(/\.center$/, ""));
  if (named) return { ...named };
  const parts = splitTop(text, ",");
  if (parts.length === 2) return { x: evalExpr(parts[0] ?? "", ctx), y: evalExpr(parts[1] ?? "", ctx) };
  return null;
}

function parsePoint(specRaw: string, ctx: Ctx): Pt | null {
  let text = specRaw.trim().replace(/^\$/, "").replace(/\$$/, "").trim();
  if (!text) return null;
  const bangParts = splitTop(text, "!");
  if (bangParts.length === 3) {
    const from = parsePoint(bangParts[0] ?? "", ctx);
    const to = parsePoint(bangParts[2] ?? "", ctx);
    const t = evalExpr(bangParts[1] ?? "0", ctx);
    if (from && to) return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  }
  const plusParts = splitTop(text, "+");
  if (plusParts.length > 1 && plusParts.every((part) => part.trim().startsWith("(") || ctx.points.has(part.trim()))) {
    let sum: Pt | null = null;
    for (const part of plusParts) {
      const point = parsePointAtom(part, ctx) ?? parsePoint(part, ctx);
      if (!point) return null;
      sum = sum ? { x: sum.x + point.x, y: sum.y + point.y } : { ...point };
    }
    return sum;
  }
  return parsePointAtom(text, ctx);
}

function anchorOf(options: string): string {
  if (/below\s+right/.test(options)) return "below-right";
  if (/below\s+left/.test(options)) return "below-left";
  if (/above\s+right/.test(options)) return "above-right";
  if (/above\s+left/.test(options)) return "above-left";
  if (/\bbelow\b/.test(options)) return "below";
  if (/\babove\b/.test(options)) return "above";
  if (/\bleft\b/.test(options)) return "left";
  if (/\bright\b/.test(options)) return "right";
  return "mid";
}
function cleanLabel(text: string): string {
  let value = text.trim();
  if (value.startsWith("{") && value.endsWith("}")) value = value.slice(1, -1).trim();
  return value.replace(/\\\\/g, "\n").replace(/\\bfseries|\\small|\\large|\\footnotesize|\\scriptsize/g, "").trim();
}

function parseNode(code: string, start: number, ctx: Ctx, command: "node" | "coordinate"): number {
  let i = start + command.length + 1; // bỏ qua "\node"
  const skipWs = () => { while (i < code.length && /\s/.test(code[i] ?? "")) i += 1; };
  skipWs();
  let options = "";
  if (code[i] === "[") { const group = readBalanced(code, i, "[", "]"); if (group) { options = group.content; i = group.end; } }
  skipWs();
  let name = "";
  if (code[i] === "(") { const group = readBalanced(code, i, "(", ")"); if (group) { name = group.content.trim(); i = group.end; } }
  skipWs();
  let pos: Pt | null = null;
  if (code.startsWith("at", i) && /[\s(]/.test(code[i + 2] ?? " ")) {
    i += 2;
    skipWs();
    const endBrace = code.indexOf("{", i);
    const endSemi = code.indexOf(";", i);
    const specEnd = endBrace >= 0 && (endSemi < 0 || endBrace < endSemi) ? endBrace : endSemi;
    if (specEnd > i) { pos = parsePoint(code.slice(i, specEnd), ctx); i = specEnd; }
  }
  skipWs();
  let label = "";
  if (code[i] === "{") { const group = readBalanced(code, i, "{", "}"); if (group) { label = group.content; i = group.end; } }
  const point = pos ?? { x: 0, y: 0 };
  if (name) ctx.points.set(name, point);
  if (command === "node") {
    const styleOptions = options.split(",").map((part) => part.trim()).map((part) => ctx.styles.get(part) ?? part).join(",");
    const effective = `${options},${styleOptions}`;
    const boxed = /(^|,)\s*draw\b/.test(effective) || /minimum\s+size/.test(effective);
    if (boxed) {
      const sizeMatch = effective.match(/minimum\s+size\s*=\s*([\d.]+)/);
      const size = sizeMatch ? Number(sizeMatch[1]) : 0.8;
      ctx.els.push({ kind: "box", c: point, w: size, h: size, fill: fillFromOptions(effective) ?? "#ffffff", stroke: colorFromOptions(effective) ?? "#374151" });
    }
    const text = cleanLabel(label);
    if (text) ctx.labels.push({ pos: point, text, anchor: boxed ? "mid" : anchorOf(effective) });
  }
  const semi = code.indexOf(";", i);
  return semi >= 0 ? semi + 1 : i;
}

function parsePath(code: string, start: number, ctx: Ctx, filled: boolean, commandName?: string): number {
  const command = commandName ?? (filled ? "fill" : "draw");
  let i = start + command.length + 1;
  const skipWs = () => { while (i < code.length && /\s/.test(code[i] ?? "")) i += 1; };
  skipWs();
  let options = "";
  if (code[i] === "[") { const group = readBalanced(code, i, "[", "]"); if (group) { options = group.content; i = group.end; } }
  const semi = code.indexOf(";", i);
  const bodyEnd = semi >= 0 ? semi : code.length;
  const body = code.slice(i, bodyEnd);
  const stroke = colorFromOptions(options) ?? "#374151";
  const dashed = /dashed/.test(options);
  const arrow = /->/.test(options);
  const fillColor = filled ? (colorFromOptions(options) ?? fillFromOptions(options) ?? "#e5e7eb") : fillFromOptions(options);
  const widthMatch = options.match(/line\s+width\s*=\s*([\d.]+)pt/);
  const width = widthMatch ? Math.max(1, Number(widthMatch[1]) * 1.4)
    : /ultra\s+thick/.test(options) ? 3
    : /very\s+thick/.test(options) ? 2.4
    : /\bthick\b/.test(options) ? 2
    : /very\s+thin/.test(options) ? 0.7
    : /\bthin\b/.test(options) ? 1
    : 1.6;

  if (body.includes("plot")) {
    const domainMatch = (options + body).match(/domain\s*=\s*(-?[\d.]+)\s*:\s*(-?[\d.]+)/);
    const from = domainMatch ? Number(domainMatch[1]) : -3;
    const to = domainMatch ? Number(domainMatch[2]) : 3;
    if (body.includes("function")) { ctx.unsupported = true; return bodyEnd + 1; }
    if (body.includes("coordinates")) {
      const pts: Pt[] = [];
      const after = body.slice(body.indexOf("coordinates"));
      for (const coordMatch of after.matchAll(/\(([^()]*)\)/g)) {
        const point = parsePoint(`(${coordMatch[1] ?? ""})`, ctx);
        if (point) pts.push(point);
      }
      if (pts.length >= 2) ctx.els.push({ kind: "line", pts, closed: false, arrow: false, dashed, stroke, width, fill: null });
      else ctx.unsupported = true;
      return bodyEnd + 1;
    }
    const varAt = body.indexOf("(\\x");
    let expr = "";
    if (varAt >= 0) {
      const coordGroup = readBalanced(body, varAt, "(", ")");
      if (coordGroup) {
        const commaAt = coordGroup.content.indexOf(",");
        if (commaAt >= 0) {
          expr = coordGroup.content.slice(commaAt + 1).trim();
          if (expr.startsWith("{") && expr.endsWith("}")) expr = expr.slice(1, -1).trim();
        }
      }
    }
    if (expr) {
      const pts: Pt[] = [];
      const steps = 90;
      for (let step = 0; step <= steps; step += 1) {
        const x = from + ((to - from) * step) / steps;
        pts.push({ x, y: evalExpr(expr, ctx, x) });
      }
      ctx.els.push({ kind: "line", pts, closed: false, arrow: false, dashed, stroke, width, fill: null });
    } else ctx.unsupported = true;
    return bodyEnd + 1;
  }

  // Quét thân lệnh theo đúng ngữ nghĩa đường đi của TikZ, kèm nhãn
  // node[...] {...} gắn trên đoạn.
  //
  // BÀI HỌC TỪ LỖI HÌNH BẢNG BIẾN THIÊN: bản quét cũ gom MỌI điểm trong
  // thân lệnh thành một polyline duy nhất và bỏ qua từ khóa
  // "rectangle"/"grid", nên khung bảng vẽ bằng "\draw (0,0) rectangle
  // (10,3)" bị nối hai góc đối thành một đường chéo xuyên cả hình, các
  // đoạn rời trong cùng một lệnh cũng bị nối liền vào nhau — hình hiện ra
  // sai hẳn mà không hề có cảnh báo. Bản quét này tách đoạn con (subpath)
  // đúng như TikZ: một điểm chỉ nối với điểm trước khi giữa chúng có "--"
  // (hoặc "|-", "-|"); "rectangle" dựng thành khung kín, "grid" dựng
  // thành lưới; cấu trúc chưa dựng lại được (cung "arc", "ellipse",
  // đường cong ".. controls", "edge", "let"…) thì đánh dấu unsupported
  // để giao diện hiện ghi chú kèm mã gốc thay vì một hình sai.
  interface Seg { pts: Pt[]; closed: boolean }
  const segments: Seg[] = [];
  const newSeg = (): Seg => ({ pts: [], closed: false });
  let seg: Seg = newSeg();
  let join: "--" | "|-" | "-|" | null = null;
  let rectFrom: Pt | null = null;
  let gridFrom: Pt | null = null;
  let gridStepX = 1;
  let gridStepY = 1;
  let lastPoint: Pt | null = null;
  const flushSeg = () => { if (seg.pts.length) segments.push(seg); seg = newSeg(); };
  const pushPoint = (point: Pt) => {
    if (rectFrom) {
      const a = rectFrom;
      rectFrom = null;
      segments.push({ pts: [{ x: a.x, y: a.y }, { x: point.x, y: a.y }, { x: point.x, y: point.y }, { x: a.x, y: point.y }], closed: true });
      lastPoint = point;
      join = null;
      return;
    }
    if (gridFrom) {
      const a = gridFrom;
      gridFrom = null;
      const x0 = Math.min(a.x, point.x);
      const x1 = Math.max(a.x, point.x);
      const y0 = Math.min(a.y, point.y);
      const y1 = Math.max(a.y, point.y);
      const stepX = gridStepX > 0 ? gridStepX : 1;
      const stepY = gridStepY > 0 ? gridStepY : 1;
      for (let gx = x0; gx <= x1 + 1e-9; gx += stepX) segments.push({ pts: [{ x: gx, y: y0 }, { x: gx, y: y1 }], closed: false });
      if (x1 - (x0 + Math.floor((x1 - x0) / stepX) * stepX) > 1e-6) segments.push({ pts: [{ x: x1, y: y0 }, { x: x1, y: y1 }], closed: false });
      for (let gy = y0; gy <= y1 + 1e-9; gy += stepY) segments.push({ pts: [{ x: x0, y: gy }, { x: x1, y: gy }], closed: false });
      if (y1 - (y0 + Math.floor((y1 - y0) / stepY) * stepY) > 1e-6) segments.push({ pts: [{ x: x0, y: y1 }, { x: x1, y: y1 }], closed: false });
      lastPoint = point;
      join = null;
      return;
    }
    if (seg.pts.length && join && lastPoint) {
      if (join === "|-") seg.pts.push({ x: lastPoint.x, y: point.y });
      if (join === "-|") seg.pts.push({ x: point.x, y: lastPoint.y });
      seg.pts.push(point);
    } else {
      flushSeg();
      seg.pts.push(point);
    }
    lastPoint = point;
    join = null;
  };
  // Đọc lastPoint qua hàm có kiểu trả về tường minh: lastPoint chỉ được
  // gán trong các closure nên TS thu hẹp nó thành null ở thân hàm chính.
  const getLastPoint = (): Pt | null => lastPoint;
  let cursor = 0;
  while (cursor < body.length) {
    const char = body[cursor] ?? "";
    if (char === "$" && body[cursor + 1] === "(") {
      // Tọa độ calc nguyên khối $(...)$ — đọc trọn tới dấu $ đóng để
      // parsePoint xử lý cả phép (A)+(1,0) / (A)!0.5!(B).
      const closeDollar = body.indexOf("$", cursor + 1);
      if (closeDollar > cursor) {
        const point = parsePoint(body.slice(cursor, closeDollar + 1), ctx);
        if (point) pushPoint(point);
        cursor = closeDollar + 1;
        continue;
      }
    }
    if (char === "(" || (char === "$" && body[cursor + 1] === "(")) {
      const specStart = char === "$" ? cursor + 1 : cursor;
      const group = readBalanced(body, specStart, "(", ")");
      if (!group) { cursor += 1; continue; }
      let spec = body.slice(specStart, group.end);
      let end = group.end;
      if (body[end] === "$") { spec = `$${spec}$`; end += 1; }
      const point = parsePoint(spec, ctx);
      if (point) pushPoint(point);
      cursor = end;
      continue;
    }
    if (body.startsWith("--", cursor)) { join = "--"; cursor += 2; continue; }
    if (body.startsWith("|-", cursor)) { join = "|-"; cursor += 2; continue; }
    if (body.startsWith("-|", cursor)) { join = "-|"; cursor += 2; continue; }
    if (body.startsWith("..", cursor)) { ctx.unsupported = true; cursor += 2; continue; }
    if (/[A-Za-z]/.test(char)) {
      let wj = cursor;
      while (wj < body.length && /[A-Za-z]/.test(body[wj] ?? "")) wj += 1;
      const word = body.slice(cursor, wj);
      if (word === "rectangle") { rectFrom = seg.pts.pop() ?? lastPoint; cursor = wj; continue; }
      if (word === "grid") {
        gridFrom = seg.pts.pop() ?? lastPoint;
        let k = wj;
        while (k < body.length && /\s/.test(body[k] ?? "")) k += 1;
        let stepSpec = options;
        if (body[k] === "[") { const group = readBalanced(body, k, "[", "]"); if (group) { stepSpec = `${options},${group.content}`; k = group.end; } }
        const stepMatch = stepSpec.match(/(?:^|[,\s])step\s*=\s*([\d.]+)/);
        const xStepMatch = stepSpec.match(/xstep\s*=\s*([\d.]+)/);
        const yStepMatch = stepSpec.match(/ystep\s*=\s*([\d.]+)/);
        if (stepMatch?.[1]) { gridStepX = Number(stepMatch[1]); gridStepY = Number(stepMatch[1]); }
        if (xStepMatch?.[1]) gridStepX = Number(xStepMatch[1]);
        if (yStepMatch?.[1]) gridStepY = Number(yStepMatch[1]);
        cursor = k;
        continue;
      }
      if (word === "circle") {
        let k = wj;
        while (k < body.length && /\s/.test(body[k] ?? "")) k += 1;
        let radius: number | null = null;
        if (body[k] === "[") {
          const group = readBalanced(body, k, "[", "]");
          if (group) { const rm = group.content.match(/radius\s*=\s*([^\s,\]]+)/); if (rm?.[1]) radius = evalExpr(rm[1], ctx); k = group.end; }
        } else if (body[k] === "(") {
          const group = readBalanced(body, k, "(", ")");
          if (group) { const rawR = group.content.trim(); radius = /pt$/.test(rawR) ? evalExpr(rawR, ctx) * 0.035 : evalExpr(rawR, ctx); k = group.end; }
        }
        if (lastPoint && radius !== null && radius > 0) {
          ctx.els.push({ kind: "circle", c: lastPoint, r: Math.max(0.03, radius), stroke, fill: filled ? stroke : fillColor, dashed });
          if (seg.pts.length && seg.pts[seg.pts.length - 1] === lastPoint) seg.pts.pop();
        } else ctx.unsupported = true;
        cursor = Math.max(k, wj);
        continue;
      }
      if (word === "cycle") { seg.closed = true; join = null; cursor = wj; continue; }
      if (word === "to") {
        let k = wj;
        while (k < body.length && /\s/.test(body[k] ?? "")) k += 1;
        if (body[k] === "[") { const group = readBalanced(body, k, "[", "]"); if (group && /out\s*=|in\s*=|bend/.test(group.content)) ctx.unsupported = true; }
        join = "--";
        cursor = wj;
        continue;
      }
      if (word === "arc" || word === "ellipse" || word === "parabola" || word === "controls" || word === "sin" || word === "cos" || word === "edge" || word === "let") { ctx.unsupported = true; cursor = wj; continue; }
      if (word !== "node") { cursor = wj; continue; }
    }
    if (body.startsWith("node", cursor)) {
      let j = cursor + 4;
      while (j < body.length && /\s/.test(body[j] ?? "")) j += 1;
      let nodeOptions = "";
      if (body[j] === "[") { const group = readBalanced(body, j, "[", "]"); if (group) { nodeOptions = group.content; j = group.end; } }
      while (j < body.length && /\s/.test(body[j] ?? "")) j += 1;
      let nodeName = "";
      if (body[j] === "(") { const nameGroup = readBalanced(body, j, "(", ")"); if (nameGroup) { nodeName = nameGroup.content.trim(); j = nameGroup.end; } }
      while (j < body.length && /\s/.test(body[j] ?? "")) j += 1;
      if (body[j] === "{") {
        const group = readBalanced(body, j, "{", "}");
        if (group) {
          const text = cleanLabel(group.content);
          const prev = seg.pts.length >= 2 ? seg.pts[seg.pts.length - 2] : null;
          const lp = getLastPoint();
          const at = /midway/.test(nodeOptions) && prev && lp ? { x: (prev.x + lp.x) / 2, y: (prev.y + lp.y) / 2 } : lp;
          if (text && at) ctx.labels.push({ pos: at, text, anchor: anchorOf(nodeOptions) });
          if (nodeName && lastPoint) ctx.points.set(nodeName, lastPoint);
          j = group.end;
        }
      }
      cursor = Math.max(j, cursor + 4);
      continue;
    }
    cursor += 1;
  }
  flushSeg();
  for (const segment of segments) {
    if (segment.pts.length >= 2) ctx.els.push({ kind: "line", pts: segment.pts, closed: segment.closed, arrow, dashed, stroke, width, fill: fillColor });
    else if (segment.pts.length === 1 && filled) ctx.els.push({ kind: "circle", c: segment.pts[0] ?? { x: 0, y: 0 }, r: 0.05, stroke, fill: stroke, dashed });
  }
  return bodyEnd + 1;
}

function parseForeach(code: string, start: number, ctx: Ctx): number {
  let i = start + "\\foreach".length;
  const skipWs = () => { while (i < code.length && /\s/.test(code[i] ?? "")) i += 1; };
  skipWs();
  const inAt = code.indexOf(" in ", i);
  if (inAt < 0) return i;
  const vars = code.slice(i, inAt).split("/").map((part) => part.trim().replace(/^\\/, ""));
  i = inAt + 4;
  skipWs();
  if (code[i] !== "{") return i;
  const listGroup = readBalanced(code, i, "{", "}");
  if (!listGroup) return i;
  i = listGroup.end;
  skipWs();
  if (code[i] !== "{") return i;
  const bodyGroup = readBalanced(code, i, "{", "}");
  if (!bodyGroup) return i;
  i = bodyGroup.end;
  const rawItems = splitTop(listGroup.content, ",").map((part) => part.trim());
  const items: string[] = [];
  for (let itemIndex = 0; itemIndex < rawItems.length; itemIndex += 1) {
    const item = rawItems[itemIndex] ?? "";
    if (item !== "...") { items.push(item); continue; }
    // Dãy kiểu {0, 1, ..., 5}: suy bước nhảy từ hai số đứng trước "..." và
    // chạy tới sát số đứng ngay sau "..." (số đó vẫn nằm trong danh sách,
    // đúng ngữ nghĩa TikZ). Không suy được thì đánh dấu unsupported.
    const prevNums = items.slice(-2).map((entry) => Number(entry));
    const target = Number(rawItems[itemIndex + 1]);
    const step = prevNums.length === 2 ? (prevNums[1] ?? 0) - (prevNums[0] ?? 0) : 0;
    if (prevNums.length === 2 && prevNums.every((value) => Number.isFinite(value)) && Number.isFinite(target) && step !== 0) {
      for (let value = (prevNums[1] ?? 0) + step; step > 0 ? value < target : value > target; value += step) items.push(String(Math.round(value * 1e9) / 1e9));
    } else ctx.unsupported = true;
  }
  for (const item of items) {
    const values = splitTop(item, "/").map((part) => part.trim());
    let body = bodyGroup.content;
    vars.forEach((name, index) => {
      if (!name) return;
      body = body.replace(new RegExp(`\\\\${name}(?![A-Za-z])`, "g"), values[index] ?? "");
    });
    processChunk(body, ctx);
  }
  const semi = code.indexOf(";", i);
  return semi >= 0 && semi - i < 3 ? semi + 1 : i;
}

function processChunk(code: string, ctx: Ctx) {
  let i = 0;
  while (i < code.length) {
    const rest = code.slice(i);
    const match = rest.match(/\\(foreach|node|coordinate|filldraw|draw|fill|path)\b/);
    if (!match || match.index === undefined) break;
    const at = i + match.index;
    try {
      if (match[1] === "foreach") i = parseForeach(code, at, ctx);
      else if (match[1] === "node") i = parseNode(code, at, ctx, "node");
      else if (match[1] === "coordinate") i = parseNode(code, at, ctx, "coordinate");
      else if (match[1] === "path") {
        // \path không tự vẽ: chỉ lấy điểm đặt tên và nhãn bên trong, bỏ
        // mọi phần tử đường nét nó sinh ra.
        const elsBefore = ctx.els.length;
        i = parsePath(code, at, ctx, false, "path");
        ctx.els.length = elsBefore;
      }
      else i = parsePath(code, at, ctx, match[1] === "fill" || match[1] === "filldraw", match[1]);
    } catch {
      i = at + 5;
    }
    if (i <= at) i = at + 5;
  }
}

function parseTikz(raw: string): { els: El[]; labels: LabelEl[]; unsupported: boolean } {
  const ctx: Ctx = { points: new Map(), macros: new Map(), styles: new Map(), els: [], labels: [], unsupported: false };
  let code = raw.replace(/(?<!\\)%[^\n]*/g, "");
  // Cấu trúc nằm ngoài tập lệnh vẽ lại: gói tkz-tab (bảng biến thiên dựng
  // bằng \tkzTabInit/\tkzTabLine/\tkzTabVar), pgfplots, \pic, \clip,
  // \shade. Gặp các lệnh này thì KHÔNG vẽ đoán — đánh dấu unsupported để
  // phía gọi trả null và hiện ghi chú kèm mã gốc thay vì một hình sai.
  if (/\\tkz[A-Za-z]+/.test(code) || /\\addplot\b/.test(code) || /\\begin\{axis\}/.test(code) || /\\pic\b/.test(code) || /\\clip\b/.test(code) || /\\shade\b/.test(code)) ctx.unsupported = true;
  for (const match of code.matchAll(/\\def\\([A-Za-z]+)\s*\{([^{}]*)\}/g)) {
    if (match[1] && match[2] !== undefined) ctx.macros.set(match[1], match[2]);
  }
  code = code.replace(/\\def\\[A-Za-z]+\s*\{[^{}]*\}/g, "");
  for (const match of code.matchAll(/\\newcommand\{\\([A-Za-z]+)\}\s*\{([^{}]*)\}/g)) {
    if (match[1] && match[2] !== undefined) ctx.macros.set(match[1], match[2]);
  }
  code = code.replace(/\\newcommand\{\\[A-Za-z]+\}\s*\{[^{}]*\}/g, "");
  for (const match of code.matchAll(/\\tikzstyle\{([^}]+)\}\s*=\s*\[/g)) {
    const name = match[1];
    const openAt = (match.index ?? 0) + match[0].length - 1;
    const group = readBalanced(code, openAt, "[", "]");
    if (name && group) ctx.styles.set(name, group.content);
  }
  code = code.replace(/\\tikzstyle\{[^}]+\}\s*=\s*\[[^\]]*\]/g, "");
  code = code.replace(/\\begin\{tikzpicture\}(?:\[[^\]]*\])?/g, "").replace(/\\end\{tikzpicture\}/g, "");
  processChunk(code, ctx);
  return { els: ctx.els, labels: ctx.labels, unsupported: ctx.unsupported };
}

// ===== Dựng SVG dạng chuỗi từ kết quả parser (cho bản in PDF) =====

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Lệnh TeX trong nhãn được chuyển thành ký hiệu Unicode tương ứng.
const LABEL_SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ",
  eta: "η", theta: "θ", vartheta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "µ", nu: "ν",
  xi: "ξ", pi: "π", varpi: "ϖ", rho: "ρ", varrho: "ρ", sigma: "σ", varsigma: "ς", tau: "τ",
  upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ",
  Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  infty: "∞", cdot: "·", cdots: "⋯", ldots: "…", dots: "…", hellip: "…", times: "×", div: "÷",
  pm: "±", mp: "∓", ast: "*", star: "⋆", oplus: "⊕", otimes: "⊗", ominus: "⊖",
  leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", sim: "∼", simeq: "≃",
  cong: "≅", equiv: "≡", propto: "∝", degree: "°", circ: "°",
  in: "∈", notin: "∉", ni: "∋", cup: "∪", cap: "∩", setminus: "∖", emptyset: "∅", varnothing: "∅",
  subset: "⊂", supset: "⊃", subseteq: "⊆", supseteq: "⊇",
  forall: "∀", exists: "∃", neg: "¬", land: "∧", lor: "∨",
  to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐",
  leftrightarrow: "↔", Leftrightarrow: "⇔", mapsto: "↦", implies: "⇒", impliedby: "⇐", iff: "⇔",
  perp: "⊥", parallel: "∥", angle: "∠", triangle: "△", square: "□",
  partial: "∂", nabla: "∇", ell: "ℓ", prime: "′", Re: "ℜ", Im: "ℑ",
};

// Tên hàm in thẳng trong nhãn ($\sin x$, $\ln 2$…).
const LABEL_FUNCTIONS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "ln", "log", "exp", "lim", "min", "max", "sup", "inf", "arg", "deg", "det"]);

// \mathbb{R} và bạn bè → chữ hai nét thật thay vì rớt thành "mathbbR".
const DOUBLE_STRUCK: Record<string, string> = {
  A: "𝔸", B: "𝔹", C: "ℂ", D: "𝔻", E: "𝔼", F: "𝔽", G: "𝔾", H: "ℍ", I: "𝕀", J: "𝕁", K: "𝕂",
  L: "𝕃", M: "𝕄", N: "ℕ", O: "𝕆", P: "ℙ", Q: "ℚ", R: "ℝ", S: "𝕊", T: "𝕋", U: "𝕌", V: "𝕍",
  W: "𝕎", X: "𝕏", Y: "𝕐", Z: "ℤ",
};

const SUPERSCRIPT_MAP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾",
  a: "ᵃ", b: "ᵇ", c: "ᶜ", d: "ᵈ", e: "ᵉ", f: "ᶠ", g: "ᵍ", h: "ʰ", i: "ⁱ", j: "ʲ", k: "ᵏ", l: "ˡ",
  m: "ᵐ", n: "ⁿ", o: "ᵒ", p: "ᵖ", r: "ʳ", s: "ˢ", t: "ᵗ", u: "ᵘ", v: "ᵛ", w: "ʷ", x: "ˣ", y: "ʸ", z: "ᶻ",
};
const SUBSCRIPT_MAP: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ",
  r: "ᵣ", s: "ₛ", t: "ₜ", u: "ᵤ", v: "ᵥ", x: "ₓ",
};

// Chuyển một đoạn TeX trong nhãn TikZ thành chữ in thường. Trả về null khi
// gặp lệnh chưa hỗ trợ chuyển đổi trung thực — phía gọi sẽ bỏ cả hình và
// hiện ghi chú kèm mã gốc, thay vì in một nhãn sai kiểu "dfracπ2".
function convertLabelRun(text: string): string | null {
  let out = "";
  let i = 0;
  // Đọc một đối số TeX tại vị trí hiện tại: {nhóm} | \lệnh | một ký tự.
  const readArg = (): { raw: string; end: number } | null => {
    if (i >= text.length) return null;
    if (text[i] === "{") { const group = readBalanced(text, i, "{", "}"); return group ? { raw: group.content, end: group.end } : null; }
    if (text[i] === "\\") { const match = text.slice(i).match(/^\\[A-Za-z]+|^\\./); return match ? { raw: match[0], end: i + match[0].length } : null; }
    return { raw: text[i] ?? "", end: i + 1 };
  };
  const readConvertedArg = (): string | null => {
    const arg = readArg();
    if (!arg) return null;
    const converted = convertLabelRun(arg.raw);
    if (converted === null) return null;
    i = arg.end;
    return converted;
  };
  while (i < text.length) {
    const char = text[i] ?? "";
    if (char === "$") { i += 1; continue; }
    if (char === "~") { out += " "; i += 1; continue; }
    if (char === "{") {
      const group = readBalanced(text, i, "{", "}");
      if (!group) return null;
      const inner = convertLabelRun(group.content);
      if (inner === null) return null;
      out += inner;
      i = group.end;
      continue;
    }
    if (char === "}") return null;
    if (char === "^" || char === "_") {
      i += 1;
      const inner = readConvertedArg();
      if (inner === null) return null;
      if (inner === "°") { out += "°"; continue; }
      const map = char === "^" ? SUPERSCRIPT_MAP : SUBSCRIPT_MAP;
      const chars = [...inner];
      if (chars.length && chars.every((item) => map[item])) { out += chars.map((item) => map[item] ?? item).join(""); continue; }
      if (chars.length === 1) { out += inner; continue; }
      out += char + inner;
      continue;
    }
    if (char === "\\") {
      const nameMatch = text.slice(i).match(/^\\([A-Za-z]+)/);
      if (!nameMatch) {
        const single = text[i + 1] ?? "";
        if (single === "," || single === ";" || single === ":" || single === " ") { out += " "; i += 2; continue; }
        if (single === "!") { i += 2; continue; }
        if (single === "%") { out += "%"; i += 2; continue; }
        if (single === "$") { out += "$"; i += 2; continue; }
        if (single === "&") { out += "&"; i += 2; continue; }
        if (single === "#") { out += "#"; i += 2; continue; }
        if (single === "_") { out += "_"; i += 2; continue; }
        if (single === "{") { out += "{"; i += 2; continue; }
        if (single === "}") { out += "}"; i += 2; continue; }
        return null;
      }
      const name = nameMatch[1] ?? "";
      i += nameMatch[0].length;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const numerator = readConvertedArg();
        if (numerator === null) return null;
        const denominator = readConvertedArg();
        if (denominator === null) return null;
        // Tử/mẫu một ký tự thì để trần (π/2); tử có phép tính hoặc mẫu
        // nhiều ký tự thì bọc ngoặc để không đọc nhầm thứ tự ( (-b)/(2a) ).
        const wrapNum = (part: string) => (part.length > 1 && /[+\-=<>\s]/.test(part) ? `(${part})` : part);
        const wrapDen = (part: string) => (part.length > 1 ? `(${part})` : part);
        out += `${wrapNum(numerator)}/${wrapDen(denominator)}`;
        continue;
      }
      if (name === "sqrt") {
        if (text[i] === "[") { const index = readBalanced(text, i, "[", "]"); if (!index) return null; i = index.end; }
        const inner = readConvertedArg();
        if (inner === null) return null;
        out += inner.length <= 2 ? `√${inner}` : `√(${inner})`;
        continue;
      }
      if (name === "mathbb") {
        const inner = readConvertedArg();
        if (inner === null) return null;
        const letters = [...inner];
        out += letters.length && letters.every((item) => DOUBLE_STRUCK[item]) ? letters.map((item) => DOUBLE_STRUCK[item] ?? item).join("") : inner;
        continue;
      }
      if (name === "mathrm" || name === "mathbf" || name === "mathit" || name === "mathcal" || name === "boldsymbol" || name === "text" || name === "textrm" || name === "textbf" || name === "textit" || name === "operatorname") {
        const inner = readConvertedArg();
        if (inner === null) return null;
        out += inner;
        continue;
      }
      if (name === "vec" || name === "overline" || name === "underline" || name === "hat" || name === "widehat" || name === "bar" || name === "tilde" || name === "dot" || name === "ddot") {
        // Dấu trên/dưới chữ không có tương ứng chữ in thường — giữ phần chữ.
        const inner = readConvertedArg();
        if (inner === null) return null;
        out += inner;
        continue;
      }
      if (name === "textcolor") {
        const color = readArg();
        if (!color) return null;
        i = color.end;
        const inner = readConvertedArg();
        if (inner === null) return null;
        out += inner;
        continue;
      }
      if (name === "color") {
        const color = readArg();
        if (!color) return null;
        i = color.end;
        continue;
      }
      if (name === "left" || name === "right" || name === "middle" || name === "displaystyle" || name === "textstyle" || name === "scriptstyle" || name === "scriptscriptstyle" || name === "limits" || name === "nolimits" || name === "big" || name === "Big" || name === "bigg" || name === "Bigg" || name === "bigl" || name === "bigr" || name === "Bigl" || name === "Bigr") {
        continue;
      }
      const symbol = LABEL_SYMBOLS[name];
      if (symbol) { out += symbol; continue; }
      if (LABEL_FUNCTIONS.has(name)) { out += name; continue; }
      return null;
    }
    out += char;
    i += 1;
  }
  return out;
}

// Nhãn TikZ thường là ký hiệu ngắn ($A$, $-\pi$, $-\dfrac{\pi}{2}$) — chuyển
// về chữ in thường để đặt thẳng vào SVG: phân số thành dạng a/b, ký tự Hy
// Lạp và ký hiệu toán thành Unicode, số mũ/số chân thành ký tự nhỏ. Nhãn
// nào chứa lệnh chưa chuyển được thì trả null để phía gọi bỏ hình.
function labelPlainText(raw: string): string | null {
  const firstLine = (raw.replace(/\\\\/g, "\n").split("\n")[0] ?? "").replace(/\s+/g, " ");
  const converted = convertLabelRun(firstLine);
  if (converted === null) return null;
  return converted.replace(/\s+/g, " ").trim();
}

const LABEL_ANCHOR: Record<string, { anchor: string; dx: number; dy: number }> = {
  mid: { anchor: "middle", dx: 0, dy: 4 },
  above: { anchor: "middle", dx: 0, dy: -4 },
  below: { anchor: "middle", dx: 0, dy: 14 },
  left: { anchor: "end", dx: -4, dy: 4 },
  right: { anchor: "start", dx: 4, dy: 4 },
  "above-left": { anchor: "end", dx: -3, dy: -4 },
  "above-right": { anchor: "start", dx: 3, dy: -4 },
  "below-left": { anchor: "end", dx: -3, dy: 14 },
  "below-right": { anchor: "start", dx: 3, dy: 14 },
};

function markerIdFor(color: string): string {
  return `arr-${color.replace(/[^a-zA-Z0-9]/g, "")}`;
}

// Chuyển một khối TikZ thành file SVG độc lập. Trả về null khi hình dùng lệnh
// quá đặc thù mà parser không vẽ lại được (phía gọi sẽ thay bằng ghi chú).
export function tikzToSvg(raw: string): string | null {
  let parsed: { els: El[]; labels: LabelEl[]; unsupported: boolean };
  try { parsed = parseTikz(raw); } catch { return null; }
  if (parsed.unsupported || !parsed.els.length) return null;
  const pts: Pt[] = [];
  for (const el of parsed.els) {
    if (el.kind === "line") pts.push(...el.pts);
    else pts.push(el.c);
  }
  for (const label of parsed.labels) pts.push(label.pos);
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const pad = 0.55;
  const minX = Math.min(...xs) - pad;
  const maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad;
  const maxY = Math.max(...ys) + pad;
  const scale = 44;
  const width = Math.max(120, Math.round((maxX - minX) * scale));
  const height = Math.max(90, Math.round((maxY - minY) * scale));
  const toPx = (p: Pt) => ({ x: (p.x - minX) * scale, y: (maxY - p.y) * scale });
  const num = (value: number) => Math.round(value * 10) / 10;

  const arrowColors = new Set<string>();
  for (const el of parsed.els) if (el.kind === "line" && el.arrow) arrowColors.add(el.stroke);
  const defs = [...arrowColors].map((color) => `<marker id="${markerIdFor(color)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${escapeXml(color)}"/></marker>`).join("");

  const body: string[] = [];
  for (const el of parsed.els) {
    if (el.kind === "box") {
      const c = toPx(el.c);
      const w = el.w * scale;
      const h = el.h * scale;
      body.push(`<rect x="${num(c.x - w / 2)}" y="${num(c.y - h / 2)}" width="${num(w)}" height="${num(h)}" rx="5" fill="${escapeXml(el.fill)}" stroke="${escapeXml(el.stroke)}" stroke-width="1.4"/>`);
    } else if (el.kind === "circle") {
      const c = toPx(el.c);
      body.push(`<circle cx="${num(c.x)}" cy="${num(c.y)}" r="${num(Math.max(2.2, el.r * scale))}" fill="${escapeXml(el.fill ?? "none")}" stroke="${escapeXml(el.stroke)}" stroke-width="1.4"${el.dashed ? ` stroke-dasharray="5 4"` : ""}/>`);
    } else {
      const points = el.pts.map((p) => { const px = toPx(p); return `${num(px.x)},${num(px.y)}`; }).join(" ");
      const attrs = `stroke="${escapeXml(el.stroke)}" stroke-width="${num(el.width)}"${el.dashed ? ` stroke-dasharray="6 4"` : ""} stroke-linejoin="round" stroke-linecap="round"${el.arrow ? ` marker-end="url(#${markerIdFor(el.stroke)})"` : ""}`;
      body.push(el.closed || el.fill
        ? `<polygon points="${points}" fill="${escapeXml(el.fill ?? "none")}" ${attrs}/>`
        : `<polyline points="${points}" fill="none" ${attrs}/>`);
    }
  }
  for (const label of parsed.labels) {
    const text = labelPlainText(label.text);
    // Một nhãn không chuyển được thành chữ in thường một cách trung thực
    // (ví dụ chứa lệnh đặc thù) làm cả hình mất tin cậy: bỏ hình, phía gọi
    // hiện ghi chú kèm mã TikZ gốc thay vì một hình có nhãn sai.
    if (text === null) return null;
    if (!text) continue;
    const px = toPx(label.pos);
    const placement = LABEL_ANCHOR[label.anchor] ?? LABEL_ANCHOR.mid;
    if (!placement) continue;
    body.push(`<text x="${num(px.x + placement.dx)}" y="${num(px.y + placement.dy)}" text-anchor="${placement.anchor}" font-family="'DejaVu Serif', serif" font-size="13" fill="#1f2937">${escapeXml(text)}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs ? `<defs>${defs}</defs>` : ""}${body.join("")}</svg>`;
}
