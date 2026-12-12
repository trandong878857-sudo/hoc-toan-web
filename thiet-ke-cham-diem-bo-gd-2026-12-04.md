# Thiết kế đổi luật chấm sang thang Bộ GD (AUD-04 + AUD-05)

- **Ngày:** 04/12/2026
- **Nguồn:** báo cáo kiểm toán `audit-logic-2026-12-04.md` (AUD-04, AUD-05)
- **Trạng thái:** BẢN THIẾT KẾ — chờ Alpha chốt rồi mới làm. Chưa sửa code, chưa migration.

## 1. Vấn đề hiện tại

Mọi câu khách quan đang tính bằng nhau: `điểm = round(1000 × số câu đúng / số câu khách quan)`, tổng luôn 1000 (= 10,0).

**Ví dụ cụ thể** (đề 12 TN + 2 Đ/S + 6 TLN; học sinh đúng hết 12 TN, đúng trọn 1 câu Đ/S, sai hết 6 TLN):
- Đúng theo thang Bộ GD: 12×0,25 + 1×1,0 + 0 = **4,0 điểm**.
- Code hiện tại: 13/20 câu đúng → **6,50 điểm**.

Câu Đ/S (đáng 1,0) đang bị tính ngang một câu TN (0,25). Và câu Đ/S đúng 3/4 ý vẫn **0 điểm** (chấm tất-hoặc-không).

## 2. Thang điểm Bộ GD áp dụng

| Phần | Loại câu | Điểm mỗi câu |
|---|---|---|
| Phần I | Trắc nghiệm nhiều lựa chọn | **0,25** nếu chọn đúng, 0 nếu sai/trống |
| Phần II | Đúng/Sai (4 ý) | **0,1** (1 ý đúng) / **0,25** (2 ý) / **0,5** (3 ý) / **1,0** (4 ý) |
| Phần III | Trả lời ngắn | **0,5** nếu đúng, 0 nếu sai/trống |
| Tự luận | — | Không chấm tự động (như hiện tại) |

**Tổng tối đa = tổng điểm tối đa của cấu trúc đề.** Đề chuẩn (12 TN + 4 Đ/S + 6 TLN) = 3,0 + 4,0 + 3,0 = **10,0**. Đề mẫu của app (12 TN + 2 Đ/S + 6 TLN) = 3,0 + 2,0 + 3,0 = **8,0** — tổng này hiện đúng như vậy, không ép về 10,0.

## 3. Thiết kế mới

### 3.1. Chấm theo điểm từng câu, không còn đúng/sai nhị phân

- `gradeShareRow` trả thêm **điểm từng câu** (vd `pointsHundredths`, `maxPointsHundredths`) bên cạnh `correct` (giữ lại `correct` để phân tích chỗ yếu và hiển thị đúng/sai từng câu không đổi).
  - TN: đúng → 25, sai/trống → 0 (tối đa 25).
  - Đ/S: đếm số ý đúng → 10 / 25 / 50 / 100 (tối đa 100).
  - TLN: đúng → 50, sai/trống → 0 (tối đa 50).
  - Tự luận: `correct = null`, không điểm (như hiện tại).
- `gradeShareAttempt`: `scoreHundredths = tổng điểm các câu`, `totalHundredths = tổng điểm tối đa của đề` (không còn cố định 1000).
- `submitGeneratedExam` (nộp trong app): áp cùng luật chấm.
- `computeExamReport` (chat báo cáo): cộng điểm từng câu thay vì đếm `correct === true`.
- Hiển thị: điểm hiện đúng dạng `score / total` (vd `6,50 / 8,00` hoặc `7,25 / 10,00`) — client đã chia `scoreHundredths / 100` và `totalHundredths / 100` nên không cần sửa cách hiện, chỉ sửa số liệu đầu vào.

### 3.2. Band điểm (proxy) phải dùng tỉ lệ, không dùng điểm tuyệt đối

`computeStudentWeakness` hiện lấy `score / 100` làm điểm band. Khi tổng đề không còn cố định 10,0 (vd đề 8,0), điểm tuyệt đối 6,5 không còn nghĩa là 6,5/10. **Đổi sang tỉ lệ:** `bandScore = scoreHundredths / totalHundredths × 10`. Phân tích chỗ yếu (bài nào sai nhiều) **không đổi** — vẫn dùng `correct` từng câu như hiện tại.

