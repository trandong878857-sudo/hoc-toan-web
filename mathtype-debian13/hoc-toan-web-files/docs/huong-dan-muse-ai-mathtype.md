# Tài liệu Đặc tả & Quy trình Thực thi Tự động từ A đến Z dành cho Muse AI — Hệ thống Word MathType (`Equation.DSMT4`) trên Debian 13

Tài liệu này được biên soạn chuyên biệt để giao trực tiếp cho **Muse AI** trên máy chủ **Debian 13** (kèm gói `mathtype-debian13-hoc-toan-web.zip`). Muse AI chỉ cần đọc tài liệu này và thực thi theo đúng thứ tự là toàn bộ hệ thống tạo, chuyển đổi, kết nối API xuất Word có công thức **MathType thật (`Equation.DSMT4`)** và đẩy mã nguồn lên kho GitHub `trandong878857-sudo/hoc-toan-web` sẽ hoàn tất 100%.

## 1. Tóm tắt Kiến trúc dành cho Muse AI

1. **Chuẩn nhị phân đối tượng MathType 6.0–7.x (`ProgID="Equation.DSMT4"`)**:
   - Vỏ **MS-CFB OLE2 4 luồng** chuẩn Microsoft/Design Science: `Root Entry` mang CLSID `{0002CE03-0000-0000-C000-000000000046}`, `\x01Ole` (20B), `\x01CompObj` (105B khai báo `"MathType 6.0 Equation"`, `"Equation.DSMT4"`), `\x03ObjInfo` (6B) và `Equation Native` (`EQNOLEFILEHDR` 28B + luồng **MTEF v5**, tự động phân luồng MiniStream `< 4096B` hoặc FAT thường `>= 4096B`).
   - Ảnh xem trước **Aldus Placeable Vector WMF (`image/x-wmf`, 2304 dpi = 32 đơn vị/pt)**: Vẽ đa giác `META_POLYPOLYGON` (`ALTERNATE`), hỗ trợ `<svg>` lồng nhau cho `\overbrace`/`\underbrace`/`\overrightarrow`, nhúng `MFCOMMENT` căn đường cơ sở (`MathType\0\0`) và `AppsMFCC` (`Design Science, Inc.\0` + luồng MTEF v5), kèm đường viền vector của **134 chữ cái tiếng Việt có dấu** cho `\text{...}`.
2. **Hiển thị & Kết xuất PDF trên Debian 13 + LibreOffice (`soffice --headless`)**:
   - Cài đặt ngoại tuyến **23 phông chữ `.ttf` gốc của MathType 6.9d** (`mtextra.ttf`, `Symbol Tiger.ttf`, `euclid*.ttf`, `eumat1*.ttf`, `eumat2*.ttf`, `eufrak*.ttf`, `fences.ttf` — đã trích xuất sẵn trong `mathtype-fonts/`) vào `/usr/local/share/fonts/mathtype/` cùng tệp ánh xạ `/etc/fonts/conf.d/65-mathtype.conf`.
   - Mở trên **LibreOffice Writer / PDF** hiển thị sắc nét tuyệt đối; mở trên **Microsoft Word (Windows/macOS)** nhấp đúp chuột vào công thức nào cũng bật ngay cửa sổ MathType để sửa trực tiếp, không cần chạy macro `Toggle TeX`.
3. **Tích hợp Đồng bộ Web, CLI & HTTP API**:
   - `exportExamWord` trong `server/src/actions.ts` mặc định xuất `format = "mathtype"` (`Equation.DSMT4`).
   - Giao diện `QuestionBank.tsx` có nút **`Word (MathType)`** & **`Word (MathType) kèm đáp án`**; giao diện `DocxShufflePanel.tsx` có hộp **Chuẩn hoá công thức sang Word MathType (.docx)**; bộ trộn LaTeX `texShuffler.ts` tự động thừa hưởng `ExamWordBuilder` xuất `.docx` MathType.
   - Cụm HTTP API `/api/mathtype/*` xác thực qua phiên Owner/Giáo viên hoặc header `X-API-Key` (`MATHTYPE_API_KEY` / `TRONDE_API_KEY`).

