# Học Toán Online — bản standalone (Bước 1, 3, 4, 5, 6; Bước 7 đang dở)

Bản tách độc lập của app "Học Toán Online" khỏi runtime Muse Space, chạy
bằng Bun trên server riêng. Gốc: Space `h-c-to-n-online` (platform v28).

## Chạy

```bash
bun run build:client   # build client -> client/dist (chỉ cần khi đổi client)
bun run start          # server Bun 1 process, mặc định cổng 3000
PORT=8080 bun run start

# Gửi mail OTP thật (Bước 4) — Gmail app password qua biến môi trường:
SMTP_USER=trandong878857@gmail.com SMTP_PASS='<mat-khau-ung-dung-16-ky-tu>' bun run start
# Sau HTTPS (deploy): bật Secure cho cookie owner:
OWNER_COOKIE_SECURE=1 bun run start
```

- `GET /healthz` -> `{"ok":true}`
- `POST /actions` -> dispatcher `{action, args, actionCallId}` -> `{data}`
- `POST /owner/login` -> `{ password }` -> set cookie session owner (Bước 3)
- `POST /owner/setup` -> `{ password }` -> đặt mật khẩu owner LẦN ĐẦU, chỉ
  khi chưa có mật khẩu (đã có thì 409; tối thiểu 8 ký tự)
- `POST /owner/logout` -> xóa session owner + cookie
- `GET /media/*` -> file blob (riêng tư cần `?exp=&sig=` HMAC)
- `GET /*` -> file tĩnh `client/dist` (SPA fallback -> index.html)

## Kiểm chứng Bước 1 (đã chạy 27/11/2026)

- `GET /healthz` -> OK; `GET /` -> index.html 200.
- `POST /actions getWorkspace` (khách): `isOwner:false`, chỉ khóa published
  thật; (demo): `isOwner:true` + khóa DEMO. Action không tồn tại -> 404,
  sai args -> 400 kèm `issues`, action chỉ-owner khi là khách -> 403.
- `GET /media/<video riêng tư>` không ký -> 404; có ký đúng -> 200
  (15.037.770 bytes, `video/quicktime`); `Range: bytes=0-999` -> 206.
- Typecheck server + client đều sạch; client build ra JS 3,2 MB + CSS 1,6 MB.

## Bước 3 — Đăng nhập owner (đã làm 27/11/2026)

- Mật khẩu owner RIÊNG (không phải mật khẩu Muse/Google). Hash bcrypt
  (cost 12) lưu ở `server/config/owner.json` (chmod 600) — không đưa vào
  `app.db` vì DB này sẽ được copy khi deploy/backup.
- Session: cookie HttpOnly `ht-owner-session`, token 32 byte ngẫu nhiên,
  phía server chỉ lưu SHA-256 của token ở
  `server/config/owner-sessions.json` (chmod 600), TTL 30 ngày, logout vô
  hiệu hóa. Cookie có `SameSite=Lax`; `Secure` chỉ bật khi
  `OWNER_COOKIE_SECURE=1` (chạy sau HTTPS).
- `POST /owner/login` sai mật khẩu -> 401; đúng -> 200 + Set-Cookie.
  Chưa đặt mật khẩu -> 401 "chưa đặt mật khẩu". Khi request có cookie hợp
  lệ, `ctx.viewer = { kind: "local", isOwner: true }` nên mọi check
  `ctx.viewer?.isOwner` trong `actions.ts` bắt đầu có hiệu lực.
- **Đặt mật khẩu lần đầu / đặt lại khi quên** (chạy qua SSH trên server):
  `bun run owner:reset` — hỏi mật khẩu 2 lần (không hiện ký tự), tối thiểu
  8 ký tự. Đổi mật khẩu thì mọi phiên đăng nhập owner cũ bị vô hiệu.
