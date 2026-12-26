import { useState, type FormEvent } from "react";
import type { PublicComplianceConfig } from "./api";
import {
  LEGAL_POLICY_LINKS,
  LegalFooter,
  usePublicComplianceConfig,
  type LegalPolicySlug,
} from "./LegalFooter";
import { formatActionError, toast } from "./Toast";

export function parseLegalPolicySlug(pathname: string): LegalPolicySlug | null {
  const clean = pathname.replace(/\/+$/, "");
  if (clean === "/chinh-sach" || clean === "/bao-mat" || clean === "/quyen-rieng-tu") {
    return "bao-mat-du-lieu";
  }
  const match = /^\/chinh-sach\/([a-z0-9-]+)$/i.exec(clean);
  if (!match) return null;
  const candidate = match[1]?.toLowerCase() ?? "";
  if (candidate === "bao-ve-du-lieu-ca-nhan" || candidate === "bao-mat-du-lieu") {
    return "bao-mat-du-lieu";
  }
  const hit = LEGAL_POLICY_LINKS.find((item) => item.slug === candidate);
  return hit ? hit.slug : null;
}

function EntitySummaryBanner({ cfg }: { cfg: PublicComplianceConfig }) {
  const legalNameUpper = (cfg.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  return (
    <aside className="legal-entity-callout" aria-label="Thông tin đơn vị chủ quản">
      <div className="legal-entity-callout-title">
        Chủ quản nền tảng: <strong>{legalNameUpper}</strong> ({cfg.entityType})
      </div>
      <div className="legal-entity-callout-meta">
        <span>
          <b>GPKD / MST:</b>{" "}
          {cfg.registrationNumber || cfg.taxCode
            ? [
                cfg.registrationNumber ? `Số ĐKKD ${cfg.registrationNumber}` : "",
                cfg.taxCode ? `MST ${cfg.taxCode}` : "",
                cfg.issueDate ? `cấp ngày ${cfg.issueDate}` : "",
                cfg.issuedBy ? `tại ${cfg.issuedBy}` : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : "Đang cập nhật theo Giấy chứng nhận ĐKKD"}
        </span>
        <span>
          <b>Trụ sở:</b> {cfg.registeredAddress || "Đang cập nhật theo Giấy chứng nhận ĐKKD"}
        </span>
        <span>
          <b>Người đại diện:</b>{" "}
          {cfg.representativeName
            ? `${cfg.representativeName} (${cfg.representativeTitle || "Đại diện pháp luật"})`
            : `Đang cập nhật (${cfg.representativeTitle || "Chủ hộ kinh doanh"})`}
        </span>
        <span>
          <b>Liên hệ:</b>{" "}
          {cfg.contactPhone ? `ĐT ${cfg.contactPhone}` : "ĐT đang cập nhật"}
          {" · "}
          {cfg.contactEmail ? `Email ${cfg.contactEmail}` : "Email đang cập nhật"}
        </span>
      </div>
    </aside>
  );
}

function PrivacyPolicyContent({ cfg }: { cfg: PublicComplianceConfig }) {
  const legalNameUpper = (cfg.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  return (
    <article className="legal-article">
      <span className="legal-kicker">TUÂN THỦ LUẬT BẢO VỆ DỮ LIỆU CÁ NHÂN 91/2025/QH15</span>
      <h1>Chính sách bảo mật &amp; Bảo vệ dữ liệu cá nhân</h1>
      <p className="legal-lead">
        Chính sách này giải thích rõ cách <b>{legalNameUpper}</b> thu thập, sử dụng, lưu trữ và bảo vệ dữ liệu cá nhân của học sinh, phụ huynh và giáo viên khi sử dụng nền tảng phần mềm học Toán trực tuyến <b>Học Gì Học Đi</b> (<code>hocgihocdi.online</code> và ứng dụng di động đi kèm).
      </p>

      <h2>1. Mục đích và loại dữ liệu cá nhân thu thập</h2>
      <p>
        Chúng tôi chỉ thu thập các nhóm dữ liệu tối thiểu, trực tiếp phục vụ việc vận hành tài khoản, cá nhân hóa lộ trình tự học Toán và đối soát giao dịch hợp pháp:
      </p>
      <ul>
        <li>
          <b>Thông tin định danh tài khoản:</b> Họ và tên, địa chỉ email đăng nhập, mật khẩu (được băm một chiều an toàn, không lưu bản rõ), vai trò người dùng (Học sinh hoặc Giáo viên).
        </li>
        <li>
          <b>Thông tin học tập (tùy chọn hoặc phục vụ lộ trình):</b> Khối lớp (10, 11, 12), tỉnh/thành phố, tên trường học, mục tiêu điểm số, bài học đang theo học trên trường và lịch thi để hệ thống chọn đúng bộ đề phù hợp.
        </li>
        <li>
          <b>Dữ liệu quá trình học tập:</b> Lịch sử làm bài kiểm tra, câu trả lời trắc nghiệm/tự luận, ảnh bài làm học sinh tự tải lên để chấm/hỏi Gia sư AI, tiến độ nắm vững từng chủ đề (mô hình BKT) và các thẻ công thức đã khảo.
        </li>
        <li>
          <b>Dữ liệu giao dịch (khi người dùng chủ động đặt mua gói dịch vụ):</b> Mã đơn hàng, gói dịch vụ đã chọn, số tiền, trạng thái đối soát thanh toán từ ngân hàng/cổng SePay. Hệ thống không lưu mật khẩu ngân hàng hay mã OTP ngân hàng của người dùng.
        </li>
      </ul>

      <h2>2. Phạm vi sử dụng dữ liệu cá nhân</h2>
      <p>Dữ liệu cá nhân được sử dụng nghiêm ngặt trong phạm vi nội bộ nền tảng cho các mục đích sau:</p>
      <ul>
        <li>Xác thực đăng nhập, gửi mã OTP 6 số, khôi phục mật khẩu và bảo vệ an toàn tài khoản.</li>
        <li>Cá nhân hóa lộ trình luyện đề, đề xuất bài ôn đúng khối lớp, gợi ý công thức và hỗ trợ giải đáp bài tập môn Toán THPT / ĐGNL.</li>
        <li>Hiển thị kết quả bài làm của học sinh cho chính giáo viên đã gửi mã lớp / link kiểm tra.</li>
        <li>Đối soát giao dịch chuyển khoản ngân hàng qua SePay, kích hoạt gói dịch vụ số và hỗ trợ giải quyết khiếu nại, hoàn tiền khi phát sinh.</li>
      </ul>

      <h2>3. Thời gian lưu trữ và hạ tầng bảo mật dữ liệu</h2>
      <ul>
        <li>
          Dữ liệu tài khoản và lịch sử học tập được lưu trữ trong suốt thời gian tài khoản còn hoạt động để học sinh và giáo viên theo dõi liên tục tiến độ học tập.
        </li>
        <li>
          Chứng từ và nhật ký giao dịch thanh toán được lưu trữ theo thời hạn quy định của pháp luật về kế toán, thuế và thương mại điện tử.
        </li>
        <li>
          <b>Hạ tầng kỹ thuật:</b> {cfg.hostingDisclosure || "Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare"}, mã hóa kết nối HTTPS/TLS, tách biệt quyền truy cập dữ liệu giữa các tài khoản.
        </li>
      </ul>

      <h2>4. Các đơn vị hoặc tổ chức có thể được tiếp cận dữ liệu</h2>
      <p>
        <b>Cam kết tuyệt đối:</b> {legalNameUpper} <b>KHÔNG bán, cho thuê hoặc chia sẻ</b> dữ liệu cá nhân của học sinh và giáo viên cho bất kỳ bên thứ ba nào vì mục đích quảng cáo hay thương mại ngoài phạm vi dịch vụ. Dữ liệu chỉ được tiếp cận bởi:
      </p>
      <ul>
        <li>Bộ phận kỹ thuật và vận hành được phân quyền trực thuộc {legalNameUpper} nhằm hỗ trợ kỹ thuật và xử lý khiếu nại.</li>
        <li>
          <b>Đơn vị trung gian/cổng thanh toán SePay và ngân hàng liên kết:</b> chỉ tiếp nhận thông tin mã đơn hàng và số tiền cần thiết để đối soát giao dịch chuyển khoản khi người dùng chủ động đặt mua gói.
        </li>
        <li>
          <b>Cơ quan nhà nước có thẩm quyền:</b> chỉ khi có yêu cầu hợp pháp bằng văn bản theo quy định của pháp luật Việt Nam.
        </li>
      </ul>

      <h2>5. Đơn vị thu thập và kiểm soát dữ liệu cá nhân</h2>
      <ul>
        <li><b>Tên đơn vị:</b> {legalNameUpper} ({cfg.entityType})</li>
        <li>
          <b>Giấy chứng nhận ĐKKD / MST:</b>{" "}
          {cfg.registrationNumber || cfg.taxCode
            ? `${cfg.registrationNumber ? `Số ${cfg.registrationNumber}` : ""}${cfg.registrationNumber && cfg.taxCode ? " · " : ""}${cfg.taxCode ? `MST ${cfg.taxCode}` : ""}${cfg.issueDate ? ` · Cấp ngày ${cfg.issueDate}` : ""}${cfg.issuedBy ? ` · ${cfg.issuedBy}` : ""}`
            : "Đang cập nhật theo GPKD"}
        </li>
        <li><b>Địa chỉ trụ sở:</b> {cfg.registeredAddress || "Đang cập nhật theo GPKD"}</li>
        <li>
          <b>Người đại diện chịu trách nhiệm:</b>{" "}
          {cfg.representativeName ? `${cfg.representativeName} — ${cfg.representativeTitle}` : cfg.representativeTitle}
        </li>
      </ul>

      <h2>6. Quyền của chủ thể dữ liệu &amp; Kênh tiếp nhận yêu cầu chỉnh sửa, rút đồng ý hoặc xóa dữ liệu</h2>
      <p>Theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15, người dùng (và phụ huynh/người giám hộ đối với học sinh dưới 16 tuổi) có đầy đủ quyền:</p>
      <ul>
        <li>Xem, cập nhật và chỉnh sửa thông tin cá nhân trực tiếp ngay trong mục <b>Hồ sơ → Tài khoản</b> trên Website và ứng dụng di động.</li>
        <li>Chủ động <b>xóa vĩnh viễn tài khoản và toàn bộ dữ liệu học tập</b> bằng tính năng <b>Xóa tài khoản</b> có sẵn trong phần Cài đặt tài khoản.</li>
        <li>
          Gửi yêu cầu truy xuất, chỉnh sửa, hạn chế xử lý, rút lại sự đồng ý hoặc xóa dữ liệu tới đầu mối bảo vệ dữ liệu cá nhân của chúng tôi qua:
          <ul>
            <li><b>Email:</b> {cfg.contactEmail || "Đang cập nhật"}</li>
            <li><b>Điện thoại:</b> {cfg.contactPhone || "Đang cập nhật"}</li>
          </ul>
          Mọi yêu cầu hợp lệ được tiếp nhận trong vòng 24 giờ làm việc và hoàn tất xử lý trong tối đa 72 giờ.
        </li>
      </ul>
    </article>
  );
}

function TermsPolicyContent({ cfg }: { cfg: PublicComplianceConfig }) {
  const legalNameUpper = (cfg.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  return (
    <article className="legal-article">
      <span className="legal-kicker">LUẬT THƯƠNG MẠI ĐIỆN TỬ 122/2025/QH15 &amp; NGHỊ ĐỊNH 248/2026/NĐ-CP</span>
      <h1>Điều khoản sử dụng &amp; Điều kiện giao dịch chung</h1>
      <p className="legal-lead">
        Văn bản này quy định điều kiện sử dụng và điều kiện giao dịch chung giữa <b>{legalNameUpper}</b> (Chủ quản nền tảng <code>hocgihocdi.online</code>) và Người sử dụng (Học sinh, Phụ huynh, Giáo viên).
      </p>

      <h2>1. Bản chất dịch vụ phần mềm hỗ trợ học tập</h2>
      <ul>
        <li>
          <b>Học Gì Học Đi</b> là nền tảng phần mềm trực tuyến cung cấp công cụ luyện đề Toán THPT (lớp 10, 11, 12), luyện đề Đánh giá năng lực (V-ACT), sổ tay công thức, Gia sư AI hỗ trợ giải đáp bài tập môn Toán và công cụ biên soạn/trộn đề dành cho giáo viên.
        </li>
        <li>
          Đây là <b>dịch vụ phần mềm hỗ trợ tự học và học liệu số</b>; nền tảng <b>không phải cơ sở giáo dục cấp văn bằng, chứng chỉ quốc gia</b> và không thay thế chương trình giảng dạy chính khóa tại nhà trường.
        </li>
      </ul>

      <h2>2. Quy trình 4 bước đặt mua gói dịch vụ trực tuyến</h2>
      <ol>
        <li>
          <b>Bước 1 — Xem thông tin &amp; chọn gói:</b> Người sử dụng xem công khai bảng giá, tính năng chi tiết, thời hạn, hạn mức sử dụng và thiết bị tương thích tại trang <code>/bang-gia</code> hoặc ngay trong tài khoản, sau đó chọn gói phù hợp.
        </li>
        <li>
          <b>Bước 2 — Rà soát đơn hàng &amp; xác nhận đồng ý:</b> Hệ thống hiển thị bản tóm tắt đầy đủ tên gói, thời hạn/số lượt, tổng số tiền VNĐ (không phụ thu ẩn). Người mua chủ động tích vào ô xác nhận đã đọc và đồng ý với Chính sách bảo vệ dữ liệu cá nhân &amp; Điều khoản giao dịch (ô không tích sẵn mặc định).
        </li>
        <li>
          <b>Bước 3 — Thanh toán qua ngân hàng / SePay:</b> Người mua chuyển khoản theo đúng mã VietQR hoặc cổng thanh toán SePay hiển thị với đúng số tiền và nội dung mã đơn hàng.
        </li>
        <li>
          <b>Bước 4 — Xác nhận &amp; kích hoạt tự động:</b> Ngay sau khi hệ thống đối soát giao dịch thành công, quyền lợi gói dịch vụ được kích hoạt tự động trên tài khoản của người mua (tối đa 05–15 phút).
        </li>
      </ol>

      <h2>3. Quyền và nghĩa vụ của Chủ quản nền tảng</h2>
      <ul>
        <li>Công khai đầy đủ, trung thực thông tin chủ thể kinh doanh, bảng giá dịch vụ, hạn mức sử dụng và các chính sách pháp lý theo đúng quy định pháp luật hiện hành.</li>
        <li>Đảm bảo duy trì hệ thống vận hành ổn định, kích hoạt đúng và đủ thời hạn/số lượt đã thanh toán, hỗ trợ kỹ thuật kịp thời khi có sự cố.</li>
        <li>Bảo mật tuyệt đối dữ liệu cá nhân người dùng theo Chính sách bảo vệ dữ liệu cá nhân.</li>
        <li>Có quyền tạm ngưng hoặc khóa tài khoản nếu phát hiện hành vi gian lận thanh toán, tấn công kỹ thuật, lạm dụng hệ thống AI ngoài mục đích học Toán hoặc sao chép trái phép dữ liệu hàng loạt.</li>
      </ul>

      <h2>4. Quyền và nghĩa vụ của Người sử dụng</h2>
      <ul>
        <li>Được cung cấp thông tin minh bạch về gói dịch vụ trước khi giao dịch, được hỗ trợ kỹ thuật và thực hiện quyền hoàn tiền/khiếu nại theo chính sách công bố.</li>
        <li>Cung cấp thông tin tài khoản chính xác; tự chịu trách nhiệm bảo mật mật khẩu đăng nhập và không chia sẻ tài khoản cá nhân cho nhiều người dùng chung nhằm đảm bảo tính chính xác của dữ liệu học tập và ổn định hệ thống.</li>
        <li>Sử dụng các tính năng Gia sư AI đúng mục đích học tập môn Toán THPT &amp; ĐGNL, tuân thủ giới hạn lượt dùng/ngày đã công bố.</li>
      </ul>

      <h2>5. Bản quyền học liệu và sở hữu trí tuệ</h2>
      <p>
        Mã nguồn phần mềm, giao diện, cấu trúc ngân hàng câu hỏi, lời giải biên soạn, video bài giảng và bộ thẻ công thức thuộc quyền sở hữu hoặc quyền khai thác hợp pháp của {legalNameUpper} và các giáo viên cộng tác. Nghiêm cấm hành vi thu thập dữ liệu tự động (crawl/scrape), phát tán lại học liệu trả phí vì mục đích thương mại khi chưa có văn bản chấp thuận.
      </p>
    </article>
  );
}

function PaymentPolicyContent({ cfg }: { cfg: PublicComplianceConfig }) {
  const legalNameUpper = (cfg.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  const hasBank = Boolean(cfg.bankName || cfg.bankAccountNumber || cfg.bankAccountHolder);
  return (
    <article className="legal-article">
      <span className="legal-kicker">MINH BẠCH THANH TOÁN TRỰC TUYẾN</span>
      <h1>Chính sách thanh toán</h1>
      <p className="legal-lead">
        Nền tảng <b>Học Gì Học Đi</b> áp dụng phương thức thanh toán chuyển khoản ngân hàng minh bạch qua mã <b>VietQR</b> và cổng đối soát tự động <b>SePay</b>, hoàn toàn không thu phụ phí thanh toán ngoài tổng giá VNĐ đã niêm yết.
      </p>

      <h2>1. Phương thức thanh toán được hỗ trợ</h2>
      <ul>
        <li>
          <b>Chuyển khoản ngân hàng qua mã VietQR / Cổng SePay:</b> Sau khi người dùng xác nhận đơn hàng, hệ thống tạo một mã đơn hàng duy nhất (dạng <code>HT...</code>) kèm mã VietQR điền sẵn số tiền và nội dung chuyển khoản. Người dùng quét mã bằng bất kỳ ứng dụng ngân hàng Việt Nam nào hỗ trợ Napas 247.
        </li>
        <li>
          <b>Đối soát tự động 24/7:</b> Khi giao dịch báo có thành công tại tài khoản ngân hàng của Chủ quản nền tảng, hệ thống SePay tự động xác nhận và kích hoạt gói ngay trên tài khoản người mua.
        </li>
      </ul>

      <h2>2. Tài khoản ngân hàng nhận thanh toán chính thức</h2>
      <div className="legal-bank-card">
        <p className="legal-bank-note">
          Tài khoản ngân hàng nhận thanh toán chính thức thuộc chủ thể pháp nhân <b>{legalNameUpper}</b>:
        </p>
        {hasBank ? (
          <dl className="legal-bank-grid">
            <div>
              <dt>Ngân hàng</dt>
              <dd><b>{cfg.bankName || "Đang cập nhật"}</b>{cfg.bankBranch ? ` — ${cfg.bankBranch}` : ""}</dd>
            </div>
            <div>
              <dt>Số tài khoản</dt>
              <dd><code>{cfg.bankAccountNumber || "Đang cập nhật"}</code></dd>
            </div>
            <div>
              <dt>Chủ tài khoản</dt>
              <dd><b>{cfg.bankAccountHolder || legalNameUpper}</b></dd>
            </div>
          </dl>
        ) : (
          <p className="form-note">
            Thông tin tài khoản ngân hàng nhận thanh toán đang được cập nhật đồng bộ với hồ sơ ĐKKD trước khi mở thu phí chính thức.
          </p>
        )}
      </div>

      <h2>3. Hướng dẫn xử lý khi chuyển nhầm nội dung hoặc sai số tiền</h2>
      <ul>
        <li>
          Trường hợp người mua quên ghi mã đơn hàng, gõ sai mã đơn hoặc chuyển thừa/thiếu số tiền so với đơn đã tạo, hệ thống sẽ tạm giữ trạng thái chờ để tránh kích hoạt nhầm.
        </li>
        <li>
          Người mua vui lòng chụp ảnh biên lai chuyển khoản thành công (hiển thị rõ mã giao dịch, thời gian và số tiền) gửi về Email <b>{cfg.contactEmail || "hỗ trợ ở chân trang"}</b> hoặc gọi số <b>{cfg.contactPhone || "hỗ trợ ở chân trang"}</b>. Nhân sự trực tiếp của {legalNameUpper} sẽ đối chiếu sao kê ngân hàng và xử lý kích hoạt gói hoặc hoàn trả phần tiền chênh lệch trong vòng 24 giờ làm việc.
        </li>
      </ul>

      <h2>4. Cam kết không tồn tại ví điện tử hay điểm thưởng quy đổi tiền mặt</h2>
      <p>
        Mọi khoản thanh toán trên nền tảng chỉ phục vụ trực tiếp cho việc mua quyền sử dụng các gói phần mềm/học liệu số và lượt trộn đề đã niêm yết. <b>Hệ thống hoàn toàn không có điểm thưởng quy đổi rút tiền mặt, không có ví tiền trung gian và không thực hiện hoạt động huy động vốn hay chuyển tiền giữa người dùng.</b>
      </p>
    </article>
  );
}

function RefundPolicyContent({ cfg }: { cfg: PublicComplianceConfig }) {
  const legalNameUpper = (cfg.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  return (
    <article className="legal-article">
      <span className="legal-kicker">CUNG CẤP DỊCH VỤ SỐ, CHẤM DỨT &amp; HOÀN TIỀN</span>
      <h1>Phương thức cung cấp dịch vụ, Chấm dứt dịch vụ &amp; Chính sách hoàn tiền</h1>

      <h2>1. Phương thức và thời gian cung cấp dịch vụ số</h2>
      <ul>
        <li>
          Dịch vụ trên <code>hocgihocdi.online</code> là dịch vụ phần mềm và học liệu số trực tuyến (không giao nhận hàng hóa vật lý).
        </li>
        <li>
          Ngay sau khi hệ thống thanh toán xác nhận giao dịch thành công, gói dịch vụ (thời hạn Học Tốt Plus, lượt tải đề trộn Giáo viên hoặc mã kích hoạt khóa học) được <b>kích hoạt tự động trực tiếp trên tài khoản người mua, tối đa trong vòng 05 đến 15 phút</b>.
        </li>
        <li>
          Trường hợp quá 15 phút kể từ khi chuyển khoản thành công mà tài khoản chưa hiển thị quyền lợi, người mua liên hệ ngay kênh hỗ trợ để nhân sự kiểm tra và kích hoạt tức thì.
        </li>
      </ul>

      <h2>2. Điều kiện hủy gói và hoàn tiền 100% trong vòng 07 ngày</h2>
      <p>
        {legalNameUpper} cam kết <b>hủy gói và hoàn tiền 100% giá trị giao dịch trong vòng 07 ngày</b> kể từ ngày thanh toán nếu phát sinh bất kỳ trường hợp nào sau đây:
      </p>
      <ul>
        <li>Phát sinh lỗi kỹ thuật từ phía hệ thống khiến người mua không thể truy cập hoặc sử dụng các tính năng cốt lõi của gói đã mua dù đã được bộ phận kỹ thuật hỗ trợ khắc phục nhưng không thành công.</li>
        <li>Người mua bị trừ tiền trùng lặp nhiều lần cho cùng một đơn hàng do lỗi kết nối ngân hàng hoặc cổng thanh toán.</li>
        <li>Giao dịch đã chuyển khoản thành công nhưng hệ thống không thể cung cấp dịch vụ đúng như mô tả đã công bố tại thời điểm đặt mua.</li>
      </ul>

      <h2>3. Phương thức và thời hạn hoàn tiền</h2>
      <ul>
        <li>
          <b>Phương thức hoàn tiền:</b> Hoàn trả trực tiếp bằng hình thức <b>chuyển khoản ngân hàng</b> về đúng tài khoản ngân hàng của người mua (hoặc tài khoản do người mua xác nhận bằng văn bản/email đã đăng ký).
        </li>
        <li>
          <b>Thời hạn hoàn tiền:</b> Trong vòng <b>03 đến 07 ngày làm việc</b> kể từ khi {legalNameUpper} xác nhận yêu cầu hoàn tiền hợp lệ (không tính Thứ Bảy, Chủ Nhật và ngày lễ theo quy định).
        </li>
      </ul>

      <h2>4. Chấm dứt dịch vụ</h2>
      <ul>
        <li>Gói có thời hạn (Học Tốt Plus) tự động chấm dứt quyền lợi Plus khi hết số ngày đã mua và <b>không tự động gia hạn trừ tiền</b>; tài khoản quay về chế độ Cơ bản miễn phí và vẫn giữ nguyên toàn bộ lịch sử học tập.</li>
        <li>Người dùng có quyền chấm dứt sử dụng và xóa tài khoản bất cứ lúc nào trong phần Cài đặt tài khoản hoặc liên hệ bộ phận hỗ trợ qua Email <b>{cfg.contactEmail || "ở chân trang"}</b> / Điện thoại <b>{cfg.contactPhone || "ở chân trang"}</b>.</li>
      </ul>
    </article>
  );
}

function ComplaintsPolicyContent({ cfg }: { cfg: PublicComplianceConfig }) {
  const legalNameUpper = (cfg.legalName?.trim() || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi");
  const [senderName, setSenderName] = useState("");
  const [senderContact, setSenderContact] = useState("");
  const [orderCode, setOrderCode] = useState("");
  const [detail, setDetail] = useState("");
  const [submittedRef, setSubmittedRef] = useState("");

  const handleSubmitSupport = async (e: FormEvent) => {
    e.preventDefault();
    if (!senderName.trim() || !senderContact.trim() || !detail.trim()) return;
    const refCode = `KN-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const bodyText = [
      `Mã hồ sơ phản ánh: ${refCode}`,
      `Người gửi: ${senderName.trim()}`,
      `Email / SĐT liên hệ: ${senderContact.trim()}`,
      orderCode.trim() ? `Mã đơn hàng: ${orderCode.trim()}` : "",
      `Nội dung phản ánh / khiếu nại:\n${detail.trim()}`,
    ]
      .filter(Boolean)
      .join("\n");

    setSubmittedRef(refCode);
    const supportEmail = cfg.contactEmail?.trim();
    if (supportEmail) {
      const subject = encodeURIComponent(`[Phản ánh/Khiếu nại ${refCode}] ${senderName.trim()}`);
      const body = encodeURIComponent(bodyText);
      window.location.href = `mailto:${supportEmail}?subject=${subject}&body=${body}`;
    } else {
      try {
        await navigator.clipboard.writeText(bodyText);
        toast.success("Đã sao chép nội dung phản ánh", "Bạn có thể gửi trực tiếp tới kênh hỗ trợ của đơn vị chủ quản.");
      } catch {
        // Giữ thông báo xác nhận bên dưới
      }
    }
  };

  return (
    <article className="legal-article">
      <span className="legal-kicker">TUÂN THỦ NGHỊ ĐỊNH 248/2026/NĐ-CP</span>
      <h1>Phương thức tiếp nhận và giải quyết phản ánh, khiếu nại</h1>
      <p className="legal-lead">
        {legalNameUpper} luôn đặt quyền lợi hợp pháp của học sinh, phụ huynh và giáo viên lên hàng đầu. Mọi phản ánh, thắc mắc và khiếu nại đều được tiếp nhận công khai và giải quyết minh bạch, có trách nhiệm.
      </p>

      <h2>1. Đầu mối tiếp nhận phản ánh, khiếu nại chính thức</h2>
      <div className="legal-bank-card">
        <dl className="legal-bank-grid">
          <div>
            <dt>Đơn vị chịu trách nhiệm</dt>
            <dd><b>{legalNameUpper}</b> ({cfg.entityType})</dd>
          </div>
          <div>
            <dt>Người phụ trách</dt>
            <dd>{cfg.representativeName ? `${cfg.representativeName} (${cfg.representativeTitle})` : cfg.representativeTitle}</dd>
          </div>
          <div>
            <dt>Điện thoại tiếp nhận</dt>
            <dd>
              {cfg.contactPhone ? (
                <a href={`tel:${cfg.contactPhone.replace(/[^\d+]/g, "")}`}><b>{cfg.contactPhone}</b></a>
              ) : (
                "Đang cập nhật"
              )}
            </dd>
          </div>
          <div>
            <dt>Email tiếp nhận</dt>
            <dd>
              {cfg.contactEmail ? (
                <a href={`mailto:${cfg.contactEmail}`}><b>{cfg.contactEmail}</b></a>
              ) : (
                "Đang cập nhật"
              )}
            </dd>
          </div>
          <div>
            <dt>Địa chỉ tiếp nhận trực tiếp / thư tín</dt>
            <dd>{cfg.registeredAddress || "Đang cập nhật theo Giấy chứng nhận ĐKKD"}</dd>
          </div>
        </dl>
      </div>

      <h2>2. Quy trình và thời hạn giải quyết</h2>
      <ol>
        <li>
          <b>Bước 1 — Tiếp nhận &amp; phản hồi lần đầu (trong vòng 24 giờ làm việc):</b> Ngay khi nhận được phản ánh qua Điện thoại, Email hoặc kênh hỗ trợ, bộ phận chăm sóc khách hàng ghi nhận mã hồ sơ và phản hồi xác nhận tiếp nhận trong vòng tối đa 24 giờ làm việc.
        </li>
        <li>
          <b>Bước 2 — Nhân sự con người trực tiếp xác minh:</b> <b>Chúng tôi cam kết mọi khiếu nại đều được chuyển tới nhân sự con người của {legalNameUpper} trực tiếp rà soát</b> nhật ký hệ thống, lịch sử giao dịch và nội dung liên quan (không dùng hệ thống tự động để từ chối khiếu nại).
        </li>
        <li>
          <b>Bước 3 — Thương lượng &amp; giải quyết (trong vòng 03–07 ngày làm việc):</b> Chủ quản nền tảng trao đổi minh bạch với người gửi khiếu nại để thống nhất phương án khắc phục, kích hoạt bổ sung hoặc hoàn tiền 100% theo đúng quy định tại Nghị định 248/2026/NĐ-CP và pháp luật bảo vệ quyền lợi người tiêu dùng.
        </li>
        <li>
          <b>Bước 4 — Quyền khiếu nại lên cơ quan nhà nước:</b> Trường hợp hai bên không đạt được thỏa thuận thương lượng, người sử dụng có toàn quyền gửi yêu cầu tới Hội Bảo vệ quyền lợi người tiêu dùng hoặc cơ quan quản lý nhà nước / Tòa án có thẩm quyền theo quy định của pháp luật Việt Nam.
        </li>
      </ol>

      <h2>3. Thông tin nên đính kèm khi gửi phản ánh để được xử lý nhanh</h2>
      <ul>
        <li>Họ tên và email đăng nhập tài khoản trên <code>hocgihocdi.online</code>.</li>
        <li>Mã đơn hàng (dạng <code>HT...</code>) và ảnh biên lai giao dịch nếu phản ánh liên quan đến thanh toán.</li>
        <li>Mô tả ngắn gọn vấn đề gặp phải hoặc ảnh chụp màn hình lỗi kỹ thuật (nếu có).</li>
      </ul>

      <h2>4. Biểu mẫu gửi phản ánh &amp; hỗ trợ trực tuyến</h2>
      <form className="legal-bank-card" onSubmit={(e) => void handleSubmitSupport(e)}>
        <div className="compliance-form-grid">
          <label>
            <span>Họ và tên *</span>
            <input
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              required
              placeholder="Ví dụ: Nguyễn Văn A"
            />
          </label>
          <label>
            <span>Email hoặc Số điện thoại liên hệ *</span>
            <input
              value={senderContact}
              onChange={(e) => setSenderContact(e.target.value)}
              required
              placeholder="Email tài khoản hoặc SĐT"
            />
          </label>
          <label className="compliance-field-wide">
            <span>Mã đơn hàng (nếu có)</span>
            <input
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              placeholder="Ví dụ: HTXXXXXXXXXX (bỏ trống nếu là góp ý kỹ thuật)"
            />
          </label>
          <label className="compliance-field-wide">
            <span>Nội dung phản ánh / khiếu nại *</span>
            <textarea
              rows={4}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              required
              placeholder="Mô tả chi tiết vấn đề bạn gặp phải để nhân sự trực tiếp của chúng tôi rà soát và hỗ trợ nhanh nhất…"
            />
          </label>
        </div>
        <div className="row-actions">
          <button
            type="submit"
            className="primary"
            disabled={!senderName.trim() || !senderContact.trim() || !detail.trim()}
          >
            Gửi phản ánh tới nhân sự hỗ trợ
          </button>
        </div>
        {submittedRef ? (
          <p className="gate-note" style={{ marginTop: 10 }}>
            ✓ Đã tạo hồ sơ phản ánh mã <b>{submittedRef}</b>. Nhân sự trực tiếp của {legalNameUpper} cam kết phản hồi lần đầu trong vòng <b>24 giờ làm việc</b> và giải quyết dứt điểm trong <b>03–07 ngày làm việc</b>.
          </p>
        ) : null}
      </form>
    </article>
  );
}

export function LegalPolicyPage({
  slug,
  onNavigate,
}: {
  slug: LegalPolicySlug;
  onNavigate: (path: string) => void;
}) {
  const compliance = usePublicComplianceConfig();
  const cfg = compliance.data;
  const showPricing = (cfg?.commerceMode ?? "review") !== "hidden";

  return (
    <div className="legal-page-shell">
      <header className="legal-top-bar">
        <a
          href="/"
          className="legal-top-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate("/");
          }}
        >
          <span className="public-logo" aria-hidden="true">∑</span>
          <span>Học Gì Học Đi — Pháp lý &amp; Chính sách</span>
        </a>
        <div className="legal-top-actions">
          {showPricing ? (
            <a
              href="/bang-gia"
              className="secondary legal-top-btn"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/bang-gia");
              }}
            >
              Bảng giá
            </a>
          ) : null}
          <a
            href="/"
            className="primary legal-top-btn"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/");
            }}
          >
            ← Quay về trang học
          </a>
        </div>
      </header>

      <main className="legal-main-wrap">
        <nav className="legal-policy-switcher" aria-label="Chuyển nhanh 5 trang chính sách pháp lý">
          {LEGAL_POLICY_LINKS.map((item) => {
            const active = item.slug === slug;
            return (
              <a
                key={item.slug}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={active ? "active" : ""}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.href);
                }}
              >
                {item.shortLabel}
              </a>
            );
          })}
        </nav>

        {compliance.isPending ? (
          <div className="loading">Đang tải nội dung chính sách…</div>
        ) : compliance.error || !cfg ? (
          <section className="legal-card">
            <h1>Không tải được văn bản chính sách</h1>
            <p className="error">{formatActionError(compliance.error)}</p>
          </section>
        ) : (
          <section className="legal-card">
            <EntitySummaryBanner cfg={cfg} />
            {slug === "bao-mat-du-lieu" ? (
              <PrivacyPolicyContent cfg={cfg} />
            ) : slug === "dieu-khoan-giao-dich" ? (
              <TermsPolicyContent cfg={cfg} />
            ) : slug === "thanh-toan" ? (
              <PaymentPolicyContent cfg={cfg} />
            ) : slug === "hoan-tien-huy-goi" ? (
              <RefundPolicyContent cfg={cfg} />
            ) : (
              <ComplaintsPolicyContent cfg={cfg} />
            )}
          </section>
        )}
      </main>

      <LegalFooter onNavigate={onNavigate} />
    </div>
  );
}
