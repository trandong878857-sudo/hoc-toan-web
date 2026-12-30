// ==============================================================================
// Đợt 5.3 (C1 + B7): Trình duyệt Kho Video Phân trang, Lọc & Sắp xếp Server-side
// Dùng chung cho /video (Quản trị/GV/Công khai) và /hoc/video (Học sinh).
// - Đồng bộ URL query (?kind=&grade=&chapter=&track=&dur=&casio=&vis=&watch=&sort=&q=&page=).
// - Debounce tìm kiếm 300ms + hỗ trợ tra mã câu hỏi Q14956 / #14956.
// - Luôn dùng phân trang server (limit = 24) + facet đếm đúng quyền xem RBAC.
// ==============================================================================
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { CasioTwinVideoCard, type CasioTwinVideoItem } from "./CasioSkillReferenceCard";
import { MathText } from "./MathText";
import { runActionWithTimeout } from "./standalone/client-shim";

export type VideoCatalogItem = ApiResponse<typeof api, "queryVideoCatalog">["items"][number];
export type VideoCatalogFacets = ApiResponse<typeof api, "getVideoCatalogFacets">;

type KindFilter = "all" | "solution" | "lesson" | "casio" | "exam_prep" | "vact" | "hsca" | "sat";
type GradeFilter = "all" | "10" | "11" | "12" | "unassigned";
type VisibilityFilter = "all" | "public" | "private";
type DurationFilter = "all" | "short" | "medium" | "long" | "xlong" | "unknown";
type CasioModelFilter = "all" | "580" | "880" | "both";
type WatchStatusFilter = "all" | "watched" | "unwatched" | "saved";
type SortBy = "newest" | "oldest" | "title_asc" | "title_desc" | "duration_asc" | "duration_desc" | "syllabus_order";

const KIND_VALUES = new Set<KindFilter>(["all", "solution", "lesson", "casio", "exam_prep", "vact", "hsca", "sat"]);
const GRADE_VALUES = new Set<GradeFilter>(["all", "10", "11", "12", "unassigned"]);
const VIS_VALUES = new Set<VisibilityFilter>(["all", "public", "private"]);
const DUR_VALUES = new Set<DurationFilter>(["all", "short", "medium", "long", "xlong", "unknown"]);
const CASIO_VALUES = new Set<CasioModelFilter>(["all", "580", "880", "both"]);
const WATCH_VALUES = new Set<WatchStatusFilter>(["all", "watched", "unwatched", "saved"]);
const SORT_VALUES = new Set<SortBy>([
  "newest",
  "oldest",
  "title_asc",
  "title_desc",
  "duration_asc",
  "duration_desc",
  "syllabus_order",
]);

const KIND_LABELS: Record<string, string> = {
  solution: "📝 Bài giải câu hỏi",
  lesson: "📘 Bài học chuyên đề",
  casio: "🧮 Bấm máy Casio",
  exam_prep: "🎯 Luyện đề TN THPT",
  vact: "⚡ ĐGNL V-ACT",
  hsca: "🏛️ ĐGNL H-SCA",
  sat: "🌐 Digital SAT",
};

const SORT_LABELS: Record<SortBy, string> = {
  newest: "Mới nhất",
  oldest: "Cũ nhất",
  title_asc: "Tiêu đề A → Z",
  title_desc: "Tiêu đề Z → A",
  duration_asc: "Thời lượng: Ngắn → Dài",
  duration_desc: "Thời lượng: Dài → Ngắn",
  syllabus_order: "Thứ tự chương trình SGK",
};

const DUR_LABELS: Record<DurationFilter, string> = {
  all: "Mọi thời lượng",
  short: "Ngắn (< 3 phút)",
  medium: "Vừa (3–7 phút)",
  long: "Khá dài (7–15 phút)",
  xlong: "Dài (> 15 phút)",
  unknown: "Chưa đo thời lượng",
};

