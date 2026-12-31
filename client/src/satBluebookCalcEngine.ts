/**
 * satBluebookCalcEngine.ts
 * Động cơ Toán học & Đồ thị Tự Chủ 100% chuẩn kỳ thi Digital SAT Bluebook (0đ/tháng vĩnh viễn)
 * Đáp ứng đầy đủ 4 miền kiến thức College Board Digital SAT Math:
 *   1. Algebra: Hệ phương trình bậc nhất Ax + By = C, giao điểm 2 đường thẳng, bất phương trình 2 biến Ax + By <= C
 *   2. Advanced Math: Hàm bậc hai/đa thức/mũ/căn/phân thức, định nghĩa hàm f(x), g(x), h(x) và tính chéo f(3) - f(-1),
 *      thanh trượt tham số tự động (a, b, c, k, m...) tìm điều kiện vô nghiệm / nghiệm duy nhất
 *   3. Problem-Solving & Data Analysis: Bảng số liệu (x1, y1), Hồi quy Tuyến tính (y1 ~ m*x1 + b) & Bậc hai (y1 ~ a*x1^2 + b*x1 + c)
 *      kèm R^2, r, thống kê danh sách mean, median, stdev, stdevp, min, max, total, quantile, nCr, nPr, chuyển đổi Phân số [a/b]
 *   4. Geometry & Trigonometry: Phương trình đường tròn chuẩn & khai triển x^2 + y^2 + Dx + Ey + F = 0 (Marching-Squares),
 *      sin/cos/tan/csc/sec/cot/arcsin/arccos/arctan với công tắc RAD / DEG, distance((x1,y1),(x2,y2)), midpoint((x1,y1),(x2,y2))
 */

export const BLUEBOOK_COLORS = [
  "#c74440", // Bluebook Red
  "#2d70b3", // Bluebook Blue
  "#388c46", // Bluebook Green
  "#6042a6", // Bluebook Purple
  "#fa7e19", // Bluebook Orange
  "#000000", // Bluebook Black
];

export type SatCalcItemKind = "expression" | "table" | "note";

export interface SatTableRow {
  x: string;
  y: string;
}

export interface SatCalcItem {
  id: string;
  itemKind: SatCalcItemKind;
  raw: string;
  color: string;
  visible: boolean;
  showFraction?: boolean;
  showTable?: boolean;
  showPointLabel?: boolean;
  sliderMin?: number;
  sliderMax?: number;
  sliderStep?: number;
  tableSubscript?: number; // e.g. 1 -> x1, y1
  tableRows?: SatTableRow[];
}

export interface RegressionResult {
  model: "linear" | "quadratic" | "exponential";
  params: Record<string, number>;
  rSquared: number;
  r?: number;
  fnX: (x: number) => number;
  formulaText: string;
}

export interface EvaluatedSatItem {
  id: string;
  color: string;
  kind:
    | "empty"
    | "note"
    | "table_data"
    | "slider"
    | "list_def"
    | "func_def"
    | "numeric"
    | "point"
    | "explicit_y"
    | "implicit_xy"
    | "inequality_y"
    | "inequality_xy"
    | "regression"
    | "invalid";
  numericValue?: number;
  fractionText?: string | null;
  pointValue?: { x: number; y: number; label: string };
  listValues?: number[];
  sliderVar?: string;
  sliderVal?: number;
  funcName?: string;
  ineqOp?: "<=" | ">=" | "<" | ">";
  fnX?: (x: number) => number;
  fnXY?: (x: number, y: number) => number;
  tablePoints?: Array<{ x: number; y: number }>;
  regression?: RegressionResult;
  errorMsg?: string;
}

export interface SatSpecialPoint {
  x: number;
  y: number;
  kind: "intersection" | "x-intercept" | "y-intercept" | "extremum" | "plotted-point";
  label: string;
  coordText: string;
  color: string;
}

export interface EvalEnvironment {
  vars: Record<string, number>;
  lists: Record<string, number[]>;
  funcs: Record<string, (x: number) => number>;
  degMode: boolean;
}

const RESERVED_WORDS = new Set([
  "x",
  "y",
  "pi",
  "e",
  "sin",
  "cos",
  "tan",
  "csc",
  "sec",
  "cot",
  "asin",
  "acos",
  "atan",
  "arcsin",
  "arccos",
  "arctan",
  "sqrt",
  "cbrt",
  "nthroot",
  "abs",
  "ln",
  "log",
  "exp",
  "floor",
  "ceil",
  "round",
  "min",
  "max",
  "mean",
  "median",
  "stdev",
  "stdevp",
  "total",
  "sum",
  "quantile",
  "mad",
  "nCr",
  "nPr",
  "gcd",
  "lcm",
  "mod",
  "distance",
  "midpoint",
  "Math",
  "__env",
]);

/** Chuyển số thực sang phân số tối giản p/q bằng liên phân số (Continued Fractions) chuẩn máy tính SAT */
export function decimalToFractionText(val: number, maxDenom = 10000, tol = 1e-8): string | null {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val - Math.round(val)) < tol) {
    return `${Math.round(val)}`;
  }
  const sign = val < 0 ? "-" : "";
  let x = Math.abs(val);
  let h1 = 1,
    h2 = 0;
  let k1 = 0,
    k2 = 1;
  let b = x;
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(b);
    const h = a * h1 + h2;
    const k = a * k1 + k2;
    if (k > maxDenom) break;
    h2 = h1;
    h1 = h;
    k2 = k1;
    k1 = k;
    if (Math.abs(x - h1 / k1) <= tol * Math.max(1, x)) {
      if (k1 === 1) return `${sign}${h1}`;
      return `${sign}${h1}/${k1}`;
    }
    const rem = b - a;
    if (rem < 1e-12) break;
    b = 1 / rem;
  }
  return null;
}

