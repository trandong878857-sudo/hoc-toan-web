import { open } from "node:fs/promises"; const CHUNK_BYTES = 64 * 1024; const MAX_REASONABLE_DURATION_SEC = 24 * 3600;
function readUInt32BE(buf: Uint8Array, offset: number): number { return (((buf[offset]! << 24) >>> 0) + (buf[offset + 1]! << 16) + (buf[offset + 2]! << 8) +
    buf[offset + 3]!); }
function readUInt64BEAsNumber(buf: Uint8Array, offset: number): number { const hi = readUInt32BE(buf, offset); const lo = readUInt32BE(buf, offset + 4);
  return hi * 4294967296 + lo; }
function readFourCC(buf: Uint8Array, offset: number): string { return String.fromCharCode(buf[offset]!, buf[offset + 1]!, buf[offset + 2]!, buf[offset + 3]!,);
}
export function parseMvhdBoxAt(buf: Uint8Array, boxStart: number, boxLimit: number): number | null {
  if (boxStart < 0 || boxStart + 28 > boxLimit || boxStart + 28 > buf.length) return null; if (readFourCC(buf, boxStart + 4) !== "mvhd") return null;
  const size32 = readUInt32BE(buf, boxStart); let headerSize = 8; let declaredSize = size32; if (size32 === 1) { if (boxStart + 16 > boxLimit) return null;
    declaredSize = readUInt64BEAsNumber(buf, boxStart + 8); headerSize = 16; } else if (size32 === 0) { declaredSize = boxLimit - boxStart; }
  const versionOffset = boxStart + headerSize; if (versionOffset + 4 > boxLimit) return null; const version = buf[versionOffset]!;
  const flag0 = buf[versionOffset + 1]!; const flag1 = buf[versionOffset + 2]!; const flag2 = buf[versionOffset + 3]!;
  if ((version !== 0 && version !== 1) || flag0 !== 0 || flag1 !== 0 || flag2 !== 0) { return null; }
  if (version === 0) { if (declaredSize < 28 || declaredSize > 4096) return null; const timescaleOffset = versionOffset + 4 + 8;
    const durationOffset = timescaleOffset + 4; if (durationOffset + 4 > boxLimit) return null; const timescale = readUInt32BE(buf, timescaleOffset);
    const duration = readUInt32BE(buf, durationOffset); if (!Number.isFinite(timescale) || timescale <= 0 || timescale > 10_000_000) return null;
    if (!Number.isFinite(duration) || duration <= 0 || duration === 0xffffffff) return null; const sec = duration / timescale;
    if (!Number.isFinite(sec) || sec <= 0 || sec > MAX_REASONABLE_DURATION_SEC) return null; return Math.max(1, Math.round(sec)); }
  if (declaredSize < 40 || declaredSize > 4096) return null; const timescaleOffset = versionOffset + 4 + 16; const durationOffset = timescaleOffset + 4;
  if (durationOffset + 8 > boxLimit) return null; const timescale = readUInt32BE(buf, timescaleOffset);
  const duration = readUInt64BEAsNumber(buf, durationOffset); if (!Number.isFinite(timescale) || timescale <= 0 || timescale > 10_000_000) return null;
  if (!Number.isFinite(duration) || duration <= 0) return null; const sec = duration / timescale;
  if (!Number.isFinite(sec) || sec <= 0 || sec > MAX_REASONABLE_DURATION_SEC) return null; return Math.max(1, Math.round(sec)); }
function parseMoovChildren(buf: Uint8Array, start: number, end: number): number | null { let cursor = start; let guard = 0;
  while (cursor + 8 <= end && guard < 128) { guard += 1; const size32 = readUInt32BE(buf, cursor); const type = readFourCC(buf, cursor + 4);
    let boxSize = size32; let headerSize = 8; if (size32 === 1) { if (cursor + 16 > end) break; boxSize = readUInt64BEAsNumber(buf, cursor + 8);
      headerSize = 16; } else if (size32 === 0) { boxSize = end - cursor; }
    if (boxSize < headerSize) break; const nextCursor = Math.min(end, cursor + boxSize); if (type === "mvhd") {
      const sec = parseMvhdBoxAt(buf, cursor, nextCursor); if (sec !== null) return sec; }
    if (nextCursor <= cursor) break; cursor = nextCursor; }
  return null; }
