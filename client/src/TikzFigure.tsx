import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";

// Vẽ hình TikZ trong đề thi.
//
// Ưu tiên ảnh PNG biên dịch bằng pdflatex thật trên máy chủ (action
// getTikzImage): hình nào cũng vẽ đúng, kể cả ellipse/arc/scope/pha màu/
// tkz-tab mà bộ vẽ SVG dưới đây chưa dựng lại được. Ảnh được cache theo
// hàm băm nội dung mã TikZ nên cùng mã thì cùng ảnh, không bao giờ nhầm.
// Trong lúc chờ ảnh hoặc khi ảnh lỗi/không vẽ được, giao diện quay lại
// bộ vẽ SVG dưới đây (chỉ các lệnh TikZ thường gặp: \node, \coordinate,
// \draw --, "|-", "-|", khung rectangle, lưới grid, mũi tên, nét đứt,
// \fill, circle, plot đồ thị hàm số, \foreach — gồm cả bảng biến thiên vẽ
// tay bằng rectangle + các đoạn thẳng + mũi tên xanh kiểu đề thi).
// QUAN TRỌNG: hình nào dùng cấu trúc mà bộ vẽ chưa dựng lại đúng được
// (đường cong, arc/ellipse, gói tkz-tab…) thì app KHÔNG vẽ đoán — nó hiện
// ghi chú kèm nguyên mã TikZ gốc trong phần “Mã TikZ gốc” bên dưới để tải
// .tex về biên dịch trên máy có cài LaTeX + gói tikz, thay vì hiện một
// hình sai một cách lặng lẽ.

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
function tikzColor(spec: string, fallback = "#374151", customColors?: Map<string, string>): string {
  const lookup = (name: string) => customColors?.get(name) ?? BASE_COLORS[name];
  const parts = spec.split("!").map((part) => part.trim());
  const base = lookup(parts[0] ?? "");
  if (!base) return fallback;
  if (parts.length === 1) return base;
  const pct = Number(parts[1]);
  if (!Number.isFinite(pct)) return base;
  const other = parts[2] ? (lookup(parts[2]) ?? "#ffffff") : "#ffffff";
  return mixHex(base, other, pct);
}
function parseCustomColorDef(model: string, spec: string): string | null {
  const m = model.trim();
  const s = spec.trim();
  if (m === "HTML" && /^[0-9A-Fa-f]{6}$/.test(s)) return `#${s}`;
  if (m === "RGB") {
    const nums = s.split(",").map((v) => Math.max(0, Math.min(255, Math.round(Number(v.trim())))));
    if (nums.length === 3 && nums.every(Number.isFinite)) {
      return `#${nums.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  if (m === "rgb") {
    const nums = s.split(",").map((v) => Math.max(0, Math.min(255, Math.round(Number(v.trim()) * 255))));
    if (nums.length === 3 && nums.every(Number.isFinite)) {
      return `#${nums.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return null;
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
    const match = /^(sin|cos|tan)\(/.exec(expr.slice(i));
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
  // giao diện hiện ghi chú kèm mã TikZ gốc, đúng cam kết không bao giờ
  // xuất ra một hình sai một cách lặng lẽ.
  if (/\\tkz[A-Za-z]+/.test(code) || /\\addplot\b/.test(code) || /\\begin\{axis\}/.test(code) || /\\pic\b/.test(code) || /\\clip\b/.test(code) || /\\shade\b/.test(code)) ctx.unsupported = true;
  for (const match of code.matchAll(/\\def\\([A-Za-z]+)\s*\{([^{}]*)\}/g)) {
    if (match[1] && match[2] !== undefined) ctx.macros.set(match[1], match[2]);
  }
  code = code.replace(/\\def\\[A-Za-z]+\s*\{[^{}]*\}/g, "");
  for (const match of code.matchAll(/\\newcommand\{\\([A-Za-z]+)\}\s*\{([^{}]*)\}/g)) {
    if (match[1] && match[2] !== undefined) ctx.macros.set(match[1], match[2]);
  }
  code = code.replace(/\\newcommand\{\\[A-Za-z]+\}\s*\{[^{}]*\}/g, "");
  // Strip các định nghĩa màu/style được chèn từ preamble để bộ vẽ SVG fallback không vấp,
  // đồng thời giữ nguyên trong `code` gốc gửi lên server (getTikzImage) để pdflatex render 100% đúng màu.
  const customColors = new Map<string, string>();
  code = code.replace(/\\definecolor(?:\[[^\]]*\])?\{([^{}]+)\}\{([^{}]+)\}\{([^{}]+)\}/g, (_m, name: string, model: string, spec: string) => {
    const hex = parseCustomColorDef(model, spec);
    if (hex) customColors.set(name.trim(), hex);
    return "";
  });
  code = code.replace(/\\colorlet\{([^{}]+)\}\{([^{}]+)\}/g, (_m, name: string, spec: string) => {
    const resolved = tikzColor(spec.trim(), "", customColors);
    if (resolved) customColors.set(name.trim(), resolved);
    return "";
  });
  for (const m of code.matchAll(/\\tikzset\s*\{/g)) {
    const openBrace = (m.index ?? 0) + m[0].length - 1;
    const grp = readBalanced(code, openBrace, "{", "}");
    if (grp) {
      code = code.slice(0, m.index ?? 0) + " ".repeat(grp.end - (m.index ?? 0)) + code.slice(grp.end);
    }
  }
  for (const match of code.matchAll(/\\tikzstyle\{([^}]+)\}\s*=\s*\[/g)) {
    const name = match[1];
    const openAt = (match.index ?? 0) + match[0].length - 1;
    const group = readBalanced(code, openAt, "[", "]");
    if (name && group) ctx.styles.set(name, group.content);
  }
  code = code.replace(/\\tikzstyle\{[^}]+\}\s*=\s*\[[^\]]*\];?/g, "");
  code = code.replace(/\\begin\{tikzpicture\}(?:\[[^\]]*\])?/g, "").replace(/\\end\{tikzpicture\}/g, "");
  processChunk(code, ctx);
  return { els: ctx.els, labels: ctx.labels, unsupported: ctx.unsupported };
}

