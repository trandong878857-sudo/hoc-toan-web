-- Giao diện sáng/tối theo tài khoản (Alpha 13/12/2026): khách mặc định
-- sáng; HS/GV/admin đổi thì lưu riêng cho chính tài khoản đó.
ALTER TABLE settings ADD COLUMN owner_theme_mode text DEFAULT 'light' NOT NULL;
ALTER TABLE students ADD COLUMN theme_mode text DEFAULT 'light' NOT NULL;
ALTER TABLE teachers ADD COLUMN theme_mode text DEFAULT 'light' NOT NULL;
