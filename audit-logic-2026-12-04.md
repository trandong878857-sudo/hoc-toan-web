# Kiểm toán logic — App Học Toán Online (standalone)

- **Ngày:** 04/12/2026
- **Repo:** `~/workspace/standalone-hoc-toan/` (client React + server TypeScript/Bun + SQLite/Drizzle)
- **Phạm vi:** toàn bộ code — chấm điểm, luồng thi qua link, auth & phân quyền, học sinh (hồ sơ/gợi ý/phân tích chỗ yếu/đề luyện/nhiệm vụ), giáo viên (lớp/học sinh/Excel/thống kê/chia sẻ/chat), client state & điều hướng, thư viện đề / ngân hàng câu hỏi.
- **Phương pháp:** 6 kiểm toán viên đọc code độc lập theo từng mảng, đối chiếu từng nhánh rẽ với quy tắc nghiệp vụ đã chốt. **Chỉ đọc — không sửa code, không deploy, không ghi DB.**
- **Không thuộc phạm vi:** lỗi chính tả / giao diện / văn bản (đã rà riêng tối 04/12).

## Tóm tắt

| Mức độ | Số lượng |
|---|---|
| Nghiêm trọng | 2 |
| Cao | 11 |
| Trung bình | 27 |
| Thấp | 22 |
| **Tổng lỗi logic có căn cứ** | **62** |
| Nghi vấn cần xác minh thêm | 41 |

### Theo mảng

| Mảng | Nghiêm trọng | Cao | Trung bình | Thấp |
|---|---|---|---|---|
| Auth & phân quyền | 1* | 1 | 3 | 4 |
| Chấm điểm / tính điểm | 0 | 2 | 4 | 1 |
| Luồng thi qua link | 0 | 3 | 4 | 6 |
| Học sinh | 0 | 1 | 6 | 4 |
| Giáo viên | 1* | 4 | 6 | 1 |
| Client state & điều hướng | 1 | 0 | 4 | 6 |

\* Lỗi phân quyền cross-teacher (giáo viên ngoài xóa/sửa/đọc OTP học sinh của giáo viên khác) được hai mảng cùng phát hiện từ một gốc chung (`assertStudentVisible` quá rộng) — đã gộp thành 1 mục nghiêm trọng (AUD-01).

### Ưu tiên xử lý (đề xuất)

1. **AUD-01** (nghiêm trọng) — phân quyền cross-teacher: giáo viên ngoài xóa/sửa/đọc OTP học sinh của giáo viên khác. Chạm tới dữ liệu thật của người khác.
2. **AUD-02** (nghiêm trọng) — lọc phương án trống làm lệch đáp án trắc nghiệm khi lưu đề, lan sang cả ngân hàng.
3. **AUD-03** (cao) — khách không đăng nhập lấy được toàn bộ đáp án + lời giải qua `submitGeneratedExam` (và `submitQuiz`, AUD-12).
4. **AUD-04 + AUD-05** (cao) — luật chấm không theo thang Bộ GD: mọi câu tính bằng nhau, Đúng/Sai chấm tất-hoặc-không. **Lưu ý: code hiện tại tự nhất quán và được ghi chú là chủ ý — sửa hai mục này là quyết định sản phẩm (đổi luật chấm, cần lưu điểm từng phần thay vì `correct: boolean`), không phải vá một dòng.**
5. **AUD-08** (cao) — nộp bài không flush debounce autosave 800ms: đáp án đổi trong 800ms cuối trước khi hết giờ có thể mất khỏi bài chấm.
6. **AUD-06 + AUD-07** (cao) — link open: nhiều attempt đồng thời + mã khách tự resume bài người khác trên máy dùng chung.
7. **AUD-13** (cao) — đọc `.xlsx` bỏ qua ô trống làm lệch cột, điểm Toán mất lặng lẽ.
8. **AUD-10** (cao) — đăng ký lại khóa khác cùng email: không vào được lớp mới nhưng báo "đã đăng ký".

---

## LỖI NGHIÊM TRỌNG

### AUD-01 — Giáo viên ngoài xóa / sửa / đọc OTP học sinh của giáo viên khác
- **File:dòng:** `server/src/actions.ts:8637` (`inviteStudentToClass`), `:8315` (`getPendingLoginCode`), `:7846` (`deleteStudent`), `:7800` (`updateStudent`), `:95-133` (`teacherVisibleStudentIds`), `:108-117` (`assertStudentVisible`).
- **Mô tả:** Tập "visible" của giáo viên ngoài gồm cả học sinh do mình tạo **hoặc chỉ đang ghi danh trong một lớp của mình**. Hệ quả dây chuyền:
  - `inviteStudentToClass` tìm học sinh chỉ theo `email + isDemo`, không kiểm tra `ownerId`; nếu đã tồn tại thì ghi danh **approved ngay** vào lớp mình (dòng 8663–8667) — giáo viên B biết email học sinh của giáo viên A là kéo được em đó vào lớp mình mà không cần đồng ý.
  - `getPendingLoginCode` chỉ cần `assertStudentVisible` là trả về `codePlain` (OTP 6 số đang hiệu lực) → giáo viên B có OTP → `verifyEmailLoginCode` → có `sessionToken` của học sinh đó.
  - `deleteStudent` chỉ qua `assertStudentVisible`: xóa một học sinh "ghé qua" sẽ `DELETE FROM students` và — vì mọi FK `student_id` đều `onDelete: cascade` + `PRAGMA foreign_keys=ON` — xóa luôn toàn bộ điểm, bài nộp, lượt thi, nhiệm vụ của em đó **ở cả lớp của giáo viên khác / chủ sở hữu**.
  - `updateStudent` cũng chỉ qua `assertStudentVisible`: sửa được tên/email/mã; đổi email còn xóa cả session + mã đăng nhập của em đó.
  - Đối chứng: `submitPublicRegistration` (:7601) xử lý đúng hướng ngược lại — email đã tồn tại thì trả `alreadyRegistered: true` và không ghi danh — chứng tỏ `inviteStudentToClass` là ngoại lệ.
- **Hành vi đúng:** Mời vào lớp phải có đồng ý của học sinh; chỉ giáo viên tạo hồ sơ (hoặc chủ sở hữu) mới được xem OTP, sửa, xóa hồ sơ. Giáo viên chỉ-là-thành-viên-lớp chỉ nên xem điểm; muốn gỡ học sinh khỏi lớp mình thì chỉ gỡ membership, không xóa hồ sơ gốc.
- **Mức độ:** Nghiêm trọng (chỉ phát sinh ở chế độ đa giáo viên; dùng một mình chủ sở hữu thì không ảnh hưởng).
- **Tái hiện:** GV-B (biết email học sinh của GV-A) gọi `inviteStudentToClass {courseId: <lớp của B>, email: <email HS>}` → `getPendingLoginCode {studentId}` → nhận OTP → đăng nhập thành học sinh đó; hoặc `deleteStudent {id}` → xóa hồ sơ của GV-A.

### AUD-02 — Lọc phương án trống làm lệch đáp án trắc nghiệm khi lưu đề
- **File:dòng:** `client/src/ExamLibrary.tsx:554` (lưu đề mới từ bản nháp) và `:799` (`saveQuestion` khi sửa câu trong đề).
- **Mô tả:** Cả hai chỗ đều gửi `options: draft.options.map(trim).filter(Boolean)` nhưng giữ nguyên `answerTex` (chữ cái A–D). Nếu một phương án ở giữa bị trống (giáo viên xóa nội dung ô B khi soát nháp, hoặc AI tách thiếu một phương án), các phương án sau dồn lên một bậc nhưng chữ đáp án không được ánh xạ lại. Ví dụ: đáp án đúng là C, xóa nội dung ô B → lưu thành options `[A, C, D]`, đáp án "C" giờ trỏ vào nội dung cũ của D.
- **Hành vi đúng:** Hoặc chặn lưu khi thiếu phương án (như `BankQuestionForm` đã làm ở `QuestionBank.tsx:532` — bắt nhập đủ 4 phương án), hoặc ánh xạ lại chữ đáp án theo vị trí mới trước khi gửi.
- **Mức độ:** Nghiêm trọng (sai đáp án âm thầm; lan sang cả ngân hàng: máy chủ `addLibraryQuestionToBank` cũng chỉ kiểm tra `correctIndex < cleanOptions.length` rồi giữ nguyên chữ cái, nên câu đã lệch này vẫn được đưa vào ngân hàng với đáp án sai).
- **Tái hiện:** Nhập đề TeX có 1 câu trắc nghiệm đáp án C → ở bản nháp xóa trắng nội dung phương án B → Lưu đề → mở đề, đáp án hiển thị là nội dung cũ của D.

---

## LỖI MỨC CAO

### AUD-03 — Khách không đăng nhập lấy được toàn bộ đáp án + lời giải qua `submitGeneratedExam`
- **File:dòng:** `server/src/actions.ts:9541` (`submitGeneratedExam`); đối chiếu `:9331` (`getExamAnswerKey`, chỉ giáo viên) và `getGeneratedExam` (giấu đáp án với học sinh).
- **Mô tả:** `accessCode`/`sessionToken` đều optional; không có yêu cầu danh tính nào trước khi chấm. `assertExamReadable` (:138–156) cho khách xem đề đã mở của owner (id 0). Kết quả trả về `answerTex` + `explanationTex` đã ánh xạ đúng thứ tự hiển thị cho **mọi** câu trắc nghiệm/Đúng-Sai/trả lời ngắn, kể cả khi `answers: []`.
- **Hành vi đúng:** Phải yêu cầu danh tính học sinh (mã học sinh hoặc phiên email) như `submitExamAttempt` qua link thi vẫn làm, hoặc ít nhất chỉ trả đáp án sau khi đã xác thực người làm là học sinh được giao đề.
- **Mức độ:** Cao.
- **Tái hiện:** `POST /actions {action: "submitGeneratedExam", args: {examId: <id đề published của owner>, answers: []}}` → `results[].answerTex/explanationTex` đầy đủ.

### AUD-04 — Không áp dụng thang điểm chính thức theo phần (Phần I 0,25 / Phần II theo ý / Phần III 0,5)
- **File:dòng:** `server/src/actions.ts:4554–4555` (`gradeShareAttempt`), `:9625` (`submitGeneratedExam`), `:2280` (`computeExamReport`).
- **Mô tả:** Mọi câu khách quan có trọng số bằng nhau: `scoreHundredths = Math.round((1000 * correctCount) / objectiveTotal)`, tổng luôn 1000 (= 10,0). Quy tắc này được ghi rõ là chủ ý ở `:4396–4400` ("điểm quy về thang 1000… round(1000 × số câu đúng / số câu trắc nghiệm khách quan)").
- **Hành vi đúng:** Phần I mỗi câu 0,25; Phần II mỗi câu tối đa 1,0 theo số ý đúng (1 ý=0,1 / 2 ý=0,25 / 3 ý=0,5 / 4 ý=1,0); Phần III mỗi câu 0,5; tổng tối đa tính theo cấu trúc đề.
- **Mức độ:** Cao. **Lưu ý: sửa mục này là quyết định sản phẩm (đổi luật chấm, cần lưu điểm từng phần thay vì `correct: boolean`), không phải vá một dòng.**
- **Tái hiện:** Đề 12 TN + 2 Đ/S + 6 TLN; học sinh đúng hết 12 TN, đúng trọn 1 câu Đ/S, sai hết TLN → điểm đúng phải là 3,0 + 1,0 = **4,0**; code cho 13/20 → **6,50**. Câu Đ/S (đáng 1,0) đang bị tính ngang một câu TN (0,25).

### AUD-05 — Câu Đúng/Sai chấm tất-hoặc-không, không tính điểm từng ý
- **File:dòng:** `server/src/actions.ts:4507–4521` (`gradeShareRow`) và `:9567–9580` (`submitGeneratedExam`) — `picks.length === 4` rồi `originalPicks.every(pick === pattern)` mới `correct = true`, ngược lại `false`.
- **Mô tả:** Đúng 3/4 ý vẫn 0 điểm; bỏ trống 1 ý trong câu Đ/S cũng mất trắng cả câu thay vì chỉ mất ý đó.
- **Hành vi đúng:** 1 ý đúng = 0,1; 2 ý = 0,25; 3 ý = 0,5; 4 ý = 1,0 (kèm AUD-04, cần lưu điểm từng phần thay vì `correct: boolean`).
- **Mức độ:** Cao.
- **Tái hiện:** Câu Đ/S đúng 3/4 ý (mẫu `ĐSĐS`, học sinh chọn `ĐSĐĐ`) → đúng ra 0,5 điểm, code cho **0**. (Client luôn gửi đủ 4 mục, `ExamLink.tsx:431–435`, nên nhánh `picks.length !== 4` gần như không bao giờ chạy qua link thi — lỗi nằm ở luật chấm, không phải dữ liệu thiếu.)

### AUD-06 — Link "open": một học sinh tạo được nhiều attempt đồng thời (không dedup theo studentId)
- **File:dòng:** `server/src/actions.ts:12422-12448` (nhánh `open`) so với `:12450-12457` (nhánh `registered`); `server/src/schema.ts:878-908` (bảng `exam_attempts` không có unique index nào chặn 2 `in_progress` cùng link+student).
- **Mô tả:** Nhánh `registered` lookup attempt `in_progress` theo `studentId` trước khi tạo mới. Nhánh `open` chỉ lookup theo `guestTokenHash` (`:12437-12443`); học sinh đã đăng nhập mà mất `guestToken` (xóa localStorage, đổi máy/trình duyệt) hoặc khách nhập lại tên/lớp sẽ được tạo attempt mới — timer mới, xáo mới — trong khi attempt cũ vẫn `in_progress` (chỉ chốt khi hết deadline qua resume/save/submit). Khách thuần nhập lại tên cũng tạo attempt mới không giới hạn.
- **Hành vi đúng:** Nhánh `open` cũng phải lookup `in_progress` theo `studentId` khi học sinh đã đăng nhập (như nhánh `registered`) trước khi tạo mới; cân nhắc unique partial index `(linkId, studentId) WHERE status='in_progress'`.
- **Mức độ:** Cao.
- **Tái hiện:** Học sinh đăng nhập → mở link open → Bắt đầu → xóa localStorage `ht-guest-<token>` → tải lại → Bắt đầu → có attempt thứ 2; bảng kết quả của giáo viên hiện 2 dòng `in_progress` cùng học sinh.