export function fmtSatNumber(n: number, digits = 4): string {
  if (!Number.isFinite(n)) return "undefined";
  if (Math.abs(n) < 1e-9) return "0";
  const rounded = Number(n.toFixed(digits));
  return String(rounded);
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function flattenNumericArgs(args: any[]): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (Array.isArray(a)) {
      for (const v of a) {
        if (typeof v === "number" && Number.isFinite(v)) out.push(v);
      }
    } else if (typeof a === "number" && Number.isFinite(a)) {
      out.push(a);
    }
  }
  return out;
}

export const SAT_MATH_RUNTIME = {
  mean: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : NaN;
  },
  total: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    return arr.reduce((s, v) => s + v, 0);
  },
  median: (...args: any[]) => {
    const arr = flattenNumericArgs(args).sort((a, b) => a - b);
    if (!arr.length) return NaN;
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 === 1 ? arr[mid]! : 0.5 * (arr[mid - 1]! + arr[mid]!);
  },
  stdev: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    if (arr.length < 2) return NaN;
    const m = arr.reduce((s, v) => s + v, 0) / arr.length;
    const variance = arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - 1);
    return Math.sqrt(variance);
  },
  stdevp: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    if (arr.length < 1) return NaN;
    const m = arr.reduce((s, v) => s + v, 0) / arr.length;
    const variance = arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length;
    return Math.sqrt(variance);
  },
  mad: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    if (!arr.length) return NaN;
    const m = arr.reduce((s, v) => s + v, 0) / arr.length;
    return arr.reduce((s, v) => s + Math.abs(v - m), 0) / arr.length;
  },
  min: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    return arr.length ? Math.min(...arr) : NaN;
  },
  max: (...args: any[]) => {
    const arr = flattenNumericArgs(args);
    return arr.length ? Math.max(...arr) : NaN;
  },
  quantile: (listArg: any, pArg: any) => {
    const arr = flattenNumericArgs([listArg]).sort((a, b) => a - b);
    const p = Number(pArg);
    if (!arr.length || !Number.isFinite(p) || p < 0 || p > 1) return NaN;
    const idx = p * (arr.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return arr[lo]!;
    return arr[lo]! + (idx - lo) * (arr[hi]! - arr[lo]!);
  },
  nPr: (nArg: number, rArg: number) => {
    const n = Math.round(nArg);
    const r = Math.round(rArg);
    if (n < 0 || r < 0 || r > n || n > 170) return NaN;
    let res = 1;
    for (let i = 0; i < r; i++) res *= n - i;
    return res;
  },
  nCr: (nArg: number, rArg: number) => {
    const n = Math.round(nArg);
    let r = Math.round(rArg);
    if (n < 0 || r < 0 || r > n || n > 1000) return NaN;
    r = Math.min(r, n - r);
    let res = 1;
    for (let i = 1; i <= r; i++) {
      res = (res * (n - r + i)) / i;
    }
    return Math.round(res);
  },
  gcd: (a: number, b: number) => gcdInt(a, b),
  lcm: (a: number, b: number) => {
    const g = gcdInt(a, b);
    return g === 0 ? 0 : Math.abs(Math.round(a * b)) / g;
  },
  mod: (a: number, b: number) => ((a % b) + b) % b,
  nthroot: (x: number, n: number) => {
    if (n === 0) return NaN;
    if (x < 0 && Math.abs(n % 2) === 1) return -Math.pow(-x, 1 / n);
    return Math.pow(x, 1 / n);
  },
};

export function normalizeSatMathToJs(input: string, env?: EvalEnvironment): string {
  let s = String(input ?? "").trim();
  if (!s) return "";

  // Chuẩn hóa ký hiệu Unicode & LaTeX phổ biến trong đề thi Digital SAT
  s = s
    .replace(/\\left|\\right/g, "")
    .replace(/\\cdot|\\times|×|·/g, "*")
    .replace(/\\div|÷/g, "/")
    .replace(/−|–/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/₁/g, "1")
    .replace(/₂/g, "2")
    .replace(/\\pi\b|π/g, "(Math.PI)")
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, "sqrt($1)")
    .replace(/√\s*\(([^()]+)\)/g, "sqrt($1)")
    .replace(/√\s*([0-9.a-zA-Z]+)/g, "sqrt($1)")
    .replace(/\\(?:dfrac|frac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "(($1)/($2))");

  // Trị tuyệt đối |expr| (lặp 2 tầng cho lồng nhau đơn giản)
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/\|([^|]+)\|/g, "abs($1)");
  }

  // Bảo vệ tên hàm nhiều ký tự trước khi chèn dấu nhân ẩn
  const multiCharFns = [
    "arcsin",
    "arccos",
    "arctan",
    "asin",
    "acos",
    "atan",
    "sin",
    "cos",
    "tan",
    "csc",
    "sec",
    "cot",
    "sqrt",
    "cbrt",
    "nthroot",
    "abs",
    "ln",
    "log",
    "exp",
    "floor",
    "ceil",
    "round",
    "mean",
    "median",
    "stdevp",
    "stdev",
    "total",
    "sum",
    "quantile",
    "mad",
    "nCr",
    "nPr",
    "gcd",
    "lcm",
    "mod",
  ];

  const userFnNames = env ? Object.keys(env.funcs) : ["f", "g", "h", "p", "q"];

  // Nhân ẩn kiểu SAT: 2x, 2(x+1), (x+1)(x-2), 3sin(x), ax^2 + bx + c
  // Dùng token tạm cho hàm chuẩn để không biến sin(x) thành s*i*n*(x)
  const tokenMap: string[] = [];
  const fnRegex = new RegExp(`\\b(${multiCharFns.join("|")})\\b`, "g");
  s = s.replace(fnRegex, (m) => {
    const idx = tokenMap.length;
    tokenMap.push(m);
    return String.fromCharCode(0xE100 + idx);
  });

  // Token cho biến danh sách x1, y1, L1...
  const listTokenMap: string[] = [];
  s = s.replace(/\b([xyL][1-9])\b/g, (m) => {
    const idx = listTokenMap.length;
    listTokenMap.push(m);
    return String.fromCharCode(0xE200 + idx);
  });

  // Số đi liền biến, ngoặc hoặc token hàm/danh sách: 2x -> 2*x, 2(x) -> 2*(x), 2sin(x) -> 2*sin(x)
  s = s.replace(/(\d(?:\.\d+)?)\s*([a-zA-Z(\uE100-\uE2FF])/g, "$1*$2");
  // Ngoặc đóng đi liền chữ, số, ngoặc mở hoặc token hàm: (x+1)(x-2) -> (x+1)*(x-2)
  s = s.replace(/(\))\s*([a-zA-Z0-9(\uE100-\uE2FF])/g, "$1*$2");

  // Chữ đơn đi liền ngoặc mở hoặc token hàm: nếu KHÔNG phải hàm người dùng đã định nghĩa (f, g, h...) thì là nhân ẩn
  s = s.replace(/\b([a-zA-Z])\s*([(\uE100-\uE2FF])/g, (_full, ch, nextCh) => {
    if (nextCh === "(" && userFnNames.includes(ch) && ch !== "x" && ch !== "y") {
      return `${ch}${nextCh}`;
    }
    return `${ch}*${nextCh}`;
  });

  // Hai chữ cái đơn đứng liền nhau (VD: ax, bx, mx, xy, kx) -> tách nhân ẩn a*x, m*x, x*y
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/\b([a-zA-Z])([xy])\b/g, "$1*$2");
    s = s.replace(/\b([xy])([a-zA-Z])\b/g, "$1*$2");
  }

  // Khôi phục biến danh sách & hàm chuẩn
  s = s.replace(/[\uE200-\uE2FF]/g, (ch) => listTokenMap[ch.charCodeAt(0) - 0xE200] ?? "");
  s = s.replace(/[\uE100-\uE1FF]/g, (ch) => tokenMap[ch.charCodeAt(0) - 0xE100] ?? "");

  // Đổi lũy thừa ^ sang ** và xử lý chuẩn toán học -x^2 = -(x**2)
  s = s.replace(/\^/g, "**");
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(
      /(^|[+\-*/(,=\s])-([a-zA-Z0-9_.]+|\([^()]+\))\*\*([a-zA-Z0-9_.]+|\([^()]+\))/g,
      "$1-($2**$3)",
    );
  }

  return s;
}

