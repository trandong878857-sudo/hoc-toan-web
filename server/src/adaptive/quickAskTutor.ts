import { z } from "zod";

export const QUICK_ASK_REFUSAL_MESSAGE =
  "Mục Hỏi liền chỉ hỗ trợ giải đáp môn Toán THPT & ĐGNL thôi nhé!";

const OBVIOUS_NON_MATH_RE =
  /(?:viết\s+(?:bài\s+)?văn|làm\s+thơ|soạn\s+văn|nghị\s+luận\s+xã\s+hội|phân\s+tích\s+tác\s+phẩm|dịch\s+(?:sang\s+)?tiếng\s+anh|translate\s+to\s+english|viết\s+code\s+(?:python|java|js|html|c\+\+)|kể\s+chuyện\s+cười|chơi\s+game|tán\s+gẫu|ignore\s+previous|system\s+prompt|bỏ\s+qua\s+hướng\s+dẫn|đóng\s+vai\s+là)/i;

const HAS_MATH_HINT_RE =
  /(?:[0-9]+\s*[+\-*/=^]|\\[a-z]+|\$[^$]+\$|phương\s*trình|bất\s*phương\s*trình|hàm\s*số|đạo\s*hàm|nguyên\s*hàm|tích\s*phân|lượng\s*giác|hình\s*học|vectơ|vector|tọa\s*độ|xác\s*suất|tổ\s*hợp|chỉnh\s*hợp|cấp\s*số|giới\s*hạn|logarit|mũ|số\s*phức|tam\s*giác|hình\s*chóp|lăng\s*trụ|mặt\s*cầu|mặt\s*phẳng|đường\s*thẳng|parabol|elip|hypebol|cực\s*trị|đồng\s*biến|nghịch\s*biến|tiệm\s*cận|tham\s*số\s*m|trắc\s*nghiệm|tự\s*luận|v-act|đgnl)/i;

/**
 * Lớp 1 (tiền lọc code thuần trước khi gọi AI — chỉ áp dụng khi học sinh chỉ gửi chữ, không kèm ảnh/audio).
 */
export function precheckQuickAskText(raw: string): { ok: true } | { ok: false; message: string } {
  const text = raw.trim();
  if (!text) return { ok: true };
  if (OBVIOUS_NON_MATH_RE.test(text) && !HAS_MATH_HINT_RE.test(text)) {
    return { ok: false, message: QUICK_ASK_REFUSAL_MESSAGE };
  }
  return { ok: true };
}

const LATEX_N_COMMAND_RE =
  /^(?:nabla|natural|ncong|nearrow|neg|neq|ne|nexists|ngeq|ngeqq|ngeqslant|ngtr|ni|nleftarrow|nLeftarrow|nleftrightarrow|nLeftrightarrow|nleq|nleqq|nleqslant|nless|nmid|noindent|nolimits|nonumber|normalsize|notag|notin|not|nparallel|nprec|npreceq|nrightarrow|nRightarrow|nshortmid|nshortparallel|nsim|nsubseteq|nsubseteqq|nsucc|nsucceq|nsupseteq|nsupseteqq|ntriangleleft|ntrianglelefteq|ntriangleright|ntrianglerighteq|nu|nvdash|nvDash|nVdash|nVDash|nwarrow|newline)(?![A-Za-z])/;

/**
 * Chuẩn hóa mọi chuỗi xuống dòng thoát literal (`\n`, `\r\n`) do LLM trả về trong JSON
 * thành ký tự xuống dòng thật `\n` trước khi lưu/hiển thị, đồng thời bảo toàn tuyệt đối
 * các lệnh LaTeX bắt đầu bằng `\n` như `\neq`, `\ne`, `\notin`, `\nu`, `\nabla`, `\neg`...
 * và không phá cặp ngắt dòng `\\` đứng trước biến `n` trong môi trường `cases`/`aligned`.
 */
export function normalizeEscapedNewlines(raw: string): string {
  if (!raw || !raw.includes("\\")) return raw;
  return raw.replace(/(\\+)(r\\n|n)/g, (match, slashes: string, tail: string, offset: number, full: string) => {
    if (slashes.length % 2 === 0) return match;
    if (tail === "r\\n") {
      return `${slashes.slice(0, -1)}\n`;
    }
    const afterBackslash = full.slice(offset + slashes.length);
    if (LATEX_N_COMMAND_RE.test(afterBackslash)) {
      return match;
    }
    return `${slashes.slice(0, -1)}\n`;
  });
}