### AUD-07 — Mã khách lưu ở localStorage tự động resume bài của người khác trên máy dùng chung
- **File:dòng:** `client/src/ExamLink.tsx:107-129` (`loadGuestIdentity`, tự nạp `ht-guest-<token>`), `:279-282` (`attemptAccess` gửi cả `sessionToken` + `guestToken`), `server/src/actions.ts:12437-12443` (resume theo `guestToken` trước khi kiểm tra họ tên/lớp).
- **Mô tả:** Không có bước xác nhận danh tính khi resume. Học sinh B mở cùng link trên máy A vừa làm dở → client tự nhận là A (`identified=true`, chào tên A) → bấm Bắt đầu là resume đúng attempt của A, thấy đáp án đã lưu của A, nộp thay A. Đây là bearer token duy nhất, server không phân biệt được người cầm token.
- **Hành vi đúng:** Khi có guest đã lưu, hiện màn xác nhận "Em có phải \<tên\> (lớp)?" với nút "Không phải em — nhập tên mới" trước khi gọi `start`; hoặc chỉ resume khi người dùng chủ động bấm "Làm tiếp bài dở".
- **Mức độ:** Cao.
- **Tái hiện:** Máy chung/phòng máy: A làm dở link open → B mở cùng link trên cùng trình duyệt → B vào thẳng bài của A.

### AUD-08 — Nộp bài không flush debounce autosave 800ms → đáp án vừa đổi có thể không được chấm
- **File:dòng:** `client/src/ExamLink.tsx:352-360` (submit chỉ đợi `pendingSavesRef`), `:412-429` (`saveAnswer` debounce 800ms, timer nằm trong `saveTimersRef`, promise chỉ vào `pendingSavesRef` sau khi timer chạy), `:379-384` (tự nộp hết giờ gọi `submit.mutate()` ngay).
- **Mô tả:** Đáp án đổi trong 800ms trước khi nộp chưa nằm trong `pendingSavesRef` nên `submit` không đợi nó. Nộp tay 2 bước thường kịp (khoảng cách giữa 2 lần bấm), nhưng tự nộp hết giờ thì đáp án trong cửa sổ 800ms cuối mất khỏi bài chấm; timer sau đó vẫn gọi `saveExamAnswer` thì attempt đã finalize → trả `finalized:true`, đáp án mất hẳn.
- **Hành vi đúng:** Trước khi submit, clear hết timer trong `saveTimersRef` và gọi `saveExamAnswer` ngay cho các câu đang chờ (flush), rồi đợi tất cả promise hoàn tất mới submit.
- **Mức độ:** Cao.
- **Tái hiện:** Chọn đáp án câu cuối rồi để đồng hồ về 0:00 (hoặc bấm nộp 2 lần thật nhanh <800ms) → đáp án câu đó không có trong kết quả chấm.

### AUD-09 — Snapshot chỗ yếu KHÔNG tự tính lại sau khi nộp bài trong app và sau bài luyện — chỉ tính lại sau nộp qua link
- **File:dòng:** `server/src/actions.ts:9541-9628` (`submitGeneratedExam`), `:6409-6455` (`submitQuiz`); đối chiếu `:4605-4618` (`finalizeExamAttempt`, có tính lại).
- **Mô tả:** `submitGeneratedExam` chỉ ghi `studentExamAnswers` + `completeMatchingAssignments`, không gọi `computeStudentWeakness`/`storeWeaknessSnapshot`. `submitQuiz` cũng vậy. Chỉ đường nộp qua link (`finalizeExamAttempt`, dùng chung cho `submitExamAttempt` và `getExamAttemptResult`) mới tính lại snapshot (đúng là try/catch, không chặn kết quả trả về).
- **Hành vi đúng:** Mọi lần nộp (trong app, bài luyện, qua link) đều tính lại snapshot, vì `studentLevelInfo` (thư viện) và `listPracticeSuggestions` đều đọc snapshot, không tính lại.
- **Mức độ:** Cao.
- **Tái hiện:** Học sinh chưa có snapshot, làm + nộp 1 đề trong app đúng ≥80% số câu mức trần (≥5 câu) → mở thư viện vẫn hiện mức cũ, chưa mở mức mới; nộp cùng đề đó qua link thi → mức mới mở.

### AUD-10 — Đăng ký lại vào khóa khác bằng cùng email: không trùng hồ sơ nhưng cũng không được vào lớp mới
- **File:dòng:** `server/src/actions.ts:7625-7626` (`submitPublicRegistration`).
- **Mô tả:** Chỉ cần email đã tồn tại trong phạm vi (`isDemo` đó) là trả ngay `{ok:false, alreadyRegistered:true}` và **dừng luôn, không tạo `courseEnrollments`/`classMemberships` cho khóa của link đang đăng ký**. Học sinh đã ở khóa A (hoặc do thầy tạo tay) bấm link khóa B sẽ nhận "đã đăng ký" nhưng thực tế không có tên trong lớp B, giáo viên B không bao giờ thấy em.
- **Hành vi đúng:** Email đã có → dùng lại hồ sơ đó và ghi danh thêm vào khóa của link này (chỉ chặn khi em đã ở đúng khóa này rồi).
- **Mức độ:** Cao.
- **Tái hiện:** Học sinh đăng ký link khóa A thành công → đăng ký tiếp link khóa B cùng email → `alreadyRegistered:true`, kiểm tra sổ lớp B không có em.

### AUD-11 — Báo cáo "chưa nộp" liệt kê cả học sinh chưa bao giờ được giao đề
- **File:dòng:** `server/src/actions.ts:2317` (`computeExamReport`) + `:2203` (roster = `teacherVisibleStudentIds`).
- **Mô tả:** `notSubmitted` = toàn bộ học sinh giáo viên thấy được trừ đi người đã nộp. Đề đã tạo không gắn lớp/khóa nào, nên với chủ sở hữu, roster là **mọi học sinh thật trong hệ thống** — kể cả em thuộc lớp khác, chưa từng nhận link đề này — đều bị nêu tên "chưa nộp".
- **Hành vi đúng:** "Chưa nộp" chỉ tính trên tập được giao đề (vd học sinh đã mở link/bắt đầu làm, hoặc thành viên lớp được giao), hoặc ghi rõ đây là toàn bộ học sinh trong phạm vi chứ không phải "lớp làm đề này".
- **Mức độ:** Cao.
- **Tái hiện:** Thầy có 2 lớp, chỉ giao đề 821 cho lớp 1 → hỏi "Báo cáo kết quả đề 821" → học sinh lớp 2 (chưa từng thấy đề) vẫn nằm trong danh sách chưa nộp.

### AUD-12 — Chat báo cáo chỉ làm được cho đề đã tạo, không làm được cho đề thư viện
- **File:dòng:** `server/src/actions.ts:11846` (nhánh 4b `teacherChat`: chỉ `SELECT ... FROM generatedExams WHERE ownerId=0`) + `:2175` (`computeExamReport` dùng `loadExamRows` + link `examId`).
- **Mô tả:** Toàn bộ 43 đề đã xuất bản (tốt nghiệp/ĐGNL/V-ACT) nằm trong `libraryExams`, nhưng nhánh báo cáo chỉ tìm trong `generatedExams`. Hỏi "Báo cáo kết quả đề \<mã đề thư viện\>" sẽ trả "không tìm thấy đề" + liệt kê đề đã tạo — dù đề thư viện đã có lượt thi qua link. `computeExamReport` cũng không đọc `libraryExamId` của link nên không thể dùng lại nguyên vẹn cho đề thư viện.
- **Hành vi đúng:** Báo cáo phải phủ cả đề thư viện (đếm lượt qua link `libraryExamId`), hoặc trả lời rõ "chỉ báo cáo được đề đã tạo".
- **Mức độ:** Cao.
- **Tái hiện:** Tạo link cho một đề thư viện đã xuất bản, có học sinh nộp bài → chat "Báo cáo kết quả đề \<tên đề thư viện\>" → không khớp đề nào.

### AUD-13 — Đọc `.xlsx`: ô trống giữa dòng làm lệch cột, điểm Toán mất lặng lẽ
- **File:dòng:** `client/src/App.tsx:1002-1007` (`readSpreadsheetText`).
- **Mô tả:** Đọc các thẻ `<c>` theo thứ tự xuất hiện mà **không dùng thuộc tính `r` (vị trí cột)**. Excel/Sheets không ghi thẻ `<c>` cho ô trống, nên một ô trống ở giữa sẽ dồn mọi cột sau sang trái một nấc. Trường hợp mất lặng lẽ: dòng có ô **Khối trống** → giá trị Điểm (vd `7.5`) rơi vào cột Khối (không khớp `10|11|12` → bỏ), cột Điểm thành trống → học sinh được nhập **không có điểm, không báo lỗi gì**. Ô Lớp/Email trống thì thường bị chặn lại ở bước kiểm tra email sai định dạng, nhưng ô Khối trống thì không.
- **Hành vi đúng:** Dựng hàng theo chỉ số cột từ `r` (vd `D2` → cột 4), ô thiếu điền `""`.
- **Mức độ:** Cao.
- **Tái hiện:** File `.xlsx` 5 cột, một dòng để trống cột Khối nhưng có Điểm 7.5 → xem trước không hiện Điểm, nhập xong hồ sơ mất điểm.

---

## LỖI MỨC TRUNG BÌNH

### AUD-14 — Cùng mẫu lỗi AUD-03 ở `submitQuiz`: khách lấy được `correctIndex` + lời giải mọi bài luyện, kể cả khóa có phí
- **File:dòng:** `server/src/actions.ts:6409` (`submitQuiz`); kiểm tra ghi danh chỉ chạy `if (args.accessCode || args.sessionToken)` (`:6419–6431`); không có creds thì bỏ qua hoàn toàn, vẫn trả `results[].correctIndex/explanation` (`:6439–6450`). `assertLessonCourseScope` (`:273`) chỉ kiểm tra cờ `demo`, không kiểm tra quyền xem khóa.
- **Hành vi đúng:** Như AUD-03 — yêu cầu danh tính và kiểm tra ghi danh/khóa trước khi trả đáp án.
- **Mức độ:** Trung bình.
- **Tái hiện:** `POST /actions {action: "submitQuiz", args: {lessonId: <id bất kỳ>, answers: []}}`.

### AUD-15 — Đăng xuất học sinh không thu hồi phiên ở máy chủ — token cũ dùng được tiếp 30 ngày
- **File:dòng:** Không tồn tại action `studentLogout` (chỉ có `teacherLogout` ở `actions.ts:8440`, xóa đúng `teacherSessions`). `client/src/App.tsx:4068` `onStudentLogout` chỉ xóa `localStorage` (`ht-student-code` / `ht-student-session`, `App.tsx:4064–4067`). `studentBySession` (`actions.ts:3768–3772`) chỉ kiểm tra `expiresAt` (30 ngày, `SESSION_TTL_MS` dòng 322).
- **Mô tả:** Token đã "đăng xuất" vẫn gọi được `getStudentDashboardBySession`, `submitGeneratedExam`, v.v. Ngược lại, owner logout (`server.ts:183`, `revokeOwnerSession`) và teacher logout đều xóa phiên thật; đổi email học sinh (`updateStudent`, `:7829`) cũng xóa phiên — chứng tỏ đây là thiếu sót, không phải thiết kế. Phụ thêm: `verifyEmailLoginCode` (`:8271–8301`) và `verifyTeacherLoginCode` (`:8393–8423`) mỗi lần đăng nhập đều insert phiên mới mà không thu hồi các phiên cũ — số phiên tích lũy không giới hạn.
- **Hành vi đúng:** Thêm `studentLogout` xóa `studentSessions` theo `tokenHash` (như `teacherLogout`), và client gọi nó khi đăng xuất.
- **Mức độ:** Trung bình.

### AUD-16 — Không có giới hạn tốc độ (rate limit) cho mã học sinh, mật khẩu owner, mã lớp/mã chia sẻ
- **File:dòng:** `server/src/standalone/server.ts` (không có middleware rate-limit nào); `handleOwnerLogin` (`:124–146`) cho thử mật khẩu không giới hạn (chỉ có bcrypt cost 12 làm chậm từng lần thử; mật khẩu tối thiểu chỉ 8 ký tự, `owner.ts:26`). `studentByCode` (`actions.ts:3589`) không đếm lần thử/khóa mã.
- **Mô tả:** Mã sinh ngẫu nhiên 10 ký tự (`randomAccessCode`, `:312`, bảng chữ 32 ký tự ≈ 32^10) thì không brute-force được, **nhưng** `createStudent`/`updateStudent` cho giáo viên tự đặt mã chỉ từ 4 ký tự (regex `/^[A-Za-z0-9-]{4,20}$/`, `:7667` và `:7807`) — mã 4 ký tự chỉ ~15 triệu khả năng, brute-force qua `getStudentDashboard` là khả thi khi không có giới hạn. `getClassByCode` (mã lớp 6 ký tự, 32^6 ≈ 1 tỷ) và `previewExamByShareCode`/`forkExamByShareCode` (mã chia sẻ 6 ký tự) cũng không giới hạn.
- **Hành vi đúng:** Giới hạn lần thử theo IP/tài khoản + khóa tạm thời, và nâng độ dài tối thiểu của mã học sinh tự đặt (ít nhất 8 ký tự) hoặc cấm mã ngắn.
- **Mức độ:** Trung bình. (Không phải lỗi: OTP đã làm đúng — 5 lần thử/mã, cooldown 60s, tối đa 5 mã/giờ, hết hạn 20 phút.)

