import { PinchZoomVideoBox } from "./PinchZoomVideoBox";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { openCasioDrawer, sendCasioHighlight, type CasioModel } from "./CasioDrawer";
import { CasioStepsChips } from "./CasioSkillReferenceCard";
import { MathText } from "./MathText";
import { ShareFrameButton } from "./ShareFrameButton";
import { getPreferredCasioModel, setPreferredCasioModel } from "./StudentCasioHub";
import { StudentFeedbackButton } from "./StudentFeedbackModal";
import { openStudentPlusModal } from "./StudentPlusModal";
import { formatActionError, toast } from "./Toast";
import { isDocumentFullscreen } from "./useVirtualWindow";

type FeedResponse = ApiResponse<typeof api, "getStudentVideoFeed">;
type FeedItem = FeedResponse["items"][number];

function youtubeEmbedUrl(url: string, autoplay: boolean, muted: boolean): string | null {
  try {
    const u = new URL(url);
    let id = "";
    if (u.hostname.includes("youtu.be")) {
      id = u.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    } else if (u.hostname.includes("youtube.com")) {
      id = u.searchParams.get("v") ?? "";
      if (!id && u.pathname.startsWith("/embed/")) {
        id = u.pathname.replace("/embed/", "").split("/")[0] ?? "";
      }
      if (!id && u.pathname.startsWith("/shorts/")) {
        id = u.pathname.replace("/shorts/", "").split("/")[0] ?? "";
      }
    }
    if (!id) return null;
    const params = new URLSearchParams({
      rel: "0",
      playsinline: "1",
      autoplay: autoplay ? "1" : "0",
      mute: muted ? "1" : "0",
    });
    return `https://www.youtube.com/embed/${id}?${params.toString()}`;
  } catch {
    return null;
  }
}