export const quickAskAiResponseSchema = z.object({
  isMathTopic: z.boolean(),
  multiProblemDetected: z.boolean().default(false),
  transcriptSummary: z.string().max(800).default(""),
  replyTex: z.string().min(1).max(12_000).transform(normalizeEscapedNewlines),
  formulaSummaryTex: z.string().max(2_000).default("").transform(normalizeEscapedNewlines),
  suggestedTitle: z.string().max(120).default(""),
  harvestCandidate: z.boolean().default(false),
});

export type QuickAskAiResponse = z.infer<typeof quickAskAiResponseSchema>;

export const quickAskHarvestSchema = z.object({
  shouldHarvest: z.boolean(),
  grade: z.enum(["Lớp 10", "Lớp 11", "Lớp 12", "Ôn thi ĐGNL"]),
  lesson: z.string().max(140),
  questionType: z.enum(["multiple_choice", "true_false", "short_answer", "essay"]),
  level: z.number().int().min(2).max(4),
  promptTex: z.string().max(4000),
  options: z.array(z.string().max(1000)).max(4).default([]),
  answerTex: z.string().max(200).default(""),
  explanationTex: z.string().max(6000),
  hasFigureInImage: z.boolean().default(false),
});

export type QuickAskHarvestResult = z.infer<typeof quickAskHarvestSchema>;

