import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  DEFAULT_PROVINCE,
  ProvinceSelect,
  SchoolCombobox,
  catalogSchoolNames,
  schoolOptionsFor,
} from "./schoolCatalogUi";
import {
  formatBlueprintActionLabel,
  getNearestSchoolExamTerm,
  normalizeSchoolMatchKey,
  SCHOOL_EXAM_TERM_LABELS,
  type SchoolExamTermKind,
} from "./examDates";
import { CHAPTERS, currentSchoolWeek, weekPlan, type GradeCode } from "./schoolYear";
import { formatActionError, toast } from "./Toast";

type StudentProfile = ApiResponse<typeof api, "getStudentDashboard">["profile"];

const TRACK_CHAPTERS: Record<GradeCode, { algebra: number[]; geometry: number[] }> = {
  "10": { algebra: [1, 2, 5, 6, 8, 9], geometry: [3, 4, 7] },
  "11": { algebra: [1, 2, 3, 5, 6, 8, 9], geometry: [4, 7] },
  "12": { algebra: [1, 3, 4, 6], geometry: [2, 5] },
};

const START_ANCHORS: Record<GradeCode, { algebra: string; geometry: string }> = {
  "10": { algebra: "10.1", geometry: "10.5" },
  "11": { algebra: "11.1", geometry: "11.10" },
  "12": { algebra: "12.1", geometry: "12.6" },
};

function isStartOfYearClient(now: Date = new Date()): boolean {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return m === 8 || (m === 9 && d <= 14);
}

function lessonsForTrack(grade: GradeCode, track: "algebra" | "geometry"): Array<{ code: string; label: string }> {
  const chNums = TRACK_CHAPTERS[grade][track];
  const out: Array<{ code: string; label: string }> = [];
  for (const chNum of chNums) {
    const ch = CHAPTERS[grade][chNum];
    if (!ch) continue;
    for (const l of ch.lessons) {
      out.push({
        code: `${grade}.${l.n}`,
        label: `C${chNum} · Bài ${l.n}: ${l.title}`,
      });
    }
  }
  return out;
}

function estimateDefaultAnchor(grade: GradeCode): { algebra: string; geometry: string } {
  const wk = currentSchoolWeek(new Date());
  if (!wk) return START_ANCHORS[grade];
  const plan = weekPlan(grade, wk.semester, wk.week);
  if (!plan) return START_ANCHORS[grade];
  const algSet = new Set(lessonsForTrack(grade, "algebra").map((i) => i.code));
  const geoSet = new Set(lessonsForTrack(grade, "geometry").map((i) => i.code));
  let alg = "";
  let geo = "";
  for (const item of plan.lessons) {
    if (algSet.has(item.code)) alg = item.code;
    if (geoSet.has(item.code)) geo = item.code;
  }
  return {
    algebra: alg || START_ANCHORS[grade].algebra,
    geometry: geo || START_ANCHORS[grade].geometry,
  };
}

function roundHalfPoint(v: number): number {
  return Math.round(v * 2) / 2;
}

