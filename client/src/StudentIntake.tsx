import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { formatActionError, toast } from "./Toast";
import { ProvinceSelect, SchoolCombobox, schoolOptionsFor, catalogSchoolNames } from "./schoolCatalogUi";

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

const DOMAIN_LEVELS = [
  { id: "weak", label: "Yếu" },
  { id: "mid", label: "Khá" },
  { id: "strong", label: "Giỏi" },
] as const;

export function IntakeFields({ grade, domains, value, onChange }: {
  grade: string;
  domains: { code: string; label: string }[];
  value: IntakeValue;
  onChange: (next: IntakeValue) => void;
}) {
  const tier = intakeTierLabel(value.scoreText);
  const setDomainLevel = (code: string, level: "weak" | "mid" | "strong") => {
    const nextWeak = value.weakDomains.filter((c) => c !== code);
    const nextStrong = value.strongDomains.filter((c) => c !== code);
    onChange({
      ...value,
      weakDomains: level === "weak" ? [...nextWeak, code] : nextWeak,
      strongDomains: level === "strong" ? [...nextStrong, code] : nextStrong,
    });
  };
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
    {grade && domains.length ? <div className="field">
      <span>Đánh giá mảng kiến thức lớp {grade}</span>
      <div className="intake-domain-list">
        {domains.map((domain) => {
          const level = value.weakDomains.includes(domain.code)
            ? "weak"
            : value.strongDomains.includes(domain.code)
              ? "strong"
              : "mid";
          return <div key={domain.code} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap", padding: "0.35rem 0" }}>
            <span>{domain.label}</span>
            <div className="status-chips intake-chips" role="group" aria-label={domain.label}>
              {DOMAIN_LEVELS.map((opt) => (
                <button key={opt.id} type="button"
                  className={level === opt.id ? "active" : ""}
                  aria-pressed={level === opt.id}
                  onClick={() => setDomainLevel(domain.code, opt.id)}>{opt.label}</button>
              ))}
            </div>
          </div>;
        })}
      </div>
    </div> : <p className="form-note">Chọn khối lớp để hiện các mảng kiến thức của lớp em.</p>}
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
        <label><input type="checkbox" checked={examInterests.includes("vact")} onChange={() => toggleInterest("vact")} /> ĐGNL V-ACT (ĐHQG)</label>
        <label><input type="checkbox" checked={examInterests.includes("hsca")} onChange={() => toggleInterest("hsca")} /> ĐGNL H-SCA (ĐHSP)</label>
        <label><input type="checkbox" checked={examInterests.includes("sat")} onChange={() => toggleInterest("sat")} /> Digital SAT</label>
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
  const libraryList = useQuery({
    queryKey: ["exam-library-provinces", undefined, sessionToken],
    queryFn: () => api.listExamLibrary({ sessionToken: sessionToken || undefined, limit: 1 }),
    retry: false,
  });
  const [value, setValue] = useState<IntakeValue>(emptyIntakeValue);
  const [selectedProvince, setSelectedProvince] = useState(province);
  const [selectedSchool, setSelectedSchool] = useState(schoolName);
  const [purpose, setPurpose] = useState("exam");
  const [examInterests, setExamInterests] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const schoolOptions = useMemo(
    () => (libraryList.data ? schoolOptionsFor(libraryList.data, selectedProvince) : []),
    [libraryList.data, selectedProvince],
  );
  const catalogNames = useMemo(
    () => (libraryList.data ? catalogSchoolNames(libraryList.data) : new Set<string>()),
    [libraryList.data],
  );
  const changeProvince = (next: string) => {
    setSelectedProvince(next);
    if (selectedSchool && catalogNames.has(selectedSchool) && libraryList.data && !schoolOptionsFor(libraryList.data, next).includes(selectedSchool)) {
      setSelectedSchool("");
    }
  };
  const save = useMutation({
    mutationFn: () => api.saveStudentIntake({
      sessionToken, grade,
      recentMathScore: parseIntakeScore(value.scoreText),
      recentMathScoreLabel: value.scoreLabel,
      strongDomains: value.strongDomains, weakDomains: value.weakDomains,
      province: selectedProvince.trim() || undefined,
      schoolName: selectedSchool.trim() || undefined,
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
    <div
      style={{
        padding: 14,
        borderRadius: 14,
        background: "#f0fdf4",
        border: "1.5px solid #86efac",
        display: "grid",
        gap: 8,
        marginBottom: 10,
      }}
    >
      <strong style={{ color: "#065f46", fontSize: 14.5 }}>
        ⚡ Tài khoản Lớp {grade} của em đã sẵn sàng!
      </strong>
      <span style={{ fontSize: 13, color: "#334155" }}>
        Em có thể vào học ngay lập tức — khi mở bất kỳ khóa luyện nào, hệ thống có sẵn <b>Bài Test Chẩn Đoán Đầu Khóa</b> khách quan để tự phân tích điểm mạnh/yếu chính xác mà không cần tự chấm cảm tính.
      </span>
      <button type="button" className="primary" onClick={onDone} style={{ fontWeight: 800 }}>
        🚀 Vào thẳng Phòng học ngay (10 giây — Khuyên dùng) →
      </button>
    </div>

    <PurposeExamFields grade={grade} purpose={purpose} onPurpose={(next) => { setPurpose(next); setFormError(""); }} examInterests={examInterests} onExamInterests={setExamInterests} radioName="intake-purpose" />

    <details className="field">
      <summary>Bổ sung điểm kiểm tra trên lớp gần nhất (tùy chọn — không bắt buộc)</summary>
      {config.isPending ? <p className="form-note">Đang tải mảng kiến thức lớp {grade}…</p>
        : config.error ? <p className="error">{formatActionError(config.error)}</p>
        : <IntakeFields grade={grade} domains={config.data?.domains ?? []} value={value} onChange={setValue} />}
    </details>
    <details className="field">
      <summary>Thông tin trường lớp (không bắt buộc — có thể bổ sung sau)</summary>
      <div className="field">
        <span>Tỉnh / Thành phố</span>
        {libraryList.data ? <ProvinceSelect list={libraryList.data} value={selectedProvince} onChange={changeProvince} ariaLabel="Chọn tỉnh / thành phố" /> : <input value={selectedProvince} onChange={(e) => setSelectedProvince(e.target.value)} autoComplete="off" placeholder="Ví dụ: Tây Ninh" />}
      </div>
      <div className="field">
        <span>Trường học</span>
        {libraryList.data ? <SchoolCombobox value={selectedSchool} onChange={setSelectedSchool} options={schoolOptions} ariaLabel="Chọn trường đang học" placeholder={selectedProvince ? "Gõ để lọc trong danh sách trường của tỉnh…" : "Chọn tỉnh trước, rồi chọn trường…"} /> : <input value={selectedSchool} onChange={(e) => setSelectedSchool(e.target.value)} autoComplete="off" placeholder="Tên trường của em" />}
      </div>
    </details>
    {formError ? <p className="error">{formError}</p> : null}
    <button type="button" className="primary" disabled={save.isPending} onClick={() => { if (!purpose) { setFormError("Em chọn mục đích học tập giúp thầy/cô nhé."); return; } save.mutate(); }}>
      {save.isPending ? "Đang tạo lộ trình…" : "Hoàn tất & tạo lộ trình"}
    </button>
    <div className="row-actions auth-switch-row">
      <button type="button" className="text-button" disabled={save.isPending} onClick={onDone}>Để sau, vào học ngay</button>
    </div>
  </div>;
}
