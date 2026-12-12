# CLI `ht` — chạy app Học Toán Online bằng lệnh

`ht` là lớp vỏ dòng lệnh cho app Học Toán Online (hocgihocdi.online). Mọi nút
bấm trên giao diện web đều gọi `POST /actions {action, args}` nên CLI chỉ gửi
đúng các lệnh đó — kết quả giống hệt làm trên web, không sửa dữ liệu qua DB.

## Cài đặt (chạy 1 lần trên debian-2)

```sh
bash ~/ht-cli/deploy-cli.sh   # từ máy này (VM của Baxter): copy cli/ lên debian-2,
                              # tạo lệnh `ht`, kiểm tra chạy được
```

Script sẽ: copy thư mục `cli/` lên `/home/lap/ht-cli/`, tạo symlink
`/home/lap/bin/ht` (nếu `~/bin` có trong PATH thì gõ `ht` là chạy; nếu không,
README in ra đường dẫn đầy đủ để gọi: `/home/lap/ht-cli/ht.mjs`).
Yêu cầu trên debian-2: có `node` (>= 18) hoặc `bun` — máy đã có sẵn Node 20.

## Chạy lần đầu (Alpha tự làm)

```sh
ht dang-nhap
```

Gõ mật khẩu owner khi được hỏi (chữ không hiện ra màn hình). CLI lưu phiên
đăng nhập vào `~/.ht-cli-session` (chmod 600, hạn 30 ngày) — mật khẩu KHÔNG
được lưu, KHÔNG in ra log. Từ đó các lệnh chạy được mà không cần nhập
lại mật khẩu. Hết hạn thì chạy lại `ht dang-nhap`.

## Lệnh

| Lệnh | Làm gì |
|---|---|
| `ht --help` | Liệt kê tất cả lệnh + ví dụ |
| `ht dang-nhap` / `ht dang-xuat` | Đăng nhập / đăng xuất owner |
| `ht tron-de --ma-tran <id> [--so-ma N] [--ma-dau N] [--xuat-ban]` | Sinh/trộn đề từ ma trận |
| `ht liet-ke-de` | Liệt kê ma trận + đề đã tạo |
| `ht xem-de <id\|mã-đề> [--dap-an]` | Xem nội dung đề (thêm `--dap-an` để in đáp án) |
| `ht doi-cau --de <id\|mã-đề> --cau <vị-trí> [--tim <từ-khóa>]` | Liệt kê câu phù hợp để đổi |
| `ht doi-cau --de ... --cau ... --chon <id-câu-ngân-hàng>` | Đổi sang đúng câu đã chọn |
| `ht doi-cau --de ... --cau ... --ngau-nhien` | Bốc ngẫu nhiên một câu để đổi ngay |
| `ht tao-link-thi --de <id\|mã-đề> [tùy chọn]` | Tạo link thi `/thi/<token>` |
| `ht ket-qua-link <token-hoặc-id-link>` | Xem bảng kết quả của một link thi |
| `ht goi <tên-action> [--json '{...}']` | Gọi thẳng một action bất kỳ |

Ví dụ:

```sh
ht tron-de --ma-tran 5 --so-ma 3
ht xem-de 821 --dap-an
ht doi-cau --de 821 --cau 3 --ngau-nhien
ht tao-link-thi --de 821 --doi-tuong registered
ht ket-qua-link 4afd76918d8dfc24f903b2ce0b815c099a3b
ht goi listQuestionBank --json '{"search":"","limit":0,"offset":0}'
```

Tùy chọn của `tao-link-thi`: `--mat-khau X`, `--mo <ISO>`, `--dong <ISO>`,
`--gioi-han-chuyen-tab N`, `--doi-tuong open|registered`,
`--khong-tron-cau`, `--khong-tron-dap-an`, `--khong-giam-sat-tab`,
`--an-dap-an`, `--an-cau-sai`, `--ket-qua immediate|after_close|never`.
Mặc định: trộn câu + đáp án, giám sát chuyển tab, ai cũng vào được.

## Biến môi trường

- `HT_BASE` — địa chỉ server. Mặc định `http://localhost:3000` (chạy trên
  debian-2). Đặt `HT_BASE=https://hocgihocdi.online` để gọi qua mạng.
- `HT_OWNER_PASSWORD` — chỉ dùng khi chạy không có terminal (dự phòng cho
  `ht dang-nhap`). Không gõ trực tiếp vào lịch sử lệnh.

## Ghi chú an toàn

- CLI không bao giờ in mật khẩu hay session token ra màn hình/log.
- Mọi thay đổi đi qua action của app; CLI không đọc/ghi `app.db` trực tiếp.
- `ht tao-link-thi` tạo link thật trên dữ liệu thật — kiểm tra kỹ mã đề
  trước khi chạy.
