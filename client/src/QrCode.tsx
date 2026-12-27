// W6-1: Tách động qrcode-generator (~23 KiB) — chỉ tải khi mở panel hiển thị mã VietQR.
import { useEffect, useState } from "react";

export function QrCodeImage({ payload, alt, size = 240 }: { payload: string; alt: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null | "loading">("loading");
  useEffect(() => {
    let alive = true;
    setDataUrl("loading");
    void import("qrcode-generator")
      .then((mod) => {
        if (!alive) return;
        const qrcode = mod.default;
        const qr = qrcode(0, "M");
        qr.addData(payload, "Byte");
        qr.make();
        setDataUrl(qr.createDataURL(6, 4));
      })
      .catch(() => {
        if (alive) setDataUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [payload]);
  if (dataUrl === "loading") {
    return <div className="qr-image" style={{ width: size, height: size, display: "grid", placeItems: "center", fontSize: 12, color: "var(--dim)" }}>Đang tạo mã QR…</div>;
  }
  if (!dataUrl) return <p className="error">Không tạo được mã QR — hãy chuyển khoản thủ công theo thông tin bên dưới.</p>;
  return <img className="qr-image" src={dataUrl} alt={alt} width={size} height={size} />;
}
