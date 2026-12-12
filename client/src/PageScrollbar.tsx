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
// thấy trang "không cuộn được" và tay cầm không bao giờ hiện. Mọi phép
// đo/cuộn ở đây đều nhắm vào phần tử đó.
function getScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-generated-space-root]");
}

export function PageScrollbar() {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [thumbTop, setThumbTop] = useState(0);
  const [thumbHeight, setThumbHeight] = useState(48);
  const [dragging, setDragging] = useState(false);
  // Như thanh cuộn gốc trên điện thoại: để yên một lúc thì mờ đi, cuộn
  // hoặc chạm vào thì hiện lại. Nút "về đầu trang" thay cho cử chỉ bấm
  // mép trên của iPhone (cử chỉ hệ thống đó chỉ cuộn được trang web
  // thường, không cuộn được khung cuộn riêng của app).
  const [faded, setFaded] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const idleTimer = useRef<number | null>(null);
  const dragState = useRef<{ pointerId: number; offsetY: number } | null>(null);

  const measure = useCallback(() => {
    const scroller = getScroller();
    if (!scroller) {
      setVisible(false);
      return;
    }
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    if (maxScroll <= 40) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const track = trackRef.current;
    if (!track) return;
    const trackHeight = track.clientHeight;
    const height = Math.max(48, Math.min(trackHeight, (scroller.clientHeight / scroller.scrollHeight) * trackHeight));
    const top = (scroller.scrollTop / maxScroll) * (trackHeight - height);
    setThumbHeight(height);
    setThumbTop(top);
    setShowTop(scroller.scrollTop > 600);
    // Đặt lại đồng hồ mờ: cuộn/chạm thì hiện, để yên 1,5 giây thì mờ.
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    setFaded(false);
    idleTimer.current = window.setTimeout(() => { if (!dragState.current) setFaded(true); }, 1500);
  }, []);

  useEffect(() => {
    measure();
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    const scroller = getScroller();
    scroller?.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    return () => {
      cancelAnimationFrame(raf);
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
      scroller?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, [measure]);

  // Tay cầm chỉ gắn vào DOM sau khi visible bật — đo lại một lần để có
  // chiều cao rãnh thật.
  useEffect(() => {
    if (visible) measure();
  }, [visible, measure]);

  const scrollToRatio = useCallback((ratio: number) => {
    const scroller = getScroller();
    if (!scroller) return;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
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
  };

  const onThumbPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const track = trackRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !track) return;
    const rect = track.getBoundingClientRect();
    const ratio = (event.clientY - rect.top - drag.offsetY) / (rect.height - thumbHeight);
    scrollToRatio(ratio);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId !== event.pointerId) return;
    dragState.current = null;
    setDragging(false);
  };

  const onTrackPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target !== trackRef.current) return;
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = (event.clientY - rect.top - thumbHeight / 2) / (rect.height - thumbHeight);
    scrollToRatio(ratio);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const scroller = getScroller();
    if (!scroller) return;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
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
  const scroller = getScroller();
  const maxScroll = scroller ? scroller.scrollHeight - scroller.clientHeight : 1;
  const valueNow = scroller ? Math.round((scroller.scrollTop / Math.max(1, maxScroll)) * 100) : 0;
  return (
    <>
    <div ref={trackRef} className={`page-scrollbar${faded ? " faded" : ""}`} onPointerDown={onTrackPointerDown}>
      <div
        ref={thumbRef}
        className={`page-scrollbar-thumb${dragging ? " dragging" : ""}`}
        style={{ top: thumbTop, height: thumbHeight }}
        role="slider"
        tabIndex={0}
        aria-label="Kéo để cuộn trang"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={valueNow}
        onPointerDown={onThumbPointerDown}
        onPointerMove={onThumbPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      />
    </div>
    {showTop ? <button type="button" className="page-scroll-top" aria-label="Về đầu trang" title="Về đầu trang" onClick={() => { const target = getScroller(); target?.scrollTo({ top: 0, behavior: "smooth" }); }}>↑</button> : null}
    </>
  );
}
