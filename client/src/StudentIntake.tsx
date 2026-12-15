import { Fragment, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { formatActionError, toast } from "./Toast";

// Khảo sát năng lực đầu vào Step 2 (Alpha 14/12/2026): điểm gần nhất +
// mảng mạnh/yếu theo lớp. Danh mục mảng lấy từ server
// (getStudentIntakeConfig) để web/mobile dùng chung một nguồn.
export interface IntakeValue {
  scoreText: string;
  scoreLabel: string;
  strongDomains: string[];
  weakDomains: string[];
}

export const emptyIntakeValue: IntakeValue = {
  scoreText: "", scoreLabel: "", strongDomains: [], weakDomains: [],
};

export function intakeTierLabel(scoreText: string): string {
  const score = Number(scoreText.trim().replace(",", "."));
  if (!scoreText.trim() || Number.isNaN(score)) return "";
  if (score >= 8) return "Giỏi";
  if (score >= 6.5) return "Khá";
  if (score >= 5) return "Trung bình";
  return "Cần củng cố";
}

const SCORE_LABELS = ["Thi HK1", "Thi HK2 lớp trước", "Kiểm tra gần nhất"];
/** Thanh bước đăng ký học sinh: 1 Tài khoản → 2 Khảo sát năng lực.
 *  Bước xong: vòng tô đầy + ✓. Bước hiện tại: vòng + nhãn màu nhấn, có quầng.
 *  Bước chưa tới: xám mờ. Nhìn một cái biết đang ở bước nào (Alpha 15/12). */
export function RegisterStepper({ current }: { current: 1 | 2 }) {
  const steps = [
    { no: 1, label: "Tài khoản" },
    { no: 2, label: "Khảo sát năng lực" },
  ] as const;
  return <ol className="register-stepper" aria-label={`Bước ${current} trên 2`}>
    {steps.map((step, index) => {
      const state = step.no < current ? "done" : step.no === current ? "current" : "todo";
      return <Fragment key={step.no}>
        {index > 0 ? <li key={`line-${step.no}`} className={`register-stepper-line${current > 1 ? " is-done" : ""}`} aria-hidden="true" /> : null}
        <li key={step.no} className={`register-stepper-step is-${state}`} aria-current={state === "current" ? "step" : undefined}>
          <span className="register-stepper-dot" aria-hidden="true">{state === "done" ? "✓" : step.no}</span>
          <span className="register-stepper-label">{step.label}</span>
        </li>
      </Fragment>;
    })}
  </ol>;
}


export function IntakeFields({ grade, domains, value, onChange }: {
  grade: string;
  domains: { code: string; label: string }[];
  value: IntakeValue;
  onChange: (next: IntakeValue) => void;
}) {
  const tier = intakeTierLabel(value.scoreText);
  const toggle = (kind: "strongDomains" | "weakDomains", code: string) => {
    const other = kind === "strongDomains" ? "weakDomains" : "strongDomains";
    const has = value[kind].includes(code);
    onChange({
      ...value,
      [kind]: has ? value[kind].filter((c) => c !== code) : [...value[kind], code],
      [other]: value[other].filter((c) => c !== code),
    });
  };
  const chips = (kind: "strongDomains" | "weakDomains") => (
    <div className="status-chips intake-chips">
      {domains.map((domain) => (
        <button key={domain.code} type="button"
          className={value[kind].includes(domain.code) ? "active" : ""}
          aria-pressed={value[kind].includes(domain.code)}
          onClick={() => toggle(kind, domain.code)}>{domain.label}</button>
      ))}
    </div>
  );
  return <div className="intake-fields">
    <div className="field">
      <span>Điểm kiểm tra / thi Toán gần nhất (0–10)</span>
      <input type="number" min={0} max={10} step={0.25} inputMode="decimal"
        value={value.scoreText} placeholder="Ví dụ: 7,5 — bỏ trống cũng được"
        onChange={(e) => onChange({ ...value, scoreText: e.target.value })} />
      {tier ? <small className="gate-note">Học lực hiện tại: <strong>{tier}</strong></small> : null}
    </div>
    <div className="field">
      <span>Điểm đó là của kỳ nào?</span>
      <div className="status-chips intake-chips">
        {SCORE_LABELS.map((label) => (
          <button key={label} type="button"
            className={value.scoreLabel === label ? "active" : ""}
            aria-pressed={value.scoreLabel === label}
            onClick={() => onChange({ ...value, scoreLabel: value.scoreLabel === label ? "" : label })}>{label}</button>
        ))}
      </div>
    </div>
    {grade && domains.length ? <>
      <div className="field"><span>Phần em thấy tự tin / mạnh</span>{chips("strongDomains")}</div>
      <div className="field"><span>Phần em thấy còn yếu / hay sai</span>{chips("weakDomains")}</div>
    </> : <p className="form-note">Chọn khối lớp để hiện các mảng kiến thức của lớp em.</p>}
  </div>;
}


/** Mục đích học tập (bắt buộc) + Kỳ thi hướng tới (lớp 12, chọn nhiều).
 *  Dùng chung Bước 2 đăng ký và màn sửa hồ sơ — cùng lựa chọn, cùng enum
 *  purpose/examInterests như hồ sơ học sinh (Alpha 15/12). */
export function PurposeExamFields({ grade, purpose, onPurpose, examInterests, onExamInterests, radioName }: {
  grade: string;
  purpose: string;
  onPurpose: (next: string) => void;
  examInterests: string[];
  onExamInterests: (next: string[]) => void;
  radioName: string;
}) {
  const toggleInterest = (value: string) => onExamInterests(
    examInterests.includes(value) ? examInterests.filter((item) => item !== value) : [...examInterests, value]);
  return <>
    <div className="field">
      <span>Mục đích học tập <span className="required-mark" aria-hidden="true">*</span></span>
      <div className="profile-choice-group" role="radiogroup" aria-label="Mục đích học tập">
        <label><input type="radio" name={radioName} value="exam" checked={purpose === "exam" || purpose === "midterm" || purpose === "final"} onChange={() => onPurpose("exam")} /> Ôn tập kiểm tra</label>
        <label><input type="radio" name={radioName} value="reference" checked={purpose === "reference"} onChange={() => onPurpose("reference")} /> Tham khảo tài liệu</label>
      </div>
    </div>
    {grade === "12" ? <div className="field">
      <span>Kỳ thi em đang hướng tới</span>
      <small className="gate-note">Chọn một hoặc nhiều kỳ thi — thư viện sẽ ưu tiên đề của kỳ thi đó.</small>
      <div className="profile-choice-group">
        <label><input type="checkbox" checked={examInterests.includes("tn")} onChange={() => toggleInterest("tn")} /> Tốt nghiệp THPT</label>
        <label><input type="checkbox" checked={examInterests.includes("vact")} onChange={() => toggleInterest("vact")} /> V-ACT</label>
        <label><input type="checkbox" checked={examInterests.includes("dgnl")} onChange={() => toggleInterest("dgnl")} /> Đánh giá năng lực (ĐGNL)</label>
      </div>
    </div> : null}
  </>;
}

export function parseIntakeScore(scoreText: string): number | null {
  const raw = scoreText.trim().replace(",", ".");
  if (!raw) return null;
  const score = Number(raw);
  if (Number.isNaN(score) || score < 0 || score > 10) throw new Error("Điểm kiểm tra phải từ 0 đến 10.");
  return score;
}

/** Màn Step 2 sau khi tạo tài khoản (Bước 1). Bỏ qua được, làm sau trong Hồ sơ. */
export function StudentIntakeStep2({ sessionToken, grade, province, schoolName, onDone }: {
  sessionToken: string;
  grade: "10" | "11" | "12";
  province: string;
  schoolName: string;
  onDone: () => void;
}) {
  const config = useQuery({
    queryKey: ["student-intake-config", sessionToken, grade],
    queryFn: () => api.getStudentIntakeConfig({ sessionToken, grade }),
    retry: false,
  });
  const [value, setValue] = useState<IntakeValue>(emptyIntakeValue);
  const [purpose, setPurpose] = useState("");
  const [examInterests, setExamInterests] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const save = useMutation({
    mutationFn: () => api.saveStudentIntake({
      sessionToken, grade,
      recentMathScore: parseIntakeScore(value.scoreText),
      recentMathScoreLabel: value.scoreLabel,
      strongDomains: value.strongDomains, weakDomains: value.weakDomains,
      province: province.trim() || undefined,
      schoolName: schoolName.trim() || undefined,
      purpose: purpose as "exam" | "reference",
      examInterests: (grade === "12" ? examInterests : []) as ("tn" | "vact" | "dgnl")[],
    }),
    onSuccess: (result) => {
      toast.success("Đã tạo lộ trình cho em",
        result.intakeAiNote || "Thư viện sẽ gợi ý đề đúng trình độ của em.");
      onDone();
    },
    onError: (error) => toast.fromError(error, "Chưa lưu được khảo sát"),
  });
  return <div className="intake-step2">
    <RegisterStepper current={2} />
    <p className="gate-note">Cho thầy/cô biết điểm gần nhất, phần mạnh/yếu và mục đích học của em để xếp đề đúng trình độ. Khoảng 1 phút.</p>
    {config.isPending ? <p className="form-note">Đang tải mảng kiến thức lớp {grade}…</p>
      : config.error ? <p className="error">{formatActionError(config.error)}</p>
      : <><IntakeFields grade={grade} domains={config.data?.domains ?? []} value={value} onChange={setValue} />
        <PurposeExamFields grade={grade} purpose={purpose} onPurpose={(next) => { setPurpose(next); setFormError(""); }} examInterests={examInterests} onExamInterests={setExamInterests} radioName="intake-purpose" /></>}
    {formError ? <p className="error">{formError}</p> : null}
    <button type="button" className="primary" disabled={save.isPending} onClick={() => { if (!purpose) { setFormError("Em chọn mục đích học tập giúp thầy/cô nhé."); return; } save.mutate(); }}>
      {save.isPending ? "Đang tạo lộ trình…" : "Hoàn tất & tạo lộ trình"}
    </button>
    <div className="row-actions auth-switch-row">
      <button type="button" className="text-button" disabled={save.isPending} onClick={onDone}>Bỏ qua, làm sau</button>
    </div>
  </div>;
}