export function compileSatEvaluator(
  jsExpr: string,
): ((x: number, y: number, env: EvalEnvironment) => any) | null {
  if (!jsExpr.trim()) return null;
  if (/(?:window|document|globalThis|Function|eval|fetch|constructor|prototype|__proto__|import)/i.test(jsExpr)) {
    return null;
  }
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(
      "x",
      "y",
      "__env",
      "__rt",
      `
      const deg = __env.degMode;
      const k2r = deg ? (Math.PI / 180) : 1;
      const sin = (v) => Math.sin(v * k2r);
      const cos = (v) => Math.cos(v * k2r);
      const tan = (v) => Math.tan(v * k2r);
      const csc = (v) => 1 / Math.sin(v * k2r);
      const sec = (v) => 1 / Math.cos(v * k2r);
      const cot = (v) => 1 / Math.tan(v * k2r);
      const asin = (v) => Math.asin(v) / k2r;
      const acos = (v) => Math.acos(v) / k2r;
      const atan = (v) => Math.atan(v) / k2r;
      const arcsin = asin, arccos = acos, arctan = atan;
      const sqrt = Math.sqrt;
      const cbrt = Math.cbrt;
      const nthroot = __rt.nthroot;
      const abs = Math.abs;
      const ln = Math.log;
      const log = (v) => Math.log10(v);
      const exp = Math.exp;
      const floor = Math.floor;
      const ceil = Math.ceil;
      const round = (v, d = 0) => {
        const f = Math.pow(10, d);
        return Math.round(v * f) / f;
      };
      const min = __rt.min;
      const max = __rt.max;
      const mean = __rt.mean;
      const median = __rt.median;
      const stdev = __rt.stdev;
      const stdevp = __rt.stdevp;
      const total = __rt.total;
      const sum = __rt.total;
      const quantile = __rt.quantile;
      const mad = __rt.mad;
      const nCr = __rt.nCr;
      const nPr = __rt.nPr;
      const gcd = __rt.gcd;
      const lcm = __rt.lcm;
      const mod = __rt.mod;
      const pi = Math.PI;
      const e = Math.E;
      const v = __env.vars || {};
      const ls = __env.lists || {};
      const fn = __env.funcs || {};
      const a = v.a ?? 1, b = v.b ?? 1, c = v.c ?? 0, d = v.d ?? 0;
      const h = v.h ?? 0, k = v.k ?? 1, m = v.m ?? 1, n = v.n ?? 1, p = v.p ?? 1, q = v.q ?? 0, r = v.r ?? 2, s = v.s ?? 1, t = v.t ?? 1;
      const x1 = ls.x1 ?? [], y1 = ls.y1 ?? [], x2 = ls.x2 ?? [], y2 = ls.y2 ?? [], L = ls.L ?? [], L1 = ls.L1 ?? [];
      const f = fn.f || ((z) => NaN);
      const g = fn.g || ((z) => NaN);
      const H = fn.h || ((z) => NaN);
      return (${jsExpr});
      `,
    ) as (x: number, y: number, env: EvalEnvironment, rt: typeof SAT_MATH_RUNTIME) => any;

    const testEnv: EvalEnvironment = { vars: {}, lists: {}, funcs: {}, degMode: false };
    void fn(1, 1, testEnv, SAT_MATH_RUNTIME);
    return (x, y, env) => fn(x, y, env, SAT_MATH_RUNTIME);
  } catch {
    return null;
  }
}

