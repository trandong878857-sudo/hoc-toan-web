// Gửi thông báo đẩy qua Firebase Cloud Messaging (HTTP v1 API) bằng code
// Bun thuần — không dùng firebase-admin (tránh thêm dependency nặng).
//
// Key service account (file JSON do Firebase cấp) đọc lúc chạy từ
// server/config/fcm-service-account.json; CHƯA CÓ FILE thì mọi lệnh gửi
// trả về "chưa cấu hình" và ghi log cảnh báo — KHÔNG BAO GIỜ crash
// server, không bao giờ in key ra log. File này KHÔNG nằm trong repo
// (server/config/ bị loại khỏi rsync và không commit); chỉ có trên máy
// chủ, chmod 600.
import { readFileSync } from "node:fs";

export type FcmServiceAccount = {
  type: string;
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
};

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const FCM_TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Nơi tìm file key — biến môi trường thắng, rồi đường trong container, rồi đường trên host. */
export function fcmServiceAccountPaths(): string[] {
  const paths: string[] = [];
  if (process.env.FCM_SERVICE_ACCOUNT_PATH) paths.push(process.env.FCM_SERVICE_ACCOUNT_PATH);
  paths.push("/app/server/config/fcm-service-account.json");
  paths.push("/srv/hoc-toan/server/config/fcm-service-account.json");
  return paths;
}

/** Kiểm tra + chuẩn hóa nội dung JSON key service account; sai định dạng thì null. */
export function parseFcmServiceAccount(value: unknown): FcmServiceAccount | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.type !== "service_account") return null;
  if (typeof v.project_id !== "string" || !v.project_id) return null;
  if (typeof v.private_key !== "string" || !v.private_key.includes("PRIVATE KEY")) return null;
  if (typeof v.client_email !== "string" || !v.client_email.includes("@")) return null;
  return {
    type: "service_account",
    project_id: v.project_id,
    private_key_id: typeof v.private_key_id === "string" ? v.private_key_id : "",
    private_key: v.private_key,
    client_email: v.client_email,
  };
}

export type FcmTestTransport = {
  loadServiceAccount?: () => FcmServiceAccount | null;
  sendMessage?: (sa: FcmServiceAccount, msg: FcmMessage) => Promise<FcmSendResult>;
};

let testTransport: FcmTestTransport | null = null;

/** Chỉ dùng trong test; truyền null để khôi phục transport thật. */
export function setFcmTransportForTests(transport: FcmTestTransport | null): void {
  testTransport = transport;
}

/** Đọc file key service account; chưa có/không đọc được/sai định dạng thì null (kèm log cảnh báo, không in key). */
export function loadFcmServiceAccount(paths: string[] = fcmServiceAccountPaths()): FcmServiceAccount | null {
  if (testTransport?.loadServiceAccount) return testTransport.loadServiceAccount();
  for (const path of paths) {
    try {
      const text = readFileSync(path, "utf8");
      const parsed = parseFcmServiceAccount(JSON.parse(text));
      if (parsed) return parsed;
      console.warn(`[fcm] File key service account sai định dạng: ${path}`);
      return null;
    } catch {
      // Chưa có file ở đường này — thử đường tiếp theo.
    }
  }
  console.warn("[fcm] Chưa có file key service account (server/config/fcm-service-account.json) — thông báo đẩy đang TẮT, các lệnh gửi sẽ bỏ qua.");
  return null;
}

function base64url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

/**
 * JWT RS256 để đổi lấy OAuth access token (chuẩn Google service account).
 * nowMs truyền vào để test được (mặc định Date.now()).
 */
