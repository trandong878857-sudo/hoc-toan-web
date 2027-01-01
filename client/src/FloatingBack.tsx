import { Children, useEffect, useState, type ReactNode } from "react"; function useScrollActivity(idleMs = 1500): boolean {
  const [scrolling, setScrolling] = useState(false); useEffect(() => { let timer: ReturnType<typeof setTimeout> | undefined; const onScroll = () => {
      setScrolling(true); if (timer) clearTimeout(timer); timer = setTimeout(() => setScrolling(false), idleMs); };
    const scroller = document.querySelector<HTMLElement>("[data-generated-space-root]"); const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener("scroll", onScroll, { passive: true }); return () => { target.removeEventListener("scroll", onScroll);
      if (timer) clearTimeout(timer); }; }, [idleMs]); return scrolling; }
export function FloatingBackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) { const scrolling = useScrollActivity();
  const text = Children.toArray(children).join(""); const hasArrow = text.startsWith("←"); const label = hasArrow ? text.slice(1).trimStart() : text; return (
    <button
      type="button"
      className={`floating-back${scrolling ? "" : " is-idle"}`}
      onClick={onClick}
      aria-label={text || undefined}
    >
      {hasArrow ? (<span className="floating-back-arrow" aria-hidden="true">←</span>) : null}
      <span className="floating-back-label">{label}</span>
    </button>); }
