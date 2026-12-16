-- Tỉnh/thành phố giáo viên giảng dạy cho header Word/TeX (đợt nâng cấp 17/12/2026).
ALTER TABLE teachers ADD COLUMN province text DEFAULT '' NOT NULL;
