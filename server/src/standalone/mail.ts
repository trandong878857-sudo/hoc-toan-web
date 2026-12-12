// Gửi mail OTP bằng SMTP Gmail (Bước 4) — thay stub ở Bước 1.
//   - Người gửi: SMTP_USER (địa chỉ Gmail của giáo viên); mật khẩu là
//     Gmail app password 16 ký tự, đọc từ biến môi trường SMTP_PASS.
//     KHÔNG hardcode, KHÔNG ghi mật khẩu vào bất kỳ file nào.
//   - SMTP_TEST_MODE=1: dùng stream transport (không gửi thật), bắt nội dung
//     mail vào file .test-mail-last.eml để kiểm thử luồng OTP.
//   - Chưa cấu hình SMTP (thiếu SMTP_USER/SMTP_PASS): trả { ok: false } như
//     stub cũ — mã OTP vẫn lưu DB, giáo viên xem bằng action
//     getPendingLoginCode. KHÔNG ghi mã OTP ra log.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createTransport, type Transporter } from "nodemailer";

const STANDALONE_DIR = resolve(join(import.meta.dir, "..", "..", ".."));
const FROM_NAME = "Học Gì Học Đi";
const TEST_MAIL_FILE =
  process.env.SMTP_TEST_MAIL_FILE ?? join(STANDALONE_DIR, ".test-mail-last.eml");

let gmailTransport: Transporter | null = null;

/** Tạo transport Gmail thật (chưa kết nối — chỉ build đối tượng). */
export function buildGmailTransport(user: string, pass: string): Transporter {
  return createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
  });
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getGmailTransport(): Transporter | null {
  if (!isSmtpConfigured()) return null;
  if (!gmailTransport) {
    gmailTransport = buildGmailTransport(
      process.env.SMTP_USER as string,
      process.env.SMTP_PASS as string,
    );
  }
  return gmailTransport;
}

