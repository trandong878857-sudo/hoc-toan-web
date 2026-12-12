import { useSyncExternalStore } from "react";

// Nút chuyển giao diện sáng / tối dùng chung toàn app.
//
// Nguồn sự thật là một store module-level nhỏ (giống cách Toast dùng kênh
// module-level): mọi nút chuyển trên trang — thanh tiện ích chung ở trên
// cùng và nút gọn trong đầu khung chat Trợ lý giáo viên — đều đọc/ghi qua
// store này nên bấm ở đâu cũng đồng bộ ngay, không cần tải lại trang.
//
// Lựa chọn lưu ở localStorage của chính trình duyệt người dùng đó
// (khóa "ht-theme"); localStorage bị chặn (tab ẩn danh / chế độ chặn lưu trữ) thì
// vẫn giữ được trong phiên nhờ biến nhớ. Lần đầu chưa có lựa chọn thì
// theo chế độ của thiết bị (prefers-color-scheme) và còn tiếp tục theo
// khi thiết bị đổi chế độ — tới khi người dùng bấm nút chọn tay một lần.
// Đây chỉ là tùy chọn hiển thị: không chạm dữ liệu, không liên quan tới
// phạm vi dữ liệu.
export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "ht-theme";

let current: ThemeMode | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function systemTheme(): ThemeMode {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

function storedTheme(): ThemeMode | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

function resolveTheme(): ThemeMode {
  if (current) return current;
  // Script khởi tạo trong index.html đã đặt data-theme trước khi React
  // chạy để tránh chớp màu — tôn trọng giá trị đó trước tiên.
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") {
    current = attr;
    return attr;
  }
  current = storedTheme() ?? systemTheme();
  return current;
}

function applyTheme(next: ThemeMode, persist: boolean) {
  current = next;
  document.documentElement.setAttribute("data-theme", next);
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Trình duyệt chặn lưu trữ: lựa chọn vẫn giữ trong phiên hiện tại.
    }
  }
  for (const listener of listeners) listener();
}

function ensureInit() {
  if (initialized) return;
  initialized = true;
  applyTheme(resolveTheme(), false);
  try {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (event: MediaQueryListEvent) => {
      // Chỉ tự theo thiết bị khi người dùng chưa từng chọn tay.
      if (!storedTheme() && !currentExplicit) applyTheme(event.matches ? "dark" : "light", false);
    };
    if (typeof media.addEventListener === "function") media.addEventListener("change", onSystemChange);
  } catch {
    // Không theo dõi được thay đổi hệ thống thì giữ chế độ hiện tại.
  }
}

// Người dùng đã bấm chọn tay trong phiên này chưa (kể cả khi localStorage
// bị chặn nên storedTheme() không thấy được lựa chọn đã lưu).
let currentExplicit = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ThemeMode {
  return resolveTheme();
}

export function useThemeMode(): { theme: ThemeMode; toggleTheme: () => void } {
  ensureInit();
  const theme = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const toggleTheme = () => {
    currentExplicit = true;
    applyTheme(theme === "dark" ? "light" : "dark", true);
  };
  return { theme, toggleTheme };
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useThemeMode();
  const isDark = theme === "dark";
  const label = isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối";
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
