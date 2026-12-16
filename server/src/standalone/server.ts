// Server Bun độc lập cho app Học Toán Online (bản standalone).
// Một process duy nhất:
//   GET  /healthz        -> { ok: true }
//   POST /actions        -> dispatcher: { action, args, actionCallId } -> { data }
//                          (validate args/response bằng zod, build Ctx, gọi
//                          handler trong actions.ts — đúng shape client dùng)
//   POST /owner/login    -> { password } -> set cookie session owner (Bước 3)
//   POST /owner/setup    -> { password } -> đặt mật khẩu owner LẦN ĐẦU, chỉ
//                          khi chưa có mật khẩu (đã có thì 409)
//   POST /owner/logout   -> xóa session owner + cookie
//   GET  /media/*        -> file blob (công khai trực tiếp; riêng tư cần
//                          ?exp=&sig= HMAC, hỗ trợ HTTP Range để xem video)
//   GET  /*              -> file tĩnh client/dist (SPA fallback -> index.html)
import { join, resolve } from "node:path";
import { Actions, handleSepayWebhook, SEPAY_WEBHOOK_PATH } from "../actions";
import { initRuntime, makeCtx } from "./ctx";
import {
  createOwnerSession,
  isOwnerConfigured,
  MIN_OWNER_PASSWORD_LENGTH,
  ownerCookieSecure,
  ownerSessionClearCookie,
  ownerSessionCookie,
  parseOwnerSessionToken,
  revokeOwnerSession,
  setOwnerPassword,
  verifyOwnerPassword,
  verifyOwnerSession,
} from "./owner";
import { eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Viewer } from "./shim";

const STANDALONE_DIR = resolve(join(import.meta.dir, "..", "..", ".."));
const CLIENT_DIST = join(STANDALONE_DIR, "client", "dist");
const PORT = Number(process.env.PORT ?? 3000);
const ACTION_TIMEOUT_MS = 3_600_000; // 3600s (1 giờ) cho mọi action — phân tích PDF nhiều trang qua cầu nối Gemini Web chạy lần lượt từng trang, mỗi trang tới 300 giây; file dài có thể cần hàng chục phút

const rt = initRuntime(STANDALONE_DIR);

const ACTION_COUNT = Object.keys(Actions).length;

