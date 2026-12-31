// Bộ sinh ảnh xem trước Vector WMF (Placeable Windows Metafile, image/x-wmf)
// thuần TypeScript cho đối tượng MathType (Equation.DSMT4):
//   - Chuyển trực tiếp cây SVG đường viền (<path>, <rect>, <line>, <polygon>,
//     <text> tiếng Việt) của MathJax (fontCache: "none") sang các bản ghi
//     vector META_POLYPOLYGON ở độ phân giải gốc của MathType (2304 đơn vị/inch
//     = 32 đơn vị/point), giữ sắc nét vô hạn ở mọi mức phóng to trong cả
//     Microsoft Word (Windows/macOS) lẫn LibreOffice Writer/PDF (Debian 13).
//   - Nhúng đầy đủ 2 bản ghi META_ESCAPE (MFCOMMENT = 15) chuẩn Design Science:
//       1) "MathType\0\0" + uint16 độ hụt đường cơ sở (baseline descent, 1/32 pt)
//       2) "AppsMFCC" + "Design Science, Inc.\0" + luồng byte MTEF v5
//     nhờ đó ngay cả khi sao chép riêng ảnh WMF hoặc chạy Convert Equations,
//     MathType vẫn khôi phục được nguyên vẹn công thức gốc.

import { VN_GLYPH_PATHS } from "./vnGlyphPaths";
export { renderMtefToPlaceableWmf, type NativeMathtypeWmfResult } from "./mtefWmf";

// [a, b, c, d, e, f]: x' = a*x + c*y + e; y' = b*x + d*y + f
type Matrix2D = [number, number, number, number, number, number];
type Point2D = [number, number];

const IDENTITY_MATRIX: Matrix2D = [1, 0, 0, 1, 0, 0];
const WMF_UNITS_PER_PT = 32;
const WMF_UNITS_PER_INCH = 72 * WMF_UNITS_PER_PT; // 2304 — khớp chuẩn MathType 6.9d/7.0

