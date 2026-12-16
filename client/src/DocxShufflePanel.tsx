import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { getTeacherToken } from "./api";
import { toast } from "./Toast";

type SectionKey = "I" | "II" | "III";
type PreviewTab = "exam-pdf" | "answer-pdf" | "answer-table";

interface ShuffleServiceStatus {
  ok?: boolean;
  pdf_preview_available?: boolean;
  message?: string;
}

interface AnalyzedQuestion {
  index?: number;
  number?: number | string;
  part?: string;
  section?: string;
  type?: string;
  text?: string;
  stem?: string;
  options?: string[];
  statements?: Array<{ label?: string; text?: string; answer?: boolean | string }>;
  answer?: string | Record<string, string | boolean>;
  has_formula?: boolean;
  has_image?: boolean;
}

interface AnalyzeResponse {
  detected_exam_code?: string;
  warnings?: string[];
  stats?: {
    total_questions?: number;
    part1_count?: number;
    part2_count?: number;
    part3_count?: number;
    formula_count?: number;
    image_count?: number;
    answered_count?: number;
    missing_answer_count?: number;
  };
  part_counts?: Partial<Record<SectionKey, number>>;
  formula_count?: number;
  image_count?: number;
  answer_status?: {
    complete?: boolean;
    answered?: number;
    total?: number;
    missing?: number;
  };
  answer_key?: {
    part1?: Record<string, string>;
    part2?: Record<string, Record<string, string>>;
    part3?: Record<string, string>;
  };
  questions?: AnalyzedQuestion[];
}

interface AnswerKeyState {
  part1: Record<string, string>;
  part2: Record<string, Record<string, string>>;
  part3: Record<string, string>;
}

interface ExamVariantResult {
  code: string;
  exam_docx?: string;
  answer_docx?: string;
  mapping_csv?: string;
  exam_pdf?: string;
  answer_pdf?: string;
  answers?: Array<{
    question?: number | string;
    part?: string;
    answer?: string;
    source_question?: number | string;
    source_answer?: string;
  }>;
}

interface ShuffleResponse {
  job_id: string;
  zip_file?: string;
  pdf_preview_available?: boolean;
  variants?: ExamVariantResult[];
  codes?: string[];
  files?: Record<string, unknown>;
}

const cardStyle: CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  boxShadow: "var(--shadow)",
  padding: "16px",
  marginBottom: "16px",
};

const statBoxStyle: CSSProperties = {
  background: "var(--surface-2)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "12px",
};

const tableCellStyle: CSSProperties = {
  borderBottom: "1px solid var(--border)",
  padding: "8px 10px",
  textAlign: "left",
  fontSize: "13px",
};

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = getTeacherToken();
  if (token) {
    headers["x-teacher-token"] = token;
  }
  return headers;
}

function withTeacherTokenQuery(urlPath: string): string {
  const token = getTeacherToken();
  if (!token) return urlPath;
  const sep = urlPath.includes("?") ? "&" : "?";
  return `${urlPath}${sep}teacherToken=${encodeURIComponent(token)}`;
}

function cloneAnswerKey(src: AnswerKeyState): AnswerKeyState {
  const part2Copy: Record<string, Record<string, string>> = {};
  for (const [k, v] of Object.entries(src.part2)) {
    part2Copy[k] = { ...v };
  }
  return {
    part1: { ...src.part1 },
    part2: part2Copy,
    part3: { ...src.part3 },
  };
}

function normalizeAnswerKey(data: AnalyzeResponse): AnswerKeyState {
  const result: AnswerKeyState = {
    part1: { ...(data.answer_key?.part1 ?? {}) },
    part2: {},
    part3: { ...(data.answer_key?.part3 ?? {}) },
  };
  for (const [qKey, val] of Object.entries(data.answer_key?.part2 ?? {})) {
    result.part2[qKey] = { ...val };
  }
  const questions = data.questions ?? [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q) continue;
    const qId = String(q.number ?? q.index ?? i + 1);
    const partRaw = (q.part ?? q.section ?? "").toUpperCase();
    if (partRaw.includes("III") || partRaw === "3" || q.type === "short") {
      if (result.part3[qId] === undefined) {
        result.part3[qId] = typeof q.answer === "string" ? q.answer : "";
      }
    } else if (partRaw.includes("II") || partRaw === "2" || q.type === "tf" || q.type === "true_false") {
      if (result.part2[qId] === undefined) {
        const map: Record<string, string> = { a: "Đ", b: "Đ", c: "Đ", d: "Đ" };
        if (q.answer && typeof q.answer === "object") {
          for (const sub of ["a", "b", "c", "d"]) {
            const rawVal = (q.answer as Record<string, string | boolean | undefined>)[sub];
            if (typeof rawVal === "boolean") {
              map[sub] = rawVal ? "Đ" : "S";
            } else if (typeof rawVal === "string" && rawVal.trim()) {
              map[sub] = rawVal.trim().toUpperCase().startsWith("S") ? "S" : "Đ";
            }
          }
        }
        result.part2[qId] = map;
      }
    } else {
      if (result.part1[qId] === undefined) {
        result.part1[qId] = typeof q.answer === "string" ? q.answer : "";
      }
    }
  }
  return result;
}

