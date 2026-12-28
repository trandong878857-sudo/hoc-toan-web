import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MathText } from "./MathText";

// Hệ thống thông báo pop-up (toast) dùng chung toàn app.
// Mọi thao tác thêm / sửa / xóa / lưu / nộp bài… gọi toast.success(...) khi
// thành công và toast.error(...) khi thất bại — thông báo hiện ở góc trên
// bên phải (trên điện thoại: ngang phía trên màn hình), tự biến mất sau
// vài giây, đóng tay được bằng nút ×. Dùng được từ bất kỳ component nào
// mà không cần hook, nhờ một kênh sự kiện module-level đơn giản.

export type ToastKind = "success" | "error" | "info";

export type ToastItem = {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
  duration: number;
  onClick?: () => void;
  actionLabel?: string;
};

type ToastInput = { kind: ToastKind; title: string; message?: string; onClick?: () => void; actionLabel?: string };
export type ToastOptions = { onClick?: () => void; actionLabel?: string };

type Listener = (item: ToastItem) => void;

const listeners = new Set<Listener>();
let nextId = 1;
// Hàng đợi cho trường hợp toast được gọi trước khi ToastProvider kịp gắn
// (hiếm, nhưng tránh mất thông báo đầu tiên).
const pending: ToastItem[] = [];

function emit(input: ToastInput) {
  const item: ToastItem = {
    id: nextId,
    kind: input.kind,
    title: input.title,
    message: input.message,
    duration: input.kind === "error" ? 6500 : 4500,
    onClick: input.onClick,
    actionLabel: input.actionLabel,
  };
  nextId += 1;
  if (listeners.size === 0) {
    pending.push(item);
    return;
  }
  for (const listener of listeners) listener(item);
}

// Chuẩn hoá lỗi từ server action thành thông báo dễ đọc: lỗi của nền tảng
// thường có dạng `action X failed: 500 {"error":"<lý do thật>"}` — chỉ lấy
// lý do thật, bỏ phần kỹ thuật bao ngoài. Dùng chung cho toast và các dòng
// lỗi hiển thị ngay trong trang để người dùng không bao giờ phải thấy chuỗi
// "SpaceActionError: action ... failed: 500" thô.
// Tìm lý do thật trong một thân lỗi JSON của nền tảng: chấp nhận cả dạng
// {"error":"…"}, dạng lồng {"error":{"message":"…"}} và {"message":"…"}.
// Trả null khi không có chuỗi lý do nào dùng được.
function extractJsonErrorReason(node: unknown, depth: number): string | null {
  if (depth > 4 || !node || typeof node !== "object") return null;
  const record = node as Record<string, unknown>;
  for (const key of ["error", "message"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object") {
      const nested = extractJsonErrorReason(value, depth + 1);
      if (nested) return nested;
    }
  }
  return null;
}

export function formatActionError(error: unknown): string {
  let raw = error instanceof Error ? error.message : String(error ?? "");
  // Trang lỗi HTML (Cloudflare 524/502/504…) lọt ra client khi gateway
  // cắt yêu cầu: thân lỗi là cả một trang HTML, không phải lý do — đừng
  // bao giờ hiện nguyên văn ra giao diện, dịch thành câu tiếng Việt.
  if (/<!doctype html|<html[\s>]/i.test(raw)) {
    if (/524|a timeout occurred|timed out/i.test(raw)) {
      return "Máy chủ xử lý quá lâu (quá ~100 giây) nên kết nối bị ngắt giữa chừng. File này có nhiều trang hoặc đường AI đang chậm — hãy bấm “Phân tích lại file này”, tách PDF thành phần nhỏ hơn rồi nhập lại, hoặc thêm key Gemini trong Cài đặt AI để xử lý nhanh hơn.";
    }
    const code = raw.match(/error\s*code:\s*(\d{3})/i)?.[1] ?? raw.match(/\b(50[024]|52[234])\b/)?.[1];
    if (code) return `Máy chủ tạm thời không trả lời được (lỗi ${code}). Hãy thử lại sau ít phút.`;
    return "Máy chủ trả về một trang lỗi thay vì kết quả. Hãy thử lại sau ít phút.";
  }
  if (/gateway request timed out|spaces\.cvm\.post/i.test(raw)) {
    return "Máy chủ xử lý quá lâu nên yêu cầu đã hết thời gian chờ. Hãy thử lại — nếu vừa nhập một đề dài, hệ thống mới sẽ chia nhỏ để xử lý nhanh hơn.";
  }
  // Thân lỗi JSON (nếu có) nằm ở dấu { đầu tiên — thử bóc lý do thật từ đó
  // trước; bóc được thì dùng luôn, không để cả cụm kỹ thuật lọt ra giao
  // diện. Trước đây chỉ khớp dạng {"error":"…"} phẳng, nên các dạng lồng
  // hoặc thân lỗi rỗng bị rơi xuống câu chung chung, nuốt mất lý do thật.
  const jsonStart = raw.indexOf("{");
  if (jsonStart >= 0) {
    try {
      const reason = extractJsonErrorReason(JSON.parse(raw.slice(jsonStart)) as unknown, 0);
      if (reason) raw = reason;
    } catch { /* không phải JSON trọn vẹn — xử lý bằng tách tiền tố bên dưới */ }
  }
  if (raw === (error instanceof Error ? error.message : raw)) {
    raw = raw
      .replace(/^SpaceActionError:\s*/i, "")
      .replace(/^action\s+\S+\s+failed:\s*\d+\s*/i, "")
      .replace(/^Error:\s*/i, "")
      .trim();
  }
  // Sau khi bóc mà chỉ còn lại mã trạng thái hoặc chuỗi rỗng thì lý do
  // thật không tới được client — nói rõ điều đó thay vì câu chung chung
  // khiến người dùng tưởng lỗi do thao tác của mình.
  if (!raw || /^\d{3}$/.test(raw)) {
    return "Máy chủ báo lỗi nhưng không kèm lý do cụ thể. Hãy thử lại sau ít phút.";
  }
  return raw;
}