const ANCHOR_TRANSFORM: Record<string, string> = {
  mid: "translate(-50%, -50%)",
  above: "translate(-50%, -115%)",
  below: "translate(-50%, 15%)",
  left: "translate(-115%, -50%)",
  right: "translate(15%, -50%)",
  "above-left": "translate(-110%, -110%)",
  "above-right": "translate(10%, -110%)",
  "below-left": "translate(-110%, 10%)",
  "below-right": "translate(10%, 10%)",
};

export function TikzFigure({ code, renderLabel }: { code: string; renderLabel: (text: string) => ReactNode }) {
  const markerId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const parsed = useMemo(() => {
    try { return parseTikz(code); } catch { return { els: [] as El[], labels: [] as LabelEl[], unsupported: true }; }
  }, [code]);
  // Chỉ hiện hình khi parser dựng được trọn vẹn; có bất kỳ cấu trúc nào
  // chưa hỗ trợ thì chuyển sang ghi chú + mã gốc, không hiện hình nửa vời.
  const showFigure = !parsed.unsupported && parsed.els.length > 0;

  // Ảnh biên dịch phía máy chủ (ưu tiên): gọi action getTikzImage, ảnh có
  // thì hiện <img> thay cho SVG; đang chờ / lỗi / mã không vẽ được thì
  // imageUrl vẫn null và giao diện giữ nguyên hành vi cũ (SVG hoặc ghi chú
  // + mã gốc). Ảnh lỗi tải thì quay lại SVG/ghi chú, không hiện icon hỏng.
  // Thử lại tối đa 2 lần (sau 4s rồi 8s) khi chưa có ảnh: lần mở đầu một
  // trang đề nhiều hình, máy chủ biên dịch hàng loạt nên lượt gọi đầu có
  // thể chạm timeout — thử lại lúc máy rỗi thường thành công và ảnh vào
  // cache, thay vì để nguyên ô cảnh báo.
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setImageUrl(null);
    const attempt = (n: number) => {
      api.getTikzImage({ code }).then(
        (res) => {
          if (cancelled) return;
          if (res.url) { setImageUrl(res.url); return; }
          if (n < 2) timer = setTimeout(() => attempt(n + 1), n === 0 ? 4000 : 8000);
        },
        () => { if (!cancelled && n < 2) timer = setTimeout(() => attempt(n + 1), n === 0 ? 4000 : 8000); },
      );
    };
    attempt(0);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [code]);

  const geometry = useMemo(() => {
    // Khung bao phải tính cả kích thước thật của từng phần tử, không chỉ
    // tâm: hình tròn cộng bán kính, hộp cộng nửa chiều rộng/cao — nếu
    // không hình lớn sẽ tràn ra ngoài viewBox và bị cắt mép ở bản SVG.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const include = (x: number, y: number) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };
    for (const el of parsed.els) {
      if (el.kind === "line") { for (const p of el.pts) include(p.x, p.y); }
      else if (el.kind === "circle") {
        include(el.c.x - el.r, el.c.y - el.r);
        include(el.c.x + el.r, el.c.y + el.r);
      } else {
        include(el.c.x - el.w / 2, el.c.y - el.h / 2);
        include(el.c.x + el.w / 2, el.c.y + el.h / 2);
      }
    }
    for (const label of parsed.labels) include(label.pos.x, label.pos.y);
    if (!Number.isFinite(minX)) return null;
    const pad = 0.55;
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    const scale = 44;
    const width = Math.max(120, (maxX - minX) * scale);
    const height = Math.max(90, (maxY - minY) * scale);
    const toPx = (p: Pt) => ({ x: (p.x - minX) * scale, y: (maxY - p.y) * scale });
    return { width, height, toPx };
  }, [parsed]);

  return <figure className="tikz-figure">
    {imageUrl ? <div className="tikz-canvas" role="img" aria-label="Hình vẽ biên dịch từ mã TikZ trong nguồn TeX">
      <img src={imageUrl} alt="" loading="lazy" className="tikz-rendered-img" onError={() => setImageUrl(null)} />
    </div> : showFigure && geometry ? <div className="tikz-canvas" role="img" aria-label="Hình vẽ được vẽ lại từ mã TikZ trong nguồn TeX">
      <svg viewBox={`0 0 ${geometry.width} ${geometry.height}`} width="100%" height="auto" aria-hidden="true">
        <defs>
          <marker id={`arr-${markerId}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
          </marker>
        </defs>
        {parsed.els.map((el, index) => {
          if (el.kind === "box") {
            const c = geometry.toPx(el.c);
            const w = el.w * 44;
            const h = el.h * 44;
            return <rect key={index} x={c.x - w / 2} y={c.y - h / 2} width={w} height={h} rx={5} fill={el.fill} stroke={el.stroke} strokeWidth={1.4} />;
          }
          if (el.kind === "circle") {
            const c = geometry.toPx(el.c);
            return <circle key={index} cx={c.x} cy={c.y} r={Math.max(2.2, el.r * 44)} fill={el.fill ?? "none"} stroke={el.stroke} strokeWidth={1.4} strokeDasharray={el.dashed ? "5 4" : undefined} />;
          }
          const points = el.pts.map((p) => { const px = geometry.toPx(p); return `${px.x},${px.y}`; }).join(" ");
          const common = { stroke: el.stroke, strokeWidth: el.width, strokeDasharray: el.dashed ? "6 4" : undefined, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
          return el.closed || el.fill
            ? <polygon key={index} points={points} fill={el.fill ?? "none"} {...common} markerEnd={el.arrow ? `url(#arr-${markerId})` : undefined} />
            : <polyline key={index} points={points} fill="none" {...common} markerEnd={el.arrow ? `url(#arr-${markerId})` : undefined} />;
        })}
      </svg>
      {parsed.labels.map((label, index) => {
        const px = geometry.toPx(label.pos);
        return <span key={index} className="tikz-label" style={{ left: `${(px.x / geometry.width) * 100}%`, top: `${(px.y / geometry.height) * 100}%`, transform: ANCHOR_TRANSFORM[label.anchor] ?? ANCHOR_TRANSFORM.mid }}>{renderLabel(label.text)}</span>;
      })}
    </div> : <p className="tikz-fallback">Hình TikZ này dùng cấu trúc mà bộ vẽ lại chưa hỗ trợ đầy đủ (ví dụ đường cong, cung tròn arc/ellipse, hoặc gói tkz-tab) — để tránh hiện một hình sai, app không vẽ đoán mà giữ nguyên mã TikZ gốc bên dưới; hình sẽ hiện đúng khi biên dịch file .tex trên máy có cài LaTeX + gói tikz.</p>}
    {!showFigure && !imageUrl ? <details className="tikz-source">
      <summary>Mã TikZ gốc &amp; gói TeX cần có khi biên dịch ngoài app</summary>
      <p>Đúng như bạn hỏi: mã TeX/TikZ chỉ <b>biên dịch ra hình</b> khi máy biên dịch đã cài sẵn bộ LaTeX (TeX Live hoặc MiKTeX) cùng các gói mà hình dùng tới — với các hình trong đề này là gói <code>tikz</code> (thuộc pgf) và thư viện <code>calc</code>, <code>arrows.meta</code> nếu hình dùng cú pháp tính tọa độ <code>$(...)$</code> hay mũi tên. Trong app, hình được vẽ lại trực tiếp trên trình duyệt nên xem được ngay mà không cần cài gì; file .tex xuất từ app đã tự thêm <code>\usepackage{"{tikz}"}</code> và <code>\usetikzlibrary{"{calc,arrows.meta}"}</code> sẵn cho bạn, cùng gói <code>tasks</code> (kèm khối <code>\settasks</code> định nghĩa nhãn phương án A. B. C. D.) và gói <code>enumitem</code> cho các danh sách nhãn tuỳ biến — cả hai đều là gói chuẩn của TeX Live/MiKTeX, được khai báo đúng một lần duy nhất ở đầu file nên không xung đột với nhau.</p>
      <pre>{code.trim()}</pre>
    </details> : null}
  </figure>;
}
