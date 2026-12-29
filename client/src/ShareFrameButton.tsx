
/* UX_R2_MOBILE_QR_PNG_SHARE */
async function exportCanvasQrPngCrossPlatform(
  canvas: HTMLCanvasElement,
  fileName: string,
  shareTitle: string,
): Promise<"downloaded" | "shared" | "opened_preview" | "cancelled" | "failed"> {
  try {
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
    if (!blob) return "failed";

    const isMobileDevice =
      typeof navigator !== "undefined" &&
      (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && typeof window !== "undefined" && window.innerWidth < 1024));

    if (
      isMobileDevice &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof File !== "undefined"
    ) {
      const pngFile = new File([blob], fileName, { type: "image/png" });
      const canShareFiles =
        typeof navigator.canShare === "function" ? navigator.canShare({ files: [pngFile] }) : false;
      if (canShareFiles) {
        try {
          await navigator.share({
            files: [pngFile],
            title: shareTitle || "Bài tập Toán THPT — Học Gì Học Đi",
          });
          return "shared";
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            return "cancelled";
          }
        }
      }
    }

    const blobUrl = URL.createObjectURL(blob);
    const isIosInAppWebView =
      typeof navigator !== "undefined" &&
      /iPhone|iPad|iPod/i.test(navigator.userAgent) &&
      /Zalo|FBAN|FBAV|Messenger|TikTok/i.test(navigator.userAgent);

    if (isIosInAppWebView) {
      window.open(blobUrl, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      return "opened_preview";
    }

    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "./api";
import { toast } from "./Toast";

export type ShareFrameKind = "casio" | "cau-hoi" | "kien-thuc";

export interface ShareFrameButtonProps {
  type: ShareFrameKind;
  /** Slug công khai (vd BM_SHORT_12_23, 11.2.1 hoặc q_...). Với cau-hoi có thể truyền questionId để lấy slug mã hóa tự động. */
  slug?: string;
  /** ID câu hỏi ngân hàng (chỉ dùng cho type="cau-hoi"): gọi API lấy slug HMAC-SHA256 q_... khi cần chia sẻ. */
  questionId?: number;
  /** Đời máy Casio đang mở để đính kèm ?calc=580|880. */
  calc?: "580" | "880";
  /** Tiêu đề bài tập / kiến thức để in lên ảnh thẻ chia sẻ & Web Share API. */
  title?: string;
  /** Dòng phụ (khối / chuyên đề) in trên ảnh thẻ. */
  subtitle?: string;
  /** Nội dung đề bài (LaTeX hoặc văn bản) rút gọn sang Unicode sạch khi tạo ảnh thẻ QR. */
  stemTex?: string;
  compact?: boolean;
  label?: string;
  className?: string;
  disabled?: boolean;
}

const questionSlugCache = new Map<number, string | null>();

function clientLatexToPlain(tex: string, maxLen = 220): string {
  const s = String(tex ?? "")
    .replace(/\\\[|\\\]|\\\(|\\\)/g, " ")
    .replace(/\$\$?/g, "")
    .replace(/\\overrightarrow\{([^{}]+)\}/g, "vectơ $1")
    .replace(/\\vec\{([^{}]+)\}/g, "vectơ $1")
    .replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\(?:text|mathrm|textbf|textit|mathbf)\{([^{}]+)\}/g, "$1")
    .replace(/\\mathbb\{R\}/g, "ℝ")
    .replace(/\\mathbb\{N\}/g, "ℕ")
    .replace(/\\mathbb\{Z\}/g, "ℤ")
    .replace(/\\leqslant|\\leq|\\le/g, "≤")
    .replace(/\\geqslant|\\geq|\\ge/g, "≥")
    .replace(/\\neq|\\ne/g, "≠")
    .replace(/\\pm/g, "±")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\infty/g, "∞")
    .replace(/\\Leftrightarrow|\\iff/g, "⇔")
    .replace(/\\Rightarrow/g, "⇒")
    .replace(/\\to|\\rightarrow/g, "→")
    .replace(/\\in\b/g, "∈")
    .replace(/\\pi\b/g, "π")
    .replace(/\\Delta\b/g, "Δ")
    .replace(/\\sum\b/g, "tổng ")
    .replace(/\^2\b/g, "²")
    .replace(/\^3\b/g, "³")
    .replace(/_1\b/g, "₁")
    .replace(/_2\b/g, "₂")
    .replace(/\{\s*,\s*\}/g, ",")
    .replace(/\\left\.?|\\right\.?/g, "")
    .replace(/\\[A-Za-z]+/g, "")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length > maxLen) return `${s.slice(0, maxLen - 1).trimEnd()}…`;
  return s;
}

