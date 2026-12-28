import { useCallback, useEffect, useRef, useState, type CSSProperties, type ChangeEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { normalizeFormulaSummaryTex } from "./AdaptiveWrongHelp";
import { CasioGuideButton, CasioOpenButton, extractCasioKeysFromText } from "./CasioDrawer";
import { MathText } from "./MathText";
import { openStudentPlusModal } from "./StudentPlusModal";
import { toast } from "./Toast";

export const QUICK_ASK_DRAFT_KEY = "ht-quick-ask-draft";
const QUICK_ASK_DRAFT_TTL_MS = 30 * 60_000;

export interface QuickAskDraftContext {
  promptText: string;
  contextKind?: "general" | "bank" | "library" | "lesson";
  contextId?: number;
  contextLabel?: string;
  returnExamUrl?: string;
}

export function readPendingQuickAskDraft(): QuickAskDraftContext | null {
  try {
    const raw =
      window.sessionStorage.getItem(QUICK_ASK_DRAFT_KEY) ||
      window.localStorage.getItem(QUICK_ASK_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QuickAskDraftContext & { ts?: number };
    if (parsed?.promptText && (!parsed.ts || Date.now() - parsed.ts < QUICK_ASK_DRAFT_TTL_MS)) {
      return parsed;
    }
    clearPendingQuickAskDraft();
  } catch {
    // ignore storage errors
  }
  return null;
}

export function clearPendingQuickAskDraft(): void {
  try { window.sessionStorage.removeItem(QUICK_ASK_DRAFT_KEY); } catch { /* ignore */ }
  try { window.localStorage.removeItem(QUICK_ASK_DRAFT_KEY); } catch { /* ignore */ }
}

/**
 * Mở tab "💬 Hỏi liền" kèm sẵn ngữ cảnh câu hỏi đang vướng (dùng từ AdaptiveWrongHelp / SolutionStepTutor).
 * Lưu bền vào cả sessionStorage & localStorage kèm returnExamUrl để:
 * - Học sinh đã đăng nhập từ `/thi/<token>` nhảy thẳng sang `/hoc/hoi-lien` và có nút quay lại bảng điểm bài thi.
 * - Khách vãng lai chưa đăng nhập đi qua màn Đăng nhập/Đăng ký xong vẫn tự mở đúng câu hỏi đó ở Hỏi liền, không bị mất.
 */
export function openQuickAskWithContext(payload: QuickAskDraftContext): void {
  const onExamPage = typeof window !== "undefined" && window.location.pathname.startsWith("/thi/");
  const enriched: QuickAskDraftContext & { ts: number } = {
    ...payload,
    returnExamUrl: payload.returnExamUrl ?? (onExamPage ? `${window.location.pathname}${window.location.search}` : undefined),
    ts: Date.now(),
  };
  const serialized = JSON.stringify(enriched);
  try { window.sessionStorage.setItem(QUICK_ASK_DRAFT_KEY, serialized); } catch { /* ignore */ }
  try { window.localStorage.setItem(QUICK_ASK_DRAFT_KEY, serialized); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent<QuickAskDraftContext>("ht-open-quick-ask", { detail: enriched }));
  if (onExamPage) {
    let hasStudentAuth = false;
    try {
      hasStudentAuth = Boolean(
        window.localStorage.getItem("ht-student-session") ||
        window.localStorage.getItem("ht-student-code"),
      );
    } catch { /* ignore */ }
    window.location.assign(hasStudentAuth ? "/hoc/hoi-lien" : "/?auth=login&next=ask");
  }
}

type CropRect = { x: number; y: number; w: number; h: number }; // tỉ lệ 0..1 trên ảnh gốc
type DragMode = "move" | "nw" | "ne" | "sw" | "se" | null;

/**
 * Hộp cắt vùng ảnh nhẹ trên trình duyệt (HTML5 Canvas) bắt buộc trước khi gửi ảnh bài tập,
 * giúp học sinh khoanh đúng 1 câu Toán cần hỏi và tự nén gọn ảnh JPEG.
 */
function ImageCropModal({
  fileUrl,
  onCancel,
  onConfirm,
}: {
  fileUrl: string;
  onCancel: () => void;
  onConfirm: (result: { previewUrl: string; base64: string; mimeType: "image/jpeg" }) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<CropRect>({ x: 0.08, y: 0.14, w: 0.84, h: 0.62 });
  const [busy, setBusy] = useState(false);
  const dragRef = useRef<{ mode: DragMode; startX: number; startY: number; orig: CropRect }>({
    mode: null,
    startX: 0,
    startY: 0,
    orig: { x: 0.08, y: 0.14, w: 0.84, h: 0.62 },
  });

  const startDrag = (mode: DragMode) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, orig: { ...crop } };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d.mode || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = (e.clientX - d.startX) / rect.width;
    const dy = (e.clientY - d.startY) / rect.height;
    const minSize = 0.12;
    const o = d.orig;

    if (d.mode === "move") {
      const nx = Math.max(0, Math.min(1 - o.w, o.x + dx));
      const ny = Math.max(0, Math.min(1 - o.h, o.y + dy));
      setCrop({ x: nx, y: ny, w: o.w, h: o.h });
      return;
    }

    let left = o.x;
    let top = o.y;
    let right = o.x + o.w;
    let bottom = o.y + o.h;
    if (d.mode === "nw" || d.mode === "sw") left = Math.max(0, Math.min(right - minSize, o.x + dx));
    if (d.mode === "ne" || d.mode === "se") right = Math.min(1, Math.max(left + minSize, o.x + o.w + dx));
    if (d.mode === "nw" || d.mode === "ne") top = Math.max(0, Math.min(bottom - minSize, o.y + dy));
    if (d.mode === "sw" || d.mode === "se") bottom = Math.min(1, Math.max(top + minSize, o.y + o.h + dy));
    setCrop({ x: left, y: top, w: right - left, h: bottom - top });
  };

  const endDrag = () => {
    dragRef.current.mode = null;
  };

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    setBusy(true);
    try {
      const sx = Math.round(crop.x * img.naturalWidth);
      const sy = Math.round(crop.y * img.naturalHeight);
      const sw = Math.max(20, Math.round(crop.w * img.naturalWidth));
      const sh = Math.max(20, Math.round(crop.h * img.naturalHeight));
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Trình duyệt không hỗ trợ cắt ảnh.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
      onConfirm({ previewUrl: dataUrl, base64, mimeType: "image/jpeg" });
    } catch (err) {
      toast.fromError(err, "Không cắt được ảnh");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bundle-modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="bundle-modal-dialog quick-crop-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-crop-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bundle-modal-head">
          <div>
            <span className="bundle-modal-kicker">Khoanh đúng 1 bài tập trước khi gửi</span>
            <h3 id="quick-crop-title">✂️ Cắt vùng câu hỏi Toán</h3>
          </div>
          <button type="button" className="text-button" onClick={onCancel}>✕ Đóng</button>
        </div>
        <p className="form-note" style={{ margin: 0 }}>
          Kéo khung xanh hoặc 4 góc để khoanh gọn <b>1 câu cần hỏi</b> — AI đọc chính xác hơn và giải chi tiết từng bước.
        </p>
        <div
          ref={stageRef}
          className="quick-crop-stage"
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <img ref={imgRef} src={fileUrl} alt="Ảnh bài tập cần cắt" className="quick-crop-img" draggable={false} />
          <div
            className="quick-crop-box"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
            }}
            onPointerDown={startDrag("move")}
          >
            <span className="quick-crop-handle nw" onPointerDown={startDrag("nw")} />
            <span className="quick-crop-handle ne" onPointerDown={startDrag("ne")} />
            <span className="quick-crop-handle sw" onPointerDown={startDrag("sw")} />
            <span className="quick-crop-handle se" onPointerDown={startDrag("se")} />
          </div>
        </div>
        <div className="quick-crop-actions">
          <div className="quick-crop-presets">
            <button
              type="button"
              className="secondary"
              onClick={() => setCrop({ x: 0.08, y: 0.14, w: 0.84, h: 0.62 })}
            >
              Khoanh 1 câu
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}
            >
              Giữ toàn ảnh
            </button>
          </div>
          <div className="quick-crop-presets">
            <button type="button" className="text-button" onClick={onCancel}>Hủy</button>
            <button type="button" className="primary" disabled={busy} onClick={handleConfirm}>
              {busy ? "Đang cắt…" : "✓ Cắt & Đính kèm"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const MAX_AUDIO_SECONDS = 30;

function pickSupportedAudioMime(): { mimeType: string; apiMime: "audio/webm" | "audio/mp4" | "audio/ogg" } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "audio/webm", apiMime: "audio/webm" };
  }
  const candidates: Array<{ mime: string; api: "audio/webm" | "audio/mp4" | "audio/ogg" }> = [
    { mime: "audio/webm;codecs=opus", api: "audio/webm" },
    { mime: "audio/webm", api: "audio/webm" },
    { mime: "audio/mp4", api: "audio/mp4" },
    { mime: "audio/ogg;codecs=opus", api: "audio/ogg" },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return { mimeType: c.mime, apiMime: c.api };
    } catch {
      // ignore
    }
  }
  return { mimeType: "", apiMime: "audio/webm" };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === "string" ? reader.result : "";
      const idx = str.indexOf(",");
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error("Không đọc được file ghi âm."));
    reader.readAsDataURL(blob);
  });
}

