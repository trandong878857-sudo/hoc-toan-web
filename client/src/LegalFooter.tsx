import { useQuery } from "@tanstack/react-query";
import { api, type PublicComplianceConfig } from "./api";

export const REVIEW_BLOCK_FALLBACK_MESSAGE =
  "Hệ thống thanh toán trực tuyến đang tạm khóa thu phí trong thời gian chờ cơ quan nhà nước xác nhận hồ sơ Thông báo nền tảng thương mại điện tử. Quý thầy cô và học sinh hiện sử dụng miễn phí hệ thống.";

export const HIDDEN_BLOCK_FALLBACK_MESSAGE =
  "Nền tảng hiện đang mở phục vụ học tập miễn phí, chưa triển khai thu phí dịch vụ.";

export type LegalPolicySlug =
  | "bao-mat-du-lieu"
  | "dieu-khoan-giao-dich"
  | "thanh-toan"
  | "hoan-tien-huy-goi"
  | "giai-quyet-khieu-nai";

export const LEGAL_POLICY_LINKS: ReadonlyArray<{
  slug: LegalPolicySlug;
  href: string;
  label: string;
  shortLabel: string;
}> = [
  {
    slug: "bao-mat-du-lieu",
    href: "/chinh-sach/bao-mat-du-lieu",
    label: "Chính sách bảo mật & Bảo vệ dữ liệu cá nhân",
    shortLabel: "Bảo mật dữ liệu",
  },
  {
    slug: "dieu-khoan-giao-dich",
    href: "/chinh-sach/dieu-khoan-giao-dich",
    label: "Điều khoản sử dụng & Điều kiện giao dịch chung",
    shortLabel: "Điều khoản giao dịch",
  },
  {
    slug: "thanh-toan",
    href: "/chinh-sach/thanh-toan",
    label: "Chính sách thanh toán",
    shortLabel: "Thanh toán",
  },
  {
    slug: "hoan-tien-huy-goi",
    href: "/chinh-sach/hoan-tien-huy-goi",
    label: "Cung cấp dịch vụ, Chấm dứt & Hoàn tiền",
    shortLabel: "Hoàn tiền & hủy gói",
  },
  {
    slug: "giai-quyet-khieu-nai",
    href: "/chinh-sach/giai-quyet-khieu-nai",
    label: "Tiếp nhận & Giải quyết khiếu nại",
    shortLabel: "Giải quyết khiếu nại",
  },
];

export function usePublicComplianceConfig() {
  return useQuery<PublicComplianceConfig>({
    queryKey: ["public-compliance-config"],
    queryFn: () => api.getPublicComplianceConfig({}),
    staleTime: 60_000,
    retry: false,
  });
}

export function isValidBctProfileUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (host === "online.gov.vn" || host === "www.online.gov.vn")
    );
  } catch {
    return false;
  }
}

/**
 * Ô tích chọn đồng ý Chính sách bảo vệ dữ liệu cá nhân và Điều khoản giao dịch.
 * Luôn KHÔNG tích sẵn mặc định (checked = false) theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15.
 */
export function PersonalDataConsentCheckbox({
  checked,
  onChange,
  id,
  className = "",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  className?: string;
}) {
  return (
    <label className={`checkbox-row terms-consent legal-consent-box${className ? ` ${className}` : ""}`} htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        required
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        Tôi đã đọc và đồng ý với{" "}
        <a href="/chinh-sach/bao-mat-du-lieu" target="_blank" rel="noopener noreferrer">
          Chính sách bảo vệ dữ liệu cá nhân
        </a>{" "}
        và{" "}
        <a href="/chinh-sach/dieu-khoan-giao-dich" target="_blank" rel="noopener noreferrer">
          Điều khoản giao dịch
        </a>{" "}
        của nền tảng.{" "}
        <span className="required-mark" aria-hidden="true">*</span>
        <span className="sr-only">(bắt buộc)</span>
      </span>
    </label>
  );
}

/**
 * Chân trang pháp lý cố định chuẩn Bộ Công Thương — lấy động 100% thông tin pháp nhân
 * từ getPublicComplianceConfig, tự ẩn link /bang-gia khi commerceMode === "hidden",
 * và tuyệt đối không hiển thị logo Bộ Công Thương giả/mẫu khi bctVerified === false.
 */
