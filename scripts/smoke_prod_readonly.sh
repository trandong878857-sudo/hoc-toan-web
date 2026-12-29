#!/usr/bin/env bash
# ==============================================================================
# scripts/smoke_prod_readonly.sh — Kiểm Tra Khói Production Thuần Chỉ Đọc (v10.5-W1/W2: P0-11)
# Quy ước an toàn bắt buộc:
#   1. Tổng số yêu cầu HTTP <= 10 và 100% là GET hoặc HEAD (0 POST, 0 PUT, 0 DELETE).
#   2. TUYỆT ĐỐI 0 dùng mật khẩu Owner, 0 cookie phiên thật, 0 khóa API, 0 ghi SQLite.
#   3. Nếu có truyền đường dẫn DB cục bộ, chỉ mở qua URI mode=ro (chỉ đọc).
#   4. Tương thích kép cả Origin trực tiếp (http://127.0.0.1:3000) lẫn biên Cloudflare CDN
#      (https://hocgihocdi.online — nơi Cloudflare tiêu thụ & strip Cloudflare-CDN-Cache-Control
#      tại biên theo RFC 9213, thực thi cf-cache-status: DYNAMIC/BYPASS và nén động luồng HTTP/2).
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
    hdrs = {
        "User-Agent": "Mozilla/5.0 (compatible; HGHD-SmokeReadonly-v10.5)",
        "Accept-Encoding": "identity",
    }
    if extra_headers:
        for k in extra_headers:
            assert k.lower() not in ("cookie", "authorization", "x-owner-token", "x-teacher-token"), f"FORBIDDEN_CREDENTIAL_HEADER: {k}"
        hdrs.update(extra_headers)
    req = urllib.request.Request(base + path, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            body = resp.read()
            return resp.getcode(), dict((k.lower(), v) for k, v in resp.headers.items()), body
    except urllib.error.HTTPError as e:
        body = e.read()
        return e.code, dict((k.lower(), v) for k, v in e.headers.items()), body


def assert_anti_stale_headers(label: str, hdrs: dict):
    cc = hdrs.get("cache-control", "").lower()
    assert "no-store" in cc, f"{label} thiếu Cache-Control no-store: cc={cc}"
    is_cf_edge = "cf-ray" in hdrs or "cf-cache-status" in hdrs
    if is_cf_edge:
        cf_status = hdrs.get("cf-cache-status", "").upper()
        assert cf_status != "HIT", f"{label} bị Cloudflare lưu cache trái phép: cf-cache-status={cf_status}"
        return {"mode": "cloudflare_edge", "cacheControl": cc, "cfCacheStatus": cf_status}
    cf_cc = hdrs.get("cloudflare-cdn-cache-control", "").lower()
    assert "no-store" in cf_cc, f"{label} tại Origin thiếu Cloudflare-CDN-Cache-Control no-store: cf={cf_cc}"
    return {"mode": "direct_origin", "cacheControl": cc, "cfCacheControl": cf_cc}


def assert_head_parity(label: str, get_hdrs: dict, head_hdrs: dict, head_body: bytes):
    assert len(head_body) == 0, f"{label} trả thân phản hồi khác 0 byte: {len(head_body)}"
    is_cf_edge = "cf-ray" in head_hdrs or "cf-cache-status" in head_hdrs
    if not is_cf_edge:
        assert head_hdrs.get("content-length") == get_hdrs.get("content-length"), (
            f"{label} tại Origin lệch Content-Length: {head_hdrs.get('content-length')} vs {get_hdrs.get('content-length')}"
        )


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
assert st3 == 200, f"GET / lỗi status={st3}"
meta3 = assert_anti_stale_headers("GET /", h3)
html_root = b3.decode("utf-8", errors="ignore")
js_match = re.search(r"/assets/(?:chunk-)?index-[A-Za-z0-9_-]+\.js", html_root)
assert js_match is not None, "Không tìm thấy /assets/(chunk-)index-*.js trong HTML trang chủ!"
js_asset_path = js_match.group(0)
evidence.append({"req": 3, "probe": "GET /", "status": st3, **meta3, "entryJs": js_asset_path})

# 4) HEAD /
st4, h4, b4 = ro_http("HEAD", "/")
assert st4 == 200, f"HEAD / lỗi: status={st4}"
assert_head_parity("HEAD /", h3, h4, b4)
evidence.append({"req": 4, "probe": "HEAD /", "status": st4, "contentLength": h4.get("content-length"), "bodyBytes": len(b4)})

# 5) GET /bang-gia
st5, h5, _ = ro_http("GET", "/bang-gia")
assert st5 == 200, f"GET /bang-gia lỗi status={st5}"
meta5 = assert_anti_stale_headers("GET /bang-gia", h5)
evidence.append({"req": 5, "probe": "GET /bang-gia", "status": st5, **meta5})

# 6) GET /sw.js
st6, h6, b6 = ro_http("GET", "/sw.js")
assert st6 == 200, f"GET /sw.js lỗi status={st6}"
meta6 = assert_anti_stale_headers("GET /sw.js", h6)
sw_text = b6.decode("utf-8", errors="ignore")
assert "hoc-toan-static-v105-" in sw_text and "isStaticAllowlistPath" in sw_text, "sw.js chưa phải bản v10.5 default-deny!"
evidence.append({"req": 6, "probe": "GET /sw.js", "status": st6, **meta6})

# 7) HEAD /sw.js
st7, h7, b7 = ro_http("HEAD", "/sw.js")
assert st7 == 200, f"HEAD /sw.js lỗi status={st7}"
assert_head_parity("HEAD /sw.js", h6, h7, b7)
evidence.append({"req": 7, "probe": "HEAD /sw.js", "status": st7, "contentLength": h7.get("content-length"), "bodyBytes": len(b7)})

# 8) HEAD asset JS chính
st8, h8, b8 = ro_http("HEAD", js_asset_path)
assert st8 == 200 and len(b8) == 0, f"HEAD {js_asset_path} lỗi: {st8}"
assert "immutable" in h8.get("cache-control", "").lower(), f"Asset thiếu immutable: {h8.get('cache-control')}"
if "cf-ray" not in h8 and h8.get("content-length") is not None:
    assert int(h8.get("content-length", "0")) > 500, f"Content-Length asset bất thường: {h8.get('content-length')}"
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
