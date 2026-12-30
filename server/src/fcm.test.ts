// Test gửi FCM (JWT RS256, payload, phân loại lỗi token) — chỉ dùng key
// RSA tự sinh trong test, KHÔNG dùng key thật nào. Fetch được chèn vào
// để không gọi mạng thật. Chạy: bun test server/src/fcm.test.ts
import { describe, expect, test } from "bun:test";
import {
  buildFcmJwt,
  getFcmAccessToken,
  isInvalidTokenError,
  loadFcmServiceAccount,
  parseFcmServiceAccount,
  resetFcmAccessTokenCache,
  sendFcmMessage,
  type FcmServiceAccount,
} from "./fcm";

function base64urlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Sinh cặp khóa RSA-2048 trong test rồi xuất private key dạng PEM. */
async function makeTestServiceAccount(): Promise<{ sa: FcmServiceAccount; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const bytes = new Uint8Array(pkcs8);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g)?.join("\n") ?? b64;
  const pem = `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
  return {
    sa: {
      type: "service_account",
      project_id: "test-project-123",
      private_key_id: "test-key-id-abc",
      private_key: pem,
      client_email: "fcm-test@test-project-123.iam.gserviceaccount.com",
    },
    publicKey: pair.publicKey,
  };
}

describe("parseFcmServiceAccount", () => {
  test("đúng định dạng thì nhận, sai thì null", () => {
    expect(parseFcmServiceAccount({
      type: "service_account",
      project_id: "p1",
      private_key_id: "k1",
      private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
      client_email: "a@b.iam.gserviceaccount.com",
    })).toEqual({
      type: "service_account",
      project_id: "p1",
      private_key_id: "k1",
      private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
      client_email: "a@b.iam.gserviceaccount.com",
    });
    expect(parseFcmServiceAccount(null)).toBeNull();
    expect(parseFcmServiceAccount({ type: "authorized_user", project_id: "p1" })).toBeNull();
    expect(parseFcmServiceAccount({ type: "service_account", project_id: "p1", private_key: "không phải PEM", client_email: "a@b" })).toBeNull();
    expect(parseFcmServiceAccount({ type: "service_account", project_id: "p1", private_key: "-----BEGIN PRIVATE KEY-----\nx", client_email: "không-phải-email" })).toBeNull();
  });
});

describe("loadFcmServiceAccount", () => {
  test("chưa có file key thì trả null, không ném lỗi", () => {
    // Truyền đường dẫn không tồn tại để test không phụ thuộc máy chạy
    // (container production có thể có key thật ở đường mặc định).
    expect(loadFcmServiceAccount(["/tmp/fcm-service-account-khong-ton-tai.json"])).toBeNull();
  });
});

describe("buildFcmJwt", () => {
  test("JWT 3 phần, header/payload đúng, chữ ký xác minh được bằng public key", async () => {
    const { sa, publicKey } = await makeTestServiceAccount();
    const nowMs = new Date("2026-12-10T12:00:00Z").getTime();
    const jwt = await buildFcmJwt(sa, nowMs);
    const segments = jwt.split(".");
    expect(segments.length).toBe(3);
    const [h, p, s] = segments as [string, string, string];
    expect(s.length).toBeGreaterThan(0);
    const header = JSON.parse(new TextDecoder().decode(base64urlDecode(h)));
    expect(header).toEqual({ alg: "RS256", typ: "JWT", kid: "test-key-id-abc" });
    const payload = JSON.parse(new TextDecoder().decode(base64urlDecode(p)));
    expect(payload.iss).toBe(sa.client_email);
    expect(payload.sub).toBe(sa.client_email);
    expect(payload.aud).toBe("https://oauth2.googleapis.com/token");
    expect(payload.scope).toBe("https://www.googleapis.com/auth/firebase.messaging");
    expect(payload.iat).toBe(Math.floor(nowMs / 1000));
    expect(payload.exp).toBe(payload.iat + 3600);
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64urlDecode(s) as any,
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });
});

describe("isInvalidTokenError", () => {
  test("UNREGISTERED → token hỏng, lỗi khác → không phải token hỏng", () => {
    expect(isInvalidTokenError(404, { error: { code: 404, status: "NOT_FOUND", details: [{ reason: "UNREGISTERED" }] } })).toBe(true);
    expect(isInvalidTokenError(404, { error: { status: "UNREGISTERED" } })).toBe(true);
    expect(isInvalidTokenError(400, { error: { status: "INVALID_ARGUMENT", message: "The registration token is not a valid FCM registration token" } })).toBe(true);
    expect(isInvalidTokenError(403, { error: { status: "PERMISSION_DENIED", message: "Permission denied" } })).toBe(false);
    expect(isInvalidTokenError(500, { error: { status: "INTERNAL", message: "Internal error" } })).toBe(false);
    expect(isInvalidTokenError(400, null)).toBe(false);
    expect(isInvalidTokenError(400, { error: { status: "INVALID_ARGUMENT", message: "Invalid title" } })).toBe(false);
  });
});

describe("sendFcmMessage (fetch giả)", () => {
  test("gửi đúng URL project + payload + Bearer token; đổi OAuth token trước", async () => {
    resetFcmAccessTokenCache();
    const { sa } = await makeTestServiceAccount();
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init: init ?? {} });
      if (url.includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "fake-access-token", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ name: "projects/test-project-123/messages/abc" }), { status: 200 });
    }) as typeof fetch;
    const result = await sendFcmMessage(sa, { token: "device-token-1", title: "Tiêu đề", body: "Nội dung", data: { type: "daily_reminder", path: "/hoc/thu-vien" } }, fakeFetch);
    expect(result).toEqual({ ok: true });
    expect(calls.length).toBe(2);
    const oauthCall = calls[0]!;
    const sendCall = calls[1]!;
    expect(oauthCall.url).toContain("oauth2.googleapis.com/token");
    expect(sendCall.url).toBe("https://fcm.googleapis.com/v1/projects/test-project-123/messages:send");
    expect((sendCall.init.headers as Record<string, string>).Authorization).toBe("Bearer fake-access-token");
    const sent = JSON.parse(String(sendCall.init.body));
    expect(sent.message.token).toBe("device-token-1");
    expect(sent.message.notification).toEqual({ title: "Tiêu đề", body: "Nội dung" });
    expect(sent.message.data).toEqual({ type: "daily_reminder", path: "/hoc/thu-vien" });
    expect(sent.message.android.priority).toBe("HIGH");
  });

  test("OAuth token được cache — lần gửi thứ 2 không đổi token lại", async () => {
    resetFcmAccessTokenCache();
    const { sa } = await makeTestServiceAccount();
    let oauthCalls = 0;
    const fakeFetch = (async (url: string) => {
      if (url.includes("oauth2.googleapis.com")) {
        oauthCalls++;
        return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ name: "m" }), { status: 200 });
    }) as typeof fetch;
    await sendFcmMessage(sa, { token: "t1", title: "A", body: "B" }, fakeFetch);
    await sendFcmMessage(sa, { token: "t2", title: "A", body: "B" }, fakeFetch);
    expect(oauthCalls).toBe(1);
  });

  test("FCM trả UNREGISTERED → invalidToken true", async () => {
    resetFcmAccessTokenCache();
    const { sa } = await makeTestServiceAccount();
    const fakeFetch = (async (url: string) => {
      if (url.includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { code: 404, status: "NOT_FOUND", details: [{ reason: "UNREGISTERED" }] } }), { status: 404 });
    }) as typeof fetch;
    const result = await sendFcmMessage(sa, { token: "dead-token", title: "A", body: "B" }, fakeFetch);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.invalidToken).toBe(true);
  });

  test("OAuth thất bại → lỗi, không ném ra ngoài", async () => {
    resetFcmAccessTokenCache();
    const { sa } = await makeTestServiceAccount();
    const fakeFetch = (async () => new Response("nope", { status: 400 })) as unknown as typeof fetch;
    const result = await sendFcmMessage(sa, { token: "t1", title: "A", body: "B" }, fakeFetch);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.invalidToken).toBe(false);
  });
});

describe("getFcmAccessToken", () => {
  test("đổi token bằng JWT, trả về access_token", async () => {
    resetFcmAccessTokenCache();
    const { sa } = await makeTestServiceAccount();
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://oauth2.googleapis.com/token");
      const body = new URLSearchParams(String(init?.body));
      expect(body.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
      expect(body.get("assertion")?.split(".").length).toBe(3);
      return new Response(JSON.stringify({ access_token: "abc123", expires_in: 3600 }), { status: 200 });
    }) as typeof fetch;
    const token = await getFcmAccessToken(sa, fakeFetch);
    expect(token).toBe("abc123");
  });
});