### AUD-17 — Đếm trùng bài nộp trong phân tích chỗ yếu: cùng một đề làm cả qua link lẫn trong app được tính 2 lần
- **File:dòng:** `server/src/actions.ts:5295–5304` (nhánh B của `computeStudentWeakness` đọc toàn bộ `studentExamAnswers` không khử trùng) + `:4593–4600` (`finalizeExamAttempt` ghi `studentExamAnswers` cho link đề đã tạo) + `:9616` (`submitGeneratedExam` ghi cùng bảng, không xóa dòng cũ).
- **Mô tả:** Học sinh làm đề 821 qua link rồi làm lại trong app → các câu của đề 821 được cộng 2 lần vào `total`/`wrong` của bài học, làm lệch `wrongRate`, có thể đẩy sai bài vào `weakLessons` hoặc thổi phồng `total` để đủ ngưỡng level-up (≥5 câu, `:5374–5383`). Nộp lại trong app nhiều lần cũng cộng dồn tương tự vì `submitGeneratedExam` chỉ `insert`, không ghi đè lượt cũ.
- **Hành vi đúng:** Mỗi (học sinh, đề, câu) chỉ tính một lần — như `computeExamReport` đã làm đúng ở `:2245–2252` (lấy đáp án mới nhất theo từng câu, loại học sinh đã có lượt link), và như comment ở nhánh C (`:5305–5307`) đã nêu rõ nguy cơ đếm trùng cho link đề thư viện nhưng chưa áp cho trường hợp này.
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh làm đề 821 qua link (đúng 8/10) rồi làm lại trong app (đúng 6/10) → phân tích chỗ yếu đếm các câu đề 821 hai lần.

### AUD-18 — Báo cáo đề trộn đáp án mới nhất theo từng câu qua nhiều lần nộp trong app
- **File:dòng:** `server/src/actions.ts:2250–2265` (`computeExamReport`): `latestByKey` keyed theo `(studentId, bankQuestionId)`, điểm = tỉ lệ đúng trên đáp án mới nhất **của từng câu**.
- **Mô tả:** Điểm của một lượt nộp phải là điểm của đúng lượt đó (hoặc lượt mới nhất nguyên vẹn), không phải composite "câu nào cũng lấy lần trả lời tốt nhất".
- **Hành vi đúng:** Tính điểm theo từng lượt nộp nguyên vẹn (hoặc lượt mới nhất), không trộn câu giữa các lượt.
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh nộp đề trong app lần 1 đúng câu 1–5, lần 2 đúng câu 6–10 → báo cáo ghi 10/10 thay vì 5/10 của bất kỳ lần nào. (Đường link thi không bị lỗi này vì chỉ lấy lượt mới nhất của mỗi học sinh, `:2214–2215`.)

### AUD-19 — Lượt chỉ có tự luận được tính 0,00/10,00 và kéo tụt điểm proxy của band
- **File:dòng:** `server/src/actions.ts:4554–4555` (`objectiveTotal = 0` → `scoreHundredths = 0`, `totalHundredths = 1000`) và `:5360–5362` (`computeStudentWeakness` đẩy `row.score / 100` vào `scoreValues` không kiểm tra).
- **Mô tả:** Lượt không có câu khách quan thì điểm phải là `null` (không có điểm), như `computeExamReport` đã xử lý đúng ở `:2240` (`scoreHundredths: null`, liệt kê vào `submittedWithoutScore`). Điểm 0 do "không có gì để chấm" và điểm 0 do "làm sai hết" đang không phân biệt được trong `examAttempts`.
- **Hành vi đúng:** Lượt không có câu khách quan → điểm `null`, không đưa vào trung bình band.
- **Mức độ:** Trung bình.
- **Tái hiện:** Tạo link cho đề chỉ có câu tự luận, học sinh nộp bài → trang kết quả hiện "0,00 / 10,00" (`ExamLink.tsx:519`, `fmtScore` chia 100); đồng thời số 0 này bị trung bình vào `proxyScore` làm band, trong khi các nguồn khác đều có chốt chặn (`quizScores` kiểm `total > 0`, `recorded` kiểm `max > 0`, `:5363–5366`).

### AUD-20 — Dấu phân cách hàng nghìn ("1,000" / "1.000") bị chấm sai thành 1
- **File:dòng:** `server/src/actions.ts:393–397` (`normalizeAnswer` đổi **mọi** dấu phẩy thành chấm) + `:3536–3544` (`shortAnswersEqual` so số bằng `Number()`).
- **Mô tả:** "1,000" (kiểu VN: một nghìn) và "1.000" phải so khớp với đáp án "1000"; chỉ dấu phẩy/chấm thập phân mới đổi về chấm.
- **Hành vi đúng:** Phân biệt dấu phân cách hàng nghìn với dấu thập phân trước khi chuẩn hoá.
- **Mức độ:** Trung bình.
- **Tái hiện:** Đáp án đúng "1000", học sinh gõ "1,000" → chuẩn hoá thành "1.000" → `Number = 1` → sai, mất 0,5 điểm câu trả lời ngắn. (Đáp án < 1000 không bị ảnh hưởng; "3,7" = 3.7 vẫn đúng.)

### AUD-21 — Không có `beforeunload`/`pagehide` flush; save lỗi không retry
- **File:dòng:** `client/src/ExamLink.tsx` (grep toàn file: không có `beforeunload`/`pagehide`; chỉ có listener `visibilitychange` ở `:390-408`); `saveAnswer` `:412-429` (catch chỉ `setSaveState("error")`).
- **Mô tả:** Đóng tab/tải lại trong 800ms sau khi đổi đáp án → mất đáp án đó. Save thất bại do mạng chập chờn chỉ hiện "Chưa lưu được — kiểm tra mạng", không thử lại tự động, học sinh có thể không để ý rồi nộp bài thiếu đáp án.
- **Hành vi đúng:** Thêm `beforeunload` flush đáp án đang chờ (vd `navigator.sendBeacon` hoặc gọi save đồng bộ trước khi đóng); retry save lỗi với backoff và chặn/cảnh báo rõ khi nộp mà còn đáp án chưa lưu được.
- **Mức độ:** Trung bình.

### AUD-22 — Tắt link (hoặc đổi mật khẩu) giữa chừng giết khả năng resume khi tải lại trang
- **File:dòng:** `server/src/actions.ts:12366-12370` (`!enabled`/cửa sổ thời gian/mật khẩu kiểm tra trước logic resume ở `:12371-12380`); `client/src/ExamLink.tsx:475-476` (early return "Link thi đã tắt" trước mọi màn hình khác).
- **Mô tả:** Học sinh đang làm, tải lại trang sau khi giáo viên tắt link → `startExamAttempt` ném "Link đã đóng" dù deadline chưa tới và đáp án vẫn trong DB. Mâu thuẫn nội bộ: `save/submit/recordTabSwitch` không kiểm tra `enabled` nên tab đang mở vẫn làm tiếp được — chỉ reload mới chết. (Sau `closeAt` thì hành vi này là nhất quán vì `deadline = min(duration, closeAt)`.)
- **Hành vi đúng:** Kiểm tra `enabled`/cửa sổ/mật khẩu chỉ khi tạo attempt **mới**; resume attempt `in_progress` thì bỏ qua các kiểm tra đó.
- **Mức độ:** Trung bình.
- **Tái hiện:** Bắt đầu làm → giáo viên tắt link → tải lại trang → màn "Link thi đã tắt", không vào lại được bài đang dở.

### AUD-23 — Chấm theo bộ câu HIỆN TẠI của đề, không theo bộ câu của attempt
- **File:dòng:** `server/src/actions.ts:4543-4551` (`gradeShareAttempt`: `rows = loadShareLinkRows(link)` rồi `results = rows.map(...)` — toàn bộ câu hiện tại của đề); `:4636-4648` (`buildShareAttemptQuestions` chỉ lọc theo `questionOrderJson` của attempt). Attempt chỉ snapshot `questionOrderJson`/`optionOrderJson`, không snapshot nội dung câu.
- **Mô tả:** Giáo viên thêm câu vào đề giữa giờ thi → học sinh bị chấm câu chưa từng thấy (đáp án trống → sai, mẫu số tăng). Giáo viên xóa/sửa câu hoặc sửa đáp án giữa giờ → điểm đổi theo nội dung mới. Sửa thứ tự phương án gốc trong ngân hàng → `optionOrderJson` ánh xạ sang phương án khác.
- **Hành vi đúng:** Chỉ chấm các `questionId` trong `questionOrderJson` của attempt (và chấm theo nội dung câu đã snapshot lúc bắt đầu, hoặc cấm sửa đề đang có attempt `in_progress`).
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh đang làm đề thư viện → giáo viên thêm 1 câu vào đề → học sinh nộp → số câu trong kết quả chấm lớn hơn số câu học sinh đã thấy.

### AUD-24 — Chống chuyển tab đếm cả lần ẩn trang vô tình, không có khoảng ân hạn
- **File:dòng:** `client/src/ExamLink.tsx:390-408` (mọi `visibilitychange` → hidden đều gọi `recordTabSwitch` ngay); `server/src/actions.ts:12487-12508` (`newCount > maxTabSwitches` → tự nộp).
- **Mô tả:** `visibilitychange` bắn cả khi khóa màn hình, cuộc gọi đến, kéo thanh thông báo, thu nhỏ cửa sổ — đều +1 như gian lận. Với `maxTabSwitches=0`, một lần khóa/mở màn hình vô tình là tự nộp ngay. Ngoài ra `recordTabSwitch` vẫn +1 ngay cả khi `monitorTabSwitch=false` (chỉ chặn auto-submit), nên số lần vẫn hiện cho giáo viên dù giáo viên đã tắt giám sát.
- **Hành vi đúng:** Chỉ đếm khi trang ẩn quá ngưỡng (vd >2–3s), bỏ qua lần ẩn chớp nhoáng; khi `monitorTabSwitch=false` thì không đếm/không hiển thị; cân nhắc cảnh báo ở lần áp chót trước khi tự nộp.
- **Mức độ:** Trung bình.
- **Tái hiện:** Đặt `maxTabSwitches=0`, đang làm thì khóa rồi mở màn hình điện thoại → bài tự nộp.

### AUD-25 — Điểm proxy của band KHÔNG tính điểm đề đã tạo nộp trong app
- **File:dòng:** `server/src/actions.ts:5357-5372` (`computeStudentWeakness`, `scoreValues` chỉ lấy từ `examAttempts` + `quizAttempts` + `examScores`).
- **Mô tả:** Học sinh chưa lưu điểm Toán trong hồ sơ thì band lấy từ trung bình các bài đã nộp — nhưng `submitGeneratedExam` không tạo `examAttempts`/`examScores` nào (chỉ ghi `studentExamAnswers`), nên điểm các đề đã tạo trong app hoàn toàn không vào `bandScore`.
- **Hành vi đúng:** Band proxy phải tính cả điểm đề đã tạo nộp trong app (vd tỉ lệ đúng từ `studentExamAnswers`), hoặc ghi nhận điểm đó vào nguồn đã dùng.
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh chưa lưu điểm hồ sơ, chỉ làm đề trong app (không làm qua link, không luyện bài) → `analyzeStudentWeakness` luôn trả band "Chưa có dữ liệu" (cap 4) dù đã nộp nhiều đề.

### AUD-26 — Đề luyện dùng `bandCapLevel` thay vì `unlockedMaxLevel` — level-up bị bỏ qua khi sinh đề luyện
- **File:dòng:** `server/src/actions.ts:5502` (`practiceLevels = practiceLevelsFor(item.weakestLevel, analysis.bandCapLevel)`); đối chiếu `:10687` (thư viện dùng `levelInfo.unlockedMaxLevel`) và `:5439–5442` (`studentLevelInfo` trả `unlockedMaxLevel` cho thư viện).
- **Mô tả:** Học sinh đã mở thêm 1 mức (vd band Yếu cap 2, unlocked 3) thì thư viện hiện "mức 1–3", nhưng đề luyện sinh ra vẫn chặn ở mức 2. Định nghĩa trong schema (`unlockedMaxLevel` = "mức cao nhất em được làm") bị vi phạm đúng ở đường sinh đề luyện.
- **Hành vi đúng:** `buildPracticeExamDraft` phải truyền `analysis.unlockedMaxLevel` làm trần cho `practiceLevelsFor`.
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh Yếu, đúng ≥80% mức 2 trên ≥5 câu → snapshot unlocked = 3 → bấm "Phân tích & tạo đề luyện" → đề chỉ chứa câu mức ≤ 2.