export function QuickAskTab({
  accessCode,
  sessionToken,
  studentGrade,
  incomingContext,
  onConsumedContext,
}: {
  accessCode?: string;
  sessionToken?: string;
  studentGrade?: string;
  incomingContext?: QuickAskDraftContext | null;
  onConsumedContext?: () => void;
}) {
  const queryClient = useQueryClient();
  const creds = {
    sessionToken: sessionToken || undefined,
    accessCode: !sessionToken && accessCode ? accessCode : undefined,
  };
  const [selectedThreadId, setSelectedThreadId] = useState<number | undefined>(undefined);
  const [draftThreadActive, setDraftThreadActive] = useState(false);
  const [threadsDrawerOpen, setThreadsDrawerOpen] = useState(false);

  const [text, setText] = useState("");
  const [askMode, setAskMode] = useState<QuickAskModeKey>("step_by_step");
  const [contextMeta, setContextMeta] = useState<{ kind?: "general" | "bank" | "library" | "lesson"; id?: number; label?: string } | null>(null);
  const [returnExamUrl, setReturnExamUrl] = useState<string | null>(null);

  // Ảnh chụp & cắt
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawCropUrl, setRawCropUrl] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<{ previewUrl: string; base64: string; mimeType: "image/jpeg" } | null>(null);

  // Ghi âm tối đa 30s
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [attachedAudio, setAttachedAudio] = useState<{
    previewUrl: string;
    base64: string;
    mimeType: "audio/webm" | "audio/mp4" | "audio/ogg";
    durationSec: number;
  } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordSecRef = useRef(0);
  const apiAudioMimeRef = useRef<"audio/webm" | "audio/mp4" | "audio/ogg">("audio/webm");

  const feedRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [mobileViewportH, setMobileViewportH] = useState<number | null>(null);
  const [mobileViewportTop, setMobileViewportTop] = useState<number>(0);
  const [mobileKbOpen, setMobileKbOpen] = useState<boolean>(false);

  // Giữ khung cuộn gốc [data-generated-space-root] không bao giờ bị đẩy quá giới hạn
  // tạo khoảng trống xanh nhạt trên iOS Safari khi bàn phím ảo bật/tắt.
  const clampOuterScrollRoot = () => {
    if (typeof document === "undefined") return;
    const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
    if (!root) return;
    const maxTop = Math.max(0, root.scrollHeight - root.clientHeight);
    if (root.scrollTop > maxTop) {
      root.scrollTop = maxTop;
    }
  };

  const scrollFeedToBottom = useCallback(() => {
    window.setTimeout(() => {
      const feed = feedRef.current;
      if (feed) {
        feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
      }
      clampOuterScrollRoot();
    }, 80);
  }, []);

  // K4-2: Lắng nghe visualViewport trên mobile web để ghim khung chat & co vùng tin nhắn nằm trọn phía trên bàn phím ảo
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const syncViewport = () => {
      if (window.innerWidth > 768) {
        setMobileViewportH(null);
        setMobileViewportTop(0);
        setMobileKbOpen(false);
        return;
      }
      const h = Math.round(vv.height);
      const top = Math.max(0, Math.round(vv.offsetTop || 0));
      const kbLikelyOpen = window.innerHeight - vv.height > 90;
      setMobileViewportH(h > 200 ? h : null);
      setMobileViewportTop(kbLikelyOpen ? top : 0);
      setMobileKbOpen(kbLikelyOpen);
      if (kbLikelyOpen) {
        const feed = feedRef.current;
        if (feed) {
          feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
        }
      }
    };
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, []);

  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return;
    const onViewportChange = () => {
      window.requestAnimationFrame(clampOuterScrollRoot);
    };
    vv.addEventListener("resize", onViewportChange);
    vv.addEventListener("scroll", onViewportChange);
    return () => {
      vv.removeEventListener("resize", onViewportChange);
      vv.removeEventListener("scroll", onViewportChange);
    };
  }, []);

  const stateQuery = useQuery({
    queryKey: ["student-quick-ask", sessionToken || accessCode, selectedThreadId ?? "latest"],
    queryFn: () => api.getQuickAskState({ ...creds, threadId: selectedThreadId }),
    enabled: Boolean(sessionToken || accessCode),
  });

  // Nhận ngữ cảnh nhảy từ câu làm sai / video (kèm returnExamUrl quay lại bảng điểm bài thi)
  useEffect(() => {
    if (!incomingContext) return;
    setDraftThreadActive(true);
    setSelectedThreadId(undefined);
    setText(incomingContext.promptText);
    setContextMeta({
      kind: incomingContext.contextKind,
      id: incomingContext.contextId,
      label: incomingContext.contextLabel,
    });
    if (incomingContext.returnExamUrl && incomingContext.returnExamUrl.startsWith("/thi/")) {
      setReturnExamUrl(incomingContext.returnExamUrl);
    }
    onConsumedContext?.();
  }, [incomingContext, onConsumedContext]);

  const stopRecordingInternal = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
    setRecording(false);
  };

  useEffect(() => {
    return () => {
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    if (recording) {
      stopRecordingInternal();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.info("Trình duyệt chưa hỗ trợ ghi âm", "Em có thể gõ câu hỏi hoặc chụp ảnh bài tập nhé.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const picked = pickSupportedAudioMime();
      apiAudioMimeRef.current = picked.apiMime;
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recordSecRef.current = 0;
      setRecordSec(0);
      if (attachedAudio?.previewUrl) URL.revokeObjectURL(attachedAudio.previewUrl);
      setAttachedAudio(null);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        for (const t of stream.getTracks()) t.stop();
        streamRef.current = null;
        const duration = Math.max(1, Math.min(MAX_AUDIO_SECONDS, recordSecRef.current || 1));
        const blob = new Blob(chunksRef.current, { type: picked.mimeType || picked.apiMime });
        if (blob.size < 128) return;
        try {
          const base64 = await blobToBase64(blob);
          const previewUrl = URL.createObjectURL(blob);
          setAttachedAudio({ previewUrl, base64, mimeType: apiAudioMimeRef.current, durationSec: duration });
        } catch (err) {
          toast.fromError(err, "Không xử lý được bản ghi âm");
        }
      };

      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        recordSecRef.current += 1;
        setRecordSec(recordSecRef.current);
        if (recordSecRef.current >= MAX_AUDIO_SECONDS) {
          stopRecordingInternal();
          toast.info("Đã đạt giới hạn 30 giây", "Em nghe lại hoặc bấm Gửi cho Gia sư nhé.");
        }
      }, 1000);
    } catch {
      toast.error("Chưa bật được micro", "Hãy cho phép quyền Micro trên trình duyệt rồi thử lại.");
    }
  };

  const clearAudio = () => {
    if (attachedAudio?.previewUrl) URL.revokeObjectURL(attachedAudio.previewUrl);
    setAttachedAudio(null);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Chỉ nhận tệp ảnh", "Hãy chọn ảnh bài tập (JPG, PNG, WEBP).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error("Ảnh quá lớn", "Hãy chọn ảnh dưới 15MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    setRawCropUrl(url);
  };

  const activeThreadId = draftThreadActive ? undefined : (selectedThreadId ?? stateQuery.data?.activeThreadId ?? undefined);
  const messages = draftThreadActive ? [] : (stateQuery.data?.messages ?? []);
  const threads = stateQuery.data?.threads ?? [];
  const quota = stateQuery.data?.quota;

  const askMutation = useMutation({
    mutationFn: () =>
      api.askQuickMathTutor({ askMode, 
        ...creds,
        threadId: activeThreadId,
        text: text.trim(),
        imageBase64: attachedImage?.base64,
        imageMimeType: attachedImage?.mimeType,
        audioBase64: attachedAudio?.base64,
        audioMimeType: attachedAudio?.mimeType,
        audioDurationSec: attachedAudio?.durationSec,
        contextKind: contextMeta?.kind,
        contextId: contextMeta?.id,
        contextLabel: contextMeta?.label,
      }),
    onSuccess: async (res) => {
      if (res.needPlusUpgrade) {
        openStudentPlusModal(res.replyTex);
        await queryClient.invalidateQueries({ queryKey: ["student-quick-ask"] });
        return;
      }
      if (!res.ok) {
        toast.info("Tạm dừng Hỏi liền", res.replyTex);
        await queryClient.invalidateQueries({ queryKey: ["student-quick-ask"] });
        return;
      }
      setText("");
      setAttachedImage(null);
      clearAudio();
      setContextMeta(null);
      setDraftThreadActive(false);
      if (res.threadId) setSelectedThreadId(res.threadId);
      await queryClient.invalidateQueries({ queryKey: ["student-quick-ask"] });
      await queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
      window.setTimeout(() => {
        const feed = feedRef.current;
        if (feed) {
          feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
        }
        clampOuterScrollRoot();
      }, 80);
    },
    onError: (err) => {
      toast.fromError(err, "Chưa gửi được câu hỏi — lượt hôm nay không bị trừ");
    },
  });

  const deleteThreadMut = useMutation({
    mutationFn: (threadId: number) => api.deleteQuickAskThread({ ...creds, threadId }),
    onSuccess: async (_res, deletedId) => {
      if (selectedThreadId === deletedId) setSelectedThreadId(undefined);
      await queryClient.invalidateQueries({ queryKey: ["student-quick-ask"] });
    },
    onError: (err) => toast.fromError(err, "Không xóa được cuộc hỏi"),
  });

  const canSend =
    !askMutation.isPending &&
    !recording &&
    Boolean(text.trim() || attachedImage || attachedAudio) &&
    (quota ? quota.allowed || quota.reason === "NEED_PLUS_UPGRADE" : true);

  const handleSubmit = () => {
    if (!canSend) return;
    if (quota && !quota.allowed && quota.reason === "NEED_PLUS_UPGRADE") {
      openStudentPlusModal(`Hôm nay em đã dùng hết ${quota.limit} lượt Hỏi liền miễn phí. Nâng cấp Học Tốt Plus để hỏi bài mỗi ngày thoải mái hơn nhé!`);
      return;
    }
    askMutation.mutate();
  };

  const isLocked = quota?.reason === "LOCKED_OFF_TOPIC";
  const isFreeExhausted = quota?.reason === "NEED_PLUS_UPGRADE";
  const isPlusCap = quota?.reason === "PLUS_DAILY_CAP";

  const shellStyle = mobileViewportH
    ? ({
        ["--qa-vvh" as string]: `${mobileViewportH}px`,
        ["--qa-vv-top" as string]: `${mobileViewportTop}px`,
      } as CSSProperties)
    : undefined;

  return (
    <section
      className={`quick-ask-shell${mobileKbOpen ? " is-kb-open" : ""}`}
      style={shellStyle}
      aria-label="Hỏi liền — Gia sư Toán AI"
    >
      <header className="quick-ask-header">
        <div className="quick-ask-title-block">
          <div className="quick-ask-title-row">
            <h1>💬 Hỏi liền</h1>
            {quota ? (
              <span className={`quick-ask-quota-pill${quota.remaining === 0 ? " is-empty" : quota.isPlus ? " is-plus" : ""}`}>
                {quota.isPlus ? "✨ Plus · " : ""}Còn {quota.remaining}/{quota.limit} lượt hôm nay
              </span>
            ) : null}
          </div>
          <p className="quick-ask-subtitle">
            Gia sư Toán {studentGrade ? `Lớp ${studentGrade} & ĐGNL` : "THPT & ĐGNL"} — gõ đề, chụp cắt 1 câu hoặc nói trực tiếp ≤ 30 giây.
          </p>
        </div>
        <div className="quick-ask-header-actions">
          {returnExamUrl ? (
            <button
              type="button"
              className="secondary quick-ask-hdr-btn"
              onClick={() => window.location.assign(returnExamUrl)}
            >
              ← Bảng điểm
            </button>
          ) : null}
          <CasioOpenButton compact label="Máy tính" />
          {threads.length > 0 ? (
            <button
              type="button"
              className="secondary quick-ask-hdr-btn"
              aria-expanded={threadsDrawerOpen}
              onClick={() => setThreadsDrawerOpen((v) => !v)}
            >
              🕒 Lịch sử ({threads.length})
            </button>
          ) : null}
          {messages.length > 0 ? (
            <button
              type="button"
              className="primary quick-ask-hdr-btn"
              onClick={() => {
                setDraftThreadActive(true);
                setSelectedThreadId(undefined);
                setContextMeta(null);
                setThreadsDrawerOpen(false);
              }}
            >
              ＋ Hỏi bài mới
            </button>
          ) : null}
        </div>
      </header>

      {threadsDrawerOpen && threads.length > 0 ? (
        <div className="quick-ask-threads-drawer" role="region" aria-label="Lịch sử các cuộc hỏi Toán">
          <div className="quick-ask-threads-list">
            {threads.map((t) => {
              const active = !draftThreadActive && activeThreadId === t.id;
              return (
                <div key={t.id} className={`quick-ask-thread-chip${active ? " active" : ""}`}>
                  <button
                    type="button"
                    className="quick-ask-thread-btn"
                    onClick={() => {
                      setDraftThreadActive(false);
                      setSelectedThreadId(t.id);
                      setThreadsDrawerOpen(false);
                    }}
                  >
                    <b>{typeof t.title === "string" && (t.title.includes("$") || t.title.includes("\\")) ? <MathText>{t.title}</MathText> : t.title}</b>
                    <small>{new Date(t.updatedAt).toLocaleDateString("vi-VN")}</small>
                  </button>
                  <button
                    type="button"
                    className="quick-ask-thread-del"
                    aria-label={`Xóa cuộc hỏi ${t.title}`}
                    disabled={deleteThreadMut.isPending}
                    onClick={() => deleteThreadMut.mutate(t.id)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {isLocked ? (
        <div className="quick-ask-alert is-warn" role="alert">
          <b>⏳ Tạm khóa Hỏi liền ({Math.max(1, Math.ceil((quota?.lockRemainingSec ?? 60) / 60))} phút)</b>
          <span>Em đã gửi nội dung ngoài môn Toán quá 5 lần hôm nay. Mục Hỏi liền sẽ tự mở lại sau ít phút — nhớ chỉ hỏi bài Toán nhé!</span>
        </div>
      ) : isFreeExhausted ? (
        <div className="quick-ask-alert is-plus" role="status">
          <div>
            <b>⚡ Em đã dùng hết {quota?.limit} lượt Hỏi liền miễn phí hôm nay</b>
            <span>Nâng cấp <b>Học Tốt Plus</b> để mở rộng lượt hỏi ảnh/giọng nói mỗi ngày, hoặc quay lại ngày mai để nhận lượt miễn phí mới nhé!</span>
          </div>
          <button
            type="button"
            className="primary"
            onClick={() =>
              openStudentPlusModal(`Hôm nay em đã dùng hết ${quota?.limit ?? 3} lượt Hỏi liền miễn phí. Nâng cấp Học Tốt Plus để hỏi Gia sư Toán AI mỗi ngày!`)
            }
          >
            ⚡ Nâng cấp Học Tốt Plus
          </button>
        </div>
      ) : isPlusCap ? (
        <div className="quick-ask-alert is-warn" role="status">
          <b>Hôm nay em đã đạt trần {quota?.limit} lượt Hỏi liền gói Plus</b>
          <span>Em dành thời gian xem lại các lời giải vừa hỏi và quay lại ngày mai nhé!</span>
        </div>
      ) : null}

      <div ref={feedRef} className={`quick-ask-feed${messages.length === 0 ? " is-empty-feed" : ""}`} role="log" aria-live="polite">
        {stateQuery.isPending && !draftThreadActive ? (
          <div className="loading">Đang mở khung Hỏi liền…</div>
        ) : messages.length === 0 ? (
          <div className="quick-ask-empty">
            <div className="quick-ask-empty-badge">💬 Gia sư Toán THPT &amp; ĐGNL</div>
            <h2>Em đang vướng câu Toán nào?</h2>
            <p>
              Gõ câu hỏi, chụp ảnh (cắt gọn <b>1 câu</b>) hoặc bấm <b>🎤 Ghi âm</b> hỏi miệng — Gia sư sẽ giải từng bước dễ hiểu và chốt công thức cần nhớ.
            </p>
            <div className="quick-ask-starters">{(((stateQuery.data as { upcomingLessonHint?: string } | undefined)?.upcomingLessonHint) ? <div className="quick-ask-week-banner">📅 {(stateQuery.data as { upcomingLessonHint?: string }).upcomingLessonHint}</div> : null)}{(((stateQuery.data as { suggestedStarters?: Array<{ tag: string; label: string; prompt: string; mode: QuickAskModeKey }> } | undefined)?.suggestedStarters) ?? buildGradeAwareFallbackStarters(studentGrade)).map((st) => (<button key={st.prompt} type="button" className="quick-ask-starter-btn" onClick={() => { setAskMode(st.mode); setText(st.prompt); }}><span className="quick-ask-starter-tag">{st.tag}</span><MathText>{st.prompt}</MathText></button>))}</div>
          </div>
        ) : (
          messages.map((msg) => (
            <article
              key={msg.id}
              className={`quick-ask-msg ${msg.role === "student" ? "is-student" : "is-tutor"}${!msg.isMathTopic ? " is-off-topic" : ""}`}
            >
              <div className="quick-ask-msg-head">
                <b>{msg.role === "student" ? "Em" : "🤖 Gia sư Toán AI"}</b>
                {msg.hasAudio ? (
                  <span className="quick-ask-audio-badge">🎤 Ghi âm{msg.audioDurationSec ? ` ${msg.audioDurationSec}s` : ""}</span>
                ) : null}
                {msg.multiProblemNoted ? (
                  <span className="quick-ask-multi-badge">✂️ Hướng dẫn câu đầu tiên</span>
                ) : null}
              </div>
              {msg.imageUrl ? (
                <a href={msg.imageUrl} target="_blank" rel="noreferrer" className="quick-ask-img-link" title="Bấm xem ảnh lớn">
                  <img src={msg.imageUrl} alt="Ảnh bài tập em đã gửi" className="quick-ask-msg-img" />
                </a>
              ) : null}
              <div className="quick-ask-msg-body">
                <MathText>{msg.textContent}</MathText>
              </div>
              {msg.role === "tutor" && msg.formulaSummaryTex ? (
                <div className="quick-ask-formula-box">
                  <span className="quick-ask-formula-label">📌 Công thức trọng tâm</span>
                  <MathText>{normalizeFormulaSummaryTex(msg.formulaSummaryTex)}</MathText>
                </div>
              ) : null}
              {msg.role === "tutor" ? (() => {
                const keys = extractCasioKeysFromText(`${msg.textContent}\n${msg.formulaSummaryTex ?? ""}`);
                if (keys.length === 0) return null;
                return (
                  <div className="row-actions" style={{ marginTop: 8 }}>
                    <CasioGuideButton keys={keys} guideTitle="Hướng dẫn Hỏi liền" />
                  </div>
                );
              })() : null}
            </article>
          ))
        )}
        {askMutation.isPending ? (
          <article className="quick-ask-msg is-tutor is-thinking">
            <div className="quick-ask-msg-head"><b>🤖 Gia sư Toán AI</b></div>
            <div className="quick-ask-msg-body">Đang đọc đề và phân tích từng bước…</div>
          </article>
        ) : null}
      </div>

      {/* Thanh soạn thảo 3 đầu vào: Chữ · Ảnh (bắt buộc cắt 1 câu) · Ghi âm ≤ 30s */}
      <div ref={composerRef} className="quick-ask-composer"><div className="quick-ask-mode-strip" role="tablist" aria-label="Chọn mục đích hỏi để AI trả lời chuẩn xác nhất">{QUICK_ASK_MODE_CHIPS.map((chip) => (<button key={chip.key} type="button" role="tab" aria-selected={askMode === chip.key} className={`quick-ask-mode-chip${askMode === chip.key ? " active" : ""}`} onClick={() => setAskMode(chip.key)}>{chip.label}</button>))}</div>
        {contextMeta?.label ? (
          <div className="quick-ask-context-chip">
            <span>📎 Ngữ cảnh: {contextMeta.label}</span>
            <button type="button" className="text-button" onClick={() => setContextMeta(null)}>×</button>
          </div>
        ) : null}

        {(attachedImage || attachedAudio || recording) ? (
          <div className="quick-ask-attachments">
            {attachedImage ? (
              <div className="quick-ask-attach-img">
                <img src={attachedImage.previewUrl} alt="Ảnh đã cắt" />
                <button
                  type="button"
                  className="quick-ask-attach-remove"
                  aria-label="Bỏ ảnh đính kèm"
                  onClick={() => setAttachedImage(null)}
                >
                  ×
                </button>
              </div>
            ) : null}
            {recording ? (
              <div className="quick-ask-recording-bar" role="status">
                <span className="quick-ask-rec-dot" aria-hidden="true" />
                <b>Đang ghi âm… 00:{String(recordSec).padStart(2, "0")} / 00:{MAX_AUDIO_SECONDS}</b>
                <button type="button" className="danger" onClick={stopRecordingInternal}>
                  ⏹ Dừng ghi
                </button>
              </div>
            ) : attachedAudio ? (
              <div className="quick-ask-audio-preview">
                <span className="quick-ask-audio-badge">🎤 {attachedAudio.durationSec}s</span>
                <audio controls src={attachedAudio.previewUrl} />
                <button type="button" className="text-button danger-text" onClick={clearAudio}>
                  🗑 Hủy
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="quick-ask-input-row">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="secondary quick-ask-tool-btn"
            disabled={askMutation.isPending || recording || isLocked}
            onClick={() => fileInputRef.current?.click()}
            title="Chụp hoặc tải ảnh bài tập (có bước cắt gọn 1 câu)"
          >
            📷 Ảnh
          </button>
          <button
            type="button"
            className={recording ? "danger quick-ask-tool-btn" : "secondary quick-ask-tool-btn"}
            disabled={askMutation.isPending || isLocked}
            onClick={() => { void startRecording(); }}
            title="Ghi âm câu hỏi Toán bằng giọng nói (tối đa 30 giây)"
          >
            {recording ? `⏹ ${recordSec}s` : "🎤 Ghi âm"}
          </button>
          <textarea
            className="quick-ask-textarea"
            rows={2}
            value={text}
            disabled={askMutation.isPending || isLocked}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => {
              scrollFeedToBottom();
              window.setTimeout(() => {
                composerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
              }, 120);
            }}
            onBlur={() => window.setTimeout(clampOuterScrollRoot, 120)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={QUICK_ASK_MODE_CHIPS.find((c) => c.key === askMode)?.placeholder ?? "Nhập đề Toán hoặc điều em đang vướng… (Enter để gửi)"}
            maxLength={3000}
          />
          <button
            type="button"
            className="primary quick-ask-send-btn"
            disabled={!canSend || isLocked || isPlusCap}
            onClick={handleSubmit}
          >
            {askMutation.isPending ? "Đang giải…" : "Gửi →"}
          </button>
        </div>
      </div>

      {rawCropUrl ? (
        <ImageCropModal
          fileUrl={rawCropUrl}
          onCancel={() => {
            URL.revokeObjectURL(rawCropUrl);
            setRawCropUrl(null);
          }}
          onConfirm={(cropped) => {
            URL.revokeObjectURL(rawCropUrl);
            setRawCropUrl(null);
            setAttachedImage(cropped);
          }}
        />
      ) : null}
    </section>
  );
}


/* UX_R2_QUICK_ASK_MODES */
type QuickAskModeKey = "concept" | "step_by_step" | "hard_trap" | "check_one_question";

const QUICK_ASK_MODE_CHIPS: Array<{
  key: QuickAskModeKey;
  label: string;
  placeholder: string;
}> = [
  {
    key: "concept",
    label: "💡 Hiểu bài & công thức",
    placeholder: "Hỏi khái niệm, định lý hoặc công thức em chưa rõ bản chất…",
  },
  {
    key: "step_by_step",
    label: "✍️ Giải mẫu từng bước",
    placeholder: "Nhập đề bài tập hoặc chụp cắt 1 câu để Gia sư giải từng bước…",
  },
  {
    key: "hard_trap",
    label: "🧠 Gỡ câu khó & bẫy sai",
    placeholder: "Gửi câu vận dụng hoặc câu chứa tham số m để mở nút thắt & tránh bẫy…",
  },
  {
    key: "check_one_question",
    label: "🔍 Dò nháp 1 câu vừa làm",
    placeholder: "Gõ đề kèm đáp án nháp của em (hoặc chụp rõ 1 câu kèm dòng nháp) để Gia sư giải độc lập rồi dò lỗi…",
  },
];

function buildGradeAwareFallbackStarters(rawGrade?: string): Array<{
  tag: string;
  label: string;
  prompt: string;
  mode: QuickAskModeKey;
}> {
  const g = (rawGrade ?? "").match(/\b(10|11|12)\b/)?.[1] ?? "12";
  if (g === "10") {
    return [
      {
        tag: "Đón trước bài tuần tới · Toán 10",
        label: "Hàm số bậc hai & Dấu của tam thức bậc hai",
        prompt: "Giảng dễ hiểu giúp em cách đọc tọa độ đỉnh và xét dấu tam thức bậc hai $f(x) = ax^2 + bx + c$ Toán 10.",
        mode: "concept",
      },
      {
        tag: "Bài tập trọng tâm · Toán 10",
        label: "Hệ thức lượng trong tam giác & Vectơ",
        prompt: "Cho tam giác $ABC$ có $AB = 5, AC = 8, \\widehat{A} = 60^\\circ$. Giải từng bước tính cạnh $BC$ và bán kính $R$.",
        mode: "step_by_step",
      },
      {
        tag: "Dò nháp 1 câu vừa làm · Toán 10",
        label: "Kiểm tra bước biến đổi của em",
        prompt: "Em vừa giải nháp bất phương trình $x^2 - 5x + 6 \\le 0$ ra $x \\in [2; 3]$. Nhờ Gia sư kiểm tra giúp em điều kiện và cách trình bày chuẩn nhé!",
        mode: "check_one_question",
      },
    ];
  }
  if (g === "11") {
    return [
      {
        tag: "Đón trước bài tuần tới · Toán 11",
        label: "Phép tính lũy thừa & Lôgarit cơ bản",
        prompt: "Giải thích trước giúp em quy tắc biến đổi $\\log_a(MN)$, $\\log_a\\left(\\frac{M}{N}\\right)$ và công thức đổi cơ số lôgarit Toán 11.",
        mode: "concept",
      },
      {
        tag: "Bài tập trọng tâm · Toán 11",
        label: "Giới hạn hàm số & Tính liên tục",
        prompt: "Hướng dẫn từng bước cách khử dạng vô định $\\frac{0}{0}$ của $\\lim_{x \\to 1} \\frac{\\sqrt{x+3}-2}{x-1}$ Toán 11.",
        mode: "step_by_step",
      },
      {
        tag: "Củng cố công thức · Toán 11",
        label: "Cấp số cộng & Cấp số nhân",
        prompt: "Phân biệt gọn công thức số hạng tổng quát và tổng $n$ số hạng đầu giữa Cấp số cộng và Cấp số nhân Toán 11.",
        mode: "concept",
      },
    ];
  }
  return [
    {
      tag: "Đón trước bài tuần tới · Toán 12",
      label: "Nguyên hàm & Tích phân cơ bản",
      prompt: "Giải thích dễ hiểu mối liên hệ giữa Đạo hàm và Nguyên hàm kèm bảng nguyên hàm trọng tâm Toán 12 cần nhớ cho tuần tới.",
      mode: "concept",
    },
    {
      tag: "Câu vận dụng tham số · Toán 12",
      label: "Đơn điệu & Cực trị hàm số chứa tham số m",
      prompt: "Tìm $m$ để hàm số $y = \\frac{1}{3}x^3 - mx^2 + (2m-1)x + 2$ đồng biến trên khoảng $(2; +\\infty)$ và chỉ rõ bẫy điều kiện.",
      mode: "hard_trap",
    },
    {
      tag: "Hình học không gian Oxyz · Toán 12",
      label: "Phương trình mặt phẳng & mặt cầu",
      prompt: "Viết phương trình mặt cầu tâm $I(2;-1;3)$ tiếp xúc với mặt phẳng $(P): 2x - 2y + z - 3 = 0$ từng bước.",
      mode: "step_by_step",
    },
  ];
}

