import { useCallback, useEffect, useRef, useState } from "react";

// Thanh kéo cuộn trang thật — không phải thanh cuộn mặc định của trình
// duyệt (trên điện thoại thanh đó tự ẩn và không kéo được): một tay cầm
// luôn hiện ở mép phải khi trang dài hơn màn hình, kéo để cuộn nhanh,
// bấm vào rãnh để nhảy tới vị trí đó. Gắn một lần ở main.tsx nên hiện
// trên mọi màn hình của app.
//
// QUAN TRỌNG: phần tử cuộn thật của app KHÔNG phải window mà là
// [data-generated-space-root] (position:fixed + overflow:auto trong
// space-styles.css) — window không bao giờ cuộn nên đo window sẽ luôn
// thấy trang "không cuộn được" và tay cầm không bao giờ hiện.
//
// HIỆU NĂNG CUỘN (Alpha 13/12, video iPhone: không cuộn được, một lúc
// mới cuộn): bản cũ gắn MutationObserver theo dõi MỌI thay đổi thuộc
// tính trong body và setState vị trí tay cầm ở mỗi lần cuộn. Chính việc
// đổi style/class của tay cầm lại kích hoạt observer → đo lại → render
// lại, kể cả vòng lặp mờ/hiện mỗi 1,5 giây, làm Safari iOS khựng cuộn.
// Bản này: khi cuộn chỉ ghi transform trực tiếp lên tay cầm qua ref
// (không setState, không đo layout), số đo được cache và chỉ đo lại khi
// kích thước nội dung/màn hình đổi (ResizeObserver).
function getScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-generated-space-root]");
}

type Metrics = { maxScroll: number; trackHeight: number; thumbHeight: number };