## 2. Cấu trúc Gói `mathtype-debian13-hoc-toan-web.zip`

Bên trong gói `.zip` đi kèm tài liệu này đã chuẩn bị sẵn đầy đủ mọi thành phần tại thư mục `mathtype-debian13/`:

- `deploy-for-muse-ai.sh`: Kịch bản tự động hoá trọn gói (áp mã nguồn vào repo `hoc-toan-web`, cài đặt 23 font MathType 6.9d + LibreOffice trên Debian 13, chạy typecheck + 2.421 kiểm thử nhị phân + build client, commit và `git push origin main`).
- `install-mathtype-debian13.sh`: Kịch bản cài đặt LibreOffice + 23 font `.ttf` + `65-mathtype.conf` + lệnh toàn cục `/usr/local/bin/mathtype-docx` + chạy `mathtype-docx selftest`.
- `mathtype-fonts/`: Đủ **23 tệp `.ttf` gốc** trích xuất từ bộ cài `Mathtype 6.9d.rar` (cài ngoại tuyến tức thì, không phụ thuộc mạng).
- `0001-feat-mathtype-equation-dsmt4-debian13.patch`: Bản vá Git chuẩn đã rebase trên nhánh `origin/main` (`3eec238`).
- `hoc-toan-web-files/`: Toàn bộ 16 tệp mã nguồn đã thêm mới và cập nhật (dùng đối chiếu hoặc chép trực tiếp nếu nhánh `main` có thêm commit mới).

## 3. Lệnh Thực thi Chuẩn cho Muse AI trên Máy chủ Debian 13

Muse AI hãy thực hiện tuần tự các bước dưới đây trên máy chủ **Debian 13**:

### Bước 1: Giải nén gói triển khai và áp dụng vào kho `hoc-toan-web`

Giả sử kho mã `hoc-toan-web` nằm tại `$REPO_DIR` (ví dụ `/opt/hoc-toan-web` hoặc `~/hoc-toan-web`) và gói `.zip` nằm tại `$ZIP_PATH`:

```bash
UNPACK_DIR="/tmp/mathtype-bundle"
rm -rf "$UNPACK_DIR" && mkdir -p "$UNPACK_DIR"
unzip -q -o "$ZIP_PATH" -d "$UNPACK_DIR"

# Chạy kịch bản tự động áp mã nguồn, cài 23 font MathType + LibreOffice, test, build & đẩy GitHub:
bash "$UNPACK_DIR/mathtype-debian13/deploy-for-muse-ai.sh" "$REPO_DIR"
```

Nếu Muse AI muốn chạy tường minh từng lệnh để kiểm soát nhật ký chi tiết:

```bash
cd "$REPO_DIR"
git checkout main
git fetch origin main
git pull --ff-only origin main

# Áp bản vá Git (hoặc chép tệp nếu nhánh main đã có commit mới hơn 3eec238)
if git am --3way "$UNPACK_DIR/mathtype-debian13/0001-feat-mathtype-equation-dsmt4-debian13.patch"; then
  echo "Đã áp patch Git thành công."
else
  git am --abort || true
  cp -rf "$UNPACK_DIR/mathtype-debian13/hoc-toan-web-files/"* "$REPO_DIR/"
  chmod +x "$REPO_DIR/scripts/install-mathtype-debian13.sh"
  git add -A
  git commit -m "feat(mathtype): add Equation.DSMT4 MTEF v5 + Vector WMF engine, OMML/TeX converter, /api/mathtype routes & Debian 13 installer"
fi
```

### Bước 2: Cài đặt LibreOffice + 23 Phông chữ MathType 6.9d + Lệnh `mathtype-docx`

```bash
cd "$REPO_DIR"
sudo bash scripts/install-mathtype-debian13.sh --fonts-dir "$UNPACK_DIR/mathtype-debian13/mathtype-fonts"
```

### Bước 3: Kiểm tra Kiểu TypeScript, Chạy Bộ Test >180 Công thức & Build Giao diện

```bash
cd "$REPO_DIR"
bun run typecheck
bun test server/src/mathtype.test.ts
mathtype-docx selftest
bun run build:client
```