### AUD-27 — Bù câu thiếu trong đề luyện phá trần band và ưu tiên đúng mức khó nhất
- **File:dòng:** `server/src/actions.ts:5510-5513` (`expansionOrder = [1,2,3,4]` lọc rồi xếp theo khoảng cách tới `weakestLevel`, không lọc theo cap; `levelOrder = [...practiceLevels, ...expansionOrder]`).
- **Mô tả:** Khi ngân hàng thiếu câu ở mức luyện, code bù từ mức gần mức yếu nhất trước — với bài yếu mức 4, học sinh band Yếu (cap 2) thì thứ tự bù là mức 4 → 3 → 1. Học sinh yếu có thể nhận câu mức 4 (khó nhất) trong đề luyện, vi phạm trần band mà chính comment của `practiceLevelsFor` ghi là "chặn trên theo thang 5 mức". Ngoài ra thông báo tổng chỉ nói "đủ 10 câu" khi `missing = 0` (dù đã bù mức khác); việc bù chỉ lộ ở dòng chi tiết từng bài ("đã bù bằng mức gần nhất", `App.tsx:1486`) và danh sách mức ở panel gợi ý.
- **Hành vi đúng:** Thứ tự bù phải chặn trên ở trần band (cap/unlocked), và ưu tiên mức thấp hơn mức yếu trước mức cao hơn; thông báo tổng phải nêu rõ đã bù bằng mức khác.
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh Yếu, bài yếu mức 4, ngân hàng có 2 câu mức 2 + nhiều câu mức 4 của bài đó → đề luyện 10 câu chứa câu mức 4.

### AUD-28 — Đề luyện nháp cũ được dùng lại nguyên vẹn, bỏ qua mọi bộ lọc
- **File:dòng:** `server/src/actions.ts:5476-5495` (nhánh `reused` trong `buildPracticeExamDraft`); `planned: 0, missing: 0` tại dòng 5486.
- **Mô tả:** Nếu đã có đề nháp chưa xuất bản cho đúng bài yếu nhất thì hàm trả lại đề đó ngay, không kiểm tra lại: (a) các câu trong đề mà học sinh đã trả lời đúng từ lần trước vẫn nằm trong đề (bộ lọc `correctlyAnswered` ở nhánh tạo mới bị bỏ qua); (b) đề thiếu câu (< 10, tạo lúc ngân hàng còn ít) không được bù thêm; (c) `lessons` trả về ghi `planned: 0, missing: 0` cho mọi bài yếu, che số thiếu thật.
- **Hành vi đúng:** Khi dùng lại, phải loại câu học sinh đã đúng, bù cho đủ 10 câu nếu ngân hàng giờ đã đủ, và báo đúng `planned`/`missing`; hoặc chỉ dùng lại khi đề vẫn khớp phân tích hiện tại.
- **Mức độ:** Trung bình.
- **Tái hiện:** Tạo đề luyện 10 câu → học sinh làm đề đó (qua nhiệm vụ) đúng 8 câu → giáo viên bấm "Phân tích & tạo đề luyện" lại → vẫn trả đúng đề cũ 10 câu, gồm cả 8 câu học sinh đã đúng.

### AUD-29 — `studentCompleteTask` không kiểm tra loại nhiệm vụ — học sinh tự đánh dấu hoàn thành cả nhiệm vụ video/đề/bài luyện
- **File:dòng:** `server/src/actions.ts:11392-11407` (chỉ kiểm tra `assignment.studentId`, rồi set `completed`); đối chiếu `client/src/App.tsx:1828` (UI chỉ hiện nút "Đánh dấu đã làm xong" với `kind === "custom"`, các loại khác ghi "hệ thống tự ghi nhận").
- **Mô tả:** Rào chắn chỉ nằm ở UI. Gọi trực tiếp action với `assignmentId` của nhiệm vụ `video`/`exam`/`lesson_quiz` vẫn đánh dấu hoàn thành mà không cần xem/nộp gì.
- **Hành vi đúng:** Server chỉ cho tự đánh dấu với `kind === "custom"` (các loại khác chỉ hoàn thành qua `completeMatchingAssignments` khi xem đủ video/nộp bài).
- **Mức độ:** Trung bình.
- **Tái hiện:** Lấy `assignmentId` của một nhiệm vụ loại `exam` đang pending, gọi `studentCompleteTask` → trả `{ok: true}`, nhiệm vụ thành `completed` dù chưa nộp bài.

### AUD-30 — `assignLearningTask` không chống giao trùng, không kiểm tra đề luyện thuộc đúng học sinh
- **File:dòng:** `server/src/actions.ts:11407-11475` (mỗi lần gọi đều insert `learningTasks` + `taskAssignments` mới, không kiểm tra trùng, không kiểm tra `practiceStudentId` của đề).
- **Mô tả:** (a) Giao cùng một đề luyện cho cùng một học sinh 2 lần tạo 2 nhiệm vụ trùng trong tab Nhiệm vụ của em. Nút một chạm `AssignPracticeExamButton` (`App.tsx:1397-1415`) giữ trạng thái `assigned` cục bộ ở từng nơi render — cùng một đề xuất hiện ở cả panel gợi ý lẫn panel hồ sơ học sinh, bấm ở cả hai chỗ (trước khi query invalidate kịp) là giao trùng. (b) Form giao chung (`AssignTaskForm`) cho phép giao đề luyện có tiêu đề "Luyện: … — A" cho học sinh B; server không chặn vì không đối chiếu `practiceStudentId`.
- **Hành vi đúng:** Server từ chối (hoặc trả lại nhiệm vụ đã có) khi đã tồn tại phân công pending/completed cho cùng `(task/exam, student)`; và từ chối giao đề luyện của học sinh A cho học sinh B.
- **Mức độ:** Trung bình (giao trùng); thấp (giao sai học sinh, cần thao tác qua form chung).
- **Tái hiện:** Giao đề luyện cho em A từ panel gợi ý, rồi giao lại cùng đề đó cho em A từ panel hồ sơ của em (hoặc gọi action 2 lần) → em A thấy 2 nhiệm vụ giống nhau.

### AUD-31 — Nhập Excel cho phép Lớp trống, trái với quy tắc nhập tay
- **File:dòng:** `server/src/actions.ts:7703` (`importStudents`) — không có kiểm tra `className` nào, trong khi `createStudent` (`server/src/actions.ts:7661`) bắt buộc `className` không trống; phía client `checked` (`App.tsx:1040` trở đi) cũng không gắn cờ dòng thiếu Lớp.
- **Mô tả:** Dòng `Nguyễn Văn A,,a@example.com` được nhập với `className=""`, học sinh không lớp, lọc Lớp/Khối không gom được em.
- **Hành vi đúng:** Áp cùng một luật như nhập tay: thiếu Lớp → dòng `invalid`, báo rõ lý do (hoặc quyết định có chủ đích cho phép và ghi rõ trong UI).
- **Mức độ:** Trung bình.
- **Tái hiện:** CSV có dòng thiếu cột Lớp → nhập thành công, hồ sơ không có lớp.

### AUD-32 — Giáo viên không sửa được Khối / Điểm Toán đã nhập sai cho học sinh
- **File:dòng:** `server/src/actions.ts:7800` (`updateStudent`) — request chỉ có `name/className/email/accessCode`, không có `grade`/`latestMathScore`.
- **Mô tả:** Nhập sai Khối hoặc Điểm lúc tạo tay/import thì phía giáo viên không có đường nào sửa; chỉ học sinh tự sửa được ở form hồ sơ (`saveStudentProfile`, `actions.ts:11035`).
- **Hành vi đúng:** `updateStudent` nhận thêm `grade` + `latestMathScore` với cùng validate 0–10 như lúc tạo.
- **Mức độ:** Trung bình.

### AUD-33 — Xuất danh sách làm mất Khối + Điểm Toán (vòng xuất → nhập lại mất dữ liệu)
- **File:dòng:** `server/src/actions.ts:7781` (`exportStudents`, header `"Họ và tên,Lớp,Email,Ngày tạo hồ sơ"`) vs template mẫu 5 cột ở `client/src/App.tsx:1075` (`Họ và tên,Lớp,Email,Khối,Điểm Toán gần nhất`).
- **Mô tả:** File xuất ra không có 2 cột mới. Giáo viên xuất → sửa → nhập lại theo đúng mẫu sẽ mất toàn bộ Khối/Điểm đã lưu, không cảnh báo.
- **Hành vi đúng:** Xuất đủ 5 cột như mẫu nhập (Khối, Điểm Toán gần nhất).
- **Mức độ:** Trung bình.
- **Tái hiện:** Xuất CSV → nhập lại file đó → toàn bộ học sinh mất Khối/Điểm.

### AUD-34 — Email đã tồn tại ở phạm vi còn lại (Demo ↔ thật) làm cả lần nhập sập với lỗi thô
- **File:dòng:** `server/src/schema.ts:89` (`students.email` `.unique()` toàn cục) vs `server/src/actions.ts:7689` (`createStudent`) và `:7703` (`importStudents`: `existingByEmail` chỉ nạp trong một phạm vi `isDemo`).
- **Mô tả:** Kiểm tra trùng email trước khi ghi chỉ quét trong phạm vi hiện tại, nhưng ràng buộc unique ở DB là toàn cục. Email đã có ở Demo mà tạo/import ở phạm vi thật (hoặc ngược lại) sẽ qua được bước kiểm tra rồi vỡ ở `INSERT` với lỗi SQLite thô; riêng `importStudents` không có try/catch theo dòng nên **cả lô 500 dòng sập, 0 dòng được nhập, không có kết quả từng dòng**.
- **Hành vi đúng:** Kiểm tra trùng trên toàn bộ bảng `students` (hoặc bắt lỗi unique và chuyển thành `duplicate_email` theo dòng như các trường hợp trùng khác).
- **Mức độ:** Trung bình.
- **Tái hiện:** Demo có `a@example.com` → import file thật chứa `a@example.com` → toàn bộ lần import lỗi thay vì chỉ bỏ qua dòng đó.

### AUD-35 — Fork đề làm mất liên kết ngân hàng; fork đề đã tạo còn mất thêm khối/năm học/tỉnh
- **File:dòng:** `server/src/actions.ts:12630` (`forkExamByShareCode`); bản sao thư viện ~`12645-12660`, bản sao đề đã tạo ~`12685-12700` — cả hai đều không copy `bankQuestionId`; bản sao đề đã tạo ghi `examType: "Đề chia sẻ", province: "", schoolYear: ""` (`:12692`).
- **Mô tả:** Nội dung câu (đề bài/phương án/đáp án/lời giải) copy đủ, nhưng (a) mọi câu fork đều mất `bankQuestionId` → trong thư viện người nhận, các câu hiện như "chưa đưa vào ngân hàng" dù đề gốc đã có câu trong ngân hàng, và khối của đề không suy ra được từ ngân hàng nữa; (b) fork từ đề đã tạo mất luôn loại kỳ thi/khối (`gradeOfExamType("Đề chia sẻ")` → `null`, `actions.ts:5127`), năm học và tỉnh thành `""` — vi phạm cả luật riêng của `createExamLibraryItem` (năm học tối thiểu 4 ký tự).
- **Hành vi đúng:** Copy cả `bankQuestionId` (khi câu ngân hàng đó thuộc về cùng giáo viên/phạm vi, hoặc ít nhất giữ nguyên trạng thái "đã vào ngân hàng"); fork đề đã tạo giữ lại `examType`/năm học/khối của đề gốc thay vì ghi cứng.
- **Mức độ:** Trung bình.
- **Tái hiện:** Fork một đề thư viện có câu đã vào ngân hàng → mở đề nhận được → các câu đều hiện "chưa vào ngân hàng"; fork một đề đã tạo → đề mới có năm học trống, khối suy ra là chung.

### AUD-36 — File CSV không có hàng tiêu đề: dòng đầu tiên có thể bị nuốt nếu ô Lớp ghi "Lớp 12A1"
- **File:dòng:** `client/src/App.tsx:905-923` (`parseStudentList`: `hasHeader` = hàng đầu có chứa `tên|name|email|lớp|khối|điểm`).
- **Mô tả:** Hàng dữ liệu đầu tiên có ô Lớp ghi `Lớp 12A1` (kiểu ghi mà `gradeFromCell` ở `:868` vẫn chủ đích hỗ trợ) sẽ bị nhận nhầm là hàng tiêu đề và bị bỏ qua bằng `rows.slice(1)` — học sinh đầu tiên biến mất lặng lẽ, không báo.
- **Hành vi đúng:** Chỉ coi là tiêu đề khi hàng đầu khớp mẫu tiêu đề ở nhiều cột (vd có cả "Họ và tên" và "Email"), hoặc khi ô tên không giống tên người.
- **Mức độ:** Trung bình.
- **Tái hiện:** CSV không tiêu đề, dòng 1 là `Nguyễn Văn A,Lớp 12A1,a@example.com,12,7.5` → xem trước chỉ còn từ dòng 2.

### AUD-37 — Lưu trường ở thẻ "Trường của em" không áp dụng bộ lọc thư viện
- **File:dòng:** `client/src/ExamLibrary.tsx:904-917` (`scopeApplied` + `useEffect` áp phạm vi trường/tỉnh mặc định).
- **Mô tả:** Effect áp phạm vi chỉ chạy một lần (`scopeApplied` khóa sau lần đầu). Học sinh chưa lưu trường: lần đầu thư viện tải xong, `scopeApplied` thành `true` với bộ lọc rỗng. Sau đó lưu trường ngay trong thẻ "Trường của em" (`StudentSchoolCard` invalidate query `exam-library`, dữ liệu mới có `mySchool` về) nhưng effect đã khóa nên `province`/`school` vẫn rỗng — thư viện tiếp tục hiện "Tất cả đề", dù toast báo "Thư viện giờ mặc định hiện đề của trường em".
- **Hành vi đúng:** Khi `mySchool`/`myProvince` thay đổi sau lần áp đầu (hoặc reset `scopeApplied` khi `list.data.mySchool` đổi), áp lại bộ lọc trường/tỉnh mới.
- **Mức độ:** Trung bình.
- **Tái hiện:** Học sinh chưa lưu trường → mở Thư viện đề thi → lưu trường ở thẻ "Trường của em" → danh sách đề không đổi sang đề của trường đó (phải tải lại trang mới thấy bộ lọc áp dụng).