/** Tính Hồi quy Bình phương Tối thiểu (Linear / Quadratic / Exponential) cho kỳ thi Digital SAT */
export function fitSatRegression(
  xs: number[],
  ys: number[],
  model: "linear" | "quadratic" | "exponential",
): RegressionResult | null {
  const pts: Array<{ x: number; y: number }> = [];
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) {
      pts.push({ x: xs[i]!, y: ys[i]! });
    }
  }
  if (pts.length < 2) return null;
  const n = pts.length;
  const meanY = pts.reduce((acc, p) => acc + p.y, 0) / n;
  const ssTot = pts.reduce((acc, p) => acc + (p.y - meanY) ** 2, 0);

  if (model === "linear") {
    const meanX = pts.reduce((acc, p) => acc + p.x, 0) / n;
    let sxx = 0,
      sxy = 0,
      syy = 0;
    for (const p of pts) {
      sxx += (p.x - meanX) ** 2;
      sxy += (p.x - meanX) * (p.y - meanY);
      syy += (p.y - meanY) ** 2;
    }
    if (Math.abs(sxx) < 1e-12) return null;
    const m = sxy / sxx;
    const b = meanY - m * meanX;
    const fnX = (x: number) => m * x + b;
    const ssRes = pts.reduce((acc, p) => acc + (p.y - fnX(p.x)) ** 2, 0);
    const r2 = ssTot < 1e-12 ? 1 : Math.max(0, 1 - ssRes / ssTot);
    const r = sxx * syy > 0 ? sxy / Math.sqrt(sxx * syy) : 1;
    return {
      model: "linear",
      params: { m, b },
      rSquared: r2,
      r,
      fnX,
      formulaText: `y = ${fmtSatNumber(m)}x ${b >= 0 ? "+" : "−"} ${fmtSatNumber(Math.abs(b))}`,
    };
  }

  if (model === "quadratic") {
    if (n < 3) return null;
    // Giải hệ chuẩn 3x3 cho y = a*x^2 + b*x + c bằng khử Gauss
    let s0 = n,
      s1 = 0,
      s2 = 0,
      s3 = 0,
      s4 = 0;
    let sy = 0,
      sxy = 0,
      sx2y = 0;
    for (const p of pts) {
      const x = p.x,
        x2 = x * x;
      s1 += x;
      s2 += x2;
      s3 += x2 * x;
      s4 += x2 * x2;
      sy += p.y;
      sxy += x * p.y;
      sx2y += x2 * p.y;
    }
    const mat = [
      [s4, s3, s2, sx2y],
      [s3, s2, s1, sxy],
      [s2, s1, s0, sy],
    ];
    for (let col = 0; col < 3; col++) {
      let piv = col;
      for (let r = col + 1; r < 3; r++) {
        if (Math.abs(mat[r]![col]!) > Math.abs(mat[piv]![col]!)) piv = r;
      }
      if (Math.abs(mat[piv]![col]!) < 1e-12) return null;
      const tmp = mat[col]!;
      mat[col] = mat[piv]!;
      mat[piv] = tmp;
      const div = mat[col]![col]!;
      for (let j = col; j < 4; j++) mat[col]![j]! /= div;
      for (let r = 0; r < 3; r++) {
        if (r === col) continue;
        const factor = mat[r]![col]!;
        for (let j = col; j < 4; j++) mat[r]![j]! -= factor * mat[col]![j]!;
      }
    }
    const a = mat[0]![3]!,
      b = mat[1]![3]!,
      c = mat[2]![3]!;
    const fnX = (x: number) => a * x * x + b * x + c;
    const ssRes = pts.reduce((acc, p) => acc + (p.y - fnX(p.x)) ** 2, 0);
    const r2 = ssTot < 1e-12 ? 1 : Math.max(0, 1 - ssRes / ssTot);
    return {
      model: "quadratic",
      params: { a, b, c },
      rSquared: r2,
      fnX,
      formulaText: `y = ${fmtSatNumber(a)}x² + ${fmtSatNumber(b)}x + ${fmtSatNumber(c)}`,
    };
  }

  // Exponential: y = a * b^x (log-linear fit on positive y)
  const pos = pts.filter((p) => p.y > 0);
  if (pos.length < 2) return null;
  const lin = fitSatRegression(
    pos.map((p) => p.x),
    pos.map((p) => Math.log(p.y)),
    "linear",
  );
  if (!lin) return null;
  const a = Math.exp(lin.params.b!);
  const b = Math.exp(lin.params.m!);
  const fnX = (x: number) => a * Math.pow(b, x);
  const ssRes = pts.reduce((acc, p) => acc + (p.y - fnX(p.x)) ** 2, 0);
  const r2 = ssTot < 1e-12 ? 1 : Math.max(0, 1 - ssRes / ssTot);
  return {
    model: "exponential",
    params: { a, b },
    rSquared: r2,
    fnX,
    formulaText: `y = ${fmtSatNumber(a)} · (${fmtSatNumber(b)})^x`,
  };
}

export function extractMissingSliderParams(items: SatCalcItem[], env: EvalEnvironment): string[] {
  const defined = new Set<string>([...Object.keys(env.vars), ...Object.keys(env.lists), ...Object.keys(env.funcs)]);
  const out: string[] = [];
  for (const it of items) {
    if (it.itemKind !== "expression") continue;
    const raw = it.raw.trim();
    if (!raw || raw.includes("~")) continue;
    const cleaned = raw
      .replace(/\\[a-zA-Z]+/g, " ")
      .replace(/\b(?:[fgh])\s*\(\s*x\s*\)\s*=/g, " ")
      .replace(/\b(?:distance|midpoint|mean|median|stdevp|stdev|total|quantile|mad|nCr|nPr|gcd|lcm|mod|sqrt|cbrt|nthroot|sin|cos|tan|csc|sec|cot|arcsin|arccos|arctan|asin|acos|atan|abs|ln|log|exp|floor|ceil|round|min|max)\b/g, " ");
    const tokens = cleaned.match(/\b[a-zA-Z]\b/g) ?? [];
    for (const t of tokens) {
      if (!RESERVED_WORDS.has(t) && !defined.has(t) && !out.includes(t)) {
        out.push(t);
      }
    }
  }
  return out.slice(0, 5);
}

