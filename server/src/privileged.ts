import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { deflateRawSync } from "node:zlib";
import { definePrivilegedContracts, definePrivilegedHandlers, z } from "./standalone/shim";
import { AI_TEXT_ATTEMPT_TIMEOUT_MS, AI_VISION_ATTEMPT_TIMEOUT_MS } from "./aiRouter";

// CRC32 (đa thức ZIP chuẩn) cho bộ đóng gói .docx.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Kích thước pixel của một file hình từ header của nó (0 khi không đọc
// được): PNG IHDR, GIF logical screen, JPEG khung SOF, WEBP VP8X.
function imageSizePx(bytes: Buffer): { widthPx: number; heightPx: number } {
  try {
    if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      return { widthPx: bytes.readUInt32BE(16), heightPx: bytes.readUInt32BE(20) };
    }
    if (bytes.length >= 10 && bytes.subarray(0, 4).toString("latin1") === "GIF8") {
      return { widthPx: bytes.readUInt16LE(6), heightPx: bytes.readUInt16LE(8) };
    }
    if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) { offset += 1; continue; }
        const marker = bytes[offset + 1] ?? 0;
        if (marker === 0xc0 || marker === 0xc2) {
          return { widthPx: bytes.readUInt16BE(offset + 7), heightPx: bytes.readUInt16BE(offset + 5) };
        }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { offset += 2; continue; }
        const segmentLength = bytes.readUInt16BE(offset + 2);
        if (segmentLength < 2) break;
        offset += 2 + segmentLength;
      }
    }
    if (bytes.length >= 30 && bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP" && bytes.subarray(12, 16).toString("latin1") === "VP8X") {
      const width = (bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16);
      const height = (bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16);
      return { widthPx: width + 1, heightPx: height + 1 };
    }
  } catch {
    // Header lạ: trả 0 để phía action dùng khung mặc định.
  }
  return { widthPx: 0, heightPx: 0 };
}

