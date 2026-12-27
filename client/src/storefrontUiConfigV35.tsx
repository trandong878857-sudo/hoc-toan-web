// W6-1 (R41-050..052): Tách các hook & trang chính sách nhẹ khỏi AdminSovereignStudioV35 (2.900 dòng)
// để AdminSovereignStudioV35 có thể code-split hoàn toàn qua lazyWithChunkRecovery.
import { useEffect, useState, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CheckoutUiClientV36 } from "./CheckoutSepayV34";

export interface StorefrontUiConfigClientV35 {
  announcementEnabled: boolean;
  announcementText: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  stat1Num: string;
  stat1Label: string;
  stat2Num: string;
  stat2Label: string;
  stat3Num: string;
  stat3Label: string;
  stat4Num: string;
  stat4Label: string;
  examShelfTitle: string;
  examShelfDesc: string;
  sgkShelfTitle: string;
  sgkShelfDesc: string;
  comboShelfTitle: string;
  comboShelfDesc: string;
  disableStudentAiUi: boolean;
  checkoutUi?: CheckoutUiClientV36;
  customTextMap?: Record<string, string>;
  policyOverrides?: Record<string, string>;
  customCss?: string;
}

export const POLICY_PAGE_CATALOG_V36: Array<{ slug: string; label: string }> = [
  { slug: "dieu-khoan-giao-dich", label: "1. Điều khoản giao dịch chung (/chinh-sach/dieu-khoan-giao-dich)" },
  { slug: "thanh-toan", label: "2. Chính sách thanh toán & kích hoạt (/chinh-sach/thanh-toan)" },
  { slug: "hoan-tien-huy-goi", label: "3. Chính sách đổi gói & hoàn tiền (/chinh-sach/hoan-tien-huy-goi)" },
  { slug: "bao-ve-du-lieu-ca-nhan", label: "4. Chính sách bảo vệ dữ liệu cá nhân (/chinh-sach/bao-ve-du-lieu-ca-nhan)" },
  { slug: "giai-quyet-khieu-nai", label: "5. Quy trình tiếp nhận & giải quyết khiếu nại (/chinh-sach/giai-quyet-khieu-nai)" },
];

const originalLeafTextMapV36 = new WeakMap<Text, string>();
const lastAppliedLeafTextMapV36 = new WeakMap<Text, string>();

function applyCustomTextMapSafelyToDomV36(map: Record<string, string> | undefined): void {
  if (typeof document === "undefined" || !document.body) return;
  const entries = map ? Object.entries(map).filter(([k, v]) => k.trim().length > 0 && k !== v) : [];
  const exactLookup = new Map<string, string>(entries);

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    const curNode = node;
    node = walker.nextNode() as Text | null;

    const parent = curNode.parentElement;
    if (!parent) continue;
    const tag = parent.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEXTAREA" || tag === "INPUT" || tag === "CODE" || tag === "PRE") {
      continue;
    }
    if (parent.closest("[data-ht-admin-no-replace='1'], .katex, .katex-html, .katex-mathml, .MathJax, mjx-container")) {
      continue;
    }

    const currentVal = curNode.nodeValue ?? "";
    if (!originalLeafTextMapV36.has(curNode)) {
      if (!currentVal.trim()) continue;
      originalLeafTextMapV36.set(curNode, currentVal);
    }

    const lastApplied = lastAppliedLeafTextMapV36.get(curNode);
    if (lastApplied !== undefined && currentVal !== lastApplied) {
      originalLeafTextMapV36.set(curNode, currentVal);
      lastAppliedLeafTextMapV36.delete(curNode);
    }

    const origVal = originalLeafTextMapV36.get(curNode) ?? currentVal;
    const trimmedOrig = origVal.trim();
    if (!trimmedOrig) continue;

    let nextVal = origVal;
    const exactHit = exactLookup.get(trimmedOrig);
    if (exactHit !== undefined) {
      nextVal = origVal.replace(trimmedOrig, exactHit);
    } else if (entries.length > 0) {
      for (const [fromText, toText] of entries) {
        if (fromText.length >= 6 && nextVal.includes(fromText)) {
          nextVal = nextVal.split(fromText).join(toText);
        }
      }
    }

    if (nextVal !== origVal) {
      if (curNode.nodeValue !== nextVal) {
        curNode.nodeValue = nextVal;
      }
      lastAppliedLeafTextMapV36.set(curNode, nextVal);
    } else if (lastApplied !== undefined && curNode.nodeValue === lastApplied) {
      curNode.nodeValue = origVal;
      lastAppliedLeafTextMapV36.delete(curNode);
    }
  }
}

export function lookupOriginalLeafTextForElementV36(el: HTMLElement): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n = walker.nextNode() as Text | null;
  while (n) {
    const orig = (originalLeafTextMapV36.get(n) ?? n.nodeValue ?? "").trim();
    if (orig.length >= 2) return orig;
    n = walker.nextNode() as Text | null;
  }
  return (el.innerText || "").trim();
}

