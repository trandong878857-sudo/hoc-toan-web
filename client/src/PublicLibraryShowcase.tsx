import { useMemo, useState } from "react";
import { MathText } from "./MathText";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { CasioOpenButton, useCasioEnabled } from "./CasioDrawer";
import { EditableSiteBlock, siteBlockInfo, useSiteContent } from "./SiteBlocks";
import { toast } from "./Toast";
import { EXAM_TYPE_GROUP_OPTIONS, matchesExamTypeFilter, uncoveredExamTypes } from "./examTypeTaxonomy";

export function PublicLibraryShowcase({
  onBackHome,
  onLogin,
  onOpenCasioLab,
  editable = false,
}: {
  onBackHome: () => void;
  onLogin: (intent: "login" | "register") => void;
  onOpenCasioLab: () => void;
  editable?: boolean;
}) {
  const casioVisible = useCasioEnabled();
  const site = useSiteContent();
  const blocks = site.data?.blocks;
  const cardBtnText = siteBlockInfo(blocks, "publicLibCardBtn").value.trim() || "Làm đề này →";
  const [gradeFilter, setGradeFilter] = useState<"" | "10" | "11" | "12">("");
  const [examType, setExamType] = useState("");
  const [province, setProvince] = useState("");
  const [school, setSchool] = useState("");
  const [search, setSearch] = useState("");
  const [startingExamId, setStartingExamId] = useState<number | null>(null);

  const listQuery = useQuery({
    queryKey: ["public-exam-library-showcase"],
    queryFn: () =>
      api.listExamLibrary({
        includePastTerms: true,
        limit: 200,
        offset: 0,
      }),
    staleTime: 60_000,
    retry: 1,
  });

  const startTrialExam = useMutation({
    mutationFn: (libraryExamId: number) =>
      api.getOrCreateSelfServiceExamLink({ libraryExamId }),
    onMutate: (libraryExamId) => {
      setStartingExamId(libraryExamId);
    },
    onSuccess: (res) => {
      window.location.assign(`/thi/${res.token}`);
    },
    onError: (err) => {
      setStartingExamId(null);
      toast.fromError(err, "Chưa mở được phòng làm thử đề này");
    },
  });

  const data = listQuery.data;
  const allExams = data?.exams ?? [];

  const examTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ex of allExams) {
      if (ex.examType?.trim()) set.add(ex.examType.trim());
    }
    // Chỉ giữ giá trị lạ ngoài taxonomy chuẩn; alias đã gộp không hiện lại.
    return uncoveredExamTypes(Array.from(set)).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allExams]);

  const provinceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ex of allExams) {
      if (ex.province?.trim()) set.add(ex.province.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allExams]);

  const schoolOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ex of allExams) {
      if (province && ex.province !== province) continue;
      if (ex.school?.trim()) set.add(ex.school.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allExams, province]);

  const filteredExams = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("vi");
    return allExams.filter((ex) => {
      if (gradeFilter && ex.grade !== gradeFilter) return false;
      if (examType && !matchesExamTypeFilter(examType, ex.title, ex.examType)) return false;
      if (province && ex.province !== province) return false;
      if (school && ex.school !== school) return false;
      if (q) {
        const hay = `${ex.title} ${ex.examType} ${ex.school} ${ex.province} ${ex.schoolYear} ${ex.lessonSummary ?? ""}`.toLocaleLowerCase("vi");
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allExams, gradeFilter, examType, province, school, search]);

  return (
    <section className="public-library-showcase" aria-label="Thư viện đề thi các trường & V-ACT">
      <div className="public-showcase-top">
        <button type="button" className="text-button" onClick={onBackHome}>
          ← Về trang chính
        </button>
        <div className="public-showcase-top-actions">
          {casioVisible ? (
            <>
              <button type="button" className="secondary" onClick={onOpenCasioLab}>
                🧮 Phòng bấm máy Casio
              </button>
              <CasioOpenButton compact label="Mở máy tính" />
            </>
          ) : null}
          <button type="button" className="primary" onClick={() => onLogin("register")}>
            <EditableSiteBlock blockKey="publicLibRegisterBtn" blocks={blocks} editable={editable} as="span" multiline={false} showToggle={false} />
          </button>
        </div>
      </div>

      <header className="public-showcase-hero">
        <EditableSiteBlock blockKey="publicLibKicker" blocks={blocks} editable={editable} as="span" className="public-showcase-kicker" multiline={false} />
        <EditableSiteBlock blockKey="publicLibTitle" blocks={blocks} editable={editable} as="h1" multiline={false} />
        <EditableSiteBlock blockKey="publicLibIntro" blocks={blocks} editable={editable} as="p" />
        {editable ? (
          <div style={{ marginTop: 6 }}>
            <small className="form-note">Nhãn nút trên từng thẻ đề: </small>
            <EditableSiteBlock blockKey="publicLibCardBtn" blocks={blocks} editable={editable} as="span" multiline={false} showToggle={false} />
          </div>
        ) : null}
      </header>

      <div className="public-showcase-filters" role="group" aria-label="Lọc đề thi công khai">
        <div className="status-chips" role="group" aria-label="Lọc nhanh theo Khối lớp và Kỳ thi chuyên biệt">
          {(
            [
              { key: "all", grade: "" as const, type: "", label: "Tất cả đề" },
              { key: "10", grade: "10" as const, type: "", label: "Lớp 10" },
              { key: "11", grade: "11" as const, type: "", label: "Lớp 11" },
              { key: "12", grade: "12" as const, type: "", label: "Lớp 12" },
              { key: "tn", grade: "" as const, type: "TERM:THPT", label: "🎓 Tốt nghiệp THPT" },
              { key: "vact", grade: "" as const, type: "TERM:VACT", label: "🧭 ĐGNL V-ACT" },
              { key: "hsca", grade: "" as const, type: "TERM:HSCA", label: "🏛️ ĐGNL H-SCA (ĐHSP)" },
              { key: "sat", grade: "" as const, type: "TERM:SAT", label: "🌐 Digital SAT" },
            ]
          ).map((chip) => {
            const isActive =
              chip.type !== ""
                ? examType === chip.type
                : gradeFilter === chip.grade && !examType.startsWith("TERM:");
            return (
              <button
                key={chip.key}
                type="button"
                className={isActive ? "active" : ""}
                aria-pressed={isActive}
                onClick={() => {
                  setGradeFilter(chip.grade);
                  setExamType(chip.type);
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="public-showcase-filter-grid">
          <label className="library-field">
            <span>Loại kỳ thi</span>
            <select value={examType} onChange={(e) => setExamType(e.target.value)} aria-label="Lọc theo loại kỳ thi">
              <option value="">Tất cả kỳ thi</option>
              {EXAM_TYPE_GROUP_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
              {examTypeOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="library-field">
            <span>Tỉnh / Thành phố</span>
            <select
              value={province}
              onChange={(e) => {
                setProvince(e.target.value);
                setSchool("");
              }}
              aria-label="Lọc theo tỉnh"
            >
              <option value="">Tất cả tỉnh</option>
              {provinceOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="library-field">
            <span>Trường THPT</span>
            <select value={school} onChange={(e) => setSchool(e.target.value)} aria-label="Lọc theo trường">
              <option value="">Tất cả trường</option>
              {schoolOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="library-field grow">
            <span>Tìm nhanh tên đề</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Gõ tên đề, tên trường, V-ACT, HK1…"
              aria-label="Tìm tên đề trong thư viện công khai"
            />
          </label>
        </div>
      </div>

      {listQuery.isPending ? (
        <div className="loading">Đang tải thư viện đề thi các trường &amp; V-ACT…</div>
      ) : listQuery.isError ? (
        <div className="data-panel">
          <p className="error">Chưa tải được thư viện đề thi: {String(listQuery.error)}</p>
          <button type="button" className="secondary" onClick={() => void listQuery.refetch()}>
            Thử lại
          </button>
        </div>
      ) : filteredExams.length === 0 ? (
        <div className="chart-empty">
          <b>Chưa có đề nào khớp bộ lọc đang chọn.</b>
          <span>Em thử xóa bớt bộ lọc Khối/Tỉnh/Trường hoặc gõ từ khóa ngắn hơn nhé.</span>
          <button
            type="button"
            className="secondary"
            style={{ marginTop: 10 }}
            onClick={() => {
              setGradeFilter("");
              setExamType("");
              setProvince("");
              setSchool("");
              setSearch("");
            }}
          >
            Xem toàn bộ {allExams.length} đề công khai
          </button>
        </div>
      ) : (
        <>
          <p className="form-note" style={{ margin: "0 0 12px" }}>
            Hiển thị <b>{filteredExams.length}</b> / {allExams.length} đề thi chọn lọc có đáp án chi tiết.
          </p>
          <div className="public-exam-grid" role="list">
            {filteredExams.map((exam) => {
              const isBusy = startTrialExam.isPending && startingExamId === exam.id;
              const locationLabel = [exam.school, exam.province].filter(Boolean).join(" · ") || "Đề chuẩn toàn quốc";
              return (
                <article key={exam.id} className="public-exam-card" role="listitem">
                  <div className="public-exam-card-chips">
                    <span className="library-chip strong">{exam.grade ? `Lớp ${exam.grade}` : "THPT"}</span>
                    <span className="library-chip">{exam.examType}</span>
                    {exam.schoolYear ? <span className="library-chip">{exam.schoolYear}</span> : null}
                    <span className="library-chip ok">{exam.questionCount} câu</span>
                  </div>
                  <h2 className="public-exam-card-title">{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</h2>
                  <p className="public-exam-card-meta">
                    <span>🏫 {locationLabel}</span>
                    {exam.lessonSummary ? <span> · {exam.lessonSummary}</span> : null}
                  </p>
                  <div className="public-exam-card-foot">
                    <small>{exam.totalAttemptCount > 0 ? `${exam.totalAttemptCount} lượt đã làm` : "Mới cập nhật"}</small>
                    <button
                      type="button"
                      className="primary public-exam-try-btn"
                      disabled={startTrialExam.isPending}
                      onClick={() => startTrialExam.mutate(exam.id)}
                    >
                      {isBusy ? "Đang mở đề…" : cardBtnText}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