// ===== Giới hạn tốc độ thử mã (AUD-16, bộ nhớ trong — không cần bảng DB) =====
// Mã học sinh tự đặt cũ chỉ từ 4 ký tự (~15 triệu khả năng) nên phải chặn
// brute-force qua API: mỗi IP chỉ được thử một số lần nhất định cho mỗi
// action dùng mã (mã học sinh / mã lớp / mã chia sẻ đề) trong một cửa sổ
// thời gian, quá thì trả 429. OTP đã có giới hạn riêng (5 lần/mã, tối đa
// 5 mã/giờ) nên không nằm trong danh sách này. Đếm mọi lần gọi (kể cả gọi
// đúng) để đơn giản — ngưỡng 20 lần/10 phút/IP/action đủ rộng cho người
// dùng thật gõ sai vài lần.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 20;
const RATE_LIMITED_ACTIONS = new Set([
  "getStudentDashboard", // đăng nhập bằng mã học sinh
  "submitQuiz", // nộp bài luyện bằng mã học sinh / phiên email
  "submitGeneratedExam", // nộp đề trong app bằng mã học sinh / phiên email
  "requestClassJoin", // xin vào lớp bằng mã lớp + mã học sinh
  "getClassByCode", // tra cứu mã lớp 6 ký tự
  "previewExamByShareCode", // tra cứu mã chia sẻ đề 6 ký tự
  "forkExamByShareCode", // nhận đề bằng mã chia sẻ 6 ký tự
]);
const rateLimitHits = new Map<string, number[]>();
function rateLimitExceeded(key: string, maxAttempts: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (rateLimitHits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (hits.length >= maxAttempts) {
    rateLimitHits.set(key, hits);
    return true;
  }
  hits.push(now);
  rateLimitHits.set(key, hits);
  // Dọn các khóa đã hết cửa sổ để map không phình vô hạn theo số IP.
  if (rateLimitHits.size > 10000) {
    for (const [k, times] of rateLimitHits) {
      if (times.every((at) => now - at >= windowMs)) rateLimitHits.delete(k);
    }
  }
  return false;
}

/** IP của client: ưu tiên header Cloudflare Tunnel / proxy, rồi IP kết nối trực tiếp. */
function clientIp(req: Request): string {
  const forwarded = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  try {
    return (server as unknown as { requestIP?: (req: Request) => { address?: string } | null }).requestIP?.(req)?.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

// Mật khẩu owner: chỉ đếm lần SAI (kẻ tấn công không khóa được chủ ra
// khỏi tài khoản của mình bằng cách gọi dồn); quá 10 lần sai/15 phút/IP
// thì khóa tạm 15 phút.
const OWNER_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const OWNER_LOGIN_MAX_FAILURES = 10;
const ownerLoginFailures = new Map<string, number[]>();
function ownerLoginLocked(ip: string): boolean {
  const now = Date.now();
  const failures = (ownerLoginFailures.get(ip) ?? []).filter((at) => now - at < OWNER_LOGIN_WINDOW_MS);
  ownerLoginFailures.set(ip, failures);
  return failures.length >= OWNER_LOGIN_MAX_FAILURES;
}
function recordOwnerLoginFailure(ip: string): void {
  const failures = ownerLoginFailures.get(ip) ?? [];
  failures.push(Date.now());
  ownerLoginFailures.set(ip, failures);
}

function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...(extraHeaders ?? {}) },
  });
}

/** Lỗi nghiệp vụ nào thì trả 403 (từ chối quyền) thay vì 500. */
function statusForError(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.startsWith("Chỉ chủ sở hữu")) return 403;
  return 500;
}

