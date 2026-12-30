import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { MathText } from "./MathText";

// Tải ảnh bài làm trên giấy ở Tổng quan: Vision (Gemini API/OpenRouter)
// chấm từng câu, gắn mã kiến thức, cập nhật mức vững. Ảnh được thu nhỏ
// ngay trong trình duyệt (cạnh dài tối đa 1600px, JPEG) trước khi gửi
// để không vượt giới hạn của máy chủ; ảnh gốc không lưu lại.

type ScanResult = ApiResponse<typeof api, "adaptiveAnalyzePaperScan">;

function computeLaplacianSharpness(ctx: CanvasRenderingContext2D, w: number, h: number): { sharpness: number; contrast: number } {
  const sampleW = Math.min(w, 320);
  const sampleH = Math.min(h, 320);
  const sx = Math.max(0, Math.floor((w - sampleW) / 2));
  const sy = Math.max(0, Math.floor((h - sampleH) / 2));
  const img = ctx.getImageData(sx, sy, sampleW, sampleH).data;
  const gray = new Float32Array(sampleW * sampleH);
  let sumG = 0;
  for (let i = 0, p = 0; i < img.length; i += 4, p++) {
    const g = 0.299 * (img[i] ?? 0) + 0.587 * (img[i + 1] ?? 0) + 0.114 * (img[i + 2] ?? 0);
    gray[p] = g;
    sumG += g;
  }
  const meanG = sumG / Math.max(1, gray.length);
  let varG = 0;
  for (let p = 0; p < gray.length; p++) {
    const d = (gray[p] ?? 0) - meanG;
    varG += d * d;
  }
  const contrast = Math.sqrt(varG / Math.max(1, gray.length));
  let lapSum = 0;
  let lapSq = 0;
  let count = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = y * sampleW + x;
      const lap =
        4 * (gray[idx] ?? 0) -
        (gray[idx - 1] ?? 0) -
        (gray[idx + 1] ?? 0) -
        (gray[idx - sampleW] ?? 0) -
        (gray[idx + sampleW] ?? 0);
      lapSum += lap;
      lapSq += lap * lap;
      count++;
    }
  }
  const lapMean = lapSum / Math.max(1, count);
  const sharpness = Math.max(0, lapSq / Math.max(1, count) - lapMean * lapMean);
  return { sharpness, contrast };
}

async function fileToJpegBase64(file: File): Promise<{ base64: string; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  if (Math.min(bitmap.width, bitmap.height) < 320) {
    throw new Error("Ảnh quá nhỏ (dưới 320px) nên AI dễ đọc nhầm số mũ/dấu trừ — em chụp lại gần và rõ nét hơn nhé.");
  }
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Trình duyệt không đọc được ảnh này — em thử ảnh JPG/PNG khác nhé.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { sharpness, contrast } = computeLaplacianSharpness(context, canvas.width, canvas.height);
  if (sharpness < 18 || contrast < 14) {
    throw new Error(
      "Ảnh bài giấy hơi mờ hoặc thiếu sáng — hệ thống chặn gửi sớm để không làm mất lượt chấm AI của em. Em giữ chắc tay, chụp thẳng góc dưới ánh sáng rõ và viết tách dòng nhé!",
    );
  }
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { base64: dataUrl.split(",")[1] ?? "", previewUrl: dataUrl };
}

export function PaperScanPanel({ accessCode, sessionToken }: {
  accessCode?: string;
  sessionToken?: string;
}) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [imageBase64, setImageBase64] = useState("");
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const analyze = useMutation({
    mutationFn: () => api.adaptiveAnalyzePaperScan({
      accessCode, sessionToken, imageBase64, mimeType: "image/jpeg",
    }),
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ["adaptive-mastery"] });
    },
  });
  if (!accessCode && !sessionToken) return null;
  return <section className="data-panel" aria-label="Chấm bài làm trên giấy bằng ảnh">
    <div className="panel-head">
      <h2>Chấm bài giấy bằng ảnh</h2>
      <span>Chụp bài làm trên giấy — hệ thống chấm từng câu và cập nhật mức vững</span>
    </div>
    <input
      ref={inputRef} type="file" accept="image/jpeg,image/png" hidden
      aria-label="Chọn ảnh bài làm trên giấy"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setFileError("");
        setResult(null);
        void fileToJpegBase64(file)
          .then(({ base64, previewUrl: url }) => { setImageBase64(base64); setPreviewUrl(url); })
          .catch((error: unknown) => setFileError(error instanceof Error ? error.message : "Không đọc được ảnh này."));
      }}
    />
    <div className="row-actions">
      <button type="button" className="secondary" onClick={() => inputRef.current?.click()}>
        {previewUrl ? "Chọn ảnh khác" : "Tải ảnh bài giấy"}
      </button>
      {previewUrl ? <button
        type="button" className="primary"
        disabled={analyze.isPending || !imageBase64}
        onClick={() => analyze.mutate()}
      >{analyze.isPending ? "Đang phân tích ảnh…" : "Phân tích bài làm"}</button> : null}
    </div>
    {fileError ? <p className="error">{fileError}</p> : null}
    {previewUrl ? <img
      src={previewUrl} alt="Ảnh bài làm trên giấy em đã chọn"
      className="paper-scan-preview"
    /> : <p className="gate-note">
      Ảnh rõ nét, đủ sáng, thấy trọn các câu và đáp án em đã chọn/viết. Không cần chụp tên hay lớp.
    </p>}
    {analyze.error ? <p className="error">{String(analyze.error)}</p> : null}
    {result ? <div className="paper-scan-result" role="status">
      <p><b>Kết quả phân tích:</b> {result.summary}</p>
      <p className="gate-note">
        Đúng {result.questions.filter((q) => q.isCorrect).length}/{result.questions.length} câu
        {result.masteryUpdated ? ` · đã cập nhật mức vững cho ${result.masteryUpdated} câu` : ""}.
      </p>
      {result.questions.map((question, index) => <article
        key={index}
        className={`paper-scan-question${question.isCorrect ? " correct" : " wrong"}`}
      >
        <b>Câu {index + 1}: {question.isCorrect ? "Đúng" : "Chưa đúng"}</b>
        {question.questionText ? <MathText>{question.questionText}</MathText> : null}
        <span>
          Em chọn/viết: {question.selectedOption || "—"} · Đáp án đúng: {question.correctOption || "—"}
          {question.knowledgeCode ? ` · Bài ${question.knowledgeCode}` : ""}
          {question.confidence < 0.5 ? " · Ảnh chưa rõ, hệ thống chưa chắc chắn" : ""}
        </span>
        {question.errorType ? <span>Lỗi: {question.errorType}</span> : null}
        {question.feedback ? <MathText>{question.feedback}</MathText> : null}
      </article>)}
    </div> : null}
  </section>;
}
