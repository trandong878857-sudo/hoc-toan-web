import type { CasioModel } from "./CasioDrawer";
import type { ShareFrameKind } from "./ShareFrameButton";

const RETURN_TO_STORAGE_KEY = "ht-share-return-to";

export type SharedFrameRouteKind = ShareFrameKind | "khoa-hoc";

export interface ParsedSharedFrameRoute {
  type: SharedFrameRouteKind;
  slug: string;
  calc?: CasioModel;
}

/** W7-3 (A3): Feature flag FF_COURSE_SHARE_V105 mặc định BẬT (tắt nếu đặt localStorage = "0"). */
export function isCourseShareEnabledClientW7(): boolean {
  if (typeof window === "undefined") return true;
  try {
    if (window.localStorage?.getItem("FF_COURSE_SHARE_V105") === "0") return false;
  } catch {}
  return true;
}

export function slugifyCourseShareTitle(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

export function buildCourseSharePath(courseId: number, title: string): string {
  const s = slugifyCourseShareTitle(title) || "khoa-hoc";
  return `/s/khoa-hoc/${courseId}-${s}`;
}

export function parseSharedFrameRoute(pathname: string, search = ""): ParsedSharedFrameRoute | null {
  const clean = pathname.replace(/\/+$/, "");
  const m = /^\/s\/(casio|cau-hoi|kien-thuc|khoa-hoc)\/([^/?#]+)$/.exec(clean);
  if (!m) return null;
  if (m[1] === "khoa-hoc" && !isCourseShareEnabledClientW7()) return null;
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
  return { type: m[1] as SharedFrameRouteKind, slug: slug.trim(), calc };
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
