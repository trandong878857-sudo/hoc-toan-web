# Dọn khối đề chung thừa trong lời giải câu nguồn — Biên bản kiểm chứng (08/12/2026 ~16:35)

## Đã dọn (ghi thật lúc ~16:30 08/12/2026, sau checkpoint WAL, `foreign_key_check` trống trước/sau)
- **43 câu thư viện** (`library_exam_questions`) + **27 câu ngân hàng** (`bank_questions`).
- Phạm vi: các nhóm đề chung trong `scripts/shared-stem-map.json` (43 file, 640 câu, 209 nhóm, 201 nhóm khớp DB).
- Quy tắc: chỉ xóa khi khớp chính xác khối đề chung (tiêu đề + nội dung) và nhóm đã có `shared_stem_tex` đúng; sau khi xóa lời giải còn ≥ 10 ký tự; không đụng `shared_stem_tex`.

## Kiểm chứng (DB live + API)
- Script: `scripts/verify-stem-cleanup.mjs` — **31 PASS, 1 FAIL** (FAIL là kỳ vọng đếm toàn cục của script quá hẹp, xem mục dưới).
- Câu 71 (lib 2337, bank #322): hết khối 72–74, còn "Chọn D." + lời giải log, `shared_stem_tex` rỗng.
- Câu 72/73/74 (lib 2338–2340, bank #323–325): `shared_stem_tex` giữ nguyên "Cho hàm số $y = x^3 + x^2 + mx + 1$."
- Câu 74 (lib 2340, bank #325): hết khối 75–76, còn "Chọn A."; Câu 75/76 giữ `shared_stem_tex` (câu lạc bộ bóng đá/bóng rổ).
- Câu 117 (lib 2383): hết khối 118–120, còn "**Chọn A.**" ở cuối.
- Câu 20 (lib 2286): đoạn bia Văn Miếu còn đúng 1 lần (chưa xóa — nhóm 21–25 chưa có đề chung). Câu 21 (lib 2287) `shared_stem_tex` vẫn rỗng.
- API `POST /actions getExamLibraryItem {id: 41}` (không cần auth): đề "ĐGNL KTTTL5 DACT" published, 120 câu; Câu 72–74 stem = "Cho hàm số…", Câu 75–76 stem = "Lớp $10\text{Bhp}$…", Câu 71/20/21 stem rỗng.
- Idempotent: chạy lại dry-run sau khi ghi → **0 câu** (lời giải 0, đề bài 0), `foreign_key_check` trống.

## Còn lại: 3 khối trùng thật (lệch vị trí dấu `*`/`**`, để duyệt tay)
- KTTTL4 nhóm 103–105, câu nguồn 102: lib 2848, bank #185 — dấu `*` sai trong chú thích hình ("*Hình 1. Giản đồ pha của hợp kim *$…$").
- KTTTL4 nhóm 109–111, câu nguồn 108: lib 2854, không có bank — `**` đặt khác quanh công thức toán.
- KTTTL5 nhóm 103–105, câu nguồn 102: lib 2368, không có bank — dấu `*` sai trong chú thích hình.

## Phát hiện thêm (giải thích FAIL đếm toàn cục): 86 khối chỉ xuất hiện 1 lần, KHÔNG phải trùng
- Toàn cục còn 89 câu thư viện + 67 câu ngân hàng chứa dòng tiêu đề đề chung trong lời giải. Phân tích từng câu: chỉ 3 câu trên là trùng thật (câu sau đã có `shared_stem_tex`); **86 câu còn lại là khối đề chung chỉ tồn tại trong lời giải câu nguồn, nhóm chưa có `shared_stem_tex`** — tức hiển thị 1 lần nhưng sai vị trí (cuối thẻ câu trước thay vì tiêu đề nhóm).
- Nguyên nhân: tiêu đề dạng **"Dựa vào thông tin dưới đây để trả lời từ câu X đến câu Y"** (không có "các câu hỏi", có/không có dấu `:`) không khớp mẫu nhận diện của bộ tách (`SHARED_STEM_HEADER_PATTERN`), nên các nhóm này không vào bản đồ, không được backfill.
- Phân bố: DeOnTap L2, L3, L6, L7, L8, L9, L10, L11, L12, L14, L15; KTTTL3, KTTTL5 — gồm nhóm đọc hiểu 18–30 (vd 21–25, 26–30) và nhiều nhóm Toán/Logic 68–102.
- **Không xóa 86 khối này** (xóa sẽ mất đề chung vì nhóm chưa có `shared_stem_tex`).
- Follow-up: (1) mở rộng mẫu nhận diện tiêu đề (thêm dạng "trả lời từ câu X đến câu Y" và dạng có `:`), (2) build lại `shared-stem-map.json` + backfill `shared_stem_tex` cho các nhóm này, (3) chạy lại `clean-stem-residue.mjs` để dọn. Cần quyết trước khi làm (đụng bộ tách + trường `shared_stem_tex`).

## Khoảng trống khác
- Đề DeOnTap L1 không có trong DB (chỉ có L2–L15); 8 nhóm của L1 trong bản đồ không khớp được đề.
- 1 khối không chắc: DeOnTap L2 khoảng 88–90 ("Không tìm thấy câu nào trong khoảng").

---

# Follow-up: mở rộng mẫu + điền nốt 86 nhóm + L2 78–80 + 3 nhóm lệch dấu (08/12/2026, sau biên bản 16:35)

Alpha đã gật làm nốt 86 câu (16:49) và điền đoạn văn DeOnTap L2 cho Q78–80 (16:50). Đã làm xong, đã deploy, đã kiểm chứng.

## 1. Mở rộng mẫu nhận diện (`SHARED_STEM_HEADER_PATTERN`, `server/src/actions.ts`)
- Thêm dạng **"Dựa vào thông tin dưới đây để trả lời từ câu X đến câu Y"** (không có "các câu hỏi", có/không có dấu `:`).
- Thêm dạng **"Dựa vào dữ kiện dưới đây để trả lời các câu hỏi từ X đến Y"** (nhóm KTTTL5 103–105).
- Thêm `stripHeaderPunct`: gỡ dấu `.` cuối dòng tiêu đề (vd "...đến câu 30." — KTTTL3 nhóm 26–30, stem từng bắt đầu bằng "." thừa).
- Thêm `stripTrailingPlaceholders`: gỡ dòng giữ chỗ "(Chưa có đáp án/lời giải trong file gốc.)" / "**Lời giải chi tiết:** (Chưa có ...)" ở cuối đề chung (L15 nhóm 21–25, L6 nhóm 26–30 — stem trong bản đồ từng dính dòng này).
- Test `server/src/texSplit.test.ts`: **91 pass, 0 fail** (thêm 4 test: dạng mới, dạng có `:`, dấu `.` cuối tiêu đề, dòng giữ chỗ). 8 dòng tiêu đề cũ vẫn khớp, 0 dòng bị mất.
- **Đã deploy** lên debian-2 (rsync không `--delete`, checkpoint WAL trước, `docker compose up -d --build`, `/healthz` `{ok:true}`, container healthy). Bundle client không đổi (`index-nk92eyjw.js`) vì chỉ sửa server; đã kiểm container có đúng code mới (`stripTrailingPlaceholders`, mẫu mới, map 925 stems).

## 2. Bản đồ mới (`scripts/shared-stem-map.json` + `scripts/shared-stem-remaps.json`)
- 43 file, **640 → 925 câu có đề chung (+285, −0)**, **0 khối không chắc** (trước là 1). Đối chiếu từng file: không stem cũ nào bị đổi nội dung hay bị xóa; chỉ thêm mới. Không stem mới nào ngắn hơn 15 ký tự.
- Remap L2 (Alpha gật): tiêu đề ghi 88–90 → câu 78–80, ghi trong `shared-stem-remaps.json` kèm lý do; stem mang `headerRange=[88,90]`, `uncertain: []`.
- File `.tex` Bộ 8–11 có **0** tiêu đề đề chung → không có gì để backfill cho Bộ 8–11.

## 3. Backfill (`apply-shared-stem-map.mjs --write`, sau checkpoint WAL)
- **285 câu thư viện + 191 câu ngân hàng** được điền (đã có sẵn đúng: 614 lib + 245 bank). Tổng sau backfill: **lib 899, bank 436** câu có đề chung.
- 0 conflict (đã có đề chung khác, giữ nguyên), 0 thiếu. Chỉ còn L1 không khớp đề (đã biết, xem dưới).

## 4. Dọn trùng (`clean-stem-residue.mjs`, dry-run trước rồi `--write`, `foreign_key_check` trống sau mỗi đợt)
- Đợt 1: **74 lib + 55 bank**. Đợt 3 (sau 2 sửa dưới): **13 lib + 11 bank**. Tổng follow-up: **87 lib + 66 bank** (cộng đợt đầu 43+27 → tổng cộng **130 lib + 93 bank** đã dọn).
- Sửa `normStem` trong clean script: thêm `normalizeListEnv` — chuẩn hoá môi trường danh sách y hệt bộ tách (itemize/enumerate/tasks/ex/center → xuống dòng, `\item` → "- "). Nguyên nhân: stem trong bản đồ đã qua bộ tách (dạng gạch đầu dòng) còn lời giải trong DB giữ TeX thô (itemize) nên 13 nhóm không khớp. Nhờ sửa này 11 nhóm khớp thêm (L10 94–96, L11 95–98, L12 91–94/95–98, L6 91–94/95–98, L7 91–94, L8 91–93/94–96, L9 91–93/94–96).
- Sửa 10 câu stem dính placeholder: script mới `fix-polluted-stems.mjs` — L15 Q21–25 + L6 Q26–30 (lib, 0 bank; đây là câu đọc hiểu, không có bank). Chỉ sửa khi stem hiện tại, sau khi gỡ dòng giữ chỗ ở cuối, khớp chính xác stem trong bản đồ mới (2610→2576 và 2211→2113 ký tự). Sau đó clean đợt 3 dọn được khối thừa ở câu nguồn (L15 Câu 20 lib 2646, L6 Câu 25 lib 1691).

## 5. Kiểm chứng (`scripts/verify-stem-cleanup.mjs`, đã cập nhật kỳ vọng mới): 43 PASS, 0 FAIL
- KTTTL5 Câu 20 (lib 2286) hết đoạn bia Văn Miếu trong lời giải; Câu 21 (lib 2287) có stem Văn Miếu; Câu 25 (lib 2291) hết đoạn 26–30; Câu 26 (lib 2292) có stem "Tim tôi động một cái...".
- L2 Câu 77 (lib 858) hết đoạn FTA 2023; Câu 78–80 (lib 859–861) có stem hội nhập 2023.
- 3 nhóm lệch dấu `*` đã dọn sạch: lib 2848 (+ bank #185), lib 2854, lib 2368.
- Các kiểm cũ (Câu 71–76, Câu 117) vẫn đạt. Tổng lib có stem 899, bank 436 (đúng kỳ vọng).

## 6. Còn lại (đã biết, để duyệt sau — KHÔNG tự đoán)
- **7 nhóm variant không vào bản đồ**: tiêu đề + đoạn văn nằm lẫn trong **phương án cuối của câu trước** (lỗi định dạng file `.tex` gốc — `\choiceTwo{...}{...}{...}{...Dựa vào thông tin...}`), bộ tách chỉ quét lời giải + preamble nên không thấy: L11 26–30, L13 21–25, L13 26–30, L14 26–30, L15 26–30, KTTTL4 21–25, KTTTL4 26–30. Đoạn văn hiện hiển thị lẫn trong phương án của câu trước (sai vị trí). Cần sửa file `.tex` gốc hoặc duyệt tay.
- **L3 nhóm 18–20**: đã điền stem cho Q18–20, nhưng khối thừa còn ở cuối lời giải **Câu 15 (lib 876)** — đoạn văn đặt sớm vì Câu 16–17 cũng dùng đoạn đó; clean hiện chỉ kiểm câu nguồn start-1 (Câu 17). Cần mở rộng clean tìm lùi vài câu.
- **L3 Câu 56 (lib 917) + bank #831**: tiêu đề "Dựa vào thông tin dưới đây để trả lời câu hỏi." **không có khoảng câu** (nhóm Q57–58 mồ côi — lỗi A2 kiểm toán VACT). Chờ Alpha quyết, không tự gắn.
- **Dòng giống tiêu đề KHÔNG đưa vào mẫu**: "(Thí sinh trả lời từ câu 1 đến câu 12.)" trong các đề tốt nghiệp (DĐGVT 01–23) — đó là hướng dẫn phần thi (Phần I/II/III), không phải đề chung. Mẫu yêu cầu có "Dựa vào ... dưới đây để trả lời" nên không nhận nhầm.
- DeOnTap L1 vẫn không có trong DB (8 nhóm trong bản đồ không khớp được đề).

## 7. Script phụ mới (trong `scripts/`)
- `fix-polluted-stems.mjs` — sửa stem dính dòng giữ chỗ (chỉ khi gỡ dòng giữ chỗ xong khớp chính xác bản đồ).
- `diagnose-stem-location.mjs`, `diagnose-stem-diff.mjs` — chẩn đoán vị trí / lệch nội dung stem (chỉ đọc).
- `shared-stem-remaps.json` — quyết định remap tay của Alpha (L2 88–90 → 78–80).