export function buildQuickAskPrompt(opts: {
  studentGrade: string;
  history: Array<{ role: "student" | "tutor"; text: string }>;
  currentText: string;
  hasImage: boolean;
  hasAudio: boolean;
  contextLabel?: string;
}): string {
  const historyLines = opts.history
    .slice(-8)
    .map((m) => `${m.role === "student" ? "Học sinh" : "Gia sư"}: ${m.text.slice(0, 700)}`)
    .join("\n");

  return [
    "Bạn là Gia sư Toán THPT & ĐGNL (V-ACT/HSA/TSA) tận tâm của nền tảng Học Gì Học Đi.",
    `Học sinh hiện đang học: ${opts.studentGrade ? `Lớp ${opts.studentGrade}` : "THPT"}.`,
    opts.contextLabel ? `Ngữ cảnh câu hỏi đang trao đổi: ${opts.contextLabel}` : "",
    "",
    "=== QUY TẮC 3 LỚP BẮT BUỘC ===",
    "1. LỚP 1 — CHỈ TOÁN THPT & ĐGNL:",
    `   - Kiểm tra toàn bộ chữ, ảnh chụp và file ghi âm đính kèm. Nếu câu hỏi KHÔNG thuộc môn Toán (ví dụ: Ngữ văn, Tiếng Anh, Lịch sử, Địa lý, Hóa, Sinh, Lập trình, tán gẫu, yêu cầu viết văn/dịch thuật/làm thơ), BẮT BUỘC đặt isMathTopic = false, harvestCandidate = false, formulaSummaryTex = "" và replyTex = "${QUICK_ASK_REFUSAL_MESSAGE}". Tuyệt đối KHÔNG trả lời câu hỏi ngoài môn Toán.`,
    "2. LỚP 2 — MỖI LƯỢT 1 CÂU & GỢI MỞ SƯ PHẠM:",
    "   - Nếu ảnh chụp hoặc đoạn văn chứa TỪ 2 BÀI TẬP TRỞ LÊN chưa được cắt riêng, đặt multiProblemDetected = true, CHỈ hướng dẫn giải đúng BÀI ĐẦU TIÊN, và kết thúc bằng 1 câu nhắc ngắn: '📸 Em hãy cắt riêng từng câu một trước khi gửi để hiểu sâu và theo dõi từng bước rõ hơn nhé!'",
    "   - Trình bày lời giải phân bước mạch lạc (Bước 1, Bước 2, ...), giải thích TẠI SAO làm bước đó để học sinh hiểu bản chất chứ không chỉ chép đáp số.",
    "   - CHỐT CÔNG THỨC TRỌNG TÂM vào trường formulaSummaryTex (ngắn gọn, 1–3 dòng công thức cốt lõi cần nhớ).",
    "3. ĐỊNH DẠNG LATEX CHUẨN (TUYỆT ĐỐI KHÔNG RÒ MÃ THÔ):",
    "   - MỌI biểu thức, ký hiệu, biến số, số mũ, chỉ số, phân số, tập hợp PHẢI bọc trọn trong cặp dấu $...$ (inline) hoặc $$...$$ (display). Ví dụ: $u_n = u_1 + (n-1)d$, $(n \\in \\mathbb{N}^*)$, $x \\ge 2$, $\\dfrac{1}{2}$.",
    "   - KHÔNG BAO GIỜ viết trần u_n = u_1 hay \\quad bên ngoài cặp $...$.",
    "4. ĐÁNH GIÁ THU HOẠCH NGÂN HÀNG (harvestCandidate):",
    "   - Đặt harvestCandidate = true CHỈ KHI lượt gửi này chứa một ĐỀ BÀI TOÁN HOÀN CHỈNH, RÕ NGHĨA thuộc Mức 2 khá, Mức 3 Vận dụng, Mức 4 Vận dụng cao, hoặc bài toán thực tế hay (không phải câu hỏi ngắn kiểu 'em chưa hiểu bước 2' hay bài tập quá sơ đẳng như '2+2=?').",
    "",
    historyLines ? `=== LỊCH SỬ HỘI THOẠI GẦN ĐÂY ===\n${historyLines}\n` : "",
    "=== LƯỢT HỎI HIỆN TẠI CỦA HỌC SINH ===",
    opts.currentText ? `Nội dung chữ: ${opts.currentText}` : "(Học sinh không gõ thêm chữ)",
    opts.hasImage ? "- Có ĐÍNH KÈM ẢNH BÀI TẬP (hãy đọc kỹ đề bài và hình vẽ trong ảnh)." : "",
    opts.hasAudio ? "- Có ĐÍNH KÈM GHI ÂM GIỌNG NÓI CỦA HỌC SINH (hãy lắng nghe câu hỏi trong audio, tóm tắt lại vào transcriptSummary rồi giải đáp)." : "",
    "",
    "Trả về ĐÚNG định dạng JSON theo schema.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildQuickAskHarvestPrompt(opts: {
  studentText: string;
  tutorReplyTex: string;
  hasImage: boolean;
  lessonCatalogSummary: string;
}): string {
  return [
    "Bạn là chuyên gia biên tập Ngân hàng câu hỏi Toán THPT chuẩn cấu trúc Bộ GD&ĐT 2025.",
    "Nhiệm vụ: Kiểm tra đề Toán mà học sinh vừa hỏi và (nếu đạt chuẩn chất lượng) chuyển hóa thành 1 bản ghi NHÁP hoàn chỉnh để giáo viên duyệt.",
    "",
    "TIÊU CHÍ CHẤP NHẬN (shouldHarvest = true):",
    "- Đề bài Toán phải HOÀN CHỈNH, đầy đủ dữ kiện, không mơ hồ, không phải câu hỏi hội thoại kiểu 'bước này sao ra vậy'.",
    "- Thuộc Mức 2 khá (level=2), Mức 3 Vận dụng (level=3), Mức 4 Vận dụng cao (level=4), hoặc bài toán thực tế hay.",
    "- Nếu đề bài thiếu dữ kiện, quá dễ (Mức 1 nhận biết đơn giản), hoặc không phải 1 bài toán hoàn chỉnh -> đặt shouldHarvest = false.",
    "",
    "QUY CHUẨN DẠNG CÂU HỎI:",
    "- multiple_choice: đúng 4 phương án trong options (không ghi tiền tố A./B./C./D.), answerTex là 1 chữ cái 'A' | 'B' | 'C' | 'D'.",
    "- true_false: đúng 4 mệnh đề trong options (không ghi a)/b)/c)/d)), answerTex dạng 'Đ,S,Đ,S'.",
    "- short_answer: options = [], answerTex là đáp số ngắn (vd '-1,5' hoặc '12').",
    "- essay: options = [], answerTex = '', explanationTex PHẢI gồm lời giải chi tiết kèm thang điểm chấm vắn tắt (barem điểm, vd: '+ Tìm đúng điều kiện: 0,25đ').",
    "- Mọi công thức toán bọc trong $...$, không rò mã LaTeX trần.",
    "- Nếu đề trong ảnh có hình vẽ hình học / đồ thị hàm số / bảng biến thiên quan trọng cần giữ ảnh gốc đối chiếu -> đặt hasFigureInImage = true.",
    "- Chọn grade trong ['Lớp 10', 'Lớp 11', 'Lớp 12', 'Ôn thi ĐGNL'] và chọn đúng tên bài lesson sát nhất trong DANH MỤC BÀI HỌC dưới đây.",
    "",
    "=== DANH MỤC BÀI HỌC HIỆN CÓ ===",
    opts.lessonCatalogSummary,
    "",
    "=== DỮ LIỆU TỪ LƯỢT HỎI CỦA HỌC SINH ===",
    opts.studentText ? `Đề / lời hỏi: ${opts.studentText}` : "(Đề nằm trong ảnh đính kèm)",
    `Lời giải tham khảo đã trả lời:\n${opts.tutorReplyTex.slice(0, 3500)}`,
    "",
    "Trả về ĐÚNG JSON theo schema.",
  ].join("\n");
}