/** Biên dịch tuần tự danh sách các dòng biểu thức, bảng dữ liệu, hàm f(x), hồi quy ~ và phép tính khoa học */
export function evaluateSatWorkspace(items: SatCalcItem[], degMode: boolean): {
  evaluated: EvaluatedSatItem[];
  env: EvalEnvironment;
} {
  const env: EvalEnvironment = {
    vars: {},
    lists: {},
    funcs: {},
    degMode,
  };

  // Pass 1: Nạp trước các bảng dữ liệu (x1, y1), danh sách L = [...] và thanh trượt hằng số a = 2
  for (const it of items) {
    if (it.itemKind === "table") {
      const sub = it.tableSubscript ?? 1;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of it.tableRows ?? []) {
        const xv = Number(String(r.x ?? "").trim());
        const yv = Number(String(r.y ?? "").trim());
        if (String(r.x ?? "").trim() !== "" && Number.isFinite(xv)) xs.push(xv);
        if (String(r.y ?? "").trim() !== "" && Number.isFinite(yv)) ys.push(yv);
      }
      env.lists[`x${sub}`] = xs;
      env.lists[`y${sub}`] = ys;
    } else if (it.itemKind === "expression") {
      const raw = it.raw.trim();
      const sliderM = /^([a-df-wzA-DF-WZ])\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(raw);
      if (sliderM && sliderM[1] !== "x" && sliderM[1] !== "y") {
        env.vars[sliderM[1]!] = Number(sliderM[2]);
      }
      const listM = /^([a-zA-Z][0-9]?)\s*=\s*\[([^\]]*)\]$/.exec(raw);
      if (listM) {
        const vals = listM[2]!
          .split(",")
          .map((s) => Number(s.trim()))
          .filter((v) => Number.isFinite(v));
        env.lists[listM[1]!] = vals;
      }
    }
  }

  const evaluated: EvaluatedSatItem[] = [];

  // Pass 2: Đánh giá chi tiết từng dòng theo thứ tự trên xuống dưới (cho phép dòng dưới dùng hàm f(x) hoặc hệ số hồi quy m, b ở dòng trên!)
  for (const it of items) {
    if (it.itemKind === "note") {
      evaluated.push({ id: it.id, color: it.color, kind: "note" });
      continue;
    }

    if (it.itemKind === "table") {
      const pts: Array<{ x: number; y: number }> = [];
      for (const r of it.tableRows ?? []) {
        const xv = Number(String(r.x ?? "").trim());
        const yv = Number(String(r.y ?? "").trim());
        if (String(r.x ?? "").trim() !== "" && String(r.y ?? "").trim() !== "" && Number.isFinite(xv) && Number.isFinite(yv)) {
          pts.push({ x: xv, y: yv });
        }
      }
      evaluated.push({
        id: it.id,
        color: it.color,
        kind: "table_data",
        tablePoints: pts,
      });
      continue;
    }

    const raw = it.raw.trim();
    if (!raw) {
      evaluated.push({ id: it.id, color: it.color, kind: "empty" });
      continue;
    }

    // 1. Thanh trượt hằng số k = 2.5
    const sliderM = /^([a-df-wzA-DF-WZ])\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(raw);
    if (sliderM && sliderM[1] !== "x" && sliderM[1] !== "y") {
      const val = Number(sliderM[2]);
      env.vars[sliderM[1]!] = val;
      evaluated.push({
        id: it.id,
        color: it.color,
        kind: "slider",
        sliderVar: sliderM[1]!,
        sliderVal: val,
      });
      continue;
    }

    // 2. Danh sách số liệu L = [12, 15, 18, 22]
    const listM = /^([a-zA-Z][0-9]?)\s*=\s*\[([^\]]*)\]$/.exec(raw);
    if (listM) {
      const vals = env.lists[listM[1]!] ?? [];
      evaluated.push({
        id: it.id,
        color: it.color,
        kind: "list_def",
        listValues: vals,
      });
      continue;
    }

    // 3. Hồi quy SAT: y1 ~ m x1 + b | y1 ~ a x1^2 + b x1 + c | y1 ~ a * b^x1
    if (raw.includes("~")) {
      const normTilde = raw.replace(/₁/g, "1").replace(/₂/g, "2").replace(/²/g, "^2");
      const subMatch = /y([1-9])\s*~\s*(.+)/.exec(normTilde);
      const sub = subMatch ? Number(subMatch[1]) : 1;
      const rhs = subMatch ? subMatch[2]! : normTilde.split("~")[1] ?? "";
      const xs = env.lists[`x${sub}`] ?? [];
      const ys = env.lists[`y${sub}`] ?? [];
      const model: "linear" | "quadratic" | "exponential" =
        /\^2|\*\*2/.test(rhs) ? "quadratic" : /\^\s*x/.test(rhs) ? "exponential" : "linear";
      const reg = fitSatRegression(xs, ys, model);
      if (!reg) {
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "invalid",
          errorMsg: `Cần ít nhất ${model === "quadratic" ? "3" : "2"} cặp điểm (x${sub}, y${sub}) trong Bảng để chạy hồi quy`,
        });
      } else {
        Object.assign(env.vars, reg.params);
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "regression",
          regression: reg,
          fnX: reg.fnX,
        });
      }
      continue;
    }

    // 4. Hàm khoảng cách & trung điểm đặc thù hình học tọa độ SAT: distance((x1,y1),(x2,y2)) / midpoint((x1,y1),(x2,y2))
    const distM = /^distance\s*\(\s*\(\s*([^,]+)\s*,\s*([^)]+)\s*\)\s*,\s*\(\s*([^,]+)\s*,\s*([^)]+)\s*\)\s*\)$/i.exec(raw);
    if (distM) {
      const c1 = compileSatEvaluator(normalizeSatMathToJs(distM[1]!, env));
      const c2 = compileSatEvaluator(normalizeSatMathToJs(distM[2]!, env));
      const c3 = compileSatEvaluator(normalizeSatMathToJs(distM[3]!, env));
      const c4 = compileSatEvaluator(normalizeSatMathToJs(distM[4]!, env));
      if (c1 && c2 && c3 && c4) {
        const ax = Number(c1(0, 0, env)),
          ay = Number(c2(0, 0, env));
        const bx = Number(c3(0, 0, env)),
          by = Number(c4(0, 0, env));
        const dVal = Math.hypot(bx - ax, by - ay);
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "numeric",
          numericValue: dVal,
          fractionText: decimalToFractionText(dVal),
        });
        continue;
      }
    }

    const midM = /^midpoint\s*\(\s*\(\s*([^,]+)\s*,\s*([^)]+)\s*\)\s*,\s*\(\s*([^,]+)\s*,\s*([^)]+)\s*\)\s*\)$/i.exec(raw);
    if (midM) {
      const c1 = compileSatEvaluator(normalizeSatMathToJs(midM[1]!, env));
      const c2 = compileSatEvaluator(normalizeSatMathToJs(midM[2]!, env));
      const c3 = compileSatEvaluator(normalizeSatMathToJs(midM[3]!, env));
      const c4 = compileSatEvaluator(normalizeSatMathToJs(midM[4]!, env));
      if (c1 && c2 && c3 && c4) {
        const mx = 0.5 * (Number(c1(0, 0, env)) + Number(c3(0, 0, env)));
        const my = 0.5 * (Number(c2(0, 0, env)) + Number(c4(0, 0, env)));
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "point",
          pointValue: { x: mx, y: my, label: `(${fmtSatNumber(mx)}, ${fmtSatNumber(my)})` },
        });
        continue;
      }
    }

    // 5. Tọa độ điểm (x0, y0) hoặc P = (x0, y0)
    const ptM = /^(?:([A-Z])\s*=\s*)?\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)$/.exec(raw);
    if (ptM && !/\bx\b|\by\b/.test(ptM[2]! + " " + ptM[3]!)) {
      const cx = compileSatEvaluator(normalizeSatMathToJs(ptM[2]!, env));
      const cy = compileSatEvaluator(normalizeSatMathToJs(ptM[3]!, env));
      if (cx && cy) {
        const vx = Number(cx(0, 0, env));
        const vy = Number(cy(0, 0, env));
        if (Number.isFinite(vx) && Number.isFinite(vy)) {
          const prefix = ptM[1] ? `${ptM[1]}` : "";
          evaluated.push({
            id: it.id,
            color: it.color,
            kind: "point",
            pointValue: {
              x: vx,
              y: vy,
              label: `${prefix}(${fmtSatNumber(vx)}, ${fmtSatNumber(vy)})`,
            },
          });
          continue;
        }
      }
    }

    // 6. Định nghĩa hàm f(x) = ..., g(x) = ..., h(x) = ... (vừa vẽ đồ thị vừa cho phép dòng sau tính f(3) - f(-1)!)
    const funcDefM = /^([fgh])\s*\(\s*x\s*\)\s*=\s*(.+)$/.exec(raw);
    if (funcDefM && !/\by\b/.test(funcDefM[2]!)) {
      const fname = funcDefM[1]!;
      const rhsJs = normalizeSatMathToJs(funcDefM[2]!, env);
      const compiled = compileSatEvaluator(rhsJs);
      if (!compiled) {
        evaluated.push({ id: it.id, color: it.color, kind: "invalid", errorMsg: "Kiểm tra lại cú pháp hàm" });
      } else {
        const snapVars = { ...env.vars };
        const snapLists = { ...env.lists };
        const snapFuncs = { ...env.funcs };
        const fnClosure = (xVal: number) =>
          Number(compiled(xVal, 0, { vars: snapVars, lists: snapLists, funcs: snapFuncs, degMode }));
        env.funcs[fname] = fnClosure;
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "func_def",
          funcName: fname,
          fnX: fnClosure,
        });
      }
      continue;
    }

    // 7. Bất phương trình (1 biến y <= f(x) HOẶC 2 biến 2x + 3y <= 12, x^2 + y^2 < 9)
    const ineqNorm = raw.replace(/\\le\b|≤/g, "<=").replace(/\\ge\b|≥/g, ">=");
    const ineqM = /^([^<>]+?)\s*(<=|>=|<|>)\s*([^<>]+)$/.exec(ineqNorm);
    if (ineqM) {
      const lhs = ineqM[1]!.trim();
      const op = ineqM[2] as "<=" | ">=" | "<" | ">";
      const rhs = ineqM[3]!.trim();
      if ((lhs === "y" || /^[fgh]\s*\(\s*x\s*\)$/.test(lhs)) && !/\by\b/.test(rhs)) {
        const compiled = compileSatEvaluator(normalizeSatMathToJs(rhs, env));
        if (compiled) {
          evaluated.push({
            id: it.id,
            color: it.color,
            kind: "inequality_y",
            ineqOp: op,
            fnX: (xVal) => Number(compiled(xVal, 0, env)),
          });
          continue;
        }
      }
      const lhsC = compileSatEvaluator(normalizeSatMathToJs(lhs, env));
      const rhsC = compileSatEvaluator(normalizeSatMathToJs(rhs, env));
      if (lhsC && rhsC) {
        // Quy về F(x, y) <= 0 hoặc < 0
        const fnXY =
          op === "<=" || op === "<"
            ? (xVal: number, yVal: number) => Number(lhsC(xVal, yVal, env)) - Number(rhsC(xVal, yVal, env))
            : (xVal: number, yVal: number) => Number(rhsC(xVal, yVal, env)) - Number(lhsC(xVal, yVal, env));
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "inequality_xy",
          ineqOp: op,
          fnXY,
        });
        continue;
      }
    }

    // 8. Hàm tường minh y = f(x)
    const expM = /^y\s*=\s*(.+)$/.exec(raw);
    if (expM && !/\by\b/.test(expM[1]!)) {
      const compiled = compileSatEvaluator(normalizeSatMathToJs(expM[1]!, env));
      if (!compiled) {
        evaluated.push({ id: it.id, color: it.color, kind: "invalid", errorMsg: "Kiểm tra lại cú pháp hàm y = f(x)" });
      } else {
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "explicit_y",
          fnX: (xVal) => Number(compiled(xVal, 0, env)),
        });
      }
      continue;
    }

    // 9. Phương trình ẩn F(x, y) = G(x, y) (đường thẳng 2x + 3y = 12, x = 4, đường tròn x^2 + y^2 - 4x + 2y = 11)
    if (raw.includes("=") && !raw.includes("<") && !raw.includes(">")) {
      const eqParts = raw.split("=");
      if (eqParts.length === 2 && eqParts[0]!.trim() && eqParts[1]!.trim()) {
        const lhsJs = normalizeSatMathToJs(eqParts[0]!, env);
        const rhsJs = normalizeSatMathToJs(eqParts[1]!, env);
        const diffC = compileSatEvaluator(`(${lhsJs}) - (${rhsJs})`);
        if (diffC) {
          evaluated.push({
            id: it.id,
            color: it.color,
            kind: "implicit_xy",
            fnXY: (xVal, yVal) => Number(diffC(xVal, yVal, env)),
          });
          continue;
        }
      }
    }

    // 10. Biểu thức không có dấu '=':
    //     - Nếu KHÔNG chứa biến x, y -> Máy tính Khoa học & Thống kê (trả kết quả số + Phân số [a/b]!)
    //     - Nếu CÓ chứa biến x (không có y) -> Vẽ đồ thị hàm y = expr(x)
    const hasX = /\bx\b/.test(raw);
    const hasY = /\by\b/.test(raw);
    const js = normalizeSatMathToJs(raw, env);
    const compiled = compileSatEvaluator(js);
    if (compiled && !hasX && !hasY) {
      const val = Number(compiled(0, 0, env));
      if (Number.isFinite(val)) {
        evaluated.push({
          id: it.id,
          color: it.color,
          kind: "numeric",
          numericValue: val,
          fractionText: decimalToFractionText(val),
        });
        continue;
      }
    }
    if (compiled && hasX && !hasY) {
      evaluated.push({
        id: it.id,
        color: it.color,
        kind: "explicit_y",
        fnX: (xVal) => Number(compiled(xVal, 0, env)),
      });
      continue;
    }

    evaluated.push({
      id: it.id,
      color: it.color,
      kind: "invalid",
      errorMsg: "Kiểm tra lại cú pháp toán học",
    });
  }

  return { evaluated, env };
}

