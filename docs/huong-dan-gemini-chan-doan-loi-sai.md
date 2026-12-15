# Hướng dẫn Gemini sinh chẩn đoán lỗi sai — gói toàn bộ câu hỏi

## Đầu vào
- `manifest.json`: tổng số câu, số lô, thống kê theo nguồn/dạng thức.
- `questions-0001.jsonl`, `questions-0002.jsonl`, ...: mỗi dòng là MỘT câu hỏi
  (`questionSource`, `questionId`, `questionType`, `promptTex`, `options`,
  `answerTex`, `explanationTex`, `sharedStemTex`, meta hiện có).
- Làm TỪNG LÔ một. Không gộp nhiều lô vào một file trả về.

## Đầu ra bắt buộc
Trả đúng một file `diagnoses-XXXX.jsonl` cho mỗi `questions-XXXX.jsonl`
(cùng số thứ tự), mỗi dòng một JSON, giữ nguyên thứ tự và giữ nguyên
`questionSource` + `questionId` + `questionType`. Không thêm/bớt dòng,
không sửa đề, đáp án hay lời giải.

Mẫu một dòng:
```json
{"questionSource":"bank","questionId":123,"questionType":"multiple_choice","formulaSummaryTex":"$x^2-a^2=(x-a)(x+a)$","diagnoses":[{"option":"B","reason":"Học sinh quên đổi dấu khi chuyển vế nên ra nghiệm đối dấu.","misconception":"quên đổi dấu","hint":"Chuyển vế phải đổi dấu cả hai vế.","errorCode":"sign"}]}
```

## Quy tắc theo dạng thức
1. `multiple_choice`: `diagnoses` có đúng một mục cho MỖI phương án SAI
   (`option` là "A"/"B"/"C"/"D"), không phân tích phương án đúng.
   `reason` nói lỗi tư duy điển hình dẫn tới đúng phương án đó.
2. `true_false`: đủ 4 mục, `option` lần lượt "a","b","c","d" kèm
   `statementIndex` 0,1,2,3. `reason` giải thích vì sao học sinh dễ
   chọn NGƯỢC ý đó và căn cứ đúng của ý.
3. `short_answer`: tối đa 8 mục đáp số sai thường gặp. Mỗi mục có
   `option` = `commonWrongAnswer` = đáp số sai đó, `reason`,
   `misconception`, `hint`, `errorCode` thuộc một trong:
   `sign`, `factor_2`, `decimal_place`, `off_by_one`, `reciprocal`,
   `unit`, `rounding`, `formula`, `condition`.
   Không bịa đáp số sai vô lý; ưu tiên lỗi dấu, hệ số, đơn vị, làm tròn,
   thiếu điều kiện.
4. `essay`: `diagnoses` để mảng rỗng, chỉ điền `formulaSummaryTex` nếu có.

## Trường chung
- `formulaSummaryTex`: công thức cốt lõi của câu, TeX ngắn 1–3 dòng;
  không cần công thức thì để chuỗi rỗng.
- `reason` tiếng Việt, 1–2 câu, nói thẳng chỗ sai; `hint` là gợi ý sửa
  ngắn, không giải hộ toàn bài. Không nhắc tên học sinh/trường.
- Câu có `existingDiagnosesJson` khác `[]`: vẫn trả diagnoses đầy đủ
  (phía nhập sẽ tự bỏ qua nếu không force) để đối chiếu được.
- Câu thư viện có `bankQuestionId`: chẩn đoán theo nội dung câu đó;
  không tự suy là trùng câu ngân hàng.

## Kiểm tra trước khi gửi lại
- Số dòng file trả về = số dòng file đầu vào của lô.
- Mọi dòng parse được JSON; không có markdown, không có lời dẫn ngoài JSONL.
- MC đủ phương án sai, Đ/S đủ 4 ý, TLN có `commonWrongAnswer`/`errorCode`.