function fmtVnScore(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

function computeClientTargetLadder(rawRecent: number, chosenTarget?: number | null) {
  const s = Math.max(0, Math.min(10, Math.round(rawRecent * 10) / 10));
  const maxTarget =
    s < 4.0 ? 5.5 : s >= 9.5 ? 10 : Math.min(10, Math.max(5.5, roundHalfPoint(s + 2.0)));
  const minTarget =
    s >= 9.5 ? 9.5 : Math.min(maxTarget, Math.max(4.5, roundHalfPoint(s + 0.5)));

  const rawCandidates =
    s >= 9.5
      ? [{ value: 10, tierLabel: "Giữ đỉnh" }]
      : s < 4.0
        ? [
            { value: 4.5, tierLabel: "Chắc gốc" },
            { value: 5.0, tierLabel: "Khuyên chọn" },
            { value: 5.5, tierLabel: "Bứt phá" },
          ]
        : s < 6.0
          ? [
              { value: Math.min(maxTarget, Math.max(5.0, roundHalfPoint(s + 1.0))), tierLabel: "Chắc gốc" },
              { value: Math.min(maxTarget, Math.max(5.5, roundHalfPoint(s + 1.5))), tierLabel: "Khuyên chọn" },
              { value: Math.min(maxTarget, Math.max(6.0, roundHalfPoint(s + 2.0))), tierLabel: "Bứt phá" },
            ]
          : [
              { value: Math.min(maxTarget, roundHalfPoint(s + 0.5)), tierLabel: "Chắc gốc" },
              { value: Math.min(maxTarget, roundHalfPoint(s + 1.0)), tierLabel: "Khuyên chọn" },
              { value: Math.min(maxTarget, roundHalfPoint(s + 1.5)), tierLabel: "Bứt phá" },
            ];

  const seen = new Set<number>();
  const presets: Array<{ value: number; tierLabel: string }> = [];
  for (const item of rawCandidates) {
    const val = Math.max(minTarget, Math.min(maxTarget, item.value));
    if (!seen.has(val)) {
      seen.add(val);
      presets.push({ value: val, tierLabel: item.tierLabel });
    }
  }
  presets.sort((a, b) => a.value - b.value);

  const recommendedTarget =
    presets.find((p) => p.tierLabel === "Khuyên chọn")?.value ??
    presets[Math.min(1, presets.length - 1)]?.value ??
    maxTarget;

  const activeTarget =
    typeof chosenTarget === "number" && Number.isFinite(chosenTarget)
      ? Math.max(minTarget, Math.min(maxTarget, Math.round(chosenTarget * 10) / 10))
      : recommendedTarget;

  const stages: Array<{ stage: number; from: number; to: number }> = [
    { stage: 1, from: s, to: activeTarget },
  ];
  let prev = activeTarget;
  while (stages.length < 3 && prev < 10) {
    const step = prev < 6.0 ? 1.5 : 1.0;
    const next = Math.min(10, roundHalfPoint(prev + step));
    if (next <= prev) break;
    stages.push({ stage: stages.length + 1, from: prev, to: next });
    prev = next;
  }

  return { recentScore: s, minTarget, maxTarget, recommendedTarget, presets, stages, activeTarget };
}

function compressImageFileToDataUrl(file: File, maxWidth = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Tệp không phải ảnh hợp lệ."));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// ===== Hộp chụp / dán cấu trúc đề thi (parseClassroomBlueprintWithAi) =====
export function BlueprintCaptureModal({
  open,
  onClose,
  accessCode,
  sessionToken,
  defaultExamKind,
  defaultExamDate,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  accessCode?: string;
  sessionToken?: string;
  defaultExamKind?: "KTTX" | "GK1" | "HK1" | "GK2" | "HK2" | "THPT";
  defaultExamDate?: string;
  onSaved?: (summaryLine: string) => void;
}) {
  const queryClient = useQueryClient();
  const [textNote, setTextNote] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [imageName, setImageName] = useState("");
  const fallbackKind = getNearestSchoolExamTerm("11").kind;
  const [examKind, setExamKind] = useState<"KTTX" | "GK1" | "HK1" | "GK2" | "HK2" | "THPT">(
    defaultExamKind ?? fallbackKind,
  );
  const [examDate, setExamDate] = useState(defaultExamDate ?? "");

  useEffect(() => {
    if (defaultExamKind) setExamKind(defaultExamKind);
  }, [defaultExamKind]);

  useEffect(() => {
    if (defaultExamDate) setExamDate(defaultExamDate);
  }, [defaultExamDate]);

  const parseMutation = useMutation({
    mutationFn: () =>
      api.parseClassroomBlueprintWithAi({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        imageDataUrl: imageDataUrl || undefined,
        textNote: textNote.trim() || undefined,
        examKind,
        examDate: examDate.trim() || undefined,
      }),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["student-today-hub"] }),
        queryClient.invalidateQueries({ queryKey: ["student-review-hub"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
      ]);
      toast.success("Đã cập nhật cấu trúc đề trường em", res.summaryLine);
      setTextNote("");
      setImageDataUrl("");
      setImageName("");
      onSaved?.(res.summaryLine);
      onClose();
    },
    onError: (err) => toast.fromError(err, "Chưa đọc được cấu trúc đề cương"),
  });

  if (!open) return null;

  const onPickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setImageDataUrl(dataUrl);
      setImageName(file.name);
    } catch (err) {
      toast.fromError(err, "Không nạp được ảnh");
    }
  };

  return (
    <div
      className="profile-onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Gửi cấu trúc bài thi ${examKind}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !parseMutation.isPending) onClose();
      }}
    >
      <section className="profile-onboarding-panel blueprint-modal-panel">
        <div className="blueprint-modal-head">
          <h2>📸 Gửi cấu trúc bài thi {examKind}</h2>
          <button type="button" className="text-button" onClick={onClose} disabled={parseMutation.isPending}>
            Đóng
          </button>
        </div>
        <p className="form-note">
          Chụp tờ đề cương hoặc dán 1 dòng tin nhắn giáo viên gửi — hệ thống tự dựng đúng khung ôn thi cho em.
        </p>

        <div className="blueprint-inline-grid">
          <label className="field">
            <span>Kỳ kiểm tra</span>
            <select
              value={examKind}
              onChange={(e) => setExamKind(e.target.value as typeof examKind)}
            >
              <option value="KTTX">Kiểm tra thường xuyên (15p)</option>
              <option value="GK1">Giữa học kỳ I</option>
              <option value="HK1">Cuối học kỳ I</option>
              <option value="GK2">Giữa học kỳ II</option>
              <option value="HK2">Cuối học kỳ II</option>
              <option value="THPT">Thi thử Tốt nghiệp THPT</option>
              <option value="VACT">Đánh giá năng lực V-ACT</option>
              <option value="HSCA">ĐGNL chuyên biệt (H-SCA)</option>
            </select>
          </label>
          <label className="field">
            <span>Ngày thi (nếu đã có)</span>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
            />
          </label>
        </div>

        <label className="blueprint-upload-box">
          <input type="file" accept="image/*" capture="environment" onChange={(e) => void onPickFile(e)} />
          <span>{imageName ? `✓ Đã chọn ảnh: ${imageName}` : "📷 Chụp hoặc chọn ảnh tờ đề cương"}</span>
        </label>
        {imageDataUrl ? (
          <div className="blueprint-thumb-row">
            <img src={imageDataUrl} alt="Ảnh đề cương" />
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setImageDataUrl("");
                setImageName("");
              }}
            >
              Bỏ ảnh
            </button>
          </div>
        ) : null}

        <label className="field">
          <span>Hoặc dán tin nhắn Zalo / ghi chú ngắn</span>
          <textarea
            rows={3}
            value={textNote}
            onChange={(e) => setTextNote(e.target.value)}
            placeholder="Vd: Thi HK1 60 phút, 12 TN + 2 Đ/S + 4 TLN, ôn Giới hạn dãy số và Quan hệ song song..."
          />
        </label>

        {parseMutation.error ? (
          <p className="error">{formatActionError(parseMutation.error)}</p>
        ) : null}

        <div className="row-actions">
          <button
            type="button"
            className="primary"
            disabled={parseMutation.isPending || (!imageDataUrl && textNote.trim().length < 5)}
            onClick={() => parseMutation.mutate()}
          >
            {parseMutation.isPending ? "Đang đọc cấu trúc bằng AI…" : "✨ Đọc cấu trúc & Lưu ngay"}
          </button>
          <button type="button" className="text-button" onClick={onClose} disabled={parseMutation.isPending}>
            Hủy
          </button>
        </div>
      </section>
    </div>
  );
}

