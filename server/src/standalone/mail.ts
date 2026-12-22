// Chuỗi gửi Mail tên miền riêng 3 tầng tự động chuyển đổi dự phòng (Failover):
//   - Tầng 1: Resend HTTP API (khi có RESEND_API_KEY, timeout 8s)
//   - Tầng 2: Brevo HTTP API (khi thiếu Resend hoặc Tầng 1 lỗi 429/mạng, và có BREVO_API_KEY, timeout 8s)
//   - Tầng 3: Custom SMTP / Gmail SMTP qua nodemailer (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS)
//   - SMTP_TEST_MODE=1: dùng stream transport bắt nội dung mail vào file .test-mail-last.eml.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createTransport, type Transporter } from "nodemailer";

const STANDALONE_DIR = resolve(join(import.meta.dir, "..", "..", ".."));
const FROM_NAME = "Học Gì Học Đi";
const DEFAULT_DOMAIN_FROM = "Học Gì Học Đi <noreply@mail.hocgihocdi.online>";
const DEFAULT_REPLY_TO = "hotro@hocgihocdi.online";
const HTTP_MAIL_TIMEOUT_MS = 8_000;
const TEST_MAIL_FILE =
  process.env.SMTP_TEST_MAIL_FILE ?? join(STANDALONE_DIR, ".test-mail-last.eml");

let cachedSmtpTransport: Transporter | null = null;
let cachedSmtpKey = "";

export interface MailDeliverOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
  logLabel: string;
  /** Cho phép inject fetch trong unit test kiểm tra failover. */
  fetchFn?: typeof fetch;
  /** Cho phép inject SMTP sender trong unit test kiểm tra failover Tầng 3. */
  smtpSendFn?: (msg: { from: string; replyTo?: string; to: string; subject: string; text: string; html: string }) => Promise<void>;
}

export interface MailDeliverResult {
  ok: boolean;
  provider?: "test" | "resend" | "brevo" | "smtp";
  error?: string;
}

/** Tạo transport SMTP (mặc định Gmail 465 SSL, hỗ trợ SMTP_HOST & SMTP_PORT tùy biến). */
export function buildGmailTransport(user: string, pass: string, host?: string, port?: number): Transporter {
  const smtpHost = (host ?? process.env.SMTP_HOST ?? "smtp.gmail.com").trim() || "smtp.gmail.com";
  const smtpPort = Number(port ?? process.env.SMTP_PORT ?? 465) || 465;
  return createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user, pass },
  });
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function isAnyMailProviderConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() ||
      process.env.BREVO_API_KEY?.trim() ||
      isSmtpConfigured(),
  );
}

function getSmtpTransport(): Transporter | null {
  if (!isSmtpConfigured()) return null;
  const host = (process.env.SMTP_HOST ?? "smtp.gmail.com").trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT ?? 465) || 465;
  const user = process.env.SMTP_USER as string;
  const pass = process.env.SMTP_PASS as string;
  const key = `${host}:${port}:${user}:${pass.length}`;
  if (!cachedSmtpTransport || cachedSmtpKey !== key) {
    cachedSmtpTransport = buildGmailTransport(user, pass, host, port);
    cachedSmtpKey = key;
  }
  return cachedSmtpTransport;
}

function testMode(): boolean {
  return process.env.SMTP_TEST_MODE === "1";
}

function parseFromHeader(raw: string): { name: string; email: string } {
  const match = /^\s*(?:"?([^"<]+)"?\s*)?<([^>]+)>\s*$/.exec(raw);
  if (match) {
    return {
      name: (match[1] ?? "").trim() || FROM_NAME,
      email: (match[2] ?? "").trim(),
    };
  }
  return { name: FROM_NAME, email: raw.trim() };
}

function resolveFromAddress(): string {
  const envFrom = (process.env.MAIL_FROM ?? "").trim();
  if (envFrom) return envFrom;
  return DEFAULT_DOMAIN_FROM;
}

