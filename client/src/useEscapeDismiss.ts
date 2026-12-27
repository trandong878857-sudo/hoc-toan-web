import { useEffect, useRef } from "react";

type DismissEntry = {
  id: number;
  onClose: () => void;
};

let nextLayerId = 1;
const activeLayerStack: DismissEntry[] = [];
let globalListenerAttached = false;

function handleGlobalEscapeKey(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  if (activeLayerStack.length === 0) return;
  const top = activeLayerStack[activeLayerStack.length - 1];
  if (!top) return;
  event.preventDefault();
  event.stopPropagation();
  top.onClose();
}

function ensureGlobalEscapeListener(): void {
  if (globalListenerAttached || typeof window === "undefined") return;
  window.addEventListener("keydown", handleGlobalEscapeKey, true);
  globalListenerAttached = true;
}

/**
 * W9-1 (R41-084..087): Chuẩn hóa phím Escape đóng đúng lớp hộp thoại/ngăn kéo/chat nổi
 * nằm trên cùng (LIFO) và trả focus về đúng phần tử đã bấm mở nó.
 */
export function useEscapeDismiss(open: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        openerRef.current =
          typeof document !== "undefined" && document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        wasOpenRef.current = true;
      }
      ensureGlobalEscapeListener();
      const id = nextLayerId++;
      const entry: DismissEntry = { id, onClose: () => onCloseRef.current() };
      activeLayerStack.push(entry);
      return () => {
        const idx = activeLayerStack.findIndex((item) => item.id === id);
        if (idx >= 0) activeLayerStack.splice(idx, 1);
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && typeof document !== "undefined" && document.contains(opener)) {
        window.requestAnimationFrame(() => {
          try {
            if (document.contains(opener)) opener.focus();
          } catch {
            // ignore non-focusable element
          }
        });
      }
    }
    return undefined;
  }, [open]);
}
