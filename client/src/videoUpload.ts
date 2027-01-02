import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import { fileToBase64 } from "./standalone/client-shim"; import { api } from "./api"; export const VIDEO_CHUNK_BYTES = 1_500_000;
export const MAX_VIDEO_BYTES = 90 * 1024 * 1024;
export const VIDEO_TOO_BIG_MESSAGE = "Tệp vượt quá 90 MB dung lượng (không phải 90 phút). Với video dài hoặc nặng hơn, hãy tải lên YouTube/Vimeo rồi dán liên kết ở ô bên dưới — phía liên kết không giới hạn thời lượng.";
export const VIDEO_FORMAT_MESSAGE = "Chỉ nhận video MP4 hoặc WebM — file MOV không phát được trên trình duyệt, hãy chuyển sang MP4 rồi tải lại.";
function assertVideoFormat(file: File): void { const name = file.name.toLowerCase();
  if (file.type === "video/quicktime" || name.endsWith(".mov") || name.endsWith(".qt")) throw new Error(VIDEO_FORMAT_MESSAGE); }
export async function uploadVideoFile(file: File, onProgress?: (sentBytes: number, totalBytes: number) => void): Promise<string> { assertVideoFormat(file);
  const chunkCount = Math.max(1, Math.ceil(file.size / VIDEO_CHUNK_BYTES));
  const { uploadId } = await api.beginVideoUpload({ mimeType: file.type, fileName: file.name, totalSize: file.size, chunkCount }); try {
    for (let index = 0; index < chunkCount; index += 1) { const start = index * VIDEO_CHUNK_BYTES;
      const slice = file.slice(start, Math.min(file.size, start + VIDEO_CHUNK_BYTES), file.type); const encoded = await fileToBase64(slice);
      await api.uploadVideoChunk({ uploadId, index, dataBase64: encoded.dataBase64 }); onProgress?.(Math.min(file.size, start + VIDEO_CHUNK_BYTES), file.size);
    }
    await api.completeVideoUpload({ uploadId }); return uploadId; } catch { try { await api.cancelVideoUpload({ uploadId }); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    throw new Error("Tải video lên bị gián đoạn giữa chừng nên chưa lưu được video nào. Hãy kiểm tra kết nối mạng rồi thử tải lại; nếu vẫn lỗi, hãy nén video xuống nhẹ hơn hoặc tải lên YouTube/Vimeo rồi dán liên kết.");
  } }