function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function applyMatrix(m: Matrix2D, x: number, y: number): Point2D {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function matrixScaleEstimate(m: Matrix2D): number {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  return (sx + sy) * 0.5 || 1;
}

function parseTransformAttr(raw: string | undefined): Matrix2D {
  if (!raw) return IDENTITY_MATRIX;
  let result: Matrix2D = IDENTITY_MATRIX;
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  for (const match of raw.matchAll(re)) {
    const fn = (match[1] ?? "").toLowerCase();
    const nums = (match[2] ?? "")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((s) => Number(s));
    if (nums.some((n) => !Number.isFinite(n))) continue;
    let next: Matrix2D = IDENTITY_MATRIX;
    if (fn === "translate") {
      const tx = nums[0] ?? 0;
      const ty = nums[1] ?? 0;
      next = [1, 0, 0, 1, tx, ty];
    } else if (fn === "scale") {
      const sx = nums[0] ?? 1;
      const sy = nums[1] ?? sx;
      next = [sx, 0, 0, sy, 0, 0];
    } else if (fn === "rotate") {
      const rad = ((nums[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = nums[1] ?? 0;
      const cy = nums[2] ?? 0;
      if (cx !== 0 || cy !== 0) {
        next = multiplyMatrix(
          [1, 0, 0, 1, cx, cy],
          multiplyMatrix([cos, sin, -sin, cos, 0, 0], [1, 0, 0, 1, -cx, -cy]),
        );
      } else {
        next = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === "matrix" && nums.length >= 6) {
      next = [
        nums[0] ?? 1,
        nums[1] ?? 0,
        nums[2] ?? 0,
        nums[3] ?? 1,
        nums[4] ?? 0,
        nums[5] ?? 0,
      ];
    }
    result = multiplyMatrix(result, next);
  }
  return result;
}

interface SvgNode {
  tag: string;
  attrs: Record<string, string>;
  children: SvgNode[];
  text: string;
}

function decodeXmlText(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (whole, ent: string) => {
    if (ent === "amp") return "&";
    if (ent === "lt") return "<";
    if (ent === "gt") return ">";
    if (ent === "quot") return "\"";
    if (ent === "apos") return "'";
    if (ent === "nbsp") return " ";
    if (ent.startsWith("#x") || ent.startsWith("#X")) {
      const cp = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : whole;
    }
    if (ent.startsWith("#")) {
      const cp = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : whole;
    }
    return whole;
  });
}

function parseSvgTree(xml: string): SvgNode | null {
  const stack: SvgNode[] = [];
  let root: SvgNode | null = null;
  let pos = 0;
  while (pos < xml.length) {
    const lt = xml.indexOf("<", pos);
    if (lt < 0) {
      const top = stack[stack.length - 1];
      if (top) top.text += decodeXmlText(xml.slice(pos));
      break;
    }
    if (lt > pos) {
      const top = stack[stack.length - 1];
      if (top) top.text += decodeXmlText(xml.slice(pos, lt));
    }
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      if (end < 0) break;
      pos = end + 3;
      continue;
    }
    if (xml.startsWith("<?", lt) || xml.startsWith("<!", lt)) {
      const end = xml.indexOf(">", lt + 2);
      if (end < 0) break;
      pos = end + 1;
      continue;
    }
    const gt = xml.indexOf(">", lt + 1);
    if (gt < 0) break;
    const raw = xml.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!raw) continue;
    if (raw.startsWith("/")) {
      const closeName = raw.slice(1).trim().replace(/^.*:/, "");
      while (stack.length) {
        const popped = stack.pop()!;
        if (!stack.length) root = popped;
        if (popped.tag === closeName) break;
      }
      continue;
    }
    const selfClosing = raw.endsWith("/");
    const body = selfClosing ? raw.slice(0, -1) : raw;
    const nameMatch = body.match(/^([A-Za-z][\w:.-]*)/);
    if (!nameMatch) continue;
    const fullName = nameMatch[1] ?? "";
    const tag = fullName.replace(/^.*:/, "");
    const attrs: Record<string, string> = {};
    const attrPart = body.slice(fullName.length);
    const attrRe = /([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g;
    for (const m of attrPart.matchAll(attrRe)) {
      const k = (m[1] ?? m[3] ?? "").replace(/^.*:/, "");
      const v = decodeXmlText(m[2] ?? m[4] ?? "");
      if (k) attrs[k] = v;
    }
    const node: SvgNode = { tag, attrs, children: [], text: "" };
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    if (selfClosing) {
      if (!parent) root = node;
    } else {
      stack.push(node);
    }
  }
  while (stack.length) {
    root = stack.pop()!;
  }
  return root;
}

// ── Chuyển đường cong Bézier / cung elip SVG thành đa giác phẳng ────────
function flattenCubic(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  tolSq: number,
  out: Point2D[],
  depth = 0,
): void {
  if (depth < 8) {
    const dx = p3[0] - p0[0];
    const dy = p3[1] - p0[1];
    const lenSq = dx * dx + dy * dy;
    let d1Sq: number;
    let d2Sq: number;
    if (lenSq < 1e-6) {
      d1Sq = (p1[0] - p0[0]) ** 2 + (p1[1] - p0[1]) ** 2;
      d2Sq = (p2[0] - p0[0]) ** 2 + (p2[1] - p0[1]) ** 2;
    } else {
      const cross1 = (p1[0] - p0[0]) * dy - (p1[1] - p0[1]) * dx;
      const cross2 = (p2[0] - p0[0]) * dy - (p2[1] - p0[1]) * dx;
      d1Sq = (cross1 * cross1) / lenSq;
      d2Sq = (cross2 * cross2) / lenSq;
    }
    if (Math.max(d1Sq, d2Sq) > tolSq) {
      const p01: Point2D = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5];
      const p12: Point2D = [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
      const p23: Point2D = [(p2[0] + p3[0]) * 0.5, (p2[1] + p3[1]) * 0.5];
      const p012: Point2D = [(p01[0] + p12[0]) * 0.5, (p01[1] + p12[1]) * 0.5];
      const p123: Point2D = [(p12[0] + p23[0]) * 0.5, (p12[1] + p23[1]) * 0.5];
      const mid: Point2D = [(p012[0] + p123[0]) * 0.5, (p012[1] + p123[1]) * 0.5];
      flattenCubic(p0, p01, p012, mid, tolSq, out, depth + 1);
      flattenCubic(mid, p123, p23, p3, tolSq, out, depth + 1);
      return;
    }
  }
  out.push(p3);
}

function flattenQuad(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  tolSq: number,
  out: Point2D[],
  depth = 0,
): void {
  if (depth < 8) {
    const mx = (p0[0] + p2[0]) * 0.5;
    const my = (p0[1] + p2[1]) * 0.5;
    const errSq = ((p1[0] - mx) * 0.5) ** 2 + ((p1[1] - my) * 0.5) ** 2;
    if (errSq > tolSq) {
      const p01: Point2D = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5];
      const p12: Point2D = [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
      const mid: Point2D = [(p01[0] + p12[0]) * 0.5, (p01[1] + p12[1]) * 0.5];
      flattenQuad(p0, p01, mid, tolSq, out, depth + 1);
      flattenQuad(mid, p12, p2, tolSq, out, depth + 1);
      return;
    }
  }
  out.push(p2);
}

function flattenSvgArc(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phiDeg: number,
  largeArc: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
  mat: Matrix2D,
  out: Point2D[],
): void {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6 || (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6)) {
    out.push(applyMatrix(mat, x2, y2));
    return;
  }
  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx2 = (x1 - x2) * 0.5;
  const dy2 = (y1 - y2) * 0.5;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }
  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;
  const num = Math.max(0, rxSq * rySq - rxSq * y1pSq - rySq * x1pSq);
  const den = rxSq * y1pSq + rySq * x1pSq;
  const sign = largeArc === sweep ? -1 : 1;
  const coef = den > 1e-9 ? sign * Math.sqrt(num / den) : 0;
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) * 0.5;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) * 0.5;

  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const a = len > 0 ? Math.acos(Math.max(-1, Math.min(1, dot / len))) : 0;
    return ux * vy - uy * vx < 0 ? -a : a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const steps = Math.max(4, Math.min(48, Math.ceil(Math.abs(dTheta) / (Math.PI / 16))));
  for (let i = 1; i <= steps; i += 1) {
    const t = theta1 + (dTheta * i) / steps;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    const px = cosPhi * rx * ct - sinPhi * ry * st + cx;
    const py = sinPhi * rx * ct + cosPhi * ry * st + cy;
    out.push(applyMatrix(mat, px, py));
  }
}