function parseTopLevelBoxes(buf: Uint8Array): number | null { let cursor = 0; let guard = 0; while (cursor + 8 <= buf.length && guard < 64) { guard += 1;
    const size32 = readUInt32BE(buf, cursor); const type = readFourCC(buf, cursor + 4); let boxSize = size32; let headerSize = 8; if (size32 === 1) {
      if (cursor + 16 > buf.length) break; boxSize = readUInt64BEAsNumber(buf, cursor + 8); headerSize = 16; } else if (size32 === 0) {
      boxSize = buf.length - cursor; }
    if (boxSize < headerSize) break; if (type === "moov") { const moovEnd = Math.min(buf.length, cursor + boxSize);
      const sec = parseMoovChildren(buf, cursor + headerSize, moovEnd); if (sec !== null) return sec; }
    if (cursor + boxSize > buf.length) break; cursor += boxSize; }
  return null; }
function scanBufferForMoovOrMvhd(buf: Uint8Array): number | null { for (let i = 4; i + 12 <= buf.length; i++) { if (buf[i] === 0x6d && buf[i + 1] === 0x6f &&
      buf[i + 2] === 0x6f && buf[i + 3] === 0x76) { const boxStart = i - 4; const size32 = readUInt32BE(buf, boxStart); let headerSize = 8;
      let boxSize = size32; if (size32 === 1 && boxStart + 16 <= buf.length) { headerSize = 16; boxSize = readUInt64BEAsNumber(buf, boxStart + 8);
      } else if (size32 === 0) { boxSize = buf.length - boxStart; }
      if (boxSize >= 36) { const moovEnd = Math.min(buf.length, boxStart + boxSize); const sec = parseMoovChildren(buf, boxStart + headerSize, moovEnd);
        if (sec !== null) return sec; } } }
  for (let i = 4; i + 24 <= buf.length; i++) { if (buf[i] === 0x6d && buf[i + 1] === 0x76 && buf[i + 2] === 0x68 && buf[i + 3] === 0x64) {
      const boxStart = i - 4; const sec = parseMvhdBoxAt(buf, boxStart, buf.length); if (sec !== null) return sec; } }
  return null; }
export function parseMp4DurationFromBuffers(headBuf: Uint8Array, tailBuf?: Uint8Array | null,): number | null { if (headBuf && headBuf.length >= 28) {
    const fromTop = parseTopLevelBoxes(headBuf); if (fromTop !== null) return fromTop; const fromHeadScan = scanBufferForMoovOrMvhd(headBuf);
    if (fromHeadScan !== null) return fromHeadScan; }
  if (tailBuf && tailBuf.length >= 28) { const fromTail = scanBufferForMoovOrMvhd(tailBuf); if (fromTail !== null) return fromTail; }
  return null; }
export async function readMp4DurationSec(filePath: string,): Promise<{ durationSec: number | null; bytesRead: number }> {
  let fh: Awaited<ReturnType<typeof open>> | null = null; let totalRead = 0; try { fh = await open(filePath, "r"); const st = await fh.stat();
    const fileSize = Number(st.size ?? 0); if (!Number.isFinite(fileSize) || fileSize < 28) { return { durationSec: null, bytesRead: 0 }; }
    const headLen = Math.min(CHUNK_BYTES, fileSize); const headBuf = new Uint8Array(headLen); const headRes = await fh.read(headBuf, 0, headLen, 0);
    totalRead += headRes.bytesRead; const headSlice = headBuf.subarray(0, headRes.bytesRead); const headDur = parseMp4DurationFromBuffers(headSlice, null);
    if (headDur !== null) { return { durationSec: headDur, bytesRead: totalRead }; }
    if (fileSize <= CHUNK_BYTES) { return { durationSec: null, bytesRead: totalRead }; }
    const tailOffset = Math.max(0, fileSize - CHUNK_BYTES); const tailLen = Math.min(CHUNK_BYTES, fileSize - tailOffset);
    const tailBuf = new Uint8Array(tailLen); const tailRes = await fh.read(tailBuf, 0, tailLen, tailOffset); totalRead += tailRes.bytesRead;
    const tailSlice = tailBuf.subarray(0, tailRes.bytesRead); const tailDur = parseMp4DurationFromBuffers(new Uint8Array(0), tailSlice);
    return { durationSec: tailDur, bytesRead: totalRead }; } catch { return { durationSec: null, bytesRead: totalRead }; } finally { if (fh) {
      await fh.close().catch(() => undefined); } } }