async function copyUrlToClipboard(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = url;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/[.…]+$/, "")}…`;
  }
  return lines;
}

/** Kết xuất ảnh thẻ bài tập PNG kèm mã QR ngay trên trình duyệt để thả vào Zalo PC. */
async function downloadShareCardPng(opts: {
  url: string;
  type: ShareFrameKind;
  title: string;
  subtitle?: string;
  stemPlain?: string;
  calc?: "580" | "880";
}): Promise<"downloaded" | "shared" | "opened_preview" | "cancelled" | "failed"> {
  try {
    const W = 1080;
    const H = 640;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "failed";

    // Nền sáng dịu đồng bộ màu thương hiệu Học Gì Học Đi
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#f4f8f6");
    grad.addColorStop(1, "#e7f1ec");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Thẻ trắng bo góc
    const pad = 42;
    const cardW = W - pad * 2;
    const cardH = H - pad * 2;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cfe0d7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(pad, pad, cardW, cardH, 26);
    ctx.fill();
    ctx.stroke();

    // Thanh tiêu đề thương hiệu trên cùng
    ctx.fillStyle = "#0b6b4f";
    ctx.beginPath();
    ctx.roundRect(pad + 36, pad + 34, 240, 38, 19);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 18px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText("HỌC GÌ HỌC ĐI · TOÁN THPT", pad + 56, pad + 59);

    const kindBadge =
      opts.type === "casio"
        ? `Bấm máy Casio ${opts.calc === "880" ? "fx-880BTG" : "fx-580VN X"}`
        : opts.type === "cau-hoi"
          ? "Bài tập Toán"
          : "Khung kiến thức";
    ctx.fillStyle = "#0b6b4f";
    ctx.font = "700 18px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText(kindBadge, pad + 296, pad + 59);

    // Cột trái: Tiêu đề + nội dung đề bài
    const leftX = pad + 36;
    const leftW = 630;
    ctx.fillStyle = "#16241d";
    ctx.font = "800 32px system-ui, -apple-system, 'Segoe UI', sans-serif";
    const titleLines = wrapCanvasText(ctx, opts.title || kindBadge, leftW, 2);
    let y = pad + 128;
    for (const ln of titleLines) {
      ctx.fillText(ln, leftX, y);
      y += 42;
    }

    if (opts.subtitle) {
      ctx.fillStyle = "#486155";
      ctx.font = "600 20px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillText(opts.subtitle.slice(0, 62), leftX, y + 4);
      y += 38;
    }

    if (opts.stemPlain) {
      ctx.fillStyle = "#f7faf8";
      ctx.strokeStyle = "#dce7e1";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(leftX, y + 10, leftW, 215, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#22332a";
      ctx.font = "500 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
      const stemLines = wrapCanvasText(ctx, opts.stemPlain, leftW - 36, 5);
      let sy = y + 48;
      for (const ln of stemLines) {
        ctx.fillText(ln, leftX + 18, sy);
        sy += 34;
      }
    }

    // Chân thẻ
    ctx.fillStyle = "#486155";
    ctx.font = "600 17px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText("Quét QR hoặc mở liên kết để xem trọn lời giải & bấm máy Casio", leftX, pad + cardH - 34);

    // Cột phải: Mã QR sắc nét từ qrcode-generator (tải động khi người dùng bấm xuất thẻ ảnh)
    const { default: qrcode } = await import("qrcode-generator");
    const qr = qrcode(0, "M");
    qr.addData(opts.url, "Byte");
    qr.make();
    const modules = qr.getModuleCount();
    const qrBoxX = pad + cardW - 270;
    const qrBoxY = pad + 128;
    const qrBoxSize = 232;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cfe0d7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 18);
    ctx.fill();
    ctx.stroke();

    const qrInnerPad = 18;
    const cell = (qrBoxSize - qrInnerPad * 2) / modules;
    ctx.fillStyle = "#0e2219";
    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(
            qrBoxX + qrInnerPad + c * cell,
            qrBoxY + qrInnerPad + r * cell,
            Math.ceil(cell),
            Math.ceil(cell),
          );
        }
      }
    }

    ctx.fillStyle = "#0b6b4f";
    ctx.font = "700 16px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Quét mã mở bài ngay", qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 30);
    ctx.fillStyle = "#5c7065";
    ctx.font = "500 14px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText("hocgihocdi.online", qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 52);
    ctx.textAlign = "left";

    return await exportCanvasQrPngCrossPlatform(canvas, `hocgihocdi-${opts.type}.png`, opts.title || "Bài tập Toán THPT");
  } catch {
    return "failed";
  }
}

export function ShareFrameButton({
  type,
  slug,
  questionId,
  calc,
  title,
  subtitle,
  stemTex,
  compact = false,
  label,
  className = "",
  disabled = false,
}: ShareFrameButtonProps) {
  const [busy, setBusy] = useState(false);
  const [popoverUrl, setPopoverUrl] = useState<string | null>(null);

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    if (!popoverUrl) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setPopoverUrl(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [popoverUrl]);

  const resolveShareUrl = useCallback(async (): Promise<string | null> => {
    const origin =
      typeof window !== "undefined" && window.location.origin
        ? window.location.origin
        : "https://hocgihocdi.online";

    let finalSlug = (slug ?? "").trim();
    if (!finalSlug && type === "cau-hoi" && typeof questionId === "number" && questionId > 0) {
      if (questionSlugCache.has(questionId)) {
        finalSlug = questionSlugCache.get(questionId) ?? "";
      } else {
        const res = await api.getQuestionShareSlug({ questionId, calc });
        const cached = res.shareable && res.slug ? res.slug : null;
        questionSlugCache.set(questionId, cached);
        finalSlug = cached ?? "";
      }
    }
    if (!finalSlug) return null;
    const query = calc === "580" || calc === "880" ? `?calc=${calc}` : "";
    return `${origin}/s/${type}/${encodeURIComponent(finalSlug)}${query}`;
  }, [slug, type, questionId, calc]);

  const handleClick = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const url = await resolveShareUrl();
      if (!url) {
        toast.info(
          "Không thể chia sẻ công khai",
          "Nội dung thuộc đề nội bộ riêng tư chưa duyệt công khai.",
        );
        return;
      }
      setPopoverUrl(url);
    } catch {
      toast.error("Không tạo được liên kết chia sẻ", "Vui lòng thử lại sau giây lát.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (!popoverUrl) return;
    const copied = await copyUrlToClipboard(popoverUrl);
    if (copied) {
      toast.success("Đã sao chép đường link", "Dán trực tiếp vào Zalo hoặc Messenger để gửi bạn.");
    } else {
      toast.info("Hãy chọn và sao chép đường link trong ô phía trên.");
    }
  };

  const handleNativeShare = async () => {
    if (!popoverUrl || !canNativeShare) return;
    try {
      await navigator.share({ url: popoverUrl });
      setPopoverUrl(null);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      const copied = await copyUrlToClipboard(popoverUrl);
      if (copied) {
        toast.success("Đã sao chép đường link", "Dán trực tiếp vào Zalo hoặc ứng dụng nhắn tin.");
      }
    }
  };

  const handleDownloadCard = async () => {
    if (!popoverUrl) return;
    const outcome = await downloadShareCardPng({
      url: popoverUrl,
      type,
      title: clientLatexToPlain(title || "Bài tập Toán THPT", 90),
      subtitle: subtitle ? clientLatexToPlain(subtitle, 70) : undefined,
      stemPlain: stemTex ? clientLatexToPlain(stemTex, 220) : undefined,
      calc,
    });
    if (outcome === "cancelled") return;
    if (outcome === "shared") {
      toast.success("Đã mở bảng Lưu / Chia sẻ ảnh QR", "Chọn 'Lưu hình ảnh' để lưu vào thư viện Ảnh hoặc gửi thẳng qua Zalo.");
      setPopoverUrl(null);
    } else if (outcome === "opened_preview") {
      toast.info("Đã mở ảnh thẻ kèm mã QR", "Nhấn giữ 1 giây vào ảnh trên màn hình để Lưu về điện thoại nhé.");
      setPopoverUrl(null);
    } else if (outcome === "downloaded") {
      toast.success("Đã tải ảnh đề kèm mã QR", "Em có thể gửi trực tiếp qua Zalo hoặc in ra giấy.");
      setPopoverUrl(null);
    } else {
      toast.error("Không tạo được ảnh thẻ", "Trình duyệt không hỗ trợ kết xuất ảnh.");
    }
  };

  if (disabled) return null;
  if (!slug && !(type === "cau-hoi" && typeof questionId === "number" && questionId > 0)) {
    return null;
  }

  const shareSheet = popoverUrl ? (
    <div
      className="share-frame-modal-backdrop"
      role="presentation"
      onClick={() => setPopoverUrl(null)}
    >
      <div
        className="share-frame-popover"
        role="dialog"
        aria-modal="true"
        aria-label="Tùy chọn chia sẻ"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="share-frame-popover-head">
          <strong>Chia sẻ liên kết</strong>
          <button
            type="button"
            className="share-frame-popover-close"
            onClick={() => setPopoverUrl(null)}
            aria-label="Đóng"
          >
            ×
          </button>
        </div>
        <input
          type="text"
          readOnly
          value={popoverUrl}
          className="share-frame-url-input"
          aria-label="Đường link chia sẻ"
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="share-frame-popover-actions">
          <button
            type="button"
            className="primary share-frame-action-btn"
            onClick={() => void handleCopyLink()}
          >
            Sao chép đường link
          </button>
          {canNativeShare ? (
            <button
              type="button"
              className="secondary share-frame-action-btn"
              onClick={() => void handleNativeShare()}
            >
              Chia sẻ qua Zalo / Ứng dụng
            </button>
          ) : null}
          <button
            type="button"
            className="secondary share-frame-action-btn share-frame-qr-btn"
            onClick={handleDownloadCard}
          >
            <span>Lưu ảnh đề kèm mã QR</span>
            <small>Tải ảnh chụp thẻ đề có sẵn mã QR để gửi hoặc in</small>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className={`share-frame-wrap ${className}`.trim()}>
      <button
        type="button"
        className={`share-frame-btn${compact ? " is-compact" : ""}`}
        onClick={() => void handleClick()}
        disabled={busy}
        title="Chia sẻ liên kết hoặc ảnh đề kèm mã QR"
        aria-label={label || "Chia sẻ khung nội dung"}
      >
        <span aria-hidden="true">↗</span>
        <span>{busy ? "Đang tạo…" : label || (compact ? "Chia sẻ" : "Chia sẻ bài")}</span>
      </button>

      {shareSheet && typeof document !== "undefined"
        ? createPortal(shareSheet, document.body)
        : shareSheet}
    </div>
  );
}
