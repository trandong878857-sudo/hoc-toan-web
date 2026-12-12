import type { CapacitorConfig } from '@capacitor/cli';

// App native (Capacitor 9) bọc web app "Học Toán Online".
//
// KIẾN TRÚC — "remote URL", không bundle web vào app:
//   WebView native mở thẳng https://hocgihocdi.online (server.url dưới đây),
//   nên origin của app chính là domain thật. Nhờ vậy mọi thứ chạy y hệt
//   web, không cần sửa code: POST /actions, video /media/*, link chia sẻ,
//   điều hướng /thi/<token>, service worker PWA — tất cả đều là same-origin.
//   Mỗi lần deploy web là app native cũng cập nhật theo, không cần nộp bản
//   mới lên store chỉ vì sửa giao diện.
//
//   Vì sao không bundle client/dist vào WebView (origin capacitor://localhost)?
//   Chế độ đó đòi: (1) server phải trả CORS headers cho /actions (hiện server
//   không có header CORS nào, và WebView chặn fetch cross-origin dù server
//   không kiểm tra origin); (2) mọi URL tương đối trong client (/media/*,
//   /owner/*, link chia sẻ từ window.location.origin, điều hướng /thi/...)
//   phải viết lại thành tuyệt đối; (3) service worker PWA không đăng ký
//   được ổn định trên scheme capacitor://. Đó là việc của giai đoạn sau
//   (khi cần offline thật trong app); hiện tại remote URL là đúng và đủ.
//   Muốn đổi sang bundle thì chỉ cần bỏ `server.url` và làm 3 việc trên.
//
//   PWA (manifest + sw.js + icon trong client/public/) được GIỮ NGUYÊN:
//   app native tải cùng bản build web nên vẫn dùng được service worker
//   (đăng ký từ origin https://hocgihocdi.online như trên web).
const config: CapacitorConfig = {
  appId: 'online.hocgihocdi.app',
  appName: 'Học Toán Online',
  webDir: 'client/dist',
  server: {
    // Tải app từ site thật (HTTPS). Không dùng cleartext.
    url: 'https://hocgihocdi.online',
  },
};

export default config;