export function PageScrollbar() {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<Metrics>({ maxScroll: 0, trackHeight: 0, thumbHeight: 48 });
  const [visible, setVisible] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Như thanh cuộn gốc trên điện thoại: để yên một lúc thì mờ đi, cuộn
  // hoặc chạm vào thì hiện lại. Nút "về đầu trang" thay cho cử chỉ bấm
  // mép trên của iPhone (cử chỉ hệ thống đó chỉ cuộn được trang web
  // thường, không cuộn được khung cuộn riêng của app).
  const [faded, setFaded] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const fadedRef = useRef(false);
  const showTopRef = useRef(false);
  const idleTimer = useRef<number | null>(null);
  const dragState = useRef<{ pointerId: number; offsetY: number } | null>(null);

  const paintThumb = useCallback(() => {
    const scroller = getScroller();
    const thumb = thumbRef.current;
    if (!scroller || !thumb) return;
    const { maxScroll, trackHeight, thumbHeight } = metricsRef.current;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / maxScroll)) : 0;
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${ratio * Math.max(0, trackHeight - thumbHeight)}px)`;
    thumb.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
    const nextShowTop = scroller.scrollTop > 600;
    if (nextShowTop !== showTopRef.current) {
      showTopRef.current = nextShowTop;
      setShowTop(nextShowTop);
    }
  }, []);

  const wake = useCallback(() => {
    if (fadedRef.current) {
      fadedRef.current = false;
      setFaded(false);
    }
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      if (!dragState.current) {
        fadedRef.current = true;
        setFaded(true);
      }
    }, 1500);
  }, []);

  // Đo lại chỉ khi kích thước đổi — không đo trong lúc cuộn.
  const measure = useCallback(() => {
    const scroller = getScroller();
    if (!scroller) {
      setVisible(false);
      return;
    }
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    if (maxScroll <= 40) {
      metricsRef.current = { maxScroll: 0, trackHeight: 0, thumbHeight: 48 };
      setVisible(false);
      return;
    }
    const trackHeight = trackRef.current?.clientHeight ?? Math.max(0, scroller.clientHeight - 80);
    const thumbHeight = Math.max(48, Math.min(trackHeight, (scroller.clientHeight / scroller.scrollHeight) * trackHeight));
    metricsRef.current = { maxScroll, trackHeight, thumbHeight };
    setVisible(true);
    paintThumb();
  }, [paintThumb]);

  useEffect(() => {
    measure();
    const scroller = getScroller();
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        paintThumb();
        wake();
      });
    };
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    // Nội dung dài/ngắn lại (đổi trang, dữ liệu về) thì đo lại; không
    // theo dõi thuộc tính DOM như bản cũ.
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (scroller && resizeObserver) {
      resizeObserver.observe(scroller);
      if (scroller.firstElementChild) resizeObserver.observe(scroller.firstElementChild);
    }
    wake();
    return () => {
      cancelAnimationFrame(raf);
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      resizeObserver?.disconnect();
    };
  }, [measure, paintThumb, wake]);

  // Tay cầm chỉ gắn vào DOM sau khi visible bật — đo lại một lần để có
  // chiều cao rãnh thật.
  useEffect(() => {
    if (visible) measure();
  }, [visible, measure]);

  const scrollToRatio = useCallback((ratio: number) => {
    const scroller = getScroller();
    if (!scroller) return;
    const { maxScroll } = metricsRef.current;
    scroller.scrollTo({ top: Math.max(0, Math.min(1, ratio)) * maxScroll, behavior: "auto" });
  }, []);

  const onThumbPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const thumb = thumbRef.current;
    if (!thumb) return;
    const rect = thumb.getBoundingClientRect();
    dragState.current = { pointerId: event.pointerId, offsetY: event.clientY - rect.top };
    thumb.setPointerCapture(event.pointerId);
    setDragging(true);
    wake();
  };

  const onThumbPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const track = trackRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !track) return;
    const rect = track.getBoundingClientRect();
    const { trackHeight, thumbHeight } = metricsRef.current;
    const ratio = (event.clientY - rect.top - drag.offsetY) / Math.max(1, trackHeight - thumbHeight);
    scrollToRatio(ratio);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId !== event.pointerId) return;
    dragState.current = null;
    setDragging(false);
    wake();
  };

  const onTrackPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target !== trackRef.current) return;
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const { trackHeight, thumbHeight } = metricsRef.current;
    const ratio = (event.clientY - rect.top - thumbHeight / 2) / Math.max(1, trackHeight - thumbHeight);
    scrollToRatio(ratio);
    wake();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const scroller = getScroller();
    if (!scroller) return;
    const { maxScroll } = metricsRef.current;
    const step = scroller.clientHeight * 0.9;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      scroller.scrollBy({ top: 120, behavior: "smooth" });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      scroller.scrollBy({ top: -120, behavior: "smooth" });
    } else if (event.key === "PageDown") {
      event.preventDefault();
      scroller.scrollBy({ top: step, behavior: "smooth" });
    } else if (event.key === "PageUp") {
      event.preventDefault();
      scroller.scrollBy({ top: -step, behavior: "smooth" });
    } else if (event.key === "Home") {
      event.preventDefault();
      scroller.scrollTo({ top: 0, behavior: "smooth" });
    } else if (event.key === "End") {
      event.preventDefault();
      scroller.scrollTo({ top: maxScroll, behavior: "smooth" });
    }
  };

  if (!visible) return null;
  return (
    <>
    <div ref={trackRef} className={`page-scrollbar${faded ? " faded" : ""}`} onPointerDown={onTrackPointerDown}>
      <div
        ref={thumbRef}
        className={`page-scrollbar-thumb${dragging ? " dragging" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label="Kéo để cuộn trang"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        onPointerDown={onThumbPointerDown}
        onPointerMove={onThumbPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      />
    </div>
    {showTop && !(typeof window !== "undefined" && (/^\/(?:thi|e|digital-sat)\b/.test(window.location.pathname) || document.body.classList.contains("ht-casio-sheet-open"))) ? <button type="button" className="page-scroll-top" aria-label="Về đầu trang" title="Về đầu trang" onClick={() => { const target = getScroller(); target?.scrollTo({ top: 0, behavior: "smooth" }); }}>↑</button> : null}
    </>
  );
}