if (typeof document !== "undefined" && !document.getElementById("ht-v37-katex-uppercase-guard")) {
  const st = document.createElement("style");
  st.id = "ht-v37-katex-uppercase-guard";
  st.textContent = `
    .katex, .katex * {
      text-transform: none !important;
      letter-spacing: normal !important;
    }
  `;
  document.head.appendChild(st);
}

export function useStorefrontUiConfigV35() {
  const q = useQuery({
    queryKey: ["showroom-ui-config-v35"],
    queryFn: async () => {
      const r = await fetch("/api/showroom/ui-config");
      if (!r.ok) return null;
      return (await r.json()) as StorefrontUiConfigClientV35;
    },
    staleTime: 20_000,
  });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const hideAi = Boolean(q.data?.disableStudentAiUi);
    document.documentElement.classList.toggle("ht-v35-no-student-ai", hideAi);
    if (!document.getElementById("ht-v35-no-ai-style")) {
      const st = document.createElement("style");
      st.id = "ht-v35-no-ai-style";
      st.textContent = `
        html.ht-v35-no-student-ai .step-tutor-trigger,
        html.ht-v35-no-student-ai [data-ai-tutor-btn],
        html.ht-v35-no-student-ai .quick-ask-launch { display: none !important; }
      `;
      document.head.appendChild(st);
    }
  }, [q.data?.disableStudentAiUi]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    let customSt = document.getElementById("ht-v36-owner-custom-css") as HTMLStyleElement | null;
    const cssText = (q.data?.customCss ?? "").trim();
    if (cssText) {
      if (!customSt) {
        customSt = document.createElement("style");
        customSt.id = "ht-v36-owner-custom-css";
        document.head.appendChild(customSt);
      }
      customSt.textContent = cssText;
    } else if (customSt) {
      customSt.textContent = "";
    }
  }, [q.data?.customCss]);

  useEffect(() => {
    if (typeof document === "undefined" || !document.body) return;
    const textMap = q.data?.customTextMap;
    applyCustomTextMapSafelyToDomV36(textMap);
    if (!textMap || Object.keys(textMap).length === 0) return;

    let rafId = 0;
    const obs = new MutationObserver(() => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        applyCustomTextMapSafelyToDomV36(textMap);
      });
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [q.data?.customTextMap]);

  return q;
}

export function LegalPolicyPageWithOwnerOverrideV36({
  slug,
  onNavigate,
  FallbackComponent,
}: {
  slug: string;
  onNavigate: (nextPath: string) => void;
  FallbackComponent: ComponentType<{ slug: any; onNavigate: (path: string) => void }>;
}) {
  const uiCfg = useStorefrontUiConfigV35().data;
  const normalizedSlug = slug === "bao-mat-du-lieu" ? "bao-ve-du-lieu-ca-nhan" : slug;
  const customBody = (uiCfg?.policyOverrides?.[normalizedSlug] ?? uiCfg?.policyOverrides?.[slug] ?? "").trim();

  if (!customBody) {
    return <FallbackComponent slug={slug} onNavigate={onNavigate} />;
  }

  const metaTitle =
    POLICY_PAGE_CATALOG_V36.find((p) => p.slug === normalizedSlug)?.label.replace(/^\d+\.\s*/, "").replace(/\s*\(\/.*$/, "") ??
    "Chính sách & Quy định hoạt động";

  return (
    <main style={{ background: "#f8fafc", minHeight: "100vh", padding: "32px 16px 64px", color: "#0f172a" }}>
      <div
        style={{
          maxWidth: 860,
          margin: "0 auto",
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: 20,
          padding: "32px 34px",
          boxShadow: "0 10px 30px rgba(15,23,42,0.05)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <button
            type="button"
            className="secondary"
            style={{ fontSize: 14.5, padding: "8px 16px" }}
            onClick={() => onNavigate("/")}
          >
            ← Quay về Mặt tiền Học Gì Học Đi
          </button>
          <span style={{ fontWeight: 900, color: "#1d4ed8", fontSize: 15 }}>Σ Học Gì Học Đi</span>
        </div>
        <h1 style={{ margin: "0 0 18px", fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.3 }}>
          {metaTitle}
        </h1>
        <div
          style={{
            whiteSpace: "pre-wrap",
            fontSize: 16.5,
            lineHeight: 1.7,
            color: "#1e293b",
          }}
        >
          {customBody}
        </div>
      </div>
    </main>
  );
}

export function useOwnerPendingShowroomOrdersCountV35(enabled = true): number {
  const [pendingCount, setPendingCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch("/api/docx-shuffle/admin/showroom-orders", { credentials: "include" })
      .then(async (r) => (r.ok ? ((await r.json()) as { pendingCount?: number }) : null))
      .then((d) => {
        if (alive && d) setPendingCount(Number(d.pendingCount ?? 0));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);
  return pendingCount;
}
