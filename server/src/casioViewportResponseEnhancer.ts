// Bổ sung CSS co khít tỷ lệ thân máy Casio 580 (375/760) & 880 (506/1059) theo chiều cao thực của iframe (100vh)
// và bật thanh cuộn luôn nổi cho chế độ Phóng to — áp dụng trực tiếp lúc trả phản hồi HTML của /casio-proxy/*
// nên có hiệu lực NGAY LẬP TỨC kể cả với tệp HTML đã lưu đệm trên ổ đĩa máy chủ.

export const CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID = "ht-casio-fit-v2-fix";

export const CASIO_IFRAME_FIT_AND_SCROLLBAR_STYLE = `<style id="${CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID}">
  /* Chế độ Trọn máy (ht-mode-fit): tự động co kích thước layout theo min(chiều rộng, chiều cao thực * tỷ lệ vỏ máy)
     để hiển thị trọn vẹn 100% từ màn hình LCD tới hàng phím đáy (1 2 3 + - và 0 . x10^x Ans =) mà không bị cắt lẹm! */
  html.ht-mode-fit,
  html.ht-mode-fit body {
    height: 100% !important;
    max-height: 100% !important;
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  html.ht-mode-fit .app-shell,
  html.ht-mode-fit main.app-shell,
  html.ht-mode-fit #device-stage,
  html.ht-mode-fit .device-stage {
    position: relative !important;
    inset: auto !important;
    width: 100% !important;
    height: 100% !important;
    min-height: 0 !important;
    max-height: 100% !important;
    padding: 4px 6px !important;
    box-sizing: border-box !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    overflow: hidden !important;
  }
  html.ht-mode-fit .calculator {
    width: min(100%, 400px, calc((100vh - 12px) * 375 / 760)) !important;
    height: auto !important;
    max-height: calc(100vh - 12px) !important;
    aspect-ratio: 375 / 760 !important;
    transform: none !important;
    margin: 0 auto !important;
  }
  html.ht-mode-fit .device {
    width: min(100%, 380px, calc((100vh - 12px) * 506 / 1059)) !important;
    height: auto !important;
    max-height: calc(100vh - 12px) !important;
    aspect-ratio: 506 / 1059 !important;
    transform: none !important;
    margin: 0 auto !important;
  }

  /* Chế độ Phóng to (ht-mode-scroll): luôn hiển thị rõ thanh cuộn dọc ngay cạnh thân máy */
  html.ht-mode-scroll,
  html.ht-mode-scroll body {
    scrollbar-width: auto !important;
    scrollbar-color: rgba(71, 85, 105, 0.72) rgba(148, 163, 184, 0.22);
  }
  html.ht-mode-scroll::-webkit-scrollbar,
  html.ht-mode-scroll body::-webkit-scrollbar {
    display: block !important;
    width: 12px !important;
  }
  html.ht-mode-scroll::-webkit-scrollbar-track,
  html.ht-mode-scroll body::-webkit-scrollbar-track {
    background: rgba(148, 163, 184, 0.22) !important;
  }
  html.ht-mode-scroll::-webkit-scrollbar-thumb,
  html.ht-mode-scroll body::-webkit-scrollbar-thumb {
    background-color: rgba(71, 85, 105, 0.7) !important;
    border-radius: 999px !important;
    border: 2px solid transparent !important;
    background-clip: content-box !important;
  }
  html.ht-mode-scroll::-webkit-scrollbar-thumb:hover,
  html.ht-mode-scroll body::-webkit-scrollbar-thumb:hover {
    background-color: #0b6b4f !important;
    border: 2px solid transparent !important;
    background-clip: content-box !important;
  }
</style>`;

export function injectCasioFitAndScrollbarHtml(html: string): string {
  if (!html || html.includes(CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID)) {
    return html;
  }
  const closeBodyIdx = html.lastIndexOf("</body>");
  if (closeBodyIdx !== -1) {
    return `${html.slice(0, closeBodyIdx)}\n${CASIO_IFRAME_FIT_AND_SCROLLBAR_STYLE}\n${html.slice(closeBodyIdx)}`;
  }
  return `${html}\n${CASIO_IFRAME_FIT_AND_SCROLLBAR_STYLE}\n`;
}

export async function enhanceCasioProxyHtmlResponse(res: Response): Promise<Response> {
  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.includes("text/html")) {
    return res;
  }
  const originalHtml = await res.text();
  const patchedHtml = injectCasioFitAndScrollbarHtml(originalHtml);
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.set("cache-control", "no-cache");
  return new Response(patchedHtml, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