async function handleActions(req: Request): Promise<Response> {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const name = typeof body?.action === "string" ? body.action : "";
  const def: any = (Actions as any)[name];
  if (!def) {
    return json({ error: `unknown action: ${name}` }, 404);
  }
  // Giới hạn tốc độ thử mã (AUD-16): action dùng mã học sinh / mã lớp /
  // mã chia sẻ đề chỉ cho một IP thử tối đa 20 lần/10 phút.
  if (RATE_LIMITED_ACTIONS.has(name) && rateLimitExceeded(`${clientIp(req)}:${name}`, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_MS)) {
    return json({ error: "Thử quá nhiều lần. Hãy đợi 10 phút rồi thử lại." }, 429);
  }
  const parsed = def.request.safeParse(body?.args ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i: any) => ({
      path: i.path,
      message: i.message,
    }));
    return json(
      { error: `invalid args: ${JSON.stringify(issues)}`, issues },
      400,
    );
  }
  const ctx = makeCtx(rt, ownerViewer(req));
  const started = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      def.handler(ctx, parsed.data),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error(`action ${name} timed out after ${ACTION_TIMEOUT_MS}ms`)),
          ACTION_TIMEOUT_MS,
        );
      }),
    ]);
    const checked = def.response.safeParse(result);
    if (!checked.success) {
      console.error(
        `[actions] ${name} response validation failed:`,
        checked.error.message,
      );
      return json(
        { error: `response validation failed: ${checked.error.message}` },
        500,
      );
    }
    console.log(`[actions] ${name} ok ${Date.now() - started}ms`);
    return json({ data: checked.data });
  } catch (err) {
    const status = err instanceof Error && err.message.includes("timed out")
      ? 504
      : statusForError(err);
    const message = err instanceof Error ? err.message : String(err);
    console.log(`[actions] ${name} error ${status} ${Date.now() - started}ms: ${message}`);
    return json({ error: message }, status);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/** Đọc cookie session owner -> Viewer cho Ctx (undefined nếu khách). */
function ownerViewer(req: Request): Viewer | undefined {
  const token = parseOwnerSessionToken(req.headers.get("cookie"));
  return verifyOwnerSession(STANDALONE_DIR, token)
    ? { kind: "local", isOwner: true }
    : undefined;
}

async function handleOwnerLogin(req: Request): Promise<Response> {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const password = typeof body?.password === "string" ? body.password : "";
  if (!isOwnerConfigured(STANDALONE_DIR)) {
    return json(
      { error: "Tài khoản owner chưa đặt mật khẩu — đặt mật khẩu lần đầu ở form bên dưới." },
      401,
    );
  }
  // Giới hạn tốc độ thử mật khẩu owner (AUD-16): quá 10 lần sai trong
  // 15 phút thì khóa tạm IP đó 15 phút.
  const ip = clientIp(req);
  if (ownerLoginLocked(ip)) {
    return json({ error: "Đăng nhập sai quá nhiều lần. Hãy đợi 15 phút rồi thử lại." }, 429);
  }
  if (!password || !(await verifyOwnerPassword(STANDALONE_DIR, password))) {
    recordOwnerLoginFailure(ip);
    return json({ error: "Mật khẩu chưa đúng." }, 401);
  }
  const { token, expiresAt } = createOwnerSession(STANDALONE_DIR);
  return json({ ok: true }, 200, {
    "set-cookie": ownerSessionCookie(token, expiresAt, ownerCookieSecure()),
  });
}

async function handleOwnerSetup(req: Request): Promise<Response> {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  // Chỉ đặt được KHI CHƯA CÓ mật khẩu — đã có thì từ chối để không ai
  // ghi đè được mật khẩu owner qua web. Đổi mật khẩu khi đã có thì dùng
  // `bun run owner:reset` qua SSH.
  if (isOwnerConfigured(STANDALONE_DIR)) {
    return json(
      { error: "Tài khoản owner đã có mật khẩu — không đặt lại được ở đây." },
      409,
    );
  }
  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < MIN_OWNER_PASSWORD_LENGTH) {
    return json(
      { error: `Mật khẩu owner phải từ ${MIN_OWNER_PASSWORD_LENGTH} ký tự trở lên.` },
      400,
    );
  }
  try {
    await setOwnerPassword(STANDALONE_DIR, password);
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : "Không đặt được mật khẩu." },
      400,
    );
  }
  // KHÔNG ghi mật khẩu vào log, KHÔNG tạo session ở đây — đặt xong thì
  // đăng nhập lại bằng form đăng nhập thường.
  return json({ ok: true });
}

async function handleOwnerLogout(req: Request): Promise<Response> {
  revokeOwnerSession(
    STANDALONE_DIR,
    parseOwnerSessionToken(req.headers.get("cookie")),
  );
  return json({ ok: true }, 200, {
    "set-cookie": ownerSessionClearCookie(ownerCookieSecure()),
  });
}

async function handleMedia(req: Request, pathname: string): Promise<Response> {
  const rawKey = pathname.slice("/media/".length);
  if (!rawKey) return new Response("not found", { status: 404 });
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return new Response("not found", { status: 404 });
  }
  const url = new URL(req.url);
  const resolved = rt.blobs.resolve(key, {
    exp: url.searchParams.get("exp") ?? undefined,
    sig: url.searchParams.get("sig") ?? undefined,
  });
  if (!resolved) return new Response("not found", { status: 404 });
  const { path, meta } = resolved;
  const file = Bun.file(path);
  const size = meta.sizeBytes;
  const headers: Record<string, string> = {
    "content-type": meta.contentType,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=3600",
  };
  const range = req.headers.get("range");
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      const start = m[1] === "" ? 0 : Number(m[1]);
      const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < size) {
        return new Response(file.slice(start, end + 1), {
          status: 206,
          headers: {
            ...headers,
            "content-length": String(end - start + 1),
            "content-range": `bytes ${start}-${end}/${size}`,
          },
        });
      }
      return new Response("range not satisfiable", {
        status: 416,
        headers: { ...headers, "content-range": `bytes */${size}` },
      });
    }
  }
  return new Response(file, {
    headers: { ...headers, "content-length": String(size) },
  });
}

