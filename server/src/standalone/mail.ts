import { signMagicClassroomEntryV51 } from "../v51ExperienceRemediation";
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
  const sqlHook = (globalThis as unknown as { __htIsMailConfiguredV36?: () => boolean }).__htIsMailConfiguredV36;
  if (typeof sqlHook === "function" && sqlHook()) return true;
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
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  const host = (process.env.SMTP_HOST ?? "smtp.gmail.com").trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT ?? 465) || 465;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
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
    // Fallback sang bộ gửi mail cấu hình qua SQLite Admin UI (V3.6) khi không đặt env RESEND/BREVO/SMTP
    const sqlDeliver = (
      globalThis as unknown as {
        __htDeliverMailV36?: (m: {
          to: string;
          subject: string;
          text: string;
          html: string;
          logLabel: string;
        }) => Promise<{ ok: boolean; error?: string; provider?: string }>;
      }
    ).__htDeliverMailV36;
    if (!opts.fetchFn && !opts.smtpSendFn && typeof sqlDeliver === "function") {
      try {
        const resV36 = await sqlDeliver({
          to: opts.to,
          subject: opts.subject,
          text: opts.text,
          html: opts.html,
          logLabel: opts.logLabel,
        });
        if (resV36.ok) {
          const prov =
            resV36.provider === "resend" || resV36.provider === "brevo" || resV36.provider === "smtp"
              ? resV36.provider
              : "smtp";
          return { ok: true, provider: prov };
        }
        if (resV36.error) errors.push(`v36:${resV36.error}`);
      } catch (err) {
        errors.push(`v36:${err instanceof Error ? err.message : String(err)}`);
      }
    }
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