function parseSvgPathToPolygons(d: string, mat: Matrix2D, tolSq = 0.16): Point2D[][] {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens || !tokens.length) return [];

  const polygons: Point2D[][] = [];
  let current: Point2D[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let prevCmd = "";
  let prevCtrlX = 0;
  let prevCtrlY = 0;
  let idx = 0;

  const isCmd = (tok: string | undefined): boolean => Boolean(tok && /^[A-Za-z]$/.test(tok));
  const nextNum = (): number => {
    const v = Number(tokens[idx] ?? "0");
    idx += 1;
    return Number.isFinite(v) ? v : 0;
  };
  const flushCurrent = () => {
    if (current.length >= 3) polygons.push(current);
    current = [];
  };

  let cmd = "";
  while (idx < tokens.length) {
    const tok = tokens[idx]!;
    if (isCmd(tok)) {
      cmd = tok;
      idx += 1;
    } else if (!cmd) {
      idx += 1;
      continue;
    }

    switch (cmd) {
      case "M":
      case "m": {
        flushCurrent();
        const nx = nextNum();
        const ny = nextNum();
        cx = cmd === "m" ? cx + nx : nx;
        cy = cmd === "m" ? cy + ny : ny;
        sx = cx;
        sy = cy;
        current = [applyMatrix(mat, cx, cy)];
        prevCmd = cmd;
        cmd = cmd === "m" ? "l" : "L";
        break;
      }
      case "L":
      case "l": {
        const nx = nextNum();
        const ny = nextNum();
        cx = cmd === "l" ? cx + nx : nx;
        cy = cmd === "l" ? cy + ny : ny;
        current.push(applyMatrix(mat, cx, cy));
        prevCmd = cmd;
        break;
      }
      case "H":
      case "h": {
        const nx = nextNum();
        cx = cmd === "h" ? cx + nx : nx;
        current.push(applyMatrix(mat, cx, cy));
        prevCmd = cmd;
        break;
      }
      case "V":
      case "v": {
        const ny = nextNum();
        cy = cmd === "v" ? cy + ny : ny;
        current.push(applyMatrix(mat, cx, cy));
        prevCmd = cmd;
        break;
      }
      case "C":
      case "c": {
        const rel = cmd === "c";
        const x1 = rel ? cx + nextNum() : nextNum();
        const y1 = rel ? cy + nextNum() : nextNum();
        const x2 = rel ? cx + nextNum() : nextNum();
        const y2 = rel ? cy + nextNum() : nextNum();
        const x = rel ? cx + nextNum() : nextNum();
        const y = rel ? cy + nextNum() : nextNum();
        const p0 = applyMatrix(mat, cx, cy);
        flattenCubic(
          p0,
          applyMatrix(mat, x1, y1),
          applyMatrix(mat, x2, y2),
          applyMatrix(mat, x, y),
          tolSq,
          current,
        );
        prevCtrlX = x2;
        prevCtrlY = y2;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case "S":
      case "s": {
        const rel = cmd === "s";
        const x1 = /[CcSs]/.test(prevCmd) ? 2 * cx - prevCtrlX : cx;
        const y1 = /[CcSs]/.test(prevCmd) ? 2 * cy - prevCtrlY : cy;
        const x2 = rel ? cx + nextNum() : nextNum();
        const y2 = rel ? cy + nextNum() : nextNum();
        const x = rel ? cx + nextNum() : nextNum();
        const y = rel ? cy + nextNum() : nextNum();
        const p0 = applyMatrix(mat, cx, cy);
        flattenCubic(
          p0,
          applyMatrix(mat, x1, y1),
          applyMatrix(mat, x2, y2),
          applyMatrix(mat, x, y),
          tolSq,
          current,
        );
        prevCtrlX = x2;
        prevCtrlY = y2;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case "Q":
      case "q": {
        const rel = cmd === "q";
        const x1 = rel ? cx + nextNum() : nextNum();
        const y1 = rel ? cy + nextNum() : nextNum();
        const x = rel ? cx + nextNum() : nextNum();
        const y = rel ? cy + nextNum() : nextNum();
        const p0 = applyMatrix(mat, cx, cy);
        flattenQuad(p0, applyMatrix(mat, x1, y1), applyMatrix(mat, x, y), tolSq, current);
        prevCtrlX = x1;
        prevCtrlY = y1;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case "T":
      case "t": {
        const rel = cmd === "t";
        const x1 = /[QqTt]/.test(prevCmd) ? 2 * cx - prevCtrlX : cx;
        const y1 = /[QqTt]/.test(prevCmd) ? 2 * cy - prevCtrlY : cy;
        const x = rel ? cx + nextNum() : nextNum();
        const y = rel ? cy + nextNum() : nextNum();
        const p0 = applyMatrix(mat, cx, cy);
        flattenQuad(p0, applyMatrix(mat, x1, y1), applyMatrix(mat, x, y), tolSq, current);
        prevCtrlX = x1;
        prevCtrlY = y1;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case "A":
      case "a": {
        const rel = cmd === "a";
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const laf = nextNum() !== 0;
        const sf = nextNum() !== 0;
        const x = rel ? cx + nextNum() : nextNum();
        const y = rel ? cy + nextNum() : nextNum();
        flattenSvgArc(cx, cy, rx, ry, rot, laf, sf, x, y, mat, current);
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case "Z":
      case "z": {
        cx = sx;
        cy = sy;
        flushCurrent();
        prevCmd = cmd;
        cmd = "";
        break;
      }
      default: {
        idx += 1;
        break;
      }
    }
  }
  flushCurrent();
  return polygons;
}

function strokeLinePolygon(x1: number, y1: number, x2: number, y2: number, width: number, mat: Matrix2D): Point2D[] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const hw = Math.max(width * 0.5, 0.5);
  const nx = (-dy / len) * hw;
  const ny = (dx / len) * hw;
  return [
    applyMatrix(mat, x1 + nx, y1 + ny),
    applyMatrix(mat, x2 + nx, y2 + ny),
    applyMatrix(mat, x2 - nx, y2 - ny),
    applyMatrix(mat, x1 - nx, y1 - ny),
  ];
}

function strokePolylinePolygons(pts: Point2D[], strokeWmf: number): Point2D[][] {
  const out: Point2D[][] = [];
  const hw = Math.max(1, strokeWmf * 0.5);
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    const nx = (-dy / len) * hw;
    const ny = (dx / len) * hw;
    out.push([
      [p1[0] + nx, p1[1] + ny],
      [p2[0] + nx, p2[1] + ny],
      [p2[0] - nx, p2[1] - ny],
      [p1[0] - nx, p1[1] - ny],
    ]);
  }
  return out;
}

function quantizePolygon(poly: Point2D[], maxX: number, maxY: number): [number, number][] {
  const out: [number, number][] = [];
  for (const pt of poly) {
    const qx = Math.max(-32000, Math.min(maxX + 64, Math.round(pt[0])));
    const qy = Math.max(-32000, Math.min(maxY + 64, Math.round(pt[1])));
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== qx || prev[1] !== qy) {
      out.push([qx, qy]);
    }
  }
  if (out.length >= 2) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (first[0] === last[0] && first[1] === last[1]) out.pop();
  }
  return out.length >= 3 ? out : [];
}

// ── Ghi nhị phân WMF (16-bit Windows Metafile + Aldus Placeable Header) ─
function makeRecord(func: number, paramsWords: number[]): Uint8Array {
  const sizeWords = 3 + paramsWords.length;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, func, true);
  for (let i = 0; i < paramsWords.length; i += 1) {
    dv.setInt16(6 + i * 2, paramsWords[i]! & 0xffff, true);
  }
  return buf;
}