function testMode(): boolean {
  return process.env.SMTP_TEST_MODE === "1";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mailContent(opts: { name: string; code: string; audience?: "student" | "teacher"; purpose?: "login" | "reset" }) {
  if (opts.purpose === "reset") {
    if (opts.audience === "teacher") {
      const subject = "Mã đặt lại mật khẩu cổng giáo viên — Học Toán Online";
      const text =
        `Chào thầy/cô ${opts.name},\n\n` +
        `Mã đặt lại mật khẩu cổng giáo viên của thầy/cô là: ${opts.code}\n\n` +
        `Mã có hiệu lực 20 phút. Thầy/cô nhập mã này rồi đặt mật khẩu mới để đăng nhập lại.\n\n` +
        `Nếu thầy/cô không yêu cầu đặt lại mật khẩu, cứ bỏ qua email này.\n\n` +
        `Đội ngũ Học Gì Học Đi`;
      const html =
        `<p>Chào thầy/cô ${escapeHtml(opts.name)},</p>` +
        `<p>Mã đặt lại mật khẩu cổng giáo viên của thầy/cô là: <strong>${opts.code}</strong></p>` +
        `<p>Mã có hiệu lực 20 phút. Thầy/cô nhập mã này rồi đặt mật khẩu mới để đăng nhập lại.</p>` +
        `<p>Nếu thầy/cô không yêu cầu đặt lại mật khẩu, cứ bỏ qua email này.</p>` +
        `<p>Đội ngũ Học Gì Học Đi</p>`;
      return { subject, text, html };
    }
    const subject = "Mã đặt lại mật khẩu Học Toán Online của em";
    const text =
      `Chào em ${opts.name},\n\n` +
      `Mã đặt lại mật khẩu Học Toán Online của em là: ${opts.code}\n\n` +
      `Mã có hiệu lực 20 phút. Em nhập mã này rồi đặt mật khẩu mới để đăng nhập lại.\n\n` +
      `Nếu em không yêu cầu đặt lại mật khẩu, em cứ bỏ qua email này.\n\n` +
      `Đội ngũ Học Gì Học Đi`;
    const html =
      `<p>Chào em ${escapeHtml(opts.name)},</p>` +
      `<p>Mã đặt lại mật khẩu Học Toán Online của em là: <strong>${opts.code}</strong></p>` +
      `<p>Mã có hiệu lực 20 phút. Em nhập mã này rồi đặt mật khẩu mới để đăng nhập lại.</p>` +
      `<p>Nếu em không yêu cầu đặt lại mật khẩu, em cứ bỏ qua email này.</p>` +
      `<p>Đội ngũ Học Gì Học Đi</p>`;
    return { subject, text, html };
  }
  if (opts.audience === "teacher") {
    const subject = "Mã đăng nhập cổng giáo viên — Học Toán Online";
    const text =
      `Chào thầy/cô ${opts.name},\n\n` +
      `Mã đăng nhập cổng giáo viên của thầy/cô là: ${opts.code}\n\n` +
      `Mã có hiệu lực 20 phút. Thầy/cô nhập mã này vào cổng giáo viên để đăng nhập.\n\n` +
      `Nếu thầy/cô không yêu cầu mã này, cứ bỏ qua email này.\n\n` +
      `Đội ngũ Học Gì Học Đi`;
    const html =
      `<p>Chào thầy/cô ${escapeHtml(opts.name)},</p>` +
      `<p>Mã đăng nhập cổng giáo viên của thầy/cô là: <strong>${opts.code}</strong></p>` +
      `<p>Mã có hiệu lực 20 phút. Thầy/cô nhập mã này vào cổng giáo viên để đăng nhập.</p>` +
      `<p>Nếu thầy/cô không yêu cầu mã này, cứ bỏ qua email này.</p>` +
      `<p>Đội ngũ Học Gì Học Đi</p>`;
    return { subject, text, html };
  }
  const subject = "Mã đăng nhập Học Toán Online của em";
  const text =
    `Chào em ${opts.name},\n\n` +
    `Mã đăng nhập Học Toán Online của em là: ${opts.code}\n\n` +
    `Mã có hiệu lực 20 phút. Em nhập mã này vào cổng học sinh để đăng nhập.\n\n` +
    `Nếu em không yêu cầu mã này, em cứ bỏ qua email này.\n\n` +
    `Đội ngũ Học Gì Học Đi`;
  const html =
    `<p>Chào em ${escapeHtml(opts.name)},</p>` +
    `<p>Mã đăng nhập Học Toán Online của em là: <strong>${opts.code}</strong></p>` +
    `<p>Mã có hiệu lực 20 phút. Em nhập mã này vào cổng học sinh để đăng nhập.</p>` +
    `<p>Nếu em không yêu cầu mã này, em cứ bỏ qua email này.</p>` +
    `<p>Đội ngũ Học Gì Học Đi</p>`;
  return { subject, text, html };
}

export async function sendLoginCodeEmail(opts: {
  email: string;
  name: string;
  code: string;
  codeId: number;
  audience?: "student" | "teacher";
  purpose?: "login" | "reset";
}): Promise<{ ok: boolean; error?: string }> {
  const { subject, text, html } = mailContent({
    name: opts.name,
    code: opts.code,
    audience: opts.audience,
    purpose: opts.purpose,
  });
  return deliverMail({ to: opts.email, subject, text, html, logLabel: `${opts.purpose === "reset" ? "Ma dat lai mat khau" : "OTP"} cho ${opts.email} (codeId=${opts.codeId})` });
}

/** Gửi mail qua SMTP Gmail (hoặc bắt ra file ở chế độ kiểm thử). */
async function deliverMail(opts: { to: string; subject: string; text: string; html: string; logLabel: string }): Promise<{ ok: boolean; error?: string }> {
  if (testMode()) {
    // Chế độ kiểm thử: không gửi thật, chỉ bắt nội dung mail ra file.
    const transport = createTransport({
      streamTransport: true,
      newline: "unix",
      buffer: true,
    });
    const info = await transport.sendMail({
      from: `"${FROM_NAME}" <test@localhost>`,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    const raw = (info as { message?: unknown }).message;
    const rawText =
      typeof raw === "string"
        ? raw
        : raw instanceof Buffer
          ? raw.toString("utf-8")
          : "";
    writeFileSync(TEST_MAIL_FILE, rawText, "utf-8");
    console.log(`[mail-test] Da bat mail ${opts.logLabel} -> ${TEST_MAIL_FILE}`);
    return { ok: true };
  }

  const transport = getGmailTransport();
  if (!transport) {
    console.warn(
      `[mail] SMTP chua cau hinh — KHONG gui mail ${opts.logLabel}.`,
    );
    return { ok: false, error: "SMTP chua cau hinh" };
  }
  try {
    await transport.sendMail({
      from: `"${FROM_NAME}" <${process.env.SMTP_USER}>`,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return { ok: true };
  } catch (err) {
    console.error(
      `[mail] Gui mail ${opts.logLabel} that bai:`,
      err instanceof Error ? err.message : String(err),
    );
    return { ok: false, error: "Gui mail that bai" };
  }
}

/** Thư mời học sinh vào lớp: giáo viên thêm tay bằng email. */
export async function sendClassInviteEmail(opts: {
  email: string;
  studentName: string;
  teacherName: string;
  classTitle: string;
  classCode: string;
}): Promise<{ ok: boolean; error?: string }> {  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
  const joinUrl = `${siteUrl}/?join=${opts.classCode}`;
  const subject = `Mời vào lớp ${opts.classTitle} — Học Toán Online`;
  const text =
    `Chào em ${opts.studentName},\n\n` +
    `Thầy/cô ${opts.teacherName} đã thêm em vào lớp ${opts.classTitle} trên Học Toán Online.\n\n` +
    `Mã lớp của em là: ${opts.classCode}\n` +
    `Mở link sau rồi đăng nhập bằng email để vào lớp: ${joinUrl}\n\n` +
    `Đội ngũ Học Gì Học Đi`;
  const html =
    `<p>Chào em ${escapeHtml(opts.studentName)},</p>` +
    `<p>Thầy/cô ${escapeHtml(opts.teacherName)} đã thêm em vào lớp ${escapeHtml(opts.classTitle)} trên Học Toán Online.</p>` +
    `<p>Mã lớp của em là: <strong>${escapeHtml(opts.classCode)}</strong></p>` +
    `<p>Mở link sau rồi đăng nhập bằng email để vào lớp: <a href="${escapeHtml(joinUrl)}">${escapeHtml(joinUrl)}</a></p>` +
    `<p>Đội ngũ Học Gì Học Đi</p>`;
  return deliverMail({ to: opts.email, subject, text, html, logLabel: `moi vao lop cho ${opts.email} (ma ${opts.classCode})` });
}

/** Thư gửi mã kích hoạt khóa học sau khi thanh toán được xác nhận (tay
 * hoặc tự động qua SePay). Học sinh nhập mã này vào khóa để mở khóa. */
export async function sendActivationCodeEmail(opts: {
  email: string;
  studentName: string;
  courseTitle: string;
  activationCode: string;
}): Promise<{ ok: boolean; error?: string }> {
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
  const subject = `Mã kích hoạt khóa ${opts.courseTitle} — Học Toán Online`;
  const text =
    `Chào em ${opts.studentName},\n\n` +
    `Thanh toán khóa "${opts.courseTitle}" của em đã được xác nhận.\n\n` +
    `Mã kích hoạt của em là: ${opts.activationCode}\n\n` +
    `Em đăng nhập ở cổng học sinh rồi nhập mã này vào khóa học để mở khóa: ${siteUrl}\n\n` +
    `Đội ngũ Học Gì Học Đi`;
  const html =
    `<p>Chào em ${escapeHtml(opts.studentName)},</p>` +
    `<p>Thanh toán khóa "<strong>${escapeHtml(opts.courseTitle)}</strong>" của em đã được xác nhận.</p>` +
    `<p>Mã kích hoạt của em là: <strong>${escapeHtml(opts.activationCode)}</strong></p>` +
    `<p>Em đăng nhập ở cổng học sinh rồi nhập mã này vào khóa học để mở khóa: <a href="${escapeHtml(siteUrl)}">${escapeHtml(siteUrl)}</a></p>` +
    `<p>Đội ngũ Học Gì Học Đi</p>`;
  return deliverMail({ to: opts.email, subject, text, html, logLabel: `ma kich hoat khoa ${opts.courseTitle} cho ${opts.email}` });
}