- **Đặt mật khẩu lần đầu qua web (thêm 27/11):** `POST /owner/setup` chỉ
  chạy khi chưa có `owner.json` (đã có thì 409, không ghi đè được). Client
  có form đăng nhập owner ở cuối trang công khai ("Đăng nhập giáo viên"):
  login báo "chưa đặt mật khẩu" thì hiện form "Đặt mật khẩu lần đầu" (mật
  khẩu + nhập lại, tối thiểu 8 ký tự); đặt xong thì quay lại form đăng nhập
  với mật khẩu vừa đặt điền sẵn. Panel hồ sơ giáo viên có nút "Đăng xuất"
  (gọi `POST /owner/logout`). Mật khẩu không ghi vào log/file.
- Đã kiểm chứng bằng mật khẩu TẠM rồi XÓA: login sai -> 401, login đúng ->
  200 + cookie, `getWorkspace` có cookie -> `isOwner:true` (thấy cả khóa
  nháp), không cookie -> `isOwner:false`, action chỉ-owner không cookie ->
  403, có cookie -> 200, logout -> `isOwner:false` trở lại. Luồng setup
  qua web cũng đã kiểm chứng: login khi chưa có mật khẩu -> 401, setup
  mật khẩu ngắn -> 400, setup lần 1 -> `{ok:true}`, setup lần 2 -> 409,
  login đúng mật khẩu vừa đặt -> 200 + cookie, logout -> `isOwner:false`.
- **Trạng thái hiện tại: tài khoản owner CHƯA đặt mật khẩu thật** (mật khẩu
  tạm đã xóa; `server/config/` đang trống). Mật khẩu thật đã lưu trong
  Secure Vault — Alpha đặt qua form web sau khi deploy (trình duyệt tự điền).

## Bước 4 — SMTP Gmail gửi mã OTP (đã làm 27/11/2026)

- `server/src/standalone/mail.ts` dùng nodemailer, gửi qua
  `smtp.gmail.com:465` (SSL), người gửi là `SMTP_USER`. Mật khẩu ứng dụng
  Gmail 16 ký tự đọc từ biến môi trường `SMTP_PASS` — không hardcode,
  không ghi vào file. Chưa cấu hình SMTP thì `sendLoginCodeEmail` trả
  `{ ok: false }` như trước (mã OTP vẫn lưu DB, giáo viên xem bằng action
  `getPendingLoginCode`).
- Gửi thành công thì `requestEmailLoginCode` đánh dấu `sentAt` (giáo viên
  thấy "đã gửi" ở `getPendingLoginCode`). Luồng tạo/lưu mã OTP trong DB
  giữ nguyên.
- Nội dung mail: tiêu đề "Mã đăng nhập Học Toán Online của em", mã 6 số,
  hiệu lực 20 phút, ký "Đội ngũ Học Gì Học Đi" (người gửi hiển thị
  "Học Gì Học Đi") — đổi 27/11, trước đây ký "Thầy Đông".
- Đã kiểm chứng bằng transport giả (`SMTP_TEST_MODE=1`, mail bắt vào file
  `.test-mail-last.eml`, không gửi thật): `requestEmailLoginCode` ->
  `delivery:"queued"`, mail đúng tiêu đề + mã 6 số, verify sai mã -> lỗi
  (còn 4 lần thử), verify đúng mã -> `sessionToken` + học sinh, `sentAt`/
  `usedAt` ghi đúng trong DB. Transport Gmail thật đã kiểm tra build được
  (`smtp.gmail.com:465`, secure) — chưa gửi thật (cần `SMTP_PASS` thật lúc
  deploy).

## Cấu trúc mới (so với Space gốc)

- `server/src/standalone/shim.ts` — thay `@hatch/space-sdk` (server):
  `defineAction`, `definePrivilegedContracts`, `definePrivilegedHandlers`,
  `createPrivilegedExecutor`, `z`, kiểu `Ctx`/`Viewer`/`BlobClient`/
  `ActionsModule`/`PrivilegedContract`.
- `server/src/standalone/ctx.ts` — Ctx độc lập: DB drizzle/bun-sqlite trên
  `app.db` (copy), `viewer` = session owner (Bước 3) hoặc `undefined`
  (khách), `executePrivileged` gọi trực tiếp handler, `inference`/`agent`
  là stub, `invalidateQueries` no-op.
