/**
 * SatZeroCostGraphingCalc.tsx
 * Máy tính Vẽ Đồ Thị Tương Tác Tự Chủ 100% (0đ/tháng vĩnh viễn — Không gọi bất kỳ API trả phí bên thứ ba nào)
 * Thiết kế chuyên biệt cho phòng thi Digital SAT Math Bluebook:
 *   - Vẽ đồng thời nhiều hàm y = f(x), f(x) = ..., biểu thức tự do, phương trình ẩn F(x, y) = G(x, y)
 *     (đường thẳng ax + by = c, đường tròn (x-h)^2 + (y-k)^2 = r^2, elip...) bằng Marching-Squares
 *   - Vẽ miền nghiệm bất phương trình (<=, >=, <, >) nét liền / nét đứt
 *   - Thanh trượt tham số tự động (Sliders cho k, m, a, b, c, h...)
 *   - Tự động dò & chấm tọa độ: Giao điểm giữa 2 đồ thị, Nghiệm trục Ox, Giao trục Oy, Đỉnh / Cực trị
 *   - Kéo giữ chuột/ngón tay để dịch hệ trục, lăn chuột hoặc nút +/-/Home để phóng to thu nhỏ, Bảng giá trị x-y
 */

import React, { useEffect, useMemo, useRef, useState } from "react";

const CURVE_COLORS = ["#2563eb", "#dc2626", "#059669", "#7c3aed", "#d97706", "#0891b2"];

export interface CalcExprItemV51 {
  id: string;
  raw: string;
  color: string;
  visible: boolean;
  showTable?: boolean;
}

interface ParsedExprV51 {
  id: string;
  color: string;
  raw: string;
  kind: "slider" | "explicit_y" | "implicit_xy" | "inequality_y" | "empty" | "invalid";
  sliderVar?: string;
  sliderVal?: number;
  ineqOp?: "<=" | ">=" | "<" | ">";
  fnX?: (x: number, scope: Record<string, number>, degMode: boolean) => number;
  fnXY?: (x: number, y: number, scope: Record<string, number>, degMode: boolean) => number;
  errorMsg?: string;
}

interface SpecialPointV51 {
  x: number;
  y: number;
  kind: "intersection" | "x-intercept" | "y-intercept" | "extremum";
  label: string;
  color: string;
}

const BUILTIN_IDENTIFIERS = new Set([
  "x",
  "y",
  "pi",
  "e",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "sqrt",
  "cbrt",
  "abs",
  "ln",
  "log",
  "exp",
  "floor",
  "ceil",
  "round",
  "min",
  "max",
  "Math",
]);

