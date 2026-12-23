# Hướng dẫn Đẩy Nguồn + 23 Font MathType lên Nhánh `main` (`hoc-toan-web`) & Giao MUSE Triển khai trên Debian 13

Đúng theo phân vai vận hành của hệ thống **Học Gì Học Đi** (`trandong878857-sudo/hoc-toan-web` là kho GitHub **Private**, còn **MUSE** trên máy chủ Debian 13 `/srv/hoc-toan` chỉ kéo code và tài nguyên trực tiếp từ `origin/main` về để triển khai), toàn bộ **23 tệp phông chữ `.ttf` gốc của MathType 6.9d** hiện đã được đặt thẳng vào bên trong cây mã nguồn của repo tại đường dẫn **`scripts/mathtype-fonts/*.ttf`** (cùng 13 tệp mã nguồn v2 `Times+Symbol 12pt`) và tích hợp cơ chế **tự động nạp font ngay khi tiến trình/container khởi động**.

Vì môi trường máy ảo đám mây của Gemini không giữ khóa đăng nhập GitHub Private của bạn, bạn chỉ cần chạy **1 lệnh duy nhất trên máy Windows (PowerShell hoặc Google Antigravity)** nơi đã đăng nhập sẵn repo `hoc-toan-web` để đẩy cả nguồn lẫn 23 font `.ttf` lên `origin/main`, sau đó giao lệnh ngắn ở **Bước 2** cho **MUSE** kéo về deploy.

## Bước 1. Đẩy Nguồn v2 + 23 Font `.ttf` lên `origin/main` (Chạy trên PC Windows hoặc Google Antigravity)

Giải nén gói `mathtype-debian13-hoc-toan-web.zip` ra máy tính (ví dụ tại `D:\mathtype-bundle`), trong đó thư mục `mathtype-debian13/` đã có sẵn:

* `hoc-toan-web-files/scripts/mathtype-fonts/*.ttf`: Đầy đủ **23 phông chữ `.ttf` gốc của MathType 6.9d** nằm sẵn đúng vị trí chuẩn trong repo để `git push` thẳng lên nhánh `main` (kèm `git add -f` vượt qua mọi quy tắc `.gitignore` nếu có).
* `hoc-toan-web-files/server/src/*` & `scripts/*`: Trọn bộ động cơ dàn trang hộp & xuất Vector WMF chuẩn cộng đồng **`Times New Roman + Symbol + MT Extra 12pt`** (`mtFontAtlas.ts`, `mtefWmf.ts`, `mtef.ts`, `wmf.ts`, `docx.ts`, `docxMathtypeConvert.ts`, `vnGlyphPaths.ts`, `mathtype.test.ts`, `standalone/mathtypeApi.ts`, `scripts/mathtype-cli.ts`, `scripts/install-mathtype-debian13.sh`).
* `push-to-main.ps1` (thuần Windows PowerShell, không cần cài Python), `push-to-main.py` và `push-to-main.sh`: Tự động `git pull --ff-only origin main`, chép 13 module + 23 font `.ttf` vào `scripts/mathtype-fonts/`, ghép nối idempotent vào `package.json`, `server.ts`, `actions.ts`, `QuestionBank.tsx`, `DocxShufflePanel.tsx` (**bảo toàn 100% mọi commit mới trên `main`**), kiểm tra `typecheck` + `6/6` bài test và chạy `git push origin main`.

### Cách 1A — Chạy 1 dòng trên Windows PowerShell

Mở PowerShell và chạy (thay hai đường dẫn thực tế trên máy của bạn):

```powershell
powershell -ExecutionPolicy Bypass -File "D:\mathtype-bundle\mathtype-debian13\push-to-main.ps1" -RepoDir "D:\duong-dan-toi\hoc-toan-web"
```

*(Hoặc nếu dùng Git Bash / WSL / Linux / macOS)*:

```bash
bash /duong/dan/mathtype-debian13/push-to-main.sh /duong/dan/hoc-toan-web
```

### Cách 1B — Giao 1 câu lệnh cho Google Antigravity trên máy Windows của bạn

Nếu bạn đang mở sẵn repo `hoc-toan-web` trong **Google Antigravity**, chỉ cần chép câu lệnh sau giao cho Antigravity:

```text
Giải nén gói mathtype-debian13-hoc-toan-web.zip vừa tải về và chạy kịch bản push-to-main.ps1 (hoặc python push-to-main.py <đường-dẫn-repo-hoc-toan-web>) để đồng bộ origin/main, chép toàn bộ 13 module MathType v2 (Times+Symbol 12pt Native WMF) cùng đủ 23 file font .ttf vào scripts/mathtype-fonts/, ghép nối idempotent không ghi đè các commit mới trên main, kiểm tra bun run typecheck + bun test server/src/mathtype.test.ts đạt 6/6 pass, rồi commit (nhớ git add -f scripts/mathtype-fonts/*.ttf) và git push origin main.
```

## Bước 2. Giao việc cho MUSE trên Máy chủ Debian 13 (Sau khi đã Push lên `main`)

