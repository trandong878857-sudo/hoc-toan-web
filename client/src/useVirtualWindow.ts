import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * W5-7 / W5-8 (R41-047..049):
 * Feature flag `FF_VIRTUAL_LIST_V105` defaults to ON (`true`).
 * Can be disabled at runtime via `localStorage.setItem("FF_VIRTUAL_LIST_V105", "0")`
 * or `(window as any).__FF_VIRTUAL_LIST_V105 = false` for rollback verification.
 */
export function isVirtualListEnabledV105(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const w = window as unknown as { __FF_VIRTUAL_LIST_V105?: boolean | string | number };
    if (w.__FF_VIRTUAL_LIST_V105 === false || w.__FF_VIRTUAL_LIST_V105 === "0" || w.__FF_VIRTUAL_LIST_V105 === 0) {
      return false;
    }
    const stored = window.localStorage?.getItem("FF_VIRTUAL_LIST_V105");
    if (stored === "0" || stored === "false") return false;
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return true;
}

function findScrollContainer(el: HTMLElement | null): HTMLElement | null {
  if (!el || typeof window === "undefined") return null;
  let cur: HTMLElement | null = el.parentElement;
  while (cur) {
    if (cur.hasAttribute("data-generated-space-root")) {
      const st = window.getComputedStyle(cur);
      if (/(auto|scroll|overlay)/.test(st.overflowY) || cur.scrollHeight > cur.clientHeight + 2) {
        return cur;
      }
    }
    const st = window.getComputedStyle(cur);
    if (/(auto|scroll|overlay)/.test(st.overflowY) && cur.scrollHeight > cur.clientHeight + 2) {
      return cur;
    }
    cur = cur.parentElement;
  }
  const spaceRoot = document.querySelector<HTMLElement>("[data-generated-space-root]");
  if (spaceRoot && spaceRoot.scrollHeight > spaceRoot.clientHeight + 2) {
    return spaceRoot;
  }
  return null;
}

export interface VirtualWindowOptions {
  rowCount: number;
  estimateRowHeight: number;
  overscan?: number;
  maxMountedRows?: number;
  enabled?: boolean;
}

export interface VirtualWindowResult {
  containerRef: RefObject<HTMLDivElement | null>;
  containerWidth: number;
  startRow: number;
  endRow: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  virtualized: boolean;
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement,
  );
}

/**
 * Lightweight windowed virtualization hook compatible with the app's
 * `[data-generated-space-root]` scroll container and `window` fallback.
 * Đợt 5.2+ (C2 Web): Đóng băng cập nhật `containerWidth` và `startRow..endRow`
 * khi đang có `document.fullscreenElement` để xoay ngang không làm rớt Fullscreen.
 */
export function useVirtualWindow({
  rowCount,
  estimateRowHeight,
  overscan = 3,
  maxMountedRows = 24,
  enabled = true,
}: VirtualWindowOptions): VirtualWindowResult {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const virtualized = enabled && isVirtualListEnabledV105() && rowCount > maxMountedRows;
  const safeRowHeight = Math.max(36, estimateRowHeight);
  const cap = Math.max(4, maxMountedRows);

  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== "undefined" ? Math.min(window.innerWidth, 1280) : 1024,
  );
  const [range, setRange] = useState<{ start: number; end: number }>(() => ({
    start: 0,
    end: Math.min(rowCount, cap),
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;

    const updateWidth = () => {
      if (isDocumentFullscreen()) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setContainerWidth((prev) => (Math.abs(prev - rect.width) > 4 ? rect.width : prev));
      }
    };
    const onFullscreenChange = () => {
      if (!isDocumentFullscreen()) {
        window.requestAnimationFrame(updateWidth);
      }
    };
    updateWidth();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateWidth);
      ro.observe(el);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    return () => {
      ro?.disconnect();
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
    };
  }, [rowCount]);

  useEffect(() => {
    if (!virtualized) {
      setRange({ start: 0, end: rowCount });
      return;
    }
    const el = containerRef.current;
    if (!el || typeof window === "undefined") {
      setRange({ start: 0, end: Math.min(rowCount, cap) });
      return;
    }

    let rafId = 0;
    const compute = () => {
      rafId = 0;
      if (isDocumentFullscreen()) return;
      const node = containerRef.current;
      if (!node) return;
      const scrollHost = findScrollContainer(node);
      const nodeRect = node.getBoundingClientRect();
      const hostTop = scrollHost ? scrollHost.getBoundingClientRect().top : 0;
      const viewportHeight = scrollHost
        ? Math.max(320, scrollHost.clientHeight)
        : Math.max(320, window.innerHeight || 800);

      // Offset of the scroll viewport top inside our virtual list container.
      const offsetInList = Math.max(0, hostTop - nodeRect.top);
      const rawStart = Math.max(0, Math.floor(offsetInList / safeRowHeight) - overscan);
      const visibleRows = Math.ceil(viewportHeight / safeRowHeight) + overscan * 2;
      const windowSize = Math.min(cap, Math.max(6, visibleRows));
      let start = Math.min(rawStart, Math.max(0, rowCount - windowSize));
      let end = Math.min(rowCount, start + windowSize);
      if (end >= rowCount) {
        end = rowCount;
        start = Math.max(0, end - windowSize);
      }

      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };

    const schedule = () => {
      if (isDocumentFullscreen() || rafId) return;
      rafId = window.requestAnimationFrame(compute);
    };

    const onFullscreenChange = () => {
      if (!isDocumentFullscreen()) {
        schedule();
      }
    };

    compute();
    const scrollHost = findScrollContainer(el);
    const spaceRoot = document.querySelector<HTMLElement>("[data-generated-space-root]");
    const targets = new Set<EventTarget>([window]);
    if (scrollHost) targets.add(scrollHost);
    if (spaceRoot) targets.add(spaceRoot);

    for (const t of targets) {
      t.addEventListener("scroll", schedule, { passive: true });
    }
    window.addEventListener("resize", schedule, { passive: true });
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      for (const t of targets) {
        t.removeEventListener("scroll", schedule);
      }
      window.removeEventListener("resize", schedule);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
    };
  }, [virtualized, rowCount, safeRowHeight, overscan, cap]);

  if (!virtualized) {
    return {
      containerRef,
      containerWidth,
      startRow: 0,
      endRow: rowCount,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      virtualized: false,
    };
  }

  const startRow = Math.max(0, Math.min(range.start, rowCount));
  const endRow = Math.max(startRow, Math.min(range.end, rowCount));
  const topSpacerPx = startRow * safeRowHeight;
  const bottomSpacerPx = Math.max(0, rowCount - endRow) * safeRowHeight;

  return {
    containerRef,
    containerWidth,
    startRow,
    endRow,
    topSpacerPx,
    bottomSpacerPx,
    virtualized: true,
  };
}