// ===== Cổng Cam Kết Đầu Vào Bắt Buộc 1 Lần (và Form Sửa Hồ Sơ duy nhất — 0 lặp ô điểm) =====
export function StudentCommitmentGate({
  profile,
  studentName,
  accessCode,
  sessionToken,
  mode,
  onDone,
}: {
  profile: StudentProfile;
  studentName?: string;
  accessCode?: string;
  sessionToken?: string;
  mode: "mandatory" | "edit";
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const initialGrade: GradeCode =
    profile.grade === "10" || profile.grade === "11" || profile.grade === "12"
      ? profile.grade
      : "11";
  const [name, setName] = useState(studentName ?? "");
  const [grade, setGrade] = useState<GradeCode>(initialGrade);
  const [province, setProvince] = useState(profile.province || DEFAULT_PROVINCE);
  const [school, setSchool] = useState(profile.schoolName || "");

  const initialScore = profile.recentMathScore ?? profile.latestMathScore;
  const [scoreText, setScoreText] = useState(
    initialScore === null || initialScore === undefined ? "" : String(initialScore).replace(".", ","),
  );
  const [targetText, setTargetText] = useState(() => {
    if (profile.targetMathScore !== null && profile.targetMathScore !== undefined) {
      return String(profile.targetMathScore).replace(".", ",");
    }
    if (initialScore !== null && initialScore !== undefined) {
      return String(Math.min(10, Math.round((initialScore + 1.5) * 2) / 2)).replace(".", ",");
    }
    return "8";
  });

  const startOfYear = useMemo(() => isStartOfYearClient(), []);
  const estimated = useMemo(() => estimateDefaultAnchor(grade), [grade]);
  const [algebraCode, setAlgebraCode] = useState(
    profile.currentAlgebraCode || estimated.algebra,
  );
  const [geometryCode, setGeometryCode] = useState(
    profile.currentGeometryCode || estimated.geometry,
  );
  const [interests, setInterests] = useState<string[]>(profile.examInterests ?? []);

  const schoolSchedulesQuery = useQuery({
    queryKey: ["school-exam-schedules"],
    queryFn: () => api.listSchoolExamSchedules({}),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const nearestTerm = useMemo(() => getNearestSchoolExamTerm(grade), [grade]);
  const [upcomingExamKind, setUpcomingExamKind] = useState<SchoolExamTermKind>(() => {
    const k = (profile.upcomingExamKind ?? "").toUpperCase();
    if (k === "GK1" || k === "HK1" || k === "GK2" || k === "HK2") return k;
    return nearestTerm.kind;
  });

  const matchedAdminSchedule = useMemo(() => {
    const list = schoolSchedulesQuery.data?.schedules ?? [];
    const stuKey = normalizeSchoolMatchKey(school);
    if (!stuKey) return null;
    const byTerm = list.filter(
      (item) =>
        item.examKind === upcomingExamKind &&
        item.schoolKey &&
        (stuKey === item.schoolKey || stuKey.includes(item.schoolKey) || item.schoolKey.includes(stuKey)),
    );
    return byTerm.find((item) => item.grade === grade) ?? byTerm.find((item) => item.grade === "all") ?? null;
  }, [schoolSchedulesQuery.data?.schedules, school, upcomingExamKind, grade]);

  const [upcomingExamDate, setUpcomingExamDate] = useState(
    profile.upcomingExamDate || nearestTerm.defaultDateIso,
  );
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [formError, setFormError] = useState("");

  const libraryList = useQuery({
    queryKey: ["exam-library-provinces", accessCode, sessionToken],
    queryFn: () =>
      api.listExamLibrary({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        limit: 1,
      }),
    retry: false,
  });
  const schoolOptions = useMemo(
    () => (libraryList.data ? schoolOptionsFor(libraryList.data, province) : []),
    [libraryList.data, province],
  );
  const catalogNames = useMemo(
    () => (libraryList.data ? catalogSchoolNames(libraryList.data) : new Set<string>()),
    [libraryList.data],
  );

  const algebraOptions = useMemo(() => lessonsForTrack(grade, "algebra"), [grade]);
  const geometryOptions = useMemo(() => lessonsForTrack(grade, "geometry"), [grade]);

  const handleGradeChange = (nextGrade: GradeCode) => {
    setGrade(nextGrade);
    const est = estimateDefaultAnchor(nextGrade);
    setAlgebraCode(est.algebra);
    setGeometryCode(est.geometry);
    const nextNearest = getNearestSchoolExamTerm(nextGrade);
    setUpcomingExamKind(nextNearest.kind);
    setUpcomingExamDate(nextNearest.defaultDateIso);
  };

  const handleProvinceChange = (next: string) => {
    setProvince(next);
    if (
      school &&
      catalogNames.has(school) &&
      libraryList.data &&
      !schoolOptionsFor(libraryList.data, next).includes(school)
    ) {
      setSchool("");
    }
  };

  const parsedRecent = (() => {
    const raw = scoreText.trim().replace(",", ".");
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  })();

  const parsedTarget = (() => {
    const raw = targetText.trim().replace(",", ".");
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  })();

  const [clampedHint, setClampedHint] = useState("");
  const ladder = useMemo(
    () => computeClientTargetLadder(parsedRecent !== null ? parsedRecent : 6.0, parsedTarget),
    [parsedRecent, parsedTarget],
  );

  const handleScoreTextChange = (nextVal: string) => {
    setScoreText(nextVal);
    setClampedHint("");
    const num = Number(nextVal.trim().replace(",", "."));
    if (Number.isFinite(num) && num >= 0 && num <= 10) {
      const nextLadder = computeClientTargetLadder(num);
      const curTarget = Number(targetText.trim().replace(",", "."));
      if (!Number.isFinite(curTarget) || curTarget < nextLadder.minTarget || curTarget > nextLadder.maxTarget) {
        setTargetText(fmtVnScore(nextLadder.recommendedTarget));
      }
    }
  };

  const handleTargetTextChange = (nextVal: string) => {
    setTargetText(nextVal);
    const num = Number(nextVal.trim().replace(",", "."));
    if (Number.isFinite(num) && num > ladder.maxTarget) {
      setTargetText(fmtVnScore(ladder.maxTarget));
      setClampedHint(
        `Chặng này nâng tối đa lên ${fmtVnScore(ladder.maxTarget)}đ để chắc kiến thức — đạt xong hệ thống tự mở chặng tiếp!`,
      );
    } else {
      setClampedHint("");
    }
  };

  const handleTargetBlur = () => {
    const num = Number(targetText.trim().replace(",", "."));
    if (!Number.isFinite(num)) {
      setTargetText(fmtVnScore(ladder.recommendedTarget));
      return;
    }
    if (num > ladder.maxTarget) {
      setTargetText(fmtVnScore(ladder.maxTarget));
      setClampedHint(
        `Chặng này nâng tối đa lên ${fmtVnScore(ladder.maxTarget)}đ để chắc kiến thức — đạt xong hệ thống tự mở chặng tiếp!`,
      );
    } else if (num < ladder.minTarget) {
      setTargetText(fmtVnScore(ladder.minTarget));
      setClampedHint("");
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!province.trim() || province.trim().length < 2) {
        throw new Error("Em hãy chọn Tỉnh / Thành phố của trường mình.");
      }
      if (!school.trim() || school.trim().length < 2) {
        throw new Error("Em hãy chọn hoặc nhập tên Trường đang học.");
      }
      if (parsedRecent === null || parsedRecent < 0 || parsedRecent > 10) {
        throw new Error("Em hãy nhập điểm kiểm tra Toán gần nhất (từ 0 đến 10).");
      }
      if (parsedTarget === null || parsedTarget < 0 || parsedTarget > 10) {
        throw new Error("Em hãy chọn mục tiêu điểm cam kết (từ 0 đến 10).");
      }
      const clampedTarget = Math.max(ladder.minTarget, Math.min(ladder.maxTarget, parsedTarget));
      const res = await api.saveStudentCommitmentProfile({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        grade,
        province: province.trim(),
        schoolName: school.trim(),
        recentMathScore: parsedRecent,
        targetMathScore: clampedTarget,
        currentAlgebraCode: startOfYear ? undefined : algebraCode,
        currentGeometryCode: startOfYear ? undefined : geometryCode,
        upcomingExamKind,
        upcomingExamDate: upcomingExamDate.trim() || undefined,
        examDateConfirmedTerm: upcomingExamDate.trim() ? nearestTerm.termKey : undefined,
        examInterests: (grade === "12" ? interests : []) as ("tn" | "vact" | "dgnl")[],
      });
      if (mode === "edit" && name.trim() && name.trim() !== (studentName ?? "").trim()) {
        await api.saveStudentProfile({
          accessCode: accessCode || undefined,
          sessionToken: sessionToken || undefined,
          grade,
          latestMathScore: parsedRecent,
          province: province.trim(),
          schoolName: school.trim(),
          purpose: (profile.purpose as "midterm" | "final" | "exam" | "reference") || "midterm",
          examInterests: (grade === "12" ? interests : []) as ("tn" | "vact" | "dgnl")[],
          name: name.trim(),
        });
      }
      return res;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
        queryClient.invalidateQueries({ queryKey: ["student-today-hub"] }),
        queryClient.invalidateQueries({ queryKey: ["student-review-hub"] }),
        queryClient.invalidateQueries({ queryKey: ["exam-library"] }),
        queryClient.invalidateQueries({ queryKey: ["formula-handbook"] }),
      ]);
      toast.success(
        mode === "mandatory" ? "Đã chốt lộ trình học tập!" : "Đã cập nhật hồ sơ & tiến độ",
        `Hệ thống chỉ hiển thị đề và công thức đúng Toán ${grade} phù hợp mục tiêu ${parsedTarget?.toString().replace(".", ",")}đ.`,
      );
      onDone();
    },
    onError: (err) => setFormError(formatActionError(err)),
  });

  const blueprintLabel = formatBlueprintActionLabel(upcomingExamKind, grade);

  return (
    <div
      className="profile-onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "mandatory" ? "Cam kết lộ trình học Toán" : "Cập nhật hồ sơ & tiến độ trên lớp"}
    >
      <section className="profile-onboarding-panel commitment-panel">
        <header className="commitment-head">
          <span className="commitment-kicker">
            {mode === "mandatory" ? "THIẾT LẬP 1 LẦN · 30 GIÂY" : "HỒ SƠ & TIẾN ĐỘ TRÊN LỚP"}
          </span>
          <h2>
            {mode === "mandatory"
              ? "Chốt vị trí học để AI lọc đúng 100% đề của lớp em"
              : "Cập nhật hồ sơ học tập của em"}
          </h2>
          <p className="form-note">
            Điền gọn 1 lần để khóa đúng khối, bám đúng tiến độ trường và không bao giờ hiện nhầm đề khối khác.
          </p>
        </header>

        <div className="profile-form-fields">
          {mode === "edit" ? (
            <label className="field">
              <span>Họ tên của em</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nguyễn Văn A"
              />
            </label>
          ) : null}

          <div className="field">
            <span>
              Khối lớp đang học <strong className="required-mark">*</strong>
            </span>
            <div className="commitment-grade-row" role="radiogroup" aria-label="Khối lớp đang học">
              {(["10", "11", "12"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={grade === g ? "active" : ""}
                  aria-pressed={grade === g}
                  onClick={() => handleGradeChange(g)}
                >
                  Lớp {g}
                </button>
              ))}
            </div>
          </div>

          {grade === "12" ? (
            <div className="field">
              <span>Kỳ thi quan tâm (Lớp 12)</span>
              <div className="commitment-chip-row">
                {[
                  { id: "tn", label: "Tốt nghiệp THPT" },
                  { id: "vact", label: "Đánh giá năng lực V-ACT" },
                  { id: "hsca", label: "ĐGNL chuyên biệt H-SCA (ĐHSP)" },
                  { id: "sat", label: "Digital SAT Math" },
                ].map((opt) => {
                  const active = interests.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={active ? "active" : ""}
                      onClick={() =>
                        setInterests((prev) =>
                          prev.includes(opt.id)
                            ? prev.filter((x) => x !== opt.id)
                            : [...prev, opt.id],
                        )
                      }
                    >
                      {active ? "✓ " : ""}{opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="commitment-two-col">
            <div className="field">
              <span>
                Tỉnh / Thành phố <strong className="required-mark">*</strong>
              </span>
              {libraryList.data ? (
                <ProvinceSelect
                  list={libraryList.data}
                  value={province}
                  onChange={handleProvinceChange}
                  ariaLabel="Chọn tỉnh / thành phố"
                />
              ) : (
                <input
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  placeholder="Ví dụ: Tây Ninh"
                />
              )}
            </div>
            <div className="field">
              <span>
                Trường đang học <strong className="required-mark">*</strong>
              </span>
              {libraryList.data ? (
                <SchoolCombobox
                  value={school}
                  onChange={setSchool}
                  options={schoolOptions}
                  ariaLabel="Chọn trường đang học"
                  placeholder="Chọn hoặc gõ tên trường…"
                />
              ) : (
                <input
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="Tên trường của em"
                />
              )}
            </div>
          </div>

          {/* DUY NHẤT 1 ô điểm kiểm tra gần nhất + Mục tiêu cam kết */}
          <div className="commitment-score-box">
            <div className="commitment-two-col">
              <label className="field">
                <span>
                  Điểm kiểm tra Toán gần nhất (0–10) <strong className="required-mark">*</strong>
                </span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.25}
                  inputMode="decimal"
                  value={scoreText}
                  onChange={(e) => handleScoreTextChange(e.target.value)}
                  placeholder="Ví dụ: 6,5"
                />
              </label>
              <label className="field">
                <span>
                  Mục tiêu điểm cam kết ({fmtVnScore(ladder.minTarget)}–{fmtVnScore(ladder.maxTarget)}đ){" "}
                  <strong className="required-mark">*</strong>
                </span>
                <input
                  type="number"
                  min={ladder.minTarget}
                  max={ladder.maxTarget}
                  step={0.5}
                  inputMode="decimal"
                  value={targetText}
                  onChange={(e) => handleTargetTextChange(e.target.value)}
                  onBlur={handleTargetBlur}
                  placeholder={`Ví dụ: ${fmtVnScore(ladder.recommendedTarget)}`}
                />
              </label>
            </div>
            <div className="commitment-chip-row">
              {ladder.presets.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={parsedTarget !== null && Math.abs(parsedTarget - item.value) < 0.05 ? "active" : ""}
                  onClick={() => {
                    setTargetText(fmtVnScore(item.value));
                    setClampedHint("");
                  }}
                >
                  {parsedRecent !== null
                    ? `${fmtVnScore(parsedRecent)} → ${fmtVnScore(item.value)}đ`
                    : `Mục tiêu ${fmtVnScore(item.value)}đ`}
                </button>
              ))}
            </div>
            {clampedHint ? <p className="commitment-clamp-hint">{clampedHint}</p> : null}
            {parsedRecent !== null ? (
              <p className="commitment-ladder-line">
                <b>Lộ trình liên tiếp:</b>{" "}
                {ladder.stages
                  .map((st) => `Chặng ${st.stage}: ${fmtVnScore(st.from)} → ${fmtVnScore(st.to)}đ`)
                  .join("  ➔  ")}{" "}
                <span>(đạt mỗi chặng hệ thống tự nâng tiếp!)</span>
              </p>
            ) : null}
          </div>

          {!startOfYear ? (
            <div className="commitment-two-col">
              <label className="field">
                <span>Đại số / Giải tích trên lớp đang học</span>
                <select value={algebraCode} onChange={(e) => setAlgebraCode(e.target.value)}>
                  {algebraOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Hình học trên lớp đang học</span>
                <select value={geometryCode} onChange={(e) => setGeometryCode(e.target.value)}>
                  {geometryOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <p className="gate-note">
              Đầu năm học mới — hệ thống tự neo từ Bài 1 Đại số &amp; Bài 1 Hình học Toán {grade}.
            </p>
          )}

          <div className="commitment-exam-box">
            <div className="commitment-two-col">
              <label className="field">
                <span>Kỳ kiểm tra sắp tới</span>
                <select
                  value={upcomingExamKind}
                  onChange={(e) => setUpcomingExamKind(e.target.value as typeof upcomingExamKind)}
                >
                  <option value="GK1">Giữa học kỳ I</option>
                  <option value="HK1">Cuối học kỳ I</option>
                  <option value="GK2">Giữa học kỳ II</option>
                  <option value="HK2">Cuối học kỳ II</option>
                </select>
              </label>
              <label className="field">
                <span>Ngày thi dự kiến</span>
                <input
                  type="date"
                  value={upcomingExamDate}
                  onChange={(e) => setUpcomingExamDate(e.target.value)}
                />
              </label>
            </div>
            <div className="commitment-chip-row">
              {matchedAdminSchedule ? (
                <button
                  type="button"
                  className="active"
                  onClick={() => {
                    setUpcomingExamKind(matchedAdminSchedule.examKind);
                    setUpcomingExamDate(matchedAdminSchedule.examDate);
                  }}
                >
                  ✓ Áp dụng lịch {matchedAdminSchedule.schoolName} ({matchedAdminSchedule.examDate.slice(5).split("-").reverse().join("/")})
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  const est = getNearestSchoolExamTerm(grade);
                  setUpcomingExamKind(est.kind);
                  setUpcomingExamDate(est.defaultDateIso);
                }}
              >
                Trường chưa báo — Dùng ngày dự kiến
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!profile.grade) {
                    toast.info(
                      "Lưu nhanh khối trước",
                      `Em bấm Chốt mục tiêu trước hoặc vào thẳng nút ${blueprintLabel} ở màn Hôm nay nhé.`,
                    );
                  }
                  setBlueprintOpen(true);
                }}
              >
                📸 {blueprintLabel}
              </button>
            </div>
          </div>
        </div>

        {formError ? <p className="error">{formError}</p> : null}

        <div className="row-actions commitment-submit-row">
          <button
            type="button"
            className="primary"
            disabled={saveMutation.isPending}
            onClick={() => {
              setFormError("");
              saveMutation.mutate();
            }}
          >
            {saveMutation.isPending
              ? "Đang chốt lộ trình…"
              : mode === "mandatory"
                ? "🚀 Chốt mục tiêu & Vào học ngay"
                : "Lưu thay đổi"}
          </button>
          {mode === "edit" ? (
            <button type="button" className="text-button" onClick={onDone} disabled={saveMutation.isPending}>
              Đóng
            </button>
          ) : null}
        </div>
      </section>

      <BlueprintCaptureModal
        open={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        accessCode={accessCode}
        sessionToken={sessionToken}
        defaultExamKind={upcomingExamKind}
        defaultExamDate={upcomingExamDate}
      />
    </div>
  );
}

// ===== Popup bắt buộc nhập ngày thi 1 lần duy nhất cho kỳ sắp tới (và mở sửa lại ở mục Kế hoạch ôn tab Hôm nay) =====
export function StudentExamDateModal({
  open,
  mandatory = false,
  grade,
  schoolName,
  initialExamKind,
  initialExamDate,
  accessCode,
  sessionToken,
  onDone,
  onClose,
}: {
  open: boolean;
  mandatory?: boolean;
  grade: string;
  schoolName?: string;
  initialExamKind?: string;
  initialExamDate?: string;
  accessCode?: string;
  sessionToken?: string;
  onDone: () => void;
  onClose?: () => void;
}) {
  const queryClient = useQueryClient();
  const safeGrade: GradeCode = grade === "10" || grade === "11" || grade === "12" ? grade : "11";
  const nearest = useMemo(() => getNearestSchoolExamTerm(safeGrade), [safeGrade]);

  const schedulesQuery = useQuery({
    queryKey: ["school-exam-schedules"],
    queryFn: () => api.listSchoolExamSchedules({}),
    enabled: open,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const [examKind, setExamKind] = useState<SchoolExamTermKind>(() => {
    const k = String(initialExamKind ?? "").toUpperCase();
    if (k === "GK1" || k === "HK1" || k === "GK2" || k === "HK2") return k;
    return nearest.kind;
  });

  const matchedAdminSchedule = useMemo(() => {
    const list = schedulesQuery.data?.schedules ?? [];
    const stuKey = normalizeSchoolMatchKey(schoolName ?? "");
    if (!stuKey) return null;
    const matches = list.filter(
      (item) =>
        item.examKind === examKind &&
        item.schoolKey &&
        (stuKey === item.schoolKey || stuKey.includes(item.schoolKey) || item.schoolKey.includes(stuKey)),
    );
    return matches.find((item) => item.grade === safeGrade) ?? matches.find((item) => item.grade === "all") ?? null;
  }, [schedulesQuery.data?.schedules, schoolName, examKind, safeGrade]);

  const [examDate, setExamDate] = useState(() => {
    if (initialExamDate && /^\d{4}-\d{2}-\d{2}$/.test(initialExamDate)) return initialExamDate;
    return nearest.defaultDateIso;
  });

  useEffect(() => {
    if (!open) return;
    if (matchedAdminSchedule && !initialExamDate) {
      setExamDate(matchedAdminSchedule.examDate);
    }
  }, [open, matchedAdminSchedule, initialExamDate]);

  const confirmMut = useMutation({
    mutationFn: () =>
      api.confirmStudentExamDate({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        upcomingExamKind: examKind,
        upcomingExamDate: examDate,
        termKey: nearest.termKey,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
        queryClient.invalidateQueries({ queryKey: ["student-today-hub"] }),
        queryClient.invalidateQueries({ queryKey: ["student-review-hub"] }),
      ]);
      toast.success(
        "Đã chốt lịch ôn thi!",
        `Hệ thống sẽ canh lộ trình theo kỳ ${SCHOOL_EXAM_TERM_LABELS[examKind]} (${examDate.split("-").reverse().join("/")}).`,
      );
      onDone();
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được ngày thi"),
  });

  if (!open) return null;

  return (
    <div
      className="profile-onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Xác nhận ngày thi sắp tới"
      onClick={(e) => {
        if (!mandatory && e.target === e.currentTarget && !confirmMut.isPending) onClose?.();
      }}
    >
      <section className="profile-onboarding-panel exam-date-modal-panel">
        <div className="blueprint-modal-head">
          <div>
            <span className="commitment-kicker">
              {mandatory ? "XÁC NHẬN 1 LẦN DUY NHẤT" : "KẾ HOẠCH ÔN TẬP"}
            </span>
            <h2>📅 Ngày thi {SCHOOL_EXAM_TERM_LABELS[examKind]} của em</h2>
          </div>
          {!mandatory && onClose ? (
            <button type="button" className="text-button" onClick={onClose} disabled={confirmMut.isPending}>
              Đóng
            </button>
          ) : null}
        </div>

        <p className="form-note">
          Nhập ngày thi 1 lần để hệ thống tự xếp lộ trình ôn đúng hạn cho em. Em có thể sửa lại bất cứ lúc nào ở mục Kế hoạch ôn trên tab Hôm nay.
        </p>

        <div className="commitment-two-col">
          <label className="field">
            <span>Kỳ kiểm tra sắp tới</span>
            <select
              value={examKind}
              onChange={(e) => setExamKind(e.target.value as SchoolExamTermKind)}
            >
              {(Object.keys(SCHOOL_EXAM_TERM_LABELS) as SchoolExamTermKind[]).map((k) => (
                <option key={k} value={k}>
                  {k} — {SCHOOL_EXAM_TERM_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Ngày thi dự kiến</span>
            <input
              type="date"
              required
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
            />
          </label>
        </div>

        {matchedAdminSchedule ? (
          <div className="commitment-chip-row">
            <button
              type="button"
              className="active"
              onClick={() => {
                setExamKind(matchedAdminSchedule.examKind);
                setExamDate(matchedAdminSchedule.examDate);
              }}
            >
              ✓ Lịch {matchedAdminSchedule.schoolName}: {matchedAdminSchedule.examDate.split("-").reverse().join("/")}
            </button>
          </div>
        ) : null}

        {confirmMut.error ? <p className="error">{formatActionError(confirmMut.error)}</p> : null}

        <div className="row-actions">
          <button
            type="button"
            className="primary"
            disabled={confirmMut.isPending || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)}
            onClick={() => confirmMut.mutate()}
          >
            {confirmMut.isPending ? "Đang lưu…" : "✓ Xác nhận ngày thi"}
          </button>
          {!mandatory && onClose ? (
            <button type="button" className="secondary" disabled={confirmMut.isPending} onClick={onClose}>
              Hủy
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
