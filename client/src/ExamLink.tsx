// Trang thi trực tuyến qua link chia sẻ: /thi/<token> .
// Luồng: mở link → nhập mật khẩu đề (nếu có) → xác nhận người làm bài
// → "Em có phải…?" (chỉ khi trình duyệt lưu bài dở của tên khác) → vào
// thẳng bài làm, không còn màn chờ "Bắt đầu làm bài" (mục 11: xác nhận
// danh tính xong là tự mở lượt làm bài) → làm bài có đồng hồ đếm ngược
// + tự lưu + giám sát chuyển tab → màn xác nhận nộp liệt kê câu chưa làm
// → nộp bài → xem kết quả theo đúng quyền hiển thị mà giáo viên đã đặt
// cho link. Trên mobile (≤1100px) bài thi hiện 1 câu/1 màn + thanh
// chuyển câu cố định ở đáy (mục 20); desktop vẫn cuộn dài toàn bài.
// Xác nhận người làm bài có 2 chế độ theo cấu hình link: "registered" =
// đăng nhập bằng email + mã OTP (chỉ học sinh đã đăng ký email); "open"
// = ai cũng được, chỉ cần nhập họ và tên + lớp, nhận một mã khách để làm
// tiếp khi tải lại trang.
// Trang này LUÔN sáng (ghi đè biến màu trong phạm vi .exam-link) bất kể
// chế độ sáng/tối đã lưu của app — theo đúng yêu cầu giao diện sáng.
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ExamAttemptQuestion, type ExamAttemptResult, type ExamAttemptResultItem, type ExamAttemptSubmitResult } from "./api";
import { MathText, stripDuplicateOptionLabel } from "./MathText";
import { SharedStemBlock, stemGroupsByIndex, stemGroupStarts } from "./SharedStem";
import { ShortAnswerBoxes } from "./ShortAnswerBoxes";
import { formatActionError, toast } from "./Toast";
import { AdaptiveWrongHelp } from "./AdaptiveWrongHelp";
import { OtpSixDigitsInput } from "./OtpSixDigitsInput";
import { PreExamFormulaGate } from "./PreExamFormulaGate";
import { StudentPlusModal, openStudentPlusModal, useStudentPlusStatus } from "./StudentPlusModal";
import { SolutionStepTutor } from "./SolutionStepTutor";
import { StudentFeedbackButton } from "./StudentFeedbackModal";
import {
  CasioGuideButton,
  CasioOpenButton,
  extractCasioKeysFromText,
  setExamInProgressLock,
} from "./CasioDrawer";
import { CasioSkillReferenceStrip } from "./CasioSkillReferenceCard";
import { ShareFrameButton } from "./ShareFrameButton";

export function parseExamLinkToken(): string {
  try {
    const match = window.location.pathname.match(/^\/thi\/([A-Za-z0-9_-]+)\/?$/);
    return match?.[1] ?? "";
  } catch {
    return "";
  }
}

const TYPE_LABELS: Record<ExamAttemptQuestion["questionType"], string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
};

const STATEMENT_LETTERS = ["a", "b", "c", "d"];

const fmtDateTime = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