### AUD-38 — Sửa ý Đúng/Sai trong thư viện tự điền "Đ" cho các ý chưa chọn
- **File:dòng:** `client/src/ExamLibrary.tsx:211-218` (`tfChar` / `setTf` trong `QuestionFields`).
- **Mô tả:** `setTf` xây đáp án bằng `[0..3].map(j => j===i ? ch : tfChar(j) || "Đ")` — bấm một ý (ví dụ ý a = Sai) thì mọi ý chưa chọn đều bị gán "Đ". Không có kiểm tra "đủ 4 ý mới được lưu" ở luồng thư viện. Ngược hẳn với `BankQuestionForm` (`QuestionBank.tsx:484-485`, comment nêu rõ ý chưa chọn mang `null` và form chặn lưu).
- **Hành vi đúng:** Ý chưa chọn phải ở trạng thái "chưa chọn" và chặn lưu/chỉ rõ ý nào còn thiếu, như luồng ngân hàng.
- **Mức độ:** Trung bình.
- **Tái hiện:** Mở một câu Đúng/Sai trong đề (thư viện) ở trạng thái chưa có đáp án → bấm "Sai" cho ý a → Lưu câu → đáp án lưu thành "SĐĐĐ" dù giáo viên chưa từng chọn b, c, d.

### AUD-39 — Các mục giáo viên không có pretty URL không tạo entry lịch sử — nút Back bỏ qua mục trung gian
- **File:dòng:** `client/src/App.tsx:70-78` (`syncSectionUrl`: mục không có đường đẹp thì về `/`, và return sớm nếu pathname đã là `/` nên không `pushState`); `App.tsx:3984-4008` (`popstate`).
- **Mô tả:** Chỉ 4 mục có pretty URL (`/`, `/khoa-hoc`, `/ngan-hang`, `/thu-vien`). Các mục còn lại (Học sinh, Ma trận, Bài học…) đều ở `/` và không tạo entry lịch sử. Hệ quả: Tổng quan → Học sinh → Thư viện → Back sẽ về Tổng quan (bỏ qua Học sinh); Tổng quan → Học sinh → Back thoát hẳn khỏi app thay vì về Tổng quan.
- **Hành vi đúng:** Mỗi lần đổi mục phải tạo một entry lịch sử (kể cả khi URL hiển thị vẫn là `/`, bằng `pushState` với `state.section` khác nhau), để Back đi ngược đúng từng mục.
- **Mức độ:** Trung bình.
- **Tái hiện:** Giáo viên ở Tổng quan → bấm "Học sinh" → bấm nút Back của trình duyệt → rời khỏi app thay vì về Tổng quan.

### AUD-40 — Trang chi tiết đề / khóa học / đề đã tạo chỉ lưu trong React state, không có URL — F5 mất vị trí, Back không về danh sách
- **File:dòng:** `client/src/ExamLibrary.tsx:901,975-977` (`selectedId` của thư viện); `client/src/App.tsx:4059,4069,4144` (`learnerCourseId`); `QuestionBank.tsx` — `ExamPlayer` mở qua state trong thẻ Đề đã tạo (không có route riêng).
- **Mô tả:** Mở một đề trong thư viện (hoặc một khóa học ở chế độ học sinh, hoặc một đề đã tạo để làm thử/đổi câu) rồi F5 → quay về danh sách; bấm Back của trình duyệt → rời khỏi app thay vì về danh sách. Nút "← Quay lại" trong app thì vẫn hoạt động, nên chỉ có Back/F5 của trình duyệt là sai.
- **Hành vi đúng:** Chi tiết đề/khóa nên có URL riêng (hoặc ít nhất một entry `pushState`) để F5 mở lại đúng chỗ và Back về danh sách.
- **Mức độ:** Trung bình (thấp hơn AUD-39 vì có nút quay lại trong app).
- **Tái hiện:** Mở một đề trong thư viện → F5 → về đầu danh sách thư viện thay vì ở lại đề đó.

---

## LỖI MỨC THẤP

### AUD-41 — `markEmailLoginCodeSent` không cần auth — ai cũng đổi được cờ "đã gửi" của mã OTP bất kỳ
- **File:dòng:** `server/src/actions.ts:8258`: handler chỉ `update studentLoginCodes set sentAt` theo `codeId`, không gọi `resolveActingTeacher`/`requireOwner`. Tác động nhỏ (chỉ là cờ hiển thị cho giáo viên), nhưng là action ghi không auth duy nhất trong nhóm auth.
- **Hành vi đúng:** Yêu cầu `resolveActingTeacher` + `assertStudentVisible` như `getPendingLoginCode`.
- **Mức độ:** Thấp.

### AUD-42 — `updateStudent` kiểm tra trùng email không giới hạn phạm vi `isDemo`, lệch với `createStudent`
- **File:dòng:** `server/src/actions.ts:7820–7824`: `where(eq(email))` không kèm `isDemo` — email của học sinh Demo chặn cập nhật học sinh thật và ngược lại (báo lỗi sai), đồng thời rò rỉ sự tồn tại của email qua phạm vi. `createStudent` (`:7686`) và `importStudents` kiểm tra đúng theo `isDemo`.
- **Hành vi đúng:** Thêm `and(eq(email), eq(isDemo, demo))` như `createStudent`. (Liên quan AUD-34: ràng buộc unique toàn cục ở DB vs kiểm tra theo phạm vi.)
- **Mức độ:** Thấp.

### AUD-43 — Chế độ Demo: nhập mã học sinh sai bất kỳ cũng đăng nhập thành "học sinh thử A"
- **File:dòng:** `server/src/actions.ts:3589–3623` (`studentByCode`): khi `demo === true` và mã không khớp học sinh nào ở cả hai phạm vi, trả về học sinh Demo đầu tiên thay vì lỗi (dòng 3596–3615, có comment giải thích là "tự chữa" mã rác đã lưu). Mã thật đem vào Demo / mã thử đem ra cổng thật vẫn bị từ chối đúng — chỉ phạm vi Demo bị ảnh hưởng, dữ liệu là giả nên mức thấp.
- **Hành vi đúng:** Trả lỗi như phạm vi thật, và để client tự xóa mã rác đã lưu thay vì máy chủ đoán người dùng.
- **Mức độ:** Thấp.

### AUD-44 — OTP lưu cả bản rõ `codePlain` trong DB
- **File:dòng:** `server/src/schema.ts`: `studentLoginCodes.codePlain` và `teacherLoginCodes.codePlain` lưu mã 6 số dạng rõ (comment ghi rõ là để giáo viên xem khi email chậm). Kẻ có bản sao DB đọc được mọi OTP đang hiệu lực mà không cần bẻ hash. Đây là đánh đổi có chủ ý, nhưng nên ghi nhận: chỉ giữ bản rõ khi thật cần hỗ trợ, hoặc mã hóa riêng.
- **Hành vi đúng (nếu giữ tính năng):** Tối thiểu ghi rõ trong tài liệu vận hành rằng DB rò rỉ = OTP rò rỉ; lý tưởng thì chỉ trả mã qua kênh hỗ trợ đã xác thực thay vì lưu rõ.
- **Mức độ:** Thấp.

### AUD-45 — `shortAnswersEqual`: nhiều dạng tương đương toán học bị chấm sai
- **File:dòng:** `server/src/actions.ts:3536–3544`.
- **Mô tả:** "1/2" vs "0.5" → sai (phân số chỉ so chuỗi — đúng theo quy tắc đã chốt, nhưng học sinh trả lời dạng thập phân khi đáp án lưu dạng phân số sẽ mất điểm); "+3" vs "3" → sai (regex số không nhận dấu `+`); "1e3" vs "1000" → sai (không nhận ký hiệu khoa học); dấu trừ Unicode "−3" (U+2212) vs "-3" → sai; "$$3$$" vs "3" → sai (`normalizeAnswer` chỉ gỡ một dấu `$` mỗi đầu). Sai số tuyệt đối `1e-9`: đáp án "0.0000000005" mà học sinh ghi "0" lại được tính **đúng** (chênh 5e-10 < 1e-9); số nguyên > 2⁵³ mất chính xác `Number` nên hai số khác nhau có thể được tính bằng nhau.
- **Hành vi đúng:** Chuẩn hoá dấu `+`/trừ Unicode/`$` thừa/ký hiệu khoa học trước khi so; dùng sai số tương đối thay vì tuyệt đối cho số rất nhỏ.
- **Mức độ:** Thấp.
- **Tái hiện:** Đáp án "1/2", học sinh gõ "0,5" → sai.

### AUD-46 — Double-submit đồng thời có thể ghi trùng `studentExamAnswers`
- **File:dòng:** `server/src/actions.ts:4563-4610` (`finalizeExamAttempt`: select-then-update, không transaction, không update có điều kiện theo `status`); `:4595-4598` (insert `studentExamAnswers`); `server/src/schema.ts:523-531` (`studentExamAnswers` không có unique index `(studentId, examId, bankQuestionId)`).
- **Mô tả:** Hai request submit song song cùng thấy `in_progress` → cùng chấm + cùng insert `studentExamAnswers` (điểm trong `exam_attempts` ghi đè giống nhau nên vô hại, nhưng bảng hồ sơ nhân đôi làm lệch thống kê/phân tích chỗ yếu). Nộp tuần tự thì an toàn vì `finalize` trả kết quả đã lưu khi `status != in_progress`.
- **Hành vi đúng:** Bọc finalize trong transaction, hoặc update có điều kiện `status='in_progress'` + kiểm tra số dòng, hoặc unique index + upsert cho `studentExamAnswers`.
- **Mức độ:** Thấp.
- **Tái hiện:** Chỉ tái hiện bằng 2 request `submitExamAttempt` đồng thời (script), khó bấm tay vì nút đã disable khi `isPending`.

### AUD-47 — Học sinh đã nộp vẫn làm lại từ đầu không giới hạn
- **File:dòng:** `server/src/actions.ts:12450-12457` và `:12422-12448` (chỉ lookup `status='in_progress'`; không kiểm tra đã `submitted`).
- **Mô tả:** Không có cấu hình "chỉ làm 1 lần": nộp xong → tải lại → Bắt đầu → attempt mới, xáo mới, đủ giờ; `getExamLinkResults` hiện nhiều dòng `submitted` cùng học sinh. Nếu chủ trương là cho luyện tập làm lại thì không phải lỗi; nếu là thi thì đây là lỗ hổng chính sách.
- **Hành vi đúng (nếu muốn 1 lần):** Khi đã có attempt `submitted` của cùng học sinh/guest trên link thì `start` trả `alreadySubmitted` + mở lại kết quả thay vì tạo attempt mới.
- **Mức độ:** Thấp (chưa rõ chủ trương — cần Alpha chốt).
- **Tái hiện:** Nộp bài xong → tải lại `/thi/<token>` → Bắt đầu → làm lại từ đầu với đủ thời gian.

### AUD-48 — Sau khi đóng/tắt link, học sinh đã nộp không xem lại được kết quả qua UI dù text hứa ngược lại
- **File:dòng:** `client/src/ExamLink.tsx:475-484` (early return khi `!enabled` / `!windowOpen` đứng trước cả khối render `result`; text trong nhánh `windowOpen=false` ghi "Nếu em đã làm bài, kết quả vẫn xem được theo quy định của giáo viên").
- **Mô tả:** Học sinh đã nộp, tải lại trang sau `closeAt` (hoặc sau khi giáo viên tắt link) → chỉ thấy màn "Đã hết thời gian làm bài"/"Link thi đã tắt", không tới được kết quả — dù gọi trực tiếp `getExamAttemptResult` vẫn trả kết quả.
- **Hành vi đúng:** Khi người dùng đã có attempt/kết quả (đã xác thực), cho xem lại kết quả bất kể cửa sổ; chỉ chặn **bắt đầu làm mới**.
- **Mức độ:** Thấp.

### AUD-49 — Sửa `durationMinutes` trên link đề đã tạo bị lặng lẽ bỏ qua
- **File:dòng:** `server/src/actions.ts:12140-12193` (`updateExamShareLink` cho phép patch `durationMinutes` mọi link) vs `:12360-12368` (`startExamAttempt` với đề đã tạo luôn dùng `generatedExam.durationMinutes`, bỏ qua `link.durationMinutes`).
- **Hành vi đúng:** Hoặc chặn patch `durationMinutes` với link đề đã tạo, hoặc dùng giá trị của link khi có.
- **Mức độ:** Thấp.

### AUD-50 — Số câu hiển thị ở trang giới thiệu có thể lớn hơn số câu thực làm
- **File:dòng:** `server/src/actions.ts:12235-12329` (`getPublicExamByToken` đếm toàn bộ câu của đề) vs `:12384-12386` (`startExamAttempt` lọc qua `gateExamRows`, câu lỗi bị loại).
- **Hành vi đúng:** `questionCount` nên đếm sau cổng chuẩn hoá (số câu đủ chuẩn để làm bài) để khớp số câu học sinh thực nhận.
- **Mức độ:** Thấp.

### AUD-51 — Mật khẩu link băm SHA-256 không salt
- **File:dòng:** `server/src/actions.ts:12036` (`createExamShareLink`), `:12376` (so sánh ở `startExamAttempt`); `server/src/schema.ts:864` (`passwordHash`).
- **Mô tả:** Cùng mật khẩu ở nhiều link cho cùng một hash; mật khẩu yếu có thể bị dò offline nếu DB lộ. (Mức thấp vì mật khẩu đề thường ngắn, chia sẻ rộng rãi, không phải credential tài khoản.)
- **Hành vi đúng:** Băm có salt riêng từng link (vd bcrypt/scrypt) hoặc ít nhất salt theo `linkId`/token.
- **Mức độ:** Thấp.

