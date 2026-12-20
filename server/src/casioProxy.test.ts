import { describe, expect, test } from "bun:test";
import {
  handleCasioProxyRequest,
  isNoOpCasioScriptPath,
  normalizeCasioRelPath,
  rewriteCasioIndexHtml,
} from "./casioProxy";
import { isCasioEmulatorVisible } from "./complianceService";

describe("casioProxy", () => {
  test("chuyển hướng 301 khi thiếu dấu gạch chéo cuối", async () => {
    const req580 = new Request("https://hocgihocdi.online/casio-proxy/580");
    const res580 = await handleCasioProxyRequest(req580, new URL(req580.url), process.cwd());
    expect(res580.status).toBe(301);
    expect(res580.headers.get("location")).toBe("/casio-proxy/580/");
    expect(res580.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");

    const req880 = new Request("https://hocgihocdi.online/casio-proxy/880?v=1");
    const res880 = await handleCasioProxyRequest(req880, new URL(req880.url), process.cwd());
    expect(res880.status).toBe(301);
    expect(res880.headers.get("location")).toBe("/casio-proxy/880/?v=1");
    expect(res880.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
  });

  test("trả HTTP 200 no-op cho sw.js và .netlify/scripts/*", async () => {
    expect(isNoOpCasioScriptPath("sw.js")).toBe(true);
    expect(isNoOpCasioScriptPath(".netlify/scripts/rum.js")).toBe(true);

    const req = new Request("https://hocgihocdi.online/casio-proxy/580/sw.js");
    const res = await handleCasioProxyRequest(req, new URL(req.url), process.cwd());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/javascript");
    expect(res.headers.get("x-frame-options")).toBeNull();
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
  });

  test("chống path traversal", () => {
    expect(normalizeCasioRelPath("../secret")).toBeNull();
    expect(normalizeCasioRelPath("assets/device-face.svg")).toBe("assets/device-face.svg");
    expect(normalizeCasioRelPath("")).toBe("index.html");
  });

  test("viết lại index.html: xóa telemetry Netlify, chèn <base>, mở khóa bitex-export-origins", () => {
    const sample = `<!doctype html><html><head>
      <meta charset="utf-8" />
      <meta name="bitex-export-origins" content="" />
      <script src="/.netlify/scripts/telemetry.js"></script>
    </head><body></body></html>`;
    const out = rewriteCasioIndexHtml(sample, "880", "https://staging.hocgihocdi.online");
    expect(out).not.toContain(".netlify/scripts/");
    expect(out).toContain('<base href="/casio-proxy/880/" />');
    expect(out).toContain("https://hocgihocdi.online");
    expect(out).toContain("https://staging.hocgihocdi.online");
    expect(out).toContain("http://localhost:5173");
    expect(out).toContain("http://localhost:3000");
    // bitex-export-origins phải ngăn cách bằng dấu cách, tuyệt đối không dùng dấu phẩy
    const metaMatch = out.match(/<meta name="bitex-export-origins" content="([^"]+)"/);
    expect(metaMatch?.[1]).toBeDefined();
    expect(metaMatch?.[1]).not.toContain(",");
    expect(out).toContain(".app-toolbar, #install-shortcut, #app-menu-button, #utility-dialog");
    expect(out).toContain("overflow-y: auto !important");
    expect(out).toContain("overscroll-behavior: contain !important");
    expect(out).toContain("--device-width: calc(340px * var(--hg-zoom, 1)) !important");
    expect(out).toContain("ht-mini-lcd");
    expect(out).toContain("MutationObserver");
    expect(out).toContain("window.scrollBy");
    expect(out).toContain("setViewMode");
    // Vá lỗi regex mất chữ 's' (sin, cos, Ans) trên Gương Mini-LCD & nhãn tiếng Việt thân thiện
    expect(out).not.toContain("/s+/g");
    expect(out).toContain("[ \\t\\r\\n]+");
    expect(out).toContain("↑ Lên màn hình");
    expect(out).not.toContain("↑ Đỉnh LCD");
  });

  test("công tắc Casio tách độc lập hoàn toàn với chế độ duyệt Bộ Công Thương", () => {
    expect(isCasioEmulatorVisible({ enableCasioEmulator: true })).toBe(true);
    expect(isCasioEmulatorVisible({ enableCasioEmulator: false })).toBe(false);
  });

  test("cảm ứng V2 trên casioProxy: ăn phím lệch nhãn sin⁻¹/ln/tan + lăn tay 9px, chặn nhảy 2 số Android WebView và giữ đủ 99 khi bấm 2 lần thật", () => {
    const sample = `<!doctype html><html><head></head><body></body></html>`;
    const out = rewriteCasioIndexHtml(sample, "580", "https://hocgihocdi.online");
    expect(out).toContain("touch-action: none !important;");
    expect(out).toContain("touch-action: pan-y !important;");
    expect(out).toContain("top: -38%;");
    expect(out).toContain("installHtCasioTouchFixV2");

    const scriptMatch = out.match(/<script id="ht-casio-patch-script">([\s\S]*?)<\/script>/);
    expect(scriptMatch?.[1]).toBeTruthy();

    // Tạo DOM giả lập gọn nhẹ với đồng hồ performance.now() kiểm soát được
    let fakeNow = 1000;
    const winListeners = new Map<string, Array<(ev: any) => void>>();
    const docListeners = new Map<string, Array<(ev: any) => void>>();
    const addListener = (map: Map<string, Array<(ev: any) => void>>, type: string, fn: (ev: any) => void) => {
      const list = map.get(type) ?? [];
      list.push(fn);
      map.set(type, list);
    };

    const pressedDigits: string[] = [];
    const makeKey = (name: string, rect: { left: number; top: number; width: number; height: number }) => {
      const classes = new Set<string>(["key"]);
      const el: any = {
        name,
        style: {},
        classList: {
          add: (c: string) => classes.add(c),
          remove: (c: string) => classes.delete(c),
          contains: (c: string) => classes.has(c),
          toggle: (c: string, force?: boolean) => {
            if (force === undefined) {
              if (classes.has(c)) classes.delete(c);
              else classes.add(c);
            } else if (force) classes.add(c);
            else classes.delete(c);
          },
        },
        getBoundingClientRect: () => ({
          left: rect.left,
          top: rect.top,
          right: rect.left + rect.width,
          bottom: rect.top + rect.height,
          width: rect.width,
          height: rect.height,
        }),
        closest: (sel: string) => (sel.includes(".key") ? el : null),
        click: () => {
          const ev = makeEvent("click", {
            target: el,
            isTrusted: false,
            pointerType: "",
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
          });
          dispatchTo(winListeners, ev);
          if (!ev._stopped) {
            dispatchTo(docListeners, ev);
          }
          if (!ev._stopped && !ev._prevented) {
            pressedDigits.push(name);
          }
        },
      };
      return el;
    };

    const keySin = makeKey("sin", { left: 100, top: 200, width: 34, height: 18 });
    const keyLn = makeKey("ln", { left: 140, top: 200, width: 34, height: 18 });
    const keyTan = makeKey("tan", { left: 180, top: 200, width: 34, height: 18 });
    const key9 = makeKey("9", { left: 180, top: 320, width: 42, height: 28 });
    const allKeys = [keySin, keyLn, keyTan, key9];

    const keypadEl: any = {
      contains: (node: any) => allKeys.includes(node),
      querySelectorAll: () => allKeys,
      closest: () => null,
    };
    const rootClasses = new Set<string>(["ht-mode-fit"]);
    const fakeDocument: any = {
      readyState: "complete",
      documentElement: {
        style: { setProperty: () => {} },
        classList: {
          contains: (c: string) => rootClasses.has(c),
          toggle: (c: string, force?: boolean) => {
            if (force) rootClasses.add(c);
            else rootClasses.delete(c);
          },
        },
      },
      body: {
        firstChild: null,
        classList: { add: () => {}, remove: () => {} },
        insertBefore: (node: any) => {
          node.parentNode = fakeDocument.body;
        },
      },
      createElement: () => ({
        id: "",
        type: "",
        textContent: "",
        style: {},
        classList: { toggle: () => {}, contains: () => false },
        setAttribute: () => {},
        appendChild: () => {},
        addEventListener: () => {},
      }),
      getElementById: (id: string) => (id === "keypad" ? keypadEl : null),
      querySelector: (sel: string) => (sel === ".keypad" ? keypadEl : null),
      addEventListener: (type: string, fn: (ev: any) => void) => addListener(docListeners, type, fn),
    };
    const fakeWindow: any = {
      innerWidth: 360,
      innerHeight: 640,
      scrollY: 0,
      parent: null,
      scrollTo: () => {},
      scrollBy: () => {},
      dispatchEvent: () => {},
      addEventListener: (type: string, fn: (ev: any) => void) => addListener(winListeners, type, fn),
    };
    fakeWindow.parent = fakeWindow;

    function makeEvent(type: string, props: Record<string, any>) {
      const ev: any = {
        type,
        _prevented: false,
        _stopped: false,
        preventDefault() {
          this._prevented = true;
        },
        stopImmediatePropagation() {
          this._stopped = true;
        },
        ...props,
      };
      return ev;
    }

    function dispatchTo(map: Map<string, Array<(ev: any) => void>>, ev: any) {
      for (const fn of map.get(ev.type) ?? []) {
        if (ev._stopped) break;
        fn(ev);
      }
    }

    const scriptCode = scriptMatch?.[1] ?? "";
    expect(scriptCode.length).toBeGreaterThan(0);
    const runner = new Function(
      "window",
      "document",
      "performance",
      "setTimeout",
      "requestAnimationFrame",
      "Event",
      scriptCode,
    );
    runner(
      fakeWindow,
      fakeDocument,
      { now: () => fakeNow },
      () => 0,
      () => 0,
      class FakeEvent {
        constructor(public type: string) {}
      },
    );

    // 1) Chạm lệch vào vùng nhãn phụ sin^-1 / ln / tan (trên mặt phím 5px) + lăn tay +9px vẫn ăn phím
    for (const [labelKey, x] of [
      [keySin, 117],
      [keyLn, 157],
      [keyTan, 197],
    ] as const) {
      fakeNow += 50;
      dispatchTo(
        winListeners,
        makeEvent("pointerdown", {
          pointerId: 1,
          pointerType: "touch",
          clientX: x,
          clientY: 195, // 5px phía trên top=200 (vùng in nhãn sin^-1 / e^x / tan^-1)
          target: keypadEl,
        }),
      );
      fakeNow += 20;
      dispatchTo(
        winListeners,
        makeEvent("pointermove", {
          pointerId: 1,
          pointerType: "touch",
          clientX: x + 4,
          clientY: 204, // lăn ngón tay +9px
          target: labelKey,
        }),
      );
      fakeNow += 20;
      dispatchTo(
        winListeners,
        makeEvent("pointerup", {
          pointerId: 1,
          pointerType: "touch",
          clientX: x + 4,
          clientY: 204,
          target: labelKey,
        }),
      );
    }
    expect(pressedDigits).toEqual(["sin", "ln", "tan"]);

    // 2) Chạm 1 lần phím 9 + Android WebView bắn kèm MouseEvent('click') trusted pointerType='mouse' -> chỉ ra ĐÚNG 1 số '9'
    pressedDigits.length = 0;
    fakeNow += 120;
    dispatchTo(
      winListeners,
      makeEvent("pointerdown", {
        pointerId: 2,
        pointerType: "touch",
        clientX: 200,
        clientY: 334,
        target: key9,
      }),
    );
    fakeNow += 35;
    dispatchTo(
      winListeners,
      makeEvent("pointerup", {
        pointerId: 2,
        pointerType: "touch",
        clientX: 200,
        clientY: 334,
        target: key9,
      }),
    );
    fakeNow += 18;
    const ghostClick = makeEvent("click", {
      target: key9,
      isTrusted: true,
      pointerType: "mouse",
      clientX: 200,
      clientY: 334,
    });
    dispatchTo(winListeners, ghostClick);
    if (!ghostClick._stopped && !ghostClick._prevented) {
      pressedDigits.push("9");
    }
    expect(ghostClick._prevented).toBe(true);
    expect(ghostClick._stopped).toBe(true);
    expect(pressedDigits.join("")).toBe("9");

    // 3) 2 chu kỳ chạm thật liên tiếp vẫn ra đủ '99'
    pressedDigits.length = 0;
    for (let tap = 0; tap < 2; tap++) {
      fakeNow += 120;
      dispatchTo(
        winListeners,
        makeEvent("pointerdown", {
          pointerId: 10 + tap,
          pointerType: "touch",
          clientX: 200,
          clientY: 334,
          target: key9,
        }),
      );
      fakeNow += 30;
      dispatchTo(
        winListeners,
        makeEvent("pointerup", {
          pointerId: 10 + tap,
          pointerType: "touch",
          clientX: 200,
          clientY: 334,
          target: key9,
        }),
      );
    }
    expect(pressedDigits.join("")).toBe("99");
  });
});