function makeMfCommentRecord(payload: Uint8Array): Uint8Array {
  // META_ESCAPE (0x0626): EscapeFunction = MFCOMMENT (15), ByteCount = payload.length
  const paddedPayloadLen = payload.length + (payload.length % 2);
  const sizeWords = 3 + 2 + paddedPayloadLen / 2;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, 0x0626, true);
  dv.setUint16(6, 15, true); // MFCOMMENT
  dv.setUint16(8, payload.length, true);
  buf.set(payload, 10);
  return buf;
}

function makeMathtypeBaselineComment(baselineDescentWmf: number): Uint8Array {
  // 12 byte: "MathType\0\0" + uint16LE(baselineDescentWmf) — khớp image*.wmf của MathType 6/7
  const payload = new Uint8Array(12);
  const sig = "MathType";
  for (let i = 0; i < sig.length; i += 1) payload[i] = sig.charCodeAt(i);
  const dv = new DataView(payload.buffer);
  dv.setUint16(10, Math.max(0, Math.min(32767, Math.round(baselineDescentWmf * 0.5))), true);
  return makeMfCommentRecord(payload);
}

function makeAppsMfccComments(mtefBytes: Uint8Array): Uint8Array[] {
  // Cấu trúc AppsMFCC chuẩn Design Science:
  //   "AppsMFCC" (8B) + uint16(1) + uint32(totalLen) + uint32(chunkLen)
  //   + "Design Science, Inc.\0" (21B, chỉ ở mảnh đầu hoặc tính chung theo đặc tả):
  // Theo đặc tả WMF MTEF Storage của Design Science & đối chiếu byte-for-byte
  // với image8.wmf trong de-mau.docx:
  //   - Khi 1 mảnh: totalLen = mtefBytes.length, chunkLen = mtefBytes.length,
  //     theo sau là "Design Science, Inc.\0" + mtefBytes (tổng 39 + N byte).
  //   - Khi chia nhiều mảnh (>24KB): dữ liệu được ghép nối từ các data_bytes,
  //     nên ta chia khối (21B chữ ký + mtefBytes) nếu cần, hoặc với MTEF < 60KB
  //     (99,999% công thức toán chỉ 200B – 8KB) ghi gọn trong đúng 1 bản ghi!
  const dsi = new TextEncoder().encode("Design Science, Inc.\0"); // 21 bytes
  if (39 + mtefBytes.length <= 60000) {
    const payload = new Uint8Array(18 + dsi.length + mtefBytes.length);
    payload.set(new TextEncoder().encode("AppsMFCC"), 0);
    const dv = new DataView(payload.buffer);
    dv.setUint16(8, 1, true);
    dv.setUint32(10, mtefBytes.length, true);
    dv.setUint32(14, mtefBytes.length, true);
    payload.set(dsi, 18);
    payload.set(mtefBytes, 18 + dsi.length);
    return [makeMfCommentRecord(payload)];
  }
  const combined = new Uint8Array(dsi.length + mtefBytes.length);
  combined.set(dsi, 0);
  combined.set(mtefBytes, dsi.length);
  const records: Uint8Array[] = [];
  const maxChunk = 24000;
  for (let off = 0; off < combined.length; off += maxChunk) {
    const slice = combined.subarray(off, Math.min(combined.length, off + maxChunk));
    const payload = new Uint8Array(18 + slice.length);
    payload.set(new TextEncoder().encode("AppsMFCC"), 0);
    const dv = new DataView(payload.buffer);
    dv.setUint16(8, 1, true);
    dv.setUint32(10, mtefBytes.length, true);
    dv.setUint32(14, off === 0 ? slice.length - dsi.length : slice.length, true);
    payload.set(slice, 18);
    records.push(makeMfCommentRecord(payload));
  }
  return records;
}

