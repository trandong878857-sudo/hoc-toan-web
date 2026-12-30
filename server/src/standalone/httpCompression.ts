// ==============================================================================
// Đợt 5.3 (B7): Nén HTTP (Brotli `br` > `gzip`) cho phản hồi JSON của `/actions` & `/api/action/*`.
// - Bỏ qua phản hồi nhỏ (< 1024 byte), lỗi/không có body, đã nén sẵn hoặc không phải JSON.
// - Luôn bảo toàn nguyên vẹn toàn bộ headers (kể cả nhiều dòng Set-Cookie) và gắn `Vary: Accept-Encoding`.
// ==============================================================================
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";

const MIN_COMPRESS_BYTES = 1024;

export function selectPreferredEncoding(acceptEncodingHeader: string | null): "br" | "gzip" | null {
  if (!acceptEncodingHeader) return null;
  const raw = acceptEncodingHeader.toLowerCase();
  const hasBr = /(?:^|[,\s])br(?:\s*;|\s*,|$)/.test(raw) && !/\bbr\s*;\s*q\s*=\s*0(?:\.0+)?\b/.test(raw);
  if (hasBr) return "br";
  const hasGzip = /(?:^|[,\s])gzip(?:\s*;|\s*,|$)/.test(raw) && !/\bgzip\s*;\s*q\s*=\s*0(?:\.0+)?\b/.test(raw);
  if (hasGzip) return "gzip";
  return null;
}

export async function compressJsonResponseIfAccepted(req: Request, res: Response): Promise<Response> {
  if (!res || res.body === null) return res;
  if (res.headers.has("content-encoding")) return res;
  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.includes("application/json")) return res;

  const encoding = selectPreferredEncoding(req.headers.get("accept-encoding"));
  if (!encoding) return res;

  const rawBytes = new Uint8Array(await res.arrayBuffer());
  if (rawBytes.byteLength < MIN_COMPRESS_BYTES) {
    const outHeaders = new Headers(res.headers);
    const existingVary = outHeaders.get("vary");
    if (!existingVary || !existingVary.toLowerCase().includes("accept-encoding")) {
      outHeaders.set("vary", existingVary ? `${existingVary}, Accept-Encoding` : "Accept-Encoding");
    }
    return new Response(rawBytes, { status: res.status, statusText: res.statusText, headers: outHeaders });
  }

  let compressed: Buffer;
  try {
    if (encoding === "br") {
      compressed = brotliCompressSync(rawBytes, {
        params: {
          [zlibConstants.BROTLI_PARAM_QUALITY]: 4, // cân bằng tốc độ CPU (< 2ms) và tỉ lệ nén JSON (~4x)
          [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
        },
      });
    } else {
      compressed = gzipSync(rawBytes, { level: 6 });
    }
  } catch {
    return new Response(rawBytes, { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) });
  }

  // Chỉ dùng bản nén nếu thực sự nhỏ hơn bản gốc
  if (compressed.byteLength >= rawBytes.byteLength) {
    return new Response(rawBytes, { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) });
  }

  const outHeaders = new Headers(res.headers);
  outHeaders.set("content-encoding", encoding);
  outHeaders.set("content-length", String(compressed.byteLength));
  const existingVary = outHeaders.get("vary");
  if (!existingVary || !existingVary.toLowerCase().includes("accept-encoding")) {
    outHeaders.set("vary", existingVary ? `${existingVary}, Accept-Encoding` : "Accept-Encoding");
  }
  return new Response(new Uint8Array(compressed.buffer, compressed.byteOffset, compressed.byteLength) as any, {
    status: res.status,
    statusText: res.statusText,
    headers: outHeaders,
  });
}
