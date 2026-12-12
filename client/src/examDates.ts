// ===== Đồng hồ đếm ngược kỳ thi trên mặt tiền (mục 2 lộ trình) =====
// Ngày thi nằm Ở MỘT CHỖ DUY NHẤT là file này. Khi H-SCA công bố lịch
// chính thức (cron đang theo dõi hằng ngày), chỉ cần sửa entry H-SCA dưới
// đây (thêm examDate) rồi deploy lại — không sửa chỗ khác.
// Nguồn ngày thi: file nghiên cứu
// ~/workspace/goals/online-math-learning-app/files/nghien-cuu-lich-thi-2026-2027.md
// - V-ACT 2027: công bố tại hội nghị ĐHQG-HCM 27/11/2026 (VTV, Tuổi Trẻ,
//   VnExpress, Lao Động đưa tin thống nhất).
// - Tốt nghiệp THPT 2027: ngày thi 11–12/06/2027 DỰ KIẾN theo
//   QĐ 2308/QĐ-BGDĐT — phải luôn hiện chữ "dự kiến" cạnh ngày này.
// - H-SCA 2027: CHƯA CÓ NGÀY chính thức — không bịa ngày, không đếm
//   ngược giả; chỉ hiện "Chưa có lịch chính thức — dự kiến tháng 4–5/2027".

export type ExamCountdownEntry = {
  id: string;
  // Tên kỳ thi hiển thị trên thẻ.
  name: string;
  // Ngày thi đầu tiên (đếm ngược tính tới ngày này). null = chưa có lịch.
  examDate: Date | null;
  // Dòng ngày thi hiển thị. null = tự format từ examDate.
  dateText?: string;
  // Hiện "(dự kiến)" cạnh ngày thi.
  tentative?: boolean;
  // Dòng đợt đăng ký, vd "Đăng ký: 22/01–12/02/2027". Bỏ trống nếu chưa có.
  registration?: string;
  // Link trang thông tin chính thống của kỳ thi (chỉ link chính thống).
  infoUrl: string;
  infoLabel: string;
};

export const EXAM_COUNTDOWN_ENTRIES: ExamCountdownEntry[] = [
  {
    id: "vact-1",
    name: "V-ACT 2027 — Đợt 1",
    examDate: new Date(2027, 2, 28),
    registration: "Đăng ký: 22/01–12/02/2027",
    infoUrl: "https://thinangluc.vnuhcm.edu.vn",
    infoLabel: "Cổng đăng ký V-ACT (ĐHQG-HCM)",
  },
  {
    id: "vact-2",
    name: "V-ACT 2027 — Đợt 2",
    examDate: new Date(2027, 4, 23),
    registration: "Đăng ký: 12–22/04/2027",
    infoUrl: "https://thinangluc.vnuhcm.edu.vn",
    infoLabel: "Cổng đăng ký V-ACT (ĐHQG-HCM)",
  },
  {
    id: "hsca",
    name: "Đánh giá năng lực chuyên biệt (H-SCA) 2027",
    examDate: null,
    dateText: "Chưa có lịch chính thức",
    infoUrl: "https://dgnl.hcmue.edu.vn",
    infoLabel: "Trang H-SCA (ĐH Sư phạm TP.HCM)",
  },
  {
    id: "tot-nghiep",
    name: "Thi tốt nghiệp THPT 2027",
    examDate: new Date(2027, 5, 11),
    dateText: "11–12/06/2027",
    tentative: true,
    infoUrl: "https://moet.gov.vn",
    infoLabel: "Bộ Giáo dục và Đào tạo",
  },
];

// Số ngày còn lại tới ngày thi, tính động theo ngày hiện tại (mốc 0h địa
// phương). Hôm thi = 0, đã qua = số âm. Không ghi cứng số ngày ở đâu cả.
export function daysUntil(target: Date, from: Date = new Date()): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

export function formatExamDate(date: Date): string {
  return date.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
}

// Dòng chữ đếm ngược hiển thị trên thẻ: "Còn 108 ngày" / "Thi hôm nay" /
// "Đã thi xong". H-SCA (chưa có ngày) không dùng hàm này.
export function countdownLabel(days: number): string {
  if (days > 0) return `Còn ${days} ngày`;
  if (days === 0) return "Thi hôm nay";
  return "Đã thi xong";
}