function resolveReplyTo(): string {
  return (process.env.MAIL_REPLY_TO ?? "").trim() || DEFAULT_REPLY_TO;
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

/** Gửi mail theo chuỗi Failover 3 tầng: Resend -> Brevo -> SMTP (hoặc bắt file ở SMTP_TEST_MODE=1). */
export async function deliverMail(opts: MailDeliverOptions): Promise<MailDeliverResult> {
  if (testMode()) {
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
    return { ok: true, provider: "test" };
  }

  const fetchImpl = opts.fetchFn ?? fetch;
  const fromHeader = resolveFromAddress();
  const replyTo = resolveReplyTo();
  const errors: string[] = [];

  // Tầng 1: Resend HTTP API
  const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (resendKey) {
    try {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${resendKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: fromHeader,
          reply_to: replyTo,
          to: [opts.to],
          subject: opts.subject,
          text: opts.text,
          html: opts.html,
        }),
        signal: AbortSignal.timeout(HTTP_MAIL_TIMEOUT_MS),
      });
      if (res.ok) {
        return { ok: true, provider: "resend" };
      }
      errors.push(`resend:${res.status}`);
      console.warn(`[mail] Resend tra HTTP ${res.status} cho ${opts.logLabel} — chuyen sang tang du phong.`);
    } catch (err) {
      errors.push(`resend:${err instanceof Error ? err.message : String(err)}`);
      console.warn(`[mail] Resend loi mang cho ${opts.logLabel} — chuyen sang tang du phong.`);
    }
  }

  // Tầng 2: Brevo HTTP API
  const brevoKey = (process.env.BREVO_API_KEY ?? "").trim();
  if (brevoKey) {
    try {
      const sender = parseFromHeader(fromHeader);
      const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: sender.name, email: sender.email },
          replyTo: { email: replyTo },
          to: [{ email: opts.to }],
          subject: opts.subject,
          textContent: opts.text,
          htmlContent: opts.html,
        }),
        signal: AbortSignal.timeout(HTTP_MAIL_TIMEOUT_MS),
      });
      if (res.ok) {
        return { ok: true, provider: "brevo" };
      }
      errors.push(`brevo:${res.status}`);
      console.warn(`[mail] Brevo tra HTTP ${res.status} cho ${opts.logLabel} — chuyen sang SMTP du phong.`);
    } catch (err) {
      errors.push(`brevo:${err instanceof Error ? err.message : String(err)}`);
      console.warn(`[mail] Brevo loi mang cho ${opts.logLabel} — chuyen sang SMTP du phong.`);
    }
  }

  // Tầng 3: Custom SMTP / Gmail SMTP dự phòng cuối
  const smtpFrom = (process.env.MAIL_FROM ?? "").trim() || `"${FROM_NAME}" <${process.env.SMTP_USER ?? "noreply@hocgihocdi.online"}>`;
  if (opts.smtpSendFn) {
    try {
      await opts.smtpSendFn({
        from: smtpFrom,
        replyTo,
        to: opts.to,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
      });
      return { ok: true, provider: "smtp" };
    } catch (err) {
      errors.push(`smtp:${err instanceof Error ? err.message : String(err)}`);
      return { ok: false, error: errors.join("; ") };
    }
  }

  const transport = getSmtpTransport();
  if (!transport) {
    if (!errors.length) {
      console.warn(`[mail] Chua cau hinh Resend/Brevo/SMTP — KHONG gui mail ${opts.logLabel}.`);
    }
    return { ok: false, error: errors.length ? errors.join("; ") : "Chua cau hinh mail provider" };
  }
  try {
    await transport.sendMail({
      from: smtpFrom,
      replyTo,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return { ok: true, provider: "smtp" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[mail] Gui mail SMTP ${opts.logLabel} that bai:`, msg);
    errors.push(`smtp:${msg}`);
    return { ok: false, error: errors.join("; ") };
  }
}

export async function sendLoginCodeEmail(opts: {
  email: string;
  name: string;
  code: string;
  codeId: number;
  audience?: "student" | "teacher";
  purpose?: "login" | "reset";
}): Promise<MailDeliverResult> {
  const { subject, text, html } = mailContent({
    name: opts.name,
    code: opts.code,
    audience: opts.audience,
    purpose: opts.purpose,
  });
  return deliverMail({
    to: opts.email,
    subject,
    text,
    html,
    logLabel: `${opts.purpose === "reset" ? "Ma dat lai mat khau" : "OTP"} cho ${opts.email} (codeId=${opts.codeId})`,
  });
}

/** Thư mời học sinh vào lớp: giáo viên thêm tay bằng email. */
export async function sendClassInviteEmail(opts: {
  email: string;
  studentName: string;
  teacherName: string;
  classTitle: string;
  classCode: string;
}): Promise<MailDeliverResult> {
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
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
  return deliverMail({
    to: opts.email,
    subject,
    text,
    html,
    logLabel: `moi vao lop cho ${opts.email} (ma ${opts.classCode})`,
  });
}

/** Thư gửi mã kích hoạt khóa học sau khi thanh toán được xác nhận. */
export async function sendActivationCodeEmail(opts: {
  email: string;
  studentName: string;
  courseTitle: string;
  activationCode: string;
}): Promise<MailDeliverResult> {
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
  const subject = `Mã kích hoạt khóa ${opts.courseTitle} — Học Toán Online`;
  const text =
    `Chào em ${opts.studentName},\n\n` +
    `Thanh toán khóa "${opts.courseTitle}" của em đã được xác nhận.\n\n` +
    `Mã kích hoạt đối chiếu của em là: ${opts.activationCode}\n\n` +
    `Khóa học đã được mở trực tiếp trên tài khoản email này (hoặc em có thể nhập mã trên vào khóa học tại ${siteUrl}).\n\n` +
    `Đội ngũ Học Gì Học Đi`;
  const html =
    `<p>Chào em ${escapeHtml(opts.studentName)},</p>` +
    `<p>Thanh toán khóa "<strong>${escapeHtml(opts.courseTitle)}</strong>" của em đã được xác nhận.</p>` +
    `<p>Mã kích hoạt đối chiếu của em là: <strong>${escapeHtml(opts.activationCode)}</strong></p>` +
    `<p>Khóa học đã được mở trực tiếp trên tài khoản của em. Bấm để vào học ngay: <a href="${escapeHtml(siteUrl)}">${escapeHtml(siteUrl)}</a></p>` +
    `<p>Đội ngũ Học Gì Học Đi</p>`;
  return deliverMail({
    to: opts.email,
    subject,
    text,
    html,
    logLabel: `ma kich hoat khoa ${opts.courseTitle} cho ${opts.email}`,
  });
}

/** Biên lai điện tử tự động khi đơn Học Tốt Plus / Bộ đề / Lượt trộn đề chuyển sang 'paid'. */
export async function sendOrderReceiptEmail(opts: {
  email: string;
  recipientName: string;
  orderCode: string;
  itemLabel: string;
  amountVnd: number;
  originalAmountVnd?: number;
  discountAmountVnd?: number;
  promoCode?: string;
  validityText: string;
  portalUrl?: string;
}): Promise<MailDeliverResult> {
  if (!opts.email || !opts.email.includes("@")) {
    return { ok: false, error: "Khong co email nguoi nhan" };
  }
  const siteUrl = (opts.portalUrl || process.env.PUBLIC_SITE_URL || "https://hocgihocdi.online").replace(/\/+$/, "");
  const fmtVnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
  const subject = `Biên lai xác nhận đơn ${opts.orderCode} — Học Gì Học Đi`;
  const promoLineText =
    opts.promoCode && opts.discountAmountVnd && opts.discountAmountVnd > 0
      ? `Mã ưu đãi áp dụng: ${opts.promoCode} (giảm ${fmtVnd(opts.discountAmountVnd)} từ ${fmtVnd(opts.originalAmountVnd ?? opts.amountVnd + opts.discountAmountVnd)})\n`
      : "";
  const promoLineHtml =
    opts.promoCode && opts.discountAmountVnd && opts.discountAmountVnd > 0
      ? `<tr><td style="padding:6px 0;color:#555;">Mã ưu đãi</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(opts.promoCode)} (-${fmtVnd(opts.discountAmountVnd)})</td></tr>`
      : "";

  const text =
    `Chào ${opts.recipientName || "bạn"},\n\n` +
    `Thanh toán của bạn trên Học Gì Học Đi đã được xác nhận tự động!\n\n` +
    `Mã đơn hàng: ${opts.orderCode}\n` +
    `Gói dịch vụ: ${opts.itemLabel}\n` +
    promoLineText +
    `Số tiền thanh toán: ${fmtVnd(opts.amountVnd)}\n` +
    `Thời hạn / Quyền lợi: ${opts.validityText}\n\n` +
    `Mở thẳng trang học ngay tại: ${siteUrl}\n\n` +
    `Đội ngũ Học Gì Học Đi`;

  const html =
    `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;color:#141917;">` +
    `<h2 style="color:#166534;">Biên lai xác nhận thanh toán</h2>` +
    `<p>Chào <strong>${escapeHtml(opts.recipientName || "bạn")}</strong>,</p>` +
    `<p>Đơn hàng của bạn trên <strong>Học Gì Học Đi</strong> đã được đối soát và kích hoạt thành công.</p>` +
    `<table style="width:100%;border-collapse:collapse;margin:14px 0;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;">` +
    `<tr><td style="padding:6px 0;color:#555;">Mã đơn hàng</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(opts.orderCode)}</td></tr>` +
    `<tr><td style="padding:6px 0;color:#555;">Gói dịch vụ</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(opts.itemLabel)}</td></tr>` +
    promoLineHtml +
    `<tr><td style="padding:6px 0;color:#555;">Số tiền thanh toán</td><td style="padding:6px 0;font-weight:800;color:#166534;">${fmtVnd(opts.amountVnd)}</td></tr>` +
    `<tr><td style="padding:6px 0;color:#555;">Thời hạn / Quyền lợi</td><td style="padding:6px 0;">${escapeHtml(opts.validityText)}</td></tr>` +
    `</table>` +
    `<p><a href="${escapeHtml(siteUrl)}" style="display:inline-block;background:#166534;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;">Mở thẳng trang học ngay →</a></p>` +
    `<p style="font-size:12px;color:#666;">Cần hỗ trợ vui lòng phản hồi email này hoặc liên hệ ${escapeHtml(resolveReplyTo())}.</p>` +
    `</div>`;

  return deliverMail({
    to: opts.email,
    subject,
    text,
    html,
    logLabel: `bien lai don ${opts.orderCode} cho ${opts.email}`,
  });
}
