import { bytesToBase64 } from "./standalone/client-shim";

// TikZJax — tầng vẽ hình TikZ thứ hai cho bản xuất Word, chạy ngay trong
// trình duyệt của giáo viên: TeX biên dịch bằng WebAssembly
// (https://tikzjax.com) ra SVG rồi raster hoá sang PNG trên canvas để
// gửi về máy chủ nhúng vào .docx. Chỉ dùng cho những hình mà bộ vẽ TikZ
// tích hợp của app không dựng được; mọi lỗi (không có mạng tới CDN, TeX
// biên dịch lỗi, SVG không raster được, ảnh trống) đều trả về rỗng để
// luồng xuất rơi xuống tầng khung giữ chỗ “[Chưa có hình]” — tuyệt đối
// không gửi lên một ảnh sai/trống thay cho hình gốc.

export interface TikzPngResult {
  token: string;
  dataBase64: string;
  widthPx: number;
  heightPx: number;
}

const TIKZJAX_SCRIPT_URL = "https://tikzjax.com/v1/tikzjax.js";
let loadPromise: Promise<boolean> | null = null;

function loadTikZJax(): Promise<boolean> {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(() => resolve(false), 45_000);
    script.src = TIKZJAX_SCRIPT_URL;
    script.async = true;
    script.onload = () => { window.clearTimeout(timer); resolve(true); };
    script.onerror = () => { window.clearTimeout(timer); resolve(false); };
    document.head.appendChild(script);
  });
  return loadPromise;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  return bytesToBase64(new Uint8Array(buffer));
}

// Raster hoá một SVG (chuỗi) thành PNG bằng canvas; trả null khi ảnh
// trống (không có pixel nào hiện) hoặc trình duyệt từ chối vẽ.
async function svgTextToPng(svgText: string): Promise<{ dataBase64: string; widthPx: number; heightPx: number } | null> {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const svgEl = doc.querySelector("svg");
  if (!svgEl || doc.querySelector("parsererror")) return null;
  let width = Number(svgEl.getAttribute("width") ?? 0);
  let height = Number(svgEl.getAttribute("height") ?? 0);
  if (!width || !height) {
    const viewBox = (svgEl.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    width = viewBox[2] ?? 0;
    height = viewBox[3] ?? 0;
  }
  if (!width || !height) return null;
  const scale = Math.min(2, 1600 / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * Math.max(scale, 0.5)));
  const targetH = Math.max(1, Math.round(height * Math.max(scale, 0.5)));
  if (!svgEl.getAttribute("xmlns")) svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svgEl.setAttribute("width", String(targetW));
  svgEl.setAttribute("height", String(targetH));
  const serialized = new XMLSerializer().serializeToString(svgEl);
  const url = URL.createObjectURL(new Blob([serialized], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("svg load failed"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, targetW, targetH);
    // Chống ảnh trống: phải có đủ pixel hiện hình mới nhận.
    const sample = context.getImageData(0, 0, targetW, targetH).data;
    let visible = 0;
    for (let index = 3; index < sample.length; index += 16) {
      if ((sample[index] ?? 0) > 10) visible += 1;
    }
    if (visible < 40) return null;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return null;
    return { dataBase64: arrayBufferToBase64(await blob.arrayBuffer()), widthPx: targetW, heightPx: targetH };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Vẽ một loạt hình TikZ bằng TikZJax. Các <script type="text/tikz"> được
// đưa vào DOM TRƯỚC khi nạp thư viện (TikZJax xử lý các script có mặt lúc
// nó khởi động và thay chúng bằng SVG tại chỗ), sau đó chờ từng SVG xuất
// hiện. Hình nào quá hạn/không có SVG thì bỏ qua (giữ khung giữ chỗ).
export async function renderTikzFiguresPng(figures: { token: string; code: string }[]): Promise<TikzPngResult[]> {
  if (!figures.length) return [];
  const hosts = figures.map((figure) => {
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:-10000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;";
    host.setAttribute("aria-hidden", "true");
    const script = document.createElement("script");
    script.type = "text/tikz";
    script.textContent = figure.code.includes("\\begin{tikzpicture}")
      ? figure.code
      : `\\begin{tikzpicture}\n${figure.code}\n\\end{tikzpicture}`;
    host.appendChild(script);
    document.body.appendChild(host);
    return host;
  });
  try {
    const loaded = await loadTikZJax();
    if (!loaded) return [];
    const results: TikzPngResult[] = [];
    const deadline = Date.now() + 90_000;
    for (let index = 0; index < figures.length; index += 1) {
      const figure = figures[index];
      const host = hosts[index];
      if (!figure || !host) continue;
      let svgText: string | null = null;
      while (Date.now() < deadline) {
        const svg = host.querySelector("svg");
        if (svg) { svgText = new XMLSerializer().serializeToString(svg); break; }
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }
      if (!svgText) continue;
      const png = await svgTextToPng(svgText);
      if (png) results.push({ token: figure.token, ...png });
    }
    return results;
  } catch {
    return [];
  } finally {
    for (const host of hosts) host.remove();
  }
}