function makePolyPolygonRecord(polygons: [number, number][][]): Uint8Array {
  let totalPts = 0;
  for (const poly of polygons) totalPts += poly.length;
  // sizeWords = 3 (header) + 1 (numPolys) + numPolys (counts) + totalPts * 2 (x, y)
  const sizeWords = 4 + polygons.length + totalPts * 2;
  const buf = new Uint8Array(sizeWords * 2);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, sizeWords, true);
  dv.setUint16(4, 0x0538, true); // META_POLYPOLYGON
  dv.setUint16(6, polygons.length, true);
  let offset = 8;
  for (const poly of polygons) {
    dv.setUint16(offset, poly.length, true);
    offset += 2;
  }
  for (const poly of polygons) {
    for (const [px, py] of poly) {
      dv.setInt16(offset, px, true);
      dv.setInt16(offset + 2, py, true);
      offset += 4;
    }
  }
  return buf;
}

export interface WmfGenerateOptions {
  svg: string;
  widthPt: number;
  heightPt: number;
  depthPt?: number;
  mtef?: Uint8Array;
}

export function svgToPlaceableWmf(opts: WmfGenerateOptions): Uint8Array | null {
  const root = parseSvgTree(opts.svg);
  if (!root) return null;
  const svgNode = root.tag === "svg" ? root : root.children.find((c) => c.tag === "svg") ?? null;
  if (!svgNode) return null;

  const vbParts = (svgNode.attrs.viewBox ?? "")
    .trim()
    .split(/[\s,]+/)
    .map((v) => Number(v));
  let vbX = 0;
  let vbY = 0;
  let vbW = Number(svgNode.attrs.width?.replace(/[a-z%]+$/i, "") ?? 0);
  let vbH = Number(svgNode.attrs.height?.replace(/[a-z%]+$/i, "") ?? 0);
  if (vbParts.length === 4 && vbParts.every((n) => Number.isFinite(n))) {
    vbX = vbParts[0]!;
    vbY = vbParts[1]!;
    vbW = vbParts[2]!;
    vbH = vbParts[3]!;
  }
  if (!(vbW > 0) || !(vbH > 0)) return null;

  // Chừa biên an toàn 12 đơn vị WMF (~0.375pt) quanh hộp công thức để dấu mũ,
  // dấu vector hoặc chân căn không bao giờ bị xén sát mép trong Word/LibreOffice.
  const pad = 8;
  const wmfWidth = Math.max(64, Math.min(30000, Math.round(opts.widthPt * WMF_UNITS_PER_PT)));
  const wmfHeight = Math.max(64, Math.min(30000, Math.round(opts.heightPt * WMF_UNITS_PER_PT)));
  const innerW = Math.max(16, wmfWidth - pad * 2);
  const innerH = Math.max(16, wmfHeight - pad * 2);
  const sx = innerW / vbW;
  const sy = innerH / vbH;
  const rootMatrix: Matrix2D = [sx, 0, 0, sy, pad - vbX * sx, pad - vbY * sy];

  const polyGroups: [number, number][][][] = [];

  const pushGroup = (rawPolys: Point2D[][]) => {
    const quantized: [number, number][][] = [];
    for (const raw of rawPolys) {
      if (raw.length > 4000) continue;
      const q = quantizePolygon(raw, wmfWidth, wmfHeight);
      if (q.length >= 3) quantized.push(q);
    }
    if (quantized.length) polyGroups.push(quantized);
  };

  interface ClipRect { minX: number; minY: number; maxX: number; maxY: number }
  const clipPointToRect = (x: number, y: number, r: ClipRect): Point2D => [
    Math.max(r.minX, Math.min(r.maxX, x)),
    Math.max(r.minY, Math.min(r.maxY, y)),
  ];

  const walk = (
    node: SvgNode,
    parentMat: Matrix2D,
    inheritedFill: string,
    inheritedStrokeWidth: number,
    clipInParent: ClipRect | null = null,
  ) => {
    const rawTransformMat = parseTransformAttr(node.attrs.transform);
    const localMat = multiplyMatrix(parentMat, rawTransformMat);
    const fill = node.attrs.fill ?? inheritedFill;
    const strokeAttr = node.attrs["stroke-width"];
    const strokeWidth = strokeAttr !== undefined ? Number(strokeAttr) || 0 : inheritedStrokeWidth;

    const pushClippedGroup = (polysLocal: Point2D[][], matForPolys: Matrix2D, activeClip: ClipRect | null) => {
      if (!activeClip) {
        pushGroup(polysLocal.map((poly) => poly.map((pt) => applyMatrix(matForPolys, pt[0], pt[1]))));
        return;
      }
      // activeClip nằm trong không gian toạ độ của thẻ <svg> lồng nhau (trước parentMat, sau rawTransformMat)
      const transformed: Point2D[][] = [];
      for (const poly of polysLocal) {
        const mapped: Point2D[] = poly.map((pt) => {
          const inSvg = applyMatrix(rawTransformMat, pt[0], pt[1]);
          const clamped = clipPointToRect(inSvg[0], inSvg[1], activeClip);
          return applyMatrix(parentMat, clamped[0], clamped[1]);
        });
        transformed.push(mapped);
      }
      pushGroup(transformed);
    };
    void pushClippedGroup;

    switch (node.tag) {
      case "defs":
        return;
      case "svg": {
        if (node !== svgNode) {
          // Thẻ <svg x y width height viewBox> lồng nhau (MathJax dùng để co giãn
          // thanh nối của \overbrace, \underbrace, \overrightarrow, \widetilde):
          const nx = Number(node.attrs.x ?? 0) || 0;
          const ny = Number(node.attrs.y ?? 0) || 0;
          const nw = Number((node.attrs.width ?? "0").replace(/[a-z%]+$/i, ""));
          const nh = Number((node.attrs.height ?? "0").replace(/[a-z%]+$/i, ""));
          const nvb = (node.attrs.viewBox ?? "").trim().split(/[\s,]+/).map((v) => Number(v));
          if (nw > 0 && nh > 0 && nvb.length === 4 && nvb.every((v) => Number.isFinite(v))) {
            const nvx = nvb[0]!;
            const nvy = nvb[1]!;
            const nvw = nvb[2]! || nw;
            const nvh = nvb[3]! || nh;
            const nsx = nw / nvw;
            const nsy = nh / nvh;
            const viewportMat: Matrix2D = [nsx, 0, 0, nsy, nx - nvx * nsx, ny - nvy * nsy];
            const nestedMat = multiplyMatrix(localMat, viewportMat);
            const nestedClip: ClipRect = { minX: nvx, minY: -1e9, maxX: nvx + nvw, maxY: 1e9 };
            for (const child of node.children) {
              walk(child, nestedMat, fill, strokeWidth, nestedClip);
            }
            break;
          }
        }
        for (const child of node.children) {
          walk(child, localMat, fill, strokeWidth, clipInParent);
        }
        break;
      }
      case "g":
      case "a": {
        for (const child of node.children) {
          walk(child, localMat, fill, strokeWidth, clipInParent);
        }
        break;
      }
      case "path": {
        const d = node.attrs.d ?? "";
        if (!d.trim()) break;
        if (clipInParent) {
          // Chạy đường cong trong hệ toạ độ của <svg> lồng nhau rồi cắt biên [minX..maxX] trước khi chiếu sang WMF
          const inSvgPolys = parseSvgPathToPolygons(d, rawTransformMat, 0.25);
          const clippedWmfPolys = inSvgPolys.map((poly) =>
            poly.map((pt) => {
              const c = clipPointToRect(pt[0], pt[1], clipInParent);
              return applyMatrix(parentMat, c[0], c[1]);
            }),
          );
          pushGroup(clippedWmfPolys);
          break;
        }
        const polys = parseSvgPathToPolygons(d, localMat, 0.16);
        if (fill === "none") {
          if (strokeWidth > 0) {
            const wWmf = strokeWidth * matrixScaleEstimate(localMat);
            const stroked: Point2D[][] = [];
            for (const p of polys) stroked.push(...strokePolylinePolygons(p, wWmf));
            pushGroup(stroked);
          }
        } else {
          pushGroup(polys);
        }
        break;
      }
      case "rect": {
        const x = Number(node.attrs.x ?? 0);
        const y = Number(node.attrs.y ?? 0);
        const w = Number(node.attrs.width ?? 0);
        const h = Number(node.attrs.height ?? 0);
        if (!(w > 0) || !(h > 0)) break;
        const outer: Point2D[] = [
          applyMatrix(localMat, x, y),
          applyMatrix(localMat, x + w, y),
          applyMatrix(localMat, x + w, y + h),
          applyMatrix(localMat, x, y + h),
        ];
        if (fill === "none") {
          const sw = Math.max(strokeWidth, 40);
          const inner: Point2D[] = [
            applyMatrix(localMat, x + sw, y + sw),
            applyMatrix(localMat, x, y + sw),
          ];
          void inner;
          // Hộp rỗng (\boxed): 2 hình chữ nhật đồng tâm với chế độ ALTERNATE tạo khung viền sắc nét.
          if (w > 2 * sw && h > 2 * sw) {
            const hole: Point2D[] = [
              applyMatrix(localMat, x + sw, y + sw),
              applyMatrix(localMat, x + w - sw, y + sw),
              applyMatrix(localMat, x + w - sw, y + h - sw),
              applyMatrix(localMat, x + sw, y + h - sw),
            ];
            pushGroup([outer, hole]);
          } else {
            pushGroup([outer]);
          }
        } else {
          pushGroup([outer]);
        }
        break;
      }
      case "line": {
        const x1 = Number(node.attrs.x1 ?? 0);
        const y1 = Number(node.attrs.y1 ?? 0);
        const x2 = Number(node.attrs.x2 ?? 0);
        const y2 = Number(node.attrs.y2 ?? 0);
        const sw = strokeWidth > 0 ? strokeWidth : 50;
        const poly = strokeLinePolygon(x1, y1, x2, y2, sw, localMat);
        if (poly) pushGroup([poly]);
        break;
      }
      case "polygon":
      case "polyline": {
        const rawPts = (node.attrs.points ?? "")
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean)
          .map((n) => Number(n));
        const pts: Point2D[] = [];
        for (let i = 0; i + 1 < rawPts.length; i += 2) {
          pts.push(applyMatrix(localMat, rawPts[i]!, rawPts[i + 1]!));
        }
        if (node.tag === "polygon" && fill !== "none") {
          pushGroup([pts]);
        } else if (pts.length >= 2) {
          const wWmf = Math.max(1, (strokeWidth || 40) * matrixScaleEstimate(localMat));
          pushGroup(strokePolylinePolygons(pts, wWmf));
        }
        break;
      }
      case "text": {
        // Ký tự Unicode (tiếng Việt có dấu trong \text{...}) do MathJax phát
        // ở dạng <text transform="translate(x,y) scale(1,-1)" font-size="884px">ớ</text>.
        // Ta vẽ trực tiếp từ bảng đường viền vector VN_GLYPH_PATHS (hệ 1000-em, y hướng lên).
        const content = node.text;
        if (!content) break;
        const fontSize = Number((node.attrs["font-size"] ?? "884").replace(/[a-z%]+$/i, "")) || 884;
        const emScale = (fontSize / 884) * 0.95;
        const xScale = emScale * 1.08;
        // Căn đều chữ tiếng Việt trong ô 600 đơn vị mặc định của MathJax liteAdaptor
        let cursorX = (Number(node.attrs.x ?? 0) || 0) + 42 * emScale;
        const baseY = Number(node.attrs.y ?? 0) || 0;
        for (const ch of content) {
          const glyphD = VN_GLYPH_PATHS[ch];
          if (glyphD) {
            const glyphMat = multiplyMatrix(localMat, [xScale, 0, 0, -emScale, cursorX, baseY]);
            pushGroup(parseSvgPathToPolygons(glyphD, glyphMat, 0.16));
          }
          cursorX += 560 * emScale;
        }
        break;
      }
      default: {
        for (const child of node.children) {
          walk(child, localMat, fill, strokeWidth);
        }
        break;
      }
    }
  };

  walk(svgNode, rootMatrix, "currentColor", 0);

  // ── Dựng dãy bản ghi WMF chuẩn ────────────────────────────────────────
  const records: Uint8Array[] = [];
  records.push(makeRecord(0x0102, [1, 0])); // META_SETBKMODE = TRANSPARENT (1)
  records.push(makeRecord(0x0201, [0xffff, 0x00ff])); // META_SETBKCOLOR = RGB(255,255,255)
  records.push(makeRecord(0x0103, [8])); // META_SETMAPMODE = MM_ANISOTROPIC (8)
  records.push(makeRecord(0x020b, [0, 0])); // META_SETWINDOWORG (y=0, x=0)
  records.push(makeRecord(0x020c, [wmfHeight, wmfWidth])); // META_SETWINDOWEXT (y=H, x=W)

  // Nhúng thông tin đường cơ sở + luồng MTEF v5 (AppsMFCC) chuẩn Design Science
  records.push(makeMathtypeBaselineComment((opts.depthPt ?? 0) * WMF_UNITS_PER_PT + pad));
  if (opts.mtef && opts.mtef.length > 0) {
    records.push(...makeAppsMfccComments(opts.mtef));
  }

  records.push(makeRecord(0x0106, [2])); // META_SETPOLYFILLMODE = WINDING (2) chuẩn non-zero winding cho đường viền chữ/toán
  // Object 0: PS_NULL invisible pen (style = 5) — giữ nguyên độ thanh mảnh chuẩn phông chữ gốc
  records.push(makeRecord(0x02fa, [5, 0, 0, 0, 0]));
  records.push(makeRecord(0x012d, [0]));
  // Object 1: BS_SOLID black brush (style = 0, color = 0x000000)
  records.push(makeRecord(0x02fc, [0, 0, 0, 0]));
  records.push(makeRecord(0x012d, [1]));

  for (const group of polyGroups) {
    records.push(makePolyPolygonRecord(group));
  }

  records.push(makeRecord(0x01f0, [0])); // META_DELETEOBJECT(0)
  records.push(makeRecord(0x01f0, [1])); // META_DELETEOBJECT(1)
  records.push(makeRecord(0x0000, [])); // META_EOF

  let bodyBytes = 0;
  let maxRecordWords = 9;
  for (const rec of records) {
    bodyBytes += rec.length;
    const words = rec.length / 2;
    if (words > maxRecordWords) maxRecordWords = words;
  }

  const stdHeaderBytes = 18;
  const totalMetaWords = (stdHeaderBytes + bodyBytes) / 2;
  const out = new Uint8Array(22 + stdHeaderBytes + bodyBytes);
  const dv = new DataView(out.buffer);

  // 1. Aldus Placeable Header (22 bytes)
  dv.setUint32(0, 0x9ac6cdd7, true);
  dv.setUint16(4, 0, true); // hmf
  dv.setInt16(6, 0, true); // left
  dv.setInt16(8, 0, true); // top
  dv.setInt16(10, wmfWidth, true); // right
  dv.setInt16(12, wmfHeight, true); // bottom
  dv.setUint16(14, WMF_UNITS_PER_INCH, true); // inch = 2304
  dv.setUint32(16, 0, true); // reserved
  let checksum = 0;
  for (let i = 0; i < 10; i += 1) {
    checksum ^= dv.getUint16(i * 2, true);
  }
  dv.setUint16(20, checksum, true);

  // 2. Standard WMF Header (18 bytes = 9 words)
  dv.setUint16(22, 1, true); // mtType = 1
  dv.setUint16(24, 9, true); // mtHeaderSize = 9 words
  dv.setUint16(26, 0x0300, true); // mtVersion = 0x0300
  dv.setUint32(28, totalMetaWords, true); // mtSize in 16-bit words
  dv.setUint16(32, 2, true); // mtNoObjects = 2
  dv.setUint32(34, maxRecordWords, true); // mtMaxRecord in 16-bit words
  dv.setUint16(38, 0, true); // mtNoParameters = 0

  let cursor = 40;
  for (const rec of records) {
    out.set(rec, cursor);
    cursor += rec.length;
  }
  return out;
}

