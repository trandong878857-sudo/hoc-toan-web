import { fetchWithTimeoutV605, recordHandledCatchV605 } from "./runtimeSafetyV605";
import React, { useEffect, useState } from "react"; import { openCasioDrawer } from "./CasioDrawer"; import { isNativeApp } from "./nativeApp";
import { SatZeroCostGraphingCalc } from "./SatZeroCostGraphingCalc"; import { toast } from "./Toast"; const S = {
  page: (mw = 960): React.CSSProperties => ({ maxWidth: mw, margin: "18px auto 38px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 15 }),
  hero: (bg = "linear-gradient(135deg, #0f172a, #1e3a8a)"): React.CSSProperties => ({ background: bg, color: "#f8fafc", borderRadius: 18, padding: "18px 22px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }),
  card: (bd = "1px solid #cbd5e1", bg = "#ffffff"): React.CSSProperties => ({ background: bg, border: bd, borderRadius: 18, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }),
  btn: (bg: string, fg = "#ffffff", bd = "none", pad = "8px 14px", rad = 10, fs = 12.5): React.CSSProperties => ({ padding: pad, borderRadius: rad, border: bd, background: bg, color: fg, fontWeight: 850, fontSize: fs, cursor: "pointer" }),
  inp: (w?: number | string): React.CSSProperties => ({ ...(w ? { width: w } : {}), padding: "9px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13.5 }),
  rowWrap: (gap = 8): React.CSSProperties => ({ display: "flex", flexWrap: "wrap", alignItems: "center", gap }), };
async function fetchJsonV53(url: string, init?: RequestInit): Promise<any> {
  const res = await fetchWithTimeoutV605(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => null); if (!res.ok || !data) throw new Error(data?.error || `HTTP ${res.status}`); return data; }
async function copySafeV53(text: string): Promise<boolean> {
  try { if (navigator?.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return false; }
const fmtVnd = (v: unknown) => `${Number(v || 0).toLocaleString("vi-VN")}đ`; const SAT_PRESETS_V53 = [
  { label: "Đỉnh Parabol & Giao điểm", seeds: ["f(x) = x^2 - 4x + 1", "g(x) = x - 3", "f(5)"] },
  { label: "Đường tròn & Tiếp tuyến", seeds: ["(x - 2)^2 + (y + 1)^2 = 16", "y = 0.75x - 2.5"] },
  { label: "Miền nghiệm Bất phương trình", seeds: ["y <= 2x + 3", "y > -0.5x + 1"] },
  { label: "Thống kê SAT Module 2", seeds: ["mean(12, 15, 18, 22, 28)", "median(12, 15, 18, 22, 28)", "nCr(10, 3)"] },];
export function PublicBluebookGraphingCalcPageV53({ onNavigate }: { onNavigate: (path: string) => void }) { const [presetIdx, setPresetIdx] = useState(0);
  const nativeSafe = isNativeApp(); const activeSeeds = SAT_PRESETS_V53[presetIdx]?.seeds ?? SAT_PRESETS_V53[0]!.seeds; return (<div style={S.page(1240)}>
      <div style={S.hero()}>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 900, color: "#93c5fd", letterSpacing: "0.05em" }}>🌎 CÔNG CỤ MIỄN PHÍ 100% · CHUẨN PHÒNG THI DIGITAL SAT BLUEBOOK</div>
          <h1 style={{ margin: "4px 0", fontSize: 20, fontWeight: 900 }}>Máy Tính Vẽ Đồ Thị Digital SAT Chuẩn Bluebook (Tích Hợp Sẵn — Không Cần Đăng Nhập)</h1>
          <p style={{ margin: 0, fontSize: 13, color: "#cbd5e1" }}>Hỗ trợ trọn vẹn: hàm số chéo <code>f(x)</code>, bảng dữ liệu <code>(x₁, y₁)</code> &amp; hồi quy <code>y₁ ~ m·x₁ + b</code>, phương trình ẩn đường tròn, bất phương trình 2 biến, thống kê <code>mean/median/stdev/nCr</code> và chuyển đổi phân số tối giản <code>[a/b]</code>.</p>
        </div>
        <div style={S.rowWrap(8)}>
          <button type="button" onClick={() => onNavigate("/digital-sat")} style={S.btn("#38bdf8", "#082f49", "none", "9px 15px", 10, 13)}>🎯 Vào Phòng Thi Digital SAT 2 Module →</button>
          {!nativeSafe && <button type="button" onClick={() => onNavigate("/bang-gia")} style={S.btn("transparent", "#fff", "1px solid rgba(255,255,255,0.3)", "9px 14px")}>Xem Bộ 20 Đề SAT 750–800</button>}
        </div>
      </div>
      <div style={S.rowWrap(8)}>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--v6-text-secondary, rgb(51, 65, 85))" }}>Nạp nhanh mẫu bài SAT thực chiến:</span>
        {SAT_PRESETS_V53.map((p, idx) => (
          <button key={p.label} type="button" onClick={() => setPresetIdx(idx)} style={S.btn(idx === presetIdx ? "#dbeafe" : "#fff", idx === presetIdx ? "#1d4ed8" : "#334155", idx === presetIdx ? "1.5px solid #2563eb" : "1px solid #cbd5e1", "6px 12px", 999)}>{p.label}</button>
        ))}
      </div>
      <div style={{ height: 620, borderRadius: 16, overflow: "hidden", border: "1.5px solid #cbd5e1", boxShadow: "0 12px 32px rgba(15,23,42,0.08)", background: "var(--v6-bg-surface, rgb(255, 255, 255))" }}>
        <SatZeroCostGraphingCalc key={`preset-${presetIdx}`} seedExpressions={activeSeeds} />
      </div>
    </div>); }
const ORIG_W = 2328, ORIG_H = 3381; const DIGIT_ROWS_Y = [330.5, 398.5, 466.5, 534.6, 603.4, 671.5, 739.5, 807.5, 875.5, 943.5];
const SBD_COLS_X = [1593.5, 1641.5, 1689.5, 1737.5, 1784.5, 1830.5, 1878.5, 1925.5], MADE_COLS_X = [2043.5, 2091.5, 2138.5, 2184.5];
const P1_COLS_X = [[267.5, 370.5, 472.0, 572.5], [777.5, 879.5, 981.5, 1082.5], [1286.5, 1388.5, 1490.5, 1591.5], [1797.5, 1899.5, 2001.5, 2100.5]];
const P1_ROWS_Y = [1280.3, 1332.5, 1384.5, 1436.6, 1489.5, 1544.5, 1596.6, 1648.8, 1700.8, 1753.5];
const P2_PAIRS_X = [[267.5, 369.5], [473.5, 573.5], [779.5, 881.5], [983.5, 1084.5], [1287.5, 1389.5], [1494.5, 1596.5], [1799.5, 1901.5], [2003.5, 2105.5]];
const P2_ROWS_Y = [2042.2, 2095.1, 2146.5, 2198.9];
const P3_COLS_X = [[251.5, 321.5, 392.3, 462.5], [577.1, 646.5, 717.4, 787.5], [902.5, 972.5, 1043.4, 1113.5], [1228.5, 1300.5, 1371.4, 1441.5], [1556.5, 1626.5, 1697.4, 1767.5], [1882.5, 1951.5, 2022.4, 2092.8]];
const P3_ROWS_Y = [2510.5, 2562.5, 2621.4, 2673.5, 2728.5, 2783.5, 2836.5, 2888.5, 2943.5, 2996.5, 3051.5, 3106.5];
const P3_SYMS = ["-", ",", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]; const IN_OFFS: Array<[number, number]> = [];
for (let dy = -11; dy <= 11; dy += 3) for (let dx = -11; dx <= 11; dx += 3) if (dx * dx + dy * dy <= 130) IN_OFFS.push([dx, dy]);
const RING_DX = new Float32Array(12), RING_DY = new Float32Array(12);
for (let a = 0; a < 12; a++) { RING_DX[a] = 28 * Math.cos((a * Math.PI) / 6); RING_DY[a] = 28 * Math.sin((a * Math.PI) / 6); }
function solveHomography8(dst: Array<[number, number]>): number[] {
  const src: Array<[number, number]> = [[76, 92], [2244, 92], [2244, 3296], [76, 3296]], A: number[][] = [], b: number[] = []; for (let i = 0; i < 4; i++) {
    const [u, v] = src[i]!, [x, y] = dst[i]!; A.push([u, v, 1, 0, 0, 0, -u * x, -v * x], [0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(x, y); }
  for (let i = 0; i < 8; i++) { let m = i; for (let k = i + 1; k < 8; k++) if (Math.abs(A[k]![i]!) > Math.abs(A[m]![i]!)) m = k;
    [A[i], A[m]] = [A[m]!, A[i]!]; [b[i], b[m]] = [b[m]!, b[i]!]; const p = A[i]![i] || 1e-9; for (let j = i; j < 8; j++) A[i]![j]! /= p; b[i]! /= p;
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r]![i]!; for (let c = i; c < 8; c++) A[r]![c]! -= f * A[i]![c]!; b[r]! -= f * b[i]!; } }
  return b; }
function getOrCreateDeviceSessionV54(): string { try { const k = "hghd_device_session_v54", cur = window.localStorage.getItem(k);
    if (cur && cur.length >= 6) return cur; const next = "DEV_" + Math.random().toString(36).slice(2, 10).toUpperCase(); window.localStorage.setItem(k, next);
    return next; } catch { return "DEV_GUEST"; } }
async function scanOfficialBoGddtPhotoInBrowserV54(file: File, expectedItems: any[]) { const imgUrl = URL.createObjectURL(file); try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image(); el.onload = () => res(el); el.onerror = () => rej(new Error("Không đọc được tệp ảnh phiếu.")); el.src = imgUrl; });
    const sc = Math.min(1, 720 / Math.max(img.width, img.height)), W = Math.round(img.width * sc), H = Math.round(img.height * sc);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d"); if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas OMR."); ctx.drawImage(img, 0, 0, W, H);
    const rgba = ctx.getImageData(0, 0, W, H).data, N = W * H, W1 = W + 1;
    const gray = new Uint8Array(N), hist = new Int32Array(256), integ = new Uint32Array(W1 * (H + 1)); for (let y = 0, p = 0, idx = 0; y < H; y++) {
      let rSum = 0; const rOff = (y + 1) * W1, pOff = y * W1; for (let x = 0; x < W; x++, idx++, p += 4) {
        const g = (77 * rgba[p]! + 150 * rgba[p + 1]! + 29 * rgba[p + 2]!) >> 8;
        gray[idx] = g; hist[g]!++; rSum += g; integ[rOff + x + 1] = integ[pOff + x + 1]! + rSum; } }
    let sumAll = 0, sumB = 0, wB = 0, varMax = 0, otsu = 128; for (let t = 0; t < 256; t++) sumAll += t * hist[t]!; for (let t = 0; t < 256; t++) {
      wB += hist[t]!; if (!wB) continue; const wF = N - wB; if (!wF) break; sumB += t * hist[t]!;
      const d = sumB / wB - (sumAll - sumB) / wF, v = wB * wF * d * d; if (v > varMax) { varMax = v; otsu = t; } }
    const winR = Math.max(8, Math.round(Math.min(W, H) * 0.025)), mask = new Uint8Array(N), vis = new Uint8Array(N), qBuf = new Int32Array(16384);
    const minA = Math.max(10, Math.round(N * 0.00016)), maxA = Math.round(N * 0.0055), fids: Array<[number, number]> = [];
    for (const [x0, y0, x1, y1, tx, ty] of [
      [2, 2, Math.round(W * 0.38), Math.round(H * 0.32), 0, 0], [Math.round(W * 0.62), 2, W - 2, Math.round(H * 0.32), W, 0],
      [Math.round(W * 0.62), Math.round(H * 0.68), W - 2, H - 2, W, H], [2, Math.round(H * 0.68), Math.round(W * 0.38), H - 2, 0, H],] as const) {
      for (let yy = y0; yy < y1; yy++) {
        const ay0 = Math.max(0, yy - winR) * W1, ay1 = Math.min(H, yy + winR) * W1, cntY = Math.min(H, yy + winR) - Math.max(0, yy - winR);
        for (let xx = x0; xx < x1; xx++) { const ax0 = Math.max(0, xx - winR), ax1 = Math.min(W, xx + winR);
          const loc = (integ[ay1 + ax1]! - integ[ay0 + ax1]! - integ[ay1 + ax0]! + integ[ay0 + ax0]!) / ((ax1 - ax0) * cntY);
          if (loc > otsu * 0.85 && gray[yy * W + xx]! < loc - 36) mask[yy * W + xx] = 1; } }
      let bestP: [number, number] | null = null, bestD = 1e18; for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
        const i0 = sy * W + sx; if (!mask[i0] || vis[i0]) continue; let hd = 0, tl = 0, minX = sx, maxX = sx, minY = sy, maxY = sy, sX = 0, sY = 0;
        qBuf[tl++] = i0; vis[i0] = 1; while (hd < tl) { const cur = qBuf[hd++]!, cy = (cur / W) | 0, cx = cur - cy * W;
          sX += cx; sY += cy; if (cx < minX) minX = cx; if (cx > maxX) maxX = cx; if (cy < minY) minY = cy; if (cy > maxY) maxY = cy; if (tl < 16380) {
            if (cx > x0 && mask[cur - 1] && !vis[cur - 1]) { vis[cur - 1] = 1; qBuf[tl++] = cur - 1; }
            if (cx + 1 < x1 && mask[cur + 1] && !vis[cur + 1]) { vis[cur + 1] = 1; qBuf[tl++] = cur + 1; }
            if (cy > y0 && mask[cur - W] && !vis[cur - W]) { vis[cur - W] = 1; qBuf[tl++] = cur - W; }
            if (cy + 1 < y1 && mask[cur + W] && !vis[cur + W]) { vis[cur + W] = 1; qBuf[tl++] = cur + W; } } }
        if (tl < minA || tl > maxA) continue; const bw = maxX - minX + 1, bh = maxY - minY + 1, asp = bw / bh;
        if (asp >= 0.65 && asp <= 1.45 && tl / (bw * bh) >= 0.58) { const px = sX / tl, py = sY / tl, d2 = (px - tx) * (px - tx) + (py - ty) * (py - ty);
          if (d2 < bestD) { bestD = d2; bestP = [px, py]; } } }
      if (bestP) fids.push(bestP); }
    const Hmat = fids.length === 4 ? solveHomography8(fids) : [W / ORIG_W, 0, 0, 0, H / ORIG_H, 0, 0, 0];
    const [h0, h1, h2, h3, h4, h5, h6, h7] = Hmat as [number, number, number, number, number, number, number, number]; const ringBuf = new Float32Array(12);
    const sampleLum = (u: number, v: number): number => {
      const w = h6 * u + h7 * v + 1, fx = Math.min(W - 1.001, Math.max(0, (h0 * u + h1 * v + h2) / w)), fy = Math.min(H - 1.001, Math.max(0, (h3 * u + h4 * v + h5) / w));
      const ix = fx | 0, iy = fy | 0, wx = fx - ix, wy = fy - iy, row = iy * W + ix;
      return (gray[row]! * (1 - wx) + gray[row + 1]! * wx) * (1 - wy) + (gray[row + W]! * (1 - wx) + gray[row + W + 1]! * wx) * wy; };
    const contrast = (ux: number, uy: number): number => {
      let inS = 0; for (let i = 0; i < IN_OFFS.length; i++) inS += sampleLum(ux + IN_OFFS[i]![0], uy + IN_OFFS[i]![1]); for (let a = 0; a < 12; a++) {
        const val = sampleLum(ux + RING_DX[a]!, uy + RING_DY[a]!); let j = a - 1;
        while (j >= 0 && ringBuf[j]! > val) { ringBuf[j + 1] = ringBuf[j]!; j--; } ringBuf[j + 1] = val; }
      return ringBuf[6]! - inS / IN_OFFS.length; }; const readDigits = (cols: number[]) => cols.map((cx) => { let bD = -1, bV = 32;
      for (let d = 0; d < 10; d++) { const v = contrast(cx, DIGIT_ROWS_Y[d]!); if (v > bV) { bV = v; bD = d; } }
      return bD >= 0 ? String(bD) : ""; }).join(""); const sbdDigits = readDigits(SBD_COLS_X), madeDigits = readDigits(MADE_COLS_X);
    const opts = ["A", "B", "C", "D"], part1: Record<string, string> = {}, part2: Record<string, string> = {}, part3: Record<string, string> = {};
    let detectedCount = 0; for (let q = 1; q <= 40; q++) { const xs = P1_COLS_X[Math.floor((q - 1) / 10)]!, y = P1_ROWS_Y[(q - 1) % 10]!; let bO = "", bV = 32;
      for (let oi = 0; oi < 4; oi++) { const v = contrast(xs[oi]!, y); if (v > bV) { bV = v; bO = opts[oi]!; } }
      if (bO) { part1[String(q)] = bO; detectedCount++; } }
    for (let q = 1; q <= 8; q++) { const [xD, xS] = P2_PAIRS_X[q - 1]!; let s = "", hit = false; for (let r = 0; r < 4; r++) {
        const vD = contrast(xD!, P2_ROWS_Y[r]!), vS = contrast(xS!, P2_ROWS_Y[r]!);
        if (Math.max(vD, vS) > 32) { s += vD >= vS ? "Đ" : "S"; hit = true; } else s += "_"; }
      if (hit) { part2[String(q)] = s; detectedCount++; } }
    for (let q = 1; q <= 6; q++) { const xs = P3_COLS_X[q - 1]!; let tok = ""; for (let ci = 0; ci < 4; ci++) { let bS = "", bV = 32;
        for (let ri = 0; ri < P3_ROWS_Y.length; ri++) { if ((ri === 0 && ci > 0) || (ri === 1 && (ci === 0 || ci === 3))) continue;
          const v = contrast(xs[ci]!, P3_ROWS_Y[ri]!); if (v > bV) { bV = v; bS = P3_SYMS[ri]!; } }
        tok += bS; }
      if (tok) { part3[String(q)] = tok; detectedCount++; } }
    const m1 = { ...part1 }, m2 = { ...part2 }, m3 = { ...part3 }; let s1 = 0, s2 = 0, s3 = 0; expectedItems.forEach((it) => { const pt = it.part || "I";
      if (pt === "I" && part1[String(++s1)]) m1[String(it.index)] = part1[String(s1)]!;
      else if (pt === "II" && part2[String(++s2)]) m2[String(it.index)] = part2[String(s2)]!;
      else if (pt === "III" && part3[String(++s3)]) m3[String(it.index)] = part3[String(s3)]!; });
    return { sbd8: sbdDigits.length === 8 ? sbdDigits : "", examVersion4: madeDigits.length === 4 ? madeDigits : "", part1: m1, part2: m2, part3: m3, detectedCount };
  } finally { URL.revokeObjectURL(imgUrl); } }
