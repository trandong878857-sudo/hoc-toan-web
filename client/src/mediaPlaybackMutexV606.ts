import { recordHandledCatchV605 } from "./runtimeSafetyV605";

/**
 * Trụ cột 2 (V6.0.6): ExclusiveMediaPlaybackMutex
 * - Tại mọi thời điểm chỉ cho phép tối đa 1 luồng video/audio hoạt động.
 * - Khi có bất kỳ hộp thoại Đánh giá đầu vào / Chẩn đoán / Mini-test nào mở
 *   (`[data-hghd-block-media="true"]` hoặc cờ `overlayLockCount > 0`), tự động pause
 *   mọi thẻ `<video>`/`<audio>` và chặn phát ngầm trên cả Laptop, Galaxy Tab S4, iPad, Android & iOS Safari.
 */
let overlayLockReasons = new Set<string>();
let globalListenersInstalled = false;

export function isWebMediaBlockedByOverlayV606(): boolean {
  if (overlayLockReasons.size > 0) return true;
  if (typeof document !== "undefined") {
    try {
      return Boolean(document.querySelector('[data-hghd-block-media="true"]'));
    } catch (_e) {
      recordHandledCatchV605(_e);
    }
  }
  return false;
}

export function pauseAllActiveWebMediaV606(exceptEl?: HTMLMediaElement | null): void {
  if (typeof document === "undefined") return;
  try {
    const mediaNodes = document.querySelectorAll<HTMLMediaElement>("video, audio");
    mediaNodes.forEach((node) => {
      if (exceptEl && node === exceptEl) return;
      if (!node.paused) {
        try {
          node.pause();
        } catch (_e) {
          recordHandledCatchV605(_e);
        }
      }
    });
    const iframes = document.querySelectorAll<HTMLIFrameElement>("iframe");
    iframes.forEach((frame) => {
      try {
        frame.contentWindow?.postMessage(
          JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
          "*",
        );
        frame.contentWindow?.postMessage(JSON.stringify({ method: "pause" }), "*");
      } catch (_e) {
        recordHandledCatchV605(_e);
      }
    });
  } catch (_err) {
    recordHandledCatchV605(_err);
  }
}

export function setWebMediaOverlayLockV606(lockId: string, locked: boolean): void {
  if (locked) {
    overlayLockReasons.add(lockId);
    pauseAllActiveWebMediaV606(null);
  } else {
    overlayLockReasons.delete(lockId);
  }
}

export function installGlobalWebMediaMutexV606(): void {
  if (globalListenersInstalled || typeof document === "undefined") return;
  globalListenersInstalled = true;
  try {
    document.addEventListener(
      "play",
      (ev: Event) => {
        const target = ev.target;
        if (!(target instanceof HTMLMediaElement)) return;
        if (isWebMediaBlockedByOverlayV606()) {
          try {
            target.pause();
          } catch (_e) {
            recordHandledCatchV605(_e);
          }
          return;
        }
        pauseAllActiveWebMediaV606(target);
      },
      true,
    );
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && isWebMediaBlockedByOverlayV606()) {
        pauseAllActiveWebMediaV606(null);
      }
    });
  } catch (_err) {
    recordHandledCatchV605(_err);
  }
}