### AUD-52 — `leveledUp` bị bịa ra với tỉ lệ đúng 0% khi giữ mức mở từ snapshot cũ
- **File:dòng:** `server/src/actions.ts:5386-5391` (`leveledUp = prevParsed.leveledUp ?? { from: capLevel, to: unlockedMaxLevel, correctRate: 0, total: 0 }`).
- **Mô tả:** Khi mức mở cũ cao hơn mức mở mới tính được và snapshot cũ không có `leveledUp` (vd snapshot cũ tính lúc cap = 4 nên `unlockedMaxLevel = 4`, `leveledUp = null`; sau đó điểm hồ sơ giảm làm cap = 2), code tự tạo một bản ghi level-up giả với `correctRate: 0, total: 0` → thư viện hiện "Em đã mở thêm mức 4" dù không có câu đúng nào làm căn cứ. (Bản thân việc giữ mức đã mở — "không thu lại" — là chủ ý có ghi chú, không tính là lỗi; chỉ bản ghi bịa thêm là sai.)
- **Hành vi đúng:** Chỉ giữ `unlockedMaxLevel` cũ, để `leveledUp` là `null` khi không có lần mở mức thật nào.
- **Mức độ:** Thấp.
- **Tái hiện:** Học sinh có snapshot cũ với unlocked = 4, `leveledUp = null` → đổi điểm hồ sơ xuống band Yếu (cap 2) → chạy lại phân tích → `leveledUp = {from: 2, to: 4, correctRate: 0, total: 0}`.

### AUD-53 — Đề đã làm rồi vẫn được gợi lại ngang đề chưa làm
- **File:dòng:** `server/src/actions.ts:10686-10708` (sort key chỉ có `gradeMatch`/`interestMatch`/`levelMatch`, không có `attemptCount`); `client/src/ExamLibrary.tsx:1032-1033` (chỉ gắn nhãn "Đã làm N lần" + điểm cao nhất).
- **Mô tả:** Đề đã làm mà khớp khối/kỳ thi/mức thì xếp ngang đề chưa làm, hòa thì xếp theo `updatedAt` mới nhất — đề vừa làm xong có thể đứng đầu danh sách "phù hợp". Không có bộ lọc hay hạ hạng nào cho đề đã làm.
- **Hành vi đúng:** Đề đã làm nên xếp sau đề chưa làm (hoặc có tùy chọn lọc "chưa làm") trong thứ tự gợi ý.
- **Mức độ:** Thấp.
- **Tái hiện:** Học sinh làm xong 1 đề trong thư viện → quay lại thư viện → đề đó vẫn ở đầu nhóm gợi ý.

### AUD-54 — Khớp kỳ thi bất đối xứng V-ACT ↔ ĐGNL
- **File:dòng:** `server/src/actions.ts:5135-5143` (`interestOfExamType`) + `:10690-10696` (nhánh đặc biệt `key === "vact" && interests.has("dgnl")`).
- **Mô tả:** Học sinh quan tâm "dgnl" thì khớp đề "vact", nhưng học sinh quan tâm "vact" thì KHÔNG khớp đề "dgnl". Vì V-ACT chính là ĐGNL ĐHQG-HCM đổi tên, hai chiều phải tương đương.
- **Hành vi đúng:** Thêm nhánh đối xứng (`key === "dgnl" && interests.has("vact")`).
- **Mức độ:** Thấp (chỉ ảnh hưởng thứ tự xếp hạng, không lọc).
- **Tái hiện:** Học sinh khối 12 chỉ chọn V-ACT; đề có `examType` chứa "ĐGNL" → `interestMatch = 0`, xếp sau đề không gắn kỳ thi.

### AUD-55 — `levelMatch` quá lỏng: đề chỉ cần 1 câu trong mức là tính là "hợp mức"
- **File:dòng:** `server/src/actions.ts:10697` (`exam.levels.some((level) => level >= 1 && level <= unlockedMax)`).
- **Mô tả:** Đề có 39 câu mức 4 + 1 câu mức 1 vẫn được tính là hợp mức với học sinh Yếu (unlocked 2), xếp ngang đề toàn câu mức 1–2.
- **Hành vi đúng:** Tính khớp mức theo tỉ lệ câu trong mức (vd đa số câu ≤ unlocked) thay vì "có ít nhất 1 câu".
- **Mức độ:** Thấp.
- **Tái hiện:** Học sinh Yếu, thư viện có đề 40 câu trong đó 1 câu mức 1, còn lại mức 4 → đề đó xếp ngang đề toàn mức 1–2.

### AUD-56 — `setRegistrationLinkEnabled` báo thành công cả khi link chưa từng tồn tại
- **File:dòng:** `server/src/actions.ts:7546` — `UPDATE ... WHERE courseId=...` không kiểm tra số dòng bị ảnh hưởng, luôn trả `{ok:true}`.
- **Mô tả:** Bật/tắt link của khóa chưa tạo link sẽ "thành công" giả; lần đăng ký sau vẫn báo mã không tồn tại.
- **Hành vi đúng:** Trả lỗi/không tìm thấy khi không có dòng link nào cho khóa đó.
- **Mức độ:** Thấp.

### AUD-57 — Hiển thị và sửa đáp án Đúng/Sai giả định `answerTex` đúng 4 ký tự "ĐSĐS" liền nhau
- **File:dòng:** `client/src/ExamLibrary.tsx:867` (hiển thị: `answerTex.split("")` rồi map với `STATEMENT_LETTERS[i]`); `ExamLibrary.tsx:211-212` (`tfChar` đọc `(answerTex)[i]` trực tiếp).
- **Mô tả:** Nếu `answerTex` lưu dạng có dấu phân cách (vd "Đ, S, Đ, S" hoặc "Đ-S-Đ-S" — dạng mà hàm `trueFalsePattern` phía máy chủ vẫn chấp nhận và chuẩn hóa), màn hình chi tiết sẽ vẽ thành 7 mục gồm cả dấu phẩy với nhãn `undefined)` ở các vị trí ≥ 4, còn form sửa thì đọc nhầm ký tự phân cách thành "chưa chọn". (Máy chủ chỉ chuẩn hóa ở lúc đưa vào ngân hàng, không chuẩn hóa khi lưu câu thư viện.)
- **Hành vi đúng:** Chuẩn hóa `answerTex` (bỏ khoảng trắng/dấu phân cách) trước khi hiển thị và trước khi đưa vào `tfChar`, như `trueFalsePattern` đã làm phía máy chủ.
- **Mức độ:** Thấp (chỉ kích hoạt khi dữ liệu có dấu phân cách; luồng AI/chuẩn hiện tại thường đã trả 4 ký tự liền).
- **Tái hiện:** Câu Đúng/Sai có `answerTex = "Đ, S, Đ, S"` trong DB → mở đề trong thư viện, dòng đáp án hiển thị sai/lệch nhãn.

### AUD-58 — `BankPushPicker` báo "danh mục bài học đang trống" ngay cả khi chỉ là đang tải
- **File:dòng:** `client/src/ExamLibrary.tsx:315` (`if (!lessons.length) return ...`); dữ liệu từ `bank` query ở `ExamLibraryDetail` (không kiểm tra `isPending`/`isError` trước khi truyền `bank.data?.lessons ?? []`).
- **Mô tả:** Lần đầu mở picker khi query `listQuestionBank` chưa về, `lessons` là `[]` nên hiện thông báo "đang trống — hãy tạo bài học trước" dù bài học có thật; giáo viên có thể đóng đi mà không thử lại.
- **Hành vi đúng:** Hiện "Đang tải danh mục…" khi query đang pending, chỉ báo trống khi đã tải xong mà thật sự không có bài nào.
- **Mức độ:** Thấp (tự hết khi query về nếu picker còn mở, nhưng thông báo sai hướng dẫn).
- **Tái hiện:** Mở chi tiết đề (cache `question-bank` lạnh) → bấm "Đưa vào ngân hàng đề…" ngay → thấy dòng báo danh mục trống.

### AUD-59 — Khung bao TikZ chỉ tính tâm hình tròn/hộp, không tính bán kính/kích thước — hình lớn bị cắt
- **File:dòng:** `client/src/TikzFigure.tsx:705-716` (`geometry`: với `circle`/`box` chỉ `pts.push(el.c)`, đệm cố định `pad = 0.55`).
- **Mô tả:** `viewBox` được tính từ các tâm điểm cộng đệm 0.55 đơn vị. Hình tròn bán kính lớn (vd 2–3 đơn vị) hoặc hộp `minimum size` lớn sẽ tràn ra ngoài `viewBox` và bị cắt mép trong bản vẽ SVG fallback. (Bản ảnh `getTikzImage` không bị ảnh hưởng.)
- **Hành vi đúng:** Cộng bán kính hình tròn và nửa chiều rộng/cao của hộp vào biên bao trước khi tính `viewBox`.
- **Mức độ:** Thấp (chỉ bản SVG fallback; hình nhỏ thường gặp không vượt quá đệm).
- **Tái hiện:** Câu có hình TikZ `\draw (0,0) circle (2.5);` khi máy chủ chưa trả ảnh → xem bằng SVG, hình tròn bị cắt mép.

### AUD-60 — Công thức inline dài có thể tràn khung
- **File:dòng:** `client/src/MathText.tsx` (`RenderedFormula`, không giới hạn chiều rộng inline) + `client/src/theme.css:579-583` (`.math-formula.inline { white-space: nowrap }`, `.math-formula svg { max-width: none }`).
- **Mô tả:** Công thức display đã có `overflow-x: auto`, nhưng công thức inline dài (vd chuỗi phân số trần do `splitNakedMath` tách ra) là `nowrap` và SVG được phép rộng vô hạn nên có thể tràn khỏi cột nội dung hẹp thay vì cuộn.
- **Hành vi đúng:** Inline formula cũng phải cuộn ngang trong giới hạn `max-width: 100%` như display.
- **Mức độ:** Thấp (hiển thị).
- **Tái hiện:** Đề có công thức inline rất dài → xem trên màn hình hẹp, công thức tràn khỏi khung câu hỏi.

### AUD-61 — `\dapAn{...}` không đóng ngoặc sẽ nuốt toàn bộ phần còn lại của câu
- **File:dòng:** `client/src/MathText.tsx:109-134` (`stripDapAn`: vòng quét ngoặc chạy tới hết chuỗi thì `end = i = value.length`, `cursor = end`, phần còn lại bị bỏ).
- **Mô tả:** Nguồn TeX lỗi (thiếu `}` đóng sau `\dapAn{`) khiến mọi chữ sau mốc đó biến mất khỏi màn hình mà không có cảnh báo nào.
- **Hành vi đúng:** Nếu không tìm thấy `}` đóng thì để nguyên văn bản gốc (không gỡ gì) thay vì xóa tới hết chuỗi.
- **Mức độ:** Thấp (chỉ khi nguồn lỗi).
- **Tái hiện:** Đề bài chứa `\dapAn{12` thiếu ngoặc đóng → toàn bộ nội dung sau đó không hiển thị.

### AUD-62 — `/thi/<token>/...` vẫn mở bài thi của `<token>`
- **File:dòng:** `client/src/ExamLink.tsx:18-25` (`parseExamLinkToken`: regex `^\/thi\/([A-Za-z0-9_-]+)` không neo cuối chuỗi).
- **Mô tả:** `/thi/abcXYZ/bat-ky` vẫn nhận token `abcXYZ` và mở bài thi đó, trong khi URL không phải là link thi hợp lệ. Hành vi đúng phải là chỉ nhận đúng dạng `/thi/<token>` (có thể kèm `/` cuối), còn lại coi như không có token.
- **Hành vi đúng:** Neo cuối regex (`^\/thi\/([A-Za-z0-9_-]+)\/?$`).
- **Mức độ:** Thấp.
- **Tái hiện:** Mở `/thi/<token-hợp-lệ>/xyz` → vẫn vào bài thi thay vì báo link không hợp lệ.

---

## NGHI VẤN CẦN XÁC MINH (41 mục còn mở + 1 mục đã xác nhận thành lỗi AUD-26 — trông lạ, chưa đủ căn cứ kết luận là lỗi)