export function PublicTeacherExamQrUnlockPageV53({ code, onNavigate }: { code: string; onNavigate: (path: string) => void }) {
  const [sheet, setSheet] = useState<any | null>(null); const [err, setErr] = useState("");
  const [studentName, setStudentName] = useState(""), [className, setClassName] = useState("");
  const [sbd8, setSbd8] = useState(""), [examVersion4, setExamVersion4] = useState("0101");
  const [part1Ans, setPart1Ans] = useState<Record<string, string>>({}), [part2Ans, setPart2Ans] = useState<Record<string, string>>({}), [part3Ans, setPart3Ans] = useState<Record<string, string>>({});
  const [essayImageName, setEssayImageName] = useState(""), [omrPreviewName, setOmrPreviewName] = useState("");
  const [scanningOmr, setScanningOmr] = useState(false), [showSubmitCard, setShowSubmitCard] = useState(true), [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<any | null>(null), [backpack, setBackpack] = useState<any | null>(null), [showBackpack, setShowBackpack] = useState(false);
  const [accountLinkInput, setAccountLinkInput] = useState(""), [showTeacherPanel, setShowTeacherPanel] = useState(false);
  const [teacherReport, setTeacherReport] = useState<any | null>(null), [teacherTokenInput, setTeacherTokenInput] = useState("");
  const [openedAtMs] = useState(() => Date.now()); const nativeSafe = isNativeApp(); const reloadSheet = () => {
    fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}?deviceSessionId=${encodeURIComponent(getOrCreateDeviceSessionV54())}`) .then((d) => {
        setSheet(d); if (d.versionCode) setExamVersion4(String(d.versionCode).padStart(4, "0"));
        if (d.mySubmission) { setReceipt(d.mySubmission); setShowSubmitCard(false); } })
      .catch(() => fetchJsonV53(`/api/v53/exam-qr/${encodeURIComponent(code)}`).then(setSheet).catch((e) => setErr(e?.message || "Không tìm thấy phiếu QR đề thi.")));
  }; const loadBackpack = () => { let acc = ""; try { acc = window.localStorage.getItem("hghd_backpack_acc_v54") || ""; } catch (_errV605) { recordHandledCatchV605(_errV605); }
    fetchJsonV53(`/api/v54/student-backpack?deviceSessionId=${encodeURIComponent(getOrCreateDeviceSessionV54())}&studentAccountKey=${encodeURIComponent(acc)}`).then(setBackpack).catch(() => {});
  }; useEffect(() => { reloadSheet(); loadBackpack(); }, [code]); useEffect(() => {
    if (!sheet || sheet.unlocked || sheet.lockMode === "LOCKED" || sheet.lockMode === "SUBMIT_TO_REVEAL") return;
    const t = setInterval(() => setSheet((prev: any) => { if (!prev || prev.unlocked) return prev;
      const nextRem = Math.max(0, Number(prev.remainingSec || 0) - 1); if (nextRem === 0) reloadSheet(); return { ...prev, remainingSec: nextRem }; }), 1000);
    return () => clearInterval(t); }, [sheet?.unlocked, sheet?.lockMode, code]); const handleScanOmrPhotoOnWeb = async (file?: File) => { if (!file) return;
    setScanningOmr(true); setOmrPreviewName(file.name); try { const sc = await scanOfficialBoGddtPhotoInBrowserV54(file, sheet?.items || []);
      if (sc.sbd8) setSbd8(sc.sbd8); if (sc.examVersion4) setExamVersion4(sc.examVersion4);
      setPart1Ans((p) => ({ ...p, ...sc.part1 })); setPart2Ans((p) => ({ ...p, ...sc.part2 })); setPart3Ans((p) => ({ ...p, ...sc.part3 }));
      toast.success(sc.detectedCount > 0 ? `Đã nắn 4 góc & quét phiếu Bộ GD&ĐT: tự điền ${sc.detectedCount} vùng ô tô!` : "Đã nạp ảnh phiếu — em có thể tích chọn trực tiếp bên dưới.");
    } catch (e: any) { toast.error(e?.message || "Không quét được ảnh phiếu."); } finally { setScanningOmr(false); } };
  const handleSubmitAnswers = async () => { if (!studentName.trim()) { toast.error("Em hãy nhập Họ và tên để nộp bài và chấm điểm nhé!"); return; }
    setSubmitting(true); try { const cleanP2: Record<string, string> = {};
      Object.entries(part2Ans).forEach(([k, v]) => { cleanP2[k] = String(v).replace(/_/g, ""); });
      const res = await fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/submit`, { method: "POST", body: JSON.stringify({
          studentName: studentName.trim(), className: className.trim(), sbd8: sbd8.trim(), examVersion4: examVersion4.trim(),
          deviceSessionId: getOrCreateDeviceSessionV54(),
          answers: { part1: part1Ans, part2: cleanP2, part3: part3Ans, essayImageAttached: Boolean(essayImageName) },
          elapsedSec: Math.max(5, Math.round((Date.now() - openedAtMs) / 1000)), }), });
      setReceipt(res); setShowSubmitCard(false); reloadSheet(); loadBackpack();
      toast.success(res.scoreVisible ? `Đã chấm xong trên Web: ${res.totalScore}/10 điểm! Đáp án chi tiết đã mở ngay bên dưới.` : "Đã ghi nhận bài nộp! Đề đã tự động ghim vào máy 30 ngày.");
    } catch (e: any) { toast.error(e?.message || "Chưa gửi được bài nộp."); } finally { setSubmitting(false); } };
  const handleSwitchTeacherLockMode = async (nextMode: string) => {
    if (!teacherTokenInput.trim()) { toast.error("Thầy cô vui lòng nhập Mã quản trị Giáo viên (TMT_...) để đổi chế độ QR."); return; }
    try {
      await fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/lock-control`, { method: "POST", body: JSON.stringify({ teacherManageToken: teacherTokenInput.trim(), lockMode: nextMode }) });
      reloadSheet(); toast.success(`Đã chuyển phiếu QR sang chế độ: ${nextMode}`);
    } catch (e: any) { toast.error(e?.message || "Không đổi được chế độ khóa QR."); } }; const handleSavePermanentBackpack = async () => {
    const acc = accountLinkInput.trim(); if (!acc) { toast.error("Em nhập Số điện thoại hoặc Email để lưu vĩnh viễn vào Balo Đề nhé!"); return; }
    try { await fetchJsonV53("/api/v54/student-backpack/save", {
        method: "POST", body: JSON.stringify({ code, deviceSessionId: getOrCreateDeviceSessionV54(), studentAccountKey: acc, studentName: studentName || receipt?.studentName || "", className: className || receipt?.className || "" }),
      }); try { window.localStorage.setItem("hghd_backpack_acc_v54", acc); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      loadBackpack(); toast.success("Đã ghim vĩnh viễn vào Balo Đề Trên Lớp & cộng +2 lượt xem Video 1080p!");
    } catch (e: any) { toast.error(e?.message || "Không lưu được vào Balo Đề."); } };
  const togglePart2Sub = (qKey: string, subIdx: number, val: "Đ" | "S") => setPart2Ans((prev) => { const cur = (prev[qKey] || "____").padEnd(4, "_").split("");
    cur[subIdx] = cur[subIdx] === val ? "_" : val; return { ...prev, [qKey]: cur.join("") }; }); if (err) return (
    <div style={{ ...S.card(), maxWidth: 680, margin: "32px auto" }}>
      <h2 style={{ margin: 0 }}>Mã QR đề thi chưa kích hoạt</h2><p style={{ margin: 0 }}>{err}</p>
      <div><button type="button" onClick={() => onNavigate("/")} style={S.btn("#0f172a")}>Về Trang chủ Học Gì Học Đi</button></div>
    </div>);
  if (!sheet) return <div style={{ maxWidth: 680, margin: "36px auto", padding: 24, textAlign: "center", fontWeight: 700 }}>Đang tải dữ liệu Mã QR đề thi #{code}...</div>;
  const mins = Math.floor((sheet.remainingSec || 0) / 60), secs = (sheet.remainingSec || 0) % 60;
  const isInstant = sheet.lockMode === "SUBMIT_TO_REVEAL" || sheet.lockMode === "OPEN";
  const modeText = sheet.lockMode === "SUBMIT_TO_REVEAL" ? "⚡ QUÉT & NỘP TRÊN WEB → CHẤM ĐIỂM & XEM ĐÁP ÁN NGAY"
    : sheet.unlocked ? "🔓 ĐÃ MỞ ĐÁP ÁN & CHO PHÉP QUÉT NỘP CHẤM ĐIỂM TRÊN WEB"
    : sheet.lockMode === "LOCKED" ? "🔒 KHÓA CỨNG GIỜ KIỂM TRA (0 LỘ ĐÁP ÁN)" : "⏱️ HẸN GIỜ MỞ THEO SERVER"; return (<div style={S.page(960)}>
      <section style={{ ...S.hero("linear-gradient(135deg, #0f172a, #1e293b)"), flexDirection: "column", alignItems: "stretch" }}>
        <div style={{ ...S.rowWrap(8), justifyContent: "space-between", flexWrap: "wrap" as const }}>
          <div style={{ fontSize: 12, fontWeight: 850, color: "#6ee7b7" }}>📄 LINK QR NỘP BÀI &amp; CHẤM ĐIỂM TRÊN WEB · {sheet.schoolName} · MÃ ĐỀ {sheet.versionCode}</div>
          <div style={S.rowWrap(8)}>
            <a href={`/api/v54/ministry-sheet/${encodeURIComponent(sheet.code)}`} target="_blank" rel="noreferrer" style={{ ...S.btn("#e11d48", "#fff", "none", "6px 12px", 8, 12), textDecoration: "none" }}>🖨️ In Phiếu Gốc Bộ GD&amp;ĐT 2 Mặt (Đã Gắn QR)</a>
            <button type="button" onClick={() => { setShowBackpack((v) => !v); loadBackpack(); }} style={S.btn("#0284c7", "#fff", "1px solid #38bdf8", "6px 12px", 8, 12)}>🎒 Balo Đề Đã Quét ({backpack?.sheets?.length ?? 1})</button>
            <button type="button" onClick={() => { setShowTeacherPanel((v) => !v); fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/teacher-report?proPreview=1`).then(setTeacherReport).catch(() => {}); }} style={S.btn("transparent", "#e2e8f0", "1px solid rgba(255,255,255,0.28)", "6px 12px", 8, 12)}>📊 Hậu kiểm Giáo viên &amp; Chế độ QR</button>
          </div>
        </div>
        <h1 style={{ margin: 0, fontSize: 21, fontWeight: 900 }}>{sheet.examTitle}</h1>
        <div style={{ fontSize: 13, color: "#cbd5e1" }}>{sheet.gradeLabel} · Giáo viên: <b>{sheet.teacherName}</b> · Lượt quét: <b>{sheet.scansCount}</b> · Chế độ QR: <b>{modeText}</b></div>
      </section>
      {showBackpack && backpack && (<section style={S.card("1.5px solid #6ee7b7", "#ecfdf5")}>
          <div style={{ fontSize: 15, fontWeight: 900, color: "#065f46" }}>🎒 Balo Đề Trên Lớp Đã Quét (Mở xem lại bất cứ lúc nào sau khi tắt máy)</div>
          <div style={{ display: "grid", gap: 8 }}>
            {(backpack.sheets || []).map((bp: any) => (
              <div key={bp.code} style={{ background: "var(--v6-bg-surface, rgb(255, 255, 255))", border: "1px solid #a7f3d0", borderRadius: 10, padding: "10px 12px", display: "flex", justifyContent: "space-between", flexWrap: "wrap" as const, alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>{bp.examTitle} (Mã {bp.examVersion4})</div>
                  <div style={{ fontSize: 12, color: "#475569" }}>{bp.teacherName} · {bp.isPermanent ? "Đã lưu vĩnh viễn" : "Ghim tạm 30 ngày trên máy"}</div>
                </div>
                <button type="button" onClick={() => onNavigate(bp.sharePath)} style={S.btn("#059669", "#fff", "none", "6px 12px", 8, 12)}>{bp.totalScore !== null ? `${bp.totalScore}/10 đ · Xem lại` : "Mở đề"}</button>
              </div>))}
          </div>
        </section>)}
      {showTeacherPanel && teacherReport && (<section style={S.card("2px solid #1e3a8a")}>
          <div style={{ ...S.rowWrap(10), justifyContent: "space-between", flexWrap: "wrap" as const }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: "#1e3a8a" }}>📊 Phễu Hậu Kiểm 4 Nấc Của Giáo Viên · Điểm TB: {teacherReport.averageScore}/10</div>
            <a href={`/api/v54/exam-qr/${encodeURIComponent(sheet.code)}/export.xlsx`} style={{ ...S.btn("#15803d"), textDecoration: "none" }}>📥 Tải Sổ Điểm Lớp (.xlsx Chuẩn Excel)</a>
          </div>
          <div style={{ ...S.rowWrap(8), background: "var(--v6-bg-subtle, rgb(248, 250, 252))", border: "1px solid #cbd5e1", borderRadius: 11, padding: "10px 12px" }}>
            <input aria-label="Mã quản trị GV (TMT_...)" value={teacherTokenInput} onChange={(e) => setTeacherTokenInput(e.target.value)} placeholder="Mã quản trị GV (TMT_...)" style={S.inp(200)} />
            <button type="button" onClick={() => handleSwitchTeacherLockMode("LOCKED")} style={S.btn("#b45309", "#fff", "none", "7px 11px", 8, 12)}>🔒 Khóa kín giờ thi</button>
            <button type="button" onClick={() => handleSwitchTeacherLockMode("SUBMIT_TO_REVEAL")} style={S.btn("#0284c7", "#fff", "none", "7px 11px", 8, 12)}>⚡ Nộp xong chấm &amp; mở đáp án luôn</button>
            <button type="button" onClick={() => handleSwitchTeacherLockMode("OPEN")} style={S.btn("#15803d", "#fff", "none", "7px 11px", 8, 12)}>🔓 Mở công khai ngay</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            {[["1. HS ĐÃ QUÉT MỞ QR", teacherReport.funnel4Stages.stage1UniqueScanned, "#f8fafc", "#cbd5e1", "#0f172a"],
              ["2. ĐÃ NỘP PHIẾU BÀI", teacherReport.funnel4Stages.stage2Submitted, "#eff6ff", "#93c5fd", "#1e3a8a"],
              ["3. ĐÃ XEM VIDEO GIẢI", teacherReport.funnel4Stages.stage3WatchedSolutionVideo, "#f0f9ff", "#7dd3fc", "#0284c7"],
              ["4. LÀM CÂU ĐỔI SỐ 1–1", teacherReport.funnel4Stages.stage4PracticedTwin1To1, "#f0fdf4", "#86efac", "#166534"],
            ].map(([lbl, val, bg, bd, fg]) => (
              <div key={String(lbl)} style={{ background: String(bg), border: `1px solid ${bd}`, borderRadius: 10, padding: 10 }}>
                <div style={{ fontSize: 11.5, color: String(fg), fontWeight: 700 }}>{lbl}</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: String(fg) }}>{val}</div>
              </div>))}
          </div>
        </section>)}
      {receipt && (receipt.scoreVisible ? (<section style={S.hero("linear-gradient(135deg, #1e3a8a, #1d4ed8)")}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 800 }}>🎯 ĐÃ CHẤM ĐIỂM NGAY TRÊN LINK WEB · {receipt.studentName.toUpperCase()} (SBD {receipt.sbd8 || "—"} · MÃ ĐỀ {receipt.examVersion4})</div>
            <div style={{ fontSize: 30, fontWeight: 900, marginTop: 2 }}>{receipt.totalScore} / 10 điểm</div>
            <div style={{ fontSize: 13, marginTop: 2, color: "#dbeafe" }}>Phần I: <b>{receipt.part1Score}đ</b> · Phần II lũy tiến: <b>{receipt.part2Score}đ</b> · Phần III: <b>{receipt.part3Score}đ</b></div>
          </div>
          <button type="button" onClick={() => setShowSubmitCard((v) => !v)} style={S.btn("rgba(255,255,255,0.12)", "#fff", "1px solid rgba(255,255,255,0.35)")}>{showSubmitCard ? "Ẩn khung nộp bài" : "📷 Quét / Nộp lại phiếu khác"}</button>
        </section>) : (
        <section style={{ ...S.card("1.5px solid #86efac", "#f0fdf4"), flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontWeight: 900, color: "#166534", fontSize: 15 }}>✓ Đã thu bài nộp của {receipt.studentName} (Mã đề {receipt.examVersion4} · Biên nhận #{receipt.receiptCode})</div>
            <div style={{ fontSize: 13, color: "#15803d", marginTop: 4 }}>Giáo viên đang bật khóa kín giờ kiểm tra — hệ thống đã chấm ngầm vào sổ điểm và sẽ hiện điểm + đáp án ngay tại đây khi thầy cô mở khóa!</div>
          </div>
          <button type="button" onClick={() => setShowSubmitCard((v) => !v)} style={S.btn("#fff", "#166534", "1px solid #16a34a")}>{showSubmitCard ? "Thu gọn phiếu" : "Sửa / Nộp lại"}</button>
        </section>))}
      {(showSubmitCard || !sheet.unlocked) && (<section style={S.card(isInstant ? "2px solid #0284c7" : "2px solid #f59e0b")}>
          <div style={{ background: isInstant ? "#f0f9ff" : "#fffbeb", border: isInstant ? "1px solid #7dd3fc" : "1px solid #fcd34d", borderRadius: 12, padding: "12px 16px" }}>
            <div style={{ fontSize: 12.5, fontWeight: 900, color: isInstant ? "#0369a1" : "#b45309" }}>{isInstant ? "⚡ CHẾ ĐỘ QUÉT & NỘP BÀI TRÊN LINK WEB — NỘP XONG CHẤM ĐIỂM & XEM ĐÁP ÁN LUÔN" : "🔒 CHỐT CHẶN CHỐNG LỘ ĐÁP ÁN 3 TẦNG TRÊN SERVER"}</div>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: isInstant ? "#0c4a6e" : "#78350f", marginTop: 4 }}>
              {isInstant ? "Em chụp/tải ảnh phiếu tô giấy Bộ GD&ĐT (tự nắn 4 góc nghiêng <15ms) hoặc tích trực tiếp bên dưới — bấm Nộp là biết điểm và xem lời giải ngay!"
                : sheet.lockMode === "LOCKED" ? "Đáp án đang khóa kín trong giờ làm bài — Em chụp ảnh phiếu tô hoặc tích chọn bên dưới để nộp bài cho thầy cô"
                : `Đáp án & Video giải 1080p sẽ mở sau ${mins} phút ${String(secs).padStart(2, "0")} giây`}
            </div>
          </div>
          <div style={{ ...S.rowWrap(10), padding: "12px 14px", borderRadius: 12, background: "var(--v6-bg-subtle, rgb(248, 250, 252))", border: "1.5px dashed #0284c7", justifyContent: "space-between", flexWrap: "wrap" as const }}>
            <div style={{ flex: "1 1 280px" }}>
              <div style={{ fontSize: 13.5, fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>📷 Quét ảnh Phiếu Tô Giấy Chuẩn Bộ GD&amp;ĐT ngay trên trình duyệt Web</div>
              <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>{omrPreviewName ? `Đã nạp ảnh phiếu: ${omrPreviewName}${essayImageName ? ` · Kèm ảnh Tự luận: ${essayImageName}` : ""}` : "Không cần cài App — chụp tờ phiếu Bộ GD&ĐT đã tô chì để tự nắn 4 góc & điền SBD, Mã đề, các câu trắc nghiệm."}</div>
            </div>
            <div style={S.rowWrap(8)}>
              <label style={{ ...S.btn("#0284c7"), display: "inline-flex", alignItems: "center", gap: 6 }}>
                {scanningOmr ? "⏳ Đang đọc ô tô..." : "📷 Chụp / Tải Ảnh Mặt 1 Trắc Nghiệm"}
                <input aria-label="Nhập nội dung" type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => handleScanOmrPhotoOnWeb(e.target.files?.[0])} />
              </label>
              <label style={{ ...S.btn("#fff", "#1e293b", "1px solid #64748b"), display: "inline-flex", alignItems: "center", gap: 6 }}>
                📎 Đính kèm Mặt 2 Tự luận
                <input aria-label="Nhập nội dung" type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) { setEssayImageName(f.name); toast.success(`Đã đính kèm ảnh bài làm Tự luận: ${f.name}`); } }} />
              </label>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <input aria-label="4. Họ và tên thí sinh (*)" value={studentName} onChange={(e) => setStudentName(e.target.value)} placeholder="4. Họ và tên thí sinh (*)" style={S.inp()} />
            <input aria-label="3. Phòng thi / Lớp (VD: 12A1)" value={className} onChange={(e) => setClassName(e.target.value)} placeholder="3. Phòng thi / Lớp (VD: 12A1)" style={S.inp()} />
            <input aria-label="7. Số báo danh (8 số)" value={sbd8} onChange={(e) => setSbd8(e.target.value)} placeholder="7. Số báo danh (8 số)" maxLength={8} style={S.inp()} />
            <input aria-label="8. Mã đề thi (4 số)" value={examVersion4} onChange={(e) => setExamVersion4(e.target.value)} placeholder="8. Mã đề thi (4 số)" maxLength={4} style={S.inp()} />
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {(sheet.items || []).map((it: any) => { const part = it.part || "I", qKey = String(it.index), curP2 = (part2Ans[qKey] || "____").padEnd(4, "_");
              return (
                <div key={it.index} style={{ ...S.rowWrap(10), border: "1px solid #cbd5e1", background: "var(--v6-bg-subtle, rgb(248, 250, 252))", borderRadius: 11, padding: "10px 14px", justifyContent: "space-between", flexWrap: "wrap" as const }}>
                  <div style={{ flex: "1 1 280px" }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>Phần {part} · Câu {it.index} ({it.lesson})</div>
                    <div style={{ fontSize: 13, color: "var(--v6-text-secondary, rgb(51, 65, 85))", marginTop: 2 }}>{it.promptPreview}</div>
                  </div>
                  {part === "I" ? (<div style={{ display: "flex", gap: 6 }}>
                      {["A", "B", "C", "D"].map((opt) => { const on = part1Ans[qKey] === opt;
                        return <button key={opt} type="button" onClick={() => setPart1Ans((p) => ({ ...p, [qKey]: opt }))} style={{ width: 34, height: 44, borderRadius: "50%", border: on ? "2px solid #0f172a" : "1.5px solid #475569", background: on ? "#0f172a" : "#fff", color: on ? "#fff" : "#0f172a", fontWeight: 800, cursor: "pointer" }}>{opt}</button>;
                      })}
                    </div>) : part === "II" ? (<div style={S.rowWrap(6)}>
                      {["a", "b", "c", "d"].map((lbl, sIdx) => (
                        <div key={lbl} style={{ display: "inline-flex", alignItems: "center", gap: 3, background: "var(--v6-bg-surface, rgb(255, 255, 255))", border: "1px solid #cbd5e1", borderRadius: 8, padding: "3px 6px" }}>
                          <span style={{ fontSize: 11.5, fontWeight: 800 }}>{lbl})</span>
                          {(["Đ", "S"] as const).map((ds) => { const on = curP2[sIdx] === ds;
                            return <button key={ds} type="button" onClick={() => togglePart2Sub(qKey, sIdx, ds)} style={{ width: 24, height: 44, borderRadius: "50%", border: on ? "1.5px solid #0f172a" : "1px solid #94a3b8", background: on ? "#0f172a" : "#fff", color: on ? "#fff" : "#334155", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>{ds}</button>;
                          })}
                        </div>))}
                    </div>) : part === "III" ? (
                    <input aria-label="Đáp số (VD: -1,5)" value={part3Ans[qKey] || ""} onChange={(e) => setPart3Ans((p) => ({ ...p, [qKey]: e.target.value }))} placeholder="Đáp số (VD: -1,5)" maxLength={4} style={{ ...S.inp(150), border: "1.5px solid #334155", fontWeight: 700 }} />
                  ) : <span style={{ fontSize: 12, color: "#475569", fontWeight: 700 }}>Trình bày ở Mặt 2 Tự luận</span>}
                </div>); })}
          </div>
          <button type="button" disabled={submitting} onClick={handleSubmitAnswers} style={S.btn(isInstant ? "#0284c7" : "#be123c", "#fff", "none", "13px 18px", 12, 14.5)}>
            {submitting ? "Đang chấm bài..." : isInstant ? "📤 Nộp Bài Trên Web — Chấm Điểm & Mở Xem Đáp Án Ngay" : "📤 Nộp Phiếu Trả Lời Chuẩn Bộ GD&ĐT Cho Giáo Viên"}
          </button>
        </section>)}
      {sheet.unlocked && (<section style={S.card("1.5px solid #86efac")}>
          <div style={{ ...S.rowWrap(8), justifyContent: "space-between", flexWrap: "wrap" as const }}>
            <h2 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>✅ Đáp Án Chuẩn Từng Câu &amp; Video 1080p Chữa Chi Tiết</h2>
            <div style={S.rowWrap(8)}>
              {!showSubmitCard && <button type="button" onClick={() => setShowSubmitCard(true)} style={S.btn("#f0f9ff", "#0369a1", "1px solid #0284c7")}>📷 Quét / Nộp thử bài trên Web để tự chấm điểm</button>}
              {!nativeSafe && <button type="button" onClick={() => onNavigate("/?tripwire=1")} style={S.btn("#fbbf24", "#0f172a")}>⚡ Mở Vé 7 Ngày 39.000đ · Xem trọn 20.000 Video</button>}
            </div>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {(sheet.items || []).map((it: any) => { const qKey = String(it.index), sa = receipt?.studentAnswers;
              const picked = it.part === "II" ? sa?.part2?.[qKey] : it.part === "III" ? sa?.part3?.[qKey] : sa?.part1?.[qKey];
              const isWrong = Array.isArray(receipt?.wrongRootIndices) && receipt.wrongRootIndices.includes(it.index); return (
                <div key={it.index} style={{ ...S.rowWrap(10), justifyContent: "space-between", flexWrap: "wrap" as const, border: picked ? (isWrong ? "1.5px solid #fca5a5" : "1.5px solid #86efac") : "1px solid #e2e8f0", background: picked ? (isWrong ? "#fff1f2" : "#f0fdf4") : "#fff", borderRadius: 13, padding: "12px 14px" }}>
                  <div style={{ flex: "1 1 360px" }}>
                    <div style={{ ...S.rowWrap(6), fontSize: 12.5, fontWeight: 850, color: "#047857" }}>
                      <span>Phần {it.part || "I"} · Câu {it.index} · {it.lesson}</span>
                      <span style={{ background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: 6 }}>Đáp án chuẩn: {it.answerText}</span>
                      {picked && <span style={{ background: isWrong ? "#fee2e2" : "#dbeafe", color: isWrong ? "#991b1b" : "#1e40af", padding: "2px 8px", borderRadius: 6 }}>Em đã nộp: {String(picked)} {isWrong ? "✗ Cần xem Video chữa" : "✓ Đúng"}</span>}
                    </div>
                    <div style={{ fontSize: 13.5, color: "var(--v6-text-primary, rgb(15, 23, 42))", marginTop: 4 }}>{it.promptPreview}</div>
                  </div>
                  {it.seoPath ? (
                    <button type="button" onClick={() => { fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/telemetry`, { method: "POST", body: JSON.stringify({ deviceSessionId: getOrCreateDeviceSessionV54(), action: "watched_video", questionIndex: it.index }) }).catch(() => {}); onNavigate(it.seoPath); }} style={S.btn("#059669")}>🎬 Xem Video 1080p Miễn Phí &amp; Câu Đổi Số →</button>
                  ) : !nativeSafe ? (
                    <button type="button" onClick={() => onNavigate("/?tripwire=1")} style={S.btn("#fffbeb", "#92400e", "1px solid #f59e0b")}>🔓 Mở Video câu này với Vé 39.000đ</button>
                  ) : null}
                </div>); })}
          </div>
        </section>)}
      <section style={{ ...S.card("1.5px solid #fcd34d", "#fffbeb"), flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ flex: "1 1 340px" }}>
          <div style={{ fontSize: 14, fontWeight: 900, color: "#92400e" }}>🎒 Muốn xem lại đề này &amp; Video câu sai sau khi tắt máy mà khỏi lo mất tờ giấy?</div>
          <div style={{ fontSize: 12.5, color: "#78350f", marginTop: 2 }}>Đề đã tự ghim tạm 30 ngày trên máy. Nhập SĐT hoặc Email để lưu vĩnh viễn vào <b>Balo Đề Trên Lớp</b> &amp; nhận ngay +2 lượt xem Video 1080p!</div>
        </div>
        <div style={S.rowWrap(8)}>
          <input aria-label="Nhập SĐT hoặc Email của em" value={accountLinkInput} onChange={(e) => setAccountLinkInput(e.target.value)} placeholder="Nhập SĐT hoặc Email của em" style={{ ...S.inp(), border: "1px solid #f59e0b" }} />
          <button type="button" onClick={handleSavePermanentBackpack} style={S.btn("#d97706", "#fff", "none", "9px 14px", 9, 13)}>Ghim Vĩnh Viễn Vào Balo</button>
        </div>
      </section>
    </div>); }
export function PublicDuoSplitPayMatchPageV53({ code, onNavigate }: { code: string; onNavigate: (path: string) => void }) {
  const [duo, setDuo] = useState<any | null>(null), [partnerName, setPartnerName] = useState(""), [joining, setJoining] = useState(false), [err, setErr] = useState("");
  const nativeSafe = isNativeApp();
  useEffect(() => { fetchJsonV53(`/api/v53/duo-match/${encodeURIComponent(code)}`).then(setDuo).catch((e) => setErr(e?.message || "Không tìm thấy phòng ghép đôi.")); }, [code]);
  if (nativeSafe) return <div style={{ ...S.card(), maxWidth: 620, margin: "32px auto" }}><h3>Phòng học nhóm đôi #{code}</h3><p>Hãy mở liên kết này trên trình duyệt Web máy tính hoặc điện thoại để quản lý thông tin nhóm học tập.</p></div>;
  if (err) return <div style={{ ...S.card(), maxWidth: 640, margin: "32px auto" }}><h3>Không tìm thấy phòng ghép Gói Đôi #{code}</h3><p>{err}</p><div><button type="button" onClick={() => onNavigate("/bang-gia")} style={S.btn("#0f172a")}>Xem Bảng Giá Gói Đôi</button></div></div>;
  if (!duo) return <div style={{ maxWidth: 640, margin: "36px auto", textAlign: "center", fontWeight: 700 }}>Đang tải phòng ghép Gói Đôi #{code}...</div>;
  const hrsLeft = Math.floor((duo.remainingSec || 0) / 3600), minsLeft = Math.floor(((duo.remainingSec || 0) % 3600) / 60); return (<div style={S.page(860)}>
      <section style={S.hero("linear-gradient(135deg, #064e3b, #0f172a)")}>
        <div style={{ flex: "1 1 440px" }}>
          <span style={{ background: "#10b981", color: "#052e16", padding: "3px 10px", borderRadius: 999, fontSize: 11.5, fontWeight: 900 }}>🤝 GHÉP GÓI ĐÔI BẠN CÙNG LỚP 24H · MÃ PHÒNG #{duo.code}</span>
          <h1 style={{ margin: "8px 0 6px", fontSize: 22, fontWeight: 900 }}>{duo.creatorName} rủ bạn ghép {duo.courseTitle}</h1>
          <p style={{ margin: 0, fontSize: 13.5, color: "#d1fae5" }}>Giá mua lẻ: <s>{fmtVnd(duo.soloPriceVnd)}/bạn</s> → Ghép đôi chỉ còn <strong style={{ color: "#fde047", fontSize: 17 }}>{fmtVnd(duo.halfPriceVnd)}/bạn</strong> (Tiết kiệm ngay {fmtVnd(duo.savedPerStudentVnd)} mỗi bạn · 2 tài khoản riêng độc lập · Còn {hrsLeft}h {minsLeft}p).</p>
        </div>
        <div style={{ background: "var(--v6-bg-surface, rgb(255, 255, 255))", padding: 10, borderRadius: 14, textAlign: "center" }} dangerouslySetInnerHTML={{ __html: duo.inviteQrSvg || "" }} />
      </section>
      <section style={S.card("1.5px solid #cbd5e1")}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12 }}>
          <div style={{ padding: 14, borderRadius: 13, background: "var(--v6-bg-green-soft, rgb(240, 253, 244))", border: "1.5px solid #86efac" }}>
            <div style={{ fontSize: 12, fontWeight: 850, color: "#15803d" }}>SUẤT 1 · NGƯỜI MỞ PHÒNG</div>
            <div style={{ fontSize: 16, fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))", marginTop: 3 }}>{duo.creatorName}</div>
            <div style={{ fontSize: 13, color: "var(--v6-text-secondary, rgb(51, 65, 85))", marginTop: 4 }}>Phần đóng: <b>{fmtVnd(duo.halfPriceVnd)}</b> · Nội dung CK: <code>{duo.transferMemoA}</code></div>
          </div>
          <div style={{ padding: 14, borderRadius: 13, background: duo.partnerName ? "#f0fdf4" : "#eff6ff", border: `1.5px solid ${duo.partnerName ? "#86efac" : "#93c5fd"}` }}>
            <div style={{ fontSize: 12, fontWeight: 850, color: duo.partnerName ? "#15803d" : "#1d4ed8" }}>SUẤT 2 · {duo.partnerName ? "ĐÃ GHÉP THÀNH CÔNG" : "ĐANG CHỜ BẠN CÙNG LỚP"}</div>
            {duo.partnerName ? (
              <><div style={{ fontSize: 16, fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))", marginTop: 3 }}>{duo.partnerName}</div><div style={{ fontSize: 13, color: "var(--v6-text-secondary, rgb(51, 65, 85))", marginTop: 4 }}>Phần đóng: <b>{fmtVnd(duo.halfPriceVnd)}</b> · Nội dung CK: <code>{duo.transferMemoB}</code></div></>
            ) : (<div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input aria-label="Nhập tên của bạn để nhận Suất 2..." value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder="Nhập tên của bạn để nhận Suất 2..." style={{ ...S.inp(), flex: 1 }} />
                <button type="button" disabled={joining || partnerName.trim().length < 2} onClick={async () => { const cleanPartner = partnerName.trim();
                  if (cleanPartner.length < 2) { toast.error("Chưa nhập tên", "Bạn hãy nhập tên thật (ít nhất 2 ký tự) để nhận Suất 2."); return; }
                  setJoining(true); try {
                    const up = await fetchJsonV53(`/api/v53/duo-match/${encodeURIComponent(duo.code)}/join`, { method: "POST", body: JSON.stringify({ partnerName: cleanPartner }) });
                    setDuo(up); toast.success("Đã ghép Gói Đôi thành công!", "Hai bạn đã khóa mức giá ưu đãi Gói Đôi.");
                  } catch (e: any) { toast.error("Chưa thể ghép", e?.message || "Thử lại sau"); } finally { setJoining(false); }
                }} style={S.btn("#2563eb")}>Nhận Suất 2</button>
              </div>)}
          </div>
        </div>
        <div style={{ background: "var(--v6-bg-subtle, rgb(248, 250, 252))", border: "1px solid #e2e8f0", borderRadius: 12, padding: "11px 14px", fontSize: 12.5, color: "var(--v6-text-secondary, rgb(51, 65, 85))" }}>🛡️ {duo.walletFallbackPolicy}</div>
        <div style={S.rowWrap(10)}>
          <button type="button" onClick={async () => { await copySafeV53(duo.zaloInviteText); toast.success("Đã chép tin nhắn mời bạn Zalo!", "Dán gửi cho bạn thân cùng lớp ngay nhé."); }} style={S.btn("#0284c7", "#fff", "none", "10px 16px", 11, 13)}>📲 Sao chép lời mời gửi Zalo cho bạn cùng bàn</button>
          <button type="button" onClick={() => onNavigate("/bang-gia")} style={S.btn("#fff", "#0f172a", "1px solid #0f172a", "10px 16px", 11, 13)}>Đến Cổng kích hoạt tài khoản →</button>
        </div>
      </section>
    </div>); }
const BAND_META: Record<string, { bg: string; bd: string; fg: string; badge: string }> = {
  green: { bg: "#f0fdf4", bd: "#86efac", fg: "#166534", badge: "Đã vững" }, yellow: { bg: "#fffbeb", bd: "#fcd34d", fg: "#92400e", badge: "Cần rèn thêm" },
  red: { bg: "#fef2f2", bd: "#fca5a5", fg: "#991b1b", badge: "Lỗ hổng ưu tiên bù" }, };
export function PublicParentDiagnosticReportPageV53({ token, onNavigate }: { token: string; onNavigate: (path: string) => void }) {
  const [rep, setRep] = useState<any | null>(null), [pkgKey, setPkgKey] = useState(""), [err, setErr] = useState(""); const nativeSafe = isNativeApp();
  useEffect(() => {
    fetchJsonV53(`/api/v53/parent-report/${encodeURIComponent(token)}${pkgKey ? `?pkg=${encodeURIComponent(pkgKey)}` : ""}`).then(setRep).catch((e) => setErr(e?.message || "Không tìm thấy phiếu báo cáo học tập."));
  }, [token, pkgKey]);
  if (err) return <div style={{ ...S.card(), maxWidth: 680, margin: "32px auto" }}><h3>Không tìm thấy Phiếu báo cáo #{token}</h3><p>{err}</p></div>;
  if (!rep) return <div style={{ maxWidth: 680, margin: "36px auto", textAlign: "center", fontWeight: 700 }}>Đang tải Phiếu Báo cáo Năng lực cho Phụ huynh...</div>;
  return (<div style={S.page(940)}>
      <section style={{ ...S.hero(), display: "block" }}>
        <div style={{ fontSize: 12, fontWeight: 850, color: "#93c5fd" }}>📊 PHIẾU BÁO CÁO CHẨN ĐOÁN NĂNG LỰC TOÁN THPT GỬI QUÝ PHỤ HUYNH · MÃ #{rep.token}</div>
        <h1 style={{ margin: "6px 0", fontSize: 22, fontWeight: 900 }}>Học sinh: {rep.studentName} ({rep.gradeLabel}) — Mức sẵn sàng hiện tại: {rep.readinessPercent}%</h1>
        <p style={{ margin: 0, fontSize: 13.5, color: "#dbeafe" }}>Mục tiêu kỳ thi: <b>{rep.targetExamLabel}</b> · Cam kết kỷ luật tự học: <b>{rep.weeklyCommitment}</b></p>
      </section>
      <section style={S.card()}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>1. Bản đồ Điểm mạnh &amp; Lỗ hổng Kiến thức cần lấp ngay</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
          {(rep.topics || []).map((t: any, idx: number) => { const st = BAND_META[t.band] ?? BAND_META.yellow!; return (
              <div key={idx} style={{ background: st.bg, border: `1.5px solid ${st.bd}`, borderRadius: 13, padding: "12px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap" as const, alignItems: "center" }}><span style={{ fontSize: 11.5, fontWeight: 900, color: st.fg }}>{st.badge}</span><strong style={{ fontSize: 14, color: st.fg }}>{t.masteryPercent}%</strong></div>
                <div style={{ fontSize: 14, fontWeight: 850, color: "var(--v6-text-primary, rgb(15, 23, 42))", marginTop: 4 }}>{t.topic}</div>
                <div style={{ fontSize: 12.5, color: "#475569", marginTop: 3 }}>{t.note}</div>
              </div>); })}
        </div>
      </section>
      {!nativeSafe && (<section style={S.card("2px solid #0284c7")}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>2. Lộ trình Học &amp; Luyện Đề Cả Năm Đề Xuất Cho Con (Quý Phụ huynh chọn gói phù hợp)</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            {(rep.availablePackages || []).map((p: any) => { const on = p.key === rep.selectedPackage?.key; return (
                <button key={p.key} type="button" onClick={() => setPkgKey(p.key)} style={{ textAlign: "left", padding: "12px 13px", borderRadius: 13, border: on ? "2px solid #0284c7" : "1px solid #cbd5e1", background: on ? "#f0f9ff" : "#fff", cursor: "pointer" }}>
                  <div style={{ fontSize: 13, fontWeight: 850, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>{p.title}</div>
                  <div style={{ marginTop: 6, fontSize: 16, fontWeight: 900, color: "#0369a1" }}>{fmtVnd(p.priceVnd)} <s style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>{fmtVnd(p.listPriceVnd)}</s></div>
                </button>); })}
          </div>
          <div style={{ ...S.rowWrap(16), background: "var(--v6-bg-subtle, rgb(248, 250, 252))", border: "1px solid #cbd5e1", borderRadius: 14, padding: "14px 16px", justifyContent: "space-between", flexWrap: "wrap" as const }}>
            <div style={{ flex: "1 1 420px", fontSize: 13, color: "var(--v6-text-secondary, rgb(51, 65, 85))", lineHeight: 1.55 }}>
              <div style={{ fontWeight: 900, color: "var(--v6-text-primary, rgb(15, 23, 42))", fontSize: 14.5 }}>🏛️ Đơn vị cung cấp chính danh: {rep.legalSeller?.legalName}</div>
              <div>Giấy chứng nhận ĐKHKD số: <b>{rep.legalSeller?.registrationNumber}</b> · Nơi cấp: <b>{rep.legalSeller?.issuedBy}</b> (cấp ngày {rep.legalSeller?.issueDate})</div>
              <div>Hotline hỗ trợ Phụ huynh: <b>{rep.legalSeller?.contactPhone}</b> · Nội dung chuyển khoản tự động mở khóa: <code style={{ background: "#e0f2fe", padding: "2px 7px", borderRadius: 6, fontWeight: 900 }}>{rep.payment?.transferMemo}</code></div>
              <div style={{ marginTop: 8 }}><button type="button" onClick={() => onNavigate("/bang-gia")} style={S.btn("#0284c7", "#fff", "none", "9px 16px", 10, 13)}>Mở trang Thanh toán VietQR Chính thức ({fmtVnd(rep.selectedPackage?.priceVnd)}) →</button></div>
            </div>
            {rep.payment?.vietQrSvg && (<div style={{ textAlign: "center", background: "var(--v6-bg-surface, rgb(255, 255, 255))", padding: 10, borderRadius: 12, border: "1px solid #cbd5e1" }}>
                <div dangerouslySetInnerHTML={{ __html: rep.payment.vietQrSvg }} />
                <small style={{ fontSize: 11, fontWeight: 800, color: "#0369a1" }}>Quét VietQR Napas 24/7</small>
              </div>)}
          </div>
        </section>)}
    </div>); }
export function StorefrontGrowthActionStripV53({ onNavigate }: { onNavigate: (path: string) => void }) {
  const nativeSafe = isNativeApp(), [nudge, setNudge] = useState<any | null>(null), [busy, setBusy] = useState<"" | "duo" | "parent">(""); useEffect(() => {
    if (nativeSafe) return; let actMs = 0; try { actMs = Number(window.localStorage.getItem("hghd_tripwire_39k_activated_ms") || "0"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    fetchJsonV53(`/api/v53/wallet-nudge${actMs > 0 ? `?activatedAtMs=${actMs}` : ""}`).then((d) => { if (d?.hasActiveWallet) setNudge(d); }).catch(() => {});
  }, [nativeSafe]); if (nativeSafe) return null; return (
    <div style={{ maxWidth: 1160, margin: "10px auto 14px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 10 }}>
      {nudge?.hasActiveWallet && (
        <div style={S.hero(nudge.urgencyStage === "final_6h_critical" ? "linear-gradient(135deg, #7f1d1d, #991b1b)" : "linear-gradient(135deg, #1e293b, #0f766e)")}>
          <div style={{ flex: "1 1 480px" }}><div style={{ fontSize: 13.5, fontWeight: 900, color: "#fde047" }}>{nudge.bannerHeadline}</div><div style={{ fontSize: 12.5, color: "#e2e8f0", marginTop: 2 }}>{nudge.bannerSubtext}</div></div>
          <button type="button" onClick={() => onNavigate("/thanh-toan")} style={S.btn("#fbbf24", "#0f172a")}>Khấu trừ 39.000đ · Chỉ bù {fmtVnd(nudge.netPayableVnd)} →</button>
        </div>)}
      <div style={{ ...S.rowWrap(10), background: "var(--v6-bg-subtle, rgb(248, 250, 252))", border: "1px solid #cbd5e1", borderRadius: 15, padding: "10px 14px", justifyContent: "space-between", flexWrap: "wrap" as const }}>
        <span style={{ fontSize: 12.5, fontWeight: 850, color: "var(--v6-text-primary, rgb(15, 23, 42))" }}>🚀 Tiện ích mới V5.3: Máy tính Đồ thị SAT Bluebook miễn phí · Ghép đôi bạn cùng lớp tiết kiệm 30k–40k/bạn · Gửi phiếu năng lực nhờ Ba/Mẹ mở gói</span>
        <div style={S.rowWrap(8)}>
          <button type="button" onClick={() => onNavigate("/may-tinh-do-thi")} style={S.btn("#eff6ff", "#1d4ed8", "1px solid #2563eb", "7px 12px", 9, 12)}>📈 Máy tính Đồ thị SAT Bluebook</button>
          <button type="button" disabled={busy === "duo"} onClick={async () => { setBusy("duo");
            try { const d = await fetchJsonV53("/api/v53/duo-match/create", { method: "POST", body: JSON.stringify({ courseKey: "tn", creatorName: "Bạn cùng lớp" }) }); await copySafeV53(d.zaloInviteText); toast.success("Đã tạo phòng Ghép Gói Đôi 24h!", "Đã sao chép link mời bạn Zalo."); onNavigate(d.invitePath); } catch (_errV605) { recordHandledCatchV605(_errV605); } finally { setBusy(""); }
          }} style={S.btn("#ecfdf5", "#047857", "1px solid #059669", "7px 12px", 9, 12)}>🤝 Ghép Gói Đôi Zalo (169k/bạn)</button>
          <button type="button" disabled={busy === "parent"} onClick={async () => { setBusy("parent");
            try { const r = await fetchJsonV53("/api/v53/parent-report/create", { method: "POST", body: JSON.stringify({ recommendedPkgKey: "combo_tn_hsca" }) }); await copySafeV53(r.zaloToParentText); toast.success("Đã tạo Phiếu Báo cáo gửi Ba/Mẹ!", "Đã chép sẵn lời nhắn Zalo lễ phép gửi Phụ huynh."); onNavigate(r.reportPath); } catch (_errV605) { recordHandledCatchV605(_errV605); } finally { setBusy(""); }
          }} style={S.btn("#f0f9ff", "#0369a1", "1px solid #0284c7", "7px 12px", 9, 12)}>👨‍👩‍👧 Tạo Phiếu gửi Zalo Ba/Mẹ</button>
        </div>
      </div>
    </div>); }
export function InlineVideoCasioToggleButtonV53({ active, onToggle, onNavigateGraphCalc }: { active: boolean; onToggle: () => void; onNavigateGraphCalc: () => void }) {
  return (<div style={S.rowWrap(8)}>
      <button type="button" onClick={onToggle} style={S.btn(active ? "#fbbf24" : "rgba(255,255,255,0.12)", active ? "#0f172a" : "#f8fafc", active ? "1.5px solid #fde047" : "1px solid rgba(255,255,255,0.28)", "6px 12px", 999, 12)}>
        {active ? "✖ Thu gọn Casio song song" : "🖩 Bấm Casio fx-580 / fx-880 song song với Video"}
      </button>
      <button type="button" onClick={onNavigateGraphCalc} style={S.btn("rgba(30,58,138,0.45)", "#bfdbfe", "1px solid rgba(147,197,253,0.45)", "6px 11px", 999, 11.5)}>📈 Đồ thị Bluebook</button>
    </div>); }
export function SideBySideCasioPanelV53() { const [model, setModel] = useState<"580" | "880">("580"); return (
    <div style={{ background: "#020617", border: "1px solid rgba(148,163,184,0.35)", borderRadius: 14, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap" as const, alignItems: "center", gap: 6 }}>
        <div style={{ display: "flex", gap: 6 }}>
          {(["580", "880"] as const).map((m) => <button key={m} type="button" onClick={() => setModel(m)} style={S.btn(model === m ? "#10b981" : "rgba(255,255,255,0.12)", model === m ? "#052e16" : "#e2e8f0", "none", "4px 10px", 7, 11.5)}>fx-{m === "580" ? "580VN X" : "880BTG"}</button>)}
        </div>
        <button type="button" onClick={() => openCasioDrawer({ model })} style={S.btn("transparent", "#cbd5e1", "1px solid rgba(255,255,255,0.25)", "4px 9px", 7, 11)}>Mở ngăn nổi</button>
      </div>
      <iframe title={`Casio fx-${model}`} src={`/casio-${model}/index.html?embed=seo`} style={{ width: "100%", height: 390, border: 0, borderRadius: 10, background: "#0f172a" }} />
    </div>); }
export function SameLessonTrapReelSectionV53({ questionId, lesson, onNavigate }: { questionId: number; lesson: string; onNavigate: (path: string) => void }) {
  const [items, setItems] = useState<any[]>([]); useEffect(() => { if (!questionId) return; let alive = true;
    fetchJsonV53(`/api/v53/trap-reel/${questionId}`).then((d) => { if (alive && Array.isArray(d?.items)) setItems(d.items); }).catch(() => {});
    return () => { alive = false; }; }, [questionId]); if (!items.length) return null; return (
    <section aria-label="Chuỗi lướt 5 câu bẫy cùng bài" style={{ ...S.hero("linear-gradient(135deg, #0f172a, #1e293b)"), flexDirection: "column", alignItems: "stretch" }}>
      <div style={{ ...S.rowWrap(8), justifyContent: "space-between", flexWrap: "wrap" as const }}>
        <div>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#fbbf24" }}>🎞️ CHUỖI LƯỚT NHANH 5 CÂU HAY BẪY CÙNG BÀI ({lesson})</span>
          <h2 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 900 }}>Lướt tiếp câu tiếp theo để nắm trọn mọi góc bẫy của chuyên đề này</h2>
        </div>
        <button type="button" onClick={() => onNavigate(items[0]!.path)} style={S.btn("#10b981", "#052e16", "none", "7px 14px", 999)}>▶ Lướt sang Câu bẫy kế tiếp →</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
        {items.map((it, idx) => (
          <a key={it.questionId} href={it.path} onClick={(e) => { e.preventDefault(); onNavigate(it.path); }} style={{ textDecoration: "none", color: "inherit", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(148,163,184,0.28)", borderRadius: 12, padding: "11px 12px", display: "flex", flexDirection: "column", gap: 5 }}>
            <span style={{ fontSize: 11, fontWeight: 850, color: "#6ee7b7" }}>#{idx + 1} · {it.levelLabel}</span>
            <span style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.4, color: "#f1f5f9" }}>{it.plainPreview}</span>
          </a>))}
      </div>
    </section>); }
