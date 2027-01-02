const MAX_HANDLED_CATCH_RING_V605 = 200;
const handledCatchRingV605: Array<{ at: number; msg: string }> = [];

export function recordHandledCatchV605(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (handledCatchRingV605.length >= MAX_HANDLED_CATCH_RING_V605) {
    handledCatchRingV605.shift();
  }
  handledCatchRingV605.push({ at: Date.now(), msg: msg.slice(0, 240) });
}

export function getHandledCatchRingSnapshotV605(): Array<{ at: number; msg: string }> {
  return [...handledCatchRingV605];
}

(globalThis as unknown as { __hghdCatchV605?: (e: unknown) => void }).__hghdCatchV605 = recordHandledCatchV605;

export function safeParseJsonV605<T = any>(raw: string, fallback?: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    recordHandledCatchV605(err);
    if (arguments.length >= 2) {
      return fallback as T;
    }
    throw err;
  }
}

export async function fetchWithTimeoutV605(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 25_000,
): Promise<Response> {
  if (init?.signal || typeof AbortController === "undefined") {
    const controllerFallback = typeof AbortController !== "undefined" ? new AbortController() : null;
    const signal = init?.signal ?? controllerFallback?.signal;
    return fetch(input, signal ? { ...init, signal } : init);
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    try {
      controller.abort();
    } catch (err) {
      recordHandledCatchV605(err);
    }
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function scheduleManagedTimeoutV605(fn: (...args: any[]) => void, delayMs: number): () => void {
  let id: ReturnType<typeof globalThis.setTimeout> | null = globalThis.setTimeout(() => {
    id = null;
    fn();
  }, delayMs);
  return () => {
    if (id !== null) {
      globalThis.clearTimeout(id);
      id = null;
    }
  };
}

export function sleepMsV605(delayMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let timer: ReturnType<typeof globalThis.setTimeout> | null = globalThis.setTimeout(() => {
      if (timer !== null) {
        globalThis.clearTimeout(timer);
        timer = null;
      }
      resolve();
    }, delayMs);
  });
}

export function confirmDialogV605(message: string): Promise<boolean> {
  if (typeof document === "undefined" || !document.body) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Xác nhận thao tác");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.48);display:flex;align-items:center;justify-content:center;padding:16px;";
    const box = document.createElement("div");
    box.style.cssText =
      "background:#ffffff;color:#0f172a;max-width:440px;width:100%;border-radius:16px;padding:20px;box-shadow:0 20px 45px rgba(15,23,42,0.22);border:1px solid #cbd5e1;font-family:inherit;";
    const msgEl = document.createElement("p");
    msgEl.textContent = message;
    msgEl.style.cssText = "margin:0 0 16px;font-size:14.5px;line-height:1.55;font-weight:600;color:#0f172a;";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Hủy";
    cancelBtn.style.cssText =
      "padding:8px 14px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-weight:700;cursor:pointer;";
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = "Xác nhận";
    okBtn.style.cssText =
      "padding:8px 16px;border-radius:10px;border:none;background:#0b533d;color:#ffffff;font-weight:800;cursor:pointer;";

    let settled = false;
    const finish = (val: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("keydown", onKey);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      resolve(val);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(false);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        finish(true);
      }
    };
    cancelBtn.addEventListener("click", () => finish(false));
    okBtn.addEventListener("click", () => finish(true));
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) finish(false);
    });
    window.addEventListener("keydown", onKey);
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    box.appendChild(msgEl);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    okBtn.focus();
  });
}

export function promptDialogV605(message: string, defaultValue = ""): Promise<string | null> {
  if (typeof document === "undefined" || !document.body) {
    return Promise.resolve(defaultValue);
  }
  return new Promise<string | null>((resolve) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Nhập thông tin");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.48);display:flex;align-items:center;justify-content:center;padding:16px;";
    const box = document.createElement("div");
    box.style.cssText =
      "background:#ffffff;color:#0f172a;max-width:440px;width:100%;border-radius:16px;padding:20px;box-shadow:0 20px 45px rgba(15,23,42,0.22);border:1px solid #cbd5e1;font-family:inherit;";
    const msgEl = document.createElement("p");
    msgEl.textContent = message;
    msgEl.style.cssText = "margin:0 0 10px;font-size:14.5px;line-height:1.5;font-weight:700;color:#0f172a;";
    const input = document.createElement("input");
    input.type = "text";
    input.value = defaultValue;
    input.style.cssText =
      "width:100%;box-sizing:border-box;padding:9px 12px;margin:0 0 14px;border-radius:10px;border:1px solid #94a3b8;font-size:14px;color:#0f172a;";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Hủy";
    cancelBtn.style.cssText =
      "padding:8px 14px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-weight:700;cursor:pointer;";
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = "Lưu";
    okBtn.style.cssText =
      "padding:8px 16px;border-radius:10px;border:none;background:#0b533d;color:#ffffff;font-weight:800;cursor:pointer;";

    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("keydown", onKey);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      resolve(val);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(null);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        finish(input.value);
      }
    };
    cancelBtn.addEventListener("click", () => finish(null));
    okBtn.addEventListener("click", () => finish(input.value));
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) finish(null);
    });
    window.addEventListener("keydown", onKey);
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    box.appendChild(msgEl);
    box.appendChild(input);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    input.focus();
    input.select();
  });
}