// Host-side capabilities that action code cannot do itself: turning an
// uploaded PDF into page images (poppler's pdftoppm) so the model can read
// the questions printed in it.
export const Privileged = definePrivilegedContracts({
  rasterizePdf: {
    request: z.object({
      pdfDataBase64: z.string().min(100).max(30_000_000),
      maxPages: z.number().int().min(1).max(30),
    }),
    response: z.object({
      pageCount: z.number().int().min(0),
      pages: z.array(z.object({
        dataBase64: z.string(),
        mimeType: z.literal("image/png"),
        // Lớp chữ trích từ chính trang đó bằng pdftotext (rỗng nếu trang là
        // ảnh scan không có lớp chữ) — luồng PDF từng trang dùng text này
        // thay cho ảnh khi trang có chữ, để mỗi lượt gọi Gemini nhẹ hơn.
        text: z.string(),
      })),
    }),
    timeoutMs: 120_000,
  },
  // Một lượt gọi Google Gemini API (generateContent) bằng đúng một API key
  // do giáo viên cung cấp. Việc xoay vòng key / thử key khác khi 429 nằm ở
  // phía action; contract này chỉ thực hiện một HTTP call và trả trạng thái
  // + nội dung text, KHÔNG ghi log và không đưa key vào bất kỳ thông điệp
  // lỗi nào.
  callGemini: {
    request: z.object({
      apiKey: z.string().min(10).max(300),
      model: z.string().min(3).max(80),
      prompt: z.string().min(1).max(400_000),
      images: z.array(z.object({
        dataBase64: z.string().max(20_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"]),
      })).max(4).default([]),
      // JSON Schema (đã rút gọn về tập Gemini chấp nhận) cho đầu ra có cấu
      // trúc; rỗng = chỉ ép kiểu JSON thuần.
      responseSchemaJson: z.string().max(80_000).optional(),
      // Giới hạn token đầu ra + temperature CHỈ dành cho lượt probe kiểm
      // key: probe chỉ cần một mẩu JSON rất ngắn, nên cắt token xuống mức
      // nhỏ và temperature 0 để Gemini trả lời trong vài giây, nằm chắc
      // trong ngân sách 30 giây của daemon. Không truyền = giữ hành vi cũ
      // (65.536 token) cho trợ lý giáo viên và Cách 1, vốn cần trả lời đầy
      // đủ.
      maxOutputTokens: z.number().int().min(1).max(65_536).optional(),
      temperature: z.number().min(0).max(2).optional(),
      // Ngân sách thời gian (mili-giây) cho riêng lượt fetch này, do phía
      // action tính theo hạn chót chung của cả request. Trần cứng 28 giây
      // vì daemon của nền tảng cắt MỌI action request ở 30 giây: trước đây
      // fetch để chờ tới 110 giây nên một model trả lời chậm (điển hình:
      // model miễn phí của OpenRouter lúc quá tải) khiến request bị daemon
      // giết giữa chừng và client chỉ nhận HTTP 500 thân rỗng ("action
      // analyzeQuestionSource failed: 500", mất sạch lý do thật). Nay fetch
      // tự cắt trong ngân sách, handler TRẢ VỀ kết quả lỗi đã phân loại
      // (timeout) để phía action kịp dừng chuỗi hãng và trả lý do có cấu
      // trúc cho giáo viên trong cùng request.
      timeoutMs: z.number().int().min(1_000).max(300_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      // HTTP status của Google; 0 = lỗi mạng/không có phản hồi dùng được.
      status: z.number().int().min(0).max(999),
      text: z.string().max(4_000_000),
      error: z.string().max(600),
    }),
    timeoutMs: 120_000,
  },
  // Một lượt gọi Groq API (chuẩn tương thích OpenAI:
  // POST https://api.groq.com/openai/v1/chat/completions, Bearer key) bằng
  // đúng một API key do giáo viên cung cấp — đường DỰ PHÒNG sau Gemini.
  // Việc xoay vòng key / chuyển hãng nằm ở phía action; contract này chỉ
  // thực hiện một HTTP call và trả trạng thái + nội dung text, KHÔNG ghi
  // log và không đưa key vào bất kỳ thông điệp lỗi nào. Đầu ra luôn ép
  // JSON (response_format json_object); schema (nếu có) được phía action
  // nhúng vào prompt và đầu ra vẫn được kiểm chứng lại bằng Zod.
  callGroq: {
    request: z.object({
      apiKey: z.string().min(10).max(300),
      model: z.string().min(3).max(80),
      prompt: z.string().min(1).max(400_000),
      images: z.array(z.object({
        dataBase64: z.string().max(20_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"]),
      })).max(4).default([]),
      // JSON Schema cho đầu ra có cấu trúc; phía action nhúng vào prompt
      // (Groq ở chế độ json_object không nhận schema riêng). Nhận vào để
      // chữ ký gọi giống callGemini; handler không dùng trực tiếp.
      responseSchemaJson: z.string().max(80_000).optional(),
      // Ngân sách fetch của riêng lượt gọi này — xem ghi chú ở callGemini.
      timeoutMs: z.number().int().min(1_000).max(300_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      // HTTP status của Groq; 0 = lỗi mạng/không có phản hồi dùng được.
      status: z.number().int().min(0).max(999),
      text: z.string().max(4_000_000),
      error: z.string().max(600),
    }),
    timeoutMs: 120_000,
  },
  // Một lượt gọi OpenRouter API (chuẩn tương thích OpenAI:
  // POST https://openrouter.ai/api/v1/chat/completions, Bearer key, kèm
  // header định danh app X-OpenRouter-Title) bằng đúng một API key do
  // giáo viên cung cấp — đường DỰ PHÒNG CUỐI sau Gemini → Groq. Cùng
  // nguyên tắc với callGroq: contract chỉ thực hiện một HTTP call và trả
  // trạng thái + nội dung text, KHÔNG ghi log và không đưa key vào bất
  // kỳ thông điệp lỗi nào. Đầu ra luôn ép JSON (response_format
  // json_object); schema (nếu có) được phía action nhúng vào prompt và
  // đầu ra vẫn được kiểm chứng lại bằng Zod. Model id của OpenRouter dài
  // hơn của Groq (dạng "nhà/model:free") nên trần độ dài để 160.
  callOpenRouter: {
    request: z.object({
      apiKey: z.string().min(10).max(300),
      model: z.string().min(3).max(160),
      prompt: z.string().min(1).max(400_000),
      images: z.array(z.object({
        dataBase64: z.string().max(20_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"]),
      })).max(4).default([]),
      // JSON Schema cho đầu ra có cấu trúc; phía action nhúng vào prompt
      // (chế độ json_object không nhận schema riêng). Nhận vào để chữ ký
      // gọi giống callGemini/callGroq; handler không dùng trực tiếp.
      responseSchemaJson: z.string().max(80_000).optional(),
      // Ngân sách fetch của riêng lượt gọi này — xem ghi chú ở callGemini.
      timeoutMs: z.number().int().min(1_000).max(300_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      // HTTP status của OpenRouter; 0 = lỗi mạng/không có phản hồi dùng được.
      status: z.number().int().min(0).max(999),
      text: z.string().max(4_000_000),
      error: z.string().max(600),
    }),
    timeoutMs: 120_000,
  },
  // Một lượt gọi AI qua FreeLLMAPI — router tự host trên chính máy chủ
  // này (container freellmapi, cổng 3001, chỉ nghe nội bộ), gom các key
  // miễn phí của nhiều hãng sau một đầu API chuẩn OpenAI duy nhất
  // (POST {baseUrl}/chat/completions, body giống OpenRouter). baseUrl
  // mặc định là "http://freellmapi:3001/v1" (tên dịch vụ Docker trong
  // mạng nội bộ); giáo viên đổi được trong Cài đặt AI. apiKey là key
  // thống nhất của FreeLLMAPI (bắt đầu bằng "freellmapi-"); model
  // "auto" để router tự chọn model tốt nhất trong kho key, "fusion" để
  // nhiều model trả lời song song rồi có giám khảo chấm. Contract này
  // chỉ thực hiện một HTTP call và trả trạng thái + nội dung text,
  // KHÔNG ghi log và không đưa key vào bất kỳ thông điệp lỗi nào.
  callFreeLLMAPI: {
    request: z.object({
      baseUrl: z.string().min(10).max(500),
      apiKey: z.string().min(20).max(200),
      model: z.string().min(1).max(160),
      prompt: z.string().min(1).max(1_000_000),
      images: z.array(z.object({ dataBase64: z.string().min(1).max(30_000_000), mimeType: z.string().min(1).max(120) })).max(30),
      responseSchemaJson: z.string().max(100_000).optional(),
      // Ngân sách fetch của riêng lượt gọi này — xem ghi chú ở callGemini.
      timeoutMs: z.number().int().min(1_000).max(300_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      // HTTP status của FreeLLMAPI; 0 = lỗi mạng/không có phản hồi dùng được.
      status: z.number().int().min(0).max(999),
      text: z.string().max(4_000_000),
      error: z.string().max(600),
    }),
    timeoutMs: 120_000,
  },
  // Kiểm tra key thống nhất của FreeLLMAPI: GET {baseUrl}/models với
  // header Authorization Bearer — router trả 200 + JSON { data: [...] }
  // khi key hợp lệ, 401 khi key sai. Dùng cho probe-before-save khi
  // thêm key và nút "Kiểm tra" trong Cài đặt AI. Contract này KHÔNG ghi
  // log và không đưa key vào bất kỳ thông điệp lỗi nào.
  checkFreeLLMAPIKey: {
    request: z.object({
      baseUrl: z.string().min(10).max(500),
      apiKey: z.string().min(20).max(200),
      // Ngân sách fetch cho riêng lượt kiểm tra này — router chạy trên
      // chính máy chủ nên thường trả lời trong vài giây; trần 15 giây.
      timeoutMs: z.number().int().min(1_000).max(15_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      // HTTP status của FreeLLMAPI; 0 = không kết nối được / không có
      // phản hồi dùng được.
      status: z.number().int().min(0).max(999),
      error: z.string().max(600),
    }),
    timeoutMs: 30_000,
  },
  // Kiểm tra sức khỏe cầu nối "Gemini Web (Pro)" chạy trên máy giáo
  // viên: GET <bridgeUrl>/health → { ok: true, loggedIn: true/false }
  // (hợp đồng cầu nối cố định trong file gemini-web-bridge.mjs;
  // loggedIn=false khi profile Chromium đã văng ra trang đăng nhập
  // Google). Contract này KHÔNG gửi Bridge Secret (endpoint /health
  // không cần secret) và không ghi log. bridgeUrl do giáo viên tự nhập
  // trong Cài đặt AI (thường là địa chỉ tunnel trỏ về máy của giáo
  // viên); phía action đã kiểm tra dạng URL trước khi gọi.
  callGeminiWebHealth: {
    request: z.object({
      bridgeUrl: z.string().min(8).max(500),
      // Ngân sách fetch cho riêng lượt kiểm tra này — cầu nối chạy trên
      // máy giáo viên nên thường trả lời trong vài giây; trần 15 giây.
      timeoutMs: z.number().int().min(1_000).max(15_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      loggedIn: z.boolean(),
      // HTTP status của cầu nối; 0 = không kết nối được / không có phản
      // hồi dùng được.
      status: z.number().int().min(0).max(999),
      error: z.string().max(600),
    }),
    timeoutMs: 30_000,
  },
  // Một lượt hỏi qua cầu nối "Gemini Web (Pro)": POST <bridgeUrl>/ask
  // với header X-Bridge-Secret và body { prompt } → { ok: true, text }
  // hoặc { ok: false, error } (hợp đồng cầu nối cố định; mỗi lần gọi
  // cầu nối mở đoạn chat mới nên các task không lẫn ngữ cảnh). Cầu nối
  // tự lái khung chat gemini.google.com bằng tài khoản Google có gói
  // Gemini Pro của giáo viên — app không chạy trình duyệt, không giữ
  // cookie Google. Ngân sách fetch TỐI ĐA 300 giây (5 phút — bằng
  // ANSWER_TIMEOUT 360 giây của cầu nối, chừa biên cho phía cầu nối):
  // khung chat web trả một trang đề mất 40–90 giây, có trang dài vượt
  // 120 giây (đo thật 01/12/2026). Ưu tiên tuyệt đối cầu nối: chừng
  // nào còn thời gian thì thử lại cầu nối, chỉ rơi xuống hãng API
  // tiếp theo khi cầu nối không dùng được. Secret
  // KHÔNG bao giờ xuất hiện trong thông điệp lỗi trả về.
  callGeminiWebAsk: {
    request: z.object({
      bridgeUrl: z.string().min(8).max(500),
      secret: z.string().min(1).max(300),
      prompt: z.string().min(1).max(400_000),
      timeoutMs: z.number().int().min(1_000).max(300_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      // HTTP status của cầu nối; 0 = không kết nối được / timeout.
      status: z.number().int().min(0).max(999),
      text: z.string().max(4_000_000),
      error: z.string().max(600),
    }),
    timeoutMs: 300_000,
  },
  // Tải các file hình của ngân hàng đề (URL blob) để nhúng vào bản Word:
  // trả bytes + định dạng nhận diện theo magic bytes + kích thước pixel
  // (PNG/GIF/JPEG/WEBP) để phía action tính đúng khung hình trong .docx.
  // Hình không tải được / không nhận diện được thì ok=false — phía action
  // ghi chú hình thiếu vào file Word, không chèn hình sai.
  fetchImages: {
    request: z.object({
      urls: z.array(z.string().min(8).max(2000)).max(60),
    }),
    response: z.object({
      results: z.array(z.object({
        ok: z.boolean(),
        dataBase64: z.string(),
        ext: z.string(),
        widthPx: z.number().int().min(0),
        heightPx: z.number().int().min(0),
      })),
    }),
    timeoutMs: 120_000,
  },
  // Raster hoá một file SVG (hình TikZ do bộ vẽ của app dựng) thành PNG
  // bằng LibreOffice headless để nhúng vào bản Word — Word không hiển
  // thị SVG thuần một cách đáng tin ở mọi phiên bản, PNG thì luôn được.
  // SVG được phóng gấp đôi kích thước gốc (viewBox giữ nguyên) để bản
  // in không bị mờ. Thất bại → ok=false, phía action chèn khung giữ chỗ.
  svgToPng: {
    request: z.object({
      svg: z.string().min(20).max(400_000),
    }),
    response: z.object({
      ok: z.boolean(),
      dataBase64: z.string(),
      widthPx: z.number().int().min(0),
      heightPx: z.number().int().min(0),
    }),
    timeoutMs: 90_000,
  },
  // Raster hoá HÀNG LOẠT SVG thành PNG trong MỘT lần chạy LibreOffice
  // duy nhất (soffice nhận nhiều file đầu vào trong một lệnh): dùng cho
  // ảnh xem trước của các công thức MathType khi xuất Word — một đề có
  // hàng chục công thức phân biệt, chạy mỗi công thức một tiến trình
  // LibreOffice riêng sẽ tốn hàng chục giây và có thể vượt ngân sách
  // thời gian của action. Từng mục hỏng (thiếu file PNG đầu ra) trả
  // ok=false riêng, phía action hạ riêng công thức đó xuống OMML.
  svgsToPng: {
    request: z.object({
      items: z.array(z.object({
        token: z.string().min(1).max(60),
        svg: z.string().min(20).max(400_000),
      })).min(1).max(300),
    }),
    response: z.object({
      results: z.array(z.object({
        token: z.string(),
        ok: z.boolean(),
        dataBase64: z.string(),
        widthPx: z.number().int().min(0),
        heightPx: z.number().int().min(0),
      })),
    }),
    timeoutMs: 120_000,
  },
  // Đóng gói các phần của một file .docx (ZIP OOXML) thành file hoàn
  // chỉnh: phần chữ truyền bằng content (UTF-8), phần nhị phân (OLE
  // MathType, file hình) truyền bằng dataBase64. Nén deflate + CRC32
  // thuần bằng node:zlib tại tầng host.
  packageDocx: {
    request: z.object({
      parts: z.array(z.object({
        name: z.string().min(1).max(120),
        content: z.string().max(4_000_000).optional(),
        dataBase64: z.string().max(40_000_000).optional(),
      })).min(1).max(950),
    }),
    response: z.object({
      docxBase64: z.string(),
    }),
    timeoutMs: 120_000,
  },
  // Chuyển một tài liệu HTML bản in (công thức/hình đã kết xuất thành file
  // SVG riêng, HTML chỉ tham chiếu bằng <img>) thành PDF bằng LibreOffice
  // headless. Từng là đường ra PDF của đề thi; từ 30/11/2026 đề thi xuất
  // PDF bằng texToPdf (biên dịch LaTeX thật) — contract này giữ lại cho
  // nhu cầu HTML → PDF khác nếu có.
  htmlToPdf: {
    request: z.object({
      html: z.string().min(20).max(4_000_000),
      files: z.array(z.object({ name: z.string().min(1).max(80), content: z.string().max(400_000) })).max(800),
      remoteImages: z.array(z.object({ token: z.string().min(1).max(40), url: z.string().min(8).max(2000) })).max(60),
    }),
    response: z.object({
      pdfBase64: z.string(),
      pageCount: z.number().int().min(0),
    }),
    timeoutMs: 180_000,
  },
  // Biên dịch một tài liệu LaTeX hoàn chỉnh thành PDF bằng pdflatex trên
  // máy chủ — đường ra PDF của đề thi (thay bộ vẽ lại TikZ bằng HTML +
  // LibreOffice). Dùng pdflatex vì preamble của app dùng gói vietnam
  // (vntex, mã T5): xelatex với preamble này làm mất ký tự tiếng Việt
  // (72 ký tự thiếu trong file thử, kiểm chứng 30/11/2026), còn pdflatex
  // ra đủ dấu. -no-shell-escape: tắt hoàn toàn \write18; file .tex do
  // app tự sinh từ ngân hàng câu hỏi, không phải mã LaTeX tự do.
  texToPdf: {
    request: z.object({
      tex: z.string().min(20).max(4_000_000),
    }),
    response: z.object({
      pdfBase64: z.string(),
      pageCount: z.number().int().min(0),
    }),
    timeoutMs: 180_000,
  },
  // Bien dich mot hinh TikZ don le thanh anh PNG bang pdflatex that +
  // pdftoppm — duong ra hinh anh cho de thi (thay bo ve lai SVG tren
  // trinh duyet, von chiu thua ellipse/arc/scope/pha mau/tkz-tab).
  // tex la tai lieu standalone day du do phia action dung tu ma TikZ
  // goc. -no-shell-escape: tat hoan toan \write18. Chi 1 luot pdflatex
  // vi hinh don khong co tham chieu cheo; pdftoppm -r 300 de anh net
  // tren dien thoai. Loi bien dich -> throw, phia action tra url null
  // de giao dien quay lai bo ve SVG/ghi chu cu, khong bao gio hien anh sai.
  tikzToPng: {
    request: z.object({
      tex: z.string().min(20).max(100_000),
    }),
    response: z.object({
      pngBase64: z.string(),
      widthPx: z.number().int().min(0),
      heightPx: z.number().int().min(0),
    }),
    timeoutMs: 60_000,
  },
});

const run = promisify(execFile);

// Giới hạn số lượt pdflatex TikZ chạy đồng thời (máy chủ 2 CPU): một trang
// đề có 100+ hình, mỗi hình gọi getTikzImage một lượt — không giới hạn thì
// hàng trăm tiến trình pdflatex tranh CPU và cùng chạm timeout 30s (207
// lỗi trong 3 phút khi kiểm trình duyệt bộ CD ngày 07/12, trong khi biên
// dịch từng hình một đều thành công). Hàng đợi vào trước ra trước; mỗi lượt
// chỉ chiếm khe trong lúc biên dịch thật, không tính lúc chờ blob.
const TIKZ_MAX_CONCURRENT = 2;
let tikzRunning = 0;
const tikzWaiters: Array<() => void> = [];
async function acquireTikzSlot(): Promise<void> {
  if (tikzRunning < TIKZ_MAX_CONCURRENT) { tikzRunning++; return; }
  await new Promise<void>((resolve) => tikzWaiters.push(resolve));
}
function releaseTikzSlot(): void {
  tikzRunning--;
  const next = tikzWaiters.shift();
  if (next) { tikzRunning++; next(); }
}

// Trích tối đa vài khối lỗi "!" từ log pdflatex để báo cho giáo viên biết
// vì sao đề biên dịch hỏng (gói thiếu, lệnh lạ...), thay vì chỉ báo chung.
function texErrorExcerpt(log: string): string {
  const lines = log.split("\n");
  const blocks: string[] = [];
  for (let i = 0; i < lines.length && blocks.length < 4; i++) {
    const line = lines[i] ?? "";
    if (line.startsWith("! ")) {
      blocks.push([line, lines[i + 1] ?? "", lines[i + 2] ?? ""].join(" ").replace(/\s+/g, " ").trim());
    }
  }
  return blocks.join(" | ").slice(0, 1500);
}

function texErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 500);
}

// Phóng kích thước khai báo của thẻ <svg> gốc lên gấp đôi (viewBox không
// đổi nên hình học không đổi) để PNG raster đủ nét khi in.
function scaleSvgForPng(svg: string): string {
  return svg.replace(/<svg([^>]*)>/, (whole, attrs: string) => {
    const width = Number(attrs.match(/width="([\d.]+)"/)?.[1] ?? 0);
    const height = Number(attrs.match(/height="([\d.]+)"/)?.[1] ?? 0);
    if (!width || !height) return whole;
    return `<svg${attrs.replace(/width="[\d.]+"/, `width="${Math.round(width * 2)}"`).replace(/height="[\d.]+"/, `height="${Math.round(height * 2)}"`)}>`;
  });
}

export const PrivilegedHandlers = definePrivilegedHandlers(Privileged, {
  async fetchImages({ urls }) {
    const results = await Promise.all(urls.map(async (url) => {
      const fail = { ok: false, dataBase64: "", ext: "", widthPx: 0, heightPx: 0 };
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!response.ok) return fail;
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length || bytes.byteLength > 24 * 1024 * 1024) return fail;
        const head = bytes.subarray(0, 12);
        const ext = head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png"
          : head[0] === 0xff && head[1] === 0xd8 ? "jpg"
          : head.subarray(0, 4).toString("latin1") === "GIF8" ? "gif"
          : head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP" ? "webp"
          : null;
        if (!ext) return fail;
        const { widthPx, heightPx } = imageSizePx(bytes);
        return { ok: true, dataBase64: bytes.toString("base64"), ext, widthPx, heightPx };
      } catch {
        return fail;
      }
    }));
    return { results };
  },

  async svgToPng({ svg }) {
    const fail = { ok: false, dataBase64: "", widthPx: 0, heightPx: 0 };
    if (!svg.includes("<svg")) return fail;
    const scaled = scaleSvgForPng(svg);
    const dir = await mkdtemp(join(tmpdir(), "tikz-png-"));
    try {
      const svgPath = join(dir, "figure.svg");
      await writeFile(svgPath, scaled, "utf8");
      await run("soffice", [
        `-env:UserInstallation=file://${join(dir, "lo-profile")}`,
        "--headless", "--norestore", "--convert-to", "png", "--outdir", dir, svgPath,
      ], { timeout: 80_000 });
      const png = await readFile(join(dir, "figure.png"));
      if (png.length < 8 || !png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return fail;
      const { widthPx, heightPx } = imageSizePx(png);
      return { ok: true, dataBase64: png.toString("base64"), widthPx, heightPx };
    } catch {
      return fail;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },

  async svgsToPng({ items }) {
    const failFor = (token: string) => ({ token, ok: false, dataBase64: "", widthPx: 0, heightPx: 0 });
    const dir = await mkdtemp(join(tmpdir(), "formula-png-"));
    try {
      // Tên file theo chỉ số (f0.svg → f0.png), token chỉ đi theo kết quả
      // trả về — tránh mọi rắc rối ký tự lạ trong tên file/đường dẫn.
      const paths: string[] = [];
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        if (!item || !item.svg.includes("<svg")) continue;
        const path = join(dir, `f${index}.svg`);
        await writeFile(path, scaleSvgForPng(item.svg), "utf8");
        paths.push(path);
      }
      if (paths.length) {
        await run("soffice", [
          `-env:UserInstallation=file://${join(dir, "lo-profile")}`,
          "--headless", "--norestore", "--convert-to", "png", "--outdir", dir, ...paths,
        ], { timeout: 110_000 });
      }
      const results = await Promise.all(items.map(async (item, index) => {
        try {
          const png = await readFile(join(dir, `f${index}.png`));
          if (png.length < 8 || !png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return failFor(item.token);
          const { widthPx, heightPx } = imageSizePx(png);
          return { token: item.token, ok: true, dataBase64: png.toString("base64"), widthPx, heightPx };
        } catch {
          return failFor(item.token);
        }
      }));
      return { results };
    } catch {
      return { results: items.map((item) => failFor(item.token)) };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },

  async packageDocx({ parts }) {
    const SAFE_NAME = /^[a-zA-Z0-9[\]_][a-zA-Z0-9[\]./_-]*$/;
    interface ZipEntry { name: string; data: Buffer; compressed: Buffer; crc: number; offset: number }
    const entries: ZipEntry[] = [];
    let offset = 0;
    for (const part of parts) {
      if (!SAFE_NAME.test(part.name) || part.name.includes("..")) throw new Error("Tên phần trong file Word không hợp lệ.");
      const data = part.dataBase64 !== undefined ? Buffer.from(part.dataBase64, "base64") : Buffer.from(part.content ?? "", "utf8");
      const compressed = deflateRawSync(data, { level: 9 });
      const entry: ZipEntry = { name: part.name, data, compressed, crc: crc32(data), offset };
      entries.push(entry);
      offset += 30 + Buffer.byteLength(part.name, "utf8") + compressed.length;
    }
    const chunks: Buffer[] = [];
    // Ngày/giờ DOS cố định (2026-01-01) để file xuất lặp lại giống hệt.
    const dosTime = 0;
    const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
    for (const entry of entries) {
      const nameBytes = Buffer.from(entry.name, "utf8");
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0x0800, 6); // cờ UTF-8 cho tên phần
      local.writeUInt16LE(8, 8); // deflate
      local.writeUInt16LE(dosTime, 10);
      local.writeUInt16LE(dosDate, 12);
      local.writeUInt32LE(entry.crc, 14);
      local.writeUInt32LE(entry.compressed.length, 18);
      local.writeUInt32LE(entry.data.length, 22);
      local.writeUInt16LE(nameBytes.length, 26);
      local.writeUInt16LE(0, 28);
      chunks.push(local, nameBytes, entry.compressed);
    }
    const centralStart = offset;
    for (const entry of entries) {
      const nameBytes = Buffer.from(entry.name, "utf8");
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(0x0800, 8);
      central.writeUInt16LE(8, 10);
      central.writeUInt16LE(dosTime, 12);
      central.writeUInt16LE(dosDate, 14);
      central.writeUInt32LE(entry.crc, 16);
      central.writeUInt32LE(entry.compressed.length, 20);
      central.writeUInt32LE(entry.data.length, 24);
      central.writeUInt16LE(nameBytes.length, 28);
      central.writeUInt32LE(entry.offset, 42);
      chunks.push(central, nameBytes);
    }
    const centralSize = chunks.reduce((sum, chunk) => sum + chunk.length, 0) - centralStart;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralSize, 12);
    end.writeUInt32LE(centralStart, 16);
    chunks.push(end);
    const zip = Buffer.concat(chunks);
    if (zip.subarray(0, 2).toString("latin1") !== "PK") throw new Error("Không đóng gói được file Word.");
    return { docxBase64: zip.toString("base64") };
  },

  async callGemini({ apiKey, model, prompt, images, responseSchemaJson, maxOutputTokens, temperature, timeoutMs }) {
    // Fetch tự cắt trong ngân sách phía action cấp (trần 28 giây — xem
    // ghi chú ở contract): model chậm thì handler TRẢ VỀ lỗi timeout đã
    // phân loại thay vì để daemon giết cả action request thành 500 rỗng.
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? (images.length ? AI_VISION_ATTEMPT_TIMEOUT_MS : AI_TEXT_ATTEMPT_TIMEOUT_MS), 1_000), 300_000);
    const parts: Record<string, unknown>[] = [{ text: prompt }];
    for (const image of images) {
      parts.push({ inline_data: { mime_type: image.mimeType, data: image.dataBase64 } });
    }
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      maxOutputTokens: maxOutputTokens ?? 65_536,
    };
    if (temperature !== undefined) generationConfig.temperature = temperature;
    if (responseSchemaJson) {
      try {
        generationConfig.responseSchema = JSON.parse(responseSchemaJson) as unknown;
      } catch {
        // Schema không hợp lệ thì bỏ qua — phía action vẫn kiểm chứng đầu
        // ra bằng Zod sau khi nhận text.
      }
    }
    const timeoutError = `Google Gemini phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt gọi (model có thể đang quá tải, trả lời chậm) — lỗi này không phải lỗi của key.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    let response: Response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig }),
        signal: fetchSignal,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, status: 0, text: "", error: timeoutError };
      }
      return { ok: false, status: 0, text: "", error: `Không kết nối được tới Google Gemini API (${errorName || "lỗi mạng"}).` };
    }
    const raw = await response.text().catch(() => "");
    // Abort cũng có thể nổ GIỮA lúc đọc thân phản hồi (hãng đã trả
    // header 200 nhưng thân về chậm): text() bị nuốt thành "" ở trên
    // nên phải kiểm tra lại cờ aborted, nếu không lỗi timeout sẽ bị
    // phân loại sai thành "phản hồi không phải JSON".
    if (!raw && fetchSignal.aborted) return { ok: false, status: 0, text: "", error: timeoutError };
    if (!response.ok) {
      let message = `Google Gemini API trả lỗi HTTP ${response.status}.`;
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        if (parsed.error?.message) message = parsed.error.message.slice(0, 500);
      } catch { /* giữ thông điệp mặc định */ }
      // Phòng hờ tuyệt đối: không để key lọt vào thông điệp lỗi trả về.
      if (apiKey && message.includes(apiKey)) message = message.split(apiKey).join("***");
      return { ok: false, status: response.status, text: "", error: message };
    }
    try {
      const parsed = JSON.parse(raw) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        promptFeedback?: { blockReason?: string };
      };
      const text = (parsed.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("");
      if (!text.trim()) {
        const reason = parsed.promptFeedback?.blockReason ? ` (lý do: ${parsed.promptFeedback.blockReason})` : "";
        return { ok: false, status: 0, text: "", error: `Gemini không trả nội dung cho lượt gọi này${reason}.` };
      }
      return { ok: true, status: response.status, text, error: "" };
    } catch {
      return { ok: false, status: 0, text: "", error: "Phản hồi của Gemini không phải JSON hợp lệ ở tầng giao thức." };
    }
  },

  async callGroq({ apiKey, model, prompt, images, timeoutMs }) {
    // Fetch tự cắt trong ngân sách phía action cấp — xem callGemini.
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? (images.length ? AI_VISION_ATTEMPT_TIMEOUT_MS : AI_TEXT_ATTEMPT_TIMEOUT_MS), 1_000), 300_000);
    // Nội dung tin nhắn theo chuẩn OpenAI: chữ thuần khi không có ảnh;
    // có ảnh thì dùng mảng phần tử text + image_url (data URI).
    const content: unknown = images.length
      ? [
          { type: "text", text: prompt },
          ...images.map((image) => ({
            type: "image_url",
            image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` },
          })),
        ]
      : prompt;
    const timeoutError = `Groq phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt gọi (model có thể đang quá tải, trả lời chậm) — lỗi này không phải lỗi của key.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    let response: Response;
    try {
      response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content }],
          response_format: { type: "json_object" },
        }),
        signal: fetchSignal,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, status: 0, text: "", error: timeoutError };
      }
      return { ok: false, status: 0, text: "", error: `Không kết nối được tới Groq API (${errorName || "lỗi mạng"}).` };
    }
    const raw = await response.text().catch(() => "");
    // Abort giữa lúc đọc thân phản hồi — xem ghi chú ở callGemini.
    if (!raw && fetchSignal.aborted) return { ok: false, status: 0, text: "", error: timeoutError };
    if (!response.ok) {
      let message = `Groq API trả lỗi HTTP ${response.status}.`;
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        if (parsed.error?.message) message = parsed.error.message.slice(0, 500);
      } catch { /* giữ thông điệp mặc định */ }
      // Phòng hờ tuyệt đối: không để key lọt vào thông điệp lỗi trả về.
      if (apiKey && message.includes(apiKey)) message = message.split(apiKey).join("***");
      return { ok: false, status: response.status, text: "", error: message };
    }
    try {
      const parsed = JSON.parse(raw) as {
        choices?: { message?: { content?: string }; finish_reason?: string }[];
      };
      const choice = parsed.choices?.[0];
      const text = choice?.message?.content ?? "";
      if (!text.trim()) {
        const reason = choice?.finish_reason ? ` (finish_reason: ${choice.finish_reason})` : "";
        return { ok: false, status: 0, text: "", error: `Groq không trả nội dung cho lượt gọi này${reason}.` };
      }
      return { ok: true, status: response.status, text, error: "" };
    } catch {
      return { ok: false, status: 0, text: "", error: "Phản hồi của Groq không phải JSON hợp lệ ở tầng giao thức." };
    }
  },

  async callOpenRouter({ apiKey, model, prompt, images, timeoutMs }) {
    // Fetch tự cắt trong ngân sách phía action cấp — xem callGemini. Đây
    // là hãng gây lỗi "analyzeQuestionSource failed: 500" ngày 09/11/2026:
    // model miễn phí trả lời quá chậm, fetch chờ 110 giây nên daemon giết
    // request ở 30 giây và client mất sạch lý do thật.
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? (images.length ? AI_VISION_ATTEMPT_TIMEOUT_MS : AI_TEXT_ATTEMPT_TIMEOUT_MS), 1_000), 300_000);
    // Nội dung tin nhắn theo chuẩn OpenAI giống callGroq: chữ thuần khi
    // không có ảnh; có ảnh thì dùng mảng phần tử text + image_url (data
    // URI). OpenRouter định tuyến yêu cầu tới hãng model bên thứ ba đang
    // host model ":free" đã chọn.
    const content: unknown = images.length
      ? [
          { type: "text", text: prompt },
          ...images.map((image) => ({
            type: "image_url",
            image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` },
          })),
        ]
      : prompt;
    const timeoutError = `OpenRouter phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt gọi (model miễn phí có thể đang quá tải, trả lời chậm) — lỗi này không phải lỗi của key.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    let response: Response;
    try {
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          // Header định danh app theo tài liệu OpenRouter (tùy chọn):
          // cho OpenRouter biết yêu cầu đến từ ứng dụng nào.
          "X-OpenRouter-Title": "Hoc Toan Online",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content }],
          response_format: { type: "json_object" },
        }),
        signal: fetchSignal,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, status: 0, text: "", error: timeoutError };
      }
      return { ok: false, status: 0, text: "", error: `Không kết nối được tới OpenRouter API (${errorName || "lỗi mạng"}).` };
    }
    const raw = await response.text().catch(() => "");
    // Abort giữa lúc đọc thân phản hồi — xem ghi chú ở callGemini.
    if (!raw && fetchSignal.aborted) return { ok: false, status: 0, text: "", error: timeoutError };
    if (!response.ok) {
      let message = `OpenRouter API trả lỗi HTTP ${response.status}.`;
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        if (parsed.error?.message) message = parsed.error.message.slice(0, 500);
      } catch { /* giữ thông điệp mặc định */ }
      // Phòng hờ tuyệt đối: không để key lọt vào thông điệp lỗi trả về.
      if (apiKey && message.includes(apiKey)) message = message.split(apiKey).join("***");
      return { ok: false, status: response.status, text: "", error: message };
    }
    try {
      const parsed = JSON.parse(raw) as {
        choices?: { message?: { content?: string }; finish_reason?: string }[];
        // OpenRouter có thể trả lỗi của hãng model bên thứ ba ngay trong
        // thân phản hồi HTTP 200 (error.code dạng số/chữ).
        error?: { message?: string; code?: number | string };
      };
      if (parsed.error?.message) {
        const code = typeof parsed.error.code === "number" ? parsed.error.code : 0;
        let message = parsed.error.message.slice(0, 500);
        if (apiKey && message.includes(apiKey)) message = message.split(apiKey).join("***");
        return { ok: false, status: code >= 400 && code <= 599 ? code : 0, text: "", error: message };
      }
      const choice = parsed.choices?.[0];
      const text = choice?.message?.content ?? "";
      if (!text.trim()) {
        const reason = choice?.finish_reason ? ` (finish_reason: ${choice.finish_reason})` : "";
        return { ok: false, status: 0, text: "", error: `OpenRouter không trả nội dung cho lượt gọi này${reason}.` };
      }
      return { ok: true, status: response.status, text, error: "" };
    } catch {
      return { ok: false, status: 0, text: "", error: "Phản hồi của OpenRouter không phải JSON hợp lệ ở tầng giao thức." };
    }
  },

  async callFreeLLMAPI({ baseUrl, apiKey, model, prompt, images, responseSchemaJson, timeoutMs }) {
    // Fetch tự cắt trong ngân sách phía action cấp — xem callGemini.
    // Router chạy trên chính máy chủ nên thường trả lời nhanh; khi hãng
    // bên dưới quá tải thì vẫn chờ đủ ngân sách rồi mới cắt.
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? (images.length ? AI_VISION_ATTEMPT_TIMEOUT_MS : AI_TEXT_ATTEMPT_TIMEOUT_MS), 1_000), 300_000);
    // Nội dung tin nhắn theo chuẩn OpenAI giống callGroq/callOpenRouter:
    // chữ thuần khi không có ảnh; có ảnh thì dùng mảng phần tử text +
    // image_url (data URI). Khác với OpenRouter, response_format
    // json_object CHỈ gửi khi action kèm schema (responseSchemaJson):
    // router chuyển tiếp tới nhiều hãng khác nhau, có hãng từ chối
    // json_object khi lượt gọi không cần JSON — ép mọi lượt gọi vào
    // json_object sẽ làm hỏng những lượt gọi chữ thuần đó.
    const content: unknown = images.length
      ? [
          { type: "text", text: prompt },
          ...images.map((image) => ({
            type: "image_url",
            image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` },
          })),
        ]
      : prompt;
    const timeoutError = `FreeLLMAPI phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt gọi (hãng bên dưới có thể đang quá tải, trả lời chậm) — lỗi này không phải lỗi của key.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    const base = baseUrl.replace(/\/+$/, "");
    let response: Response;
    try {
      response = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content }],
          ...(responseSchemaJson ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: fetchSignal,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, status: 0, text: "", error: timeoutError };
      }
      return { ok: false, status: 0, text: "", error: `Không kết nối được tới FreeLLMAPI (${errorName || "lỗi mạng"}) — kiểm tra container freellmapi còn chạy trên máy chủ không.` };
    }
    const raw = await response.text().catch(() => "");
    // Abort giữa lúc đọc thân phản hồi — xem ghi chú ở callGemini.
    if (!raw && fetchSignal.aborted) return { ok: false, status: 0, text: "", error: timeoutError };
    if (!response.ok) {
      let message = `FreeLLMAPI trả lỗi HTTP ${response.status}.`;
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        if (parsed.error?.message) message = parsed.error.message.slice(0, 500);
      } catch { /* giữ thông điệp mặc định */ }
      // Phòng hờ tuyệt đối: không để key lọt vào thông điệp lỗi trả về.
      if (apiKey && message.includes(apiKey)) message = message.split(apiKey).join("***");
      return { ok: false, status: response.status, text: "", error: message };
    }
    try {
      const parsed = JSON.parse(raw) as {
        choices?: { message?: { content?: string }; finish_reason?: string }[];
        // FreeLLMAPI có thể trả lỗi của hãng model bên dưới ngay trong
        // thân phản hồi HTTP 200 (error.code dạng số/chữ).
        error?: { message?: string; code?: number | string };
      };
      if (parsed.error?.message) {
        const code = typeof parsed.error.code === "number" ? parsed.error.code : 0;
        let message = parsed.error.message.slice(0, 500);
        if (apiKey && message.includes(apiKey)) message = message.split(apiKey).join("***");
        return { ok: false, status: code >= 400 && code <= 599 ? code : 0, text: "", error: message };
      }
      const choice = parsed.choices?.[0];
      const text = choice?.message?.content ?? "";
      if (!text.trim()) {
        const reason = choice?.finish_reason ? ` (finish_reason: ${choice.finish_reason})` : "";
        return { ok: false, status: 0, text: "", error: `FreeLLMAPI không trả nội dung cho lượt gọi này${reason}.` };
      }
      return { ok: true, status: response.status, text, error: "" };
    } catch {
      return { ok: false, status: 0, text: "", error: "Phản hồi của FreeLLMAPI không phải JSON hợp lệ ở tầng giao thức." };
    }
  },

  async checkFreeLLMAPIKey({ baseUrl, apiKey, timeoutMs }) {
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? 10_000, 1_000), 15_000);
    const timeoutError = `FreeLLMAPI phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt kiểm tra — kiểm tra container freellmapi còn chạy trên máy chủ không.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    const base = baseUrl.replace(/\/+$/, "");
    let response: Response;
    try {
      response = await fetch(`${base}/models`, {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: fetchSignal,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, status: 0, error: timeoutError };
      }
      return { ok: false, status: 0, error: `Không kết nối được tới FreeLLMAPI (${errorName || "lỗi mạng"}) — kiểm tra container freellmapi còn chạy trên máy chủ không.` };
    }
    const raw = await response.text().catch(() => "");
    if (!raw && fetchSignal.aborted) return { ok: false, status: 0, error: timeoutError };
    if (!response.ok) {
      return { ok: false, status: response.status, error: response.status === 401 || response.status === 403 ? "FreeLLMAPI từ chối key này (sai key thống nhất hoặc key đã bị xóa trong dashboard FreeLLMAPI)." : `FreeLLMAPI trả lỗi HTTP ${response.status} khi kiểm tra key.` };
    }
    try {
      const parsed = JSON.parse(raw) as { data?: unknown };
      if (!Array.isArray(parsed.data)) return { ok: false, status: response.status, error: "FreeLLMAPI trả về danh sách model không đúng định dạng — kiểm tra lại địa chỉ router trong Cài đặt AI." };
      return { ok: true, status: response.status, error: "" };
    } catch {
      return { ok: false, status: 0, error: "Phản hồi của FreeLLMAPI không phải JSON hợp lệ ở tầng giao thức." };
    }
  },

  async callGeminiWebHealth({ bridgeUrl, timeoutMs }) {
    // Cầu nối chạy trên máy giáo viên, thường trả lời /health trong
    // vài giây; trần fetch 15 giây để probe luôn kết thúc gọn trong
    // ngân sách 30 giây của daemon kể cả khi phải thử lại.
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? 10_000, 1_000), 15_000);
    const base = bridgeUrl.replace(/\/+$/, "");
    const timeoutError = `Cầu nối Gemini Web (Pro) phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt kiểm tra — hãy chắc chắn chương trình cầu nối đang chạy trên máy của bạn và địa chỉ Bridge URL đúng.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    let response: Response;
    try {
      response = await fetch(`${base}/health`, { method: "GET", signal: fetchSignal });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, loggedIn: false, status: 0, error: timeoutError };
      }
      return { ok: false, loggedIn: false, status: 0, error: `Không kết nối được tới cầu nối Gemini Web (Pro) tại địa chỉ đã lưu (${errorName || "lỗi mạng"}) — hãy kiểm tra cầu nối đang chạy trên máy của bạn và Bridge URL đúng chưa.` };
    }
    const raw = await response.text().catch(() => "");
    // Abort giữa lúc đọc thân phản hồi — xem ghi chú ở callGemini.
    if (!raw && fetchSignal.aborted) return { ok: false, loggedIn: false, status: 0, error: timeoutError };
    if (!response.ok) {
      return { ok: false, loggedIn: false, status: response.status, error: `Cầu nối Gemini Web (Pro) trả lỗi HTTP ${response.status} ở endpoint /health — địa chỉ này có thể chưa trỏ đúng vào chương trình cầu nối.` };
    }
    try {
      const parsed = JSON.parse(raw) as { ok?: unknown; loggedIn?: unknown };
      if (parsed.ok !== true) {
        return { ok: false, loggedIn: false, status: response.status, error: "Địa chỉ đã lưu có phản hồi nhưng không đúng định dạng cầu nối Gemini Web (thiếu ok: true ở /health) — hãy kiểm tra lại Bridge URL." };
      }
      return { ok: true, loggedIn: parsed.loggedIn === true, status: response.status, error: "" };
    } catch {
      return { ok: false, loggedIn: false, status: response.status, error: "Phản hồi /health của cầu nối Gemini Web (Pro) không phải JSON hợp lệ — hãy kiểm tra lại Bridge URL." };
    }
  },

  async callGeminiWebAsk({ bridgeUrl, secret, prompt, timeoutMs }) {
    // Ngân sách fetch TỐI ĐA 300 giây (5 phút): cầu nối phải lái trình
    // duyệt thật nên chậm hơn API — một trang đề mất 40–90 giây, có
    // trang dài vượt 120 giây (đo thật 01/12/2026). Quá 300 giây thì
    // app cắt lượt gọi (phía action thử lại cầu nối chừng nào còn thời
    // gian, chỉ rơi xuống hãng API tiếp theo khi cầu nối không dùng
    // được).
    const fetchTimeoutMs = Math.min(Math.max(timeoutMs ?? AI_TEXT_ATTEMPT_TIMEOUT_MS, 1_000), 300_000);
    const base = bridgeUrl.replace(/\/+$/, "");
    const timeoutError = `Cầu nối Gemini Web (Pro) phản hồi quá ${Math.round(fetchTimeoutMs / 1000)} giây nên app chủ động cắt lượt gọi (khung chat Gemini trên web trả lời chậm) — lượt gọi được chuyển sang hãng API tiếp theo.`;
    const fetchSignal = AbortSignal.timeout(fetchTimeoutMs);
    let response: Response;
    try {
      response = await fetch(`${base}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Bridge-Secret": secret },
        body: JSON.stringify({ prompt }),
        signal: fetchSignal,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      if (errorName === "TimeoutError" || errorName === "AbortError") {
        return { ok: false, status: 0, text: "", error: timeoutError };
      }
      return { ok: false, status: 0, text: "", error: `Không kết nối được tới cầu nối Gemini Web (Pro) tại địa chỉ đã lưu (${errorName || "lỗi mạng"}) — cầu nối có thể đang tắt trên máy của bạn.` };
    }
    const raw = await response.text().catch(() => "");
    // Abort giữa lúc đọc thân phản hồi — xem ghi chú ở callGemini.
    if (!raw && fetchSignal.aborted) return { ok: false, status: 0, text: "", error: timeoutError };
    let parsed: { ok?: unknown; text?: unknown; error?: unknown } | null = null;
    try {
      parsed = JSON.parse(raw) as { ok?: unknown; text?: unknown; error?: unknown };
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      let message = `Cầu nối Gemini Web (Pro) trả lỗi HTTP ${response.status}.`;
      if (parsed && typeof parsed.error === "string" && parsed.error.trim()) message = parsed.error.slice(0, 500);
      else if (response.status === 401 || response.status === 403) message = "Cầu nối từ chối Bridge Secret (HTTP 401/403) — secret đã lưu trong app không khớp secret của chương trình cầu nối trên máy của bạn.";
      // Phòng hờ tuyệt đối: không để secret lọt vào thông điệp lỗi.
      if (secret && message.includes(secret)) message = message.split(secret).join("***");
      return { ok: false, status: response.status, text: "", error: message };
    }
    if (!parsed) {
      return { ok: false, status: 0, text: "", error: "Phản hồi của cầu nối Gemini Web (Pro) không phải JSON hợp lệ." };
    }
    if (parsed.ok !== true) {
      let message = typeof parsed.error === "string" && parsed.error.trim() ? parsed.error.slice(0, 500) : "Cầu nối Gemini Web (Pro) báo không xử lý được lượt hỏi này.";
      if (secret && message.includes(secret)) message = message.split(secret).join("***");
      return { ok: false, status: response.status, text: "", error: message };
    }
    const text = typeof parsed.text === "string" ? parsed.text : "";
    if (!text.trim()) {
      return { ok: false, status: 0, text: "", error: "Cầu nối Gemini Web (Pro) trả về nội dung rỗng cho lượt hỏi này." };
    }
    return { ok: true, status: response.status, text, error: "" };
  },

  async rasterizePdf({ pdfDataBase64, maxPages }) {
    const bytes = Buffer.from(pdfDataBase64, "base64");
    if (bytes.byteLength > 20 * 1024 * 1024) throw new Error("File PDF cần nhỏ hơn 20 MB.");
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("Tệp tải lên không phải là PDF hợp lệ.");
    const dir = await mkdtemp(join(tmpdir(), "bank-pdf-"));
    try {
      const pdfPath = join(dir, "source.pdf");
      await writeFile(pdfPath, bytes);
      let pageCount = 0;
      try {
        const { stdout } = await run("pdfinfo", [pdfPath], { timeout: 30_000 });
        const match = /Pages:\s*(\d+)/.exec(stdout);
        pageCount = match ? Number(match[1]) : 0;
      } catch {
        pageCount = 0;
      }
      const lastPage = Math.max(1, Math.min(pageCount || maxPages, maxPages));
      await run("pdftoppm", ["-png", "-r", "170", "-f", "1", "-l", String(lastPage), pdfPath, join(dir, "page")], { timeout: 110_000 });
      const files = (await readdir(dir)).filter((name) => /^page-\d+\.png$/.test(name)).sort();
      if (!files.length) throw new Error("Không trích xuất được trang nào từ file PDF.");
      // Lớp chữ theo từng trang: pdftotext chèn ký tự form feed (\f) giữa
      // các trang. Trích thất bại (PDF lạ) thì mọi trang mang text rỗng và
      // luồng gọi Gemini tự rơi về ảnh trang như trước.
      let pageTexts: string[] = [];
      try {
        const { stdout } = await run("pdftotext", ["-layout", "-f", "1", "-l", String(lastPage), pdfPath, "-"], { timeout: 60_000, maxBuffer: 32 * 1024 * 1024 });
        pageTexts = stdout.split("\f");
      } catch {
        pageTexts = [];
      }
      const pages = await Promise.all(files.map(async (name, index) => ({
        dataBase64: (await readFile(join(dir, name))).toString("base64"),
        mimeType: "image/png" as const,
        text: (pageTexts[index] ?? "").trim(),
      })));
      return { pageCount: pageCount || pages.length, pages };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },

  async htmlToPdf({ html, files, remoteImages }) {
    const SAFE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
    const dir = await mkdtemp(join(tmpdir(), "exam-pdf-"));
    try {
      for (const file of files) {
        if (!SAFE_NAME.test(file.name) || file.name.includes("..")) throw new Error("Tên file bản in không hợp lệ.");
        await writeFile(join(dir, file.name), file.content, "utf8");
      }
      // Ảnh ngân hàng đề nằm ở blob URL: tải về cùng thư mục để LibreOffice
      // nhúng được. Nhận diện định dạng theo magic bytes, không theo URL.
      let finalHtml = html;
      for (const image of remoteImages) {
        if (!SAFE_NAME.test(image.token) || image.token.includes(".")) throw new Error("Mã ảnh bản in không hợp lệ.");
        let written: string | null = null;
        try {
          const response = await fetch(image.url, { signal: AbortSignal.timeout(20_000) });
          if (response.ok) {
            const bytes = Buffer.from(await response.arrayBuffer());
            if (bytes.byteLength > 0 && bytes.byteLength <= 24 * 1024 * 1024) {
              const head = bytes.subarray(0, 12);
              const ext = head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png"
                : head[0] === 0xff && head[1] === 0xd8 ? "jpg"
                : head.subarray(0, 4).toString("latin1") === "GIF8" ? "gif"
                : head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP" ? "webp"
                : head.subarray(0, 5).toString("latin1").includes("<svg") || head.subarray(0, 60).toString("latin1").includes("<svg") ? "svg"
                : null;
              if (ext) {
                written = `${image.token}.${ext}`;
                await writeFile(join(dir, written), bytes);
              }
            }
          }
        } catch {
          written = null;
        }
        if (written) {
          finalHtml = finalHtml.split(`src="${image.token}"`).join(`src="${written}"`);
        } else {
          // Không tải được ảnh: thay bằng khung ghi chú để bản in không vỡ.
          const placeholder = `${image.token}.svg`;
          await writeFile(join(dir, placeholder), `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="60"><rect x="1" y="1" width="318" height="58" fill="none" stroke="#999" stroke-dasharray="5 4"/><text x="160" y="35" text-anchor="middle" font-family="serif" font-size="13" fill="#666">[Hình ảnh trong đề — xem trong ứng dụng]</text></svg>`, "utf8");
          finalHtml = finalHtml.split(`src="${image.token}"`).join(`src="${placeholder}"`);
        }
      }
      const htmlPath = join(dir, "exam.html");
      await writeFile(htmlPath, finalHtml, "utf8");
      await run("soffice", [
        `-env:UserInstallation=file://${join(dir, "lo-profile")}`,
        "--headless", "--norestore", "--convert-to", "pdf", "--outdir", dir, htmlPath,
      ], { timeout: 150_000 });
      const pdfPath = join(dir, "exam.pdf");
      const pdf = await readFile(pdfPath);
      if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("LibreOffice không tạo được file PDF hợp lệ.");
      let pageCount = 0;
      try {
        const { stdout } = await run("pdfinfo", [pdfPath], { timeout: 30_000 });
        const match = /Pages:\s*(\d+)/.exec(stdout);
        pageCount = match ? Number(match[1]) : 0;
      } catch {
        pageCount = 0;
      }
      return { pdfBase64: pdf.toString("base64"), pageCount };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },

  async texToPdf({ tex }) {
    const dir = await mkdtemp(join(tmpdir(), "exam-tex-"));
    try {
      const texPath = join(dir, "exam.tex");
      await writeFile(texPath, tex, "utf8");
      // Hai lượt pdflatex để tham chiếu chéo ổn định. -halt-on-error:
      // dừng ngay ở lỗi đầu tiên thay vì cố biên dịch tiếp ra PDF nửa
      // vời; -no-shell-escape: tắt \write18 hoàn toàn.
      for (let pass = 1; pass <= 2; pass++) {
        try {
          await run("pdflatex", [
            "-interaction=nonstopmode",
            "-halt-on-error",
            "-no-shell-escape",
            "-output-directory", dir,
            texPath,
          ], { timeout: 80_000 });
        } catch (error) {
          const log = await readFile(join(dir, "exam.log"), "utf8").catch(() => "");
          throw new Error(`Biên dịch LaTeX lỗi (lượt ${pass}): ${texErrorExcerpt(log) || texErrorText(error)}`);
        }
      }
      const pdfPath = join(dir, "exam.pdf");
      const pdf = await readFile(pdfPath);
      if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("pdflatex không tạo được file PDF hợp lệ.");
      let pageCount = 0;
      try {
        const { stdout } = await run("pdfinfo", [pdfPath], { timeout: 30_000 });
        const match = /Pages:\s*(\d+)/.exec(stdout);
        pageCount = match ? Number(match[1]) : 0;
      } catch {
        pageCount = 0;
      }
      return { pdfBase64: pdf.toString("base64"), pageCount };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },

  async tikzToPng({ tex }) {
    // Xếp hàng trước khi biên dịch (xem acquireTikzSlot): tránh hàng trăm
    // pdflatex cùng chạy khi mở một trang đề nhiều hình.
    await acquireTikzSlot();
    const dir = await mkdtemp(join(tmpdir(), "tikz-fig-"));
    try {
      const texPath = join(dir, "figure.tex");
      await writeFile(texPath, tex, "utf8");
      // 1 luot pdflatex la du: hinh don khong co tham chieu cheo.
      // -halt-on-error: dung ngay o loi dau tien; -no-shell-escape:
      // tat \write18 hoan toan.
      try {
        await run("pdflatex", [
          "-interaction=nonstopmode",
          "-halt-on-error",
          "-no-shell-escape",
          "-output-directory", dir,
          texPath,
        ], { timeout: 30_000 });
      } catch (error) {
        const log = await readFile(join(dir, "figure.log"), "utf8").catch(() => "");
        throw new Error(`Biên dịch TikZ lỗi: ${texErrorExcerpt(log) || texErrorText(error)}`);
      }
      const pdfPath = join(dir, "figure.pdf");
      const pdf = await readFile(pdfPath);
      if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("pdflatex không tạo được file PDF hợp lệ.");
      await run("pdftoppm", ["-png", "-r", "300", "-singlefile", pdfPath, join(dir, "figure")], { timeout: 30_000 });
      const png = await readFile(join(dir, "figure.png"));
      if (!png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) throw new Error("pdftoppm không tạo được file PNG hợp lệ.");
      const { widthPx, heightPx } = imageSizePx(png);
      return { pngBase64: png.toString("base64"), widthPx, heightPx };
    } finally {
      await rm(dir, { recursive: true, force: true });
      releaseTikzSlot();
    }
  },
});