// Điểm máy chủ trả theo thang 1000 (1000 = 10,0 điểm) — hiện dạng 8,50.
const fmtScore = (value: number | null | undefined): string =>
  value === null || value === undefined ? "—" : (value / 100).toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtRemaining = (totalSeconds: number): string => {
  const total = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${minutes}:${String(secs).padStart(2, "0")}`;
};

const examDraftStorageKey = (attemptId: number) => `ht-exam-draft:${attemptId}`; interface ExamDraftPayload { answers: Record<number, string>; unsyncedIds: number[]; } const loadExamDraft = (attemptId: number): ExamDraftPayload | null => { try { const raw = window.localStorage.getItem(examDraftStorageKey(attemptId)); if (!raw) return null; const parsed = JSON.parse(raw) as { answers?: Record<string, unknown>; unsyncedIds?: unknown }; const answers: Record<number, string> = {}; if (parsed && typeof parsed.answers === "object" && parsed.answers !== null) { for (const [k, v] of Object.entries(parsed.answers)) { const id = Number(k); if (Number.isInteger(id) && id > 0 && typeof v === "string") answers[id] = v; } } const unsyncedIds = Array.isArray(parsed?.unsyncedIds) ? [...new Set(parsed.unsyncedIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))] : []; return { answers, unsyncedIds }; } catch { return null; } }; const saveExamDraft = (attemptId: number, payload: ExamDraftPayload): void => { try { window.localStorage.setItem(examDraftStorageKey(attemptId), JSON.stringify(payload)); } catch { /* bỏ qua */ } }; const clearExamDraft = (attemptId: number): void => { try { window.localStorage.removeItem(examDraftStorageKey(attemptId)); } catch { /* bỏ qua */ } }; // savedAnswers máy chủ trả có thể là bản đồ {questionId: value} hoặc
// mảng [{questionId, value}] — chuẩn hoá về bản đồ để dùng chung.
const normalizeSavedAnswers = (saved: unknown): Record<number, string> => {
  const out: Record<number, string> = {};
  if (Array.isArray(saved)) {
    for (const item of saved) {
      if (item && typeof item === "object" && typeof (item as { questionId?: unknown }).questionId === "number") {
        out[(item as { questionId: number }).questionId] = String((item as { value?: unknown }).value ?? "");
      }
    }
    return out;
  }
  if (saved && typeof saved === "object") {
    for (const [key, value] of Object.entries(saved as Record<string, unknown>)) {
      const id = Number(key);
      if (Number.isFinite(id)) out[id] = String(value ?? "");
    }
  }
  return out;
};

// Bảng đáp án mặc định mở trên màn hình rộng, thu gọn trên điện thoại
// (≤480px) để thanh dính (đồng hồ + bảng) không chiếm quá nhiều chiều
// cao khi làm bài — học sinh vẫn bấm "Mở bảng đáp án" để xem khi cần.
// Số câu đã làm vẫn hiện ở cả đồng hồ và đầu bảng nên không mất thông tin.
const paletteDefaultOpen = (): boolean => typeof window === "undefined" ? true : window.innerWidth > 480;

type ActiveAttempt = {
  attemptId: number;
  deadlineAt: number;
  questions: ExamAttemptQuestion[];
  tabSwitchCount: number;
  resumed: boolean;
};

interface EssayPhotoItem {
  key: string;
  url: string;
}

function parseEssayAnswerClient(raw: string): { text: string; photos: EssayPhotoItem[] } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { text: "", photos: [] };
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as { __essay?: unknown; text?: unknown; photos?: unknown };
      if (obj && obj.__essay) {
        const text = typeof obj.text === "string" ? obj.text : "";
        const photos = Array.isArray(obj.photos)
          ? obj.photos
              .filter((p): p is { key?: unknown; url?: unknown } => Boolean(p && typeof p === "object"))
              .map((p) => ({ key: String(p.key ?? ""), url: String(p.url ?? "") }))
              .filter((p) => p.url.length > 0)
              .slice(0, 3)
          : [];
        return { text, photos };
      }
    } catch {
      // Fallback sang chữ thuần
    }
  }
  return { text: raw, photos: [] };
}

function serializeEssayAnswerClient(text: string, photos: EssayPhotoItem[]): string {
  if (!photos.length) return text;
  return JSON.stringify({ __essay: 1, text, photos: photos.slice(0, 3) });
}

async function compressEssayPhotoFile(file: File): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Tệp không phải ảnh hợp lệ."));
    el.src = dataUrl;
  });
  const maxDim = 1600;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) throw new Error("Trình duyệt không hỗ trợ nén ảnh.");
  ctx2d.fillStyle = "#ffffff";
  ctx2d.fillRect(0, 0, w, h);
  ctx2d.drawImage(img, 0, 0, w, h);
  for (const quality of [0.82, 0.68, 0.54, 0.42]) {
    const out = canvas.toDataURL("image/jpeg", quality);
    const b64 = out.replace(/^data:image\/jpeg;base64,/, "");
    const approxBytes = Math.ceil((b64.length * 3) / 4);
    if (approxBytes <= 1_150_000 || quality === 0.42) {
      return { base64: b64, mimeType: "image/jpeg" };
    }
  }
  throw new Error("Ảnh quá lớn — hãy chọn ảnh nhẹ hơn.");
}

function EssayStudentAnswerInput({
  attemptId,
  questionId,
  rawValue,
  sessionToken,
  guestToken,
  onChange,
}: {
  attemptId: number;
  questionId: number;
  rawValue: string;
  sessionToken?: string;
  guestToken?: string;
  onChange: (nextRaw: string) => void;
}) {
  const parsed = parseEssayAnswerClient(rawValue);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    const remaining = 3 - parsed.photos.length;
    if (remaining <= 0) {
      setUploadError("Đã đạt tối đa 3 ảnh cho câu này.");
      return;
    }
    const chosen = Array.from(fileList).slice(0, remaining);
    setUploadError("");
    setUploading(true);
    try {
      const nextPhotos = [...parsed.photos];
      for (const file of chosen) {
        const compressed = await compressEssayPhotoFile(file);
        const uploaded = await api.uploadAttemptEssayPhoto({
          attemptId,
          questionId,
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
          sessionToken: sessionToken || undefined,
          guestToken: guestToken || undefined,
        });
        nextPhotos.push({ key: uploaded.key, url: uploaded.url });
      }
      onChange(serializeEssayAnswerClient(parsed.text, nextPhotos));
    } catch (err) {
      setUploadError(formatActionError(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removePhoto = (idx: number) => {
    const nextPhotos = parsed.photos.filter((_, i) => i !== idx);
    onChange(serializeEssayAnswerClient(parsed.text, nextPhotos));
  };

  return (
    <div className="essay-upload-box">
      <div className="essay-upload-actions">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          style={{ display: "none" }}
          onChange={(e) => { void handleFiles(e.target.files); }}
        />
        <button
          type="button"
          className="secondary essay-upload-btn"
          disabled={uploading || parsed.photos.length >= 3}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? "Đang tải ảnh…" : `📷 Chụp / tải ảnh bài làm (${parsed.photos.length}/3 ảnh)`}
        </button>
      </div>
      {uploadError ? <p className="error" style={{ margin: "6px 0 0" }}>{uploadError}</p> : null}
      {parsed.photos.length > 0 ? (
        <div className="essay-photo-grid">
          {parsed.photos.map((photo, idx) => (
            <div key={photo.key || photo.url} className="essay-photo-thumb">
              <a href={photo.url} target="_blank" rel="noreferrer" title="Bấm để xem ảnh lớn">
                <img src={photo.url} alt={`Ảnh bài làm ${idx + 1}`} />
              </a>
              <button
                type="button"
                className="essay-photo-remove"
                aria-label={`Xóa ảnh bài làm ${idx + 1}`}
                onClick={() => removePhoto(idx)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <details className="essay-text-toggle" open={parsed.text.trim().length > 0}>
        <summary>Gõ lời giải bằng chữ (tùy chọn)</summary>
        <textarea
          rows={5}
          value={parsed.text}
          onChange={(e) => onChange(serializeEssayAnswerClient(e.target.value, parsed.photos))}
          placeholder="Nhập vắn tắt lời giải hoặc đáp số bằng chữ / LaTeX…"
        />
      </details>
    </div>
  );
}

export function PublicExamPage({ token, sessionToken: initialSessionToken, accessCode: initialAccessCode }: { token: string; sessionToken?: string; accessCode?: string }) {
  const info = useQuery({ queryKey: ["public-exam", token], queryFn: () => api.getPublicExamByToken({ token }), retry: false });
  // Giáo viên/chủ sở hữu đã đăng nhập mà mở link thi thì cũng không bắt
  // nhập họ tên/lớp: máy chủ tự nhận diện qua token/cookie và trả tên hiển
  // thị — trang thi tự nhận danh tính khách với tên đó (lớp "Giáo viên").
  const teacherIdentity = useQuery({ queryKey: ["exam-teacher-identity"], queryFn: () => api.resolveExamTeacherIdentity({}), retry: false });
  // Chế độ "ai cũng được" (mặc định) hay "chỉ học sinh đã đăng ký email".
  const isOpen = info.data?.accessMode === "open";

  // Mật khẩu đề (nếu link có đặt): chỉ thu thập ở bước riêng, máy chủ
  // kiểm chứng khi bắt đầu làm bài — sai thì quay lại bước này.
  const [examPassword, setExamPassword] = useState("");
  const [passwordGiven, setPasswordGiven] = useState(false);

  // Khách vãng lai (link "open"): nhập họ tên + lớp, không cần OTP. Mã
  // khách lưu ở localStorage để làm tiếp lượt đang dở khi tải lại trang.
  type GuestIdentity = { name: string; className: string; token: string };
  const guestStorageKey = `ht-guest-${token}`;
  // AUD-48: attemptId của lượt đã nộp — lưu ở localStorage để tải lại
  // trang sau khi link đóng/tắt vẫn xem lại được kết quả (máy chủ không
  // kiểm tra cửa sổ ở đường getExamAttemptResult, khác với start vốn chặn
  // tạo lượt mới khi link đã đóng và cũng không trả alreadySubmitted cho
  // lượt đã nộp).
  const submittedStorageKey = `ht-exam-result-${token}`;
  const loadGuestIdentity = (): GuestIdentity | null => {
    try {
      const raw = window.localStorage.getItem(guestStorageKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      const name = (parsed as { name?: unknown }).name;
      const className = (parsed as { className?: unknown }).className;
      const guestToken = (parsed as { token?: unknown }).token;
      if (typeof name !== "string" || typeof className !== "string" || typeof guestToken !== "string") return null;
      return { name, className, token: guestToken };
    } catch { return null; }
  };
  const [guest, setGuest] = useState<GuestIdentity | null>(() => loadGuestIdentity());
  // AUD-07: mã khách đã lưu ở localStorage có thể là của bạn khác trên máy
  // dùng chung nên không tự nhận danh tính đã lưu — phải chờ em xác nhận
  // đúng là mình trước khi cho resume bài dở. Chỉ áp cho khách ẩn danh;
  // học sinh đã đăng nhập (phiên email / mã học sinh) thì danh tính đã rõ,
  // không cần hỏi.
  const [guestConfirmed, setGuestConfirmed] = useState(false);
  const [guestNameInput, setGuestNameInput] = useState("");
  const [guestClassInput, setGuestClassInput] = useState("");
  // Tên hiển thị trên màn hình chờ và màn hình kết quả: học sinh đăng ký
  // thì lấy từ hồ sơ, khách thì lấy từ họ tên đã nhập. Khởi tạo từ danh
  // tính khách đã lưu ở localStorage để tải lại trang vẫn chào đúng tên
  // (trước đây studentName bắt đầu bằng "" nên màn hình chờ sau khi tải
  // lại hiện "Chào (lớp 12A1)" thiếu tên, dù tên vẫn lưu đúng trong lượt
  // làm và trong bảng kết quả của giáo viên).
  const [studentName, setStudentName] = useState(() => loadGuestIdentity()?.name ?? "");
  const clearGuest = () => {
    setGuest(null);
    setGuestNameInput("");
    setGuestClassInput("");
    setStudentName("");
    try { window.localStorage.removeItem(guestStorageKey); window.localStorage.removeItem(submittedStorageKey); } catch { /* bỏ qua */ }
  };

  // Đăng nhập học sinh bằng email + mã OTP — dùng đúng 3 mutation của
  // cổng học sinh (requestEmailLoginCode / verifyEmailLoginCode), kèm
  // thời gian chờ gửi lại 60 giây như StudentPortal.
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [otp, setOtp] = useState("");
  const [delivery, setDelivery] = useState<"queued" | "unavailable" | null>(null);
  const [cooldown, setCooldown] = useState(0);
  // Phiên học sinh có thể tới từ props (app đã đăng nhập) hoặc từ
  // localStorage (đăng nhập ngay trong trang thi ở lần mở trước) — lấy cả
  // hai để tải lại trang vẫn nhận ra học sinh, khỏi nhập lại thông tin.
  const readStoredStudentSession = (): string => {
    try { return window.localStorage.getItem("ht-student-session") ?? ""; } catch { return ""; }
  };
  const readStoredStudentCode = (): string => {
    try { return window.localStorage.getItem("ht-student-code") ?? ""; } catch { return ""; }
  };
  const [sessionToken, setSessionToken] = useState(() => initialSessionToken || readStoredStudentSession());
  const [studentAccessCode, setStudentAccessCode] = useState(() => initialAccessCode || readStoredStudentCode());
  useEffect(() => {
    if (initialSessionToken && initialSessionToken !== sessionToken) setSessionToken(initialSessionToken);
  }, [initialSessionToken, sessionToken]);
  useEffect(() => {
    if (initialAccessCode && initialAccessCode !== studentAccessCode) setStudentAccessCode(initialAccessCode);
  }, [initialAccessCode, studentAccessCode]);
  // Học sinh đã đăng nhập trong app mà mở link thi thì phiên có sẵn được
  // truyền vào qua props hoặc localStorage — không bắt nhập lại họ tên/lớp.
  const sessionName = useQuery({
    queryKey: ["exam-student-name", sessionToken],
    queryFn: () => api.getStudentDashboardBySession({ sessionToken }),
    enabled: Boolean(sessionToken),
    retry: false,
  });
  useEffect(() => {
    const name = sessionName.data?.student?.name;
    if (typeof name === "string" && name) setStudentName(name);
  }, [sessionName.data]);
  // Phiên email hết hạn trên /thi/<token>: dọn token cũ để không kẹt.
  useEffect(() => {
    if (!sessionName.isError || !sessionToken) return;
    setSessionToken("");
    try { window.localStorage.removeItem("ht-student-session"); } catch { /* bỏ qua */ }
  }, [sessionName.isError, sessionToken]);
  // Lấy tên để chào khi chỉ có mã (không có phiên email).
  const codeName = useQuery({
    queryKey: ["exam-student-name-code", studentAccessCode],
    queryFn: () => api.getStudentDashboard({ accessCode: studentAccessCode }),
    enabled: Boolean(studentAccessCode) && !sessionToken,
    retry: false,
  });
  useEffect(() => {
    const name = codeName.data?.student?.name;
    if (typeof name === "string" && name) setStudentName(name);
  }, [codeName.data]);
  useEffect(() => {
    if (!codeName.isError || !studentAccessCode || sessionToken) return;
    setStudentAccessCode("");
    try { window.localStorage.removeItem("ht-student-code"); } catch { /* bỏ qua */ }
  }, [codeName.isError, studentAccessCode, sessionToken]);
  // Hồ sơ học sinh đã đăng nhập (phiên email hoặc mã học sinh): luôn đi thẳng
  // vào bài làm, tuyệt đối không bật màn "1 / 2 Nhập thông tin để làm bài"
  // kể cả khi student.className rỗng "" — tự dùng nhãn mặc định `Khối ${grade}`.
  const knownStudent = sessionName.data?.student ?? codeName.data?.student ?? null;
  const knownStudentProfile = sessionName.data?.profile ?? codeName.data?.profile ?? null;
  const derivedStudentName =
    knownStudent?.name?.trim() || knownStudent?.email?.split("@")[0] || studentName || "Học sinh";
  const derivedStudentClass =
    knownStudent?.className?.trim() ||
    (knownStudentProfile?.grade
      ? `Khối ${knownStudentProfile.grade}${knownStudent?.schoolName?.trim() ? ` · ${knownStudent.schoolName.trim()}` : ""}`
      : "") ||
    knownStudent?.schoolName?.trim() ||
    "Học sinh";
  // Điền sẵn tên/lớp từ hồ sơ vào form nhập (chỉ dùng nếu rơi về chế độ khách).
  const prefilledNameRef = useRef(false);
  const prefilledClassRef = useRef(false);
  useEffect(() => {
    const s = knownStudent;
    if (!s) return;
    if (!prefilledNameRef.current && s.name && !guestNameInput) { setGuestNameInput(s.name); prefilledNameRef.current = true; }
    if (!prefilledClassRef.current && (s.className || derivedStudentClass) && !guestClassInput) {
      setGuestClassInput(s.className || derivedStudentClass);
      prefilledClassRef.current = true;
    }
  }, [knownStudent, derivedStudentClass, guestNameInput, guestClassInput]);
  // Chờ hồ sơ học sinh tải xong mới quyết định (tránh chớp form nhập).
  const studentInfoPending = (sessionToken !== "" && sessionName.isPending) || (studentAccessCode !== "" && !sessionToken && codeName.isPending);
  // Giáo viên/chủ sở hữu đã đăng nhập thì tự nhận danh tính khách với tên
  // giáo viên (lớp "Giáo viên") — không hiện form nhập thông tin. Học sinh
  // đã đăng nhập và khách đã lưu vẫn được ưu tiên trước.
  // Bấm "Không phải em" / "Dùng họ tên khác" thì KHÔNG tự nhận lại danh
  // tính giáo viên nữa — nếu không clearGuest() vừa xóa xong, effect bên
  // dưới lại setGuest(teacherGuest) ngay và form nhập tên không bao giờ
  // hiện (lỗi gặp 06/12: bài nộp dưới tên giáo viên dù đã bấm "Không
  // phải em", mỗi lần bấm tạo thêm 1 attempt mới).
  const [teacherGuestSuppressed, setTeacherGuestSuppressed] = useState(false);
  const teacherGuest: GuestIdentity | null = useMemo(() => (
    !teacherGuestSuppressed && teacherIdentity.data?.name && sessionToken === "" && guest === null
      ? { name: teacherIdentity.data.name, className: "Giáo viên", token: "" }
      : null
  ), [teacherGuestSuppressed, teacherIdentity.data, sessionToken, guest]);
  // Đưa danh tính giáo viên vào state khách để bài làm tự động mở và
  // các lệnh autosave gửi đúng tên (guestRef đồng bộ từ state này).
  useEffect(() => {
    if (!teacherGuest) return;
    setGuest(teacherGuest);
    setStudentName(teacherGuest.name);
  }, [teacherGuest]);
  // Link "open": mặc định chỉ nhập họ tên + lớp; học sinh nào muốn bài
  // làm gắn vào hồ sơ của mình (đếm số lần làm/điểm, mở mức) thì bấm
  // đăng nhập bằng email + mã OTP — dùng đúng form đăng nhập đã có.
  const [wantLogin, setWantLogin] = useState(false);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const requestCode = useMutation({
    mutationFn: () => api.requestEmailLoginCode({ email: email.trim() }),
    onSuccess: (result) => { setSentTo(email.trim().toLocaleLowerCase("vi")); setDelivery(result.delivery); setOtp(""); setCooldown(60); if (result.delivery === "queued") toast.success("Đã gửi mã đăng nhập", `Mã 6 số đang được gửi tới ${email.trim()} — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy.`); else toast.info("Đã tạo mã đăng nhập", "Hệ thống chưa xác nhận gửi được email tự động — nếu chưa nhận được thư, hãy nhờ giáo viên đọc mã hỗ trợ."); },
    onError: (error) => toast.fromError(error, "Không gửi được mã đăng nhập"),
  });
  const resendCode = useMutation({
    mutationFn: () => api.requestEmailLoginCode({ email: sentTo }),
    onSuccess: (result) => { setDelivery(result.delivery); setCooldown(60); toast.success("Đã gửi lại mã mới", `Mã 6 số mới đang được gửi tới ${sentTo}.`); },
    onError: (error) => toast.fromError(error, "Không gửi lại được mã"),
  });
  const verify = useMutation({
    mutationFn: () => api.verifyEmailLoginCode({ email: sentTo, code: otp.trim() }),
    onError: (error) => toast.fromError(error, "Mã đăng nhập chưa đúng"),
    onSuccess: (result) => { setSessionToken(result.sessionToken); setStudentName(result.student.name); try { window.localStorage.setItem("ht-student-session", result.sessionToken); } catch { /* bỏ qua */ } toast.success("Đăng nhập thành công", `Chào ${result.student.name} — em có thể bắt đầu làm bài.`); },
  });

  // Lượt làm bài đang mở + kết quả.
  const [attempt, setAttempt] = useState<ActiveAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  // Ref đồng bộ với answers để lần thử lưu lại (retry) dùng đúng giá trị
  // mới nhất thay vì giá trị đã đóng trong closure cũ (AUD-21).
  const answersRef = useRef<Record<number, string>>({});
  useEffect(() => { answersRef.current = answers; }, [answers]);
  // Kết quả có 2 dạng: vừa nộp xong (submitExamAttempt) và xem lại
  // (getExamAttemptResult) — chung các trường score/total/results/
  // scoreHidden/visibleAfter; submittedAt/tabSwitchCount chỉ có ở dạng xem lại.
  const [result, setResult] = useState<ExamAttemptSubmitResult | ExamAttemptResult | null>(null);
  const [resultAttemptId, setResultAttemptId] = useState<number | null>(null);

  // Cấm hiển thị nút chia sẻ trên ngăn máy tính Casio khi học sinh đang làm bài kiểm tra chưa nộp
  useEffect(() => {
    setExamInProgressLock(!result);
    return () => setExamInProgressLock(false);
  }, [result]);
  // AUD-48: lượt đã nộp của chính người dùng này trên link này (đọc từ
  // localStorage khi mở trang, cập nhật mỗi lần nộp/xem lại kết quả).
  const loadSubmittedAttemptId = (): number | null => {
    try {
      const raw = window.localStorage.getItem(submittedStorageKey);
      if (!raw) return null;
      const value = Number(raw);
      return Number.isInteger(value) && value > 0 ? value : null;
    } catch { return null; }
  };
  const queryClient = useQueryClient();
  const [submittedAttemptId, setSubmittedAttemptId] = useState<number | null>(() => loadSubmittedAttemptId());
  const startedStorageKey = `ht-exam-started:${token}`;
  const [hasLocalStarted, setHasLocalStarted] = useState<boolean>(() => {
    try { return window.localStorage.getItem(startedStorageKey) === "1"; } catch { return false; }
  });
  const [formulaGateDone, setFormulaGateDone] = useState(false);
  const rememberSubmittedAttemptId = (attemptId: number) => {
    setSubmittedAttemptId(attemptId);
    try { window.localStorage.setItem(submittedStorageKey, String(attemptId)); } catch { /* bỏ qua */ }
  };
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // AUD-21: đáp án chưa lưu được thì hiện cảnh báo rõ ở bước nộp (chuỗi
  // "Câu 1, Câu 3" để học sinh biết câu nào) thay vì mất lặng lẽ.
  const [unsavedWarning, setUnsavedWarning] = useState<string | null>(null);
  const [retryingSaves, setRetryingSaves] = useState(false);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [tabWarning, setTabWarning] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [loadingResult, setLoadingResult] = useState(false);
  const [unlockedExplanations, setUnlockedExplanations] = useState<Record<string, string>>({});
  const plusStatus = useStudentPlusStatus({
    sessionToken: sessionToken || undefined,
    accessCode: studentAccessCode || undefined,
    enabled: Boolean(result && (sessionToken || studentAccessCode)),
  });
  const unlockExplanation = useMutation({
    mutationFn: (questionKey: string) =>
      api.unlockQuestionExplanation({
        questionKey,
        sessionToken: sessionToken || undefined,
        accessCode: studentAccessCode || undefined,
      }),
    onSuccess: (res) => {
      setUnlockedExplanations((prev) => ({ ...prev, [res.questionKey]: res.explanationTex }));
      void queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
    },
    onError: (err) => {
      const msg = formatActionError(err);
      if (/hết .* lượt|Plus/i.test(msg)) {
        openStudentPlusModal(msg);
      } else {
        toast.fromError(err, "Chưa mở được lời giải chi tiết");
      }
    },
  });

  // Bảng đáp án: ô đang xem + thu gọn/mở rộng. "current" là
  // câu vừa bấm trong bảng (mặc định câu 1) — app chưa từng theo dõi câu
  // đang xem khi cuộn tay, nên bảng chỉ đổi ô đang xem khi bấm số.
  const [paletteOpen, setPaletteOpen] = useState(paletteDefaultOpen);
  const [currentIndex, setCurrentIndex] = useState(0);
  // Mục 20: bài thi 1 câu/1 màn chỉ ở mobile (≤1100px, cùng điểm gãy với
  // CSS) — desktop giữ nguyên cuộn dài toàn bài. Theo dõi matchMedia để
  // xoay màn hình / đổi cỡ cửa sổ cũng chuyển chế độ đúng.
  const [singleQuestionMode, setSingleQuestionMode] = useState(() => typeof window === "undefined" ? false : window.innerWidth <= 1100);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 1100px)");
    const onChange = () => setSingleQuestionMode(query.matches);
    onChange();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  const questionRefs = useRef<(HTMLFieldSetElement | null)[]>([]);
  const stickyBarRef = useRef<HTMLDivElement | null>(null);

  // Ref đồng bộ với state để các bộ hẹn giờ / listener không giữ state cũ.
  const attemptRef = useRef<ActiveAttempt | null>(null);
  const sessionRef = useRef("");
  const guestRef = useRef<GuestIdentity | null>(null);
  useEffect(() => { attemptRef.current = attempt; }, [attempt]);
  useEffect(() => { sessionRef.current = sessionToken; }, [sessionToken]);
  useEffect(() => { guestRef.current = guest; }, [guest]);
  // Mọi lệnh trên lượt làm bài gửi kèm cả hai tư cách — máy chủ chọn theo
  // đúng loại lượt (học sinh đã đăng ký theo phiên, khách theo mã khách).
  const attemptAccess = () => ({
    sessionToken: sessionRef.current || undefined,
    guestToken: guestRef.current?.token || undefined,
  });
  const pendingSavesRef = useRef(new Map<number, Promise<void>>());
  // AUD-08: timer debounce + đáp án đang chờ lưu của từng câu — giữ cả giá
  // trị để khi nộp bài có thể clear timer và lưu ngay (flush) thay vì chờ
  // hết 800ms.
  const saveTimersRef = useRef(new Map<number, { timer: number; value: string }>());
  const autoSubmittedRef = useRef(false);

  const refreshResult = async (attemptId: number): Promise<void> => {
    setLoadingResult(true);
    try {
      const data = await api.getExamAttemptResult({ attemptId, ...attemptAccess() });
      setResult(data);
      setResultAttemptId(attemptId);
      // AUD-48: chỉ ghi nhớ lượt đã nộp xong (submitted/auto_submitted) —
      // lượt đang dở chưa có kết quả để xem lại.
      if (data.status === "submitted" || data.status === "auto_submitted") rememberSubmittedAttemptId(attemptId);
    } catch (error) {
      toast.fromError(error, "Không tải được kết quả");
    } finally {
      setLoadingResult(false);
    }
  };

  // AUD-21: lưu lỗi thì thử lại với backoff 1s → 2s → 4s (tối đa 3 lần).
  // Epoch theo từng câu: đáp án mới hơn luôn thắng — lần lưu cũ thất bại
  // không được thử lại giá trị cũ đè lên giá trị mới. Hết lượt thử thì
  // ghi vào failedSavesRef để lúc nộp bài cảnh báo rõ câu nào chưa lưu.
  const SAVE_MAX_RETRIES = 3;
  const SAVE_RETRY_DELAYS_MS = [1000, 2000, 4000];
  const saveRetryTimersRef = useRef(new Map<number, { timer: number; value: string; retriesLeft: number }>());
  const saveEpochRef = useRef(new Map<number, number>());
  const failedSavesRef = useRef(new Set<number>()); const unsyncedIdsRef = useRef(new Set<number>()); const questionTimesRef = useRef<Record<string, number>>({}); const activeQuestionIdRef = useRef<number | null>(null);

  // Gọi saveExamAnswer ngay cho một câu và theo dõi promise trong
  // pendingSavesRef — dùng chung cho timer debounce lẫn flush khi nộp.
  // retriesLeft = 0 (đường flush khi nộp) thì không thử lại: bước nộp tự
  // xử lý các câu còn lỗi bằng cảnh báo thay vì chờ thêm.
  const doSaveAnswer = (questionId: number, value: string, retriesLeft: number = SAVE_MAX_RETRIES): Promise<void> => {
    const currentAttempt = attemptRef.current;
    if (!currentAttempt) return Promise.resolve();
    const epoch = (saveEpochRef.current.get(questionId) ?? 0) + 1;
    saveEpochRef.current.set(questionId, epoch);
    const isCurrent = () => saveEpochRef.current.get(questionId) === epoch;
    const promise = api.saveExamAnswer({ attemptId: currentAttempt.attemptId, questionId, selectedValue: value, ...attemptAccess() })
      .then((res) => {
        if (!isCurrent()) return;
        if (res.finalized) void refreshResult(currentAttempt.attemptId);
        else setSaveState("saved");
        if (answersRef.current[questionId] === value) { unsyncedIdsRef.current.delete(questionId); saveExamDraft(currentAttempt.attemptId, { answers: answersRef.current, unsyncedIds: [...unsyncedIdsRef.current] }); } if (failedSavesRef.current.delete(questionId) && failedSavesRef.current.size === 0) setUnsavedWarning(null);
      })
      .catch(() => {
        if (!isCurrent()) return;
        if (retriesLeft > 0) {
          setSaveState("saving");
          const delay = SAVE_RETRY_DELAYS_MS[SAVE_MAX_RETRIES - retriesLeft] ?? 4000;
          const timer = window.setTimeout(() => {
            saveRetryTimersRef.current.delete(questionId);
            void doSaveAnswer(questionId, value, retriesLeft - 1);
          }, delay);
          saveRetryTimersRef.current.set(questionId, { timer, value, retriesLeft: retriesLeft - 1 });
          return;
        }
        setSaveState("error");
        failedSavesRef.current.add(questionId);
      });
    pendingSavesRef.current.set(questionId, promise);
    void promise.finally(() => { if (pendingSavesRef.current.get(questionId) === promise) pendingSavesRef.current.delete(questionId); });
    return promise;
  };

  // AUD-08: lưu ngay mọi đáp án còn đang chờ trong debounce 800ms (clear
  // hết timer rồi gọi saveExamAnswer) và đợi tất cả hoàn tất — gọi trước
  // khi submit để đáp án đổi sát giờ nộp không bị mất. Cả các lần thử
  // lại đang hẹn giờ cũng được flush nốt (không chờ backoff).
  const flushPendingSaves = async (): Promise<void> => {
    const entries = [...saveTimersRef.current.entries()];
    const retries = [...saveRetryTimersRef.current.entries()];
    if (!entries.length && !retries.length) return;
    const flushed = [
      ...entries.map(([questionId, entry]) => {
        window.clearTimeout(entry.timer);
        saveTimersRef.current.delete(questionId);
        return doSaveAnswer(questionId, entry.value, 0);
      }),
      ...retries.map(([questionId, entry]) => {
        window.clearTimeout(entry.timer);
        saveRetryTimersRef.current.delete(questionId);
        return doSaveAnswer(questionId, entry.value, 0);
      }),
    ];
    await Promise.allSettled(flushed);
  };

  // AUD-21: đóng/tải lại trang trong lúc debounce 800ms thì đáp án đang
  // chờ sẽ mất vì promise thường không kịp chạy xong — gửi nốt bằng
  // fetch keepalive (trình duyệt vẫn cho request chạy sau khi trang đóng).
  // Không dùng sendBeacon vì server chỉ nhận JSON ở /actions.
  const flushPendingSavesBeacon = (): void => {
    const currentAttempt = attemptRef.current;
    if (!currentAttempt) return;
    const entries = [...saveTimersRef.current.entries()];
    if (!entries.length) return;
    saveTimersRef.current.clear();
    const access = attemptAccess();
    for (const [questionId, entry] of entries) {
      try {
        const actionCallId = typeof globalThis.crypto?.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `space-action-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        void fetch("/actions", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json", "x-request-id": actionCallId, "x-requested-with": "XMLHttpRequest" },
          body: JSON.stringify({ action: "saveExamAnswer", args: { attemptId: currentAttempt.attemptId, questionId, selectedValue: entry.value, ...access }, actionCallId }),
          keepalive: true,
        }).catch(() => undefined);
      } catch { /* Trang đang đóng — không còn cách nào gửi. */ }
    }
  };
  useEffect(() => {
    if (!attempt || result) return;
    const onUnload = () => flushPendingSavesBeacon();
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    return () => { window.removeEventListener("beforeunload", onUnload); window.removeEventListener("pagehide", onUnload); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, result]);

  // AUD-21: thử lưu lại các câu đang lỗi (theo giá trị mới nhất trong
  // answersRef) sau khi mạng đã hồi — xong mà hết lỗi thì gỡ cảnh báo nộp.
  const retryFailedSaves = async (): Promise<void> => {
    const ids = [...new Set<number>([...failedSavesRef.current, ...saveRetryTimersRef.current.keys()])];
    if (!ids.length) { setUnsavedWarning(null); return; }
    setRetryingSaves(true);
    await Promise.allSettled(ids.map((questionId) => {
      const retry = saveRetryTimersRef.current.get(questionId);
      if (retry) window.clearTimeout(retry.timer);
      saveRetryTimersRef.current.delete(questionId);
      return doSaveAnswer(questionId, answersRef.current[questionId] ?? "");
    }));
    setRetryingSaves(false);
    if (failedSavesRef.current.size === 0 && saveRetryTimersRef.current.size === 0) setUnsavedWarning(null);
  };

  const hasValidStudentSession = sessionToken !== "" && !sessionName.isError;
  const hasValidStudentCode = isOpen && studentAccessCode !== "" && !codeName.isError;
  const loggedInStudentNow = hasValidStudentSession || hasValidStudentCode;

  const start = useMutation({
    mutationFn: () => api.startExamAttempt({
      token,
      password: examPassword ? examPassword : undefined,
      sessionToken: sessionRef.current || undefined,
      accessCode: studentAccessCode || undefined,
      guestName: isOpen
        ? (loggedInStudentNow ? derivedStudentName : (guestRef.current?.name ?? guestNameInput.trim()))
        : undefined,
      guestClass: isOpen
        ? (loggedInStudentNow ? derivedStudentClass : (guestRef.current?.className ?? guestClassInput.trim()))
        : undefined,
      guestToken: isOpen ? (guestRef.current?.token || undefined) : undefined,
    }),
    onSuccess: (data) => {
      if (data.alreadySubmitted) {
        toast.info("Em đã nộp bài này rồi", "Đang mở lại kết quả bài đã nộp của em.");
        if (data.attemptId !== null) void refreshResult(data.attemptId);
        return;
      }
      if (data.attemptId === null || data.deadlineAt === null) {
        toast.error("Không mở được lượt làm bài", "Máy chủ không trả về lượt làm bài — hãy thử lại.");
        return;
      }
      // Khách: máy chủ cấp mã khách (lượt mới) hoặc trả lại mã cũ (làm
      // tiếp) — lưu để tải lại trang vẫn nhận ra lượt đang dở.
      if (data.guestToken) {
        const identity: GuestIdentity = {
          name: data.guestName ?? guestRef.current?.name ?? guestNameInput.trim(),
          className: data.guestClass ?? guestRef.current?.className ?? guestClassInput.trim(),
          token: data.guestToken,
        };
        setGuest(identity);
        setStudentName(identity.name);
        try { window.localStorage.setItem(guestStorageKey, JSON.stringify(identity)); } catch { /* bỏ qua */ }
      }
      autoSubmittedRef.current = false;
      setHasLocalStarted(true);
      try { window.localStorage.setItem(startedStorageKey, "1"); } catch { /* bỏ qua */ }
      // Lấy mốc hiện tại ngay khi bắt đầu — `now` khởi tạo từ lúc mở
      // trang nên lần vẽ đầu sẽ tính thừa cả thời gian chờ đăng nhập.
      setNow(Date.now());
      const nextAttempt: ActiveAttempt = { attemptId: data.attemptId, deadlineAt: data.deadlineAt, questions: data.questions, tabSwitchCount: data.tabSwitchCount, resumed: data.resumed }; attemptRef.current = nextAttempt; questionTimesRef.current = {}; activeQuestionIdRef.current = data.questions[0]?.questionId ?? null; setAttempt(nextAttempt);
      setTabSwitches(data.tabSwitchCount);
      setTabWarning(false);
      const serverAnswers = normalizeSavedAnswers(data.savedAnswers); const draft = loadExamDraft(data.attemptId); const mergedAnswers: Record<number, string> = { ...serverAnswers }; const toSync: Array<{ questionId: number; value: string }> = []; const nextUnsynced = new Set<number>(); if (draft) { for (const qId of draft.unsyncedIds) { if (Object.prototype.hasOwnProperty.call(draft.answers, qId)) { const localVal = draft.answers[qId] ?? ""; mergedAnswers[qId] = localVal; nextUnsynced.add(qId); toSync.push({ questionId: qId, value: localVal }); } } } unsyncedIdsRef.current = nextUnsynced; answersRef.current = mergedAnswers; setAnswers(mergedAnswers); if (toSync.length > 0) { for (const item of toSync) { void doSaveAnswer(item.questionId, item.value); } }
      setCurrentIndex(0);
      setPaletteOpen(paletteDefaultOpen());
      questionRefs.current = [];
      setSaveState(toSync.length > 0 ? "saving" : "idle");
      if (data.resumed) toast.info("Đã khôi phục bài làm", "Bài làm trước đó của em đã được tải lại — tiếp tục làm bài nhé.");
    },
    onError: (error) => {
      toast.fromError(error, "Không bắt đầu được bài làm");
      if (info.data?.hasPassword) setPasswordGiven(false);
    },
  });

  // Mục 11: gộp màn chờ "Bắt đầu làm bài" vào sau xác nhận danh tính —
  // danh tính vừa đủ (khách đã nhập tên/lớp, HS đã đăng nhập, giáo viên
  // đã tự nhận) thì tự mở lượt làm bài ngay, không chờ bấm thêm. Giữ
  // nguyên các cổng chặn khác: mật khẩu đề (passwordGiven), màn "Em có
  // phải…?" (AUD-07 — guest.token khác rỗng mà chưa xác nhận), hồ sơ bắt
  // buộc (needsProfile), link tắt/hết cửa sổ (enabled/windowOpen). Mỗi
  // danh tính chỉ tự mở một lần (autoStartedForRef): mở lỗi thì không tự
  // thử lại vòng lặp — màn chờ bên dưới hiện lỗi + nút "Thử lại" để em
  // bấm tay; nhập lại mật khẩu thì reset cờ để tự mở lại được. Timer của
  // lượt làm bài chỉ chạy từ khi start thành công (deadlineAt máy chủ
  // trả) nên thời gian chờ xác nhận danh tính không bị tính vào bài.
  // Chỉ tự mở khi danh tính đã vào state `guest` (kể cả danh tính giáo
  // viên do effect trên đồng bộ vào) — không tự mở trên `teacherGuest`
  // còn "trần" (guest vẫn null, guestRef chưa đồng bộ) vì lần gọi start
  // đó gửi tên rỗng, máy chủ từ chối "Hãy nhập họ và tên" rồi hiện toast
  // lỗi dù ngay sau đó lượt làm vẫn mở được (lỗi gặp 06/12).
  const isResumingAttempt = hasLocalStarted || (guest !== null && guest.token !== "") || submittedAttemptId !== null;
  const effectiveFormulaGateMode = info.data?.found ? (info.data.formulaGateMode ?? "recommended") : "off";
  const needsFormulaGate = !formulaGateDone && !isResumingAttempt && effectiveFormulaGateMode !== "off";

  const autoStartKey = sessionToken !== "" || studentAccessCode !== ""
    ? `session:${sessionToken}|code:${studentAccessCode}`
    : guest !== null
      ? `guest:${guest.name}|${guest.className}|${guest.token}`
      : "";
  const autoStartedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!info.data?.found || !info.data.enabled || !info.data.windowOpen) return;
    if (info.isPending || studentInfoPending) return;
    if (attempt || result || start.isPending) return;
    if (info.data.hasPassword && !passwordGiven) { autoStartedForRef.current = null; return; }
    const loggedInNow = hasValidStudentSession || hasValidStudentCode;
    const identifiedNow = loggedInNow || guest !== null;
    if (!identifiedNow) return;
    const profileNow = sessionName.data?.profile ?? codeName.data?.profile ?? null;
    const registeredNow = hasValidStudentSession || (studentAccessCode !== "" && !codeName.isError);
    if (registeredNow && profileNow !== null && !profileNow.profileCompleted && !profileNow.commitmentCompleted) return;
    if (isOpen && guest && guest.token !== "" && !loggedInNow && !guestConfirmed) return;
    if (needsFormulaGate) return;
    if (!autoStartKey || autoStartedForRef.current === autoStartKey) return;
    autoStartedForRef.current = autoStartKey;
    start.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartKey, guestConfirmed, needsFormulaGate, passwordGiven, studentInfoPending, info.data, start.isPending, attempt, result, isOpen, hasValidStudentSession, hasValidStudentCode, sessionToken, studentAccessCode, guest, sessionName.data, codeName.data]);

  const submit = useMutation({
    mutationFn: async (opts?: { force?: boolean }) => {
      // AUD-08: flush đáp án đang chờ trong debounce 800ms trước khi nộp
      // (cả nộp tay lẫn tự nộp hết giờ đều qua mutation này) — clear hết
      // timer rồi lưu ngay, đợi tất cả hoàn tất mới gọi submit.
      await flushPendingSaves();
      // Đợi các lượt tự lưu đang chờ (tối đa 3 giây) rồi mới nộp, để đáp
      // án vừa chọn không bị sót vì còn nằm trong hàng đợi debounce.
      const pending = [...pendingSavesRef.current.values()];
      if (pending.length) await Promise.race([Promise.allSettled(pending), new Promise((resolve) => setTimeout(resolve, 3000))]);
      // AUD-21: còn đáp án chưa lưu được (hết lượt thử lại, hoặc đang chờ
      // thử lại) thì không nộp lặng lẽ: chặn và báo rõ câu nào, trừ khi
      // nộp cưỡng bức — hết giờ tự nộp, hoặc học sinh đã xác nhận vẫn nộp
      // (các lần thử lại đang hẹn sẽ bị hủy để không lưu đè sau khi chốt).
      const unsaved = new Set<number>([...failedSavesRef.current, ...saveRetryTimersRef.current.keys()]);
      if (unsaved.size > 0 && !opts?.force) {
        const labels = [...unsaved].map((questionId) => {
          const index = attemptRef.current?.questions.findIndex((q) => q.questionId === questionId) ?? -1;
          return index >= 0 ? `Câu ${index + 1}` : `câu ${questionId}`;
        });
        throw new Error(`UNSAVED:${labels.join(", ")}`);
      }
      for (const entry of saveRetryTimersRef.current.values()) window.clearTimeout(entry.timer);
      saveRetryTimersRef.current.clear();
      return api.submitExamAttempt({ attemptId: attemptRef.current!.attemptId, ...attemptAccess(), questionTimesMs: { ...questionTimesRef.current } });
    },
    onSuccess: (data) => { void queryClient.invalidateQueries({ queryKey: ["adaptive-mastery"] }); setResult(data); setResultAttemptId(attemptRef.current?.attemptId ?? null); if (attemptRef.current) { rememberSubmittedAttemptId(attemptRef.current.attemptId); clearExamDraft(attemptRef.current.attemptId); } setHasLocalStarted(false); try { window.localStorage.removeItem(startedStorageKey); } catch { /* bỏ qua */ } unsyncedIdsRef.current.clear(); setConfirmSubmit(false); setUnsavedWarning(null); failedSavesRef.current.clear(); },
    onError: (error) => {
      autoSubmittedRef.current = false;
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith("UNSAVED:")) { setUnsavedWarning(message.slice("UNSAVED:".length)); return; }
      toast.fromError(error, "Không nộp được bài");
    },
  });

  // Đồng hồ đếm ngược theo deadlineAt máy chủ trả (tick mỗi giây).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!attempt || result) return;
    // Lấy mốc hiện tại ngay khi lượt làm bài mở — `now` khởi tạo từ lúc
    // mở trang nên lần vẽ đầu sẽ tính thừa cả thời gian chờ đăng nhập
    // (đề 60 phút từng hiện 1:15:33), chỉ tự sửa sau một nhịp tick.
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [attempt, result]);
  useEffect(() => { if (!attempt || result) return; const timer = window.setInterval(() => { if (document.visibilityState !== "visible") return; const qId = activeQuestionIdRef.current; if (qId === null) return; const key = String(qId); questionTimesRef.current[key] = (questionTimesRef.current[key] ?? 0) + 1000; }, 1000); return () => window.clearInterval(timer); }, [attempt, result]); const remainingSec = attempt ? Math.max(0, Math.floor((attempt.deadlineAt - now) / 1000)) : 0;

  // Hết giờ → tự nộp đúng một lần. Hết giờ thì nộp cưỡng bức (force):
  // không chờ học sinh xác nhận, nhưng báo rõ nếu có đáp án chưa lưu được.
  useEffect(() => {
    if (!attempt || result || remainingSec > 0 || autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    toast.info("Hết giờ làm bài", "Hệ thống tự nộp bài của em.");
    if (failedSavesRef.current.size > 0 || saveRetryTimersRef.current.size > 0) toast.error("Một số đáp án chưa lưu được", "Hết giờ nên hệ thống vẫn nộp bài — các câu chưa lưu được có thể bị tính là chưa làm.");
    submit.mutate({ force: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, result, remainingSec]);

  // Giám sát chuyển tab: chỉ khi đang làm bài. Cờ monitorTabSwitch không
  // có trong thông tin công khai của link nên mặc định BẬT — máy chủ mới
  // là nơi cầm chính sách số lần cho phép và tự nộp khi vượt quá.
  // AUD-24: chỉ đếm lần rời trang KÉO DÀI quá 3 giây — khóa/mở màn hình
  // nhanh, kéo thanh thông báo hay thu nhỏ cửa sổ rồi quay lại ngay
  // không tính là chuyển tab. Đếm khi hết ngưỡng mà trang vẫn ẩn (không
  // chờ quay lại mới đếm) để rời đi luôn cũng vẫn bị ghi nhận.
  const TAB_SWITCH_GRACE_MS = 3000;
  const tabSwitchTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!attempt || result) return;
    const clearTabSwitchTimer = () => { if (tabSwitchTimerRef.current !== null) { window.clearTimeout(tabSwitchTimerRef.current); tabSwitchTimerRef.current = null; } };
    const recordSwitch = () => {
      const id = attempt.attemptId;
      void api.recordTabSwitch({ attemptId: id, ...attemptAccess() })
        .then((res) => {
          setTabSwitches(res.tabSwitchCount);
          setTabWarning(true);
          if (res.autoSubmitted) {
            autoSubmittedRef.current = true;
            toast.error("Bài đã tự nộp", "Em đã rời khỏi trang làm bài quá số lần cho phép nên hệ thống tự nộp bài.");
            void refreshResult(id);
          }
        })
        .catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTabSwitchTimer();
        tabSwitchTimerRef.current = window.setTimeout(() => {
          tabSwitchTimerRef.current = null;
          if (!document.hidden) return;
          recordSwitch();
        }, TAB_SWITCH_GRACE_MS);
        return;
      }
      // Quay lại trước ngưỡng: lần ẩn chớp nhoáng, không đếm.
      clearTabSwitchTimer();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); clearTabSwitchTimer(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, result]);

  // Tự lưu: mỗi lần đổi đáp án thì debounce ~800 ms rồi gọi saveExamAnswer.
  const saveAnswer = (questionId: number, value: string) => {
    activeQuestionIdRef.current = questionId; const nextAnswers = { ...answersRef.current, [questionId]: value }; answersRef.current = nextAnswers; setAnswers(nextAnswers); unsyncedIdsRef.current.add(questionId); if (attemptRef.current) { saveExamDraft(attemptRef.current.attemptId, { answers: nextAnswers, unsyncedIds: [...unsyncedIdsRef.current] }); }
    setSaveState("saving");
    const prev = saveTimersRef.current.get(questionId);
    if (prev) window.clearTimeout(prev.timer);
    // Đáp án mới làm mọi lần thử lưu cũ của câu này lỗi thời: hủy hẹn thử
    // lại và tăng epoch để lần lưu đang bay (nếu thất bại) không thử lại
    // giá trị cũ đè lên giá trị mới (AUD-21).
    const prevRetry = saveRetryTimersRef.current.get(questionId);
    if (prevRetry) { window.clearTimeout(prevRetry.timer); saveRetryTimersRef.current.delete(questionId); }
    saveEpochRef.current.set(questionId, (saveEpochRef.current.get(questionId) ?? 0) + 1);
    const timer = window.setTimeout(() => {
      saveTimersRef.current.delete(questionId);
      void doSaveAnswer(questionId, value);
    }, 800);
    saveTimersRef.current.set(questionId, { timer, value });
  };
  const setTfPick = (questionId: number, statementIndex: number, mark: string) => {
    const picks = (answers[questionId] ?? "").split(",");
    const next = [0, 1, 2, 3].map((index) => index === statementIndex ? mark : (picks[index] ?? ""));
    saveAnswer(questionId, next.join(","));
  };

  // Một câu được tính "đã làm" khi có đáp án đã lưu: TN = đã chọn phương
  // án, Đ/S = đã đánh ít nhất một ý, TLN/tự luận = đã nhập chữ hoặc gửi ảnh.
  const isAnswered = (questionId: number): boolean => {
    const value = answers[questionId] ?? "";
    if (value.trim().startsWith("{")) {
      const parsed = parseEssayAnswerClient(value);
      return parsed.photos.length > 0 || parsed.text.trim().length > 0;
    }
    return value.trim() !== "" && value.split(",").some((part) => part !== "");
  };

  const answeredCount = attempt ? attempt.questions.filter((q) => isAnswered(q.questionId)).length : 0;

  // Bấm số trong bảng đáp án: đánh dấu câu đang xem rồi cuộn câu đó lên
  // ngay dưới thanh dính (đồng hồ + bảng đáp án). Phần tử cuộn thật là
  // [data-generated-space-root] — window không bao giờ cuộn nên đo/cuộn
  // phải nhắm vào nó; chiều cao thanh dính đo trực tiếp vì đồng hồ có thể
  // xuống 2 hàng trên điện thoại.
  const jumpToQuestion = (index: number) => {
    if (index < 0 || !attempt || index >= attempt.questions.length) return;
    setCurrentIndex(index);
    // Mục 20: ở chế độ 1 câu/1 màn, câu đích chưa render cho tới khi
    // currentIndex đổi — hiệu ứng cuộn bên dưới xử lý sau khi render.
    if (singleQuestionMode) return;
    const el = questionRefs.current[index];
    if (!el) return;
    const scroller = document.querySelector<HTMLElement>("[data-generated-space-root]");
    const barHeight = stickyBarRef.current?.offsetHeight ?? 0;
    if (scroller) {
      const top = scroller.scrollTop + (el.getBoundingClientRect().top - scroller.getBoundingClientRect().top) - barHeight - 12;
      scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Mục 20: ở chế độ 1 câu/1 màn, mỗi lần đổi câu (kể cả bấm số trong
  // bảng đáp án, nút Trước/Tiếp, hay bấm câu chưa làm trong màn xác nhận
  // nộp) thì cuộn câu hiện tại / màn xác nhận lên ngay dưới thanh dính
  // (đồng hồ + bảng đáp án). Chạy sau render nên phần tử đích đã có.
  const confirmPanelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!singleQuestionMode || !attempt || result) return;
    const target = confirmSubmit ? confirmPanelRef.current : questionRefs.current[currentIndex];
    if (!target) return;
    const scroller = document.querySelector<HTMLElement>("[data-generated-space-root]");
    const barHeight = stickyBarRef.current?.offsetHeight ?? 0;
    if (scroller) {
      const top = scroller.scrollTop + (target.getBoundingClientRect().top - scroller.getBoundingClientRect().top) - barHeight - 12;
      scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [currentIndex, singleQuestionMode, confirmSubmit, attempt, result]);

  // ===== Các màn hình theo trạng thái =====
  const shell = (children: ReactNode) => <div className="exam-link"><div className="exam-link-inner">{children}</div></div>;
  const handleBackToLibrary = () => {
    if (attempt && !result) {
      if (!window.confirm("Em đang làm bài dở — đáp án đã tự lưu, em có muốn quay lại Thư viện đề thi không?")) return;
    }
    window.location.assign("/?library=1");
  };
  const brand = (
    <header className="exam-link-brand">
      <div className="exam-link-brand-id">
        <span className="public-logo" aria-hidden="true">∑</span>
        <span>Học Gì Học Đi</span>
        <b>Thi trực tuyến</b>
      </div>
      <button
        type="button"
        className="secondary exam-back-library-btn"
        onClick={handleBackToLibrary}
      >
        ← Quay lại thư viện
      </button>
    </header>
  );

  if (info.isPending || teacherIdentity.isPending || studentInfoPending) return shell(<>{brand}<div className="loading">Đang mở đề thi…</div></>);
  if (info.error || !info.data?.found) return shell(<>{brand}<section className="exam-link-card"><h1>Link thi không đúng</h1><p>Link thi này không tồn tại hoặc đã bị gỡ. Hãy kiểm tra lại link giáo viên đã gửi, hoặc liên hệ giáo viên để nhận link mới.</p></section></>);
  // AUD-22: link tắt/hết cửa sổ chỉ chặn BẮT ĐẦU làm mới — học sinh đã có
  // lượt làm (đang dở hoặc đã nộp) vẫn xem lại được kết quả / làm tiếp.
  // Vì vậy cổng này chỉ đóng khi chưa có attempt lẫn kết quả trong phiên;
  // màn kết quả và trình làm bài ở dưới vẫn render được khi link đã tắt.
  // (Máy chủ cũng bỏ qua kiểm tra enabled/cửa sổ/mật khẩu khi resume.)
  const mayHaveAttempt = sessionToken !== "" || studentAccessCode !== "" || (guest?.token ?? "") !== "" || teacherGuest !== null;
  const resumeBlock = mayHaveAttempt ? <><p className="gate-note">Nếu em đã làm bài này rồi (đang làm dở hoặc đã nộp), bấm bên dưới để làm tiếp / xem lại kết quả — link tắt hay hết giờ chỉ chặn bắt đầu làm mới.</p><div className="row-actions"><button type="button" className="primary" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? "Đang mở lại bài…" : "Xem lại bài làm của em"}</button></div>{start.error ? <p className="error">{formatActionError(start.error)}</p> : null}</> : null;
  // AUD-48: học sinh đã nộp thì xem lại được kết quả dù link đã tắt/hết
  // giờ — gọi thẳng getExamAttemptResult theo attemptId đã nộp đã lưu
  // (máy chủ không kiểm tra cửa sổ ở đường này), thay vì đi qua start
  // vốn chỉ resume lượt in_progress và chặn tạo lượt mới khi link đóng.
  // Đặt trước resumeBlock để người đã nộp thấy ngay nút xem kết quả.
  const resultBlock = submittedAttemptId !== null && mayHaveAttempt ? <><p className="gate-note">Em đã nộp bài này rồi — bấm bên dưới để xem lại kết quả. Link tắt hay hết giờ chỉ chặn bắt đầu làm mới, không chặn xem lại kết quả.</p><div className="row-actions"><button type="button" className="primary" disabled={loadingResult} onClick={() => { void refreshResult(submittedAttemptId); }}>{loadingResult ? "Đang tải…" : "Xem lại kết quả đã nộp"}</button></div></> : null;
  const exam = info.data;
  // Hồ sơ bắt buộc trước khi làm bài — kể cả khi HS mở thẳng link thi mà
  // không qua cổng: HS đã đăng ký (phiên email / mã học sinh) mà hồ sơ
  // chưa đủ thì chưa được bắt đầu, phải về cổng điền hồ sơ trước rồi quay
  // lại đúng link này (token gửi qua sessionStorage, chỉ sống trong tab
  // hiện tại — cổng đọc rồi xóa). Khách vãng lai (không có hồ sơ) và giáo
  // viên không bị chặn — link "open" vốn cho ai cũng làm được. Chỉ chặn
  // BẮT ĐẦU / LÀM TIẾP: xem lại kết quả đã nộp (resultBlock) vẫn được.
  // Hồ sơ chưa tải được (knownStudentProfile null, vd phiên đã hết hạn)
  // thì không chặn — máy chủ xử lý khi bắt đầu.
  const registeredStudent = hasValidStudentSession || (studentAccessCode !== "" && !codeName.isError);
  const needsProfileBeforeExam = registeredStudent && knownStudentProfile !== null && !knownStudentProfile.profileCompleted && !knownStudentProfile.commitmentCompleted && !attempt && !result;
  const goCompleteProfile = () => {
    try { window.sessionStorage.setItem("ht-pending-exam-token", token); } catch { /* Trình duyệt chặn lưu trữ thì chỉ giữ trong phiên. */ }
    window.location.assign("/");
  };
  const profileGateCard = <section className="exam-link-card">
    <span className="step-no">Hồ sơ học tập</span>
    <h1>Hoàn thiện hồ sơ trước khi làm bài</h1>
    <p>Để gợi ý đề phù hợp với em, hệ thống cần biết khối lớp và mục đích học tập của em. Em điền nhanh hồ sơ rồi quay lại làm đề “{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}” ngay — bài làm chưa bắt đầu nên không mất gì.</p>
    <button className="primary big" onClick={goCompleteProfile}>Điền hồ sơ học tập</button>
    {resultBlock}
  </section>;
  if (!exam.enabled && !attempt && !result) {
    if (needsProfileBeforeExam) return shell(<>{brand}{profileGateCard}</>);
    return shell(<>{brand}<section className="exam-link-card"><h1>Link thi đã tắt</h1><p>Giáo viên đã tắt link thi của đề “{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}” — hiện không bắt đầu làm bài mới được qua link này. Hãy liên hệ giáo viên để được mở lại.</p>{resultBlock}{resumeBlock}</section></>);
  }
  if (!exam.windowOpen && !attempt && !result) {
    const opensAt = exam.openAt;
    const notYetOpen = typeof opensAt === "number" && opensAt > Date.now();
    if (needsProfileBeforeExam) return shell(<>{brand}{profileGateCard}</>);
    return shell(<>{brand}<section className="exam-link-card"><h1>{notYetOpen ? "Chưa tới giờ mở đề" : "Đã hết thời gian làm bài"}</h1><p>Đề “{exam.examTitle}” {notYetOpen ? <>chưa mở — giờ mở: <b>{fmtDateTime(exam.openAt)}</b>. Hãy quay lại đúng giờ nhé.</> : <>đã đóng{exam.closeAt ? <> lúc <b>{fmtDateTime(exam.closeAt)}</b></> : null}. Nếu em đã làm bài, kết quả vẫn xem được theo quy định của giáo viên.</>}</p>{resultBlock}{resumeBlock}</section></>);
  }

  // Mật khẩu đề (nếu có): nhập trước khi đăng nhập. Lượt làm đang mở
  // hoặc kết quả đã có thì không hỏi lại — resume không kiểm tra mật khẩu
  // (AUD-22, nhất quán với máy chủ).
  if (exam.hasPassword && !passwordGiven && !attempt && !result) return shell(<>{brand}<section className="exam-link-card"><span className="step-no">1 / 3</span><h1>Đề thi có mật khẩu</h1><p>Đề “{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}” được bảo vệ bằng mật khẩu — nhập mật khẩu giáo viên đã cho để tiếp tục.</p><form onSubmit={(event) => { event.preventDefault(); if (examPassword.trim()) setPasswordGiven(true); }}><label className="field"><span>Mật khẩu đề thi <span className="required-mark" aria-hidden="true">*</span></span><input type="password" value={examPassword} onChange={(e) => setExamPassword(e.target.value)} required autoComplete="off" placeholder="Nhập mật khẩu đề thi" /></label><button className="primary big" disabled={!examPassword.trim()}>Tiếp tục</button></form></section></>);

  // Xác nhận người làm bài: link "open" thì khách nhập họ tên + lớp
  // (không cần OTP); link "registered" thì học sinh đăng nhập email + OTP.
  // Học sinh đã đăng nhập (phiên hoặc mã) mà hồ sơ đủ tên + lớp thì qua
  // thẳng; thiếu tên hoặc lớp thì vẫn hiện form nhập (đã điền sẵn phần có)
  // để em bổ sung — chỉ link "open" mới có form này, link "registered"
  // vẫn bắt phiên email. Giáo viên/chủ sở hữu đã đăng nhập thì danh tính
  // khách tự nhận từ teacherGuest nên cũng qua thẳng, không hiện form.
  const loggedInStudent = hasValidStudentSession || hasValidStudentCode;
  const identified = loggedInStudent || guest !== null || teacherGuest !== null;
  if (!identified) {
    if (isOpen && !wantLogin) return shell(<>{brand}<section className="exam-link-card"><span className="step-no">{exam.hasPassword ? "2 / 3" : "1 / 2"}</span><h1>Nhập thông tin để làm bài</h1><p>Đề “{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}” · {exam.grade} · {exam.durationMinutes} phút · {exam.questionCount} câu. Link này ai cũng làm được — nhập họ tên và lớp của em rồi bấm tiếp tục (không cần đăng nhập).</p><form onSubmit={(event) => { event.preventDefault(); const name = guestNameInput.trim(); const className = guestClassInput.trim(); if (!name || !className) return; setGuest({ name, className, token: "" }); setStudentName(name); }}><label className="field"><span>Họ và tên của em <span className="required-mark" aria-hidden="true">*</span></span><input value={guestNameInput} onChange={(e) => setGuestNameInput(e.target.value)} required maxLength={100} autoComplete="name" placeholder="Ví dụ: Nguyễn Văn A" /></label><label className="field"><span>Lớp của em <span className="required-mark" aria-hidden="true">*</span></span><input value={guestClassInput} onChange={(e) => setGuestClassInput(e.target.value)} required maxLength={60} autoComplete="off" placeholder="Ví dụ: 12A1" /></label><button className="primary big" disabled={!guestNameInput.trim() || !guestClassInput.trim()}>Tiếp tục</button></form><div className="row-actions"><button type="button" className="text-button" onClick={() => setWantLogin(true)}>Em đã có tài khoản? Đăng nhập để bài làm được lưu vào hồ sơ của em</button></div></section></>);
    return shell(<>{brand}<section className="exam-link-card"><span className="step-no">{exam.hasPassword ? "2 / 3" : "1 / 2"}</span><h1>Đăng nhập để làm bài</h1><p>Đề “{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}” · {exam.grade} · {exam.durationMinutes} phút · {exam.questionCount} câu. Nhập email đã đăng ký với giáo viên — hệ thống gửi một mã đăng nhập 6 số về email đó, nhập mã là vào làm bài.</p>{!sentTo ? <form onSubmit={(event) => { event.preventDefault(); requestCode.mutate(); }}><label className="field"><span>Email của em <span className="required-mark" aria-hidden="true">*</span></span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: em@example.com" /></label><small className="gate-note">Email phải đúng email giáo viên đã lưu trong hồ sơ của em. Mã có hiệu lực 20 phút và chỉ dùng một lần.</small>{requestCode.error ? <p className="error">{String(requestCode.error)}</p> : null}<button className="primary big" disabled={requestCode.isPending}>{requestCode.isPending ? "Đang tạo mã…" : "Gửi mã đăng nhập qua email"}</button></form> : <form onSubmit={(event) => { event.preventDefault(); verify.mutate(); }}><div className="field"><span>Mã 6 số đã gửi tới {sentTo} <span className="required-mark" aria-hidden="true">*</span></span><OtpSixDigitsInput value={otp} onChange={(next) => { setOtp(next); if (verify.error) verify.reset(); }} onComplete={() => { if (!verify.isPending) verify.mutate(); }} disabled={verify.isPending} error={Boolean(verify.error)} ariaLabel={`Mã 6 số đã gửi tới ${sentTo}`} /></div>{delivery === "queued" ? <small className="gate-note">Mã đang được gửi từ hộp thư của giáo viên — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy sau vài phút.</small> : <small className="gate-note">Hệ thống chưa xác nhận gửi được email tự động. Nếu chưa nhận được thư, hãy nhờ giáo viên đọc mã hỗ trợ trong trang quản lý (mã vẫn dùng được trong 20 phút).</small>}{verify.error ? <p className="error">{String(verify.error)}</p> : null}{resendCode.error ? <p className="error">{String(resendCode.error)}</p> : null}<button className="primary big" disabled={verify.isPending || otp.length < 6}>{verify.isPending ? "Đang kiểm tra mã…" : "Đăng nhập"}</button><div className="row-actions"><button type="button" className="secondary" disabled={cooldown > 0 || resendCode.isPending} onClick={() => resendCode.mutate()}>{cooldown > 0 ? `Gửi lại mã (${cooldown}s)` : resendCode.isPending ? "Đang gửi lại…" : "Gửi lại mã"}</button><button type="button" className="text-button" onClick={() => { setSentTo(""); setOtp(""); setDelivery(null); }}>Dùng email khác</button></div></form>}</section>{isOpen ? <div className="row-actions"><button type="button" className="text-button" onClick={() => setWantLogin(false)}>← Nhập họ tên thay vì đăng nhập</button></div> : null}</>);
  }

  // Hồ sơ bắt buộc trước khi làm bài (xem needsProfileBeforeExam ở trên):
  // HS đã đăng ký mà chưa đủ hồ sơ thì về cổng điền xong mới được bắt đầu.
  if (needsProfileBeforeExam) return shell(<>{brand}{profileGateCard}</>);

  // Kết quả (sau khi nộp / đã nộp từ trước / bị tự nộp).
  if (result) {
    const showAnswers = exam.showAnswers !== false;
    const resultById = new Map((result.results ?? []).map((item) => [item.questionId, item]));
    // Khi còn lượt làm bài đang mở thì đối chiếu kết quả với đúng câu hỏi
    // của lượt đó; khi mở lại bài đã nộp từ trước thì kết quả trả về theo
    // thứ tự câu của đề — đánh số lại theo thứ tự đó.
    const reviewRows: { key: number; position: number; question: ExamAttemptQuestion | null; item: ExamAttemptResultItem | undefined }[] =
      attempt
        ? attempt.questions.map((question, index) => ({ key: question.questionId, position: index + 1, question, item: resultById.get(question.questionId) }))
        : (result.results ?? []).map((item, index) => ({ key: item.questionId, position: index + 1, question: null, item }));
    // Gom các câu liên tiếp cùng đề chung — đề chung hiện một lần trước
    // câu đầu nhóm, số câu theo thứ tự hiển thị khi đối chiếu.
    const reviewStemStarts = stemGroupStarts(reviewRows, (row) => row.question?.sharedStemTex ?? "");
    return shell(<>{brand}<section className="exam-link-card exam-link-result">
      <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <span className="step-no">Kết quả</span>
        <div className="exam-link-palette-actions">
          <CasioOpenButton compact />
          {registeredStudent ? (
            <button type="button" className="secondary" onClick={() => window.location.assign("/")}>
              ← Quay về góc học tập
            </button>
          ) : null}
        </div>
      </div>
      <h1>{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}</h1>
      <p>{studentName ? `${studentName} · ` : ""}{exam.grade}{"submittedAt" in result && result.submittedAt ? ` · Nộp lúc ${fmtDateTime(result.submittedAt)}` : ""}{"tabSwitchCount" in result && result.tabSwitchCount > 0 ? ` · Chuyển tab ${result.tabSwitchCount} lần` : ""}</p>
      {result.scoreHidden ? <>
        <div className="exam-link-score-hidden"><b>Điểm chưa hiển thị</b><span>{result.visibleAfter ? `Giáo viên đặt hiện điểm sau ${fmtDateTime(result.visibleAfter)} — quay lại sau thời điểm đó và bấm “Xem lại kết quả”.` : "Giáo viên chưa cho xem điểm của bài này — điểm chỉ hiện trong trang quản lý của giáo viên."}</span></div>
        {resultAttemptId !== null ? <button className="secondary" disabled={loadingResult} onClick={() => { void refreshResult(resultAttemptId); }}>{loadingResult ? "Đang tải…" : "Xem lại kết quả"}</button> : null}
      </> : <>
        {result.essayStatus === "pending_essay" ? (
          <div className="exam-link-essay-pending-banner" role="status">
            Điểm trắc nghiệm: <b>{fmtScore(result.objectiveScore ?? result.score)}/{fmtScore(result.objectiveTotal ?? result.total)}đ</b> · Tự luận: Đã gửi ảnh bài làm, chờ giáo viên chấm.
          </div>
        ) : (
          <div className="exam-link-score">
            <span>{result.essayStatus === "graded" ? "Tổng điểm (đã chấm Tự luận)" : "Điểm của em"}</span>
            <strong>{fmtScore(result.score)}{typeof result.total === "number" ? ` / ${fmtScore(result.total)}` : ""}</strong>
            {result.essayStatus === "graded" && typeof result.objectiveScore === "number" && typeof result.essayScore === "number" ? (
              <small style={{ display: "block", marginTop: 4, color: "var(--dim)", fontWeight: 600 }}>
                Trắc nghiệm: {fmtScore(result.objectiveScore)}/{fmtScore(result.objectiveTotal)}đ · Tự luận: {fmtScore(result.essayScore)}/{fmtScore(result.essayTotal)}đ
              </small>
            ) : null}
          </div>
        )}
        {!registeredStudent ? (
          <div className="exam-guest-cta-banner" role="region" aria-label="Đăng ký lưu kết quả">
            <div>
              <b>🎯 Lưu kết quả &amp; nhận lộ trình sửa lỗi sai cá nhân miễn phí</b>
              <p>Tạo tài khoản miễn phí để hệ thống tự ghi nhớ điểm yếu, mở Gia sư AI Hỏi liền và xếp đề ôn đúng lớp em.</p>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => window.location.assign("/?auth=register")}
            >
              Đăng ký 15 giây →
            </button>
          </div>
        ) : null}
        {showAnswers && reviewRows.length ? <div className="exam-link-review">{reviewRows.map((row, rowIndex) => {
          const item = row.item;
          const hideThisAnswer = exam.hideWrongAnswers && item?.correct === false;
          const rapidLocked = item?.correct === false && item.adaptive?.isRapidGuess === true;
          const group = reviewStemStarts.get(rowIndex);
          return <Fragment key={row.key}>
          {group ? <SharedStemBlock stem={group.stem} start={reviewRows[group.start]?.position ?? row.position} end={reviewRows[group.end]?.position ?? row.position} /> : null}
          <fieldset className={`generated-question ${item?.correct === true ? "correct" : item?.correct === false ? "wrong" : ""}`}>
            <legend>
              <span>Câu {row.position}</span>
              {row.question ? <small>{TYPE_LABELS[row.question.questionType]} · Mức {row.question.level}</small> : null}
              {Boolean(result) && showAnswers && exam.accessMode === "open" && item?.questionKey?.startsWith("bank:") && item.questionId > 0 ? (
                <ShareFrameButton
                  type="cau-hoi"
                  questionId={item.questionId}
                  title={`Câu ${row.position}`}
                  stemTex={row.question?.promptTex}
                  compact
                />
              ) : null}
            </legend>
            {row.question ? <MathText>{row.question.promptTex}</MathText> : null}
            {item ? <div className="generated-solution">
              <b>
                {item.correct === null || item.correct === undefined
                  ? (item.essayGraded
                      ? `Tự luận: ${fmtScore(item.pointsHundredths)}/${fmtScore(item.maxPointsHundredths)}đ`
                      : "Tự luận — Đã gửi bài làm, chờ giáo viên chấm")
                  : item.correct ? "Chính xác" : "Chưa đúng"}
              </b>
              {item.essayGraded && item.essayComment ? <p className="form-note" style={{ margin: "4px 0" }}><b>Nhận xét của giáo viên:</b> {item.essayComment}</p> : null}
              {!hideThisAnswer && !rapidLocked && item.answerTex ? <div className="solution-answer"><strong>Đáp án:</strong> <MathText>{item.answerTex}</MathText></div> : hideThisAnswer ? <div className="solution-answer"><strong>Đáp án:</strong> Giáo viên đã ẩn đáp án của câu làm sai.</div> : null}
              {!hideThisAnswer && !rapidLocked ? (() => {
                const expTex = item.explanationTex || (item.questionKey ? unlockedExplanations[item.questionKey] ?? "" : "");
                if (expTex) {
                  const targetKind =
                    item.questionKey?.startsWith("library:")
                      ? "library"
                      : item.questionKey?.startsWith("bank:")
                        ? "bank"
                        : (exam.questionSource ?? "library");
                  const casioKeys = extractCasioKeysFromText(expTex);
                  return <>
                    <MathText>{expTex}</MathText>
                    {casioKeys.length > 0 ? (
                      <div className="row-actions" style={{ marginTop: 8 }}>
                        <CasioGuideButton keys={casioKeys} guideTitle={`Câu ${row.position}`} />
                      </div>
                    ) : null}
                    <SolutionStepTutor
                      targetKind={targetKind}
                      targetId={item.questionId}
                      explanationTex={expTex}
                      level={row.question?.level ?? 3}
                      sessionToken={sessionToken || undefined}
                      accessCode={studentAccessCode || undefined}
                    />
                    <div className="feedback-inline-row">
                      <StudentFeedbackButton
                        targetKind={targetKind === "bank" ? "bank_question" : "library_question"}
                        targetId={item.questionId}
                        contextLabel={`Câu ${row.position} (#${item.questionId})`}
                        sessionToken={sessionToken || undefined}
                        accessCode={studentAccessCode || undefined}
                      />
                    </div>
                    {item.solutionVideo ? (
                      <div
                        className="solution-video-inline-card"
                        style={{
                          marginTop: 10,
                          padding: 12,
                          borderRadius: 12,
                          background: "rgba(37,99,235,0.07)",
                          border: "1px solid rgba(37,99,235,0.28)",
                        }}
                      >
                        <strong style={{ display: "block", marginBottom: 8, fontSize: 13.5, color: "#1d4ed8" }}>
                          {item.solutionVideo.inheritedFromOriginal
                            ? "Xem lại video phương pháp từ câu tương ứng ở Đề gốc:"
                            : "Xem video thầy chữa chi tiết câu chốt điểm này:"}
                        </strong>
                        <video
                          src={item.solutionVideo.streamUrl}
                          controls
                          controlsList="nodownload"
                          disablePictureInPicture
                          playsInline
                          style={{ width: "100%", maxHeight: 340, borderRadius: 10, background: "#000" }}
                        />
                      </div>
                    ) : null}
                    <CasioSkillReferenceStrip skillCodes={item.casioSkillCodes} />
                  </>;
                }
                if (item.explanationLocked && item.questionKey) {
                  const limit = plusStatus.data?.limits.freeExplanationsPerDay ?? 3;
                  const used = plusStatus.data?.quotasToday.unlockedExplanationsCount ?? 0;
                  const remaining = Math.max(0, limit - used);
                  if (plusStatus.data?.isPlus || remaining > 0) {
                    return <div className="explanation-unlock-row">
                      <button
                        type="button"
                        className="secondary"
                        disabled={unlockExplanation.isPending}
                        onClick={() => unlockExplanation.mutate(item.questionKey!)}
                      >
                        {unlockExplanation.isPending
                          ? "Đang mở lời giải…"
                          : `Xem lời giải chi tiết (còn ${remaining}/${limit} lượt miễn phí hôm nay)`}
                      </button>
                    </div>;
                  }
                  return <div className="explanation-plus-card">
                    <span>⚡ Mở toàn bộ lời giải chi tiết &amp; Gia sư AI với Học Tốt Plus</span>
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        openStudentPlusModal(
                          `Hôm nay em đã dùng hết ${limit} lượt xem lời giải chi tiết miễn phí. Nâng cấp Học Tốt Plus để mở toàn bộ lời giải ngay tại đây!`,
                        )
                      }
                    >
                      Nâng cấp Plus
                    </button>
                  </div>;
                }
                return null;
              })() : null}
              {!hideThisAnswer && !rapidLocked && !item.explanationTex && !(item.questionKey ? unlockedExplanations[item.questionKey] : "") && item.casioSkillCodes?.length ? (
                <CasioSkillReferenceStrip skillCodes={item.casioSkillCodes} />
              ) : null}
              {!hideThisAnswer && item.correct === false ? <AdaptiveWrongHelp questionId={item.questionId} adaptive={item.adaptive} accessCode={studentAccessCode || undefined} sessionToken={sessionToken || undefined} /> : null}
            </div> : <p className="form-note">Chưa có kết quả chấm cho câu này.</p>}
          </fieldset></Fragment>;
        })}</div> : showAnswers ? <p className="form-note">Bài này không có phần chấm theo từng câu để đối chiếu.</p> : <p className="form-note">Giáo viên đã tắt phần xem đáp án — em chỉ xem được điểm tổng.</p>}
      </>}
      {registeredStudent ? (
        <div className="row-actions" style={{ marginTop: 18 }}>
          <button type="button" className="primary big" onClick={() => window.location.assign("/")}>
            ← Quay về góc học tập
          </button>
        </div>
      ) : null}
    </section>
    <StudentPlusModal
      sessionToken={sessionToken || undefined}
      accessCode={studentAccessCode || undefined}
      onUpgraded={() => {
        if (resultAttemptId !== null) void refreshResult(resultAttemptId);
      }}
    /></>);
  }

  // Màn hình chờ mở lượt làm bài (đã đăng nhập, chưa có lượt làm bài).
  // Mục 11: không còn nút "Bắt đầu làm bài" — hiệu ứng tự mở ở trên đã
  // gọi start ngay khi xác nhận danh tính xong; màn này chỉ hiện trong
  // lúc chờ máy chủ trả lượt (hoặc khi mở lỗi thì hiện lỗi + nút thử lại
  // bấm tay). AUD-07 giữ nguyên: mã khách đã lưu ở localStorage
  // (guest.token khác rỗng) mà chưa xác nhận thì hỏi trước khi cho
  // resume — máy dùng chung có thể đang cầm bài dở của bạn khác. Học
  // sinh đã đăng nhập (phiên/mã) thì danh tính đã rõ nên không hỏi;
  // khách vừa nhập tên trong phiên này (token rỗng) cũng không cần hỏi.
  if (!attempt) {
    if (isOpen && guest && guest.token !== "" && !loggedInStudent && !guestConfirmed) return shell(<>{brand}<section className="exam-link-card"><span className="step-no">{exam.hasPassword ? "3 / 3" : "2 / 2"}</span><h1>Em có phải {guest.name} (lớp {guest.className})?</h1><p>Trình duyệt này đã lưu bài làm dở của <b>{guest.name}</b> (lớp {guest.className}) cho đề “{exam.examTitle}”. Chỉ tiếp tục khi đúng là em — nếu không phải em, đừng mở bài này mà hãy nhập tên của em để làm bài mới.</p><button className="primary big" onClick={() => setGuestConfirmed(true)}>Đúng, làm tiếp bài của em</button><div className="row-actions"><button type="button" className="text-button" onClick={() => { setTeacherGuestSuppressed(true); clearGuest(); setGuestConfirmed(false); }}>Không phải em — nhập tên mới</button></div></section></>);
    if (needsFormulaGate) {
      return shell(<>
        {brand}
        <PreExamFormulaGate
          token={token}
          formulaGateMode={effectiveFormulaGateMode}
          sessionToken={sessionToken || undefined}
          accessCode={studentAccessCode || undefined}
          mode="pre-exam"
          onComplete={() => setFormulaGateDone(true)}
          onSkip={() => setFormulaGateDone(true)}
        />
      </>);
    }
    return shell(<>{brand}<section className="exam-link-card"><span className="step-no">{exam.hasPassword ? "3 / 3" : "2 / 2"}</span><h1>{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}</h1><p>{exam.grade} · {exam.durationMinutes} phút · {exam.questionCount} câu</p><p>{start.error ? <span className="error">{formatActionError(start.error)}</span> : "Đang mở đề thi cho em — đồng hồ chỉ chạy khi đề đã mở xong, bài tự lưu sau mỗi câu, tải lại trang vẫn làm tiếp được."}</p><p className="gate-note">Đừng rời khỏi trang trong lúc làm bài: rời khỏi trang quá 3 giây sẽ bị ghi nhận{typeof exam.maxTabSwitches === "number" ? ` — vượt quá ${exam.maxTabSwitches} lần sẽ bị hệ thống tự nộp bài` : " và giáo viên sẽ thấy số lần này"}. Điểm hiển thị: {exam.resultVisibility === "immediate" ? "ngay sau khi nộp bài" : exam.resultVisibility === "after_close" ? "sau khi hết thời gian làm bài" : "không hiển thị cho học sinh (chỉ giáo viên xem)"}{exam.showAnswers ? " · kèm đáp án và lời giải" : " · không kèm đáp án"}.</p>{start.error ? <button className="primary big" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? "Đang mở đề…" : "Thử mở đề lại"}</button> : <p className="loading">Đang mở đề…</p>}{isOpen && guest ? <div className="row-actions"><button type="button" className="text-button" onClick={() => { setTeacherGuestSuppressed(true); clearGuest(); }}>Dùng họ tên / lớp khác</button></div> : null}</section></>);
  }

  // ===== Trình làm bài =====
  const urgent = remainingSec <= 300;
  // Mục 11: các câu chưa làm — dùng chung cho màn xác nhận nộp ở cả
  // desktop lẫn mobile (số câu + danh sách số thứ tự bấm được).
  const unansweredIndices: number[] = [];
  attempt.questions.forEach((question, index) => { if (!isAnswered(question.questionId)) unansweredIndices.push(index); });
  // Mục 20: ở chế độ 1 câu/1 màn chỉ render đúng câu hiện tại (đáp án đã
  // chọn vẫn giữ nguyên vì state answers/saveAnswer không đổi); khi đang
  // ở màn xác nhận nộp thì không render câu nào, chỉ render màn xác nhận.
  // Desktop render toàn bộ câu như cũ.
  const visibleIndices = singleQuestionMode
    ? (confirmSubmit ? [] : [currentIndex])
    : attempt.questions.map((_, index) => index);
  // Nhóm đề chung theo thứ tự câu của lượt làm (đã xáo nếu link bật trộn):
  // desktop hiện đề chung một lần trước câu đầu nhóm; chế độ 1 câu/1 màn
  // thì mỗi câu có đề chung đều hiện đề chung của nhóm nó (kể cả câu giữa
  // nhóm) để học sinh không làm câu cụt.
  const attemptStemGroups = stemGroupsByIndex(attempt.questions, (question) => question.sharedStemTex ?? "");
  return shell(<>{brand}<section className={`exam-player exam-link-player${singleQuestionMode ? " exam-link-single" : ""}`}>
    <div className="exam-link-sticky" ref={stickyBarRef}>
      <div className={`exam-link-timer${urgent ? " urgent" : ""}`} role="timer" aria-label={`Còn lại ${fmtRemaining(remainingSec)}`}>
        <div><span>Thời gian còn lại</span><strong>{fmtRemaining(remainingSec)}</strong></div>
        <div className="exam-link-save"><span>{saveState === "saving" ? "Đang lưu…" : saveState === "saved" ? "Đã lưu ✓" : saveState === "error" ? "Chưa lưu được — kiểm tra mạng" : "Tự lưu sau mỗi câu"}</span><small>Đã làm {answeredCount}/{attempt.questions.length} câu{attempt.resumed ? " · Đã khôi phục bài cũ" : ""}</small></div>
      </div>
      <div className="exam-link-palette">
        <div className="exam-link-palette-head">
          <span className="exam-link-palette-count">Đã làm {answeredCount}/{attempt.questions.length} câu</span>
          <div className="exam-link-palette-actions">
            <CasioOpenButton compact />
            <button type="button" className="exam-link-palette-toggle" aria-expanded={paletteOpen} onClick={() => setPaletteOpen((open) => !open)}>{paletteOpen ? "Thu gọn" : "Mở bảng đáp án"}</button>
          </div>
        </div>
        {paletteOpen ? <div className="exam-link-palette-grid" role="group" aria-label="Bảng đáp án — bấm số để tới câu đó">
          {attempt.questions.map((question, index) => {
            const done = isAnswered(question.questionId);
            return <button key={question.questionId} type="button"
              className={`exam-link-palette-cell${done ? " done" : ""}${index === currentIndex ? " current" : ""}`}
              aria-label={`Câu ${index + 1}${done ? " — đã làm" : " — chưa làm"}${index === currentIndex ? " — đang xem" : ""}`}
              aria-current={index === currentIndex ? true : undefined}
              onClick={() => jumpToQuestion(index)}>{index + 1}</button>;
          })}
        </div> : null}
      </div>
    </div>
    <header><div><span>{exam.grade} · {exam.durationMinutes} phút</span><h1>{typeof exam.examTitle === "string" && (exam.examTitle.includes("$") || exam.examTitle.includes("\\")) ? <MathText>{exam.examTitle}</MathText> : exam.examTitle}</h1><p>{studentName} · {attempt.questions.length} câu</p></div></header>
    {tabWarning ? <div className="exam-link-tab-warning" role="alert"><b>Cảnh báo: em vừa rời khỏi trang làm bài.</b><span>Đã ghi nhận {tabSwitches} lần chuyển tab. {typeof exam.maxTabSwitches === "number" ? `Vượt quá ${exam.maxTabSwitches} lần cho phép sẽ bị hệ thống tự nộp bài — hãy ở lại trang này cho tới khi nộp.` : "Giáo viên sẽ thấy số lần này trong kết quả — hãy ở lại trang này cho tới khi nộp."}</span></div> : null}
    <form onSubmit={(event) => { event.preventDefault(); if (!confirmSubmit) { setConfirmSubmit(true); return; } submit.mutate(undefined); }}>
      {visibleIndices.map((index) => {
        const question = attempt.questions[index];
        if (!question) return null;
        const value = answers[question.questionId] ?? "";
        const tfPicks = value.split(",");
        const group = attemptStemGroups.get(index);
        const showStem = Boolean(group && (singleQuestionMode || group.start === index));
        return <Fragment key={question.questionId}>
        {showStem && group ? <SharedStemBlock stem={group.stem} start={group.start + 1} end={group.end + 1} /> : null}
        <fieldset className="generated-question" ref={(el) => { questionRefs.current[index] = el; }} onFocus={() => { activeQuestionIdRef.current = question.questionId; }} onPointerDown={() => { activeQuestionIdRef.current = question.questionId; }}>
          <legend><span>Câu {index + 1}</span><small>{TYPE_LABELS[question.questionType]} · Mức {question.level}</small></legend>
          <MathText>{question.promptTex}</MathText>
          {question.questionType === "true_false" && question.options.length === 4 ? <div className="tf-picks">{question.options.map((statement, statementIndex) => { const letter = STATEMENT_LETTERS[statementIndex] ?? ""; const pick = tfPicks[statementIndex] ?? ""; return <div className="tf-pick-row" key={statementIndex}><span className="tf-pick-statement"><b>{letter})</b> <MathText>{statement}</MathText></span><div className="tf-toggle"><button type="button" className={pick === "Đ" ? "active-true" : ""} aria-pressed={pick === "Đ"} aria-label={`Câu ${index + 1} ý ${letter}: Đúng`} onClick={() => setTfPick(question.questionId, statementIndex, "Đ")}>Đúng</button><button type="button" className={pick === "S" ? "active-false" : ""} aria-pressed={pick === "S"} aria-label={`Câu ${index + 1} ý ${letter}: Sai`} onClick={() => setTfPick(question.questionId, statementIndex, "S")}>Sai</button></div></div>; })}</div>
          : question.options.length ? <div className="generated-options">{question.options.map((option, optionIndex) => <label key={optionIndex}><input type="radio" name={`exam-link-${question.questionId}`} checked={value === String(optionIndex)} onChange={() => saveAnswer(question.questionId, String(optionIndex))} /><span><b>{String.fromCharCode(65 + optionIndex)}.</b> <MathText>{stripDuplicateOptionLabel(option, String.fromCharCode(65 + optionIndex))}</MathText></span></label>)}</div>
          : question.questionType === "essay" ? (
              <EssayStudentAnswerInput
                attemptId={attempt.attemptId}
                questionId={question.questionId}
                rawValue={value}
                sessionToken={sessionToken || undefined}
                guestToken={guest?.token || undefined}
                onChange={(nextRaw) => saveAnswer(question.questionId, nextRaw)}
              />
            )
          : <ShortAnswerBoxes value={value} onChange={(next) => saveAnswer(question.questionId, next)} ariaLabel={`Đáp án của câu ${index + 1}`} />}
        </fieldset></Fragment>;
      })}
      {submit.error ? <p className="error">{formatActionError(submit.error)}</p> : null}
      {unsavedWarning ? <div className="exam-link-unsaved-warning" role="alert"><b>Chưa lưu được đáp án của {unsavedWarning}.</b><span>Mạng đang chập chờn nên các đáp án này chưa tới được máy chủ — nộp ngay thì các câu đó sẽ bị tính là chưa làm. Bấm “Thử lưu lại” rồi nộp sau khi thấy “Đã lưu ✓”.</span><div className="row-actions"><button type="button" className="secondary" disabled={retryingSaves || submit.isPending} onClick={() => void retryFailedSaves()}>{retryingSaves ? "Đang thử lưu lại…" : "Thử lưu lại"}</button><button type="button" className="primary" disabled={submit.isPending} onClick={() => submit.mutate({ force: true })}>Vẫn nộp bài (bỏ các câu chưa lưu)</button></div></div> : null}
      {confirmSubmit ? <div className="exam-link-confirm" ref={confirmPanelRef} role="group" aria-label="Xác nhận nộp bài">
        <b>Em đã làm {answeredCount}/{attempt.questions.length} câu{unansweredIndices.length ? ` — còn ${unansweredIndices.length} câu chưa làm` : " — đã làm hết các câu"}.</b>
        {unansweredIndices.length ? <><p>Các câu chưa làm — bấm vào số câu để quay lại làm câu đó:</p><div className="exam-link-confirm-list">
          {unansweredIndices.map((unansweredIndex) => <button key={unansweredIndex} type="button" onClick={() => { setConfirmSubmit(false); jumpToQuestion(unansweredIndex); }}>Câu {unansweredIndex + 1}</button>)}
        </div></> : <p>Em đã làm hết các câu — kiểm tra lại một lần nữa rồi nộp bài nhé.</p>}
        <p className="gate-note">Sau khi nộp sẽ không sửa được nữa.</p>
        <div className="row-actions"><button type="button" className="secondary" onClick={() => setConfirmSubmit(false)}>Quay lại làm bài</button><button type="button" className="primary" disabled={submit.isPending} onClick={() => submit.mutate(undefined)}>{submit.isPending ? "Đang nộp…" : "Nộp bài"}</button></div>
      </div> : null}
      {!singleQuestionMode ? <><button className="primary" disabled={submit.isPending}>{submit.isPending ? "Đang nộp…" : confirmSubmit ? "Bấm lại để xác nhận nộp bài" : "Nộp bài"}</button>
      {confirmSubmit ? <p className="gate-note">Em đã chắc chắn muốn nộp? Sau khi nộp sẽ không sửa được nữa.</p> : null}</> : null}
    </form>
    {singleQuestionMode ? <div className="exam-link-bottombar" role="navigation" aria-label="Chuyển câu">
      {confirmSubmit ? <><button type="button" className="secondary" onClick={() => setConfirmSubmit(false)}>← Quay lại làm bài</button><button type="button" className="primary" disabled={submit.isPending} onClick={() => submit.mutate(undefined)}>{submit.isPending ? "Đang nộp…" : "Nộp bài"}</button></>
      : <><button type="button" className="secondary" disabled={currentIndex === 0} onClick={() => jumpToQuestion(currentIndex - 1)}>← Quay lại</button><span className="exam-link-bottombar-count" aria-live="polite">Câu {currentIndex + 1}/{attempt.questions.length}</span>{currentIndex < attempt.questions.length - 1
        ? <button type="button" className="primary" onClick={() => jumpToQuestion(currentIndex + 1)}>Tiếp theo →</button>
        : <button type="button" className="primary" onClick={() => setConfirmSubmit(true)}>Xem lại &amp; nộp</button>}</>}
    </div> : null}
  </section></>);
}