function VideoCommentsDrawer({
  item,
  accessCode,
  sessionToken,
  onClose,
  onCountDelta,
}: {
  item: FeedItem;
  accessCode?: string;
  sessionToken?: string;
  onClose: () => void;
  onCountDelta: (delta: number) => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const commentTargetKind: "casio_skill" | "solution_video" =
    item.targetKind === "casio_skill" ? "casio_skill" : "solution_video";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const commentsQuery = useQuery({
    queryKey: ["video-comments", commentTargetKind, item.targetId],
    queryFn: () =>
      api.listVideoComments({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        targetKind: commentTargetKind,
        targetId: item.targetId,
        limit: 80,
      }),
  });

  const postMut = useMutation({
    mutationFn: () =>
      api.postVideoComment({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        targetKind: commentTargetKind,
        targetId: item.targetId,
        content: text.trim(),
      }),
    onSuccess: async () => {
      setText("");
      onCountDelta(1);
      await queryClient.invalidateQueries({
        queryKey: ["video-comments", commentTargetKind, item.targetId],
      });
    },
    onError: (err) => toast.fromError(err, "Chưa gửi được bình luận"),
  });

  const deleteMut = useMutation({
    mutationFn: (commentId: number) =>
      api.deleteVideoComment({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        commentId,
      }),
    onSuccess: async () => {
      onCountDelta(-1);
      await queryClient.invalidateQueries({
        queryKey: ["video-comments", commentTargetKind, item.targetId],
      });
    },
    onError: (err) => toast.fromError(err, "Chưa xóa được bình luận"),
  });

  const comments = commentsQuery.data?.comments ?? [];

  return (
    <div
      className="video-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Bình luận cho ${item.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="video-sheet-drawer">
        <header className="video-sheet-head">
          <div>
            <h3>💬 Bình luận &amp; Hỏi đáp ({comments.length})</h3>
            <small>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <StudentFeedbackButton
              targetKind={commentTargetKind}
              targetId={item.targetId}
              contextLabel={item.title}
              accessCode={accessCode}
              sessionToken={sessionToken}
              label="🚩 Báo lỗi"
            />
            <button type="button" className="text-button" onClick={onClose}>
              ✕ Đóng
            </button>
          </div>
        </header>

        <div className="video-comments-list">
          {commentsQuery.isPending ? (
            <p className="loading">Đang tải bình luận…</p>
          ) : comments.length === 0 ? (
            <p className="video-comments-empty">
              Chưa có bình luận nào — em có thể đặt câu hỏi chỗ chưa hiểu hoặc góp ý ngay bên dưới nhé!
            </p>
          ) : (
            comments.map((c) => (
              <article
                key={c.id}
                className={`video-comment-item${c.authorRole !== "student" ? " is-staff" : ""}`}
              >
                <div className="video-comment-head">
                  <div>
                    <b>{c.authorName}</b>
                    {c.authorRole === "admin" ? (
                      <span className="video-role-pill">Admin</span>
                    ) : c.authorRole === "teacher" ? (
                      <span className="video-role-pill">Giáo viên</span>
                    ) : null}
                  </div>
                  <div className="video-comment-meta">
                    <small>{new Date(c.createdAt).toLocaleString("vi-VN")}</small>
                    {c.canDelete ? (
                      <button
                        type="button"
                        className="text-button muted"
                        disabled={deleteMut.isPending}
                        onClick={() => deleteMut.mutate(c.id)}
                      >
                        Xóa
                      </button>
                    ) : null}
                  </div>
                </div>
                <p className="video-comment-body">{c.content}</p>
              </article>
            ))
          )}
        </div>

        <form
          className="video-comment-composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim() && !postMut.isPending) postMut.mutate();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1200}
            placeholder="Hỏi chỗ chưa hiểu hoặc góp ý về video này…"
            aria-label="Nhập bình luận cho video"
          />
          <button
            type="submit"
            className="primary"
            disabled={postMut.isPending || text.trim().length === 0}
          >
            {postMut.isPending ? "…" : "Gửi"}
          </button>
        </form>
      </section>
    </div>
  );
}

function VideoSlideCard({
  item,
  isActive,
  shouldMountMedia,
  preloadMode,
  preferredModel,
  muted,
  onToggleMute,
  onSwitchModel,
  remainingFreeUnlocksToday,
  unlockingCode,
  onUnlockToday,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onOpenDetail,
  onMarkWatched,
  onFullscreenSlideChange,
}: {
  item: FeedItem;
  isActive: boolean;
  shouldMountMedia: boolean;
  preloadMode: "auto" | "metadata" | "none";
  preferredModel: CasioModel;
  muted: boolean;
  onToggleMute: () => void;
  onSwitchModel: (next: CasioModel) => void;
  remainingFreeUnlocksToday: number;
  unlockingCode: string | null;
  onUnlockToday: (code: string) => void;
  onToggleLike: (item: FeedItem) => void;
  onToggleSave: (item: FeedItem) => void;
  onOpenComments: (item: FeedItem) => void;
  onOpenDetail: (item: FeedItem) => void;
  onMarkWatched: (item: FeedItem) => void;
  onFullscreenSlideChange: (slideKey: string, entering: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [pausedByUser, setPausedByUser] = useState(false);
  const markedWatchedRef = useRef(item.watched);

  const activeUrl =
    item.category === "calculator"
      ? preferredModel === "580"
        ? item.video580Url || item.video880Url
        : item.video880Url || item.video580Url
      : item.videoUrl;

  const activeKeys =
    item.category === "calculator"
      ? preferredModel === "580"
        ? item.keys580.length > 0
          ? item.keys580
          : item.keys880
        : item.keys880.length > 0
          ? item.keys880
          : item.keys580
      : [];

  const ytUrl = activeUrl ? youtubeEmbedUrl(activeUrl, isActive, muted) : null;

  // Chỉ phát duy nhất 1 video đang hiển thị; dừng sạch mọi video không active để không rò âm thanh
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!isActive) {
      if (!el.paused) el.pause();
      setPausedByUser(false);
      return;
    }
    if (pausedByUser) return;
    el.muted = muted;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // Trình duyệt chặn autoplay có tiếng -> tự chuyển muted và phát mượt
        el.muted = true;
        void el.play().catch(() => {});
      });
    }
  }, [isActive, pausedByUser, muted, activeUrl]);

  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [videoError, setVideoError] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const mediaSlotRef = useRef<HTMLDivElement | null>(null);
  const SPEED_STEPS = [0.75, 1, 1.25, 1.5, 2] as const;

  const effectiveVideoUrl = useMemo(() => {
    if (!activeUrl) return null;
    if (retryNonce === 0) return activeUrl;
    const sep = activeUrl.includes("?") ? "&" : "?";
    return `${activeUrl}${sep}_r=${retryNonce}`;
  }, [activeUrl, retryNonce]);

  useEffect(() => {
    setVideoError(false);
    setRetryNonce(0);
  }, [activeUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (el) el.playbackRate = playbackRate;
  }, [playbackRate, effectiveVideoUrl]);

  // Hỗ trợ iOS Safari webkitbeginfullscreen/webkitendfullscreen để ghim slide khi xoay ngang
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const onBegin = () => onFullscreenSlideChange(item.key, true);
    const onEnd = () => onFullscreenSlideChange(item.key, false);
    el.addEventListener("webkitbeginfullscreen", onBegin);
    el.addEventListener("webkitendfullscreen", onEnd);
    return () => {
      el.removeEventListener("webkitbeginfullscreen", onBegin);
      el.removeEventListener("webkitendfullscreen", onEnd);
    };
  }, [item.key, onFullscreenSlideChange, effectiveVideoUrl, shouldMountMedia]);

  // Đánh dấu đã xem sau 2.5s ở clip đang active (1 lần duy nhất)
  useEffect(() => {
    if (!isActive || item.locked || markedWatchedRef.current) return;
    const timer = window.setTimeout(() => {
      markedWatchedRef.current = true;
      onMarkWatched(item);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [isActive, item, onMarkWatched]);

  const handleTapStage = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      setPausedByUser(false);
      void el.play().catch(() => {});
    } else {
      setPausedByUser(true);
      el.pause();
    }
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_STEPS.indexOf(playbackRate as (typeof SPEED_STEPS)[number]);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length] ?? 1;
    setPlaybackRate(next);
  };

  const handleFullscreen = () => {
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const slot = mediaSlotRef.current;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (isDocumentFullscreen()) {
      if (typeof doc.exitFullscreen === "function") {
        void doc.exitFullscreen().catch(() => undefined);
      } else {
        void doc.webkitExitFullscreen?.();
      }
      return;
    }
    onFullscreenSlideChange(item.key, true);
    if (vid && typeof vid.requestFullscreen === "function") {
      void vid.requestFullscreen().catch(() => {
        if (slot && typeof slot.requestFullscreen === "function") {
          void slot.requestFullscreen().catch(() => {
            if (vid.webkitEnterFullscreen) vid.webkitEnterFullscreen();
            else onFullscreenSlideChange(item.key, false);
          });
        } else if (vid.webkitEnterFullscreen) {
          vid.webkitEnterFullscreen();
        } else {
          onFullscreenSlideChange(item.key, false);
        }
      });
    } else if (vid?.webkitEnterFullscreen) {
      vid.webkitEnterFullscreen();
    } else if (slot && typeof slot.requestFullscreen === "function") {
      void slot.requestFullscreen().catch(() => onFullscreenSlideChange(item.key, false));
    } else {
      onFullscreenSlideChange(item.key, false);
    }
  };

  const handleCopyLessonShare = async () => {
    const fullUrl = `${window.location.origin}${item.sharePath}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, url: fullUrl });
        return;
      }
      await navigator.clipboard.writeText(fullUrl);
      toast.success("Đã sao chép liên kết video", fullUrl);
    } catch {
      toast.info("Liên kết video", fullUrl);
    }
  };

  return (
    <article className="video-feed-slide" data-slide-key={item.key}>
      <div className="video-feed-stage">
        {/* K4-4: Khung phát video tách riêng phía trên — cụm nút điều khiển nằm hẳn ở khay đáy nên KHÔNG ĐÈ lên hộp quy tắc trong video */}
        <div ref={mediaSlotRef} className="video-feed-media-slot">
          {item.locked ? (
            <div className="video-feed-locked-stage">
              <span className="video-feed-reason-pill">⚡ Chuyên đề Thực chiến Plus</span>
              <h3><MathText>{item.title}</MathText></h3>
              <p>{typeof item.subtitle === "string" && (item.subtitle.includes("$") || item.subtitle.includes("\\")) ? <MathText>{item.subtitle}</MathText> : item.subtitle}</p>
              <div className="video-feed-locked-actions">
                {remainingFreeUnlocksToday > 0 && item.slug ? (
                  <button
                    type="button"
                    className="primary"
                    disabled={Boolean(unlockingCode)}
                    onClick={() => onUnlockToday(item.slug)}
                  >
                    {unlockingCode === item.slug
                      ? "Đang mở…"
                      : `🎁 Mở miễn phí hôm nay (còn ${remainingFreeUnlocksToday})`}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={remainingFreeUnlocksToday > 0 ? "secondary" : "primary"}
                  onClick={() =>
                    openStudentPlusModal(
                      "Nâng cấp Học Tốt Plus để xem không giới hạn toàn bộ video hướng dẫn 2 đời máy 580 & 880.",
                    )
                  }
                >
                  ⚡ Mở trọn kho với Học Tốt Plus
                </button>
              </div>
            </div>
          ) : !shouldMountMedia || !effectiveVideoUrl ? (
            <div className="video-feed-placeholder">
              <span aria-hidden="true">🎬</span>
              <b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b>
            </div>
          ) : ytUrl ? (
            <iframe
              key={`${item.key}-${preferredModel}-${isActive ? "on" : "off"}`}
              src={ytUrl}
              title={item.title}
              className="video-feed-iframe"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : videoError ? (
            <div className="video-feed-error-stage" role="alert">
              <b>Không tải được video lúc này</b>
              <span>Đường truyền mạng có thể đang gián đoạn. Bấm thử tải lại nhé!</span>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setVideoError(false);
                  setRetryNonce((n) => n + 1);
                }}
              >
                ↻ Tải lại video
              </button>
            </div>
          ) : (
            <PinchZoomVideoBox className="video-feed-video-wrap" onSingleTap={handleTapStage}>
              <video
                ref={videoRef}
                key={`${item.key}-${effectiveVideoUrl}`}
                src={effectiveVideoUrl}
                className="video-feed-video"
                playsInline
                loop
                muted={muted}
                preload={preloadMode}
                controls={false}
                onLoadedMetadata={() => {
                  setVideoError(false);
                  if (videoRef.current) videoRef.current.playbackRate = playbackRate;
                }}
                onError={() => setVideoError(true)}
              />
              {pausedByUser ? (
                <div className="video-feed-play-indicator" aria-hidden="true">▶</div>
              ) : null}
            </PinchZoomVideoBox>
          )}
        </div>

        {/* Khay điều khiển đáy tách rời khỏi vùng hiển thị video: không bao giờ che hộp công thức / góc video */}
        <div className="video-feed-bottom-dock" data-video-controls-dock="true">
          <div className="video-feed-chips-row">
            <span className="video-feed-reason-pill">{item.reasonTag}</span>
            {item.category === "calculator" && !item.locked ? (
              <>
                <button
                  type="button"
                  className="video-feed-model-chip"
                  onClick={() => onSwitchModel(preferredModel === "580" ? "880" : "580")}
                  title="Đổi nhanh đời máy 580 và 880 tại chỗ"
                >
                  {preferredModel === "580" ? "fx-580VN X ⇄ 880" : "fx-880BTG ⇄ 580"}
                </button>
                <button
                  type="button"
                  className="video-feed-model-chip"
                  onClick={() => {
                    if (activeKeys.length > 0) {
                      sendCasioHighlight(activeKeys, { model: preferredModel, label: item.title });
                    } else {
                      openCasioDrawer({ model: preferredModel });
                    }
                  }}
                >
                  🧮 Bấm thử
                </button>
              </>
            ) : null}
            {!item.locked && activeUrl && !ytUrl ? (
              <>
                <button
                  type="button"
                  className="video-feed-model-chip"
                  onClick={onToggleMute}
                  aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
                >
                  {muted ? "🔇 Bật tiếng" : "🔊 Tiếng"}
                </button>
                <button
                  type="button"
                  className="video-feed-model-chip"
                  onClick={handleCycleSpeed}
                  aria-label="Đổi tốc độ phát video"
                  title="Bấm để đổi tốc độ phát (0.75× · 1× · 1.25× · 1.5× · 2×)"
                >
                  ⏩ {playbackRate}×
                </button>
                <button
                  type="button"
                  className="video-feed-model-chip video-fullscreen-btn"
                  onClick={handleFullscreen}
                  aria-label="Xem toàn màn hình"
                  title="Xem toàn màn hình"
                >
                  ⛶ Toàn màn hình
                </button>
              </>
            ) : null}
          </div>

          <h2 className="video-feed-title">{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</h2>
          {item.subtitle ? <p className="video-feed-subtitle">{typeof item.subtitle === "string" && (item.subtitle.includes("$") || item.subtitle.includes("\\")) ? <MathText>{item.subtitle}</MathText> : item.subtitle}</p> : null}

          <div className="video-feed-actions-bar" aria-label="Tương tác video">
            <button
              type="button"
              className={`video-dock-action-btn${item.liked ? " is-liked" : ""}`}
              aria-pressed={item.liked}
              aria-label="Thả tim video"
              onClick={() => onToggleLike(item)}
            >
              <span aria-hidden="true">{item.liked ? "❤️" : "🤍"}</span>
              <span>{item.likeCount}</span>
            </button>

            <button
              type="button"
              className={`video-dock-action-btn${item.saved ? " is-saved" : ""}`}
              aria-pressed={item.saved}
              aria-label="Lưu video xem lại"
              onClick={() => onToggleSave(item)}
            >
              <span aria-hidden="true">{item.saved ? "🔖" : "📑"}</span>
              <span>{item.saved ? "Đã lưu" : "Lưu"}</span>
            </button>

            <button
              type="button"
              className="video-dock-action-btn"
              aria-label="Mở bình luận và hỏi đáp"
              onClick={() => onOpenComments(item)}
            >
              <span aria-hidden="true">💬</span>
              <span>{item.commentCount}</span>
            </button>

            {item.targetKind === "casio_skill" && item.slug ? (
              <div className="video-dock-share-wrap">
                <ShareFrameButton
                  type="casio"
                  slug={item.slug}
                  calc={preferredModel}
                  title={item.title}
                  subtitle={item.subtitle}
                  stemTex={item.promptTex}
                  compact
                  label="↗ Chia sẻ"
                />
              </div>
            ) : (
              <button
                type="button"
                className="video-dock-action-btn"
                aria-label="Chia sẻ video"
                onClick={() => void handleCopyLessonShare()}
              >
                <span aria-hidden="true">↗</span>
                <span>Chia sẻ</span>
              </button>
            )}

            {(item.promptTex || item.steps580Tex || item.steps880Tex || item.tipTex) ? (
              <button
                type="button"
                className="video-feed-detail-chip"
                style={{ marginLeft: "auto" }}
                onClick={() => onOpenDetail(item)}
              >
                Xem đề &amp; tóm tắt ▾
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

export function StudentVideoFeed({
  accessCode,
  sessionToken,
}: {
  accessCode?: string;
  sessionToken?: string;
}) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<"calculator" | "lesson">("calculator");
  const [savedOnly, setSavedOnly] = useState(false);
  const [preferredModel, setPreferredModelState] = useState<CasioModel>(() => getPreferredCasioModel());
  const [muted, setMuted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [fullscreenSlideKey, setFullscreenSlideKey] = useState<string | null>(null);
  const [commentItem, setCommentItem] = useState<FeedItem | null>(null);
  const [detailItem, setDetailItem] = useState<FeedItem | null>(null);
  // Optimistic overrides cho Tim / Lưu / Số bình luận để thao tác tức thì không giật khung video
  const [localPatch, setLocalPatch] = useState<
    Record<string, Partial<Pick<FeedItem, "liked" | "saved" | "likeCount" | "commentCount" | "watched">>>
  >({});

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const fullscreenSlideKeyRef = useRef<string | null>(null);
  const freezeObserverUntilRef = useRef<number>(0);
  const activeIndexRef = useRef<number>(0);
  const itemsRef = useRef<FeedItem[]>([]);

  const feedQuery = useInfiniteQuery({
    queryKey: ["student-video-feed", category, savedOnly, accessCode ?? "", sessionToken ?? ""],
    queryFn: ({ pageParam }) =>
      api.getStudentVideoFeed({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        category,
        savedOnly,
        cursor: pageParam,
        limit: 10,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(accessCode || sessionToken),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const rawItems = useMemo(
    () => feedQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [feedQuery.data],
  );
  const items = useMemo(
    () =>
      rawItems.map((it) => {
        const patch = localPatch[it.key];
        return patch ? { ...it, ...patch } : it;
      }),
    [rawItems, localPatch],
  );
  const remainingUnlocks = feedQuery.data?.pages[0]?.remainingFreeUnlocksToday ?? 0;

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const handleFullscreenSlideChange = (slideKey: string, entering: boolean) => {
    if (entering) {
      fullscreenSlideKeyRef.current = slideKey;
      setFullscreenSlideKey(slideKey);
    } else if (fullscreenSlideKeyRef.current === slideKey) {
      fullscreenSlideKeyRef.current = null;
      setFullscreenSlideKey(null);
      freezeObserverUntilRef.current = Date.now() + 450;
    }
  };

  // Đợt 5.2+ (C2 Web): Theo dõi fullscreenchange/webkitfullscreenchange để đóng băng IntersectionObserver & ghim slide đang Fullscreen khi xoay ngang
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      if (fsEl) {
        const slideEl = fsEl instanceof Element ? fsEl.closest<HTMLElement>("[data-slide-key]") : null;
        const foundKey =
          slideEl?.dataset.slideKey ??
          fullscreenSlideKeyRef.current ??
          itemsRef.current[activeIndexRef.current]?.key ??
          null;
        fullscreenSlideKeyRef.current = foundKey;
        setFullscreenSlideKey(foundKey);
      } else {
        fullscreenSlideKeyRef.current = null;
        setFullscreenSlideKey(null);
        freezeObserverUntilRef.current = Date.now() + 450;
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  // Đổi danh mục -> reset về clip đầu và cuộn lên đầu gọn gàng
  useEffect(() => {
    setActiveIndex(0);
    if (scrollerRef.current) scrollerRef.current.scrollTo({ top: 0 });
  }, [category, savedOnly]);

  // IntersectionObserver nhận diện đúng clip đang nằm giữa khung nhìn (đóng băng khi đang Fullscreen để xoay ngang không đổi activeIndex)
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || items.length === 0) return;
    const slides = Array.from(root.querySelectorAll<HTMLElement>(".video-feed-slide"));
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          fullscreenSlideKeyRef.current ||
          isDocumentFullscreen() ||
          Date.now() < freezeObserverUntilRef.current
        ) {
          return;
        }
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = slides.indexOf(entry.target as HTMLElement);
            if (idx >= 0) setActiveIndex(idx);
          }
        }
      },
      { root, threshold: [0.6] },
    );
    for (const s of slides) observer.observe(s);
    return () => observer.disconnect();
  }, [items.length]);

  // Tải trước trang tiếp theo khi vuốt gần cuối danh sách
  useEffect(() => {
    if (
      activeIndex >= items.length - 3 &&
      feedQuery.hasNextPage &&
      !feedQuery.isFetchingNextPage
    ) {
      void feedQuery.fetchNextPage();
    }
  }, [activeIndex, items.length, feedQuery]);

  const markMut = useMutation({
    mutationFn: (vars: {
      item: FeedItem;
      liked?: boolean;
      saved?: boolean;
      markWatched?: boolean;
    }) =>
      api.toggleStudentFeedVideoMark({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        targetKind: vars.item.targetKind,
        targetId: vars.item.targetId,
        liked: vars.liked,
        saved: vars.saved,
        markWatched: vars.markWatched,
      }),
    onSuccess: (res, vars) => {
      setLocalPatch((prev) => ({
        ...prev,
        [vars.item.key]: {
          ...prev[vars.item.key],
          liked: res.liked,
          saved: res.saved,
          likeCount: res.likeCount,
          ...(vars.markWatched ? { watched: true } : {}),
        },
      }));
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được tương tác video"),
  });

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      api.unlockCasioSkillForToday({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        code,
      }),
    onSuccess: () => {
      toast.success("Đã mở khóa bài hôm nay!", "Em có thể xem trọn video và bấm thử ngay bây giờ.");
      void queryClient.invalidateQueries({ queryKey: ["student-video-feed"] });
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => {
      const msg = formatActionError(err);
      if (/Plus|hết/i.test(msg)) openStudentPlusModal(msg);
      else toast.error("Chưa mở khóa được", msg);
    },
  });

  const handleSwitchModel = (next: CasioModel) => {
    setPreferredModelState(next);
    setPreferredCasioModel(next);
  };

  const handleToggleLike = (item: FeedItem) => {
    const nextLiked = !item.liked;
    setLocalPatch((prev) => ({
      ...prev,
      [item.key]: {
        ...prev[item.key],
        liked: nextLiked,
        likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
      },
    }));
    markMut.mutate({ item, liked: nextLiked });
  };

  const handleToggleSave = (item: FeedItem) => {
    const nextSaved = !item.saved;
    setLocalPatch((prev) => ({
      ...prev,
      [item.key]: { ...prev[item.key], saved: nextSaved },
    }));
    markMut.mutate({ item, saved: nextSaved });
    toast.success(nextSaved ? "Đã lưu video xem lại" : "Đã bỏ lưu video");
  };

  const handleMarkWatched = (item: FeedItem) => {
    markMut.mutate({ item, markWatched: true });
  };

  return (
    <section className="video-feed-shell" aria-label="Luồng video học Toán kiểu vuốt dọc">
      {/* Thanh chuyển nhanh tối giản ở mép trên */}
      <header className="video-feed-topbar">
        <div className="video-feed-cat-tabs" role="tablist" aria-label="Chọn luồng video">
          <button
            type="button"
            role="tab"
            aria-selected={category === "calculator"}
            className={category === "calculator" ? "active" : ""}
            onClick={() => setCategory("calculator")}
          >
            Máy tính cầm tay
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={category === "lesson"}
            className={category === "lesson" ? "active" : ""}
            onClick={() => setCategory("lesson")}
          >
            Bài giảng &amp; Chữa bài
          </button>
        </div>
        <button
          type="button"
          className={`video-feed-saved-chip${savedOnly ? " active" : ""}`}
          aria-pressed={savedOnly}
          onClick={() => setSavedOnly((v) => !v)}
        >
          🔖 {savedOnly ? "Đang xem Đã lưu" : "Đã lưu"}
        </button>
      </header>

      {feedQuery.isPending ? (
        <div className="video-feed-empty-state">
          <p>Đang chọn video phù hợp với lộ trình của em…</p>
        </div>
      ) : feedQuery.error ? (
        <div className="video-feed-empty-state">
          <p className="error">{formatActionError(feedQuery.error)}</p>
          <button type="button" className="secondary" onClick={() => void feedQuery.refetch()}>
            Thử lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="video-feed-empty-state">
          <b>{savedOnly ? "Em chưa lưu video nào ở mục này." : "Chưa có video nào ở mục này."}</b>
          <span>
            {savedOnly
              ? "Bấm biểu tượng 🔖 Lưu ở cạnh phải video để xem lại nhanh tại đây."
              : "Em có thể chuyển sang tab bên cạnh để xem thêm video khác."}
          </span>
          {savedOnly ? (
            <button type="button" className="secondary" onClick={() => setSavedOnly(false)}>
              Xem lại toàn bộ gợi ý
            </button>
          ) : null}
        </div>
      ) : (
        <div ref={scrollerRef} className="video-feed-scroller">
          {items.map((item, idx) => {
            const dist = Math.abs(idx - activeIndex);
            const isPinnedFullscreen = fullscreenSlideKey !== null && item.key === fullscreenSlideKey;
            const shouldMountMedia = dist <= 1 || isPinnedFullscreen;
            const preloadMode: "auto" | "metadata" | "none" =
              idx === activeIndex || isPinnedFullscreen
                ? "auto"
                : idx === activeIndex + 1
                ? "metadata"
                : "none";
            return (
              <VideoSlideCard
                key={item.key}
                item={item}
                isActive={
                  isPinnedFullscreen ||
                  (idx === activeIndex && !commentItem && !detailItem && !fullscreenSlideKey)
                }
                shouldMountMedia={shouldMountMedia}
                preloadMode={preloadMode}
                preferredModel={preferredModel}
                muted={muted}
                onToggleMute={() => setMuted((m) => !m)}
                onSwitchModel={handleSwitchModel}
                remainingFreeUnlocksToday={remainingUnlocks}
                unlockingCode={unlockMut.isPending ? (unlockMut.variables ?? null) : null}
                onUnlockToday={(code) => unlockMut.mutate(code)}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onOpenComments={(it) => setCommentItem(it)}
                onOpenDetail={(it) => setDetailItem(it)}
                onMarkWatched={handleMarkWatched}
                onFullscreenSlideChange={handleFullscreenSlideChange}
              />
            );
          })}
        </div>
      )}

      {/* Ngăn kéo bình luận trượt từ đáy lên */}
      {commentItem ? (
        <VideoCommentsDrawer
          item={commentItem}
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => setCommentItem(null)}
          onCountDelta={(delta) =>
            setLocalPatch((prev) => ({
              ...prev,
              [commentItem.key]: {
                ...prev[commentItem.key],
                commentCount: Math.max(
                  0,
                  (prev[commentItem.key]?.commentCount ?? commentItem.commentCount) + delta,
                ),
              },
            }))
          }
        />
      ) : null}

      {/* Sheet xem chi tiết đề bài & cách bấm (chỉ mở khi học sinh chủ động bấm) */}
      {detailItem ? (
        <div
          className="video-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Chi tiết ${detailItem.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailItem(null);
          }}
        >
          <section className="video-sheet-drawer">
            <header className="video-sheet-head">
              <div>
                <h3>{typeof detailItem.title === "string" && (detailItem.title.includes("$") || detailItem.title.includes("\\")) ? <MathText>{detailItem.title}</MathText> : detailItem.title}</h3>
                <small>{typeof detailItem.subtitle === "string" && (detailItem.subtitle.includes("$") || detailItem.subtitle.includes("\\")) ? <MathText>{detailItem.subtitle}</MathText> : detailItem.subtitle}</small>
              </div>
              <button type="button" className="text-button" onClick={() => setDetailItem(null)}>
                ✕ Đóng
              </button>
            </header>
            <div className="video-detail-sheet-body">
              {detailItem.promptTex ? (
                <div className="casio-lab-prompt">
                  <b>Đề bài:</b> <MathText>{detailItem.promptTex}</MathText>
                </div>
              ) : null}
              {detailItem.category === "calculator" && (detailItem.steps580Tex || detailItem.steps880Tex) ? (
                <CasioStepsChips
                  label={preferredModel === "580" ? "fx-580VN X" : "fx-880BTG"}
                  stepsTex={
                    preferredModel === "580"
                      ? detailItem.steps580Tex || detailItem.steps880Tex
                      : detailItem.steps880Tex || detailItem.steps580Tex
                  }
                />
              ) : null}
              {detailItem.expectedTex ? (
                <div className="casio-lab-answer">
                  <b>Đáp số:</b> <MathText>{detailItem.expectedTex}</MathText>
                </div>
              ) : null}
              {detailItem.tipTex ? (
                <div className="casio-lab-tip">
                  💡 <MathText>{detailItem.tipTex}</MathText>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
