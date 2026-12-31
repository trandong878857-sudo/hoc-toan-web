/**
 * SatZeroCostGraphingCalc.tsx (V5.3 Authentic Bluebook Digital SAT Edition)
 * Máy tính Đồ thị & Khoa học Tự Chủ 100% chuẩn phòng thi Digital SAT Bluebook (0đ/tháng vĩnh viễn)
 * - Bố cục chia đôi Trái (Cột biểu thức có lề đánh số 1, 2, 3...) — Phải (Đồ thị + Hộp Cài đặt Cờ-lê RAD/DEG & Zoom + / − / ⌂)
 * - Bàn phím ảo Toán học chuẩn thi SAT (x, y, a², aᵇ, |a|, √, ≤, ≥, π, ~, phân số [a/b]) + Ngăn hàm `functions` 4 nhóm
 * - Đầy đủ Bảng dữ liệu (x₁, y₁), Hồi quy y₁ ~ m·x₁ + b & bậc hai, Thống kê mean/median/stdev/nCr, Hàm f(x) tính chéo,
 *   Phương trình ẩn Đường tròn/Elip Marching-Squares, Hệ bất phương trình 2 biến và Ghim nhiều tọa độ Giao điểm/Cực trị cùng lúc.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BLUEBOOK_COLORS,
  type SatCalcItem,
  type SatSpecialPoint,
  detectSatSpecialPoints,
  evaluateSatWorkspace,
  extractMissingSliderParams,
  fmtSatNumber,
} from "./satBluebookCalcEngine";

export type CalcExprItemV51 = SatCalcItem;

const KEYPAD_FUNCTIONS: Record<string, Array<{ label: string; insert: string; hint: string }>> = {
  "Thống kê (Stats)": [
    { label: "mean", insert: "mean(", hint: "Trung bình cộng" },
    { label: "median", insert: "median(", hint: "Trung vị" },
    { label: "stdev", insert: "stdev(", hint: "Độ lệch chuẩn mẫu s" },
    { label: "stdevp", insert: "stdevp(", hint: "Độ lệch chuẩn tổng thể σ" },
    { label: "total", insert: "total(", hint: "Tổng các phần tử" },
    { label: "min", insert: "min(", hint: "Giá trị nhỏ nhất" },
    { label: "max", insert: "max(", hint: "Giá trị lớn nhất" },
    { label: "quantile", insert: "quantile(", hint: "Phân vị quantile(L, 0.25)" },
    { label: "mad", insert: "mad(", hint: "Độ lệch tuyệt đối TB" },
  ],
  "Lượng giác (Trig)": [
    { label: "sin", insert: "sin(", hint: "Sin" },
    { label: "cos", insert: "cos(", hint: "Cos" },
    { label: "tan", insert: "tan(", hint: "Tan" },
    { label: "csc", insert: "csc(", hint: "1/sin" },
    { label: "sec", insert: "sec(", hint: "1/cos" },
    { label: "cot", insert: "cot(", hint: "1/tan" },
    { label: "arcsin", insert: "arcsin(", hint: "Sin ngược" },
    { label: "arccos", insert: "arccos(", hint: "Cos ngược" },
    { label: "arctan", insert: "arctan(", hint: "Tan ngược" },
  ],
  "Đại số & Tổ hợp": [
    { label: "nCr", insert: "nCr(", hint: "Tổ hợp nCr(n, r)" },
    { label: "nPr", insert: "nPr(", hint: "Chỉnh hợp nPr(n, r)" },
    { label: "gcd", insert: "gcd(", hint: "Ước chung lớn nhất" },
    { label: "lcm", insert: "lcm(", hint: "Bội chung nhỏ nhất" },
    { label: "mod", insert: "mod(", hint: "Số dư mod(a, b)" },
    { label: "ln", insert: "ln(", hint: "Logarit tự nhiên" },
    { label: "log", insert: "log(", hint: "Logarit cơ số 10" },
    { label: "cbrt", insert: "cbrt(", hint: "Căn bậc ba" },
    { label: "nthroot", insert: "nthroot(", hint: "Căn bậc n: nthroot(x, n)" },
    { label: "round", insert: "round(", hint: "Làm tròn round(x, 2)" },
    { label: "floor", insert: "floor(", hint: "Phần nguyên dưới" },
    { label: "ceil", insert: "ceil(", hint: "Phần nguyên trên" },
  ],
  "Hình tọa độ": [
    { label: "distance", insert: "distance((0,0),(3,4))", hint: "Khoảng cách 2 điểm" },
    { label: "midpoint", insert: "midpoint((0,0),(4,6))", hint: "Trung điểm đoạn thẳng" },
    { label: "Circle mẫu", insert: "(x - 2)^2 + (y + 1)^2 = 16", hint: "Phương trình đường tròn" },
    { label: "Hồi quy ~", insert: "y1 ~ m*x1 + b", hint: "Hồi quy tuyến tính bảng" },
  ],
};

function makeInitialItems(seeds?: string[]): SatCalcItem[] {
  if (seeds && seeds.length > 0) {
    return seeds.map((raw, idx) => ({
      id: `e_${idx + 1}`,
      itemKind: "expression",
      raw,
      color: BLUEBOOK_COLORS[idx % BLUEBOOK_COLORS.length]!,
      visible: true,
      sliderMin: -10,
      sliderMax: 10,
      sliderStep: 0.1,
    }));
  }
  return [
    {
      id: "e_1",
      itemKind: "expression",
      raw: "y = x^2 - 4x + 3",
      color: BLUEBOOK_COLORS[0]!,
      visible: true,
      sliderMin: -10,
      sliderMax: 10,
      sliderStep: 0.1,
    },
    {
      id: "e_2",
      itemKind: "expression",
      raw: "",
      color: BLUEBOOK_COLORS[1]!,
      visible: true,
      sliderMin: -10,
      sliderMax: 10,
      sliderStep: 0.1,
    },
  ];
}

export function SatZeroCostGraphingCalc({
  seedExpressions,
}: {
  seedExpressions?: string[];
}) {
  const [items, setItems] = useState<SatCalcItem[]>(() => makeInitialItems(seedExpressions));
  const [history, setHistory] = useState<SatCalcItem[][]>([]);
  const [future, setFuture] = useState<SatCalcItem[][]>([]);
  const [activeId, setActiveId] = useState<string>("e_1");

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [wrenchOpen, setWrenchOpen] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [funcsOpen, setFuncsOpen] = useState(false);
  const [funcTab, setFuncTab] = useState<string>("Thống kê (Stats)");
  const [playingSliderId, setPlayingSliderId] = useState<string | null>(null);

  const [degMode, setDegMode] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showMinorGrid, setShowMinorGrid] = useState(true);
  const [showAxisNums, setShowAxisNums] = useState(true);
  const [view, setView] = useState({ cx: 0, cy: 0, scale: 10 });
  const [pinnedPts, setPinnedPts] = useState<SatSpecialPoint[]>([]);
  const [hoverMath, setHoverMath] = useState<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const dragRef = useRef<{ startX: number; startY: number; cx: number; cy: number; moved: boolean } | null>(null);

  const commitItems = (updater: (prev: SatCalcItem[]) => SatCalcItem[]) => {
    setItems((prev) => {
      const next = updater(prev);
      setHistory((h) => [...h.slice(-24), prev]);
      setFuture([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1]!;
    setFuture((f) => [items, ...f]);
    setHistory((h) => h.slice(0, -1));
    setItems(prev);
  };

  const handleRedo = () => {
    if (!future.length) return;
    const next = future[0]!;
    setHistory((h) => [...h, items]);
    setFuture((f) => f.slice(1));
    setItems(next);
  };

  useEffect(() => {
    if (seedExpressions && seedExpressions.length > 0) {
      const seeded = makeInitialItems(seedExpressions);
      setItems(seeded);
      setActiveId(seeded[0]?.id ?? "e_1");
      setPinnedPts([]);
    }
  }, [seedExpressions]);

  // Animation cho nút ▶ Play thanh trượt tham số
  useEffect(() => {
    if (!playingSliderId) return;
    let dir = 1;
    const timer = window.setInterval(() => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== playingSliderId) return it;
          const m = /^([a-df-wzA-DF-WZ])\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(it.raw.trim());
          if (!m) return it;
          const lo = it.sliderMin ?? -10;
          const hi = it.sliderMax ?? 10;
          const st = it.sliderStep ?? 0.2;
          let v = Number(m[2]) + dir * st;
          if (v >= hi) {
            v = hi;
            dir = -1;
          } else if (v <= lo) {
            v = lo;
            dir = 1;
          }
          return { ...it, raw: `${m[1]} = ${Number(v.toFixed(3))}` };
        }),
      );
    }, 90);
    return () => window.clearInterval(timer);
  }, [playingSliderId]);

  const { evaluated, env } = useMemo(() => evaluateSatWorkspace(items, degMode), [items, degMode]);
  const missingSliders = useMemo(() => extractMissingSliderParams(items, env), [items, env]);

  const specialPoints = useMemo(() => {
    return detectSatSpecialPoints(evaluated, items, {
      xMin: view.cx - view.scale,
      xMax: view.cx + view.scale,
      yMin: view.cy - view.scale,
      yMax: view.cy + view.scale,
    });
  }, [evaluated, items, view]);

  // Vẽ Canvas độ phân giải cao chuẩn Bluebook
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(240, Math.floor(rect.width || 420));
    const H = Math.max(220, Math.floor(rect.height || 340));
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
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

    const rawStep = (view.scale * 2) / 9;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, rawStep))));
    const norm = rawStep / mag;
    const gridStep = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : 5) * mag;

    if (showGrid && showMinorGrid) {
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
    }

    const axisY = Math.min(H - 16, Math.max(14, toPxY(0)));
    const axisX = Math.min(W - 28, Math.max(8, toPxX(0)));

    if (showGrid) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#e2e8f0";
      for (let gx = Math.floor(xMin / gridStep) * gridStep; gx <= xMax; gx += gridStep) {
        const px = toPxX(gx);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, H);
        ctx.stroke();
      }
      for (let gy = Math.floor(yMin / gridStep) * gridStep; gy <= yMax; gy += gridStep) {
        const py = toPxY(gy);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(W, py);
        ctx.stroke();
      }
    }

    // Trục Ox & Oy
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.5;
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

    if (showAxisNums) {
      ctx.fillStyle = "#475569";
      ctx.font = "600 11px system-ui, -apple-system, sans-serif";
      for (let gx = Math.floor(xMin / gridStep) * gridStep; gx <= xMax; gx += gridStep) {
        if (Math.abs(gx) > gridStep * 0.1) {
          const lbl = fmtSatNumber(gx, 3);
          ctx.fillText(lbl, toPxX(gx) - ctx.measureText(lbl).width * 0.5, axisY + 13);
        }
      }
      for (let gy = Math.floor(yMin / gridStep) * gridStep; gy <= yMax; gy += gridStep) {
        if (Math.abs(gy) > gridStep * 0.1) {
          ctx.fillText(fmtSatNumber(gy, 3), axisX + 5, toPxY(gy) + 4);
        }
      }
    }

    // Vẽ từng biểu thức, miền bất phương trình, bảng điểm & đường cong ẩn
    evaluated.forEach((ev, idx) => {
      const it = items[idx];
      if (!it?.visible) return;

      // 1. Miền bất phương trình 2 biến Ax + By <= C
      if (ev.kind === "inequality_xy" && ev.fnXY) {
        const step = 4;
        ctx.save();
        ctx.fillStyle = `${it.color}26`;
        for (let py = 0; py < H; py += step) {
          const my = toMathY(py + step * 0.5);
          for (let px = 0; px < W; px += step) {
            const mx = toMathX(px + step * 0.5);
            const val = ev.fnXY(mx, my);
            if (Number.isFinite(val) && (ev.ineqOp === "<" || ev.ineqOp === ">" ? val < 0 : val <= 0)) {
              ctx.fillRect(px, py, step, step);
            }
          }
        }
        ctx.restore();
      }

      // 2. Đường cong tường minh y = f(x), f(x) = ..., y <= f(x), hồi quy y1 ~ ...
      if (
        (ev.kind === "explicit_y" || ev.kind === "func_def" || ev.kind === "inequality_y" || ev.kind === "regression") &&
        ev.fnX
      ) {
        if (ev.kind === "inequality_y" && ev.ineqOp) {
          ctx.save();
          ctx.fillStyle = `${it.color}26`;
          ctx.beginPath();
          let started = false;
          const fillTop = ev.ineqOp === ">=" || ev.ineqOp === ">";
          for (let px = 0; px <= W; px += 2) {
            const yVal = ev.fnX(toMathX(px));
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
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 2.4;
        if (ev.kind === "inequality_y" && (ev.ineqOp === "<" || ev.ineqOp === ">")) {
          ctx.setLineDash([7, 5]);
        }
        ctx.beginPath();
        let penDown = false;
        let prevPy = 0;
        for (let px = 0; px <= W; px += 1.25) {
          const yVal = ev.fnX(toMathX(px));
          if (!Number.isFinite(yVal)) {
            penDown = false;
            continue;
          }
          const py = toPxY(yVal);
          if (penDown && Math.abs(py - prevPy) > H * 1.35) {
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

        // Chấm các điểm trên bảng giá trị nếu người dùng bật Bảng của hàm này
        if (it.showTable) {
          for (const xv of [-2, -1, 0, 1, 2]) {
            const yv = ev.fnX(xv);
            if (!Number.isFinite(yv)) continue;
            ctx.beginPath();
            ctx.arc(toPxX(xv), toPxY(yv), 4.2, 0, Math.PI * 2);
            ctx.fillStyle = it.color;
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = "#ffffff";
            ctx.stroke();
          }
        }
      }

      // 3. Phương trình ẩn F(x, y) = 0 & biên bất phương trình 2 biến (Marching-Squares)
      if ((ev.kind === "implicit_xy" || ev.kind === "inequality_xy") && ev.fnXY) {
        const cell = 4;
        const cols = Math.ceil(W / cell);
        const rows = Math.ceil(H / cell);
        const grid = new Float64Array((cols + 1) * (rows + 1));
        for (let r = 0; r <= rows; r++) {
          const my = toMathY(r * cell);
          for (let c = 0; c <= cols; c++) {
            grid[r * (cols + 1) + c] = ev.fnXY(toMathX(c * cell), my);
          }
        }
        ctx.save();
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 2.4;
        if (ev.kind === "inequality_xy" && (ev.ineqOp === "<" || ev.ineqOp === ">")) {
          ctx.setLineDash([7, 5]);
        }
        ctx.beginPath();
        const interp = (v1: number, v2: number) => {
          const d = v1 - v2;
          return Math.abs(d) < 1e-12 ? 0.5 : Math.max(0, Math.min(1, v1 / d));
        };
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const vTL = grid[r * (cols + 1) + c]!;
            const vTR = grid[r * (cols + 1) + c + 1]!;
            const vBR = grid[(r + 1) * (cols + 1) + c + 1]!;
            const vBL = grid[(r + 1) * (cols + 1) + c]!;
            if (!Number.isFinite(vTL) || !Number.isFinite(vTR) || !Number.isFinite(vBR) || !Number.isFinite(vBL)) continue;
            const mask = (vTL >= 0 ? 8 : 0) | (vTR >= 0 ? 4 : 0) | (vBR >= 0 ? 2 : 0) | (vBL >= 0 ? 1 : 0);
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

      // 4. Điểm tán xạ từ Bảng dữ liệu (x1, y1)
      if (ev.kind === "table_data" && ev.tablePoints) {
        for (const tp of ev.tablePoints) {
          ctx.beginPath();
          ctx.arc(toPxX(tp.x), toPxY(tp.y), 4.8, 0, Math.PI * 2);
          ctx.fillStyle = it.color;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();
        }
      }

      // 5. Điểm đơn (x0, y0)
      if (ev.kind === "point" && ev.pointValue) {
        const px = toPxX(ev.pointValue.x);
        const py = toPxY(ev.pointValue.y);
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = it.color;
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
        if (it.showPointLabel !== false) {
          ctx.font = "700 11.5px system-ui, -apple-system, sans-serif";
          ctx.fillStyle = it.color;
          ctx.fillText(ev.pointValue.label, px + 8, py - 7);
        }
      }
    });

    // Chấm xám Bluebook cho toàn bộ điểm đặc biệt (Giao điểm, Nghiệm, Giao Oy, Đỉnh)
    for (const sp of specialPoints) {
      if (sp.kind === "plotted-point") continue;
      const px = toPxX(sp.x);
      const py = toPxY(sp.y);
      if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
      const isPinned = pinnedPts.some((p) => Math.hypot(p.x - sp.x, p.y - sp.y) < 1e-4);
      ctx.beginPath();
      ctx.arc(px, py, isPinned ? 5.6 : 4.3, 0, Math.PI * 2);
      ctx.fillStyle = isPinned ? "#0f172a" : "#94a3b8";
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    // Vẽ nhãn tọa độ nổi chuẩn Bluebook cho tất cả các điểm đang được ghim
    pinnedPts.forEach((pt, i) => {
      const px = toPxX(pt.x);
      const py = toPxY(pt.y);
      if (px < -20 || px > W + 20 || py < -20 || py > H + 20) return;
      ctx.font = "700 11.5px system-ui, -apple-system, sans-serif";
      const text = pt.coordText;
      const tw = ctx.measureText(text).width + 16;
      const bx = Math.min(W - tw - 6, Math.max(6, px + 9));
      const by = Math.min(H - 8, Math.max(26, py - 9 - (i % 2) * 4));
      ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by - 19, tw, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.fillText(text, bx + 8, by - 4);
    });

    ctx.restore();
  }, [evaluated, items, view, showGrid, showMinorGrid, showAxisNums, specialPoints, pinnedPts]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const W = rect.width || 420;
    const H = rect.height || 340;
    const halfW = view.scale;
    const halfH = view.scale * (H / W);
    const xMin = view.cx - halfW;
    const xMax = view.cx + halfW;
    const yMin = view.cy - halfH;
    const yMax = view.cy + halfH;

    const hit = specialPoints.find((sp) => {
      const sx = ((sp.x - xMin) / (xMax - xMin)) * W;
      const sy = H - ((sp.y - yMin) / (yMax - yMin)) * H;
      return Math.hypot(sx - px, sy - py) <= 13;
    });
    if (hit) {
      setPinnedPts((prev) => {
        const exists = prev.some((p) => Math.hypot(p.x - hit.x, p.y - hit.y) < 1e-4);
        return exists ? prev.filter((p) => Math.hypot(p.x - hit.x, p.y - hit.y) >= 1e-4) : [...prev, hit];
      });
      return;
    }
    dragRef.current = { startX: e.clientX, startY: e.clientY, cx: view.cx, cy: view.cy, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const W = rect.width || 420;
    const H = rect.height || 340;
    const aspect = H / W;
    const mx = view.cx - view.scale + ((e.clientX - rect.left) / W) * (view.scale * 2);
    const my = view.cy + view.scale * aspect - ((e.clientY - rect.top) / H) * (view.scale * 2 * aspect);
    setHoverMath({ x: mx, y: my });

    if (!dragRef.current) return;
    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    if (Math.hypot(dxPx, dyPx) > 4) dragRef.current.moved = true;
    const unitsPerPx = (view.scale * 2) / W;
    setView((prev) => ({
      ...prev,
      cx: dragRef.current!.cx - dxPx * unitsPerPx,
      cy: dragRef.current!.cy + dyPx * unitsPerPx,
    }));
  };

  const handleCanvasPointerUp = () => {
    if (dragRef.current && !dragRef.current.moved) {
      setPinnedPts([]);
    }
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.18 : 0.85;
    setView((prev) => ({ ...prev, scale: Math.max(0.2, Math.min(1000, prev.scale * factor)) }));
  };

  const addExpressionItem = (prefill = "") => {
    const newId = `e_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    commitItems((prev) => [
      ...prev,
      {
        id: newId,
        itemKind: "expression",
        raw: prefill,
        color: BLUEBOOK_COLORS[prev.length % BLUEBOOK_COLORS.length]!,
        visible: true,
        sliderMin: -10,
        sliderMax: 10,
        sliderStep: 0.1,
      },
    ]);
    setActiveId(newId);
    setAddMenuOpen(false);
  };

  const addTableItem = () => {
    const usedSubs = items.filter((i) => i.itemKind === "table").map((i) => i.tableSubscript ?? 1);
    let nextSub = 1;
    while (usedSubs.includes(nextSub)) nextSub++;
    const newId = `tbl_${Date.now()}`;
    commitItems((prev) => [
      ...prev,
      {
        id: newId,
        itemKind: "table",
        raw: "",
        color: BLUEBOOK_COLORS[prev.length % BLUEBOOK_COLORS.length]!,
        visible: true,
        tableSubscript: nextSub,
        tableRows: [
          { x: "1", y: "3.2" },
          { x: "2", y: "5.1" },
          { x: "3", y: "6.9" },
          { x: "4", y: "9.0" },
        ],
      },
    ]);
    setActiveId(newId);
    setAddMenuOpen(false);
  };

  const addNoteItem = () => {
    const newId = `note_${Date.now()}`;
    commitItems((prev) => [
      ...prev,
      { id: newId, itemKind: "note", raw: "", color: "#64748b", visible: true },
    ]);
    setActiveId(newId);
    setAddMenuOpen(false);
  };

  const insertTokenAtActive = (token: string) => {
    const target = items.find((i) => i.id === activeId && i.itemKind === "expression") ?? items.find((i) => i.itemKind === "expression");
    if (!target) {
      addExpressionItem(token);
      return;
    }
    const input = inputRefs.current[target.id];
    const start = input?.selectionStart ?? target.raw.length;
    const end = input?.selectionEnd ?? target.raw.length;
    const nextRaw =
      token === "BACKSPACE"
        ? start !== end
          ? target.raw.slice(0, start) + target.raw.slice(end)
          : target.raw.slice(0, Math.max(0, start - 1)) + target.raw.slice(start)
        : target.raw.slice(0, start) + token + target.raw.slice(end);
    commitItems((prev) => prev.map((x) => (x.id === target.id ? { ...x, raw: nextRaw } : x)));
    window.setTimeout(() => {
      const el = inputRefs.current[target.id];
      if (el) {
        el.focus();
        const pos = token === "BACKSPACE" ? Math.max(0, start - (start === end ? 1 : 0)) : start + token.length;
        el.setSelectionRange(pos, pos);
      }
    }, 0);
  };

  return (
    <div
      aria-label="SAT Built-in Graphing Calculator (Bluebook Edition · Zero API Cost)"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 490,
        background: "#ffffff",
        color: "#0f172a",
        border: "1px solid #cbd5e1",
        borderRadius: 8,
        overflow: "hidden",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* Khung làm việc chính: Cột Biểu Thức bên Trái + Hệ Trục Tọa Độ bên Phải (Chuẩn Bluebook 1:1) */}
      <div style={{ display: "flex", flex: 1, minHeight: 330, position: "relative", overflow: "hidden" }}>
        {sidebarOpen ? (
          <div
            style={{
              width: "41%",
              minWidth: 250,
              maxWidth: 370,
              borderRight: "1px solid #cbd5e1",
              display: "flex",
              flexDirection: "column",
              background: "#ffffff",
              zIndex: 4,
            }}
          >
            {/* Thanh công cụ Cột trái chuẩn Bluebook: [+] [↶] [↷] [Xóa] [«] */}
            <div
              style={{
                height: 38,
                background: "#f1f5f9",
                borderBottom: "1px solid #cbd5e1",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 8px",
                position: "relative",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  title="Thêm Biểu thức, Bảng số liệu (x₁, y₁) hoặc Ghi chú"
                  onClick={() => setAddMenuOpen((v) => !v)}
                  style={{
                    height: 28,
                    padding: "0 10px",
                    borderRadius: 5,
                    border: "1px solid #94a3b8",
                    background: "#ffffff",
                    fontWeight: 800,
                    fontSize: 15,
                    color: "#0f172a",
                    cursor: "pointer",
                  }}
                >
                  +
                </button>
                <button
                  type="button"
                  title="Hoàn tác (Undo)"
                  disabled={!history.length}
                  onClick={handleUndo}
                  style={{
                    height: 28,
                    padding: "0 7px",
                    borderRadius: 5,
                    border: "1px solid transparent",
                    background: "transparent",
                    opacity: history.length ? 1 : 0.38,
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: history.length ? "pointer" : "default",
                  }}
                >
                  ↶
                </button>
                <button
                  type="button"
                  title="Làm lại (Redo)"
                  disabled={!future.length}
                  onClick={handleRedo}
                  style={{
                    height: 28,
                    padding: "0 7px",
                    borderRadius: 5,
                    border: "1px solid transparent",
                    background: "transparent",
                    opacity: future.length ? 1 : 0.38,
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: future.length ? "pointer" : "default",
                  }}
                >
                  ↷
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  title="Xóa sạch làm bài mới"
                  onClick={() => {
                    commitItems(() => makeInitialItems([""]));
                    setPinnedPts([]);
                  }}
                  style={{
                    height: 26,
                    padding: "0 7px",
                    borderRadius: 5,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#475569",
                    cursor: "pointer",
                  }}
                >
                  Làm mới
                </button>
                <button
                  type="button"
                  title="Thu gọn danh sách biểu thức"
                  onClick={() => setSidebarOpen(false)}
                  style={{
                    height: 26,
                    padding: "0 7px",
                    borderRadius: 5,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    fontWeight: 800,
                    fontSize: 13,
                    color: "#334155",
                    cursor: "pointer",
                  }}
                >
                  «
                </button>
              </div>

              {/* Menu thả xuống của nút [+] */}
              {addMenuOpen ? (
                <div
                  style={{
                    position: "absolute",
                    top: 38,
                    left: 6,
                    background: "#ffffff",
                    border: "1px solid #94a3b8",
                    borderRadius: 7,
                    boxShadow: "0 10px 24px rgba(15,23,42,0.16)",
                    zIndex: 30,
                    minWidth: 195,
                    overflow: "hidden",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => addExpressionItem("")}
                    style={{ width: "100%", textAlign: "left", padding: "8px 12px", border: "none", borderBottom: "1px solid #f1f5f9", background: "#fff", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
                  >
                    f(x) &nbsp;Biểu thức / Phương trình
                  </button>
                  <button
                    type="button"
                    onClick={addTableItem}
                    style={{ width: "100%", textAlign: "left", padding: "8px 12px", border: "none", borderBottom: "1px solid #f1f5f9", background: "#fff", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
                  >
                    ⊞ &nbsp;Bảng số liệu (x₁, y₁)
                  </button>
                  <button
                    type="button"
                    onClick={addNoteItem}
                    style={{ width: "100%", textAlign: "left", padding: "8px 12px", border: "none", background: "#fff", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
                  >
                    ❝ &nbsp;Ghi chú nháp
                  </button>
                </div>
              ) : null}
            </div>

            {/* Danh sách các dòng đánh số 1, 2, 3... có rãnh xám bên trái chuẩn Bluebook */}
            <div style={{ flex: 1, overflowY: "auto" }}>
              {items.map((it, idx) => {
                const ev = evaluated[idx];
                const isSelectedRow = activeId === it.id;
                return (
                  <div
                    key={it.id}
                    onClick={() => setActiveId(it.id)}
                    style={{
                      display: "flex",
                      borderBottom: "1px solid #cbd5e1",
                      background: isSelectedRow ? "#f8fafc" : "#ffffff",
                      borderLeft: isSelectedRow ? "3px solid #2563eb" : "3px solid transparent",
                    }}
                  >
                    {/* Rãnh đánh số 1, 2, 3... & Nút tròn màu đồ thị */}
                    <div
                      style={{
                        width: 36,
                        background: "#f1f5f9",
                        borderRight: "1px solid #e2e8f0",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        paddingTop: 6,
                        paddingBottom: 6,
                        gap: 5,
                        flexShrink: 0,
                        userSelect: "none",
                      }}
                    >
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b" }}>{idx + 1}</span>
                      {it.itemKind !== "note" && ev?.kind !== "numeric" && ev?.kind !== "slider" && ev?.kind !== "empty" ? (
                        <button
                          type="button"
                          title="Ẩn / hiện trên đồ thị"
                          onClick={(e) => {
                            e.stopPropagation();
                            commitItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, visible: !x.visible } : x)));
                          }}
                          style={{
                            width: 17,
                            height: 17,
                            borderRadius: 999,
                            border: `2px ${ev?.kind && ev.ineqOp && (ev.ineqOp === "<" || ev.ineqOp === ">") ? "dashed" : "solid"} ${it.color}`,
                            background: it.visible ? it.color : "#ffffff",
                            cursor: "pointer",
                            padding: 0,
                          }}
                        />
                      ) : null}
                    </div>

                    {/* Ruột dòng biểu thức / Bảng x1,y1 / Ghi chú */}
                    <div style={{ flex: 1, padding: "7px 8px", minWidth: 0, display: "grid", gap: 6 }}>
                      {it.itemKind === "table" ? (
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 800, color: "#334155" }}>
                              Bảng dữ liệu (x<sub>{it.tableSubscript ?? 1}</sub>, y<sub>{it.tableSubscript ?? 1}</sub>)
                            </span>
                            <button
                              type="button"
                              onClick={() => commitItems((prev) => prev.filter((x) => x.id !== it.id))}
                              style={{ border: "none", background: "transparent", color: "#94a3b8", fontWeight: 800, cursor: "pointer" }}
                            >
                              ✕
                            </button>
                          </div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: "#f1f5f9" }}>
                                <th style={{ border: "1px solid #cbd5e1", padding: "3px 6px", width: "50%" }}>
                                  x<sub>{it.tableSubscript ?? 1}</sub>
                                </th>
                                <th style={{ border: "1px solid #cbd5e1", padding: "3px 6px", width: "50%", color: it.color }}>
                                  y<sub>{it.tableSubscript ?? 1}</sub>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(it.tableRows ?? []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  <td style={{ border: "1px solid #cbd5e1", padding: 0 }}>
                                    <input
                                      value={row.x}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        commitItems((prev) =>
                                          prev.map((x) => {
                                            if (x.id !== it.id) return x;
                                            const nr = [...(x.tableRows ?? [])];
                                            nr[rIdx] = { ...nr[rIdx]!, x: val };
                                            return { ...x, tableRows: nr };
                                          }),
                                        );
                                      }}
                                      style={{ width: "100%", border: "none", padding: "4px 6px", fontSize: 12, fontFamily: "ui-monospace, monospace", outline: "none" }}
                                    />
                                  </td>
                                  <td style={{ border: "1px solid #cbd5e1", padding: 0 }}>
                                    <input
                                      value={row.y}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        commitItems((prev) =>
                                          prev.map((x) => {
                                            if (x.id !== it.id) return x;
                                            const nr = [...(x.tableRows ?? [])];
                                            nr[rIdx] = { ...nr[rIdx]!, y: val };
                                            return { ...x, tableRows: nr };
                                          }),
                                        );
                                      }}
                                      style={{ width: "100%", border: "none", padding: "4px 6px", fontSize: 12, fontFamily: "ui-monospace, monospace", outline: "none" }}
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 5 }}>
                            <button
                              type="button"
                              onClick={() =>
                                commitItems((prev) =>
                                  prev.map((x) =>
                                    x.id === it.id ? { ...x, tableRows: [...(x.tableRows ?? []), { x: "", y: "" }] } : x,
                                  ),
                                )
                              }
                              style={{ padding: "2px 7px", fontSize: 11, borderRadius: 4, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 700, cursor: "pointer" }}
                            >
                              + Dòng
                            </button>
                            <button
                              type="button"
                              onClick={() => addExpressionItem(`y${it.tableSubscript ?? 1} ~ m*x${it.tableSubscript ?? 1} + b`)}
                              style={{ padding: "2px 7px", fontSize: 11, borderRadius: 4, border: "1px solid #93c5fd", background: "#eff6ff", color: "#1d4ed8", fontWeight: 700, cursor: "pointer" }}
                            >
                              ~ Hồi quy bậc 1
                            </button>
                            <button
                              type="button"
                              onClick={() => addExpressionItem(`y${it.tableSubscript ?? 1} ~ a*x${it.tableSubscript ?? 1}^2 + b*x${it.tableSubscript ?? 1} + c`)}
                              style={{ padding: "2px 7px", fontSize: 11, borderRadius: 4, border: "1px solid #c4b5fd", background: "#f5f3ff", color: "#6d28d9", fontWeight: 700, cursor: "pointer" }}
                            >
                              ~ Hồi quy bậc 2
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <input
                              ref={(el) => {
                                inputRefs.current[it.id] = el;
                              }}
                              value={it.raw}
                              onFocus={() => setActiveId(it.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addExpressionItem("");
                                }
                              }}
                              onChange={(e) => {
                                const val = e.target.value;
                                commitItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, raw: val } : x)));
                              }}
                              placeholder={
                                it.itemKind === "note"
                                  ? "Nhập ghi chú..."
                                  : idx === 0
                                    ? "Nhập hàm, PT ẩn, BPT hoặc phép tính..."
                                    : ""
                              }
                              style={{
                                flex: 1,
                                border: "none",
                                outline: "none",
                                background: "transparent",
                                fontSize: 13.5,
                                fontWeight: 600,
                                fontFamily: it.itemKind === "note" ? "inherit" : "ui-monospace, SFMono-Regular, Menlo, monospace",
                                color: "#0f172a",
                                minWidth: 0,
                              }}
                            />
                            {(ev?.kind === "explicit_y" || ev?.kind === "func_def") ? (
                              <button
                                type="button"
                                title="Mở bảng giá trị x, f(x)"
                                onClick={() =>
                                  commitItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, showTable: !x.showTable } : x)))
                                }
                                style={{
                                  padding: "1px 5px",
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  borderRadius: 4,
                                  border: "1px solid #cbd5e1",
                                  background: it.showTable ? "#dbeafe" : "#ffffff",
                                  cursor: "pointer",
                                }}
                              >
                                ⊞
                              </button>
                            ) : null}
                            {items.length > 1 ? (
                              <button
                                type="button"
                                aria-label="Xóa dòng"
                                onClick={() => commitItems((prev) => prev.filter((x) => x.id !== it.id))}
                                style={{ border: "none", background: "transparent", color: "#94a3b8", fontWeight: 800, fontSize: 13, cursor: "pointer", padding: "0 3px" }}
                              >
                                ✕
                              </button>
                            ) : null}
                          </div>

                          {/* Hộp kết quả tính toán khoa học + Nút chuyển đổi Phân số [a/b] trứ danh của kỳ thi SAT! */}
                          {ev?.kind === "numeric" && typeof ev.numericValue === "number" ? (
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                              {ev.fractionText && ev.fractionText.includes("/") ? (
                                <button
                                  type="button"
                                  title="Chuyển đổi Số thập phân ↔ Phân số tối giản (Dùng điền đáp án SAT)"
                                  onClick={() =>
                                    commitItems((prev) =>
                                      prev.map((x) => (x.id === it.id ? { ...x, showFraction: !x.showFraction } : x)),
                                    )
                                  }
                                  style={{
                                    padding: "2px 7px",
                                    borderRadius: 5,
                                    border: "1px solid #94a3b8",
                                    background: it.showFraction ? "#1e293b" : "#f1f5f9",
                                    color: it.showFraction ? "#ffffff" : "#1e293b",
                                    fontSize: 11,
                                    fontWeight: 800,
                                    cursor: "pointer",
                                  }}
                                >
                                  a/b
                                </button>
                              ) : (
                                <span />
                              )}
                              <div
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: 5,
                                  background: "#f1f5f9",
                                  border: "1px solid #e2e8f0",
                                  fontFamily: "ui-monospace, monospace",
                                  fontWeight: 800,
                                  fontSize: 13,
                                  color: "#0f172a",
                                }}
                              >
                                = {it.showFraction && ev.fractionText ? ev.fractionText : fmtSatNumber(ev.numericValue, 6)}
                              </div>
                            </div>
                          ) : null}

                          {/* Hộp kết quả Hồi quy Thống kê SAT (R², r, hệ số m, b / a, b, c) */}
                          {ev?.kind === "regression" && ev.regression ? (
                            <div
                              style={{
                                padding: "6px 8px",
                                borderRadius: 6,
                                background: "#f8fafc",
                                border: "1px solid #cbd5e1",
                                fontSize: 11.5,
                                fontFamily: "ui-monospace, monospace",
                                display: "grid",
                                gap: 2,
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", color: "#475569", fontWeight: 700 }}>
                                <span>THỐNG KÊ HỒI QUY</span>
                                <span>
                                  R² = {fmtSatNumber(ev.regression.rSquared, 4)}
                                  {typeof ev.regression.r === "number" ? ` · r = ${fmtSatNumber(ev.regression.r, 4)}` : ""}
                                </span>
                              </div>
                              <div style={{ color: "#0f172a", fontWeight: 800 }}>
                                {Object.entries(ev.regression.params)
                                  .map(([k, v]) => `${k} = ${fmtSatNumber(v, 5)}`)
                                  .join("   |   ")}
                              </div>
                            </div>
                          ) : null}

                          {/* Hộp Điểm tọa độ kèm hộp kiểm Hiện nhãn */}
                          {ev?.kind === "point" && ev.pointValue ? (
                            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#475569", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={it.showPointLabel !== false}
                                onChange={(e) =>
                                  commitItems((prev) =>
                                    prev.map((x) => (x.id === it.id ? { ...x, showPointLabel: e.target.checked } : x)),
                                  )
                                }
                              />
                              Hiện nhãn tọa độ {ev.pointValue.label}
                            </label>
                          ) : null}

                          {/* Thanh trượt tham số có nút ▶ Chạy tự động & Cận Min/Max tùy chỉnh */}
                          {ev?.kind === "slider" && ev.sliderVar ? (
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <button
                                type="button"
                                title="Chạy / Dừng biến thiên tham số"
                                onClick={() => setPlayingSliderId((p) => (p === it.id ? null : it.id))}
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: 999,
                                  border: "1px solid #cbd5e1",
                                  background: playingSliderId === it.id ? "#dbeafe" : "#ffffff",
                                  fontSize: 10,
                                  cursor: "pointer",
                                  padding: 0,
                                }}
                              >
                                {playingSliderId === it.id ? "❚❚" : "▶"}
                              </button>
                              <input
                                value={it.sliderMin ?? -10}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v)) {
                                    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, sliderMin: v } : x)));
                                  }
                                }}
                                style={{ width: 32, fontSize: 10.5, textAlign: "center", border: "1px solid #e2e8f0", borderRadius: 4 }}
                              />
                              <input
                                type="range"
                                min={it.sliderMin ?? -10}
                                max={it.sliderMax ?? 10}
                                step={it.sliderStep ?? 0.1}
                                value={ev.sliderVal ?? 1}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x) => (x.id === it.id ? { ...x, raw: `${ev.sliderVar} = ${e.target.value}` } : x)),
                                  )
                                }
                                style={{ flex: 1 }}
                              />
                              <input
                                value={it.sliderMax ?? 10}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v)) {
                                    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, sliderMax: v } : x)));
                                  }
                                }}
                                style={{ width: 32, fontSize: 10.5, textAlign: "center", border: "1px solid #e2e8f0", borderRadius: 4 }}
                              />
                            </div>
                          ) : null}

                          {/* Bảng giá trị nhanh của hàm f(x) */}
                          {it.showTable && ev?.fnX ? (
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 3, background: "#f8fafc", padding: 4, borderRadius: 5, fontSize: 11, textAlign: "center" }}>
                              {[-2, -1, 0, 1, 2].map((xv) => {
                                const yv = ev.fnX!(xv);
                                return (
                                  <div key={xv} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 4, padding: "2px 0" }}>
                                    <div style={{ color: "#64748b", fontWeight: 700 }}>x={xv}</div>
                                    <div style={{ color: it.color, fontWeight: 800 }}>{Number.isFinite(yv) ? fmtSatNumber(yv, 3) : "—"}</div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}

                          {ev?.kind === "invalid" && it.raw.trim().length > 2 ? (
                            <div style={{ fontSize: 11, color: "#dc2626", fontWeight: 600 }}>⚠ {ev.errorMsg}</div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Dải nhắc tự tạo thanh trượt tham số chuẩn Bluebook ("thêm thanh trượt: a  b  Tất cả") */}
              {missingSliders.length > 0 ? (
                <div
                  style={{
                    padding: "7px 10px",
                    background: "#f8fafc",
                    borderBottom: "1px solid #cbd5e1",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11.5,
                  }}
                >
                  <span style={{ color: "#475569", fontWeight: 700 }}>Thêm thanh trượt:</span>
                  {missingSliders.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => addExpressionItem(`${v} = 1`)}
                      style={{ padding: "2px 8px", borderRadius: 4, border: "1px solid #93c5fd", background: "#eff6ff", color: "#1d4ed8", fontWeight: 800, fontSize: 11.5, cursor: "pointer" }}
                    >
                      {v}
                    </button>
                  ))}
                  {missingSliders.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        commitItems((prev) => [
                          ...prev,
                          ...missingSliders.map((v, i) => ({
                            id: `sl_${Date.now()}_${i}`,
                            itemKind: "expression" as const,
                            raw: `${v} = 1`,
                            color: BLUEBOOK_COLORS[(prev.length + i) % BLUEBOOK_COLORS.length]!,
                            visible: true,
                            sliderMin: -10,
                            sliderMax: 10,
                            sliderStep: 0.1,
                          })),
                        ]);
                      }}
                      style={{ padding: "2px 8px", borderRadius: 4, border: "1px solid #2563eb", background: "#2563eb", color: "#ffffff", fontWeight: 800, fontSize: 11.5, cursor: "pointer" }}
                    >
                      Tất cả
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Dòng trống dưới cùng bấm vào tự thêm dòng biểu thức mới giống hệt bản thật */}
              <div
                onClick={() => addExpressionItem("")}
                style={{
                  height: 40,
                  display: "flex",
                  alignItems: "center",
                  borderBottom: "1px solid #f1f5f9",
                  cursor: "text",
                  color: "#94a3b8",
                  fontSize: 12,
                }}
              >
                <div style={{ width: 36, height: "100%", background: "#f8fafc", borderRight: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10.5, fontWeight: 700 }}>
                  {items.length + 1}
                </div>
                <span style={{ paddingLeft: 10 }}>Bấm để thêm dòng mới...</span>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            title="Mở lại danh sách biểu thức"
            onClick={() => setSidebarOpen(true)}
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              zIndex: 12,
              padding: "6px 10px",
              borderRadius: 6,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              boxShadow: "0 2px 8px rgba(15,23,42,0.12)",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            » Biểu thức
          </button>
        )}

        {/* Vùng Đồ thị Tọa độ bên Phải + Cụm nút nổi Cờ-lê Cài đặt (RAD/DEG) & Phóng to/Thu nhỏ */}
        <div style={{ flex: 1, position: "relative", minWidth: 220, background: "#ffffff" }}>
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onWheel={handleWheel}
            style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "crosshair" }}
          />

          {/* Cụm điều khiển nổi Góc phải trên cùng chuẩn Bluebook: [🔧 Cài đặt] + [+ / − / ⌂] */}
          <div style={{ position: "absolute", top: 10, right: 10, display: "flex", flexDirection: "column", gap: 6, zIndex: 10 }}>
            <button
              type="button"
              title="Cài đặt Hệ trục & Đơn vị góc Radians / Degrees"
              onClick={() => setWrenchOpen((v) => !v)}
              style={{
                width: 34,
                height: 34,
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                background: wrenchOpen ? "#e2e8f0" : "#ffffff",
                boxShadow: "0 2px 6px rgba(15,23,42,0.1)",
                fontWeight: 800,
                fontSize: 15,
                cursor: "pointer",
              }}
            >
              ⚙
            </button>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                boxShadow: "0 2px 6px rgba(15,23,42,0.1)",
                overflow: "hidden",
              }}
            >
              <button
                type="button"
                aria-label="Phóng to"
                onClick={() => setView((p) => ({ ...p, scale: Math.max(0.2, p.scale * 0.75) }))}
                style={{ width: 34, height: 32, border: "none", borderBottom: "1px solid #e2e8f0", background: "#fff", fontWeight: 800, fontSize: 17, cursor: "pointer" }}
              >
                +
              </button>
              <button
                type="button"
                aria-label="Thu nhỏ"
                onClick={() => setView((p) => ({ ...p, scale: Math.min(1000, p.scale * 1.33) }))}
                style={{ width: 34, height: 32, border: "none", borderBottom: "1px solid #e2e8f0", background: "#fff", fontWeight: 800, fontSize: 17, cursor: "pointer" }}
              >
                −
              </button>
              <button
                type="button"
                title="Khung nhìn chuẩn [-10, 10]"
                onClick={() => setView({ cx: 0, cy: 0, scale: 10 })}
                style={{ width: 34, height: 32, border: "none", background: "#fff", fontWeight: 800, fontSize: 14, cursor: "pointer" }}
              >
                ⌂
              </button>
            </div>
          </div>

          {/* Hộp Cài đặt Cờ-lê (Lưới, Cận trục X/Y, Công tắc Radians | Degrees) */}
          {wrenchOpen ? (
            <div
              style={{
                position: "absolute",
                top: 10,
                right: 52,
                width: 235,
                background: "#ffffff",
                border: "1px solid #94a3b8",
                borderRadius: 8,
                boxShadow: "0 12px 28px rgba(15,23,42,0.18)",
                padding: 10,
                zIndex: 25,
                fontSize: 12,
                display: "grid",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, color: "#0f172a" }}>
                <span>Cài đặt Đồ thị</span>
                <button type="button" onClick={() => setWrenchOpen(false)} style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 800 }}>
                  ✕
                </button>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> Hiển thị lưới tọa độ
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={showMinorGrid} onChange={(e) => setShowMinorGrid(e.target.checked)} /> Lưới chia nhỏ (Minor)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={showAxisNums} onChange={(e) => setShowAxisNums(e.target.checked)} /> Hiển thị số trên trục
              </label>
              <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>Đơn vị góc Lượng giác SAT:</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "1px solid #94a3b8", borderRadius: 6, overflow: "hidden" }}>
                  <button
                    type="button"
                    onClick={() => setDegMode(false)}
                    style={{
                      padding: "5px 0",
                      border: "none",
                      background: !degMode ? "#1e293b" : "#f8fafc",
                      color: !degMode ? "#ffffff" : "#334155",
                      fontWeight: 800,
                      fontSize: 11.5,
                      cursor: "pointer",
                    }}
                  >
                    Radians
                  </button>
                  <button
                    type="button"
                    onClick={() => setDegMode(true)}
                    style={{
                      padding: "5px 0",
                      border: "none",
                      background: degMode ? "#1e293b" : "#f8fafc",
                      color: degMode ? "#ffffff" : "#334155",
                      fontWeight: 800,
                      fontSize: 11.5,
                      cursor: "pointer",
                    }}
                  >
                    Degrees
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Dải chân đồ thị: Huy hiệu RAD/DEG + Tọa độ con trỏ & danh sách điểm đặc biệt 1 chạm */}
          <div
            style={{
              position: "absolute",
              left: 8,
              right: 8,
              bottom: 6,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 6,
              pointerEvents: "none",
            }}
          >
            <button
              type="button"
              onClick={() => setKeypadOpen((v) => !v)}
              style={{
                pointerEvents: "auto",
                padding: "4px 10px",
                borderRadius: 6,
                border: "1px solid #94a3b8",
                background: keypadOpen ? "#1e293b" : "#ffffff",
                color: keypadOpen ? "#ffffff" : "#0f172a",
                boxShadow: "0 2px 6px rgba(15,23,42,0.1)",
                fontWeight: 800,
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              ⌨ {keypadOpen ? "Ẩn bàn phím" : "Bàn phím Toán"}
            </button>

            <div
              style={{
                padding: "3px 8px",
                borderRadius: 6,
                background: "rgba(255,255,255,0.92)",
                border: "1px solid #cbd5e1",
                fontSize: 11,
                fontWeight: 700,
                color: "#334155",
              }}
            >
              {degMode ? "DEG" : "RAD"} ·{" "}
              {hoverMath
                ? `(${fmtSatNumber(hoverMath.x, 2)}, ${fmtSatNumber(hoverMath.y, 2)})`
                : `Tự dò ${specialPoints.length} điểm đặc biệt (chạm chấm xám để ghim tọa độ)`}
            </div>
          </div>
        </div>
      </div>

      {/* Bàn phím ảo Toán học chuẩn Bluebook SAT ở đáy + Ngăn hàm `functions` 4 nhóm */}
      {keypadOpen ? (
        <div
          style={{
            background: "#e2e8f0",
            borderTop: "1px solid #94a3b8",
            padding: "8px 10px",
            position: "relative",
          }}
        >
          {funcsOpen ? (
            <div
              style={{
                position: "absolute",
                bottom: "100%",
                right: 12,
                marginBottom: 6,
                width: 340,
                maxWidth: "calc(100% - 24px)",
                background: "#ffffff",
                border: "1px solid #94a3b8",
                borderRadius: 8,
                boxShadow: "0 12px 30px rgba(15,23,42,0.22)",
                zIndex: 40,
                overflow: "hidden",
              }}
            >
              <div style={{ display: "flex", borderBottom: "1px solid #cbd5e1", background: "#f1f5f9" }}>
                {Object.keys(KEYPAD_FUNCTIONS).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFuncTab(tab)}
                    style={{
                      flex: 1,
                      padding: "6px 4px",
                      border: "none",
                      borderBottom: funcTab === tab ? "2px solid #2563eb" : "2px solid transparent",
                      background: funcTab === tab ? "#ffffff" : "transparent",
                      fontSize: 10.5,
                      fontWeight: 800,
                      color: funcTab === tab ? "#1d4ed8" : "#475569",
                      cursor: "pointer",
                    }}
                  >
                    {tab.split(" (")[0]}
                  </button>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5, padding: 8 }}>
                {(KEYPAD_FUNCTIONS[funcTab] ?? []).map((fn) => (
                  <button
                    key={fn.label}
                    type="button"
                    title={fn.hint}
                    onClick={() => {
                      insertTokenAtActive(fn.insert);
                      setFuncsOpen(false);
                    }}
                    style={{
                      padding: "6px 4px",
                      borderRadius: 5,
                      border: "1px solid #cbd5e1",
                      background: "#f8fafc",
                      fontFamily: "ui-monospace, monospace",
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {fn.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
            {/* Khối phím Đại số bên trái */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
              {[
                { lbl: "x", ins: "x" },
                { lbl: "y", ins: "y" },
                { lbl: "a²", ins: "^2" },
                { lbl: "aᵇ", ins: "^" },
                { lbl: "(", ins: "(" },
                { lbl: ")", ins: ")" },
                { lbl: "<", ins: " < " },
                { lbl: ">", ins: " > " },
                { lbl: "|a|", ins: "abs(" },
                { lbl: ",", ins: ", " },
                { lbl: "≤", ins: " <= " },
                { lbl: "≥", ins: " >= " },
                { lbl: "√", ins: "sqrt(" },
                { lbl: "π", ins: "pi" },
                { lbl: "f(x)", ins: "f(x) = " },
                { lbl: "~", ins: " ~ " },
              ].map((k) => (
                <button
                  key={k.lbl}
                  type="button"
                  onClick={() => insertTokenAtActive(k.ins)}
                  style={{
                    height: 32,
                    borderRadius: 5,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  {k.lbl}
                </button>
              ))}
            </div>

            {/* Khối phím Số & Hàm functions bên phải */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4 }}>
              {[
                { lbl: "7", ins: "7", bg: "#ffffff" },
                { lbl: "8", ins: "8", bg: "#ffffff" },
                { lbl: "9", ins: "9", bg: "#ffffff" },
                { lbl: "÷", ins: "/", bg: "#f1f5f9" },
                { lbl: "funcs", ins: "__FUNCS__", bg: "#dbeafe" },
                { lbl: "4", ins: "4", bg: "#ffffff" },
                { lbl: "5", ins: "5", bg: "#ffffff" },
                { lbl: "6", ins: "6", bg: "#ffffff" },
                { lbl: "×", ins: "*", bg: "#f1f5f9" },
                { lbl: "DEG/RAD", ins: "__DEG__", bg: "#f1f5f9" },
                { lbl: "1", ins: "1", bg: "#ffffff" },
                { lbl: "2", ins: "2", bg: "#ffffff" },
                { lbl: "3", ins: "3", bg: "#ffffff" },
                { lbl: "−", ins: "-", bg: "#f1f5f9" },
                { lbl: "⌫", ins: "BACKSPACE", bg: "#fee2e2" },
                { lbl: "0", ins: "0", bg: "#ffffff" },
                { lbl: ".", ins: ".", bg: "#ffffff" },
                { lbl: "=", ins: " = ", bg: "#f1f5f9" },
                { lbl: "+", ins: "+", bg: "#f1f5f9" },
                { lbl: "⏎", ins: "__ENTER__", bg: "#2563eb", fg: "#ffffff" },
              ].map((k) => (
                <button
                  key={k.lbl}
                  type="button"
                  onClick={() => {
                    if (k.ins === "__FUNCS__") setFuncsOpen((v) => !v);
                    else if (k.ins === "__DEG__") setDegMode((v) => !v);
                    else if (k.ins === "__ENTER__") addExpressionItem("");
                    else insertTokenAtActive(k.ins);
                  }}
                  style={{
                    height: 32,
                    borderRadius: 5,
                    border: "1px solid #cbd5e1",
                    background: k.bg,
                    color: k.fg ?? "#0f172a",
                    fontWeight: 800,
                    fontSize: k.lbl.length > 3 ? 10.5 : 13,
                    cursor: "pointer",
                  }}
                >
                  {k.lbl}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default SatZeroCostGraphingCalc;