export async function buildFcmJwt(sa: FcmServiceAccount, nowMs: number = Date.now()): Promise<string> {
  const iat = Math.floor(nowMs / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: sa.private_key_id };
  const payload = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: FCM_TOKEN_URL,
    scope: FCM_SCOPE,
    iat,
    exp: iat + 3600,
  };
  const key = await crypto.subtle.importKey("pkcs8", pemToArrayBuffer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(new Uint8Array(signature))}`;
}

// Access token OAuth cache trong bộ nhớ (hết hạn sau 3600s — lấy lại
// trước 60s để không gửi bằng token sắp hết hạn).
let cachedAccessToken: { clientEmail: string; projectId: string; token: string; expiresAtMs: number } | null = null;

/** Chỉ dùng trong test để xóa cache token giữa các case. */
export function resetFcmAccessTokenCache(): void {
  cachedAccessToken = null;
}

export async function getFcmAccessToken(
  sa: FcmServiceAccount,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.clientEmail === sa.client_email && cachedAccessToken.projectId === sa.project_id && cachedAccessToken.expiresAtMs > nowMs + 60000) return cachedAccessToken.token;
  const jwt = await buildFcmJwt(sa, nowMs);
  const res = await fetchImpl(FCM_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }).toString(),
  });
  if (!res.ok) throw new Error(`Đổi OAuth token FCM thất bại (HTTP ${res.status}).`);
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (typeof body.access_token !== "string" || !body.access_token) throw new Error("OAuth FCM không trả về access_token.");
  cachedAccessToken = { clientEmail: sa.client_email, projectId: sa.project_id, token: body.access_token, expiresAtMs: nowMs + (body.expires_in ?? 3600) * 1000 };
  return body.access_token;
}

export type FcmMessage = {
  token: string;
  title: string;
  body: string;
  /** Dữ liệu kèm theo để app mở đúng chỗ khi bấm vào thông báo (vd path "/hoc/thu-vien"). */
  data?: Record<string, string>;
};

export type FcmSendResult = { ok: true } | { ok: false; invalidToken: boolean; error: string };

/** Phân loại lỗi FCM: token đã gỡ app/hết hạn (UNREGISTERED) hoặc token sai định dạng → xóa khỏi DB. */
export function isInvalidTokenError(status: number, body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const err = (body as Record<string, unknown>).error;
  if (!err || typeof err !== "object") return false;
  const e = err as Record<string, unknown>;
  if (e.status === "UNREGISTERED") return true;
  const details = Array.isArray(e.details) ? e.details : [];
  if (details.some((d) => d && typeof d === "object" && (d as Record<string, unknown>).reason === "UNREGISTERED")) return true;
  if (e.status === "INVALID_ARGUMENT" && typeof e.message === "string" && /registration token/i.test(e.message)) return true;
  void status;
  return false;
}

/** Gửi 1 thông báo tới 1 token FCM. fetchImpl truyền vào để test (mặc định fetch thật). */
export async function sendFcmMessage(
  sa: FcmServiceAccount,
  msg: FcmMessage,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<FcmSendResult> {
  if (testTransport?.sendMessage) return testTransport.sendMessage(sa, msg);
  let accessToken: string;
  try {
    accessToken = await getFcmAccessToken(sa, fetchImpl, nowMs);
  } catch (error) {
    return { ok: false, invalidToken: false, error: error instanceof Error ? error.message : "Không lấy được OAuth token FCM." };
  }
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          token: msg.token,
          notification: { title: msg.title, body: msg.body },
          data: msg.data ?? {},
          android: { priority: "HIGH" },
          apns: { payload: { aps: { sound: "default" } } },
        },
      }),
    });
  } catch (error) {
    return { ok: false, invalidToken: false, error: error instanceof Error ? `Lỗi mạng khi gửi FCM: ${error.message}` : "Lỗi mạng khi gửi FCM." };
  }
  if (res.ok) return { ok: true };
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const invalid = isInvalidTokenError(res.status, body);
  const detail = body && typeof body === "object" && (body as Record<string, unknown>).error
    ? String(((body as Record<string, { message?: unknown }>).error as { message?: unknown }).message ?? "")
    : "";
  return { ok: false, invalidToken: invalid, error: `FCM HTTP ${res.status}${detail ? `: ${detail}` : ""}` };
}
