import { Fragment, useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from "react";

export interface OtpSixDigitsInputProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  id?: string;
}

const SLOT_COUNT = 6;

export function extractOtpDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, SLOT_COUNT);
}

/**
 * Cụm 6 ô nhập mã xác thực OTP theo phong cách tối giản (3 ô – gạch mảnh – 3 ô):
 * - Dán mã từ bất kỳ ô nào (kể cả có khoảng trắng / dấu gạch như "482 915", "482-915").
 * - Hỗ trợ tự điền iOS/Android (`autoComplete="one-time-code"`).
 * - Gõ đè mượt, Backspace lùi và xóa trong 1 nhịp, mũi tên Trái/Phải chuyển ô.
 * - Tự gọi `onComplete` khi đủ 6 số hợp lệ, có chốt chống gọi lặp nếu mã sai.
 */
export function OtpSixDigitsInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  error = false,
  autoFocus = true,
  ariaLabel = "Nhập mã xác thực 6 chữ số",
  id,
}: OtpSixDigitsInputProps) {
  const cleanValue = extractOtpDigits(value);
  const slots = Array.from({ length: SLOT_COUNT }, (_, idx) => cleanValue[idx] ?? "");
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const lastCompletedRef = useRef<string>("");
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const targetIdx = Math.min(cleanValue.length, SLOT_COUNT - 1);
    const el = inputRefs.current[targetIdx];
    if (el) {
      el.focus();
    }
    // Chỉ chạy 1 lần khi mount hoặc khi form OTP vừa xuất hiện
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  useEffect(() => {
    if (cleanValue.length < SLOT_COUNT) {
      lastCompletedRef.current = "";
      return;
    }
    if (disabled || !onCompleteRef.current) return;
    if (lastCompletedRef.current === cleanValue) return;
    lastCompletedRef.current = cleanValue;
    onCompleteRef.current(cleanValue);
  }, [cleanValue, disabled]);

  const focusSlot = (index: number) => {
    const clamped = Math.max(0, Math.min(SLOT_COUNT - 1, index));
    const el = inputRefs.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const commitDigits = (nextSlots: string[], nextFocusIndex: number) => {
    const joined = nextSlots.join("").replace(/\D/g, "").slice(0, SLOT_COUNT);
    onChange(joined);
    if (!disabled) {
      window.requestAnimationFrame(() => focusSlot(nextFocusIndex));
    }
  };

  const applyPastedOrMulti = (rawText: string, startIndex: number) => {
    const digits = extractOtpDigits(rawText);
    if (!digits) return;
    // Nếu dán đủ 6 số (hoặc chuỗi dài >= 4 số), điền luôn từ ô đầu tiên để không bị lệch vị trí
    const origin = digits.length >= 4 ? 0 : startIndex;
    const next = [...slots];
    for (let i = 0; i < digits.length && origin + i < SLOT_COUNT; i += 1) {
      next[origin + i] = digits[i]!;
    }
    const targetFocus = Math.min(SLOT_COUNT - 1, origin + digits.length);
    commitDigits(next, targetFocus);
  };

  const handleChange = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const digits = event.target.value.replace(/\D/g, "");
    if (!digits) {
      const next = [...slots];
      next[index] = "";
      onChange(next.join(""));
      return;
    }
    if (digits.length > 1) {
      applyPastedOrMulti(digits, index);
      return;
    }
    const next = [...slots];
    next[index] = digits[0]!;
    commitDigits(next, Math.min(SLOT_COUNT - 1, index + 1));
  };

  const handlePaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    const text = event.clipboardData.getData("text");
    if (!text) return;
    event.preventDefault();
    applyPastedOrMulti(text, index);
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    const key = event.key;
    if (key === "ArrowLeft") {
      event.preventDefault();
      focusSlot(index - 1);
      return;
    }
    if (key === "ArrowRight") {
      event.preventDefault();
      focusSlot(index + 1);
      return;
    }
    if (key === "Backspace") {
      event.preventDefault();
      const next = [...slots];
      if (next[index]) {
        next[index] = "";
        commitDigits(next, Math.max(0, index - 1));
      } else if (index > 0) {
        next[index - 1] = "";
        commitDigits(next, index - 1);
      }
      return;
    }
    if (key === "Delete") {
      event.preventDefault();
      const next = [...slots];
      next[index] = "";
      commitDigits(next, index);
      return;
    }
    // Gõ đè mượt khi ô hiện tại đã có số (không cần xóa tay trước)
    if (/^[0-9]$/.test(key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const next = [...slots];
      next[index] = key;
      commitDigits(next, Math.min(SLOT_COUNT - 1, index + 1));
    }
  };

  const groupClass = [
    "otp-six",
    error ? "otp-six-error" : "",
    disabled ? "otp-six-disabled" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div id={id} className={groupClass} role="group" aria-label={ariaLabel}>
      {slots.map((digit, index) => {
        const isFocused = focusedIndex === index;
        const isFilled = digit.length === 1;
        const inputClass = [
          "otp-six-input",
          isFocused ? "otp-six-focused" : "",
          isFilled ? "otp-six-filled" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <Fragment key={index}>
            {index === 3 ? (
              <span className="otp-six-separator" aria-hidden="true">
                –
              </span>
            ) : null}
            <input
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={SLOT_COUNT}
              autoComplete={index === 0 ? "one-time-code" : "off"}
              enterKeyHint={index === SLOT_COUNT - 1 ? "done" : "next"}
              className={inputClass}
              value={digit}
              disabled={disabled}
              aria-label={`Chữ số thứ ${index + 1} của mã 6 số`}
              aria-invalid={error || undefined}
              onFocus={(e) => {
                setFocusedIndex(index);
                e.currentTarget.select();
              }}
              onBlur={() => setFocusedIndex((cur) => (cur === index ? null : cur))}
              onChange={(e) => handleChange(index, e)}
              onPaste={(e) => handlePaste(index, e)}
              onKeyDown={(e) => handleKeyDown(index, e)}
            />
          </Fragment>
        );
      })}
    </div>
  );
}