/** Biên lai điện tử cho đơn Showroom (Gói đề 10+10, Khóa SGK/SBT, Chuyển gói, Combo, Gói mồi 39k). */
export async function sendShowroomReceiptEmail(opts: {
  email: string;
  studentName: string;
  itemTitle: string;
  orderCode: string;
  amountVnd: number;
  tierLabel?: string;
  partnerEmail?: string;
  tripwireCreditEarnedVnd?: number;
  courseId?: number;
  classCode?: string;
  activationCode?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
  const signedEntry = signMagicClassroomEntryV51({
    orderCode: opts.orderCode,
    email: opts.email,
    courseId: Number(opts.courseId ?? 0),
  });
  const magicRoomUrl = `${siteUrl}${signedEntry.relativePath}`;
  const displayJoinCode = (opts.activationCode?.trim() || opts.orderCode.trim()).toUpperCase();
  const cleanClassCode = (opts.classCode ?? "").trim().toUpperCase();
  const moneyStr = `${opts.amountVnd.toLocaleString("vi-VN")} đ`;
  const subject = `Biên lai mở khóa: ${opts.itemTitle} (#${opts.orderCode}) — Học Gì Học Đi`;
  const extraNote = opts.tripwireCreditEarnedVnd
    ? `\nĐặc biệt: Em đã được cộng ${opts.tripwireCreditEarnedVnd.toLocaleString("vi-VN")} đ vào Ví nâng cấp (hiệu lực 7 ngày) để trừ thẳng khi mua Gói 10+10 Đề hoặc Khóa SGK/Combo!\n`
    : opts.partnerEmail
      ? `\nĐơn Đôi bạn cùng bàn: Hệ thống cũng đã mở tài khoản riêng và gửi thư mời học tới bạn cùng lớp (${opts.partnerEmail}).\n`
      : "";
  const text =
    `Chào em ${opts.studentName},\n\n` +
    `Học Gì Học Đi xác nhận đã nhận thanh toán ${moneyStr} cho mã đơn ${opts.orderCode}.\n` +
    `Sản phẩm đã kích hoạt tự động: ${opts.itemTitle}${opts.tierLabel ? ` (${opts.tierLabel})` : ""}.\n` +
    extraNote +
    `\nVào thẳng phòng học 1 chạm (đã tự mở khóa cho email ${opts.email}): ${magicRoomUrl}\n` +
    `Mã vào lớp / Mã mở khóa gói học (nhập tại mục Trên lớp -> + Mã lớp): ${displayJoinCode}${cleanClassCode ? ` (Mã lớp 6 ký tự: ${cleanClassCode})` : ""}\n\n` +
    `Chúc em ôn luyện chắc tay và bứt phá điểm số!\nĐội ngũ Học Gì Học Đi`;
  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;line-height:1.55;color:#111827;">` +
    `<h2 style="color:#1e3a8a;margin-bottom:8px;">Đã mở khóa tự động thành công!</h2>` +
    `<p>Chào em <strong>${escapeHtml(opts.studentName)}</strong>,</p>` +
    `<p>Hệ thống <strong>Học Gì Học Đi</strong> đã nhận thanh toán và kích hoạt ngay gói học vào tài khoản <strong>${escapeHtml(opts.email)}</strong>:</p>` +
    `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin:14px 0;">` +
    `<div><strong>Gói đã mở:</strong> ${escapeHtml(opts.itemTitle)}${opts.tierLabel ? ` · <em>${escapeHtml(opts.tierLabel)}</em>` : ""}</div>` +
    `<div><strong>Mã đơn:</strong> <code>${escapeHtml(opts.orderCode)}</code></div>` +
    (cleanClassCode ? `<div><strong>Mã lớp 6 ký tự:</strong> <code style="font-weight:800;color:#1d4ed8;font-size:14px;">${escapeHtml(cleanClassCode)}</code></div>` : "") +
    `<div><strong>Mã vào lớp / Mã mở khóa gói học:</strong> <code style="font-weight:800;background:#dbeafe;color:#1e40af;padding:2px 7px;border-radius:6px;">${escapeHtml(displayJoinCode)}</code> <span style="font-size:12.5px;color:#475569;">(nhập tại mục <b>Trên lớp → + Mã lớp</b> nếu cần mở trên máy khác)</span></div>` +
    `<div><strong>Số tiền thanh toán:</strong> <strong>${escapeHtml(moneyStr)}</strong></div>` +
    (opts.partnerEmail ? `<div><strong>Bạn cùng học đã được mở khóa riêng:</strong> ${escapeHtml(opts.partnerEmail)}</div>` : "") +
    (opts.tripwireCreditEarnedVnd ? `<div style="margin-top:8px;color:#047857;"><strong>Ưu đãi 7 ngày:</strong> Ví nâng cấp của em đã có sẵn <strong>${opts.tripwireCreditEarnedVnd.toLocaleString("vi-VN")} đ</strong> để trừ thẳng khi mở Gói 10+10 Đề hoặc Khóa học!</div>` : "") +
    `</div>` +
    `<p><a href="${escapeHtml(magicRoomUrl)}" style="display:inline-block;padding:11px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Vào Sảnh Trên Lớp &amp; bắt đầu học ngay</a></p>` +
    `<div style="background:#eff6ff;border:1px dashed #93c5fd;border-radius:10px;padding:11px 14px;margin:12px 0;font-size:13px;color:#1e3a8a;">` +
    `<strong>Hướng dẫn vào lớp &amp; tài khoản:</strong><br/>` +
    `• Bấm nút xanh phía trên để tự động vào thẳng mục <strong>Trên lớp</strong> (nếu Gmail <strong>${escapeHtml(opts.email)}</strong> chưa từng đăng ký trước đây, hệ thống đã tạo sẵn tài khoản và có ô để em đặt mật khẩu riêng ngay trên màn hình).<br/>` +
    `• Nếu mở trên điện thoại hoặc máy tính khác: đăng nhập bằng Gmail này hoặc vào <strong>Trên lớp → + Mã lớp</strong> rồi nhập mã <strong>${escapeHtml(displayJoinCode)}</strong>.` +
    `</div>` +
    `<p style="font-size:13px;color:#64748b;">Mọi thắc mắc cần hỗ trợ, em chỉ cần trả lời trực tiếp email này (hotro@hocgihocdi.online).</p>` +
    `</div>`;
  return deliverMail({ to: opts.email, subject, text, html, logLabel: `bien lai showroom ${opts.orderCode} cho ${opts.email}` });
}

/** Thư mời bạn cùng bàn trong gói Mua chung 2 tài khoản độc lập. */
export async function sendDuoPartnerInviteEmail(opts: {
  partnerEmail: string;
  partnerName: string;
  buyerName: string;
  itemTitle: string;
  orderCode: string;
}): Promise<{ ok: boolean; error?: string }> {
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
  const loginUrl = `${siteUrl}/?auth=login`;
  const subject = `${opts.buyerName} vừa mở khóa "${opts.itemTitle}" cùng em — Học Gì Học Đi`;
  const text =
    `Chào em ${opts.partnerName},\n\n` +
    `Bạn ${opts.buyerName} vừa đăng ký gói Đôi bạn cùng bàn "${opts.itemTitle}" (mã đơn ${opts.orderCode}) và gắn email ${opts.partnerEmail} của em làm tài khoản học độc lập thứ 2.\n\n` +
    `Tài khoản của em có bảng điểm và cây tiến độ hoàn toàn riêng biệt. Em bấm vào ${loginUrl} và chọn "Đăng nhập bằng mã email" với địa chỉ ${opts.partnerEmail} để vào học ngay nhé!\n\n` +
    `Đội ngũ Học Gì Học Đi`;
  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;line-height:1.55;color:#111827;">` +
    `<h2 style="color:#1e3a8a;margin-bottom:8px;">Vé học Đôi bạn cùng bàn của em đã sẵn sàng!</h2>` +
    `<p>Chào em <strong>${escapeHtml(opts.partnerName)}</strong>,</p>` +
    `<p>Bạn <strong>${escapeHtml(opts.buyerName)}</strong> vừa hoàn tất gói Đôi bạn cùng bàn và mở tặng em quyền truy cập độc lập vào gói <strong>${escapeHtml(opts.itemTitle)}</strong> trên Học Gì Học Đi.</p>` +
    `<p>Em có cây điểm số, lịch sử làm đề và tiến độ học riêng biệt 100% trên email <strong>${escapeHtml(opts.partnerEmail)}</strong>.</p>` +
    `<p><a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:11px 20px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Nhận tài khoản &amp; vào làm đề ngay</a></p>` +
    `<p style="font-size:13px;color:#64748b;">Mẹo: Khi vào trang đăng nhập, em chọn "Đăng nhập bằng mã email" và nhập đúng ${escapeHtml(opts.partnerEmail)} để nhận mã 6 số lần đầu.</p>` +
    `</div>`;
  return deliverMail({ to: opts.partnerEmail, subject, text, html, logLabel: `moi doi ban cung ban ${opts.orderCode} cho ${opts.partnerEmail}` });
}


/** Thư xác nhận ngay khi học sinh 2K9 bật chuông nhắc lịch mở cổng đăng ký thi 2027. */
export async function sendExamAlertWelcomeEmail(opts: {
  email: string;
  studentName: string;
  tracks: Array<{ key: string; title: string; scheduleSummary: string; portalUrl: string }>;
  unsubscribeUrl: string;
  siteOrigin?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const siteUrl = (opts.siteOrigin || process.env.PUBLIC_SITE_URL || "https://hocgihocdi.online").replace(/\/+$/, "");
  const greetName = opts.studentName.trim() || "em học sinh 2K9";
  const subject = `[Đã bật chuông nhắc] Lịch mở cổng đăng ký ${opts.tracks.length} kỳ thi 2027 của ${greetName} — Học Gì Học Đi`;
  const linesText = opts.tracks
    .map((t) => `- ${t.title}: ${t.scheduleSummary} | Cổng chính thống: ${t.portalUrl}`)
    .join("\n");
  const text =
    `Chào ${greetName},\n\n` +
    `Hệ thống Học Gì Học Đi (${siteUrl}) đã bật chuông nhắc tự động cho các kỳ thi em chọn:\n` +
    `${linesText}\n\n` +
    `Em sẽ nhận email nhắc trước 3 ngày mở cổng, sáng ngày mở cổng và 48 giờ trước khi khóa cổng nộp lệ phí.\n` +
    `Quà tặng khởi động: Em có thể vào ${siteUrl} làm thử miễn phí 5 câu chốt điểm hoặc trải nghiệm Gói Khởi Động 2+2 Đề (39.000đ — hoàn cọc 100% vào Ví nâng cấp trong 7 ngày).\n\n` +
    `Hủy nhận email nhắc lịch 1 chạm bất cứ lúc nào tại: ${opts.unsubscribeUrl}\n` +
    `Đội ngũ Học Gì Học Đi`;

  const tracksHtml = opts.tracks
    .map(
      (t) =>
        `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin:8px 0;">` +
        `<div style="font-weight:800;color:#0f172a;">✓ ${escapeHtml(t.title)}</div>` +
        `<div style="font-size:13px;color:#334155;margin-top:3px;">${escapeHtml(t.scheduleSummary)}</div>` +
        `<div style="margin-top:5px;"><a href="${escapeHtml(t.portalUrl)}" style="color:#2563eb;font-weight:700;font-size:13px;text-decoration:none;">Cổng đăng ký chính thống: ${escapeHtml(t.portalUrl)} ↗</a></div>` +
        `</div>`,
    )
    .join("");

  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:580px;line-height:1.55;color:#111827;">` +
    `<h2 style="color:#1e3a8a;margin-bottom:8px;">Chuông nhắc lịch mở cổng thi 2027 của em đã bật!</h2>` +
    `<p>Chào <strong>${escapeHtml(greetName)}</strong>,</p>` +
    `<p>Hệ thống <strong>Học Gì Học Đi</strong> đã ghi nhận lịch nhắc tự động (trước 3 ngày mở cổng, ngày mở cổng và 48 giờ trước khi khóa cổng nộp lệ phí) cho các kỳ thi em chọn:</p>` +
    tracksHtml +
    `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:14px 16px;margin:16px 0;">` +
    `<div style="font-weight:800;color:#1e3a8a;">Quà khởi động dành riêng cho thành viên bật chuông nhắc:</div>` +
    `<p style="margin:6px 0 10px;font-size:13.5px;color:#1e293b;">Trong lúc chờ mở cổng, em có thể làm thử trực tiếp 5 câu chốt điểm miễn phí hoặc mở <strong>Vé Khởi Động 2+2 Đề Thực Chiến &amp; Casio (39.000 đ)</strong> — được hoàn lại đủ 100% vào Ví nâng cấp khi đăng ký bất kỳ Gói 10+10 Đề nào!</p>` +
    `<a href="${escapeHtml(siteUrl)}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;font-size:13.5px;">Làm thử đề &amp; xem video chữa mẫu ngay →</a>` +
    `</div>` +
    `<p style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:10px;">` +
    `Hộ kinh doanh Học Gì Học Đi · Nếu không muốn nhận chuông nhắc nữa, em bấm <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#64748b;">hủy đăng ký 1 chạm tại đây</a>.` +
    `</p></div>`;

  return deliverMail({
    to: opts.email,
    subject,
    text,
    html,
    logLabel: `xac nhan nhac lich thi 2027 cho ${opts.email}`,
  });
}

/** Thư bắn tự động khi đến mốc mở cổng / sắp đóng cổng hoặc khi ĐHSP công bố lịch H-SCA chính thức. */
export async function sendExamAlertMilestoneEmail(opts: {
  email: string;
  studentName: string;
  examTitle: string;
  headline: string;
  bodyText: string;
  portalUrl: string;
  portalLabel: string;
  unsubscribeUrl: string;
  siteOrigin?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const siteUrl = (opts.siteOrigin || process.env.PUBLIC_SITE_URL || "https://hocgihocdi.online").replace(/\/+$/, "");
  const greetName = opts.studentName.trim() || "em học sinh 2K9";
  const subject = `[Nhắc lịch thi] ${opts.headline} — Học Gì Học Đi`;
  const text =
    `Chào ${greetName},\n\n` +
    `${opts.examTitle}: ${opts.headline}\n` +
    `${opts.bodyText}\n\n` +
    `- Cổng đăng ký chính thống (${opts.portalLabel}): ${opts.portalUrl}\n` +
    `- Luyện bộ 10+10 Đề thực chiến sát kỳ thi này tại: ${siteUrl}\n\n` +
    `Hủy nhận chuông nhắc 1 chạm: ${opts.unsubscribeUrl}`;

  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:580px;line-height:1.55;color:#111827;">` +
    `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#fee2e2;color:#be123c;font-size:12px;font-weight:800;">NHẮC MỐC ĐĂNG KÝ DỰ THI 2027</span>` +
    `<h2 style="color:#0f172a;margin:10px 0 8px;">${escapeHtml(opts.headline)}</h2>` +
    `<p>Chào <strong>${escapeHtml(greetName)}</strong>,</p>` +
    `<p>${escapeHtml(opts.bodyText)}</p>` +
    `<p style="margin:16px 0;">` +
    `<a href="${escapeHtml(opts.portalUrl)}" style="display:inline-block;padding:11px 18px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;margin-right:8px;">Mở ${escapeHtml(opts.portalLabel)} ↗</a>` +
    `<a href="${escapeHtml(siteUrl)}" style="display:inline-block;padding:11px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Luyện bộ 10+10 Đề thực chiến →</a>` +
    `</p>` +
    `<p style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:10px;">` +
    `Hủy nhận email nhắc lịch 1 chạm: <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#64748b;">Bấm vào đây</a>.` +
    `</p></div>`;

  return deliverMail({
    to: opts.email,
    subject,
    text,
    html,
    logLabel: `nhac moc ky thi (${opts.examTitle}) cho ${opts.email}`,
  });
}