export function formatVideoDurationMmSs(durationSec: number | null | undefined): string {
  if (durationSec === null || durationSec === undefined || !Number.isFinite(durationSec) || durationSec <= 0) {
    return "";
  }
  const total = Math.round(durationSec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function readInitialQueryParams(syncUrl: boolean) {
  if (!syncUrl || typeof window === "undefined") {
    return {
      kind: "all" as KindFilter,
      grade: "all" as GradeFilter,
      chapterId: "",
      examTrack: "all",
      visibilityScope: "all" as VisibilityFilter,
      durationBucket: "all" as DurationFilter,
      casioModel: "all" as CasioModelFilter,
      watchStatus: "all" as WatchStatusFilter,
      sortBy: "newest" as SortBy,
      q: "",
      page: 1,
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const kindRaw = (sp.get("kind") ?? "all") as KindFilter;
  const gradeRaw = (sp.get("grade") ?? "all") as GradeFilter;
  const visRaw = (sp.get("vis") ?? "all") as VisibilityFilter;
  const durRaw = (sp.get("dur") ?? "all") as DurationFilter;
  const casioRaw = (sp.get("casio") ?? "all") as CasioModelFilter;
  const watchRaw = (sp.get("watch") ?? "all") as WatchStatusFilter;
  const sortRaw = (sp.get("sort") ?? "newest") as SortBy;
  const pageRaw = Number(sp.get("page") ?? "1");
  return {
    kind: KIND_VALUES.has(kindRaw) ? kindRaw : "all",
    grade: GRADE_VALUES.has(gradeRaw) ? gradeRaw : "all",
    chapterId: sp.get("chapter") ?? "",
    examTrack: sp.get("track") ?? "all",
    visibilityScope: VIS_VALUES.has(visRaw) ? visRaw : "all",
    durationBucket: DUR_VALUES.has(durRaw) ? durRaw : "all",
    casioModel: CASIO_VALUES.has(casioRaw) ? casioRaw : "all",
    watchStatus: WATCH_VALUES.has(watchRaw) ? watchRaw : "all",
    sortBy: SORT_VALUES.has(sortRaw) ? sortRaw : "newest",
    q: sp.get("q") ?? "",
    page: Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.trunc(pageRaw) : 1,
  };
}

function toCasioTwinCardItem(item: VideoCatalogItem): CasioTwinVideoItem {
  return {
    id: item.id,
    code: item.casioCode || `casio-${item.id}`,
    topic: item.topic || item.chapterTitle || "Bấm máy Casio",
    badge: item.badge || item.gradeLabel,
    title: item.title,
    promptTex: item.promptTex,
    expectedTex: item.expectedTex,
    tipTex: item.tipTex,
    steps580Tex: item.steps580Tex,
    steps880Tex: item.steps880Tex,
    keys580: item.keys580,
    keys880: item.keys880,
    video580Url: item.video580Url,
    video880Url: item.video880Url,
    showOnStorefront: item.accessBadge.includes("Xem thử"),
    sortOrder: 0,
    updatedAt: item.createdAt,
  };
}

function renderTitleText(text: string): ReactNode {
  if (typeof text === "string" && (text.includes("$") || text.includes("\\"))) {
    return <MathText>{text}</MathText>;
  }
  return text;
}

export interface VideoCatalogBrowserProps {
  mode: "staff" | "student";
  syncUrl?: boolean;
  accessCode?: string;
  sessionToken?: string;
  watchedIds?: Set<number>;
  completedIds?: Set<number>;
  selectedVideoId?: number | null;
  onSelectVideo?: (videoId: number) => void;
  onAddNew?: () => void;
  onEditItem?: (item: VideoCatalogItem) => void;
  onDeleteItem?: (videoId: number) => void;
  deletePendingId?: number | null;
  onRequestDeleteId?: (videoId: number | null) => void;
  deleteError?: unknown;
  onOpenQuestion?: (bankQuestionId: number) => void;
  onGoLibrary?: () => void;
  headerExtra?: ReactNode;
  renderEmbedPlayer: (opts: {
    src: string;
    title: string;
    posterBadges?: string[];
    durationSec?: number | null;
  }) => ReactNode;
  renderSourceNote?: (src: string) => ReactNode;
}

export function VideoCatalogBrowser({
  mode,
  syncUrl = true,
  accessCode,
  sessionToken,
  watchedIds,
  completedIds,
  selectedVideoId,
  onSelectVideo,
  onAddNew,
  onEditItem,
  onDeleteItem,
  deletePendingId,
  onRequestDeleteId,
  deleteError,
  onOpenQuestion,
  onGoLibrary,
  headerExtra,
  renderEmbedPlayer,
  renderSourceNote,
}: VideoCatalogBrowserProps) {
  const init = useMemo(() => readInitialQueryParams(syncUrl), [syncUrl]);
  const [kind, setKind] = useState<KindFilter>(init.kind);
  const [grade, setGrade] = useState<GradeFilter>(init.grade);
  const [chapterId, setChapterId] = useState<string>(init.chapterId);
  const [examTrack, setExamTrack] = useState<string>(init.examTrack);
  const [visibilityScope, setVisibilityScope] = useState<VisibilityFilter>(init.visibilityScope);
  const [durationBucket, setDurationBucket] = useState<DurationFilter>(init.durationBucket);
  const [casioModel, setCasioModel] = useState<CasioModelFilter>(init.casioModel);
  const [watchStatus, setWatchStatus] = useState<WatchStatusFilter>(init.watchStatus);
  const [sortBy, setSortBy] = useState<SortBy>(init.sortBy);
  const [searchInput, setSearchInput] = useState<string>(init.q);
  const [debouncedQ, setDebouncedQ] = useState<string>(init.q.trim());
  const [page, setPage] = useState<number>(init.page);
  const [expandedDetailKeys, setExpandedDetailKeys] = useState<Set<string>>(new Set());
  const topAnchorRef = useRef<HTMLElement | null>(null);

  const loggedInStudent = mode === "student" && Boolean(accessCode || sessionToken);

  // Debounce tìm kiếm 300ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedQ((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Đồng bộ URL query không reload trang
  useEffect(() => {
    if (!syncUrl || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const setOrDel = (key: string, val: string, def: string) => {
      if (!val || val === def) sp.delete(key);
      else sp.set(key, val);
    };
    setOrDel("kind", kind, "all");
    setOrDel("grade", grade, "all");
    setOrDel("chapter", chapterId, "");
    setOrDel("track", examTrack, "all");
    setOrDel("vis", visibilityScope, "all");
    setOrDel("dur", durationBucket, "all");
    setOrDel("casio", casioModel, "all");
    setOrDel("watch", watchStatus, "all");
    setOrDel("sort", sortBy, "newest");
    setOrDel("q", debouncedQ, "");
    setOrDel("page", String(page), "1");
    const qs = sp.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [syncUrl, kind, grade, chapterId, examTrack, visibilityScope, durationBucket, casioModel, watchStatus, sortBy, debouncedQ, page]);

  const queryParams = useMemo(
    () => ({
      page,
      limit: 24,
      kind,
      grade,
      chapterId: chapterId || undefined,
      examTrack: examTrack !== "all" ? examTrack : undefined,
      visibilityScope: mode === "staff" ? visibilityScope : "public" as const,
      durationBucket,
      casioModel: kind === "casio" || casioModel !== "all" ? casioModel : undefined,
      watchStatus: loggedInStudent ? watchStatus : undefined,
      q: debouncedQ || undefined,
      sortBy,
      accessCode: mode === "student" ? accessCode : undefined,
      sessionToken: mode === "student" ? sessionToken : undefined,
    }),
    [page, kind, grade, chapterId, examTrack, visibilityScope, durationBucket, casioModel, watchStatus, debouncedQ, sortBy, mode, loggedInStudent, accessCode, sessionToken],
  );

  const catalogQuery = useQuery({
    queryKey: ["video-catalog", mode, queryParams],
    queryFn: () =>
      runActionWithTimeout(
        () => api.queryVideoCatalog(queryParams),
        15_000,
        "Tải kho video quá 15 giây. Vui lòng bấm Thử lại.",
      ),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const facetsParams = useMemo(
    () => ({
      kind,
      grade,
      chapterId: chapterId || undefined,
      examTrack: examTrack !== "all" ? examTrack : undefined,
      visibilityScope: mode === "staff" ? visibilityScope : "public" as const,
      durationBucket,
      casioModel: kind === "casio" || casioModel !== "all" ? casioModel : undefined,
      watchStatus: loggedInStudent ? watchStatus : undefined,
      q: debouncedQ || undefined,
      accessCode: mode === "student" ? accessCode : undefined,
      sessionToken: mode === "student" ? sessionToken : undefined,
    }),
    [kind, grade, chapterId, examTrack, visibilityScope, durationBucket, casioModel, watchStatus, debouncedQ, mode, loggedInStudent, accessCode, sessionToken],
  );

  const facetsQuery = useQuery({
    queryKey: ["video-catalog-facets", mode, facetsParams],
    queryFn: () =>
      runActionWithTimeout(
        () => api.getVideoCatalogFacets(facetsParams),
        15_000,
        "Tải bộ lọc kho video quá 15 giây. Vui lòng bấm Thử lại.",
      ),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const data = catalogQuery.data;
  const facets = facetsQuery.data;
  const isInitialLoading = catalogQuery.isPending && !data;

  const totalCards = facets?.totalCards ?? data?.totalCardsInScope ?? 0;
  const totalClips = facets?.totalClips ?? data?.totalClipsInScope ?? 0;
  const publicCards = facets?.publicCards ?? data?.publicCardCount ?? 0;
  const privateCards = facets?.privateCards ?? data?.privateCardCount ?? 0;
  const casioCards = facets?.casioCardCount ?? data?.casioCardCount ?? 0;
  const casioClips = facets?.casioClipCount ?? data?.casioClipCount ?? 0;
  const casioPreviewCards = facets?.casioGuestPreviewCardCount ?? data?.casioGuestPreviewCardCount ?? 0;
  const isStaffFull = facets?.isStaffFullCatalog ?? data?.isStaffFullCatalog ?? false;

  const activeFilters = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (kind !== "all") {
      chips.push({ key: "kind", label: KIND_LABELS[kind] ?? kind, clear: () => { setKind("all"); setCasioModel("all"); setPage(1); } });
    }
    if (grade !== "all") {
      chips.push({
        key: "grade",
        label: grade === "unassigned" ? "Chưa gắn lớp" : `Lớp ${grade}`,
        clear: () => { setGrade("all"); setChapterId(""); setPage(1); },
      });
    }
    if (chapterId) {
      chips.push({ key: "chapter", label: `Chương: ${chapterId}`, clear: () => { setChapterId(""); setPage(1); } });
    }
    if (examTrack !== "all") {
      chips.push({ key: "track", label: `Lộ trình: ${examTrack}`, clear: () => { setExamTrack("all"); setPage(1); } });
    }
    if (mode === "staff" && visibilityScope !== "all") {
      chips.push({
        key: "vis",
        label: visibilityScope === "private" ? "🔒 Nội bộ GV" : "🌐 Công khai",
        clear: () => { setVisibilityScope("all"); setPage(1); },
      });
    }
    if (durationBucket !== "all") {
      chips.push({ key: "dur", label: DUR_LABELS[durationBucket], clear: () => { setDurationBucket("all"); setPage(1); } });
    }
    if (casioModel !== "all") {
      chips.push({
        key: "casio",
        label: casioModel === "both" ? "Song song 580 & 880" : casioModel === "580" ? "fx-580VN X" : "fx-880BTG",
        clear: () => { setCasioModel("all"); setPage(1); },
      });
    }
    if (loggedInStudent && watchStatus !== "all") {
      const lbl = watchStatus === "saved" ? "Đã lưu" : watchStatus === "watched" ? "Đã xem" : "Chưa xem";
      chips.push({ key: "watch", label: lbl, clear: () => { setWatchStatus("all"); setPage(1); } });
    }
    if (debouncedQ) {
      chips.push({
        key: "q",
        label: `Tìm: “${debouncedQ}”`,
        clear: () => { setSearchInput(""); setDebouncedQ(""); setPage(1); },
      });
    }
    return chips;
  }, [kind, grade, chapterId, examTrack, visibilityScope, durationBucket, casioModel, watchStatus, debouncedQ, mode, loggedInStudent]);

  const clearAllFilters = () => {
    setKind("all");
    setGrade("all");
    setChapterId("");
    setExamTrack("all");
    setVisibilityScope("all");
    setDurationBucket("all");
    setCasioModel("all");
    setWatchStatus("all");
    setSearchInput("");
    setDebouncedQ("");
    setPage(1);
  };

  const changePage = (nextPage: number) => {
    setPage(nextPage);
    topAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const toggleDetail = (cardKey: string) => {
    setExpandedDetailKeys((prev) => {
      const next = new Set(prev);
      if (next.has(cardKey)) next.delete(cardKey);
      else next.add(cardKey);
      return next;
    });
  };

  const items = data?.items ?? [];
  const totalFiltered = data?.totalFiltered ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const rangeStart = totalFiltered === 0 ? 0 : (page - 1) * (data?.limit ?? 24) + 1;
  const rangeEnd = Math.min(totalFiltered, rangeStart + items.length - 1);

  return (
    <section
      ref={topAnchorRef}
      className={mode === "staff" ? "video-manager video-catalog-v53" : "solution-videos video-catalog-v53"}
      data-video-catalog-v53="true"
    >
      <header className="bank-section-head">
        <div>
          <span>
            {isInitialLoading ? (
              "Đang tải kho video…"
            ) : (
              <>
                {totalCards.toLocaleString("vi-VN")} thẻ ({totalClips.toLocaleString("vi-VN")} tệp video)
                {casioCards > 0 ? ` · ${casioCards} thẻ đôi Casio (${casioClips} tệp 580/880)` : ""}
              </>
            )}
          </span>
          {mode === "student" ? <h2>Video bấm máy Casio, bài giải &amp; bài học</h2> : null}
          {!isInitialLoading && isStaffFull && privateCards > 0 ? (
            <p className="form-note" style={{ margin: "4px 0 0" }} data-staff-video-scope-note="true">
              Đang xem toàn kho GV: <b>{totalCards.toLocaleString("vi-VN")} thẻ</b> (Công khai:{" "}
              <b>{publicCards.toLocaleString("vi-VN")}</b> · Nội bộ: <b>{privateCards.toLocaleString("vi-VN")}</b>)
            </p>
          ) : null}
          {!isInitialLoading && kind === "casio" && casioCards > 0 ? (
            <p className="form-note" style={{ margin: "4px 0 0" }}>
              Kho đầy đủ: <b>{casioCards} thẻ đôi ({casioClips} tệp 580/880)</b>
              {casioPreviewCards > 0 ? (
                <> · Xem thử miễn phí cho khách: <b>{casioPreviewCards} bài đôi ({casioPreviewCards * 2} tệp)</b></>
              ) : null}
            </p>
          ) : null}
        </div>
        {mode === "staff" && onAddNew ? (
          <button type="button" className="primary" onClick={onAddNew}>+ Thêm video</button>
        ) : null}
      </header>

      {headerExtra}

      {/* Hàng 1: Tab danh mục với số đếm chính xác từ server */}
      <div className="video-category-tabs" role="tablist" aria-label="Lọc danh mục Kho video">
        {(facets?.kinds ?? [
          { value: "all", label: "Tất cả", count: totalCards },
          { value: "casio", label: "🧮 Bấm máy Casio", count: casioCards },
          { value: "solution", label: "📝 Video bài giải câu hỏi", count: 0 },
          { value: "lesson", label: "📘 Bài học chuyên đề", count: 0 },
          { value: "exam_prep", label: "🎯 Luyện đề TN THPT", count: 0 },
          { value: "vact", label: "⚡ ĐGNL V-ACT", count: 0 },
          { value: "hsca", label: "🏛️ ĐGNL H-SCA", count: 0 },
          { value: "sat", label: "🌐 Digital SAT", count: 0 },
        ]).map((opt) => {
          const val = opt.value as KindFilter;
          const isActive = kind === val;
          return (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? "active" : ""}
              onClick={() => {
                setKind(val);
                if (val !== "casio") setCasioModel("all");
                setPage(1);
              }}
            >
              {opt.label}
              {!isInitialLoading ? (
                val === "all"
                  ? ` · ${opt.count.toLocaleString("vi-VN")} thẻ`
                  : val === "casio"
                    ? ` · ${opt.count} thẻ đôi`
                    : ` (${opt.count.toLocaleString("vi-VN")})`
              ) : ""}
            </button>
          );
        })}
      </div>

      {/* Hàng 2: Thanh tìm kiếm + Bộ lọc đa chiều AND + Sắp xếp */}
      <div className="video-catalog-filters" role="search" aria-label="Tìm kiếm và lọc kho video">
        <label className="vc-filter-search">
          <span>Tìm kiếm / Mã câu</span>
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tiêu đề, chương, bài học hoặc mã Q14956…"
            aria-label="Tìm video theo tiêu đề, bài học hoặc mã câu hỏi"
          />
        </label>

        <label className="vc-filter-select">
          <span>Khối lớp</span>
          <select
            aria-label="Lọc theo khối lớp"
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value as GradeFilter);
              setChapterId("");
              setPage(1);
            }}
          >
            {(facets?.grades ?? [
              { value: "all", label: "Tất cả khối", count: totalCards },
              { value: "12", label: "Lớp 12", count: 0 },
              { value: "11", label: "Lớp 11", count: 0 },
              { value: "10", label: "Lớp 10", count: 0 },
              { value: "unassigned", label: "Chưa gắn lớp", count: 0 },
            ]).map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}{!isInitialLoading ? ` (${g.count.toLocaleString("vi-VN")})` : ""}
              </option>
            ))}
          </select>
        </label>

        {(facets?.chapters?.length ?? 0) > 0 ? (
          <label className="vc-filter-select">
            <span>Chương / Chuyên đề</span>
            <select
              aria-label="Lọc theo chương hoặc chuyên đề"
              value={chapterId}
              onChange={(e) => {
                setChapterId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả chương ({facets!.chapters.length})</option>
              {facets!.chapters.map((ch) => (
                <option key={ch.value} value={ch.value}>
                  {ch.label} ({ch.count.toLocaleString("vi-VN")})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="vc-filter-select">
          <span>Lộ trình</span>
          <select
            aria-label="Lọc theo lộ trình ôn thi"
            value={examTrack}
            onChange={(e) => {
              setExamTrack(e.target.value);
              setPage(1);
            }}
          >
            {(facets?.examTracks ?? [{ value: "all", label: "Tất cả lộ trình", count: totalCards }]).map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}{!isInitialLoading ? ` (${t.count.toLocaleString("vi-VN")})` : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="vc-filter-select">
          <span>Thời lượng</span>
          <select
            aria-label="Lọc theo thời lượng video"
            value={durationBucket}
            onChange={(e) => {
              setDurationBucket(e.target.value as DurationFilter);
              setPage(1);
            }}
          >
            {(facets?.durationBuckets ?? [
              { value: "all", label: "Mọi thời lượng", count: totalCards },
              { value: "short", label: "Ngắn (< 3 phút)", count: 0 },
              { value: "medium", label: "Vừa (3–7 phút)", count: 0 },
              { value: "long", label: "Khá dài (7–15 phút)", count: 0 },
              { value: "xlong", label: "Dài (> 15 phút)", count: 0 },
              { value: "unknown", label: "Chưa đo thời lượng", count: 0 },
            ]).map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}{!isInitialLoading ? ` (${d.count.toLocaleString("vi-VN")})` : ""}
              </option>
            ))}
          </select>
        </label>

        {kind === "casio" || casioModel !== "all" ? (
          <label className="vc-filter-select">
            <span>Đời máy Casio</span>
            <select
              aria-label="Lọc theo đời máy Casio"
              value={casioModel}
              onChange={(e) => {
                setCasioModel(e.target.value as CasioModelFilter);
                setPage(1);
              }}
            >
              {(facets?.casioModels ?? [
                { value: "all", label: "Tất cả đời máy", count: casioCards },
                { value: "both", label: "Song song 580 & 880", count: 0 },
                { value: "580", label: "fx-580VN X", count: 0 },
                { value: "880", label: "fx-880BTG", count: 0 },
              ]).map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}{!isInitialLoading ? ` (${m.count})` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {mode === "staff" && isStaffFull ? (
          <label className="vc-filter-select">
            <span>Phạm vi</span>
            <select
              aria-label="Lọc theo phạm vi công khai hay nội bộ"
              value={visibilityScope}
              onChange={(e) => {
                setVisibilityScope(e.target.value as VisibilityFilter);
                setPage(1);
              }}
            >
              {(facets?.visibilityScopes ?? [
                { value: "all", label: "Tất cả phạm vi", count: totalCards },
                { value: "public", label: "🌐 Công khai", count: publicCards },
                { value: "private", label: "🔒 Nội bộ GV", count: privateCards },
              ]).map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}{!isInitialLoading ? ` (${v.count.toLocaleString("vi-VN")})` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {loggedInStudent ? (
          <label className="vc-filter-select">
            <span>Tiến độ xem</span>
            <select
              aria-label="Lọc theo trạng thái xem"
              value={watchStatus}
              onChange={(e) => {
                setWatchStatus(e.target.value as WatchStatusFilter);
                setPage(1);
              }}
            >
              {(facets?.watchStatuses ?? [
                { value: "all", label: "Tất cả", count: totalCards },
                { value: "unwatched", label: "Chưa xem", count: 0 },
                { value: "watched", label: "Đã xem", count: 0 },
                { value: "saved", label: "Đã lưu", count: 0 },
              ]).map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}{!isInitialLoading ? ` (${w.count.toLocaleString("vi-VN")})` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="vc-filter-select">
          <span>Sắp xếp</span>
          <select
            aria-label="Sắp xếp danh sách video"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as SortBy);
              setPage(1);
            }}
          >
            {(Object.keys(SORT_LABELS) as SortBy[]).map((s) => (
              <option key={s} value={s}>{SORT_LABELS[s]}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Hàng 3: Chip lọc đang bật + Tóm tắt kết quả */}
      <div className="video-catalog-active-bar">
        <span className="vc-result-summary">
          {isInitialLoading
            ? "Đang tải trang 1…"
            : catalogQuery.isFetching
              ? `Đang cập nhật… (${totalFiltered.toLocaleString("vi-VN")} kết quả)`
              : totalFiltered > 0
                ? `Hiển thị ${rangeStart.toLocaleString("vi-VN")}–${rangeEnd.toLocaleString("vi-VN")} / ${totalFiltered.toLocaleString("vi-VN")} thẻ video`
                : "0 thẻ video khớp bộ lọc"}
        </span>
        {activeFilters.length > 0 ? (
          <div className="vc-active-chips">
            {activeFilters.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className="vc-chip-removable"
                onClick={chip.clear}
                title={`Bỏ lọc: ${chip.label}`}
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" className="text-button" onClick={clearAllFilters}>
              Xóa lọc
            </button>
          </div>
        ) : null}
      </div>

      {/* Nội dung lưới thẻ video */}
      {isInitialLoading ? (
        <div className="video-loading-skeleton" data-video-loading-skeleton="true" role="status" aria-live="polite">
          <div className="bank-loading-label">Đang tải kho video…</div>
          <div className="video-skeleton-grid">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="video-skeleton-card">
                <div className="bank-skeleton-bar w-thumb" />
                <div className="bank-skeleton-bar w-prompt" />
                <div className="bank-skeleton-bar w-meta" />
              </div>
            ))}
          </div>
        </div>
      ) : catalogQuery.error ? (
        <div className="inline-empty" role="alert" style={{ borderColor: "rgba(220,38,38,0.35)" }}>
          <b>Không tải được kho video</b>
          <span>{String(catalogQuery.error)}</span>
          <button type="button" className="secondary" onClick={() => void catalogQuery.refetch()}>Thử lại</button>
        </div>
      ) : items.length === 0 ? (
        <div className="inline-empty">
          <b>{totalCards === 0 ? "Kho video chưa có nội dung." : "Không tìm thấy video khớp bộ lọc hiện tại."}</b>
          <span>
            {totalCards === 0
              ? "Trong lúc chờ giáo viên bổ sung video, bạn có thể luyện đề trong Thư viện đề thi."
              : "Hãy thử nới bớt điều kiện lọc hoặc xóa từ khóa tìm kiếm."}
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {activeFilters.length > 0 ? (
              <button type="button" className="primary" onClick={clearAllFilters}>Xóa toàn bộ bộ lọc</button>
            ) : null}
            {totalCards === 0 && onGoLibrary ? (
              <button type="button" className="primary" onClick={onGoLibrary}>Mở Thư viện đề →</button>
            ) : null}
          </div>
        </div>
      ) : (
        <div
          className="video-catalog-grid"
          role="list"
          aria-label="Danh sách thẻ video"
          aria-setsize={totalFiltered}
          data-mounted-card-count={items.length}
        >
          {items.map((item, idx) => {
            const posInSet = Math.max(1, rangeStart) + idx;
            if (item.cardKind === "casio_twin") {
              return (
                <div
                  key={item.cardKey}
                  role="listitem"
                  aria-posinset={posInSet}
                  aria-setsize={totalFiltered}
                  data-video-card-key={item.cardKey}
                >
                  <CasioTwinVideoCard item={toCasioTwinCardItem(item)} />
                </div>
              );
            }

            const durLabel = formatVideoDurationMmSs(item.durationSec);
            const isWatched = item.watched || Boolean(watchedIds?.has(item.id));
            const isCompleted = item.completed || Boolean(completedIds?.has(item.id));
            const isSelected = selectedVideoId === item.id;
            const detailOpen = expandedDetailKeys.has(item.cardKey);

            return (
              <article
                key={item.cardKey}
                role="listitem"
                aria-posinset={posInSet}
                aria-setsize={totalFiltered}
                data-video-card-key={item.cardKey}
                className={`vc-card${isSelected ? " active" : ""}`}
              >
                <div className="video-card-head">
                  <b>{renderTitleText(item.title)}</b>
                  {mode === "staff" && item.cardKind === "solution_video" && item.canEdit ? (
                    <div className="question-actions">
                      {onEditItem ? (
                        <button type="button" className="secondary" onClick={() => onEditItem(item)}>Sửa</button>
                      ) : null}
                      {onDeleteItem && onRequestDeleteId ? (
                        deletePendingId === item.id ? (
                          <>
                            <button type="button" className="danger" onClick={() => onDeleteItem(item.id)}>Xóa thật</button>
                            <button type="button" className="text-button" onClick={() => onRequestDeleteId(null)}>Hủy</button>
                          </>
                        ) : (
                          <button type="button" className="text-button muted" onClick={() => onRequestDeleteId(item.id)}>Xóa</button>
                        )
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Dòng phụ chương / bài học */}
                {item.chapterTitle || item.lessonTitle ? (
                  <p className="vc-card-subtitle">
                    {item.chapterTitle ? <span>{item.chapterTitle}</span> : null}
                    {item.chapterTitle && item.lessonTitle && item.chapterTitle !== item.lessonTitle ? " · " : null}
                    {item.lessonTitle && item.lessonTitle !== item.chapterTitle ? <span>{item.lessonTitle}</span> : null}
                  </p>
                ) : null}

                {/* Hàng nhãn giàu thông tin */}
                <div className="question-badges">
                  <span>{KIND_LABELS[item.kind] ?? item.examTrack}</span>
                  <span>{item.gradeLabel}</span>
                  {item.questionCode ? <span className="vc-badge-code">{item.questionCode}</span> : null}
                  {durLabel ? <span className="vc-badge-dur">⏱ {durLabel}</span> : null}
                  {mode === "staff" ? <span>{item.accessBadge}</span> : null}
                  {isCompleted ? <span className="vc-badge-done">✓ Đã xem xong</span> : isWatched ? <span>Đã mở xem</span> : null}
                  {item.saved ? <span>★ Đã lưu</span> : null}
                </div>

                {/* Trình phát với poster đồ họa (0 ô đen 0:00) */}
                {item.streamUrl ? (
                  <>
                    <div className="video-shell">
                      {renderEmbedPlayer({
                        src: item.streamUrl,
                        title: `Video ${item.title}`,
                        posterBadges: [
                          KIND_LABELS[item.kind] ?? item.examTrack,
                          item.gradeLabel,
                          item.questionCode ?? "",
                        ].filter(Boolean),
                        durationSec: item.durationSec,
                      })}
                    </div>
                    {renderSourceNote ? renderSourceNote(item.streamUrl) : null}
                  </>
                ) : (
                  <p className="form-note">Video chưa có nguồn phát.</p>
                )}

                {/* Hành động phụ: Xem khung lớn / Xem câu hỏi gốc / Vào bài học */}
                <div className="vc-card-actions">
                  {mode === "student" && item.cardKind === "solution_video" && onSelectVideo ? (
                    <button
                      type="button"
                      className="secondary vc-mini-btn"
                      onClick={() => onSelectVideo(item.id)}
                    >
                      ▶ Xem khung lớn &amp; Ghi nhận
                    </button>
                  ) : null}
                  {item.bankQuestionId ? (
                    onOpenQuestion ? (
                      <button
                        type="button"
                        className="secondary vc-mini-btn"
                        onClick={() => onOpenQuestion(item.bankQuestionId!)}
                      >
                        🔎 Xem câu hỏi gốc ({item.questionCode})
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="secondary vc-mini-btn"
                        onClick={() => toggleDetail(item.cardKey)}
                      >
                        {detailOpen ? "Ẩn đề bài gốc" : `🔎 Xem câu hỏi gốc (${item.questionCode})`}
                      </button>
                    )
                  ) : null}
                  {item.cardKind === "course_lesson" && item.courseId ? (
                    <a className="secondary vc-mini-btn" href={`/khoa-hoc/${item.courseId}`}>
                      📖 Vào bài học
                    </a>
                  ) : item.chapterTitle ? (
                    <button
                      type="button"
                      className="text-button vc-mini-btn"
                      onClick={() => {
                        setChapterId(item.chapterTitle);
                        setPage(1);
                      }}
                    >
                      📂 Cùng chương
                    </button>
                  ) : null}
                  {item.cardKind === "solution_video" ? (
                    <span className="vc-like-pill" aria-label={`${item.likeCount} lượt thả tim`}>
                      ♥ {item.likeCount}
                    </span>
                  ) : null}
                </div>

                {item.summary && !detailOpen ? (
                  <p className="form-note vc-card-summary">{renderTitleText(item.summary)}</p>
                ) : null}

                {detailOpen ? (
                  <div className="vc-card-detail">
                    {item.summary ? <p>{renderTitleText(item.summary)}</p> : null}
                    {item.questionTex ? (
                      <div className="vc-question-box">
                        <b>Đề bài gốc {item.questionCode ? `(${item.questionCode})` : ""}:</b>
                        <div><MathText>{item.questionTex}</MathText></div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {/* Phân trang Server */}
      {totalPages > 1 ? (
        <nav className="video-catalog-pagination" aria-label="Phân trang kho video">
          <button
            type="button"
            className="secondary"
            disabled={page <= 1 || catalogQuery.isFetching}
            onClick={() => changePage(Math.max(1, page - 1))}
          >
            ← Trang trước
          </button>
          <span className="vc-page-indicator">
            Trang <b>{page}</b> / <b>{totalPages}</b> · {totalFiltered.toLocaleString("vi-VN")} thẻ
          </span>
          <button
            type="button"
            className="secondary"
            disabled={page >= totalPages || catalogQuery.isFetching}
            onClick={() => changePage(Math.min(totalPages, page + 1))}
          >
            Trang sau →
          </button>
        </nav>
      ) : null}

      {deleteError ? <p className="error">{String(deleteError)}</p> : null}
    </section>
  );
}
