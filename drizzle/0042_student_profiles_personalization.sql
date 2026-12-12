-- Migration 0042: hồ sơ cá nhân hóa học sinh (Alpha 04/12).
-- Chỉ ADD COLUMN, không rebuild bảng nào (tránh bẫy RENAME + khóa ngoại
-- của migration 0038: SQLite tự viết lại FK khi RENAME bảng).
-- grade: khối lớp "10"/"11"/"12" (khác className là tên lớp kiểu "12A1").
-- latest_math_score: điểm kiểm tra Toán gần nhất thang 10 (NULL = chưa có
-- — khi đó thang 5 mức vẫn tính bằng proxy trung bình điểm đã nộp như cũ).
-- purpose: "midterm" (ôn giữa kỳ) | "final" (ôn cuối kỳ) | "reference"
-- (tham khảo tài liệu). exam_interests: JSON ["tn","vact","dgnl"] — chỉ
-- dùng khi khối 12. profile_completed: đã lưu hồ sơ lần nào chưa.
ALTER TABLE `students` ADD COLUMN `grade` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `latest_math_score` real;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `purpose` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `exam_interests` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `profile_completed` integer DEFAULT false NOT NULL;
