# Hướng dẫn cài đặt & kết nối xuất Word MathType (`Equation.DSMT4`) trên Debian 13

Tài liệu này hướng dẫn cài đặt trọn bộ **MathType 6.9d + LibreOffice** trên máy chủ **Debian 13** và kết nối xuất/chuyển đổi file Word (`.docx`) chứa **đối tượng công thức MathType thật (`Equation.DSMT4`)** trên hệ thống **Học Gì Học Đi** (`hoc-toan-web`).

## 1. Kiến trúc hoạt động trên Debian 13 + LibreOffice & Microsoft Word

Thay vì xuất phương trình Word (`OMML`) hoặc mã TeX thô (`$...$` bắt người dùng chạy macro `Toggle TeX`), hệ thống sinh trực tiếp đối tượng nhúng **MathType 6.0–7.x chuẩn nhị phân (`Equation.DSMT4`)**:

1. **Vỏ OLE2 Compound File Binary 4 luồng chuẩn Microsoft/Design Science**:
   - `Root Entry` mang CLSID `{0002CE03-0000-0000-C000-000000000046}`
   - `\x01Ole` (20 byte), `\x01CompObj` (105 byte chứa định danh `"MathType 6.0 Equation"`, `"MathType EF"`, `"Equation.DSMT4"`), `\x03ObjInfo` (6 byte) và `Equation Native` (`EQNOLEFILEHDR` 28 byte + luồng **MTEF v5**).
2. **Ảnh xem trước Vector WMF 2304 dpi nhúng `AppsMFCC`**:
   - Mỗi công thức đi kèm một tệp ảnh Vector Windows Metafile (`image/x-wmf`) độ phân giải 2304 đơn vị/inch (32 đơn vị/pt), nhúng bản ghi `MFCOMMENT` căn đường cơ sở (`MathType\0\0`) và bản ghi `AppsMFCC` (`Design Science, Inc.\0` + toàn bộ luồng nhị phân MTEF v5), hỗ trợ trọn vẹn 134 ký tự tiếng Việt có dấu bên trong `\text{...}`.
3. **Tương thích hai chiều 100%**:
   - **Trên Windows / macOS (Microsoft Word + MathType 6.9d / 7.x)**: Mở file hiển thị tức thì đúng dòng cơ sở, **nhấp đúp chuột vào bất kỳ công thức nào** sẽ mở ngay cửa sổ MathType để chỉnh sửa trực tiếp (không cần chạy macro hay chuyển đổi).
   - **Trên Debian 13 (LibreOffice Writer / Headless PDF)**: Nhờ bộ 23 font gốc trích xuất từ `Mathtype 6.9d.rar` (`mtextra.ttf`, `Symbol Tiger.ttf`, `euclid*.ttf`, `eumat1*.ttf`, `eumat2*.ttf`, `eufrak*.ttf`, `fences.ttf`) và cấu hình `65-mathtype.conf`, LibreOffice mở, dàn trang và xuất PDF sắc nét mọi công thức MathType.

## 2. Cài đặt trên máy chủ Debian 13 (1 lệnh duy nhất)

Trên máy chủ Debian 13 đang chạy `hoc-toan-web`, mở terminal tại thư mục gốc của repo và chạy:

```bash
chmod +x scripts/install-mathtype-debian13.sh
sudo bash scripts/install-mathtype-debian13.sh
```

Nếu bạn đã giải nén gói `mathtype-debian13-hoc-toan-web.zip` (có sẵn thư mục `mathtype-fonts/` gồm đủ 23 tệp `.ttf` trích xuất từ `Mathtype 6.9d.rar`), bộ cài sẽ cài đặt **ngoại tuyến tức thì** không cần tải lại từ Google Drive:

```bash
sudo bash scripts/install-mathtype-debian13.sh --fonts-dir ./mathtype-fonts
```

Sau khi chạy xong, bộ cài tự động thực thi `mathtype-docx selftest` để kiểm định nhị phân OLE2 + MTEF v5 + WMF + kết xuất PDF qua LibreOffice.

## 3. Sử dụng trên Giao diện Web (`hocgihocdi.online`)