- `server/src/standalone/blobs.ts` — blob client filesystem local, giữ
  nguyên bố cục `blobs/index.sqlite` + `blobs/objects/<2>/<sha256>`; URL
  riêng tư ký HMAC (secret ở `.media-secret`, hoặc env `MEDIA_SIGN_SECRET`).
- `server/src/standalone/mail.ts` — gửi mail OTP bằng SMTP Gmail
  (nodemailer, `smtp.gmail.com:465`, user/pass từ env `SMTP_USER`/
  `SMTP_PASS`; `SMTP_TEST_MODE=1` bắt mail ra file `.test-mail-last.eml`
  để test không gửi thật).
- `server/src/standalone/owner.ts` — auth owner: hash bcrypt ở
  `server/config/owner.json`, session SHA-256 ở
  `server/config/owner-sessions.json` (cả hai chmod 600), cookie
  HttpOnly `ht-owner-session` TTL 30 ngày.
- `server/src/standalone/owner-reset.ts` — CLI `bun run owner:reset` đặt/
  đặt lại mật khẩu owner (hỏi 2 lần, ẩn ký tự).
- `server/src/standalone/server.ts` — Bun server 1 process.
- `client/src/standalone/client-shim.ts` — thay `@hatch/space-sdk/client`:
  `createActionClient`, `spaceQueryClient`, `SpaceActionError`,
  `shouldRetryAction`, `actionRetryDelay`, `fileToBase64`, `bytesToBase64`,
  `SafeAreaTopScrim`, viewer stub; `__HATCH_SPACE_PLATFORM_VERSION__` = 28.
- `client/src/standalone/space-styles.css` — style khung của SDK.
- `client/build-standalone.mjs` — build client bằng `Bun.build` trực tiếp.

## Sửa tối thiểu trong code app (bản sao)

- `server/src/actions.ts`: import SDK -> shim; `@space/privileged` ->
  `../.generated/privileged.contract`; 2 chỗ `ctx.inference.complete` ->
  `aiComplete(ctx, ...)` (bỏ `filename`/`caption` vì `GeminiImage` không có);
  1 chỗ `ctx.agent.spawnTask` -> `sendLoginCodeEmail` (SMTP Gmail thật,
  giữ logic `delivery` + tạo/lưu mã; gửi thành công thì đánh dấu `sentAt`).
  Giữ nguyên mọi check `ctx.viewer?.isOwner`.
- `server/src/privileged.ts`, `server/.generated/privileged.contract.ts`:
  import SDK -> shim.
- Client: 8 file đổi import `@hatch/space-sdk/client` ->
  `./standalone/client-shim` (api.ts, main.tsx, App.tsx, QuestionBank.tsx,
  TexEditor.tsx, videoUpload.ts, ExamLibrary.tsx, tikzjax.ts).
- Không sửa schema, không sửa 119 actions khác, không đụng app gốc.

## Dữ liệu (bản copy, không phải bản gốc)

- `app.db` — copy nhất quán bằng `VACUUM INTO` (52 bảng, 0 lệch số dòng),
  `chmod 600` (chứa key AI, bridge secret, mã kích hoạt, OTP).
- `blobs/` — 1 object video 15 MB (`video-uploads/...`, riêng tư).

## Bước 5 — Privileged handlers (đã kiểm chứng 27/11, chạy local)

- Gọi trực tiếp 11 handler trong tiến trình Bun (qua `PrivilegedHandlers.entries`):
  `packageDocx` (ZIP PK đúng), `rasterizePdf` (PDF 2 trang -> 2 ảnh PNG 170dpi
  + lớp chữ đúng), `svgToPng`/`svgsToPng` (SVG -> PNG, mục hỏng trả ok=false
  riêng), `htmlToPdf` (HTML tiếng Việt -> PDF 1 trang), `fetchImages` (ảnh
  thật ok, URL hỏng ok=false), `callGeminiWebHealth` (URL không tới được ->
  lỗi đã phân loại, không crash).
