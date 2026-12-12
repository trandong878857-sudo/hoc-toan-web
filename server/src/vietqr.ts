// VietQR — mã QR chuyển khoản ngân hàng theo chuẩn NAPAS (hồ sơ EMVCo
// Merchant-Presented QR). Chỉ dựng CHUỖI payload, không gọi API ngoài nào:
// học sinh quét mã bằng app ngân hàng, tiền về thẳng tài khoản của giáo
// viên. Vẽ mã QR từ chuỗi này ở phía client (qrcode-generator).
//
// Cấu trúc payload (TLV: mã 2 số + độ dài 2 số + giá trị):
//   00 02 01            — Payload Format Indicator
//   01 02 12            — Point of Initiation: 12 = động (kèm số tiền)
//   38 …                — Mẫu tài khoản NAPAS:
//     00 10 A000000727  — GUID NAPAS
//     01 …              — Thông tin người nhận:
//       00 06 <BIN>     — mã BIN 6 số của ngân hàng nhận
//       01 … <STK>      — số tài khoản nhận (1–19 ký tự)
//     02 08 QRIBFTTA    — dịch vụ: chuyển khoản nhanh tới tài khoản
//   53 03 704           — tiền tệ: VND
//   54 … <số tiền>      — số tiền VND (số nguyên, không thập phân)
//   58 02 VN            — quốc gia
//   62 …                — dữ liệu thêm:
//     08 … <nội dung>   — nội dung chuyển khoản (tối đa 25 ký tự)
//   63 04 <CRC>         — CRC-16/CCITT-FALSE trên toàn bộ chuỗi trước đó
//                         (kể cả chuỗi "6304"), hex hoa 4 ký tự.
//
// Nguồn kiểm chứng: tài liệu NAPAS/VietQR qua ezqr.vn, dev.to
// (Reading VietQR on the phone) và napas-qr-python — đối chiếu bằng
// chuỗi mẫu đã biết (xem vietqr.test.ts).

/** Ngân hàng có mã BIN đã kiểm chứng (danh sách NAPAS công khai). Ngân
 * hàng ngoài danh sách này: giáo viên nhập tay mã BIN 6 số ở form cài đặt. */
export const VIETQR_BANKS: ReadonlyArray<{ bin: string; name: string }> = [
  { bin: "970436", name: "Vietcombank" },
  { bin: "970418", name: "BIDV" },
  { bin: "970405", name: "Agribank" },
  { bin: "970415", name: "VietinBank" },
  { bin: "970407", name: "Techcombank" },
  { bin: "970422", name: "MB Bank" },
  { bin: "970432", name: "VPBank" },
  { bin: "970423", name: "TPBank" },
  { bin: "970403", name: "Sacombank" },
  { bin: "970416", name: "ACB" },
  { bin: "970437", name: "HDBank" },
];

export function vietqrBankName(bin: string): string | null {
  return VIETQR_BANKS.find((b) => b.bin === bin)?.name ?? null;
}

/** Nội dung chuyển khoản (trường 62-08) tối đa 25 ký tự theo EMVCo. */
export const VIETQR_PURPOSE_MAX_LENGTH = 25;

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, không đảo bit, không XOR
 * cuối — tính trên từng byte UTF-8 của chuỗi. */
export function crc16CcittFalse(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

export type VietQrInput = {
  /** Mã BIN 6 số của ngân hàng nhận (ví dụ 970436 = Vietcombank). */
  bin: string;
  /** Số tài khoản nhận (chữ số, 6–19 ký tự). */
  accountNumber: string;
  /** Số tiền VND (số nguyên dương). */
  amount: number;
  /** Nội dung chuyển khoản — mã đơn hàng, tối đa 25 ký tự. */
  purpose: string;
};

/** Dựng chuỗi payload VietQR. Ném lỗi khi BIN/STK/số tiền/nội dung sai
 * định dạng — không bao giờ bịa mã QR sai. */
export function buildVietQrPayload(input: VietQrInput): string {
  const bin = input.bin.trim();
  if (!/^\d{6}$/.test(bin)) throw new Error("Mã BIN ngân hàng phải gồm đúng 6 chữ số.");
  const account = input.accountNumber.replace(/\s+/g, "");
  if (!/^[0-9A-Za-z]{6,19}$/.test(account)) throw new Error("Số tài khoản nhận phải dài 6–19 ký tự.");
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("Số tiền phải là số nguyên dương (VND).");
  const purpose = input.purpose.trim();
  if (!purpose) throw new Error("Cần nội dung chuyển khoản (mã đơn hàng).");
  if (purpose.length > VIETQR_PURPOSE_MAX_LENGTH) throw new Error(`Nội dung chuyển khoản tối đa ${VIETQR_PURPOSE_MAX_LENGTH} ký tự.`);
  if (!/^[\x20-\x7E]+$/.test(purpose)) throw new Error("Nội dung chuyển khoản chỉ dùng ký tự ASCII (mã đơn hàng).");

  const beneficiary = tlv("00", bin) + tlv("01", account);
  const merchantAccount = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const withoutCrc =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("38", merchantAccount) +
    tlv("53", "704") +
    tlv("54", String(input.amount)) +
    tlv("58", "VN") +
    tlv("62", tlv("08", purpose)) +
    "6304";
  return withoutCrc + crc16CcittFalse(withoutCrc);
}

// ===== Mã đơn hàng (nội dung chuyển khoản) =====
// Dạng HT + 10 ký tự, chỉ dùng bảng chữ không gây nhầm (không có 0/O/1/I)
// để học sinh đọc/gõ lại không nhầm. Mã chỉ gồm chữ hoa + số nên ngân
// hàng nào chuẩn hóa nội dung (bỏ dấu, viết hoa) cũng giữ nguyên được.
// Mã đơn KHÁC dạng với mã kích hoạt (HT-XXXXXX-XXXXXX, 18 ký tự) để
// không nhầm hai loại mã với nhau.

export const ORDER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Mã đơn ngẫu nhiên, ví dụ HTK7M2QX9P4R. */
export function randomOrderCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return "HT" + Array.from(bytes, (b) => ORDER_CODE_ALPHABET[b % ORDER_CODE_ALPHABET.length] ?? "A").join("");
}

const ORDER_CODE_RE = /\bHT[A-HJ-NP-Z2-9]{10}\b/;

/** Mã đơn có đúng dạng HT + 10 ký tự không. */
export function isOrderCode(value: string): boolean {
  return ORDER_CODE_RE.test(value.trim().toUpperCase());
}

/** Tìm mã đơn trong nội dung chuyển khoản của ngân hàng (nội dung có thể
 * kèm tên người gửi hoặc chữ khác xung quanh mã). Trả null nếu không có. */
export function extractOrderCodeFromContent(content: string): string | null {
  const m = ORDER_CODE_RE.exec(content.toUpperCase());
  return m ? m[0] : null;
}

/** Chuẩn hóa số tài khoản để so sánh: bỏ khoảng trắng, viết hoa. */
export function normalizeBankAccount(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}