Ngay sau khi Bước 1 báo `git push origin main` thành công, toàn bộ mã nguồn v2 và 23 font `.ttf` đã nằm sẵn trong `scripts/mathtype-fonts/` trên nhánh `main`. Bạn chỉ cần copy nguyên khối lệnh giao việc dưới đây gửi cho **MUSE**:

```text
Tôi đã push đầy đủ bộ mã nguồn MathType v2 (chuẩn cộng đồng Times New Roman + Symbol + MT Extra 12pt: mtFontAtlas.ts, mtefWmf.ts, mtef.ts, wmf.ts, docx.ts, docxMathtypeConvert.ts, mathtypeApi.ts) cùng trọn bộ 23 phông chữ .ttf gốc của MathType 6.9d tại thư mục scripts/mathtype-fonts/ lên nhánh main của repo trandong878857-sudo/hoc-toan-web.

MUSE hãy kéo nhánh main mới nhất về máy chủ Debian 13 và triển khai theo đúng quy chuẩn an toàn dữ liệu của hệ thống:
1. Kéo code & kiểm tra đủ 23 font .ttf đã về từ nhánh main:
   git checkout main && git fetch origin main && git pull --ff-only origin main
   ls -1 scripts/mathtype-fonts/*.ttf | wc -l
2. Cài đặt 23 font MathType 6.9d + cấu hình 65-mathtype.conf + LibreOffice Writer/Math trên Debian 13 (script tự nhận diện sẵn thư mục scripts/mathtype-fonts/ trong repo):
   sudo bash scripts/install-mathtype-debian13.sh
3. Chạy kiểm định tự động trước khi dựng lại dịch vụ:
   bun run typecheck
   bun test server/src/mathtype.test.ts
   mathtype-docx selftest
4. Thực hiện PRAGMA wal_checkpoint(TRUNCATE) và sao lưu nóng nén zstd cho /srv/hoc-toan/app.db đúng quy trình vận hành chuẩn, sau đó build/khởi động lại dịch vụ web (container hoặc systemd) và kiểm tra GET /api/mathtype/status báo ok=true, engine="Equation.DSMT4", mathtypeFontsInstalled=true.
```

## 3. Tóm tắt Cơ chế Tự hành & Các Điểm cuối API sau khi MUSE Deploy

1. **Tự động nhận diện 23 font `.ttf` ngay cả bên trong Docker Container**:
   * Ngoài kịch bản `scripts/install-mathtype-debian13.sh` cài đặt font cấp hệ thống trên máy chủ Debian 13, module `server/src/standalone/mathtypeApi.ts` còn tích hợp bộ tự đăng ký `ensureBundledRepoFontsRegistered()` — tự động chép `scripts/mathtype-fonts/*.ttf` vào `~/.local/share/fonts/mathtype/`, ghi `65-mathtype.conf` và làm tươi `fc-cache` ngay bên trong container nếu container vừa được build lại mới.
   * Đặc biệt, khâu xuất file `.docx` trực tiếp (`ExamWordBuilder`, `convertDocxToMathtype`, `/api/mathtype/tex-to-docx`) sử dụng thẳng bảng vector `1000-em` đã biên dịch sẵn trong `server/src/mtFontAtlas.ts` + `server/src/mtefWmf.ts`, nên file Word tải về máy giáo viên/học sinh **luôn hiển thị chuẩn 100% phông `Times New Roman + Symbol + MT Extra 12pt` ngay khi mở** (tử/mẫu phân số cấp 1 giữ `12pt`, chỉ số `7pt`, ngoặc `(u_n)` co giãn đối xứng, có khoảng trắng `0x00A0` sau dấu phẩy liệt kê trong MTEF và đã khử dấu chấm kép phương án `d = -9.`).

2. **Bảng Điểm cuối HTTP API (`/api/mathtype/*`)**:

| Phương thức & Đường dẫn | Dữ liệu gửi lên | Kết quả trả về |
| :--- | :--- | :--- |
| `GET /api/mathtype/status` | Header `X-API-Key` (hoặc phiên đăng nhập Owner / `x-teacher-token`) | JSON trạng thái `Equation.DSMT4`, phiên bản LibreOffice, danh sách họ font MathType đã nạp. |
| `POST /api/mathtype/inspect` | `multipart/form-data` (`file`), JSON `{ docxBase64 }`, hoặc raw `.docx` | JSON thống kê `existingMathtypeCount`, `validExistingMtefCount`, `ommlCount`, `inlineTexCount`. |
| `POST /api/mathtype/convert-docx` | Như trên; hỗ trợ `?download=1` nhận trực tiếp `.docx` hoặc `render_pdf=1` kết xuất kèm PDF | Tệp `.docx` có công thức MathType `Equation.DSMT4` + Vector WMF `Times+Symbol 12pt` sắc nét ngay khi mở. |
| `POST /api/mathtype/tex-to-docx` | JSON `{ tex, title?, filename?, renderPdf? }` hoặc `text/plain`; hỗ trợ `?download=1` | Tệp `.docx` chuẩn MathType `Times+Symbol 12pt` hoặc JSON `{ filename, docxBase64, pdfBase64, mathtypeCount, texFallbackCount }`. |