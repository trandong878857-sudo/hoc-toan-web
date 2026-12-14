import { useRef, useSyncExternalStore, type KeyboardEvent } from "react";

// Bộ chọn HỌ MÀU giao diện (Theme Color Switcher) — tách riêng khỏi nút
// chuyển Sáng/Tối (ThemeToggle): Sáng/Tối là CHẾ ĐỘ nền, còn đây là HỌ
// MÀU (xanh dương đậm, đỏ rượu vang, vàng & cam, xanh lá, tím hiện đại,
// sáng tối giản). Mỗi họ màu định nghĩa trọn bộ token màu cho CẢ hai chế
// độ trong theme.css dưới selector [data-color-theme="<id>"] — chọn họ
// màu nào thì toàn site đổi màu ngay theo họ đó ở chế độ sáng/tối đang
// bật, không tải lại trang.
//
// Nguồn sự thật là một store module-level nhỏ (cùng khuôn với
// ThemeToggle): thuộc tính data-color-theme trên <html> + khóa
// localStorage "ht-color-theme" của chính trình duyệt. Script khởi tạo
// trong index.html đặt thuộc tính này TRƯỚC khi React chạy (đọc cùng
// khóa lưu) nên không chớp màu khi tải lại. localStorage bị chặn (tab ẩn
// danh / chế độ chặn lưu trữ) thì lựa chọn vẫn giữ trong phiên nhờ biến nhớ —
// không vỡ giao diện. Đây là tùy chọn hiển thị của trình duyệt, KHÔNG
// phải dữ liệu app: Đặt lại dữ liệu không được xóa lựa chọn
// này, và nó dùng chung cho cả hai vai giáo viên / học sinh.
export type ColorThemeId = "blue" | "wine" | "amber" | "green" | "violet" | "minimal";

export interface ColorThemeOption {
  id: ColorThemeId;
  name: string;
  description: string;
  /** Ba màu xem trước trên thẻ chọn (chính · phụ · nhạt). */
  swatches: readonly [string, string, string];
}

export const COLOR_THEME_OPTIONS: readonly ColorThemeOption[] = [
  { id: "blue", name: "Xanh dương đậm", description: "Chuyên nghiệp · tri thức · uy tín", swatches: ["#0d3f66", "#2f7fc4", "#bcd9f2"] },
  { id: "wine", name: "Đỏ rượu vang", description: "Nhiệt huyết · nổi bật · sang trọng", swatches: ["#7c2233", "#b23a4d", "#f2c9c2"] },
  { id: "amber", name: "Vàng & cam", description: "Sáng tạo · tích cực · năng động", swatches: ["#e8a020", "#ef7d1a", "#fbe3ae"] },
  { id: "green", name: "Xanh lá cây", description: "Phát triển · cân bằng · thân thiện", swatches: ["#0B6B4F", "#EEF2EF", "#F4F5F3"] },
  { id: "violet", name: "Tím hiện đại", description: "Sáng tạo · công nghệ · khác biệt", swatches: ["#5b3ea8", "#9b7ede", "#e3dcf7"] },
  { id: "minimal", name: "Sáng tối giản", description: "Nền trắng kem · chữ xanh đen · thanh lịch", swatches: ["#f3ead8", "#14323b", "#cfc4ae"] },
];

export const DEFAULT_COLOR_THEME: ColorThemeId = "green";
const STORAGE_KEY = "ht-color-theme";

let current: ColorThemeId | null = null;
const listeners = new Set<() => void>();

function isColorThemeId(value: unknown): value is ColorThemeId {
  return typeof value === "string" && COLOR_THEME_OPTIONS.some((option) => option.id === value);
}

function storedColorTheme(): ColorThemeId | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return isColorThemeId(value) ? value : null;
  } catch {
    return null;
  }
}

function resolveColorTheme(): ColorThemeId {
  if (current) return current;
  // Script khởi tạo trong index.html đã đặt data-color-theme trước khi
  // React chạy để tránh chớp màu — tôn trọng giá trị đó trước tiên.
  const attr = document.documentElement.getAttribute("data-color-theme");
  if (isColorThemeId(attr)) {
    current = attr;
    return attr;
  }
  current = storedColorTheme() ?? DEFAULT_COLOR_THEME;
  return current;
}

