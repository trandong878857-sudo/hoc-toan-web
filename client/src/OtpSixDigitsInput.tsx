import { Fragment, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";

export interface OtpSixDigitsInputProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}

const digitsOf = (raw: string) => raw.replace(/\D/g, "");
const toCells = (raw: string) => {
  const digits = digitsOf(raw).slice(0, 6).split("");
  return Array.from({ length: 6 }, (_, i) => digits[i] ?? "");
};

// Cụm 6 ô nhập mã xác thực dùng chung mọi luồng OTP 6 số (giáo viên/học
// sinh/đặt lại mật khẩu/link thi). Giữ mảng ô nội bộ để xóa ô giữa không
// làm các số phía sau nhảy vị trí; giá trị báo ra ngoài vẫn là chuỗi số.
export function OtpSixDigitsInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  autoFocus = false,
  ariaLabel = "Mã xác thực 6 số",
}: OtpSixDigitsInputProps) {
  const [cells, setCells] = useState<string[]>(() => toCells(value));
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastSubmittedCodeRef = useRef<string | null>(null);
  const cellsRef = useRef(cells);
  cellsRef.current = cells;

  // Đồng bộ khi bên ngoài đặt lại mã (đổi email, gửi lại, xóa form...).
  // Chỉ đồng bộ khi chuỗi ngoài khác hẳn chuỗi các ô đang giữ — lúc gõ
  // bình thường hai chuỗi bằng nhau nên không ghi đè vị trí ô trống giữa.
  useEffect(() => {
    const external = digitsOf(value).slice(0, 6);
    if (external !== cellsRef.current.join("")) {
      setCells(toCells(external));
      if (!external) lastSubmittedCodeRef.current = null;
    }
  }, [value]);

  useEffect(() => {
    if (hasError && value.length === 6) setErrorFor(value);
    if (!hasError) setErrorFor(null);
  }, [hasError, value]);

  useEffect(() => {
    if (autoFocus && !disabled) inputRefs.current[0]?.focus();
    // Chỉ tự focus lần đầu hiện cụm ô.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showError = hasError && errorFor !== null && errorFor === cells.join("");

  const focusCell = (index: number) => {
    const target = Math.max(0, Math.min(5, index));
    const el = inputRefs.current[target];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const commit = (next: string[], focusIndex?: number) => {
    setCells(next);
    cellsRef.current = next;
    const code = next.join("");
    onChange(code);
    if (focusIndex !== undefined) focusCell(focusIndex);
    if (code.length === 6 && next.every(Boolean) && lastSubmittedCodeRef.current !== code) {
      lastSubmittedCodeRef.current = code;
      onComplete?.(code);
    }
  };

  const fillFrom = (start: number, raw: string) => {
    const digits = digitsOf(raw).slice(0, 6 - start);
    if (!digits) return;
    const next = [...cellsRef.current];
    digits.split("").forEach((digit, offset) => {
      next[start + offset] = digit;
    });
    commit(next, Math.min(5, start + digits.length - 1 + (digits.length === 1 ? 1 : 0)));
  };

  const handleChange = (index: number, raw: string) => {
    const digits = digitsOf(raw);
    if (digits.length > 1) {
      // Tự điền (autofill) đổ cả chuỗi vào một ô: rải sang các ô kế tiếp,
      // đủ 6 số thì điền trọn từ đầu để không cắt mất số nào.
      if (digits.length >= 6) {
        const next = toCells(digits);
        commit(next, 5);
      } else {
        fillFrom(index, digits);
      }
      return;
    }
    if (digits.length === 1) {
      const next = [...cellsRef.current];
      next[index] = digits;
      commit(next, index + 1);
      return;
    }
    // Chuỗi rỗng: bàn phím di động xóa ký tự mà không bắn Backspace rõ ràng.
    if (cellsRef.current[index]) {
      const next = [...cellsRef.current];
      next[index] = "";
      commit(next);
    }
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      const next = [...cellsRef.current];
      next[index] = key;
      commit(next, index + 1);
      return;
    }
    switch (key) {
      case "Backspace": {
        event.preventDefault();
        const next = [...cellsRef.current];
        if (next[index]) {
          next[index] = "";
          commit(next, index);
        } else if (index > 0) {
          next[index - 1] = "";
          commit(next, index - 1);
        }
        return;
      }
      case "Delete": {
        event.preventDefault();
        const next = [...cellsRef.current];
        next[index] = "";
        commit(next, index);
        return;
      }
      case "ArrowLeft":
        event.preventDefault();
        focusCell(index - 1);
        return;
      case "ArrowRight":
        event.preventDefault();
        focusCell(index + 1);
        return;
      case "Home":
        event.preventDefault();
        focusCell(0);
        return;
      case "End":
        event.preventDefault();
        focusCell(5);
        return;
      case "Tab":
        return;
      default:
        if (key.length === 1) event.preventDefault();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const digits = digitsOf(event.clipboardData.getData("text")).slice(0, 6);
    if (!digits) return;
    const next = toCells(digits);
    // Dán chưa đủ 6 số vẫn giữ các số đã có phía sau? Không: dán là thay
    // toàn bộ mã từ đầu cho khớp mã trong email, tránh trộn hai mã.
    commit(next, Math.min(5, digits.length - 1));
  };

  const handleFocus = (index: number) => {
    const firstEmpty = cellsRef.current.findIndex((cell) => !cell);
    if (firstEmpty !== -1 && index > firstEmpty && !cellsRef.current[index]) {
      // Bấm ô trống phía sau khi ô trước chưa điền: về ô trống đầu tiên
      // để mã không bị lỗ trống ở giữa.
      focusCell(firstEmpty);
      return;
    }
    setFocusedIndex(index);
    inputRefs.current[index]?.select();
  };

  return (
    <div
      className={`otp-six${showError ? " otp-six-error" : ""}${disabled ? " otp-six-disabled" : ""}`}
      role="group"
      aria-label={ariaLabel}
    >
      {cells.map((cell, index) => (
        <Fragment key={index}>
          {index === 3 ? (
            <span className="otp-six-separator" aria-hidden="true">
              ·
            </span>
          ) : null}
          <input
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            className={`otp-six-input${cell ? " otp-six-filled" : ""}${focusedIndex === index ? " otp-six-focused" : ""}`}
            type="text"
            value={cell}
            disabled={disabled}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            aria-label={`Chữ số thứ ${index + 1} của mã xác thực 6 số`}
            aria-invalid={showError || undefined}
            aria-required="true"
            onChange={(event) => handleChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
            onFocus={() => handleFocus(index)}
            onBlur={() => setFocusedIndex((current) => (current === index ? null : current))}
          />
        </Fragment>
      ))}
    </div>
  );
}