### 3.3. Phạm vi file thay đổi

- `server/src/actions.ts`: `gradeShareRow`, `gradeShareAttempt`, `submitGeneratedExam`, `computeExamReport`, `computeStudentWeakness` (phần band proxy), kiểu `ShareAttemptResultItem` + zod schema.
- `client/src/ExamLink.tsx` + `ExamLibrary.tsx`: chỉ kiểm tra lại chỗ hiện điểm (không đổi logic hiển thị nếu đã dùng `score/total`).
- Không đổi: `studentExamAnswers`, logic chỗ yếu, nhiệm vụ, gợi ý đề.

## 4. Dữ liệu cũ — điểm đã lưu xử lý thế nào

Đây là phần cần Alpha chốt (mục 5).

**Bài nộp qua link** (`examAttemptAnswers` lưu `selectedValue` gốc từng câu — vd Đ/S lưu đủ 4 lựa chọn "Đ,S,Đ,Đ"):
→ **Chấm lại được hoàn toàn** theo thang mới. Có thể chạy một script migration chấm lại toàn bộ lượt đã nộp qua link và cập nhật `scoreHundredths`/`totalHundredths`/`resultsJson`.

**Bài nộp trong app** (`studentExamAnswers` chỉ lưu `correct: true/false` từng câu, không lưu lựa chọn gốc):
→ **Không chấm lại được câu Đ/S** (chỉ biết đúng-trọn hay không, không biết đúng mấy ý). TN và TLN thì suy ra được (đúng → 0,25 / 0,5; sai → 0). Nên điểm cũ trong app không thể sửa chính xác cho câu Đ/S.

**Phương án đề xuất (mặc định):**
- **(C) Chỉ áp thang mới cho lượt nộp mới; điểm cũ giữ nguyên.** Đơn giản nhất, không đụng dữ liệu đã lưu, không rủi ro. Nhược điểm: điểm cũ và điểm mới không so sánh ngang nhau trong báo cáo (lượt cũ tính theo luật cũ, lượt mới theo thang Bộ GD).
- (A) Chấm lại lượt qua link + để nguyên lượt trong app: điểm link cũ được sửa đúng, nhưng hai nguồn vẫn lệch nhau.
- (B) Chấm lại hết những gì chấm lại được, đánh dấu lượt không chấm lại được: phức tạp nhất, cần thêm cờ "điểm theo luật cũ" trong báo cáo.

## 5. Cần Alpha chốt

1. **Tổng điểm hiển thị:** giữ điểm thô theo cấu trúc đề (vd `6,50 / 8,00`) hay quy về thang 10 (vd `8,13 / 10,00`)? Đề xuất: **giữ điểm thô** — đúng thang Bộ GD, học sinh thấy rõ đề này tối đa bao nhiêu.
2. **Điểm cũ:** chọn phương án (A), (B) hay **(C)** ở mục 4? Đề xuất: **(C)** — chỉ áp cho lượt mới.
3. **Câu Đ/S bỏ trống 1 ý:** tính 0 cho ý đó (các ý còn lại vẫn tính) — khớp luật Bộ GD. Đồng ý chứ?
4. **Đề không theo cấu trúc chuẩn** (vd đề chỉ có TN, hoặc số câu Đ/S khác 4): vẫn áp cùng đơn giá từng loại câu, tổng = tổng điểm tối đa thực tế. Đồng ý chứ?

## 6. Rủi ro / lưu ý

- Điểm của học sinh **sẽ thay đổi** so với trước cho cùng một bài làm (thường thấp hơn khi sai nhiều câu Đ/S từng ý, vì trước đây Đ/S đúng-trọn mới có điểm nhưng tính ngang TN). Nên báo trước cho học sinh/giáo viên khi áp dụng.
- Báo cáo cũ (chat "Báo cáo kết quả đề…") trộn lượt cũ + lượt mới sẽ không đồng nhất nếu chọn phương án (C).
- Không cần migration DB cho luật chấm mới (chỉ thêm trường điểm vào kết quả từng câu trong code + `resultsJson`); chỉ cần migration/script riêng nếu chọn chấm lại điểm cũ.