// Favicon logo sigma đổi màu theo họ màu + sáng/tối đang chọn: vẽ lại
// SVG data URI từ token --accent/--surface-2 hiện hành. Icon PNG/PWA
// tĩnh giữ bản xanh lá mặc định cho lúc cài app.
export function updateLogoFavicon(): void {
  try {
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--accent").trim() || "#0B6B4F";
    const surface = styles.getPropertyValue("--surface-2").trim() || "#EEF2EF";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${surface}"/><text x="32" y="45" font-size="38" font-weight="800" text-anchor="middle" fill="${accent}" font-family="system-ui,sans-serif">\u2211</text></svg>`;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.type = "image/svg+xml";
    link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = accent;
  } catch {
    // Không đổi được favicon thì giữ icon tĩnh, không chặn giao diện.
  }
}

function applyColorTheme(next: ColorThemeId, persist: boolean) {
  current = next;
  document.documentElement.setAttribute("data-color-theme", next);
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Trình duyệt chặn lưu trữ: lựa chọn vẫn giữ trong phiên hiện tại.
    }
  }
  updateLogoFavicon();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ColorThemeId {
  return resolveColorTheme();
}

export function useColorTheme(): { colorTheme: ColorThemeId; setColorTheme: (next: ColorThemeId) => void } {
  const colorTheme = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const setColorTheme = (next: ColorThemeId) => applyColorTheme(next, true);
  return { colorTheme, setColorTheme };
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 12.5l5 5L19.5 7" />
    </svg>
  );
}

// Mục "Giao diện website" trong panel hồ sơ (thanh pill "Giao diện" của
// cả giáo viên và học sinh): lưới thẻ theme theo ảnh tham chiếu — dải
// màu xem trước, tên, mô tả ngắn, dấu check + nhãn "Đang dùng" ở theme
// đang chọn. Là một radiogroup đúng chuẩn ARIA: mỗi thẻ là radio, phím
// mũi tên / Home / End di chuyển và chọn ngay như một nhóm radio thật.
export function ColorThemePicker() {
  const { colorTheme, setColorTheme } = useColorTheme();
  const groupRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    if (key !== "ArrowRight" && key !== "ArrowDown" && key !== "ArrowLeft" && key !== "ArrowUp" && key !== "Home" && key !== "End") return;
    const radios = Array.from(groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []);
    const activeIndex = radios.findIndex((el) => el === document.activeElement);
    if (activeIndex < 0 || !radios.length) return;
    event.preventDefault();
    let nextIndex = activeIndex;
    if (key === "ArrowRight" || key === "ArrowDown") nextIndex = (activeIndex + 1) % radios.length;
    else if (key === "ArrowLeft" || key === "ArrowUp") nextIndex = (activeIndex - 1 + radios.length) % radios.length;
    else if (key === "Home") nextIndex = 0;
    else if (key === "End") nextIndex = radios.length - 1;
    radios[nextIndex]?.focus();
    const option = COLOR_THEME_OPTIONS[nextIndex];
    if (option) setColorTheme(option.id);
  };

  return (
    <div className="color-theme-picker">
      <p className="color-theme-heading" id="color-theme-heading">Giao diện website</p>
      <div className="color-theme-grid" role="radiogroup" aria-labelledby="color-theme-heading" ref={groupRef} onKeyDown={handleKeyDown}>
        {COLOR_THEME_OPTIONS.map((option) => {
          const selected = option.id === colorTheme;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Theme ${option.name} — ${option.description.replaceAll("·", ",")}`}
              className={`color-theme-card${selected ? " selected" : ""}`}
              onClick={() => setColorTheme(option.id)}
            >
              <span className="color-theme-swatches" aria-hidden="true">
                {option.swatches.map((color) => <i key={color} style={{ background: color }} />)}
              </span>
              <span className="color-theme-name">{option.name}</span>
              <span className="color-theme-desc">{option.description}</span>
              {selected ? <span className="color-theme-current"><CheckIcon />Đang dùng</span> : null}
            </button>
          );
        })}
      </div>
      <p className="color-theme-note">Đổi là áp dụng ngay cho toàn bộ trang và được lưu trên trình duyệt này — nút Sáng/Tối bên trên vẫn chuyển chế độ nền riêng.</p>
    </div>
  );
}