Các chốt kiểm định Muse AI cần xác nhận:
- `bun run typecheck`: `0` lỗi trên cả `client/tsconfig.json` và `server/tsconfig.json`.
- `bun test server/src/mathtype.test.ts`: **5 pass, 0 fail** (trên 2.100+ phép kiểm tra nhị phân CFB, MTEF v5, WMF `AppsMFCC`, khứ hồi OMML/TeX, split-run `<w:r>` và API).
- `mathtype-docx selftest`: trả về JSON có `"ok": true`, `"mathtypeFontsInstalled": true`, `"libreofficeAvailable": true`.

### Bước 4: Đẩy Toàn bộ Mã nguồn lên GitHub `trandong878857-sudo/hoc-toan-web`

```bash
cd "$REPO_DIR"
git push origin main
```

### Bước 5: Cấu hình `MATHTYPE_API_KEY` & Khởi động lại Tiến trình Server

Bổ sung biến môi trường `MATHTYPE_API_KEY` vào cấu hình systemd / `.env` của `hoc-toan-web` (nếu không khai báo riêng, hệ thống tự động nhận khóa `TRONDE_API_KEY`):

```ini
Environment="MATHTYPE_API_KEY=thay-bang-khoa-bi-mat-32-ky-tu"
```

Khởi động lại dịch vụ và kiểm tra phản hồi thực tế:

```bash
sudo systemctl daemon-reload
sudo systemctl restart hoc-toan-web
curl -sS http://127.0.0.1:3000/api/mathtype/status -H "X-API-Key: $MATHTYPE_API_KEY"
```

## 4. Đặc tả HTTP API & Hàm Nội bộ để Muse AI Kết nối Web khác trên Server

Khi cần nối bất kỳ ứng dụng Web, microservice Python (`tron-de-api`), Node.js hay cronjob nào trên máy chủ để xuất file Word có công thức MathType, Muse AI dùng trực tiếp các điểm cuối sau:

### 4.1. Bảng Điểm cuối HTTP API (`/api/mathtype/*`)

| Phương thức & Đường dẫn | Dữ liệu gửi lên | Kết quả trả về |
| :--- | :--- | :--- |
| `GET /api/mathtype/status` | Header `X-API-Key` (hoặc cookie Owner / `x-teacher-token`) | JSON trạng thái `Equation.DSMT4`, phiên bản LibreOffice, danh sách họ font MathType đã cài. |
| `POST /api/mathtype/inspect` | `multipart/form-data` (`file`), JSON `{ docxBase64 }`, hoặc raw `.docx` | JSON số lượng `existingMathtypeCount`, `validExistingMtefCount`, `ommlCount`, `inlineTexCount`. |
| `POST /api/mathtype/convert-docx` | Như trên; thêm `?download=1` để nhận file `.docx` trực tiếp, hoặc `render_pdf=1` để nhận kèm PDF từ LibreOffice | Tệp nhị phân `.docx` (kèm header `x-mathtype-total`, `x-mathtype-failed`) hoặc JSON `{ filename, docxBase64, pdfBase64, ... }`. |
| `POST /api/mathtype/tex-to-docx` | JSON `{ tex, title?, filename?, renderPdf? }` hoặc `text/plain`; hỗ trợ `?download=1` | Tệp nhị phân `.docx` chuẩn MathType hoặc JSON `{ filename, docxBase64, pdfBase64, mathtypeCount, texFallbackCount }`. |

### 4.2. Ví dụ Gọi từ Python (ví dụ nối hậu kỳ sau khi trộn đề ở `tron-de-api`)

```python
import os
import requests

MATHTYPE_URL = os.getenv("MATHTYPE_API_URL", "http://127.0.0.1:3000/api/mathtype/convert-docx?download=1")
MATHTYPE_KEY = os.getenv("MATHTYPE_API_KEY", "")

def ensure_mathtype_docx(docx_bytes: bytes, filename: str = "de-tron.docx") -> bytes:
    resp = requests.post(
        MATHTYPE_URL,
        headers={"X-API-Key": MATHTYPE_KEY},
        files={"file": (filename, docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        timeout=60,
    )
    resp.raise_for_status()
    return resp.content
```