export const toast = {
  show(kind: ToastKind, title: string, message?: string, options?: ToastOptions) {
    emit({ kind, title, message, onClick: options?.onClick, actionLabel: options?.actionLabel });
  },
  success(title: string, message?: string, options?: ToastOptions) {
    emit({ kind: "success", title, message, onClick: options?.onClick, actionLabel: options?.actionLabel });
  },
  error(title: string, message?: string, options?: ToastOptions) {
    emit({ kind: "error", title, message, onClick: options?.onClick, actionLabel: options?.actionLabel });
  },
  info(title: string, message?: string, options?: ToastOptions) {
    emit({ kind: "info", title, message, onClick: options?.onClick, actionLabel: options?.actionLabel });
  },
  fromError(error: unknown, title: string) {
    emit({ kind: "error", title, message: formatActionError(error) });
  },
};

const kindMeta: Record<ToastKind, { icon: string; label: string }> = {
  success: { icon: "✓", label: "Thành công" },
  error: { icon: "!", label: "Có lỗi" },
  info: { icon: "i", label: "Thông tin" },
};

function ToastCard({ item, onClose }: { item: ToastItem; onClose: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const timer = useRef<number | null>(null);
  const remaining = useRef(item.duration);
  const startedAt = useRef(0);

  useEffect(() => {
    startedAt.current = Date.now();
    timer.current = window.setTimeout(() => onClose(item.id), remaining.current);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  const pause = () => {
    if (timer.current) window.clearTimeout(timer.current);
    remaining.current = Math.max(600, remaining.current - (Date.now() - startedAt.current));
    setPaused(true);
  };
  const resume = () => {
    startedAt.current = Date.now();
    timer.current = window.setTimeout(() => onClose(item.id), remaining.current);
    setPaused(false);
  };

  const meta = kindMeta[item.kind];
  const clickable = typeof item.onClick === "function";
  const handleAction = () => {
    if (!item.onClick) return;
    const action = item.onClick;
    onClose(item.id);
    action();
  };
  return (
    <div
      className={`toast-card toast-${item.kind}${clickable ? " toast-clickable" : ""}`}
      role={item.kind === "error" ? "alert" : "status"}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
    >
      {clickable ? (
        <button type="button" className="toast-main" onClick={handleAction} aria-label={`${item.title}${item.message ? ` — ${item.message}` : ""}. ${item.actionLabel ?? "Nhấn để xem hồ sơ"}`}>
          <span className={`toast-icon toast-icon-${item.kind}`} aria-hidden="true">{meta.icon}</span>
          <span className="toast-copy">
            <b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b>
            {item.message ? <span>{item.message}</span> : null}
            <span className="toast-action-label">{item.actionLabel ?? "Nhấn để xem hồ sơ"} <span aria-hidden="true">→</span></span>
          </span>
        </button>
      ) : (
        <>
          <span className={`toast-icon toast-icon-${item.kind}`} aria-hidden="true">{meta.icon}</span>
          <div className="toast-copy">
            <b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b>
            {item.message ? <span>{item.message}</span> : null}
          </div>
        </>
      )}
      <button type="button" className="toast-close" aria-label={`Đóng thông báo: ${item.title}`} onClick={(event) => { event.stopPropagation(); onClose(item.id); }}>×</button>
      <span
        className="toast-progress"
        aria-hidden="true"
        style={{ animationDuration: `${item.duration}ms`, animationPlayState: paused ? "paused" : "running" }}
      />
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const listener: Listener = (item) => {
      setItems((current) => [...current.slice(-3), item]);
    };
    listeners.add(listener);
    if (pending.length) {
      const queued = pending.splice(0, pending.length);
      for (const item of queued) listener(item);
    }
    return () => { listeners.delete(listener); };
  }, []);

  const close = (id: number) => setItems((current) => current.filter((item) => item.id !== id));

  const viewport = (
    <div className="toast-viewport" style={{ zIndex: 9999 }} aria-live="polite" aria-label="Thông báo">
      {items.map((item) => <ToastCard key={item.id} item={item} onClose={close} />)}
    </div>
  );

  return (
    <>
      {children}
      {typeof document !== "undefined" ? createPortal(viewport, document.body) : viewport}
    </>
  );
}