### Auth & phân quyền
- **NQ-A1** — Giáo viên ngoài không tạo được link đăng ký vào lớp cho chính lớp mình. `getRegistrationLink`/`createRegistrationLink`/`setRegistrationLinkEnabled` (`actions.ts:7510–7565`) dùng `requireOwnerOrDemo` + `assertCourseScope(ctx, courseId, demo)` (mặc định `teacherId = 0`) — giáo viên ngoài gọi sẽ bị "Chỉ chủ sở hữu…". Nếu link đăng ký là tính năng chỉ dành cho khóa bán của owner thì đây là thiết kế; nếu giáo viên ngoài cũng được dùng thì đây là lỗi phân quyền ngược (quá chặt). Tương tự `listOrders`/`markOrderPaid` owner-only có vẻ đúng vì đơn là của owner.
- **NQ-A2** — `studentByCode` khi `demo === undefined` thì bỏ lọc `isDemo` (`actions.ts:3591–3594`: nhánh `demo === undefined` chỉ khớp hash). Hầu hết nơi gọi đều kiểm tra lại `student.isDemo` (vd `redeemActivationCode` :7478, `getCourse` :6164, `setVideoMark`), nhưng `listMyEnrollments` (:7497) không kiểm tra lại — tuy chỉ trả dữ liệu của chính học sinh đó nên tác động thấp. Nên chuẩn hóa: luôn yêu cầu `demo` rõ ràng.
- **NQ-A3** — Cookie owner `Secure` phụ thuộc env. `owner.ts:192–208`: `Secure` chỉ khi `OWNER_COOKIE_SECURE=1`; `docker-compose.yml:29` đã bật `"1"`, nhưng nếu chạy không qua compose/env này thì cookie có thể đi qua HTTP. Không có `Domain` (tốt — host-only, apex ≠ www tách riêng, đúng như yêu cầu). Không có CSRF token cho `POST /owner/login|logout`, nhưng `SameSite=Lax` đã chặn phần lớn CSRF cross-site POST.
- **NQ-A4** — Token giáo viên/học sinh nằm ở `localStorage` (`client/src/api.ts:58–67` `ht-teacher-token`; `App.tsx:4064–4067` `ht-student-code`/`ht-student-session`) — mọi mã XSS đều đọc được, khác với cookie owner `HttpOnly`. Đây là mẫu thiết kế hiện tại (token phải gửi qua action JSON), chỉ ghi nhận để cân nhắc.
- **NQ-A5** — Email enumeration qua thông báo lỗi phân biệt: `requestEmailLoginCode` (:8219) "Email này chưa có trong hồ sơ…", `requestTeacherLoginCode` "Email này chưa đăng ký…", `registerTeacher` "Email này đã đăng ký…" — kẻ ngoài dò được email nào đã đăng ký. Mức thấp, cân nhắc trả thông báo chung.
- **NQ-A6** — `getOrCreateSelfServiceExamLink` (:12067) là public và tạo link mở (showAnswers=true, immediate). Đúng mục đích nút "Làm bài thi này", nhưng ai cũng lấy được token `/thi/` của mọi đề thư viện đã duyệt mà không cần đăng nhập — chấp nhận được chỉ khi đề đã duyệt được coi là công khai cho học sinh.
- **NQ-A7** — `startExamAttempt` chế độ `open` nuốt lỗi đăng nhập thành khách (`actions.ts:12424–12430`: phiên/mã sai thì `loggedIn = null` và làm bài như khách). Có comment ghi rõ là cố ý để tải lại trang vẫn làm tiếp; chỉ ghi nhận vì nó làm mờ ranh giới đã-đăng-nhập/khách.

### Chấm điểm / tính điểm
- **NQ-G1** — Đề luyện bỏ qua mức đã level-up: `buildPracticeExamDraft` (`:5502`) gọi `practiceLevelsFor(item.weakestLevel, analysis.bandCapLevel)` — dùng trần band, không dùng `unlockedMaxLevel`, trong khi `studentLevelInfo` (`:5439–5442`) trả `unlockedMaxLevel` cho thư viện. → **Đã xác nhận là lỗi, xem AUD-26.**
- **NQ-G2** — Điểm tổng đã chốt vs tỉ lệ phần sau khi sửa đề: `computeExamReport` đường link (`:2225–2240`) tính `perPart`/`objectiveTotal` theo câu còn trong đề hiện tại, nhưng `scoreHundredths` lấy số đã chốt lúc nộp. Nếu giáo viên sửa/xóa câu sau khi đã có bài nộp, điểm tổng và tỉ lệ từng phần lệch nhau. Cần xác minh quy trình có cho sửa đề đã có lượt nộp không.
- **NQ-G3** — `optionOrderJson` hỏng: `gradeShareRow`/`submitGeneratedExam` dùng `order.indexOf(...)` trả `-1` khi thứ tự không phải hoán vị → chấm sai (an toàn theo hướng không cho điểm nhầm). Chỉ xảy ra khi dữ liệu thứ tự đã hỏng; không có đường sinh nào trong code tạo ra thứ tự hỏng (`freshOptionOrder` `:2497–2505`, `composeOptionOrder` `:2511–2513` đều đúng).
- **NQ-G4** — Làm tròn kép ở điểm trung bình báo cáo: `:2290–2292` trung bình trên điểm từng em đã làm tròn 2 chữ số → lệch tối đa ~0,005, không đáng kể.

### Luồng thi qua link
- **NQ-L1** — Xáo câu ở link không giữ Phần + nhóm mức: `buildNewAttempt` dùng `shuffled(questionIds)` toàn bộ (`actions.ts:12391`), không dùng `permuteQuestionsWithinLevelBands` — quy tắc "câu chỉ đổi chỗ trong cùng Phần + cùng nhóm mức 1–2/3–4" (`actions.ts:2458-2465`). Không rõ cố ý nới cho link thi hay lệch quy tắc trộn mã đề.
- **NQ-L2** — Client và server lệch nhau về `showAnswers`: màn kết quả dùng `exam.showAnswers`/`hideWrongAnswers` LIVE từ link (`ExamLink.tsx:502`), server lọc theo snapshot của attempt. Giáo viên tắt `showAnswers` sau khi học sinh bắt đầu: UI ẩn nhưng gọi trực tiếp `getExamAttemptResult` vẫn trả đủ `answerTex`; ngược lại bật sau thì UI hiện khung đáp án trống. (Snapshot là chủ trương có ghi trong schema, nên đây là lệch tầng hiển thị chứ chưa chắc là rò rỉ.)
- **NQ-L3** — `getOrCreateSelfServiceExamLink`: (a) hai lần bấm đồng thời có thể tạo 2 link tự phục vụ trùng nhau (check-then-insert không khóa, `:12052-12106`); (b) nó có thể "dùng chung" luôn link do giáo viên tạo tay nếu trùng khớp toàn bộ config — link đó sau đó thuộc về cả hai luồng.
- **NQ-L4** — `createExamShareLink` không kiểm tra đề thư viện đã `published`: link cho đề nháp vẫn thi được (`:12011-12049`), trong khi `getOrCreateSelfServiceExamLink` thì có kiểm tra. Không rõ cố ý (giáo viên tự test đề nháp) hay thiếu.
- **NQ-L5** — `shareLinkTimeMs` nuốt lỗi im lặng: chuỗi giờ parse không được → `null` (`:4462-4467`) — giờ mở/đóng nhập sai định dạng biến thành "không giới hạn" mà không báo lỗi.
- **NQ-L6** — Nhánh open gắn `studentId` theo `accessCode` bất kỳ (`:12430-12433`): ai biết mã học sinh của người khác có thể tạo attempt ghi điểm vào hồ sơ người đó (mã học sinh vốn là credential, nhưng tên khách nhập không được đối chiếu với hồ sơ).
- **NQ-L7** — `getOrCreateSelfServiceExamLink` chặn giáo viên khác: giáo viên đã đăng nhập xem đề của giáo viên khác bị `assertRowOwner` ném lỗi (`:12071-12077`) nên không dùng được nút "Làm bài thi này" trên đề đã duyệt của người khác.
- **NQ-L8** — `studentByCode` có fallback Demo (`:3589-3627`): mã sai ở phạm vi Demo trả về học sinh Demo đầu tiên — ngoài phạm vi link nhưng ảnh hưởng nhánh open khi `demo=true`. (Xem thêm AUD-43.)

### Học sinh
- **NQ-S1** — Đề luyện không lọc theo khối: truy vấn ngân hàng trong `buildPracticeExamDraft` (`server/src/actions.ts:5505-5509`) chỉ lọc `lesson` + `approved` + `demo` + `owner`, không lọc `grade`, trong khi `student.grade` đã có sẵn. Nếu cùng tên bài tồn tại ở nhiều khối thì học sinh có thể nhận câu khác khối. Chưa xác minh được tên bài có trùng liên khối trong dữ liệu thật không.
- **NQ-S2** — Level-up và tỉ lệ yếu đếm lượt làm, không đếm câu riêng biệt: `levelTotals` (`server/src/actions.ts:5377-5381`) và bucket yếu đều cộng dồn mọi lượt trả lời; 5 lượt đúng cùng 1 câu mức trần cũng đủ mở mức, 1 câu sai 3 lần cũng đủ kết luận yếu 1 bài. Spec ghi "≥5 câu" — chưa rõ "câu" ở đây là lượt làm hay câu riêng biệt.
- **NQ-S3** — Chặn hồ sơ chỉ là chặn ở UI cổng học sinh: không action server nào kiểm tra `profileCompleted` (chỉ `saveStudentProfile`, `server/src/actions.ts:11060`, set cờ `true`). Học sinh mở link thi `/thi/<token>` (kể cả dạng khách) hoặc gọi API trực tiếp vẫn học/làm bài được mà không cần hoàn thiện hồ sơ. Trong cổng thì chặn đúng: không nút Bỏ qua, `openProfileForm` ép mode onboarding (`App.tsx:2211`), `useEffect` mở lại sau mỗi lần đăng nhập (`App.tsx:2216-2221`), backdrop phủ kín (`client/src/theme.css:2455`); nhưng form không có focus trap nên chưa kiểm chứng được người dùng bàn phím có Tab ra điều khiển phía sau modal được không.
- **NQ-S4** — Mục đích cũ midterm/final không được chuẩn hoá khi lưu lại: radio hiển thị đúng (`App.tsx:2087` — midterm/final đều tick "Ôn tập kiểm tra"), nhưng nếu học sinh không đổi lựa chọn thì `save` gửi nguyên `"midterm"`/`"final"` (`App.tsx:2051-2065`) nên DB giữ giá trị cũ vĩnh viễn. Hiện không gây sai hành vi vì `listExamLibrary` chỉ phân biệt `reference` (`server/src/actions.ts:10686`), nhưng dữ liệu không hội tụ về `"exam"`.
- **NQ-S5** — Ô điểm `type="number"` với placeholder "7,5": (`App.tsx:2085`) trình duyệt ở locale không nhận dấu phẩy có thể trả về rỗng → lưu `null` im lặng thay vì 7,5. Chưa kiểm chứng trên trình duyệt thật; phía client đã xử lý đúng khi giá trị về được (`replace(",", ".")`, `App.tsx:2051-2053`; "7,5,0" → NaN → báo lỗi, không lưu sai).
- **NQ-S6** — `weakTopics` ở dashboard không có ngưỡng mẫu: `loadStudentDashboard` (`server/src/actions.ts:3728-3770`) liệt kê mọi topic có ≥1 câu sai thành "cần ôn", không cần ≥3 câu hay ≥50% như `analyzeStudentWeakness` — 1 sai/1 làm cũng hiện. Có thể là chủ ý (danh sách gợi ý, không phải kết luận yếu).
- **NQ-S7** — `studentLevelInfo` dùng `leveledUp` của snapshot cũ dù band đã đổi (`server/src/actions.ts:5439-5440`): bản ghi mở mức từ band cũ có thể hiện sai ngữ cảnh khi điểm hồ sơ/band đã thay đổi.
- **NQ-S8** — `analyzeClassWeakness` đếm đề dùng lại vào số "đã tạo": đề nháp cũ được dùng lại (`reused: true`) vẫn làm `built += 1`, nên toast "tạo N đề" gồm cả đề đã có từ trước.

### Giáo viên
- **NQ-T1** — Nhánh báo cáo trong `teacherChat` chạy trước nhánh soạn câu hỏi/nhiệm vụ (`actions.ts:11840` đặt trước nhánh soạn ở ~`:11900`). Câu hỏi vừa chứa từ kết quả (`điểm`, `yếu`, `thống kê`) vừa chứa `đề`/`kiểm tra` — vd "soạn câu hỏi về điểm yếu của đề kiểm tra giữa kỳ" — sẽ bị lái sang báo cáo đề thay vì soạn nháp. Cần Alpha xác nhận thứ tự ưu tiên mong muốn.
- **NQ-T2** — `computeExamReport` không tự kiểm tra `isDemo` của đề (`actions.ts:2175-2178`: lấy đề theo `id` rồi `assertRowOwner` — mà `assertRowOwner` ở `:74-78` chỉ so `ownerId`, không so `isDemo`). Đường chat hiện lọc đề theo `isDemo` trước nên chưa khai thác được qua chat, nhưng đây là chốt chặn thiếu: cùng một `id` số ở hai bảng `generatedExams`/`libraryExams` lại là hai đề khác nhau (hai dãy id riêng), nên nếu sau này có đường gọi với id đề thư viện, báo cáo sẽ âm thầm trả số liệu của đề đã tạo trùng id.
- **NQ-T3** — Link chia sẻ đề tạo được cho cả đề nháp (`createExamShareLink`, `actions.ts:12011`: không kiểm tra `status`/`published`), trong khi nút "Làm bài thi này" (`getOrCreateSelfServiceExamLink`) bắt đề phải `published`. Chưa rõ đây là chủ đích (giáo viên tự tạo link cho đề nháp để thử) hay thiếu sót — cần Alpha chốt. (Xem thêm NQ-L4.)
- **NQ-T4** — `registeredCount`/`guestCount` phân biệt khách bằng tiền tố tên (`actions.ts:2323-2326`: `name.startsWith("Khách: ")`). Học sinh đã đăng ký nào tên bắt đầu bằng "Khách: " sẽ bị đếm nhầm sang khách; nên phân biệt bằng `studentId === null` thay vì tên hiển thị. Rất khó gặp, chỉ là code giòn.
- **NQ-T5** — `scoreFromCell` chỉ thay dấu phẩy đầu tiên (`App.tsx:874`: `.replace(",", ".")`). `7,5` đúng, nhưng `1,000` thành `1.000` → điểm 1 thay vì bị loại; và CSV phân cách bằng dấu phẩy mà điểm ghi `7,5` không có ngoặc kép sẽ bị tách thành hai cột (điểm thành 7) — mẫu CSV dùng `7.5` nên mẫu thì an toàn, chỉ file do Excel Việt xuất tay mới gặp.
- **NQ-T6** — Zod ở `importStudents`/`createStudent` từ chối cả lô khi một giá trị Khối/Điểm sai kiểu (vd `grade:"13"`, `latestMathScore:11`): lỗi ném ra toàn bộ action thay vì bỏ qua theo dòng. Phía client đã lọc trước (`gradeFromCell`/`scoreFromCell` trả `undefined` cho giá trị sai) nên chỉ gọi API trực tiếp mới gặp — hành vi này có thể là chủ đích.