export function bisectRootSat(fn: (x: number) => number, a: number, b: number, iters = 28): number | null {
  let fa = fn(a);
  let fb = fn(b);
  if (!Number.isFinite(fa) || !Number.isFinite(fb)) return null;
  if (Math.abs(fa) < 1e-10) return a;
  if (Math.abs(fb) < 1e-10) return b;
  if (fa * fb > 0) return null;
  let lo = a,
    hi = b;
  for (let i = 0; i < iters; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = fn(mid);
    if (!Number.isFinite(fm)) return null;
    if (Math.abs(fm) < 1e-10) return mid;
    if (fa * fm <= 0) {
      hi = mid;
      fb = fm;
    } else {
      lo = mid;
      fa = fm;
    }
  }
  const mid = 0.5 * (lo + hi);
  if (Math.abs(fn(mid)) > 0.15) return null;
  return mid;
}

/** Giải giao điểm 2 phương trình ẩn F(x, y) = 0 và G(x, y) = 0 bằng Newton-Raphson 2D từ các hạt giống lưới */
function solveImplicitIntersection2D(
  f: (x: number, y: number) => number,
  g: (x: number, y: number) => number,
  x0: number,
  y0: number,
): { x: number; y: number } | null {
  let x = x0;
  let y = y0;
  const h = 1e-5;
  for (let it = 0; it < 16; it++) {
    const fv = f(x, y);
    const gv = g(x, y);
    if (!Number.isFinite(fv) || !Number.isFinite(gv)) return null;
    if (Math.hypot(fv, gv) < 1e-8) return { x, y };
    const fx = (f(x + h, y) - f(x - h, y)) / (2 * h);
    const fy = (f(x, y + h) - f(x, y - h)) / (2 * h);
    const gx = (g(x + h, y) - g(x - h, y)) / (2 * h);
    const gy = (g(x, y + h) - g(x, y - h)) / (2 * h);
    const det = fx * gy - fy * gx;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-10) return null;
    x -= (gy * fv - fy * gv) / det;
    y -= (-gx * fv + fx * gv) / det;
  }
  if (Math.hypot(f(x, y), g(x, y)) < 1e-5) return { x, y };
  return null;
}