export function DocxShufflePanel() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [serviceStatus, setServiceStatus] = useState<ShuffleServiceStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string>("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);

  const [originalAnswerKey, setOriginalAnswerKey] = useState<AnswerKeyState>({ part1: {}, part2: {}, part3: {} });
  const [answerKey, setAnswerKey] = useState<AnswerKeyState>({ part1: {}, part2: {}, part3: {} });
  const [answerEdited, setAnswerEdited] = useState<boolean>(false);
  const [showQuestions, setShowQuestions] = useState<boolean>(false);

  const [variantCount, setVariantCount] = useState<number>(4);
  const [startCode, setStartCode] = useState<string>("101");
  const [headerTitle, setHeaderTitle] = useState<string>("");
  const [seed, setSeed] = useState<string>("");
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);
  const [shuffleTfStatements, setShuffleTfStatements] = useState<boolean>(true);
  const [pairStatements, setPairStatements] = useState<boolean>(true);
  const [stripMarks, setStripMarks] = useState<boolean>(true);
  const [applySections, setApplySections] = useState<Record<SectionKey, boolean>>({
    I: true,
    II: true,
    III: true,
  });

  const [shuffling, setShuffling] = useState<boolean>(false);
  const [shuffleResult, setShuffleResult] = useState<ShuffleResponse | null>(null);
  const [selectedVariantCode, setSelectedVariantCode] = useState<string>("");
  const [previewTab, setPreviewTab] = useState<PreviewTab>("exam-pdf");

  const checkServiceStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError("");
    try {
      const res = await fetch("/api/docx-shuffle/status", {
        method: "GET",
        headers: buildHeaders(),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as ShuffleServiceStatus;
      setServiceStatus(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không kết nối được máy trộn đề";
      setStatusError(msg);
      setServiceStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkServiceStatus();
  }, [checkServiceStatus]);

  const handleAnalyzeFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".docx")) {
      toast.error("Định dạng không hợp lệ", "Vui lòng chọn tệp Word (.docx).");
      return;
    }
    setSelectedFile(file);
    setAnalyzing(true);
    setShuffleResult(null);
    setSelectedVariantCode("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/docx-shuffle/analyze", {
        method: "POST",
        headers: buildHeaders(),
        body: formData,
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as AnalyzeResponse;
      setAnalysis(data);
      const parsedKey = normalizeAnswerKey(data);
      setOriginalAnswerKey(cloneAnswerKey(parsedKey));
      setAnswerKey(cloneAnswerKey(parsedKey));
      setAnswerEdited(false);
      toast.success("Phân tích đề thành công", `Đã đọc tệp ${file.name}`);
    } catch (err) {
      toast.fromError(err, "Lỗi phân tích tệp .docx");
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const projectedCodes = useMemo(() => {
    const count = Math.max(1, Math.min(50, Number.isFinite(variantCount) ? variantCount : 1));
    const trimmed = startCode.trim() || "101";
    const num = Number.parseInt(trimmed, 10);
    if (!Number.isNaN(num) && /^\d+$/.test(trimmed)) {
      const first = String(num).padStart(trimmed.length, "0");
      const last = String(num + count - 1).padStart(trimmed.length, "0");
      return count === 1 ? first : `${first} – ${last}`;
    }
    return `${trimmed} (${count} mã)`;
  }, [variantCount, startCode]);

  const statsSummary = useMemo(() => {
    if (!analysis) {
      return {
        part1: 0,
        part2: 0,
        part3: 0,
        total: 0,
        formulas: 0,
        images: 0,
        examCode: "—",
        answerComplete: false,
        answered: 0,
        missing: 0,
      };
    }
    const part1 = analysis.part_counts?.I ?? analysis.stats?.part1_count ?? Object.keys(answerKey.part1).length;
    const part2 = analysis.part_counts?.II ?? analysis.stats?.part2_count ?? Object.keys(answerKey.part2).length;
    const part3 = analysis.part_counts?.III ?? analysis.stats?.part3_count ?? Object.keys(answerKey.part3).length;
    const total = analysis.stats?.total_questions ?? part1 + part2 + part3;
    const formulas = analysis.formula_count ?? analysis.stats?.formula_count ?? 0;
    const images = analysis.image_count ?? analysis.stats?.image_count ?? 0;
    const examCode = analysis.detected_exam_code?.trim() || "Chưa rõ";
    const answered = analysis.answer_status?.answered ?? analysis.stats?.answered_count ?? 0;
    const missing = analysis.answer_status?.missing ?? analysis.stats?.missing_answer_count ?? 0;
    const answerComplete = analysis.answer_status?.complete ?? missing === 0;
    return { part1, part2, part3, total, formulas, images, examCode, answerComplete, answered, missing };
  }, [analysis, answerKey]);

  const activeVariant = useMemo((): ExamVariantResult | null => {
    if (!shuffleResult?.variants || shuffleResult.variants.length === 0) return null;
    const found = shuffleResult.variants.find((v) => v.code === selectedVariantCode);
    return found ?? shuffleResult.variants[0] ?? null;
  }, [shuffleResult, selectedVariantCode]);

  const handleRestoreAnswers = () => {
    setAnswerKey(cloneAnswerKey(originalAnswerKey));
    setAnswerEdited(false);
    toast.info("Đã khôi phục đáp án gốc");
  };

  const handleSetPart1Answer = (qId: string, opt: string) => {
    setAnswerKey((prev) => ({
      ...prev,
      part1: { ...prev.part1, [qId]: opt },
    }));
    setAnswerEdited(true);
  };

  const handleTogglePart2Answer = (qId: string, sub: string) => {
    setAnswerKey((prev) => {
      const currentRow = prev.part2[qId] ?? { a: "Đ", b: "Đ", c: "Đ", d: "Đ" };
      const currentVal = currentRow[sub] ?? "Đ";
      const nextVal = currentVal === "Đ" ? "S" : "Đ";
      return {
        ...prev,
        part2: {
          ...prev.part2,
          [qId]: { ...currentRow, [sub]: nextVal },
        },
      };
    });
    setAnswerEdited(true);
  };

  const handleSetPart3Answer = (qId: string, val: string) => {
    setAnswerKey((prev) => ({
      ...prev,
      part3: { ...prev.part3, [qId]: val },
    }));
    setAnswerEdited(true);
  };

  const handleShuffleSubmit = async () => {
    if (!selectedFile) {
      toast.error("Chưa chọn tệp", "Vui lòng tải lên tệp .docx ở Bước 1.");
      return;
    }
    const safeCount = Math.max(1, Math.min(50, Number.isFinite(variantCount) ? variantCount : 4));
    const enabledSections = (["I", "II", "III"] as SectionKey[]).filter((s) => applySections[s]);
    setShuffling(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("num_variants", String(safeCount));
      formData.append("start_code", startCode.trim() || "101");
      if (headerTitle.trim()) formData.append("header_title", headerTitle.trim());
      if (seed.trim()) formData.append("seed", seed.trim());
      formData.append("shuffle_questions", String(shuffleQuestions));
      formData.append("shuffle_options", String(shuffleOptions));
      formData.append("shuffle_tf_statements", String(shuffleTfStatements));
      formData.append("pair_statements", String(pairStatements));
      formData.append("strip_marks", String(stripMarks));
      formData.append("sections", JSON.stringify(enabledSections));
      if (answerEdited) {
        formData.append("answer_key", JSON.stringify(answerKey));
      }

      const res = await fetch("/api/docx-shuffle/shuffle", {
        method: "POST",
        headers: buildHeaders(),
        body: formData,
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as ShuffleResponse;
      setShuffleResult(data);
      const firstVariant = data.variants?.[0];
      if (firstVariant) {
        setSelectedVariantCode(firstVariant.code);
      } else if (data.codes?.[0]) {
        setSelectedVariantCode(data.codes[0] ?? "");
      }
      setPreviewTab(data.pdf_preview_available ? "exam-pdf" : "answer-table");
      toast.success("Trộn đề thành công", `Đã tạo ${safeCount} mã đề.`);
    } catch (err) {
      toast.fromError(err, "Lỗi khi trộn đề Word");
    } finally {
      setShuffling(false);
    }
  };

  const handleCopyAnswers = async () => {
    if (!activeVariant) return;
    const rows = activeVariant.answers ?? [];
    const text = rows
      .map((r, idx) => `Câu ${r.question ?? idx + 1}: ${r.answer ?? ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text || `Mã đề ${activeVariant.code}`);
      toast.success("Đã chép đáp án", `Mã đề ${activeVariant.code}`);
    } catch (err) {
      toast.fromError(err, "Không thể chép vào clipboard");
    }
  };

  const jobId = shuffleResult?.job_id ?? "";
  const zipHref = jobId && shuffleResult?.zip_file
    ? withTeacherTokenQuery(`/api/docx-shuffle/jobs/${jobId}/files/${encodeURIComponent(shuffleResult.zip_file)}`)
    : "";
  const examDocxHref = jobId && activeVariant?.exam_docx
    ? withTeacherTokenQuery(`/api/docx-shuffle/jobs/${jobId}/files/${encodeURIComponent(activeVariant.exam_docx)}`)
    : "";
  const answerDocxHref = jobId && activeVariant?.answer_docx
    ? withTeacherTokenQuery(`/api/docx-shuffle/jobs/${jobId}/files/${encodeURIComponent(activeVariant.answer_docx)}`)
    : "";
  const mappingCsvHref = jobId && activeVariant?.mapping_csv
    ? withTeacherTokenQuery(`/api/docx-shuffle/jobs/${jobId}/files/${encodeURIComponent(activeVariant.mapping_csv)}`)
    : "";
  const examPdfPreviewSrc = jobId && activeVariant?.exam_pdf
    ? withTeacherTokenQuery(`/api/docx-shuffle/jobs/${jobId}/preview/${encodeURIComponent(activeVariant.exam_pdf)}`)
    : "";
  const answerPdfPreviewSrc = jobId && activeVariant?.answer_pdf
    ? withTeacherTokenQuery(`/api/docx-shuffle/jobs/${jobId}/preview/${encodeURIComponent(activeVariant.answer_pdf)}`)
    : "";

  return (
    <section className="studio-home" style={{ color: "var(--text)" }}>
      <header className="studio-heading">
        <div>
          <span>Công cụ giáo viên</span>
          <h1>Trộn đề Word (.docx)</h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: "13px",
              padding: "4px 10px",
              borderRadius: "999px",
              border: "1px solid var(--border)",
              background: "var(--surface-2)",
              color: statusError ? "var(--danger)" : serviceStatus?.ok ? "var(--success)" : "var(--dim)",
            }}
          >
            {statusLoading
              ? "Đang kiểm tra máy trộn..."
              : statusError
                ? `Lỗi kết nối: ${statusError}`
                : serviceStatus?.ok
                  ? "Máy trộn sẵn sàng"
                  : "Chưa rõ trạng thái"}
          </span>
          <button type="button" className="secondary" onClick={() => void checkServiceStatus()} disabled={statusLoading}>
            Kiểm tra lại
          </button>
        </div>
      </header>

      {/* Bước 1: Tiền xử lý */}
      <div style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: "16px" }}>Bước 1 · Tiền xử lý & Kiểm tra đề gốc</h2>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files[0] ?? null;
            if (dropped) void handleAnalyzeFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: `2px dashed ${isDragging ? "var(--accent)" : "var(--border)"}`,
            background: isDragging ? "var(--surface-2)" : "var(--bg)",
            borderRadius: "var(--radius)",
            padding: "24px",
            textAlign: "center",
            cursor: "pointer",
            marginBottom: "14px",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (f) void handleAnalyzeFile(f);
            }}
          />
          <div style={{ fontWeight: 600, marginBottom: "4px" }}>
            {analyzing
              ? "Đang phân tích đề Word..."
              : selectedFile
                ? `Tệp đã chọn: ${selectedFile.name}`
                : "Kéo thả tệp .docx vào đây hoặc bấm để chọn tệp"}
          </div>
          <div style={{ fontSize: "13px", color: "var(--dim)" }}>
            Hỗ trợ đề Toán cấu trúc 3 phần (Trắc nghiệm, Đúng/Sai, Trả lời ngắn) kèm công thức & hình vẽ.
          </div>
        </div>

        {analysis && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "10px",
                marginBottom: "14px",
              }}
            >
              <div style={statBoxStyle}>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>Tổng số câu theo phần</div>
                <div style={{ fontSize: "18px", fontWeight: 700 }}>{statsSummary.total} câu</div>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>
                  I: {statsSummary.part1} · II: {statsSummary.part2} · III: {statsSummary.part3}
                </div>
              </div>
              <div style={statBoxStyle}>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>Công thức & Hình vẽ</div>
                <div style={{ fontSize: "18px", fontWeight: 700 }}>
                  {statsSummary.formulas} / {statsSummary.images}
                </div>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>Công thức · Hình ảnh</div>
              </div>
              <div style={statBoxStyle}>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>Mã đề gốc nhận diện</div>
                <div style={{ fontSize: "18px", fontWeight: 700 }}>{statsSummary.examCode}</div>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>detected_exam_code</div>
              </div>
              <div style={statBoxStyle}>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>Trạng thái đáp án</div>
                <div
                  style={{
                    fontSize: "16px",
                    fontWeight: 700,
                    color: statsSummary.answerComplete ? "var(--success)" : "var(--danger)",
                  }}
                >
                  {statsSummary.answerComplete ? "Đủ đáp án" : `Thiếu ${statsSummary.missing} câu`}
                </div>
                <div style={{ fontSize: "12px", color: "var(--dim)" }}>
                  Đã có {statsSummary.answered}/{statsSummary.total} câu
                </div>
              </div>
            </div>

            {(analysis.warnings?.length ?? 0) > 0 && (
              <div
                style={{
                  background: "var(--surface-2)",
                  border: "1px solid var(--danger)",
                  borderRadius: "var(--radius)",
                  padding: "10px 12px",
                  marginBottom: "14px",
                }}
              >
                <div style={{ fontWeight: 600, color: "var(--danger)", marginBottom: "6px" }}>Cảnh báo tiền xử lý</div>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px" }}>
                  {(analysis.warnings ?? []).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
              <strong>Bảng chỉnh sửa trực tiếp đáp án gốc {answerEdited ? "(đã chỉnh sửa)" : ""}</strong>
              <div style={{ display: "flex", gap: "8px" }}>
                <button type="button" className="text-button" onClick={handleRestoreAnswers}>
                  Khôi phục đáp án gốc
                </button>
                <button type="button" className="secondary" onClick={() => setShowQuestions((v) => !v)}>
                  {showQuestions ? "Ẩn nội dung câu hỏi" : `Xem nội dung câu hỏi (${analysis.questions?.length ?? 0})`}
                </button>
              </div>
            </div>

            <div style={{ overflowX: "auto", marginBottom: "12px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={tableCellStyle}>Phần</th>
                    <th style={tableCellStyle}>Câu</th>
                    <th style={tableCellStyle}>Đáp án gốc</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(answerKey.part1).map((qId) => (
                    <tr key={`p1-${qId}`}>
                      <td style={tableCellStyle}>Phần I</td>
                      <td style={tableCellStyle}>Câu {qId}</td>
                      <td style={tableCellStyle}>
                        <div style={{ display: "flex", gap: "6px" }}>
                          {["A", "B", "C", "D"].map((opt) => {
                            const active = answerKey.part1[qId] === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                className={active ? "primary" : "secondary"}
                                style={{ padding: "4px 10px", minWidth: "34px" }}
                                onClick={() => handleSetPart1Answer(qId, opt)}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {Object.keys(answerKey.part2).map((qId) => {
                    const row = answerKey.part2[qId] ?? {};
                    return (
                      <tr key={`p2-${qId}`}>
                        <td style={tableCellStyle}>Phần II</td>
                        <td style={tableCellStyle}>Câu {qId}</td>
                        <td style={tableCellStyle}>
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                            {["a", "b", "c", "d"].map((sub) => {
                              const val = row[sub] ?? "Đ";
                              return (
                                <button
                                  key={sub}
                                  type="button"
                                  className="secondary"
                                  style={{
                                    padding: "4px 10px",
                                    color: val === "Đ" ? "var(--success)" : "var(--danger)",
                                    fontWeight: 600,
                                  }}
                                  onClick={() => handleTogglePart2Answer(qId, sub)}
                                >
                                  {sub}): {val}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {Object.keys(answerKey.part3).map((qId) => (
                    <tr key={`p3-${qId}`}>
                      <td style={tableCellStyle}>Phần III</td>
                      <td style={tableCellStyle}>Câu {qId}</td>
                      <td style={tableCellStyle}>
                        <input
                          type="text"
                          value={answerKey.part3[qId] ?? ""}
                          onChange={(e) => handleSetPart3Answer(qId, e.target.value)}
                          placeholder="Nhập đáp số..."
                          style={{
                            padding: "5px 8px",
                            borderRadius: "var(--radius)",
                            border: "1px solid var(--border)",
                            background: "var(--bg)",
                            color: "var(--text)",
                            width: "180px",
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {showQuestions && (
              <div style={{ display: "grid", gap: "8px", maxHeight: "360px", overflowY: "auto", padding: "8px", background: "var(--surface-2)", borderRadius: "var(--radius)" }}>
                {(analysis.questions ?? []).map((q, idx) => (
                  <div key={idx} style={{ padding: "8px 10px", background: "var(--surface)", borderRadius: "var(--radius)", border: "1px solid var(--border)" }}>
                    <div style={{ fontWeight: 600, fontSize: "13px", marginBottom: "4px" }}>
                      {q.part ?? q.section ?? "Câu"} · Câu {q.number ?? idx + 1}
                    </div>
                    <div style={{ fontSize: "13px", whiteSpace: "pre-wrap" }}>{q.text ?? q.stem ?? ""}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Bước 2: Cấu hình & Gửi máy trộn */}
      <div style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: "16px" }}>Bước 2 · Cấu hình & Gửi máy trộn</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "14px" }}>
          <div>
            <label style={{ display: "block", fontSize: "13px", marginBottom: "6px", color: "var(--dim)" }}>
              Số lượng mã đề (1–50)
            </label>
            <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
              {[2, 4, 6, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={variantCount === n ? "primary" : "secondary"}
                  onClick={() => setVariantCount(n)}
                >
                  {n}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={50}
                value={variantCount}
                onChange={(e) => setVariantCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                style={{
                  width: "72px",
                  padding: "6px 8px",
                  borderRadius: "var(--radius)",
                  border: "1px solid var(--border)",
                  background: "var(--bg)",
                  color: "var(--text)",
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "13px", marginBottom: "6px", color: "var(--dim)" }}>
              Mã đề bắt đầu (Dải dự kiến: <strong>{projectedCodes}</strong>)
            </label>
            <input
              type="text"
              value={startCode}
              onChange={(e) => setStartCode(e.target.value)}
              placeholder="101"
              style={{
                width: "100%",
                padding: "7px 10px",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--text)",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "13px", marginBottom: "6px", color: "var(--dim)" }}>
              Tiêu đề chèn đầu trang (tùy chọn)
            </label>
            <input
              type="text"
              value={headerTitle}
              onChange={(e) => setHeaderTitle(e.target.value)}
              placeholder="VD: ĐỀ KIỂM TRA HỌC KÌ I"
              style={{
                width: "100%",
                padding: "7px 10px",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--text)",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "13px", marginBottom: "6px", color: "var(--dim)" }}>
              Seed ngẫu nhiên (tùy chọn)
            </label>
            <input
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder="Để trống để sinh tự động"
              style={{
                width: "100%",
                padding: "7px 10px",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--text)",
              }}
            />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "8px", marginBottom: "14px", fontSize: "14px" }}>
          <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
            Trộn thứ tự câu hỏi
          </label>
          <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
            Trộn phương án A–D
          </label>
          <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input type="checkbox" checked={shuffleTfStatements} onChange={(e) => setShuffleTfStatements(e.target.checked)} />
            Trộn ý Đúng/Sai a–d
          </label>
          <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input type="checkbox" checked={pairStatements} onChange={(e) => setPairStatements(e.target.checked)} />
            Giữ cặp logic (a,b) và (c,d)
          </label>
          <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input type="checkbox" checked={stripMarks} onChange={(e) => setStripMarks(e.target.checked)} />
            Xóa gạch chân / chữ đỏ / ẩn dòng Đáp số
          </label>
        </div>

        <div style={{ display: "flex", gap: "14px", alignItems: "center", flexWrap: "wrap", marginBottom: "14px", fontSize: "14px" }}>
          <span style={{ color: "var(--dim)" }}>Áp dụng trộn cho phần:</span>
          {(["I", "II", "III"] as SectionKey[]).map((sec) => (
            <label key={sec} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={applySections[sec]}
                onChange={(e) => setApplySections((prev) => ({ ...prev, [sec]: e.target.checked }))}
              />
              Phần {sec}
            </label>
          ))}
        </div>

        <button
          type="button"
          className="primary"
          disabled={!selectedFile || shuffling}
          onClick={() => void handleShuffleSubmit()}
        >
          {shuffling ? "Đang trộn đề..." : "Bắt đầu trộn đề"}
        </button>
      </div>

      {/* Bước 3: Xem trước & Tải xuống */}
      {shuffleResult && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "16px" }}>Bước 3 · Xem trước & Tải xuống</h2>
            {zipHref && (
              <a href={zipHref} download className="primary" style={{ textDecoration: "none", display: "inline-block" }}>
                Tải trọn bộ (.zip)
              </a>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
            {(shuffleResult.variants ?? []).map((v) => (
              <button
                key={v.code}
                type="button"
                className={activeVariant?.code === v.code ? "primary" : "secondary"}
                onClick={() => setSelectedVariantCode(v.code)}
              >
                Mã {v.code}
              </button>
            ))}
          </div>

          {activeVariant && (
            <>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
                {examDocxHref && (
                  <a href={examDocxHref} download className="secondary" style={{ textDecoration: "none" }}>
                    Tải Đề in (.docx)
                  </a>
                )}
                {answerDocxHref && (
                  <a href={answerDocxHref} download className="secondary" style={{ textDecoration: "none" }}>
                    Tải Bảng đáp án (.docx)
                  </a>
                )}
                {mappingCsvHref && (
                  <a href={mappingCsvHref} download className="secondary" style={{ textDecoration: "none" }}>
                    Tải File đối chiếu (.csv)
                  </a>
                )}
                <button type="button" className="text-button" onClick={() => void handleCopyAnswers()}>
                  Chép nhanh đáp án
                </button>
              </div>

              <div className="bank-tabs" style={{ marginBottom: "12px" }}>
                {shuffleResult.pdf_preview_available && (
                  <>
                    <button
                      type="button"
                      className={previewTab === "exam-pdf" ? "primary" : "secondary"}
                      onClick={() => setPreviewTab("exam-pdf")}
                    >
                      Xem trang in Đề thi
                    </button>
                    <button
                      type="button"
                      className={previewTab === "answer-pdf" ? "primary" : "secondary"}
                      onClick={() => setPreviewTab("answer-pdf")}
                    >
                      Xem trang in Bảng đáp án
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={previewTab === "answer-table" ? "primary" : "secondary"}
                  onClick={() => setPreviewTab("answer-table")}
                >
                  Bảng đáp án & Đối chiếu câu gốc
                </button>
              </div>

              {previewTab === "exam-pdf" && examPdfPreviewSrc && (
                <iframe
                  title={`Xem trước đề ${activeVariant.code}`}
                  src={examPdfPreviewSrc}
                  style={{ width: "100%", height: "640px", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}
                />
              )}

              {previewTab === "answer-pdf" && answerPdfPreviewSrc && (
                <iframe
                  title={`Xem trước đáp án ${activeVariant.code}`}
                  src={answerPdfPreviewSrc}
                  style={{ width: "100%", height: "640px", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}
                />
              )}

              {previewTab === "answer-table" && (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th style={tableCellStyle}>Câu</th>
                        <th style={tableCellStyle}>Phần</th>
                        <th style={tableCellStyle}>Đáp án</th>
                        <th style={tableCellStyle}>Câu gốc</th>
                        <th style={tableCellStyle}>Đáp án gốc</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(activeVariant.answers ?? []).map((row, idx) => (
                        <tr key={idx}>
                          <td style={tableCellStyle}>{row.question ?? idx + 1}</td>
                          <td style={tableCellStyle}>{row.part ?? "—"}</td>
                          <td style={tableCellStyle}><strong>{row.answer ?? ""}</strong></td>
                          <td style={tableCellStyle}>{row.source_question ?? "—"}</td>
                          <td style={tableCellStyle}>{row.source_answer ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