### Client state & điều hướng
- **NQ-C1** — Hai loại phiên học sinh không xóa lẫn nhau. `verify()` (đăng nhập email, `App.tsx:2252-2260`) chỉ gọi `onSession` mà không xóa `ht-student-code`; `login()` (mã học sinh) chỉ gọi `onAccessCode` mà không xóa `ht-student-session`; dashboard ưu tiên session (`App.tsx:2135,2260`). Đường vào chính bị cổng đăng nhập chặn (phải đăng xuất mới đổi cách đăng nhập), nhưng `ExamLink.tsx:245` ghi `ht-student-session` trực tiếp vào localStorage khi đăng nhập trong bài thi, nên một trình duyệt có thể mang mã của học sinh A + session của học sinh B cùng lúc. Cần xác minh phía máy chủ ưu tiên loại chứng thực nào khi cả hai được gửi cùng lúc (thư viện đề và `listMyClasses` gửi cả hai).
- **NQ-C2** — Ghép bài học theo tên (title) thay vì id. `BankPushPicker` (`ExamLibrary.tsx`) và `MultiDraftReview` (`QuestionBank.tsx:2655-2662`, `lessons.find(item => item.title === ...)`) đều đối chiếu bài học bằng `title`. Nếu hai khối khác nhau có bài trùng tên, câu có thể rơi nhầm khối/bài. Chưa xác minh máy chủ có cấm trùng tên bài học trong khác khối hay không.
- **NQ-C3** — `isNonMathLibraryQuestion` phụ thuộc định dạng section " › ". `ExamLibrary.tsx:277` tách section bằng `" › "`. Nếu máy chủ trả section theo định dạng khác (nối bằng ký tự khác), cả mục cha + mục con thành một chuỗi duy nhất và nhánh kiểm tra marker Toán được ưu tiên trước trong cùng một phần tử, có thể khiến câu phi Toán (vd mục con Văn dưới mục cha có chữ "TOÁN"?) được coi là Toán và hiện nút đưa vào ngân hàng. Cần xác minh định dạng `section` thật mà máy chủ lưu/trả.
- **NQ-C4** — Hàng đầu của mọi bảng tabular luôn vẽ thành `<thead>`. `MathText.tsx` (`TexTableView`: `const [first, ...rest] = table.rows`, hàng đầu luôn vào `<thead>`). Đúng khi hàng đầu là tiêu đề, sai khi bảng TeX không có hàng tiêu đề (hàng dữ liệu đầu tiên bị in đậm/căn kiểu tiêu đề). Cần xác minh quy ước bảng trong nguồn đề có luôn coi hàng đầu là tiêu đề hay không.
- **NQ-C5** — Phân trang vô hạn có thể kẹt ở cùng một offset. `QuestionBank.tsx:735` và `:2803`: `getNextPageParam` trả `last.offset + last.questions.length` khi còn `total` — nếu máy chủ trả một trang rỗng giữa chừng (vd câu bị xóa đồng thời), offset không tăng và nút "Tải thêm" tải mãi cùng một trang rỗng. Chưa gặp trong thực tế, chỉ là trường hợp biên.
- **NQ-C6** — `letterFromAnswer` mặc định đáp án trắc nghiệm thành "A". `QuestionBank.tsx:175-181`: đáp án rỗng/không hợp lệ → `"A"`, và `validate()` không bắt buộc giáo viên phải chọn đáp án một cách tường minh. Câu trắc nghiệm mới tạo có thể được lưu với đáp án A mà giáo viên chưa từng chọn. (Giảm nhẹ: radio A hiển thị đang được chọn nên giáo viên nhìn thấy mặc định này.)
- **NQ-C7** — Đăng xuất chủ sở hữu không xóa `ht-teacher-token`. `App.tsx:3830` chỉ gọi `/owner/logout` rồi invalidate `workspace`. Nếu cùng trình duyệt trước đó đã đăng nhập vai trò giáo viên ngoài, token đó còn lại và lần tải workspace sau có thể nhận diện lại thành giáo viên đó thay vì về trang công khai. Cần xác minh thứ tự ưu tiên cookie owner vs `teacherToken` phía máy chủ.
- **NQ-C8** — Tab học sinh không tạo entry lịch sử. `pickSection` (`App.tsx:2183-2188`) chỉ ghi `localStorage`; Back của trình duyệt rời khỏi cổng học sinh thay vì về tab trước (F5 thì khôi phục đúng nhờ localStorage). Có thể là thiết kế có chủ ý — cần Alpha xác nhận.
- **NQ-C9** — `getTikzImage` không có cache/dedup phía client. `TikzFigure.tsx` (`useEffect` theo `code`) gọi action cho mỗi khối TikZ mỗi lần mount — cùng một mã xuất hiện ở danh sách + chi tiết sẽ gọi lại. Máy chủ cache theo hash nên chỉ tốn thêm request, không sai dữ liệu.

---

## PHỤ LỤC — Những chỗ đã kiểm và kết luận đúng (không thấy lỗi)

- **Câu bỏ trống:** cả hai đường chấm đều chặn đúng — TN dùng `value.trim() === "" → NaN` (`:4522–4533`, `:9588–9592`), Đ/S ý trống thành `"" ≠ pattern`, TLN có chốt `value.trim() !== ""` (`:4534`, `:9603`). Lỗi cũ `Number("") === 0` đã được sửa ở cả hai đường.
- **Xáo trộn đáp án:** ánh xạ đúng cả hai chiều — chấm qua `order[displayedIndex]`, hiển thị đáp án qua `order.indexOf(correctIndex)`; Đ/S xáo theo cặp `[0,1]/[2,3]` rồi map ngược bằng `indexOf`; `displayedAnswer` (`:2555`) và `remapTrueFalseExplanation` (`:2611`) nhất quán. `saveExamAnswer` upsert theo `(attemptId, questionId)` nên không trùng dòng đáp án (`:12461–12495`); `finalizeExamAttempt` có chốt idempotent, nộp lại trả kết quả đã lưu (`:4563–4583`).
- **Làm tròn:** chỉ một lần `Math.round` cuối (`:4555`); chia 0 được chặn (`objectiveTotal > 0`, `:2280`); không thể có điểm âm (chỉ đếm câu đúng).
- **Ngưỡng:** band đúng như chốt — Yếu <5, TB 5–<6,5, Khá 6,5–<8, Giỏi 8–<9, XS ≥9 (`bandFromScore` `:5234–5242`); chỗ yếu = sai ≥50% trên ≥3 câu; level-up đúng ≥80% với ≥5 câu ở mức trần, đã mở thì giữ (`:5374–5390`); đề luyện đúng 10 câu khi đủ (`PRACTICE_EXAM_QUESTION_COUNT = 10`, `:5228`), loại câu đã trả lời đúng, ưu tiên câu đã sai.
- **OTP học sinh/giáo viên:** TTL 20 phút, dùng 1 lần (`usedAt` kiểm tra + đặt trước khi cấp token), tối đa 5 lần thử/mã, cooldown 60s, tối đa 5 mã/giờ; chỉ mã mới nhất được xét nên mã cũ hết hiệu lực khi xin mã mới.
- **Session:** học sinh và giáo viên đều token 32 byte ngẫu nhiên → 64 hex, chỉ lưu SHA-256, TTL 30 ngày, kiểm tra `expiresAt`.
- **Owner:** đổi mật khẩu xóa toàn bộ session; logout thu hồi đúng session; chưa đặt mật khẩu thì login luôn 401; `requireOwner` chỉ tin `ctx.viewer.isOwner` (cookie), `teacherToken` không bao giờ cho quyền owner.
- **Giáo viên bị khóa:** `setTeacherStatus` suspend xóa toàn bộ `teacherSessions`; `resolveActingTeacher` chặn `suspended`.
- **Mã đăng ký vào lớp:** token 36 hex ngẫu nhiên; `submitPublicRegistration` kiểm tra `enabled`, email trùng trả `alreadyRegistered: true` không tạo trùng hồ sơ và không ghi danh ké; `getPublicRegistration` chỉ trả metadata, không lộ đáp án/thông tin giáo viên.
- **Mã lớp 6 ký tự:** `crypto.getRandomValues`, bảng chữ 32 ký tự; `getClassByCode` chỉ trả lớp `published`; `requestClassJoin` tôn trọng `pending`/`approved` + `autoApprove`, trùng thì trả trạng thái hiện có thay vì tạo trùng; `studentTeacherIds` chỉ tính membership `approved` nên học sinh chờ duyệt không đọc được đề/lớp của giáo viên đó.
- **Không rò đáp án qua action public:** `getPublicExamByToken` chỉ trả tên đề/số câu/cửa sổ thời gian; `getExamLibraryItem` giấu `answerTex`/`explanationTex` với người không quản lý; `previewExamByShareCode` chỉ trả tên + số câu; `forkExamByShareCode` chỉ sao chép khi có mã chia sẻ.
- **Demo:** mã demo công khai `DEMOA001/B/C001` không đọc được đề thật — `studentTeacherIds` của học sinh Demo rỗng, và mọi đường đọc đều kiểm tra lại `isDemo`.
- **Khối suy từ tên lớp:** `gradeFromClassName` (`App.tsx:2010-2017`, regex `/(?:^|\D)(10|11|12)(?!\d)/`) — "Lớp 10"→10, "12A1"→12, "10T2"→10, "Lớp DEMO"→"", "123"→"" — đúng cả 5 trường hợp và các biên.
- **Hết giờ chặn ở server, không dựa đồng hồ client:** kiểm tra deadline ở resume, `saveExamAnswer`, `recordTabSwitch`, `submitExamAttempt`; `deadline = min(now + duration, closeAt)`. Đồng hồ client sai chỉ làm sai hiển thị.
- **Token link duy nhất/không đoán được:** `randomLinkToken` 18 byte crypto random (144 bit), cột `token` unique. Trùng va chạm không đáng kể.
- **Xáo ổn định trong suốt bài làm:** `questionOrderJson`/`optionOrderJson` snapshot riêng từng attempt lúc tạo; resume dùng đúng order đã lưu; tải lại trang không xáo lại.
- **Bài nộp trống = 0 điểm, không lỗi; double-submit tuần tự idempotent.**
- **Hiện đáp án/kết quả đúng quyền (server là nguồn thật):** `filterShareAttemptResults` lọc theo snapshot của attempt; `getExamAttemptResult` khi `in_progress` trả `results: []`; `after_close` khi chưa tới `closeAt` thì ẩn điểm.
- **Hồ sơ:** `saveStudentProfile` chỉ giữ `examInterests` khi khối 12; `grade` enum, điểm zod `0–10` nullable; kỳ thi quan tâm chỉ hiện khi khối 12; mục đích cũ hiển thị đúng ở form mới.
- **Nguồn phân tích chỗ yếu:** đủ 3 nguồn (quiz trong khóa, đề đã tạo trong app + qua link, đề thư viện qua link); **không đếm trùng** giữa nhánh B và C; câu tự luận (`correct = null`) bỏ qua ở cả B và C; bài nháp/chưa nộp không tính.
- **Học sinh Xuất sắc:** `buildPracticeExamForStudent` và `analyzeClassWeakness` đều từ chối với `reason: "excellent"`.
- **Nhiệm vụ tự hoàn thành:** `completeMatchingAssignments` được gọi đúng khi nộp bài luyện, nộp đề trong app, xem xong video.
- **Mã chia sẻ 6 ký tự:** `generateUniqueShareCode` kiểm tra cả hai bảng `library_exams` + `generated_exams`, có unique index riêng từng bảng; fork chạy trong transaction, `shareCode:null`, `ownerId` = người nhận nên không sửa được bản gốc.
- **Link đăng ký tắt:** `submitPublicRegistration` chặn `!link.enabled`; tạo lại link đang tắt thì bật lại cùng mã.
- **Chia 0 / trung bình rỗng:** `calcSpec` (`QuestionBank.tsx:90-99`) đã chặn `if (total > 0)` trước phép chia; điểm trung bình và tỉ lệ % trong các màn hình đã kiểm không có phép chia cho 0 lộ ra.
- **Chặn câu phi Toán vào ngân hàng:** client ẩn nút với `isNonMathLibraryQuestion` và máy chủ chặn lại bằng `classifyTexQuestionForFilter` trong `addLibraryQuestionToBank` — hai lớp khớp nhau.
- **Đổi câu ("Đổi câu này"):** client chỉ hiển thị ứng viên do `listSwapCandidates` trả về (cùng bài/dạng/mức, chưa có trong đề), giữ nguyên vị trí qua `swapExamQuestion`.
- **Session persistence sau đăng xuất:** `onStudentLogout` xóa cả `ht-student-code` và `ht-student-session`; đăng xuất giáo viên ngoài xóa token + reload; token giáo viên hết hạn thì bị xóa và tải lại workspace.

## Ghi chú cuối

- **Cần Alpha chốt (quyết định sản phẩm / chính sách, không phải bug kỹ thuật thuần):** AUD-04 + AUD-05 (đổi luật chấm sang thang Bộ GD — cần lưu điểm từng phần); AUD-47 (học sinh có được làm lại đề sau khi nộp không); NQ-L4 / NQ-T3 (link cho đề nháp có phải chủ ý không); NQ-T1 (thứ tự ưu tiên nhánh báo cáo vs soạn câu hỏi trong chat); NQ-C8 (tab học sinh không tạo entry lịch sử có phải chủ ý không).
- **Không sửa gì trong đợt audit này** — mọi mục trên chỉ là báo cáo. Sửa theo thứ tự ưu tiên ở đầu file sau khi Alpha gật.