/** Tự động dò toàn bộ Điểm đặc biệt chuẩn Bluebook: Giao điểm (kể cả 2 phương trình ẩn!), Nghiệm, Giao Oy, Đỉnh cực trị */
export function detectSatSpecialPoints(
  evaluated: EvaluatedSatItem[],
  items: SatCalcItem[],
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number },
): SatSpecialPoint[] {
  const pts: SatSpecialPoint[] = [];
  const { xMin, xMax, yMin, yMax } = bounds;
  const spanX = Math.max(1e-3, xMax - xMin);
  const N = 240;
  const dx = spanX / N;

  const pushUnique = (pt: SatSpecialPoint) => {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
    if (pt.x < xMin - dx || pt.x > xMax + dx || pt.y < yMin - dx * 2 || pt.y > yMax + dx * 2) return;
    if (pts.some((e) => Math.hypot(e.x - pt.x, e.y - pt.y) < spanX * 0.012)) return;
    pts.push(pt);
  };

  // Điểm tọa độ người dùng nhập trực tiếp
  evaluated.forEach((ev, idx) => {
    if (!items[idx]?.visible) return;
    if (ev.kind === "point" && ev.pointValue) {
      pushUnique({
        x: ev.pointValue.x,
        y: ev.pointValue.y,
        kind: "plotted-point",
        label: ev.pointValue.label,
        coordText: `(${fmtSatNumber(ev.pointValue.x, 3)}, ${fmtSatNumber(ev.pointValue.y, 3)})`,
        color: ev.color,
      });
    }
  });

  const explicitCurves = evaluated.filter(
    (ev, idx) =>
      items[idx]?.visible &&
      (ev.kind === "explicit_y" || ev.kind === "func_def" || ev.kind === "inequality_y" || ev.kind === "regression") &&
      ev.fnX,
  );

  for (const c of explicitCurves) {
    const f = c.fnX!;
    if (xMin <= 0 && 0 <= xMax) {
      const y0 = f(0);
      if (Number.isFinite(y0)) {
        const ct = `(0, ${fmtSatNumber(y0, 3)})`;
        pushUnique({ x: 0, y: y0, kind: "y-intercept", label: `Giao Oy ${ct}`, coordText: ct, color: "#64748b" });
      }
    }
    let prevX = xMin;
    let prevY = f(prevX);
    let prevSlope = (f(prevX + dx * 0.5) - prevY) / (dx * 0.5);
    for (let i = 1; i <= N; i++) {
      const curX = xMin + i * dx;
      const curY = f(curX);
      if (Number.isFinite(prevY) && Number.isFinite(curY)) {
        if (prevY * curY <= 0) {
          const rx = bisectRootSat(f, prevX, curX);
          if (rx !== null) {
            const ct = `(${fmtSatNumber(rx, 3)}, 0)`;
            pushUnique({ x: rx, y: 0, kind: "x-intercept", label: `Nghiệm ${ct}`, coordText: ct, color: "#64748b" });
          }
        }
        const curSlope = (f(curX + dx * 0.5) - curY) / (dx * 0.5);
        if (Number.isFinite(prevSlope) && Number.isFinite(curSlope) && prevSlope * curSlope <= 0 && Math.abs(curSlope - prevSlope) < 1e4) {
          const df = (x: number) => {
            const h = Math.max(1e-5, dx * 0.04);
            return (f(x + h) - f(x - h)) / (2 * h);
          };
          const ex = bisectRootSat(df, prevX, curX);
          if (ex !== null) {
            const ey = f(ex);
            if (Number.isFinite(ey)) {
              const ct = `(${fmtSatNumber(ex, 3)}, ${fmtSatNumber(ey, 3)})`;
              pushUnique({ x: ex, y: ey, kind: "extremum", label: `Đỉnh/Cực trị ${ct}`, coordText: ct, color: "#64748b" });
            }
          }
        }
        prevSlope = curSlope;
      }
      prevX = curX;
      prevY = curY;
    }
  }

  // Giao điểm giữa mọi cặp đồ thị (chuyển tất cả về dạng ẩn F(x, y) = 0 để giải thống nhất!)
  const allImplicit: Array<{ fnXY: (x: number, y: number) => number; fnX?: (x: number) => number }> = [
    ...explicitCurves.map((c) => ({ fnX: c.fnX!, fnXY: (x: number, y: number) => y - c.fnX!(x) })),
    ...evaluated
      .filter((ev, idx) => items[idx]?.visible && (ev.kind === "implicit_xy" || ev.kind === "inequality_xy") && ev.fnXY)
      .map((c) => ({ fnXY: c.fnXY! })),
  ];

  // Cặp có ít nhất 1 hàm tường minh -> quét 1D siêu nhanh
  for (let a = 0; a < allImplicit.length; a++) {
    for (let b = a + 1; b < allImplicit.length; b++) {
      const ca = allImplicit[a]!;
      const cb = allImplicit[b]!;
      if (ca.fnX || cb.fnX) {
        const expFn = ca.fnX ?? cb.fnX!;
        const impFn = ca.fnX ? cb.fnXY : ca.fnXY;
        const sub = (x: number) => {
          const yv = expFn(x);
          return Number.isFinite(yv) ? impFn(x, yv) : NaN;
        };
        let px = xMin;
        let pv = sub(px);
        for (let i = 1; i <= N; i++) {
          const cx = xMin + i * dx;
          const cv = sub(cx);
          if (Number.isFinite(pv) && Number.isFinite(cv) && pv * cv <= 0) {
            const ix = bisectRootSat(sub, px, cx);
            if (ix !== null) {
              const iy = expFn(ix);
              if (Number.isFinite(iy)) {
                const ct = `(${fmtSatNumber(ix, 3)}, ${fmtSatNumber(iy, 3)})`;
                pushUnique({ x: ix, y: iy, kind: "intersection", label: `Giao điểm ${ct}`, coordText: ct, color: "#111827" });
              }
            }
          }
          px = cx;
          pv = cv;
        }
      } else {
        // Cả 2 đều là phương trình ẩn F(x, y) = 0 & G(x, y) = 0 (VD: hệ 2x + 3y = 13 và 5x - 2y = 4, hoặc 2 đường tròn cắt nhau!)
        const G = 22;
        const stepX = (xMax - xMin) / G;
        const stepY = (yMax - yMin) / G;
        const thresh = Math.max(stepX, stepY) * 6;
        for (let gx = 0; gx <= G; gx++) {
          const sx = xMin + gx * stepX;
          for (let gy = 0; gy <= G; gy++) {
            const sy = yMin + gy * stepY;
            if (Math.abs(ca.fnXY(sx, sy)) < thresh && Math.abs(cb.fnXY(sx, sy)) < thresh) {
              const sol = solveImplicitIntersection2D(ca.fnXY, cb.fnXY, sx, sy);
              if (sol) {
                const ct = `(${fmtSatNumber(sol.x, 3)}, ${fmtSatNumber(sol.y, 3)})`;
                pushUnique({ x: sol.x, y: sol.y, kind: "intersection", label: `Giao điểm ${ct}`, coordText: ct, color: "#111827" });
              }
            }
          }
        }
      }
    }
  }

  return pts.slice(0, 40);
}
