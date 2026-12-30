import { useRef } from "react";

export function ShortAnswerBoxes({
  value,
  onChange,
  disabled,
  ariaLabel,
}: {
  value: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
  const chars = value.replace(/\$/g, "").replace(/\s+/g, "").split("").slice(0, 4);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastInputRef = useRef<{ val: string; at: number }>({ val: value, at: 0 });
  const composingRef = useRef(false);

  return (
    <div className="sa-wrap">
      <div
        className="sa-boxes"
        role="img"
        aria-label={`${ariaLabel}: ${value || "chưa có đáp án"}`}
        onClick={() => inputRef.current?.focus()}
      >
        {[0, 1, 2, 3].map((index) => (
          <span key={index} className={`sa-cell${chars[index] ? " filled" : ""}`}>
            {chars[index] ?? ""}
          </span>
        ))}
      </div>
      {value.replace(/\$/g, "").replace(/\s+/g, "").length > 4 ? (
        <small className="sa-note">
          Đáp án dài hơn 4 ký tự — 4 ô chỉ hiện 4 ký tự đầu; khi chấm, hệ thống vẫn đối chiếu toàn bộ đáp án đã nhập.
        </small>
      ) : null}
      {onChange ? (
        <input
          ref={inputRef}
          className="sa-input"
          value={value}
          disabled={disabled}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false;
            const clean = event.currentTarget.value.replace(/\./g, ",");
            lastInputRef.current = { val: clean, at: Date.now() };
            onChange(clean);
          }}
          onChange={(event) => {
            const raw = event.target.value.replace(/\./g, ",");
            const now = Date.now();
            const prev = lastInputRef.current;
            // Chặn lỗi bàn phím Samsung IME trên Galaxy Tab 4 nhân đôi ký tự vừa gõ trong < 35ms khi đóng composition
            if (
              !composingRef.current &&
              now - prev.at < 35 &&
              raw.length === prev.val.length + 1 &&
              prev.val.length >= 1 &&
              raw.endsWith(prev.val.slice(-1) + prev.val.slice(-1))
            ) {
              return;
            }
            lastInputRef.current = { val: raw, at: now };
            onChange(raw);
          }}
          inputMode="decimal"
          aria-label={ariaLabel}
          placeholder="Nhập kết quả — tối đa 4 ký tự như phiếu của Bộ, ví dụ 2026 hoặc 2,4"
        />
      ) : null}
    </div>
  );
}