export function LegalFooter({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
}) {
  const compliance = usePublicComplianceConfig();
  const cfg = compliance.data;

  const legalNameUpper = (cfg?.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  const entityType = cfg?.entityType || "Hộ kinh doanh";
  const regNo = cfg?.registrationNumber?.trim() || "";
  const taxCode = cfg?.taxCode?.trim() || "";
  const issueDate = cfg?.issueDate?.trim() || "";
  const issuedBy = cfg?.issuedBy?.trim() || "";
  const address = cfg?.registeredAddress?.trim() || "";
  const repName = cfg?.representativeName?.trim() || "";
  const repTitle = cfg?.representativeTitle?.trim() || "Chủ hộ kinh doanh";
  const phone = cfg?.contactPhone?.trim() || "";
  const email = cfg?.contactEmail?.trim() || "";
  const hosting = cfg?.hostingDisclosure?.trim() || "Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare";
  const showPricingLink = (cfg?.commerceMode ?? "review") !== "hidden";

  const showBctCustom = Boolean(cfg?.bctVerified && cfg?.bctCustomHtml?.trim());
  const showBctLinkBadge = Boolean(
    !showBctCustom && cfg?.bctVerified && isValidBctProfileUrl(cfg?.bctProfileUrl ?? ""),
  );

  // W6-5 (R41-058): Điều hướng nội bộ Mặt tiền qua SPA history.pushState (giữ nguyên Ctrl/Cmd+Click mở tab mới).
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (onNavigate) {
      onNavigate(path);
      return;
    }
    try {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
      if (root) root.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    } catch {
      window.location.assign(path);
    }
  };

  return (
    <footer className="legal-footer" aria-label="Thông tin pháp lý và liên kết chính sách">
      <div className="legal-footer-inner">
        <div className="legal-footer-grid">
          {/* Cột 1: 6 thông tin pháp nhân công khai */}
          <div className="legal-footer-entity">
            <div className="legal-footer-brand-row">
              <span className="legal-footer-mark" aria-hidden="true">∑</span>
              <div>
                <strong className="legal-footer-legal-name">{legalNameUpper}</strong>
                <span className="legal-footer-entity-sub">
                  Đơn vị chủ quản nền tảng học tập trực tuyến Học Gì Học Đi (hocgihocdi.online) · Loại hình: {entityType}
                </span>
              </div>
            </div>

            <dl className="legal-footer-facts">
              <div>
                <dt>Giấy chứng nhận ĐKKD &amp; MST:</dt>
                <dd>
                  {regNo || taxCode || issueDate || issuedBy ? (
                    <>
                      {regNo ? `Số ĐKKD: ${regNo}` : null}
                      {regNo && taxCode ? " · " : null}
                      {taxCode ? `Mã số thuế: ${taxCode}` : null}
                      {(regNo || taxCode) && issueDate ? " · " : null}
                      {issueDate ? `Ngày cấp: ${issueDate}` : null}
                      {(regNo || taxCode || issueDate) && issuedBy ? " · " : null}
                      {issuedBy ? `Nơi cấp: ${issuedBy}` : null}
                    </>
                  ) : (
                    "Đang cập nhật theo Giấy chứng nhận đăng ký kinh doanh"
                  )}
                </dd>
              </div>
              <div>
                <dt>Địa chỉ trụ sở ĐKKD:</dt>
                <dd>{address || "Đang cập nhật theo Giấy chứng nhận đăng ký kinh doanh"}</dd>
              </div>
              <div>
                <dt>Người chịu trách nhiệm quản lý:</dt>
                <dd>
                  {repName ? `${repName}${repTitle ? ` (${repTitle})` : ""}` : `Đang cập nhật (${repTitle})`}
                </dd>
              </div>
              <div>
                <dt>Điện thoại hỗ trợ:</dt>
                <dd>
                  {phone ? (
                    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>
                  ) : (
                    "Đang cập nhật"
                  )}
                </dd>
              </div>
              <div>
                <dt>Email hỗ trợ &amp; khiếu nại:</dt>
                <dd>
                  {email ? <a href={`mailto:${email}`}>{email}</a> : "Đang cập nhật"}
                </dd>
              </div>
              <div>
                <dt>Hạ tầng lưu trữ:</dt>
                <dd>{hosting}</dd>
              </div>
            </dl>
          </div>

          {/* Cột 2: Liên kết trực tiếp Bảng giá & 5 trang Chính sách */}
          <nav className="legal-footer-nav" aria-label="Bảng giá và chính sách pháp lý">
            <h3>Chính sách &amp; Quy định</h3>
            <ul>
              {showPricingLink ? (
                <li>
                  <a href="/bang-gia" onClick={(e) => handleLinkClick(e, "/bang-gia")}>
                    Bảng giá dịch vụ công khai
                  </a>
                </li>
              ) : null}
              {LEGAL_POLICY_LINKS.map((item) => (
                <li key={item.slug}>
                  <a href={item.href} onClick={(e) => handleLinkClick(e, item.href)}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>

            {/* Chỉ hiển thị biểu tượng xác nhận BCT khi đã duyệt thật và có link online.gov.vn hợp lệ */}
            {showBctCustom ? (
              <div
                className="legal-footer-bct"
                dangerouslySetInnerHTML={{ __html: cfg!.bctCustomHtml }}
              />
            ) : showBctLinkBadge ? (
              <div className="legal-footer-bct">
                <a
                  href={cfg!.bctProfileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="legal-bct-verified-link"
                >
                  <span aria-hidden="true">✓</span>
                  <span>Đã thông báo Bộ Công Thương (online.gov.vn)</span>
                </a>
              </div>
            ) : null}
          </nav>
        </div>

        <div className="legal-footer-bottom">
          <span>
            © {new Date().getFullYear()} {legalNameUpper}. Nền tảng phần mềm hỗ trợ tự học &amp; học liệu số Toán THPT / ĐGNL (không phải cơ sở cấp văn bằng, chứng chỉ quốc gia).
          </span>
        </div>
      </div>
    </footer>
  );
}


if (typeof document !== "undefined" && !document.getElementById("ht-v34-legal-topbar-pad")) {
  const st = document.createElement("style");
  st.id = "ht-v34-legal-topbar-pad";
  st.textContent = `
    .legal-page-header, .pricing-topbar, .compliance-topbar { padding-right: 64px !important; }
  `;
  document.head.appendChild(st);
}
