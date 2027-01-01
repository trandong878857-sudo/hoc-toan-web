export const VIETQR_BANKS: ReadonlyArray<{ bin: string; name: string }> = [{ bin: "970436", name: "Vietcombank" }, { bin: "970418", name: "BIDV" },
  { bin: "970405", name: "Agribank" }, { bin: "970415", name: "VietinBank" }, { bin: "970407", name: "Techcombank" }, { bin: "970422", name: "MB Bank" },
  { bin: "970432", name: "VPBank" }, { bin: "970423", name: "TPBank" }, { bin: "970403", name: "Sacombank" }, { bin: "970416", name: "ACB" },
  { bin: "970437", name: "HDBank" },]; export function vietqrBankName(bin: string): string | null {
  return VIETQR_BANKS.find((b) => b.bin === bin)?.name ?? null; }
export const VIETQR_PURPOSE_MAX_LENGTH = 25; export function crc16CcittFalse(text: string): string { const bytes = new TextEncoder().encode(text);
  let crc = 0xffff; for (const byte of bytes) { crc ^= byte << 8; for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; } }
  return crc.toString(16).toUpperCase().padStart(4, "0"); }
function tlv(id: string, value: string): string { return `${id}${String(value.length).padStart(2, "0")}${value}`; }
export type VietQrInput = { bin: string; accountNumber: string; amount: number; purpose: string; };
export function buildVietQrPayload(input: VietQrInput): string { const bin = input.bin.trim();
  if (!/^\d{6}$/.test(bin)) throw new Error("Mã BIN ngân hàng phải gồm đúng 6 chữ số."); const account = input.accountNumber.replace(/\s+/g, "");
  if (!/^[0-9A-Za-z]{6,19}$/.test(account)) throw new Error("Số tài khoản nhận phải dài 6–19 ký tự.");
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("Số tiền phải là số nguyên dương (VND)."); const purpose = input.purpose.trim();
  if (!purpose) throw new Error("Cần nội dung chuyển khoản (mã đơn hàng).");
  if (purpose.length > VIETQR_PURPOSE_MAX_LENGTH) throw new Error(`Nội dung chuyển khoản tối đa ${VIETQR_PURPOSE_MAX_LENGTH} ký tự.`);
  if (!/^[\x20-\x7E]+$/.test(purpose)) throw new Error("Nội dung chuyển khoản chỉ dùng ký tự ASCII (mã đơn hàng).");
  const beneficiary = tlv("00", bin) + tlv("01", account); const merchantAccount = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const withoutCrc = tlv("00", "01") + tlv("01", "12") + tlv("38", merchantAccount) + tlv("53", "704") + tlv("54", String(input.amount)) + tlv("58", "VN") +
    tlv("62", tlv("08", purpose)) + "6304"; return withoutCrc + crc16CcittFalse(withoutCrc); }
export const ORDER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; export function randomOrderCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return "HT" + Array.from(bytes, (b) => ORDER_CODE_ALPHABET[b % ORDER_CODE_ALPHABET.length] ?? "A").join(""); }
const ORDER_CODE_RE = /\bHT[A-HJ-NP-Z2-9]{10}\b/; export function isOrderCode(value: string): boolean { return ORDER_CODE_RE.test(value.trim().toUpperCase()); }
export function extractOrderCodeFromContent(content: string): string | null { const m = ORDER_CODE_RE.exec(content.toUpperCase()); return m ? m[0] : null; }
export function normalizeBankAccount(value: string): string { return value.replace(/\s+/g, "").toUpperCase(); }
