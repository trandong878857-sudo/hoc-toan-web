// Vẽ mã QR từ chuỗi payload VietQR bằng thư viện qrcode-generator
// (đã cài sẵn, chạy hoàn toàn phía trình duyệt — không gọi dịch vụ tạo
// QR bên ngoài). Trả về <img> data-URL để hiển thị trong panel thanh
// toán; payload lỗi thì báo không vẽ được (học sinh chuyển khoản thủ
// công theo thông tin bên dưới).
import { useMemo } from "react";
import qrcode from "qrcode-generator";

export function QrCodeImage({ payload, alt, size = 240 }: { payload: string; alt: string; size?: number }) {
  const dataUrl = useMemo(() => {
    try {
      const qr = qrcode(0, "M");
      qr.addData(payload, "Byte");
      qr.make();
      return qr.createDataURL(6, 4);
    } catch {
      return null;
    }
  }, [payload]);
  if (!dataUrl) return <p className="error">Không tạo được mã QR — hãy chuyển khoản thủ công theo thông tin bên dưới.</p>;
  return <img className="qr-image" src={dataUrl} alt={alt} width={size} height={size} />;
}