async function handleStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = join(CLIENT_DIST, rel);
  const resolved = resolve(candidate);
  // Chặn path traversal ra ngoài client/dist.
  if (!resolved.startsWith(resolve(CLIENT_DIST) + "/") && resolved !== resolve(CLIENT_DIST, "index.html")) {
    return new Response("not found", { status: 404 });
  }
  const file = Bun.file(resolved);
  if (await file.exists()) {
    const headers: Record<string, string> = {};
    // Bun.file suy content-type từ đuôi file nhưng không biết
    // .webmanifest (trình duyệt sẽ không đọc được manifest) — map rõ
    // các đuôi PWA/tĩnh quan trọng, còn lại để Bun.file tự suy.
    const contentTypes: Record<string, string> = {
      ".webmanifest": "application/manifest+json",
      ".js": "text/javascript; charset=utf-8",
      ".ico": "image/x-icon",
    };
    const dot = rel.lastIndexOf(".");
    const ext = dot >= 0 ? rel.slice(dot) : "";
    if (contentTypes[ext]) headers["content-type"] = contentTypes[ext];
    if (rel.startsWith("assets/")) {
      headers["cache-control"] = "public, max-age=31536000, immutable";
    } else {
      headers["cache-control"] = "no-cache";
    }
    return new Response(file, { headers });
  }
  // SPA fallback: mọi đường dẫn GET khác đều trả index.html.
  const index = Bun.file(join(CLIENT_DIST, "index.html"));
  if (await index.exists()) {
    return new Response(index, {
      headers: { "cache-control": "no-cache" },
    });
  }
  return new Response("client not built — run `bun run build:client`", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
const DEFAULT_TRONDE_URL = ["http", "://", "127", ".0.0.1:8000"].join("");
const TRONDE_API_URL = (process.env.TRONDE_API_URL ?? DEFAULT_TRONDE_URL).trim().replace(/\/+$/, "");
const TRONDE_API_KEY = (process.env.TRONDE_API_KEY ?? "").trim();

async function authorizeDocxShuffle(req: Request, url: URL): Promise<boolean> {
  if (ownerViewer(req)?.isOwner === true) return true;
  const rawToken = (req.headers.get("x-teacher-token") ?? url.searchParams.get("teacherToken") ?? "").trim();
  if (rawToken.length < 20) return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawToken));
  const tokenHash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const ctx = makeCtx(rt);
  const [session] = await ctx.db
    .select()
    .from(schema.teacherSessions)
    .where(eq(schema.teacherSessions.tokenHash, tokenHash))
    .limit(1);
  if (!session || session.expiresAt.getTime() <= Date.now()) return false;
  const [teacher] = await ctx.db
    .select()
    .from(schema.teachers)
    .where(eq(schema.teachers.id, session.teacherId))
    .limit(1);
  return teacher?.status === "approved";
}

function trondeHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (TRONDE_API_KEY) headers["X-API-Key"] = TRONDE_API_KEY;
  return headers;
}