function normalizeMathSideToJs(input: string): string {
  let s = String(input ?? "").trim();
  if (!s) return "";
  // Ký hiệu LaTeX / Unicode thông dụng trong đề SAT
  s = s
    .replace(/\\left|\\right/g, "")
    .replace(/\\cdot|\\times|×/g, "*")
    .replace(/\\div|÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\\pi\b|π/g, "(Math.PI)")
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, "sqrt($1)")
    .replace(/\\(?:dfrac|frac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "(($1)/($2))")
    .replace(/\|([^|]+)\|/g, "abs($1)");

  // Xử lý nhân ẩn (implicit multiplication): 2x, 3(x+1), (x+1)(x-2), x(x+1), 2sin(x), )x
  s = s
    .replace(/(\d)\s*([a-zA-Z(])/g, "$1*$2")
    .replace(/(\))\s*([a-zA-Z0-9(])/g, "$1*$2")
    .replace(/\b([xykmabchpqr])\s*(\()/g, "$1*$2")
    .replace(/\b([kmabchpqr])\s*([xy])\b/g, "$1*$2")
    .replace(/\b([xy])\s*([xy])\b/g, "$1*$2");

  // Đổi lũy thừa ^ sang ** (và xử lý -x^2 chuẩn toán học = -(x**2))
  s = s.replace(/\^/g, "**");
  // Trong JS, `-x**2` bị lỗi cú pháp Unary operator before **; viết lại `-A**B` thành `-(A**B)`
  s = s.replace(/(^|[+\-*/(,=\s])-([a-zA-Z0-9_.]+|\([^()]+\))\*\*([a-zA-Z0-9_.]+|\([^()]+\))/g, "$1-($2**$3)");
  return s;
}

function extractUnknownParams(rawExpr: string, definedSliders: Set<string>): string[] {
  const cleaned = rawExpr
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/\b(?:f|g|h)\s*\(\s*x\s*\)\s*=/g, " ");
  const tokens = cleaned.match(/\b[a-zA-Z]\b/g) ?? [];
  const out: string[] = [];
  for (const t of tokens) {
    if (!BUILTIN_IDENTIFIERS.has(t) && !definedSliders.has(t) && !out.includes(t)) {
      out.push(t);
    }
  }
  return out;
}

function compileMathFn(jsExpr: string): ((x: number, y: number, scope: Record<string, number>, deg: boolean) => number) | null {
  if (!jsExpr.trim()) return null;
  // Chặn mọi từ khóa không an toàn
  if (/(?:window|document|globalThis|Function|eval|fetch|constructor|prototype|__proto__|import)/i.test(jsExpr)) {
    return null;
  }
  try {
    // eslint-disable-next-line no-new-func
    const rawFn = new Function(
      "x",
      "y",
      "scope",
      "deg",
      `
      const k2r = deg ? (Math.PI / 180) : 1;
      const sin = (v) => Math.sin(v * k2r);
      const cos = (v) => Math.cos(v * k2r);
      const tan = (v) => Math.tan(v * k2r);
      const asin = (v) => Math.asin(v) / k2r;
      const acos = (v) => Math.acos(v) / k2r;
      const atan = (v) => Math.atan(v) / k2r;
      const sqrt = Math.sqrt;
      const cbrt = Math.cbrt;
      const abs = Math.abs;
      const ln = Math.log;
      const log = (v) => Math.log10(v);
      const exp = Math.exp;
      const floor = Math.floor;
      const ceil = Math.ceil;
      const round = Math.round;
      const min = Math.min;
      const max = Math.max;
      const pi = Math.PI;
      const e = Math.E;
      const { a = 1, b = 1, c = 0, h = 0, k = 1, m = 1, n = 1, p = 1, q = 0, r = 2 } = scope || {};
      return Number(${jsExpr});
      `,
    ) as (x: number, y: number, scope: Record<string, number>, deg: boolean) => number;
    // Kiểm tra chạy thử
    void rawFn(1, 1, {}, false);
    return rawFn;
  } catch {
    return null;
  }
}

function parseCalcExpressionV51(item: CalcExprItemV51): ParsedExprV51 {
  const raw = item.raw.trim();
  if (!raw) return { id: item.id, color: item.color, raw, kind: "empty" };

  // 1. Thanh trượt tham số dạng k = 2.5 (1 chữ cái khác x, y)
  const sliderM = /^([a-df-wzA-DF-WZ])\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(raw);
  if (sliderM && sliderM[1] !== "x" && sliderM[1] !== "y") {
    return {
      id: item.id,
      color: item.color,
      raw,
      kind: "slider",
      sliderVar: sliderM[1],
      sliderVal: Number(sliderM[2]),
    };
  }

  // 2. Bất phương trình theo y: y <= f(x), y >= f(x), y < f(x), y > f(x) hoặc bất phương trình 2 biến
  const ineqNormalized = raw.replace(/\\le\b|≤/g, "<=").replace(/\\ge\b|≥/g, ">=");
  const ineqY = /^(?:y|[fgh]\s*\(\s*x\s*\))\s*(<=|>=|<|>)\s*(.+)$/.exec(ineqNormalized);
  if (ineqY) {
    const op = ineqY[1] as "<=" | ">=" | "<" | ">";
    const rhsJs = normalizeMathSideToJs(ineqY[2]!);
    const compiled = compileMathFn(rhsJs);
    if (!compiled) {
      return { id: item.id, color: item.color, raw, kind: "invalid", errorMsg: "Kiểm tra lại cú pháp biểu thức" };
    }
    return {
      id: item.id,
      color: item.color,
      raw,
      kind: "inequality_y",
      ineqOp: op,
      fnX: (x, sc, deg) => compiled(x, 0, sc, deg),
    };
  }

  // 3. Hàm tường minh y = f(x) hoặc f(x) = ...
  const explicitM = /^(?:y|[fgh]\s*\(\s*x\s*\))\s*=\s*(.+)$/.exec(raw);
  if (explicitM && !/\by\b/.test(explicitM[1]!)) {
    const rhsJs = normalizeMathSideToJs(explicitM[1]!);
    const compiled = compileMathFn(rhsJs);
    if (!compiled) {
      return { id: item.id, color: item.color, raw, kind: "invalid", errorMsg: "Kiểm tra cú pháp hàm f(x)" };
    }
    return {
      id: item.id,
      color: item.color,
      raw,
      kind: "explicit_y",
      fnX: (x, sc, deg) => compiled(x, 0, sc, deg),
    };
  }

  // 4. Phương trình ẩn F(x, y) = G(x, y) (VD: 2x + 3y = 12, x = 4, (x-2)^2 + (y+1)^2 = 16)
  if (raw.includes("=") && !raw.includes("<") && !raw.includes(">")) {
    const parts = raw.split("=");
    if (parts.length === 2 && parts[0]!.trim() && parts[1]!.trim()) {
      const lhsJs = normalizeMathSideToJs(parts[0]!);
      const rhsJs = normalizeMathSideToJs(parts[1]!);
      const compiledDiff = compileMathFn(`(${lhsJs}) - (${rhsJs})`);
      if (compiledDiff) {
        return {
          id: item.id,
          color: item.color,
          raw,
          kind: "implicit_xy",
          fnXY: (x, y, sc, deg) => compiledDiff(x, y, sc, deg),
        };
      }
    }
  }

  // 5. Biểu thức tự do theo x (VD: x^2 - 4x + 3)
  if (!/\by\b/.test(raw) && !raw.includes("=")) {
    const js = normalizeMathSideToJs(raw);
    const compiled = compileMathFn(js);
    if (compiled) {
      return {
        id: item.id,
        color: item.color,
        raw,
        kind: "explicit_y",
        fnX: (x, sc, deg) => compiled(x, 0, sc, deg),
      };
    }
  }

  return { id: item.id, color: item.color, raw, kind: "invalid", errorMsg: "Cú pháp chưa hợp lệ (VD: y = x^2 - 4)" };
}

function fmtCoord(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.abs(n) < 1e-7 ? 0 : Number(n.toFixed(3));
  return String(rounded);
}

function bisectZero(fn: (x: number) => number, a: number, b: number, iters = 24): number | null {
  let fa = fn(a);
  let fb = fn(b);
  if (!Number.isFinite(fa) || !Number.isFinite(fb)) return null;
  if (Math.abs(fa) < 1e-9) return a;
  if (Math.abs(fb) < 1e-9) return b;
  if (fa * fb > 0) return null;
  let lo = a;
  let hi = b;
  for (let i = 0; i < iters; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = fn(mid);
    if (!Number.isFinite(fm)) return null;
    if (Math.abs(fm) < 1e-9) return mid;
    if (fa * fm <= 0) {
      hi = mid;
      fb = fm;
    } else {
      lo = mid;
      fa = fm;
    }
  }
  const mid = 0.5 * (lo + hi);
  // Loại tiệm cận đứng nhảy dấu đột ngột
  if (Math.abs(fn(mid)) > 0.25) return null;
  return mid;
}

export function SatZeroCostGraphingCalc({
  seedExpressions,
}: {
  seedExpressions?: string[];
}) {
  const [items, setItems] = useState<CalcExprItemV51[]>(() => {
    if (seedExpressions && seedExpressions.length > 0) {
      return seedExpressions.map((raw, idx) => ({
        id: `e_${idx + 1}`,
        raw,
        color: CURVE_COLORS[idx % CURVE_COLORS.length]!,
        visible: true,
      }));
    }
    return [
      { id: "e_1", raw: "y = x^2 - 4x + 3", color: CURVE_COLORS[0]!, visible: true },
      { id: "e_2", raw: "", color: CURVE_COLORS[1]!, visible: true },
    ];
  });

  const [degMode, setDegMode] = useState(false);
  const [view, setView] = useState({ cx: 0, cy: 0, scale: 10 }); // half-width in math units
  const [selectedPt, setSelectedPt] = useState<SpecialPointV51 | null>(null);
  const [hoverMath, setHoverMath] = useState<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    if (seedExpressions && seedExpressions.length > 0) {
      setItems(
        seedExpressions.map((raw, idx) => ({
          id: `seed_${Date.now()}_${idx}`,
          raw,
          color: CURVE_COLORS[idx % CURVE_COLORS.length]!,
          visible: true,
        })),
      );
      setSelectedPt(null);
    }
  }, [seedExpressions]);

  const parsedList = useMemo(() => items.map(parseCalcExpressionV51), [items]);

  const sliderScope = useMemo(() => {
    const sc: Record<string, number> = {};
    for (const p of parsedList) {
      if (p.kind === "slider" && p.sliderVar && typeof p.sliderVal === "number") {
        sc[p.sliderVar] = p.sliderVal;
      }
    }
    return sc;
  }, [parsedList]);

  const definedSliderVars = useMemo(() => new Set(Object.keys(sliderScope)), [sliderScope]);

  const missingSliderVars = useMemo(() => {
    const out: string[] = [];
    for (const it of items) {
      const vars = extractUnknownParams(it.raw, definedSliderVars);
      for (const v of vars) {
        if (!out.includes(v)) out.push(v);
      }
    }
    return out.slice(0, 4);
  }, [items, definedSliderVars]);

  // Tính toán tự động các điểm đặc biệt (Nghiệm, Tung độ gốc, Cực trị, Giao điểm 2 đồ thị)
  const specialPoints = useMemo<SpecialPointV51[]>(() => {
    const pts: SpecialPointV51[] = [];
    const xMin = view.cx - view.scale;
    const xMax = view.cx + view.scale;
    const yMin = view.cy - view.scale;
    const yMax = view.cy + view.scale;
    const N = 220;
    const dx = (xMax - xMin) / N;

    const explicitCurves = parsedList.filter(
      (p, idx) => items[idx]?.visible && (p.kind === "explicit_y" || p.kind === "inequality_y") && p.fnX,
    );

    const pushUnique = (pt: SpecialPointV51) => {
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
      if (pt.x < xMin || pt.x > xMax || pt.y < yMin * 1.15 - 2 || pt.y > yMax * 1.15 + 2) return;
      if (pts.some((e) => Math.hypot(e.x - pt.x, e.y - pt.y) < view.scale * 0.015)) return;
      pts.push(pt);
    };

    for (const c of explicitCurves) {
      const f = (x: number) => c.fnX!(x, sliderScope, degMode);
      // Giao Oy (0, f(0))
      if (xMin <= 0 && 0 <= xMax) {
        const y0 = f(0);
        if (Number.isFinite(y0)) {
          pushUnique({
            x: 0,
            y: y0,
            kind: "y-intercept",
            label: `y-int (0, ${fmtCoord(y0)})`,
            color: c.color,
          });
        }
      }
      // Quét nghiệm f(x) = 0 & cực trị f'(x) = 0
      let prevX = xMin;
      let prevY = f(prevX);
      let prevSlope = (f(prevX + dx * 0.5) - prevY) / (dx * 0.5);
      for (let i = 1; i <= N; i++) {
        const curX = xMin + i * dx;
        const curY = f(curX);
        if (Number.isFinite(prevY) && Number.isFinite(curY)) {
          if (prevY * curY <= 0) {
            const rootX = bisectZero(f, prevX, curX);
            if (rootX !== null) {
              pushUnique({
                x: rootX,
                y: 0,
                kind: "x-intercept",
                label: `Root (${fmtCoord(rootX)}, 0)`,
                color: c.color,
              });
            }
          }
          const curSlope = (f(curX + dx * 0.5) - curY) / (dx * 0.5);
          if (Number.isFinite(prevSlope) && Number.isFinite(curSlope) && prevSlope * curSlope <= 0 && Math.abs(curSlope - prevSlope) < 1e4) {
            const df = (x: number) => {
              const h = Math.max(1e-5, dx * 0.05);
              return (f(x + h) - f(x - h)) / (2 * h);
            };
            const extX = bisectZero(df, prevX, curX);
            if (extX !== null) {
              const extY = f(extX);
              if (Number.isFinite(extY)) {
                pushUnique({
                  x: extX,
                  y: extY,
                  kind: "extremum",
                  label: `Vertex/Ext (${fmtCoord(extX)}, ${fmtCoord(extY)})`,
                  color: c.color,
                });
              }
            }
          }
          prevSlope = curSlope;
        }
        prevX = curX;
        prevY = curY;
      }
    }

    // Giao điểm giữa các cặp hàm y = f(x) và y = g(x)
    for (let a = 0; a < explicitCurves.length; a++) {
      for (let b = a + 1; b < explicitCurves.length; b++) {
        const fa = (x: number) => explicitCurves[a]!.fnX!(x, sliderScope, degMode);
        const fb = (x: number) => explicitCurves[b]!.fnX!(x, sliderScope, degMode);
        const diff = (x: number) => fa(x) - fb(x);
        let px = xMin;
        let pd = diff(px);
        for (let i = 1; i <= N; i++) {
          const cx = xMin + i * dx;
          const cd = diff(cx);
          if (Number.isFinite(pd) && Number.isFinite(cd) && pd * cd <= 0) {
            const ix = bisectZero(diff, px, cx);
            if (ix !== null) {
              const iy = fa(ix);
              if (Number.isFinite(iy)) {
                pushUnique({
                  x: ix,
                  y: iy,
                  kind: "intersection",
                  label: `Intersect (${fmtCoord(ix)}, ${fmtCoord(iy)})`,
                  color: "#111827",
                });
              }
            }
          }
          px = cx;
          pd = cd;
        }
      }
    }

    // Giao điểm giữa hàm tường minh y = f(x) và phương trình ẩn F(x, y) = 0 (VD: đường thẳng cắt đường tròn!)
    const implicitCurves = parsedList.filter(
      (p, idx) => items[idx]?.visible && p.kind === "implicit_xy" && p.fnXY,
    );
    for (const ec of explicitCurves) {
      for (const ic of implicitCurves) {
        const sub = (x: number) => {
          const yVal = ec.fnX!(x, sliderScope, degMode);
          if (!Number.isFinite(yVal)) return NaN;
          return ic.fnXY!(x, yVal, sliderScope, degMode);
        };
        let px = xMin;
        let pv = sub(px);
        for (let i = 1; i <= N; i++) {
          const cx = xMin + i * dx;
          const cv = sub(cx);
          if (Number.isFinite(pv) && Number.isFinite(cv) && pv * cv <= 0) {
            const ix = bisectZero(sub, px, cx);
            if (ix !== null) {
              const iy = ec.fnX!(ix, sliderScope, degMode);
              if (Number.isFinite(iy)) {
                pushUnique({
                  x: ix,
                  y: iy,
                  kind: "intersection",
                  label: `Intersect (${fmtCoord(ix)}, ${fmtCoord(iy)})`,
                  color: "#111827",
                });
              }
            }
          }
          px = cx;
          pv = cv;
        }
      }
    }

    return pts.slice(0, 32);
  }, [parsedList, items, sliderScope, degMode, view]);

  // Vẽ hệ trục tọa độ, lưới chia tự thích ứng, đường cong tường minh, đường cong ẩn và điểm đặc biệt
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(260, Math.floor(rect.width || 380));
    const H = Math.max(240, Math.floor(rect.height || 300));
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    const aspect = H / W;
    const halfW = view.scale;
    const halfH = view.scale * aspect;
    const xMin = view.cx - halfW;
    const xMax = view.cx + halfW;
    const yMin = view.cy - halfH;
    const yMax = view.cy + halfH;

    const toPxX = (x: number) => ((x - xMin) / (xMax - xMin)) * W;
    const toPxY = (y: number) => H - ((y - yMin) / (yMax - yMin)) * H;
    const toMathX = (px: number) => xMin + (px / W) * (xMax - xMin);
    const toMathY = (py: number) => yMax - (py / H) * (yMax - yMin);

    // Bước lưới thông minh 1-2-5
    const rawStep = (view.scale * 2) / 10;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, rawStep))));
    const norm = rawStep / mag;
    const gridStep = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : 5) * mag;

    // Lưới phụ & lưới chính
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#f1f5f9";
    const subStep = gridStep / 5;
    for (let gx = Math.floor(xMin / subStep) * subStep; gx <= xMax; gx += subStep) {
      const px = toPxX(gx);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
      ctx.stroke();
    }
    for (let gy = Math.floor(yMin / subStep) * subStep; gy <= yMax; gy += subStep) {
      const py = toPxY(gy);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
      ctx.stroke();
    }

    ctx.strokeStyle = "#e2e8f0";
    ctx.fillStyle = "#64748b";
    ctx.font = "600 10.5px system-ui, -apple-system, sans-serif";
    const axisY = Math.min(H - 14, Math.max(12, toPxY(0)));
    const axisX = Math.min(W - 26, Math.max(6, toPxX(0)));

    for (let gx = Math.floor(xMin / gridStep) * gridStep; gx <= xMax; gx += gridStep) {
      const px = toPxX(gx);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
      ctx.stroke();
      if (Math.abs(gx) > gridStep * 0.1) {
        ctx.fillText(fmtCoord(gx), px - 6, axisY + 12);
      }
    }
    for (let gy = Math.floor(yMin / gridStep) * gridStep; gy <= yMax; gy += gridStep) {
      const py = toPxY(gy);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
      ctx.stroke();
      if (Math.abs(gy) > gridStep * 0.1) {
        ctx.fillText(fmtCoord(gy), axisX + 4, py + 3);
      }
    }

    // Trục Ox & Oy
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.4;
    if (yMin <= 0 && 0 <= yMax) {
      const py0 = toPxY(0);
      ctx.beginPath();
      ctx.moveTo(0, py0);
      ctx.lineTo(W, py0);
      ctx.stroke();
    }
    if (xMin <= 0 && 0 <= xMax) {
      const px0 = toPxX(0);
      ctx.beginPath();
      ctx.moveTo(px0, 0);
      ctx.lineTo(px0, H);
      ctx.stroke();
    }

    // Vẽ từng biểu thức
    parsedList.forEach((p, idx) => {
      if (!items[idx]?.visible) return;

      if ((p.kind === "explicit_y" || p.kind === "inequality_y") && p.fnX) {
        if (p.kind === "inequality_y" && p.ineqOp) {
          ctx.save();
          ctx.fillStyle = `${p.color}24`;
          ctx.beginPath();
          let started = false;
          const fillTop = p.ineqOp === ">=" || p.ineqOp === ">";
          for (let px = 0; px <= W; px += 2) {
            const yVal = p.fnX(toMathX(px), sliderScope, degMode);
            if (!Number.isFinite(yVal)) continue;
            const py = Math.max(-20, Math.min(H + 20, toPxY(yVal)));
            if (!started) {
              ctx.moveTo(px, fillTop ? 0 : H);
              ctx.lineTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
          }
          if (started) {
            ctx.lineTo(W, fillTop ? 0 : H);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }

        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.3;
        if (p.kind === "inequality_y" && (p.ineqOp === "<" || p.ineqOp === ">")) {
          ctx.setLineDash([6, 5]);
        }
        ctx.beginPath();
        let penDown = false;
        let prevPy = 0;
        for (let px = 0; px <= W; px += 1.5) {
          const yVal = p.fnX(toMathX(px), sliderScope, degMode);
          if (!Number.isFinite(yVal)) {
            penDown = false;
            continue;
          }
          const py = toPxY(yVal);
          if (penDown && Math.abs(py - prevPy) > H * 1.4) {
            penDown = false;
          }
          if (!penDown) {
            ctx.moveTo(px, py);
            penDown = true;
          } else {
            ctx.lineTo(px, py);
          }
          prevPy = py;
        }
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === "implicit_xy" && p.fnXY) {
        // Marching-Squares vẽ chính xác đường tròn, elip, đường thẳng ax + by = c
        const cell = 5;
        const cols = Math.ceil(W / cell);
        const rows = Math.ceil(H / cell);
        const grid: Float64Array = new Float64Array((cols + 1) * (rows + 1));
        for (let r = 0; r <= rows; r++) {
          const my = toMathY(r * cell);
          for (let c = 0; c <= cols; c++) {
            const mx = toMathX(c * cell);
            grid[r * (cols + 1) + c] = p.fnXY(mx, my, sliderScope, degMode);
          }
        }
        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        const interp = (v1: number, v2: number) => {
          const denom = v1 - v2;
          return Math.abs(denom) < 1e-12 ? 0.5 : Math.max(0, Math.min(1, v1 / denom));
        };
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const vTL = grid[r * (cols + 1) + c]!;
            const vTR = grid[r * (cols + 1) + c + 1]!;
            const vBR = grid[(r + 1) * (cols + 1) + c + 1]!;
            const vBL = grid[(r + 1) * (cols + 1) + c]!;
            if (!Number.isFinite(vTL) || !Number.isFinite(vTR) || !Number.isFinite(vBR) || !Number.isFinite(vBL)) continue;
            const mask =
              (vTL >= 0 ? 8 : 0) |
              (vTR >= 0 ? 4 : 0) |
              (vBR >= 0 ? 2 : 0) |
              (vBL >= 0 ? 1 : 0);
            if (mask === 0 || mask === 15) continue;
            const x0 = c * cell;
            const y0 = r * cell;
            const top = [x0 + interp(vTL, vTR) * cell, y0] as const;
            const right = [x0 + cell, y0 + interp(vTR, vBR) * cell] as const;
            const bottom = [x0 + interp(vBL, vBR) * cell, y0 + cell] as const;
            const left = [x0, y0 + interp(vTL, vBL) * cell] as const;
            const seg = (pA: readonly [number, number], pB: readonly [number, number]) => {
              ctx.moveTo(pA[0], pA[1]);
              ctx.lineTo(pB[0], pB[1]);
            };
            if (mask === 1 || mask === 14) seg(left, bottom);
            else if (mask === 2 || mask === 13) seg(bottom, right);
            else if (mask === 3 || mask === 12) seg(left, right);
            else if (mask === 4 || mask === 11) seg(top, right);
            else if (mask === 5) {
              seg(left, top);
              seg(bottom, right);
            } else if (mask === 6 || mask === 9) seg(top, bottom);
            else if (mask === 7 || mask === 8) seg(left, top);
            else if (mask === 10) {
              seg(top, right);
              seg(left, bottom);
            }
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    });

    // Vẽ các chấm điểm đặc biệt (Giao điểm, Nghiệm, Tung độ gốc, Cực trị/Đỉnh)
    for (const sp of specialPoints) {
      const px = toPxX(sp.x);
      const py = toPxY(sp.y);
      if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
      const isSelected = selectedPt && Math.hypot(selectedPt.x - sp.x, selectedPt.y - sp.y) < 1e-6;
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 6 : 4.3, 0, Math.PI * 2);
      ctx.fillStyle = sp.kind === "intersection" ? "#111827" : sp.color;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    if (selectedPt) {
      const px = Math.min(W - 148, Math.max(8, toPxX(selectedPt.x) + 8));
      const py = Math.min(H - 12, Math.max(24, toPxY(selectedPt.y) - 8));
      ctx.font = "700 11.5px system-ui, -apple-system, sans-serif";
      const tw = ctx.measureText(selectedPt.label).width + 14;
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.beginPath();
      ctx.roundRect(px, py - 18, tw, 22, 6);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(selectedPt.label, px + 7, py - 3);
    }

    ctx.restore();
  }, [parsedList, items, sliderScope, degMode, view, specialPoints, selectedPt]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const W = rect.width || 380;
    const H = rect.height || 300;
    const halfW = view.scale;
    const halfH = view.scale * (H / W);
    const xMin = view.cx - halfW;
    const xMax = view.cx + halfW;
    const yMin = view.cy - halfH;
    const yMax = view.cy + halfH;

    // Kiểm tra xem có chạm vào chấm điểm đặc biệt nào không
    const hit = specialPoints.find((sp) => {
      const sx = ((sp.x - xMin) / (xMax - xMin)) * W;
      const sy = H - ((sp.y - yMin) / (yMax - yMin)) * H;
      return Math.hypot(sx - px, sy - py) <= 13;
    });
    if (hit) {
      setSelectedPt(hit);
      return;
    }
    setSelectedPt(null);
    dragRef.current = { startX: e.clientX, startY: e.clientY, cx: view.cx, cy: view.cy };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const W = rect.width || 380;
    const H = rect.height || 300;
    const aspect = H / W;
    const mx = view.cx - view.scale + ((e.clientX - rect.left) / W) * (view.scale * 2);
    const my = view.cy + view.scale * aspect - ((e.clientY - rect.top) / H) * (view.scale * 2 * aspect);
    setHoverMath({ x: mx, y: my });

    if (!dragRef.current) return;
    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    const unitsPerPx = (view.scale * 2) / W;
    setView((prev) => ({
      ...prev,
      cx: dragRef.current!.cx - dxPx * unitsPerPx,
      cy: dragRef.current!.cy + dyPx * unitsPerPx,
    }));
  };

  const handleCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.18 : 0.85;
    setView((prev) => ({
      ...prev,
      scale: Math.max(0.25, Math.min(500, prev.scale * factor)),
    }));
  };

  const addExpression = (prefill = "") => {
    setItems((prev) => [
      ...prev,
      {
        id: `e_${Date.now()}_${prev.length}`,
        raw: prefill,
        color: CURVE_COLORS[prev.length % CURVE_COLORS.length]!,
        visible: true,
      },
    ]);
  };

  return (
    <div
      aria-label="SAT Built-in Graphing Calculator (Zero API Cost)"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 440,
        background: "#ffffff",
        color: "#0f172a",
        fontSize: 12.5,
      }}
    >
      {/* Thanh công cụ gọn: Thêm hàm, Mẫu nhanh SAT, Rad/Deg, Zoom */}
      <div
        style={{
          padding: "6px 8px",
          background: "#f8fafc",
          borderBottom: "1px solid #cbd5e1",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        }}
      >
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            onClick={() => addExpression("")}
            style={{
              padding: "3px 9px",
              borderRadius: 6,
              background: "#1d4ed8",
              color: "#ffffff",
              border: "none",
              fontWeight: 800,
              fontSize: 11.5,
              cursor: "pointer",
            }}
          >
            + Hàm mới
          </button>
          <button
            type="button"
            onClick={() => addExpression("(x - 2)^2 + (y + 1)^2 = 16")}
            title="Mẫu phương trình đường tròn SAT"
            style={{
              padding: "3px 7px",
              borderRadius: 6,
              background: "#eff6ff",
              color: "#1e40af",
              border: "1px solid #bfdbfe",
              fontWeight: 700,
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            ◯ Circle
          </button>
          <button
            type="button"
            onClick={() => setDegMode((v) => !v)}
            style={{
              padding: "3px 8px",
              borderRadius: 6,
              background: "#f1f5f9",
              color: "#0f172a",
              border: "1px solid #cbd5e1",
              fontWeight: 800,
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            {degMode ? "DEG" : "RAD"}
          </button>
        </div>

        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <button
            type="button"
            aria-label="Phóng to đồ thị"
            onClick={() => setView((p) => ({ ...p, scale: Math.max(0.25, p.scale * 0.75) }))}
            style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 800, cursor: "pointer" }}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Thu nhỏ đồ thị"
            onClick={() => setView((p) => ({ ...p, scale: Math.min(500, p.scale * 1.33) }))}
            style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 800, cursor: "pointer" }}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Về gốc tọa độ"
            onClick={() => {
              setView({ cx: 0, cy: 0, scale: 10 });
              setSelectedPt(null);
            }}
            style={{ padding: "2px 7px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 700, fontSize: 11, cursor: "pointer" }}
          >
            ⌂ Gốc
          </button>
        </div>
      </div>

      {/* Khung Canvas Đồ Thị Tương Tác (chiếm ưu thế hiển thị, gọn thoáng) */}
      <div style={{ position: "relative", flex: "1 1 250px", minHeight: 230, borderBottom: "1px solid #cbd5e1" }}>
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onWheel={handleWheel}
          style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "crosshair" }}
        />
        <div
          style={{
            position: "absolute",
            left: 8,
            bottom: 6,
            padding: "2px 7px",
            borderRadius: 6,
            background: "rgba(255,255,255,0.88)",
            border: "1px solid #e2e8f0",
            fontSize: 10.5,
            fontWeight: 700,
            color: "#475569",
            pointerEvents: "none",
          }}
        >
          {selectedPt
            ? `📌 ${selectedPt.label}`
            : hoverMath
              ? `(${fmtCoord(hoverMath.x)}, ${fmtCoord(hoverMath.y)}) · Chạm chấm tròn để khóa tọa độ`
              : "Chạm chấm giao điểm / đỉnh để xem tọa độ chính xác"}
        </div>
      </div>

      {/* Gợi ý tạo nhanh thanh trượt tham số khi gõ k, m, a, b, c */}
      {missingSliderVars.length > 0 ? (
        <div
          style={{
            padding: "4px 8px",
            background: "#fffbeb",
            borderBottom: "1px solid #fde68a",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 5,
            fontSize: 11,
          }}
        >
          <span style={{ fontWeight: 700, color: "#92400e" }}>Thêm thanh trượt:</span>
          {missingSliderVars.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => addExpression(`${v} = 1`)}
              style={{
                padding: "1px 7px",
                borderRadius: 999,
                border: "1px solid #f59e0b",
                background: "#ffffff",
                color: "#92400e",
                fontWeight: 800,
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              + {v} = 1
            </button>
          ))}
        </div>
      ) : null}

      {/* Danh sách biểu thức & thanh trượt + điểm giao nhanh */}
      <div style={{ maxHeight: 195, overflowY: "auto", padding: "6px 8px", display: "grid", gap: 5 }}>
        {items.map((it, idx) => {
          const parsed = parsedList[idx];
          return (
            <div
              key={it.id}
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: 8,
                padding: "5px 7px",
                background: "#ffffff",
                display: "grid",
                gap: 4,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  title="Ẩn / hiện đồ thị này"
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((x) => (x.id === it.id ? { ...x, visible: !x.visible } : x)),
                    )
                  }
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 999,
                    border: `2px solid ${it.color}`,
                    background: it.visible ? it.color : "#ffffff",
                    cursor: "pointer",
                    flexShrink: 0,
                    padding: 0,
                  }}
                />
                <input
                  value={it.raw}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x) => (x.id === it.id ? { ...x, raw: e.target.value } : x)),
                    )
                  }
                  placeholder={idx === 0 ? "VD: y = x^2 - 4x + 3 hoặc 2x + 3y = 12" : "Nhập hàm, bất phương trình hoặc k = 2"}
                  style={{
                    flex: 1,
                    border: "none",
                    outline: "none",
                    fontSize: 12.5,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    fontWeight: 600,
                    background: "transparent",
                    minWidth: 0,
                  }}
                />
                {parsed?.kind === "explicit_y" ? (
                  <button
                    type="button"
                    title="Bảng giá trị x, y"
                    onClick={() =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === it.id ? { ...x, showTable: !x.showTable } : x)),
                      )
                    }
                    style={{
                      border: "1px solid #cbd5e1",
                      background: it.showTable ? "#e0f2fe" : "#f8fafc",
                      borderRadius: 5,
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "1px 5px",
                      cursor: "pointer",
                    }}
                  >
                    Bảng
                  </button>
                ) : null}
                {items.length > 1 ? (
                  <button
                    type="button"
                    aria-label="Xóa dòng hàm"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#94a3b8",
                      fontWeight: 800,
                      cursor: "pointer",
                      padding: "0 4px",
                    }}
                  >
                    ✕
                  </button>
                ) : null}
              </div>

              {parsed?.kind === "slider" && parsed.sliderVar ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 22 }}>
                  <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>-10</span>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.1}
                    value={parsed.sliderVal ?? 1}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === it.id ? { ...x, raw: `${parsed.sliderVar} = ${e.target.value}` } : x,
                        ),
                      )
                    }
                    style={{ flex: 1 }}
                  />
                  <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>10</span>
                </div>
              ) : null}

              {it.showTable && parsed?.kind === "explicit_y" && parsed.fnX ? (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(5, 1fr)",
                    gap: 4,
                    padding: "4px 6px",
                    borderRadius: 6,
                    background: "#f8fafc",
                    fontSize: 11,
                    textAlign: "center",
                  }}
                >
                  {[-2, -1, 0, 1, 2].map((xv) => {
                    const yv = parsed.fnX!(xv, sliderScope, degMode);
                    return (
                      <div key={xv} style={{ border: "1px solid #e2e8f0", borderRadius: 4, padding: "2px 0", background: "#fff" }}>
                        <div style={{ color: "#64748b", fontWeight: 700 }}>x={xv}</div>
                        <div style={{ fontWeight: 800, color: it.color }}>{Number.isFinite(yv) ? fmtCoord(yv) : "undef"}</div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {parsed?.kind === "invalid" && it.raw.trim().length > 2 ? (
                <small style={{ color: "#dc2626", paddingLeft: 22, fontSize: 10.5 }}>{parsed.errorMsg}</small>
              ) : null}
            </div>
          );
        })}

        {specialPoints.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, paddingTop: 2 }}>
            {specialPoints.slice(0, 6).map((sp, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSelectedPt(sp)}
                style={{
                  padding: "2px 7px",
                  borderRadius: 999,
                  border: "1px solid #cbd5e1",
                  background: selectedPt === sp ? "#0f172a" : "#f8fafc",
                  color: selectedPt === sp ? "#ffffff" : "#334155",
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {sp.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default SatZeroCostGraphingCalc;
