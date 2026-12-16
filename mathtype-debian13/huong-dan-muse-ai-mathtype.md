# Tài liệu Đặc tả & Quy trình Thực thi dành cho Muse AI — Hệ thống Công thức Word MathType (`Equation.DSMT4`) trên Debian 13

Tài liệu này được thiết kế chuyên biệt để giao trực tiếp cho **Muse AI** (hoặc bất kỳ trợ lý lập trình/vận hành tự động nào trên máy chủ **Debian 13**) thực thi cài đặt, kiểm định, vận hành và mở rộng cơ chế xuất file Word (`.docx`) chứa **công thức MathType thật (`Equation.DSMT4`)** cho nền tảng **Học Gì Học Đi** (`hocgihocdi.online`, kho mã `trandong878857-sudo/hoc-toan-web`).

## 1. Bối cảnh & Mục tiêu Hệ thống (Context cho Muse AI)

- **Vấn đề trước đây**: Hệ thống chỉ xuất được công thức Toán ra Word dưới dạng phương trình Word (`OMML` `<m:oMath>`) hoặc chuỗi TeX thô (`$...$` bắt giáo viên mở Windows Word chạy macro `Toggle TeX`), gây bất tiện cho người dùng.
- **Chuẩn đích đã triển khai trên nhánh `main`**:
  1. **Sinh trực tiếp đối tượng nhúng MathType 6.0–7.x chuẩn nhị phân (`ProgID="Equation.DSMT4"`)** ngay trên máy chủ Linux (**Debian 13**) bằng TypeScript/Bun thuần (không cần Windows, không cần Wine, tốc độ `< 0.2 giây / đề`).
  2. **Hiển thị & Kết xuất PDF sắc nét trên Debian 13 qua LibreOffice (`soffice --headless`)** nhờ cài bộ **23 phông chữ `.ttf` gốc của MathType 6.9d** (`MT Extra`, `Symbol Tiger`, `Euclid`, `Euclid Symbol`, `Euclid Extra`, `Euclid Math One`, `Euclid Math Two`, `Euclid Fraktur`, `Fences`...) kết hợp ánh xạ Fontconfig `65-mathtype.conf` và ảnh xem trước **Vector WMF 2304 dpi** nhúng bản ghi `AppsMFCC`.
  3. **Mở & Chỉnh sửa hai chiều 100% trên Microsoft Word + MathType (Windows/macOS)**: Giáo viên mở file `.docx` thấy ngay công thức sắc nét đúng đường cơ sở (`<w:position>` + `MFCOMMENT MathType`), **nhấp đúp chuột vào bất kỳ công thức nào** sẽ mở ngay cửa sổ MathType để sửa trực tiếp.
  4. **Chuyển đổi hai chiều mọi file `.docx` / `.tex` có sẵn**: Bất kỳ file `.docx` nào chứa công thức Word Equation (`OMML`) hoặc mã TeX (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`, kể cả công thức bị Word tách vụn qua nhiều thẻ `<w:r>`) đều chuyển sạch sang `Equation.DSMT4` qua giao diện Web, CLI `mathtype-docx`, hoặc HTTP API `/api/mathtype/*`.

## 2. Bản đồ Kiến trúc Tệp trong `hoc-toan-web`

Khi đọc, bảo trì hoặc mở rộng tính năng liên quan đến Word / MathType, Muse AI cần nắm rõ vai trò của từng tệp sau:

| Đường dẫn tệp trong Repo | Vai trò kỹ thuật |
| :--- | :--- |
| `server/src/mtef.ts` | Bộ mã hoá cây MathML sang luồng nhị phân **MTEF v5**, trình đóng gói **MS-CFB OLE2 4 luồng** (`\x01Ole`, `\x01CompObj`, `\x03ObjInfo`, `Equation Native` với CLSID `{0002CE03-0000-0000-C000-000000000046}`), hàm giải mã `extractMtefFromOle` và bộ kiểm định nhị phân đệ quy `validateMtefV5`. |
| `server/src/wmf.ts` | Bộ chuyển đổi SVG đường cong của MathJax sang **Aldus Placeable Windows Metafile (`image/x-wmf`, 2304 dpi = 32 đơn vị/pt)** dùng `META_POLYPOLYGON` (`ALTERNATE`), hỗ trợ `<svg>` lồng nhau cho `\overbrace`/`\overrightarrow`, nhúng `MFCOMMENT` căn đường cơ sở và `AppsMFCC` (`Design Science, Inc.\0` + MTEF v5), kèm hàm đọc ngược `extractMtefFromWmf`. |
| `server/src/vnGlyphPaths.ts` | Bảng 165 đường viền vector (hệ toạ độ 1000-em trích xuất từ `LiberationSerif-Regular.ttf` tương thích metric `Times New Roman`) cho toàn bộ **134 chữ cái tiếng Việt có dấu** (`à..ỹ`, `À..Ỹ`, `đ`, `Đ`) để vẽ trực tiếp chữ Việt bên trong `\text{...}` lên ảnh Vector WMF. |
| `server/src/docx.ts` | `ExamWordBuilder`, `texFormulaToMathtypeParts`, `buildMathtypeObjectRunXml`, chuẩn hoá macro Toán THPT Việt Nam (`\heva`, `\hoac`, `\wideparen`), tự thu phóng công thức rộng tối đa `495pt` vừa khung giấy A4, xuất `<w:object>` chuẩn `Equation.DSMT4`. |
| `server/src/docxMathtypeConvert.ts` | Giải nén/đóng gói `.docx` thuần `node:zlib` (`unzipDocx`, `zipDocx`), trình dịch ngược cây XML `OMML -> LaTeX` (`ommlXmlToTex`), trình gom và chuyển `$...$` bị cắt vụn qua nhiều `<w:r>`, hàm `inspectDocxFormulas`, `convertDocxToMathtype`, `convertTexDocumentToMathtypeDocx`. |
| `server/src/standalone/mathtypeApi.ts` | Cụm HTTP API `/api/mathtype/status`, `/api/mathtype/inspect`, `/api/mathtype/convert-docx`, `/api/mathtype/tex-to-docx` và hàm kết xuất PDF cô lập profile `renderDocxToPdfViaLibreOffice`. |
| `server/src/standalone/server.ts` | Gắn tuyến `/api/mathtype/*` vào máy chủ Bun standalone (xác thực qua phiên Owner/Giáo viên hoặc header `X-API-Key`). |
| `server/src/actions.ts` | Action `exportExamWord` đặt mặc định `format: "mathtype"` (vẫn giữ `"omml"` và `"tex"`). |
| `client/src/QuestionBank.tsx` | Các nút **`Word (MathType)`** và **`Word (MathType) kèm đáp án`** trên từng thẻ đề đã tạo. |
| `client/src/DocxShufflePanel.tsx` | Hộp công cụ **Chuẩn hoá công thức sang Word MathType (.docx)** ngay đầu trang Trộn đề Word & LaTeX. |
| `scripts/mathtype-cli.ts` | Công cụ dòng lệnh `mathtype-docx` (`inspect`, `convert`, `tex2docx`, `selftest`). |
| `scripts/install-mathtype-debian13.sh` | Kịch bản cài đặt tự động LibreOffice + 23 font `.ttf` MathType 6.9d + `65-mathtype.conf` + lệnh toàn cục `/usr/local/bin/mathtype-docx` trên Debian 13. |
| `server/src/mathtype.test.ts` | Bộ kiểm thử tự động >180 công thức thuộc 16 miền Toán học, khứ hồi `OMML/TeX -> MathType`, luồng FAT lớn `>= 4096B` và HTTP API `/api/mathtype/*`. |

## 3. Quy trình Cài đặt & Triển khai trên Máy chủ Debian 13 (Nhiệm vụ thực thi cho Muse AI)

Khi người dùng yêu cầu Muse AI triển khai hoặc cập nhật lên máy chủ **Debian 13**, Muse AI hãy thực hiện tuần tự 6 bước dưới đây:

### Bước 1: Kéo mã nguồn mới nhất từ nhánh `main` trên GitHub

```bash
cd /duong/dan/toi/hoc-toan-web
git fetch origin main
git pull --ff-only origin main
```

### Bước 2: Chạy bộ cài đặt tự động LibreOffice & 23 Phông chữ MathType 6.9d

Bộ cài tự động cài `libreoffice-writer-nogui` + `libreoffice-math-nogui`, tải và trích xuất đúng 23 tệp `.ttf` từ gói Google Drive `15vGrluEEQT2RO-Eze4FJRMi7UeVcU5tO` (hoặc nhận từ `--fonts-dir` nếu đã giải nén sẵn), tạo `/etc/fonts/conf.d/65-mathtype.conf`, nạp `fc-cache`, gắn `/usr/local/bin/mathtype-docx` và chạy `selftest`:

```bash
chmod +x scripts/install-mathtype-debian13.sh
sudo bash scripts/install-mathtype-debian13.sh
```

*(Nếu trên máy chủ đã có sẵn thư mục `mathtype-fonts/` chứa 23 tệp `.ttf` hoặc tệp `Mathtype 6.9d.rar`, truyền `--fonts-dir /duong/dan/mathtype-fonts` hoặc `--archive "/duong/dan/Mathtype 6.9d.rar"` để cài ngoại tuyến tức thì).*

### Bước 3: Chạy Kiểm tra Kiểu (Typecheck), Kiểm thử Tự động & Build Frontend

```bash
bun run typecheck
bun test server/src/mathtype.test.ts
bun run build:client
```

Yêu cầu bắt buộc trước khi khởi động lại dịch vụ:
- `bun run typecheck` thoát với mã `0` (không có lỗi trên cả `client/tsconfig.json` lẫn `server/tsconfig.json`).
- `bun test server/src/mathtype.test.ts` đạt **5/5 pass, 0 fail**.
- `bun run build:client` xuất đủ gói tĩnh vào `client/dist`.

### Bước 4: Cấu hình Khóa `MATHTYPE_API_KEY` cho kết nối Web / Dịch vụ vệ tinh

Trong tệp cấu hình môi trường của tiến trình `hoc-toan-web` (ví dụ `/etc/systemd/system/hoc-toan-web.service` hoặc tệp `.env` vận hành), bổ sung biến `MATHTYPE_API_KEY` (nếu chưa đặt, hệ thống mặc định dùng chung `TRONDE_API_KEY` khi biến này khác rỗng):

```ini
Environment="MATHTYPE_API_KEY=thay-bang-chuoi-bi-mat-32-ky-tu-tro-len"
```

Sau đó nạp lại và khởi động lại tiến trình:

```bash
sudo systemctl daemon-reload
sudo systemctl restart hoc-toan-web
```

### Bước 5: Kiểm định Sức khỏe Đầu-Cuối sau khi Lên sóng

Muse AI chạy lệnh sau để xác nhận máy chủ nhận đủ LibreOffice và đủ 8 họ phông chữ cốt lõi của MathType 6.9d:

```bash
curl -sS http://127.0.0.1:3000/api/mathtype/status \
  -H "X-API-Key: $MATHTYPE_API_KEY"
```

Kết quả chuẩn phải có:
- `"ok": true`
- `"engine": "Equation.DSMT4"`
- `"libreofficeAvailable": true`
- `"mathtypeFontsInstalled": true`
- `"missingFontFamilies": []`

## 4. Hướng dẫn Muse AI Kết nối từ Web khác hoặc Backend khác tới Máy chủ Xuất Word MathType

Khi người dùng yêu cầu Muse AI nối thêm một trang web khác, một công cụ Python/FastAPI (`tron-de-api`), PHP, hay Node.js trên server để xuất ra file Word có công thức MathType, Muse AI sử dụng trực tiếp 3 API dưới đây:

### 4.1. Chuyển đổi một file `.docx` (đang chứa Word Equation OMML hoặc mã TeX `$...$`) sang `.docx` MathType thật

- **Trả trực tiếp file nhị phân `.docx` (`?download=1`)**:

```python
import requests

resp = requests.post(
    "http://127.0.0.1:3000/api/mathtype/convert-docx?download=1",
    headers={"X-API-Key": MATHTYPE_API_KEY},
    files={"file": ("de-goc.docx", open("de-goc.docx", "rb"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    timeout=60,
)
resp.raise_for_status()
with open("de-mathtype.docx", "wb") as f:
    f.write(resp.content)
print("Tổng số công thức MathType:", resp.headers.get("x-mathtype-total"))
```

- **Trả JSON chứa cả `docxBase64` và bản xem trước `pdfBase64` (kết xuất qua LibreOffice)**:

```bash
curl -sS -X POST "http://127.0.0.1:3000/api/mathtype/convert-docx" \
  -H "X-API-Key: $MATHTYPE_API_KEY" \
  -F "file=@de-goc.docx" \
  -F "render_pdf=1"
```

### 4.2. Sinh trực tiếp file Word MathType (`.docx`) từ chuỗi nguồn LaTeX (`.tex`)

```typescript
const res = await fetch("http://127.0.0.1:3000/api/mathtype/tex-to-docx?download=1", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-API-Key": process.env.MATHTYPE_API_KEY ?? "",
  },
  body: JSON.stringify({
    title: "Đề kiểm tra Giải tích 12",
    filename: "de-giai-tich-12.docx",
    tex: "Câu 1. Tính $$I = \\int_0^{\\pi/2} \\frac{\\sin x}{1 + \\cos^2 x}\\,dx$$ và giải hệ $$\\heva{2x + y = 5 \\\\ x^2 - y = 3}$$",
  }),
});
const docxBuffer = Buffer.from(await res.arrayBuffer());
```

### 4.3. Gọi trực tiếp hàm TypeScript nội bộ bên trong kho `hoc-toan-web`

Nếu tính năng mới nằm ngay trong `hoc-toan-web/server/src/`:
- Xuất đề thi cấu trúc 3 phần (Trắc nghiệm, Đúng/Sai, Trả lời ngắn): dùng `new ExamWordBuilder(providedTikz, "mathtype")` từ `server/src/docx.ts`.
- Nâng cấp một buffer `.docx` bất kỳ sang MathType: gọi `convertDocxToMathtype(docxBytes)` từ `server/src/docxMathtypeConvert.ts`.
- Dựng `.docx` tự do từ nội dung văn bản pha TeX: gọi `convertTexDocumentToMathtypeDocx({ texSource, title })` từ `server/src/docxMathtypeConvert.ts`.

## 5. Các Bất biến Nhị phân Tuyệt đối Không được Phá vỡ (Guardrails cho Muse AI)

Nếu sau này Muse AI chỉnh sửa `server/src/mtef.ts`, `server/src/wmf.ts` hoặc `server/src/docx.ts`, **bắt buộc giữ nguyên 6 bất biến nhị phân** sau (đã đối chiếu từng byte với MathType 6.9d):

1. **Không đổi `ProgID` hay `CLSID`**: Luôn giữ `ProgID="Equation.DSMT4"` và CLSID `Root Entry` là `{0002CE03-0000-0000-C000-000000000046}` (`03 ce 02 00 00 00 00 00 c0 00 00 00 00 00 00 46`) kèm đủ 4 luồng OLE2 (`\x01Ole`, `\x01CompObj`, `\x03ObjInfo`, `Equation Native`). Không độn byte `0x00` giả vào sau luồng `Equation Native`.
2. **Mọi ký tự co giãn trong template phải mang `typeface = fnEXPAND` (`22`, tức `0x80 | 22 = 0x96`)**: Bao gồm ngoặc đơn/vuông/nhọn/trị tuyệt đối/chuẩn/góc/sàn/trần trong `tmPAREN..tmINTERVAL`, dấu mũ/cung/vector trong `HatBoxClass` (`tmVEC..tmARC`), mũi tên trong `tmARROW` và ngoặc ngang trong `tmHBRACE`/`tmHBRACK`.
3. **Thứ tự khe của `BigOpBoxClass` (`tmINTEG = 15 .. tmSUMOP = 22`) và `LimBoxClass` (`tmLIM = 23`)**:
   - `BigOpBoxClass`: `[main_slot, SIZE_SUB + lower_slot, upper_slot, SIZE_SYM + operator_char, END, SIZE_FULL]` và bit variation cận nằm ở nibble cao (`0x10` = cận dưới, `0x20` = cận trên, `0x40` = đặt cận trên/dưới kiểu tổng).
   - `LimBoxClass`: `[main_slot, SIZE_SUB + lower_slot, upper_slot, END, SIZE_FULL]`.
4. **Hệ phương trình 1 cột trong `tmBRACE` / `tmBRACK`**: Viết bản ghi `PILE` trực tiếp làm subobject của `TMPL` (không bọc thêm một `LINE` ngoài `PILE`), kết thúc bằng `END` (của `PILE`), tiếp theo là `CHAR(TF_EXPAND, '{' hoặc '[')`, rồi `END` (của `TMPL`).
5. **Mã hoá 2-byte `variation` trong `tmplHeader`**: Khi `variation >= 0x80`, byte đầu là `(variation & 0x7f) | 0x80` và byte thứ hai là `(variation >> 8) & 0xff` (bit `7` của `variation` nằm ở bit `0` của `tvINT_LOOP = 0x0080` theo đúng mã đọc `(b1 & 0x7F) | (b2 << 8)` của MathType).
6. **Luôn chạy `bun test server/src/mathtype.test.ts` và `mathtype-docx selftest`** sau mọi chỉnh sửa; mọi đối tượng OLE và WMF sinh ra đều phải vượt qua `validateMtefV5`.

## 6. Mẫu Câu lệnh Giao việc Nhanh cho Muse AI (Copy-Paste Prompt)

Người dùng có thể dán trực tiếp đoạn lệnh sau cho Muse AI:

```text
Hãy đọc kỹ file docs/huong-dan-muse-ai-mathtype.md trong repo hoc-toan-web rồi thực hiện trọn vẹn:
1. Kéo nhánh main mới nhất từ GitHub trandong878857-sudo/hoc-toan-web về máy chủ Debian 13.
2. Chạy sudo bash scripts/install-mathtype-debian13.sh để cài đủ LibreOffice, bộ 23 font gốc MathType 6.9d, cấu hình 65-mathtype.conf và lệnh mathtype-docx.
3. Chạy bun run typecheck, bun test server/src/mathtype.test.ts và bun run build:client.
4. Cấu hình MATHTYPE_API_KEY cho dịch vụ hoc-toan-web, khởi động lại server và kiểm tra GET /api/mathtype/status cùng lệnh mathtype-docx selftest đảm bảo mathtypeFontsInstalled=true và libreofficeAvailable=true.
```