async function handleDocxShuffle(req: Request, url: URL, pathname: string): Promise<Response> {
  if (!(await authorizeDocxShuffle(req, url))) {
    return json({ error: "Unauthorized" }, 401);
  }
  try {
    if (req.method === "GET" && pathname === "/api/docx-shuffle/status") {
      const r = await fetch(`${TRONDE_API_URL}/healthz`, { method: "GET", headers: trondeHeaders() });
      return new Response(await r.text(), {
        status: r.status,
        headers: { "content-type": r.headers.get("content-type") ?? "application/json; charset=utf-8" },
      });
    }
    if (req.method === "POST" && (pathname === "/api/docx-shuffle/analyze" || pathname === "/api/docx-shuffle/shuffle")) {
      const targetPath = pathname.endsWith("/analyze") ? "/api/v1/analyze" : "/api/v1/shuffle";
      const bodyBuf = await req.arrayBuffer();
      const ct = req.headers.get("content-type");
      const r = await fetch(`${TRONDE_API_URL}${targetPath}`, {
        method: "POST",
        headers: trondeHeaders(ct ? { "content-type": ct } : undefined),
        body: bodyBuf,
      });
      return new Response(r.body, {
        status: r.status,
        headers: { "content-type": r.headers.get("content-type") ?? "application/json; charset=utf-8" },
      });
    }
    const jobMatch = pathname.match(/^\/api\/docx-shuffle\/jobs\/([0-9a-fA-F]{16})\/(files|preview)\/([^/]+)$/);
    if (req.method === "GET" && jobMatch) {
      const jobId = jobMatch[1];
      const kind = jobMatch[2];
      const rawName = jobMatch[3];
      if (jobId === undefined || kind === undefined || rawName === undefined) {
        return json({ error: "Invalid path" }, 400);
      }
      const safeName = decodeURIComponent(rawName).replace(/[^a-zA-Z0-9._-]/g, "");
      if (!safeName || safeName === "." || safeName === "..") {
        return json({ error: "Invalid file name" }, 400);
      }
      const r = await fetch(`${TRONDE_API_URL}/api/v1/jobs/${jobId}/${kind}/${encodeURIComponent(safeName)}`, {
        method: "GET",
        headers: trondeHeaders(),
      });
      const outHeaders: Record<string, string> = {};
      const ct = r.headers.get("content-type");
      if (ct) outHeaders["content-type"] = ct;
      const cd = r.headers.get("content-disposition");
      if (cd) outHeaders["content-disposition"] = cd;
      return new Response(r.body, { status: r.status, headers: outHeaders });
    }
    return json({ error: "Not found" }, 404);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Docx shuffle proxy error";
    return json({ error: msg }, 502);
  }
}

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname;
    if (req.method === "GET" && pathname === "/healthz") {
      return json({ ok: true });
    }
if (pathname.startsWith("/api/docx-shuffle/")) {
  return handleDocxShuffle(req, url, pathname);
}
    if (req.method === "POST" && pathname === "/actions") {
      return handleActions(req);
    }
    // Webhook SePay (migration 0052): endpoint công khai, xác thực bằng
    // HMAC-SHA256 trên BODY THÔ (đọc bằng req.text() TRƯỚC mọi JSON.parse
    // — parse rồi stringify lại sẽ đổi body và chữ ký không khớp).
    if (req.method === "POST" && pathname === SEPAY_WEBHOOK_PATH) {
      const rawBody = await req.text();
      const ctx = makeCtx(rt);
      const result = await handleSepayWebhook(ctx, rawBody, req.headers.get("x-sepay-signature"), req.headers.get("x-sepay-timestamp"));
      return json(result.body, result.status);
    }
    if (req.method === "POST" && pathname === "/owner/login") {
      return handleOwnerLogin(req);
    }
    if (req.method === "POST" && pathname === "/owner/setup") {
      return handleOwnerSetup(req);
    }
    if (req.method === "POST" && pathname === "/owner/logout") {
      return handleOwnerLogout(req);
    }
    if (req.method === "GET" && pathname.startsWith("/media/")) {
      return handleMedia(req, pathname);
    }
    if (req.method === "GET") {
      return handleStatic(pathname);
    }
    return new Response("not found", { status: 404 });
  },
});

console.log(`[server] hoc-toan-standalone dang chay: http://localhost:${server.port}/`);
console.log(`[server] ${ACTION_COUNT} actions | app.db: ${rt.appDbPath}`);
console.log(`[server] client/dist: ${CLIENT_DIST}`);
