import type { CasioModel } from "./CasioDrawer";
import type { ShareFrameKind } from "./ShareFrameButton";

const RETURN_TO_STORAGE_KEY = "ht-share-return-to";

export interface ParsedSharedFrameRoute {
  type: ShareFrameKind;
  slug: string;
  calc?: CasioModel;
}

export function parseSharedFrameRoute(pathname: string, search = ""): ParsedSharedFrameRoute | null {
  const clean = pathname.replace(/\/+$/, "");
  const m = /^\/s\/(casio|cau-hoi|kien-thuc)\/([^/?#]+)$/.exec(clean);
  if (!m) return null;
  let slug = m[2] ?? "";
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return null;
  }
  if (!slug.trim()) return null;
  let calc: CasioModel | undefined;
  try {
    const params = new URLSearchParams(search);
    const rawCalc = params.get("calc");
    if (rawCalc === "580" || rawCalc === "880") calc = rawCalc;
  } catch {
    // ignore
  }
  return { type: m[1] as ShareFrameKind, slug: slug.trim(), calc };
}

export function saveShareReturnTo(path: string): void {
  try {
    if (path.startsWith("/s/")) {
      window.sessionStorage.setItem(RETURN_TO_STORAGE_KEY, path);
    }
  } catch {
    // ignore
  }
}

export function consumeShareReturnTo(): string | null {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get("returnTo");
    const saved = fromQuery || window.sessionStorage.getItem(RETURN_TO_STORAGE_KEY);
    if (saved && saved.startsWith("/s/")) {
      window.sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
      return saved;
    }
  } catch {
    // ignore
  }
  return null;
}