- `callGemini`/`callGroq`/`callOpenRouter` (kể cả với key OpenRouter thật
  trong DB): đều timeout đúng ngân sách fetch 12s và trả lỗi timeout đã phân
  loại, không crash. Nguyên nhân là đường mạng từ máy build tới các API đó
  bị chặn/chậm (fetch ảnh thường vẫn chạy) — KHÔNG phải lỗi handler. Cần
  test lại trên debian-2 sau deploy (đường mạng khác).
- Công cụ host cần: `poppler-utils` (pdftoppm/pdftotext/pdfinfo),
  `libreoffice` + `libreoffice-draw` (soffice), font tiếng Việt
  (`fonts-noto-core`, `fonts-liberation`, `fonts-dejavu-core`). Đã cài trong
  `Dockerfile` của bản deploy.

## Bước 6 — Toàn vẹn dữ liệu (đã kiểm chứng 27/11)

- `PRAGMA integrity_check` = ok ở cả app.db gốc và bản standalone;
  `foreign_key_check` bản standalone sạch; 52 bảng giống hệt nhau, 49/52
  bảng trùng số dòng. 3 bảng lệch đều là dấu vết test Bước 3/4 (1 mã OTP
  đã hết hạn + 1 session của học sinh 14 + 1 lịch sử tìm kiếm) — không phải
  dữ liệu hỏng. Journal Drizzle: 32 migrations.
- `blobs/index.sqlite`: 1 dòng giống hệt nhau; file object duy nhất
  (15.037.770 bytes) trùng SHA256 ở cả hai bản.
- Spot-check: khóa "toán 10" (draft) + khóa DEMO, 5 học sinh, 81 bài ngân hàng.

## Bước 7 — Deploy lên debian-2 (ĐANG DỞ — máy đích mất SSH lúc 03:25 ngày 27/11)

- Đã xong: `Dockerfile` (base `oven/bun:1.4.4`, cài poppler + libreoffice +
  font) + `docker-compose.yml` (1 service `app`, cổng 3000, bind-mount
  `app.db`, `blobs/`, `server/config/`, `.media-secret`, healthcheck
  `/healthz`, restart unless-stopped) + `.dockerignore`. App đã rsync lên
  `/srv/hoc-toan/` (22,8 MB, SHA256 app.db khớp). rsync đã cài trên debian-2.
- **BỊ KẸT:** debian-2 (100.100.89.76) mất SSH từ ~03:25 ngày 27/11 (lần cuối
  dùng được là rsync lúc ~03:20). Chẩn đoán: proxy/SSH tới debian-1 vẫn tốt
  (nhận đủ banner SSH), nhưng tới debian-2:22 thì TCP nối được mà sshd không
  bao giờ gửi banner (timeout/đóng kết nối) — nghi máy ngủ / WiFi rớt / sshd
  treo. Cần Alpha kiểm tra tại chỗ (bật máy, kiểm WiFi) rồi build lại:
  `cd /srv/hoc-toan && docker compose up -d --build`, sau đó kiểm chứng
  `GET /healthz` + `getWorkspace` qua `http://100.100.89.76:3000`.
- Chưa cấu hình SMTP trên server (không có `SMTP_USER`/`SMTP_PASS`): OTP trả
  `{ok:false}`, giáo viên xem mã bằng `getPendingLoginCode`. Chưa bật
  `OWNER_COOKIE_SECURE` (chưa có HTTPS — Bước 8).

## Chưa làm (bước sau)

- Đặt mật khẩu owner thật qua form web sau khi deploy (mật khẩu đã có trong
  Secure Vault) và cấu hình `SMTP_USER`/`SMTP_PASS` cho server.
- 2 tính năng phân tích ảnh (`extractStudentNamesFromPhoto`,
  `analyzeWorksheetPhoto`) giờ chạy qua `aiComplete` — cần key vendor hoặc
  cầu nối Gemini Web thì mới chạy (trước đây dùng model của platform).
- Test lại các lệnh gọi vendor AI trên debian-2 (đường mạng khác máy build).
- Bước 8: tên miền/HTTPS/backup; Bước 9: hồi quy + chạy song song rồi cắt.
