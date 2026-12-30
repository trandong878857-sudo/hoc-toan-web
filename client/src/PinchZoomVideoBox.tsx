import React, { useRef, useState } from "react";

/**
 * Khung bọc video hỗ trợ Chụm 2 ngón Phóng to (Pinch-to-Zoom 1x -> 3.5x),
 * Kéo di chuyển 1 ngón khi đang phóng to (Pan), và nút bấm nhanh 🔍 2× / 1×
 * giúp học sinh xem cực rõ công thức mũ/chỉ số và màn hình máy tính Casio trên điện thoại.
 */
export function PinchZoomVideoBox({
  children,
  className = "",
  style,
  showZoomPill = true,
  onSingleTap,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  showZoomPill?: boolean;
  onSingleTap?: () => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);

  const gestureRef = useRef<{
    mode: "none" | "pinch" | "pan";
    startDist: number;
    startScale: number;
    startX: number;
    startY: number;
    startTx: number;
    startTy: number;
    moved: boolean;
    lastTapAt: number;
  }>({
    mode: "none",
    startDist: 0,
    startScale: 1,
    startX: 0,
    startY: 0,
    startTx: 0,
    startTy: 0,
    moved: false,
    lastTapAt: 0,
  });

  const clampPan = (nextScale: number, nextTx: number, nextTy: number) => {
    if (nextScale <= 1.01) return { tx: 0, ty: 0 };
    const el = boxRef.current;
    const w = el?.clientWidth || 340;
    const h = el?.clientHeight || 240;
    const maxX = ((nextScale - 1) * w) / 2;
    const maxY = ((nextScale - 1) * h) / 2;
    return {
      tx: Math.max(-maxX, Math.min(maxX, nextTx)),
      ty: Math.max(-maxY, Math.min(maxY, nextTy)),
    };
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t0 = e.touches[0];
    const t1 = e.touches[1];
    if (e.touches.length === 2 && t0 && t1) {
      const dist = getTouchDist(t0, t1);
      gestureRef.current.mode = "pinch";
      gestureRef.current.startDist = Math.max(12, dist);
      gestureRef.current.startScale = scale;
      gestureRef.current.moved = true;
    } else if (e.touches.length === 1 && t0) {
      gestureRef.current.startX = t0.clientX;
      gestureRef.current.startY = t0.clientY;
      gestureRef.current.startTx = tx;
      gestureRef.current.startTy = ty;
      gestureRef.current.moved = false;
      gestureRef.current.mode = scale > 1.03 ? "pan" : "none";
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const t0 = e.touches[0];
    const t1 = e.touches[1];
    if (e.touches.length === 2 && t0 && t1 && gestureRef.current.mode === "pinch") {
      const dist = getTouchDist(t0, t1);
      const nextScale = Math.max(1, Math.min(3.5, (gestureRef.current.startScale * dist) / gestureRef.current.startDist));
      const clamped = clampPan(nextScale, tx, ty);
      setScale(Number(nextScale.toFixed(3)));
      setTx(clamped.tx);
      setTy(clamped.ty);
    } else if (e.touches.length === 1 && t0 && gestureRef.current.mode === "pan" && scale > 1.03) {
      const dx = t0.clientX - gestureRef.current.startX;
      const dy = t0.clientY - gestureRef.current.startY;
      if (Math.hypot(dx, dy) > 5) {
        gestureRef.current.moved = true;
        e.stopPropagation();
      }
      const clamped = clampPan(scale, gestureRef.current.startTx + dx, gestureRef.current.startTy + dy);
      setTx(clamped.tx);
      setTy(clamped.ty);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 0) {
      if (!gestureRef.current.moved) {
        const now = Date.now();
        if (now - gestureRef.current.lastTapAt < 280) {
          gestureRef.current.lastTapAt = 0;
          if (scale > 1.1) {
            setScale(1);
            setTx(0);
            setTy(0);
          } else {
            setScale(2);
            setTx(0);
            setTy(0);
          }
          return;
        }
        gestureRef.current.lastTapAt = now;
      }
      gestureRef.current.mode = "none";
    }
  };

  const toggleQuickZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (scale > 1.1) {
      setScale(1);
      setTx(0);
      setTy(0);
    } else {
      setScale(1.85);
      setTx(0);
      setTy(0);
    }
  };

  return (
    <div
      ref={boxRef}
      className={`ht-pinch-zoom-video-box ${className}`.trim()}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        touchAction: scale > 1.03 ? "none" : "pan-y pinch-zoom",
        ...style,
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={() => {
        if (!gestureRef.current.moved && onSingleTap) onSingleTap();
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          transform: scale > 1.01 ? `translate3d(${tx}px, ${ty}px, 0) scale(${scale})` : "none",
          transformOrigin: "center center",
          transition: gestureRef.current.mode === "none" ? "transform 160ms ease-out" : "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {children}
      </div>

      {showZoomPill ? (
        <button
          type="button"
          onClick={toggleQuickZoom}
          title={scale > 1.1 ? "Thu về kích thước chuẩn 1x" : "Phóng to rõ chữ & máy tính (hoặc chụm 2 ngón tay)"}
          aria-label={scale > 1.1 ? "Thu về 1x" : "Phóng rõ 2x"}
          style={{
            position: "absolute",
            right: 8,
            bottom: 44,
            zIndex: 9,
            border: "1px solid rgba(255,255,255,0.28)",
            background: scale > 1.1 ? "rgba(13, 122, 95, 0.92)" : "rgba(15, 23, 42, 0.66)",
            color: "#ffffff",
            borderRadius: 999,
            padding: "4px 9px",
            fontSize: 11.5,
            fontWeight: 800,
            cursor: "pointer",
            backdropFilter: "blur(6px)",
            lineHeight: 1.2,
          }}
        >
          {scale > 1.1 ? `🔍 ${scale.toFixed(1)}× (Thu 1×)` : "🔍 Phóng rõ"}
        </button>
      ) : null}
    </div>
  );
}