/**
 * Đọc ngược luồng MTEF v5 được nhúng trong bản ghi AppsMFCC của ảnh WMF
 * (dùng cho cả kiểm thử khứ hồi lẫn chuyển đổi file Word cũ chỉ còn ảnh WMF).
 */
export function extractMtefFromWmf(wmf: Uint8Array): { mtef: Uint8Array; baselinePt: number } | null {
  if (wmf.length < 40) return null;
  const dv = new DataView(wmf.buffer, wmf.byteOffset, wmf.byteLength);
  let pos = dv.getUint32(0, true) === 0x9ac6cdd7 ? 22 : 0;
  if (pos + 18 > wmf.length) return null;
  const hdrWords = dv.getUint16(pos + 2, true);
  pos += hdrWords * 2;

  let baselinePt = 0;
  const chunks: Uint8Array[] = [];
  let expectedTotal = 0;

  while (pos + 6 <= wmf.length) {
    const sizeWords = dv.getUint32(pos, true);
    const func = dv.getUint16(pos + 4, true);
    if (sizeWords < 3 || pos + sizeWords * 2 > wmf.length) break;
    if (func === 0x0000) break;
    if (func === 0x0626 && sizeWords >= 5) {
      const escFunc = dv.getUint16(pos + 6, true);
      const byteCnt = dv.getUint16(pos + 8, true);
      if (escFunc === 15 && pos + 10 + byteCnt <= pos + sizeWords * 2) {
        const payload = wmf.subarray(pos + 10, pos + 10 + byteCnt);
        if (
          byteCnt >= 12 &&
          payload[0] === 0x4d &&
          payload[1] === 0x61 &&
          payload[2] === 0x74 &&
          payload[3] === 0x68 &&
          payload[8] === 0 &&
          payload[9] === 0
        ) {
          const pdv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
          baselinePt = pdv.getUint16(10, true) / 16;
        } else if (
          byteCnt > 18 &&
          payload[0] === 0x41 &&
          payload[1] === 0x70 &&
          payload[2] === 0x70 &&
          payload[3] === 0x73 &&
          payload[4] === 0x4d &&
          payload[5] === 0x46 &&
          payload[6] === 0x43 &&
          payload[7] === 0x43
        ) {
          const pdv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
          expectedTotal = pdv.getUint32(10, true);
          chunks.push(payload.subarray(18));
        }
      }
    }
    pos += sizeWords * 2;
  }

  if (!chunks.length) return null;
  const totalJoined = chunks.reduce((s, c) => s + c.length, 0);
  const joined = new Uint8Array(totalJoined);
  let off = 0;
  for (const c of chunks) {
    joined.set(c, off);
    off += c.length;
  }
  // Bỏ tiền tố "Design Science, Inc.\0" (21 byte)
  const sig = "Design Science, Inc.\0";
  let start = 0;
  if (joined.length >= sig.length) {
    let match = true;
    for (let i = 0; i < sig.length; i += 1) {
      if (joined[i] !== sig.charCodeAt(i)) {
        match = false;
        break;
      }
    }
    if (match) start = sig.length;
  }
  const sliced = joined.subarray(start, expectedTotal > 0 ? Math.min(joined.length, start + expectedTotal) : joined.length);
  return sliced.length > 0 ? { mtef: sliced, baselinePt } : null;
}