### 4.3. Ví dụ Gọi Trực tiếp trong Mã TypeScript của `hoc-toan-web`

```typescript
import { ExamWordBuilder } from "./docx";
import { convertDocxToMathtype, convertTexDocumentToMathtypeDocx } from "./docxMathtypeConvert";

// 1. Chuyển buffer .docx bất kỳ (chứa Word Equation OMML hoặc mã TeX $...$) sang MathType Equation.DSMT4:
const upgraded = convertDocxToMathtype(inputDocxUint8Array);
// upgraded.docxBytes -> Uint8Array file .docx chuẩn MathType (upgraded.failedCount === 0)

// 2. Tạo mới file .docx chuẩn MathType từ chuỗi văn bản LaTeX tự do:
const fromTex = convertTexDocumentToMathtypeDocx({
  title: "Chuyên đề Hàm số & Tích phân",
  texSource: "Cho hàm số $y = \\frac{2x-1}{x+1}$ và $$I = \\int_0^1 x e^{2x}\\,dx$$",
});
```

## 5. Sáu Quy tắc Nhị phân Bất biến (Guardrails khi Muse AI Bảo trì Mã nguồn)

1. **Giữ nguyên định danh OLE2**: `ProgID="Equation.DSMT4"`, CLSID `Root Entry` `{0002CE03-0000-0000-C000-000000000046}`, đủ 4 luồng `\x01Ole`, `\x01CompObj`, `\x03ObjInfo`, `Equation Native` (không độn byte `0x00` thừa sau luồng `Equation Native`).
2. **Giữ `typeface = fnEXPAND` (`22`, tức `0x96`)** cho mọi ký tự co giãn của template (ngoặc đơn/vuông/nhọn/trị tuyệt đối/chuẩn/sàn/trần, mũi tên `tmARROW`, mũ/cung/vector `HatBoxClass`, ngoặc ngang `tmHBRACE`/`tmHBRACK`).
3. **Thứ tự khe `BigOpBoxClass` (`tmINTEG = 15 .. tmSUMOP = 22`)**: `[main_slot, SIZE_SUB + lower_slot, upper_slot, SIZE_SYM + operator_char, END, SIZE_FULL]` và cờ cận ở nibble cao (`0x10` dưới, `0x20` trên, `0x40` đặt trên/dưới).
4. **Hệ phương trình 1 cột (`tmBRACE` / `tmBRACK`)**: Đặt bản ghi `PILE` trực tiếp dưới `TMPL` (không bọc thêm `LINE` ngoài `PILE`).
5. **Bitshift 2-byte `variation` của `TMPL`**: Byte đầu `(variation & 0x7f) | 0x80`, byte thứ hai `(variation >> 8) & 0xff`.
6. **Kiểm định bắt buộc**: Mọi thay đổi đều phải vượt qua `bun test server/src/mathtype.test.ts` và `mathtype-docx selftest`.

## 6. Câu lệnh Giao việc Mẫu cho Muse AI (Copy-Paste)

```text
Tôi đã tải kèm gói mathtype-debian13-hoc-toan-web.zip và tài liệu HUONG-DAN-MUSE-AI-MATHTYPE-DEBIAN13.md.
Hãy đọc tài liệu hướng dẫn và thực hiện tự động từ A đến Z trên máy chủ Debian 13 của tôi:
1. Giải nén mathtype-debian13-hoc-toan-web.zip, chạy deploy-for-muse-ai.sh trỏ vào thư mục repo hoc-toan-web để áp toàn bộ mã nguồn MathType Equation.DSMT4 lên nhánh main, cài đặt ngoại tuyến 23 font gốc MathType 6.9d + LibreOffice + lệnh mathtype-docx.
2. Chạy kiểm tra bun run typecheck, bun test server/src/mathtype.test.ts, mathtype-docx selftest và bun run build:client.
3. Đẩy commit mới lên GitHub trandong878857-sudo/hoc-toan-web (git push origin main).
4. Khởi động lại dịch vụ hoc-toan-web và kiểm tra endpoint GET /api/mathtype/status báo ok=true, libreofficeAvailable=true, mathtypeFontsInstalled=true.
```