1. **Xuất đề thi trực tiếp ra Word MathType (`Ngân hàng câu hỏi`)**:
   - Trên mỗi thẻ đề thi đã tạo, bấm **`Word (MathType)`** hoặc **`Word (MathType) kèm đáp án`**.
   - Action `exportExamWord` nay đã đặt mặc định `format = "mathtype"` (vẫn giữ tuỳ chọn `Word (Equation)` và `Word (TeX + Toggle TeX)` khi cần).
2. **Chuyển đổi mọi file `.docx` có sẵn sang Word MathType (`Trộn đề Word`)**:
   - Mở mục **Trộn đề Word (.docx)** (`/tron-de`).
   - Tại hộp **Chuẩn hoá công thức sang Word MathType (.docx)** ở đầu trang, bấm **Chọn tệp .docx để chuyển sang MathType** (hoặc chuyển trực tiếp tệp đề đang nạp / tải từng mã đề đã trộn ở dạng **Đề in MathType (.docx)**).
   - Mọi công thức **Word Equation (`OMML`)** và mã **TeX (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`)** — kể cả công thức bị Word tách vụn qua nhiều thẻ `<w:r>` — đều được chuyển sạch thành đối tượng `Equation.DSMT4`, giữ nguyên 100% định dạng trang, bảng biểu, header/footer và hình vẽ.

## 4. Kết nối API từ dịch vụ / Web khác trên Server

Máy chủ `hoc-toan-web` cung cấp sẵn cụm HTTP API `/api/mathtype/*`.
Để gọi từ ứng dụng khác (Python, PHP, Node.js, cronjob...) mà không cần cookie trình duyệt, hãy đặt biến môi trường `MATHTYPE_API_KEY` cho tiến trình server (hoặc dùng chung `TRONDE_API_KEY`) và truyền header `X-API-Key`:

```bash
export MATHTYPE_API_KEY="khoa-bi-mat-cua-server"
```

### 4.1. Kiểm tra trạng thái Engine, Font MathType & LibreOffice

```bash
curl -sS https://hocgihocdi.online/api/mathtype/status \
  -H "X-API-Key: $MATHTYPE_API_KEY"
```

### 4.2. Chuyển đổi một file `.docx` (chứa Word Equation hoặc TeX) sang `.docx` MathType thật

- **Tải thẳng file `.docx` nhị phân về (`?download=1`)**:

```bash
curl -sS -X POST "https://hocgihocdi.online/api/mathtype/convert-docx?download=1" \
  -H "X-API-Key: $MATHTYPE_API_KEY" \
  -F "file=@de-goc-equation-hoac-tex.docx" \
  -o de-chuan-mathtype.docx
```

- **Nhận JSON kèm thống kê chi tiết & bản xem trước PDF từ LibreOffice (`render_pdf=1`)**:

```bash
curl -sS -X POST "https://hocgihocdi.online/api/mathtype/convert-docx" \
  -H "X-API-Key: $MATHTYPE_API_KEY" \
  -F "file=@de-goc.docx" \
  -F "render_pdf=1"
```

### 4.3. Xuất thẳng nội dung LaTeX (`.tex`) sang Word MathType (`.docx`)

```bash
curl -sS -X POST "https://hocgihocdi.online/api/mathtype/tex-to-docx?download=1" \
  -H "X-API-Key: $MATHTYPE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Đề kiểm tra Giải tích 12",
    "filename": "de-giai-tich-12.docx",
    "tex": "Câu 1. Tính tích phân $$I = \\int_0^{\\pi/2} \\frac{\\sin x}{1 + \\cos^2 x}\\,dx$$ và giải hệ $$\\heva{2x + y = 5 \\\\ x^2 - y = 3}$$"
  }' \
  -o de-giai-tich-12.docx
```

## 5. Sử dụng công cụ dòng lệnh (`mathtype-docx`) trên Debian 13

```bash
# Kiểm tra số lượng công thức MathType / OMML / TeX trong file Word bất kỳ
mathtype-docx inspect de-kiem-tra.docx

# Chuyển đổi sang MathType Equation.DSMT4 và xuất kèm bản in PDF qua LibreOffice
mathtype-docx convert de-kiem-tra.docx de-kiem-tra-mathtype.docx --pdf

# Chuyển file nguồn LaTeX (.tex) sang Word MathType (.docx)
mathtype-docx tex2docx de-thi.tex de-thi-mathtype.docx --title "Đề thi thử THPT" --pdf
```
