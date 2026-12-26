#!/usr/bin/env bash
# ==============================================================================
# scripts/smoke_prod_readonly.sh — Kiểm Tra Khói Production Thuần Chỉ Đọc (v10.5-W1: P0-11)
# Quy ước an toàn bắt buộc:
#   1. Tổng số yêu cầu HTTP <= 10 và 100% là GET hoặc HEAD (0 POST, 0 PUT, 0 DELETE).
#   2. TUYỆT ĐỐI 0 dùng mật khẩu Owner, 0 cookie phiên thật, 0 khóa API, 0 ghi SQLite.
#   3. Nếu có truyền đường dẫn DB cục bộ, chỉ mở qua URI mode=ro (chỉ đọc).
# Cách dùng:
#   bash scripts/smoke_prod_readonly.sh [BASE_URL] [OPTIONAL_RO_DB_PATH]
# ==============================================================================
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:3000}"
RO_DB_PATH="${2:-}"

python3 - "${BASE_URL}" "${RO_DB_PATH}" <<'PY'
import json
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.request

base = sys.argv[1].rstrip("/")
ro_db_path = sys.argv[2].strip()
MAX_HTTP_REQUESTS = 10
req_count = 0
evidence = []


def ro_http(method: str, path: str, extra_headers=None):
    global req_count
    assert method in ("GET", "HEAD"), f"FORBIDDEN_METHOD: {method} không thuộc tập chỉ đọc GET/HEAD!"
    req_count += 1
    assert req_count <= MAX_HTTP_REQUESTS, f"QUOTA_EXCEEDED: vượt trần {MAX_HTTP_REQUESTS} request!"
    hdrs = {"User-Agent": "HGHD-SmokeReadonly-v10.5-W1"}
    if extra_headers:
        for k in extra_headers:
            assert k.lower() not in ("cookie", "authorization", "x-owner-token"), f"FORBIDDEN_CREDENTIAL_HEADER: {k}"
        hdrs.update(extra_headers)
    req = urllib.request.Request(base + path, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = resp.read()
            return resp.getcode(), dict((k.lower(), v) for k, v in resp.headers.items()), body
    except urllib.error.HTTPError as e:
        body = e.read()
        return e.code, dict((k.lower(), v) for k, v in e.headers.items()), body


# 1) GET /healthz
st1, h1, b1 = ro_http("GET", "/healthz")
assert st1 == 200 and json.loads(b1.decode("utf-8")).get("ok") is True, f"healthz lỗi: {st1}"
evidence.append({"req": 1, "probe": "GET /healthz", "status": st1})

# 2) GET /health/obligations-status
st2, h2, b2 = ro_http("GET", "/health/obligations-status")
ob = json.loads(b2.decode("utf-8"))
assert st2 == 200 and ob.get("ok") is True and ob.get("phase2Unlocked") is False, f"obligations-status lỗi: {st2} {ob}"
evidence.append({"req": 2, "probe": "GET /health/obligations-status", "status": st2, "phase2Unlocked": ob.get("phase2Unlocked")})

# 3) GET /
st3, h3, b3 = ro_http("GET", "/")
html_root = b3.decode("utf-8", errors="ignore")
cc3 = h3.get("cache-control", "").lower()
cf3 = h3.get("cloudflare-cdn-cache-control", "").lower()
assert st3 == 200 and "no-store" in cc3 and "no-store" in cf3, f"GET / thiếu no-store: cc={cc3}, cf={cf3}"
js_match = re.search(r"/assets/index-[A-Za-z0-9_-]+\.js", html_root)
assert js_match is not None, "Không tìm thấy /assets/index-*.js trong HTML trang chủ!"
js_asset_path = js_match.group(0)
evidence.append({"req": 3, "probe": "GET /", "status": st3, "cacheControl": cc3, "cfCacheControl": cf3, "entryJs": js_asset_path})

# 4) HEAD /
st4, h4, b4 = ro_http("HEAD", "/")
assert st4 == 200 and len(b4) == 0, f"HEAD / lỗi: status={st4}, bodyLen={len(b4)}"
assert h4.get("content-length") == h3.get("content-length"), f"HEAD / lệch Content-Length: {h4.get('content-length')} vs {h3.get('content-length')}"
evidence.append({"req": 4, "probe": "HEAD /", "status": st4, "contentLength": h4.get("content-length"), "bodyBytes": len(b4)})

# 5) GET /bang-gia
st5, h5, _ = ro_http("GET", "/bang-gia")
cc5 = h5.get("cache-control", "").lower()
cf5 = h5.get("cloudflare-cdn-cache-control", "").lower()
assert st5 == 200 and "no-store" in cc5 and "no-store" in cf5, f"GET /bang-gia thiếu no-store: cc={cc5}, cf={cf5}"
evidence.append({"req": 5, "probe": "GET /bang-gia", "status": st5, "cacheControl": cc5, "cfCacheControl": cf5})

# 6) GET /sw.js
st6, h6, b6 = ro_http("GET", "/sw.js")
sw_text = b6.decode("utf-8", errors="ignore")
cc6 = h6.get("cache-control", "").lower()
cf6 = h6.get("cloudflare-cdn-cache-control", "").lower()
assert st6 == 200 and "no-store" in cc6 and "no-store" in cf6, f"GET /sw.js thiếu no-store: cc={cc6}, cf={cf6}"
assert "hoc-toan-static-v105-" in sw_text and "isStaticAllowlistPath" in sw_text, "sw.js chưa phải bản v10.5 default-deny!"
evidence.append({"req": 6, "probe": "GET /sw.js", "status": st6, "cacheControl": cc6, "cfCacheControl": cf6})

# 7) HEAD /sw.js
st7, h7, b7 = ro_http("HEAD", "/sw.js")
assert st7 == 200 and len(b7) == 0 and h7.get("content-length") == h6.get("content-length"), "HEAD /sw.js lệch parity!"
evidence.append({"req": 7, "probe": "HEAD /sw.js", "status": st7, "contentLength": h7.get("content-length"), "bodyBytes": len(b7)})

# 8) HEAD asset JS chính
st8, h8, b8 = ro_http("HEAD", js_asset_path)
assert st8 == 200 and len(b8) == 0, f"HEAD {js_asset_path} lỗi: {st8}"
assert "immutable" in h8.get("cache-control", "").lower(), f"Asset thiếu immutable: {h8.get('cache-control')}"
assert int(h8.get("content-length", "0")) > 10000, f"Content-Length asset bất thường: {h8.get('content-length')}"
evidence.append({"req": 8, "probe": f"HEAD {js_asset_path}", "status": st8, "contentLength": h8.get("content-length")})

# 9) GET /assets/nonexistent-v105-probe.js
st9, h9, _ = ro_http("GET", "/assets/nonexistent-v105-probe.js")
assert st9 == 404 and "text/plain" in h9.get("content-type", "").lower() and "no-store" in h9.get("cache-control", "").lower(), f"Asset 404 lỗi: {st9} {h9}"
evidence.append({"req": 9, "probe": "GET /assets/nonexistent-v105-probe.js", "status": st9, "contentType": h9.get("content-type")})

# 10) GET /thi/nonexistent-v105-deep.js
st10, h10, _ = ro_http("GET", "/thi/nonexistent-v105-deep.js")
assert st10 == 404 and "text/plain" in h10.get("content-type", "").lower(), f"Deep missing asset lỗi: {st10} {h10.get('content-type')}"
evidence.append({"req": 10, "probe": "GET /thi/nonexistent-v105-deep.js", "status": st10, "contentType": h10.get("content-type")})

ro_db_summary = None
if ro_db_path:
    assert os.path.isfile(ro_db_path), f"Không tìm thấy RO_DB_PATH đã chỉ định: {ro_db_path}"
    con = sqlite3.connect(f"file:{ro_db_path}?mode=ro", uri=True)
    v103 = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_v103_%'").fetchone()[0]
    v104 = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_v104_forbid_code_plain_%'").fetchone()[0]
    con.close()
    assert v103 == 19 and v104 == 2, f"Trigger bảo vệ lệch: v103={v103}, v104={v104}"
    ro_db_summary = {"mode": "ro", "v103Triggers": v103, "v104Triggers": v104}

print(json.dumps({
    "ok": True,
    "readonlyHttpRequestsUsed": req_count,
    "maxAllowedRequests": MAX_HTTP_REQUESTS,
    "credentialsUsed": 0,
    "mutatingRequests": 0,
    "roDbCheck": ro_db_summary,
    "probes": evidence,
}, ensure_ascii=False, indent=2))
PY
